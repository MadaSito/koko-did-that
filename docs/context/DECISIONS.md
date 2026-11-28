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
