# Deploying KOKO DID THAT on Hostinger

The site is a single Node.js process with no runtime dependencies. It runs on
Hostinger **Web Apps / Node.js hosting** (the hPanel Node.js app), on a
Hostinger **VPS** (use `install.sh --vps`), and in **Docker** anywhere.

This guide covers the managed Node.js app. For a VPS see
[`../deploy/README.md`](../deploy/README.md) or run `sudo ./install.sh`.

---

## 1. What Hostinger needs to know

| Setting | Value |
| --- | --- |
| Runtime | Node.js 22 (20 works) |
| Framework preset | **Other** |
| Build command | `npm run build` |
| Output directory | leave blank |
| Entry file | `server.js` |
| Start command | `npm start` (Hostinger runs the entry file directly) |
| Root directory | repository root |
| Health check | `/healthz` |

`npm run build` composes `src/partials` and `src/pages` into `site/`. The build
is deterministic, takes under a second and needs no network access. The built
`site/` is also committed, so the app still serves correctly if the build step
is skipped.

The process reads `PORT` from the environment and binds `0.0.0.0`. Do not
hard-code a port.

---

## 2. Deploy from GitHub (recommended)

1. In hPanel open **Websites → Add website → Web app**, then choose
   **Deploy from GitHub**.
2. Connect the GitHub account that owns `MadaSito/koko-did-that` and pick the
   repository and the `main` branch.
3. On **Build and output settings**:
   - Framework preset: **Other**
   - Build Node version: **22**
   - Package manager: **npm**
   - Build command: `npm run build`
   - Entry file: `server.js`
   - Root directory: `/` (repository root)
4. Add the environment variables from section 3.
5. Click **Deploy**. The build log should end with
   `build-pages: wrote 15 pages + sitemap`.
6. Open the temporary Hostinger URL and check `/healthz` returns
   `{"status":"ok"}`.

Auto-deployment is on by default: every push to `main` rebuilds and releases,
with instant rollback to the previous two builds.

## 3. Environment variables

Only the first two matter for a basic launch. The rest are optional hardening
and integrations. Full descriptions are in [`../.env.example`](../.env.example).

| Variable | Recommended on Hostinger | Why |
| --- | --- | --- |
| `NODE_ENV` | `production` | Enables production behaviour and HSTS support. |
| `IP_HASH_SALT` | 64 hex characters | Salt for hashed client IPs in logs. Generate with `openssl rand -hex 32`. |
| `LOG_LEVEL` | `info` | `debug` for troubleshooting, `warn` in steady state. |
| `LOG_DIR` | **leave blank** | Hostinger captures stdout in **Runtime logs**. File logs belong on a VPS with a persistent disk. |
| `DATA_DIR` | leave blank | Consented analytics counters and rate-limit state. On managed hosting the filesystem is rebuilt on deploy, so treat counters as ephemeral. |
| `TRUST_PROXY` | `1` | Hostinger terminates TLS in front of the app. |
| `ENABLE_HSTS` | `1` | Only after the custom domain and certificate are live. |
| `ALLOWED_ORIGIN` | `https://yourdomain.com` | Locks form endpoints to your origin. |
| `RATE_LIMIT` | `300` | Requests per minute per IP. |
| `CLARITY_PROJECT_ID` | your Clarity id (optional) | Enables Microsoft Clarity after analytics consent. Leave blank to keep it off. |
| `POSTHOG_KEY` / `POSTHOG_HOST` | your PostHog key (optional) | Enables PostHog after analytics consent. `POSTHOG_HOST` defaults to `https://us.i.posthog.com`; use `https://eu.i.posthog.com` for the EU cloud. |
| `SYSLOG_HOST` / `SYSLOG_PORT` / `SYSLOG_PROTO` | your SIEM | Ships RFC 5424 events to a collector. `tls` is recommended. |
| `X_BEARER_TOKEN`, `X_USER_ID`, `FB_PAGE_ID`, `FB_PAGE_TOKEN`, `IG_USER_ID`, `IG_ACCESS_TOKEN` | your tokens | Live social feed. Without them the journal uses `content/social.json`. |

Environment variable changes apply after the app restarts — use
**Restart** in the dashboard, or redeploy.

## 4. Deploy from a ZIP (no Git)

1. Run `npm run build` locally, then zip the repository **including** `site/`,
   `lib/`, `content/`, `server.js` and `package.json`. Exclude `.git`,
   `node_modules`, `docs` and `brand` to keep the archive small.
2. In hPanel choose **Upload files** when creating the web app.
3. Use the same build settings as section 2. If the archive already contains a
   fresh `site/`, the build command can be left as **None**.
4. Add the environment variables, then deploy.

## 5. Custom domain and TLS

1. **Domains → connect** the domain to the web app and point DNS as hPanel
   instructs (A record or nameservers).
2. Issue the free SSL certificate and enable **Force HTTPS**.
3. Set `ALLOWED_ORIGIN=https://yourdomain.com` and `ENABLE_HSTS=1`, then
   restart.
4. Confirm `https://yourdomain.com/robots.txt`, `/sitemap.xml` and
   `/llms.txt` resolve, and submit the sitemap in Google Search Console.

## 6. Logs and monitoring

- **Runtime logs** in the dashboard show the JSON lines the app writes to
  stdout: request ids, status, duration, consent events, form submissions and
  security events.
- For retention beyond the platform window, set `SYSLOG_HOST` to a collector
  (rsyslog, Grafana Loki's syslog receiver, Splunk, Sentinel via AMA, or any
  RFC 5424 listener). Use `SYSLOG_PROTO=tls` with `SYSLOG_TLS_REJECT=1` so
  events are encrypted and the collector is authenticated.
- `/healthz` returns uptime, version and checks — point an uptime monitor at
  it. It never exposes secrets.

## 7. Known limits of managed Node hosting

- The filesystem is replaced on every deploy. Uploaded files, file logs and
  counters do not survive a release; use a VPS or object storage if you need
  durable state.
- No custom daemons or cron. The site needs neither. Scheduled jobs (social
  refresh) run inside the request path with a cache, not as a separate worker.
- Outbound SMTP is usually blocked. The enquiry form stores and logs
  submissions; connect a transactional email API (Resend, Postmark, SES) if
  you want email delivery, and add its key as an environment variable.

## 8. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| 502 / app not starting | Entry file wrong, or a crash on boot | Check Runtime logs; entry file must be `server.js`. |
| Build fails on `node scripts/build-pages.js` | Node version below 20 | Set build Node version to 22. |
| Pages load but CSS 404s | `site/` missing from the deployment | Ensure `site/` is committed and the build ran. |
| Forms return 403 | `ALLOWED_ORIGIN` does not match the live origin | Set it to the exact scheme and host, no trailing slash. |
| Everything redirects to HTTPS in a loop | `ENABLE_HSTS=1` before TLS is active | Turn HSTS off until the certificate is live. |
| Social feed shows sample posts | Tokens missing or expired | Set the platform tokens and restart. |
