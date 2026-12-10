"""Creative preview (owned by Dev 6).

render(draft) -> (html, height_px)   show with streamlit.components.v1.html(html, height=height_px)

Videos (A01 15 s, A03 6 s): the REAL master video plays; a linen panel covers the English
super while each scene's text is on screen, and the localized text appears on the same
timings as the draft's on_screen list (so any retiming in the draft shows up here).
The SOLVANE end card is never covered (M02); only its tagline and CTA lines are replaced.

Statics (S11 1:1, S45 4:5, S916 9:16): composed from the brand kit (market lifestyle image,
design tokens, brand fonts) with the localized copy; 9:16 keeps claims out of the top 250 px
and bottom 270 px safe zones.

A02 (30 s script): a two-column script table.

The browser does the text shaping, so Devanagari, Arabic (right-to-left) and Japanese render
correctly without installing fonts on the server.
"""
from __future__ import annotations

import html

from core import brand_kit

LINEN, TIDE, DEW, SAND = "#FBF7F2", "#1F3A3D", "#3E8C87", "#E9D9C4"
FONTS_LINK = ("<link rel='stylesheet' href='https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,wght@0,400;0,600;1,400"
              "&family=Noto+Sans+Devanagari:wght@400;600&family=Noto+Kufi+Arabic:wght@400;600"
              "&family=Noto+Serif+JP:wght@400;600&family=Noto+Sans+JP:wght@400;600&display=swap'>")


def _fonts(language: str) -> tuple[str, str]:
    """(display font, body font) per script, from the brand guidelines."""
    lang = language.split("-")[0]
    if lang == "hi":
        return '"Noto Sans Devanagari", sans-serif', '"Noto Sans Devanagari", sans-serif'
    if lang == "ar":
        return '"Noto Kufi Arabic", sans-serif', '"Noto Kufi Arabic", sans-serif'
    if lang == "ja":
        return '"Noto Serif JP", serif', '"Noto Sans JP", sans-serif'
    return '"Bodoni Moda", Georgia, serif', '"Avenir Next", "Helvetica Neue", Arial, sans-serif'


def _e(t: str) -> str:
    """Escape text. Latin-only text is marked left-to-right (so '*' and '™' stay in place inside
    Arabic layouts); inside mixed text HydraVeil™ is isolated as a left-to-right run."""
    raw = str(t).replace("⁦", "").replace("⁩", "")
    t = html.escape(raw)
    if not any("֐" <= ch <= "ࣿ" for ch in raw):
        return f"<bdi dir='ltr'>{t}</bdi>"
    return t.replace("HydraVeil™", "<bdi dir='ltr'>HydraVeil™</bdi>")


# ---------------------------------------------------------------- video
# top position (% of frame height) and type style per role, read from the master videos
VIDEO_LAYOUT = {
    "A01": {"band": (60.0, 89.0), "end_band": (45.5, 63.5),
            "headline": (71.5, "d", 20), "product": (75.0, "d", 13), "claim": (69.5, "di", 19),
            "qualifier": (82.0, "b", 7), "chips": [69.0, 74.5, 80.0], "chip_size": 8.5,
            "tagline": (49.0, "di", 12), "cta": (54.5, "cta", 8.5), "label": (13.5, "label", 8)},
    "A03": {"band": (50.0, 88.5), "end_band": (50.0, 59.0),
            "product": (56.0, "d", 13), "claim": (63.0, "di", 19), "qualifier": (78.5, "b", 7),
            "chips": [80.0], "chip_size": 8.5, "tagline": (52.5, "di", 12), "label": (13.5, "label", 8)},
}
W, H = 324, 576   # 9:16 stage


def _style(kind: str, size: float, disp: str, body: str, rtl: bool, center=False) -> str:
    side = "right:8%;text-align:right;" if rtl else "left:8%;text-align:left;"
    if center:
        side = "left:0;right:0;text-align:center;"
    base = f"position:absolute;{side}max-width:84%;font-size:{size}px;line-height:1.3;color:{TIDE};"
    if center:
        base = base.replace("max-width:84%;", "margin:auto;max-width:84%;")
    return base + {
        "d": f"font-family:{disp};",
        "di": f"font-family:{disp};font-style:italic;color:{DEW};",
        "b": f"font-family:{body};",
        "cta": f"font-family:{body};",
        "label": f"font-family:{body};",
    }[kind]


def _video_html(draft: dict) -> tuple[str, int] | None:
    lay = VIDEO_LAYOUT.get(draft["asset_id"])
    src = brand_kit.preview_video(draft["asset_id"])
    if not lay or not src:
        return None
    disp, body = _fonts(draft["language"])
    rtl = draft["language"].startswith("ar")
    dur = float(draft["duration"] or 0)
    items, lower_windows, end_start = [], [], None
    chip_i = 0
    for o in draft["on_screen"]:
        role, s, e = o["role"], float(o["start"]), float(o["end"])
        txt = _e(o["text"])
        if role == "endcard":
            end_start = s
            continue
        if role == "chip":
            tops = lay["chips"]
            top = tops[min(chip_i, len(tops) - 1)]
            chip_i += 1
            st_ = _style("b", lay["chip_size"], disp, body, rtl) + f"top:{top}%;border:1px solid {TIDE};border-radius:999px;padding:2px 9px;"
            lower_windows.append((s, e))
        elif role in ("tagline", "cta"):
            if role not in lay:
                continue
            top, kind, size = lay[role]
            st_ = _style(kind, size, disp, body, rtl, center=True) + f"top:{top}%;"
            if role == "cta":
                txt = f"<span style='background:{TIDE};color:{LINEN};border-radius:999px;padding:3px 12px'>{txt}</span>"
        elif role == "label":
            top, kind, size = lay["label"]   # always top-right: the footage is not mirrored, the wordmark sits top-left
            st_ = _style(kind, size, disp, body, True) + f"top:{top}%;background:{LINEN}cc;border:1px solid {SAND};border-radius:999px;padding:1px 8px;"
        elif role in lay:
            top, kind, size = lay[role]
            st_ = _style(kind, size, disp, body, rtl) + f"top:{top}%;"
            lower_windows.append((s, e))
        else:
            continue
        if rtl:
            st_ += "direction:rtl;"
        end_attr = dur + 1 if abs(e - dur) < 0.01 else e
        items.append(f"<div class='t' data-s='{s}' data-e='{end_attr}' style='{st_}'>{txt}</div>")
    b0, b1 = lay["band"]
    covers = "".join(
        f"<div class='t' data-s='{max(0, s - 0.3)}' data-e='{e + 0.3}' style='position:absolute;left:0;right:0;top:{b0}%;"
        f"height:{b1 - b0}%;background:linear-gradient(to bottom,{LINEN}00 0%,{LINEN}f5 9%,{LINEN} 16%,{LINEN} 100%)'></div>"
        for s, e in sorted(set(lower_windows)))
    if end_start is not None:
        e0, e1 = lay["end_band"]
        covers += (f"<div class='t' data-s='{end_start - 0.2}' data-e='{dur + 1}' style='position:absolute;left:12%;right:12%;"
                   f"top:{e0}%;height:{e1 - e0}%;background:rgb(240,248,246);backdrop-filter:blur(8px);border-radius:14px'></div>")
    page = f"""{FONTS_LINK}
<div style='font-family:sans-serif;font-size:12px;color:#555;margin-bottom:6px'>{html.escape(draft['market'])} · {html.escape(draft['asset_id'])} · {html.escape(draft['language'])} · v{draft['version']} · localized overlay on the master footage</div>
<div id='stage' style='position:relative;width:{W}px;height:{H}px;overflow:hidden;border-radius:10px;background:#000'>
  <video id='v' src='{brand_kit.data_uri(src)}' autoplay muted loop playsinline style='position:absolute;inset:0;width:100%;height:100%;object-fit:cover'></video>
  {covers}{''.join(items)}
</div>
<div style='margin-top:6px;display:flex;gap:6px;align-items:center;font:12px sans-serif'>
  <button onclick="v.paused?v.play():v.pause()">Play / pause</button>
  <button onclick="v.currentTime=0;v.play()">Restart</button>
  <span id='clock'>0.0 s</span>
</div>
<style>.t{{opacity:0;transition:opacity .25s;pointer-events:none}}</style>
<script>
const v=document.getElementById('v'), items=[...document.querySelectorAll('.t')], clock=document.getElementById('clock');
function tick(){{const t=v.currentTime;for(const el of items){{el.style.opacity=(t>=+el.dataset.s&&t<+el.dataset.e)?1:0;}}
clock.textContent=t.toFixed(1)+' s';requestAnimationFrame(tick);}}tick();
</script>"""
    return page, H + 70


# ---------------------------------------------------------------- statics
STATIC_SIZE = {"1:1": (360, 360), "4:5": (360, 450), "9:16": (300, 533)}


def _static_html(draft: dict, fmt: str) -> tuple[str, int]:
    w, h = STATIC_SIZE.get(fmt, (360, 450))
    disp, body = _fonts(draft["language"])
    rtl = draft["language"].startswith("ar")
    by = {}
    for o in draft["on_screen"]:
        by.setdefault(o["role"], []).append(o["text"])
    first = lambda r: _e(by.get(r, [""])[0])
    chips = "".join(f"<span style='display:inline-block;border:1px solid {TIDE};border-radius:999px;padding:2px 9px;margin:2px 4px 2px 0;font-size:9.5px'>{_e(c)}</span>"
                    for c in by.get("chip", []))
    img = (draft.get("media") or {}).get("image")
    img_path = brand_kit.find(f"03_Lifestyle/{img}") if img else None
    img_uri = brand_kit.data_uri(img_path, max_w=700) if img_path else ""
    head_size = 20 if fmt != "9:16" else 18
    copy = f"""
      <div style='display:inline-block;font:9px {body};border:1px solid {SAND};border-radius:999px;padding:1px 8px;margin-bottom:6px'>{first('label')}</div>
      <div style='font:600 9px {body};letter-spacing:.14em;color:{DEW}'>{first('eyebrow')}</div>
      <div style='font-family:{disp};font-size:{head_size}px;line-height:1.15;margin:4px 0 6px'>{first('headline')}</div>
      <div style='font:11.5px {body};margin-bottom:6px'>{first('product')}</div>
      <div style='font-family:{disp};font-style:italic;color:{DEW};font-size:16px;margin-bottom:6px'>{first('claim')}</div>
      <div style='font-family:{body};margin-bottom:8px'>{chips}</div>
      <div style='display:flex;align-items:center;gap:10px;justify-content:space-between;{"flex-direction:row-reverse;" if rtl else ""}'>
        <span style='font-family:{disp};font-style:italic;font-size:11.5px'>{first('tagline')}</span>
        <span style='background:{TIDE};color:{LINEN};border-radius:999px;padding:4px 12px;font:10px {body}'>{first('cta')}</span>
      </div>
      <div style='font:7.5px {body};color:#5b6b6c;margin-top:6px'>{first('qualifier')}</div>"""
    dir_ = "rtl" if rtl else "ltr"
    if fmt == "1:1":
        side = "right" if not rtl else "left"
        body_html = f"""<div style='position:absolute;top:0;bottom:0;{side}:0;width:42%;background:url({img_uri}) center/cover'></div>
          <div dir='{dir_}' style='position:absolute;top:0;bottom:0;{"left" if not rtl else "right"}:0;width:58%;padding:22px 18px;box-sizing:border-box;color:{TIDE}'>{copy}</div>"""
    else:
        img_h = 46 if fmt == "4:5" else 44
        pad_top = "13%" if fmt == "9:16" else "0"
        pad_bottom = "14%" if fmt == "9:16" else "18px"
        body_html = f"""<div style='position:absolute;left:0;right:0;top:0;height:{img_h}%;background:url({img_uri}) center 20%/cover'></div>
          <div style='position:absolute;left:0;right:0;top:{img_h - 10}%;height:12%;background:linear-gradient(to bottom,{LINEN}00,{LINEN})'></div>
          <div dir='{dir_}' style='position:absolute;left:0;right:0;top:{img_h}%;bottom:0;padding:4px 18px {pad_bottom};box-sizing:border-box;color:{TIDE}'>{copy}</div>
          <div style='position:absolute;left:0;right:0;top:0;height:{pad_top};border-bottom:1px dashed #c0392b55'></div>""" + \
            (f"<div style='position:absolute;left:0;right:0;bottom:0;height:14%;border-top:1px dashed #c0392b55'></div>" if fmt == "9:16" else "")
    page = f"""{FONTS_LINK}
<div style='font-family:sans-serif;font-size:12px;color:#555;margin-bottom:6px'>{html.escape(draft['market'])} · {html.escape(draft['asset_id'])} {fmt} · {html.escape(draft['language'])} · v{draft['version']}{' · dashed lines = 9:16 safe zones' if fmt == '9:16' else ''}</div>
<div style='position:relative;width:{w}px;height:{h}px;background:{LINEN};overflow:hidden;border-radius:6px;box-shadow:0 0 0 1px #e6ddd2'>{body_html}</div>"""
    return page, h + 40


# ---------------------------------------------------------------- script
def _script_html(draft: dict) -> tuple[str, int]:
    rtl = "rtl" if draft["language"].startswith("ar") else "ltr"
    disp, body = _fonts(draft["language"])
    supers = [o["text"] for o in draft["on_screen"] if o["role"] != "label"]
    rows = "".join(f"<tr><td style='padding:6px;border-bottom:1px solid #eee;width:28px;color:#999'>{i}</td>"
                   f"<td dir='{rtl}' style='padding:6px;border-bottom:1px solid #eee;font-family:{body}'>{_e(v)}</td></tr>"
                   for i, v in enumerate(draft["fields"].get("vo_lines", []), 1))
    sup = "".join(f"<li dir='{rtl}'>{_e(s)}</li>" for s in supers)
    page = f"""{FONTS_LINK}<div style='font-family:sans-serif;font-size:13px;color:{TIDE}'>
<b>A02 · 30 s script · {html.escape(draft['language'])} · v{draft['version']}</b>
<table style='border-collapse:collapse;width:100%;margin-top:6px'>{rows}</table>
<p style='margin:10px 0 4px'><b>On-screen supers</b></p><ul style='font-family:{body};margin-top:0'>{sup}</ul></div>"""
    return page, 120 + 34 * len(draft["fields"].get("vo_lines", [])) + 22 * len(supers)


def render(draft: dict) -> tuple[str, int]:
    from core.data import load_master_assets
    master = next((a for a in load_master_assets() if a["asset_id"] == draft["asset_id"]), {})
    kind = master.get("type")
    if kind == "video":
        out = _video_html(draft)
        if out:
            return out
        return ("<p style='font-family:sans-serif'>Video preview needs the brand kit (unzip it into "
                "solvane_copilot/brand_kit/) and ffmpeg (pip install imageio-ffmpeg).</p>", 60)
    if kind == "static":
        return _static_html(draft, master.get("format", "4:5"))
    return _script_html(draft)
