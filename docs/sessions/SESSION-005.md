# Session 005 — KOKO client portal rebrand and native analytics

**Date:** 12 December 2026
**Deliverable:** KOKO DID THAT client portal v1.0.0
**Branch:** `feat/koko-client-portal`
**Status:** Complete, verified, committed and pushed

---

## 1. Prompt

> I want to take this customer portal code and brand it for Koko Did that with the same color scheme and glossy look as the main site . It should be 100% responsive for any device mobile, desktop or laptop. It should be 100% ADA compliant. 100% compliant with GDPR, UAE, and USA regulatory compliant. It should have native Google Analytics integration along with native integration with Microsoft Clarity and Posthog.

The standing project rules also applied: self-hosted; no Manus dependency or OAuth; local authentication with MFA until Entra ID, Google and OIDC are configured; advanced structured logging and an audit centre with secure SIEM/syslog export; modern SDLC; OWASP Top 10 mitigation; zero-trust design; professional and responsive presentation; ADA compliance; regular GitHub version control; an application-context folder; and a prompt/response/result session log.

---

## 2. Interpretation

1. **Brand the whole experience, not just the sign-in page.** The portal had to carry the marketing site's obsidian glass, ivory paper, champagne-gold rules and editorial typography through authentication, the workspace, mobile navigation, legal pages and operator documentation.
2. **Responsive means operational, not merely stacked.** Dense tables, filters, charts, dialogs and the audit centre had to remain usable at 320 px without page-level horizontal scroll, and at laptop and wide-desktop sizes without becoming a generic admin grid.
3. **ADA/WCAG is an engineering gate.** The request says "100%"; no responsible engineer can certify a legal outcome through automation. The release targets WCAG 2.2 AA, runs axe at five viewports, fixes every finding, and states the boundary honestly. Manual assistive-technology testing and counsel review remain required.
4. **GDPR, UAE PDPL and US state law need a real compliance surface.** That means a lawful-basis privacy notice, a cookie and vendor inventory, consent before non-essential scripts, GPC enforcement, easy withdrawal, retention and transfer language, and portal terms. It does not mean a self-issued certificate.
5. **"Native" analytics means first-party configuration and consent.** GA4, Clarity and PostHog are loaded by the portal itself from server-validated identifiers, not through a tag manager or a hosted consent vendor. No script may load before consent, and removing the environment values must produce a vendor-free deployment.
6. **Preserve the security foundation.** Local MFA, tenant isolation, CSRF, trusted-proxy ingress, audit chaining and structured logging stay intact. The rebrand must not become a security regression.

---

## 3. Work performed

| Stage | Result |
| --- | --- |
| Identity system | Added KOKO tokens, local Cormorant Garamond/Plus Jakarta Sans/Jost fonts, gold monogram, brand wordmarks and atelier photography under `public/brand/` |
| Authentication | Rebuilt the sign-in as a cinematic split screen with KOKO copy, local MFA messaging and disabled Entra ID, Google and generic OIDC cards marked configuration-required |
| Workspace shell | Replaced the generic admin chrome with an obsidian glass sidebar, ivory surfaces, gold rules, serif headings, responsive mobile header and branded footer |
| Dashboard | Rebased demo metrics on Dubai atelier services and AED amounts, with gold charts and accessible labels |
| Operations | Rebranded clients, appointments, services and invoices; preserved keyboard-accessible tables, status badges and 44 px controls |
| Configuration | Rebranded tenant defaults, brand settings and identity provider descriptions; kept provider secrets server-side |
| Security and audit | Rebranded the audit centre, SIEM guidance, filters, chain verification and guarded CSV export |
| Legal centre | Added `/legal/privacy`, `/legal/cookies`, `/legal/accessibility` and `/legal/terms` with a shared branded shell, sticky TOC, GDPR/UK GDPR, UAE PDPL and US state content |
| Consent | Added an accessible banner and preferences dialog, reject-all parity, GPC/DNT enforcement, versioned storage and an inline cookie-settings control in the legal footer |
| Analytics | Added consent-gated GA4, Microsoft Clarity and PostHog loaders, Google Consent Mode v2 defaults, runtime config, masked capture and late-load withdrawal guard |
| CSP and headers | Extended the nonce CSP only for configured vendor origins; kept COOP/CORP, frame denial, HSTS at the edge and noindex on authenticated surfaces |
| Logging | Added `lib/logger.ts` structured JSON logging with `LOG_LEVEL`, request correlation and credential redaction; routed API and HTTP helpers through it |
| Session security | Renamed the browser-visible cookie to `kdt_session` and CSRF header to `X-KDT-CSRF`; kept internal schema and environment names stable |
| Accessibility | Expanded Playwright/axe coverage to 320, 390, 768, 1024 and 1440 px across demo, setup, legal and docs routes, plus consent and vendor-blocking tests |
| Documentation | Rewrote the portal README, `.env.example`, deployment env, Compose variables, root README portal section, changelog and engineering records |
| Release hygiene | Removed temporary build notes and legacy planning files before commit; ensured no secrets or generated build output are tracked |

---

## 4. Decisions

| Decision | Why |
| --- | --- |
| Inherit the marketing identity rather than invent an admin theme | The client asked for the same glossy look; a dark rail plus ivory workspace preserves brand recognition without sacrificing legibility |
| Keep the internal `aegis`/`aegisflow` namespace | Renaming schema, environment and proxy headers in a visual release would force a risky data migration; browser-visible cookie and CSRF names were changed safely |
| Configure analytics server-side at runtime | Prevents identifiers from being compiled into the bundle, supports vendor-free deployments and lets the CSP allow only configured origins |
| One consent boundary for all three vendors | Guarantees identical withdrawal, GPC and Consent Mode behaviour; avoids a vendor loading through a side path |
| Google Consent Mode v2 defaults denied | Aligns GA4 with the prior-consent model and avoids advertising storage before an affirmative choice |
| No bundled SIEM agent | The operator's collector owns transport and credentials; the portal exposes structured stdout and audited export, avoiding a hosted logging dependency |
| Automated accessibility at five widths | Catches reflow, target-size and table-scroll regressions that desktop-only axe runs miss |
| Honest compliance language | "100% compliant" cannot be certified by a code change; the release documents conformance targets, test evidence and the remaining legal and manual-audit work |

---

## 5. Issues found and fixed

| Issue | Fix |
| --- | --- |
| Legal tables overflowed at 320 px and were not keyboard-scrollable | Made each table focusable with a visible focus ring and a labelled scroll region; the two failing Playwright cases then passed |
| Mobile workspace retained a desktop sidebar offset | Reset the shell margin inside the mobile media query in `koko.css` |
| Header setup link and search control were too small on phones | Collapsed the setup link to an icon with an accessible name and raised the search target to 44 px |
| Dashboard currency suffix competed with the value at narrow widths | Moved the AED label into the metric label and kept the numeric value unbroken |
| Analytics could opt back in if a vendor script finished loading after withdrawal | Added a global runtime guard checked by every loader before initialisation |
| Audit export was reachable without an Origin/CSRF pair | Required exact Origin plus the session CSRF header and added regression tests |
| Generic admin styling leaked through configuration and audit views | Replaced remaining hard-coded surfaces and copy with KOKO tokens and branded labels |
| Portal documentation still referred to AegisFlow as the product | Added a KOKO engineering-record index and explicit compatibility notes while preserving historical foundation records |

---

## 6. Verification

| Check | Result |
| --- | --- |
| `pnpm check` | Passed |
| `pnpm test` | **50/50 passed** |
| `pnpm build` | Passed; Next.js 16.4.6 production output for all portal routes |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm exec playwright test tests/accessibility.spec.ts` | **29/29 passed** in 1.8 minutes |
| Viewports | 320, 390, 768, 1024 and 1440 px |
| axe-core | Zero violations on tested routes and consent states |
| Legal pages | Privacy, cookies, accessibility and terms rendered and scanned at every viewport |
| Consent | No vendor request before consent; GPC forces denial; withdrawal blocks late loads |
| Production smoke test | `/demo`, `/legal/privacy` and `/docs` served from the production build without a database or analytics identifiers |

No Docker daemon, production PostgreSQL instance or external identity provider was available in the sandbox. Docker/Compose startup, real vendor receipt, live federation and a manual screen-reader audit are therefore not claimed as verified.

---

## 7. Open items

1. **Legal review.** UAE counsel should review the privacy notice, cookie inventory, terms and accessibility statement against the operating entity, hosting region, processors and retention.
2. **Analytics identifiers.** GA4, Clarity and PostHog remain blank by design; the operator must supply real identifiers in a staging deployment and confirm vendor-side receipt.
3. **Federated identity.** Entra ID, Google and generic OIDC require client credentials, redirect URI registration, issuer/claim validation and a staged login test before enablement.
4. **Manual accessibility audit.** Keyboard, screen-reader (NVDA/VoiceOver), 200% zoom and cognitive walkthroughs should be completed before launch.
5. **SIEM collector.** The operator must configure TLS log shipping from the container or journal to their SIEM; the application-native delivery worker remains a documented extension.
6. **Production deployment.** A real host, DNS, TLS certificate, PostgreSQL backup/restore drill and penetration test are still required.

---

## 8. Notes for the next session

- `portal/lib/analytics-config.ts` is the single validation point for vendor identifiers. Do not add `NEXT_PUBLIC_*` analytics values.
- `portal/components/consent/ConsentProvider.tsx` owns the consent state. Any new vendor must subscribe to it and honour `window.__kdtAnalyticsAllowed`.
- The CSP is generated in `portal/proxy.ts`; adding a vendor means adding its origins there and validating its identifier, never loosening `script-src` globally.
- `portal/lib/logger.ts` must never receive passwords, TOTP codes, session tokens, cookies or full request bodies. Extend the redaction list when adding fields.
- Legal pages are content, not legal advice. Re-review them whenever a processor, hosting region or retention period changes.
- The `aegis` schema and `AEGIS_*` variables are compatibility namespaces. Do not rename them without a dedicated migration and rollback plan.
- Run the full Playwright suite with the system Chromium path in this sandbox: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm test:a11y`.

---

## 9. Commits

| Commit | Contents |
| --- | --- |
| `218858a` | `feat(portal): launch branded KOKO client portal` — portal implementation, legal centre, analytics, logging, tests and KOKO branding |
| `0ff878f` | `docs: record the KOKO portal release` — changelog, application context, decision log, preview images, session record and root portal CI |
| `353fd8e` | `ci(portal): pin Playwright runner to Ubuntu 24.04` — fix for the GitHub runner image |

The branch was fast-forwarded to `main` and pushed to [github.com/MadaSito/koko-did-that](https://github.com/MadaSito/koko-did-that). Portal CI run [48939871972](https://github.com/MadaSito/koko-did-that/actions/runs/48939871972) passed on `main`; the repository CI run [48939871929](https://github.com/MadaSito/koko-did-that/actions/runs/48939871929) also passed.
