#!/usr/bin/env python3
"""Render a review sheet of every logo concept on dark and light grounds."""
import os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROOT, "brand", "logos", "svg")

concepts = [
    ("01", "statement", "The Statement"),
    ("02", "maison", "The Maison"),
    ("03", "seal", "The Seal"),
    ("04", "question", "The Question"),
    ("05", "deco", "The Deco"),
    ("06", "heirloom", "The Heirloom"),
]

rows = []
for num, slug, name in concepts:
    rows.append(
        f"""
        <section class="row">
          <div class="meta"><span class="num">{num}</span><h2>{name}</h2></div>
          <div class="panel dark"><img src="logos/svg/{num}-{slug}-dark.svg" alt="{name} on dark"></div>
          <div class="panel light"><img src="logos/svg/{num}-{slug}-light.svg" alt="{name} on light"></div>
        </section>"""
    )

html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box}}
body{{margin:0;background:#0b0b0b;color:#FAF9F6;font-family:Georgia,serif;padding:40px}}
h1{{font-weight:400;letter-spacing:.3em;font-size:14px;color:#C5A059;text-transform:uppercase;margin:0 0 30px}}
.row{{display:grid;grid-template-columns:120px 1fr 1fr;gap:14px;margin-bottom:14px;align-items:stretch}}
.meta{{display:flex;flex-direction:column;justify-content:center;gap:8px}}
.num{{color:#C5A059;font-size:12px;letter-spacing:.3em}}
h2{{font-size:15px;font-weight:400;margin:0;font-family:Arial,sans-serif}}
.panel{{display:flex;align-items:center;justify-content:center;padding:28px;min-height:170px}}
.panel.dark{{background:#0D0D0D;border:1px solid #1e1e1e}}
.panel.light{{background:#F5EBE0}}
.panel img{{max-width:100%;max-height:130px;display:block}}
</style></head><body><h1>KOKO DID THAT — identity concepts</h1>{''.join(rows)}
<section class="row"><div class="meta"><span class="num">07</span><h2>Monogram</h2></div>
<div class="panel dark"><img src="logos/svg/07-monogram-dark.svg" alt="Monogram" style="max-height:150px"></div>
<div class="panel light"><img src="logos/svg/07-monogram-light.svg" alt="Monogram" style="max-height:150px"></div></section>
<section class="row"><div class="meta"><span class="num">08</span><h2>App Icon</h2></div>
<div class="panel dark"><img src="logos/svg/08-app-icon.svg" alt="App icon" style="max-height:150px"></div>
<div class="panel light"><img src="logos/svg/08-app-icon.svg" alt="App icon" style="max-height:150px"></div></section>
</body></html>"""

path = os.path.join(ROOT, "brand", "preview.html")
with open(path, "w", encoding="utf-8") as fh:
    fh.write(html)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 1400, "height": 1000}, device_scale_factor=1.4)
    page.goto("file://" + path)
    page.wait_for_timeout(600)
    page.screenshot(path="/tmp/logo-sheet.png", full_page=True)
    browser.close()
print("ok")
