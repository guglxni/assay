"""Ed25519 signing of decision records (MATH.md section 11). Key file lives outside the repo."""

from __future__ import annotations

import base64
import os
from functools import lru_cache
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

from .config import settings
from .util import canonical_json, sha256_hex


def _load(path: str) -> Ed25519PrivateKey:
    p = Path(path)
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        key = Ed25519PrivateKey.generate()
        p.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                        serialization.NoEncryption()))
        os.chmod(p, 0o600)
        return key
    return serialization.load_pem_private_key(p.read_bytes(), password=None)  # type: ignore[return-value]


@lru_cache(maxsize=4)
def _key(path: str) -> Ed25519PrivateKey:
    return _load(path)


def private_key() -> Ed25519PrivateKey:
    return _key(settings.signing_key_path)


def public_key_b64() -> str:
    raw = private_key().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode()


def sign_record(record: dict) -> tuple[str, str, str]:
    """Returns (canonical_json, sha256_hex, signature_b64). The signature covers SHA-256(record)."""
    cj = canonical_json(record)
    digest = sha256_hex(cj)
    sig = private_key().sign(bytes.fromhex(digest))
    return cj, digest, base64.b64encode(sig).decode()


def verify_record(record: dict | str, signature_b64: str, public_b64: str | None = None) -> dict:
    cj = record if isinstance(record, str) else canonical_json(record)
    digest = sha256_hex(cj)
    pub = Ed25519PublicKey.from_public_bytes(base64.b64decode(public_b64 or public_key_b64()))
    try:
        pub.verify(base64.b64decode(signature_b64), bytes.fromhex(digest))
        return {"valid": True, "sha256": digest}
    except (InvalidSignature, ValueError):
        return {"valid": False, "sha256": digest}
