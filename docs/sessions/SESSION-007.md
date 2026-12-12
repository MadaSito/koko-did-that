# Session 007 — Catalog, storage, identity and integrations (portal v1.2)

| | |
| --- | --- |
| **Date** | 2026-12-12 |
| **Participants** | Client (IT MadaSito), Manus |
| **Deliverable** | KOKO DID THAT portal v1.2 |
| **Status** | Implemented, tested and documented; production hosting remains paused |
| **Previous session** | [006](SESSION-006.md) — portal v1.1 customer growth |

---

## 1. Prompt

The client wrote:

> 1. in the live version of the site will it be possible to edit the catalog? also does it have it hvae trhe ability to have categories to separate services and create new categories and products part of that category. If not add these features and each category and product should have the abillty to upload a picture to go along with the product and a product or category description.
> 2. Add support for cloud storage (Amazon S3, Wasabi S3, Microsoft SharePoint, Micxrosoft Onedrive, Google Drive, Backblaze storage, Microsoft Azure Blob storage) that is configurable in the admin panel.
> 3. add configurable external storage for backups and configurable retention policies and automated backups schedules
> 4. Their should be a full user lifecycle management capabilities in the admin panel with the ability to configure the OpenID Connect, Saml, SSO, Microsoft Entra ID with the ability to  switch a user from local account to SSO or other type. There should also be the abillty to create user accounts locally, generate and manually set passwords, send password reset email links
> 5. There should be settings to configure the email server settings for primary and/or secondary settings for either SMTP and or Microsoft Graph API
> 6. There should be robust and advance secure inbound and outbound webhooks and api integrations

Additional requirements received in the same working session:

> 1. backup data restore should be portable and not tied to the systems dns name in case i need to restore to anoter system with a different name..
> 2. when you are done give me a report of what features are  ready and available and what features still need to be built and whether

The standing project rules remained in force: self-hosted, no Manus dependency, no Manus OAuth, local MFA default with Entra ID/OpenID Connect/Google included, advanced logging and audit, OWASP hardening, zero trust, responsive and ADA-compliant, GitHub version control, application context and session logs in the repository. Hosting remained paused: “stop i have other features to add before we go live”.

---

## 2. Interpretation

The request was treated as one release rather than six unrelated additions. The catalog is the public shop's source of truth; storage and backups share one encrypted connection registry; identity, email and integrations share the same admin action dispatcher and audit chain. The release therefore had to keep four invariants:

1. **Tenant isolation.** Every new table carries `tenant_id`, row-level security and a tenant-scoped grant.
2. **Secrets never leave the server.** Storage, identity, email and webhook secrets are encrypted with purpose-bound AES-256-GCM associated data and returned only as configured/not-configured state.
3. **Live publishing.** Saving a category or catalog item must change `/order` immediately, without a separate publish step.
4. **Portability.** A backup restored on another host must not fail merely because the DNS name or tenant UUID changed.

SAML was treated differently from OIDC. Storing SAML metadata without verifying assertions would create a false sense of security, so the release ships validated configuration and staged rollout, and explicitly reports the live ACS endpoint as not built.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Schema | Migration `005_catalog_storage_identity_integrations.sql`: categories, media assets, storage connections, backup settings/runs, user auth-source columns, identity providers, staff tokens, federation states, email transports, webhook endpoints/deliveries, API clients/requests, lookup functions and RLS. |
| Catalog | `components/workspace/Catalog.tsx`: category and item cards, create/edit/delete, image upload, search and category filter. Public `/order` groups products by category and shows images. |
| Storage | `lib/storage.ts`: SigV4 S3/Wasabi/B2, Azure SharedKey/SAS, Graph SharePoint/OneDrive and Google Drive service account. Test, upload, delete and encrypted configuration. |
| Backups | `lib/backup-schedule.ts`, `lib/scheduler.ts`, `lib/admin-extra.ts`: schedules, retention pruning, advisory lock, external upload, run history and `backup.completed` webhooks. |
| Portability | `lib/backup.ts`: removed tenant/DNS equality rejection, maps source tenant to destination, restores categories and media, reports workspace-name mapping. |
| Users | `lib/admin-extra.ts`: create, update, password set, generated password, invite/reset link, switch auth source, revoke sessions, delete, last-admin guard. |
| Federation | `lib/federation.ts`: Entra/Google/OIDC authorization code, PKCE, state, nonce, JWKS RS256, issuer/audience checks, domain-gated provisioning, encrypted secrets. |
| Email | `lib/email.ts`: primary/secondary `email_transports`, SMTP and Graph, failover, test sends, legacy fallback. |
| Webhooks | `lib/webhooks.ts`: HTTPS-only SSRF defence, DNS checks, HMAC signature, retries with backoff, delivery log, rotation and test delivery. |
| Inbound API | `lib/integration-api.ts`: hashed bearer keys, scopes, expiry, rate limits, request log, catalog/orders/customers endpoints and order-status updates. |
| Navigation | New workspace views for Catalog, Users & identity, Storage & backups and Integrations; Transports tab in Communications; staff SSO buttons and `/workspace/reset-password`. |
| Styling | New catalog, provider, credential and event styles with 320 px/380 px/640 px/900 px rules and WCAG-AA contrast corrections. |
| Tests | 10 new unit tests (82 total), extended growth integration for categories/media, user lifecycle, transports, webhooks and API clients. |
| Documentation | Portal 1.2 changelog, README capability table, app context, backup/restore portability, `.env.example`, this log. |

---

## 4. Decisions

- **Local media first.** Catalog images are stored in PostgreSQL and served through a tenant-scoped route. Cloud storage is used for backups and new uploads when configured, so the shop does not break before a provider is connected.
- **Secrets excluded from portable archives.** Provider credentials are bound to the source `AEGIS_ENCRYPTION_KEY`. Re-encrypting them silently under a destination key would weaken the boundary; they must be re-entered or rotated after a host migration.
- **SAML staged, not faked.** A live SAML ACS requires XML signature verification, replay protection and metadata lifecycle work. Shipping a permissive parser would be worse than reporting the gap.
- **Webhook SSRF checks at send time.** A URL that resolved publicly at save time can later resolve privately (DNS rebinding). Delivery re-resolves and rejects private/reserved answers.
- **Backup completion is observable.** Manual and scheduled backups emit `backup.completed`, so external monitoring can alert on missed schedules.
- **No new environment variables for business settings.** Catalog, storage, users, providers, transports, webhooks and API keys live in the admin workspace and encrypted database columns.

---

## 5. Issues found and fixed

| Issue | Resolution |
| --- | --- |
| Migration 005 failed on a fresh database because `CREATE OR REPLACE FUNCTION aegis.auth_user` cannot change an OUT-parameter row type | Added `DROP FUNCTION IF EXISTS aegis.auth_user(text)` before the new definition; re-ran all migrations from an empty database. |
| Staff invite/reset links pointed at the customer reset page and customer API | Added `/workspace/reset-password` and `StaffResetPassword`, and changed generated links. |
| Duplicate `Store` icon import broke TypeScript | Removed the duplicate and kept one catalog icon. |
| Legacy Growth catalog form created items without the new required fields | Added category, slug, image and SKU defaults. |
| New admin views were unreachable | Extended the `View` union, sidebar groups and workspace router. |
| Email transports panel was first inserted into Booking by a broad string replacement | Removed the misplaced line and inserted it after the Communications delivery form. |
| Accessibility suite failed on catalog, storage and integrations | Darkened small muted text from `#8a7f70` to `#6b6154`; all three views then passed at 320 px. |
| Changelog claimed backup webhooks before they existed | Added `emitEvent` to manual and scheduled backup completion paths. |
| Generated staff passwords could be used without completing the reset flow | `must_change_password` now blocks password login until the one-time reset link is used; integration asserts the blocked login and successful reset. |
| Deleting a user failed when challenges or staff tokens referenced the account | Delete dependent challenges and tokens first inside the same transaction; integration covers user creation, password set, reset and deletion. |
| Failed SSO callbacks returned raw JSON instead of returning to the login screen | Federation errors now redirect to `/login` with a safe message; `AuthFlow` displays it and removes the query string. |
| Catalog images lived only in PostgreSQL, so a configured cloud provider was bypassed | New uploads are mirrored to the default storage connection with a tenant-scoped key and fall back to the database asset when no provider is configured. |
| Catalog header squeezed its description and clipped “New item” at 320 px | Added a catalog-specific wrapping header rule; verified no horizontal overflow at 320 px and retained the desktop layout. |
| The `customers:read` API scope had no endpoint | Added `GET /api/v1/integrations/customers`, allowlisted the route and covered it in the integration suite. |
| Every inbound API request returned 429 because the rate-limit key was not a 64-character hash and the requested 120/min exceeded the hardened function cap | Hashed the client key with SHA-256 and aligned the limit to 100 requests per minute; the integration suite now makes a successful bearer-authenticated request. |
| Failed webhook deliveries could only be retried by the background scheduler | Added a tenant-scoped manual resend action that creates a new delivery record, preserves the original attempt history, re-checks SSRF at send time and audits the resend; the delivery dashboard now shows a success rate and a Resend control on failed rows. |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `pnpm exec tsc --noEmit` | Passed |
| `pnpm test` | 82 tests passed (72 existing + 10 new) |
| Fresh database migration 001–005 | Passed on PostgreSQL 17 |
| Legacy integration suite | Passed: MFA bootstrap/login, replay/TTL/attempt limits, CSRF, role gates, RLS, append-only audit, bans, revocation, rate limits |
| Growth integration suite | Passed, including categories/media, user lifecycle, encrypted SMTP, webhook rotation, API clients, the customers endpoint and the resend guard |
| `pnpm build` | Passed after the final lifecycle, SSO, image and responsive fixes; `/workspace/reset-password` present in the route manifest |
| Accessibility | 80 passed, 1 skipped; public routes and all admin views, including Catalog, Storage, Users and Integrations, at 320 px and 1440 px |
| Visual responsiveness | Desktop and 320 px catalog screenshots reviewed; `scrollWidth` equals the viewport at 320 px |
| `pnpm audit --prod` | No known production vulnerabilities (run before release) |

---

## 7. Open items

1. **Live SAML ACS** — implement metadata exchange, signed assertion validation, replay cache and logout.
2. **Provider verification** — test S3/Wasabi/B2/Azure/SharePoint/OneDrive/Drive and SMTP/Graph with the client's real credentials and egress.
3. **SIEM collector** — choose Vector, Fluent Bit or rsyslog and ship structured JSON logs plus audit exports over TLS.
4. **Production deployment** — host, domain, DNS and TLS remain intentionally paused.
5. **Manual accessibility audit** — automated axe coverage is not a substitute for screen-reader and keyboard testing with real users.
6. **Backup credentials after migration** — document and rehearse re-entering storage/identity/email/webhook credentials on the destination.
