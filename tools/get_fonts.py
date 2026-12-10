"""Download the fonts used to burn localized text into the MP4s (run once):

    python tools/get_fonts.py

Writes TTF files into solvane_copilot/.fonts/ :
  latin_display.ttf / latin_display_italic.ttf   Bodoni Moda (brand display serif)
  latin_body.ttf / latin_body_bold.ttf           Noto Sans
  deva.ttf / deva_bold.ttf                       Noto Sans Devanagari + Latin (merged, so "HydraVeil™" renders)
  arab.ttf / arab_bold.ttf                       Noto Kufi Arabic + Latin (merged)
  jp.ttf                                         IPAexGothic (Japanese + Latin)
Sources: the npm registry (@fontsource packages) and PyPI (japanize-matplotlib). All fonts are
under the SIL Open Font License or the IPA Font License, which allow this use.
"""
from __future__ import annotations

import io
import json
import tarfile
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / ".fonts"


def _get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def _npm_files(pkg: str, names: list[str]) -> dict[str, bytes]:
    meta = json.loads(_get(f"https://registry.npmjs.org/@fontsource/{pkg}/latest"))
    tar = tarfile.open(fileobj=io.BytesIO(_get(meta["dist"]["tarball"])), mode="r:gz")
    lic = next((m for m in tar.getmembers() if m.name.lower() in ("package/license", "package/license.md", "package/license.txt")), None)
    if lic:
        (OUT / f"LICENSE_{pkg}.txt").write_bytes(tar.extractfile(lic).read())
    out = {}
    for n in names:
        m = tar.getmember(f"package/files/{n}")
        out[n] = tar.extractfile(m).read()
    return out


def _woff_to_ttf(data: bytes) -> bytes:
    from fontTools.ttLib import TTFont
    f = TTFont(io.BytesIO(data))
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    return buf.getvalue()


def _merge(primary: bytes, latin: bytes, path: Path) -> None:
    """Merge a script subset with its Latin subset into one TTF (so mixed text needs one font)."""
    from fontTools.merge import Merger
    tmp = OUT / "_tmp"
    tmp.mkdir(exist_ok=True)
    a, b = tmp / "a.ttf", tmp / "b.ttf"
    a.write_bytes(_woff_to_ttf(primary))
    b.write_bytes(_woff_to_ttf(latin))
    Merger().merge([str(a), str(b)]).save(str(path))


def main() -> None:
    OUT.mkdir(exist_ok=True)
    done = []
    # Latin display (brand serif) and body
    f = _npm_files("bodoni-moda", ["bodoni-moda-latin-400-normal.woff", "bodoni-moda-latin-400-italic.woff"])
    (OUT / "latin_display.ttf").write_bytes(_woff_to_ttf(f["bodoni-moda-latin-400-normal.woff"]))
    (OUT / "latin_display_italic.ttf").write_bytes(_woff_to_ttf(f["bodoni-moda-latin-400-italic.woff"]))
    f = _npm_files("noto-sans", ["noto-sans-latin-400-normal.woff", "noto-sans-latin-600-normal.woff"])
    (OUT / "latin_body.ttf").write_bytes(_woff_to_ttf(f["noto-sans-latin-400-normal.woff"]))
    (OUT / "latin_body_bold.ttf").write_bytes(_woff_to_ttf(f["noto-sans-latin-600-normal.woff"]))
    done.append("latin")
    # Devanagari (+ Latin)
    f = _npm_files("noto-sans-devanagari", [f"noto-sans-devanagari-{s}-{w}-normal.woff"
                                            for s in ("devanagari", "latin") for w in (400, 600)])
    _merge(f["noto-sans-devanagari-devanagari-400-normal.woff"], f["noto-sans-devanagari-latin-400-normal.woff"], OUT / "deva.ttf")
    _merge(f["noto-sans-devanagari-devanagari-600-normal.woff"], f["noto-sans-devanagari-latin-600-normal.woff"], OUT / "deva_bold.ttf")
    done.append("devanagari")
    # Arabic (+ Latin)
    f = _npm_files("noto-kufi-arabic", [f"noto-kufi-arabic-{s}-{w}-normal.woff"
                                        for s in ("arabic", "latin") for w in (400, 600)])
    _merge(f["noto-kufi-arabic-arabic-400-normal.woff"], f["noto-kufi-arabic-latin-400-normal.woff"], OUT / "arab.ttf")
    _merge(f["noto-kufi-arabic-arabic-600-normal.woff"], f["noto-kufi-arabic-latin-600-normal.woff"], OUT / "arab_bold.ttf")
    done.append("arabic")
    # Japanese: IPAexGothic from the japanize-matplotlib source package on PyPI
    meta = json.loads(_get("https://pypi.org/pypi/japanize-matplotlib/json"))
    url = next(u["url"] for u in meta["urls"] if u["packagetype"] == "sdist")
    tar = tarfile.open(fileobj=io.BytesIO(_get(url)), mode="r:gz")
    ttf = next(m for m in tar.getmembers() if m.name.endswith("ipaexg.ttf"))
    (OUT / "jp.ttf").write_bytes(tar.extractfile(ttf).read())
    for m in tar.getmembers():
        if "IPA_Font_License" in m.name and m.isfile():
            (OUT / "LICENSE_IPAexGothic.txt").write_bytes(tar.extractfile(m).read())
    done.append("japanese")
    for p in (OUT / "_tmp").glob("*"):
        p.unlink()
    (OUT / "_tmp").rmdir()
    print("fonts ready in", OUT, "->", ", ".join(done))


if __name__ == "__main__":
    main()
