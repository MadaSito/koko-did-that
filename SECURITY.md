# Security Policy

## Reporting a vulnerability

Email **security@kokodidthat.com** with a description, reproduction steps and the affected URL or file. Do not open a public issue for a suspected vulnerability.

We acknowledge within **2 business days** and aim to give a remediation timeline within **5 business days**. Please give us 90 days before public disclosure.

A PGP key will be published at `/.well-known/pgp-key.txt`; until then, ask us to arrange an encrypted channel.

## Supported versions

| Version | Supported |
| --- | --- |
| `main` | Yes |
| Design-review tags | Until the next review |

## Scope

In scope: this repository, the deployed site, its headers and configuration.

Out of scope: third-party services linked from the site (WhatsApp, Instagram, payment pages), and findings that require physical access to a client device.

## Controls in place

- Strict Content Security Policy, no inline scripts or styles, per-request nonce for JSON-LD.
- `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, HSTS behind TLS.
- Path traversal protection, method allow-list, request size limits, per-IP rate limiting.
- Non-root container, read-only root filesystem, all capabilities dropped, `no-new-privileges`.
- systemd sandboxing on bare metal.
- No secrets in the repository; configuration is environment-driven.
- Dependabot for GitHub Actions and the base image.

## Handling secrets

Never commit a `.env`, key or certificate. If one is committed, treat it as compromised: rotate it first, then rewrite history. `gitleaks` runs in the release checklist.

## Production roadmap

Authentication, session management and the audit log are specified in [docs/context/ARCHITECTURE.md](docs/context/ARCHITECTURE.md). They are not implemented in this design-review build, which has no backend and therefore no user data at rest.
