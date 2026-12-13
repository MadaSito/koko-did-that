# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Documentation

- Added a Hostinger deployment guide covering the managed Node.js Web App compatibility boundary (no PostgreSQL, no authenticated proxy headers), build-only settings, and the supported Hostinger VPS procedure.
- Added a provider-neutral VPS deployment guide covering sizing, DNS, SSH hardening, firewall, Docker installation, secret generation, deployment, first-run setup, backups, restore, updates, monitoring, CDN trust, troubleshooting and a go-live checklist.
- Corrected the portal README so it no longer claims that the managed Hostinger Node.js plan is a supported production target.

## [Portal 1.3.0] — 2026-12-13

Quote-to-cash release: branded PDF quotes and invoices, quote email with a PDF attachment, payable invoices with secure public payment links, duplicate-payment protection, and first, last and preferred names across customer and staff accounts.

### Added

- **Branded PDF documents.** A dependency-free A4 PDF builder renders the KOKO brand header, document number, status, customer, issue and expiry or due dates, a paginated line-item table, subtotal, tax, total, deposit and balance, notes and page numbers. Quotes and invoices download from the workspace with sanitized filenames and `Cache-Control: no-store`.
- **Quote email with PDF attachment.** The Growth screen can email a quote through the configured primary or secondary transport. Sending creates a fresh 43-character public token, marks the quote `sent`, attaches the branded PDF and records `quote.sent`; the customer receives a secure review link.
- **Payable invoices.** A sent or accepted quote converts into one invoice with a 0–365 day due date. Line items, subtotal, tax, currency and notes are copied server-side, invoice numbering is serialized per tenant and the invoice is issued with a secure public token. Repeating the action returns the existing invoice instead of creating a duplicate.
- **Invoice delivery and payment links.** Invoices can be downloaded as PDFs, emailed with the PDF attached, and opened through `/invoice/[token]`. The public page shows the amount due, due date, line items and Stripe or Ziina payment controls; paid invoices remain viewable and downloadable with a zero balance. The first send creates the payment link, and paid invoices cannot be resent.
- **Duplicate-payment protection.** Invoice payment creation takes a per-invoice advisory lock and a row lock, re-checks the invoice status, rejects a second payment on a paid invoice, and treats an in-flight payment as pending for 30 minutes. A blocked second completion is recorded as `duplicate`, audited as `payment.duplicate_blocked` and never marks the invoice twice.
- **Three-part names.** Customer registration, customer profiles, staff accounts and the first-administrator setup collect first name, last name and preferred name. Existing single-name records are backfilled by migration. Preferred name is used for greetings, quote and invoice recipient names, and staff lists, with localized labels in all fifteen public locales.
- **Public invoice route and UI.** A noindex invoice page, PDF download and payment return flow for invoice payments, plus PDF and print access on accepted quotes.
- **Email template.** A branded `invoice_sent` default template, seeded for existing tenants by migration and created on demand for new tenants.
- **Manual link fallback.** If SMTP or Microsoft Graph is not configured, quote and invoice email actions copy the secure link to the clipboard and explain that delivery is unavailable, so staff can still share the document.

### Security

- Public quote and invoice tokens are 256-bit random values. Only a SHA-256 hash is stored for lookup. Invoices also keep an AES-256-GCM encrypted copy solely so staff can re-share an existing payment link; quote email rotates a fresh token on each send. The public invoice lookup is a narrow `SECURITY DEFINER` function with a fixed search path and an issued-or-paid status restriction.
- Invoice items are tenant-scoped with row-level security. Every invoice, quote, PDF, email and payment action is role-gated, CSRF-protected, tenant-scoped and written to the tamper-evident audit chain.
- Public invoice payloads omit customer email and other contact data. PDFs are generated server-side from structured records, filenames are reduced to a safe character set, and responses are `no-store`.
- A second payment on a paid invoice is blocked at the database transaction boundary, not only in the browser. Payment completion is idempotent and duplicate attempts leave an audit trail.
- Email templates are tenant-scoped and seeded only when missing, so a deployment cannot silently send an invoice with no body.

### Fixed

- PostgreSQL rejected invoice and quote lookups that combined `LEFT JOIN` with `FOR UPDATE`; locking is now restricted to the invoice or quote row (`FOR UPDATE OF i`).
- Existing installations had no `invoice_sent` template, which would have produced an empty invoice email; templates are now seeded on demand and at first-run bootstrap.
- Concurrent invoice creation and payment attempts could race on numbering or payment state; both paths now serialize with tenant or invoice advisory locks.
- Document filenames derived from user-visible numbers could contain path separators; filenames are sanitized before the `Content-Disposition` header.
- The public invoice payload exposed the customer email address; it now returns only the display name needed by the page.
- The quote and invoice tables were horizontally scrollable at 320 px without a keyboard focus target; both are now focusable scroll regions, and the accessibility suite passes.
- The dynamic customer receipt email route was missing from the API allowlist and was logged as `unknown`; it is now allowed and given a stable log label alongside the other dynamic routes.

### Validation

- `pnpm exec tsc --noEmit` passes.
- `pnpm test` passes 88 unit tests.
- Migrations 001–006 apply to an empty PostgreSQL 17 database; both integration suites pass, including quote PDF, quote email, invoice creation, public invoice access, invoice email, payment completion and duplicate-payment coverage.
- `pnpm build` passes and includes `/invoice/[token]`.
- The Chromium axe suite reports 86 passed and 1 skipped across public routes, quote and invoice views at 320/768/1440 px, and all admin views at 320/1440 px, with no axe violations and no horizontal overflow.
- `pnpm audit --prod` reports no known production vulnerabilities.

### Known limits

- PDF text uses the built-in Helvetica WinAnsi fonts, so non-Latin scripts are transliterated or replaced. Arabic, Chinese and other non-Latin document typesetting requires an embedded Unicode font and shaping engine in a later release.
- No production host, public domain or TLS certificate has been provisioned. Hosting remains paused at the client's request; the sandbox demos remain live for review.

## [Portal 1.2.0] — 2026-12-12

Catalog, storage, identity and integration release: live merchandising with categories and imagery, seven cloud-storage adapters, external scheduled backups with retention, full staff user lifecycle, federated sign-in, primary/secondary email transports, and signed webhooks plus scoped inbound APIs.

### Added

- **Live catalog management.** Categories and products/services are editable in the workspace and published immediately to `/order`. Each category and item has a description, URL slug, display order, active flag, optional SKU and an uploaded image. Deleting a category with items is blocked. Images are validated by magic bytes, limited to 3.5 MB, stored in tenant-scoped `media_assets`, served through `/api/v1/media/:id` and included in encrypted backups.
- **Cloud storage connections.** Admin-configurable Amazon S3, Wasabi, Backblaze B2, Azure Blob, Microsoft SharePoint, OneDrive and Google Drive. Credentials are AES-256-GCM encrypted, never returned to the browser, and can be tested, set as default or removed. Catalog images are stored locally for reliable delivery and mirrored to the default connection when one is configured; a failed mirror is logged without losing the upload.
- **External backups and retention.** Backup policy supports manual, daily, weekly and monthly schedules in UTC, an external storage connection, passphrase-protected archives, retention by age and count, run history and a scheduled worker protected by a PostgreSQL advisory lock. Backup completion emits a signed webhook event.
- **Portable backup restore.** Archives no longer reject a different host or tenant identifier. Restore maps the source tenant to the current tenant, carries categories and media, and reports a workspace-name mapping warning instead of failing. Restore remains dry-run first and transactional.
- **Staff user lifecycle.** Create local users with generated or manually set passwords, roles (admin, security, member), forced password change, one-time authenticator secret, invite and reset links, password reset, session revocation, disable/delete, and switching an account between local, Entra ID, Google, OIDC and SAML identity sources. At least one active administrator is enforced.
- **Federated identity.** Microsoft Entra ID, Google and generic OpenID Connect authorization-code flow with PKCE, state, nonce, JWKS RS256 verification, issuer/audience checks, domain-gated provisioning, encrypted client secrets and admin test/status. SAML configuration, domain rules and staged rollout are stored and validated; a live SAML ACS endpoint is not implemented.
- **Primary and secondary email transports.** Separate SMTP and Microsoft Graph configurations for each slot, encrypted secrets, automatic failover, test sends and status. Legacy `email_settings` remain as a fallback.
- **Secure integrations.** Outbound webhooks use HTTPS-only endpoints, DNS resolution checks against private/reserved addresses, HMAC-SHA256 signatures (`X-KDT-Signature`), timestamp freshness, bounded retries with backoff, delivery history, a success-rate summary, manual resend of failed deliveries and secret rotation. Inbound API clients use hashed bearer keys, scopes (`catalog:read`, `orders:read`, `orders:write`, `customers:read`), expiry, a 100-request-per-minute limit and request logging; catalog, order and customer read endpoints plus order-status updates are implemented.
- **Staff access surfaces.** New workspace screens for Catalog, Users & identity, Storage & backups and Integrations, plus a Transports tab in Communications. Staff sign-in lists only enabled OIDC/Entra/Google providers. A dedicated `/workspace/reset-password` page handles staff invite and reset links.
- **Documentation and tests.** Migration 005, unit tests for scheduling, storage validation, webhook signatures and SSRF rejection, integration coverage for categories/media, user lifecycle, encrypted transports, webhook rotation and API clients, and accessibility coverage for the new admin views at 320 px and 1440 px.

### Security

- Storage, identity-provider, email-transport and webhook secrets are encrypted at rest with purpose-bound AES-256-GCM associated data and are never serialised to the client.
- Media upload enforces declared content type against file magic bytes; only JPEG, PNG, WebP and GIF are accepted.
- Federated accounts cannot use local password sign-in. Switching auth source revokes existing sessions. Local accounts still require TOTP.
- Generated or administrator-set passwords must complete the one-time reset link before normal password sign-in is allowed.
- Webhook URLs reject HTTP, embedded credentials, non-standard ports, localhost, internal names and private/reserved DNS answers.
- API keys are stored as SHA-256 hashes, shown once, scoped, expiring and rate-limited; every request is recorded.
- All new admin actions are role-gated, tenant-scoped, CSRF-protected and written to the tamper-evident audit chain.

### Known limits

- Live SAML login requires an ACS endpoint and metadata exchange; only configuration and validation are available in this release.
- Cloud-storage and email transports were implemented against each provider's documented API; live verification requires the customer's credentials and network egress.
- No production deployment was performed. Hosting remains paused at the client's request.

## [Portal 1.1.0] — 2026-12-12

Customer growth release: self-service accounts, localized public booking and checkout, configurable commerce, payments, receipts, email operations and encrypted backup/restore.

### Added

- Customer accounts at `/signup`, `/signin`, `/account`, `/forgot-password`, `/reset-password` and `/verify-email`, with a visible sign-up button on every sign-in surface, email verification, terms acceptance, Argon2id password hashing and opaque `kdt_customer_session` sessions.
- Admin-configurable login slides at `/demo?view=experience` and the workspace Experience screen: eyebrow, title, body, image, call to action, sort order, active flag and start/end window, rendered beside the public sign-in form.
- Fifteen-locale public localization — English, Arabic, French, Spanish, Portuguese, Hindi, Chinese, Farsi, Tagalog, Russian, Dutch, German, Polish, Italian and Turkish — with right-to-left Arabic and Farsi, cookie-persisted choice, a header language switcher and an admin-editable locale registry for future languages.
- Public booking at `/book`: service selection, timezone-aware availability, configurable 10/15/30/60/90/120/180-minute and custom intervals, availability windows, date exceptions, generated slots, lead time, horizon, capacity and optional deposit enforcement.
- Server-authoritative cart and checkout at `/order`: catalog items, quantity limits, tax, discount codes, booking-linked deposits, order statuses, status timeline and customer order history. Discount codes support fixed price, percentage off, zero-value carts, expiry and availability windows.
- Quotes at `/quote/[token]`: line items, tax, notes, validity, secure email delivery, customer acceptance/decline and admin status transitions.
- Stripe and Ziina payment settings, encrypted credential storage, hosted checkout, signed webhook verification, replay protection, idempotent completion and `/payment/return` status handling.
- Dependency-free PDF receipts at `/receipt/[token]`, with email delivery — the PDF is attached and a tokenized link is included — and a receipt record tied to each paid order.
- Email template centre with per-event templates, variable substitution, SMTP and Microsoft Graph transports, primary/secondary failover, delivery logs, test sends and resend.
- Dashboard announcements with audience, active flag and start/end windows.
- Encrypted backup and restore at `/demo?view=backups` and the workspace Backups screen: passphrase-derived AES-256-GCM archives, SHA-256 manifest, dry-run validation, selective import, row counts and audit records.
- Growth integration suite against real PostgreSQL 17 covering booking, signup/login, quotes, discounts, orders, announcements, encrypted provider settings and backup dry-run.
- Axe and reflow coverage for nine public account and booking routes plus eight admin growth screens at 320 px and 1440 px.

### Changed

- Public shell rebuilt for 320 px upward: language switcher outside the scrollable navigation, light-background wordmark, 44 px targets, focus-visible controls and no horizontal overflow at 320/390/768/1024/1440.
- Admin tables are keyboard-focusable scroll regions; checkbox targets, tab spacing, panel padding and cell wrapping corrected.
- Staff sign-in links to the customer sign-in page; staff password recovery now uses `/forgot-password`.
- PostgreSQL `int8` values are parsed as numbers so monetary API fields are numeric rather than strings.
- Migration 004 repaired with composite `UNIQUE(tenant_id,id)` keys on quotes, orders and catalog items, an appointments composite key and `availability_exceptions.created_at`.

### Security

- Payment and email credentials are encrypted with AES-256-GCM and never returned to the browser; admin screens expose only configured/not-configured state and masked hints.
- Payment webhooks require a valid signature, reject replayed events and complete orders idempotently.
- Customer and staff sessions are separate, HttpOnly, SameSite=Strict and CSRF-protected with distinct headers.
- Backup archives require a strong passphrase, are authenticated with AES-256-GCM, carry a SHA-256 manifest and are validated before any row is written.
- Every growth admin action is role-gated, tenant-scoped and written to the append-only audit chain.
- Nodemailer upgraded to 10.6.6 with its bundled types; `pnpm audit --prod` reports no known vulnerabilities across 120 production dependencies.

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
