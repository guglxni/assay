import pytest

from app import pii, rules
from app.math.pricing import FactIn, ProhibitedFactorError, check_factors, price


def facts(state="verified"):
    return [FactIn("f1", "headcount", "120", state, 3, "142", "crustdata"),
            FactIn("f2", "industry", "logistics", "verified", 3, "Truck Transportation", "crustdata")]


def test_rates_use_no_prohibited_factor():
    g, r = rules.guidelines(), rules.rates()
    check_factors(r["rating_factors"], g["prohibited_rating_factors"])  # must not raise


@pytest.mark.parametrize("factor", ["gender", "health_condition", "religion", "caste", "Pregnancy"])
def test_pricing_refuses_prohibited_factor(factor):
    with pytest.raises(ProhibitedFactorError):
        price(facts(), 300000, rules.rates(), rules.guidelines(), extra_factors=[factor])


def test_prohibited_list_present():
    assert {"gender", "health_condition", "genetic_information"} <= set(rules.guidelines()["prohibited_rating_factors"])


def test_census_is_aggregated_not_stored():
    rows = [{"sheet": "Census", "row": i + 2, "cells": {"Employee Name": f"Person {i}", "DOB": "1990-05-01",
                                                       "Location": "Pune" if i % 2 else "Mumbai"}}
            for i in range(10)]
    agg = pii.census_aggregate(rows)
    assert agg["headcount"] == 10 and agg["locations"] == {"Pune": 5, "Mumbai": 5}
    assert "Person" not in str(agg)


def test_office_sheet_is_not_a_census():
    rows = [{"sheet": None, "row": 2, "cells": {"office_city": "Pune", "staff_count": "70"}}]
    assert pii.census_aggregate(rows) is None


def test_contact_details_and_ids_redacted():
    out = pii.redact_text("Call 9876543210 or mail hr@acme.in. PAN ABCDE1234F. Offices: Pune, Nagpur.")
    assert "9876543210" not in out and "hr@acme.in" not in out and "ABCDE1234F" not in out
    assert "Pune" in out and "Nagpur" in out


def test_differs_prices_on_higher_exposure_and_forces_referral():
    ws = price([FactIn("f1", "headcount", "100", "differs", 3, "200", "crustdata")], 300000, rules.rates(),
               rules.guidelines())
    assert ws.lives == 160 and ws.referral_forced  # max(100, 200 x 0.8)


CITY_TEXT = ("They have 120 employees across offices in Pune, Nagpur, Nashik, Aurangabad, Indore, Bhopal, "
             "Coimbatore, Visakhapatnam and Chakan.")


def test_person_names_redacted_but_cities_kept():
    text = ("Employee Rahul Sharma and Priya Nair asked about cover. " + CITY_TEXT +
            "\nDirector: Anil Shah\nRegards,\nRitika Menon")
    out = pii.redact_text(text)
    assert "Rahul Sharma" not in out and "Priya Nair" not in out and "Ritika Menon" not in out
    for city in ("Pune", "Nagpur", "Nashik", "Aurangabad", "Indore", "Bhopal", "Coimbatore", "Visakhapatnam",
                 "Chakan"):
        assert city in out, city
    assert "Anil Shah" in out  # director names are business information


def test_submission_cities_outside_the_list_are_kept():
    out = pii.redact_text("Third office: Ambernath, 12 staff. Fourth office: Lonavala.", {"Ambernath", "Lonavala"})
    assert "Ambernath" in out and "Lonavala" in out


def test_presidio_engine_is_active():
    assert pii.engine_name() == "presidio"
