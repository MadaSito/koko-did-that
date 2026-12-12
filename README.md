<p align="center">
  <img src="brand/logos/svg/01-statement-light.svg" alt="KOKO DID THAT" width="420">
</p>

<p align="center">
  <strong>A Dubai hair atelier, built as an international beauty house.</strong><br>
  Production marketing site · self-hosted · zero runtime dependencies
</p>

---

## The site

A complete, production-ready marketing site for **KOKO DID THAT** — braiding,
protective styling, wig construction, bridal and editorial hair, and a mobile
atelier. The visual direction is **Cinema Noir**: full-bleed photography,
title-card typography, obsidian and champagne gold, glass panels and quiet,
purposeful motion.

<p align="center">
  <img src="docs/preview/prod-home.jpg" alt="Home page — cinematic hero with the KOKO DID THAT wordmark" width="49%">
  <img src="docs/preview/prod-about.jpg" alt="Founder page — Charles Chinenye biography" width="49%">
</p>
<p align="center">
  <img src="docs/preview/prod-journal.jpg" alt="Journal page — updates from Instagram, X and Facebook" width="49%">
  <img src="docs/preview/prod-home-mobile.jpg" alt="Home page on a mobile device" width="24%">
</p>
<p align="center">
  <img src="docs/preview/prod-home-light.jpg" alt="Home page in light appearance with the dark cinematic hero retained" width="49%">
  <img src="docs/preview/prod-theme-panel.jpg" alt="Appearance control offering system, light and dark modes" width="49%">
</p>

**Live demo:** [8080-i03idy1edta655la9q8gw-47eeb33e.sg2.manus.computer](https://8080-i03idy1edta655la9q8gw-47eeb33e.sg2.manus.computer)

| | |
| --- | --- |
| **Client** | KOKO DID THAT, Dubai |
| **Founder & CEO** | Charles Chinenye |
| **Version** | 1.1.0 |
| **Stack** | HTML · CSS · vanilla ES2019 · Node 22 (standard library only) |
| **Runtime dependencies** | None |
| **Pages** | 15 production pages + design review archive |
| **Licence** | Proprietary — see [LICENSE](LICENSE) |

---

## The client portal

The repository now includes a separate, self-hosted **KOKO DID THAT client and atelier portal** in [`portal/`](portal/). It carries the same obsidian, ivory and champagne-gold identity into a working customer and operations product: self-service accounts, localized public booking, quotes, cart and checkout, Stripe/Ziina payments, PDF receipts, email templates, announcements, encrypted backup/restore, security and audit.

<p align="center">
  <img src="docs/preview/portal-dashboard.jpg" alt="KOKO DID THAT atelier portal dashboard with dark glass navigation and ivory workspace" width="72%">
  <img src="docs/preview/portal-mobile.jpg" alt="KOKO DID THAT portal on a mobile device" width="23%">
</p>
<p align="center">
  <img src="docs/preview/portal-login.jpg" alt="KOKO DID THAT portal sign-in with cinematic atelier photography" width="49%">
  <img src="docs/preview/portal-privacy.jpg" alt="KOKO DID THAT portal privacy notice" width="49%">
</p>

| | |
| --- | --- |
| **Portal version** | 1.1.0 |
| **Stack** | Next.js 16 · React 19 · TypeScript · PostgreSQL 17+ |
| **Authentication** | Local password + mandatory TOTP; Entra ID, Google and OIDC configuration points |
| **Customer journeys** | Signup, account, booking, quotes, cart, checkout, receipts and 15 locales |
| **Payments** | Stripe and Ziina, configured and encrypted in the admin panel |
| **Email** | SMTP or Microsoft Graph, primary/secondary failover, template centre and delivery log |
| **Backup** | Passphrase-protected AES-256-GCM export, dry-run validation and selective restore |
| **Analytics** | GA4, Microsoft Clarity and PostHog — consent-gated, server-configured |
| **Compliance centre** | Privacy, cookies, accessibility and terms pages |
| **Deployment** | Docker Compose, VPS/systemd or Hostinger Node |
| **Portal guide** | [`portal/README.md`](portal/README.md) |

**Live portal demo:** [3001-i03idy1edta655la9q8gw-47eeb33e.sg2.manus.computer/demo](https://3001-i03idy1edta655la9q8gw-47eeb33e.sg2.manus.computer/demo) — synthetic Dubai atelier data, no database, no analytics identifiers.

The portal is a distinct application with its own dependency tree and release cadence. It does not add a runtime dependency to the marketing site, and it does not use Manus OAuth or Manus-hosted services.

---

## Quick start

```bash
git clone https://github.com/MadaSito/koko-did-that.git
cd koko-did-that
npm start          # → http://localhost:8080
```

No `npm install`. There is nothing to install.

To rebuild the pages from `src/`:

```bash
npm run build      # writes site/ and sitemap.xml
npm run verify     # build + link, contrast and accessibility checks
```

---

## What is inside

### Pages

| Page | What it does |
| --- | --- |
| **Home** | Cinematic hero, work mosaic, experiences, founder, four divisions, journal, closing CTA |
| **Work** | Filterable gallery (braiding, wigs, editorial, bridal) with a keyboard-accessible lightbox |
| **Experiences** | Menu, price table, four experience blocks, booking terms, five-question FAQ |
| **The House** | The atelier, its standards, its divisions |
| **The founder** | Charles Chinenye — biography, portrait, timeline, quote |
| **Vision** | Where the house is going |
| **Journal** | Live wall for Instagram, X and Facebook, plus atelier notes |
| **Shop** | Scalp oil, ready-to-wear units, gift cards |
| **Book** | Validated appointment request with prefill from the chosen experience |
| **Client portal** | Sign-in entry point that links to the separate KOKO portal application |
| **Legal** | Privacy, cookies, terms, accessibility statement |
| **404** | Branded error page with routes back into the site |

### Craft

- Responsive from 320 px to ultrawide; no page-level horizontal scroll.
- Glass header, page-veil transitions, staggered reveals, image lightbox, filterable gallery, marquee, mobile dock.
- **Light, dark and system appearance** with a header control, instant switching, no flash on load and a saved per-device choice.
- Self-hosted WOFF2 subsets (Cormorant Garamond, Jost, Plus Jakarta Sans) — no third-party font requests.
- Responsive WebP/JPEG imagery at four widths; hero image preloaded with `fetchpriority="high"`.
- Motion respects `prefers-reduced-motion`; every interaction is keyboard operable.

---

## Compliance

### Privacy — GDPR, UK GDPR, UAE PDPL, CCPA/CPRA

- Granular consent: **necessary, preferences, analytics, marketing** — nothing non-essential loads before opt-in.
- **Reject all** sits at the same level as **Accept all**; withdrawal is one click from any page.
- **Global Privacy Control** and `DoNotTrack` are honoured as opt-outs.
- No data sold or shared for cross-context behavioural advertising; the privacy notice says so explicitly.
- Server-side consent records store an **HMAC-hashed IP**, categories, version, timestamp and GPC flag — never a raw IP.
- Cookie policy inventories every storage key (`kdt.consent.v1`, `kdt.theme.v1`, `kdt_aid`, Clarity `_clck`/`_clsk`/`CLID`/`MUID`, PostHog `ph_*_posthog`) with purpose, type and lifetime.
- **Microsoft Clarity and PostHog are optional and consent-gated**: configured through environment variables, served from `/api/config`, loaded only after analytics opt-in, masked at the input level and switched off on withdrawal.
- Privacy notice covers lawful bases, retention, international transfers, and data-subject rights with a contact route.

### Accessibility — WCAG 2.2 AA / ADA

| Check | Result |
| --- | --- |
| axe-core 4.10.2, 15 pages × 2 themes × 1440 px and 390 px | **0 violations** (60 page scans) |
| Consent dialog, mobile menu, lightbox states | **0 violations** |
| Contrast token pairs, dark and light | 15/15 pass, all ≥ 4.5:1 |
| Static a11y scan (alt text, labels, ids, headings, inline styles) | 20 pages, no blocking issues |
| Reflow at 320 px, zoom 200%, reduced motion | Pass |
| Horizontal overflow at 320/360/390/768/1024/1440 | None |

Semantic landmarks, skip link, one `h1` per page, visible focus, 44×44 px targets, native `<dialog>` with focus management, descriptive alt text and a published conformance statement.

### Security — OWASP Top 10

- Strict CSP with a per-response nonce, **no inline scripts or styles**; `frame-ancestors 'none'`. Vendor origins are added only when Clarity or PostHog is configured, and neither loads before consent.
- `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, HSTS when TLS is enabled.
- Path traversal rejection, method allow-list, 16 KB body limit, origin checks, per-IP rate limits, request ids.
- Zero runtime dependencies — no third-party supply chain to patch.
- Container: non-root, read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`.
- systemd: `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `ProtectProc=invisible`, system-call allow-list, empty capability set.

Full mapping and threat model: [docs/context/ARCHITECTURE.md](docs/context/ARCHITECTURE.md).

---

## Logging and SIEM

Every request, consent decision, form submission and security event is a JSON
line with `ts`, `level`, `event`, `requestId`, `service` and a **hashed** client
IP. Logs go to stdout, optionally to a daily file, and can be forwarded as
**RFC 5424** over UDP, TCP or **TLS** to any collector:

```ini
SYSLOG_HOST=siem.internal
SYSLOG_PORT=6514
SYSLOG_PROTO=tls
SYSLOG_TLS_REJECT=1
```

Splunk, Microsoft Sentinel, QRadar, Wazuh, Graylog and rsyslog parse the
structured data without custom regexes. The audit log centre with filtering,
export and retention is the next phase and will sit behind authentication.

---

## Analytics — Clarity and PostHog

Both vendors are optional and **off by default**. Set the public identifiers in
the environment and restart:

```ini
CLARITY_PROJECT_ID=your-clarity-project-id
POSTHOG_KEY=phc_your_public_project_key
POSTHOG_HOST=https://us.i.posthog.com   # or https://eu.i.posthog.com
```

`GET /api/config` returns the enabled identifiers. `analytics.js` waits for the
visitor's analytics consent, then loads Clarity and PostHog; withdrawal calls
Clarity's consent API and PostHog's opt-out and reset. Form inputs are masked,
PostHog creates person profiles only for identified users, and the CSP opens
only the configured vendor origins. Set the Clarity project masking mode to
**Strict** and disable IP capture in the PostHog project before launch; the
browser cannot hide the source address of its own requests. Remove the values
to disable both without a code change.

---

## SEO, AEO and GEO

- Per-page titles, descriptions, canonical URLs, Open Graph and Twitter cards.
- JSON-LD `@graph`: `HairSalon`/`LocalBusiness` (address, geo, hours, price range, `sameAs`, offer catalog, `ReserveAction`), `WebSite`, `BreadcrumbList`, page type, plus `Person`, `FAQPage`, `OfferCatalog`, `ImageGallery` and `ItemList`/`Product` where relevant.
- `hreflang` `en-AE` / `en` / `x-default`; `geo.region`, `geo.placename`, `geo.position`, `ICBM`.
- `sitemap.xml` with lastmod, changefreq, priority and hreflang alternates.
- `robots.txt` welcomes GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, Applebot-Extended and CCBot.
- `llms.txt` gives assistants a factual, quotable summary with explicit caveats.
- Semantic HTML with real text, descriptive alt text and fast LCP.

---

## Deploy

One installer, three modes. It detects the platform, installs what is missing,
configures TLS and verifies the health endpoint.

```bash
sudo ./install.sh                 # interactive: Docker / VPS / local
sudo ./install.sh --docker --domain kokodidthat.com --email ops@kokodidthat.com
sudo ./install.sh --vps --domain kokodidthat.com --email ops@kokodidthat.com
./install.sh --local              # preview only, no root
```

| Target | What it does |
| --- | --- |
| **Docker** | Two-stage build, Compose stack, read-only rootfs, log and data volumes, nginx in front |
| **VPS** | `koko` service account, Node 22, hardened systemd unit, nginx, Let's Encrypt |
| **Hostinger** | Managed Node app: GitHub deploy, `npm run build`, entry `server.js`, env vars in hPanel — see [hostinger/README.md](hostinger/README.md) |

Manual Docker:

```bash
cp .env.example .env
docker compose up -d --build
curl http://127.0.0.1:8080/healthz
```

Full runbook, backups and rollback: [deploy/README.md](deploy/README.md).

---

## Quality gates

```bash
npm test
```

| Command | What it proves |
| --- | --- |
| `npm run build` | 15 pages + sitemap generate cleanly |
| `npm run check:links` | Every internal link and anchor resolves (20 pages, 1,213 references) |
| `npm run check:contrast` | 15 token pairs meet WCAG AA |
| `npm run check:a11y` | Alt text, labels, heading order, duplicate ids, no inline styles |

CI runs the same checks on every push, plus ShellCheck, a container build and
smoke test, and dependency review. axe-core is run manually across both themes
at desktop and mobile widths and stays at zero violations.

---

## Repository map

```
src/
  partials/            head, header, footer, consent, scripts
  pages/               page bodies with JSON front matter
scripts/               build, link, contrast and accessibility checks
site/                  generated, deployable site
  assets/css           tokens, base, components, production styles, theme layer
  assets/js            consent.js, theme.js, analytics.js, site.js
  assets/img           responsive imagery, brand marks, social card
  assets/fonts         self-hosted WOFF2
  review/              design review archive (noindex)
lib/                   logger (JSON + syslog), social aggregation
content/               curated social fallback
server.js              static host, APIs, security headers
deploy/                nginx, systemd, deployment runbook
hostinger/             managed Node hosting guide
docs/context/          application context, design system, architecture, decisions
docs/sessions/         prompt / work / result log per session
docs/preview/          production screenshots
brand/                 vector identity package and photography masters
install.sh             interactive installer
Dockerfile · docker-compose.yml · .env.example
```

---

## Documentation

| Document | Contents |
| --- | --- |
| [Application context](docs/context/APPLICATION_CONTEXT.md) | Brand, pages, compliance, architecture, roadmap, open questions |
| [Design system](docs/context/DESIGN_SYSTEM.md) | Tokens, typography, components, motion, accessibility contract |
| [Architecture](docs/context/ARCHITECTURE.md) | Runtime, data flows, identity, audit log, SIEM, OWASP mapping |
| [Decisions](docs/context/DECISIONS.md) | ADRs with context and consequences |
| [Sessions](docs/sessions/) | Chronological log of prompts, work and results |
| [Deployment](deploy/README.md) | Docker, VPS, proxy, logs, backups, rollback |
| [Hostinger](hostinger/README.md) | Managed Node hosting, step by step |

---

## Status

| Item | State |
| --- | --- |
| Production site, 15 pages | Complete |
| Light, dark and system appearance | Complete |
| Consent, privacy, cookies, terms, accessibility | Complete — pending legal review |
| Microsoft Clarity and PostHog integration | Complete — identifiers required |
| Social wall with curated fallback | Complete — live tokens required |
| Docker / VPS / Hostinger deployment | Complete |
| CI quality gates and container smoke test | Complete |
| Client portal v1.1 (workspace, customer accounts, booking, quotes, checkout) | Complete — see [`portal/`](portal/) |
| Authentication (local MFA active; Entra ID, OIDC, Google integration points) | Complete for local MFA — provider credentials required |
| Audit log centre with filtering, verification and export | Complete |
| Portal GA4, Clarity and PostHog analytics | Complete — consent-gated; identifiers required |
| Stripe and Ziina payments, PDF receipts and email delivery | Complete — merchant credentials and sending domain required |
| Encrypted backup and selective restore | Complete — production restore drill pending |

Photography is AI-generated placeholder work and must be replaced before
launch. Prices, address and WhatsApp number are placeholders. See
[SECURITY.md](SECURITY.md) to report a vulnerability.
