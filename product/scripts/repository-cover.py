#!/usr/bin/env python3
"""Compose the README cover from the project's own Press glyphs and artwork.

The checked-in SVG is the finished asset. Only maintainers redrawing it need
Python 3.11+, fontTools 4.61.1 (see press-type.py) and --write or --check.
"""
import argparse
import runpy
from pathlib import Path
from xml.etree import ElementTree as ET

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

PRODUCT = Path(__file__).resolve().parent.parent
TARGET = PRODUCT.parent / "docs" / "cover.svg"
PRESS = runpy.run_path(str(PRODUCT / "scripts" / "press-type.py"))
NS = "http://www.w3.org/2000/svg"


def word(text, x, y, size, color="#171916", tracking=0):
    """Reuse the web display typeface as paths (no embedded fonts)."""
    pen = SVGPathPen(None)
    offset = 0
    for char in text:
        name = PRESS["cmap"][ord(char)]
        glyph = PRESS["glyphs"][name]
        glyph.draw(TransformPen(pen, (1, 0, 0, -1, offset, 880)), None)
        offset += PRESS["metrics"][name][0] + tracking
    return (f'<path fill="{color}" transform="translate({x} {y}) scale({size/1000:g})"'
            f' d="{pen.getCommands()}"/>')


def illustration():
    """Use the still anonymous state, without hidden names or portraits."""
    data = (PRODUCT / "web" / "hero-art.html").read_text(encoding="utf-8")
    art = ET.fromstring(data[data.index("<svg "):data.index("</svg>") + 6])
    ET.register_namespace("", NS)
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    for parent in list(art.iter()):
        for node in list(parent):
            if node.get("class") == "st-face" or node.get("font-size") == "42":
                parent.remove(node)
        # The web focus ring is transient; this still must clear its right tick.
        if parent.text == "下雨也去吗？":
            parent.set("x", str(max(290, int(parent.get("x")))))
        if parent.get("class") == "st-cover":
            parent.set("x", str(max(288, int(parent.get("x")))))
        if "href" in parent.attrib:
            target = parent.attrib["href"]
            assert target.startswith("#st-")
            parent.set("{http://www.w3.org/1999/xlink}href", target)
    art.attrib.clear()
    art.set("viewBox", "0 0 1120 798")
    art.set("width", "650")
    art.set("height", "463.125")
    art.set("x", "584")
    art.set("y", "38")
    art.set("fill", "none")
    return ET.tostring(art, encoding="unicode")


def draw():
    mark = (PRODUCT / "client" / "assets" / "mark.svg").read_text(encoding="utf-8")
    icon = mark.split(">", 1)[1].split("</svg>", 1)[0]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="540" viewBox="0 0 1280 540" role="img" aria-labelledby="title desc">
  <title id="title">叠影 Scrollink · 拼接长图，匿名分享。</title>
  <desc id="desc">摄影社的两段对话被拼在一起，头像换成了代号。C 问下雨也去吗，B 回答小雨照常，暴雨会改期。</desc>
  <rect width="1280" height="540" rx="26" fill="#f8f7f2"/>
  <g fill="none" transform="translate(72 63)">{icon}</g>
  {word("叠影", 130, 65, 40)}
  {word("Scrollink", 224, 64, 43)}
  {word("拼接长图，", 66, 152, 108, tracking=-14)}
  <rect x="77" y="285" width="228" height="121" rx="10" fill="#fc522d"/>
  <rect x="69" y="277" width="228" height="121" rx="10" fill="#171916"/>
  {word("匿名", 77, 285, 107, "#fffefa", tracking=-8)}
  {word("分享。", 309, 285, 107, tracking=-10)}
  <g fill="#494b43" font-family="ui-monospace,Consolas,monospace" font-size="22" font-weight="600" letter-spacing="2">
    <text x="73" y="473">PNG</text><text x="161" y="473">ZIP</text><text x="249" y="473">PDF</text>
  </g>
  <path d="M143 456l-5 19m93-19l-5 19" stroke="#a5a49d" stroke-width="2"/>
  <path d="M325 465h186" stroke="#a5a49d" stroke-dasharray="8 8" stroke-width="2"/>
  <path d="M520 456v18m-9-9h18" stroke="#fa532e" stroke-width="3"/>
  {illustration()}
</svg>
'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    cover = draw().encode("utf-8")
    ET.fromstring(cover)
    if args.write:
        TARGET.write_bytes(cover)
    elif TARGET.read_bytes() != cover:
        raise SystemExit("Run python3 product/scripts/repository-cover.py --write")
    print("docs/cover.svg", len(cover))
