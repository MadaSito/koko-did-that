# Phase 1 backend contract

This directory implements a standalone Node.js/PostgreSQL backend. It has no Manus runtime dependencies. No demonstration tenant, user, service, customer, invoice, provider or release is inserted by migrations.

## Environment

- `DATABASE_URL`: runtime PostgreSQL DSN using the dedicated `aegis_app` LOGIN role. Runtime refuses superuser, BYPASSRLS, role/database creation, tenant-table ownership, missing RLS, or audit mutation privileges.
- `MIGRATION_DATABASE_URL`: separate database-owner/admin DSN; only migration/testing CLI uses this.
- `APP_DATABASE_PASSWORD`: at least 24 characters, used by migrations to create/update the app role password. Existing credentials can be preserved with `SKIP_EXISTING_APP_PASSWORD=1`; the variable can be omitted if the role already exists.
- `APP_ORIGIN`: exact HTTPS browser origin, with no path/query/userinfo. Every auth POST requires exact `Origin`; every authenticated mutation additionally requires `X-KDT-CSRF` from `GET /api/v1/auth/session`.
- `AEGIS_ENCRYPTION_KEY`: 64 hexadecimal characters (32 random bytes), AES-256-GCM for factor seeds.
- `AEGIS_AUDIT_KEY`: 64–128 hexadecimal characters, an even number of digits (32–64 random bytes). Production requires a distinct audit/encryption key.
- `BOOTSTRAP_TOKEN`: 32–512 high-entropy characters. Keep it outside source control, logging, URLs and browser persistence.
- `SESSION_COOKIE_MODE`: omitted/`strict` means HttpOnly/Secure/SameSite=Strict; `preview` explicitly uses HttpOnly/Secure/None; `local` uses HttpOnly/Lax without Secure only for a nonproduction loopback `APP_ORIGIN`.
- `TRUSTED_PROXY_SECRET`: at least 32 characters; required in production. The trusted edge MUST overwrite `X-Aegis-Proxy-Token` with this secret and overwrite `X-Aegis-Client-IP` with the verified socket client IP. Never relay user-supplied values. Block direct access to the Next.js listener. Health checks must also supply these trusted headers when configured. Arbitrary `X-Forwarded-For` is never accepted. Without configured trusted forwarding, nonproduction Preview records unknown ingress as `0.0.0.0`; explicit local mode records `127.0.0.1`. Real per-client bans require the trusted edge; missing/incorrect proxy authentication is denied when configured.
- `RELEASE_ADMIN_EMAIL`: CLI-only initialized administrator email used to select its tenant for release recording.
- `RELEASE_COMMIT_SHA`: optional 40/64-character hexadecimal commit ID for release recording.

Production requires HTTPS, nonplaceholder random-looking secrets, and authenticated proxy forwarding. No missing-key development fallback exists. Node 22+ is recommended. CLI scripts automatically load optional `.env.local` then `.env` without overriding explicit process environment. Next.js performs its own environment loading.

## Scripts and validation

```sh
pnpm db:migrate
pnpm exec vitest run tests/security.test.ts
pnpm check
RELEASE_ADMIN_EMAIL=admin@example.org pnpm version:record 0.1.0 'Phase 1 foundation'
```

Release recording is intentionally unavailable before real initialization. Repeated version recording is idempotent. Operators must keep summaries free of secrets; obvious credential assignments and enrollment URIs are rejected.

Integration tests require PostgreSQL 17+ and **both DSNs targeting the same disposable database whose name ends `_test`**, with `AEGIS_INTEGRATION_RESET=1` explicitly allowing truncation. They invoke real migrations and exercise the same `handleApi()` backend that the Next route delegates to, not mocked database calls. They do not start Next or test browser cookie transport.

```sh
DATABASE_URL='postgresql://aegis_app:APP_PASSWORD@127.0.0.1/aegisflow_test' \
MIGRATION_DATABASE_URL='postgresql://ADMIN:ADMIN_PASSWORD@127.0.0.1/aegisflow_test' \
AEGIS_INTEGRATION_RESET=1 pnpm test:integration
```

Never paste actual DSNs into logs or commit them. The isolated test database must already exist. The test requires admin DDL privileges and temporarily relaxes/restores the singleton tenant index to test two-tenant RLS.

## API

Catch-all: `app/api/v1/[...path]/route.ts`, Node runtime. API responses are `Cache-Control: no-store`, have a server-generated `X-Correlation-ID`, and return generic `{error: string, correlationId}` errors. Structured request logs contain only static route labels, method, status, duration and correlation ID. Ban ingress executes before authentication and route lookup.

Public endpoints:

- `GET /health` → `{status:'ok',database:'ready',phase:1}` (503 on unavailable/misconfigured backend).
- `GET /auth/status` → `{initialized:boolean}` only.
- `POST /auth/bootstrap` `{token,name,email,password}` → `{challengeId,secret,uri}`. Password minimum 12, maximum 128 characters. No tenant/user/session exists before MFA confirmation.
- `POST /auth/bootstrap/confirm` `{challengeId,code}` → `{user,csrfToken}` plus real opaque session cookie.
- `POST /auth/login` `{email,password}` → `{challengeId}` only.
- `POST /auth/mfa` `{challengeId,code}` → `{user,csrfToken}` plus real session cookie.

Protected endpoints:

- `GET /auth/session` → `{user:{id,name,email,role,tenantId},csrfToken}`.
- `POST /auth/logout` → `{ok:true}`; revokes and clears cookie.
- `GET /workspace` → `{appointments,customers,services,invoices,audit,bans,sessions,brand,providers,releases}`. All users may read business overview; `audit`, `bans`, `sessions` are empty for members.
- `GET /audit?search=&action=&outcome=&from=&to=` → `{events:AuditRecord[],limit:1000}`; admin/security only. Search matches action/resource/actor/correlation/source IP/event ID. Date-only `to` includes that UTC day. Filters are parameterized.
- `GET /audit/export` uses the same filters; CSV, attachment, formula-safe, at most 10,000 rows; admin/security only. Because export appends an audit event, even this GET requires exact `Origin` and `X-KDT-CSRF` before querying/exporting data or writing the export audit event.
- `GET /audit/verify` → `{valid,checked,brokenAt,reason}`; admin/security only.
- `POST /security/bans` `{cidr,reason,durationHours:number|null}` → `{ban}` (201), admin/security only. Duration is positive and at most 8,760 hours; null is indefinite. IPv4/IPv6 host bits are canonicalized. IPv4-mapped IPv6 inputs with prefix 96–128 are converted to IPv4 with prefix minus 96 (for example, `::ffff:203.0.113.10/128` becomes `203.0.113.10/32`), matching ingress normalization. Broader mapped prefixes are rejected as ambiguous.
- `DELETE /security/bans/:id` → `{ok:true}`; releases rather than erases, admin/security only.
- `DELETE /security/sessions/:id` → `{ok:true}`; immediate revocation, admin/security only.
- `PATCH /brand` `{name,primary,secondary,accent}` → `{brand}`; admin only. Six-digit hex colors; black/white foreground chosen by maximal WCAG contrast (at least 4.5:1).
- `GET /releases` → `{releases:ReleaseRecord[]}` for authenticated users.

Unknown/unimplemented endpoint or method returns 404. No identity-provider connection/sending, business-record CRUD, payment, SIEM worker or federated-login success is simulated.

### Normalized records

Workspace fields are camelCase and match the frontend normalizer. Dates are ISO strings via JSON date serialization. Money output is numeric major units, with stored integer minor units and currency also returned where available. Read limits: business tables 500, workspace audit 100, sessions/bans 500, releases 100.

- Appointment: `id,customerId,customerName,customerEmail,serviceName,startsAt,endsAt,duration,status,amount,staffName` (customerId is the stored customer UUID; no staff assignment exists yet, so staffName is empty).
- Customer: `id,name,email,phone,joinedAt,status,visits,totalSpent` (visits is stored appointment count; totalSpent is paid invoice sum).
- Service: `id,name,description,category,duration,price,currency,active,bookings,revenue`; category currently General; revenue attribution is not implemented and returns null.
- Invoice: `id,number,customerName,customerEmail,serviceName,amount,currency,status,issuedAt,dueAt`; serviceName empty because line-item attribution is deferred.
- Audit: `id,timestamp,action,resource,outcome,correlationId,sourceIp,actorId,sessionId,sequence,hash,previousHash,metadata,actorName,actorEmail`.
- Ban: `id,cidr,reason,createdAt,expiresAt,releasedAt`; expiry can be null.
- Session: `id,userName,userAgent,sourceIp,createdAt,expiresAt,current`; never exposes token hashes or CSRF tokens through the workspace.
- Brand: `name,primary,secondary,accent,primaryForeground,secondaryForeground,accentForeground`.
- Provider: stored `id,name,type,status` only; no default provider records are seeded; schema only permits unconfigured state.
- Release: `id,version,description,commitSha,publishedAt`.

## Security boundaries and limitations

Application queries run in transactions with transaction-local tenant/challenge context, and pooled connections do not retain that context. Narrow SECURITY DEFINER functions allow only pre-auth lookup, ingress bans, initialization status and durable rate limits. App cannot update/delete/truncate audit events or mutate audit heads. Audit append is serialized per tenant; HMAC-SHA256 covers canonical event fields and previous hash. Independent heads detect newest-row deletion. A database owner can alter both the chain/head and schema; without an external immutable checkpoint, complete coordinated database rollback/reset cannot be detected. Key rotation and external anchoring are future work.

TOTP challenge TTL is 5 minutes with maximum 5 atomic attempts, bound to exact origin and IP. Successful counters are monotonically replay-protected under user locks; enrollment and successful login consume challenges. Sessions are random 256-bit opaque values stored as SHA-256 hashes, with an absolute 8-hour expiry. Auth rate limits are durable 15-minute windows (5 bootstrap/IP, 20 other auth/IP and 20 credentials/account). Opportunistic bounded cleanup removes stale auth counters and expired challenge state when subsequent auth traffic arrives; no unattended worker is claimed.

Phase 1 deliberately initializes exactly one tenant/admin per deployment, using a global bootstrap advisory lock and singleton tenant index; tables already enforce tenant RLS. User invitations, MFA recovery/reset, role-management UI, factor/key rotation, idle-timeout policy, federated auth, edge ban propagation and multi-tenant onboarding remain deferred. An administrator who bans their own ingress or revokes their final session must recover through deployment-operator access, not a bypass endpoint.

Browser CSV export uses `POST /api/v1/audit/export` with the same query filters, session cookie, exact Origin and X-KDT-CSRF. This avoids relying on Origin being sent for same-origin browser GETs. Guarded GET remains compatible for API clients supplying both required headers. Both methods append audit.export only after authorization.
