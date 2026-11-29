<p align="center">
  <img src="brand/logos/svg/01-statement-light.svg" alt="KOKO DID THAT" width="420">
</p>

<p align="center">
  <strong>Design review 01</strong> · Six identities · Three website directions<br>
  A Dubai luxury hair atelier, built as an international beauty house.
</p>

---

## What this repository is

A complete, runnable **design review** for the KOKO DID THAT marketing site, plus everything needed to host it: a zero-dependency server, a hardened Docker image, a VPS installer, and CI that checks accessibility, contrast and links on every push.

It is intentionally framework-free. The client is choosing a direction; the production build comes after that decision.

| | |
| --- | --- |
| **Client** | KOKO DID THAT, Dubai |
| **Founder** | Charles Chinenye |
| **Phase** | Design review 01 |
| **Stack** | HTML · CSS · vanilla JS · Node 22 (standard library only) |
| **Runtime dependencies** | None |
| **Licence** | Proprietary — see [LICENSE](LICENSE) |

---

## The three directions

<p align="center">
  <img src="docs/preview/layout-a.jpg" alt="Direction A — Maison Editorial" width="32%">
  <img src="docs/preview/layout-b.jpg" alt="Direction B — Galerie Blanche" width="32%">
  <img src="docs/preview/layout-c.jpg" alt="Direction C — Cinema Noir" width="32%">
</p>

<p align="center">
  <strong>A · Maison Editorial</strong> — obsidian, asymmetric, magazine-like<br>
  <strong>B · Galerie Blanche</strong> — ivory, centred, architectural<br>
  <strong>C · Cinema Noir</strong> — full-bleed, title-card, immersive
</p>

The review hub at `site/index.html` presents all three alongside the ten identities, with live screenshots and rationale.

---

## The ten identities

Ten concepts in two series, each drawn as vector outlines in obsidian, ivory and gold.

<p align="center">
  <img src="docs/preview/series-a.jpg" alt="Series A — The Statement, The Maison, The Seal, The Question, The Deco, The Heirloom" width="80%">
</p>

<p align="center">
  <strong>Series A, the original six</strong> — 01 Statement · 02 Maison · 03 Seal · 04 Question · 05 Deco · 06 Heirloom<br>
  plus 07 The Monogram and 08 the App Icon
</p>

<p align="center">
  <img src="docs/preview/series-b.jpg" alt="Series B — The Arch, The Masthead, The Monoline, The Braid" width="80%">
</p>

<p align="center">
  <strong>Series B, drawn after the first review</strong> — 09 Arch · 10 Masthead · 11 Monoline · 12 Braid
</p>

Series A answers "how should the name be set?"; Series B answers "what does the house look like when the name is not there?" The gallery at `site/logos.html` shows every mark in all three colourways.

---

## See it in sixty seconds

```bash
git clone https://github.com/MadaSito/koko-did-that.git
cd koko-did-that
npm start          # → http://localhost:8080
```

No `npm install`. There is nothing to install.

Open `http://localhost:8080/` for the review hub, then:

- **Identities** — `/logos.html`
- **Direction A, Maison Editorial** — `/layout-a.html`
- **Direction B, Galerie Blanche** — `/layout-b.html`
- **Direction C, Cinema Noir** — `/layout-c.html`

---

## Deploy

One installer, three modes. It detects the platform, installs what is missing, configures TLS and verifies the health endpoint.

```bash
sudo ./install.sh                 # interactive: Docker / VPS / local
sudo ./install.sh --docker --domain kokodidthat.com --email ops@kokodidthat.com
sudo ./install.sh --vps --domain kokodidthat.com --email ops@kokodidthat.com
./install.sh --local              # preview only, no root
```

| Mode | What it does |
| --- | --- |
| **Docker** | Builds the image, starts Compose with a read-only root filesystem, drops all capabilities, binds to `127.0.0.1` and puts nginx in front |
| **VPS** | Creates a `koko` service account, installs Node 22 and a hardened systemd unit, configures nginx and a Let's Encrypt certificate |
| **Local** | Runs the server on your machine for review |

Manual Docker:

```bash
cp .env.example .env
docker compose up -d --build
curl http://127.0.0.1:8080/healthz
```

### GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes `site/` on every push to `main`. Two one-time settings are required, because the workflow token is not allowed to create a Pages site:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. **Settings → Secrets and variables → Actions → Variables → New repository variable:** `PAGES_ENABLED` = `true`.

Until both are set, the workflow skips cleanly instead of failing. After that, the site is published at `https://<owner>.github.io/koko-did-that/` on every push.

---

## Repository map

```
site/                    the deployable site
  index.html             review hub
  logos.html             identity gallery
  layout-a|b|c.html      the three directions
  portal.html             client portal preview
  404.html
  legal/                 privacy, terms, cookies, accessibility
  assets/                css, js, fonts, images, brand marks
  robots.txt · sitemap.xml · llms.txt · site.webmanifest
brand/
  logos/svg/             vector identity package (source of truth)
  photography/           full-resolution image masters
docs/
  context/               application context, design system, architecture, decisions
  sessions/              prompt/response/result log for every session
deploy/                  nginx and systemd templates
scripts/                 identity, asset and quality pipelines
server.js                production static server
install.sh               interactive installer
Dockerfile · docker-compose.yml
```

---

## Quality gates

```bash
npm test
```

Runs three zero-dependency checks, and CI runs the same on every push:

| Command | What it proves |
| --- | --- |
| `npm run check:links` | Every internal link and anchor resolves |
| `npm run check:contrast` | Every text token pair meets WCAG 2.1 AA |
| `npm run check:a11y` | Alt text, labels, headings, no inline styles, no duplicate ids |

The container job additionally builds the image, boots it read-only, waits for `/healthz` and asserts the security headers.

---

## Security posture

- Strict CSP with a per-request nonce and **no inline styles or scripts**.
- `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP; HSTS when TLS is terminated in front.
- Path traversal protection, method allow-list, per-IP rate limiting, request IDs.
- Structured JSON logs to stdout, ready for a log shipper.
- Container: non-root, read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`.
- systemd: `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `SystemCallFilter=@system-service`, empty capability set.

Full design, including the production authentication and audit roadmap, is in [docs/context/ARCHITECTURE.md](docs/context/ARCHITECTURE.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

---

## Documentation

| Document | Contents |
| --- | --- |
| [Application context](docs/context/APPLICATION_CONTEXT.md) | Brand, scope, palette, content model, roadmap, open questions |
| [Design system](docs/context/DESIGN_SYSTEM.md) | Tokens, typography, components, motion, accessibility contract |
| [Architecture](docs/context/ARCHITECTURE.md) | Current and target architecture, identity, audit log, SIEM, OWASP mapping |
| [Decisions](docs/context/DECISIONS.md) | Fourteen ADRs with context and consequences |
| [Sessions](docs/sessions/) | Chronological log of prompts, work and results |

---

## Status

| Item | State |
| --- | --- |
| Six identity concepts | Complete |
| Three layout directions | Complete |
| Review hub and identity gallery | Complete |
| Legal pages and accessibility statement | Draft, pending legal review |
| Deployment (Docker / VPS / Pages) | Complete |
| CI quality gates | Complete |
| Production application, auth, audit centre | Designed, not built — phase 3–4 |

Photography is AI-generated placeholder work and must be replaced before launch. Prices, address and WhatsApp number are placeholders.
