"""Run one sample folder through the whole pipeline against the real Crustdata API.

Usage:
  api/.venv/bin/python scripts/run_sample.py samples/pune-clean            # LLM from .env (LLM_MODEL/LLM_API_KEY)
  api/.venv/bin/python scripts/run_sample.py samples/pune-clean --fake-llm # real Crustdata, test LLM stand-in,
                                                                           # fallbacks off (checks the data path only)
Writes to a scratch database (ASSAY_DB_PATH, default samples-run.db) and prints the outcome.
"""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "api"))
os.environ.setdefault("ASSAY_DB_PATH", str(ROOT / "samples-run.db"))


async def main(folder: Path, fake: bool) -> None:
    from app import ledger, llmconfig, orchestrator
    from app.adapters import llm
    from app.main import _load_pipeline, create_submission
    from app.pipeline import fallback
    from app.view import submission_view

    _load_pipeline()
    if fake:
        from app.chaos_fixtures import fake_acompletion_factory

        llm.acompletion_override.set(fake_acompletion_factory())
        fallback.enabled.set(False)
    files = [(p.name, p.read_bytes()) for p in sorted(folder.iterdir()) if p.is_file()]
    sid, _, _ = create_submission(files)
    if fake:
        llmconfig.bind(sid, llmconfig.LLMConfig("test/stand-in", "unused", "user"))
    await orchestrator.run_submission(sid)
    v = submission_view(ledger.db(), sid)
    print("submission", sid, "status", v.get("status"))
    co = v.get("company") or {}
    print("company", co.get("name"), co.get("crustdata_company_id"), "match", co.get("match_confidence"))
    for f in v.get("facts", []):
        obs = f.get("observations") or [{}]
        print(f"  {f['field']:<13} claimed={f.get('claimed_value')!s:<28} state={f['state']:<12} "
              f"observed={obs[0].get('value')!s:<30} source={obs[0].get('source')} {obs[0].get('field_path')}")
    ws, dec = v.get("worksheet") or {}, v.get("decision") or {}
    print("premium (illustrative)", ws.get("premium_inr"), "decision", dec.get("outcome"),
          "rules", [(r.get("rule_id"), r.get("detail")) for r in dec.get("rules_fired", [])], "score", v.get("score"))
    print("question", (dec.get("question") or {}).get("text") if isinstance(dec.get("question"), dict) else dec.get("question"))
    print("credits used", v.get("credits_used_total"))
    for s in v.get("steps", []):
        if s.get("error"):
            print("step error", s["name"], s["error"])


if __name__ == "__main__":
    asyncio.run(main(Path(sys.argv[1]), "--fake-llm" in sys.argv))
