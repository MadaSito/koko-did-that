# Threat model

Scope is the Phase 1 local-auth service, its API, PostgreSQL, reverse proxy, installer artifacts, CI, and operator-managed secrets. Validation is **pending main run**. This document records intended/implemented controls, not a penetration-test certificate.

## Assets and trust boundaries

Assets include administrator credentials, encrypted factor seeds and their encryption key, opaque sessions, CSRF tokens, the audit HMAC key, tenant business data, security bans, source history, and TLS/proxy secrets. Untrusted browsers enter through Caddy. The application receives only runtime database credentials, while a separate migration process receives administrator credentials. RLS is defense in depth inside parameterized tenant-context transactions. The database administrator and host administrator remain highly trusted; neither RLS nor HMAC prevents a fully privileged operator from damaging availability or rewriting stored state.

## Authentication, sessions, and browser requests

Password guessing is limited by per-IP and hashed-identity database counters. Bootstrap tokens are high entropy, challenges expire after five minutes, MFA attempts are bounded, and TOTP counters prevent replay. Factor seeds use authenticated encryption and passwords use Argon2id. Generic authentication failures avoid direct account-existence disclosure; monitoring must still consider timing/resource exhaustion. Challenges bind origin and IP, which can disrupt users whose network changes during login. An attacker who obtains both password and factor, a live session bearer, or application memory can impersonate a user. Factor recovery and passkeys are future work; keep operational recovery procedures private and do not improvise an unauthenticated reset route.

Cookie modes are deliberate. Strict is the HTTPS production default; preview requires explicit Secure/None plus exact-origin and CSRF checks. Local mode is nonproduction loopback only. Authenticated writes require the `X-KDT-CSRF` header and exact `Origin`; initial auth posts require the origin even before a session exists. JSON body limits, strict schemas, role checks, cache-control no-store, and redacted correlation logs limit misuse. Nonce script CSP reduces script injection, but `style-src 'self' 'unsafe-inline'` remains an explicit dynamic-brand exception. XSS executing with origin authority could read CSRF tokens and perform actions even though cookies are HttpOnly.

## Tenant access and database attacks

Parameterized queries prevent ordinary SQL-value injection. RLS defaults deny when no tenant context is set, and the app role is not the owner/superuser/bypass-RLS role. Fixed-search-path SECURITY DEFINER functions permit narrowly scoped authentication and ingress discovery. Keep their ownership/grants reviewed; adding an overly broad definer function can undermine isolation. The application itself can set transaction tenant context, so a code-execution compromise is not contained as though each tenant had an independent database role. SQL admin credentials are never passed to the app container, but host or migration-process compromise grants broader access.

## Audit integrity and export

Per-tenant write serialization and HMAC linkage reveal unauthorized content alteration and sequence/head mismatches against the stored chain. Runtime permissions prohibit update/delete/truncate. This is tamper evidence, not immutability. A database administrator can change records and the database head, and a compromised audit key permits valid recomputation. Detecting deletion of the chain suffix plus a changed head requires an independent externally retained sequence/hash checkpoint. No SIEM transport, external checkpoint worker, immutable ledger, zero-knowledge proof, or forensic graph service is implemented.

Exports are permissioned and audit fields omit passwords, seeds, OTPs, cookies and secrets. CSV formula escaping prevents common spreadsheet formula injection; exported files still contain sensitive actor/source information and need access controls. Export/list pagination and limits must be respected; a bounded export is not automatically a complete long-term archive.

## Network bans and infrastructure

IP/CIDR bans enforce at application ingress and normalize IPv4-mapped addresses. They are not a network firewall, CDN blocklist, or distributed edge policy. Caddy authenticates overwritten client-IP headers; keep direct app access private and rotate the shared forwarding secret deliberately. A preceding proxy needs an explicit trust configuration or all clients may appear as that proxy. Health requires no session but is subject to current proxy/ban ingress checks; the internal probe authenticates forwarding and uses loopback client IP. A broad self-ban can affect readiness.

Read-only roots, non-root application/tools users, dropped capabilities, no-new-privileges, private networks, and limited tmpfs reduce post-exploitation opportunity. They do not eliminate container escapes, vulnerable dependencies, host-admin access, resource exhaustion, or supply-chain risk. Docker daemon access is privileged; use rootless Docker if required by your deployment policy. Review tags, lockfile updates, CI actions, and scan results. SBOM output is an inventory, not a signed attestation; Cosign is deferred.

## Operational residual risks

An operator must establish TLS/domain ownership, patch host images, encrypt/test off-host backups, protect independent keys, synchronize clocks for TOTP, monitor capacity and redacted logs, revoke restored sessions, and retain any external audit checkpoints. Single-host PostgreSQL and local volumes are not HA. Logical dumps do not provide automatic PITR. Loss of encryption key strands MFA factors; incompatible key replacement breaks existing audits. No unattended privileged installer, remote public-script fetch, payment adapter, federation login, upload sanitization, or autonomous security playbook is provided in this milestone.
