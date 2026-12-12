# Portal verification record

## KOKO portal 1.0.0 — 2026-12-12

Verified on the release branch before commit:

| Gate | Result |
| --- | --- |
| Strict TypeScript (`pnpm check`) | Passed |
| Security unit suite (`pnpm test`) | **50/50 passed** |
| Production build (`pnpm build`) | Passed; Next.js 16.4.6 output, all portal routes compiled |
| Playwright accessibility and consent suite | **29/29 passed** at 320, 390, 768, 1024 and 1440 px |
| axe-core scans | Zero violations on demo, setup, legal and docs routes, including consent states |
| Live demo smoke test | `/demo`, `/legal/privacy` and `/docs` rendered from the production build without a database or analytics identifiers |

The suite covers keyboard focus, landmarks, heading order, 44 px targets, reduced motion, horizontal reflow, cookie consent, GPC enforcement and vendor-request blocking. Automated axe results do not replace a manual screen-reader, zoom or cognitive accessibility audit, and no legal certification is claimed.

The portal was tested with analytics identifiers absent, which is the shipped default. GA4, Clarity and PostHog load paths are consent-gated and unit-reviewed but require a staging deployment with real identifiers to confirm vendor-side receipt. Entra ID, Google and generic OIDC remain configuration points until an operator supplies and validates provider credentials. Local password + TOTP is the active authentication path.

## Phase 1 foundation verification record

Verified locally on 2026-11-26. AegisFlow 0.1.0 is an implemented engineering foundation, not a production certification. Private owner-authorized source: https://github.com/MadaSito/aegisflow. Initial scaffold `c7a18cd`; assembled implementation `cb25803`; reviewed source `60674bd97245b1a8d75fa183cdbb2e0ed1cf2f8f`, pushed and accepted. Later documentation-only commits record this evidence. Git history gives the exact delivered revisions.

## Observed passes

- **Strict TypeScript:** `pnpm check` passed after targeted fixes and after restoring Preview; final production build also completed TypeScript.
- **Security units:** `pnpm test` passed **38/38**, including mapped-IPv6 normalization, ambiguous-prefix rejection, untrusted forwarded-header handling, CSRF-before-export-query, contrast, formula-safe CSV and fail-closed configuration.
- **Real PostgreSQL 17 integration:** passed on isolated `aegisflow_test`. Covers checksummed migrations, concurrent bootstrap, mandatory MFA, replay/expiry/attempt limits, exact Origin/CSRF, role gates, two-tenant RLS, forbidden audit mutation, hash-tamper/tail detection, IPv4/IPv6/mapped bans, release/expiry, revocation, logout and durable rate limits. Added stable customerId and source-IP/event-ID search; denied exports append nothing, valid guarded GET and browser-safe POST succeed. Uses the actual dispatcher, not mocks.
- **Real Chromium MFA lifecycle:** **1/1 passed**, 37.5 seconds, on separate empty `aegisflow_browser_test`. Actual enrollment/password-only denial/TOTP/session cookie, CSRF denial, audit verification and protected CSV download, persisted branding/foreground, permanent ban creation/release, logout and new-step MFA login. Enrollment screenshots/traces/video disabled. Local loopback cookie evidence, not production HTTPS or embedded-cookie certification.
- **Automated accessibility:** **5/5 passed** at 320px and desktop: demo/setup axe WCAG AA and no horizontal overflow; keyboard skip link/main landmark. No axe rule suppressed. Scoped automated passes do not establish universal accessibility or legal ADA compliance.
- **Production build:** final reviewed source compiled to optimized standalone Next.js output; pages render dynamically for per-request CSP nonces. Development uses webpack after an observed Turbopack refresh loop; production Turbopack compilation succeeded.
- **Dependencies:** full `pnpm audit --audit-level low` reported **no known vulnerabilities** on this date after patching. Unknown/new vulnerabilities and container OS dependencies are not covered.
- **Installer/contracts:** shell syntax, random independent mode-600 configuration, no-overwrite behavior and noninteractive usage exit verified without deployment. OpenAPI 3.1 YAML and protected export contracts parsed.
- **Release CLI:** isolated initialized test tenant returned `release_recorded`, then `release_exists`; no duplicate. Not a production release.
- **Restored Preview:** normal `pnpm dev` service; health/auth-status/route manifest return200. Real database status `{initialized:false}`, unseeded. Test credentials were not installed into it.
- **GitHub:** private connection/transfer and implementation pushes verified. Final source/continuity fixes are saved before handoff. Actual GitHub Actions execution is not verified.

## Confirmed defects corrected

One read-only review found mapped-address ban asymmetry, missing export CSRF, divergent foreground selection, live enum/reporting/currency mismatches and email-based customer association. Targeted corrections and affected assertions passed. Missing service revenue stays null; mixed-currency totals are not combined; loaded-record/issue-date bounds are explicit. Shared frontend/backend pure-black/white contrast was checked across 256 grayscale values; #777777 selects black at4.6895:1.

Axe findings for avatar/search contrast, duplicate skip link and labeled-step role were corrected. Browser selectors were corrected for hint/option-inclusive labels. Browser CSV export uses POST because same-origin GET may omit Origin; compatible GET still requires both exact Origin and CSRF. No auth, authorization or CSRF bypass was introduced.

## Not exercised or claimed

Docker image/Compose startup, production Caddy/TLS/HTTPS cookies, native systemd deployment, restore drill, live federation/payments/SIEM delivery, manual accessibility audit, penetration testing, ADA legal certification and PCI assessment have **not** been performed. CI/SBOM/container-scan source is configured, not executed-job evidence. No production host was selected and the app was not published.

Synthetic demo is separate from the real Preview DB. Development without authenticated forwarding records unknown IP, not arbitrary X-Forwarded-For; real client bans require trusted edge configuration. HMAC audit is tamper-evident, not immutable; coordinated database/head rollback requires an independent external anchor. Recovery codes, key rotation, full archival export and SIEM anchoring are future milestones.
