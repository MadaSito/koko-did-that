#!/usr/bin/env bash
set -euo pipefail
umask 077
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env" OUTPUT="$ROOT/deploy/artifacts"
while (($#)); do
  case "$1" in
    --env|--output) (($# >= 2)) || { echo 'Missing option value' >&2; exit 2; }; case "$1" in --env) ENV_FILE="$2";; --output) OUTPUT="$2";; esac; shift 2;;
    --help) echo 'Usage: deploy/prepare-bare-metal.sh [--env /absolute/.env] [--output /absolute/new-directory]'; exit 0;;
    *) echo "Unknown option: $1" >&2; exit 2;;
  esac
done
[[ "$ENV_FILE" == /* && "$OUTPUT" == /* ]] || { echo 'Paths must be absolute' >&2; exit 2; }
[[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || { echo 'Missing regular environment file' >&2; exit 1; }
[[ ! -e "$OUTPUT" ]] || { echo 'Output already exists; choose a new directory' >&2; exit 1; }
[[ "$(stat -c '%a' "$ENV_FILE")" == 600 ]] || { echo 'Environment file must have mode 600' >&2; exit 1; }
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]] || { echo 'Node 22 required' >&2; exit 1; }
BUILD="$(mktemp -d /tmp/aegisflow-build.XXXXXX)"
trap 'rm -rf -- "$BUILD"' EXIT
# Allow-list source inputs so Next never discovers deployment .env/.env.local.
# Runtime secrets are added only to the split systemd environment files below.
cd "$ROOT"
for source in app components lib db scripts public; do
  [[ ! -d "$source" ]] || cp -a "$source" "$BUILD/"
done
for source in package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json next-env.d.ts next.config.ts next.config.js next.config.mjs proxy.ts; do
  [[ ! -f "$source" ]] || cp "$source" "$BUILD/"
done
cd "$BUILD"
pnpm install --frozen-lockfile
pnpm check
# Unit/integration/browser suites run in CI/main validation, not omitted-source build tree.
NEXT_TELEMETRY_DISABLED=1 pnpm build
[[ -f .next/standalone/server.js ]] || { echo 'Next standalone output required' >&2; exit 1; }
mkdir -p "$OUTPUT/runtime/.next" "$OUTPUT/tools"
cp -a .next/standalone/. "$OUTPUT/runtime/"
rm -f "$OUTPUT/runtime/.env" "$OUTPUT/runtime/.env.production"
cp -a .next/static "$OUTPUT/runtime/.next/"
[[ ! -d public ]] || cp -a public "$OUTPUT/runtime/"
cp -a scripts db lib node_modules package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json "$OUTPUT/tools/"
# Administrator credentials are never passed to app. Preserve required config only.
for name in NODE_ENV PORT NEXT_TELEMETRY_DISABLED APP_ORIGIN SESSION_COOKIE_MODE DATABASE_URL AEGIS_ENCRYPTION_KEY AEGIS_AUDIT_KEY BOOTSTRAP_TOKEN TRUSTED_PROXY_SECRET; do
  grep -m1 "^$name=" "$ENV_FILE" >> "$OUTPUT/runtime.env" || { echo "Missing $name" >&2; exit 1; }
done
printf 'HOSTNAME=127.0.0.1\n' >> "$OUTPUT/runtime.env"
for name in MIGRATION_DATABASE_URL APP_DATABASE_PASSWORD; do
  grep -m1 "^$name=" "$ENV_FILE" >> "$OUTPUT/migration.env" || { echo "Missing $name" >&2; exit 1; }
done
chmod 600 "$OUTPUT/runtime.env" "$OUTPUT/migration.env"
printf 'Prepared artifacts at %s. No services installed or started.\n' "$OUTPUT"
printf 'Review the explicit administrator install steps in docs/DEPLOYMENT.md.\n'
