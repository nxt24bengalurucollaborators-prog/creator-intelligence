"""Review workflow (owned by Dev 5).

ReviewStore keeps review_decision records and decides if an asset can be released:
one reviewer decision (approve/reject) per asset version.
Basic logic works now; Dev 5 adds reviewers.csv permissions, DynamoDB.
"""
from datetime import datetime

from core.contracts import validate


class ReviewStore:
    def __init__(self):
        self.decisions: list[dict] = []

    def decide(self, market, asset_id, version, reviewer, decision, comment="") -> dict:
        d = validate({"market": market, "asset_id": asset_id, "version": version, "reviewer": reviewer,
                      "role": "all", "decision": decision, "comment": comment,
                      "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}, "review_decision")
        self.decisions.append(d)
        return d

    def latest(self, market, asset_id, version) -> dict | None:
        latest = None
        for d in self.decisions:
            if (d["market"], d["asset_id"], d["version"]) == (market, asset_id, version):
                latest = d
        return latest

    def can_release(self, market, asset_id, version) -> bool:
        latest = self.latest(market, asset_id, version)
        return bool(latest) and latest["decision"] == "approve"
