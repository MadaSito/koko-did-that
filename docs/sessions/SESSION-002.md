# Session 002 — Four new identity concepts

| | |
| --- | --- |
| **Date** | 29 November 2026 |
| **Duration** | Single working session |
| **Participants** | Client (IT MadaSito) · Manus agent |
| **Deliverable** | Four additional logo concepts (Series B), integrated into the hub and identity gallery |
| **Repository** | `MadaSito/koko-did-that` |
| **Status** | Complete — ten concepts now under review |

---

## 1. Prompt (verbatim)

> Design 4 sample company logos

No other constraints were given. The project instructions (self-hosted, no Manus dependencies, professional and elegant, fully responsive, ADA compliant, everything committed to GitHub) were carried forward from session 001.

---

## 2. Interpretation

The first review offered six concepts, all built on the same idea: how to set the name "KOKO DID THAT" in type. That is a strong wordmark set, but it is a narrow one — none of the six gives the house a symbol it can use when the name is not present: a stamp on a box, an app icon, a brass plate beside a door, a woven label inside a garment.

So Series B was briefed against a different question: **what does the house look like when the name is not there?** Four answers were drawn, each in a different register — architectural, editorial, digital, artisanal — so the client is choosing between positions rather than between typefaces.

---

## 3. Work performed

| # | Stage | Output |
| --- | --- | --- |
| 1 | Extended the vector engine with a stroked-path primitive for line-built marks | `Canvas.stroke_path()` in `scripts/build_logos.py` |
| 2 | Drew concept 09, The Arch | `brand/logos/svg/09-arch-{dark,light,gold}.svg` |
| 3 | Drew concept 10, The Masthead | `10-masthead-*.svg` |
| 4 | Drew concept 11, The Monoline | `11-monoline-*.svg` |
| 5 | Drew concept 12, The Braid | `12-braid-*.svg` |
| 6 | Refined the first draft of the Arch (wider opening, lighter stroke, wordmark moved down) | regenerated set |
| 7 | Rebuilt the Braid after the first draft read as a rope rather than a plait | regenerated set |
| 8 | Extended the manifest and copied the twelve new files into the site | `logo-manifest.json`, `site/assets/img/brand/logos/` |
| 9 | Added a Series B band to the review hub | `site/index.html`, `hub.css` |
| 10 | Added four full sections to the identity gallery, ahead of Series A, with a divider between the series | `site/logos.html` |
| 11 | Re-ran every quality gate and reviewed desktop and mobile renders | see §6 |

Total identity assets: **36 SVGs** — twelve concepts × three colourways — plus the navigation wordmarks.

---

## 4. The four concepts

### 09 — The Arch

One gold line becomes a doorway: two uprights, a half-round, a keystone diamond, with the initial held inside as if on a threshold. It is the most architectural of the ten and the only one that translates directly to a physical object — a facade, a mirror, the edge of a card, a brass plate. It carries a sense of arrival that a wordmark alone cannot.

*First draft:* the opening was too narrow and the stroke too heavy, so the arch read as a tombstone. Widened to a 160-unit radius, stroke reduced to 3.0, wordmark moved to y=216 so the legs have room to stand on the baseline.

*Best for:* signage, interiors, stationery, packaging.

### 10 — The Masthead

Borrowed from a magazine cover: an issue line above, a hairline rule with a diamond at its centre, the name set very large, and `DID THAT` tracked out beneath a second rule. It makes the house feel published rather than advertised, and it hands the website a ready-made header system — the same three lines work as a site header, a section divider and a print masthead.

*Best for:* the website header, editorial pages, lookbooks, press.

### 11 — The Monoline

A single-weight geometric setting of the full name, closed with a gold full stop and underlined by a hairline rule. The most restrained of the ten and the most digital: it survives at 16 px, in a favicon, in an email signature, in a browser tab, in a caption. The full stop does the work — it is a sentence, not a logo.

*Best for:* digital-first use, app chrome, small sizes, co-branding.

### 12 — The Braid

Three strands woven into a column, the centre one gold, set beside a two-line wordmark. It is the only concept that depicts the craft rather than the name, which makes it the most distinctive at a distance and the most useful as a standalone symbol — a stamp, a zip pull, an app icon, a woven label.

*First draft:* the strands were too tightly coiled and too thin, so the mark read as rope or DNA. Rebuilt at a lower frequency (2.0), higher amplitude (40) and evenly spaced phases (0, 2.094, 4.189), which produces three clear crossings per column and a recognisable plait at 24 px.

*Best for:* the symbol: stamps, tags, the app icon, packaging.

---

## 5. Design decisions worth recording

- **Two series, not one set of ten.** Series A answers "how should the name be set?"; Series B answers "what should the house look like without it?" Presenting them separately keeps the choice legible: the client can pick a wordmark from A and a symbol from B without the two competing.
- **The series are ordered newest first.** The hub and gallery lead with Series B because it is the new work and the new question; Series A follows under its own divider.
- **The recommendation is now a pair.** 10 The Masthead for the wordmark system and 12 The Braid as the standalone symbol. They are drawn from different series but share a proportion and a gold weight, so they lock up cleanly.
- **Marks are still pure outlines.** No live text, no font dependency, no embedded raster. Each SVG renders identically on a shopfront and at 16 px.
- **The Arch is deliberately taller than it is wide.** It is the only mark in the set with a portrait aspect, which is why it needed its own stage height in both the hub cards and the gallery.

---

## 6. Issues found and fixed

| Issue | Fix |
| --- | --- |
| The four new gallery sections were appended after `</html>` instead of inside `<main>` | Moved the block ahead of concept 01; document order is now main → 09–12 → divider → 01–06 → footer |
| The Arch rendered tiny in a 118 px card stage | Added an `is-tall` modifier raising its maximum height to 168 px in cards and 260 px in the gallery |
| Gallery marks sat small inside a 260 px stage | Raised the stage image maximum to 200 px and added inner padding |
| The Braid's first draft read as rope | Rebuilt the weave: frequency 2.0, amplitude 40, phases 0 / 2.094 / 4.189 |
| The gallery header wrapped to two lines at 390 px | Added the short label variant used on the hub and reduced the nav wordmark to 14 px below 560 px |
| Concept 01 lost its section comment during the move | Restored the `<!-- 01 -->` marker |

---

## 7. Verification

| Check | Result |
| --- | --- |
| `npm run check:links` | 11 pages, all internal references resolve (including the twelve new SVGs) |
| `npm run check:contrast` | 15 pairings, all ≥ 4.5:1 |
| `npm run check:a11y` | 11 pages, no blocking issues; no inline styles |
| Desktop render | Hub band and gallery sections reviewed at 1440 px |
| Mobile render | Hub band and gallery reviewed at 390 px; header fits on one line |
| SVG validity | 36 marks regenerate deterministically from `scripts/build_logos.py` |

---

## 8. Open items for the client

1. Choose a wordmark — 10 The Masthead is the current recommendation.
2. Choose a symbol — 12 The Braid is the current recommendation.
3. Confirm the primary colourway (obsidian, ivory or gold).
4. Confirm a layout direction from session 001 (A, B or C).
5. Supply real photography, the WhatsApp number, address, hours, social handles and legal entity details.

---

## 9. Next session

On selection: draw the full identity package for the chosen pair — horizontal and stacked lockups, monogram, app icon, favicons, social templates, letterhead, packaging marks and a brand book, delivered as SVG, PNG and PDF with a zip of everything. Then lock the layout direction and begin the production build.
