"""Personal data minimisation at intake.

- Employee census sheets (names, dates of birth, ages) are reduced to
  aggregates: headcount, age bands and counts per location. Rows are never
  stored or logged.
- Free text goes through Microsoft Presidio (contact details, Indian IDs,
  card numbers, private person names). Names of directors and founders are
  business information (docs/SECURITY.md) and are kept. If Presidio or its
  spaCy model is unavailable, a regex fallback still removes contact details
  and ID numbers.
"""

from __future__ import annotations

import logging
import re
from datetime import date
from functools import lru_cache

log = logging.getLogger("assay.pii")

ENTITIES = ["EMAIL_ADDRESS", "PHONE_NUMBER", "CREDIT_CARD", "IBAN_CODE", "IN_PAN", "IN_AADHAAR",
            "IN_PASSPORT", "IN_VOTER", "PERSON"]
# The small spaCy model sometimes tags Indian place names as PERSON (NOTES.md 13:25). A place name is
# never redacted as a person: these, plus every city the submission itself lists as an office, are
# passed to Presidio as an allow-list and checked again on each PERSON hit.
INDIAN_PLACES = {
    "agra", "ahmedabad", "ajmer", "aligarh", "allahabad", "amravati", "amritsar", "aurangabad", "bangalore",
    "bareilly", "belgaum", "bengaluru", "bhavnagar", "bhilai", "bhiwandi", "bhopal", "bhubaneswar", "bikaner",
    "chandigarh", "chennai", "coimbatore", "cuttack", "dehradun", "delhi", "new delhi", "dhanbad", "durgapur",
    "erode", "faridabad", "firozabad", "gandhinagar", "ghaziabad", "goa", "gorakhpur", "gulbarga", "guntur",
    "gurgaon", "gurugram", "guwahati", "gwalior", "howrah", "hubli", "dharwad", "hyderabad", "indore",
    "jabalpur", "jaipur", "jalandhar", "jalgaon", "jammu", "jamnagar", "jamshedpur", "jhansi", "jodhpur",
    "kalyan", "kanpur", "kochi", "cochin", "kolhapur", "kolkata", "calcutta", "kota", "kozhikode", "lucknow",
    "ludhiana", "madurai", "malegaon", "mangalore", "mangaluru", "meerut", "mira bhayandar", "moradabad",
    "mumbai", "bombay", "mysore", "mysuru", "nagpur", "nanded", "nashik", "nasik", "navi mumbai", "nellore",
    "noida", "greater noida", "patna", "pimpri", "chinchwad", "pondicherry", "puducherry", "pune", "raipur",
    "rajkot", "ranchi", "rourkela", "salem", "sangli", "satara", "secunderabad", "siliguri", "solapur",
    "srinagar", "surat", "thane", "thiruvananthapuram", "trivandrum", "tiruchirappalli", "trichy",
    "tirupati", "tiruppur", "udaipur", "ujjain", "vadodara", "baroda", "varanasi", "vasai", "vijayawada",
    "visakhapatnam", "vizag", "warangal", "hosur", "manesar", "sriperumbudur", "chakan", "talegaon",
    "andhra pradesh", "assam", "bihar", "chhattisgarh", "gujarat", "haryana", "himachal pradesh",
    "jharkhand", "karnataka", "kerala", "madhya pradesh", "maharashtra", "odisha", "punjab", "rajasthan",
    "tamil nadu", "telangana", "uttar pradesh", "uttarakhand", "west bengal", "india",
}
BUSINESS_ROLE = re.compile(r"(director|founder|ceo|cto|cfo|managing|chairman|partner|proposer|broker)", re.I)
_FALLBACK = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "<EMAIL_ADDRESS>"),
    (re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)"), "<PHONE_NUMBER>"),
    (re.compile(r"\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b"), "<IN_AADHAAR>"),
    (re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"), "<IN_PAN>"),
]
CENSUS_NAME = re.compile(r"^(employee|member)?\s*(name|full name)$", re.I)
CENSUS_DOB = re.compile(r"(dob|date of birth|birth)", re.I)
CENSUS_AGE = re.compile(r"^age$", re.I)
CENSUS_LOC = re.compile(r"(location|city|office|branch)", re.I)
AGE_BANDS = [(18, 25), (26, 35), (36, 45), (46, 55), (56, 65), (66, 120)]


@lru_cache(maxsize=1)
def _engines():
    try:
        from presidio_analyzer import AnalyzerEngine
        from presidio_analyzer.nlp_engine import NlpEngineProvider
        from presidio_anonymizer import AnonymizerEngine

        provider = NlpEngineProvider(nlp_configuration={
            "nlp_engine_name": "spacy", "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}]})
        from presidio_analyzer.predefined_recognizers import (
            InAadhaarRecognizer,
            InPanRecognizer,
            InPassportRecognizer,
            InVoterRecognizer,
        )

        analyzer = AnalyzerEngine(nlp_engine=provider.create_engine(), supported_languages=["en"])
        for rec in (InPanRecognizer(), InAadhaarRecognizer(), InPassportRecognizer(), InVoterRecognizer()):
            analyzer.registry.add_recognizer(rec)
        return analyzer, AnonymizerEngine()
    except Exception as e:  # noqa: BLE001
        log.warning("Presidio unavailable (%s); using regex PII fallback", type(e).__name__)
        return None


def engine_name() -> str:
    return "presidio" if _engines() else "regex-fallback"


def _is_place(span: str, extra: set[str]) -> bool:
    words = re.sub(r"[^a-z ]", " ", span.lower()).split()
    if not words:
        return False
    joined = " ".join(words)
    places = INDIAN_PLACES | extra
    return joined in places or all(w in places for w in words)


def redact_text(text: str, known_places: set[str] | None = None) -> str:
    """Redact personal data. known_places: cities the submission lists as offices (never redacted)."""
    extra = {p.lower() for p in (known_places or set())}
    if not text.strip():
        return text
    eng = _engines()
    if eng is None:
        for pat, rep in _FALLBACK:
            text = pat.sub(rep, text)
        return text
    analyzer, anonymizer = eng
    allow = sorted({p.title() for p in INDIAN_PLACES | extra} | {p.upper() for p in INDIAN_PLACES | extra}
                   | INDIAN_PLACES | extra)
    results = analyzer.analyze(text=text, language="en", entities=ENTITIES, allow_list=allow)
    keep = []
    for r in results:
        if r.entity_type == "PERSON":
            if _is_place(text[r.start:r.end], extra):
                continue  # a place name is never a person
            line_start = text.rfind("\n", 0, r.start) + 1
            line = text[line_start:text.find("\n", r.end) if "\n" in text[r.end:] else len(text)]
            if BUSINESS_ROLE.search(line) or r.score < 0.6:
                continue  # director or founder names are business information; low-score hits skipped
        keep.append(r)
    from presidio_anonymizer.entities import OperatorConfig

    out = anonymizer.anonymize(text=text, analyzer_results=keep,
                               operators={"DEFAULT": OperatorConfig("replace", {"new_value": "<REDACTED>"})})
    redacted = out.text
    for pat, rep in _FALLBACK:  # belt and braces for Indian number formats
        redacted = pat.sub(rep, redacted)
    return redacted


def _age(value: str) -> int | None:
    v = value.strip()
    if v.isdigit():
        return int(v)
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", v) or re.match(r"(\d{2})[/-](\d{2})[/-](\d{4})", v)
    if not m:
        return None
    g = m.groups()
    y, mo, d = (int(g[0]), int(g[1]), int(g[2])) if len(g[0]) == 4 else (int(g[2]), int(g[1]), int(g[0]))
    try:
        born = date(y, mo, d)
    except ValueError:
        return None
    today = date.today()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def census_aggregate(rows: list[dict]) -> dict | None:
    """If rows look like an employee census, return aggregates only; else None."""
    if not rows:
        return None
    cols = list(rows[0]["cells"].keys())
    has_person = any(CENSUS_NAME.search(c) for c in cols) or any(CENSUS_DOB.search(c) for c in cols)
    if not has_person:
        return None
    age_col = next((c for c in cols if CENSUS_AGE.search(c)), None) or next(
        (c for c in cols if CENSUS_DOB.search(c)), None)
    loc_col = next((c for c in cols if CENSUS_LOC.search(c)), None)
    bands = {f"{a}-{b}": 0 for a, b in AGE_BANDS}
    bands["unknown"] = 0
    locs: dict[str, int] = {}
    for r in rows:
        age = _age(r["cells"].get(age_col, "")) if age_col else None
        band = next((f"{a}-{b}" for a, b in AGE_BANDS if age is not None and a <= age <= b), "unknown")
        bands[band] += 1
        if loc_col and r["cells"].get(loc_col):
            k = r["cells"][loc_col].strip().title()
            locs[k] = locs.get(k, 0) + 1
    return {"headcount": len(rows), "age_bands": {k: v for k, v in bands.items() if v}, "locations": locs,
            "note": "employee rows aggregated at intake; names and dates of birth were not stored"}
