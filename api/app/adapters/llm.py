"""The only module that talks to an LLM. LiteLLM, so any provider works (BYOK).

complete_json() returns a validated Pydantic object plus metadata
{provider, model, prompt_version, mode}. Every call is recorded in llm_calls
(never the key, never the prompt). The key is passed to LiteLLM as api_key
and scrubbed from any error text.
"""

from __future__ import annotations

import json
import logging
import random
import re
from dataclasses import dataclass
from typing import TypeVar

import litellm
from pydantic import BaseModel, ValidationError
from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt

from .. import faults, ledger, llmconfig
from ..config import settings
from ..secrets import redact
from ..util import now_iso

log = logging.getLogger("assay.llm")
litellm.suppress_debug_info = True
litellm.drop_params = True  # providers that do not accept temperature etc. still work

T = TypeVar("T", bound=BaseModel)
_acompletion = litellm.acompletion  # patched in tests
# Chaos runner: a fake completion function for one task only.
from contextvars import ContextVar  # noqa: E402

acompletion_override: ContextVar = ContextVar("acompletion_override", default=None)


class LLMError(Exception):
    """Visible reason for a failed LLM step. Message is already redacted."""

    def __init__(self, message: str, kind: str = "error"):
        super().__init__(redact(message))
        self.kind = kind


class LLMNotConfigured(LLMError):
    def __init__(self):
        super().__init__("LLM key needed: add your provider, model and key in Settings, then press Resume",
                         "not_configured")


@dataclass
class LLMMeta:
    provider: str
    model: str
    prompt_version: str
    mode: str
    source: str

    def as_dict(self) -> dict:
        return {"provider": self.provider, "model": self.model, "prompt_version": self.prompt_version,
                "mode": self.mode, "key_source": self.source}


def _daily_quota(e: BaseException) -> bool:
    return isinstance(e, litellm.RateLimitError) and "per day" in str(e).lower()


def _retryable(e: BaseException) -> bool:
    if _daily_quota(e):
        return False  # a daily cap does not clear in seconds: move to the fallback model instead
    return isinstance(e, litellm.Timeout | litellm.RateLimitError | litellm.APIConnectionError
                      | litellm.InternalServerError | litellm.ServiceUnavailableError)


def _wait(rs) -> float:
    """Jittered backoff. On a provider rate limit (free tiers such as Groq allow a few requests a minute),
    honour its retry-after header, capped at 30 s."""
    e = rs.outcome.exception() if rs.outcome else None
    if isinstance(e, litellm.RateLimitError):
        headers = getattr(getattr(e, "response", None), "headers", None) or {}
        try:
            after = float(headers.get("retry-after") or 0)
        except (TypeError, ValueError):
            after = 0.0
        return min(max(after, 2.0 * rs.attempt_number), 30.0) + random.random()
    return min(0.5 * 2 ** (rs.attempt_number - 1), 4.0) * (0.5 + random.random())


def _supports_schema(model: str) -> bool:
    try:
        return bool(litellm.supports_response_schema(model=model))
    except Exception:  # noqa: BLE001 - unknown models: fall back to JSON mode
        return False


def _record(submission_id: str | None, purpose: str, meta: LLMMeta, ok: bool, error: str | None) -> None:
    with ledger.tx():
        ledger.db().execute(
            "INSERT INTO llm_calls(submission_id, purpose, provider, model, prompt_version, mode, ok, error, at) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            (submission_id, purpose, meta.provider, meta.model, meta.prompt_version, meta.mode, int(ok),
             redact(error) if error else None, now_iso()),
        )


def _extract_json(text: str) -> str:
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if fence:
        return fence.group(1).strip()
    start = min([i for i in (text.find("{"), text.find("[")) if i >= 0], default=0)
    return text[start:]


async def _call(cfg: llmconfig.LLMConfig, messages: list[dict], response_format: dict) -> str:
    if faults.active("llm_bad_key"):
        raise litellm.AuthenticationError(message=f"Incorrect API key provided: {cfg.api_key}",
                                          llm_provider=cfg.provider, model=cfg.model)
    if faults.active("llm_timeout"):
        raise litellm.Timeout(message="injected timeout", model=cfg.model, llm_provider=cfg.provider)
    async for attempt in AsyncRetrying(stop=stop_after_attempt(5), wait=_wait,
                                       retry=retry_if_exception(_retryable), reraise=True):
        with attempt:
            fn = acompletion_override.get() or _acompletion
            resp = await fn(model=cfg.model, api_key=cfg.api_key, messages=messages,
                                      temperature=0, timeout=60, response_format=response_format)
            return resp.choices[0].message.content or ""
    raise AssertionError("unreachable")


class _RateLimited(LLMError):
    pass


async def complete_json(*, purpose: str, prompt_version: str, system: str, user: str, schema: type[T],
                        submission_id: str | None = None) -> tuple[T, LLMMeta]:
    cfg = llmconfig.resolve(submission_id)
    if cfg is None or not cfg.model:
        raise LLMNotConfigured()
    # Server default only: when the provider rate-limits the default model, try LLM_FALLBACK_MODEL (comma list)
    # with the same key. A user's own model choice is never swapped silently.
    chain = [cfg]
    if cfg.source == "server":
        chain += [llmconfig.LLMConfig(m.strip(), cfg.api_key, "server")
                  for m in settings.llm_fallback_model.split(",") if m.strip()]
    for i, c in enumerate(chain):
        try:
            return await _complete(c, purpose, prompt_version, system, user, schema, submission_id)
        except _RateLimited:
            if i == len(chain) - 1:
                raise
            log.warning("LLM %s rate limited; falling back to %s", c.model, chain[i + 1].model)
    raise AssertionError("unreachable")


async def _complete(cfg: llmconfig.LLMConfig, purpose: str, prompt_version: str, system: str, user: str,
                    schema: type[T], submission_id: str | None) -> tuple[T, LLMMeta]:
    use_schema = _supports_schema(cfg.model)
    meta = LLMMeta(cfg.provider, cfg.model, prompt_version, "json_schema" if use_schema else "json_mode", cfg.source)
    json_schema = schema.model_json_schema()
    if use_schema:
        response_format = {"type": "json_schema",
                           "json_schema": {"name": schema.__name__, "schema": json_schema, "strict": False}}
        sys_msg = system
    else:
        response_format = {"type": "json_object"}
        sys_msg = f"{system}\n\nReply with one JSON object only, matching this JSON schema:\n{json.dumps(json_schema)}"
    messages = [{"role": "system", "content": sys_msg}, {"role": "user", "content": user}]
    try:
        try:
            text = await _call(cfg, messages, response_format)
        except litellm.BadRequestError as e:
            if not (use_schema and "validate json" in str(e).lower()):
                raise
            # The provider's strict schema check rejected the output: retry once in plain JSON mode.
            meta.mode = "json_mode+schema_retry"
            response_format = {"type": "json_object"}
            messages = [{"role": "system", "content": f"{system}\n\nReply with one JSON object only, matching this "
                                                      f"JSON schema:\n{json.dumps(json_schema)}"},
                        {"role": "user", "content": user}]
            text = await _call(cfg, messages, response_format)
        try:
            out = schema.model_validate_json(_extract_json(text))
        except ValidationError as ve:
            # one repair retry: send the validation error back
            messages += [{"role": "assistant", "content": text},
                         {"role": "user", "content": f"That JSON did not validate: {str(ve)[:800]}. "
                                                     "Reply with corrected JSON only."}]
            meta.mode += "+repair"
            text = await _call(cfg, messages, response_format)
            out = schema.model_validate_json(_extract_json(text))
    except litellm.AuthenticationError:
        _record(submission_id, purpose, meta, False, "auth")
        raise LLMError(f"LLM key rejected by provider ({cfg.provider}). Check it in Settings.", "bad_key") from None
    except ValidationError as e:
        _record(submission_id, purpose, meta, False, "invalid_json")
        raise LLMError(f"LLM output did not match the schema after one repair: {str(e)[:200]}", "invalid") from None
    except (litellm.RateLimitError, litellm.BadRequestError) as e:
        _record(submission_id, purpose, meta, False, "rate_limit" if isinstance(e, litellm.RateLimitError) else "bad_request")
        raise _RateLimited(f"LLM rate limit at the provider ({cfg.model}): {redact(e)[:200]}", "provider") from None
    except Exception as e:  # noqa: BLE001 - timeouts, provider errors
        _record(submission_id, purpose, meta, False, type(e).__name__)
        raise LLMError(f"LLM call failed ({type(e).__name__}): {redact(e)[:200]}", "provider") from None
    _record(submission_id, purpose, meta, True, None)
    return out, meta
