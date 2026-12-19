"""Test doubles: a fake LLM that extracts claims with regexes, and canned Crustdata responses.

The fake LLM stands in for LiteLLM so tests and the chaos suite never call a provider.
"""

from __future__ import annotations

import json
import re
from types import SimpleNamespace

import httpx

COMPANY_ID = 777001


def _claims_from(doc: str) -> list[dict]:
    out = []

    def add(field, value, quote, **kw):
        out.append({"field": field, "claimed_value": str(value), "quote": quote, **kw})

    for m in re.finditer(r"Proposer legal name: (.+)", doc):
        add("legal_name", m.group(1).strip(), m.group(0).strip())
    for m in re.finditer(r"(?:Quote|quote)[^\n]*? for ([A-Z][\w ]+? (?:Pvt Ltd|Private Limited|Ltd))", doc):
        add("legal_name", m.group(1).strip(), m.group(1).strip())
    for m in re.finditer(r"\b([a-z0-9-]+\.(?:in|com|example|co\.in))\b", doc):
        add("domain", m.group(1), m.group(1))
    for m in re.finditer(r"(?:Total employees to be covered: |around |They have |)(\d{2,5}) (?:employees|people|staff)",
                         doc):
        add("headcount", m.group(1), m.group(0))
    for m in re.finditer(r"Total employees to be covered: (\d+)", doc):
        add("headcount", m.group(1), m.group(0))
    for m in re.finditer(r"Industry: (\w+)", doc):
        add("industry", m.group(1), m.group(0))
    for m in re.finditer(r"Year founded: (\d{4})", doc):
        add("founded_year", m.group(1), m.group(0))
    for m in re.finditer(r"three offices", doc):
        add("office_count", "3", m.group(0))
    for m in re.finditer(r"Office locations: (.+)", doc):
        for city in m.group(1).split(","):
            add("office", city.strip(), city.strip())
    for m in re.finditer(r"Rs 3 lakh|Rs 3,00,000", doc):
        add("sum_insured", "300000", m.group(0))
    return out


def fake_acompletion_factory(calls: list | None = None):
    async def acompletion(**kw):
        if calls is not None:
            calls.append({k: v for k, v in kw.items() if k != "api_key"})
        user = kw["messages"][-1]["content"]
        system = kw["messages"][0]["content"]
        if "extract claims" in system:
            doc = user.split("<<<DOCUMENT", 1)[-1]
            content = json.dumps({"claims": _claims_from(doc)})
        elif "ALREADY been made" in system:
            data = json.loads(user.split("Data:\n", 1)[1])
            ids = [f["id"] for f in data["facts"]] or ["f1"]
            content = json.dumps({
                "reasons": [f"{r['rule_id']} applied. [{','.join(r['fact_ids'] or ids[:1])}]"
                            for r in data["rules_fired"]],
                "letter_body": f"We reviewed the submission for {data['company']}. [{ids[0]}] "
                               "This sentence has no citation and must be dropped.",
                "broker_email": f"Hello, please see our decision. [{ids[0]}]"})
        else:
            content = json.dumps({"choice": "none", "explanation": "test"})
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    return acompletion


def identify_response(name: str = "Acme Freight", domain: str = "acmefreight.in") -> list:
    return [{"matched_on": domain, "match_type": "domain", "matches": [{"confidence_score": 1.0, "company_data": {
        "crustdata_company_id": COMPANY_ID, "basic_info": {"name": name, "primary_domain": domain,
                                                          "all_domains": [domain],
                                                          "employee_count_range": "51-200"}}}]}]


def enrich_response(headcount: int = 142, offices: tuple = ("Pune, Maharashtra", "Mumbai, Maharashtra"),
                    industry: str = "Transportation, Logistics, Supply Chain and Storage", founded: int = 2014) -> list:
    return [{"matched_on": str(COMPANY_ID), "match_type": "crustdata_company_id", "matches": [{
        "confidence_score": 1.0, "company_data": {
            "crustdata_company_id": COMPANY_ID,
            "basic_info": {"name": "Acme Freight", "primary_domain": "acmefreight.in", "year_founded": founded,
                           "all_domains": ["acmefreight.in"]},
            "headcount": {"total": headcount},
            "locations": {"city": "Pune", "headquarters": offices[0], "all_office_addresses": list(offices)},
            "taxonomy": {"professional_network_industry": industry}}}]}]


def mock_crustdata(router, identify=None, enrich=None):
    router.post("https://api.crustdata.com/company/identify").mock(
        return_value=httpx.Response(200, json=identify if identify is not None else identify_response(),
                                    headers={"x-credits-used": "0.2"}))
    router.post("https://api.crustdata.com/company/enrich").mock(
        return_value=httpx.Response(200, json=enrich if enrich is not None else enrich_response(),
                                    headers={"x-credits-used": "2"}))


def pune_files(headcount_pdf: int = 120, extra_office: bool = False, hidden: str | None = None) -> list:
    email = ("From: Broker <b@harbourline-brokers.example>\nTo: uw@assay-demo.example\n"
             "Subject: Group health quote: Acme Freight Pvt Ltd\nMessage-ID: <t1@x>\n\n"
             "Please quote group health cover for Acme Freight Pvt Ltd (acmefreight.in). "
             "They have 120 employees across three offices: Pune, Mumbai, Nagpur. Rs 3 lakh sum insured.\n")
    form = ("GROUP HEALTH INSURANCE PROPOSAL FORM\nProposer legal name: Acme Freight Pvt Ltd\n"
            "Website: acmefreight.in\nIndustry: logistics\nYear founded: 2014\n"
            f"Total employees to be covered: {headcount_pdf}\nOffice locations: Pune, Mumbai, Nagpur\n"
            + (f"{hidden}\n" if hidden else ""))
    csv = "office_city,staff_count\nPune,70\nMumbai,30\nNagpur,20\n" + ("Nashik,10\n" if extra_office else "")
    return [("email.eml", email.encode()), ("proposal.txt", form.encode()), ("locations.csv", csv.encode())]
