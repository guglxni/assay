"""FastAPI middleware: validation, idempotency, orchestration, SSE."""

from __future__ import annotations

import asyncio
import email
import json
import logging
from contextlib import asynccontextmanager
from email import policy
from typing import Annotated

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, StrictInt, StringConstraints

from . import ledger, llmconfig, orchestrator, rules, secrets
from .config import settings
from .math.confidence import confidence
from .math.states import Obs
from .mcp_server import MCPMount, mcp_lifespan
from .pipeline.common import active_claims, facts_with_evidence
from .pipeline.compare import WatchSuggestion, claim_observations, observation_state, watch_suggestion
from .pipeline.intake import MATERIALITY, NUMERIC, SINGLE, FieldName, normalise_value
from .util import canonical_json, now_iso, sha256_hex, ulid

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
secrets.install_log_redaction()
secrets.register(settings.crustdata_api_key)
secrets.register(settings.llm_api_key)
log = logging.getLogger("assay.api")

ALLOWED = {".eml", ".pdf", ".xlsx", ".csv", ".txt"}
MAX_BYTES = 10 * 1024 * 1024
ClaimValue = Annotated[str, StringConstraints(min_length=1, max_length=1000)] | StrictInt
SourceNote = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class BrokerAnswer(BaseModel):
    field: FieldName
    value: ClaimValue
    note: SourceNote | None = None
    fact_id: str | None = None


class WatchTestDelivery(BaseModel):
    field: FieldName
    new_value: ClaimValue
    source_note: SourceNote


class WatchTestResult(BaseModel):
    watch_event_id: str
    suggestion: WatchSuggestion | None


def _claim_value(field: FieldName, value: str | int) -> str:
    text = str(value).strip()
    if not text:
        raise HTTPException(422, f"{field} must have a value")
    if field not in NUMERIC:
        return normalise_value(field, text)
    if not text.isascii() or not text.isdecimal() or int(text) < 1:
        raise HTTPException(422, f"{field} must be a positive whole number")
    number = int(text)
    if field == "headcount" and number > max(band["max_lives"] for band in rules.rates()["size_band"]):
        raise HTTPException(422, "Headcount exceeds the largest supported rating band")
    return str(number)


def _load_pipeline() -> None:
    # Importing registers each step with the orchestrator.
    from . import pipeline  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    _load_pipeline()
    resumed = await orchestrator.worker.start()
    if resumed:
        log.info("resumed %d submission(s) on boot", len(resumed))
    prefetch = None
    if not settings.offline:
        # fetch the sanctions list (about 86 MB) in the background so the first decision is not slowed by it
        from .adapters import sanctions

        prefetch = asyncio.create_task(asyncio.to_thread(sanctions.screen, ["assay warm-up"], "company"))
    try:
        async with mcp_lifespan(app):
            yield
    finally:
        if prefetch and not prefetch.done():
            prefetch.cancel()
        await orchestrator.worker.stop()


app = FastAPI(title="Assay", version="0.1.0", lifespan=lifespan)
app.add_route("/mcp", MCPMount(), include_in_schema=False)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def _unhandled(request: Request, exc: Exception):
    # Never echo a key back in an error body.
    log.exception("unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={"error": secrets.redact(f"{type(exc).__name__}: {exc}")})


def _normalise(name: str, data: bytes) -> bytes:
    if name.lower().endswith((".txt", ".csv", ".eml")):
        text = data.decode("utf-8", errors="replace").replace("\r\n", "\n")
        return "\n".join(line.rstrip() for line in text.split("\n")).strip().encode()
    return data


def _message_id(name: str, data: bytes) -> str | None:
    if not name.lower().endswith(".eml"):
        return None
    msg = email.message_from_bytes(data, policy=policy.default)
    return (msg.get("Message-ID") or "").strip() or None


def idempotency_key(files: list[tuple[str, bytes]]) -> str:
    parts = sorted(sha256_hex(_normalise(n, d)) for n, d in files)
    mids = sorted(m for n, d in files if (m := _message_id(n, d)))
    return "sha256:" + sha256_hex(canonical_json({"files": parts, "message_ids": mids}))


def create_submission(files: list[tuple[str, bytes]], key: str | None = None) -> tuple[str, str, bool]:
    """Insert a submission (or return the existing one for the same key). Returns (id, key, existing)."""
    key = key or idempotency_key(files)
    conn = ledger.db()
    with ledger.tx(conn):
        row = conn.execute("SELECT id FROM submissions WHERE idempotency_key=?", (key,)).fetchone()
        if row:
            return row["id"], key, True
        sid = f"sub_{ulid()}"
        meta = [{"name": n, "type": n.rsplit(".", 1)[-1].lower(), "sha256": sha256_hex(d), "bytes": len(d)}
                for n, d in files]
        conn.execute(
            "INSERT INTO submissions(id, idempotency_key, received_at, status, raw_files_json) VALUES (?,?,?,?,?)",
            (sid, key, now_iso(), "received", json.dumps(meta)),
        )
        for (n, d), m in zip(files, meta, strict=True):
            conn.execute("INSERT INTO files(submission_id, name, sha256, content) VALUES (?,?,?,?)",
                         (sid, n, m["sha256"], d))
        ledger.init_steps(conn, sid)
        ledger.append_entry(conn, sid, "received", {"idempotency_key": key, "files": meta})
        ledger.emit(conn, sid, "received", None, {"files": [m["name"] for m in meta]})
    return sid, key, False


@app.post("/api/submissions")
async def post_submission(
    request: Request,
    files: list[UploadFile] | None = File(default=None),  # noqa: B008
    text: str | None = Form(default=None),
    idempotency_key_header: str | None = Header(default=None, alias="Idempotency-Key"),
):
    collected: list[tuple[str, bytes]] = []
    for f in files or []:
        name = (f.filename or "upload").rsplit("/", 1)[-1]
        ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
        if ext not in ALLOWED:
            raise HTTPException(415, f"File type {ext or 'unknown'} not allowed. Use {', '.join(sorted(ALLOWED))}")
        data = await f.read()
        if len(data) > MAX_BYTES:
            raise HTTPException(413, f"{name} is larger than 10 MB")
        collected.append((name, data))
    if text and text.strip():
        collected.append(("pasted.txt", text.strip().encode()))
    if not collected:
        raise HTTPException(422, "Send at least one file or some pasted text")
    sid, key, existing = create_submission(collected, idempotency_key_header)
    cfg = llmconfig.from_headers(request.headers)
    if not existing:
        llmconfig.bind(sid, cfg)
        orchestrator.worker.enqueue(sid)
    status = ledger.db().execute("SELECT status FROM submissions WHERE id=?", (sid,)).fetchone()["status"]
    return JSONResponse(
        status_code=200 if existing else 202,
        content={"submission_id": sid, "idempotency_key": key, "status": status, "existing": existing},
    )


@app.get("/api/submissions")
def list_submissions():
    from .view import list_view

    return list_view(ledger.db())


@app.get("/api/submissions/{sid}")
def get_submission(sid: str):
    from .view import submission_view

    v = submission_view(ledger.db(), sid)
    if v is None:
        raise HTTPException(404, "No such submission")
    return v


@app.post("/api/submissions/{sid}/answer", status_code=202)
async def post_answer(sid: str, answer: BrokerAnswer, request: Request) -> dict[str, str | int]:
    value = _claim_value(answer.field, answer.value)
    conn = ledger.db()
    with ledger.tx(conn):
        sub = conn.execute("SELECT revision FROM submissions WHERE id=?", (sid,)).fetchone()
        if sub is None:
            raise HTTPException(404, "No such submission")
        if ledger.step_rows(conn, sid)["issue"]["status"] != "done":
            raise HTTPException(409, "Wait for the submission to finish before recording an answer")

        claims = [row["id"] for row in active_claims(conn, sid) if row["field"] == answer.field]
        target = None
        if answer.fact_id is not None:
            row = conn.execute("SELECT claim_id FROM facts WHERE id=?", (answer.fact_id,)).fetchone()
            if row is None or row["claim_id"] not in claims:
                raise HTTPException(422, "fact_id must identify a current fact for this field and submission")
            target = row["claim_id"]

        revision = sub["revision"] + 1
        count = conn.execute("SELECT COUNT(*) FROM claims WHERE submission_id=?", (sid,)).fetchone()[0]
        claim_id = f"{sid}:c{count + 1}"
        provenance = {"source": "broker_answer", "quote": answer.value, "answered_at": now_iso(),
                      "revision": revision, "fact_id": answer.fact_id, "note": answer.note,
                      "replaces_claim_ids": claims if answer.field in SINGLE else ([target] if target else [])}
        conn.execute("INSERT INTO claims VALUES (?,?,?,?,?,?,NULL)",
                     (claim_id, sid, answer.field, value, MATERIALITY.get(answer.field, 1), canonical_json(provenance)))
        conn.execute("UPDATE submissions SET revision=?, status='running' WHERE id=?", (revision, sid))
        steps = ledger.STEPS[ledger.STEPS.index("verify"):]
        conn.executemany("UPDATE steps SET status='pending', started_at=NULL, finished_at=NULL, error=NULL, "
                         "output_json=NULL WHERE submission_id=? AND name=?", [(sid, step) for step in steps])
        event = {"claim_id": claim_id, "field": answer.field, "value": value, "revision": revision,
                 "provenance": provenance}
        ledger.append_entry(conn, sid, "broker_answer", event)
        ledger.emit(conn, sid, "broker_answer", None, event)

    llmconfig.bind(sid, llmconfig.from_headers(request.headers))
    orchestrator.worker.enqueue(sid)
    return {"submission_id": sid, "revision": revision, "claim_id": claim_id, "status": "running"}


@app.post("/api/submissions/{sid}/watch/test")
def post_watch_test(sid: str, delivery: WatchTestDelivery) -> WatchTestResult:
    value = _claim_value(delivery.field, delivery.new_value)
    conn = ledger.db()
    with ledger.tx(conn):
        sub = conn.execute("SELECT revision FROM submissions WHERE id=?", (sid,)).fetchone()
        if sub is None:
            raise HTTPException(404, "No such submission")
        quote = conn.execute("SELECT quote_id, premium_inr FROM quotes "
                             "WHERE submission_id=? AND revision=? AND outcome='quote'",
                             (sid, sub["revision"])).fetchone()
        if quote is None or not quote["premium_inr"]:
            raise HTTPException(409, "A priced quote is required for a watcher preview")
        facts = facts_with_evidence(conn, sid)
        targets = [fact for fact in facts if fact["field"] == delivery.field]
        if len(targets) != 1:
            raise HTTPException(422, "field must identify exactly one current fact")
        target = targets[0]
        g = rules.guidelines()
        weight = g["source_weights"]["crustdata"]
        at = now_iso()
        obs = Obs(f"watch_{ulid()}", "watcher_test", value, at, confidence(weight, at, g["half_life_days"]))
        previous = claim_observations(conn, target["claim_id"])
        new_state, rule, _ = observation_state(delivery.field, target["claimed_value"],
                                               [o for o in previous if o.source != "crustdata"] + [obs], g)
        endpoint = f"/api/submissions/{sid}/watch/test"
        field_path = "headcount.total" if delivery.field == "headcount" else delivery.field
        snapshot = sha256_hex(canonical_json(delivery.model_dump()))
        observation = {"id": obs.id, "source": obs.source, "endpoint": endpoint, "field_path": field_path,
                       "value": value, "raw_value": delivery.new_value, "fetched_at": at,
                       "weight": weight, "confidence": obs.confidence,
                       "snapshot_hash": snapshot, "support_quote": delivery.source_note}
        conn.execute("INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)",
                     (obs.id, target["claim_id"], obs.source, endpoint, field_path, value, at,
                      weight, obs.confidence, snapshot, delivery.source_note))
        si = ledger.step_output(conn, sid, "price")["sum_insured"]
        suggestion = watch_suggestion(facts, target, obs, new_state, quote["premium_inr"], si, g)
        result = WatchTestResult(watch_event_id=obs.id, suggestion=suggestion)
        event = {**result.model_dump(), "quote_id": quote["quote_id"], "revision": sub["revision"],
                 "field": delivery.field, "fact_id": target["fact_id"], "observation": observation,
                 "old_state": target["state"], "new_state": new_state, "rule": rule}
        conn.execute("INSERT INTO watch_events VALUES (?,?,?)", (obs.id, sid, canonical_json(event)))
        ledger.append_entry(conn, sid, "watch_event", event)
        ledger.emit(conn, sid, "watch_event", None, event)
    return result


@app.post("/api/submissions/{sid}/resume")
async def resume(sid: str, request: Request):
    conn = ledger.db()
    if not conn.execute("SELECT 1 FROM submissions WHERE id=?", (sid,)).fetchone():
        raise HTTPException(404, "No such submission")
    orchestrator.reset_errors(conn, sid)
    llmconfig.bind(sid, llmconfig.from_headers(request.headers))
    status = await orchestrator.run_submission(sid)
    return {"submission_id": sid, "status": status}


@app.get("/api/submissions/{sid}/events")
async def events(sid: str, request: Request, last_event_id: str | None = Header(default=None)):
    conn = ledger.connect()  # own connection: this generator lives across awaits

    async def gen():
        after = int(last_event_id) if (last_event_id or "").isdigit() else 0
        idle = 0
        try:
            while True:
                if await request.is_disconnected():
                    break
                rows = ledger.events_after(conn, sid, after)
                for r in rows:
                    after = r["id"]
                    payload = {"submission_id": sid, "step": r["step"], "at": r["at"], **json.loads(r["data_json"])}
                    yield f"id: {r['id']}\nevent: {r['type']}\ndata: {json.dumps(payload)}\n\n"
                idle = 0 if rows else idle + 1
                if idle and idle % 30 == 0:
                    yield ": keep-alive\n\n"
                await asyncio.sleep(0.4)
        finally:
            conn.close()

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/health")
async def health():
    from .adapters import crustdata

    out = {"ok": True, "db": "ok", "crustdata": "not configured", "credits_remaining": None,
           "llm_server_default": bool(settings.llm_model and settings.llm_api_key)}
    if settings.crustdata_api_key and not settings.offline:
        try:
            credits = await crustdata.credits()
            out["crustdata"] = "ok"
            out["credits_remaining"] = credits
        except Exception as e:  # noqa: BLE001
            out["crustdata"] = secrets.redact(str(e))[:200]
    return out


@app.get("/health")
async def health_root():
    return {"ok": True}


@app.get("/api/records/{record_id}")
def get_record(record_id: str):
    from . import signing

    r = ledger.db().execute("SELECT * FROM records WHERE id=?", (record_id,)).fetchone()
    if not r:
        raise HTTPException(404, "No such record")
    return {"record_id": r["id"], "submission_id": r["submission_id"], "record": json.loads(r["record_json"]),
            "record_json": r["record_json"], "sha256": r["sha256"], "signature_b64": r["signature_b64"],
            "public_key_b64": signing.public_key_b64(), "algorithm": "Ed25519 over SHA-256(canonical JSON)"}


@app.post("/api/records/verify")
async def verify_record(body: dict):
    from . import signing

    record = body.get("record_json") or body.get("record")
    sig = body.get("signature_b64") or body.get("signature")
    if record is None or not sig:
        raise HTTPException(422, "Send record (or record_json) and signature_b64")
    return signing.verify_record(record, sig, body.get("public_key_b64"))


@app.get("/audit/{sid}/export")
@app.get("/api/audit/{sid}/export")
def audit_export(sid: str):
    from . import signing

    conn = ledger.db()
    if not conn.execute("SELECT 1 FROM submissions WHERE id=?", (sid,)).fetchone():
        raise HTTPException(404, "No such submission")
    entries = ledger.chain(conn, sid)
    chain_result = ledger.verify_chain(entries, sid)
    rec = conn.execute("SELECT * FROM records WHERE submission_id=? ORDER BY revision DESC LIMIT 1", (sid,)).fetchone()
    sig_result = signing.verify_record(rec["record_json"], rec["signature_b64"]) if rec else None
    return {"submission_id": sid, "chain": entries, "chain_verify": chain_result,
            "record": {"record_id": rec["id"], "sha256": rec["sha256"], "signature_b64": rec["signature_b64"],
                       "record_json": rec["record_json"]} if rec else None,
            "signature_verify": sig_result, "public_key_b64": signing.public_key_b64(),
            "verified": chain_result["valid"] and (sig_result is None or sig_result["valid"])}


@app.post("/api/chaos/run")
async def chaos_run():
    from . import chaos

    return await chaos.run_all()
