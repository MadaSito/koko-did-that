# KOKO portal deployment

Production runs independently on an operator-owned host: Next.js standalone on Node 22, PostgreSQL 17+, and Caddy TLS. Versions come from the lockfile. The Docker image uses conventional pinned `node:22.23.5-bookworm-slim`; Caddy is pinned `2.11.9-alpine`. PostgreSQL stays on maintained major 17. Tags are not immutable supply-chain digests: review updates and scan rebuilt images rather than assuming a forever-safe pin.

This record covers the KOKO portal deployment contract through **1.3.0**. Internal `aegis`/`aegisflow` names are retained for schema, environment and systemd compatibility; see [README.md](README.md). The installer generates independent secrets, writes a mode-600 environment file, and never starts services without an explicit `--action deploy`.

For step-by-step host installation, use the companion guides:

- [Hostinger deployment](DEPLOYMENT-HOSTINGER.md) — why the managed Node.js Web App plan is not compatible, and how to deploy on a Hostinger VPS.
- [VPS deployment](DEPLOYMENT-VPS.md) — provider-neutral Ubuntu/Debian host preparation, Docker Compose, DNS, firewall, backups, updates and monitoring.

## App image is not the full deployment

Publishing `Dockerfile` builds and launches only its final standalone application stage. It does **not** run `deploy/compose.yml`, create PostgreSQL, execute the migration tools job, start Caddy, or copy the development `.env.local` into production. The complete self-host deployment uses the Docker/VPS installer steps below. Never embed development credentials or a database in the app image to work around this boundary.

An app-only container host needs independently provisioned PostgreSQL 17+, reviewed migrations and a runtime `aegis_app` DSN, separate production encryption/audit/bootstrap secrets, exact HTTPS APP_ORIGIN and the authenticated forwarding infrastructure required by this application. Secrets are production process inputs, not build arguments. The managed database must remain disabled for this independent PostgreSQL implementation; no OAuth/storage switch is an appropriate fix.

Readiness at `/api/v1/health` intentionally fails when configuration, role/schema, trusted ingress or ban checks fail. The Dockerfile's internal health command supplies the authenticated proxy headers; an external hosting probe is separate and must satisfy the actual readiness contract. Supplying TRUSTED_PROXY_SECRET to the app alone does not configure an upstream proxy to send those headers. Do not return a fake 200, disable MFA or blindly trust X-Forwarded-For to make rollout appear successful. See `docs/architecture/DEPLOYMENT_FAILURE_2d08558.md` for the exact-version diagnosis.

## Configuration and trust boundary

Generate a protected `.env` using the checked-out `deploy/install.sh`. `AEGIS_ENCRYPTION_KEY` and `AEGIS_AUDIT_KEY` are distinct 32-byte secrets represented as 64 hex characters. The bootstrap token uses 48 random bytes, and the authenticated forwarding secret and both database passwords use independent 32-byte randomness. There are no default production passwords. `.env` and `.env.local` must stay git-ignored and outside container build context. `DATABASE_URL` is runtime-only role `aegis_app`; `MIGRATION_DATABASE_URL` is a separate role allowed to create/alter the restricted role and install schema/RLS. Neither administrator URL nor its password is passed to the app container.

`APP_ORIGIN` must be an exact origin without path, credentials, query, or fragment and must match `https://APP_DOMAIN` in production. Cookies default to `strict` (HttpOnly/Secure/Strict). `preview` is an explicit HTTPS embedding choice (Secure/None), not a weakened production default. `local` is HTTP loopback in nonproduction only (Lax/non-Secure); never use it for a public host.

Analytics is optional and fail-closed. Leave `GA4_MEASUREMENT_ID`, `CLARITY_PROJECT_ID`, `POSTHOG_KEY` and `POSTHOG_HOST` empty for a vendor-free deployment. When set, the values are read server-side at runtime and exposed only as public browser configuration; no vendor script loads before analytics consent. `LOG_LEVEL` accepts `debug`, `info`, `warn` or `error`. Production should normally use `info`; enable `debug` only for a bounded investigation because it increases log volume. Never put credentials or personal data in analytics identifiers or log fields.

Application logs are structured JSON on stdout. Route container logs or the systemd journal to the operator's syslog/SIEM collector over TLS; the portal deliberately bundles no hosted log vendor. Audit records are separate, append-only and hash-chained, and are exported only from the authenticated security centre with CSRF and Origin checks.

Production requires `TRUSTED_PROXY_SECRET`. The supplied Caddy config overwrites `X-Aegis-Proxy-Token` and `X-Aegis-Client-IP` from the actual peer. The app rejects untrusted ingress rather than accepting arbitrary `X-Forwarded-For`. Keep app port 3000 private. When placing another proxy/CDN before Caddy, configure an explicit trusted-peer policy and authenticated client-IP handling before enabling bans; otherwise the effective peer is the upstream proxy. Do not merely trust a browser-supplied header.

## Docker and VPS

1. Install Docker Engine and Compose v2 yourself. Optionally configure a rootless daemon; non-root app processes do not make a rootful Docker daemon rootless. Obtain and review source and its dependency lockfile.
2. Create DNS for the real production domain. Review your host firewall and cloud security group; permit TCP 80/443 for ACME/TLS and optionally UDP 443 for HTTP/3. No installer command modifies these policies.
3. Run `bash deploy/install.sh --method docker --domain app.example.com`. Replace the method with `vps` for an operator-prepared VPS. Generation and guidance do not start services.
4. Run `bash deploy/install.sh --method docker --action check` to validate protected configuration, Compose syntax, and Docker access without printing expanded secrets.
5. Run `bash deploy/install.sh --method docker --action deploy`. This builds the tools/runtime stages, starts PostgreSQL, runs an administrator migration job, and waits for service health. A failed migration prevents application rollout. The Compose dependency also requires the regular one-shot migration service to finish successfully; the migration checksum ledger makes repeated unchanged migrations safe.
6. Visit `/setup` over HTTPS with the deployment bootstrap token. Set a password of at least 12 characters, enroll TOTP, and confirm a six-digit code. The token alone never grants a session. Store the administrator's factor securely; recovery/reset tooling is not implemented in Phase 1. Remove obsolete token copies from your operational notes but retain a valid configured value while this runtime requires it.

Only Caddy publishes ports. PostgreSQL uses a persistent named volume on the internal database network; app/tools are non-root with all capabilities dropped, no-new-privileges, and read-only roots. App `/tmp` and `.next/cache` are writable tmpfs; in-memory cache is lost on restart. PostgreSQL needs a writable data volume. Its supplied numeric user expects official Debian image UID/GID 999; existing/bind volumes must be owned appropriately before startup. Caddy has writable persistent `/data` and `/config` volumes, binds unprivileged container ports 8080/8443, and needs no bind capability; the edge container uses the image's default user, whereas the application and migration tools are non-root.

Health polls `/api/v1/health`, which checks database availability/role/schema; it is not an MFA, backup, external-provider, or total-system security check. It has no session requirement, but the current authenticated proxy ingress and ban checks also apply. The Docker probe sends the private forwarding token with loopback client IP; a ban covering that probe IP can affect readiness. Database-check failure returns a generic 503, while proxy/ban denial returns 403.

For manual operation, prefix commands with `docker compose --env-file .env -f deploy/compose.yml`. Use `logs --tail=100 app migrate` for redacted request/migration logs and `ps` for status. Do not use unredacted `compose config`, dump `docker inspect` environments, or paste populated `.env` in support requests. Never run `down -v` unless intentionally deleting all database and certificate volumes.

## Bare metal: real prerequisites and installation

Bare metal supports Linux with systemd, a system-wide Node 22 executable, pnpm 10.18.0, PostgreSQL 17+, and a manually configured TLS reverse proxy. It is not a generic package-manager installer and does not support non-systemd hosts automatically. The application runs as dedicated system user `aegisflow`; PostgreSQL runs under its own service account. Compile/build on the same OS/CPU ABI as the target because Argon2 is a native Node dependency.

Generate with `bash deploy/install.sh --method bare-metal --domain app.example.com`. Local URLs default to `127.0.0.1:5432`; review them. In the PostgreSQL administrator console, create a dedicated migration administrator with a prompted password and create its owned database:

```sql
CREATE ROLE aegis_admin LOGIN NOSUPERUSER NOCREATEDB CREATEROLE;
\password aegis_admin
CREATE DATABASE aegisflow OWNER aegis_admin;
```

Use the generated administrator password at the prompt, not a literal in shell history. PostgreSQL 17 role-administration privileges are deployment-sensitive; if the dedicated role cannot maintain `aegis_app`, have the PostgreSQL administrator bootstrap/assign the required role-administration privileges or use an administrator DSN only for the isolated migration job. Do not weaken the runtime role. Configure SCRAM password authentication for loopback clients in `pg_hba.conf` and confirm server version 17+. Keep PostgreSQL off public interfaces. Migration creates/updates `aegis_app`, removes superuser/bypass privileges, installs migration checksums and RLS, and grants runtime access.

Run the following as the unprivileged build operator. Migration/release entrypoints explicitly load `.env.local` then `.env` without replacing existing process variables; this is application code, not implicit `tsx` behavior. Preparation creates separate systemd environment files. New secret generation requires `--domain`; subsequent checks/deploys reuse the protected generated file.

```sh
bash deploy/install.sh --method bare-metal --action check
bash deploy/prepare-bare-metal.sh --env /absolute/path/to/.env --output /absolute/path/to/new-artifacts
```

Review the generated runtime and tools artifacts and adjust `/usr/bin/node` and `/usr/local/bin/pnpm` in the supplied units to real system-wide paths. Do not use an executable under a user's home: `ProtectHome=yes` intentionally prevents it. Then run these explicit administrator commands only after substituting paths and reviewing the units:

```sh
sudo useradd --system --home /nonexistent --shell /usr/sbin/nologin aegisflow
sudo install -d -o root -g root -m 755 /opt/aegisflow /etc/aegisflow
sudo cp -a /absolute/path/to/new-artifacts/runtime /opt/aegisflow/current
sudo cp -a /absolute/path/to/new-artifacts/tools /opt/aegisflow/tools
sudo chown -R root:root /opt/aegisflow/current /opt/aegisflow/tools
sudo chmod -R a+rX /opt/aegisflow/current /opt/aegisflow/tools
sudo install -d -o aegisflow -g aegisflow -m 700 /opt/aegisflow/current/.next/cache
sudo install -o root -g root -m 600 /absolute/path/to/new-artifacts/runtime.env /etc/aegisflow/runtime.env
sudo install -o root -g root -m 600 /absolute/path/to/new-artifacts/migration.env /etc/aegisflow/migration.env
sudo install -o root -g root -m 644 deploy/systemd/aegisflow*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start aegisflow-migrate.service
sudo systemctl enable --now aegisflow.service
```

The root systemd manager reads mode-600 environment files and passes each service only its intended secrets. Files are not directly readable by the app user, but the same OS user can inspect its running processes; this is separation of process inputs, not resistance to a compromised host. `ProtectSystem=strict`, no capabilities, no-new-privileges, and private `/tmp` harden services. V8 needs executable memory, so MemoryDenyWriteExecute is deliberately not enabled. Node listens only on `127.0.0.1:3000` in the prepared environment.

Configure the local TLS proxy for `APP_DOMAIN` to upstream `127.0.0.1:3000` and overwrite the two authenticated client-IP headers. The Compose Caddyfile uses `app:3000` and 8080/8443; adapt upstream and ports for native Caddy instead of copying it unchanged. Store the proxy forwarding secret in a protected proxy-service environment file and pass only `APP_DOMAIN` and `TRUSTED_PROXY_SECRET`, not the application's full environment. Validate Caddy, start/reload it, and check the public TLS endpoint. The installer never makes these privileged changes automatically.

On upgrade, back up first; prepare a new artifact directory, stop app writes, replace reviewed runtime/tools artifacts atomically, restart `aegisflow-migrate.service`, then restart app. `RemainAfterExit=yes` does not rerun migration automatically after a code update; explicitly restart it. SQL migrations are forward-only; application rollback is safe only when the new schema is backward compatible.

## Deployment limits

No Helm/HA topology, automatic remote provisioning, live SIEM workers, public script download service, native apps, key rotation controller, secret vault integration, or production restore automation is claimed. Docker image/Compose startup and remote/native systemd deployment have not been exercised; a Docker daemon and production host are unavailable in this session. Installer syntax, protected secret generation, no-overwrite behavior and noninteractive usage were verified. CI is configured to generate an SBOM and scan images but execution has not been verified; images are not signed with Cosign.

## Release records and source exports

After an approved deployment and administrator bootstrap, record the release with `pnpm version:record 1.0.0 "KOKO portal launch"` from the source/tools working directory. Supply the normal runtime environment, `RELEASE_ADMIN_EMAIL` to select an initialized administrator, and optionally `RELEASE_COMMIT_SHA` with the full commit hash. This CLI uses `DATABASE_URL` for the restricted role and never migration credentials; it is an operator command, not a public write API. The separate tools image has the script/dependencies, while the minimal runtime deliberately does not. Never pass the full deployment `.env` to the app merely to run this command. Export reviewed committed source with `bash deploy/export-source.sh /secure/new-source.tar.gz HEAD`; the exporter rejects possible tracked credentials and does not commit, push, or back up databases.

## Verified implementation references

The standalone build copies traced server dependencies plus static/public assets and provides runtime `PORT`/`HOSTNAME` variables as documented by [Next.js output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output). The Node version was checked against the [official Node 22 Dockerfile](https://github.com/nodejs/docker-node/blob/main/22/bookworm-slim/Dockerfile). Caddy 2.11.9 and Trivy 0.76.2 were checked against their official [Caddy release](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) and [Trivy release](https://github.com/aquasecurity/trivy/releases/tag/v0.76.2) on 2026-11-26.
