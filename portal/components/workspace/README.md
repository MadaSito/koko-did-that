# Workspace frontend integration

Import the named client component from `@/components/workspace/Workspace` and render it inside a React `Suspense` boundary, because it reads `useSearchParams`. It imports its own scoped `workspace.css`. The main content landmark is `id="main-content"`. Do not wrap it in an additional workspace shell.

```tsx
<Workspace demo />
<Workspace demo={false} user={{ id, name, email, role }} csrfToken={csrfToken} />
```

Views are selected by `?view=overview|appointments|customers|services|payments|security|audit|identity|brand|settings`; Overview also works with no query. The component preserves the current `/demo` or `/workspace` pathname and uses `router.replace` without scrolling. `/setup`, `/login`, and `/docs` links point to the main-owned routes.

## Data and endpoint alignment

`lib/demo.ts` exports `WorkspaceData`, `demoWorkspace`, `emptyWorkspace`, and `normalizeWorkspace`. The normalizer supports camelCase and common snake_case fields. Demo state is cloned per mount. The common request helper explicitly refuses API calls when `demo=true`; demo creation, bans, revocation, branding, invoice downloads, and exports affect only local state or explicitly labeled synthetic downloads.

Live requests include `X-KDT-CSRF`, same-origin credentials, and no-store. Errors support a string `error` or `error.message`. Initial live data is empty; request failures clear data and show an error without injecting synthetic records.

- `GET /api/v1/workspace`: `{appointments, customers, services, invoices, audit, bans, sessions, brand, providers, releases}`.
- `GET /api/v1/audit?search=&action=&outcome=&from=&to=`: `{events, limit}`. Live filter changes debounce by 300ms.
- `GET /api/v1/audit/export` with the same filters: authorized CSV; downloaded as a Blob without assuming JSON.
- `GET /api/v1/audit/verify`: `{valid, checked, brokenAt, reason}`.
- `POST /api/v1/security/bans`: `{cidr, reason, durationHours}`. UI restricts duration to 1–720 hours, requires an 8–500 character reason, and validates IPv4/IPv6 CIDR before submitting.
- `DELETE /api/v1/security/bans/:id`: confirmed release.
- `DELETE /api/v1/security/sessions/:id`: confirmed revocation; revoking the current session redirects to `/login`.
- `PATCH /api/v1/brand`: `{name, primary, secondary, accent}`. UI supports six-digit hex colors and uses the WCAG relative-luminance formula to choose readable text.
- `POST /api/v1/auth/logout`: signs out and redirects to `/login` only after server success.

Audit records use `id, timestamp, action, actorName, actorEmail, sourceIp, outcome, correlationId, hash, previousHash, resource`, plus optional `actorId, sessionId, sequence, metadata`. Ban fields are `id, cidr, reason, expiresAt, createdAt`; session fields are `id, userName, userAgent, sourceIp, createdAt, current`. Other complete types are in `lib/demo.ts`.

The current backend search SQL does not search `sourceIp` or audit event ID, while the frontend's local audit filter and search hint include them. Include those fields in backend audit search if full-history IP/event-ID filtering is required; the frontend already submits the `search` parameter. A search by IP against only the initial loaded audit set otherwise becomes narrower after the server response.

## Scope and honest limitations

Provider cards label Microsoft Entra ID, Google, generic OIDC, and SAML as **Not configured · Coming in Phase 2**; no fake connection buttons are provided. Local auth is active with mandatory MFA. SIEM is **Not connected — delivery worker in Phase 2**. Logo/font uploads are disabled pending the sanitization pipeline. Appointment creation is demo-only; live scheduling, payments, and checkout are not implied to exist. The booking page button opens an explicit read-only service preview. Settings exports contain only a synthetic/non-secret summary and are not advertised as a deployment backup.

## Checks

`pnpm check` passed after integration. A tsx smoke check verified snake_case normalization and that live empty data has no customers. No browser was accessed, as requested. No server was listening on localhost:3000 during the optional HTTP check, so no HTTP/UI validation is claimed. No Git commits were made.
