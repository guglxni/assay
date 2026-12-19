"""The failure cases from docs/TESTING.md. Same code as POST /api/chaos/run."""

import pytest

from app import chaos
from app.main import _load_pipeline


@pytest.fixture(autouse=True)
def wired(monkeypatch):
    _load_pipeline()
    from app.adapters import crustdata
    monkeypatch.setattr(crustdata, "_wait", lambda rs: 0.01 if rs.outcome.exception().__class__.__name__ ==
                        "CrustdataError" else 0)


@pytest.mark.parametrize("name,injected,expected,fn", chaos.CASES, ids=[c[0] for c in chaos.CASES])
async def test_case(name, injected, expected, fn):
    passed, detail = await fn()
    assert passed, detail
