# Portal engineering records

This folder preserves the engineering history that travelled with the portal foundation. The user-facing product is **KOKO DID THAT**; some internal names remain `aegisflow` or `aegis` for migration compatibility.

| Document | Purpose |
| --- | --- |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Docker, VPS and bare-metal deployment, configuration and trust boundary |
| [DEPLOYMENT-HOSTINGER.md](DEPLOYMENT-HOSTINGER.md) | Hostinger product boundary, managed Node.js compatibility, and the supported Hostinger VPS procedure |
| [DEPLOYMENT-VPS.md](DEPLOYMENT-VPS.md) | Provider-neutral VPS host preparation, Docker Compose, DNS, firewall, backups, updates and monitoring |
| [VERIFICATION.md](VERIFICATION.md) | Test evidence and explicit limits of what was verified |
| [BACKUP_RESTORE.md](BACKUP_RESTORE.md) | Database backup and restore procedure |
| [app-context/APP_CONTEXT.md](app-context/APP_CONTEXT.md) | Foundation-era application context, retained as history |
| [architecture/](architecture/) | Threat model, API contract and deployment-failure analysis |
| [session-logs/](session-logs/) | Foundation-era session records |
| [archive/](archive/) | Foundation plan and task list, retained for provenance |

## Naming compatibility

The PostgreSQL schema is `aegis`, environment variables use the `AEGIS_*` prefix, trusted-proxy headers use `X-Aegis-*`, and the database and systemd units retain `aegisflow` names. These are internal identifiers, not branding. Renaming them requires a coordinated schema and deployment migration; it is deliberately outside the v1.0 visual rebrand. Browser-visible names were changed safely: the session cookie is `kdt_session` and the CSRF header is `X-KDT-CSRF`.

Current product documentation lives in [../README.md](../README.md) and the repository-level [application context](../../docs/context/APPLICATION_CONTEXT.md).
