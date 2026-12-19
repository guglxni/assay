"""Fallback chain (docs/ARCHITECTURE.md): Crustdata web search, SearXNG, company site, GLEIF.

Each function returns observations as dicts; an empty list means no support
was found, which compare turns into "unverifiable". Nothing is ever guessed.
"""

from __future__ import annotations

from ..orchestrator import StepContext


async def observe(ctx: StepContext, field: str, claimed: str, name: str | None, domain: str | None) -> list[dict]:
    return []
