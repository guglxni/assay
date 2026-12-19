from datetime import UTC, datetime, timedelta

from app.math.claimscore import scores
from app.math.confidence import agrees, confidence, rel_diff
from app.math.match import clean_name, registrable, score
from app.math.states import Obs, assign_state

TOL = {"headcount": 0.2, "founded_year": 1, "office_count": 0}
NOW = datetime(2026, 12, 19, tzinfo=UTC)
FRESH = (NOW - timedelta(days=1)).isoformat().replace("+00:00", "Z")
OLD = (NOW - timedelta(days=200)).isoformat().replace("+00:00", "Z")


def test_rel_diff_and_tolerance():
    assert round(rel_diff(120, 142), 3) == 0.155
    assert agrees("headcount", "120", "142", TOL) and not agrees("headcount", "100", "142", TOL)
    assert agrees("industry", "logistics", "Truck Transportation", TOL)
    assert not agrees("industry", "logistics", "Software Development", TOL)


def test_confidence_halves_each_half_life():
    assert abs(confidence(0.9, (NOW - timedelta(days=180)).isoformat(), 180, NOW) - 0.45) < 0.01


def st(claimed, obs, field="headcount"):
    return assign_state(field, claimed, obs, TOL, 90, now=NOW)[:2]


def test_five_states_in_order():
    assert st("120", []) == ("unverifiable", 1)
    assert st("120", [Obs("a", "web", "120", FRESH, 0.4)]) == ("unverifiable", 1)
    assert st("120", [Obs("a", "crustdata", "142", OLD, 0.9)]) == ("stale", 2)
    assert st("120", [Obs("a", "crustdata", "142", FRESH, 0.9), Obs("b", "gleif", "300", FRESH, 0.8)]) == \
        ("conflicting", 3)
    assert st("120", [Obs("a", "crustdata", "142", FRESH, 0.9)]) == ("verified", 4)
    assert st("80", [Obs("a", "crustdata", "142", FRESH, 0.9)]) == ("differs", 5)


def test_scores():
    s = scores([{"state": "verified", "material": 3}, {"state": "unverifiable", "material": 1}])
    assert s["verified"] == 1 and s["total"] == 2 and s["materiality_weighted"] == 0.75


def test_match_scoring():
    assert clean_name("Acme Freight Private Limited") == "acme freight"
    assert registrable("https://www.acme.co.in/about") == "acme.co.in"
    s = score("Acme Freight Pvt Ltd", "acme.co.in", "Pune", "Acme Freight", ["acme.co.in"], '{"city": "Pune"}')
    assert s["score"] == 1.0


def test_name_only_score_is_renormalised():
    s = score("Acme Freight Pvt Ltd", None, None, "Acme Freight", ["acmefreight.in"], "")
    assert s["domain_match"] is None and s["score"] == round(0.5 / 0.7, 3)
