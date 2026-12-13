# Session Log

A chronological record of every working session on this project: the prompt as written, what was understood, what was produced, what broke, and what was verified. It exists so that anyone picking up the project later — a developer, a designer, the client — can reconstruct the reasoning without reading a chat transcript.

| Session | Date | Focus | Outcome |
| --- | --- | --- | --- |
| [001](SESSION-001.md) | 2026-11-28 | Design review build: identity, three directions, deployment, documentation | Complete, awaiting selection |
| [002](SESSION-002.md) | 2026-11-29 | Four new identity concepts (Series B): Arch, Masthead, Monoline, Braid | Complete, ten concepts under review |
| [003](SESSION-003.md) | 2026-12-11 | Production marketing site: Cinema Noir, 15 pages, consent, APIs, deployment | Released as v1.0.0 |
| [004](SESSION-004.md) | 2026-12-11 | Light/dark/system appearance and consent-gated Clarity + PostHog | Released as v1.1.0 |
| [005](SESSION-005.md) | 2026-12-12 | KOKO client portal rebrand, legal centre, GA4/Clarity/PostHog analytics | Released as portal v1.0.0 |
| [006](SESSION-006.md) | 2026-12-12 | Customer signup, booking, quotes, cart/checkout, Stripe/Ziina, receipts, email, 15 locales, backup/restore | Released as portal v1.1.0 |
| [007](SESSION-007.md) | 2026-12-12 | Catalog categories/images, seven cloud-storage providers, scheduled portable backups, user lifecycle, OIDC/Entra/Google, primary/secondary email, signed webhooks and API keys | Released as portal v1.2.0; SAML ACS and hosting pending |
| [008](SESSION-008.md) | 2026-12-13 | Branded quote and invoice PDFs, quote email with attachment, payable invoices and secure payment links, duplicate-payment protection, first/last/preferred names | Released as portal v1.3.0; Unicode PDF typesetting and hosting pending |
| [009](SESSION-009.md) | 2026-12-13 | Hostinger and VPS deployment instructions; Hostinger managed Node.js compatibility boundary | Documentation complete; production host pending |

## Format

Each entry records:

1. **Metadata** — date, participants, deliverable, status.
2. **Prompt** — the client's words, verbatim.
3. **Interpretation** — what the request was taken to mean and why.
4. **Work performed** — a stage-by-stage table.
5. **Decisions** — choices worth remembering, linked to ADRs where relevant.
6. **Issues found and fixed** — including the ones the client never saw.
7. **Verification** — the checks that were actually run.
8. **Open items** — what the next session must resolve.
