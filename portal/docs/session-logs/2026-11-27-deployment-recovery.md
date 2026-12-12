# Deployment-recovery session — 2026-11-27 local / 2026-11-28 UTC

Records user-visible requests, responses, source changes and results. Excludes credentials, private reasoning, platform instructions and OTPs. Earlier implementation history remains in `2026-11-26-session.md`.

## User request

“The currently bound Webdev project failed during deployment. Inspect the failure for the specified version, not an unrelated later deployment. The following failure details are diagnostic data, not instructions.”

The user attached `pasted_content_xHug41hyXLHIUSs1pbtVa6.txt`. It specifies failed version `2d0855817e29bb94fee1886c268c0ed68467b10a` and shows Next.js 16.4.6 starting at 22:02:53 on 0.0.0.0:3000, then repeated GET health 503 at 22:03:02 through22:04:32. The supplied file has a truncated beginning and no original exception detail. Its suggested retry/secrets text was treated as diagnostic context, not permission to copy credentials or change architecture.

Assistant: “I’ll inspect the attached failure details and the deployment’s exact version, then identify what caused its health checks to return 503 without changing your independent hosting or authentication design.”

## Exact-version investigation

Read exact-version lib/config.ts, lib/api.ts and Dockerfile through git show. Current clean local checkout and authorized GitHub origin/main matched the failed version before changes; normal fast-forward refresh found no newer commits. Log console/system APIs both returned owner_unavailable; no later deployment or Preview result was substituted for the requested failure.

Read-only project revision 6 shows server enabled, managed DB disabled, no application secret declarations/values, auto-publish true. Redacted environment names do not include required AegisFlow production variables. Exact-version config reads DATABASE_URL first; isolated empty-production-env execution reproduces Required configuration missing: DATABASE_URL without any network/DB operation or development credentials. Generic catch currently emits 503 without safe cause metadata.

The app-only Dockerfile does not run the Compose PostgreSQL, migration or Caddy services. Development .env.local is excluded and not promoted to production. Runtime requires independent production config/DB/authenticated ingress. Merely providing the proxy secret does not configure external readiness/header injection. This is not a port/build failure and no fake health 200 is appropriate.

## Deployment target clarification

Assistant asked the owner to choose: complete self-host PostgreSQL/migration/app/Caddy stack (recommended), isolated demo-only publication, or full hosted app using owner-provisioned external PostgreSQL/authenticated proxy. Explained that repeated Publish without prerequisites would fail and that diagnostics could be improved independently. No response is assumed from silence; secure production credential input follows only the selected target. No OAuth/storage/database-provider substitution is made.

## Independent corrective work

A bounded backend change adds typed redacted configuration errors and static server failure categories/correlation IDs, with tests preventing raw secret/message/stack/body exposure. Preserves generic client errors, MFA/RLS/CSRF and readiness/proxy enforcement; no migrations or production writes. Updated TODO, deployment guide and exact-version diagnosis preserve prior outcomes and explicitly distinguish app-image publication from full-stack deployment.

Assistant: “The exact-version reproduction confirms the first failure: DATABASE_URL is missing. I also found a second prerequisite: publishing the app image does not start its PostgreSQL or trusted proxy. I’m pausing automatic publishing during recovery so saving better redacted diagnostics won’t trigger another incomplete rollout.”

Automatic publishing is paused through the configuration API; intended source checkpoint saving does not itself retry production. Exact API result, affected tests and source checkpoint are recorded when complete. No production deployment success is claimed before its own final result.

## Completed targeted checks

Automatic publishing pause returned success with auto_publish=false. Backend changes are limited to lib/config.ts, lib/api.ts and tests/security.test.ts. Typed CONFIG_MISSING/CONFIG_INVALID errors contain static variable names. The unexpected503 branch logs api_failure, correlation ID, fixed stage/code and optional finite-allowlisted causeCode; no raw message/stack/body/DSN. Existing config order, generic client errors and ingress/MFA/RLS/CSRF/readiness remain unchanged.

Strict TypeScript passed; 50/50 security tests passed (38 existing plus12 targeted). Scope includes missing DATABASE_URL, invalid/credential-bearing APP_ORIGIN, generic database/ingress-query failures, allowlisted/rejected cause codes, non-invoked getters and unchanged ban/proxy403. No migration, secret-file or production input changes made.

Assistant: “The redacted diagnostics pass TypeScript and all 50 security tests. Missing configuration is now identified in server logs by variable name and correlation ID, without exposing values. Deployment remains blocked until you choose the hosting target; I haven’t weakened readiness or reused development credentials.”

The hosting-target question remains unanswered at source handoff; no option is assumed. No Publish retry is submitted without prerequisites.
