# Design System

The visual language shared by all three directions. Every value lives in `site/assets/css/tokens.css`; nothing is hard-coded in a layout file.

---

## 1. Principles

1. **Editorial before decorative.** Big type, generous white space, one idea per screen. Gold is a highlight, not a background.
2. **Photography carries the brand.** Layouts give images room and never crop a face awkwardly.
3. **Quiet luxury.** Small caps, wide tracking, hairline rules. No gradients, no drop shadows on text, no emoji.
4. **Accessible by construction.** Contrast, focus and motion are decided at token level, not patched per page.
5. **Mobile is not a reduction.** Each direction has a deliberate mobile composition, not a squeezed desktop.

---

## 2. Colour

| Token | Value | Role |
| --- | --- | --- |
| `--c-obsidian` | `#0D0D0D` | Primary dark ground |
| `--c-obsidian-2` | `#121212` | Raised surface |
| `--c-obsidian-3` | `#191919` | Inset surface |
| `--c-obsidian-4` | `#232323` | Hover surface |
| `--c-ivory` | `#FAF9F6` | Primary light ground, text on dark |
| `--c-champagne` | `#F5EBE0` | Soft editorial band |
| `--c-sand` | `#EADBC8` | Secondary soft ground |
| `--c-gold` | `#D4AF37` | Accent on dark only |
| `--c-gold-soft` | `#C5A059` | Secondary accent |
| `--c-gold-deep` | `#7A5A24` | Accent on light grounds |
| `--c-charcoal` | `#1A1A1A` | Body text on light |
| `--c-muted-light` | `#5A5148` | Secondary text on light |
| `--c-muted-dark` | `#BDB3A4` | Secondary text on dark |

### Rules

- Gold `#D4AF37` is **never** used for text on ivory or champagne — contrast falls to 2.1:1. Use `--c-gold-deep`, which is 6.0:1 on ivory and 5.4:1 on champagne.
- Text pairs are verified by `npm run check:contrast`, which fails CI if any pairing drops below 4.5:1 (3:1 for large display type).
- The semantic layer (`--bg`, `--fg`, `--accent`, `--rule`) is what components consume. `.theme-ivory` and `.theme-champagne` flip the whole page without touching a component.

---

## 3. Typography

| Family | Use | Weights | Delivery |
| --- | --- | --- | --- |
| Cormorant Garamond | Display, quotes, wordmark | 300–700 + italic | Subset WOFF2, ~30 KB |
| Plus Jakarta Sans | Body, UI | 200–800 | Subset WOFF2, ~30 KB |
| Jost | Eyebrows, buttons, nav, labels | 300–600 | Subset WOFF2, ~22 KB |

### Scale

| Token | Size | Typical use |
| --- | --- | --- |
| `--fs-display-xl` | `clamp(2.9rem, 8.4vw, 8rem)` | Hero statement |
| `--fs-display-l` | `clamp(2.35rem, 5.6vw, 4.75rem)` | Section headline |
| `--fs-display-m` | `clamp(1.85rem, 3.6vw, 3rem)` | Sub-section |
| `--fs-display-s` | `clamp(1.45rem, 2.4vw, 2rem)` | Card title |
| `--fs-lead` | `clamp(1.0625rem, 1.35vw, 1.25rem)` | Intro paragraph |
| `--fs-body` | `clamp(1rem, 1.05vw, 1.0625rem)` | Body |
| `--fs-small` | `0.875rem` | Captions |
| `--fs-micro` | `0.6875rem` | Labels, eyebrows |

Display type uses `line-height: 0.98` and `letter-spacing: -0.015em`; labels use `0.26em` tracking and uppercase. Body line height is `1.72` for comfortable reading.

---

## 4. Space and layout

- Base unit `0.25rem`; the scale runs `--s-1` to `--s-10`.
- Section rhythm: `--section-y: clamp(4.5rem, 9vw, 9rem)`.
- Container: `1440px` max, `980px` narrow, with a gutter of `clamp(1.25rem, 4.5vw, 4.5rem)`.
- Grids are CSS Grid with `minmax(0, 1fr)` to prevent overflow; no float layouts anywhere.
- Breakpoints in use: 560, 700, 760, 860, 900, 960, 1000, 1100, 1200 px.

---

## 5. Components

| Component | Behaviour | Accessibility notes |
| --- | --- | --- |
| Sticky navigation | Shrinks on scroll, full-screen menu under 900 px | `<nav aria-label>`, `aria-expanded`, Escape closes, focus trapped while open |
| Buttons | Gold solid, outline, ghost, link with arrow | 44 px minimum height, visible focus, `aria-disabled` rather than colour alone |
| Service list | Rows with duration and price | Definition-style markup, no hover-only information |
| Gallery | Masonry or horizontal strip, filter chips | Keyboard-operable, filter state announced, images lazy-loaded |
| Lightbox | Native `<dialog>` | Focus trapped, Escape closes, arrow keys navigate, caption announced |
| Marquee | CSS animation, duplicated content | `aria-hidden` on the duplicate, paused under reduced motion |
| Forms | Floating-label-free, explicit labels | Inline errors with `aria-live`, `aria-invalid`, no colour-only signalling |
| Consent | Bottom banner + preferences dialog | Not a focus trap, choices remembered, re-openable from footer |
| Footer | Sitemap, legal, social | Landmark, heading structure, 44 px targets |

---

## 6. Motion

- Easing: `cubic-bezier(0.22, 1, 0.36, 1)` for entrances, `cubic-bezier(0.65, 0, 0.35, 1)` for state changes.
- Durations: 180 ms (micro), 420 ms (standard), 900 ms (image reveals).
- Reveals use `IntersectionObserver` and add a class; content is visible by default if JavaScript fails.
- `prefers-reduced-motion: reduce` disables reveals, marquee, parallax and smooth scrolling, and sets all durations to 0.01 ms.

---

## 7. Iconography and imagery

- No icon font. The few icons in use are inline SVG with `aria-hidden="true"` and a text label beside them.
- Photography: warm-neutral grade, deep shadows, no heavy filters, faces lit from one side.
- Aspect ratios: hero 4:5 portrait or 16:9 cinematic; gallery 3:4; editorial 1:1.
- Every image ships as AVIF/WebP with a JPEG fallback at 480/800/1200/1800 px, plus `width`/`height` to prevent layout shift.

---

## 8. Accessibility contract

| Requirement | Implementation |
| --- | --- |
| Contrast | Token pairs verified in CI |
| Focus | `:focus-visible` ring, 3 px, offset 3 px, never removed |
| Targets | 44 × 44 px minimum for every interactive element |
| Headings | One `h1`, no skipped levels |
| Landmarks | `header`, `nav`, `main`, `footer`, labelled where repeated |
| Images | Meaningful alt text; decorative images `alt=""` |
| Motion | Reduced-motion support, no autoplay video with sound |
| Zoom | Usable at 200% and at 320 px width |
| Language | `lang="en"`, plain-English copy |
| Forms | Labels, error text, `aria-live` announcements |
| Time limits | None on the marketing site |

Automated gates: `npm run check:a11y`, `npm run check:contrast`, `npm run check:links`. Manual gates: keyboard walkthrough, VoiceOver and NVDA spot checks, 200% zoom.

---

## 9. Logo usage

- Clear space: height of the capital K on every side.
- Minimum width: 90 px on screen, 22 mm in print; below that, use the monogram.
- Colourways: ivory on obsidian, obsidian on ivory/champagne, or all-gold. Never recolour or outline.
- Do not place the gold wordmark on a mid-tone photograph; use the ivory version with a scrim.
