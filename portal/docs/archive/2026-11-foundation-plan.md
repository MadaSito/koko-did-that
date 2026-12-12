# AegisFlow implementation plan

## Approved source and scope

The attached v1.1 architecture is the product specification. Its execution prompt explicitly starts with Phase 1: repository scaffolding, PostgreSQL schema with row-level security, hash-chained audit logs, bootstrap local authentication with mandatory MFA, security ban-store foundation, application context, and session logs. AegisFlow is a provisional name selected from the document, not a verified trademark.

Build this foundation now, with an elegant responsive workspace and clearly labeled synthetic demonstration data so the user can explore the product before configuring a real instance. Demo routes cannot access real tenant data or perform real security operations. Protected workspace routes require actual local MFA authentication; no development login bypass.

## Implementation

Use Next.js App Router, TypeScript, React, CSS, accessible Radix primitives where appropriate, Node.js API routes, and independent PostgreSQL 17+ with parameterized SQL and tenant RLS. Use Argon2id, TOTP with replay protection, encrypted factor seeds, hashed opaque sessions, CSRF protection, permission checks, and rate limiting. This initial server-side opaque session design differs from the later Ed25519 access-token/refresh-token design; document that explicit milestone boundary.

Implement local bootstrap through a high-entropy deployment token, password creation, TOTP enrollment, and verification before granting a session. Provide audit filtering/export and correlated detail views; implement IP/CIDR ban creation, expiry/release, application ingress enforcement, and session revocation. White-label colors use the WCAG luminance formula and derive readable foregrounds. Establish service, booking, customer, invoice, identity-provider, security, integration, and release-history schemas. Show Entra ID, Google, generic OIDC, and SAML as unconfigured until real provider integration is implemented; never pretend live SSO works.

Supply Docker Compose, a non-root application Dockerfile, Caddy TLS configuration, a deployment-method installer (Docker/VPS/bare metal), migrations, CI checks, unit/integration tests, and accessibility tooling. Actual production integrations, payments, Helm HA, WebAuthn, custom asset sanitization, SIEM transport workers, automated containment, native apps, and complete lifecycle conversion remain future milestones tracked explicitly. Security configuration surfaces must distinguish stored settings from a verified integration.

No Manus libraries, OAuth, storage APIs, remote fonts, application services, or branding are used at runtime. The development Preview and source checkpoint transport are development tools only. Self-hosted sessions default to Secure/Strict; embedded HTTPS Preview explicitly uses Secure/None with CSRF protections. Plain-HTTP loopback is a separate configuration. Production refuses insecure secrets and public HTTP.

GitHub connection uses the owner's repository confirmation. Until connected, save checkpoints in the development repository and report the GitHub blocker rather than claiming a GitHub push. Maintain semantic version, conventional commits, application context, and redacted chronological session records. Do not claim universal vulnerability elimination, ADA legal certification, PCI certification, or implemented zero-knowledge proofs.

## Project structure

- `app/`: Next.js pages, layouts, and versioned API routes.
- `components/`: workspace shell, accessible controls, charts, module screens, and enrollment flow.
- `lib/`: database transactions, authorization, cryptography, audit chain, network policy, contrast calculations, and schemas.
- `db/migrations/`: independent PostgreSQL schema, RLS, roles, and append-only controls.
- `deploy/`: Docker/Caddy configuration and method-selecting installer.
- `tests/`: unit and real-database integration coverage.
- `docs/architecture/`: decisions, threat model, and API contract.
- `docs/app-context/`: living application implementation and limitations.
- `docs/session-logs/`: user-visible prompts, responses, changes, and results; never secret values or private reasoning.
- `.github/workflows/`: quality, accessibility, dependency/security checks.

## Design

Considered directions: Swiss operational editorial (0.07), warm atelier workspace (0.05), and dark terminal SOC (0.03). Select Swiss operational editorial for approachable small-business operations without sacrificing security clarity.

**Design movement:** contemporary Swiss typography and editorial enterprise software. **Core principles:** calm hierarchy, generous whitespace, precise operational information, and clear status language. **Color philosophy:** warm off-white surfaces and graphite typography, with deep forest teal as the ownable action color and restrained amber for risk. **Layout paradigm:** a narrow persistent navigation rail, left-aligned page narrative, asymmetric operational panels, and edge-to-edge tabular views. Mobile uses a collapsible drawer and stacked content.

**Signature elements:** angular shield monogram, tiny uppercase section labels, and fine-rule separators. **Interaction:** immediate filter feedback, explicit confirm dialogs for containment actions, no fake success, and meaningful empty states. **Animation:** subtle 120–180ms opacity and panel transitions, honoring reduced-motion; no decorative motion. **Typography:** locally bundled Geist Sans with system fallback and monospace for correlation identifiers; bold editorial page headlines and compact readable table text.

**Brand essence:** sovereign service operations for growing businesses, with security built in. Personality: composed, capable, transparent. **Voice:** direct and reassuring; examples: “Your business, in clear view.” and “Review activity. Act with confidence.” **Wordmark:** AegisFlow paired with a geometric overlapping shield mark. **Signature color:** deep forest teal `#174F46`.
