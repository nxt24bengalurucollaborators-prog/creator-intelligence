"""Run: pytest -q   Every module must keep returning valid contracts."""
from core.contracts import validate, validate_all
from core.data import inventory, load_master_assets, load_rules
from modules import checker, creators, insights, localize, review


def test_rules_contract():
    r = load_rules()
    assert set(r["taglines"]) == {"GB", "BR", "AE", "IN", "JP"}
    assert "C05" in r["claims"] and "AE" not in r["claims"]["C05"]["markets"]


def test_inventory_lists_every_file():
    assert {row["file"] for row in inventory()} >= {"brand_rules", "creators", "posts", "master_assets"}


def test_modules_return_contracts():
    validate_all(creators.shortlist("IN"), "creator_result")
    for a in load_master_assets():
        draft, changes = localize.localize("IN", a["asset_id"])
        validate(draft, "asset_draft")
        validate_all(changes, "change_log")
        validate_all(checker.check(draft), "finding")
    assert isinstance(insights.insights("IN"), list)


def test_release_needs_approval():
    s = review.ReviewStore()
    assert not s.can_release("IN", "A01", 1)
    s.decide("IN", "A01", 1, "r1", "approve")
    assert s.can_release("IN", "A01", 1)
    s.decide("IN", "A01", 1, "r1", "reject", "needs more localized tone")
    assert not s.can_release("IN", "A01", 1)
