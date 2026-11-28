#!/usr/bin/env python3
"""
Build production assets for the KOKO DID THAT mockup site.

  * subsets the brand typefaces to woff2
  * generates responsive WebP derivatives + optimised JPEG fallbacks
  * creates the social card and icon set
  * copies the logo package into the deployable site tree

Run with the project virtualenv:  ../.venv/bin/python scripts/build_assets.py
"""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import sys

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_SRC = os.path.join(ROOT, "site", "assets", "fonts")
IMG_OUT = os.path.join(ROOT, "site", "assets", "img")
MASTER = os.path.join(ROOT, "brand", "photography")
BRAND_OUT = os.path.join(IMG_OUT, "brand")

WIDTHS = (480, 800, 1200, 1800)

FONT_MAP = {
    "CormorantGaramond-Variable.ttf": "cormorant-var.woff2",
    "CormorantGaramond-Italic-Variable.ttf": "cormorant-italic-var.woff2",
    "Jost-Variable.ttf": "jost-var.woff2",
    "PlusJakartaSans-Variable.ttf": "jakarta-var.woff2",
}

UNICODES = "U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-201D,U+2022,U+2026,U+00B7,U+2192,U+00D7,U+2713,U+2726,U+20AC,U+00A3,U+00A5"


def build_fonts():
    for src, out in FONT_MAP.items():
        src_path = os.path.join(FONT_SRC, src)
        out_path = os.path.join(FONT_SRC, out)
        if not os.path.exists(src_path):
            print("  missing font", src)
            continue
        cmd = [
            sys.executable,
            "-m",
            "fontTools.subset",
            src_path,
            f"--unicodes={UNICODES}",
            "--layout-features=kern,liga,calt,onum,lnum,pnum,tnum,case",
            "--flavor=woff2",
            "--no-hinting",
            "--desubroutinize",
            f"--output-file={out_path}",
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
        print(f"  font  {out:32s} {os.path.getsize(out_path) // 1024:>4d} KB")


def build_images():
    os.makedirs(MASTER, exist_ok=True)
    os.makedirs(IMG_OUT, exist_ok=True)
    sources = sorted(glob.glob(os.path.join(IMG_OUT, "*.jpg")))
    for path in sources:
        if os.path.basename(path) == "og-koko.jpg":
            continue
        name = os.path.splitext(os.path.basename(path))[0]
        master = os.path.join(MASTER, f"{name}.jpg")
        if not os.path.exists(master):
            shutil.move(path, master)
        with Image.open(master) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            w, h = im.size
            for target in WIDTHS:
                if target > w * 1.05:
                    continue
                resized = im.resize((target, round(h * target / w)), Image.LANCZOS)
                out = os.path.join(IMG_OUT, f"{name}-{target}.webp")
                resized.save(out, "WEBP", quality=80, method=6)
            fallback_w = min(1400, w)
            fallback = im.resize((fallback_w, round(h * fallback_w / w)), Image.LANCZOS)
            fallback.save(os.path.join(IMG_OUT, f"{name}.jpg"), "JPEG", quality=82, optimize=True, progressive=True)
        print(f"  image {name}")


def build_social_card():
    src = os.path.join(MASTER, "hero-cinema.jpg")
    if not os.path.exists(src):
        return
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        target = (1200, 630)
        fitted = ImageOps.fit(im, target, Image.LANCZOS, centering=(0.55, 0.5))
        # darken the left third for the overlaid wordmark
        overlay = Image.new("RGBA", target, (13, 13, 13, 0))
        from PIL import ImageDraw

        draw = ImageDraw.Draw(overlay)
        for x in range(0, 720):
            alpha = int(150 * (1 - x / 720) ** 1.4)
            draw.line([(x, 0), (x, target[1])], fill=(13, 13, 13, alpha))
        fitted = Image.alpha_composite(fitted.convert("RGBA"), overlay).convert("RGB")
        fitted.save(os.path.join(IMG_OUT, "og-koko.jpg"), "JPEG", quality=88, optimize=True)
    print("  social card")


def sync_brand():
    os.makedirs(os.path.join(BRAND_OUT, "logos"), exist_ok=True)
    for svg in glob.glob(os.path.join(ROOT, "brand", "logos", "svg", "*.svg")):
        shutil.copy2(svg, os.path.join(BRAND_OUT, "logos", os.path.basename(svg)))
    for name in ("nav-dark.svg", "nav-light.svg"):
        src = os.path.join(ROOT, "brand", "logos", "svg", name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(BRAND_OUT, name))
    icon = os.path.join(ROOT, "brand", "logos", "svg", "08-app-icon.svg")
    if os.path.exists(icon):
        shutil.copy2(icon, os.path.join(BRAND_OUT, "favicon.svg"))
    print("  brand synced")


def build_icons():
    from playwright.sync_api import sync_playwright

    icon_svg = os.path.join(BRAND_OUT, "favicon.svg")
    if not os.path.exists(icon_svg):
        return
    sizes = {"apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512, "favicon-32.png": 32}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/chromium")
        for name, size in sizes.items():
            page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
            page.goto(f"file://{icon_svg}")
            page.set_viewport_size({"width": size, "height": size})
            page.screenshot(path=os.path.join(BRAND_OUT, name), omit_background=True)
            page.close()
        browser.close()
    print("  icons")


def main():
    print("Fonts")
    build_fonts()
    print("Images")
    build_images()
    build_social_card()
    print("Brand")
    sync_brand()
    build_icons()
    print("Done")


if __name__ == "__main__":
    main()
