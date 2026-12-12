# Backup and restore

Back up the database and the cryptographic key material as separate encrypted artifacts with access controls. The database contains encrypted TOTP seeds but not the encryption key. Losing `AEGIS_ENCRYPTION_KEY` makes those factors unrecoverable. Losing or changing `AEGIS_AUDIT_KEY` prevents verification of the existing chain. Key rotation and versioned key envelopes are not implemented, so preserve the exact active keys for any retained backup.

## Application-level encrypted export

The admin workspace provides **Backups** (`/workspace`, or `/demo?view=backups` for the synthetic preview). An authorised administrator can export configuration and customer data as a passphrase-protected archive:

- AES-256-GCM with a scrypt-derived key from the operator's passphrase.
- A SHA-256 manifest and schema version inside the authenticated payload.
- A dry-run validation that reports table names, row counts and rejected rows without writing anything.
- A selective import that runs in a tenant-scoped transaction and audits the action.

This archive is for configuration and customer-data portability, not a replacement for a PostgreSQL physical/logical backup. It does not include PostgreSQL roles, the migration ledger, Caddy certificates or the encryption/audit keys. Store the passphrase separately from the archive, keep the archive off-host, and test the restore into an isolated database before relying on it. Downloading the archive is audited; the portal does not retain a server-side copy.

## PostgreSQL logical backup

Use the deployed administrator account for backup and restore, not the runtime role. From a protected checked-out deployment directory, write to a mode-700 backup directory. The container receives its administrator password from the existing environment without putting it on the command line:

```sh
umask 077
mkdir -p backups
chmod 700 backups
backup="backups/aegisflow-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose --env-file .env -f deploy/compose.yml exec -T postgres \
  sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup"
test -s "$backup"
sha256sum "$backup" > "$backup.sha256"
```

`pg_dump` is transactionally consistent for database rows; coordinate application/source versions and secrets with the backup manifest. This dump does not include cluster roles. Record the exact source commit, package version, database major, migration ledger, and current key identifiers in a protected manifest. Store a separately encrypted copy of `.env`/key material and off-host database backups using your chosen offline or KMS-managed encryption system. Do not commit backups, keys, or populated manifests to source control. Caddy certificate state is in its `/data` volume; back it up according to your TLS renewal/recovery policy or reprovision certificates with ACME, accounting for rate limits.

Retention, backup encryption, access monitoring, scheduled jobs, WAL archiving, point-in-time recovery, immutable object storage, and restore drills must be implemented by the operator. No scheduler or disaster-recovery worker is installed by this repository. Do not copy a live PostgreSQL data directory and call it a valid backup.

## Restore rehearsal

Restore first into an isolated host/database, never directly over production. Use PostgreSQL 17+ tooling. Preserve the source version compatible with the backup. Create the administrator/database and restricted role first; match the saved runtime-role password. Do not run all schema-creating migrations against an empty destination and then blindly restore a dump containing the same schema. The dump includes `public.aegis_migrations`; after a full restore the migration command validates checksums and applies only later unapplied changes.

Stop app writes before an approved production restore and keep the app offline until checks pass. An empty target database is required for this simple restore example:

```sh
# Example target is an isolated Compose deployment with a fresh database.
# Use its protected configuration, then prepare aegis_app before pg_restore.
docker compose --env-file /secure/restore.env -f deploy/compose.yml exec -T postgres \
  sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_restore --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < /secure/verified-backup.dump
```

After restoring, run `pnpm db:migrate` through the tools job against the restored database, using compatible source, `MIGRATION_DATABASE_URL`, and `APP_DATABASE_PASSWORD`. Verify the health endpoint, an administrator's MFA login, permissions, audit-chain verification, brand settings, and sample business data. Expire/revoke restored sessions before opening production, because restored bearer session hashes may still be valid. Preserve external audit checkpoints if available and compare the restored head to their recorded sequence/hash.

Do not assume an audit `valid:true` result proves that no suffix was removed: an administrator can modify both events and database-resident head. A checkpoint held in independent storage is needed to detect coordinated truncation. The current code has no external checkpoint transport or SIEM spool.

## Source and release history

`bash deploy/export-source.sh /secure/aegisflow-source.tar.gz HEAD` exports a chosen committed source revision, including tracked app-context and session docs. It excludes uncommitted work and cannot replace a database backup. Review `git ls-files` before exporting to ensure no credential was accidentally tracked; `.gitignore` is preventive, not retroactive cleanup. Import/restore automation for historical context, screenshots, and release assets is deferred.

Restore drills and scheduled backup execution remain operator responsibilities. A documented command is not evidence of a completed backup or recoverability test.
