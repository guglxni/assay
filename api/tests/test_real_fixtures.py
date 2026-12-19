"""Checks against trimmed real Crustdata responses (api/tests/fixtures, fetched 2026-12-19)."""

import json
from pathlib import Path

from app.adapters.crustdata import parse_matches
from app.pipeline.verify import observe_crustdata

FX = Path(__file__).parent / "fixtures"


def company():
    return json.loads((FX / "crustdata_enrich_dexters.json").read_text())[0]["matches"][0]["company_data"]


def test_real_identify_parses_and_ranks_exact_match_first():
    data = json.loads((FX / "crustdata_identify_dexters_name.json").read_text())
    m = parse_matches(data)[0].matches
    assert m[0].company_data["crustdata_company_id"] == 1135896 and m[0].confidence_score == 1.0
    assert all(x.confidence_score < 1.0 for x in m[1:])


def test_real_enrich_field_paths():
    cd = company()
    assert observe_crustdata("headcount", "120", [], cd) == ("141", "headcount.total")
    assert observe_crustdata("founded_year", "2010", [], cd) == ("2010", "basic_info.year_founded")
    assert observe_crustdata("office", "Pune", [], cd)[1] == "locations.headquarters"
    assert observe_crustdata("office", "Nagpur", [], cd) == (None, None)  # absence is not evidence


def test_real_people_names_live_under_basic_profile():
    nm, path = observe_crustdata("director", "Dinesh Singh", [], company())
    assert nm == "Dinesh Singh" and path == "people.basic_profile.name"
