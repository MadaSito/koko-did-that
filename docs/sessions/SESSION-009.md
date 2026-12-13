# Session 009 — Hostinger and VPS deployment instructions

| | |
| --- | --- |
| **Date** | 2026-12-13 |
| **Participants** | Client (IT MadaSito), Manus |
| **Deliverable** | Hostinger and VPS deployment guides, corrected Hostinger compatibility claim |
| **Status** | Documentation complete; production deployment remains pending |
| **Previous session** | [008](SESSION-008.md) — branded quote PDFs, payable invoices and three-part names |

---

## 1. Prompt

The client wrote:

> give me th einstructions on how to install this on a hostinger node js hosting and also instructions on how to install this on a VPS system

The standing project rules remained in force: self-hosted, no Manus runtime dependency or OAuth, local authentication with mandatory MFA by default, advanced logging and audit, OWASP Top 10 hardening, zero trust, responsive ADA-compliant interfaces, GitHub version control, application context and session logs in the repository. Hosting had been paused at the client's earlier instruction while features were added.

---

## 2. Interpretation

The request asked for two installation paths. The first needed a factual check before writing: Hostinger sells both a managed Node.js Web App product and a VPS product, and they have very different capabilities. The second needed a provider-neutral runbook that works on any Linux VPS, not only Hostinger.

The answer had to distinguish three things:

1. **What Hostinger's managed Node.js plan can do.** It can build and run a Next.js process, but it does not provide PostgreSQL on Web or Cloud plans and does not let the operator inject the portal's authenticated proxy headers.
2. **What the portal actually requires.** PostgreSQL 17+ with a migration administrator that can create the restricted runtime role, plus a trusted edge that overwrites `X-Aegis-Proxy-Token` and `X-Aegis-Client-IP`.
3. **What the supported path is.** A Hostinger VPS running the repository's Docker Compose stack, or any equivalent VPS. The marketing site can still use the managed Node.js plan.

The guides were written to be operational: exact commands, expected output, failure modes, security checks and a go-live checklist. They do not recommend disabling MFA, trusting arbitrary `X-Forwarded-For`, or weakening the proxy boundary to make a managed host appear to work.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Compatibility research | Checked Hostinger's supported-database page, Node.js app creation guide, build-settings reference, environment-variable guide, VPS firewall guide and Docker installation guide. Confirmed PostgreSQL is a VPS-only feature and that managed Node.js exposes `X-Forwarded-For`/`X-Real-IP` but not the portal's custom proxy token. |
| Code review | Confirmed `lib/config.ts` requires `TRUSTED_PROXY_SECRET` in production and `lib/network.ts` rejects requests without a matching `X-Aegis-Proxy-Token` and a valid `X-Aegis-Client-IP`. Confirmed the Compose stack publishes only Caddy and keeps PostgreSQL and the app private. |
| Hostinger guide | Added `portal/docs/DEPLOYMENT-HOSTINGER.md`: product comparison, hard blockers, what would have to change, build-only managed-plan settings, supported VPS procedure, Hostinger-specific DNS/firewall/Docker/SMTP notes, operations, troubleshooting and security checklist. |
| VPS guide | Added `portal/docs/DEPLOYMENT-VPS.md`: sizing, DNS, SSH hardening, UFW, Docker installation, secret generation, deployment, first-run setup, email/payment/SSO configuration, logs, backups, restore, updates, monitoring, native systemd alternative, CDN trust, troubleshooting and go-live checklist. |
| README correction | Replaced the portal README's claim that the standalone output can run on a Hostinger Node application plan with the actual compatibility boundary and links to both guides. |
| Deployment runbook | Added links to the new guides at the top of `portal/docs/DEPLOYMENT.md`. |
| Changelog | Added an Unreleased documentation entry. |
| Session log | This record and the session index entry. |

---

## 4. Decisions

### D-1. Do not document a managed Hostinger workaround that weakens trust

The portal could be made to start on a managed Node.js plan by removing the trusted-proxy requirement, but that would break per-IP bans, rate limits and audit source addresses. The guide states the incompatibility and routes the portal to a VPS. This is consistent with the zero-trust requirement and with the existing deployment runbook, which already says that supplying `TRUSTED_PROXY_SECRET` alone does not configure an upstream proxy.

### D-2. Keep the marketing site and portal on separate Hostinger products

The repository root is a separate, dependency-free Node marketing site that is a good fit for a managed Hostinger Node.js Web App. The portal is a stateful PostgreSQL application. Documenting the split gives the client a useful role for the managed plan without pretending it can host the portal.

### D-3. Recommend Docker Compose over native systemd for the VPS

The Compose stack pins PostgreSQL 17 and Caddy, runs migrations as a separate one-shot job, and keeps the database and app off public ports. The native systemd path remains documented because the repository already supports it, but it requires the operator to install and secure PostgreSQL and the reverse proxy manually.

### D-4. Do not claim a deployment was performed

No Hostinger VPS or managed plan was provisioned in this session. The guides are instructions and were checked against the repository's scripts and configuration; they are not a claim that a live host exists. The sandbox demos remain the only live endpoints.

---

## 5. Issues found and fixed

| Issue | Resolution |
| --- | --- |
| The portal README said the standalone output "can run on a Hostinger Node application plan". That was misleading: the build can run, but the portal cannot authenticate ingress or reach PostgreSQL on that plan. | Replaced the paragraph with a compatibility warning and links to the Hostinger guide. |
| The repository had no single provider-neutral VPS runbook covering DNS, firewall, Docker, backups, updates and monitoring. | Added `DEPLOYMENT-VPS.md`. |
| The Hostinger guide needed to explain why the managed plan fails, not merely assert it. | Documented the two hard blockers (PostgreSQL and authenticated proxy headers) with the relevant application code paths and Hostinger documentation. |
| Operators could mistake a successful managed build for a working deployment. | Added a build-only section with exact settings and an explicit statement that the running portal will not become usable. |
| A CDN in front of Caddy would silently break client-IP handling. | Added a dedicated CDN/trust-boundary section and a warning in the Hostinger guide. |

---

## 6. Verification

- Read `portal/lib/config.ts` and `portal/lib/network.ts` to confirm the production proxy requirement and the rejection behavior.
- Read `portal/deploy/compose.yml`, `portal/deploy/Caddyfile`, `portal/deploy/install.sh` and `portal/deploy/prepare-bare-metal.sh` to ensure the commands and service names in the guides match the repository.
- Read `portal/docs/DEPLOYMENT.md` to avoid contradicting the existing Docker and bare-metal runbook.
- Checked Hostinger's current documentation for PostgreSQL support, Node.js build settings, environment variables, VPS firewall and Docker installation.
- Ran `bash -n` on `deploy/install.sh` and `deploy/prepare-bare-metal.sh`.
- Ran `deploy/install.sh --method vps --domain portal.example.com --env <temporary>`, confirmed exit 0, mode 600 and the expected key set without printing values.
- Ran `pnpm exec tsc --noEmit` and `pnpm test`: 88 tests passed after removing the remaining brand name from the user-facing engineering notes.
- Checked that the new relative links resolve to existing files and that Markdown code fences are balanced.
- Checked that the guides do not recommend exposing ports 3000 or 5432, disabling MFA, or trusting arbitrary forwarding headers.
- `git diff --check` for whitespace errors.

The guides were not executed against a live Hostinger VPS in this session. Commands are standard Ubuntu 24.04 and Docker Compose commands; the repository's installer was already verified in earlier sessions for secret generation, no-overwrite behavior and Compose syntax.

---

## 7. Open items

1. Provision the chosen host and domain when the client is ready to go live.
2. Run the Hostinger VPS or generic VPS guide end to end on the real host.
3. Configure DNS, TLS, email transports, Stripe/Ziina webhooks and SSO credentials.
4. Complete the first-administrator setup and MFA enrolment.
5. Test a database backup and restore on the real host.
6. Confirm SIEM/syslog forwarding if the client wants off-host log retention.
7. Record the production release with `pnpm version:record` after the deployment is accepted.
