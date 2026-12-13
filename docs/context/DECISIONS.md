# Decision Log

Architecture and design decisions, in the order they were made. Format: context → decision → consequence. Superseded decisions are kept, not deleted.

---

### ADR-001 — Static site for the design review

**Context.** The client needs to see three directions quickly, on any device, without a build pipeline or hosting cost.

**Decision.** Hand-written HTML, CSS and vanilla JavaScript. No framework, no bundler, no runtime dependencies.

**Consequence.** Pages load in one request, work on GitHub Pages, and are trivial to audit. Production will need a framework for the portal and CMS — that migration is planned, not accidental.

---

### ADR-002 — Three layouts share one design system

**Context.** Showing three unrelated designs would triple the maintenance and make comparison unfair.

**Decision.** All directions consume the same `tokens.css`, `base.css` and `components.css`; only the layout CSS differs.

**Consequence.** The client compares architecture, not styling quality. Whichever direction wins, the tokens and components carry over untouched.

---

### ADR-003 — Logos built as vector outlines from licensed typefaces

**Context.** A logo that depends on a font file breaks when the font is missing, and licensing rarely covers logo use.

**Decision.** `scripts/build_logos.py` converts glyphs to paths with HarfBuzz and fontTools, then composes each concept, monogram and app icon as pure SVG.

**Consequence.** Marks render identically everywhere, at any size, with no font dependency. Editing requires re-running the script, which is documented.

---

### ADR-004 — Self-hosted fonts, subset to Latin

**Context.** Google Fonts is a third-party request, a privacy question and a performance cost.

**Decision.** Download the variable fonts, subset with `pyftsubset`, serve WOFF2 from our own origin with `font-display: swap`.

**Consequence.** No third-party connection, no consent requirement for fonts, ~82 KB total. Updating a typeface is a script run, not a CDN change.

---

### ADR-005 — Strict CSP with no inline styles

**Context.** Inline `style` attributes are the most common way a "temporary" design tweak becomes an XSS vector.

**Decision.** `style-src 'self'` with no `'unsafe-inline'`. A per-request nonce is issued only for the JSON-LD block. Inline styles were removed from every page and are rejected by `check-a11y.js`.

**Consequence.** Design changes must go through a stylesheet, which keeps the system honest. Some one-off tweaks take an extra class.

---

### ADR-006 — Zero-dependency Node server

**Context.** The site is static, but GitHub Pages cannot set security headers or rate limits.

**Decision.** A ~300-line `server.js` using only Node's standard library: static file serving, path traversal protection, security headers, structured JSON logs, fixed-window rate limiting, `/healthz`.

**Consequence.** No supply-chain surface, a tiny image, and full control of headers. It is not a general-purpose server — no compression (left to nginx) and no HTTP/2 (left to the proxy).

---

### ADR-007 — Docker, systemd and Pages from one codebase

**Context.** The client may host on a VPS, in Docker, or show the mockup on GitHub Pages.

**Decision.** One installer with three modes, a hardened Compose stack, a systemd unit with `ProtectSystem=strict`, and a Pages workflow that publishes `site/` directly.

**Consequence.** The same artefact runs everywhere. Docker and systemd get security headers; Pages does not, which is acceptable for a review build but not for production.

---

### ADR-008 — Local authentication is the source of truth

**Context.** The client requires local auth with MFA plus Entra ID, Google and generic OIDC.

**Decision.** Build local credentials first (Argon2id, TOTP, WebAuthn, recovery codes) and treat every federated provider as an additional door into the same account.

**Consequence.** No provider outage can lock the client out of their own portal, and the client is not dependent on any vendor's terms. Account linking must be explicit and verified.

---

### ADR-009 — Audit log is separate from application logs

**Context.** Debug logs rotate and are sampled; audit records must be complete, immutable and admissible.

**Decision.** Two streams with different schemas, retention and access. Audit rows are hash-chained, sealed nightly with an Ed25519 signature, and written even when log level is `error`.

**Consequence.** Strong tamper evidence and a clean SIEM feed. Slightly more write volume, and the sealing key must be stored outside the database.

---

### ADR-010 — SIEM forwarding is asynchronous and redacted

**Context.** A SIEM outage must never take the website down, and personal data must not leak to a third party.

**Decision.** A durable outbox plus a worker that ships over syslog-TLS, HTTPS or OTLP, with at-least-once delivery, backoff, and redaction before egress.

**Consequence.** Delivery survives restarts and network failures. Redaction rules must be tested whenever the event schema changes.

---

### ADR-011 — Accessibility is a build gate, not a review step

**Context.** Accessibility regressions appear silently when a colour or a component changes.

**Decision.** Contrast, link integrity and static a11y checks run in `npm test` and in CI on every push.

**Consequence.** A failing contrast pair blocks the merge. The checks are heuristics, so manual keyboard and screen-reader testing remains mandatory before release.

---

### ADR-012 — No analytics until consent, and none by default

**Context.** GDPR and UAE PDPA both require a lawful basis, and the client's audience is international.

**Decision.** The site ships with no analytics. Consent is stored locally, granular, and re-openable from the footer. A hook (`window.kokoEnableAnalytics`) exists for the future.

**Consequence.** No data means no insight until consent is given — accepted. When analytics is added, it must be cookieless or consent-gated and documented in the cookie table.

---

### ADR-013 — Photography is AI-generated placeholder work

**Context.** The client has not supplied campaign imagery yet, but layouts cannot be judged with grey boxes.

**Decision.** Generate a coherent editorial set in the brand palette, clearly labelled as placeholder in the documentation and `llms.txt`.

**Consequence.** The client can judge composition and mood now. Every image must be replaced before launch, and the licences of the generated set must be confirmed for production use.

---

### ADR-014 — English first, Arabic planned

**Context.** The business is in Dubai and the audience is bilingual, but the mockup is being reviewed in English.

**Decision.** Ship English with `dir="ltr"`, logical CSS properties where practical, and a documented plan for a right-to-left Arabic edition.

**Consequence.** Arabic is a phase-3 deliverable with full parity, not a machine translation bolted on. The type system must be extended with an Arabic display face.

---

### ADR-015 — Cinema Noir (direction C) becomes the production design

**Context.** Three complete directions were reviewed. C used full-bleed imagery, a title-card hero and glass panels; A was denser and more editorial; B was lighter and architectural.

**Decision.** Promote C. Keep the shared tokens and components so sections from A and B can still be borrowed.

**Consequence.** Photography carries more of the brand, so image quality and art direction become launch blockers. The dark palette requires the verified contrast tokens — gold on obsidian, never gold body text on champagne.

---

### ADR-016 — Generate the marketing site; do not adopt a framework

**Context.** The site is content-led. The portal will need sessions and a database, but that is a separate concern.

**Decision.** A zero-dependency generator composes partials and pages into `site/`, and the output is committed. No React, no Next.js, no build toolchain on the marketing layer.

**Consequence.** Excellent Core Web Vitals, a tiny attack surface and a deployment that works on any host. The trade-off is that shared markup lives in partials and must be edited there, never in `site/`.

---

### ADR-017 — First-party consent manager

**Context.** GDPR, UK GDPR, UAE PDPL and CCPA/CPRA all require prior consent for non-essential storage, easy withdrawal and honouring opt-out signals. A third-party CMP would add a script, a data transfer and a dependency.

**Decision.** Build consent in-house: four categories, reject-all parity, GPC/DNT support, a preferences dialog, local record and a server-side consent event with a hashed IP.

**Consequence.** Full control of the UX and no vendor data flow. The team owns the legal copy and must review it when regulations change.

---

### ADR-018 — Logs leave the building as RFC 5424, not through an agent

**Context.** The client may run Wazuh, Splunk, Sentinel, QRadar or a hosted collector, and does not want a proprietary agent on the host.

**Decision.** Emit JSON to stdout and file, and forward the same events as RFC 5424 over UDP, TCP or TLS with certificate verification.

**Consequence.** Any SIEM can ingest without custom parsing, and TLS protects transport. Delivery is best-effort: a durable outbox arrives with the portal phase, when audit events become business records.

---

### ADR-019 — The portal is a separate service, not a page of the marketing site

**Context.** Authentication, sessions and personal data must never share a deployment with public marketing content.

**Decision.** Keep the marketing site static and session-free. Build the portal as its own Node service with PostgreSQL, Redis and its own origin, behind the same edge.

**Consequence.** A marketing deploy cannot expose a session route, and each service scales and is secured independently. The cost is a second deployment and shared design tokens.

---

### ADR-020 — Theme through semantic tokens, not a second stylesheet

**Context.** Light, dark and system modes must cover every page without maintaining two copies of the design. The photography was art-directed on obsidian and loses impact on a light ground.

**Decision.** Keep one component layer and route every surface, text, rule and gold accent through semantic custom properties. A light token block overrides them; a small `theme.css` re-scopes the cinematic bands back to dark. `theme-init.js` applies the saved choice before paint, and `theme.js` owns the control and system tracking.

**Consequence.** New components inherit both themes automatically if they use the semantic tokens. A component that hard-codes a palette value is a bug. Cinematic sections remain dark in light mode by design, which preserves contrast and brand character.

---

### ADR-021 — Analytics vendors are configured by the deployment, gated by consent

**Context.** The client asked for Microsoft Clarity and PostHog. Hard-coding project identifiers would leak one deployment's data into another, and loading either before consent would breach the consent model.

**Decision.** Read `CLARITY_PROJECT_ID`, `POSTHOG_KEY` and `POSTHOG_HOST` at server start, validate them, expose only public identifiers at `GET /api/config`, add only those origins to the CSP, and let `analytics.js` load each vendor after analytics consent. Withdrawal calls Clarity's consent API and PostHog's opt-out and reset.

**Consequence.** The same codebase serves a vendor-free site, a Clarity-only site, a PostHog cloud or self-hosted site, and any combination. No identifier is committed. Adding a vendor requires a config change, not a code change; the policy copy still needs a human review.

---

### ADR-022 — The portal inherits the marketing identity, not a generic admin theme

**Context.** The client asked for the customer portal to match the glossy obsidian, ivory and gold identity of the KOKO marketing site while remaining usable for long operational sessions.

**Decision.** Carry the brand through a dark glass navigation rail, ivory paper workspace, champagne-gold rules, Cormorant Garamond headings and locally hosted type. Keep dense tables, forms and status badges on semantic tokens so contrast, focus and reflow remain measurable.

**Consequence.** The portal reads as the same house as the public site without turning every screen into a cinematic hero. Brand assets are served from the portal origin; there is no remote font or image dependency.

---

### ADR-023 — GA4, Clarity and PostHog share one consent and configuration boundary

**Context.** The client requested native Google Analytics, Microsoft Clarity and PostHog integrations. Loading them independently would produce inconsistent consent, CSP and withdrawal behaviour.

**Decision.** Validate all four identifiers server-side, publish only the configured public values at `GET /api/v1/public/config`, extend the CSP per configured vendor, and drive every loader from one consent state. Google Consent Mode v2 defaults are denied until analytics consent; GPC forces denial; withdrawal sets the runtime guard before vendor cleanup.

**Consequence.** A deployment can enable any subset without code changes, and no script is requested before consent. The privacy and cookie notices must list every vendor the operator enables.

---

### ADR-024 — Retain internal AegisFlow identifiers during the KOKO rebrand

**Context.** The portal foundation used an `aegis` PostgreSQL schema, `AEGIS_*` environment variables, `X-Aegis-*` trusted-proxy headers, an `aegisflow` database name and systemd unit names. Renaming them in the same release as the visual rebrand would force a risky data and deployment migration.

**Decision.** Rebrand every user-facing surface to KOKO DID THAT and keep the internal identifiers stable. Document the distinction in the portal README and application context. Session and CSRF names were changed to `kdt_session` and `X-KDT-CSRF` because they are browser-visible and safely versioned with the application.

**Consequence.** Existing deployments and migration history remain compatible. A future rename can be planned as a dedicated schema/configuration migration with rollback and data verification, rather than being smuggled into a branding release.

---

### ADR-025 — Generate quote and invoice PDFs in-process, and make invoice payment idempotent

**Context.** The client asked for branded quote PDFs, quote email with an attachment and payable invoices. Sending documents through a hosted PDF service would add an external processor, a data-transfer boundary and a runtime dependency to a self-hosted product. Allowing a second payment completion would double-credit an invoice and corrupt the audit trail.

**Decision.** Build the PDF objects inside `lib/documents.ts` with no runtime dependency and generate documents from tenant-scoped records. Store only a SHA-256 hash of each public token for lookup; invoices also keep an AES-256-GCM encrypted token so staff can re-share an existing link. Serialize invoice payment creation with a per-invoice advisory lock and a row lock, reject a second payment on a paid invoice, record a blocked attempt as `duplicate`, and audit `payment.duplicate_blocked`. Protect an in-flight checkout with a 30-minute pending guard.

**Consequence.** The portal remains portable and self-hosted, and invoice state cannot be double-credited through concurrent requests. The first PDF implementation uses built-in Helvetica/WinAnsi fonts; Arabic and CJK typesetting require a later Unicode font and shaping engine. That limitation is documented in the release notes, README and application context rather than hidden.

---

### ADR-026 — The managed Hostinger Node.js Web App is not a supported portal target

**Context.** The client asked for installation instructions for Hostinger Node.js hosting and for a VPS. Hostinger sells a managed Web App product and a VPS product. The managed product can build a Next.js app, but Web and Cloud plans do not provide PostgreSQL, and its documented edge configuration does not provide a way to inject the portal's `X-Aegis-Proxy-Token` and `X-Aegis-Client-IP` headers. The portal requires PostgreSQL 17+, a migration administrator that can create the restricted runtime role, and an authenticated reverse proxy for client-IP integrity.

**Decision.** Do not document or support the managed Node.js Web App as a portal production target. Document the compatibility boundary and route the portal to a Hostinger VPS or any equivalent Linux VPS running the Docker Compose stack. Keep the separate marketing site eligible for the managed Node.js plan. Do not weaken MFA, the trusted-proxy check, or the database role model to make a managed deployment appear to work.

**Consequence.** Hostinger customers need a VPS for the portal, while the marketing site can stay on a lower-cost managed plan. The decision preserves per-IP bans, rate limits, audit source addresses and tenant isolation. A future managed-host adapter would require an external PostgreSQL service with role-administration privileges and an authenticated edge that injects the two headers, followed by a fresh security review.
