"""Vybe web server: the Vybe HTML UI (ui/) powered by the Python agents.

Run:   python server.py            (or: uvicorn server:app --host 0.0.0.0 --port 8000)
Open:  http://localhost:8000/      On the Code Editor machine: <editor address>/proxy/8000/

API (all JSON, called by ui/js/api.js):
  GET  api/bootstrap       markets, rules, creators (eligibility + score from creators.py), patterns (posts + insights.py)
  POST api/localize        Bedrock localization (localize.py) -> UI copy, change log, MP4s (video_render.py), findings (checker.py)
  POST api/render          re-render the MP4s from the copy and timing currently in the UI
  POST api/check           run the Python compliance checker on the copy and timing currently in the UI
  POST api/legal_approve   legal reviewer approved -> proposed claim translations become approved
  POST api/audit           append a UI event to the Python audit log
  GET  api/audit.csv       the Python audit log
  GET  exports/<file>      rendered MP4s
"""
from __future__ import annotations

import copy as _copy
import os
from datetime import date
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from core import brand_kit
from core.audit import AuditLog
from core.contracts import MARKETS
from core.data import load_creators, load_master_assets, load_posts, load_rules
from core.llm import llm_label
from modules import checker, claim_translations, creators, insights, localize, video_render

ROOT = Path(__file__).resolve().parent
UI = ROOT / "ui"
EXPORTS = video_render.EXPORTS
EXPORTS.mkdir(exist_ok=True)

app = FastAPI(title="Vybe API")
AUDIT = AuditLog()
LAST: dict[str, dict] = {}          # market -> {"draft": python A01 draft, "language", "version"}
_BOOT: dict | None = None

MARKET_NAMES = {"GB": "United Kingdom", "BR": "Brazil", "AE": "United Arab Emirates", "IN": "India", "JP": "Japan"}
# default timings read from the master videos (end card length, qualifier length)
DEFAULT_TIMING = {"v15": {"endCardS": 2.0, "qualifierS": 3.0, "durationS": 15},
                  "v6": {"endCardS": 1.5, "qualifierS": 2.5, "durationS": 6}}
VIDEO_OF = {"v15": "A01", "v6": "A03"}


# ---------------------------------------------------------------- helpers
def _strip(t: str) -> str:
    return str(t or "").replace("⁦", "").replace("⁩", "")


def _mode(s: pd.Series, default=""):
    s = s.dropna()
    return s.mode().iat[0] if len(s) else default


def _creator_ui(r: pd.Series, posts: pd.DataFrame, res: dict, window_end: date) -> dict:
    """One creator in the shape the Vybe UI expects, plus Python's evaluate/score."""
    mine = posts[posts["creator_id"] == r["creator_id"]] if not posts.empty else posts
    platform = _mode(mine["platform"], "reels") if len(mine) else "reels"
    length = int(_mode(mine["length_s"], 15)) if len(mine) else 15
    scope_raw = str(r.get("consent_scope", ""))
    scope = "paid+organic" if "paid" in scope_raw else "organic"
    until = str(r.get("consent_valid_until") or "") or None
    c = {
        "id": r["creator_id"], "market": r["market"], "name": r["name"],
        "handle": "@" + str(r["name"]).lower().replace(" ", ".") + "." + str(r["market"]).lower(),
        "platform": platform, "age": int(r["age"]), "followers": int(r["followers"]),
        "engagement": round(float(r["engagement_rate"]) * 100, 1),
        "home": round(float(r["home_market_share"]) * 100), "safety": str(r["brand_safety"]),
        "consentUntil": until, "scope": scope,
        "exclusive": bool(r["competitor_exclusivity"]), "undisclosed": bool(r["undisclosed_paid_12m"]),
        "niche": str(r["niche"]), "fmt": f"{platform}_{length}s",
        "hook": _mode(mine["hook"], "") if len(mine) else "", "sound": _mode(mine["sound"], "") if len(mine) else "",
    }
    eligible = res["status"] != "rejected"
    if until is None:
        rights = {"status": "missing", "text": "Not covered"}
    elif date.fromisoformat(until) < window_end:
        rights = {"status": "expired", "text": "Expires before window end"}
    elif r["market"] not in scope_raw or scope != "paid+organic":
        rights = {"status": "organic", "text": "Organic only / other market"}
    else:
        rights = {"status": "permitted", "text": "Permitted · paid + organic"}
    sb = res["score_breakdown"]
    why = [res["reason"]] if eligible else []
    if eligible:
        why += [f"Audience fit {sb['audience_fit']:.2f} · engagement quality {sb['engagement_quality']:.2f} · "
                f"content fit {sb['content_fit']:.2f} (Python creator agent)",
                "Evidence (permitted posts only): " + (", ".join(res["evidence_post_ids"]) or "none"),
                f"Brand-safety {c['safety']}; consent {scope} to {until}"]
    return {"creator": c,
            "evaluate": {"eligible": eligible,
                         "reasons": [x.strip() for x in res["reason"].split(";")] if not eligible else [],
                         "rights": rights, "failed_rules": res["failed_rules"]},
            "score": {"total": round(res["score"] * 100), "why": why, "evidence": res["evidence_post_ids"],
                      "rank": res["rank"], "status": res["status"]}}


def _patterns(market: str, posts: pd.DataFrame) -> dict:
    """Pattern card data from the posts (hook share among top posts) + insights.py best values."""
    p = posts[posts["market"] == market].copy() if not posts.empty else posts
    if p.empty:
        return {"hooks": [["n/a", 0]], "formats": ["n/a"], "sound": "n/a", "length": "n/a", "cta": "n/a"}
    p["spk"] = p["saves"] / p["views"] * 1000
    top = p[p["spk"] >= p["spk"].quantile(0.6)]
    share = (top["hook"].value_counts(normalize=True) * 100).round().astype(int)
    hooks = [[h, int(v)] for h, v in share.head(3).items()]
    best = {r["dimension"]: r for r in insights.insights(market)}
    fmts = p.groupby("format")["spk"].mean().sort_values(ascending=False).head(2).index.tolist()
    get = lambda d, default: f"{best[d]['value']} ({best[d]['metric_value']} saves/1k)" if d in best else default
    return {"hooks": hooks, "formats": fmts, "sound": get("sound", "n/a"),
            "length": (best["length"]["value"] + " s") if "length" in best else "n/a", "cta": get("cta", "n/a"),
            "n_posts": int(len(p))}


def _ui_copy(d: dict) -> dict:
    on = d["on_screen"]
    def get(role, cid=None):
        for o in on:
            if o["role"] == role and (cid is None or o.get("claim_id") == cid):
                return _strip(o["text"])
        return ""
    return {"hook": _strip(d["fields"]["hook"]), "headline": _strip(d["fields"]["headline"]),
            "productLine": get("product"), "claim": get("claim", "C01"), "qualifier": get("qualifier"),
            "chips": [{"text": _strip(o["text"]), "claim": o["claim_id"]} for o in on if o["role"] == "chip"],
            "tagline": get("tagline"), "cta": get("cta") or _strip(d["fields"]["cta"]), "label": get("label")}


def draft_from_ui(market: str, asset_id: str, language: str, copy: dict, timing: dict) -> dict:
    """Rebuild a Python asset_draft from the copy and timing currently in the UI (user edits included)."""
    master = next(a for a in load_master_assets() if a["asset_id"] == asset_id)
    base = (LAST.get(market) or {}).get("draft") or {}
    dur = float(master.get("duration") or 0)
    vid = next((k for k, v in VIDEO_OF.items() if v == asset_id), None)
    t = {**DEFAULT_TIMING.get(vid, {}), **((timing or {}).get(vid) or {})} if vid else {}
    end_start = round(dur - float(t.get("endCardS", 1.5)), 2) if vid else 0
    chips = list(copy.get("chips") or [])
    on = [{"text": copy.get("label", ""), "start": 0.0, "end": dur, "role": "label"}]
    for o in master["on_screen"]:
        o = dict(o)
        role, cid = o["role"], o.get("claim_id")
        if role == "headline":
            o["text"] = copy.get("headline", o["text"])
        elif role == "product":
            o["text"] = copy.get("productLine", o["text"])
        elif role == "claim" and cid == "C01":
            if not copy.get("claim"):
                continue
            o["text"] = copy["claim"]
        elif role == "qualifier":
            if not copy.get("qualifier"):
                continue
            o["text"] = copy["qualifier"]
            if vid:
                o["end"] = round(o["start"] + float(t.get("qualifierS", 2.0)), 2)
        elif role == "chip":
            match = next((c for c in chips if c.get("claim") == cid), None)
            if match is None and asset_id == "A01" and chips:
                match = chips[0]                       # A01 slots take the UI chips in order
            if match is None:
                continue
            chips.remove(match)
            o["text"], o["claim_id"] = match["text"], match.get("claim", cid)
        elif role in ("endcard", "tagline", "cta"):
            if role == "tagline":
                o["text"] = copy.get("tagline", o["text"])
            if role == "cta":
                o["text"] = copy.get("cta", o["text"])
            if vid:
                o["start"], o["end"] = end_start, dur
        elif role == "eyebrow":
            o["text"] = next((x["text"] for x in base.get("on_screen", []) if x["role"] == "eyebrow"), o["text"])
        on.append(o)
    caption_body = _strip((base.get("fields") or {}).get("caption", "")).split(" ", 1)[-1] if base else \
        master["fields"].get("caption", "")
    claims = sorted({o["claim_id"] for o in on if o.get("claim_id")} | ({"C06"} if "C06" in master["claims_used"] else set()))
    return {"market": market, "asset_id": asset_id, "language": language,
            "version": (LAST.get(market) or {}).get("version", 1),
            "fields": {"hook": copy.get("hook", ""), "headline": copy.get("headline", ""), "cta": copy.get("cta", ""),
                       "caption": f"{copy.get('label', '')} {caption_body}".strip(),
                       "vo_lines": (base.get("fields") or {}).get("vo_lines") or master["fields"].get("vo_lines", [])},
            "on_screen": on, "claims_used": [c for c in claims if market in load_rules()["claims"].get(c, {}).get("markets", [])],
            "duration": master.get("duration"), "pending_legal": base.get("pending_legal", []),
            "media": {"video": master.get("media")}}


def _findings(market: str, language: str, copy: dict, timing: dict) -> list[dict]:
    out, seen = [], set()
    for aid in ("A01", "A03", "S916"):
        for f in checker.check(draft_from_ui(market, aid, language, copy, timing)):
            if f["severity"] == "cannot_check" or f["rule_id"] == "SAFE_ZONE":
                continue
            key = (f["rule_id"], f["field"], f["actual"])
            if key in seen:
                continue
            seen.add(key)
            out.append({**f, "asset_id": aid})
    return out


def _render(market: str, language: str, copy: dict, timing: dict) -> tuple[dict, list[str]]:
    renders, errors = {}, []
    for vid, aid in VIDEO_OF.items():
        try:
            out = video_render.render_mp4(draft_from_ui(market, aid, language, copy, timing))
            renders[vid] = {"url": f"exports/{out.name}?t={int(out.stat().st_mtime)}", "file": out.name}
            AUDIT.add("Video renderer", "MP4 created", f"{market} {aid}: {out.name}")
        except Exception as e:                                    # fonts, brand kit or ffmpeg missing
            errors.append(f"{aid}: {type(e).__name__}: {e}")
    return renders, errors


UI_FIELD = {"hook": "hook", "headline": "headline", "cta": "cta", "caption": "caption", "vo_lines": "voice-over",
            "on_screen.headline": "headline", "on_screen.product": "productLine", "on_screen.claim.C01": "claim",
            "on_screen.qualifier.C01": "qualifier", "on_screen.tagline": "tagline", "on_screen.label": "label",
            "on_screen.cta": "cta", "image": "image"}


# ---------------------------------------------------------------- API
class Body(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    market: str
    language: str | None = None
    ui_copy: dict | None = Field(default=None, alias="copy")
    timing: dict | None = None


class AuditBody(BaseModel):
    type: str
    market: str = "all"
    detail: str
    actor: str = "UI"


@app.get("/api/bootstrap")
def bootstrap(refresh: bool = False):
    global _BOOT
    if _BOOT and not refresh:
        return _BOOT
    rules = load_rules()
    window_end = date.fromisoformat(rules["campaign_window"]["end"])
    cdf, posts = load_creators(), load_posts()
    use_llm = os.getenv("VYBE_CREATOR_LLM", "0") == "1"     # LLM reasons are slower; templates are grounded
    out_creators = []
    for m in MARKETS:
        res = {r["creator_id"]: r for r in creators.shortlist(m, use_llm=use_llm)}
        for _, r in cdf[cdf["market"] == m].iterrows():
            if r["creator_id"] in res:
                out_creators.append(_creator_ui(r, posts, res[r["creator_id"]], window_end))
    banned = rules["banned_terms"]
    _BOOT = {
        "status": {"llm": llm_label(), "rules": rules["source"], "brand_kit": brand_kit.kit_status(),
                   "fonts": video_render.fonts_ready(), "creators": len(out_creators), "posts": int(len(posts))},
        "markets": {m: {"name": MARKET_NAMES[m], "langs": rules["languages"][m], "label": rules["labels"][m],
                        "tagline": rules["taglines"][m], "creators": rules["creator_counts"][m],
                        "claims": [c for c, v in rules["claims"].items() if m in v.get("markets", [])]}
                    for m in MARKETS},
        "banned": {"all": banned.get("all", []), "pt-BR": banned.get("pt", []), "ar": banned.get("ar", []),
                   "hi": banned.get("hi", []), "ja": banned.get("ja", [])},
        "competitors": rules.get("competitors", []),
        "creators": out_creators,
        "patterns": {m: _patterns(m, posts) for m in MARKETS},
    }
    AUDIT.add("Python API", "Bootstrap", f"{len(out_creators)} creators scored, {len(posts)} posts analysed; {llm_label()}")
    return _BOOT


@app.post("/api/localize")
def api_localize(b: Body):
    if b.market not in MARKETS or b.market == "GB":
        raise HTTPException(400, "Localize BR, AE, IN or JP (GB is the released reference)")
    rules = load_rules()
    language = b.language or next((l for l in rules["languages"][b.market] if not l.startswith("en")),
                                  rules["languages"][b.market][0])
    version = (LAST.get(b.market) or {}).get("version", 0) + 1
    d, changes = localize.localize(b.market, "A01", language, version=version)
    LAST[b.market] = {"draft": d, "language": language, "version": version}
    copy = _ui_copy(d)
    timing = _copy.deepcopy(DEFAULT_TIMING)
    AUDIT.add("Localization agent", "Draft created", f"{b.market} {language} v{version} ({d.get('llm_source')})")
    if d.get("pending_legal"):
        AUDIT.add("Localization agent", "Claim translations proposed",
                  f"{b.market} {language}: {', '.join(d['pending_legal'])} need legal approval")
    renders, errors = _render(b.market, language, copy, timing)
    ui_changes = [{"field": UI_FIELD.get(c["field"], c["field"].replace("on_screen.", "")), "before": _strip(c["master"]),
                   "after": _strip(c["local"]), "reason": c["reason"]}
                  for c in changes if c["field"] not in ("rules", "version")]
    notes = [c["reason"] for c in changes if c["field"] == "rules"]
    return {"market": b.market, "language": language, "version": version, "copy": copy, "timing": timing,
            "changes": ui_changes, "notes": notes, "pending_legal": d.get("pending_legal", []),
            "llm_source": d.get("llm_source"), "llm_error": d.get("llm_error"),
            "renders": renders, "render_errors": errors,
            "findings": _findings(b.market, language, copy, timing)}


@app.post("/api/render")
def api_render(b: Body):
    if not b.ui_copy:
        raise HTTPException(400, "copy is required")
    language = b.language or (LAST.get(b.market) or {}).get("language") or load_rules()["languages"][b.market][0]
    renders, errors = _render(b.market, language, b.ui_copy, b.timing or DEFAULT_TIMING)
    return {"renders": renders, "render_errors": errors,
            "findings": _findings(b.market, language, b.ui_copy, b.timing or DEFAULT_TIMING)}


@app.post("/api/check")
def api_check(b: Body):
    if not b.ui_copy:
        raise HTTPException(400, "copy is required")
    language = b.language or (LAST.get(b.market) or {}).get("language") or load_rules()["languages"][b.market][0]
    return {"findings": _findings(b.market, language, b.ui_copy, b.timing or DEFAULT_TIMING)}


@app.post("/api/legal_approve")
def api_legal(b: Body):
    language = b.language or (LAST.get(b.market) or {}).get("language")
    if not language:
        return {"approved": []}
    keys = [k for k, v in claim_translations.get(language).items() if v["status"] == "proposed"]
    claim_translations.approve(language, keys, "legal reviewer (UI)")
    AUDIT.add("legal reviewer", "Claim translations approved", f"{b.market} {language}: {', '.join(keys) or 'none pending'}")
    return {"approved": keys}


@app.post("/api/audit")
def api_audit(a: AuditBody):
    AUDIT.add(a.actor, f"{a.type} · {a.market}", a.detail)
    return {"ok": True}


@app.get("/api/audit.csv", response_class=PlainTextResponse)
def audit_csv():
    return AUDIT.to_csv()


app.mount("/exports", StaticFiles(directory=str(EXPORTS)), name="exports")
app.mount("/", StaticFiles(directory=str(UI), html=True), name="ui")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
