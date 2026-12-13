# AegisFlow living application context

Last updated: 2026-12-13. Source milestone: `1.3.0`. Owner-authorized private source: https://github.com/MadaSito/aegisflow. Initial independent scaffold `c7a18cd`; assembled implementation `cb25803`; reviewed source checkpoint `60674bd97245b1a8d75fa183cdbb2e0ed1cf2f8f`, pushed and accepted. Later documentation-only commits may record this evidence without changing the application milestone. No application credentials, OTPs, session cookies, private reasoning or platform instructions belong in this file.

## Current implementation

Next.js App Router/Node routes, React/TypeScript, locally bundled Geist, PostgreSQL 17+ with direct parameterized `pg` access, Argon2id, authenticated seed encryption, TOTP and opaque sessions form the independent runtime. Versions come from `package.json` and the frozen lockfile. Optional preview metadata has no runtime imports and is excluded from production images/artifacts. No proprietary platform auth, storage, service SDK, remote font or required SaaS service is needed for self-hosting.

The portal is at **v1.3** and still supports one initialized workspace per deployment, with tenant-scoped schemas and row-level security ready for stricter isolation. `/demo` is synthetic local data and performs no tenant operations. `/setup` and `/login` use real endpoints. `/workspace` requires an active MFA-issued session without a development bypass. Local authentication with mandatory TOTP remains the default. Microsoft Entra ID, Google and generic OpenID Connect use a live authorization-code flow with PKCE, state, nonce and JWKS verification. SAML configuration, domain rules and staged rollout are stored and validated, but a live SAML ACS endpoint is not implemented. Booking, customer accounts, quotes with branded PDFs and email attachments, quote-to-invoice conversion, payable invoices with secure public links, orders, Stripe/Ziina payments, receipts, catalog categories and media, cloud-storage connections, external scheduled backups, webhook delivery, inbound API keys and a filtered audit centre are operational. First, last and preferred names are stored for staff and customer accounts. Passkeys, native apps, Helm HA, key rotation, Unicode/Arabic PDF typesetting and application-native SIEM forwarding remain deferred; SIEM delivery uses structured logs plus host/container collectors.

The live business views are bounded read-only records. Appointment/invoice enums match the backend; overdue is derived only from issued past-due invoices. Dashboard headlines/charts describe the selected issue-date period and loaded records (maximum 500), not a full ledger or live settlement totals. Mixed-currency amounts are never combined into a labeled single-currency total. Missing service revenue remains null and displays Not available. Customer spending without currency metadata and appointment amount without currency are not falsely labeled USD. Customer profiles associate appointments by stable customerId, not ambiguous email.

## v1.3 capability notes

| Capability | State | Operator action |
| --- | --- | --- |
| Catalog categories, products/services, descriptions and images | Complete | None; media stored in PostgreSQL and served through `/api/v1/media/:id` |
| Amazon S3, Wasabi, Backblaze B2, Azure Blob | Complete adapter, encrypted config | Enter endpoint, bucket/container, keys and test |
| SharePoint, OneDrive, Google Drive | Complete adapter, encrypted config | Register an app/service account, grant drive/folder access and test |
| External scheduled backups and retention | Complete | Set a backup passphrase, schedule and optional storage target |
| Portable restore across host/domain | Complete | Run dry-run, then restore into an initialized instance of the same release |
| Local user lifecycle and roles | Complete | Create users, generate or set passwords, issue reset links, revoke sessions |
| Entra ID / Google / generic OIDC | Complete authorization-code flow | Register the callback URL and authorise email domains |
| SAML 2.0 | Configuration and validation only | ACS endpoint and metadata exchange still to be built |
| Primary/secondary SMTP and Microsoft Graph | Complete | Configure one or both slots and send a test |
| Outbound signed webhooks | Complete | Add an HTTPS endpoint, subscribe to events, verify `X-KDT-Signature` |
| Inbound scoped API keys | Complete | Create a key, store it once, call `/api/v1/integrations/*` |
| Audit centre and structured logs | Complete | Forward container/journal logs to a SIEM collector over TLS |
| Branded quote PDF and quote email with attachment | Complete | Download or email from the quote card in Growth |
| Quote-to-invoice conversion and public payment link | Complete | Convert a sent/accepted quote, then email the invoice to create its link |
| Invoice PDF, email and Stripe/Ziina payment | Complete | Use the invoice actions; paid invoices remain downloadable |
| First, last and preferred names | Complete | Collect at signup, customer profile, staff account and first-run setup |
| Unicode/Arabic PDF typesetting | Not implemented | Latin/WinAnsi documents only; embed a Unicode font before non-Latin quoting |

### Portable backup boundary

Encrypted archives include customer data, catalog categories/items, media, quotes, orders, payments, templates, announcements, slides and services. Restore maps the source tenant to the destination instead of rejecting a different DNS name. Archives intentionally exclude PostgreSQL roles, migration ledger, encryption/audit keys and the following credentials: cloud storage, identity providers, email transports, webhook secrets and API keys. Re-enter or rotate those on the destination. See `docs/BACKUP_RESTORE.md`.

### Known limitations

- Live SAML login is not implemented. The admin can store SAML metadata and enable a staged configuration, but no ACS callback exists.
- Cloud provider and email adapters follow each provider's documented API; live verification requires customer credentials and egress.
- PDF documents use the built-in Helvetica WinAnsi fonts. Arabic, Chinese and other non-Latin scripts require an embedded Unicode font and shaping engine and are not correctly typeset in v1.3.
- SIEM/syslog forwarding is a deployment responsibility. The application emits structured JSON logs and a tamper-evident audit chain; a collector such as Vector, Fluent Bit or rsyslog must ship them.
- No production host, public domain or TLS certificate has been provisioned. Hosting remains paused at the client's request.
- Hostinger's managed Node.js Web App is not a supported portal target: Web and Cloud plans do not provide PostgreSQL, and the documented edge does not inject the portal's authenticated proxy headers. Use a Hostinger VPS or any equivalent Docker-capable VPS; see `docs/DEPLOYMENT-HOSTINGER.md` and `docs/DEPLOYMENT-VPS.md`.

## API contract

All endpoints live under `/api/v1`, implemented by a Node catch-all delegating to `lib/api.ts`. The foundation request/response contract is in `docs/architecture/openapi.yaml` and `lib/BACKEND_CONTRACT.md`; growth, public quote/invoice and integration routes are summarised below. The route allowlist in `lib/api.ts` is the executable authority.

- `GET /health`: `{status:"ok",database:"ready",phase:1}`; verifies configuration, restricted role and schema. No session required, but ingress trust and bans still apply. Docker supplies a private proxy token and loopback client-IP header. Generic database error 503; proxy/ban denial 403. Not an MFA/backup/provider test.
- `GET /auth/status`: `{initialized:boolean}`. `POST /auth/bootstrap`: `{token,name,email,password}` -> `{challengeId,secret,uri}` for enrollment only; no session. `POST /auth/bootstrap/confirm`: `{challengeId,code}` -> MFA-issued administrator session.
- `POST /auth/login`: `{email,password}` -> `{challengeId}`, no session. `POST /auth/mfa`: `{challengeId,code}` verifies current unreplayed six-digit TOTP. Both confirmation endpoints return `{user:{id,tenantId,name,email,role},csrfToken}` and set `kdt_session`.
- `GET /auth/session`: active `{user,csrfToken}`. `POST /auth/logout`: session + exact Origin + X-KDT-CSRF, revokes and clears cookie -> `{ok:true}`.
- `GET public/quote?token=...`, `GET public/quote/pdf?token=...`, `POST public/quote/accept`, `GET public/invoice?token=...`, `GET public/invoice/pdf?token=...`, `POST public/invoice/pay`: public token routes. Tokens are 43-character base64url values; the database receives only a SHA-256 hash. Quote responses include line items, totals, status and brand. Invoice responses include number, status, currency, line items, subtotal/tax/total, due date, notes, business and customer display name, and provider availability, but never the customer email. Invoice PDF and payment are available only while the invoice is `issued` or `paid`; a paid invoice remains readable. `POST public/invoice/pay` accepts a provider and returns a hosted checkout URL. A second payment on a paid invoice is recorded as `duplicate` and audited; an in-flight payment is rejected with 409 for 30 minutes.
- `GET /workspace`: tenant-scoped `{appointments,customers,services,invoices,audit,bans,sessions,brand,providers,releases}`. Admin/security receive privileged lists; members receive empty audit/bans/sessions arrays. Business arrays/bans/sessions max 500, audit preview 100, releases 100. Amounts are display major-unit conversions, not ledger guarantees; staff/category/revenue placeholders are not operational analytics.
- `GET /audit`: search/action/outcome/from/to -> `{events,limit:1000}` for admin/security. Search includes source IP and event ID as well as actor/action/resource/correlation. `POST /audit/export`: same query filters -> formula-escaped CSV max 10,000, then appends audit.export. Browser uses POST so Origin is naturally carried; compatible GET requires the same exact Origin and X-KDT-CSRF. Denied exports append nothing. No pagination cursor or full archival export yet. `GET /audit/verify`: `{valid,checked,brokenAt,reason}`.
- `POST /security/bans`: admin/security, `{cidr,reason,durationHours}` -> `{ban}`/201. Duration positive <=8760 hours or null/permanent; UI temporary choices 1–720 hours plus permanent. IPv4-mapped CIDRs /96–/128 normalize to IPv4 prefix minus 96; broader ambiguous mapped prefixes reject. `DELETE /security/bans/{id}` releases without deletion. `DELETE /security/sessions/{id}` revokes tenant session. Both return `{ok:true}` or 404.
- `PATCH /brand`: admin, `{name,primary,secondary,accent}`; uppercase validated hex plus WCAG-luminance-derived pure black/white foregrounds -> `{brand}`. Frontend and backend use the same contrast routine.
- `GET /releases`: `{releases:[{id,version,description,commitSha,publishedAt}]}`. Writes are the restricted-role operator CLI, not a public endpoint.

Authenticated mutations and audited export require Origin equal to configured APP_ORIGIN plus the session X-KDT-CSRF token. Initial auth POSTs require Origin before any session exists. JSON content-type/strict schemas/16 KiB limit apply to JSON bodies. Errors are `{error:string,correlationId:string}` with X-Correlation-ID. Responses are no-store. No bearer JWT/API-key scheme is implemented. Cookies HttpOnly: production Secure/Strict; explicit HTTPS Preview Secure/None; nonproduction HTTP loopback local Lax/non-Secure. Browser third-party-cookie restrictions can still affect embedded Preview.

## Security and storage

MFA challenges expire after 5 minutes, allow 5 confirmation attempts and bind origin/IP. Sessions expire after 8 hours and only SHA256 bearer hashes are stored. Argon2id passwords require 12–128 characters for bootstrap. PostgreSQL transactions set tenant context. Runtime `aegis_app` has no ownership, superuser or bypass-RLS privileges; narrow fixed-search-path definer functions allow pre-auth discovery/ingress. Admin MIGRATION_DATABASE_URL uses advisory-lock/checksum migrations; APP_DATABASE_PASSWORD maintains the separate restricted role. Script entrypoints explicitly load `.env.local` then `.env` without overriding process values.

Production has independent 64-hex encryption/audit keys, random bootstrap token and authenticated proxy secret. Caddy overwrites X-Aegis-Proxy-Token/X-Aegis-Client-IP; direct app access stays private. Arbitrary X-Forwarded-For is never accepted as authentication. Nonproduction without a trusted edge records unknown 0.0.0.0 (explicit loopback mode 127.0.0.1), not a real-client assertion. Broad bans can affect the probe loopback; document self-lockout/recovery before operation.

Audit writes serialize per tenant and use HMAC-SHA256 chain plus a DB-resident head. App cannot update/delete/truncate events. This is tamper-evident, not immutable: admin/coordinated database+head rollback or combined database+key compromise requires an independent external anchor. No SIEM/checkpoint worker exists. Request logs use static route labels, status/duration and correlation; no credentials, query strings or bodies. Nonce-based script CSP intentionally permits inline styles for dynamic branding. HTML renders dynamically to ensure per-request script nonces; optimized production build succeeds. Development uses webpack after an observed Turbopack FastRefresh loop.

## Delivery and continuity

Docker supplies non-root standalone app, separate non-root migration tools, private PostgreSQL with persistent volumes, read-only app roots/tmpfs, dropped capabilities and Caddy TLS. Installer chooses Docker/prepared VPS/bare metal, generates protected mode 600 random configuration, rejects no-method non-TTY calls safely, refuses overwrite/symlinks, and does not download remote scripts, run unattended sudo or alter firewall policy. Rootless daemon is an operator choice. Bare metal prepares ABI-compatible artifacts and explicit systemd/reverse-proxy instructions; it does not silently provision a host.

`pnpm version:record VERSION "non-secret summary"` requires initialized admin selected by RELEASE_ADMIN_EMAIL, restricted runtime DSN and optionally RELEASE_COMMIT_SHA; release and audit writes are idempotent (recorded/existing behavior verified only in the disposable test tenant). CI never assumes a production tenant. Source exporter/version workflow archive committed files, including context/session records; not uncommitted work, secrets or databases. Advanced context/version import and automatic database-version increments on every arbitrary code change remain deferred; semantic/conventional history is the current continuity mechanism.

CI is configured for type/unit/build/dependency gates, real PostgreSQL 17 integration/migration, Chromium axe mobile/desktop, Docker scanning and CycloneDX SBOM. GitHub Actions execution is not yet verified. No Cosign signing, ADA/PCI certification, universal vulnerability elimination or zero-knowledge proof is claimed. Repository is private and publication is disabled.

## Deployment investigation — 2026-11-27 local / 2026-11-28 UTC

The reported failed version is `2d0855817e29bb94fee1886c268c0ed68467b10a`. Its supplied log shows successful Next.js startup on port 3000 followed by repeated health 503 responses. Exact-version configuration requires DATABASE_URL before readiness can reach the database; an explicitly empty-production-config reproduction fails there. Current redacted project configuration has no AegisFlow production inputs and no managed database. Production log endpoints returned owner_unavailable; historical values were not inspected and no later version was substituted.

App-image publication does not run the independent Compose PostgreSQL/migration/Caddy stack or import protected development configuration. Missing production inputs plus the app-only/full-stack mismatch require an owner-selected deployment target. The owner is choosing complete self-host deployment, isolated demo-only publication or independently provisioned external PostgreSQL/authenticated ingress. No credentials are copied from development. Diagnostic improvements passed strict TypeScript and 50/50 security tests. Typed configuration errors and static api_failure stage/code/correlation metadata contain no values, raw stacks/messages or request content. Improvements remain fail-closed and do not enable runtime services or bypass MFA/RLS/proxy checks. Automatic publishing was found enabled and was paused successfully during this repair to prevent saving source from repeatedly deploying an incomplete runtime. See `docs/architecture/DEPLOYMENT_FAILURE_2d08558.md` and the new session record for current evidence.

## Validation evidence

Portal v1.3 validation: strict TypeScript is clean, 88 unit tests pass, and migrations 001–006 apply from an empty PostgreSQL 17 database. The legacy and growth integration suites pass, covering mandatory MFA, replay/expiry/attempts, role gates, two-tenant RLS, forbidden audit mutations, tamper/tail detection, IPv4/IPv6/mapped bans, revocation/rate limits, source-IP/event-ID search, catalog/media, staff lifecycle, encrypted email transports, webhooks, API clients, the bearer-authenticated customers endpoint, three-part customer/staff names, quote PDF, quote email, invoice creation, public invoice read/PDF, invoice email, payment completion and duplicate-payment blocking. The production build passes and includes `/invoice/[token]`. The Chromium accessibility suite reports 86 passed and 1 skipped across public routes, mocked quote and invoice views at 320/768/1440 px and all admin views at 320/1440 px, with no axe violations or horizontal overflow. PDF validation produced a valid three-page A4 document with correct text extraction and a zero balance on a paid invoice. `pnpm audit --prod` reports no known production vulnerabilities. The earlier 38-test/five-check foundation evidence is historical.

Real browser lifecycle passed locally (one test, 37.5 seconds). The test is explicitly guarded by AEGIS_BROWSER_TEST and `*_browser_test`, against a separate empty DB. It exercises actual enrollment, password-only denial, cookie session, CSRF, audit/export/branding/ban actions, logout and MFA login. Enrollment screenshots/traces/video are disabled; seeds/OTPs/cookies are not logged. Final reviewed production compilation passed. Normal Preview restored to `pnpm dev`; health/auth-status/route manifest return 200, real DB uninitialized/unseeded. Docker/Compose runtime, production TLS/cookies, native systemd deployment, restore drill, manual accessibility and penetration testing are unperformed.

## Future order preference

When a real order flow is implemented, configured Phase 1 webhook payload must contain `customer_id`, `order_id`, `sku_id`, `phase="Phase I"`, `packet`, `tier`. This is a retained requirement, not a submitted order/webhook. Do not invent packet/tier or claim delivery.
