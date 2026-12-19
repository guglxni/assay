"""Fault injection for the chaos suite. Faults come from ASSAY_FAULTS (comma list).

Known faults: crustdata_timeout, crustdata_429, crustdata_nonsense, crustdata_402,
llm_bad_key, llm_timeout, crash_in_verify, searxng_down, agent_tool_timeout,
agent_budget_exhausted, agent_bad_tool, agent_crash_after_tool.
"""

from __future__ import annotations

from contextvars import ContextVar

from .config import settings

# Per-task faults for the chaos runner (the live worker keeps reading ASSAY_FAULTS).
override: ContextVar[frozenset[str] | None] = ContextVar("faults_override", default=None)


def active(name: str) -> bool:
    o = override.get()
    return name in (o if o is not None else settings.faults)


class SimulatedCrash(Exception):
    """Raised to imitate a killed process: the step is left 'running' with no output."""
