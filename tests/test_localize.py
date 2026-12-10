"""Localization agent tests with a fake LLM (no Bedrock needed)."""
import modules.localize as ml

HINDI = {"fields": {"hook": "संवेदनशील त्वचा, फिर भी प्यासी?", "headline": "संवेदनशील त्वचा, फिर भी प्यासी?",
                    "product_line": "{{PRODUCT}} सीरम {{C06}}", "cta": "अभी खरीदें",
                    "caption_body": "मिलिए {{PRODUCT}} से: {{C03}}, {{C02}}.",
                    "vo_lines": ["मेरी त्वचा संवेदनशील है।", "{{C01}}", "{{C05}}"]},
         "reasons": {"headline": "Hindi idiom for 'thirsty skin'"}}


def fake(reply):
    return lambda system, payload, fallback, max_tokens=0: (reply, "llm", None)


def test_india_hindi_draft_fills_placeholders(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(HINDI))
    draft, changes = ml.localize("IN", "A01")
    assert draft["language"] == "hi-IN"
    assert draft["fields"]["caption"].startswith("#ad ")                       # M05
    assert "HydraVeil™" in draft["fields"]["caption"]                          # M01
    assert "{{" not in str(draft)                                              # every placeholder filled
    tag = [o for o in draft["on_screen"] if o["role"] == "tagline"][0]["text"]
    assert tag == "नमी जो दिखती है।"                                            # M03
    assert any(c["field"] == "headline" and "idiom" in c["reason"] for c in changes)


def test_vegan_claim_dropped_for_japan(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(HINDI))   # content irrelevant here
    draft, changes = ml.localize("JP", "A01")
    assert "C05" not in draft["claims_used"]
    assert not any(o.get("claim_id") == "C05" for o in draft["on_screen"])
    assert any("C05" in c["field"] and "not approved for JP" in c["reason"] for c in changes)
    assert all("Vegan" not in v for v in draft["fields"]["vo_lines"])         # {{C05}} placeholder removed


def test_end_card_and_qualifier_timing_kept(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(HINDI))
    draft, _ = ml.localize("IN", "A01")
    end = [o for o in draft["on_screen"] if o["role"] == "endcard"][0]
    q = [o for o in draft["on_screen"] if o["role"] == "qualifier"][0]
    assert end["text"] == "SOLVANE" and draft["duration"] - end["start"] >= 1.5   # M02
    assert q["end"] - q["start"] >= 2.0                                           # M04


def test_offline_fallback_never_crashes(monkeypatch):
    monkeypatch.setattr("core.llm.MODEL_ID", "")   # force offline: tests never call AWS
    draft, changes = ml.localize("BR", "A03")
    assert draft["fields"]["caption"].startswith("#publi ")
    assert draft["llm_source"] == "fallback"


def test_arabic_isolates_product_name(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake({"fields": {"product_line": "{{PRODUCT}} سيروم"}, "reasons": {}}))
    draft, _ = ml.localize("AE", "A01")
    prod = [o for o in draft["on_screen"] if o["role"] == "product"][0]["text"]
    assert "⁦HydraVeil™⁩" in prod and draft["language"] == "ar-AE"
