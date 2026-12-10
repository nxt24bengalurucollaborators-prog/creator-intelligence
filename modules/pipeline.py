"""Localize → check → fix loop (Dev 3 + Dev 4).

run(market, asset_id, language) -> dict with
  draft, changes          the final version and its change log
  history                 [{version, findings, passed}] for every attempt
  status                  "passed" | "escalate"   (escalate = a human must decide)
  escalation_reason       why the loop stopped
"""
from __future__ import annotations

from modules import checker, localize

MAX_TRIES = 3


def run(market: str, asset_id: str, language: str | None = None, max_tries: int = MAX_TRIES,
        first_draft: tuple[dict, list] | None = None) -> dict:
    draft, changes = first_draft or localize.localize(market, asset_id, language)
    history = []
    for attempt in range(1, max_tries + 1):
        findings = checker.check(draft)
        ok = checker.passes(findings)
        history.append({"version": draft["version"], "findings": findings, "passed": ok})
        if ok:
            return {"draft": draft, "changes": changes, "history": history, "status": "passed",
                    "escalation_reason": ""}
        to_fix = checker.fixable(findings)
        blocking = [f for f in findings if f["severity"] == "block"]
        if not to_fix:
            return {"draft": draft, "changes": changes, "history": history, "status": "escalate",
                    "escalation_reason": "Blocking findings the agent cannot fix by rewriting: "
                                         + ", ".join(sorted({f["rule_id"] for f in blocking}))}
        if attempt == max_tries:
            break
        draft, new_changes = localize.localize(market, asset_id, draft["language"],
                                               findings=to_fix, version=draft["version"] + 1)
        changes = new_changes
    return {"draft": draft, "changes": changes, "history": history, "status": "escalate",
            "escalation_reason": f"Still failing after {max_tries} attempts"}


def plant_violation(draft: dict) -> dict:
    """DEMO ONLY: copy of a draft with typical mistakes a partner suggestion might introduce."""
    import copy
    bad = copy.deepcopy(draft)
    word = {"hi": "गोरापन", "pt": "clareamento", "ja": "美白保証"}.get(bad["language"].split("-")[0], "whitening")
    bad["fields"]["caption"] = bad["fields"]["caption"].replace("HydraVeil™", "Hydraveil") + f" {word} glow, clinically proven!"
    bad["version"] = draft["version"] + 1
    bad["planted"] = True
    return bad
