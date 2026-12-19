import os

import pytest

os.environ.setdefault("ASSAY_OFFLINE", "1")
os.environ["CRUSTDATA_API_KEY"] = os.environ.get("CRUSTDATA_API_KEY_TEST", "test-crustdata-key-000")
os.environ["LLM_MODEL"] = ""
os.environ["LLM_API_KEY"] = ""


@pytest.fixture(autouse=True)
def fresh_db(tmp_path, monkeypatch):
    from app import ledger
    from app.config import settings

    monkeypatch.setattr(settings, "db_path", str(tmp_path / "test.db"))
    monkeypatch.setattr(settings, "signing_key_path", str(tmp_path / "ed25519.key"))
    monkeypatch.setattr(settings, "crustdata_api_key", "test-crustdata-key-000")
    monkeypatch.setattr(settings, "llm_model", "")
    monkeypatch.setattr(settings, "llm_api_key", "")
    monkeypatch.delenv("ASSAY_FAULTS", raising=False)
    ledger.reset_connection()
    yield
    ledger.reset_connection()
