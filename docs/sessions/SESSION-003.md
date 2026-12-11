# Session 003 — From design review to production site

| | |
| --- | --- |
| **Date** | 10–11 December 2026 |
| **Duration** | Extended session (continuation of the design review) |
| **Participants** | Client (IT MadaSito) · Manus agent |
| **Deliverable** | Production marketing site, consent and compliance layer, hardened server, social feed, deployment for Docker / VPS / Hostinger, documentation |
| **Repository** | `MadaSito/koko-did-that` |
| **Status** | Complete — v1.0.0, CI green, demo live |

---

## 1. Prompts (verbatim)

> Build a mock up marketing website. it should be able to run on a VPS, Docker container, and github with intall scripst on available to install on either platform. All the context and sessions should be included in the github library.
>
> Give me several options of the Logo to choose from and give me 3 sample layout of the site before building the real thing

> Design 4 sample company logos

> where are the original company logos?

> i want to build this site that is 100% responsive and 100% ada compliant and 100% compliant with GDPR, any US or UAE website compliance and regulations with a cookie management system. This should be built to run on Hostinger node app web hosting as well as a VPS. I want to add a section to include updates that will come from both X (formerly twitter), facebook and instagram post. push the code to github and launch a demo site of the final product

Standing project rules carried into this session: self-hosted, no Manus dependencies or OAuth, local auth with MFA plus Entra ID/OIDC/Google when auth is built, advanced logging and an audit log centre with SIEM/syslog forwarding, modern SDLC, OWASP Top 10 minimisation, zero trust, professional and elegant design, full responsiveness, ADA compliance, regular GitHub pushes, application context and session logs in the repo.

---

## 2. Decisions taken

| Decision | Choice | Why |
| --- | --- | --- |
| Layout | **C — Cinema Noir** promoted to production | Full-bleed imagery, title-card hero and glass panels carry the luxury positioning best; the client asked for glossy glass and cinematic transitions |
| Build system | Zero-dependency generator (`scripts/build-pages.js`) | Keeps the "no runtime dependencies" rule, produces consistent head/JSON-LD/sitemap, and is readable by any future maintainer |
| Output | `site/` generated **and committed** | Deployments never depend on a build step; Hostinger can serve even if the build is skipped |
| Server | Node standard library only | No supply chain to audit, no framework CVEs, small attack surface |
| Consent | First-party, granular, GPC-aware, no vendor script | GDPR/ePrivacy/PDPL/CCPA require prior consent and easy withdrawal; a third-party CMP would add a dependency and a data transfer |
| Social feed | Server-side aggregation with curated fallback | Tokens never reach the browser; the journal looks complete before API keys exist |
| Logging | JSON lines + RFC 5424 syslog (UDP/TCP/TLS) | Works with every SIEM; TLS with certificate verification for transport security |
| Portal | Split layout, sign-in placeholder | Demonstrates the client experience without shipping authentication before it is designed and tested |

---

## 3. Work performed

### 3.1 Production build

| # | Stage | Output |
| --- | --- | --- |
| 1 | Promoted layout C into partials: head, header, footer, consent, scripts | `src/partials/*.html` |
| 2 | Wrote 15 pages with JSON front matter | `src/pages/**/*.html` |
| 3 | Built the generator: front matter, partial injection, JSON-LD graph, breadcrumbs, sitemap | `scripts/build-pages.js` |
| 4 | Wrote ~1,800 lines of production CSS: glass tokens, hero, work mosaic, experiences, founder, divisions, journal, shop, forms, portal, legal, consent, error page | `site/assets/css/site.css` |
| 5 | Wrote consent manager: categories, GPC/DNT, storage, server sync, dialog | `site/assets/js/consent.js` |
| 6 | Wrote UI script: nav, mobile menu, reveals, page transitions, filters, lightbox, social feed, forms, booking prefill | `site/assets/js/site.js` |
| 7 | Hardened server: static hosting, five APIs, headers, rate limits, HMAC IPs, ETag, nonce | `server.js` |
| 8 | Logger with JSON + RFC 5424 syslog over UDP/TCP/TLS | `lib/logger.js` |
| 9 | Social aggregation for X, Facebook and Instagram with cache and fallback | `lib/social.js`, `content/social.json` |
| 10 | Moved the design review to `/review/` and rewrote its asset paths | `site/review/*` |

### 3.2 Design and UX fixes

| Issue found | Fix |
| --- | --- |
| Consent banner covered content and felt like an ad | Rebuilt as a full-width bottom bar, solid obsidian, two-column copy/actions, compact on mobile |
| Inner-page heroes were centred at x=224 instead of the container gutter | Removed `max-width` from `.page-hero__inner` |
| Underlines sat below the text baseline | `.link-underline` aligned to `flex-end` |
| Drop cap leaked into the quote citation, producing a giant gold "C" | Scoped to `.bio-lede` |
| Journal status implied live accounts | Shortened to "Sample feed · connect accounts to go live"; removed card min-height |
| Gallery captions lacked hierarchy | Title in serif, category in label style, space-between |
| Experience numbers disappeared on dark cards | Added a dark glass badge |
| Champagne section gold was too light | Switched to `--c-gold-deep` |
| Portal was a single centred card | Rebuilt as a split layout: atelier image + glass feature panel |
| Logo overflowed at 320 px | `clamp(14px, 4.4vw, 22px)`, icon-only toggle below 520 px, nav breakpoint 1180 px |
| WhatsApp float collided with the mobile dock | Hidden below 900 px; dock raised to 54 px with matching body padding |
| Mobile hero image collapsed to its intrinsic height | `picture` wrappers now fill their container (`.hero-c__bg picture`, `.founder-c__bg picture`, `.page-hero__media picture`) |
| Inner-page hero imagery was almost black | Image opacity 0.34 → 0.55; horizontal scrim softened |
| Founder hero cropped the face at the chin | `object-position: 50% 22%` for `.page-about` |
| Consent dialog appeared at the bottom of a 5,000 px document | `position: fixed; inset: 0; margin: auto`, opaque panel, sticky actions |
| Mobile menu could sit under the header | Menu z-index 130, header 140 |
| Landmarks were `<aside>` inside `<nav>` misuse | `wa-nav`, `mobile-dock` and mobile menu became `<nav>`; panels became `div role="region"` |
| Nine gallery buttons had generic labels | Explicit `aria-label="View … — open larger image"` |
| Duplicate `id="contact"` on privacy | Renamed `contact-details` and updated the TOC |

### 3.3 SEO, AEO, GEO

- `BUSINESS` and `WEBSITE` constants produce a JSON-LD `@graph` on every page: `HairSalon`+`LocalBusiness` (address, geo, hours, price range, sameAs, offer catalog, `ReserveAction`), `WebSite`, `BreadcrumbList`, page type, page-specific nodes.
- Page-level structured data: `Person` (founder), `FAQPage` (5 Q&As), `OfferCatalog` (4 services), `ImageGallery` (9 images), `ItemList` (3 products), `AboutPage`, `CollectionPage`, `ContactPage`.
- `hreflang` `en-AE`/`en`/`x-default`, `geo.region`, `geo.placename`, `geo.position`, `ICBM`.
- Sitemap now carries `lastmod`, `changefreq`, priority per page and `xhtml:link` alternates.
- `llms.txt` rewritten for the production page set, with prices, caveats and a "notes for assistants" section.
- `robots.txt` disallows `/api/` and `/404.html`; the portal is indexable.
- 404 is `noindex, follow`.

### 3.4 Deployment

| File | Change |
| --- | --- |
| `Dockerfile` | Two stages: build pages from `src/`, then copy `site/`, `lib/`, `content/`, `server.js`; writable log/data volumes |
| `docker-compose.yml` | Full environment passthrough, named volumes for logs and data, read-only rootfs, `cap_drop: ALL` |
| `.env.example` | Every variable documented: network, privacy salt, logging, syslog, social tokens |
| `install.sh` | VPS mode now copies `lib/` and `content/`, creates `/var/lib/koko-did-that`, generates `IP_HASH_SALT` and `ALLOWED_ORIGIN` |
| `deploy/koko-did-that.service` | `LOG_DIR`, `DATA_DIR`, `LOG_LEVEL`, writable paths |
| `deploy/README.md` | New: Docker, VPS, proxy, logs/SIEM, backups, health, rollback |
| `hostinger/README.md` | New: GitHub deploy, build command, entry file, env vars, limits, troubleshooting |
| `package.json` | `build`, `verify` scripts; version 1.0.0 |

### 3.5 Documentation

- `docs/context/APPLICATION_CONTEXT.md` rewritten for production.
- `docs/sessions/SESSION-003.md` — this file.
- `docs/preview/prod-*.jpg` — ten production screenshots (desktop, mobile, consent).
- `README.md` and `CHANGELOG.md` updated.

---

## 4. Verification

| Check | Result |
| --- | --- |
| `npm run build` | 15 pages + sitemap |
| `npm run check:links` | 20 pages, 1,138 references, all resolve |
| `npm run check:contrast` | 15 token pairs pass WCAG AA |
| `npm run check:a11y` | 20 pages, no blocking issues |
| axe-core 4.10.2, 15 pages × 2 viewports | **0 violations** |
| axe on consent dialog, mobile menu, lightbox | **0 violations** |
| Horizontal overflow at 390/768/1024/1440 | None at page level (marquee and table scroll are intentional) |
| JSON-LD parse + node check | Valid on every page; expected types present |
| Runtime image simulation (site, lib, content, server) | 200 on `/`, CSS, `/api/social`, `/healthz` |
| Docker build | Runs in CI (no Docker daemon in the authoring sandbox) |

---

## 5. Commits

| Commit | Contents |
| --- | --- |
| `feat(site): promote Cinema Noir to the production marketing site` | Partials, 15 pages, generator, CSS, JS, review archive |
| `feat(server): consent, enquiry, subscribe, analytics and social APIs` | `server.js`, `lib/`, `content/` |
| `feat(seo): structured data graph, breadcrumbs, sitemap and llms.txt` | JSON-LD, meta, sitemap, robots, llms |
| `chore(deploy): production Docker, compose, installer and Hostinger guide` | Dockerfile, compose, env, install, deploy docs |
| `docs: production context, session 003 and screenshots` | Context, session log, previews, README, CHANGELOG |

---

## 6. What remains

1. **Client sign-off** — logo selection, real photography, final copy, contact facts.
2. **Legal review** — privacy, cookies, terms and accessibility statement by UAE counsel.
3. **Social API credentials** — X bearer token and user id, Meta app review for Instagram and Facebook, tokens stored as environment variables.
4. **Portal and booking backend** — database, availability, deposits, email.
5. **Authentication and audit centre** — Argon2id + TOTP/WebAuthn, Entra ID, OIDC, Google, RBAC, audit UI with filters and export, SIEM integration.
6. **Commerce** — payment provider, inventory, order email.
7. **Performance budget in CI** — Lighthouse thresholds on the demo build.

---

## 7. Notes for the next session

- The demo server runs with `PORT=8080 SITE_ROOT=./site node server.js`. On the Manus sandbox the public URL is the `8080-…` forwarding host.
- `ORIGIN` in `scripts/build-pages.js` is the single place to change the canonical domain; rebuild after changing it.
- The consent banner is deliberately not dismissible by clicking outside — consent must be an explicit choice, and the dialog has a visible close button that records "necessary only".
- Any new page needs front matter (`title`, `description`, `canonical`, `nav`, `bodyClass`) or the build will fail loudly.
- Run `npm run verify` before every push; CI runs the same checks plus a container smoke test.
