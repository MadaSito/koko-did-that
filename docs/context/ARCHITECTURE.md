# Architecture

Two architectures matter here: what exists **today** (the production marketing site) and what the **portal platform** must become. This document specifies both, so the marketing layer never paints the authenticated build into a corner.

---

## 1. Today — production marketing site

```
Browser
   │  HTTPS
   ▼
nginx / Caddy  ──►  server.js (Node 22, zero dependencies)
                       │  static files from site/
                       │  GET  /api/social
                       │  POST /api/consent | enquiries | subscribe | analytics
                       │  strict CSP, security headers, rate limit, HMAC IPs
                       │  JSON logs → stdout / file → syslog (UDP, TCP, TLS)
                       ▼
                    site/  (HTML, CSS, JS, fonts, images)
```

| Concern | Implementation |
| --- | --- |
| Rendering | Static HTML generated from `src/` by `scripts/build-pages.js`; vanilla JS for interaction |
| Dependencies | None at runtime; all assets self-hosted. Optional Clarity/PostHog scripts load only when configured and only after analytics consent |
| Hosting | Docker Compose, systemd + nginx, or Hostinger Node hosting |
| Security headers | Set by `server.js` on every response, including a per-request CSP nonce |
| Logging | Structured JSON with request IDs; optional file; RFC 5424 syslog forwarding |
| Rate limiting | Fixed window per IP, 429 with `Retry-After` |
| Consent | First-party manager, granular categories, GPC/DNT, hashed-IP server records |
| Analytics | `GET /api/config` advertises public vendor ids; CSP opens only configured origins; vendors gated by consent |
| Secrets | None in the repository; environment variables only |
| Persistence | `DATA_DIR` for consent counters and rate-limit state; no database |

The marketing site deliberately has **no database and no authentication**. That is a feature: there is nothing to breach. The only state is consented analytics counters and rate-limit windows, both disposable.

### Why static rather than a framework

The marketing site is content, not an application. Static HTML gives the best Core Web Vitals, the smallest attack surface, a build that any host can serve, and a deployment that cannot fail because a runtime dependency changed. The portal, which genuinely needs sessions and a database, is a **separate service** behind the same edge — it does not force the marketing site onto a heavier runtime.

---

## 2. Target — portal platform (phase 3+)

```
                        ┌─────────────────────────────────────────┐
   Client / staff  ───► │  Edge: TLS, WAF, rate limit             │
                        └───────────────┬─────────────────────────┘
                                        │
                     ┌──────────────────┴───────────────────┐
                     │                                      │
        ┌────────────▼───────────┐            ┌─────────────▼─────────────┐
        │ Marketing (static)     │            │ Portal API (Node)         │
        │ site/ + server.js      │            │ sessions, bookings,       │
        │ no session, no database│            │ invoices, audit           │
        └────────────────────────┘            └───┬───────────┬───────────┘
                                                  │           │
                                        ┌─────────▼─────┐ ┌───▼──────────┐
                                        │ PostgreSQL 16 │ │ Redis        │
                                        │ + RLS         │ │ sessions,    │
                                        │               │ │ rate limits  │
                                        └─────────┬─────┘ └──────────────┘
                                                  │
                                        ┌─────────▼──────────────────────┐
                                        │ Worker: email, audit sealing,   │
                                        │ SIEM shipping, backups          │
                                        └────────────────────────────────┘
```

### Why this shape

- **Separate origins or paths** for marketing and portal, so a marketing change can never expose a session route.
- **Server-rendered portal pages** so authorisation never depends on client JavaScript.
- **A BFF layer** so the browser never talks to the database directly and tokens never live in `localStorage`.
- **PostgreSQL with row-level security** as the last line of defence if an authorisation check is missed in application code.
- **Redis** for session state and distributed rate limiting — cheap, expiring, easy to flush on incident.
- **A separate worker** so audit sealing, email and SIEM shipping cannot block a request.

---

## 3. Identity and access

### 3.1 Principles

1. **Local auth is the source of truth.** Social and enterprise providers are additional doors into the same account, never a replacement for the local credential.
2. **MFA is mandatory** for staff and strongly encouraged — enforced by policy — for clients with payment methods on file.
3. **No implicit trust.** Every request is authenticated and authorised on its own merits, regardless of network location.
4. **Short sessions, rotating refresh.** Access tokens live 15 minutes; refresh tokens rotate on every use and are bound to a device fingerprint.

### 3.2 Local authentication

| Element | Decision |
| --- | --- |
| Password hashing | Argon2id, 64 MiB memory, 3 iterations, parallelism 4, 16-byte salt |
| Password policy | Minimum 12 characters, checked against a breached-password corpus (k-anonymity, no plaintext sent) |
| MFA — primary | TOTP (RFC 6238), 30-second window, ±1 step drift, 10 single-use recovery codes |
| MFA — stronger | WebAuthn/passkeys (platform authenticator preferred), resident keys allowed |
| Session cookie | `__Host-koko_session`, `Secure`, `HttpOnly`, `SameSite=Lax`, 256-bit opaque ID |
| Session store | Redis, server-side, 8-hour idle / 30-day absolute for clients; 30-minute idle for staff |
| CSRF | Double-submit token plus `Origin` check on every state-changing request |
| Brute force | Per-account exponential backoff, per-IP rate limit, CAPTCHA after 5 failures |
| Enumeration | Identical response and timing for unknown accounts and wrong passwords |
| Recovery | Email link with single-use, 30-minute token; all sessions revoked on completion |

### 3.3 Federated identity

| Provider | Protocol | Status in roadmap |
| --- | --- | --- |
| Microsoft Entra ID | OIDC (authorization code + PKCE) | Phase 4 — staff SSO first |
| Google | OIDC (authorization code + PKCE) | Phase 4 — client convenience |
| Generic OpenID Connect | OIDC discovery document | Phase 4 — enterprise clients and partners |

Implementation rules:

- Use **Authorization Code with PKCE**; never implicit flow.
- Validate `iss`, `aud`, `exp`, `iat`, `nonce` and `state`; reject unsigned or `none`-alg tokens.
- Fetch signing keys from the provider's JWKS and cache them with a bounded TTL.
- **Account linking** happens only when the provider asserts a verified email that matches an existing local account, and only after the user proves control of that account.
- An admin can disable a provider without locking anyone out: local credentials always remain.
- Store the provider subject (`sub`) plus issuer, never the provider's tokens.

### 3.4 Authorisation

| Role | Scope |
| --- | --- |
| `client` | Own profile, own appointments, own orders |
| `stylist` | Own calendar, client service notes for attended appointments |
| `manager` | All appointments, staff schedules, refunds up to a limit |
| `admin` | Configuration, user management, audit export |
| `auditor` | Read-only access to audit logs; cannot modify anything |

Authorisation is enforced in three places: route middleware, a policy layer in the service, and PostgreSQL row-level security. A request must pass all three. Deny by default.

---

## 4. Logging and the audit log centre

### 4.1 Two streams, deliberately separate

| Stream | Purpose | Content | Retention |
| --- | --- | --- | --- |
| **Application logs** | Debugging and operations | Request ID, route, status, latency, error stack (redacted) | 30 days hot, 90 days cold |
| **Audit log** | Who did what, when, from where, and whether it succeeded | Actor, action, target, outcome, IP, user agent, correlation ID | 7 years, append-only |

Audit events are **not** debug logs. They are business records, and they are written even when the application log level is `error`.

### 4.2 Event schema

```json
{
  "id": "01J8Z9K3Q7",
  "occurred_at": "2026-11-28T18:04:11.482Z",
  "actor": { "type": "user", "id": "usr_8f2", "role": "manager", "email_hash": "sha256:…" },
  "action": "auth.login.succeeded",
  "target": { "type": "session", "id": "ses_91b" },
  "outcome": "success",
  "context": { "ip": "203.0.113.42", "user_agent": "…", "request_id": "req_7c1", "provider": "local" },
  "changes": { "before": null, "after": { "mfa": "totp" } },
  "prev_hash": "sha256:…",
  "hash": "sha256:…"
}
```

Actions follow a dotted taxonomy: `auth.*`, `user.*`, `appointment.*`, `payment.*`, `config.*`, `audit.*`. Every event carries a request ID that also appears in the application log, so an incident can be reconstructed across both streams.

### 4.3 Tamper evidence

Each audit row stores the hash of the previous row plus a hash of its own canonical JSON. A nightly job seals the day's rows into a Merkle root, signs it with an Ed25519 key held outside the database, and writes the signature to object storage with object-lock retention. Verification is a single command, and a deleted or edited row breaks the chain visibly.

### 4.4 Audit log centre (UI)

- Full-text search across actor, action, target and IP.
- Filters: date range, actor, role, action family, outcome, IP, request ID, provider.
- Saved views and scheduled CSV/JSON exports (export itself is an audited action).
- Row detail with before/after diff and a link to the correlated application log.
- Immutable banner: the UI states plainly that records cannot be edited or deleted before retention expires.

### 4.5 SIEM and syslog forwarding

| Transport | Format | Notes |
| --- | --- | --- |
| Syslog over TLS (RFC 5425) | RFC 5424 structured data | Preferred for Splunk, QRadar, Wazuh and rsyslog |
| HTTPS webhook | JSON, batched, gzip | Splunk HEC, Elastic, Datadog, Sentinel |
| OpenTelemetry (OTLP/HTTP) | Protobuf or JSON | For modern observability stacks |

Requirements:

- **At-least-once delivery** with a durable outbox table; the shipper acknowledges only after the receiver does.
- **Backoff and circuit breaking** so a dead SIEM never takes down the app.
- **mTLS or token auth**, certificate pinning optional, and the destination must be HTTPS/TLS 1.2+.
- **Redaction before egress**: emails are hashed, phone numbers masked, no passwords, tokens or card data ever leave.
- **Delivery monitoring**: queue depth, last successful send and error rate are exposed as metrics and alarmed.

---

## 5. Zero-trust controls

| Layer | Control |
| --- | --- |
| Network | Default-deny ingress; only 443 exposed; database and Redis on a private network with no public route |
| Service-to-service | mTLS or signed short-lived tokens; no shared static secrets |
| Workload | Non-root containers, read-only root filesystem, all capabilities dropped, `no-new-privileges` |
| Data | Encryption at rest (volume + column-level for special categories), TLS 1.3 in transit, per-tenant keys where required |
| Access | Least privilege, just-in-time elevation for admin actions, quarterly access review |
| Device | Staff MFA plus device posture check before admin routes |
| Supply chain | Pinned base images, SBOM, dependency scanning, signed commits, branch protection |

---

## 6. OWASP Top 10 (2021) mapping

| Risk | Control in this design |
| --- | --- |
| A01 Broken access control | Deny by default, three-layer authorisation, RLS, object-level checks on every ID |
| A02 Cryptographic failures | TLS 1.3, Argon2id, AES-256-GCM at rest, no home-grown crypto, HSTS preload |
| A03 Injection | Parameterised queries only, no string-built SQL, strict CSP, output encoding by the framework |
| A04 Insecure design | Threat modelling per feature, abuse-case tests, rate limits, business-logic limits |
| A05 Security misconfiguration | Hardened headers, no directory listing, minimal image, config as code, CI checks |
| A06 Vulnerable components | Zero runtime dependencies today; Dependabot, lockfiles, SBOM and pinned images later |
| A07 Authentication failures | Argon2id, MFA, lockout, session rotation, no user enumeration, breached-password check |
| A08 Integrity failures | Signed audit chain, signed releases, SRI for any third-party asset (none today) |
| A09 Logging failures | Structured logs, audit trail, SIEM forwarding, alerting on auth anomalies |
| A10 SSRF | No user-supplied URLs are fetched server-side; allow-list egress; metadata endpoint blocked |

---

## 7. Environments and delivery

| Environment | Purpose | Data | State |
| --- | --- | --- | --- |
| Local | Development, `npm start` | Synthetic only | Available |
| CI | Quality gates on every push | Synthetic only | Available |
| Demo | Client review, public URL | Synthetic only | Available |
| Staging | Release candidate, UAT | Anonymised copy | Phase 3 |
| Production | Live | Real, encrypted, backed up | Phase 3 |

Pipeline today: build → link check → contrast check → accessibility check →
container build and smoke test → deploy. The demo is a single Node process.

Target pipeline: lint → type check → unit → integration → accessibility and
contrast gates → container build → SBOM → deploy to preview → manual approval →
staging → smoke → production (blue/green). Rollback is a redeploy of the
previous image, not a database restore.

## 8. Open decisions

1. Framework: **Next.js App Router** (team familiarity, ecosystem) vs **Astro + islands** (smaller payload for a marketing site). Recommendation: Next.js, because the portal and booking flow need app-grade routing.
2. CMS: **Sanity** (hosted, fast) vs **Payload** (self-hosted, Postgres-native). The client's self-hosting requirement favours Payload.
3. Payments: **Stripe** (international) vs **Telr/Network International** (UAE-local acquiring). Likely both.
4. Email: **Resend** vs **Postmark** vs self-hosted SMTP. Transactional deliverability favours a specialist.
5. Where the SIEM lives: client-managed (Wazuh on their VPS) or a managed service.
