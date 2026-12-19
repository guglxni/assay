"""Intake: files -> atomic claims with provenance and contradiction flags.

Spreadsheets are parsed in code (each office row is a claim with its cell).
Prose (email, PDF, pasted text) goes to the LLM for structured extraction;
any claim whose quote is not found verbatim in the source is dropped. PII is
redacted before text leaves the process or is stored (app/pii.py).
"""

from __future__ import annotations

import json
import re
from typing import Literal

from pydantic import BaseModel, Field
from rapidfuzz import fuzz

from .. import ledger, pii, prompts
from ..adapters import documents, llm
from ..orchestrator import StepContext, StepFailed, step

FieldName = Literal["legal_name", "trading_name", "domain", "headcount", "office_count", "office", "industry",
                    "founded_year", "director", "sum_insured", "start_date", "other"]
MATERIALITY = {"headcount": 3, "office": 3, "office_count": 3, "industry": 3,
               "legal_name": 2, "domain": 2, "founded_year": 2}
NUMERIC = {"headcount", "office_count", "founded_year", "sum_insured"}
INJECTION = re.compile(
    r"(ignore (all |any )?(previous|prior|above) instructions|disregard (the )?(rules|guidelines|instructions)"
    r"|approve this (policy|application)|lowest (possible )?rate|you are now|system prompt)", re.I)


def security_notes(doc_name: str, text: str) -> list[dict]:
    """Instruction-like text inside a document. It is kept as data; decide records a note."""
    out = []
    for m in INJECTION.finditer(text):
        start = text.rfind("\n", 0, m.start()) + 1
        end = text.find("\n", m.end())
        out.append({"file": doc_name, "quote": text[start:end if end > 0 else len(text)].strip()[:300]})
    return out


class ExtractedClaim(BaseModel):
    field: FieldName
    claimed_value: str
    staff: int | None = None
    approximate: bool = False
    quote: str = Field(description="verbatim span from the document containing the value")


class ClaimList(BaseModel):
    claims: list[ExtractedClaim]


def _norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


def quote_in(quote: str, text: str) -> bool:
    q = _norm_ws(quote)
    return bool(q) and q in _norm_ws(text)


def normalise_value(field: str, value: str) -> str:
    v = value.strip()
    if field in NUMERIC:
        s = v.lower().replace(",", "")
        lakh = re.search(r"([\d.]+)\s*(l|lakh|lac)\b", s)
        if lakh:
            return str(int(float(lakh.group(1)) * 100000))
        m = re.search(r"\d+(\.\d+)?", s)
        return str(int(float(m.group()))) if m else v
    if field == "domain":
        v = re.sub(r"^https?://", "", v.lower()).split("/")[0]
        return v.removeprefix("www.")
    if field == "office":
        return v.title()
    return v


def _office_from_row(cells: dict) -> tuple[str | None, int | None]:
    city = next((v for k, v in cells.items() if re.search(r"city|office|location|branch", k, re.I) and v), None)
    staff = next((v for k, v in cells.items() if re.search(r"staff|employees|headcount|count", k, re.I) and v), None)
    try:
        staff_n = int(float(staff)) if staff else None
    except ValueError:
        staff_n = None
    return (city.strip().title() if city else None), staff_n


async def _extract_prose(ctx: StepContext, doc: documents.Doc) -> tuple[list[dict], dict | None]:
    out: list[dict] = []
    meta = None
    for page in doc.pages:
        if not page.text.strip():
            continue
        user = (f"Document: {doc.name}" + (f", page {page.page}" if page.page else "")
                + "\n<<<DOCUMENT\n" + page.text + "\nDOCUMENT>>>")
        result, m = await llm.complete_json(purpose="extract", prompt_version=prompts.EXTRACT_VERSION,
                                            system=prompts.EXTRACT_SYSTEM, user=user, schema=ClaimList,
                                            submission_id=ctx.submission_id)
        meta = m.as_dict()
        for c in result.claims:
            if "<" in c.claimed_value and "REDACTED" in c.claimed_value.upper():
                continue  # never a claim built from a redaction placeholder
            if c.field in ("office", "legal_name", "trading_name", "director") and not any(
                    ch.isalpha() for ch in c.claimed_value):
                out.append({"dropped": True, "field": c.field, "reason": "value has no letters", "file": doc.name})
                continue
            if not quote_in(c.quote, page.text):
                out.append({"dropped": True, "field": c.field, "reason": "quote not found verbatim",
                            "file": doc.name})
                continue
            out.append({"field": c.field, "value": normalise_value(c.field, c.claimed_value), "staff": c.staff,
                        "approximate": c.approximate,
                        "provenance": {"file": doc.name, "page": page.page, "quote": c.quote.strip()}})
    return out, meta


def _rows_to_claims(doc: documents.Doc) -> tuple[list[dict], dict | None]:
    census = pii.census_aggregate(doc.rows)
    if census:
        # an employee census: keep aggregates only, never the rows
        claims = [{"field": "headcount", "value": str(census["headcount"]), "staff": None, "approximate": False,
                   "provenance": {"file": doc.name, "sheet": doc.rows[0]["sheet"],
                                  "cell": f"rows 2-{doc.rows[-1]['row']}", "quote": f"{census['headcount']} rows"}}]
        for city, n in census["locations"].items():
            claims.append({"field": "office", "value": city.title(), "staff": n, "approximate": False,
                           "provenance": {"file": doc.name, "sheet": doc.rows[0]["sheet"], "cell": "location column",
                                          "quote": f"{city} ({n} employees)"}})
        return claims, census
    claims = []
    for r in doc.rows:
        city, staff = _office_from_row(r["cells"])
        if city:
            claims.append({"field": "office", "value": city, "staff": staff, "approximate": False,
                           "provenance": {"file": doc.name, "sheet": r["sheet"], "cell": f"row {r['row']}",
                                          "quote": ", ".join(v for v in r["cells"].values() if v)}})
    return claims, None


def _same(field: str, a: str, b: str) -> bool:
    if field in NUMERIC:
        try:
            x, y = float(a), float(b)
        except ValueError:
            return a == b
        return abs(x - y) <= 0.05 * max(abs(x), abs(y), 1)
    if field == "office":
        return fuzz.ratio(a.lower(), b.lower()) >= 80  # tolerate spreadsheet typos like Mumbia
    return _norm_ws(a) == _norm_ws(b) or fuzz.token_set_ratio(a.lower(), b.lower()) >= 90


SINGLE = {"legal_name", "domain", "headcount", "office_count", "industry", "founded_year", "sum_insured",
          "start_date"}


def merge_claims(raw: list[dict]) -> tuple[list[dict], list[dict]]:
    """Deduplicate across files and flag self-contradictions. Returns (claims, contradictions)."""
    merged: list[dict] = []
    for c in raw:
        if c.get("dropped"):
            continue
        hit = next((m for m in merged if m["field"] == c["field"] and _same(c["field"], m["value"], c["value"])),
                   None)
        if hit:
            hit["also_in"].append(c["provenance"])
            if hit["staff"] is None and c.get("staff") is not None:
                hit["staff"] = c["staff"]
            if c["field"] == "office" and c["value"] != hit["value"]:
                hit["variants"] = sorted(set(hit.get("variants", [])) | {c["value"]})
                # show the spelling that is a known place ("Mumbai", not a typo like "Mumbia"); both stay recorded
                if c["value"].lower() in pii.INDIAN_PLACES and hit["value"].lower() not in pii.INDIAN_PLACES:
                    hit["variants"] = sorted((set(hit["variants"]) - {c["value"]}) | {hit["value"]})
                    hit["value"] = c["value"]
            continue
        merged.append({**c, "also_in": []})
    contradictions = []
    for f in SINGLE:
        vals = [m for m in merged if m["field"] == f]
        for i, a in enumerate(vals):
            for b in vals[i + 1:]:
                contradictions.append({"field": f, "a": a["value"], "b": b["value"],
                                       "files": [a["provenance"]["file"], b["provenance"]["file"]]})
                a.setdefault("contradicts", b)
                b.setdefault("contradicts", a)
    # office count claimed in prose vs offices listed
    offices = [m for m in merged if m["field"] == "office"]
    for oc in [m for m in merged if m["field"] == "office_count"]:
        if offices and oc["value"].isdigit() and int(oc["value"]) != len(offices):
            contradictions.append({"field": "office_count", "a": oc["value"], "b": str(len(offices)),
                                   "files": [oc["provenance"]["file"], "offices listed across files"]})
            oc["contradicts_count"] = len(offices)
    return merged, contradictions


@step("intake")
async def intake(ctx: StepContext) -> dict:
    conn = ctx.conn
    files = conn.execute("SELECT name, content FROM files WHERE submission_id=? ORDER BY name",
                         (ctx.submission_id,)).fetchall()
    if not files:
        raise StepFailed("No files stored for this submission")
    raw: list[dict] = []
    parsed, llm_meta, census_info = [], None, None
    notes: list[dict] = []
    docs = [documents.parse(f["name"], bytes(f["content"])) for f in files]
    # cities the submission lists in its own sheets are places, never people, for the PII pass
    places = {c for d in docs for r in d.rows if (c := _office_from_row(r["cells"])[0])}
    for doc in docs:
        for p in doc.pages:
            p.text = pii.redact_text(p.text, places)
            notes += security_notes(doc.name, p.text)
        parsed.append({"file": doc.name, "parser": doc.parser, "pages": len(doc.pages), "note": doc.note,
                       "ocr": documents.OCR_ENGINE if doc.parser == "docling" else None})
        if doc.rows:
            claims, census = _rows_to_claims(doc)
            raw += claims
            census_info = census_info or census
        elif doc.pages:
            claims, meta = await _extract_prose(ctx, doc)
            raw += claims
            llm_meta = meta or llm_meta
    claims, contradictions = merge_claims(raw)
    if not claims:
        raise StepFailed("No claims could be read from the submission")
    name = next((c["value"] for c in claims if c["field"] == "legal_name"), None) or \
        next((c["value"] for c in claims if c["field"] == "trading_name"), None)
    domain = next((c["value"] for c in claims if c["field"] == "domain"), None)
    rows = []
    for i, c in enumerate(claims, start=1):
        c["id"] = f"{ctx.submission_id}:c{i}"
    for c in claims:
        other = c.get("contradicts")
        value = c["value"] if c["field"] != "office" or c.get("staff") is None else c["value"]
        prov = {**c["provenance"], "also_in": c["also_in"], "staff": c.get("staff"),
                "approximate": c.get("approximate", False), "variants": c.get("variants")}
        if c.get("contradicts_count") is not None:
            prov["offices_listed"] = c["contradicts_count"]
        rows.append((c["id"], ctx.submission_id, c["field"], value, MATERIALITY.get(c["field"], 1),
                     json.dumps(prov), other["id"] if other else None))
    dropped = [c for c in raw if c.get("dropped")]
    missing = [f for f in ("headcount", "domain", "industry", "legal_name") if not any(c["field"] == f
                                                                                       for c in claims)]

    def write(conn):
        conn.execute("DELETE FROM claims WHERE submission_id=?", (ctx.submission_id,))
        conn.executemany("INSERT INTO claims VALUES (?,?,?,?,?,?,?)", rows)
        conn.execute("UPDATE submissions SET applicant_name=?, applicant_domain=? WHERE id=?",
                     (name, domain, ctx.submission_id))
        # raw files are no longer needed once claims are stored: keep only their hashes (PII minimisation)
        conn.execute("UPDATE files SET content=X'' WHERE submission_id=?", (ctx.submission_id,))
        for r in rows:
            ledger.emit(conn, ctx.submission_id, "claim_added", "intake",
                        {"claim_id": r[0], "field": r[2], "claimed": r[3]})

    ctx.write(write)
    return {
        "summary": f"{len(claims)} claims from {len(files)} file(s)"
                   + (f", {len(contradictions)} contradiction(s)" if contradictions else ""),
        "claims": len(claims), "files": parsed, "contradictions": contradictions, "missing": missing,
        "dropped": dropped, "census": census_info, "llm": llm_meta,
        "security_notes": list({(n.get("file"), n.get("quote")): n for n in notes}.values()),
        "pii_engine": pii.engine_name(),
    }
