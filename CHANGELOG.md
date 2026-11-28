# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [Semantic Versioning](https://semver.org/).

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
