"""Sample data, brand kit and preview tests (offline)."""
import pandas as pd
import pytest

import modules.localize as ml
from core import brand_kit
from core.data import load_creators, load_master_assets, load_rules
from modules import checker, preview
from modules.creators import shortlist
from tests.test_checker import GOOD, fake

MARKETS = ["GB", "BR", "AE", "IN", "JP"]


def test_rules_have_correct_arabic_and_banned_phrases():
    r = load_rules()
    assert r["labels"]["AE"] == "#إعلان" and r["taglines"]["AE"] == "ترطيب تراه بعينك."
    assert "anti-ageing guaranteed" in r["banned_terms"]["all"] and "guaranteed" not in r["banned_terms"]["all"]
    assert "معجزة" in r["banned_terms"]["ar"]


def test_master_assets_match_brand_kit_timings():
    a = {x["asset_id"]: x for x in load_master_assets()}
    assert {"A01", "A02", "A03", "S11", "S45", "S916"} <= set(a)
    end = [o for o in a["A01"]["on_screen"] if o["role"] == "endcard"][0]
    assert a["A01"]["duration"] - end["start"] >= 1.5


def test_every_market_catches_its_planted_failures():
    c = load_creators()
    if "planted_failure" not in c.columns:
        pytest.skip("real data pack has no planted_failure column")
    for m in MARKETS:
        planted = c[(c.market == m) & c.planted_failure.notna() & (c.planted_failure != "")]
        res = {r["creator_id"]: r for r in shortlist(m)}
        for _, row in planted.iterrows():
            assert row.planted_failure in res[row.creator_id]["failed_rules"], (m, row.creator_id)
        top = [r for r in res.values() if r["status"] == "shortlisted"]
        assert len(top) == load_rules()["creator_counts"][m]


@pytest.mark.parametrize("market", ["BR", "AE", "IN", "JP"])
def test_every_asset_localizes_and_passes(monkeypatch, market):
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    for a in load_master_assets():
        draft, changes = ml.localize(market, a["asset_id"])
        assert any(o["role"] == "label" for o in draft["on_screen"])                  # label added (M05)
        if market in ("AE", "JP"):
            assert "C05" not in draft["claims_used"]
        blocks = [f for f in checker.check(draft) if f["severity"] == "block"]
        # BR/JP stub rules have no approved local claim text -> MISSING_APPROVED_TEXT is the only allowed block
        assert {f["rule_id"] for f in blocks} <= {"MISSING_APPROVED_TEXT"}, (market, a["asset_id"], blocks)


@pytest.mark.skipif(brand_kit.kit_root() is None, reason="brand kit not unzipped into the project")
def test_previews_render_with_brand_kit(monkeypatch):
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    for aid in ("A01", "A03", "S11", "S45", "S916", "A02"):
        draft, changes = ml.localize("IN", aid)
        html, height = preview.render(draft)
        assert height > 100 and ("HydraVeil" in html or aid == "A02")
        if aid.startswith("S"):
            assert "solvane_lifestyle_IN" in draft["media"]["image"]
        if aid in ("A01", "A03"):
            assert "data:video/mp4;base64," in html
