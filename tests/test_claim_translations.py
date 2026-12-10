"""Proposed claim translations: numbers must survive, legal approval clears the flag."""
import modules.claim_translations as ct
import modules.localize as ml
from modules import checker
from tests.test_checker import GOOD, fake

HI = {"C01": "72 घंटे तक नमी*", "C02": "त्वचा विशेषज्ञ द्वारा परीक्षित", "C03": "सुगंध-मुक्त",
      "C04": "संवेदनशील त्वचा के लिए उपयुक्त", "C05": "वीगन फ़ॉर्मूला", "C06": "2% नियासिनामाइड के साथ",
      "C01_qualifier": "*इंस्ट्रूमेंटल परीक्षण, 48 प्रतिभागी, 2026।"}   # wrong number on purpose (48 vs 32)


def setup(monkeypatch, tmp_path):
    monkeypatch.setattr(ct, "PATH", tmp_path / "proposals.json")
    monkeypatch.setattr(ct, "call_json", lambda system, payload, fallback: (HI, "llm", None))
    monkeypatch.setattr(ml, "call_json", fake(GOOD))


def test_proposals_used_and_flagged_for_legal(monkeypatch, tmp_path):
    setup(monkeypatch, tmp_path)
    draft, changes = ml.localize("IN", "A01", "hi-IN")
    texts = {o.get("claim_id") or o["role"]: o["text"] for o in draft["on_screen"] if o["role"] != "qualifier"}
    assert texts["C01"] == "72 घंटे तक नमी*" and texts["C02"] == "त्वचा विशेषज्ञ द्वारा परीक्षित"
    assert "C01" in draft["pending_legal"]
    assert ct.get("hi-IN").get("C01_qualifier") is None            # 48 ≠ 32 → proposal rejected
    f = checker.check(draft)
    assert checker.passes(f)                                        # pending legal is a warning, not a block
    assert any(x["rule_id"] == "CLAIM_PENDING_LEGAL" for x in f)


def test_legal_approval_clears_the_flag(monkeypatch, tmp_path):
    setup(monkeypatch, tmp_path)
    ml.localize("IN", "A01", "hi-IN")
    ct.approve("hi-IN", list(ct.get("hi-IN")), "R-LG1")
    draft, _ = ml.localize("IN", "A01", "hi-IN")
    assert not [p for p in draft["pending_legal"] if p.startswith("C0") and p != "C01 qualifier"]
    assert not any(x["rule_id"] == "CLAIM_PENDING_LEGAL" and x["field"].startswith("on_screen.C")
                   for x in checker.check(draft))
