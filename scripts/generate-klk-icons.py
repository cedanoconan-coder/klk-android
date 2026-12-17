"""Render the approved KLK mark for web, legacy and adaptive Android launchers."""
import argparse
from copy import deepcopy
from pathlib import Path
from xml.etree import ElementTree as ET
from io import BytesIO

import cairosvg
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", NS)
SOURCE = ET.parse(ROOT / "icon.svg").getroot()

def render(size, layer="all", scale=1.0):
    node = deepcopy(SOURCE)
    for child in list(node):
        name = child.get("id")
        if name == "background" and layer == "art":
            node.remove(child)
        if name == "art":
            if layer == "background":
                node.remove(child)
            elif scale != 1.0:
                offset = 256 * (1 - scale)
                child.set("transform", f"translate({offset} {offset}) scale({scale})")
    data = cairosvg.svg2png(bytestring=ET.tostring(node), output_width=size, output_height=size)
    return Image.open(BytesIO(data)).convert("RGBA")

def save(img, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, optimize=True)
    with Image.open(dest) as check:
        assert check.size == img.size and check.format == "PNG"

def rounded(img, circle=False):
    size = img.width
    mask = Image.new("L", (size*4, size*4))
    d = ImageDraw.Draw(mask)
    if circle:
        d.ellipse((0,0,size*4-1,size*4-1), fill=255)
    else:
        d.rounded_rectangle((0,0,size*4-1,size*4-1), radius=round(size*.22*4), fill=255)
    img.putalpha(mask.resize(img.size, Image.Resampling.LANCZOS))
    return img

def web():
    for size in (192, 512, 1024):
        save(rounded(render(size)), ROOT / f"icon-{size}.png")
    # Keep every element within the PWA circular safe zone.
    save(render(512, scale=.68), ROOT / "icon-maskable-512.png")
    master = rounded(render(1024))
    for dest in (ROOT / "assets/klk-icono-oficial(1).png", ROOT / "klk-icono-oficial(1).png"):
        save(master, dest)

def android():
    res = ROOT / "android/app/src/main/res"
    assert res.is_dir(), "Run cap add android before generating Android resources"
    for density, size in (("mdpi",108),("hdpi",162),("xhdpi",216),("xxhdpi",324),("xxxhdpi",432)):
        dest = res / f"mipmap-{density}"
        legacy = round(size * 48 / 108)
        save(rounded(render(legacy, scale=.86)), dest / "ic_launcher.png")
        save(rounded(render(legacy, scale=.77), True), dest / "ic_launcher_round.png")
        # Android's 108dp layer has a 66dp safe zone. Leave ample space for masks.
        save(render(size, layer="art", scale=.59), dest / "ic_launcher_foreground.png")
        save(render(size, layer="background"), dest / "klk_launcher_background.png")
    adaptive = res / "mipmap-anydpi-v26"
    adaptive.mkdir(parents=True, exist_ok=True)
    xml = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/klk_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
'''
    for name in ("ic_launcher.xml","ic_launcher_round.xml"):
        (adaptive / name).write_text(xml, encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--android", action="store_true")
    args = parser.parse_args()
    if args.android:
        android()
    else:
        web()
