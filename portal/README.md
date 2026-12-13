# KOKO DID THAT — Client & Atelier Portal

A self-hosted client and atelier portal for **KOKO DID THAT**, built with Next.js 16 App Router, React 19, TypeScript and PostgreSQL 17+. It carries the same obsidian, ivory and champagne-gold identity as the KOKO marketing site, with a glossy editorial workspace, local multi-factor authentication, tenant-isolated records and a tamper-evident audit centre.

The portal has **no Manus runtime dependency, no Manus OAuth and no hosted identity requirement**. It is designed to run on a VPS or in Docker. A managed Node application host is suitable only where it provides PostgreSQL and an authenticated reverse proxy that can overwrite the portal's trusted-ingress headers.

### Naming compatibility

All user-facing surfaces are branded **KOKO DID THAT**. Some internal identifiers retain the foundation's `aegis`/`aegisflow` names: the PostgreSQL schema, `AEGIS_*` environment variables, `X-Aegis-*` trusted-proxy headers, database name and systemd units. They are deliberately unchanged in the v1.x line because renaming them requires a coordinated data and deployment migration. Browser-visible names were safely updated: the session cookie is `kdt_session` and the CSRF header is `X-KDT-CSRF`. See [`docs/README.md`](docs/README.md) for the compatibility record.

---

## What is included

| Area | Status |
| --- | --- |
| Branded client and atelier workspace | Complete |
| Live catalog with categories, descriptions and images | Complete |
| Amazon S3, Wasabi, Backblaze B2, Azure Blob, SharePoint, OneDrive, Google Drive | Implemented; provider credentials required |
| External scheduled backups, retention and portable restore | Complete |
| Staff lifecycle, roles, reset links and local/federated switching | Complete |
| Local authentication with mandatory TOTP | Complete |
| Customer signup, sign-in, account and email verification | Complete |
| Public booking, availability and configurable deposits | Complete |
| Quotes with branded PDF, secure email attachment and customer acceptance | Complete |
| Quote-to-invoice conversion with payable public invoice links | Complete |
| Cart, checkout, orders and admin discount codes | Complete |
| Stripe and Ziina payments with PDF receipts attached to email | Complete |
| First name, last name and preferred name on customer and staff accounts | Complete |
| Email template centre with SMTP/Microsoft Graph primary and secondary | Complete |
| Announcements, login slides and fifteen-locale public UI | Complete |
| Encrypted backup, dry-run validation and selective restore | Complete |
| Microsoft Entra ID, Google and generic OIDC | Complete; provider credentials required |
| SAML 2.0 | Configuration and validation only; live ACS endpoint not implemented |
| Primary/secondary SMTP and Microsoft Graph transports | Complete |
| Signed outbound webhooks and scoped inbound API keys | Complete |
| PostgreSQL tenant isolation with row-level security | Complete |
| Audit centre with filtering, inspection, verification and export | Complete |
| Google Analytics 4, Microsoft Clarity and PostHog | Native, consent-gated; identifiers required |
| Privacy, cookie, accessibility and terms pages | Complete |
| WCAG 2.2 AA design and automated checks | Complete for tested routes; manual audit recommended |
| Custom logo/font upload | Roadmap |
| Application-native SIEM delivery worker | Deployment extension; export and structured logs provided |

The public `/demo` workspace uses synthetic Dubai atelier records and cannot make live API calls. `/workspace` requires a real session; `/setup` enrols the first administrator with a one-time bootstrap token.

### Catalog, storage, identity and integrations (v1.2)

- **Catalog** (`/workspace`, Catalog): create categories with a description and image, then products or services inside them. Each item has a description, price, currency, SKU, slug, display order and image. Changes publish to `/order` immediately. Uploads are checked by magic bytes, stored in the database for reliable delivery, and mirrored to the default cloud connection when one is configured, so the shop works before any cloud connection exists.
- **Cloud storage** (Storage & backups): connect Amazon S3, Wasabi, Backblaze B2, Azure Blob, SharePoint, OneDrive or Google Drive. Secrets are encrypted and never returned to the browser. Use **Test connection** to verify credentials. The default connection receives new uploads; existing local media remains available.
- **Backups**: choose manual, daily, weekly or monthly schedules (UTC), an external storage target, retention by days and count, and run history. The scheduler runs with an advisory lock so multiple app instances do not duplicate work. Archives are portable: restore maps the source tenant to the current host and tenant instead of rejecting a different domain.
- **Users & identity**: create local users with a generated or manual password, role, forced password change and one-time authenticator secret. Generate invite or reset links, reset passwords, revoke sessions, disable or delete accounts, and switch a user between local, Entra ID, Google, OIDC or SAML. At least one active administrator is enforced.
- **Single sign-on**: enable Microsoft Entra ID, Google or generic OIDC in the admin screen, authorise email domains and a default role, then copy the callback URL into the provider. Staff sign-in lists only enabled providers. Local accounts keep mandatory TOTP; federated accounts cannot sign in with a local password.
- **Email**: configure independent primary and secondary transports, each SMTP or Microsoft Graph. Failover is automatic. The Communications → Transports tab shows status and sends a test message.
- **Integrations**: outbound webhooks are HTTPS-only, DNS-checked against private addresses, signed with HMAC-SHA256, retried with backoff and recorded with delivery history, a success-rate summary and manual resend of failed deliveries. Inbound API keys are hashed, scoped, expiring and limited to 100 requests per minute; the current endpoints expose catalog, orders and customers by scope.

Provider credentials, DNS and outbound network access are deployment responsibilities. No provider credential is shipped in this repository.

### Quote-to-cash and names (v1.3)

- **Quote PDF.** Open a quote in Growth and choose **PDF** to download a branded A4 document with line items, subtotal, tax, total, deposit, notes, expiry and page numbers. The same document is used for email.
- **Email the quote.** **Email quote** creates a fresh secure review token, marks the quote sent, attaches the PDF and sends it through the configured primary or secondary transport. The customer can accept or decline from `/quote/[token]`.
- **Create the invoice.** A sent or accepted quote can be converted once into an issued invoice with a 0–365 day due date. Line items, tax, currency and notes are copied server-side; repeating the action returns the existing invoice.
- **Send and pay the invoice.** **Email invoice** attaches the invoice PDF and creates the secure payment link at `/invoice/[token]`. The public page shows the amount due and opens Stripe or Ziina checkout. Paid invoices stay readable and downloadable with a zero balance.
- **Duplicate-payment protection.** Invoice payment creation is serialized per invoice. A second payment on a paid invoice is recorded as `duplicate` and audited, and an in-flight checkout blocks a second attempt for 30 minutes.
- **Names.** Customer signup, customer profile, staff creation/editing and first-administrator setup collect first name, last name and preferred name. Preferred name is used in greetings and document recipients when present; labels are translated in all fifteen locales.

PDFs are generated inside the application; no hosted document service or new runtime dependency is used. The v1.3 document path uses built-in Latin/WinAnsi fonts, so non-Latin scripts need a future embedded Unicode font and shaping engine.

### Customer growth features

The public portal is a complete self-service surface, not a demo shell:

- `/signup` creates a customer account with email verification and terms acceptance; `/signin` is linked from the staff sign-in page.
- `/book` shows timezone-aware availability and enforces the service's deposit rule when the administrator enables one.
- `/order` is a server-authoritative cart and checkout. Prices, tax and discount codes are recalculated on the server; the browser cannot submit its own totals.
- `/account` lists appointments, orders, quotes, receipts and announcements for the signed-in customer.
- `/quote/[token]`, `/invoice/[token]` and `/receipt/[token]` are unguessable token links delivered by email; invoice links are created on first send and can be re-shared by staff.
- The header language switcher covers English, Arabic, French, Spanish, Portuguese, Hindi, Chinese, Farsi, Tagalog, Russian, Dutch, German, Polish, Italian and Turkish, with RTL for Arabic and Farsi. Administrators can add locales and edit strings from the Experience screen.

The admin workspace adds Quotes, Orders, Booking, Commerce, Communications, Experience, Announcements and Backups screens. Payment and email credentials are entered there, encrypted with AES-256-GCM and never returned to the browser. Backups are passphrase-protected and validated with a dry run before any row is imported.

---

## Brand and design

The portal reuses the KOKO design language rather than a generic admin theme:

- Obsidian glass sidebar, ivory paper surfaces, champagne-gold rules and Cormorant display typography.
- Local WOFF2 fonts, so no third-party font request is made.
- A cinematic split-screen sign-in with atelier photography.
- A responsive shell that reflows from 320 px phones through tablets, laptops and wide desktops.
- Semantic status badges, visible focus, 44 px primary targets, reduced-motion support and print styles.
- The legal centre uses the same typography and gold rules as the marketing site.

Brand assets live in `public/brand/` (fonts, wordmarks, monogram and photography). The KOKO wordmark is a trademark of KOKO DID THAT; do not redistribute it as a template asset.

---

## Security model

The portal is built around a default-deny, zero-trust posture. Every request is authenticated and authorised on the server; tenant scope is enforced in PostgreSQL, not only in the UI.

- **Passwords:** Argon2id with per-user salts.
- **MFA:** mandatory TOTP for local accounts; authenticator seeds encrypted with AES-256-GCM.
- **Sessions:** separate staff and customer sessions; opaque tokens, hashed at rest, eight-hour expiry, revocation and distinct CSRF headers.
- **Customer accounts:** email verification, tokenized password reset, per-account login throttling and no account enumeration in responses.
- **Payments:** Stripe and Ziina credentials encrypted at rest; signed webhook verification, replay rejection and idempotent order completion. Invoice payments use a per-invoice lock and a 30-minute pending guard; a second payment on a paid invoice becomes an audited `duplicate` rather than a second credit.
- **Documents and public links:** quote and invoice tokens are 256-bit values stored as SHA-256 hashes. Invoices also keep an AES-256-GCM encrypted copy for staff re-sharing. Public invoice responses omit customer email, PDFs are generated server-side and filenames are sanitized.
- **Backups:** AES-256-GCM archives with a passphrase-derived key, SHA-256 manifest, schema version and dry-run validation before import.
- **Request integrity:** exact `Origin` checks, `SameSite` cookies, CSRF validation and `no-store` on sensitive responses.
- **Tenant isolation:** PostgreSQL row-level security plus tenant-scoped queries and least-privilege roles.
- **Abuse controls:** durable rate limits, challenge attempt limits, IPv4/IPv6 CIDR bans and trusted-proxy client-IP handling.
- **Browser hardening:** nonce-based Content Security Policy with `strict-dynamic`, COOP/CORP, frame-ancestors denial, HSTS at the edge, strict referrer and permissions policies.
- **Audit integrity:** append-only events linked by an HMAC-SHA256 hash chain, with server-side verification. Customer signup, quote, order, discount, payment, email, announcement, locale and backup actions are all audited.
- **Logging:** structured JSON request and failure events with correlation IDs, status classes, durations and source IPs; no bodies, cookies, tokens, emails or database error text.
- **Privacy:** consent-gated analytics, PII-free custom events, masked session recordings and Global Privacy Control enforcement.

Production requires TLS and a trusted reverse proxy that overwrites client-IP headers. The application rejects untrusted ingress rather than trusting arbitrary `X-Forwarded-For` values.

---

## Authentication

Local authentication is active by default and always requires a second factor. Setup requires the deployment bootstrap token, a strong password and successful TOTP enrolment. A password alone never creates a protected session.

The identity screen includes provider cards and integration points for:

- **Microsoft Entra ID** — confidential web client, tenant/issuer metadata, redirect URI.
- **Google** — OAuth 2.0 web client, redirect URI and minimal profile scopes.
- **Generic OpenID Connect** — issuer discovery, signing-key validation and claim mapping.

Federated sign-in stays disabled until the operator supplies credentials and verifies token validation. Client secrets are server-side only and must never be committed. The portal does not use Manus OAuth.

Suggested callback pattern:

```text
https://your-portal.example/api/v1/auth/sso/callback
```

Provider-specific setup belongs in the deployment runbook and must be reviewed before exposure.

---

## Analytics and consent

Three analytics integrations are implemented natively and disabled by default:

| Provider | Environment variables |
| --- | --- |
| Google Analytics 4 | `GA4_MEASUREMENT_ID` (`G-XXXXXXXXXX`) |
| Microsoft Clarity | `CLARITY_PROJECT_ID` |
| PostHog | `POSTHOG_KEY`, `POSTHOG_HOST` |

Identifiers are public but are read **server-side at runtime** and returned by `GET /api/v1/public/config`; they are not compiled into the browser bundle with `NEXT_PUBLIC_*`. Invalid identifiers fail closed and are never echoed.

Consent behaviour:

- No vendor script is requested before an affirmative choice.
- The preference is versioned and stored in first-party `localStorage`.
- Global Privacy Control forces analytics off.
- GA4 uses Consent Mode v2 with advertising storage, user data and personalisation denied.
- Clarity masks the workspace, dialogs and form inputs.
- PostHog uses `identified_only` profiles, disables autocapture and receives only allow-listed, PII-free events.
- Withdrawal disables the vendor state and a global guard prevents a script that finishes loading after withdrawal from opting back in.

The cookie notice inventories the essential session cookie, the consent key and the default vendor storage. See `/legal/cookies`.

---

## Privacy, accessibility and legal centre

The portal includes four branded legal pages:

- `/legal/privacy` — GDPR, UAE PDPL and US state privacy rights, lawful bases, processors, transfers, retention and security.
- `/legal/cookies` — storage inventory, vendor retention and consent controls.
- `/legal/accessibility` — WCAG 2.2 AA design targets, testing, known limitations and feedback.
- `/legal/terms` — accounts, acceptable use, client data, liability and governing law.

These pages describe the software’s intended practices and the KOKO atelier’s stated commitments. They are **not legal advice or a certification**. Before launch, the operator must confirm its legal entity, address, representative, hosting region, processors and retention, and have counsel review the pages. The ADA does not issue a compliance certificate; the accessibility statement is honest about that boundary.

Accessibility is tested with axe-core at 320, 390, 768, 1024 and 1440 px on the demo, setup and legal routes, nine public account and booking routes, mocked quote and invoice views, and eight admin growth screens, plus keyboard skip-link and consent-dialog tests. The v1.3 run reports 86 passed and 1 skipped. Quote, invoice and admin tables are focusable scroll regions so every column remains reachable at 320 px. Manual screen-reader testing and a specialist audit are recommended before production.

---

## Audit centre and SIEM forwarding

Authorised administrators can:

- search by actor, action, outcome, source IP, resource, correlation ID and date;
- inspect correlated events and hash-chain metadata;
- verify the HMAC chain;
- export a formula-safe CSV or JSON record (the export itself is audited).

Structured application logs are written to stdout/stderr for collection by the host. To forward to a SIEM or syslog receiver, attach a TLS-capable collector such as Vector, Fluent Bit, rsyslog with TLS, or your cloud logging agent to the container/journal stream. Restrict egress, authenticate both ends where supported and monitor delivery failures.

A durable application-native delivery worker with retries, mTLS and delivery verification is **not enabled by default**. The audit export and structured logs are the ingestion surface; the collector is an operator responsibility. This boundary is stated so a dashboard status is never mistaken for verified delivery.

---

## Deployment

### Docker Compose (recommended)

Requirements: Docker Engine with Compose v2, a public DNS name, ports 80/443, and a reviewed checkout.

```bash
bash deploy/install.sh --method docker --domain portal.example.com
bash deploy/install.sh --method docker --action check
bash deploy/install.sh --method docker --action deploy
```

The installer creates a mode-600 `.env` with independent encryption, audit, bootstrap and proxy secrets. It never prints secret values or overwrites an existing file. PostgreSQL has no published host port. Caddy terminates TLS and overwrites the trusted client-IP headers. The app and migration containers run as non-root with dropped capabilities and read-only filesystems.

Open `https://portal.example.com/setup`, enter the bootstrap token from the protected environment file, create the first administrator and enrol TOTP.

### VPS / bare metal

```bash
bash deploy/install.sh --method bare-metal --domain portal.example.com
```

Then follow [Deployment](docs/DEPLOYMENT.md) for PostgreSQL, systemd, reverse proxy and TLS. Linux with systemd, Node 22, pnpm 10.18+, PostgreSQL 17+ and a TLS proxy are operator prerequisites. The scripts do not install packages, invoke sudo, alter firewall rules or fetch remote installer scripts.

For a provider-neutral Docker Compose runbook, including host sizing, DNS, firewall, backups, updates and monitoring, see [VPS deployment](docs/DEPLOYMENT-VPS.md).

### Hostinger Node hosting

Hostinger’s managed **Node.js Web App** plans are not a supported production target for the portal. They do not provide PostgreSQL on Web or Cloud hosting, and their documented edge configuration does not provide a way to send the portal’s authenticated `X-Aegis-Proxy-Token` and `X-Aegis-Client-IP` headers. The build can succeed, but the running portal cannot authenticate ingress or reach its database without architectural changes that would weaken the zero-trust model.

Use a **Hostinger VPS** for the portal. The separate marketing site at the repository root can run on a managed Node.js Web App.

See [Hostinger deployment](docs/DEPLOYMENT-HOSTINGER.md) for the compatibility matrix, the exact build-only settings, and the supported VPS procedure.

### Required production variables

```text
DATABASE_URL
APP_ORIGIN
SESSION_COOKIE_MODE=strict
AEGIS_ENCRYPTION_KEY          # 64 hex characters
AEGIS_AUDIT_KEY               # independent 64 hex characters
BOOTSTRAP_TOKEN
TRUSTED_PROXY_SECRET
```

Optional: `GA4_MEASUREMENT_ID`, `CLARITY_PROJECT_ID`, `POSTHOG_KEY`, `POSTHOG_HOST`, `LOG_LEVEL`.

The `AEGIS_*` variable names and the internal `aegis` PostgreSQL schema are retained for migration compatibility. They are implementation namespaces, not customer-facing branding.

Back up PostgreSQL together with the encryption and audit keys. Losing the encryption key prevents authenticator decryption; losing the audit key prevents chain verification.

---

## Local development

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
# Set a local PostgreSQL URL, random keys/token, APP_ORIGIN=http://127.0.0.1:3000,
# SESSION_COOKIE_MODE=local and NODE_ENV=development.
pnpm db:migrate
pnpm dev
```

The demo route works without a database:

```text
http://localhost:3000/demo
```

Validation:

```bash
pnpm check                 # TypeScript
pnpm test                  # security and unit tests
pnpm build                 # production build
pnpm test:a11y             # Playwright + axe
pnpm test:integration      # requires a dedicated migrated PostgreSQL database
```

Playwright uses a downloaded Chromium by default. To use a system browser:

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm test:a11y
```

---

## Repository map

```text
app/                     routes, metadata, legal pages, global styles
components/auth/         branded sign-in and setup flow
components/public/       public shell, language switcher, booking, cart and account UI
components/workspace/    atelier shell, dashboard, operations, growth screens, audit, settings
components/consent/      accessible banner and preferences dialog
components/analytics/    consent-gated GA4, Clarity and PostHog loaders
components/legal/        shared legal shell
lib/                     auth, customer, public, growth, commerce, payments, availability,
                         email, receipt, documents, backup, i18n, crypto, audit, database, logging
deploy/                  Docker Compose, Caddy, installer, systemd, PostgreSQL init
docs/                    architecture, deployment, backup, verification and session records
public/brand/            KOKO fonts, wordmarks, monogram and photography
tests/                   Vitest, Playwright and axe coverage
```

---

## Known boundaries

- Custom asset uploads and fully activated federation are roadmap items.
- The audit chain is tamper-evident, not immutable; a database administrator with the audit key can recompute it. Independent external checkpoints are a deployment control.
- SIEM forwarding requires an operator-configured collector; no delivery worker is claimed.
- Stripe and Ziina are integrated, but live payments require merchant accounts, webhook endpoints and a production smoke test.
- Quote and invoice PDFs use built-in Helvetica/WinAnsi fonts; non-Latin scripts are not correctly typeset until a Unicode font and shaping engine are embedded.
- Email deliverability depends on the operator's SMTP or Microsoft Graph tenant and verified sending domain.
- Automated accessibility checks are not a substitute for manual assistive-technology testing or legal certification.
- The legal pages require operator and counsel review before production.
- `style-src 'unsafe-inline'` is retained for dynamic brand styling; scripts use nonces with `strict-dynamic`.

---

## Documentation

- [Portal engineering records](docs/README.md)
- [Application context](docs/app-context/APP_CONTEXT.md)
- [Architecture decision](docs/architecture/ADR-001-foundation.md)
- [Threat model](docs/architecture/THREAT_MODEL.md)
- [OpenAPI 3.1](docs/architecture/openapi.yaml)
- [Deployment](docs/DEPLOYMENT.md)
- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Verification evidence](docs/VERIFICATION.md)
- [Session record](docs/session-logs/2026-11-26-session.md)

Source and continuity records: [github.com/MadaSito/koko-did-that](https://github.com/MadaSito/koko-did-that).

---

© KOKO DID THAT. Proprietary. See the repository licence.
