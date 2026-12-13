# Deploying the KOKO portal on a VPS

This guide is provider-neutral. It works on Hostinger VPS, Hetzner, DigitalOcean, Linode, AWS Lightsail, Azure, a private VMware host or any other Linux VPS where you have root access. The recommended path is Docker Compose with the repository's pinned PostgreSQL 17 and Caddy images. A native systemd alternative is described at the end for operators who cannot run Docker.

The portal is self-hosted. It does not require an external agent runtime, hosted OAuth, a hosted identity provider, a hosted document service or a third-party database. You need a domain, a TLS certificate (Caddy obtains it automatically), and a host with persistent storage.

---

## 1. What you are deploying

| Component | Image / runtime | Exposure |
| --- | --- | --- |
| Next.js portal | `node:22.23.5-bookworm-slim`, standalone output, non-root | Private Docker network only |
| PostgreSQL | `postgres:17-bookworm`, non-root numeric user | Private Docker network only |
| Migration job | Same Node 22 tools image, one-shot | Private Docker network only |
| Caddy | `caddy:2.11.9-alpine` | Public TCP 80/443 and optional UDP 443 |

Caddy terminates TLS, adds HSTS and security headers, and overwrites the two authenticated forwarding headers the application requires. The app never trusts arbitrary `X-Forwarded-For` values.

The stack is defined in [`deploy/compose.yml`](../deploy/compose.yml) and [`deploy/Caddyfile`](../deploy/Caddyfile). The installer is [`deploy/install.sh`](../deploy/install.sh).

### 1.1 Sizing

| Resource | Minimum | Recommended |
| --- | --- | --- |
| CPU | 2 vCPU | 2–4 vCPU |
| RAM | 4 GB | 8 GB |
| Disk | 40 GB SSD | 80 GB SSD or more |
| OS | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS |

The image build compiles the Next.js app and installs native Argon2 bindings. A 1–2 GB host can be killed by the build or by PostgreSQL under load. If you must use 4 GB, add 2 GB of swap. If you expect many concurrent customers, backups and audit exports, choose 8 GB.

### 1.2 Ports and outbound access

Inbound:

- TCP 22 for SSH, restricted to your administration IP where possible.
- TCP 80 for ACME HTTP-01 and HTTP-to-HTTPS redirect.
- TCP 443 for HTTPS.
- UDP 443 optional for HTTP/3.

Outbound:

- TCP 443 for package builds, container pulls, OIDC discovery, Microsoft Graph, Stripe and Ziina.
- TCP 587 or 465 for SMTP if you use SMTP rather than Microsoft Graph.
- DNS resolution.

Do not expose 3000 or 5432. The Compose stack does not publish them.

---

## 2. Prepare the host

### 2.1 Create the server

Create an Ubuntu 24.04 LTS server with your provider. Add your SSH public key during creation. If the provider only offers a root password, use it once to add a key and then disable password login.

Note the public IPv4 address and, if assigned, the IPv6 address.

### 2.2 Point DNS at the server

At your DNS provider, create:

```text
Type: A
Name: portal
Value: <server IPv4>
TTL: 300
```

If you use IPv6:

```text
Type: AAAA
Name: portal
Value: <server IPv6>
TTL: 300
```

The hostname must resolve to this server before Caddy can issue a certificate. Verify from your workstation:

```bash
dig +short portal.example.com
```

Do not put a CDN or another reverse proxy in front of Caddy unless you have configured trusted-proxy handling. Caddy sets the portal's client IP from the TCP peer; a CDN in front would make every visitor look like the CDN. See section 7.4.

### 2.3 First login

```bash
ssh root@<server-ip>
```

Create a non-root user:

```bash
adduser deploy
usermod -aG sudo deploy
```

Copy your SSH key:

```bash
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

Test a new session before changing SSH configuration:

```bash
ssh deploy@<server-ip>
sudo -v
```

Then optionally harden SSH:

```bash
sudo sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sudo sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo systemctl reload ssh
```

Keep the existing session open until the new one is confirmed. If your provider uses a non-standard SSH port or a different SSH service name, adapt the commands.

Set UTC and enable security updates:

```bash
sudo timedatectl set-timezone UTC
sudo apt-get update
sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

### 2.4 Firewall

Use both the provider's cloud firewall (if any) and the host firewall. Allow SSH first, then web ports.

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

If you changed the SSH port, allow that port instead of 22. If your provider has a security group, add the same rules there. A cloud firewall that blocks 80 will prevent certificate issuance even if UFW is open.

Docker publishes ports through its own iptables rules. This stack publishes only Caddy's 80/443, so the database and app remain private. If you add another published port later, add an explicit `DOCKER-USER` rule or avoid publishing it.

### 2.5 Swap on a 4 GB host

Skip this on an 8 GB host.

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

Swap is a build-time safety net, not a substitute for adequate RAM.

---

## 3. Install Docker Engine and Compose

Skip this section if `docker --version` and `docker compose version` already work, for example on a provider's Docker template.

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

For Debian, replace `linux/ubuntu` with `linux/debian` and use the Debian codename. For RHEL-derived distributions, follow Docker's official instructions for that distribution instead of these apt commands.

### 3.1 Optional: rootless Docker

A rootless Docker daemon reduces the impact of a daemon compromise, but it adds setup complexity and is not required by the application. The app and migration containers already run as non-root with dropped capabilities. If you choose rootless Docker, follow Docker's rootless installation guide and confirm that `docker compose` works for the `deploy` user before continuing.

---

## 4. Deploy the portal

### 4.1 Get the code

```bash
sudo install -d -o deploy -g deploy /opt/koko-did-that
git clone https://github.com/MadaSito/koko-did-that.git /opt/koko-did-that
cd /opt/koko-did-that/portal
```

For a private fork, use a read-only deploy key or a fine-grained token. Do not embed a token in the clone URL in shell history.

Confirm the commit:

```bash
git log --oneline -5
```

### 4.2 Generate secrets

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --domain portal.example.com
```

The installer:

- Refuses to overwrite an existing `.env`.
- Refuses a symlinked environment file.
- Creates `.env` with mode `600`.
- Generates independent PostgreSQL administrator and `aegis_app` passwords.
- Generates independent 32-byte encryption and audit keys.
- Generates a 48-byte bootstrap token and a 32-byte proxy secret.
- Sets `APP_ORIGIN=https://<domain>` and `SESSION_COOKIE_MODE=strict`.
- Prints guidance, not secret values.

If you prefer to manage secrets in a vault, create `.env` yourself from [`../.env.example`](../.env.example), but every value must be strong and independent. Do not reuse the database administrator password for the runtime role.

### 4.3 Review the configuration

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

Optional analytics:

```text
GA4_MEASUREMENT_ID=
CLARITY_PROJECT_ID=
POSTHOG_KEY=
POSTHOG_HOST=https://us.i.posthog.com
```

Leave blank to disable each vendor. Analytics is consent-gated and no vendor script loads before an affirmative choice.

### 4.4 Validate

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --action check
```

This checks file permissions, required values, key format, role separation, origin consistency, Compose syntax and Docker access. It does not start services.

### 4.5 Deploy

```bash
cd /opt/koko-did-that/portal
bash deploy/install.sh --method vps --action deploy
```

The deploy:

1. Builds the `tools` and `runtime` stages.
2. Starts PostgreSQL and waits for `pg_isready`.
3. Runs the migration job with `MIGRATION_DATABASE_URL`.
4. Starts the app only after migration succeeds.
5. Starts Caddy and waits for health.

If the build is killed for memory, confirm swap and retry. If migration fails, read the migration logs; do not start the app manually against a partially migrated database.

### 4.6 Verify

```bash
cd /opt/koko-did-that/portal
docker compose --env-file .env -f deploy/compose.yml ps
docker compose --env-file .env -f deploy/compose.yml logs --tail=100 app caddy
curl -fsS https://portal.example.com/api/v1/health
```

Expected: `postgres`, `app` and `caddy` running; `migrate` exited 0; health returns `{"status":"ok","database":"ready", ...}`.

Check TLS:

```bash
curl -I https://portal.example.com
```

Caddy obtains and renews the certificate automatically. Certificate data is stored in the `caddy_data` volume.

### 4.7 First-run setup

1. Open `https://portal.example.com/setup`.
2. Read the bootstrap token from `.env`:

   ```bash
   cd /opt/koko-did-that/portal
   sudo sed -n 's/^BOOTSTRAP_TOKEN=//p' .env
   ```

   Do not paste it into chat, tickets or a shared terminal. Clear scrollback after use.
3. Create the first administrator with a password of at least 12 characters.
4. Enrol TOTP and confirm a six-digit code.
5. Sign in at `/signin`.

The bootstrap token alone never grants a session. Local accounts require a second factor.

### 4.8 Post-install configuration

In the admin workspace:

- **Brand**: workspace name, logo, colours, support contact.
- **Catalog**: categories, services, prices, images and descriptions.
- **Booking**: intervals, availability, deposit rules.
- **Communications**: primary and secondary SMTP or Microsoft Graph transports; send a test message.
- **Commerce**: Stripe and Ziina credentials and webhook secrets.
- **Users & identity**: staff accounts, roles, Entra ID/Google/OIDC configuration if needed.
- **Security**: review the audit centre, verify the audit chain, configure bans and session policy.
- **Experience**: login slides, announcements, locales and email templates.
- **Backups**: schedule external backups and retention.

Payment webhook URLs:

```text
https://portal.example.com/api/v1/public/payments/stripe/webhook
https://portal.example.com/api/v1/public/payments/ziina/webhook
```

Use the exact URLs shown in the admin screen if they differ in a future release. Configure the signing secrets in the admin UI, not in source control.

SSO callback pattern:

```text
https://portal.example.com/api/v1/auth/sso/callback
```

Federated sign-in stays disabled until you save provider credentials and verify token validation. Local accounts remain available with mandatory TOTP.

---

## 5. Operations

### 5.1 Logs

```bash
cd /opt/koko-did-that/portal
docker compose --env-file .env -f deploy/compose.yml logs -f --tail=200 app
docker compose --env-file .env -f deploy/compose.yml logs -f --tail=200 caddy
```

Application logs are structured JSON on stdout. They contain request correlation IDs, method, route label, status class, duration and source IP. They do not contain request bodies, cookies, tokens, email addresses or raw database errors.

For a SIEM or syslog server, run a TLS-capable collector on the host and read Docker's log stream. Options include Vector, Fluent Bit, rsyslog with TLS, or a cloud agent. Terminate TLS at the collector, restrict egress, authenticate both ends where supported, and alert on delivery failures. The audit centre is a separate append-only, HMAC-chained store in PostgreSQL; it is not replaced by shipping stdout logs.

### 5.2 Backups

Back up:

1. PostgreSQL with `pg_dump`.
2. `.env` with all encryption, audit, bootstrap and proxy secrets.
3. Optionally Caddy's volumes; certificates can be reissued.

```bash
cd /opt/koko-did-that/portal
sudo install -d -m 700 /var/backups/koko
docker compose --env-file .env -f deploy/compose.yml exec -T postgres \
  sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "/var/backups/koko/aegisflow-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Copy the dump and an encrypted copy of `.env` off the host. Test a restore on a separate database. Losing `AEGIS_ENCRYPTION_KEY` makes encrypted authenticator seeds and provider credentials unrecoverable; losing `AEGIS_AUDIT_KEY` breaks audit-chain verification.

The application's backup centre produces portable, passphrase-protected archives for tenant data and supports dry-run restore. Use it for migrations between hosts. Keep the PostgreSQL dump for full disaster recovery.

### 5.3 Restore

Restore only during a maintenance window, with a current backup of the target database.

```bash
cd /opt/koko-did-that/portal
docker compose --env-file .env -f deploy/compose.yml stop app
docker compose --env-file .env -f deploy/compose.yml exec -T postgres \
  sh -lc 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' \
  < /var/backups/koko/aegisflow-YYYYMMDDTHHMMSSZ.dump
docker compose --env-file .env -f deploy/compose.yml start app
```

Test this procedure on a staging database first. `--clean` drops and recreates objects in the target database. Do not run it against a database you have not backed up.

### 5.4 Updates

```bash
cd /opt/koko-did-that
git fetch --prune
git checkout main
git pull --ff-only
cd portal
bash deploy/install.sh --method vps --action check
bash deploy/install.sh --method vps --action deploy
```

Read `CHANGELOG.md` and back up before upgrading. The migration job is forward-only and runs before the new app starts. If migration fails, the old app is not replaced.

Rollback:

```bash
cd /opt/koko-did-that
git checkout <previous-reviewed-commit>
cd portal
bash deploy/install.sh --method vps --action deploy
```

Rollback is safe only when the previous application is compatible with the current schema. Do not reverse a migration by hand.

### 5.5 Monitoring

- Uptime: `https://portal.example.com/api/v1/health` (expect 200 and `database: ready`).
- TLS expiry: Caddy renews automatically; monitor the certificate externally as a second check.
- Disk: alert above 80%.
- Memory and CPU: `docker stats`.
- PostgreSQL: alert on connection failures and disk growth.
- Audit chain: verify periodically from the audit centre.
- Backups: alert if the scheduled run fails or the last successful run is older than the retention window.

```bash
docker stats
df -h
free -h
```

Prune unused images only after confirming the running stack:

```bash
docker image prune -f
```

Never run `docker compose down -v` unless you intend to delete the database and certificate volumes.

---

## 6. Native systemd alternative

Use this only if Docker is not permitted on the host. The full reviewed procedure is in [`DEPLOYMENT.md`](DEPLOYMENT.md#bare-metal-real-prerequisites-and-installation). The short version:

1. Install Linux with systemd, Node.js 22, pnpm 10.18.0, PostgreSQL 17+ and a TLS reverse proxy such as Caddy.
2. Create a dedicated `aegisflow` system user and a PostgreSQL administrator role.
3. Generate configuration:

   ```bash
   bash deploy/install.sh --method bare-metal --domain portal.example.com
   ```

4. Prepare runtime and tools artifacts:

   ```bash
   bash deploy/prepare-bare-metal.sh --env /absolute/path/to/.env \
     --output /absolute/path/to/new-artifacts
   ```

5. Review and install the supplied systemd units, runtime environment and migration environment.
6. Run the migration unit, then start the application unit.
7. Configure Caddy or nginx to proxy `127.0.0.1:3000` and overwrite:

   ```text
   X-Aegis-Proxy-Token: <TRUSTED_PROXY_SECRET>
   X-Aegis-Client-IP:   <verified client IP>
   ```

The native path requires more operator work and has more places to misconfigure TLS and client-IP handling. The Docker path is recommended because it pins PostgreSQL and Caddy and runs the migration as a separate job.

---

## 7. Security hardening

### 7.1 Host

- Use SSH keys; disable root and password login after verification.
- Restrict SSH to your administration IP where possible.
- Keep the OS patched; enable unattended security upgrades.
- Run only the services you need.
- Use a provider firewall in addition to UFW.
- Take a snapshot before upgrades if available.
- Do not install a control panel or an additional web server on ports 80/443.

### 7.2 Secrets

- `.env` must be mode 600 and owned by the deployment user.
- Back it up offline and encrypted, separately from database dumps.
- Never commit it, paste it into chat, or include it in a support bundle.
- `AEGIS_ENCRYPTION_KEY` and `AEGIS_AUDIT_KEY` must be different.
- Rotate credentials through the admin UI where supported; changing `.env` database passwords does not automatically change existing PostgreSQL roles.
- Store the bootstrap token in a password manager and remove obsolete copies after setup. The runtime still requires a valid configured token.

### 7.3 Application

- Keep `SESSION_COOKIE_MODE=strict`.
- Use the exact HTTPS `APP_ORIGIN`; do not add a path, query or trailing slash.
- Keep local MFA enabled for administrators.
- Use least-privilege staff roles.
- Configure primary and secondary email transports and test failover.
- Configure payment webhook secrets and verify signatures.
- Review audit events and verify the chain.
- Leave analytics blank unless you have a consent and privacy basis.
- Do not disable the trusted-proxy check to make a proxy work. Fix the proxy.

### 7.4 CDN or additional proxy

Caddy is the trust boundary. It overwrites `X-Aegis-Proxy-Token` and `X-Aegis-Client-IP` from the actual TCP peer. If you add Cloudflare, Fastly, CloudFront or another proxy:

- Configure Caddy's `trusted_proxies` and client-IP header handling for that provider.
- Ensure the app still receives the real visitor IP, not the CDN edge IP.
- Restrict origin access to the CDN's published ranges where possible.
- Re-test rate limits, bans, audit source addresses and logs.

Do not simply enable an orange-cloud DNS record and assume client IPs are correct. The portal will still work, but every visitor may share the CDN's address, which breaks per-IP controls.

### 7.5 Email and DNS

- Publish SPF, DKIM and DMARC for the sending domain.
- Use port 465 or 587; many providers block 25.
- Prefer Microsoft Graph or a transactional provider for volume and deliverability.
- Monitor bounces and failures in the email log.
- Do not put SMTP passwords in environment variables if the admin UI can store them encrypted; use the UI for provider credentials.

---

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `docker: command not found` | Docker not installed or shell not refreshed | Install Docker; log out and back in. |
| `permission denied` on Docker socket | User not in `docker` group | `sudo usermod -aG docker deploy`, re-login, `docker info`. |
| Build exits 137 | Out of memory | Add swap; use 8 GB; build on a larger host. |
| Caddy certificate fails | DNS wrong, port 80 blocked, or another web server owns 80 | Check `dig`, cloud firewall, UFW and `ss -ltnp '( sport = :80 )'`. |
| `502 Bad Gateway` | App not running or not healthy | `docker compose ps`; app logs; confirm migration exited 0. |
| Health returns 403 | Bypassed Caddy or proxy secret mismatch | Use HTTPS hostname; verify Caddy and app share `TRUSTED_PROXY_SECRET`. |
| `CONFIG_MISSING` | Required env var absent | Regenerate `.env` only if safe; otherwise add the missing value. |
| Database auth failure after changing `.env` | Existing volume has old role passwords | Restore the matching `.env`; do not recreate the volume without a backup. |
| Email fails | Port 25 blocked, TLS mode wrong, bad credentials, SPF/DKIM missing | Try 465/587, test credentials, publish DNS records, use Graph. |
| Setup token rejected | Wrong token or stale deployment | Read current `.env`; do not reuse old notes. |
| Disk full | Images, logs, database growth | `df -h`, `docker system df`; prune unused images; move backups off-host. |
| Audit chain verification fails | Audit key changed or records altered | Restore the correct `AEGIS_AUDIT_KEY`; investigate before writing more events. |

---

## 9. Go-live checklist

- [ ] Domain resolves to the VPS over IPv4 and, if used, IPv6.
- [ ] TLS certificate is valid; HTTP redirects to HTTPS.
- [ ] `https://portal.example.com/api/v1/health` returns 200.
- [ ] `/setup` completed; administrator MFA enrolled.
- [ ] Bootstrap token stored securely; obsolete copies removed.
- [ ] Staff accounts use least-privilege roles.
- [ ] Brand, catalog, services and availability configured.
- [ ] Email primary and secondary tested.
- [ ] Stripe and Ziina tested in test mode, then live keys and webhook secrets configured.
- [ ] Quote PDF, quote email, invoice creation, invoice email and public payment tested end to end.
- [ ] Customer signup, email verification, sign-in and password reset tested.
- [ ] Audit centre shows expected events and chain verification succeeds.
- [ ] Logs are retained or forwarded to the SIEM.
- [ ] Backups run successfully and a restore has been tested.
- [ ] Monitoring alerts on health, disk, TLS and backup failures.
- [ ] Unattended security updates enabled.
- [ ] Rollback commit and procedure recorded.

---

## 10. Related documents

- [Portal README](../README.md) — features, security model, configuration.
- [Deployment runbook](DEPLOYMENT.md) — detailed Docker and bare-metal reference.
- [Hostinger deployment](DEPLOYMENT-HOSTINGER.md) — Hostinger-specific product boundary and VPS steps.
- [Backup and restore](BACKUP_RESTORE.md) — archive format and validation.
