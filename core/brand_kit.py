"""Brand kit access (owned by Dev 1 / Dev 6): master videos, statics, lifestyle images, tokens.

Unzip the organisers' brand kit anywhere inside the project, e.g.
    solvane_copilot/brand_kit/<the folder with 01_Logo ... 06_Design_Tokens>
The finder looks for the folder that contains `05_Master_Campaign`.

Preview helpers make small, cached copies (videos 540 px wide, images as JPEG) so they
can be embedded in the browser preview without sending 10 MB to the page every time.
"""
from __future__ import annotations

import base64
import io
import json
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".preview_cache"
SEARCH_DIRS = [ROOT / "brand_kit", ROOT / "data_pack", ROOT, ROOT.parent]

MASTER_FILES = {
    "A01": "solvane_master_motion_15s.mp4",
    "A03": "solvane_master_motion_6s.mp4",
    "S11": "solvane_master_static_1x1.png",
    "S45": "solvane_master_static_4x5.png",
    "S916": "solvane_master_static_9x16.png",
}


@lru_cache(maxsize=1)
def kit_root() -> Path | None:
    for base in SEARCH_DIRS:
        if not base.exists():
            continue
        for hit in base.rglob("05_Master_Campaign"):
            if hit.is_dir():
                return hit.parent
    return None


def kit_status() -> str:
    r = kit_root()
    return f"brand kit found: {r.relative_to(ROOT.parent) if ROOT.parent in r.parents else r}" if r else \
        "brand kit NOT found: unzip it into solvane_copilot/brand_kit/"


def find(rel_or_name: str) -> Path | None:
    """A brand kit file by relative path or name; falls back to the Vybe UI's own copies in ui/assets."""
    r = kit_root()
    if r:
        p = r / rel_or_name
        if p.exists():
            return p
        hits = list(r.rglob(Path(rel_or_name).name))
        if hits:
            return hits[0]
    ui_assets = ROOT / "ui" / "assets"
    if ui_assets.exists():
        hits = list(ui_assets.rglob(Path(rel_or_name).name))
        if hits:
            return hits[0]
    return None


def master_media(asset_id: str) -> Path | None:
    name = MASTER_FILES.get(asset_id)
    return find(f"05_Master_Campaign/{name}") if name else None


def lifestyle_image(market: str) -> Path | None:
    return find(f"03_Lifestyle/solvane_lifestyle_{market}_2x3.png") or find("03_Lifestyle/solvane_lifestyle_global_2x3.png")


def tokens() -> dict:
    p = find("06_Design_Tokens/solvane_tokens.json")
    return json.loads(p.read_text()) if p else {}


# ---------------------------------------------------------------- preview helpers
def _ffmpeg() -> str | None:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which("ffmpeg")


def preview_video(asset_id: str) -> Path | None:
    """Small H.264 copy (540 px wide, no audio) for the browser preview, cached."""
    src = master_media(asset_id)
    if not src or src.suffix != ".mp4":
        return None
    CACHE.mkdir(exist_ok=True)
    out = CACHE / f"{asset_id}_540.mp4"
    if out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
        return out
    exe = _ffmpeg()
    if not exe:
        return src if src.stat().st_size < 4_000_000 else None
    subprocess.run([exe, "-y", "-v", "error", "-i", str(src), "-vf", "scale=540:-2", "-c:v", "libx264",
                    "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p", "-an",
                    "-movflags", "+faststart", str(out)], check=True)
    return out


def data_uri(path: Path, max_w: int | None = None) -> str:
    """Base64 data URI. Images are downscaled to max_w and sent as JPEG."""
    if path.suffix.lower() == ".mp4":
        return "data:video/mp4;base64," + base64.b64encode(path.read_bytes()).decode()
    CACHE.mkdir(exist_ok=True)
    key = CACHE / f"{path.stem}_{max_w or 'full'}.jpg"
    if not key.exists():
        from PIL import Image
        im = Image.open(path).convert("RGB")
        if max_w and im.width > max_w:
            im = im.resize((max_w, round(im.height * max_w / im.width)))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=82)
        key.write_bytes(buf.getvalue())
    return "data:image/jpeg;base64," + base64.b64encode(key.read_bytes()).decode()
