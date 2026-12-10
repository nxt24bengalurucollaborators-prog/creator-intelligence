"""Compliance checker + fix loop tests (offline, fake LLM)."""
import copy

import modules.localize as ml
from modules import checker, pipeline

GOOD = {"fields": {"hook": "संवेदनशील त्वचा, फिर भी प्यासी?", "headline": "संवेदनशील त्वचा, फिर भी प्यासी?",
                   "product_line": "{{PRODUCT}} सीरम {{C06}}", "cta": "अभी खरीदें",
                   "caption_body": "मिलिए {{PRODUCT}} से: {{C03}}.", "vo_lines": ["{{C01}}"]}, "reasons": {}}
BAD = copy.deepcopy(GOOD)
BAD["fields"]["caption_body"] = "Hydraveil gives fairness, clinically proven!"


def fake(*replies):
    seq = list(replies)
    return lambda system, payload, fallback, max_tokens=0: (seq.pop(0) if len(seq) > 1 else seq[0], "llm", None)


def blocks(findings):
    return {(f["rule_id"], f["field"]) for f in findings if f["severity"] == "block"}


def test_good_india_draft_passes(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    draft, _ = ml.localize("IN", "A01")
    f = checker.check(draft)
    assert checker.passes(f), blocks(f)
    assert any(x["rule_id"] == "SAFE_ZONE" and x["severity"] == "cannot_check" for x in f)   # honest about limits


def test_planted_violations_are_all_caught(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    draft, _ = ml.localize("IN", "A01")
    rules_hit = {f["rule_id"] for f in checker.check(pipeline.plant_violation(draft)) if f["severity"] == "block"}
    assert {"M01", "BANNED"} <= rules_hit


def test_each_mandatory_breach_detected(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    draft, _ = ml.localize("IN", "A01")
    cases = {
        "M02": lambda d: [o.update(start=14.0) for o in d["on_screen"] if o["role"] == "endcard"],
        "M03": lambda d: [o.update(text="Hydration you can see.") for o in d["on_screen"] if o["role"] == "tagline"],
        "M04": lambda d: [o.update(end=o["start"] + 1.0) for o in d["on_screen"] if o["role"] == "qualifier"],
        "M05": lambda d: d["fields"].update(caption=d["fields"]["caption"].replace("#ad ", "")),
        "M06": lambda d: d.update(on_screen=[o for o in d["on_screen"] if o.get("claim_id") != "C02"]),
        "CLAIM": lambda d: d["on_screen"].append({"text": "Vegan", "start": 0, "end": 1, "role": "chip", "claim_id": "C05"}) or None,
        "COMPETITOR": lambda d: d["fields"].update(cta="Better than Kesmira"),
    }
    for rule, breach in cases.items():
        d = copy.deepcopy(draft)
        if rule == "CLAIM":
            d["market"] = "JP"; d["language"] = "ja-JP"
        breach(d)
        assert rule in {f["rule_id"] for f in checker.check(d) if f["severity"] == "block"}, rule


def test_fix_loop_repairs_a_bad_first_draft(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(BAD, GOOD))   # 1st reply breaks rules, 2nd is clean
    result = pipeline.run("IN", "A01")
    assert result["status"] == "passed"
    assert [h["passed"] for h in result["history"]] == [False, True]
    assert result["draft"]["version"] == 2


def test_fix_loop_escalates_after_three_tries(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(BAD))          # never fixes it
    result = pipeline.run("IN", "A01")
    assert result["status"] == "escalate" and len(result["history"]) == 3


def test_unfixable_missing_translation_escalates_immediately(monkeypatch):
    import copy as _c
    import core.data as cd
    rules = _c.deepcopy(cd.load_rules())
    rules["languages"]["BR"] = ["pt-BR"]                      # no English fallback -> marker
    for mod in (ml, checker):
        monkeypatch.setattr(mod, "load_rules", lambda: rules)
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    monkeypatch.setattr(ml.claim_translations, "ensure", lambda *a, **k: {})   # no proposals either
    result = pipeline.run("BR", "A01")
    assert result["status"] == "escalate" and len(result["history"]) == 1
    assert "MISSING_APPROVED_TEXT" in result["escalation_reason"]
