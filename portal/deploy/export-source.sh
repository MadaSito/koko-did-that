#!/usr/bin/env bash
set -euo pipefail
umask 077
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:-}"
[[ -n "$DEST" && "$DEST" == /* ]] || { echo 'Usage: deploy/export-source.sh /absolute/new-source.tar.gz [git-ref]' >&2; exit 2; }
[[ ! -e "$DEST" ]] || { echo 'Refusing to overwrite destination' >&2; exit 1; }
REF="${2:-HEAD}"
cd "$ROOT"
VERSION="$(node -p 'require("./package.json").version')"
# Exports tracked state only; commit deliberately before export. No .env copies.
if git ls-tree -r --name-only "$REF" | grep -Ev '(^|/)\.env\.example$' | grep -Eq '(^|/)\.env($|\.)|(^|/)(runtime|migration)\.env$|\.(pem|key|p12|pfx)$'; then
  echo 'Refusing export: selected revision tracks possible credential/key files; review and remove them first.' >&2
  exit 1
fi
git archive --format=tar.gz --prefix="aegisflow-$VERSION/" --output="$DEST" "$REF"
printf 'Exported committed source (including tracked context/session docs) to %s.\n' "$DEST"
printf 'Uncommitted changes and database contents were not exported.\n'
