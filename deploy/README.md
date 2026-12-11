# Deployment

KOKO DID THAT is one Node.js process with **no runtime dependencies**. It serves
the generated `site/` directory and a small JSON API. Anything that can run
Node 20+ can run it.

| Target | Best for | Entry point |
| --- | --- | --- |
| **Docker Compose** | Reproducible hosts, easy rollback | `docker compose up -d --build` |
| **VPS / bare metal** | Full control, persistent logs | `sudo ./install.sh --vps` |
| **Hostinger Node app** | Managed hosting, Git deploys | [hostinger/README.md](../hostinger/README.md) |
| **Local** | Review and development | `npm start` |

---

## What gets deployed

```
server.js        HTTP server, security headers, APIs
lib/             logger (JSON + RFC 5424 syslog), social aggregation
content/         curated social fallback
site/            generated HTML, CSS, JS, fonts, images
package.json     metadata and scripts (no dependencies)
```

`site/` is generated from `src/` by `npm run build` and is committed, so a
deployment never depends on a build step succeeding. The Docker image rebuilds
it in a separate stage anyway, which keeps the image honest.

---

## Docker Compose

```bash
cp .env.example .env
# set IP_HASH_SALT, ALLOWED_ORIGIN, ENABLE_HSTS and any social/syslog values
docker compose up -d --build
curl http://127.0.0.1:8080/healthz
```

The stack is deliberately small and locked down:

- binds to `127.0.0.1` by default; nginx terminates TLS
- `read_only: true` root filesystem, `tmpfs` for `/tmp`
- `cap_drop: ALL`, `no-new-privileges`
- non-root `node` user
- named volumes for logs and consented analytics counters
- health check against `/healthz`

Put a reverse proxy in front. [`nginx.conf`](nginx.conf) is a working template
with TLS 1.2/1.3, HSTS, OCSP stapling, gzip and a 1 MB request limit.

## VPS with systemd

```bash
sudo ./install.sh --vps --domain kokodidthat.com --email ops@kokodidthat.com
```

The installer:

1. installs Node 22 from NodeSource when missing
2. creates the `koko` system account and `/opt/koko-did-that`
3. copies the app (`site/`, `lib/`, `content/`, `server.js`)
4. writes `/etc/koko-did-that/koko.env` with mode `0640` and a random
   `IP_HASH_SALT`
5. installs the hardened unit from [`koko-did-that.service`](koko-did-that.service)
6. configures nginx and a Let's Encrypt certificate when a domain is given
7. verifies `/healthz`

The unit runs with `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`,
`ProtectProc=invisible`, a system-call allow-list, an empty capability set and
a read-only application tree. Only `/var/log/koko-did-that` and
`/var/lib/koko-did-that` are writable.

Useful commands:

```bash
systemctl status koko-did-that
journalctl -u koko-did-that -f
curl -s localhost:8080/healthz | jq
```

To upgrade: `git pull`, then re-run the installer. It replaces the application
tree and keeps the environment file.

## Hostinger

See [hostinger/README.md](../hostinger/README.md). Short version: deploy the
repository from GitHub, framework preset **Other**, build command
`npm run build`, entry file `server.js`, Node 22, then add environment
variables in the dashboard.

## Behind a proxy

Set `TRUST_PROXY=1` so client IPs come from `X-Forwarded-For`. Set
`ALLOWED_ORIGIN` to the exact public origin so the form endpoints reject
cross-site posts. Enable `ENABLE_HSTS=1` only after TLS is live.

## Logs and SIEM

The app writes one JSON object per line to stdout and, when `LOG_DIR` is set,
to `app-YYYY-MM-DD.log`. Every line carries `ts`, `level`, `event`, `requestId`
and, where relevant, a hashed client IP.

Forwarding to a SIEM is configured with environment variables:

```ini
SYSLOG_HOST=siem.internal
SYSLOG_PORT=6514
SYSLOG_PROTO=tls
SYSLOG_FACILITY=local0
SYSLOG_TLS_REJECT=1
```

`udp`, `tcp` and `tls` are supported; TLS verifies the collector certificate by
default. Messages are RFC 5424 with structured data, so Splunk, Sentinel,
QRadar, Wazuh, Graylog and rsyslog can parse them without custom regexes.

## Optional analytics

Microsoft Clarity and PostHog are off unless configured. Set any of the
following in the environment file and restart:

```ini
CLARITY_PROJECT_ID=your-clarity-project-id
POSTHOG_KEY=phc_your_public_project_key
POSTHOG_HOST=https://us.i.posthog.com
```

Use `https://eu.i.posthog.com` for PostHog Cloud EU, or your own ingestion
origin for a self-hosted PostHog. The server exposes the public identifiers at
`/api/config`; the browser loads either vendor only after the visitor grants
analytics consent, and the content security policy opens only the configured
origins. Removing the values and restarting disables both again.

## Backups

State is small and mostly regenerable:

- `site/` — in Git, rebuild with `npm run build`
- `content/social.json` — in Git
- `/var/lib/koko-did-that` — consented analytics counters and rate-limit state
- `/var/log/koko-did-that` — operational logs; ship them, do not treat the disk
  as the archive

## Health and rollback

`GET /healthz` returns `{"status":"ok","uptime":…,"version":…}` with `200`, or
`503` when a dependency check fails. It exposes no secrets.

Rollback is a redeploy of the previous commit (`git checkout <sha> && sudo
./install.sh --vps`) or `docker compose up -d --build` from the previous tag.
Images are tagged `koko-did-that:latest`; tag releases explicitly if you need
several versions side by side.
