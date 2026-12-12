#!/usr/bin/env bash
set -euo pipefail
umask 077
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
METHOD='' ACTION='generate' DOMAIN='' ENV_FILE="$ROOT/.env"
usage() {
  cat <<'HELP'
Usage: deploy/install.sh --method docker|vps|bare-metal [options]
  --action generate|check|deploy|guide   Default: generate (no deployment)
  --domain app.example.com              Required for new secret generation
  --env /absolute/path/.env             Default: repository-root .env
  --help
Docker and VPS use the same Compose deployment on an operator-prepared host.
Bare metal prepares configuration and supplies real systemd installation steps.
No packages, firewall rules, sudo commands, or remote scripts run automatically.
A missing method prompts only on a TTY; noninteractive use exits with usage.
HELP
}
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "Required command missing: $1"; }
while (($#)); do
  case "$1" in
    --method|--action|--domain|--env)
      (($# >= 2)) || fail "Missing value for $1"
      case "$1" in
        --method) METHOD="$2";; --action) ACTION="$2";;
        --domain) DOMAIN="$2";; --env) ENV_FILE="$2";;
      esac
      shift 2;;
    --help|-h) usage; exit 0;;
    *) usage >&2; fail "Unknown option: $1";;
  esac
done
if [[ -z "$METHOD" ]]; then
  if [[ -t 0 && -t 1 ]]; then
    printf 'Deployment method [docker/vps/bare-metal]: '
    read -r METHOD
  else
    usage >&2
    exit 2
  fi
fi
case "$METHOD" in docker|vps|bare-metal) ;; *) fail 'Method must be docker, vps, or bare-metal';; esac
case "$ACTION" in generate|check|deploy|guide) ;; *) fail 'Unknown action';; esac
[[ "$ENV_FILE" == /* ]] || fail '--env must be an absolute path'
# Do not follow a secret-file symlink or overwrite an existing configuration.
[[ ! -L "$ENV_FILE" ]] || fail 'Refusing a symlink environment file'
get_value() { sed -n "s/^${1}=//p" "$ENV_FILE" | head -n 1; }
guide() {
  if [[ "$METHOD" == bare-metal ]]; then
    cat <<HELP
Bare metal requires Linux/systemd, Node.js 22, pnpm 10.18.0, PostgreSQL 17+,
and a TLS reverse proxy installed by the operator. See docs/DEPLOYMENT.md.
1. Generate secrets: deploy/install.sh --method bare-metal --domain YOUR_DOMAIN
2. Set local database URLs in $ENV_FILE (aegis_app runtime; admin migration).
3. Create database/admin role using the PostgreSQL administrator console.
4. Run deploy/prepare-bare-metal.sh --env "$ENV_FILE" to build the runtime,
   tools artifact and separate systemd environment files without sudo.
5. Review deploy/systemd/*.service and the explicit install/systemctl commands
   in docs/DEPLOYMENT.md; migration runs before the application is started.
HELP
  else
    cat <<HELP
$METHOD uses Docker Engine + Compose v2 on your prepared host. Docker access
is privileged unless your daemon is rootless; application/tools run non-root.
Point DNS at this host and explicitly permit inbound TCP 80/443 (UDP 443 is
optional) using your own firewall policy. This installer never changes it.
Generate: deploy/install.sh --method $METHOD --domain YOUR_DOMAIN
Validate: deploy/install.sh --method $METHOD --action check
Deploy:   deploy/install.sh --method $METHOD --action deploy
HELP
  fi
}
generate() {
  need openssl
  if [[ -e "$ENV_FILE" ]]; then
    printf 'Configuration exists; not overwriting %s\n' "$ENV_FILE"
    return
  fi
  if [[ -z "$DOMAIN" && -t 0 && -t 1 ]]; then
    printf 'Public DNS domain (without https:// or path): '
    read -r DOMAIN
  fi
  [[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ && "$DOMAIN" == *.* && "$DOMAIN" != *..* ]] \
    || fail '--domain must be a DNS name, not a URL or IP address'
  [[ ! "$DOMAIN" =~ ^[0-9.]+$ ]] || fail 'Use a public DNS domain for automatic TLS'
  local admin_password app_password encryption_key audit_key bootstrap proxy_secret host tmp
  admin_password="$(openssl rand -hex 32)"
  app_password="$(openssl rand -hex 32)"
  encryption_key="$(openssl rand -hex 32)"
  audit_key="$(openssl rand -hex 32)"
  bootstrap="$(openssl rand -hex 48)"
  proxy_secret="$(openssl rand -hex 32)"
  host=postgres
  [[ "$METHOD" != bare-metal ]] || host=127.0.0.1
  tmp="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
  trap 'rm -f -- "${tmp:-}"' RETURN
  cat >"$tmp" <<ENV
APP_DOMAIN=$DOMAIN
APP_ORIGIN=https://$DOMAIN
SESSION_COOKIE_MODE=strict
NODE_ENV=production
PORT=3000
NEXT_TELEMETRY_DISABLED=1
POSTGRES_USER=aegis_admin
POSTGRES_DB=aegisflow
POSTGRES_PASSWORD=$admin_password
APP_DATABASE_PASSWORD=$app_password
DATABASE_URL=postgresql://aegis_app:$app_password@$host:5432/aegisflow
MIGRATION_DATABASE_URL=postgresql://aegis_admin:$admin_password@$host:5432/aegisflow
AEGIS_ENCRYPTION_KEY=$encryption_key
AEGIS_AUDIT_KEY=$audit_key
BOOTSTRAP_TOKEN=$bootstrap
TRUSTED_PROXY_SECRET=$proxy_secret
GA4_MEASUREMENT_ID=
CLARITY_PROJECT_ID=
POSTHOG_KEY=
POSTHOG_HOST=https://us.i.posthog.com
LOG_LEVEL=info
ENV
  chmod 600 "$tmp"
  # A hard link provides no-clobber publication even if another invocation races.
  ln "$tmp" "$ENV_FILE" || fail 'Configuration appeared concurrently; refusing overwrite'
  rm "$tmp"
  trap - RETURN
  printf 'Created protected configuration at %s (mode 600). Secret values are not printed.\n' "$ENV_FILE"
}
check_env() {
  [[ -f "$ENV_FILE" ]] || fail "Missing $ENV_FILE; generate first"
  [[ "$(stat -c '%a' "$ENV_FILE")" == 600 ]] || fail 'Environment file must have mode 600 (chmod 600 FILE)'
  local key value
  for key in POSTGRES_USER POSTGRES_DB POSTGRES_PASSWORD APP_DATABASE_PASSWORD DATABASE_URL MIGRATION_DATABASE_URL APP_ORIGIN APP_DOMAIN BOOTSTRAP_TOKEN; do
    value="$(get_value "$key")"
    [[ -n "$value" ]] || fail "Missing configuration: $key"
  done
  for key in AEGIS_ENCRYPTION_KEY AEGIS_AUDIT_KEY; do
    [[ "$(get_value "$key")" =~ ^[[:xdigit:]]{64}$ ]] || fail "$key must contain exactly 64 hex characters"
  done
  [[ "$(get_value AEGIS_ENCRYPTION_KEY)" != "$(get_value AEGIS_AUDIT_KEY)" ]] || fail 'Use independent encryption/audit keys'
  [[ "$(get_value BOOTSTRAP_TOKEN)" =~ ^[[:xdigit:]]{64,}$ ]] || fail 'Installer expects a high-entropy hex bootstrap token (at least 64 characters)'
  [[ "$(get_value TRUSTED_PROXY_SECRET)" =~ ^[[:xdigit:]]{64,}$ ]] || fail 'Generate a random proxy forwarding secret (at least 64 hex characters)'
  [[ "$(get_value DATABASE_URL)" == postgresql://aegis_app:* ]] || fail 'DATABASE_URL must use the restricted aegis_app role'
  [[ "$(get_value MIGRATION_DATABASE_URL)" != postgresql://aegis_app:* ]] || fail 'Migration URL must use a separate administrator role'
  [[ "$(get_value APP_ORIGIN)" == "https://$(get_value APP_DOMAIN)" ]] || fail 'Production APP_ORIGIN must equal https://APP_DOMAIN'
  [[ "$(get_value SESSION_COOKIE_MODE)" == strict ]] || fail 'Installer production deployment requires SESSION_COOKIE_MODE=strict'
}
check() {
  check_env
  if [[ "$METHOD" == bare-metal ]]; then
    need node; need pnpm; need psql; need systemctl
    [[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]] || fail 'Install Node.js 22'
    printf 'Local prerequisites found. Check server PostgreSQL version, roles, TLS and systemd paths manually.\n'
  else
    need docker
    docker compose version >/dev/null
    docker info >/dev/null
    # Quiet config validation prevents secret values leaking into terminal logs.
    docker compose --env-file "$ENV_FILE" -f "$ROOT/deploy/compose.yml" config --quiet
    printf 'Compose syntax and Docker daemon checked. No database or network deployment performed.\n'
  fi
}
case "$ACTION" in
  generate) generate; guide;;
  check) check;;
  guide) guide;;
  deploy)
    [[ "$METHOD" != bare-metal ]] || fail 'Bare metal uses the reviewed prepare/systemd steps; see --action guide'
    check
    docker compose --env-file "$ENV_FILE" -f "$ROOT/deploy/compose.yml" build migrate app
    docker compose --env-file "$ENV_FILE" -f "$ROOT/deploy/compose.yml" up -d postgres
    # --no-deps avoids restarting the ready database; failed migration aborts.
    docker compose --env-file "$ENV_FILE" -f "$ROOT/deploy/compose.yml" run --rm migrate
    docker compose --env-file "$ENV_FILE" -f "$ROOT/deploy/compose.yml" up -d --wait
    printf 'Services are healthy. Open %s/setup and retrieve the token securely from your environment file.\n' "$(get_value APP_ORIGIN)"
    ;;
esac
