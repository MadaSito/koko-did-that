# Session 004 — Appearance modes and consent-gated analytics

**Date:** 11 December 2026
**Deliverable:** v1.1.0 — light/dark/system themes and native Microsoft Clarity + PostHog integration
**Status:** Complete, verified, released

---

## 1. Prompt

The client sent two requests together:

> can you add a light mode version of the site and a system mode with the button to choose which one to choose

> also make sure the site can intengrate with Microsoft Clarity and Posthog natively and make sure that the policies and noticies are updated to its use

The project rules applied without change: self-hosted, no Manus dependency, local auth with MFA until other providers are configured, advanced logging, modern SDLC, OWASP-aware, ADA, GDPR/UAE PDPL, professional presentation, full responsiveness, version control and context/session logs in the repository.

---

## 2. Interpretation

1. A first-class appearance system, not a one-off palette: system is the default, light and dark are explicit overrides, the choice survives navigation and is exposed through a labelled control that works by keyboard and touch.
2. The cinematic photography bands should stay dark in both themes. Flipping the whole site to light would wash out the imagery and break the art direction; the reading surfaces, navigation, forms, cards, tables and legal pages should switch.
3. Clarity and PostHog must be **native**: configured by the deployment, served through the application, gated by the existing consent manager, masked for privacy, and removable by deleting environment values. No hard-coded project identifiers, no third-party tag manager.
4. Adding vendors changes the privacy disclosure. Consent must be refreshed, the cookie inventory must list the new keys, and the privacy notice must name the processors, transfers and retention.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Token architecture | Added semantic tokens (`--surface`, `--surface-2/3`, `--text`, `--text-muted`, `--gold-ink`, `--header-bg`, `--header-line`, `--fg-muted`) and a `[data-theme="light"]` block in `tokens.css` |
| Stylesheet refactor | Replaced hard-coded obsidian/ivory/muted/gold values across `site.css` and `components.css`; body, header, veil and cards now follow the active theme |
| Appearance layer | New `theme.css`: dark-scope reset for cinematic bands, light header and form surfaces, wordmark swap, toggle and panel styles, small-screen layout |
| Pre-paint init | New `theme-init.js` reads `kdt.theme.v1`, resolves system preference and sets `data-theme`, `data-theme-choice` and `theme-color` before the first paint |
| Controller | New `theme.js`: radio sync, storage, cross-tab sync, live `matchMedia` response, disclosure open/close, Escape, outside click, focus return and an `aria-live` hint |
| Header | Added the appearance button and three-radio panel; dual wordmarks (`nav-dark.svg` for dark, `nav-light.svg` for light); 44 px targets |
| Analytics config | `server.js` reads `CLARITY_PROJECT_ID`, `POSTHOG_KEY`, `POSTHOG_HOST`, validates them, exposes `GET /api/config` and adds CSP sources only for configured vendors |
| Analytics loader | New `analytics.js`: consent listener, lazy config fetch, Clarity tag injection with consent API, PostHog `array.js` with masked inputs, `identified_only` profiles, opt-out and reset on withdrawal |
| Consent copy | Banner and dialog name both vendors; analytics description explains masking and no ad profiles; policy version 1.1 |
| Cookie policy | Full inventory: theme key, Clarity `_clck`/`_clsk`/`CLID`/`MUID`, PostHog cookie and local storage, with setter, purpose, duration and category |
| Privacy policy | Named processors, lawful basis, international transfer safeguards, vendor retention, security wording corrected |
| Accessibility statement | Appearance control documented; assessment date updated |
| Deployment | `.env.example`, Compose, installer-generated env, Hostinger and VPS guides document all three variables |
| Documentation | README, CHANGELOG, application context, architecture, this log; version 1.1.0 |

---

## 4. Decisions

| Decision | Why |
| --- | --- |
| System is the default, not dark | Matches the saved preference and respects the visitor's OS; dark remains the brand's default rendering when the OS expresses no preference |
| Cinematic bands stay dark in light mode | Photography was art-directed on obsidian; inverting it would reduce contrast and lose the glossy look. The bands are scoped with a token reset instead of duplicating components |
| Two SVG wordmarks, swapped in CSS | The wordmark is outlined artwork, not text; a CSS filter would distort the gold. Both images are in the DOM, one hidden from assistive tech |
| Blocking `theme-init.js` in `<head>` | Prevents a flash of the wrong theme. It is ~600 bytes and runs before paint |
| Vendors configured by environment, not hard-coded | Keeps the repository deployable by anyone, supports EU/self-hosted PostHog, and makes removal a config change |
| `/api/config` instead of inline JSON | The site has a strict no-inline-script CSP. A same-origin endpoint keeps the policy intact and lets the server own validation |
| Consent version bump to 1.1 | Existing consent did not cover the new processors; re-asking is the defensible choice under GDPR Art. 7 and the UAE PDPL |
| `identified_only` plus project-level IP discard | Data minimisation. Clarity masks input content by default; PostHog builds no person profiles for anonymous visitors, and the project is set to discard client IPs |

---

## 5. Issues found and fixed

| Issue | Fix |
| --- | --- |
| Mobile wordmark collapsed to 0 × 0 in the flex header | Replaced `max-width` + `height:auto` with an explicit responsive width and auto height |
| Theme panel opened off the left edge on mobile | Gave the appearance control `margin-left:auto` below the desktop breakpoint so it sits beside the menu button |
| Outline and ghost buttons were dark-on-dark inside light-mode heroes | Reset `--fg`, `--bg`, `--fg-muted` and `--accent` in the dark-scope token block |
| Footer links failed contrast in light mode (20 nodes per page) | Added `--fg-muted` to the dark-scope reset; axe returned to zero |
| Cookie table overflowed at 320 px and was not keyboard scrollable | Wrapped it in a labelled `role="region"` with `tabindex="0"`, focus ring and minimum table width |
| Privacy tables overflowed at 320 px | Wrapped both tables in labelled scroll regions |
| `theme__option input` intercepted label clicks in automation | Expected: the input is visually hidden and the label is the target. Verified with label clicks and keyboard focus |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `npm run build` | 15 pages + sitemap |
| `npm test` | Links 20 pages / 1,213 refs; contrast 15/15; static a11y clean |
| axe-core 4.10.2, 15 pages × 2 themes × 1440/390 px | **0 violations** (60 page scans) |
| axe with the appearance panel open | **0 violations** |
| Horizontal overflow at 320/360/390/768/1024/1280/1440, both themes | None |
| System mode | Follows `prefers-color-scheme` on load and after a live OS change |
| Explicit choice | Persists across reload; panel closes; focus returns to the button; `aria-label` and `theme-color` update |
| Analytics before consent | No request to clarity.ms or posthog.com |
| Analytics after consent | Clarity tag and PostHog `array.js` load under the real CSP; config served from `/api/config` |
| Withdrawal | PostHog opt-out and reset called; consent attribute returns to `essential`; Clarity consent set to false |
| CSP without identifiers | No vendor origin present |

---

## 7. Open items

1. **Legal review** of the 1.1 policies by UAE counsel, especially the Clarity/PostHog transfer language.
2. **Client identifiers** — Clarity project id and PostHog project key are intentionally blank in the repository; the demo runs without them.
3. **PostHog self-hosting** — the loader accepts any HTTPS origin; document the reverse-proxy and retention settings when the client chooses self-hosted PostHog.
4. **Consent analytics on the demo** — the public demo should stay vendor-free until the client supplies identifiers, so no data leaves the sandbox.
5. **Portal authentication** — unchanged from session 003; local MFA first, then Entra ID, OIDC and Google.

---

## 8. Notes for the next session

- `theme-init.js` must stay before the stylesheets and must remain dependency-free; it is the only script that runs before paint.
- A new surface should use the semantic tokens, never `--c-obsidian` or `--c-ivory` directly. Add it to the dark-scope list in `theme.css` only if it is intentionally cinematic.
- `analytics.js` assumes `window.KDT.consent.get()` exists; keep `consent.js` first in `scripts.html`.
- The CSP in `server.js` is the source of truth. Adding a vendor means adding its origins there **and** validating its identifier, not loosening `script-src` globally.
- Re-run `python3 /tmp/axe_themes.py` (or the documented equivalent) after any theme change; the suite covers both palettes and both breakpoints.

---

## 9. Commits

| Commit | Contents |
| --- | --- |
| `a522f5d` | `feat(site): add appearance modes and consent-gated analytics` — tokens, `theme.css`, theme scripts, header control, `/api/config`, CSP, analytics loader, policies, deployment env |
| `06c2014` | `docs: record v1.1 themes, analytics and session 004` — README, changelog, context, architecture, ADRs, previews, version 1.1.0 |

CI run [48767672120](https://github.com/MadaSito/koko-did-that/actions/runs/48767672120) passed: ShellCheck, build, link/contrast/a11y gates and the container smoke test.
