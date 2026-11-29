#!/usr/bin/env python3
"""
KOKO DID THAT — vector identity generator.

Converts the brand typefaces to outlines with HarfBuzz shaping + fontTools,
then composes six distinct logo concepts in three colourways each.

Outputs:
  brand/logos/svg/*.svg      self-contained vector files (no font dependency)
  brand/logos/logo-manifest.json

Requires: fonttools, uharfbuzz  (see scripts/requirements-brand.txt)
"""
from __future__ import annotations

import io
import json
import math
import os
from dataclasses import dataclass
from typing import Iterable

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_DIR = os.path.join(ROOT, "site", "assets", "fonts")
OUT_DIR = os.path.join(ROOT, "brand", "logos", "svg")

SERIF = os.path.join(FONT_DIR, "CormorantGaramond-Variable.ttf")
SERIF_IT = os.path.join(FONT_DIR, "CormorantGaramond-Italic-Variable.ttf")
ITALIANA = os.path.join(FONT_DIR, "Italiana-Regular.ttf")
JOST = os.path.join(FONT_DIR, "Jost-Variable.ttf")

GOLD_LIGHT = "#C5A059"
GOLD_BRIGHT = "#D4AF37"
GOLD_DEEP = "#8A6A2F"
OBSIDIAN = "#111111"
IVORY = "#FAF9F6"


# --------------------------------------------------------------------------- #
# Type
# --------------------------------------------------------------------------- #
@dataclass
class Glyph:
    name: str
    advance: float
    x_offset: float
    y_offset: float


class Face:
    """A shaped, instanced typeface."""

    _cache: dict[tuple[str, float | None], "Face"] = {}

    def __new__(cls, path: str, weight: float | None = None):
        key = (path, weight)
        if key in cls._cache:
            return cls._cache[key]
        obj = super().__new__(cls)
        cls._cache[key] = obj
        return obj

    def __init__(self, path: str, weight: float | None = None):
        if getattr(self, "_ready", False):
            return
        tt = TTFont(path)
        if weight is not None and "fvar" in tt:
            tt = instantiateVariableFont(tt, {"wght": weight}, inplace=False, updateFontNames=False)
        buf = io.BytesIO()
        tt.save(buf)
        self.tt = tt
        self.upem = tt["head"].unitsPerEm
        self.glyphset = tt.getGlyphSet()
        self.hbfont = hb.Font(hb.Face(buf.getvalue()))
        self.hbfont.scale = (self.upem, self.upem)
        self._ready = True

    def shape(self, text: str, size: float, tracking: float = 0.0) -> list[Glyph]:
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hbfont, buf, {"kern": True, "liga": True, "calt": True})
        scale = size / self.upem
        out: list[Glyph] = []
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            out.append(
                Glyph(
                    self.tt.getGlyphName(info.codepoint),
                    pos.x_advance * scale + tracking * size,
                    pos.x_offset * scale,
                    pos.y_offset * scale,
                )
            )
        if out:
            out[-1].advance -= tracking * size
        return out

    def path_for(self, glyph: Glyph, x: float, y: float, size: float) -> tuple[str, tuple | None]:
        scale = size / self.upem
        transform = (scale, 0, 0, -scale, x + glyph.x_offset, y - glyph.y_offset)
        spen = SVGPathPen(self.glyphset, ntos=lambda v: f"{v:.2f}")
        self.glyphset[glyph.name].draw(TransformPen(spen, transform))
        bpen = BoundsPen(self.glyphset)
        self.glyphset[glyph.name].draw(TransformPen(bpen, transform))
        return spen.getCommands(), bpen.bounds

    def measure(self, text: str, size: float, tracking: float = 0.0) -> float:
        return sum(g.advance for g in self.shape(text, size, tracking))

    def text_path(
        self, text: str, x: float, y: float, size: float, tracking: float = 0.0, anchor: str = "start"
    ) -> tuple[str, tuple | None, float]:
        glyphs = self.shape(text, size, tracking)
        width = sum(g.advance for g in glyphs)
        if anchor == "middle":
            x -= width / 2
        elif anchor == "end":
            x -= width
        parts: list[str] = []
        box: tuple | None = None
        cursor = x
        for g in glyphs:
            d, b = self.path_for(g, cursor, y, size)
            if d:
                parts.append(d)
            box = union(box, b)
            cursor += g.advance
        return " ".join(parts), box, width


def union(a, b):
    if a is None:
        return b
    if b is None:
        return a
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


# --------------------------------------------------------------------------- #
# Canvas
# --------------------------------------------------------------------------- #
class Canvas:
    def __init__(self, w: int, h: int, pad: int = 36):
        self.w, self.h, self.pad = w, h, pad
        self.items: list[tuple[str, tuple]] = []
        self.defs: list[str] = []

    # primitives ------------------------------------------------------------
    def path(self, d: str, box: tuple | None, fill: str, opacity: float = 1.0):
        if not d or box is None:
            return
        op = f' fill-opacity="{opacity}"' if opacity != 1 else ""
        self.items.append((f'<path d="{d}" fill="{fill}"{op}/>', box))

    def rect(self, x, y, w, h, fill, rx=0.0, opacity=1.0):
        op = f' fill-opacity="{opacity}"' if opacity != 1 else ""
        r = f' rx="{rx:.2f}"' if rx else ""
        self.items.append(
            (f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}"{r} fill="{fill}"{op}/>', (x, y, x + w, y + h))
        )

    def line(self, x1, y1, x2, y2, stroke, width=1.0):
        self.items.append(
            (
                f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" stroke="{stroke}" stroke-width="{width:.2f}" stroke-linecap="butt"/>',
                (min(x1, x2) - width, min(y1, y2) - width, max(x1, x2) + width, max(y1, y2) + width),
            )
        )

    def circle(self, cx, cy, r, stroke=None, width=1.0, fill="none"):
        self.items.append(
            (
                f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="{fill}" stroke="{stroke or "none"}" stroke-width="{width:.2f}"/>',
                (cx - r - width, cy - r - width, cx + r + width, cy + r + width),
            )
        )

    def diamond(self, cx, cy, r, fill):
        d = f"M{cx:.2f},{cy - r:.2f} L{cx + r:.2f},{cy:.2f} L{cx:.2f},{cy + r:.2f} L{cx - r:.2f},{cy:.2f} Z"
        self.path(d, (cx - r, cy - r, cx + r, cy + r), fill)

    def diamond_outline(self, cx, cy, r, stroke, width=1.0):
        d = f"M{cx:.2f},{cy - r:.2f} L{cx + r:.2f},{cy:.2f} L{cx:.2f},{cy + r:.2f} L{cx - r:.2f},{cy:.2f} Z"
        self.items.append(
            (
                f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width:.2f}"/>',
                (cx - r - width, cy - r - width, cx + r + width, cy + r + width),
            )
        )

    def stroke_path(self, d, box, stroke, width=1.0, opacity=1.0):
        op = f' stroke-opacity="{opacity}"' if opacity != 1 else ""
        self.items.append(
            (
                f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width:.2f}" '
                f'stroke-linecap="round" stroke-linejoin="round"{op}/>',
                (box[0] - width, box[1] - width, box[2] + width, box[3] + width),
            )
        )

    # text ------------------------------------------------------------------
    def text(self, face: Face, text, x, y, size, fill, tracking=0.0, anchor="start", opacity=1.0):
        d, box, width = face.text_path(text, x, y, size, tracking, anchor)
        self.path(d, box, fill, opacity)
        return width

    def arc_text(self, face: Face, text, cx, cy, r, size, fill, tracking=0.0, at_top=True, spread=1.0):
        """Place text along a circle. at_top=True reads left->right over the top."""
        glyphs = face.shape(text, size, tracking)
        total = sum(g.advance for g in glyphs)
        total_angle = (total / r) * spread
        start = (-math.pi / 2) - total_angle / 2 if at_top else (math.pi / 2) + total_angle / 2
        step_sign = 1 if at_top else -1
        angle = start
        for g in glyphs:
            dtheta = (g.advance / r) * spread * step_sign
            mid = angle + dtheta / 2
            px = cx + r * math.cos(mid)
            py = cy + r * math.sin(mid)
            rot = math.degrees(mid) + (90 if at_top else -90)
            transform = (
                f"translate({px:.2f},{py:.2f}) rotate({rot:.3f}) translate({-g.advance / 2:.2f},0)"
            )
            inner = SVGPathPen(face.glyphset, ntos=lambda v: f"{v:.2f}")
            s = size / face.upem
            t = (s, 0, 0, -s, g.x_offset, -g.y_offset)
            face.glyphset[g.name].draw(TransformPen(inner, t))
            commands = inner.getCommands()
            if commands:
                bpen = BoundsPen(face.glyphset)
                face.glyphset[g.name].draw(TransformPen(bpen, t))
                box = bpen.bounds
                # approximate bbox in canvas space
                if box:
                    pts = [(box[0], box[1]), (box[2], box[1]), (box[0], box[3]), (box[2], box[3])]
                    rad = math.radians(rot)
                    xs, ys = [], []
                    for bx, by in pts:
                        xs.append(px + bx * math.cos(rad) - by * math.sin(rad) - g.advance / 2 * math.cos(rad))
                        ys.append(py + bx * math.sin(rad) + by * math.cos(rad) - g.advance / 2 * math.sin(rad))
                    bbox = (min(xs), min(ys), max(xs), max(ys))
                else:
                    bbox = (px - 10, py - 10, px + 10, py + 10)
                self.items.append(
                    (f'<g transform="{transform}"><path d="{commands}" fill="{fill}"/></g>', bbox)
                )
            angle += dtheta

    # output ----------------------------------------------------------------
    def render_tight(self, title: str, desc: str, pad: float = 0.0) -> str:
        box = None
        for _, b in self.items:
            box = union(box, b)
        assert box, "empty canvas"
        x0, y0, x1, y1 = box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad
        body = "\n    ".join(i[0] for i in self.items)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.2f} {y0:.2f} {x1 - x0:.2f} {y1 - y0:.2f}" '
            f'role="img" aria-labelledby="t d">\n'
            f'  <title id="t">{title}</title>\n  <desc id="d">{desc}</desc>\n'
            f'  <g>\n    {body}\n  </g>\n</svg>\n'
        )

    def render(self, title: str, desc: str) -> str:
        box = None
        for _, b in self.items:
            box = union(box, b)
        assert box, "empty canvas"
        bw, bh = box[2] - box[0], box[3] - box[1]
        scale = min((self.w - 2 * self.pad) / bw, (self.h - 2 * self.pad) / bh)
        tx = (self.w - bw * scale) / 2 - box[0] * scale
        ty = (self.h - bh * scale) / 2 - box[1] * scale
        body = "\n    ".join(i[0] for i in self.items)
        defs = ("\n    " + "\n    ".join(self.defs)) if self.defs else ""
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" '
            f'width="{self.w}" height="{self.h}" role="img" aria-labelledby="t d">\n'
            f'  <title id="t">{title}</title>\n  <desc id="d">{desc}</desc>{defs}\n'
            f'  <g transform="translate({tx:.2f},{ty:.2f}) scale({scale:.5f})">\n    {body}\n  </g>\n</svg>\n'
        )


# --------------------------------------------------------------------------- #
# Palettes
# --------------------------------------------------------------------------- #
PALETTES = {
    "dark": {"ink": IVORY, "accent": GOLD_BRIGHT, "muted": "#C9BFAE", "rule": "#8E7A4E"},
    "light": {"ink": OBSIDIAN, "accent": GOLD_DEEP, "muted": "#5A5148", "rule": "#B79A63"},
    "gold": {"ink": GOLD_LIGHT, "accent": "#E8CE8F", "muted": "#C5A059", "rule": "#C5A059"},
}


# --------------------------------------------------------------------------- #
# Concepts
# --------------------------------------------------------------------------- #
def concept_statement(p):
    """Roman caps meet an italic signature line — modern editorial wordmark."""
    c = Canvas(1240, 300, pad=30)
    roman = Face(SERIF, 500)
    italic = Face(SERIF_IT, 400)
    sans = Face(JOST, 400)

    size = 112
    x = 0
    x += c.text(roman, "KOKO", x, 0, size, p["ink"], tracking=0.20)
    x += size * 0.36
    x += c.text(italic, "DID THAT", x, 0, size, p["ink"], tracking=0.10)

    c.line(0, 34, x * 0.62, 34, p["accent"], 1.6)
    c.text(sans, "DUBAI  ·  HAIR ATELIER  ·  EST. MMXIX", 0, 74, 20, p["muted"], tracking=0.36)
    return c


def concept_maison(p):
    """Stacked haute-couture lockup with a vertical gold rule."""
    c = Canvas(660, 760, pad=40)
    face = Face(ITALIANA)
    sans = Face(JOST, 400)

    size = 150
    tracking = 0.14
    lines = ["KOKO", "DID", "THAT"]
    leading = size * 0.90
    y = 0
    max_w = 0
    for line in lines:
        w = c.text(face, line, 0, y, size, p["ink"], tracking=tracking)
        max_w = max(max_w, w)
        y += leading

    top = -size * 0.72
    bottom = y - leading + size * 0.30
    c.line(-86, top - 14, -86, bottom + 6, p["accent"], 2.0)
    c.text(sans, "HAIR ATELIER — DUBAI", 0, bottom + 58, 24, p["muted"], tracking=0.44)
    return c


def concept_seal(p):
    """Circular stamp: the mark of the house."""
    c = Canvas(620, 620, pad=24)
    face = Face(ITALIANA)
    sans = Face(JOST, 400)
    serif = Face(SERIF, 500)

    R = 236
    c.circle(0, 0, R, stroke=p["accent"], width=2.2)
    c.circle(0, 0, R - 16, stroke=p["rule"], width=0.8)

    c.arc_text(sans, "KOKO DID THAT", 0, 0, R - 44, 34, p["ink"], tracking=0.34, at_top=True)
    c.arc_text(sans, "DUBAI  ·  HAIR ATELIER", 0, 0, R - 46, 22, p["muted"], tracking=0.40, at_top=False)

    c.diamond(-(R - 30), 0, 6, p["accent"])
    c.diamond(R - 30, 0, 6, p["accent"])

    c.text(serif, "K", 0, 74, 232, p["ink"], tracking=0.0, anchor="middle")
    c.text(sans, "EST. 2019", 0, 124, 17, p["muted"], tracking=0.44, anchor="middle")
    return c


def concept_question(p):
    """The wordmark that answers back — a gold question mark in italic."""
    c = Canvas(1160, 360, pad=30)
    serif = Face(SERIF, 400)
    italic = Face(SERIF_IT, 400)
    sans = Face(JOST, 400)

    size = 96
    w = c.text(serif, "KOKO DID THAT", 0, 0, size, p["ink"], tracking=0.18)
    c.text(italic, "?", w + size * 0.10, 6, 182, p["accent"], tracking=0.0)
    c.text(sans, "THE QUESTION IS THE COMPLIMENT", 0, 112, 19, p["muted"], tracking=0.40)
    return c


def concept_deco(p):
    """Art-deco plaque: wide sans caps framed by rules and diamonds."""
    c = Canvas(1240, 300, pad=30)
    sans = Face(JOST, 300)
    sans5 = Face(JOST, 500)

    size = 58
    tracking = 0.46
    w = sans.measure("KOKO DID THAT", size, tracking)
    half = w / 2
    c.text(sans, "KOKO DID THAT", 0, 0, size, p["ink"], tracking=tracking, anchor="middle")

    y_top = -72
    c.line(-half - 46, y_top, -14, y_top, p["rule"], 1.0)
    c.line(14, y_top, half + 46, y_top, p["rule"], 1.0)
    c.diamond(0, y_top, 7, p["accent"])

    y_bot = 34
    c.line(-half - 46, y_bot, -14, y_bot, p["rule"], 1.0)
    c.line(14, y_bot, half + 46, y_bot, p["rule"], 1.0)
    c.diamond(0, y_bot, 5, p["accent"])
    c.diamond(-half - 46, y_bot, 3, p["accent"])
    c.diamond(half + 46, y_bot, 3, p["accent"])

    c.text(sans5, "HAIR ATELIER  ·  DUBAI", 0, 76, 16, p["muted"], tracking=0.52, anchor="middle")
    return c


def concept_heirloom(p):
    """Diamond monogram + stacked wordmark — a jewelled house badge."""
    c = Canvas(980, 400, pad=30)
    serif = Face(SERIF, 500)
    sans = Face(JOST, 400)
    italic = Face(SERIF_IT, 400)

    cx, cy, r = 0, 0, 104
    c.diamond_outline(cx, cy, r, p["accent"], 1.6)
    c.diamond_outline(cx, cy, r - 12, p["rule"], 0.6)
    c.text(serif, "K", cx, cy + 34, 108, p["ink"], anchor="middle")

    c.line(160, -96, 160, 96, p["rule"], 1.0)

    x = 208
    c.text(serif, "KOKO", x, -14, 74, p["ink"], tracking=0.22)
    c.text(italic, "DID THAT", x, 56, 74, p["ink"], tracking=0.14)
    c.text(sans, "HAIR ATELIER  ·  DUBAI", x + 2, 112, 17, p["muted"], tracking=0.44)
    return c


def concept_atelier_mark(p):
    """Standalone monogram tile for avatars, favicons and packaging."""
    c = Canvas(512, 512, pad=0)
    serif = Face(SERIF, 500)
    sans = Face(JOST, 400)
    c.diamond_outline(256, 232, 156, p["accent"], 2.4)
    c.text(serif, "K", 256, 300, 190, p["ink"], anchor="middle")
    c.text(sans, "KOKO DID THAT", 256, 432, 19, p["muted"], tracking=0.34, anchor="middle")
    return c


def concept_app_icon(p):
    """Opaque square icon for favicons, app stores and social avatars."""
    c = Canvas(512, 512, pad=0)
    serif = Face(SERIF, 500)
    c.rect(0, 0, 512, 512, OBSIDIAN, rx=0)
    c.rect(18, 18, 476, 476, "none", rx=0)
    c.diamond_outline(256, 256, 152, p["accent"], 2.6)
    c.text(serif, "K", 256, 322, 196, p["accent"], anchor="middle")
    return c


def concept_nav(p):
    """Compact horizontal wordmark for navigation bars."""
    c = Canvas(1000, 120, pad=0)
    face = Face(SERIF, 500)
    c.text(face, "KOKO DID THAT", 0, 0, 100, p["ink"], tracking=0.24)
    return c


def concept_arch(p):
    """A doorway arch — the house as a place you step into."""
    c = Canvas(660, 780, pad=30)
    serif = Face(SERIF, 500)
    sans = Face(JOST, 400)

    w, spring, base = 160, -104, 126
    c.stroke_path(
        f"M{-w},{base} L{-w},{spring} A{w},{w} 0 0 1 {w},{spring} L{w},{base}",
        (-w, spring - w, w, base),
        p["accent"],
        3.0,
    )
    w2 = w - 16
    c.stroke_path(
        f"M{-w2},{base} L{-w2},{spring} A{w2},{w2} 0 0 1 {w2},{spring} L{w2},{base}",
        (-w2, spring - w2, w2, base),
        p["rule"],
        1.0,
    )
    c.diamond(0, spring - w - 22, 7, p["accent"])
    c.text(serif, "K", 0, 52, 132, p["ink"], anchor="middle")

    c.text(serif, "KOKO DID THAT", 0, 216, 44, p["ink"], tracking=0.16, anchor="middle")
    c.text(sans, "DUBAI  ·  HAIR ATELIER", 0, 266, 15, p["muted"], tracking=0.42, anchor="middle")
    return c


def concept_masthead(p):
    """An editorial masthead: issue line, rules, and a very large name."""
    c = Canvas(1100, 440, pad=30)
    serif = Face(SERIF, 500)
    sans = Face(JOST, 300)
    sans4 = Face(JOST, 400)

    c.text(sans4, "DUBAI  ·  HAIR ATELIER  ·  EST. MMXIX", 0, -152, 15, p["muted"], tracking=0.44, anchor="middle")
    c.line(-420, -120, -18, -120, p["rule"], 1.0)
    c.line(18, -120, 420, -120, p["rule"], 1.0)
    c.diamond(0, -120, 6, p["accent"])

    c.text(serif, "KOKO", 0, 62, 190, p["ink"], tracking=0.06, anchor="middle")
    c.text(sans, "DID THAT", 0, 134, 40, p["ink"], tracking=0.62, anchor="middle")

    rule_w = sans.measure("DID THAT", 40, 0.62) / 2
    c.line(-rule_w, 178, rule_w, 178, p["rule"], 1.0)
    c.diamond(0, 178, 3.5, p["accent"])
    return c


def concept_monoline(p):
    """One modern line, one gold full stop."""
    c = Canvas(1100, 260, pad=30)
    sans = Face(JOST, 500)
    sans3 = Face(JOST, 300)

    size, tracking = 78, 0.02
    text = "KOKO DID THAT"
    w = sans.measure(text, size, tracking)
    c.text(sans, text, 0, 0, size, p["ink"], tracking=tracking)
    c.circle(w + 26, -6, 9, fill=p["accent"])
    c.line(0, 34, w + 35, 34, p["rule"], 1.0)
    c.text(sans3, "HAIR ATELIER  ·  DUBAI", 0, 74, 14, p["muted"], tracking=0.44)
    return c


def concept_braid(p):
    """Three strands, one gold — the braid as a house mark."""
    c = Canvas(980, 420, pad=30)
    serif = Face(SERIF, 500)
    italic = Face(SERIF_IT, 400)
    sans = Face(JOST, 400)

    top, bottom = -152, 152
    amp, freq = 40, 2.0
    for i, phase in enumerate((0.0, 2.094, 4.189)):
        pts = []
        steps = 64
        for s in range(steps + 1):
            t = s / steps
            y = top + (bottom - top) * t
            x = amp * math.sin(2 * math.pi * freq * t + phase)
            pts.append((x, y))
        d = "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in pts)
        xs = [q[0] for q in pts]
        c.stroke_path(
            d,
            (min(xs), top, max(xs), bottom),
            p["accent"] if i == 1 else p["ink"],
            10 if i == 1 else 7.5,
            1.0 if i == 1 else 0.9,
        )

    c.line(172, -120, 172, 120, p["rule"], 1.0)
    x = 216
    c.text(serif, "KOKO", x, -18, 78, p["ink"], tracking=0.20)
    c.text(italic, "DID THAT", x, 54, 78, p["ink"], tracking=0.12)
    c.text(sans, "HAIR ATELIER  ·  DUBAI", x + 2, 110, 17, p["muted"], tracking=0.44)
    return c


CONCEPTS = [
    ("01", "statement", "The Statement", concept_statement,
     "Roman capitals answered by an italic signature. Confident, editorial, unmistakably a fashion house."),
    ("02", "maison", "The Maison", concept_maison,
     "A stacked haute-couture lockup in a razor-thin Didone. Architectural, quiet, expensive."),
    ("03", "seal", "The Seal", concept_seal,
     "A circular house stamp with engraved lettering. Reads as heritage and provenance on packaging."),
    ("04", "question", "The Question", concept_question,
     "The wordmark plus an oversized gold question mark. Owns the brand's built-in conversation."),
    ("05", "deco", "The Deco", concept_deco,
     "Wide-tracked geometric capitals framed by art-deco rules. Cosmopolitan, hotel-lobby elegance."),
    ("06", "heirloom", "The Heirloom", concept_heirloom,
     "A diamond monogram beside a two-line wordmark. Jewellery-box formality with a modern cut."),
    ("09", "arch", "The Arch", concept_arch,
     "A doorway arch drawn in one gold line, with the initial held inside it. Architectural, welcoming, quietly Dubai."),
    ("10", "masthead", "The Masthead", concept_masthead,
     "An editorial masthead: issue line, hairline rules and the name set very large. Confident, magazine-like, typographic."),
    ("11", "monoline", "The Monoline", concept_monoline,
     "A single modern line closed with a gold full stop. Digital-first, calm, and legible at any size."),
    ("12", "braid", "The Braid", concept_braid,
     "Three strands woven into a column, one of them gold. The craft itself, made into a symbol."),
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = []
    for num, slug, name, fn, blurb in CONCEPTS:
        entry = {"id": f"{num}-{slug}", "number": num, "name": name, "slug": slug, "description": blurb, "files": {}}
        for variant, palette in PALETTES.items():
            canvas = fn(palette)
            svg = canvas.render(
                f"KOKO DID THAT — {name}",
                f"{blurb} Colourway: {variant}.",
            )
            path = os.path.join(OUT_DIR, f"{num}-{slug}-{variant}.svg")
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(svg)
            entry["files"][variant] = os.path.relpath(path, ROOT)
        manifest.append(entry)

    # monogram tiles + app icon
    mono_files = {}
    for variant, palette in PALETTES.items():
        tile = concept_atelier_mark(palette)
        svg = tile.render("KOKO DID THAT — monogram", "Standalone monogram lockup for avatars and packaging.")
        path = os.path.join(OUT_DIR, f"07-monogram-{variant}.svg")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(svg)
        mono_files[variant] = os.path.relpath(path, ROOT)
    icon = concept_app_icon(PALETTES["dark"])
    icon_svg = icon.render("KOKO DID THAT — app icon", "Square app icon for favicons, social avatars and app stores.")
    icon_path = os.path.join(OUT_DIR, "08-app-icon.svg")
    with open(icon_path, "w", encoding="utf-8") as fh:
        fh.write(icon_svg)
    manifest.append(
        {
            "id": "07-monogram",
            "number": "07",
            "name": "The Monogram",
            "slug": "monogram",
            "description": "Standalone diamond monogram for avatars, packaging seals and favicons.",
            "files": mono_files,
        }
    )
    manifest.append(
        {
            "id": "08-app-icon",
            "number": "08",
            "name": "App Icon",
            "slug": "app-icon",
            "description": "Opaque square icon for favicons, social avatars and app stores.",
            "files": {"dark": "brand/logos/svg/08-app-icon.svg"},
        }
    )

    # navigation lockups (tight viewBox, no padding)
    for variant, palette in (("dark", PALETTES["dark"]), ("light", PALETTES["light"])):
        nav = concept_nav(palette)
        svg = nav.render_tight("KOKO DID THAT", "Navigation wordmark.", pad=1.0)
        path = os.path.join(OUT_DIR, f"nav-{variant}.svg")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(svg)

    with open(os.path.join(ROOT, "brand", "logos", "logo-manifest.json"), "w", encoding="utf-8") as fh:
        manifest.sort(key=lambda e: e["number"])
        json.dump({"brand": "KOKO DID THAT", "concepts": manifest}, fh, indent=2)
    print(f"Wrote {len(manifest)} concepts to {OUT_DIR}")


if __name__ == "__main__":
    main()
