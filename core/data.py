"""Data intake (owned by Dev 1).

Put the organisers' data pack in ./data_pack/ (keep its own folders, e.g.
data_pack/campaign/brand_rules.json, data_pack/data/...). Until it is there, the
loader falls back to ./stubs/ so every module can be built and tested.

TODO Dev 1 (first hour with the real pack): open each real file, then adjust
FILE_PATTERNS and the column mapping in `_normalise_creators` / `load_rules`.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import pandas as pd

from .contracts import validate

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "data_pack"
STUBS = ROOT / "stubs"

# logical name -> filename patterns to search for inside data_pack (first match wins)
FILE_PATTERNS = {
    "brand_rules": ["brand_rules.json"],
    "brief": ["brief.json"],
    "master_assets": ["master_assets.json"],
    "market_guidance": ["market_guidance.json"],
    "reviewers": ["reviewers.csv"],
    "review_policy": ["review_policy.json"],
    "creators": ["creators.csv", "profiles.csv", "creator_profiles.csv", "profiles.json", "creators.json"],
    "audience": ["audience.csv", "audience.json"],
    "posts": ["posts.csv", "posts.json"],
    "metrics": ["metrics.csv", "post_metrics.csv", "metrics.json"],
    "trends": ["trends.csv", "trends.json"],
    "rights": ["rights.csv", "consent.csv", "rights.json"],
}
STUB_FILES = {
    "brand_rules": "stub_rules.json", "master_assets": "master_assets.json",
    "reviewers": "reviewers.csv", "review_policy": "review_policy.json",
    "creators": "creators.csv", "posts": "posts.csv",
}


def find_file(name: str) -> Path | None:
    if PACK.exists():
        for pattern in FILE_PATTERNS.get(name, []):
            hits = sorted(PACK.rglob(pattern))
            if hits:
                return hits[0]
    stub = STUB_FILES.get(name)
    return STUBS / stub if stub and (STUBS / stub).exists() else None


def _read(path: Path):
    if path.suffix == ".json":
        return json.loads(path.read_text(encoding="utf-8"))
    return pd.read_csv(path)


def load(name: str):
    """Load one logical file (DataFrame for CSV, dict/list for JSON), or None."""
    p = find_file(name)
    return _read(p) if p else None


def inventory() -> list[dict]:
    """What was found, and whether it is real data or a stub. Shown in the Brief tab."""
    rows = []
    for name in FILE_PATTERNS:
        p = find_file(name)
        rows.append({"file": name,
                     "source": "missing" if p is None else ("stub" if STUBS in p.parents else "data pack"),
                     "path": str(p.relative_to(ROOT)) if p else ""})
    return rows


@lru_cache(maxsize=1)
def load_rules() -> dict:
    """Return the `rules` contract. Stub until the real brand_rules.json is mapped."""
    p = find_file("brand_rules")
    data = _read(p)
    if STUBS in p.parents:
        return validate(data, "rules")
    # Real file found. TODO Dev 1: map its keys into the contract shape below.
    stub = json.loads((STUBS / STUB_FILES["brand_rules"]).read_text(encoding="utf-8"))
    stub["source"] = f"NEEDS MAPPING: {p.relative_to(ROOT)} found; showing stub values"
    stub["raw"] = data
    return validate(stub, "rules")


def load_creators() -> pd.DataFrame:
    df = load("creators")
    return _normalise_creators(df) if df is not None else pd.DataFrame()


def _normalise_creators(df: pd.DataFrame) -> pd.DataFrame:
    # TODO Dev 1/Dev 2: rename real columns to these names; join audience and rights files if separate.
    expected = ["creator_id", "name", "market", "age", "niche", "brand_safety", "home_market_share",
                "consent_valid_until", "consent_scope", "competitor_exclusivity", "undisclosed_paid_12m",
                "followers", "engagement_rate", "suspected_fake_followers_pct"]
    missing = [c for c in expected if c not in df.columns]
    df = df.copy()
    df.attrs["missing_columns"] = missing
    return df


def load_posts() -> pd.DataFrame:
    df = load("posts")
    return df if df is not None else pd.DataFrame()


def load_master_assets() -> list[dict]:
    m = load("master_assets")
    return (m or {}).get("assets", []) if isinstance(m, dict) else (m or [])
