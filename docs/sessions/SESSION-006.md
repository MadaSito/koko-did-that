# Session 006 — Customer growth, commerce, payments and backup

**Date:** 12 December 2026
**Deliverable:** KOKO DID THAT client portal v1.1.0
**Branch:** `feat/portal-growth`
**Status:** Released as portal v1.1.0, verified by CI and merged to `main`

---

## 1. Prompt

> add the ability to do:
>
> 1. Add the ability for customers to sign up with a visible button on the login page
> 2. Add an admin configurable informational and promotional slides on the login page
> 3. Multi-language support (English is the default, Arabic, French, Spanish, Portuguese, Hindi, Chinese, Farsi, Tagalog, Russian, Dutch, German, Polish, Italian, Turkish) with the ability to add in additional languages in the future and there should be an easy button to change the language at the top
> 4. Add a comprehensive backup capabilities to backup the configuration, customer data, with the ability to import and
> 5. Add the ability to do quotes for service with the ability to email them
> 6. add the ability to do a deposit payment for booking an appointment with the ability to enforce a deposit for services or to not this should be configurable in the admin panel.
> 7. Add the ability to have custom booking timeframes along with standards like (10 mins, 15 mins, 30 mins, 60 mins, 90 mins, 120 mins, 180 mins) configurable in the admin panel.
> 8. add the ability to show availability to the public but not show the information. add a the ability to set available time ranges and also available time slots.
> 9. add support for Stripe Payment and Ziina payments all configurable in the admin panel
> 10. add a PDF receipt after payments are made with the ability to email the receipt
> 11. Create an email template center for the customer portal.
> 12. add an updates and announcements section on the dashboard of the portal
> 13. Add support for Email notifications that can be sent via SMTP or Microsoft Graph API with the ability to setup and select a primary and a secondary.

Follow-ups, verbatim:

> also add the ability for a custom order and checkout workflow.

> it should have a full checkout and cart capabilities and also have admin configurable discount codes to set the cart at a specific price, set a percentage off, or create a $0 charge cart. and the discounts can have expirations and avilable ranges.

> make sure to remain 100% responsive for any device for the portal.

The standing project rules also applied: self-hosted; no Manus dependency or OAuth; local authentication with MFA until Entra ID, Google and OIDC are configured; advanced structured logging and an audit centre with secure SIEM/syslog export; modern SDLC; OWASP Top 10 mitigation; zero-trust design; professional presentation; ADA compliance; regular GitHub version control; an application-context folder; and a prompt/response/result session log.

---

## 2. Interpretation

1. **The portal becomes a customer product, not only a staff workspace.** Signup, sign-in, account history, booking and checkout are public journeys and must work without a staff session.
2. **"Show availability but not the information" means slots without exposure.** The public sees bookable times and whether a service is available, but never the underlying windows, exceptions, staff calendars, customer names or appointment contents.
3. **Admin configurability is part of the feature, not a follow-up.** Login slides, intervals, deposits, payment credentials, email transports, templates, announcements, discounts and locales all need an operator screen with validation, audit and safe secret handling.
4. **Commerce must be server-authoritative.** A cart that trusts browser prices, totals or discount decisions is a security defect. Every line, tax amount and discount is recomputed on the server before an order or payment is created.
5. **A discount can legitimately produce a zero-value cart.** The checkout must complete without contacting a payment provider, issue a receipt and record the order, while still enforcing usage limits and expiry.
6. **Backup is a security feature.** The archive contains customer data and configuration, so it is encrypted with a passphrase-derived key, authenticated, checksummed and validated with a dry run before import.
7. **Email is infrastructure with a failover path.** SMTP and Microsoft Graph are both first-class transports; the operator selects a primary and secondary, and delivery is logged without storing message bodies or credentials.
8. **"100% responsive" is a test gate.** Every new public route is checked at 320 px upward, and dense admin screens must not introduce page-level horizontal scroll.
9. **"100% ADA compliant" cannot be self-certified.** The release targets WCAG 2.2 AA, runs axe at three widths on the new routes, fixes every automated finding and states the manual-audit boundary honestly.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Customer accounts | Added `customer_accounts`, `customer_sessions` and `customer_tokens`; signup with terms acceptance and email verification; sign-in, sign-out, forgot/reset password, account dashboard and a visible sign-up button on every staff and customer sign-in surface |
| Login slides | Added `login_slides` with eyebrow, title, body, image, CTA, sort order, active flag and start/end window; rendered beside the public sign-in form and managed from the Experience screen |
| Localization | Added fifteen complete locales with English default, Arabic and Farsi RTL, a cookie-persisted header switcher and an admin locale registry that supports adding languages without a code change |
| Booking | Added booking settings, availability windows, exceptions and generated slots; public `/book` with timezone conversion, lead time, horizon, capacity and optional per-service deposits |
| Quotes | Added `quotes` and `quote_items`; admin quote builder, secure email delivery, tokenized customer review, acceptance/decline and status transitions |
| Cart and checkout | Added catalog items, carts, orders, order items, order status events and checkout settings; server-authoritative pricing, tax, quantity limits and customer order history |
| Discounts | Added fixed-price, percentage-off and zero-value codes with expiry, availability window, usage limit and active flag; zero-value checkout completes without a provider call |
| Payments | Added encrypted Stripe and Ziina settings, hosted checkout, signed webhook verification, replay rejection, idempotent completion and `/payment/return` status handling |
| Receipts | Added a dependency-free PDF generator, tokenized receipt page, email delivery and a receipt record tied to each paid order |
| Email | Added SMTP and Microsoft Graph transports, encrypted settings, primary/secondary failover, per-event templates, variable substitution, delivery log, test send and resend |
| Announcements | Added audience-aware announcements with active flag and date window, shown on the customer dashboard and managed in the workspace |
| Backup and restore | Added passphrase-protected AES-256-GCM archives with SHA-256 manifest, schema version, dry-run validation, selective import and audit records |
| Admin workspace | Added Quotes, Orders, Booking, Commerce, Communications, Experience, Announcements and Backups screens with responsive tables, dialogs and forms |
| Public shell | Rebuilt the mobile header, moved the language switcher outside the scrollable navigation, corrected the light-background wordmark and eliminated horizontal overflow at 320/390/768/1024/1440 |
| Database | Added migration 004 with composite tenant keys, appointment uniqueness, `availability_exceptions.created_at` and all growth tables; validated on PostgreSQL 16 and 17 |
| Tests | Added 22 growth unit tests (72 total), a PostgreSQL growth integration suite and axe/reflow coverage for nine public routes and eight admin screens |
| Documentation | Updated the changelog, application context, portal README, `.env.example` guidance and this session record |

---

## 4. Decisions

| Decision | Why |
| --- | --- |
| Separate customer and staff session namespaces | Prevents privilege confusion, allows independent expiry and CSRF headers, and keeps customer journeys out of the staff auth flow |
| Server recomputes every cart total | The browser is untrusted; fixed-price, percentage and zero-value discounts must not be forgeable |
| Zero-value orders skip the payment provider | A legitimate 100% discount should complete immediately, issue a receipt and leave an auditable order |
| Public availability returns slots only | Satisfies "show availability but not the information" without exposing windows, exceptions, staff or customer data |
| Payment and email credentials live in encrypted settings | Operators can rotate providers from the admin panel without redeploying; secrets never reach the browser |
| Backup archives are passphrase-protected and dry-run validated | Customer data at rest needs confidentiality and integrity; import must fail before writing partial rows |
| Fifteen locales ship complete, not machine-translated placeholders | A half-translated public portal is worse than English-only; coverage is enforced by tests |
| Admin tables are focusable scroll regions | Dense tables must remain keyboard-accessible at 320 px, not merely visually scrollable |
| Collector-based SIEM forwarding remains the boundary | The portal exports audited CSV/JSON and structured stdout; it does not bundle a hosted logging vendor or claim delivery it cannot verify |

---

## 5. Issues found and fixed

| Issue | Fix |
| --- | --- |
| PostgreSQL `int8` counts arrived as strings, so API monetary and count fields were inconsistent | Installed a global `int8` parser returning `Number` in `lib/db.ts`; updated legacy integration assertions |
| Backup import rejected every exported settings object | Validation now accepts an object for settings tables while still rejecting unknown tables and malformed rows |
| Migration 004 lacked composite unique keys, breaking tenant-scoped upserts | Added `UNIQUE(tenant_id,id)` to quotes, orders and catalog items, a composite key to appointments and `created_at` to availability exceptions |
| Public mobile header overflowed at 320 px and the logo was invisible on the light header | Moved the language switcher outside the scrollable nav and switched to the light-background wordmark |
| Admin checkbox rules leaked a 44 px minimum height and misaligned controls | Scoped target sizing to actual controls and corrected tab, panel and table spacing |
| Orders screen auto-opened the first order modal, hiding the page heading | Initialized selection to `null`; the operator opens an order deliberately |
| Scrollable admin tables were not keyboard reachable | Added `tabIndex={0}` to all 22 table wrappers; axe `scrollable-region-focusable` cleared |
| Staff sign-in had no path to customer signup and staff recovery pointed at the customer route | Added the customer sign-in link and corrected staff forgot-password routing |
| Growth integration reached backup dry-run before settings validation was fixed | Reran against a fresh PostgreSQL 17 database; the full growth suite passed |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `pnpm check` | Passed |
| `pnpm test` | **72/72 passed** |
| `pnpm build` | Passed; production output includes every public, account, quote, receipt, payment and workspace route |
| `pnpm test:integration` (legacy) | Passed against PostgreSQL 17 |
| Growth integration | Passed: booking, signup/login, quote send/accept, discounts, orders, announcements, encrypted settings and backup dry-run |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm test:a11y` | **72 passed, 1 skipped** in 4.7 minutes |
| `pnpm audit --prod` | **No known vulnerabilities** after upgrading Nodemailer 7.0.10 to 10.6.6 and removing the redundant `@types/nodemailer` |
| Responsive audit | No horizontal overflow at 320/390/768/1024/1440 on public routes; admin growth screens checked at 390/1440 |
| Database | Migrations applied cleanly on PostgreSQL 16 and 17; RLS, audit chain and tenant isolation exercised by integration tests |
| Demo | `/demo` and every growth view work without a database; `/workspace` requires a real session |

Docker, live Stripe/Ziina charges, real SMTP/Graph delivery, a production PostgreSQL backup/restore drill and a manual screen-reader audit were not available in the sandbox and are not claimed as verified.

---

## 7. Open items

1. **Merchant accounts.** Supply Stripe and Ziina credentials, register webhook endpoints, run a low-value live charge and refund, and confirm receipt delivery.
2. **Email domain.** Verify the sending domain for SMTP or Microsoft Graph, configure SPF/DKIM/DMARC, and send a real test to each primary and secondary transport.
3. **Backup drill.** Run an encrypted export, restore into a staging database and compare row counts and key records; store the passphrase separately from the archive.
4. **Federated identity.** Entra ID, Google and OIDC remain configuration-required; register redirect URIs and validate issuer/claim handling before enabling.
5. **Manual accessibility audit.** Complete keyboard, NVDA/VoiceOver, 200% zoom and cognitive walkthroughs on the new public and admin routes.
6. **Native syslog forwarder.** The current boundary is audited export plus collector-based stdout forwarding; an application-native TLS delivery worker with retries remains a future enhancement.
7. **Production deployment.** Host, DNS, TLS, PostgreSQL backup schedule and penetration test remain pending until the client resumes hosting work.

---

## 8. Notes for the next session

- `portal/db/migrations/004_growth_features.sql` is the growth schema. New tables must carry `tenant_id`, composite keys and RLS policies consistent with the existing pattern.
- `portal/lib/commerce.ts` is the only place that may calculate cart totals. Never accept a client-supplied price, tax or discount amount.
- `portal/lib/payments.ts` verifies webhook signatures before parsing state changes. Preserve replay rejection and idempotent completion when adding providers.
- `portal/lib/backup.ts` validates the manifest and every row before writing. Keep dry-run as the default path for imports.
- Payment and email credentials are encrypted settings, not environment variables. Do not log or return them; admin responses expose only configured state.
- Customer CSRF uses `X-KDT-customer-csrf`; staff CSRF uses `X-KDT-CSRF`. Do not merge the two.
- Public routes are translated through `lib/i18n.ts`; adding a locale must update the registry, tests and the language switcher.
- The accessibility suite now covers the growth routes. Run it with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm test:a11y` in this sandbox.
- Do not deploy to a permanent host until the client explicitly resumes hosting work.

---

## 9. Commits

| Commit | Contents |
| --- | --- |
| `66cd4cf` | `feat(portal): add customer growth, commerce, payments and backup` — schema, public journeys, admin screens, payments, email, receipts and backup |
| `48a46b3` | `test(portal): cover growth journeys, backups and accessibility` — unit, PostgreSQL integration and Playwright/axe coverage |
| `bd8b47f` | `docs: record the portal 1.1 growth release` — changelog, application context, READMEs, backup runbook and this record |

The branch was fast-forwarded to `main` and pushed to [github.com/MadaSito/koko-did-that](https://github.com/MadaSito/koko-did-that). Portal CI run [48960815566](https://github.com/MadaSito/koko-did-that/actions/runs/48960815566) passed on `feat/portal-growth` with both jobs green. The post-merge `main` runs are recorded in GitHub Actions.
