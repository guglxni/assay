"""Issue the quote letter, broker draft and signed decision record once per revision.

The LLM writes the words from fact ids only; any sentence without a fact id
is dropped before issue. If the LLM is unavailable, a plain template is used
and the record says so.
"""

from __future__ import annotations

import json
import re
import sqlite3

from pydantic import BaseModel

from .. import ledger, prompts, rules, signing
from ..adapters import llm
from ..orchestrator import StepContext, step
from ..util import now_iso, sha256_hex, ulid
from .common import facts_with_evidence

FACT_REF = re.compile(r"\[(?:[^\]]*?)(f\d+)(?:[^\]]*)\]")


class Written(BaseModel):
    reasons: list[str]
    letter_body: str
    broker_email: str


def keep_cited(text: str, valid_ids: set[str]) -> tuple[str, int]:
    """Drop every sentence that does not cite at least one known fact id like [f3]."""
    # protect abbreviations common in Indian company names and amounts so "Pvt. Ltd." is not a sentence end
    protected = re.sub(r"\b(Pvt|Ltd|Co|Inc|Corp|Rs|No|Mr|Ms|Dr|St|approx|vs)\.", lambda m: m.group(1) + "\x00",
                       text.strip(), flags=re.I)
    sentences = [x.replace("\x00", ".") for x in re.split(r"(?<=[.!?\]])\s+(?=[A-Z])", protected)]
    kept, dropped = [], 0
    for s in sentences:
        ids = set(re.findall(r"f\d+", " ".join(re.findall(r"\[[^\]]*\]", s))))
        if ids and ids <= valid_ids:
            kept.append(s)
        elif s.strip():
            dropped += 1
    return " ".join(kept), dropped


def _ids(fids: str | None) -> str:
    """Worksheet fact ids as short labels (f3,f7) to match the letter's citations."""
    return ",".join(_short(x) for x in (fids or "").split(",") if x)


def _short(fid: str) -> str:
    return "f" + fid.rsplit(":f", 1)[-1]


def _fact_lines(facts: list[dict]) -> list[dict]:
    return [{"id": _short(f["fact_id"]), "field": f["field"], "claimed": f["claimed_value"],
             "observed": f["observed"], "state": f["state"], "source": f["source"], "fetched_at": f["fetched_at"]}
            for f in facts]


def _template(outcome: str, company: str, facts: list[dict], decision: dict, premium: int | None) -> Written:
    lines = _fact_lines(facts)
    reasons = []
    for r in decision["rules_fired"]:
        ids = ",".join(_short(f["fact_id"]) for f in r["facts"]) or (lines[0]["id"] if lines else "f1")
        reasons.append(f"{r['rule_id']}: {r['text']}{'; ' + r['detail'] if r.get('detail') else ''}. [{ids}]")
    ver = [x for x in lines if x["state"] == "verified"]
    body = (f"Thank you for the submission for {company}. "
            + " ".join(f"The {x['field'].replace('_', ' ')} of {x['claimed']} was confirmed by {x['source']}. "
                       f"[{x['id']}]" for x in ver))
    if outcome == "quote" and premium:
        body += (f" The illustrative annual premium is Rs {premium:,} on the worksheet attached. "
                 f"[{','.join(x['id'] for x in lines if x['field'] == 'headcount') or 'f1'}]")
    q = decision.get("question")
    email = (f"Hi, thanks for sending {company}. {q['text']} "
             f"[{_short(q['fact_id']) if q and q.get('fact_id') else (lines[0]['id'] if lines else 'f1')}]"
             if q else f"Hi, thanks for sending {company}. Our decision is attached. [{lines[0]['id'] if lines else 'f1'}]")
    return Written(reasons=reasons, letter_body=body, broker_email=email)


def _letter_md(outcome: str, company: str, body: str, ws: dict | None, quote_id: str, decision: dict) -> str:
    head = {"quote": "Quotation", "refer": "Referral notice", "decline": "Declinature"}[outcome]
    md = [f"# {head}: group health cover for {company}", "", f"Quote reference: {quote_id}", "",
          "**All rates in this letter are ILLUSTRATIVE and were made up for a demonstration. "
          "They are not an offer of insurance.**", "", body, ""]
    if ws:
        md += ["| Factor | Value | Fact | Note |", "| --- | --- | --- | --- |"]
        for r in ws["rows"]:
            md.append(f"| {r['factor']} | {r['value']} | {_ids(r.get('fact_id'))} | {r.get('note') or ''}"
                      f"{' (illustrative rate)' if r.get('illustrative') else ''} |")
        md += ["", f"**Illustrative annual premium: Rs {ws['premium_inr']:,}**", ""]
    md += ["Guideline rules applied: " + ", ".join(r["rule_id"] for r in decision["rules_fired"]), ""]
    return "\n".join(md)


@step("issue")
async def issue(ctx: StepContext) -> dict:
    conn, sid = ctx.conn, ctx.submission_id
    sub = conn.execute("SELECT * FROM submissions WHERE id=?", (sid,)).fetchone()
    revision = sub["revision"]
    existing = conn.execute(
        "SELECT q.quote_id, q.outcome, r.id AS record_id FROM quotes q JOIN records r USING (submission_id, revision) "
        "WHERE q.submission_id=? AND q.revision=?", (sid, revision),
    ).fetchone()
    if existing:
        return {"summary": f"Already issued as {existing['quote_id']}", **dict(existing)}
    decision, price_out, resolve_out, intake = (ctx.output("decide"), ctx.output("price"), ctx.output("resolve"),
                                                ctx.output("intake"))
    outcome, ws = decision["outcome"], price_out.get("worksheet")
    facts = facts_with_evidence(conn, sid)
    company_row = conn.execute("SELECT name FROM companies WHERE crustdata_company_id=?",
                               (resolve_out.get("company_id"),)).fetchone()
    company = (company_row["name"] if company_row else None) or sub["applicant_name"] or "the applicant"
    premium = ws["premium_inr"] if ws and outcome == "quote" else None
    key = sub["idempotency_key"]
    quote_id = f"q_{sha256_hex(key)[:16]}"
    if revision:
        quote_id += f"_{revision}"

    valid = {_short(f["fact_id"]) for f in facts}
    writer, dropped_total, llm_meta = "llm", 0, None
    try:
        payload = {"outcome": outcome, "company": company, "facts": _fact_lines(facts),
                   "rules_fired": [{"rule_id": r["rule_id"], "text": r["text"], "detail": r.get("detail"),
                                    "fact_ids": [_short(f["fact_id"]) for f in r["facts"]]}
                                   for r in decision["rules_fired"]],
                   "premium_inr_illustrative": premium, "question": decision.get("question")}
        written, meta = await llm.complete_json(
            purpose="write", prompt_version=prompts.WRITE_VERSION, system=prompts.WRITE_SYSTEM,
            user="Write: reasons (one per rule fired), letter_body (2 to 4 sentences to the broker), and "
                 "broker_email (a short draft; for a referral, ask the question). Data:\n" + json.dumps(payload),
            schema=Written, submission_id=sid)
        llm_meta = meta.as_dict()
    except llm.LLMError as e:
        written, writer = _template(outcome, company, facts, decision, premium), f"template ({e.kind})"
    reasons = []
    for r in written.reasons:
        t, d = keep_cited(r, valid)
        dropped_total += d
        if t:
            reasons.append({"text": t, "fact_ids": sorted(set(re.findall(r"f\d+", t)))})
    body, d1 = keep_cited(written.letter_body, valid)
    email, d2 = keep_cited(written.broker_email, valid)
    dropped_total += d1 + d2
    if not body or not reasons:  # the model cited nothing usable: fall back to the template words
        t = _template(outcome, company, facts, decision, premium)
        body = body or keep_cited(t.letter_body, valid)[0]
        email = email or keep_cited(t.broker_email, valid)[0]
        reasons = reasons or [{"text": keep_cited(x, valid)[0], "fact_ids": re.findall(r"f\d+", x)}
                              for x in t.reasons]
        writer += "+template"
    letter = _letter_md(outcome, company, body, ws, quote_id, decision)
    email_md = "DRAFT: not sent. Copy into your mail client.\n\n" + email

    issued_at = now_iso()
    rec_id = f"rec_{ulid()}"
    record = {
        "record_id": rec_id, "submission_id": sid, "quote_id": quote_id, "idempotency_key": key, "revision": revision,
        "company_id": resolve_out.get("company_id"), "resolution_method": resolve_out.get("method"),
        "facts": [{k: f.get(k) for k in ("fact_id", "field", "claimed_value", "state", "rule", "confidence",
                                         "observed", "source", "endpoint", "field_path", "fetched_at",
                                         "snapshot_hash", "url")} | {"provenance": f["provenance"]} for f in facts],
        "worksheet": ws, "decision": {"outcome": outcome, "rules_fired": decision["rules_fired"],
                                      "question": decision.get("question"), "score": decision.get("score")},
        "reasons": reasons, "security_notes": intake.get("security_notes", []),
        "llm_judgments": [dict(r) for r in conn.execute(
            "SELECT purpose, provider, model, prompt_version, mode, ok FROM llm_calls WHERE submission_id=? "
            "ORDER BY id", (sid,)).fetchall()],
        "writer": writer, "sentences_dropped_without_fact_id": dropped_total,
        "guidelines_version": rules.guidelines()["version"], "rates_version": rules.rates()["version"],
        "rates_illustrative": True, "chain_head": (ledger.chain(conn, sid) or [{"entry_hash": ledger.GENESIS}])[-1]
        ["entry_hash"], "issued_at": issued_at,
    }
    cj, digest, sig = signing.sign_record(record)
    status = {"quote": "quoted", "refer": "referred", "decline": "declined"}[outcome]

    def write(c: sqlite3.Connection) -> None:
        c.execute(
            "INSERT INTO quotes (submission_id, quote_id, outcome, worksheet_json, premium_inr, rates_version, "
            "guidelines_version, letter_md, broker_email_md, question_json, revision) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (sid, quote_id, outcome, json.dumps(ws), premium, record["rates_version"],
             record["guidelines_version"], letter, email_md, json.dumps(decision.get("question")), revision),
        )
        c.execute("INSERT INTO records VALUES (?,?,?,?,?,?)", (rec_id, sid, cj, digest, sig, issued_at))
        if revision:
            c.execute("UPDATE quotes SET superseded_by=? WHERE submission_id=? AND revision=?",
                      (quote_id, sid, revision - 1))
        c.execute("UPDATE submissions SET status=? WHERE id=?", (status, sid))
        ledger.append_entry(c, sid, "record", {"record_id": rec_id, "sha256": digest, "signature": sig})
        ledger.emit(c, sid, "issued", "issue", {"quote_id": quote_id, "record_id": rec_id, "outcome": outcome,
                                                "revision": revision})

    ctx.write(write)
    return {"summary": f"{outcome.title()} issued as {quote_id}", "quote_id": quote_id, "record_id": rec_id,
            "outcome": outcome, "writer": writer, "llm": llm_meta, "sentences_dropped": dropped_total}
