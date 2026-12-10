"""Content insights agent (owned by Dev 6).

insights(market) -> list of {dimension, value, metric, metric_value, n_posts, post_ids}
dimension is one of: hook, format, sound, length, cta. Numbers computed in pandas;
the LLM only summarises them.
"""
from __future__ import annotations

import re

import pandas as pd

from core.data import load_posts
from core.llm import call_json

DIMENSIONS = ["hook", "format", "sound", "length", "cta"]
METRIC = "saves_per_1k_views"
MIN_POSTS = 2  # prefer values with enough evidence; fall back to whatever exists otherwise

SUMMARY_SYSTEM = """You summarise content-performance insights for a skincare brand's social team.
Rules: use ONLY facts and numbers in the evidence; never invent numbers; calm, factual tone;
max 60 words total. Return JSON only: {"summary": "<text>"}"""


def _numbers(text: str) -> set[str]:
    return {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def _permitted_posts(market: str) -> pd.DataFrame:
    posts = load_posts()
    if posts.empty or "market" not in posts:
        return pd.DataFrame()
    p = posts[(posts["market"] == market)
              & posts["usage_permitted"].astype(str).str.lower().isin(["true", "1", "yes"])].copy()
    if p.empty:
        return p
    p[METRIC] = p["saves"] / p["views"] * 1000
    return p.rename(columns={"length_s": "length"})


def insights(market: str) -> list[dict]:
    posts = _permitted_posts(market)
    if posts.empty:
        return []

    rows: list[dict] = []
    for dim in DIMENSIONS:
        if dim not in posts:
            continue
        grp = posts.groupby(dim)[METRIC].agg(["mean", "count"])
        qualified = grp[grp["count"] >= MIN_POSTS]
        candidates = qualified if not qualified.empty else grp
        if candidates.empty:
            continue
        value = candidates["mean"].idxmax()
        best = candidates.loc[value]
        evidence = posts[posts[dim] == value].nlargest(3, METRIC)
        rows.append({
            "dimension": dim,
            "value": str(value),
            "metric": METRIC,
            "metric_value": round(float(best["mean"]), 1),
            "n_posts": int(best["count"]),
            "post_ids": evidence["post_id"].tolist(),
        })
    return rows


def summary(market: str, rows: list[dict]) -> str:
    if not rows:
        return f"No permitted posts with performance data for {market} yet."

    best = max(rows, key=lambda r: r["metric_value"])
    template = (f"Best performing {best['dimension']} is \"{best['value']}\" at {best['metric_value']} "
                f"{best['metric'].replace('_', ' ')} across {best['n_posts']} permitted posts.")

    payload = {"market": market, "insights": rows}
    out, source, _ = call_json(SUMMARY_SYSTEM, payload, fallback={"summary": ""})
    text = (out.get("summary") or "").strip() if isinstance(out, dict) else ""
    allowed = _numbers(str(rows))
    if text and _numbers(text) <= allowed:
        return text
    return template
