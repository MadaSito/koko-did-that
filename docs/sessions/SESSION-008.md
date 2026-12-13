# Session 008 — Branded quote PDFs, payable invoices and three-part names (portal v1.3)

| | |
| --- | --- |
| **Date** | 2026-12-13 |
| **Participants** | Client (IT MadaSito), Manus |
| **Deliverable** | KOKO DID THAT portal v1.3 |
| **Status** | Implemented, tested and documented; production hosting remains paused |
| **Previous session** | [007](SESSION-007.md) — catalog, storage, identity and integrations |

---

## 1. Prompt

The client wrote:

> 1. on the quote it should be able to become a PDF with the company branding and able to email  the quote and make it payable invoice
> 2. There should be a firstname and lastname and preferred name on the regiration and in the portal for accounts

The standing project rules remained in force: self-hosted, no Manus runtime dependency or OAuth, local authentication with mandatory MFA as the default while Entra ID, OpenID Connect and Google remain available, advanced logging and audit, OWASP Top 10 hardening, zero trust, responsive ADA-compliant interfaces, GitHub version control, application context and session logs in the repository. Hosting remained paused at the client's earlier instruction: “stop i have other features to add before we go live”. The two restored demo services were kept live for review.

---

## 2. Interpretation

The request was treated as a quote-to-cash release, not two isolated form changes. A quote must become a customer-facing document, travel by email with that document attached, and convert into an invoice the customer can actually pay without a staff member copying amounts by hand. That chain created five requirements:

1. **One source of truth for amounts.** The invoice must copy quote lines, subtotal, tax, currency and notes on the server. The browser must never submit totals.
2. **A document the client can keep.** The PDF must carry the KOKO brand, the document number, dates, line items, totals, notes and page numbers, and must be downloadable even after a quote is accepted or an invoice is paid.
3. **A payment link that is safe in an email.** The public link must be unguessable, scoped to one document, read-only for contact data, and unable to expose other tenants' records.
4. **Payment idempotency.** A customer who refreshes the return page, opens two tabs or pays twice must not produce a second completed payment or a second paid invoice.
5. **Names that behave like names.** First, last and preferred name are separate fields. Preferred name is used for greetings and document recipients when supplied; legal or full name remains available for staff records. Existing single-name accounts must keep working after migration.

The PDF implementation was kept inside the application rather than calling a hosted document service. A hosted PDF API would add an external processor, a data-transfer boundary and a runtime dependency that conflicts with the self-hosted requirement.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Schema | Migration `006_quote_invoices_and_names.sql`: `first_name`, `last_name`, `preferred_name` on `aegis.users` and `aegis.customer_accounts`; invoice-to-quote link, subtotal, tax, notes, public token hash and encrypted token, issued/sent/paid/updated timestamps and creator; `aegis.invoice_items`; `payments.invoice_id`; `duplicate` payment status; constraints, indexes, RLS and grants; `aegis.invoice_scope(token_hash)`; `invoice_sent` template for existing tenants. |
| Names | `lib/names.ts` normalizes and formats three-part names. `lib/auth.ts`, `lib/customer.ts` and `lib/admin-extra.ts` accept and store the fields for bootstrap, staff accounts, customer signup and customer profile updates. |
| PDF engine | `lib/documents.ts` builds branded, multi-page A4 PDFs with no runtime dependency: brand header, document metadata, paginated line items, subtotal, tax, total, deposit and balance, notes, payment link text, page numbers and WinAnsi-safe text. Paid invoices show “Paid in full” and a zero balance. |
| Document data | `lib/document-service.ts` loads tenant-scoped quote and invoice records, resolves public tokens and assembles the document model used by PDF, email and public views. |
| Quote actions | `lib/growth.ts`: `quote.pdf` downloads the branded quote; `quote.send` rotates a public token, marks the quote sent, emails the PDF through the configured transport and records `quote.sent`; `quote.invoice` creates exactly one invoice from a sent or accepted quote with a configurable due date. |
| Invoice actions | `invoice.pdf`, `invoice.send` and `invoice.link` provide download, email with PDF and secure payment-link retrieval. Paid invoices cannot be resent. Invoice creation, email and PDF generation are audited. |
| Public invoice | `lib/public.ts`, `lib/api.ts` and `app/invoice/[token]/page.tsx`: public read, PDF and payment endpoints, a noindex invoice page and Stripe/Ziina checkout creation. Public payloads omit customer email. |
| Payments | `lib/payments.ts` links payments to invoices, can create a payment inside an existing transaction, blocks a second payment on a paid invoice, marks a duplicate attempt `duplicate`, audits `payment.duplicate_blocked` and returns a duplicate result. Public invoice payment uses a per-invoice advisory lock and a 30-minute pending guard. |
| Email | `lib/email.ts` adds the branded `invoice_sent` template and seeds missing templates on demand. `quote.send` and `invoice.send` attach the generated PDF and use the existing primary/secondary SMTP or Microsoft Graph failover. |
| Webhooks | `invoice.sent` and `invoice.paid` are allowed outbound events. |
| Customer UI | `components/public/Signup.tsx` and `components/public/Account.tsx` collect first, last and preferred name and greet the customer by preferred name. `components/public/InvoiceView.tsx` provides the public invoice, payment and PDF experience. `QuoteView.tsx` keeps PDF and print available after acceptance or expiry. |
| Staff UI | `components/workspace/AdminExtra.tsx` adds the three name fields to staff creation and editing. `components/workspace/Growth.tsx` adds quote PDF, quote email, create-invoice, invoice PDF, invoice email and payment-link actions with invoice status display, and copies the secure link when email delivery is not configured. `components/auth/AuthFlow.tsx` adds the fields to first-administrator setup. |
| Localization | `lib/i18n.ts` adds first-name, last-name and preferred-name labels in all fifteen locales. |
| Accessibility | Quote and invoice tables are keyboard-focusable scroll regions at narrow widths; the public invoice page was added to the axe suite at 320, 768 and 1440 px. |
| Tests | `tests/platform-v12.test.ts` adds name and PDF tests (88 unit tests total). `tests/growth.integration.ts` covers three-part customer and staff names, quote PDF, quote email, invoice creation, public invoice access, invoice email, payment completion and duplicate-payment blocking. |
| Documentation | Portal 1.3 changelog, README, application context, portal app context and this session log. |

---

## 4. Decisions

- **Dependency-free PDF.** The document builder writes PDF objects directly. It avoids a hosted document API, a headless browser in the request path and a new supply-chain dependency. The trade-off is that the first release uses built-in Helvetica/WinAnsi fonts and cannot shape Arabic or CJK text; that is recorded as a known limit rather than hidden.
- **Invoice from a quote, never from browser totals.** The invoice copies the quote's stored lines and totals inside one transaction. A client cannot alter an amount by editing the request.
- **One invoice per quote.** A partial unique index on `(tenant_id, quote_id)` and an existing-invoice lookup make the action idempotent. Repeating it returns the existing invoice and link.
- **Invoice numbering under an advisory lock.** Quote and invoice numbers use a per-tenant PostgreSQL advisory lock before the sequence count, preventing two staff sessions from issuing the same number.
- **Two representations of the public token.** The lookup column stores only a SHA-256 hash. The invoice also keeps an AES-256-GCM encrypted copy so an authorised staff member can retrieve the existing payment link without invalidating it. Quote email deliberately rotates a fresh token on each send.
- **Public invoice data minimisation.** The public invoice response includes the customer display name but not the email address or other contact fields. The page does not need them, so they are not exposed.
- **Duplicate payments are a first-class outcome.** Rather than silently ignoring a second completion, the payment is recorded as `duplicate`, audited and reported. This preserves evidence of the attempt without double-crediting the invoice.
- **Preferred name precedence.** Display greetings and document recipient names use preferred name, then first name, then the legacy full name. Staff lists retain first and last name for identification.
- **Templates are seeded on demand.** A migration seeds `invoice_sent` for existing tenants, `defaultTemplates()` includes it for new installations, and `sendTemplateEmail` creates a missing template before sending. This prevents an empty email on an upgraded deployment.
- **Noindex public documents.** Quote, invoice and receipt routes carry `noindex` metadata. The token is the access control; search engines are not a distribution channel.
- **Tables are focusable scroll regions.** At 320 px the quote and invoice tables scroll horizontally. A `tabIndex={0}` table gives keyboard users a way to reach every column, matching the admin table pattern.

---

## 5. Issues found and fixed

| Issue | Resolution |
| --- | --- |
| `SELECT ... LEFT JOIN ... FOR UPDATE` failed on the nullable side of the join | Restricted the lock to the invoice or quote row with `FOR UPDATE OF i` in the staff and public invoice paths. |
| Existing installations had no `invoice_sent` email template | Added the template to migration 006, to `defaultTemplates()` and to on-demand seeding in `sendTemplateEmail`; the integration suite sends a real invoice email. |
| Two payment returns could complete the same invoice twice | Added a per-invoice advisory lock, a row lock and a paid-status re-check; a second completion becomes `duplicate`, is audited and does not change the invoice. |
| A payment could be started twice while the first checkout was still open | Added a 30-minute pending guard and a clear 409 response instead of creating another payment. |
| Document filenames derived from quote or invoice numbers could contain `/` or `..` | Sanitized the filename to a safe character set and added a fallback, covered by a unit test. |
| The public invoice payload included the customer email address | Removed it from the public response; only the display name and document fields remain. |
| The middle dot in branded text was not reliably representable in the WinAnsi font path | Mapped it to a hyphen alongside the other typographic substitutions and verified text extraction. |
| The quote and invoice tables were scrollable at 320 px but not keyboard reachable | Made both tables focusable scroll regions; axe `scrollable-region-focusable` now passes at 320 px. |
| Quote PDF, email and invoice actions had no visible staff controls | Added the actions to the Growth quote cards with confirmation, error and success states. |
| Invoice payment returns needed to preserve the invoice context | Extended the payment return page and client to carry `kind=invoice` and return to `/invoice/[token]` after completion. |
| The dynamic customer receipt email route was missing from the API allowlist and was logged as `unknown` | Added the route to the allowlist and gave dynamic receipt, receipt-email and media routes stable log labels. |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `pnpm exec tsc --noEmit` | Passed |
| `pnpm test` | 88 tests passed |
| Fresh database migration 001–006 | Passed on PostgreSQL 17 |
| Legacy integration suite | Passed: MFA bootstrap/login, replay/TTL/attempt limits, CSRF, role gates, RLS, append-only audit, bans, revocation and rate limits |
| Growth integration suite | Passed: three-part names, quote PDF, quote email, invoice creation, public invoice read/PDF, invoice email, payment completion and duplicate-payment blocking |
| `pnpm build` | Passed; `/invoice/[token]` present in the route manifest |
| PDF validation | Valid `%PDF-1.4`, three A4 pages, correct extracted text, paid invoice zero balance |
| Accessibility | 86 passed, 1 skipped; quote and invoice views at 320/768/1440 px and all admin views at 320/1440 px, no axe violations and no horizontal overflow |
| `pnpm audit --prod` | No known production vulnerabilities |
| GitHub Actions | `CI` and `Portal CI` both completed successfully for commit `4edfab8` |
| Live demos | Marketing `:8080`, portal `:3000` and restored portal `:3001` remained available |

---

## 7. Open items

1. **Production deployment** — choose a host and domain, then deploy the Compose/Caddy stack with TLS, automatic restart and a tested restore. Hosting is still paused at the client's request.
2. **Unicode PDF typesetting** — embed a licensed Unicode font with Arabic shaping and RTL support before quoting in Arabic, Chinese or other non-Latin scripts. The current PDF path is Latin/WinAnsi.
3. **Live provider verification** — test Stripe, Ziina, SMTP/Graph, cloud storage and identity providers with the client's real credentials and egress.
4. **Manual accessibility audit** — automated axe coverage is not a substitute for screen-reader and keyboard testing with real users.
5. **SAML ACS** — live SAML login remains configuration-only; metadata exchange and signed assertion validation are still to be built.
6. **SIEM collector** — select Vector, Fluent Bit or rsyslog and ship structured JSON logs plus audit exports over TLS.
