import logging
from types import SimpleNamespace

import pytest
from pydantic import BaseModel

from app import ledger, llmconfig
from app.adapters import llm

USER_KEY = "sk-user-byok-ABCDEFGHIJKLMNOPQRSTUV"


class Out(BaseModel):
    value: int


def _resp(text):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text))])


@pytest.fixture
def fake(monkeypatch):
    calls = []

    async def acompletion(**kw):
        calls.append(kw)
        return _resp(calls_out.pop(0))

    calls_out: list[str] = []
    monkeypatch.setattr(llm, "_acompletion", acompletion)
    return calls, calls_out


def _bind(sid="sub_x", key=USER_KEY, model="openai/gpt-4o-mini"):
    llmconfig.bind(sid, llmconfig.from_headers({"x-assay-llm-model": model, "x-assay-llm-key": key}))
    return sid


async def test_byok_key_wins_and_is_passed_as_api_key(fake, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "llm_model", "groq/llama")
    monkeypatch.setattr(settings, "llm_api_key", "server-key-123456")
    calls, outs = fake
    outs.append('{"value": 3}')
    out, meta = await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out,
                                        submission_id=_bind())
    assert out.value == 3 and calls[0]["api_key"] == USER_KEY and calls[0]["model"] == "openai/gpt-4o-mini"
    assert meta.as_dict()["key_source"] == "user"
    llmconfig.release("sub_x")


async def test_server_default_when_no_user_key(fake, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "llm_model", "groq/llama-3.1-8b-instant")
    monkeypatch.setattr(settings, "llm_api_key", "server-key-123456")
    _, outs = fake
    outs.append('{"value": 1}')
    _, meta = await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out,
                                      submission_id="sub_none")
    assert meta.source == "server"


async def test_not_configured():
    with pytest.raises(llm.LLMNotConfigured):
        await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out)


async def test_json_mode_repair_retry(fake, monkeypatch):
    monkeypatch.setattr(llm, "_supports_schema", lambda m: False)
    calls, outs = fake
    outs += ['{"value": "many"}', '```json\n{"value": 7}\n```']
    out, meta = await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out,
                                        submission_id=_bind())
    assert out.value == 7 and meta.mode == "json_mode+repair" and len(calls) == 2
    assert calls[0]["response_format"] == {"type": "json_object"}
    llmconfig.release("sub_x")


async def test_schema_mode_when_supported(fake, monkeypatch):
    monkeypatch.setattr(llm, "_supports_schema", lambda m: True)
    calls, outs = fake
    outs.append('{"value": 2}')
    await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out,
                            submission_id=_bind())
    assert calls[0]["response_format"]["type"] == "json_schema"
    llmconfig.release("sub_x")


async def test_bad_key_is_redacted_everywhere(monkeypatch, caplog):
    monkeypatch.setenv("ASSAY_FAULTS", "llm_bad_key")
    sid = _bind()
    caplog.set_level(logging.DEBUG)
    with pytest.raises(llm.LLMError) as e:
        await llm.complete_json(purpose="t", prompt_version="v1", system="s", user="u", schema=Out,
                                submission_id=sid)
    assert e.value.kind == "bad_key" and USER_KEY not in str(e.value)
    dump = "\n".join(ledger.db().iterdump())
    assert USER_KEY not in dump and USER_KEY not in caplog.text
    row = ledger.db().execute("SELECT provider, model, prompt_version, ok FROM llm_calls").fetchone()
    assert tuple(row) == ("openai", "openai/gpt-4o-mini", "v1", 0)
    llmconfig.release(sid)


def test_redact_handles_tracebacks():
    from app.secrets import redact, register
    register(USER_KEY)
    assert USER_KEY not in redact(f"Traceback ... api_key='{USER_KEY}'")
    assert "[REDACTED]" in redact("Authorization: Bearer abcdefghijklmnopqrstuvwxyz")


async def test_daily_rate_limit_falls_back_to_next_server_model(monkeypatch):
    import litellm
    from pydantic import BaseModel

    from app.adapters import llm
    from app.config import settings

    class Out(BaseModel):
        ok: bool

    calls = []

    async def fake(**kw):
        calls.append(kw["model"])
        if kw["model"] == "groq/openai/gpt-oss-120b":
            raise litellm.RateLimitError(message="Rate limit reached on requests per day (RPD)",
                                         llm_provider="groq", model=kw["model"])
        from types import SimpleNamespace
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"ok": true}'))])

    monkeypatch.setattr(llm, "_acompletion", fake)
    monkeypatch.setattr(llm, "_supports_schema", lambda m: True)
    monkeypatch.setattr(settings, "llm_model", "groq/openai/gpt-oss-120b")
    monkeypatch.setattr(settings, "llm_api_key", "gsk_test_not_real")
    monkeypatch.setattr(settings, "llm_fallback_model", "groq/openai/gpt-oss-20b")
    out, meta = await llm.complete_json(purpose="t", prompt_version="v", system="s", user="u", schema=Out)
    assert out.ok and meta.model == "groq/openai/gpt-oss-20b"
    assert calls == ["groq/openai/gpt-oss-120b", "groq/openai/gpt-oss-20b"]  # no retries on a daily cap


async def test_strict_schema_rejection_retries_in_json_mode(monkeypatch):
    from types import SimpleNamespace

    import litellm
    from pydantic import BaseModel

    from app.adapters import llm
    from app.config import settings

    class Out(BaseModel):
        ok: bool

    formats = []

    async def fake(**kw):
        formats.append(kw["response_format"]["type"])
        if kw["response_format"]["type"] == "json_schema":
            raise litellm.BadRequestError(message="Failed to validate JSON. Please adjust your prompt.",
                                          llm_provider="groq", model=kw["model"])
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"ok": true}'))])

    monkeypatch.setattr(llm, "_acompletion", fake)
    monkeypatch.setattr(llm, "_supports_schema", lambda m: True)
    monkeypatch.setattr(settings, "llm_model", "groq/openai/gpt-oss-20b")
    monkeypatch.setattr(settings, "llm_api_key", "gsk_test_not_real")
    monkeypatch.setattr(settings, "llm_fallback_model", "")
    out, meta = await llm.complete_json(purpose="t", prompt_version="v", system="s", user="u", schema=Out)
    assert out.ok and formats == ["json_schema", "json_object"] and "schema_retry" in meta.mode
