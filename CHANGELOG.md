# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [Semantic Versioning](https://semver.org/).

## [Portal 1.0.0] — 2026-12-12

The customer portal is versioned independently of the marketing site. Its first KOKO release lives in `portal/` and is deployed as a separate Next.js service.

### Added

- KOKO DID THAT identity across the portal: obsidian, ivory and gold design tokens, local Cormorant Garamond/Plus Jakarta Sans/Jost fonts, glass surfaces, gold monogram, split-screen authentication and an atelier workspace shell.
- Public legal centre at `/legal/privacy`, `/legal/cookies`, `/legal/accessibility` and `/legal/terms`, covering GDPR/UK GDPR, UAE PDPL and US state privacy laws, with vendor inventories, retention periods, transfer safeguards and a WCAG 2.2 AA accessibility statement.
- Consent-gated native analytics for Google Analytics 4, Microsoft Clarity and PostHog, configured at runtime through `GET /api/v1/public/config`, with Google Consent Mode v2, Global Privacy Control enforcement and immediate opt-out on withdrawal.
- Structured JSON logging in `lib/logger.ts` with configurable `LOG_LEVEL`, request correlation and redaction of credential fields.
- Responsive atelier dashboard, operations, configuration and security/audit views, including AED reporting, gold charts, keyboard-accessible tables, 44 px controls and mobile navigation.
- Portal deployment assets: multi-stage Docker build, Compose stack, installer, Caddy configuration, systemd units and a production README.
- Playwright accessibility suite covering 320, 390, 768, 1024 and 1440 px viewports, consent behaviour, legal pages and vendor-request blocking.

### Changed

- Portal package renamed to `koko-did-that-portal` at version 1.0.0; session cookie renamed to `kdt_session` and the CSRF header to `X-KDT-CSRF`.
- Default tenant name, TOTP issuer and demo data rebranded to KOKO DID THAT with Dubai atelier content and AED amounts.
- Entra ID, Google and generic OpenID Connect providers are presented as configuration-required options while local authentication with MFA remains the enforced default.
- Root README documents the portal, its security posture, analytics consent model and deployment path.

### Security

- Nonce-based Content Security Policy with vendor-aware origins, strict transport and framing headers, and noindex on authenticated surfaces.
- Tenant isolation, local MFA, audit chaining and SIEM/syslog export retained from the AegisFlow foundation while user-facing branding moved to KOKO.

## [1.1.0] — 2026-12-11

### Added

- Light, dark and system appearance with a labelled header control, 44 px targets, keyboard support, live `prefers-color-scheme` tracking and a no-flash pre-paint initialiser.
- Theme-aware semantic tokens (`--surface`, `--text`, `--gold-ink`, `--header-bg`) and a dedicated `theme.css` layer; cinematic bands stay dark in both themes.
- Microsoft Clarity and PostHog integrations, configured through `CLARITY_PROJECT_ID`, `POSTHOG_KEY` and `POSTHOG_HOST`, exposed at `GET /api/config` and loaded only after analytics consent.
- `analytics.js` with input masking, PostHog `identified_only` profiles, Clarity consent signalling and full opt-out on withdrawal.
- Conditional CSP sources for the configured analytics origins; no vendor origin is allowed when no identifier is set.

### Changed

- Consent policy version advanced to 1.1 so existing visitors are re-asked with the updated vendor disclosure.
- Cookie policy now inventories Clarity and PostHog cookies, the appearance key and server retention for each vendor.
- Privacy policy names both processors, their transfer safeguards, lawful basis and retention periods.
- Accessibility statement documents the appearance control; axe audit extended to both themes.
- Docker Compose, installer, `.env.example`, Hostinger and VPS guides document the analytics variables.

### Fixed

- Mobile wordmark collapsed to zero width in the flex header.
- Outline and ghost buttons inherited light-theme ink inside dark cinematic bands.
- Footer links used the light muted token inside the dark footer.
- Wide policy tables now scroll in a labelled, keyboard-focusable region instead of overflowing at 320 px.

## [1.0.0] — 2026-12-11

### Added

- Production marketing site: 15 pages generated from `src/partials` and `src/pages` by a zero-dependency generator, with JSON front matter, breadcrumbs and a per-page JSON-LD `@graph`.
- Pages: home, work, experiences, the house, founder biography, vision, journal, shop, booking, client portal, 404, and four legal pages.
- Cinema Noir styling: glass surfaces, page-veil transitions, staggered reveals, image lightbox, gallery filters, marquee and mobile dock.
- Consent manager with four categories, reject-all parity, GPC/DNT support, a preferences dialog, `localStorage` record and server-side consent events.
- Server APIs: `POST /api/consent`, `/api/enquiries`, `/api/subscribe`, `/api/analytics`, `GET /api/social`, `/healthz`.
- Structured logging with request ids, HMAC-SHA256 hashed IPs and RFC 5424 syslog forwarding over UDP, TCP and TLS.
- Social aggregation for X, Facebook and Instagram with a cache and curated fallback.
- SEO/AEO/GEO: organisation graph, `Person`, `FAQPage`, `OfferCatalog`, `ImageGallery`, `ItemList`/`Product`, hreflang, geo meta, sitemap priorities and alternates, rewritten `llms.txt`.
- Deployment: two-stage Docker build, full Compose environment, installer support for logs/data volumes and generated secrets, Hostinger Node hosting guide, deployment runbook.
- Ten production screenshots in `docs/preview/`.

### Changed

- Layout C promoted from design review to the production direction; review artefacts moved to `/review/`.
- `package.json` version 1.0.0 with `build` and `verify` scripts.
- Privacy, cookies, terms and accessibility pages rewritten for GDPR, UK GDPR, UAE PDPL and CCPA/CPRA.

### Fixed

- Hero and founder background images collapsed to their intrinsic height inside `picture` wrappers.
- Inner-page hero imagery was almost invisible under the scrim.
- Founder hero cropped the face; now positioned for a portrait crop.
- Consent banner and dialog layout, focus behaviour and mobile presentation.
- Header, mobile menu, WhatsApp float and mobile dock collisions.
- Duplicate `id` on the privacy page, generic lightbox labels, and landmark semantics.

## [0.1.0] — 2026-11-28

### Added

- Six identity concepts, a monogram and an app icon, each in dark, light and gold colourways, generated as vector outlines by `scripts/build_logos.py`.
- Three complete website directions: Maison Editorial, Galerie Blanche and Cinema Noir.
- Design review hub (`index.html`) and identity gallery (`logos.html`).
- Design system: tokens, base styles, components, and three layout stylesheets.
- Legal pages — privacy, terms, cookies, accessibility — drafted for GDPR and UAE PDPA.
- Client portal preview and a 404 page.
- Zero-dependency Node server with strict CSP, security headers, structured JSON logs, rate limiting and `/healthz`.
- Asset pipeline: font subsetting, responsive AVIF/WebP/JPEG derivatives, social card, favicons.
- Deployment: Dockerfile, Compose stack, interactive `install.sh` (Docker / VPS / local), nginx and systemd templates.
- GitHub Actions: quality gates, ShellCheck, container smoke test, Pages deployment, Dependabot.
- Discovery files: `robots.txt`, `sitemap.xml`, `llms.txt`, `site.webmanifest`, `security.txt`.
- Documentation: application context, design system, architecture, fourteen ADRs and this session log.

### Fixed

- Champagne-band text contrast raised from 4.27:1 to 5.38:1 by darkening `--c-gold-deep`.
- Consent preferences are now re-openable from any page, not only the banner.
- Added the missing `#contact` anchor referenced by the portal.
- Logo cards no longer leave dead space, and stacked marks render at a usable size.

### Known limitations

- Photography is AI-generated placeholder work.
- Prices, address, WhatsApp number and social handles are placeholders.
- Legal copy is a working draft pending UAE counsel review.
- No backend, authentication or audit log in this build — designed in `ARCHITECTURE.md`.
