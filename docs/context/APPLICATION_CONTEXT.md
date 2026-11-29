# KOKO DID THAT — Application Context

> Master reference for this repository. Read this first before any future work.
> Last updated: 2026-11-28 · Phase: **Design Review 01 (mockup)**

---

## 1. What this project is

**KOKO DID THAT** is a luxury hair and beauty house based in Dubai, founded by **Charles Chinenye**. The brand is positioned as an international beauty house — not a neighbourhood braiding salon — with global expansion planned.

This repository holds the **marketing website mockup**, the **identity system**, and the **deployment tooling** for a self-hosted build. It is deliberately framework-free at this stage so the client can review design direction before production engineering begins.

| Item | Value |
| --- | --- |
| Client | KOKO DID THAT (Dubai, UAE) |
| Founder & CEO | Charles Chinenye |
| Category | Luxury hair atelier — braiding, protective styling, wigs, editorial, bridal, mobile service |
| Phase | Design Review 01 — ten logo concepts in two series + three full layout directions |
| Repository | `MadaSito/koko-did-that` |
| Primary domain (proposed) | `kokodidthat.com` |
| WhatsApp (placeholder) | `+971 50 123 4567` — **must be replaced before launch** |
| Address (placeholder) | Al Quoz Creative Zone, Dubai, UAE — **confirm exact address** |

---

## 2. Scope of this phase

Delivered:

1. Ten logo concepts in two series — Series A (six) and Series B (four) — plus monogram and app icon, each in dark / light / gold colourways, as true vector outlines (no font dependency).
2. Three complete, responsive marketing page directions (A, B, C) with real content, imagery and interactions.
3. A design-review hub and an identity gallery for client selection.
4. Deployment for VPS (systemd + nginx), Docker Compose, and GitHub Pages, with an interactive installer.
5. Documentation: this context file, design system, architecture, decision log, session log.

Deliberately **not** in this phase:

- Production authentication (local MFA, Microsoft Entra ID, OpenID Connect, Google) — designed in `ARCHITECTURE.md`, built after direction sign-off.
- Audit log centre and SIEM forwarding — designed, not built.
- CMS, booking engine, payments, client portal backend.
- Final photography, final copy, legal review.

---

## 3. Brand system

### Palette

| Token | Hex | Use |
| --- | --- | --- |
| Obsidian | `#0D0D0D` | Primary dark ground |
| Obsidian 2/3/4 | `#121212` / `#191919` / `#232323` | Elevation, cards, insets |
| Ivory | `#FAF9F6` | Text on dark; light ground |
| Champagne | `#F5EBE0` | Soft editorial sections |
| Sand | `#EADBC8` | Secondary soft ground |
| Gold | `#D4AF37` | Primary accent, CTAs, rules |
| Gold soft | `#C5A059` | Secondary accent |
| Gold deep | `#8A6A2F` | Accessible gold on light grounds |
| Charcoal | `#1A1A1A` | Text on light |
| Muted light | `#5A5148` | Secondary text on light |
| Muted dark | `#BDB3A4` | Secondary text on dark |

Contrast pairs are verified by `scripts/check-contrast.js`. Gold `#D4AF37` is never used for body text on light grounds — `#8A6A2F` is the accessible substitute.

### Typography

| Role | Face | Notes |
| --- | --- | --- |
| Display | Cormorant Garamond (300–700, roman + italic) | Editorial headlines, quotes, wordmark |
| Body | Plus Jakarta Sans (200–800) | Paragraphs, UI |
| Label | Jost (100–900) | Eyebrows, buttons, navigation, micro-copy |

Fonts are self-hosted, subset to Latin, converted to WOFF2 (~30 KB each). No Google Fonts request at runtime.

### Logo concepts

Two series, drawn a day apart. Series A answers "how should the name be set?"; Series B answers "what should the house look like when the name is not there?".

**Series A — the original six**

| # | Name | Idea | File stem |
| --- | --- | --- | --- |
| 01 | The Statement | Roman caps answered by an italic signature | `01-statement` |
| 02 | The Maison | Stacked hairline Didone with vertical gold rule | `02-maison` |
| 03 | The Seal | Circular house stamp with engraved lettering | `03-seal` |
| 04 | The Question | Wordmark plus oversized gold question mark | `04-question` |
| 05 | The Deco | Wide-tracked caps framed by art-deco rules | `05-deco` |
| 06 | The Heirloom | Diamond monogram beside a two-line wordmark | `06-heirloom` |
| 07 | The Monogram | Standalone diamond monogram | `07-monogram-*` |
| 08 | App Icon | Opaque square icon | `08-app-icon` |

**Series B — four new directions**

| # | Name | Idea | File stem |
| --- | --- | --- | --- |
| 09 | The Arch | A doorway arch in one gold line, the initial held inside it, keystone diamond above | `09-arch` |
| 10 | The Masthead | Editorial masthead: issue line, hairline rule with diamond, oversized `KOKO`, tracked `DID THAT` | `10-masthead` |
| 11 | The Monoline | Geometric monoline wordmark closed with a gold full stop and a hairline rule | `11-monoline` |
| 12 | The Braid | Three woven strands, the centre one gold — the craft itself as a symbol | `12-braid` |

Every mark exists in `dark`, `light` and `gold` colourways. **Working assumption for the layouts:** concept **01 The Statement** is used in navigation, pending the client's selection. The designer's current recommendation is **10 The Masthead** for the wordmark system and **12 The Braid** as the standalone symbol.

### Layout directions

| ID | Name | Character | Key devices |
| --- | --- | --- | --- |
| A | **Maison Editorial** | Obsidian, asymmetric magazine grid, dense and dramatic | Sticky media rail beside services, masonry gallery, numbered sections, marquee |
| B | **Galerie Blanche** | Ivory, centred fashion-house nav, airy and architectural | Split hero, menu-style price list with cursor preview, horizontal portfolio strip, champagne founder band |
| C | **Cinema Noir** | Full-bleed imagery, title-card hero, immersive | 100svh hero, full-bleed mosaic, horizontal experience rail, glass founder panel |

All three share the same content model, design tokens and components, so any of them can become the production direction without rework.

---

## 4. Technical shape

```
Static site (HTML/CSS/vanilla JS)
        │
        ├── server.js        zero-dependency Node static host, hardened headers, JSON logs
        ├── Dockerfile       node:22-alpine, non-root, read-only rootfs friendly
        ├── docker-compose.yml
        ├── install.sh       interactive: Docker | systemd+nginx | local preview
        └── .github/workflows/deploy-pages.yml
```

No runtime dependencies. No external requests. No Manus services. No analytics until consent.

### Security posture (this phase)

- Strict CSP (`default-src 'self'`, per-response nonce for JSON-LD, no inline styles or scripts).
- `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP.
- HSTS when `ENABLE_HSTS=1` behind TLS.
- Path traversal protection, method allow-list, rate limiting, request IDs.
- Structured JSON access logs to stdout and optional file — ready for a log shipper.
- Docker: non-root user, `no-new-privileges`, `cap_drop: ALL`, read-only root filesystem with tmpfs.
- No secrets in the repository; environment-driven configuration only.

### Accessibility posture

- Semantic landmarks, skip link, single H1 per page, ordered headings.
- Visible focus rings, 44×44 px minimum targets, keyboard-operable galleries, dialogs and menus.
- `prefers-reduced-motion` respected; marquee stops; reveals become static.
- Descriptive alt text; decorative images empty-alt.
- Consent UI does not trap focus; dialogs are native `<dialog>`.
- Target: WCAG 2.1 AA, ADA (US), UAE Government Digital Standards.

### SEO and AI discovery

- Per-page titles, descriptions, canonical, Open Graph and Twitter cards.
- JSON-LD: `HairSalon`, `WebPage`, `OfferCatalog`, founder, geo, opening hours.
- `robots.txt` explicitly allows major AI crawlers; `sitemap.xml`; `llms.txt` for LLM-readable brand facts.
- Semantic HTML with real text (no image-only headings) so retrieval systems can quote it.

---

## 5. Content model

Sections in the production site, in order:

1. Announcement bar
2. Sticky navigation + client portal link + WhatsApp CTA
3. Hero
4. Services / atelier menu (six services)
5. Portfolio / gallery (filterable or scrollable)
6. The Vision — four future divisions
7. Founder spotlight — Charles Chinenye
8. Partnerships — hotels, editorial, private events
9. Shop teaser + waitlist
10. FAQ
11. Footer with legal links

Service data (starting prices, durations) lives in the HTML; when the CMS arrives this becomes a collection.

| Service | Duration | From |
| --- | --- | --- |
| Signature Braiding | 3–5 hrs | AED 450 |
| Protective Styling | 4–6 hrs | AED 650 |
| Wig Styling & Installation | 2–3 hrs | AED 900 |
| Editorial & Bridal | By consultation | AED 1,500 |
| The Mobile Atelier | 2–6 hrs | AED 750 |
| Hair Health Consultation | 30 min | Complimentary |

---

## 6. Roadmap after sign-off

| Phase | Work |
| --- | --- |
| 2 — Direction lock | Client selects logo + layout; refine typography, imagery, copy; brand book and asset pack |
| 3 — Production front end | Next.js (App Router) or Astro; CMS (Sanity or Payload); image pipeline; booking flow |
| 4 — Identity & security | Local auth with TOTP/WebAuthn MFA; Entra ID, OIDC, Google; RBAC; session management; audit log centre; SIEM/syslog forwarding |
| 5 — Commerce | Shop, payments (Stripe/Telr), inventory, order emails |
| 6 — Operations | Observability, backups, DR runbook, penetration test, WCAG audit |

Architecture for phases 3–4 is specified in `ARCHITECTURE.md`.

---

## 7. Open questions for the client

1. **Logo** — which concept, and which colourway is primary?
2. **Layout** — A, B or C as the production direction? (Hybrids are possible.)
3. **Photography** — supply real campaign and founder imagery; current images are AI-generated placeholders.
4. **WhatsApp number, address, opening hours, social handles** — confirm for launch.
5. **Domain** — confirm `kokodidthat.com` and any regional domains.
6. **Client portal** — what system does it run on today, and does it need SSO with the new site?
7. **Legal entity** — UAE trade licence details for the footer and privacy policy.
8. **Tone** — is the current copy voice right (confident, restrained, editorial)?

---

## 8. Repository map

```
site/                 deployable marketing site + design review hub
brand/logos/svg/      vector identity package (source of truth)
brand/photography/    full-resolution image masters
docs/context/         this file, design system, architecture, decisions
docs/sessions/        chronological prompt/response/result log
scripts/              brand, asset and quality pipelines
deploy/               nginx and systemd templates
install.sh            interactive installer (Docker / VPS / local)
server.js             production static server
```
