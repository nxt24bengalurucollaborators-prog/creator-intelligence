"""MP4 renderer test: needs the brand kit and the fonts (skipped otherwise)."""
import subprocess

import pytest

import modules.localize as ml
from core import brand_kit
from modules import video_render
from tests.test_checker import GOOD, fake

ready = brand_kit.kit_root() is not None and video_render.fonts_ready() and brand_kit._ffmpeg() is not None


@pytest.mark.skipif(not ready, reason="brand kit, fonts (tools/get_fonts.py) or ffmpeg missing")
def test_render_6s_hindi_mp4(monkeypatch, tmp_path):
    monkeypatch.setattr(video_render, "EXPORTS", tmp_path)
    monkeypatch.setattr(ml, "call_json", fake(GOOD))
    monkeypatch.setattr(ml.claim_translations, "ensure", lambda *a, **k: {})
    draft, _ = ml.localize("IN", "A03", "hi-IN")
    out = video_render.render_mp4(draft)
    assert out.exists() and out.stat().st_size > 50_000
    probe = subprocess.run([brand_kit._ffmpeg(), "-i", str(out)], capture_output=True, text=True).stderr
    assert "1080x1920" in probe and "Duration: 00:00:06" in probe
    assert (tmp_path / f"{out.stem}.json").exists()
