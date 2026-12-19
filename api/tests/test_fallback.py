import httpx
import respx

from app.pipeline import fallback


class Ctx:
    submission_id = "sub_t"

    def emit(self, *a):
        pass


GLEIF = {"data": [{"id": "335800B3DMF9XUWO6A05", "attributes": {
    "entity": {"legalName": {"name": "ACME FREIGHT PRIVATE LIMITED", "language": "en"},
               "legalAddress": {"city": "PUNE"}, "headquartersAddress": {"city": "PUNE"}},
    "registration": {"lastUpdateDate": "2026-11-04T05:56:18Z"}}}]}


@respx.mock
async def test_gleif_confirms_legal_name_and_registered_city():
    respx.get("https://api.gleif.org/api/v1/lei-records").mock(return_value=httpx.Response(200, json=GLEIF))
    out = await fallback.gleif(Ctx(), "legal_name", "Acme Freight Pvt Ltd", "Acme Freight Pvt Ltd")
    assert out and out[0]["source"] == "gleif" and out[0]["weight"] == 0.95
    out = await fallback.gleif(Ctx(), "office", "Pune", "Acme Freight Pvt Ltd")
    assert out and out[0]["field_path"] == "entity.legalAddress.city"


@respx.mock
async def test_gleif_ignores_other_companies():
    respx.get("https://api.gleif.org/api/v1/lei-records").mock(return_value=httpx.Response(200, json=GLEIF))
    assert await fallback.gleif(Ctx(), "legal_name", "Zylvoxa Movers", "Zylvoxa Movers") == []


@respx.mock
async def test_company_site_quotes_sentence():
    page = "<html><body><p>Acme Freight was founded in 2014. We run offices in Pune and Nagpur.</p></body></html>"
    respx.get(url__regex=r"https://acme\.in.*").mock(
        return_value=httpx.Response(200, text=page, headers={"content-type": "text/html"}))
    out = await fallback.company_site(Ctx(), "office", "Nagpur", "acme.in")
    assert out and "Nagpur" in out[0]["support_quote"] and out[0]["weight"] == 0.75
    out = await fallback.company_site(Ctx(), "founded_year", "2014", "acme.in")
    assert out[0]["value"] == "2014"


async def test_safe_judgment_needs_verbatim_quote(monkeypatch):
    async def fake(**kw):
        return fallback.Judgment(verdict="supports", quote="They have 900 staff.", value="900"), None
    monkeypatch.setattr(fallback.llm, "complete_json", fake)
    assert await fallback._judge(Ctx(), "headcount", "120", "Acme", "Acme employs 120 people.") is None
