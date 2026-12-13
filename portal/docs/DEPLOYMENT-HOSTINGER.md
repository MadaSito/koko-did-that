# Deploying the KOKO portal on Hostinger

This guide covers two different Hostinger products that are easy to confuse:

| Hostinger product | What it gives you | Can it run this portal? |
| --- | --- | --- |
| **Web/Cloud Hosting with a Node.js Web App** | Managed Next.js process, Git deploys, build logs, environment variables, automatic TLS | **No, not as built.** No PostgreSQL, and no supported way to supply the portal's authenticated proxy headers. |
| **VPS** | Root access, Docker, PostgreSQL, Caddy, persistent disks, firewalls | **Yes.** This is the supported Hostinger production path. |

The short answer: **use a Hostinger VPS for the portal.** A Hostinger Node.js Web App plan can host the separate marketing site in this repository, but it cannot host the client portal without architectural changes that would weaken the security model.

---

## 1. Why the managed Node.js Web App cannot run the portal

Hostinger's Node.js Web App product is a good managed runtime. The portal's requirements are simply larger than that product's boundary.

### 1.1 PostgreSQL is not available on Web or Cloud hosting

Hostinger's own database support page states that PostgreSQL requires VPS Hosting because Web and Cloud plans do not provide the required resources, configuration or permissions. The portal requires:

- PostgreSQL **17 or newer**.
- A dedicated `aegis_admin` migration role that can create and alter the restricted `aegis_app` runtime role.
- The `aegis` schema, row-level security policies, grants, functions and migration checksums.
- A persistent database that survives every deploy.

Hostinger's managed **Connect a database** wizard currently offers Supabase and MongoDB Atlas. That is not a drop-in replacement for this schema. The migration path creates roles and grants that a restricted managed database may not permit, and the portal would no longer be self-hosted if its primary database lived at a third-party provider.

### 1.2 The portal requires an authenticated reverse proxy

The portal is deliberately zero-trust at its ingress. In production it requires:

```text
TRUSTED_PROXY_SECRET=<random secret>
```

The trusted edge must overwrite these two request headers on every request:

```text
X-Aegis-Proxy-Token: <TRUSTED_PROXY_SECRET>
X-Aegis-Client-IP:   <verified client IP>
```

The application rejects a request when the token is missing or wrong, and it never trusts an arbitrary `X-Forwarded-For` header. This is what makes per-IP bans, rate limits, audit source addresses and the trusted-proxy boundary meaningful.

Hostinger's managed edge supplies `X-Forwarded-For` and `X-Real-IP`, but its documented configuration does not provide a way to inject the portal's custom `X-Aegis-Proxy-Token` header. The result is predictable:

- Without `TRUSTED_PROXY_SECRET`, production configuration fails closed.
- With the secret set but no header from Hostinger, every API request is rejected as `UNTRUSTED_PROXY`.
- Disabling the check or trusting arbitrary forwarding headers would remove a core security control. That is not an acceptable workaround.

### 1.3 Other managed-host limits

These are secondary, but they matter for operations:

- No custom daemons, systemd units or host-level log collector.
- No Docker or PostgreSQL service on the same plan.
- The filesystem is replaced on deploy, so host-local files are not durable.
- Native dependencies such as Argon2 must match the build and runtime ABI. Hostinger builds on its own Node 22 image, which usually works, but it is another variable outside your control.
- Database migrations need a separate administrator connection and a release step that the managed Node.js build does not provide.

### 1.4 What would have to change

A managed-host version would need all of the following:

1. An external PostgreSQL service with permission to create roles, schemas and RLS policies.
2. A platform adapter or edge worker that authenticates every request and injects the two trusted headers.
3. A migration runner outside the web process.
4. A security review of the new trust boundary.

That is a different architecture, not a Hostinger setting. It also conflicts with the project requirement that the application remain self-hosted. Use the VPS path instead.

---

## 2. What still works on a managed Node.js Web App

You can use a Hostinger Node.js Web App for the **marketing site** at the repository root. That site is a separate, dependency-free Node process and is documented in [`../../hostinger/README.md`](../../hostinger/README.md).

A practical split is:

| Hostname | Workload | Hostinger product |
| --- | --- | --- |
| `www.kokodidthat.com` | Marketing site, journal, legal pages | Web/Cloud Node.js Web App |
| `portal.kokodidthat.com` | Client portal, PostgreSQL, audit, payments | VPS with Docker Compose |

Do not point the portal hostname at the managed Node.js app. It will build, but it will not become a usable portal.

### 2.1 Build-only validation on the managed plan

If you want to confirm that the Next.js build itself succeeds on Hostinger, use these settings. This is a build check, **not a production deployment**.

| Setting | Value |
| --- | --- |
| Repository | `MadaSito/koko-did-that` |
| Branch | `main` |
| Root directory | `portal` |
| Framework preset | Next.js |
| Node.js version | 22 |
| Package manager | pnpm |
| Build command | `pnpm build` |
| Output directory | `.next` |
| Entry file | Ignored for Next.js by Hostinger |
| Environment variables | See below |

Set the environment variables from [`../.env.example`](../.env.example), at minimum:

```text
NODE_ENV=production
APP_DOMAIN=portal.example.com
APP_ORIGIN=https://portal.example.com
SESSION_COOKIE_MODE=strict
DATABASE_URL=postgresql://aegis_app:...@HOST:5432/aegisflow
AEGIS_ENCRYPTION_KEY=<64 hex characters>
AEGIS_AUDIT_KEY=<different 64 hex characters>
BOOTSTRAP_TOKEN=<at least 64 hex characters>
TRUSTED_PROXY_SECRET=<at least 64 hex characters>
NEXT_TELEMETRY_DISABLED=1
LOG_LEVEL=info
```

Do not put real production secrets into a build-only experiment. The build can pass while the runtime fails at the database, configuration or proxy boundary. That is expected; it is not a Hostinger bug.

---

## 3. Supported Hostinger deployment: VPS

The rest of this guide is the supported production path. It uses the repository's Docker Compose stack: Next.js standalone, PostgreSQL 17, a one-shot migration job and Caddy TLS. The application and migration containers run as non-root with dropped capabilities and read-only roots.

### 3.1 Choose the VPS

Recommended baseline:

| Resource | Minimum | Recommended |
| --- | --- | --- |
| CPU | 2 vCPU | 2–4 vCPU |
| RAM | 4 GB | 8 GB |
| Disk | 40 GB SSD | 80 GB SSD or more |
| OS | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS |

The Next.js build and PostgreSQL both need memory. A 1–2 GB host may fail during `pnpm build` or run out of memory during normal use. If you must start smaller, add a 2 GB swap file before deploying and expect slower builds.

Hostinger's **Ubuntu with Docker** VPS template is the fastest start. If you choose a plain Ubuntu template, install Docker in section 3.4.

### 3.2 Create the VPS and point DNS

1. In hPanel, open **VPS** and create a server.
2. Choose **Ubuntu 24.04 LTS** or the **Ubuntu with Docker** application template.
3. Add your SSH public key during creation if the panel offers it. Otherwise, set a strong root password and replace it with a key immediately.
4. Note the public IPv4 address and, if assigned, the IPv6 address.
5. In **Domains → DNS Zone**, create an `A` record:

   ```text
   Type: A
   Name: portal
   Points to: <VPS IPv4>
   TTL: 300
   ```

   If you use IPv6, add an `AAAA` record pointing to the VPS IPv6 address.
6. Wait for propagation and verify from your workstation:

   ```bash
   dig +short portal.example.com
   ```

   The answer must be the VPS address before Caddy can issue a certificate.

If your domain's DNS is managed outside Hostinger, create the same record at that provider.

### 3.3 First login and host hardening

Connect as the initial user. Hostinger's Ubuntu template usually gives you `root`; the Docker template may give you a sudo user.

```bash
ssh root@<VPS_IP>
```

Create a non-root deployment user:

```bash
adduser deploy
usermod -aG sudo deploy
```

Copy your SSH key to the new user, then test a new session **before** disabling root login:

```bash
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

From your workstation:

```bash
ssh deploy@<VPS_IP>
sudo -v
```

Only after that session works, optionally harden SSH:

```bash
sudo sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sudo sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo systemctl reload ssh
```

Keep an existing session open until you have confirmed a second session works. Do not lock yourself out.

Set the timezone to UTC so logs, audit timestamps and backup schedules line up:

```bash
sudo timedatectl set-timezone UTC
```

Enable automatic security updates:

```bash
sudo apt-get update
sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

### 3.4 Install Docker (skip if using the Docker template)

If `docker --version` and `docker compose version` already work, skip this section.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git

sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin

sudo systemctl enable --now docker
sudo usermod -aG docker deploy
```

Log out and back in, or run `newgrp docker`, then verify:

```bash
docker run --rm hello-world
docker compose version
```

For Debian instead of Ubuntu, replace `linux/ubuntu` with `linux/debian` and use the Debian codename from `/etc/os-release`.

### 3.5 Firewall

Open only SSH and the web ports. Do this in **both** places if your Hostinger plan has a managed firewall:

1. **Hostinger hPanel → VPS → Firewall**: allow TCP 22 (restrict to your own IP if possible), TCP 80, TCP 443 and optionally UDP 443.
2. **Host UFW**:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo ufw status verbose
```

If you changed the SSH port, allow that port instead of 22 before enabling UFW. Keep the current SSH session open until you have verified a new one.

Do **not** open ports 3000 or 5432. The Compose stack publishes only Caddy's 80/443. PostgreSQL and the application stay on private Docker networks.

> Docker publishes ports through its own iptables rules, which can bypass some UFW input rules. This stack does not publish the database or app ports, so the only externally reachable service is Caddy. If you add another published port later, add an explicit `DOCKER-USER` rule or do not publish it.

### 3.6 Add swap on a smaller VPS

Skip this on an 8 GB host. On a 4 GB host, 2 GB of swap prevents a build-time out-of-memory kill:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

### 3.7 Get the code

```bash
sudo install -d -o deploy -g deploy /opt/koko-did-that
git clone https://github.com/MadaSito/koko-did-that.git /opt/koko-did-that
cd /opt/koko-did-that/portal
```

If the repository is private, configure a GitHub deploy key or a fine-grained personal access token with read-only repository access. Do not put a token in the clone URL in shell history.

Confirm you are on the release commit you intend to run:

```bash
git log --oneline -5
```

### 3.8 Generate the protected configuration

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --domain portal.example.com
```

This creates `.env` with mode `600` and independent random values for:

- PostgreSQL administrator and `aegis_app` passwords
- `AEGIS_ENCRYPTION_KEY`
- `AEGIS_AUDIT_KEY`
- `BOOTSTRAP_TOKEN`
- `TRUSTED_PROXY_SECRET`

It does not print the secrets and does not overwrite an existing `.env`. If the file already exists, the command reports that and exits without changing it.

Review the non-secret settings:

```bash
sudo -u deploy grep -E '^(APP_DOMAIN|APP_ORIGIN|SESSION_COOKIE_MODE|NODE_ENV|LOG_LEVEL)=' .env
```

Expected:

```text
APP_DOMAIN=portal.example.com
APP_ORIGIN=https://portal.example.com
SESSION_COOKIE_MODE=strict
NODE_ENV=production
LOG_LEVEL=info
```

Optional analytics can be added later by editing `.env` and redeploying:

```text
GA4_MEASUREMENT_ID=
CLARITY_PROJECT_ID=
POSTHOG_KEY=
POSTHOG_HOST=https://us.i.posthog.com
```

Leave them blank to disable analytics completely.

### 3.9 Validate before deploying

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --action check
```

The check verifies:

- `.env` exists and is mode `600`.
- Required variables are present.
- Encryption and audit keys are 64 hex characters and different.
- The runtime URL uses `aegis_app`, not the administrator role.
- `APP_ORIGIN` exactly matches `https://APP_DOMAIN`.
- Compose syntax is valid and the Docker daemon is reachable.

If it reports a permission error on the Docker socket, your user is not in the `docker` group yet. Re-login or run `newgrp docker`.

### 3.10 Deploy

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --action deploy
```

The sequence is deliberate:

1. Build the `tools` and runtime images.
2. Start PostgreSQL and wait for its health check.
3. Run the one-shot migration job with `MIGRATION_DATABASE_URL`.
4. Start the application and Caddy only after migration succeeds.
5. Wait for the application health check.

A failed migration stops the rollout. Do not work around it by starting the app against an unmigrated database.

The first build typically takes several minutes. If it is killed for memory, confirm swap is active and re-run; if it still fails, move to a larger VPS.

### 3.11 Verify the stack

```bash
cd /opt/koko-did-that/portal
docker compose --env-file .env -f deploy/compose.yml ps
docker compose --env-file .env -f deploy/compose.yml logs --tail=100 app caddy
```

Expected: `postgres`, `app` and `caddy` are running; `migrate` exited successfully. Then:

```bash
curl -fsS https://portal.example.com/api/v1/health
```

Expected JSON begins with:

```json
{"status":"ok","database":"ready", ...}
```

If this returns `403`, the request did not arrive through Caddy with the correct `X-Aegis-Proxy-Token`. Check that you are using the public HTTPS hostname, not the container port, and inspect the Caddy and app logs.

Check TLS:

```bash
curl -I https://portal.example.com
```

Caddy obtains and renews the certificate automatically once DNS points at the VPS and ports 80/443 are reachable.

### 3.12 First-run setup

1. Open `https://portal.example.com/setup`.
2. Retrieve the bootstrap token from the protected environment file:

   ```bash
   cd /opt/koko-did-that/portal
   sudo sed -n 's/^BOOTSTRAP_TOKEN=//p' .env
   ```

   Treat this value as a password. Do not paste it into chat, tickets or shell history on a shared host. Clear your terminal scrollback after use.
3. Create the first administrator with a password of at least 12 characters.
4. Enrol the authenticator and confirm a six-digit code.
5. Sign in at `https://portal.example.com/signin`.

The token alone never creates a session. Local accounts always require TOTP.

After setup:

- Set the workspace name, brand and support contact in the admin settings.
- Configure **Communications → Transports** with SMTP or Microsoft Graph, primary and secondary, and send a test message.
- Configure Stripe and Ziina in **Commerce**, including the webhook secrets.
- Review **Security → Audit** and confirm events are being written.
- Add staff accounts with first name, last name, preferred name and the least-privilege role they need.
- Publish at least one category and service before sharing `/order`.

### 3.13 Hostinger-specific notes

**Hostinger Email SMTP.** If you use a Hostinger mailbox for transactional mail, the usual settings are `smtp.hostinger.com` with port `465` (implicit TLS) or `587` (STARTTLS), your full email address as the username, and the mailbox password. Confirm the current values in Hostinger's email settings before saving. For higher-volume transactional mail, use a dedicated provider or Microsoft Graph.

**Port 25.** Many VPS providers block outbound port 25. Use 465/587 or Microsoft Graph. Do not design around port 25.

**SPF, DKIM and DMARC.** Add the records your email provider requires. Without them, quote, invoice and receipt email will be more likely to land in spam. This is separate from the portal's SMTP configuration.

**Hostinger snapshots.** Take a VPS snapshot before upgrades if your plan includes them. A snapshot is not a substitute for a database dump and an offline copy of `.env`.

**Hostinger managed firewall.** If the hPanel firewall is enabled, allow 80/443 there as well as in UFW. A blocked port 80 prevents Caddy's HTTP challenge and the certificate will not issue.

**Do not put a CDN in front without changing the trust model.** Caddy sets `X-Aegis-Client-IP` from the TCP peer. If you place Cloudflare or another proxy in front, Caddy sees the proxy, not the visitor. Configure explicit trusted proxies and client-IP handling first, or keep the DNS record grey-cloud/direct.

---

## 4. Operations on the Hostinger VPS

### 4.1 Logs

```bash
cd /opt/koko-did-that/portal
docker compose --env-file .env -f deploy/compose.yml logs -f --tail=200 app
docker compose --env-file .env -f deploy/compose.yml logs -f --tail=200 caddy
```

Application logs are structured JSON on stdout. They include request correlation IDs, status classes, durations and source IPs, but not bodies, cookies, tokens, email addresses or database error text.

To forward logs to a SIEM or syslog server, run a TLS-capable collector on the VPS and read Docker's log stream. Options include Vector, Fluent Bit, rsyslog with TLS, or your cloud logging agent. Terminate TLS at the collector, restrict egress, and monitor delivery failures. The portal's audit centre is separate: it stores append-only, HMAC-chained audit events in PostgreSQL and can export CSV or JSON. Do not treat a collector dashboard as proof that audit delivery succeeded.

### 4.2 Backups

Back up three things:

1. **PostgreSQL** with `pg_dump`.
2. **`.env`** (contains the encryption, audit and bootstrap secrets).
3. **Caddy volumes** if you want to avoid re-issuing certificates; they are recreatable.

Example database dump:

```bash
cd /opt/koko-did-that/portal
sudo install -d -m 700 /var/backups/koko
docker compose --env-file .env -f deploy/compose.yml exec -T postgres \
  sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "/var/backups/koko/aegisflow-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Copy the dump and a protected copy of `.env` off the VPS. Encrypt them at rest. Losing `AEGIS_ENCRYPTION_KEY` makes stored authenticator seeds and provider credentials unrecoverable; losing `AEGIS_AUDIT_KEY` breaks audit-chain verification.

Test a restore on a separate database before relying on the backup. The application also has a backup and restore centre for tenant data; use it for portable exports, but keep the PostgreSQL dump for disaster recovery.

### 4.3 Updates

```bash
cd /opt/koko-did-that
git fetch --prune
git checkout main
git pull --ff-only
cd portal
bash deploy/install.sh --method vps --action check
bash deploy/install.sh --method vps --action deploy
```

The deploy rebuilds images, runs forward-only migrations, and only then starts the new app. Read `CHANGELOG.md` before upgrading. Back up first.

Rollback is a code rollback, not a database rollback:

```bash
cd /opt/koko-did-that
git checkout <previous-reviewed-commit>
cd portal
bash deploy/install.sh --method vps --action deploy
```

Only roll back to a commit whose schema is backward compatible with the current database. SQL migrations are forward-only.

### 4.4 Resource monitoring

```bash
docker stats
df -h
free -h
```

Set an uptime monitor against `https://portal.example.com/api/v1/health`. Alert on non-200 responses and on disk usage above 80%. PostgreSQL data and Docker images grow over time; prune unused images only after confirming the running stack:

```bash
docker image prune -f
```

Do not run `docker compose down -v` unless you intend to delete the database and certificate volumes.

---

## 5. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Build killed, exit 137 | Out of memory | Add swap, use a larger VPS, or build on a machine with more RAM. |
| `permission denied` on Docker socket | User not in `docker` group | Re-login or `newgrp docker`; verify with `docker info`. |
| Caddy cannot obtain certificate | DNS not pointing at VPS, or ports 80/443 blocked | Check `dig`, Hostinger firewall and UFW; Caddy needs inbound 80 for HTTP-01. |
| `502` from Caddy | App not healthy or not started | `docker compose ps`; inspect app logs; confirm migration succeeded. |
| `/api/v1/health` returns `403` | Request bypassed Caddy or proxy secret mismatch | Use the HTTPS hostname; check `TRUSTED_PROXY_SECRET` in `.env` and Caddy container environment. |
| `CONFIG_MISSING` in logs | Required environment variable absent | Compare `.env` with `deploy/install.sh` output; do not start with a partial file. |
| `password authentication failed` | Database volume created with different passwords | Restore the matching `.env`, or recreate the database only after backing up. Changing `.env` passwords does not change an existing PostgreSQL role automatically. |
| Email test fails | SMTP port blocked, wrong TLS mode, or bad credentials | Try 465 implicit TLS or 587 STARTTLS; check provider SPF/DKIM; use Microsoft Graph if SMTP is blocked. |
| Setup page says token invalid | Wrong token or stale `.env` | Read the current `BOOTSTRAP_TOKEN` from `.env`; do not reuse a token from an older deployment. |
| Disk fills up | Docker images, logs or database growth | Check `df -h`, `docker system df`; prune unused images; archive old backups off-host. |

---

## 6. Security checklist

- [ ] DNS points only at the intended VPS.
- [ ] SSH key authentication is enabled; root password login is disabled after verification.
- [ ] Hostinger firewall and UFW allow only 22, 80 and 443.
- [ ] Ports 3000 and 5432 are not published.
- [ ] `.env` is mode 600 and owned by the deployment user.
- [ ] `.env` is backed up offline and encrypted, separately from database dumps.
- [ ] `AEGIS_ENCRYPTION_KEY` and `AEGIS_AUDIT_KEY` are different 64-hex values.
- [ ] `SESSION_COOKIE_MODE=strict` and `APP_ORIGIN` is the exact HTTPS origin.
- [ ] TLS certificate is valid and auto-renewing.
- [ ] Local administrator MFA is enrolled before any customer data is added.
- [ ] Email transports are tested with primary and secondary failover.
- [ ] Stripe and Ziina webhook secrets are configured and verified.
- [ ] Audit chain verification succeeds.
- [ ] Logs are collected off-host or retained according to policy.
- [ ] Backups are tested by restoring to a separate database.
- [ ] Unattended security updates are enabled.
- [ ] A release rollback commit is recorded before each upgrade.

---

## 7. Related documents

- [Portal README](../README.md) — capabilities, security model and configuration.
- [Deployment runbook](DEPLOYMENT.md) — Docker, bare metal, systemd and operational boundaries.
- [VPS deployment guide](DEPLOYMENT-VPS.md) — provider-neutral VPS instructions.
- [Backup and restore](BACKUP_RESTORE.md) — archive format and restore validation.
- [Marketing site Hostinger guide](../../hostinger/README.md) — the separate static/Node marketing site.
