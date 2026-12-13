import type { Metadata } from 'next';
import { LegalShell, type LegalSection } from '@/components/legal/LegalShell';

export const metadata: Metadata = {
  title: 'Engineering notes',
  description: 'Architecture, security, analytics, audit and deployment notes for the self-hosted KOKO DID THAT portal.',
  robots: { index: false, follow: false },
};

const sections: LegalSection[] = [
  {
    id: 'overview',
    title: 'What this portal is',
    content: (
      <>
        <p>
          The KOKO DID THAT client and atelier portal is a self-hostable Next.js application for appointment, client,
          service, invoice and security operations. It is designed for a single atelier or a small group of
          authorised team members, with explicit tenant isolation and no dependency on an external agent runtime,
          hosted OAuth service or hosted identity provider.
        </p>
        <p>
          The public <a href="/demo">demo workspace</a> uses synthetic records and cannot make live API calls. The
          authenticated workspace uses the same interface with data scoped to the signed-in user’s tenant.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security architecture',
    content: (
      <>
        <p>
          The Portal follows a default-deny, zero-trust approach: every request is authenticated and authorised on
          the server, every tenant-scoped query is constrained in the database, and no browser-supplied value is
          trusted for identity or network location.
        </p>
        <ul>
          <li><strong>Passwords:</strong> Argon2id hashing with per-user salts and bounded verification parameters.</li>
          <li><strong>MFA:</strong> mandatory TOTP for local accounts; authenticator seeds are encrypted at rest with AES-256-GCM and a versioned associated-data label.</li>
          <li><strong>Sessions:</strong> opaque random tokens, hashed at rest, eight-hour expiry, revocation, and a separate CSRF token for authenticated mutations.</li>
          <li><strong>Request integrity:</strong> exact <code>Origin</code> checks, <code>SameSite</code> cookies, CSRF validation and no-store responses for sensitive routes.</li>
          <li><strong>Tenant isolation:</strong> PostgreSQL row-level security plus tenant-scoped application queries and least-privilege database roles.</li>
          <li><strong>Abuse controls:</strong> durable rate limits, account and IP challenge limits, and expiring IPv4/IPv6 CIDR bans.</li>
          <li><strong>Browser hardening:</strong> nonce-based Content Security Policy with <code>strict-dynamic</code>, frame-ancestors denial, COOP/CORP, HSTS at the edge, a strict referrer policy and a restrictive permissions policy.</li>
          <li><strong>Audit integrity:</strong> append-only events linked with an HMAC-SHA256 hash chain and server-side verification.</li>
        </ul>
        <p>
          Production requires TLS and a trusted reverse proxy that overwrites the client-IP and proxy-authentication
          headers. The application rejects untrusted ingress rather than accepting arbitrary forwarding headers.
        </p>
      </>
    ),
  },
  {
    id: 'authentication',
    title: 'Authentication and provider setup',
    content: (
      <>
        <p>
          Local authentication with mandatory MFA is the only method active by default. The interface includes
          provider cards for Microsoft Entra ID, Google and generic OpenID Connect so operators can see the intended
          integration points. Federated sign-in stays disabled until the operator supplies client credentials,
          redirect URIs, issuer metadata and a verified token-validation configuration.
        </p>
        <p>
          Provider configuration is server-side only. Client secrets must never be exposed to the browser or committed
          to the repository. Use the deployment environment file with restricted permissions. The application does
          not use an external agent runtime, hosted identity service or hosted session.
        </p>
        <p>
          For an Entra ID integration, register an application in the Microsoft Entra admin centre, configure a
          confidential web client, set the redirect URI to <code>https://your-portal.example/api/v1/auth/oidc/callback</code>,
          and grant only the scopes needed for sign-in and basic profile claims. For Google, use an OAuth 2.0 web
          client with the same callback pattern. For generic OIDC, verify the issuer, discovery document, signing
          keys and claim mapping before enabling the provider.
        </p>
      </>
    ),
  },
  {
    id: 'analytics',
    title: 'Analytics and consent',
    content: (
      <>
        <p>
          Google Analytics 4, Microsoft Clarity and PostHog are integrated natively but disabled until the operator
          supplies a measurement or project identifier and the visitor gives consent. Configuration is read at
          runtime from the server, not compiled into the browser bundle, so an identifier cannot be enabled by a
          client-side change.
        </p>
        <table tabIndex={0}>
          <thead>
            <tr><th>Variable</th><th>Purpose</th></tr>
          </thead>
          <tbody>
            <tr><td><code>GA4_MEASUREMENT_ID</code></td><td>Google Analytics 4 measurement ID, for example <code>G-XXXXXXXXXX</code></td></tr>
            <tr><td><code>CLARITY_PROJECT_ID</code></td><td>Microsoft Clarity project identifier</td></tr>
            <tr><td><code>POSTHOG_KEY</code></td><td>PostHog project API key</td></tr>
            <tr><td><code>POSTHOG_HOST</code></td><td>PostHog ingestion host, including a self-hosted instance if used</td></tr>
          </tbody>
        </table>
        <p>
          The consent layer stores a versioned choice in first-party local storage, honours Global Privacy Control,
          exposes an accessible preferences dialog, and loads vendor scripts only after an affirmative choice.
          Withdrawal disables the vendor state and prevents re-initialisation on the next page. GA4 uses Consent Mode
          v2 with advertising signals denied; Clarity recordings mask the workspace and dialogs; PostHog receives
          only allow-listed, PII-free events.
        </p>
      </>
    ),
  },
  {
    id: 'audit',
    title: 'Audit, logging and SIEM forwarding',
    content: (
      <>
        <p>
          The audit centre records authentication, authorisation, administrative, security and data-access events
          with actor, tenant, source, correlation identifier, outcome and hash-chain metadata. Authorised
          administrators can search by actor, action, outcome, source IP, resource and date, inspect correlated
          events, verify the chain and export a formula-safe CSV or JSON record. Export itself is audited.
        </p>
        <p>
          Application logs are structured and written to stdout/stderr for collection by the host’s log pipeline.
          They are designed to avoid passwords, tokens, authentication codes, full request bodies and other secrets.
          For a SIEM or syslog target, forward the container or systemd journal through a TLS-capable collector such
          as Vector, Fluent Bit, rsyslog with TLS or your cloud logging agent. Restrict egress to the collector,
          authenticate both ends where supported, and monitor delivery failures.
        </p>
        <div className="legal-callout">
          <p>
            <strong>Deployment boundary.</strong> A durable, application-native SIEM delivery worker with retries,
            mTLS and delivery verification is not enabled by default. The audit export and structured logs provide the
            ingestion surface; the operator must configure and test the collector. This boundary is documented so a
            dashboard status is never mistaken for verified delivery.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'deployment',
    title: 'Deployment',
    content: (
      <>
        <p>
          The repository includes a Docker Compose deployment with PostgreSQL 17 and Caddy TLS, plus a bare-metal
          systemd path for a VPS. From a reviewed checkout, the installer generates unique secrets in a protected
          environment file, applies forward-only migrations and starts the application behind the TLS proxy.
        </p>
        <p>
          Required production values include <code>DATABASE_URL</code>, <code>APP_ORIGIN</code>,
          <code>AEGIS_ENCRYPTION_KEY</code>, <code>AEGIS_AUDIT_KEY</code>, <code>BOOTSTRAP_TOKEN</code>,
          <code>SESSION_COOKIE_MODE</code> and <code>TRUSTED_PROXY_SECRET</code>. Back up PostgreSQL together with the
          encryption and audit keys; losing the encryption key prevents authenticator decryption, and losing the audit
          key prevents chain verification. Never commit the environment file.
        </p>
        <p>
          Run <code>bash deploy/install.sh --method docker</code> for the container path, or follow the VPS guide for
          the systemd path. Complete first-admin setup with the one-time bootstrap token, enrol TOTP, then remove or
          rotate the bootstrap token according to the deployment guide.
        </p>
      </>
    ),
  },
  {
    id: 'compliance',
    title: 'Privacy, accessibility and compliance',
    content: (
      <>
        <p>
          The Portal is designed around the GDPR, the UAE PDPL and US state privacy laws, with a consent-gated
          analytics layer, data-minimised events, documented retention, processor controls and a published privacy
          notice. It is designed to WCAG 2.2 AA with keyboard support, visible focus, semantic landmarks, responsive
          reflow, reduced-motion support and tested contrast.
        </p>
        <p>
          These are engineering controls and design targets, not a certification. Before launch, the operator should
          have counsel review the legal pages against its actual entity, hosting region, processors and retention,
          and commission a manual accessibility audit. The ADA does not issue a compliance certificate, and no
          software can guarantee compliance in every jurisdiction without an operator-specific assessment.
        </p>
        <p>
          Read the <a href="/legal/privacy">privacy notice</a>, <a href="/legal/cookies">cookie notice</a>,{' '}
          <a href="/legal/accessibility">accessibility statement</a> and <a href="/legal/terms">terms of use</a>.
        </p>
      </>
    ),
  },
  {
    id: 'status',
    title: 'Release status and support',
    content: (
      <>
        <p>
          <strong>Release 1.0.0</strong> covers the branded portal, local MFA, tenant-isolated workspace, audit centre,
          responsive design, legal centre and consent-gated analytics integrations. Live booking, payment capture,
          custom asset uploads and fully activated federation remain roadmap items and are labelled as such in the
          interface.
        </p>
        <p>
          For deployment help, security reports or accessibility feedback, use the contact addresses in the legal
          pages. Do not include credentials, authentication codes or client records in a support message.
        </p>
      </>
    ),
  },
];

export default function DocsPage() {
  return (
    <LegalShell
      eyebrow="Engineering & deployment"
      title="Considered technology, quietly working."
      description="How the KOKO DID THAT portal is built, secured, measured and deployed — including the boundaries an operator must configure before going live."
      updated="12 December 2026"
      sections={sections}
    />
  );
}
