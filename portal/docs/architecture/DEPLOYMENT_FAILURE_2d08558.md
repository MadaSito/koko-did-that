# Deployment failure — version 2d08558

Investigated 2026-11-28 UTC following the owner's report on 2026-11-27 local time. Target is **2d0855817e29bb94fee1886c268c0ed68467b10a**, not another deployment. Version-specific source was read directly with `git show`; the current working checkout and authorized origin/main matched that version before recovery edits.

## Observed failure

The supplied record shows Next.js 16.4.6 starting a new rollout instance at 22:02:52, reporting ready on 0.0.0.0:3000 at 22:02:53, then repeated GET health responses of 503, usually in 0–3ms. The app image therefore started; this was not a compilation failure or a listener-port mismatch. The supplied record does not include an original exception message.

Production console/system log endpoints returned `owner_unavailable` during investigation. No newer/unrelated deployment logs or current Preview success were substituted for the supplied failure.

## Exact code path and configuration

At the failed version, `handleApi` calls `config()` before database/role/ingress readiness. Configuration calls `required('DATABASE_URL')` first; missing values throw immediately. The catch deliberately converts unexpected errors into generic 503 Service unavailable and logs request correlation/status/duration, but no safe diagnostic category. This explains why the supplied log tail does not identify the missing input.

Read-only project configuration at investigation revision 6 has server enabled, managed database disabled and no custom production declarations/values. Redacted environment names contain none of DATABASE_URL, APP_ORIGIN, AEGIS_ENCRYPTION_KEY, AEGIS_AUDIT_KEY, BOOTSTRAP_TOKEN or TRUSTED_PROXY_SECRET. No production credential values were read. The historical deployment environment is not separately retrievable from these endpoints; current absence and exact-version configuration behavior support the missing-configuration diagnosis, not a retrospective credential inspection.

A focused reproduction executes only the exact-version `lib/config.ts` with an explicitly empty production application environment: its first failure is Required configuration missing: DATABASE_URL. It makes no network calls, uses no development secrets and changes no database.

## Full-stack mismatch

The Dockerfile final stage starts only the Next.js standalone app. The protected development `.env.local` is excluded from image inputs and is not automatically promoted to production. PostgreSQL, its durable volume, separate migration tools and Caddy are defined in `deploy/compose.yml`; publishing the app Dockerfile does not run that Compose stack. Configuration and independent database/proxy infrastructure must be provisioned before a full app-image deployment can become ready.

Even after values exist, production requires an authenticated proxy that overwrites X-Aegis-Proxy-Token/X-Aegis-Client-IP. The Dockerfile internal probe supplies them, but an external hosting probe is a different request. Merely setting TRUSTED_PROXY_SECRET does not arrange trusted header injection on that external route. A full hosted deployment needs this readiness/ingress contract explicitly resolved; it is not justified to remove validation or trust arbitrary forwarded headers.

## Recovery boundaries

The owner is choosing between the complete self-host PostgreSQL/migration/app/Caddy stack, a clearly isolated demo-only publication, or an app-only host with independently provisioned external PostgreSQL and authenticated ingress. None is silently substituted. Mandatory local MFA, tenant RLS, audit integrity, CSRF and no proprietary runtime dependencies remain unchanged. Credentials must be supplied securely and independently from development.

Targeted source recovery adds static redacted failure categories and configuration names/correlation IDs so missing configuration and generic database failures are distinguishable server-side without disclosing values/DSNs/stacks/bodies. It does not itself provision infrastructure or establish deployment success. Client error bodies remain generic and readiness fails closed. Actual test/checkpoint/deployment results are recorded when completed.

No Publish retry is justified while production prerequisites remain missing. Automatic publishing was paused successfully during recovery. Source saving therefore does not intentionally request another incomplete rollout. The owner’s selected target and production prerequisite setup remain pending.

## Affected verification

Typed CONFIG_MISSING / CONFIG_INVALID diagnostics identify static configuration names only. Structured api_failure events use correlation ID, a fixed stage/code and finite-allowlisted cause codes, never raw messages/stacks/DSNs/request contents. Client responses remain generic and all readiness/security ordering is unchanged. Strict TypeScript passed; 50/50 security tests passed (38 existing plus 12 targeted regressions). Tests include missing DATABASE_URL, invalid APP_ORIGIN, generic DB/ingress failures, non-invoked exception getters and unchanged banned/untrusted ingress403. No production credentials, migration or readiness bypass was introduced. This source fix improves diagnosis; it does not resolve missing infrastructure.
