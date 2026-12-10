"""Localized MP4 renderer (owned by Dev 6).

render_mp4(draft) -> Path to exports/<market>_<asset>_<language>_v<version>.mp4

How: the master video (1080x1920, 30 fps) is the base. For each scene in the draft's on_screen
list we draw a transparent 1080x1920 PNG layer with Pillow (Raqm shaping, so Hindi conjuncts and
Arabic joining are correct): a linen panel that hides the English super, then the localized
text. ffmpeg overlays every layer only between its start and end time. The SOLVANE wordmark of
the end card is never covered (M02); only its tagline and CTA lines are replaced.
Positions are the same as the browser preview (modules/preview.VIDEO_LAYOUT), scaled to 1080 px.

Needs: fonts (python tools/get_fonts.py) and ffmpeg (pip install imageio-ffmpeg).
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from core import brand_kit
from modules.preview import VIDEO_LAYOUT, W as PREVIEW_W

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / ".fonts"
EXPORTS = ROOT / "exports"
FW, FH = 1080, 1920
SCALE = FW / PREVIEW_W
TIDE, DEW, LINEN, SAND = (31, 58, 61, 255), (62, 140, 135, 255), (251, 247, 242, 255), (233, 217, 196, 255)


class FontsMissing(RuntimeError):
    pass


def _font_file(language: str, kind: str) -> Path:
    lang = language.split("-")[0]
    name = {"hi": {"d": "deva_bold", "di": "deva", "b": "deva", "bold": "deva_bold"},
            "ar": {"d": "arab_bold", "di": "arab", "b": "arab", "bold": "arab_bold"},
            "ja": {"d": "jp", "di": "jp", "b": "jp", "bold": "jp"}}.get(lang, {
                "d": "latin_display", "di": "latin_display_italic", "b": "latin_body", "bold": "latin_body_bold"})[kind]
    p = FONTS / f"{name}.ttf"
    if not p.exists():
        raise FontsMissing("Fonts not installed: run  python tools/get_fonts.py")
    return p


_CMAPS: dict[str, set[int]] = {}


def _cmap(path: Path) -> set[int]:
    if str(path) not in _CMAPS:
        from fontTools.ttLib import TTFont
        _CMAPS[str(path)] = set(TTFont(str(path), lazy=True).getBestCmap())
    return _CMAPS[str(path)]


def _runs(line: str, primary: Path, fallback: Path) -> list[tuple[str, Path]]:
    """Split a line into runs by font: characters the primary font lacks (e.g. ™ in the Japanese
    font) are drawn with the fallback Latin font."""
    have = _cmap(primary)
    runs: list[tuple[str, Path]] = []
    for ch in line:
        f = primary if (ord(ch) in have or ch in "\u2066\u2069\u200e") else fallback
        if runs and runs[-1][1] == f:
            runs[-1] = (runs[-1][0] + ch, f)
        else:
            runs.append((ch, f))
    return runs


def _has_rtl(text: str) -> bool:
    return any("\u0590" <= ch <= "\u08ff" for ch in text)


def fonts_ready() -> bool:
    return all((FONTS / f"{n}.ttf").exists() for n in
               ("latin_display", "latin_display_italic", "latin_body", "latin_body_bold", "deva", "arab", "jp"))


def _wrap(text: str, font: ImageFont.FreeTypeFont, max_w: float, language: str, direction) -> list[str]:
    """Wrap to max_w. Japanese wraps after punctuation or between characters; others between words."""
    def width(s):
        return font.getlength(s, direction=direction)
    if width(text) <= max_w:
        return [text]
    if language.startswith("ja"):
        lines, cur = [], ""
        for ch in text:
            if width(cur + ch) > max_w and cur:
                cut = max(cur.rfind("、"), cur.rfind("。"), cur.rfind(" "))
                if cut > len(cur) // 2:
                    lines.append(cur[:cut + 1]); cur = cur[cut + 1:]
                else:
                    lines.append(cur); cur = ""
            cur += ch
        return lines + ([cur] if cur else [])
    lines, cur = [], ""
    for word in text.split(" "):
        trial = f"{cur} {word}".strip()
        if width(trial) > max_w and cur:
            lines.append(cur); cur = word
        else:
            cur = trial
    return lines + ([cur] if cur else [])


def _text_layer(text: str, top_pct: float, kind: str, size_px: float, language: str, *, center=False,
                pill=None, color=TIDE) -> Image.Image:
    """One transparent full-frame layer with the text block. pill = None | 'outline' | 'filled' | 'label'."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rtl_layout = language.startswith("ar")                 # right-aligned layout in Arabic
    direction = "rtl" if rtl_layout and _has_rtl(text) else "ltr"   # Latin-only lines stay left-to-right
    lang = language.split("-")[0]
    size = round(size_px * SCALE)
    primary = _font_file(language, kind)
    fallback = _font_file("en", "bold" if kind == "bold" else "b")
    font = ImageFont.truetype(str(primary), size)
    margin = 0.08 * FW
    max_w = FW * (0.84 if not pill else 0.7)
    lines = _wrap(text, font, max_w, language, direction)
    line_h = round(size * 1.3)
    y = top_pct / 100 * FH
    for line in lines:
        runs = [(line, primary)] if direction == "rtl" else _runs(line, primary, fallback)
        fonts = {p: ImageFont.truetype(str(p), size) for _, p in runs}
        w = sum(fonts[p].getlength(t, direction=direction) for t, p in runs)
        if center:
            x = (FW - w) / 2
        elif rtl_layout or pill == "label":
            x = FW - margin - w
        else:
            x = margin
        if pill:
            # box from the real ink extent of the line, so the text sits centred in the pill
            top_ink = min(d.textbbox((0, y), t, font=fonts[p], direction=direction)[1] for t, p in runs)
            bot_ink = max(d.textbbox((0, y), t, font=fonts[p], direction=direction)[3] for t, p in runs)
            px, py = size * 0.6, size * 0.32
            box = (x - px, top_ink - py, x + w + px, bot_ink + py)
            r = (box[3] - box[1]) / 2
            if pill == "filled":
                d.rounded_rectangle(box, r, fill=TIDE)
            elif pill == "label":
                d.rounded_rectangle(box, r, fill=(251, 247, 242, 215), outline=SAND, width=3)
            else:
                d.rounded_rectangle(box, r, outline=TIDE, width=3)
        fill = LINEN if pill == "filled" else color
        cx = x
        for t, p in runs:
            d.text((cx, y), t, font=fonts[p], fill=fill, direction=direction, language=lang)
            cx += fonts[p].getlength(t, direction=direction)
        y += line_h + (size * 0.35 if pill else 0)
    return img


def _band_layer(top_pct: float, bottom_pct: float) -> Image.Image:
    """Linen panel with a soft top edge, hiding the master's English super."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    y0, y1 = int(top_pct / 100 * FH), int(bottom_pct / 100 * FH)
    fade = int(0.16 * (y1 - y0))
    d = ImageDraw.Draw(img)
    for y in range(y0, y1):
        a = 255 if y - y0 >= fade else int(255 * (y - y0) / max(fade, 1))
        d.line([(0, y), (FW, y)], fill=(251, 247, 242, a))
    return img


def _end_box_layer(top_pct: float, bottom_pct: float) -> Image.Image:
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle((0.12 * FW, top_pct / 100 * FH, 0.88 * FW, bottom_pct / 100 * FH),
                                          46, fill=(240, 248, 246, 255))
    return img


def build_layers(draft: dict, workdir: Path) -> list[tuple[Path, float, float]]:
    """[(png, start, end)] in drawing order: covers first, then text."""
    lay = VIDEO_LAYOUT[draft["asset_id"]]
    lang = draft["language"]
    dur = float(draft["duration"])
    covers, texts, lower, end_start, chip_i = [], [], [], None, 0
    for o in draft["on_screen"]:
        role, s, e, t = o["role"], float(o["start"]), float(o["end"]), o["text"]
        end_t = dur + 1 if abs(e - dur) < 0.01 else e
        if role == "endcard":
            end_start = s
            continue
        if role == "chip":
            top = lay["chips"][min(chip_i, len(lay["chips"]) - 1)]
            chip_i += 1
            texts.append((_text_layer(t, top, "b", lay["chip_size"], lang, pill="outline"), s, end_t))
            lower.append((s, e))
        elif role == "label":
            top, _, size = lay["label"]
            texts.append((_text_layer(t, top, "bold", size, lang, pill="label"), s, end_t))
        elif role == "cta" and "cta" in lay:
            top, _, size = lay["cta"]
            texts.append((_text_layer(t, top, "bold", size, lang, center=True, pill="filled"), s, end_t))
        elif role == "tagline" and "tagline" in lay:
            top, kind, size = lay["tagline"]
            texts.append((_text_layer(t, top, kind, size, lang, center=True, color=DEW), s, end_t))
        elif role in lay and role not in ("cta", "tagline", "label"):
            top, kind, size = lay[role]
            texts.append((_text_layer(t, top, kind, size, lang, color=DEW if kind == "di" else TIDE), s, end_t))
            lower.append((s, e))
    # one cover per distinct on-screen window (merged when they touch)
    merged = []
    for s, e in sorted(set(lower)):
        if merged and s <= merged[-1][1] + 0.05:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    band = _band_layer(*lay["band"])
    for s, e in merged:
        covers.append((band, max(0.0, s - 0.3), e + 0.3))
    if end_start is not None:
        covers.append((_end_box_layer(*lay["end_band"]), end_start - 0.2, dur + 1))
    out = []
    for i, (img, s, e) in enumerate(covers + texts):
        p = workdir / f"layer_{i:02d}.png"
        img.save(p)
        out.append((p, round(s, 2), round(e, 2)))
    return out


def render_mp4(draft: dict) -> Path:
    src = brand_kit.master_media(draft["asset_id"])
    if not src or src.suffix != ".mp4" or draft["asset_id"] not in VIDEO_LAYOUT:
        raise ValueError(f"{draft['asset_id']} is not a master video in the brand kit")
    exe = brand_kit._ffmpeg()
    if not exe:
        raise RuntimeError("ffmpeg not found: pip install imageio-ffmpeg")
    EXPORTS.mkdir(exist_ok=True)
    stem = f"{draft['market']}_{draft['asset_id']}_{draft['language']}_v{draft['version']}"
    work = EXPORTS / f".work_{stem}"
    work.mkdir(exist_ok=True)
    layers = build_layers(draft, work)
    cmd = [exe, "-y", "-v", "error", "-i", str(src)]
    for p, _, _ in layers:
        cmd += ["-i", str(p)]
    chain, prev = [], "[0:v]"
    for i, (_, s, e) in enumerate(layers, start=1):
        tag = f"[v{i}]"
        chain.append(f"{prev}[{i}:v]overlay=0:0:enable='between(t,{s},{e})'{tag}")
        prev = tag
    out = EXPORTS / f"{stem}.mp4"
    cmd += ["-filter_complex", ";".join(chain), "-map", prev, "-c:v", "libx264", "-preset", "veryfast",
            "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(out)]
    subprocess.run(cmd, check=True)
    # sidecar: exactly what text is in the file, and when (for the audit trail and reviewers)
    (EXPORTS / f"{stem}.json").write_text(json.dumps(
        {k: draft[k] for k in ("market", "asset_id", "language", "version", "on_screen", "claims_used")}
        | {"pending_legal": draft.get("pending_legal", []), "source_video": src.name},
        ensure_ascii=False, indent=1), encoding="utf-8")
    for p, _, _ in layers:
        p.unlink()
    work.rmdir()
    return out
