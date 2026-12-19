"""Keep keys out of logs, errors, the ledger and SSE events.

Every secret the process sees (Crustdata key, server LLM key, each user BYOK
key while its run is live) is registered here, and redact() replaces it in any
text before that text is logged or stored.
"""

from __future__ import annotations

import logging
import re
import threading

_lock = threading.Lock()
_secrets: set[str] = set()
# Common key shapes, as a second line of defence for keys we never saw directly.
_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_\-]{16,}"),
    re.compile(r"sk-ant-[A-Za-z0-9_\-]{16,}"),
    re.compile(r"AIza[0-9A-Za-z_\-]{30,}"),
    re.compile(r"gsk_[A-Za-z0-9]{20,}"),
    re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{16,}"),
]
REDACTED = "[REDACTED]"


def register(secret: str | None) -> None:
    if secret and len(secret) >= 6:
        with _lock:
            _secrets.add(secret)


def forget(secret: str | None) -> None:
    with _lock:
        _secrets.discard(secret or "")


def redact(text: object) -> str:
    s = str(text)
    with _lock:
        known = sorted(_secrets, key=len, reverse=True)
    for k in known:
        s = s.replace(k, REDACTED)
    for p in _PATTERNS:
        s = p.sub(lambda m: (m.group(1) if m.groups() else "") + REDACTED, s)
    return s


class RedactFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = redact(record.getMessage())
        record.args = ()
        if record.exc_info:
            # Render the traceback now, redacted, and drop the raw exception.
            formatter = logging.Formatter()
            record.exc_text = redact(formatter.formatException(record.exc_info))
            record.exc_info = None
        return True


def install_log_redaction() -> None:
    root = logging.getLogger()
    for h in root.handlers or []:
        h.addFilter(RedactFilter())
    root.addFilter(RedactFilter())
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access", "LiteLLM", "httpx", "fastapi"):
        logging.getLogger(name).addFilter(RedactFilter())
