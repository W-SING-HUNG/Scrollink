#!/usr/bin/env python3
"""Maintain the fictional chat's drawing without redrawing the rest of the chat.
Optional tools: Inkscape 1.4 and Pillow 13.0, libwebp 1.6 for stable output.
No font, generated photo, network resource or personal file is required.
"""
from argparse import ArgumentParser
from io import BytesIO
import os
from pathlib import Path
from subprocess import run, PIPE
from tempfile import TemporaryDirectory

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "product" / "client" / "assets"
ART = ROOT / "docs" / "hotpot.svg"
SPEC = {"demo-1.webp": (780, 1688), "demo-long.webp": (780, 3252)}
# Includes the previous picture's compression fringe. No avatar,
# name, chat line or seam is within these bounds.
BOX = (178, 542, 659, 869)
ART_AT = (184 - BOX[0], 548 - BOX[1])


def panel():
    with TemporaryDirectory(prefix="scrollink-card-") as work:
        dst = Path(work) / "clip.png"
        env = dict(os.environ, XDG_CACHE_HOME=work, XDG_CONFIG_HOME=work)
        run(["inkscape", str(ART), "--export-filename", str(dst)],
            cwd=work, env=env, stdout=PIPE, stderr=PIPE, check=True)
        drawing = Image.open(dst).convert("RGBA")
    if drawing.size != (468, 312):
        raise ValueError("hotpot card dimensions changed")
    paper = Image.new("RGB", (BOX[2]-BOX[0], BOX[3]-BOX[1]), (238, 242, 245))
    paper.paste(drawing, ART_AT, drawing.getchannel("A"))
    return paper


def main():
    parser = ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = parser.parse_args()
    drawing = panel()
    for file, size in SPEC.items():
        target = ASSETS / file
        with Image.open(target) as src:
            screenshot = src.convert("RGB")
        if screenshot.size != size:
            raise ValueError("unexpected dimensions: " + file)
        if args.write:
            screenshot.paste(drawing, BOX[:2])
            out = BytesIO()
            screenshot.save(out, "WEBP", lossless=True, quality=100, method=6)
            with Image.open(out) as reloaded:
                if ImageChops.difference(screenshot, reloaded.convert("RGB")).getbbox():
                    raise ValueError("WebP changed the input pixels: " + file)
            target.write_bytes(out.getvalue())
        elif ImageChops.difference(drawing, screenshot.crop(BOX)).getbbox():
            raise SystemExit(file + " does not match docs/hotpot.svg (use --write)")
        print(file, "%d × %d" % size, "card checked")


if __name__ == "__main__":
    main()
