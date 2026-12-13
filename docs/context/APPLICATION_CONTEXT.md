# KOKO DID THAT — Application Context

> Master reference for this repository. Read this first before any future work.
> Last updated: 2026-12-13 · Phase: **Marketing site v1.1 + KOKO client portal v1.3**

---

## 1. What this project is

**KOKO DID THAT** is a luxury hair atelier in Dubai, founded by **Charles Chinenye** in 2019. The brand is positioned as an international beauty house — braiding, protective styling, wig construction, editorial and bridal hair, and a mobile atelier — not a neighbourhood salon.

This repository holds the **production marketing website**, the **self-hosted KOKO client and atelier portal**, the **identity system**, the **compliance layer** (consent, privacy, accessibility) and the **deployment tooling** for Docker and a VPS. The marketing site can also run on managed Hostinger Node hosting; the portal cannot, because that product does not provide PostgreSQL or the authenticated proxy headers the portal requires. The two applications are versioned and deployed independently.

| Item | Value |
| --- | --- |
| Client | KOKO DID THAT (Dubai, UAE) |
| Founder & CEO | Charles Chinenye |
| Category | Luxury hair atelier |
| Phase | Marketing site v1.1; client portal v1.3 |
| Repository | `MadaSito/koko-did-that` (public) |
| Primary domain (proposed) | `kokodidthat.com` |
| Canonical origin in code | `https://kokodidthat.com` — set in `scripts/build-pages.js` (`ORIGIN`) |
| WhatsApp (placeholder) | `+971 50 123 4567` — **replace before launch** |
| Address (placeholder) | Al Quoz Creative Zone, Dubai — **confirm exact address** |
| Stack | Marketing: HTML, CSS, vanilla ES2019, Node 22 standard library. Portal: Next.js 16, React 19, TypeScript, PostgreSQL 17+ |
| Runtime dependencies | Marketing: **none**. Portal: pinned dependencies in `portal/pnpm-lock.yaml` |
| Design direction | C — Cinema Noir (selected) |

---

## 1a. Portal v1.3 capability state

| Capability | State |
| --- | --- |
| Catalog categories, products/services, descriptions, images and live publishing | Complete |
| Amazon S3, Wasabi, Backblaze B2, Azure Blob, SharePoint, OneDrive, Google Drive | Adapters complete; credentials required |
| External scheduled backups, retention policies, run history | Complete |
| Portable backup restore across host and DNS name | Complete, with credential re-entry |
| Local user lifecycle, roles, generated/manual passwords, reset links | Complete |
| Entra ID, Google and generic OIDC sign-in | Complete; provider registration required |
| SAML 2.0 sign-in | Configuration only; live ACS not implemented |
| Primary/secondary SMTP and Microsoft Graph | Complete |
| Signed outbound webhooks and scoped inbound API keys | Complete |
| Audit centre and structured JSON logs | Complete |
| SIEM/syslog shipping | Deployment collector required |
| Branded quote PDF, quote email with attachment and quote-to-invoice conversion | Complete |
| Payable invoices with secure public links, PDF, Stripe/Ziina payment and duplicate-payment protection | Complete |
| First name, last name and preferred name on customer and staff accounts | Complete |
| Unicode/Arabic PDF typesetting | Not implemented; Latin/WinAnsi documents only |
| Production hosting and public domain | Not started; paused at client request |

The portal remains self-hosted and independent of Manus. Local auth with mandatory TOTP is the default. Provider secrets are AES-256-GCM encrypted and never returned to the browser. Portable backups exclude provider credentials by design; see `portal/docs/BACKUP_RESTORE.md`.

## 2. What is built

### 2.1 Pages (15)

| Path | Purpose | Structured data |
| --- | --- | --- |
| `/` | Home: hero, work mosaic, experiences, founder, divisions, journal, CTA | `HairSalon`+`LocalBusiness`, `WebSite`, `WebPage`, breadcrumbs |
| `/work.html` | Filterable gallery with lightbox | `ImageGallery` with 9 images |
| `/experiences.html` | Menu, price table, four experience blocks, five-question FAQ | `FAQPage`, `OfferCatalog` (4 services) |
| `/house.html` | The atelier, standards, divisions | `AboutPage` |
| `/about.html` | CEO biography, portrait, timeline, quote | `AboutPage`, `Person` (`#charles`) |
| `/vision.html` | Where the house is going | `AboutPage` |
| `/journal.html` | Social wall: Instagram, X, Facebook + atelier notes | `CollectionPage` |
| `/shop.html` | Three products (scalp oil, house unit, gift card) | `ItemList` with 3 `Product` + `Offer` |
| `/book.html` | Appointment request form with validation | `ContactPage` |
| `/portal.html` | Client portal sign-in placeholder | `WebPage` |
| `/404.html` | Error page | `noindex, follow` |
| `/legal/privacy.html` | GDPR + UK GDPR + UAE PDPL + CCPA/CPRA notice | `WebPage` |
| `/legal/cookies.html` | Cookie and storage inventory | `WebPage` |
| `/legal/terms.html` | Terms of service | `WebPage` |
| `/legal/accessibility.html` | WCAG 2.2 AA conformance statement | `WebPage` |

Review artefacts from the design phase live under `/review/` (identity gallery, three layout directions, review hub) and are `noindex`.

### 2.2 Pages are generated

`npm run build` runs `scripts/build-pages.js`, a zero-dependency generator that:

1. reads `src/pages/**/*.html` with JSON front matter (title, description, canonical, nav, bodyClass, crumb, schemaType, jsonld, noindex);
2. injects the page body into `src/partials/head.html`, `header.html`, `footer.html`, `consent.html` and `scripts.html`;
3. emits a JSON-LD `@graph`: organisation, `WebSite`, `BreadcrumbList`, `WebPage` (or a page-specific type), plus any page `jsonld`;
4. writes `site/`, `sitemap.xml` (lastmod, changefreq, priority, hreflang alternates) and reports page count.

The generated `site/` is committed, so deployment never depends on the build step. `scripts/check-links.js` verifies every internal link and anchor across 20 pages.

### 2.3 Design system

Obsidian ground, ivory and champagne light sections, gold accents, Cormorant Garamond display, Jost labels, Plus Jakarta Sans body. Glass surfaces (`backdrop-filter` with an opaque fallback), a page-veil transition, staggered reveals, an image lightbox, a marquee and a cinematic hero. All motion is disabled under `prefers-reduced-motion`.

**Appearance.** Light, dark and system modes share one semantic token set. `theme-init.js` applies the saved choice before first paint; `theme.js` drives the header control, follows `prefers-color-scheme` in system mode, syncs across tabs and updates the `theme-color` meta. Cinematic bands (hero, page hero, founder, CTA, footer, consent, mobile dock) stay dark in both themes so photography keeps its contrast; every other surface, form, table and card switches through `--surface`, `--text`, `--text-muted` and `--gold-ink`.

Tokens live in `site/assets/css/tokens.css`; production styles in `site/assets/css/site.css`; shared components in `components.css`; the appearance layer in `theme.css`.

### 2.4 Interactions

- Sticky glass header, desktop nav, full-screen mobile menu with focus trap and `Escape`.
- Gallery filters + accessible lightbox (`<dialog>`, arrow keys, focus return).
- Social wall with platform filters, rendered from `GET /api/social`, curated fallback in `content/social.json`.
- Booking form: client-side validation, server-side validation, honeypot, rate limit, JSON response, inline status messages.
- Consent banner and preferences dialog: granular categories, reject-all parity, GPC/DNT honoured, no non-essential storage before consent.
- Appearance control in the header: system, light and dark radios, `aria-expanded` disclosure, Escape and outside-click close, focus return, 44 px targets and a live status hint.
- Optional analytics: `/api/config` advertises the configured vendors, `analytics.js` loads Clarity and PostHog only after analytics consent, masks inputs and opts out on withdrawal.
- Scroll reveals and section transitions, disabled for reduced motion.

### 2.5 Client portal (separate Next.js application)

The `portal/` directory is a self-hosted client and atelier application, not a marketing-site page. It runs on Next.js 16 App Router, React 19, TypeScript and PostgreSQL 17+, with its own lockfile, Docker image, CI checks and release cadence. Version 1.3.0 carries the KOKO identity into the signed-in experience and adds customer self-service, commerce, payments, receipts, email operations, backup/restore, branded quote and invoice documents, payable invoices and three-part person names:

| Route | Purpose |
| --- | --- |
| `/login` | Staff local password + mandatory TOTP; Entra ID, Google and OIDC provider cards are present but disabled until configured |
| `/signin`, `/signup` | Customer sign-in and self-service registration with email verification and terms acceptance |
| `/account` | Customer dashboard: appointments, orders, quotes, receipts, announcements and profile |
| `/book` | Public booking with service, timezone, live availability and optional deposit |
| `/order` | Public cart and checkout with server-authoritative pricing and discount codes |
| `/quote/[token]` | Tokenized quote review, acceptance and decline |
| `/invoice/[token]` | Tokenized invoice review, branded PDF download and Stripe/Ziina payment |
| `/receipt/[token]` | Tokenized PDF receipt download and email delivery |
| `/payment/return` | Stripe/Ziina return handling and payment status |
| `/forgot-password`, `/reset-password`, `/verify-email` | Customer account recovery and verification |
| `/setup` | First-administrator enrolment using the deployment bootstrap token, strong password and TOTP |
| `/workspace` | Authenticated atelier shell: dashboard, clients, appointments, services, invoices, quotes, orders, booking, commerce, communications, experience, announcements, backups, configuration, security and audit |
| `/demo` | Synthetic Dubai atelier workspace with no database and no API access, including every growth screen |
| `/legal/privacy` | GDPR/UK GDPR, UAE PDPL and US state privacy notice |
| `/legal/cookies` | Cookie and vendor inventory, including GA4, Clarity and PostHog |
| `/legal/accessibility` | WCAG 2.2 AA conformance statement and feedback route |
| `/legal/terms` | Portal terms, acceptable use and UAE governing law |
| `/docs` | Operator-facing architecture, security and deployment notes |

**Brand system.** Obsidian glass navigation, ivory paper surfaces, champagne-gold rules and Cormorant Garamond display type mirror the marketing site. Fonts and brand assets are served locally; there is no third-party font request. The shell reflows from 320 px phones through tablets, laptops and wide desktops, with a mobile header, 44 px targets, visible focus, reduced-motion support and print styles.

**Security model.** Staff credentials use Argon2id; TOTP is mandatory; authenticator seeds are encrypted with AES-256-GCM; sessions are opaque, hashed at rest, time-limited and revocable; CSRF tokens are separate from session cookies. Customer accounts use their own Argon2id credentials, `kdt_customer_session` cookie, `X-KDT-customer-csrf` header, email verification and tokenized recovery. Payment and email credentials are AES-256-GCM encrypted at rest and never returned to the browser. PostgreSQL row-level security and tenant-scoped queries enforce isolation. Exact `Origin` checks, authenticated proxy ingress, durable rate limits, IPv4/IPv6 CIDR bans, nonce-based CSP, COOP/CORP, frame denial and `no-store` on sensitive responses complete the default-deny posture. The internal `aegis` schema, `AEGIS_*` environment names and `X-Aegis-*` trusted-proxy headers are retained for migration compatibility and are not user-facing branding.

**Growth features (v1.1).** Migration `004_growth_features.sql` adds customer accounts and sessions, login slides, booking settings, availability windows/exceptions/slots, quotes and quote items, payments and payment settings, email settings/templates/log, announcements, backups, tenant settings, catalog items, checkout settings, orders, order items, order status events and discount codes. Admin actions are dispatched through `POST /api/v1/admin` and cover `slides.*`, `booking.save`, `availability.*`, `quote.*`, `catalog.*`, `checkout.save`, `discount.*`, `order.status`, `payment.save`, `payment.test`, `email.save`, `email.test`, `template.*`, `announcement.*`, `locale.save` and `backup.*`. Every action is role-gated, tenant-scoped and audited.

**Quote-to-cash (v1.3).** Migration `006_quote_invoices_and_names.sql` adds first, last and preferred names to staff and customer accounts, invoice-to-quote linkage, invoice line items, invoice public tokens and payment linkage. `lib/documents.ts` builds branded multi-page A4 PDFs without a hosted document service. A quote can be downloaded as a PDF, emailed with that PDF attached, or converted once into an issued invoice. The invoice can be downloaded, emailed with its PDF and paid through `/invoice/[token]`; paid invoices remain downloadable with a zero balance. Public tokens are 256-bit values stored as SHA-256 hashes, and invoices also keep an encrypted copy so staff can re-share the payment link. Invoice payment creation is serialized per invoice, a second payment on a paid invoice is recorded as `duplicate` and audited, and a pending checkout is protected by a 30-minute guard.

**Names.** Customer signup, customer profile, staff creation/editing and first-administrator setup collect first name, last name and preferred name. The migration backfills existing single-name records. Preferred name takes precedence in greetings and document recipients, with first name and then the legacy full name as fallbacks. Labels are translated in all fifteen public locales.

**Localization.** `lib/i18n.ts` holds fifteen complete locales with English as the default. Arabic and Farsi switch the document to RTL. The chosen locale is stored in a first-party cookie and applied by the public shell; staff can add a language and edit its strings from the Experience screen, so additional locales do not require a code change.

**Commerce and payments.** `lib/commerce.ts` recomputes every cart line, tax amount and discount on the server; the browser cannot set a price. Discounts support fixed price, percentage off and zero-value carts, with expiry and availability windows. `lib/payments.ts` integrates Stripe hosted checkout and Ziina payment intents, verifies signed webhooks, rejects replays, completes orders idempotently and issues a dependency-free PDF receipt from `lib/receipt.ts`. Provider credentials are configured in the admin panel, not in environment variables.

**Email.** `lib/email.ts` supports SMTP and Microsoft Graph, with a primary and secondary transport, per-event templates, variable substitution, delivery logging, test sends and resend. Failover is automatic when the primary transport errors. Email credentials are configured in the admin panel and encrypted at rest.

**Backup and restore.** `lib/backup.ts` exports configuration and customer data into a passphrase-protected AES-256-GCM archive with a SHA-256 manifest and schema version. Import supports dry-run validation, selective table restore and row counts. Archives are never written to a public path; the admin downloads them directly and is responsible for off-site storage.

**Analytics.** GA4, Microsoft Clarity and PostHog are integrated natively but disabled by default. Public identifiers are read server-side at runtime from `GA4_MEASUREMENT_ID`, `CLARITY_PROJECT_ID`, `POSTHOG_KEY` and `POSTHOG_HOST`, then exposed through `GET /api/v1/public/config`. No vendor script loads before affirmative analytics consent; Google Consent Mode v2, Global Privacy Control, input masking, PII-free events and immediate opt-out on withdrawal are enforced. The CSP adds vendor origins only when an identifier is configured.

**Logging and audit.** `portal/lib/logger.ts` emits structured JSON with request correlation, status class, duration and redacted context; `LOG_LEVEL` controls verbosity. The authenticated security centre provides audit filtering, inspection, hash-chain verification and guarded CSV export. Audit events are append-only and HMAC-SHA256 chained. The deployment boundary supplies stdout logs to the operator's collector for SIEM/syslog forwarding; the portal does not ship a bundled third-party log SaaS dependency.

---

## 3. Compliance

### 3.1 Privacy and cookies

- **Consent model**: necessary (always on), preferences, analytics, marketing. Nothing non-essential loads before opt-in.
- **Storage**: `kdt.consent.v1` in `localStorage` records categories, version, timestamp, GPC flag and source. Analytics cookie `kdt_aid` is only written when analytics is granted. `kdt.theme.v1` stores the visitor's appearance choice and is set only when they use the control.
- **Global Privacy Control** and `navigator.doNotTrack` are treated as an opt-out: analytics and marketing default to off and the banner says so.
- **Withdrawal** is as easy as consent: "Cookie settings" in the footer reopens the dialog; "Reject all" is present at the same level as "Accept all".
- **Server**: `POST /api/consent` stores an HMAC-hashed IP, categories, version, GPC flag and timestamp in `DATA_DIR` (or memory). No raw IP, no user agent profile, no cross-site identifier.
- **Analytics vendors**: Microsoft Clarity and PostHog are disabled unless `CLARITY_PROJECT_ID`, `POSTHOG_KEY` and `POSTHOG_HOST` are set. `GET /api/config` exposes only public identifiers; the CSP adds only the configured origins. Both vendors load after analytics consent, inputs are masked, PostHog runs with `person_profiles: 'identified_only'` (IP capture is disabled in the PostHog project), and withdrawal calls Clarity's consent API plus PostHog's opt-out and reset.
- **Policies**: privacy notice covers GDPR Articles 6/7/13–22, UK GDPR, UAE PDPL, CCPA/CPRA (including "Do Not Sell/Share" — the site does not sell data), retention, transfers and rights. Cookie policy inventories every storage key. Terms cover bookings, deposits, cancellations, liability and UAE governing law. Accessibility statement documents conformance, known limitations and a feedback route.

### 3.2 Accessibility

- Target **WCAG 2.2 AA** and **ADA Title III**.
- Semantic landmarks, one `h1` per page, ordered headings, skip link, visible focus.
- 44×44 px targets, keyboard-operable menus, dialogs and lightbox, focus management and return.
- Contrast verified by `scripts/check-contrast.js` (15 token pairs across both themes, all ≥ 4.5:1; gold text on light uses `#7A5A24`).
- `scripts/check-a11y.js` scans 20 pages for missing alt text, unlabelled controls, duplicate ids, inline styles and heading order.
- axe-core 4.10.2 runs across 15 marketing pages × 2 themes × 1440/390 px, plus the appearance panel, with 0 violations. Reflow is checked from 320 px.
- The portal accessibility suite covers nine public account and booking routes plus mocked quote and invoice views at 320/768/1440 px, and all admin growth screens, including Catalog, Users & identity, Storage & backups and Integrations, at 320/1440 px. The v1.3 run reports 86 passed and 1 skipped, zero axe violations and no horizontal overflow. Quote, invoice and admin tables are focusable scroll regions so keyboard users can reach every column at narrow widths.
- **axe-core 4.10.2 reports zero violations** on all 15 production pages at 1440 px and 390 px, plus the consent dialog, mobile menu and lightbox states.
- Reduced motion, 200% zoom, reflow at 320 px and no page-level horizontal scroll at 390/768/1024/1440.

### 3.3 Security (OWASP Top 10 mapping)

| Risk | Control |
| --- | --- |
| A01 Broken access control | Marketing: static files only, path normalisation and traversal rejection. Portal: server-side session and role checks, PostgreSQL RLS, tenant-scoped queries, CSRF on state changes and guarded audit export |
| A02 Cryptographic failures | TLS terminated at nginx (1.2/1.3, HSTS when enabled); HMAC-SHA256 IP hashing with `IP_HASH_SALT`; no secrets in the repo |
| A03 Injection | No SQL, no shell, no template evaluation of user input; JSON body parsed with a 16 KB limit; output escaped; strict CSP with per-response nonce and no inline script/style |
| A04 Insecure design | Deny-by-default headers, allow-listed methods, rate limits, origin checks, minimal data collection, threat model in `ARCHITECTURE.md` |
| A05 Misconfiguration | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, no `X-Powered-By`; container non-root, read-only, `cap_drop: ALL`; systemd sandboxing |
| A06 Vulnerable components | Marketing has zero runtime dependencies. Portal dependencies are pinned in `pnpm-lock.yaml`, audited in CI and limited to framework, PostgreSQL driver, Argon2, TOTP and Nodemailer; Node 22 LTS; Dependabot enabled |
| A07 Identification failures | Portal local auth uses Argon2id, mandatory TOTP, encrypted seeds, opaque hashed sessions, revocation and step-up MFA; Entra ID, Google and generic OIDC are integration points pending provider credentials |
| A08 Integrity failures | Deterministic build, committed output, CI runs tests and a container smoke test, signed releases by tag |
| A09 Logging failures | Structured JSON logs, request ids, security events, RFC 5424 syslog forwarding over UDP/TCP/TLS, hashed IPs |
| A10 SSRF | The server makes no outbound request from user input; social fetches use fixed platform endpoints and server-side tokens |

Additional headers: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-DNS-Prefetch-Control: off`.

---

## 4. Logging and audit

`lib/logger.js` writes one JSON object per line to stdout and, when `LOG_DIR` is set, to a daily file. Every record carries `ts`, `level`, `event`, `requestId`, `service`, `env`, and contextual fields. Client IPs are HMAC-SHA256 hashed with `IP_HASH_SALT` — never stored raw.

Events include `http.request`, `http.response`, `security.rate_limit`, `security.origin_reject`, `security.path_traversal`, `consent.recorded`, `enquiry.received`, `subscribe.received`, `analytics.event`, `social.fetch`, `server.start`, `server.error`.

Syslog forwarding uses RFC 5424 with structured data, over UDP, TCP or TLS. `SYSLOG_TLS_REJECT=1` verifies the collector certificate. The same records feed Splunk, Sentinel, QRadar, Wazuh, Graylog or rsyslog without custom parsing.

The portal's authenticated **security and audit centre** adds filtering by event, actor, source IP and date, record inspection, hash-chain verification and guarded CSV/JSON export. It is never exposed on the public marketing site. Its append-only audit rows are separate from application logs and are HMAC-SHA256 chained. Growth actions — customer signup, quote PDF/send/accept, invoice create/send/PDF, order status, discount changes, payment/email settings, template changes, announcement changes, locale changes and backup export/import — write audit events with actor, tenant, correlation id and redacted context. Duplicate payment attempts are recorded as `payment.duplicate_blocked`. Production forwarding is collector-based: the operator routes container or systemd stdout to their SIEM/syslog pipeline (Vector, Fluent Bit, rsyslog, Splunk Universal Forwarder), and the audit export provides a signed, filterable feed for ingestion. The portal introduces no hosted logging vendor dependency and never sends logs to a Manus service.

---

## 5. SEO, AEO and GEO

- Unique title, description, canonical, Open Graph and Twitter card per page.
- JSON-LD `@graph` with `HairSalon`/`LocalBusiness` (address, geo, hours, price range, sameAs, offer catalog, `ReserveAction`), `WebSite`, `BreadcrumbList`, `WebPage`/`AboutPage`/`CollectionPage`/`ContactPage`, `Person`, `FAQPage`, `OfferCatalog`, `ImageGallery`, `ItemList`/`Product`.
- `hreflang` `en-AE`, `en`, `x-default`; `geo.region`, `geo.placename`, `geo.position`, `ICBM`.
- `robots.txt` allows GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, Applebot-Extended and CCBot; disallows `/api/` and `/404.html`.
- `sitemap.xml` with lastmod, changefreq, priority and hreflang alternates.
- `llms.txt` — a factual, quotable summary of the house, services, prices, pages and caveats for AI assistants.
- Semantic HTML, real text, descriptive alt text, fast LCP (hero `fetchpriority=high`, WebP/JPEG at four widths, self-hosted subset fonts).

---

## 6. Deployment

| Target | How |
| --- | --- |
| Docker | `docker compose up -d --build`; multi-stage build; non-root; read-only rootfs; volumes for logs and data |
| VPS / bare metal | `sudo ./install.sh --vps --domain … --email …`; systemd sandboxing; nginx + Let's Encrypt |
| Hostinger Node hosting — marketing site | GitHub deploy; framework **Other**; build `npm run build`; entry `server.js`; Node 22; env vars in hPanel |
| Local | `npm start` on `:8080` |
| Portal — Docker | `bash portal/deploy/install.sh --method docker --domain …`; Next.js standalone, PostgreSQL 17, Caddy TLS, non-root/read-only containers |
| Portal — VPS | `bash portal/deploy/install.sh --method bare-metal --domain …`; systemd units, local PostgreSQL, authenticated reverse-proxy headers |
| Portal — Hostinger VPS | Ubuntu 24.04, Docker Compose, PostgreSQL 17 and Caddy; see `portal/docs/DEPLOYMENT-HOSTINGER.md`. The managed Node.js Web App plan is not a supported portal target. |
| Portal — local | `cd portal && pnpm install && pnpm dev`; `/demo` works without a database, while `/workspace`, `/signin`, `/book` and `/order` require PostgreSQL and a session where applicable |

`install.sh` supports `--docker`, `--vps`, `--local`, `--domain`, `--email`, `--port`, `--no-tls`, `--yes`. It generates `IP_HASH_SALT`, writes a `0640` environment file and verifies `/healthz`.

Environment variables are documented in `.env.example` and `hostinger/README.md`.

Portal deployment guides: `portal/docs/DEPLOYMENT-HOSTINGER.md` (Hostinger product boundary and VPS steps) and `portal/docs/DEPLOYMENT-VPS.md` (provider-neutral VPS runbook).

---

## 7. Repository map

```
src/
  partials/           head, header, footer, consent, scripts
  pages/              page bodies + JSON front matter
scripts/
  build-pages.js      page generator, JSON-LD graph, sitemap
  check-links.js      internal links and anchors
  check-contrast.js   WCAG contrast pairs
  check-a11y.js       static accessibility checks
site/                 generated, deployable site (+ review/ archive)
  assets/css          tokens, base, components, site
  assets/js           consent.js, site.js
  assets/img          responsive WebP/JPEG, brand marks, OG image
  assets/fonts        self-hosted WOFF2
lib/                  logger.js, social.js
content/              social.json (curated fallback)
server.js             static host, APIs, security headers
deploy/               nginx.conf, systemd unit, deployment guide
hostinger/            managed Node hosting guide
docs/context/         this file, design system, architecture, decisions
docs/sessions/        prompt/response/result log per session
docs/preview/         production screenshots
install.sh            interactive installer
Dockerfile · docker-compose.yml · .env.example
portal/               independent KOKO client portal (Next.js, PostgreSQL)
  app/                 routes: signin/signup/account/book/order, quote/invoice/receipt/payment,
                       login/setup/workspace/demo, legal, docs
  components/          auth, public shell, workspace growth screens, legal, consent, analytics
  lib/                 API, auth, customer, public, growth, commerce, payments,
                       availability, email, receipt, documents, backup, i18n, database, crypto, logging
  deploy/              Compose, Caddy, systemd, installer, migrations
  tests/               Vitest units, PostgreSQL integration, Playwright accessibility
```

---

## 8. Content model

Copy lives in the page bodies; there is no CMS yet. Repeated facts (address, hours, prices, social handles) appear in the page copy and in `scripts/build-pages.js` (`BUSINESS`) — **change both together** until a CMS or data file is introduced.

| Experience | Duration | From |
| --- | --- | --- |
| Signature Braiding | 3–5 hrs | AED 450 |
| The Wig Atelier | 2–3 hrs | AED 900 |
| The Mobile Atelier | 2–6 hrs | AED 750 |
| Bridal & Events | By schedule | AED 1,500 |

Deposit: 30%. Cancellation: 48 hours for a full refund, 24 hours to reschedule once.

---

## 9. Roadmap

| Phase | Work | State |
| --- | --- | --- |
| 1 | Identity, three directions, production build, compliance layer, deployment | **Done** |
| 2 | Client sign-off: logo, photography, final copy, legal review, real contact details | Awaiting client |
| 3 | Client portal workspace, client/service/invoice records, branded legal centre | **Portal v1.0 complete** |
| 4 | Local Argon2id + mandatory TOTP, RBAC, sessions, tenant isolation; Entra/Google/OIDC integration points | **Local auth complete; federation pending credentials** |
| 5 | Audit centre with filters, verification and export; SIEM/syslog forwarding | **Audit centre complete; collector forwarding documented** |
| 6 | Commerce (Stripe/Ziina), email delivery, receipts, backup/restore, customer self-service | **Portal v1.1 complete** |
| 7 | Branded quote/invoice PDFs, quote email, payable invoices, three-part names | **Portal v1.3 complete** |
| 8 | CMS, observability, native portal syslog forwarder, Unicode PDF typesetting, penetration test, production launch | Not started |

Architecture and threat model: `docs/context/ARCHITECTURE.md`. Decisions: `docs/context/DECISIONS.md`.

---

## 10. Open questions for the client

1. **Logo** — confirm the production mark (working assumption: 01 The Statement in navigation; recommendation 10 Masthead + 12 Braid).
2. **Photography** — supply real campaign and founder imagery; current images are AI-generated placeholders.
3. **Contact facts** — WhatsApp number, exact address, opening hours, social handles, trade licence details.
4. **Domain** — confirm `kokodidthat.com`; update `ORIGIN` and redeploy if it changes.
5. **Legal review** — privacy, cookies, terms and accessibility statement need UAE counsel sign-off.
6. **Portal** — what system runs today; does it need SSO; which identity provider is primary.
7. **Commerce** — confirm Stripe and/or Ziina merchant accounts, webhook endpoints and whether deposits are mandatory for every service.
8. **Social API access** — X API tier, Meta app review for Instagram/Facebook, token ownership.

---

## 11. Conventions

- **No runtime dependencies.** If a library is ever needed, justify it in `DECISIONS.md` first.
- **No inline styles or scripts** — CSP forbids them; use classes and the nonce.
- **British spelling** in copy ("customised", "colour"), sentence case for headings except the wordmark.
- **Brand spelling** is always `KOKO DID THAT`, capitals, no punctuation.
- **Accessibility is a gate**, not a review item: `npm test` must pass and axe must stay at zero.
- **Commit style**: `type(scope): summary` — `feat`, `fix`, `docs`, `chore`, `test`, `perf`, `a11y`, `seo`.
- **Session logs** are written to `docs/sessions/SESSION-NNN.md` and pushed with the work.
