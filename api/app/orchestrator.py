"""Step runner: runs the first step not done, persists, repeats. Resumes on boot.

A step is `async def step(ctx) -> dict`. It may read the ledger and call
adapters freely, but it records its writes with ctx.write(fn). The runner then
applies those writes, stores the output, marks the step done and appends a
hash-chain entry in ONE transaction. A crash before that commit leaves the step
'running' with nothing half-written, and the next boot runs it again (adapters
hit the cache first, so credits are not spent twice).
"""

from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from . import faults, ledger, llmconfig
from .secrets import redact
from .util import now_iso

log = logging.getLogger("assay.orchestrator")

StepFn = Callable[["StepContext"], Awaitable[dict]]
REGISTRY: dict[str, StepFn] = {}


def step(name: str):
    def deco(fn: StepFn) -> StepFn:
        REGISTRY[name] = fn
        return fn

    return deco


class StepFailed(Exception):
    """A step stopped with a reason the underwriter should see (not a crash)."""


@dataclass
class StepContext:
    submission_id: str
    step: str
    conn: sqlite3.Connection
    _writes: list[Callable[[sqlite3.Connection], None]] = field(default_factory=list)

    def write(self, fn: Callable[[sqlite3.Connection], None]) -> None:
        self._writes.append(fn)

    def emit(self, type_: str, data: dict) -> None:
        """Live progress event, written immediately (not part of the step transaction)."""
        ledger.emit(self.conn, self.submission_id, type_, self.step, data)

    def output(self, name: str) -> dict:
        return ledger.step_output(self.conn, self.submission_id, name)

    @property
    def llm(self) -> llmconfig.LLMConfig | None:
        return llmconfig.resolve(self.submission_id)


_locks: dict[str, asyncio.Lock] = {}


async def run_submission(submission_id: str, conn: sqlite3.Connection | None = None) -> str:
    """Run every unfinished step in order. Returns the final submission status."""
    conn = conn or ledger.db()
    lock = _locks.setdefault(submission_id, asyncio.Lock())
    async with lock:
        try:
            for name in ledger.STEPS:
                rows = ledger.step_rows(conn, submission_id)
                if rows[name]["status"] == "done":
                    continue
                fn = REGISTRY.get(name)
                if fn is None:
                    break  # pipeline not wired past this point yet
                ok = await _run_step(conn, submission_id, name, fn)
                if not ok:
                    break
        finally:
            llmconfig.release(submission_id)
        row = conn.execute("SELECT status FROM submissions WHERE id=?", (submission_id,)).fetchone()
        return row["status"] if row else "missing"


async def _run_step(conn: sqlite3.Connection, submission_id: str, name: str, fn: StepFn) -> bool:
    with ledger.tx(conn):
        conn.execute(
            "UPDATE steps SET status='running', attempt=attempt+1, started_at=?, error=NULL "
            "WHERE submission_id=? AND name=?",
            (now_iso(), submission_id, name),
        )
        conn.execute("UPDATE submissions SET status='running' WHERE id=? AND status IN ('received','failed')",
                     (submission_id,))
        ledger.emit(conn, submission_id, "step_started", name, {})
    ctx = StepContext(submission_id, name, conn)
    try:
        if name == "verify" and faults.active("crash_in_verify"):
            raise faults.SimulatedCrash("simulated kill during verify")
        output = await fn(ctx)
        with ledger.tx(conn):
            for w in ctx._writes:
                w(conn)
            out_json = json.dumps(output, default=str)
            conn.execute(
                "UPDATE steps SET status='done', finished_at=?, output_json=? WHERE submission_id=? AND name=?",
                (now_iso(), out_json, submission_id, name),
            )
            ledger.append_entry(conn, submission_id, f"step:{name}", output)
            ledger.emit(conn, submission_id, "step_done", name, {"summary": output.get("summary")})
        return True
    except faults.SimulatedCrash:
        log.warning("simulated crash in %s for %s; step left running", name, submission_id)
        raise
    except Exception as e:  # noqa: BLE001 - every failure becomes a visible reason
        reason = redact(e if isinstance(e, StepFailed) else f"{type(e).__name__}: {e}")
        log.exception("step %s failed for %s", name, submission_id)
        with ledger.tx(conn):
            conn.execute(
                "UPDATE steps SET status='error', finished_at=?, error=? WHERE submission_id=? AND name=?",
                (now_iso(), reason, submission_id, name),
            )
            conn.execute("UPDATE submissions SET status='failed' WHERE id=?", (submission_id,))
            ledger.emit(conn, submission_id, "step_error", name, {"error": reason})
        return False


def reset_errors(conn: sqlite3.Connection, submission_id: str) -> None:
    """Explicit resume: errored steps go back to pending (output of done steps is kept)."""
    with ledger.tx(conn):
        conn.execute(
            "UPDATE steps SET status='pending' WHERE submission_id=? AND status IN ('error','running')",
            (submission_id,),
        )


class Worker:
    """Single async worker loop fed by a queue; resumes unfinished work on start."""

    def __init__(self) -> None:
        self.queue: asyncio.Queue[str] = asyncio.Queue()
        self.task: asyncio.Task | None = None

    def enqueue(self, submission_id: str) -> None:
        self.queue.put_nowait(submission_id)

    async def start(self) -> list[str]:
        resumed = ledger.unfinished_submissions(ledger.db())
        for sid in resumed:
            log.info("resuming %s on boot", sid)
            self.enqueue(sid)
        self.task = asyncio.create_task(self._loop())
        return resumed

    async def stop(self) -> None:
        if self.task:
            self.task.cancel()

    async def _loop(self) -> None:
        while True:
            sid = await self.queue.get()
            try:
                await run_submission(sid)
            except faults.SimulatedCrash:
                pass  # left running on purpose; picked up by resume
            except Exception:  # noqa: BLE001
                log.exception("worker error on %s", sid)


worker = Worker()
