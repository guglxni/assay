"""Test helpers: re-export the chaos fixtures and add a respx helper."""

import httpx

from app.chaos_fixtures import (  # noqa: F401
    COMPANY_ID,
    enrich_response,
    fake_acompletion_factory,
    identify_response,
    pune_files,
)


def mock_crustdata(router, identify=None, enrich=None):
    router.post("https://api.crustdata.com/company/identify").mock(
        return_value=httpx.Response(200, json=identify if identify is not None else identify_response(),
                                    headers={"x-credits-used": "0.2"}))
    router.post("https://api.crustdata.com/company/enrich").mock(
        return_value=httpx.Response(200, json=enrich if enrich is not None else enrich_response(),
                                    headers={"x-credits-used": "2"}))
