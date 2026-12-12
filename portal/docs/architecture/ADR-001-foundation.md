# ADR 001: independent Phase 1 foundation

Status: accepted for the `0.1.0` foundation; validation **pending main run**. Date: 2026-11-26.

## Decision

Use a Node 22/Next.js App Router server and independent PostgreSQL 17+. REST handlers execute on Node, not an edge runtime, because PostgreSQL clients and native Argon2 require it. Ship a standalone server with traced production dependencies and bundled local fonts. The minimal runtime does not include tsx migration tooling; a separate tools image runs `pnpm db:migrate` with an administrator DSN. The app runtime only receives `DATABASE_URL` for `aegis_app`, a nonowner, non-superuser, non-bypass-RLS role.

The database defines tenant-scoped core tables and sets `aegis.tenant_id` inside transactions. Discovery before authentication uses narrow SECURITY DEFINER functions with a fixed search path, not unrestricted tenant reads. Phase 1 initializes one workspace per deployment. Tenant schemas are preparation for future multi-workspace capabilities, not implemented public tenant registration.

Local authentication first verifies a high-entropy deployment token or a password, then issues a short-lived origin/IP-bound MFA challenge. Bootstrap enrolls an encrypted TOTP seed and creates the administrator only after factor confirmation. TOTP confirmation is mandatory; no dev bypass exists. Authentication uses Argon2id and stores opaque random session-token hashes, with separate CSRF tokens. Sessions expire after eight hours. This is an intentional interim design, not the specification's later Ed25519 short-lived access/rotating refresh-token milestone.

Audit events contain structured actor/session/source/action/resource/outcome/correlation fields and are serialized per tenant, with a canonical HMAC-SHA256 previous-hash chain and a database head. The runtime role cannot update/delete/truncate audit events. Database ownership remains a privileged trust boundary: an administrator can alter history/head, and a key holder can recompute the chain. Independent checkpoint storage is needed to detect coordinated truncation; no worker delivers those checkpoints today.

Ingress bans validate IPv4/IPv6 CIDR and are enforced in application requests, with expiry/release and permission checks. Caddy overwrites and authenticates client-IP forwarding using a shared secret. Blocking at a CDN/edge, durable distributed propagation, global account quarantine, and automated containment are deferred. A stored integration configuration never stands in for verified external connectivity.

Brand settings validate hex colors and derive foregrounds with WCAG relative luminance/contrast calculations. File uploads are disabled until a sanitization/storage pipeline exists. Dynamic brand styling requires an explicit `style-src 'self' 'unsafe-inline'` CSP exception; script execution uses a per-request nonce and strict script policy. Do not describe this as an all-nonce CSP.

## Deployment consequences

Production defaults to Secure/Strict cookies over HTTPS. Embedded HTTPS preview explicitly selects Secure/None; nonproduction loopback HTTP is the only Lax/non-Secure mode. Production builds do not depend on a running database: runtime handlers perform real checks and fail closed when configuration or data access is invalid. The app health endpoint checks its database connection/role/schema, not provider readiness or total security.

Docker Compose uses persistent private PostgreSQL, a health-gated migration service, non-root app/tools processes with read-only roots and tmpfs, and Caddy-managed production TLS. Bare metal requires documented host packages and reviewed systemd units; no script performs unattended sudo or firewall changes. Native clients and Helm HA are deferred. CI has separate real-PostgreSQL integration and browser accessibility checks, dependency and image vulnerability gates, and a CycloneDX SBOM. No signing, universal vulnerability elimination, ADA/PCI certification, or zero-knowledge proof is claimed.

## Alternatives deferred

Hosted auth/storage SDKs would undermine independent deployment and are not runtime dependencies. JWT/federation, WebAuthn, complete booking/payment orchestration, SIEM delivery, custom assets, API keys/webhooks, key rotation, external checkpoints, multi-node HA, and advanced historical import/restore require separate reviewed milestones. Synthetic `/demo` is isolated from live tenant operations and cannot substitute for authenticated production behavior.
