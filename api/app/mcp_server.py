"""Expose the persisted underwriting pipeline over MCP Streamable HTTP."""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any

from fastapi import FastAPI, HTTPException
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import Field, StringConstraints
from starlette.requests import Request
from starlette.types import Receive, Scope, Send

from . import ledger, llmconfig, orchestrator
from .config import settings
from .view import submission_view

ClaimText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250, pattern=r"^[^\x00-\x1f\x7f]+$")
]
PositiveCount = Annotated[int, Field(strict=True, gt=0)]
Offices = PositiveCount | Annotated[list[ClaimText], Field(min_length=1, max_length=50)]
ToolResult = dict[str, Any]
WAIT_SECONDS = 45


def _submission_text(
    company_name: str, domain: str | None, headcount: int | None, offices: int | list[str] | None,
    industry: str | None,
) -> bytes:
    fields: dict[str, str | int | None] = {
        "Proposer company name": company_name,
        "Website": domain,
        "Total employees to be covered": headcount,
        "Office count": offices if isinstance(offices, int) else None,
        "Industry": industry,
    }
    lines = [f"{field}: {value}" for field, value in fields.items() if value is not None]
    if isinstance(offices, list):
        lines.extend(f"Office city: {city}" for city in offices)
    return "\n".join(lines).encode()


async def _wait_for_submission(conn: sqlite3.Connection, sid: str) -> None:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + WAIT_SECONDS
    while loop.time() < deadline:
        status = conn.execute("SELECT status FROM submissions WHERE id=?", (sid,)).fetchone()["status"]
        if status not in {"received", "running"}:
            return
        await asyncio.sleep(0.2)


def _errors(conn: sqlite3.Connection, sid: str) -> list[ToolResult]:
    resolve_errors = ledger.step_output(conn, sid, "resolve").get("errors", [])
    return [{"type": "source_error", "step": "resolve", "source": "crustdata", "error": error}
            for error in resolve_errors] + [
        {"type": row["type"], "step": row["step"], **json.loads(row["data_json"])}
        for row in ledger.events_after(conn, sid, 0)
        if row["type"] in {"source_error", "step_error"}
    ]


async def verify_company_claims(
    company_name: ClaimText,
    ctx: Context,
    domain: ClaimText | None = None,
    headcount: PositiveCount | None = None,
    offices: Offices | None = None,
    industry: ClaimText | None = None,
) -> ToolResult:
    """Run an underwriting submission. Supply only claimed values. Offices can be a count or a list of cities.

    Returns a submission ID, status, claims, and persisted facts with evidence. If still running, repeat the
    same input to read the result without starting another run.
    """
    from .main import _claim_value, create_submission

    if headcount is not None:
        try:
            _claim_value("headcount", headcount)
        except HTTPException as exc:
            raise ToolError(str(exc.detail)) from None
    sid, _, existing = create_submission([
        ("pasted.txt", _submission_text(company_name, domain, headcount, offices, industry)),
    ])
    if not existing:
        request = ctx.request_context.request
        if isinstance(request, Request):
            llmconfig.bind(sid, llmconfig.from_headers(request.headers))
        orchestrator.worker.enqueue(sid)

    conn = ledger.db()
    await _wait_for_submission(conn, sid)
    view = submission_view(conn, sid)
    if view is None:
        raise ToolError("No such submission")
    return {key: view[key] for key in ("submission_id", "status", "company", "claims", "facts", "score")} | {
        "errors": _errors(conn, sid),
    }


async def get_quote(submission_id: str) -> ToolResult:
    """Read the current decision, illustrative INR premium, and quote ID for a submission."""
    conn = ledger.db()
    row = conn.execute(
        "SELECT s.id AS submission_id, s.status, q.outcome AS decision, q.premium_inr AS premium_inr_illustrative, "
        "q.quote_id FROM submissions s LEFT JOIN quotes q ON q.submission_id=s.id AND q.revision=s.revision "
        "WHERE s.id=?", (submission_id,),
    ).fetchone()
    if row is None:
        raise ToolError("No such submission")
    return dict(row) | {"errors": _errors(conn, submission_id)}


async def audit_export(submission_id: str) -> ToolResult:
    """Read the signed record, public key, and hash chain from the underwriting ledger."""
    from .main import audit_export as export

    try:
        return export(submission_id)
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None


@asynccontextmanager
async def mcp_lifespan(app: FastAPI) -> AsyncIterator[None]:
    local_hosts = ["localhost", "127.0.0.1", "[::1]"]
    extra_hosts = [host.strip() for host in os.getenv("ASSAY_MCP_ALLOWED_HOSTS", "").split(",") if host.strip()]
    server = FastMCP(
        "Assay",
        json_response=True,
        stateless_http=True,
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=local_hosts + [f"{host}:*" for host in local_hosts] + extra_hosts,
            allowed_origins=settings.cors_origins + [f"http://{host}:*" for host in local_hosts],
        ),
    )
    server.add_tool(verify_company_claims, annotations=ToolAnnotations(idempotentHint=True, destructiveHint=False))
    for tool in (get_quote, audit_export):
        server.add_tool(tool, annotations=ToolAnnotations(readOnlyHint=True))
    app.state.mcp_http_app = server.streamable_http_app()
    async with server.session_manager.run():
        yield


class MCPMount:
    """Delegate the exact /mcp route to the SDK ASGI app for this lifespan."""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        await scope["app"].state.mcp_http_app(scope, receive, send)
