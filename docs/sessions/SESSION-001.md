# Session 001 — Design review build

| | |
| --- | --- |
| **Date** | 28 November 2026 |
| **Duration** | Single working session |
| **Participants** | Client (IT MadaSito) · Manus agent |
| **Deliverable** | Six identity concepts, three website directions, deployment tooling, documentation |
| **Repository** | `MadaSito/koko-did-that` |
| **Status** | Complete — awaiting client selection |

---

## 1. Prompt (verbatim)

> Build a mock up markteting website. it should be able to run on a VPS, Docker container, and github with intall scripst on available to install on either platform. All the context and sessions should be included in the github library.
>
> Give me several options of the Logo to choose from and give me 3 sample layout of the site before building the real thing

An attached brand brief, `KOKO_DID_THAT_Master_Website_Prompt.docx`, supplied the palette, typography direction, required sections, compliance requirements (ADA/WCAG 2.1 AA, GDPR, UAE PDPA) and the founder story.

Project-level instructions added: self-hosted only, no Manus dependencies or OAuth, local auth with MFA plus Entra ID/Google/OIDC, advanced logging and audit centre with SIEM forwarding, zero trust, OWASP Top 10 controls, full responsiveness, and all context and sessions committed to the repository.

---

## 2. Interpretation

The request is a **design review**, not a production build. The client needs to make two decisions — identity and layout direction — before engineering begins. So the work was structured to make those decisions easy:

1. A set of genuinely different logo concepts, shown in real colourways.
2. Three complete, navigable directions using the same content, so the comparison is about architecture rather than copy.
3. A review hub that presents both, with screenshots and rationale.
4. Deployment and documentation good enough that the chosen direction can go straight into production.

---

## 3. Work performed

| # | Stage | Output |
| --- | --- | --- |
| 1 | Read the brand brief; extracted palette, type, sections, compliance needs | `docs/context/APPLICATION_CONTEXT.md` |
| 2 | Generated a coherent editorial image set (hero, gallery, atelier, founder, hotel suite) | `brand/photography/`, derivatives in `site/assets/img/` |
| 3 | Built a vector identity engine (HarfBuzz + fontTools) and six concepts | `scripts/build_logos.py`, 24 SVGs |
| 4 | Reviewed and refined logo spacing twice | `brand/logos/svg/`, `logo-manifest.json` |
| 5 | Built the design system (tokens, base, components) | `site/assets/css/tokens.css`, `base.css`, `components.css` |
| 6 | Built direction A — Maison Editorial | `site/layout-a.html`, `layout-a.css` |
| 7 | Built direction B — Galerie Blanche | `site/layout-b.html`, `layout-b.css` |
| 8 | Built direction C — Cinema Noir | `site/layout-c.html`, `layout-c.css` |
| 9 | Built the zero-dependency server with CSP, headers, logs, rate limit | `server.js` |
| 10 | Built the asset pipeline (font subsetting, responsive images, social card, favicons) | `scripts/build_assets.py` |
| 11 | Built the review hub and identity gallery | `site/index.html`, `site/logos.html`, `hub.css` |
| 12 | Built legal pages, portal preview and 404 | `site/legal/*.html`, `site/portal.html`, `site/404.html` |
| 13 | Added discovery files | `robots.txt`, `sitemap.xml`, `llms.txt`, `site.webmanifest`, `security.txt` |
| 14 | Added deployment: Docker, Compose, installer, nginx, systemd | `Dockerfile`, `docker-compose.yml`, `install.sh`, `deploy/` |
| 15 | Added CI: quality gates, ShellCheck, container smoke test, Pages deploy | `.github/workflows/` |
| 16 | Wrote documentation and decision log | `docs/context/` |

---

## 4. Design decisions worth recording

- **Concept 01, The Statement**, is used inside all three layouts as the working mark. It is the most versatile of the six and does not depend on a symbol.
- **Direction A** is the most dramatic and the most "magazine"; **B** is the calmest and most gallery-like; **C** is the most immersive. They are deliberately far apart so the choice is meaningful.
- **Gold is never body text on light grounds.** `--c-gold-deep` was darkened from `#8A6A2F` to `#7A5A24` during QA because the original pairing measured 4.27:1 on champagne — below AA.
- **No inline styles anywhere.** The CSP forbids them, and the accessibility gate now rejects them.

---

## 5. Issues found and fixed

| Issue | Fix |
| --- | --- |
| Champagne shop band text fell below 4.5:1 | Switched to `--c-gold-deep`, then darkened the token to `#7A5A24` |
| Footer wordmark overflowed at 320 px | Reduced lockup width and switched to the monogram below 380 px |
| Gallery images showed a background bleed | Set explicit `background` and `object-fit: cover` on tiles |
| Mosaic tiles collapsed in direction C | Added `min-height` and `object-fit` |
| Form styles differed between directions | Moved shared form styles into `components.css` |
| Consent preferences could only be opened from the banner | Refactored to a document-level `[data-consent-open]` handler |
| Portal linked to a non-existent `#contact` anchor | Added `id="contact"` to the footer of all three directions |
| Accessibility checker flagged a valid implicit label | Taught the checker about `<label>` wrapping |
| Logo cards had dead space and tiny stacked marks | Grid rows, taller stage, larger maximum height |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `npm run check:links` | 11 pages, 387 internal references, 0 broken |
| `npm run check:contrast` | 15 pairings, all ≥ 4.5:1 |
| `npm run check:a11y` | 11 pages, no blocking issues |
| Browser console | No errors on any page |
| Responsive widths reviewed | 360, 390, 768, 1024, 1440 px |
| Reduced motion | Reveals and marquee disabled correctly |
| Keyboard | Navigation, filters, lightbox, consent all operable |

---

## 7. Open items for the client

1. Choose a logo concept and colourway.
2. Choose a layout direction (or a hybrid).
3. Supply real photography and confirm the founder portrait.
4. Confirm WhatsApp number, address, hours, social handles and domain.
5. Confirm the legal entity and trade licence details for the footer and policies.
6. Decide whether the client portal needs SSO with the current booking system.

---

## 8. Next session

On selection: produce the full brand package (lockups, monogram, letterhead, brand book, zip), lock the chosen layout, then begin phase 3 — production framework, CMS, booking flow, and phase 4 identity and audit work.
