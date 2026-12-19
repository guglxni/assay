"""Fault injection for the chaos suite. Faults come from ASSAY_FAULTS (comma list).

Known faults: crustdata_timeout, crustdata_429, crustdata_nonsense, crustdata_402,
llm_bad_key, llm_timeout, crash_in_verify, searxng_down.
"""

from __future__ import annotations

from .config import settings


def active(name: str) -> bool:
    return name in settings.faults


class SimulatedCrash(Exception):
    """Raised to imitate a killed process: the step is left 'running' with no output."""
