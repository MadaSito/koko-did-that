#!/usr/bin/env bash
# =============================================================================
#  KOKO DID THAT — installer
#  Deploys the site with Docker, on a bare-metal/VPS host with systemd + nginx,
#  or runs it locally for review.
#
#  Usage:
#    sudo ./install.sh                 interactive menu
#    sudo ./install.sh --docker        Docker Compose
#    sudo ./install.sh --vps           systemd + nginx
#    ./install.sh --local              local preview (no root)
#
#  Options:
#    --domain example.com   configure nginx and a Let's Encrypt certificate
#    --email  you@site.com  ACME contact address
#    --port   8080          application port
#    --no-tls               skip certificate issuance
#    --yes                  accept defaults, never prompt
# =============================================================================
set -Eeuo pipefail

APP_NAME="koko-did-that"
APP_USER="koko"
APP_DIR="/opt/koko-did-that"
CONFIG_DIR="/etc/koko-did-that"
LOG_DIR="/var/log/koko-did-that"
DATA_DIR="/var/lib/koko-did-that"
DEFAULT_PORT=8080
REPO_URL="${KOKO_REPO_URL:-https://github.com/MadaSito/koko-did-that.git}"

MODE=""
DOMAIN=""
EMAIL=""
PORT="$DEFAULT_PORT"
ASSUME_YES=0
USE_TLS=1

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
SOURCE_DIR=""
TMP_CLONE=""

# --- output -----------------------------------------------------------------
c_reset=$'\033[0m'; c_gold=$'\033[38;5;179m'; c_red=$'\033[31m'
say()  { printf '%s\n' "$*"; }
step() { printf '\n%s▸ %s%s\n' "$c_gold" "$*" "$c_reset"; }
warn() { printf '%s! %s%s\n' "$c_red" "$*" "$c_reset" >&2; }
die()  { warn "$*"; exit 1; }

banner() {
  cat <<'EOF'

  K O K O   D I D   T H A T
  ─────────────────────────────────────────────
  Luxury hair atelier · website installer
  Docker · VPS (systemd + nginx) · local preview
  ─────────────────────────────────────────────

EOF
}

cleanup() { [ -n "$TMP_CLONE" ] && rm -rf "$TMP_CLONE"; }
trap cleanup EXIT

# --- helpers ----------------------------------------------------------------
have() { command -v "$1" >/dev/null 2>&1; }

confirm() {
  local prompt="$1" default="${2:-y}"
  if [ "$ASSUME_YES" -eq 1 ]; then return 0; fi
  local reply
  read -r -p "$prompt [${default}] " reply || true
  reply="${reply:-$default}"
  case "$reply" in [yY]*) return 0 ;; *) return 1 ;; esac
}

ask() {
  local prompt="$1" default="${2:-}" reply
  if [ "$ASSUME_YES" -eq 1 ] || [ ! -t 0 ]; then printf '%s' "$default"; return 0; fi
  read -r -p "$prompt${default:+ [$default]}: " reply || true
  printf '%s' "${reply:-$default}"
}

require_root() {
  [ "$(id -u)" -eq 0 ] || die "This mode needs root. Re-run with sudo."
}

need_linux() {
  [ "$(uname -s)" = "Linux" ] || die "Docker and systemd modes require Linux. Use --local on macOS or Windows."
}

pkg_install() {
  if have apt-get; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq && apt-get install -y -qq "$@"
  elif have dnf; then
    dnf install -y -q "$@"
  elif have yum; then
    yum install -y -q "$@"
  else
    die "No supported package manager found (apt, dnf or yum)."
  fi
}

ensure_node() {
  if have node && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then
    say "  Node $(node -v) already installed."
    return 0
  fi
  step "Installing Node.js 22 LTS"
  if have apt-get; then
    pkg_install ca-certificates curl gnupg
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
      > /etc/apt/sources.list.d/nodesource.list
    apt-get update -qq && apt-get install -y -qq nodejs
  else
    curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
    pkg_install nodejs
  fi
  have node || die "Node.js installation failed."
  say "  Installed Node $(node -v)."
}

ensure_docker() {
  if have docker && docker compose version >/dev/null 2>&1; then
    say "  Docker $(docker --version | awk '{print $3}' | tr -d ,) with Compose already installed."
    return 0
  fi
  step "Installing Docker Engine and Compose plugin"
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
  have docker || die "Docker installation failed."
}

ensure_nginx() {
  if have nginx; then say "  nginx already installed."; return 0; fi
  step "Installing nginx and certbot"
  if have apt-get; then
    pkg_install nginx certbot python3-certbot-nginx
  else
    pkg_install nginx certbot python3-certbot-nginx || pkg_install nginx certbot
  fi
}

fetch_source() {
  if [ -f "$SCRIPT_DIR/server.js" ] && [ -d "$SCRIPT_DIR/site" ]; then
    SOURCE_DIR="$SCRIPT_DIR"
    return 0
  fi
  step "Fetching source from $REPO_URL"
  have git || pkg_install git
  TMP_CLONE="$(mktemp -d)"
  git clone --depth 1 "$REPO_URL" "$TMP_CLONE/repo" >/dev/null 2>&1 \
    || die "Could not clone the repository. Set KOKO_REPO_URL or run from a checkout."
  SOURCE_DIR="$TMP_CLONE/repo"
}

# --- nginx ------------------------------------------------------------------
configure_nginx() {
  local domain="$1" port="$2"
  ensure_nginx
  step "Configuring nginx for $domain"
  install -d -m 0755 /var/www/certbot

  if [ "$USE_TLS" -eq 1 ]; then
    sed -e "s|__DOMAIN__|$domain|g" "$SOURCE_DIR/deploy/nginx.conf" \
      > "/etc/nginx/sites-available/$APP_NAME.conf"
    ln -sf "/etc/nginx/sites-available/$APP_NAME.conf" "/etc/nginx/sites-enabled/$APP_NAME.conf"
    rm -f /etc/nginx/sites-enabled/default
    nginx -t || die "nginx configuration is invalid."
    systemctl reload nginx

    if [ ! -d "/etc/letsencrypt/live/$domain" ]; then
      step "Requesting a Let's Encrypt certificate"
      certbot --nginx -d "$domain" --non-interactive --agree-tos \
        --email "${EMAIL:-admin@$domain}" --redirect || \
        warn "Certificate issuance failed. The HTTP site is still running; re-run certbot once DNS points here."
    fi
  else
    cat > "/etc/nginx/sites-available/$APP_NAME.conf" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;

    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
    ln -sf "/etc/nginx/sites-available/$APP_NAME.conf" "/etc/nginx/sites-enabled/$APP_NAME.conf"
    rm -f /etc/nginx/sites-enabled/default
    nginx -t && systemctl reload nginx
  fi
  say "  nginx is serving $domain → 127.0.0.1:$port"
}

# --- modes ------------------------------------------------------------------
deploy_docker() {
  require_root; need_linux
  ensure_docker
  fetch_source
  step "Building and starting the container"
  cd "$SOURCE_DIR"
  [ -f .env ] || cp .env.example .env
  sed -i "s|^PORT=.*|PORT=$PORT|" .env
  if grep -q '^IP_HASH_SALT=$' .env; then
    sed -i "s|^IP_HASH_SALT=.*|IP_HASH_SALT=$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')|" .env
  fi
  if [ -n "$DOMAIN" ] && grep -q '^ALLOWED_ORIGIN=$' .env; then
    sed -i "s|^ALLOWED_ORIGIN=.*|ALLOWED_ORIGIN=https://$DOMAIN|" .env
  fi
  docker compose up -d --build
  say "  Container started."

  if [ -n "$DOMAIN" ]; then
    configure_nginx "$DOMAIN" "$PORT"
  else
    warn "No domain supplied — the site is bound to 127.0.0.1:$PORT only."
    say "  Put a reverse proxy or tunnel in front of it before exposing it."
  fi
  verify "http://127.0.0.1:$PORT/healthz"
}

deploy_vps() {
  require_root; need_linux
  ensure_node
  fetch_source

  step "Creating the service account and application directory"
  id -u "$APP_USER" >/dev/null 2>&1 || \
    useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
  install -d -m 0755 "$APP_DIR"
  install -d -m 0750 -o "$APP_USER" -g "$APP_USER" "$CONFIG_DIR" "$LOG_DIR" "$DATA_DIR"

  rm -rf "${APP_DIR:?}/site" "${APP_DIR:?}/lib" "${APP_DIR:?}/content"
  cp -R "$SOURCE_DIR/site" "$APP_DIR/site"
  cp -R "$SOURCE_DIR/lib" "$APP_DIR/lib"
  cp -R "$SOURCE_DIR/content" "$APP_DIR/content"
  cp "$SOURCE_DIR/server.js" "$SOURCE_DIR/package.json" "$APP_DIR/"
  chown -R root:root "$APP_DIR"
  chmod -R a+rX "$APP_DIR"

  if [ ! -f "$CONFIG_DIR/koko.env" ]; then
    local salt
    salt="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    cat > "$CONFIG_DIR/koko.env" <<EOF
NODE_ENV=production
PORT=$PORT
HOST=127.0.0.1
SITE_ROOT=$APP_DIR/site
LOG_DIR=$LOG_DIR
DATA_DIR=$DATA_DIR
LOG_LEVEL=info
TRUST_PROXY=1
RATE_LIMIT=300
IP_HASH_SALT=$salt
ALLOWED_ORIGIN=$([ -n "$DOMAIN" ] && echo "https://$DOMAIN" || echo "")

# Optional analytics. Leave blank to keep both vendors off. When set, they
# load only after a visitor grants analytics consent.
CLARITY_PROJECT_ID=
POSTHOG_KEY=
POSTHOG_HOST=https://us.i.posthog.com
EOF
  fi
  chown root:"$APP_USER" "$CONFIG_DIR/koko.env"
  chmod 0640 "$CONFIG_DIR/koko.env"

  step "Installing the systemd unit"
  sed -e "s|/opt/koko-did-that|$APP_DIR|g" \
      -e "s|/var/log/koko-did-that|$LOG_DIR|g" \
      -e "s|^User=koko|User=$APP_USER|" \
      -e "s|^Group=koko|Group=$APP_USER|" \
      "$SOURCE_DIR/deploy/koko-did-that.service" > "/etc/systemd/system/$APP_NAME.service"
  systemctl daemon-reload
  systemctl enable --now "$APP_NAME"

  if [ -n "$DOMAIN" ]; then
    configure_nginx "$DOMAIN" "$PORT"
  else
    warn "No domain supplied — the service listens on 127.0.0.1:$PORT."
  fi
  verify "http://127.0.0.1:$PORT/healthz"
}

deploy_local() {
  fetch_source
  cd "$SOURCE_DIR"
  step "Starting a local preview on http://localhost:$PORT"
  say "  Press Ctrl+C to stop."
  PORT="$PORT" node server.js
}

verify() {
  local url="$1"
  step "Health check"
  for _ in 1 2 3 4 5; do
    if have curl && curl -fsS --max-time 3 "$url" >/dev/null 2>&1; then
      say "  OK — $url responded."
      return 0
    fi
    sleep 1
  done
  warn "Health check did not pass yet. Inspect logs:"
  if [ "$MODE" = "docker" ]; then say "  docker compose logs -f"; else say "  journalctl -u $APP_NAME -f"; fi
}

summary() {
  local host="${DOMAIN:-localhost}"
  local scheme="http"
  [ -n "$DOMAIN" ] && [ "$USE_TLS" -eq 1 ] && scheme="https"
  cat <<EOF

  ─────────────────────────────────────────────
  $APP_NAME is deployed.

  URL          $scheme://$host
  Mode         $MODE
  Health       $scheme://$host/healthz

  Manage:
    Docker     docker compose -f $SOURCE_DIR/docker-compose.yml ps
    systemd    systemctl status $APP_NAME
    Logs       journalctl -u $APP_NAME -f
  ─────────────────────────────────────────────

EOF
}

# --- arguments --------------------------------------------------------------
while [ $# -gt 0 ]; do
  case "$1" in
    --docker) MODE="docker" ;;
    --vps|--bare-metal) MODE="vps" ;;
    --local) MODE="local" ;;
    --domain) shift; DOMAIN="${1:-}" ;;
    --email) shift; EMAIL="${1:-}" ;;
    --port) shift; PORT="${1:-$DEFAULT_PORT}" ;;
    --no-tls) USE_TLS=0 ;;
    --yes|-y) ASSUME_YES=1 ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done

banner

if [ -z "$MODE" ]; then
  say "  1) Docker Compose        recommended, isolated and reproducible"
  say "  2) VPS with systemd      no Docker, nginx + TLS in front"
  say "  3) Local preview         runs on this machine only"
  say ""
  choice="$(ask "Choose a deployment [1-3]" "1")"
  case "$choice" in
    1) MODE="docker" ;;
    2) MODE="vps" ;;
    3) MODE="local" ;;
    *) die "Invalid choice." ;;
  esac
fi

if [ "$MODE" != "local" ]; then
  if [ -z "$DOMAIN" ] && [ "$ASSUME_YES" -eq 0 ]; then
    DOMAIN="$(ask "Domain name (leave blank for IP-only)" "")"
  fi
  if [ -n "$DOMAIN" ] && [ -z "$EMAIL" ] && [ "$USE_TLS" -eq 1 ] && [ "$ASSUME_YES" -eq 0 ]; then
    EMAIL="$(ask "Email for Let's Encrypt notices" "admin@$DOMAIN")"
  fi
fi

say ""
say "  Mode:   $MODE"
say "  Port:   $PORT"
say "  Domain: ${DOMAIN:-none}"
say "  TLS:    $([ "$USE_TLS" -eq 1 ] && echo yes || echo no)"
say ""

case "$MODE" in
  docker) deploy_docker; summary ;;
  vps)    deploy_vps; summary ;;
  local)  deploy_local ;;
esac
