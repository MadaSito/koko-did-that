import type { Metadata } from 'next';
import { LegalShell, type LegalSection } from '@/components/legal/LegalShell';

export const metadata: Metadata = {
  title: 'Privacy notice',
  description: 'How KOKO DID THAT collects, uses, protects and shares personal data in the client and atelier portal, including GDPR, UAE PDPL and US state privacy rights.',
  robots: { index: false, follow: false },
};

const sections: LegalSection[] = [
  {
    id: 'scope',
    title: 'Who we are and what this notice covers',
    content: (
      <>
        <p>
          This notice explains how KOKO DID THAT (“KOKO”, “we”, “us”) handles personal data in the KOKO DID THAT
          client and atelier portal (the “Portal”). The Portal is operated for the KOKO atelier and its authorised
          team members. It is not a public social network.
        </p>
        <p>
          The KOKO entity that operates your atelier is the data controller for account, appointment, client and
          transaction records. Where a salon or atelier uses the Portal to manage its own clients, that business is
          the controller of its client records and KOKO acts as its processor unless a separate agreement says
          otherwise. The operator of a self-hosted deployment may be a different organisation; in that case, that
          organisation is the controller and this notice describes the privacy features built into the software.
        </p>
        <p>
          This notice is written to address the EU and UK General Data Protection Regulation (GDPR), the UAE Federal
          Decree-Law No. 45 of 2021 on the Protection of Personal Data (PDPL), and United States state privacy laws
          including the California Consumer Privacy Act as amended by the CPRA. It does not create rights that are
          broader than those provided by the law that applies to you.
        </p>
      </>
    ),
  },
  {
    id: 'data',
    title: 'Personal data we collect',
    content: (
      <>
        <p>We collect only what is needed to operate the Portal and keep it secure. The categories are:</p>
        <table tabIndex={0}>
          <thead>
            <tr><th>Category</th><th>Examples</th><th>Source</th></tr>
          </thead>
          <tbody>
            <tr><td>Account and identity</td><td>Name, email address, role, password hash, encrypted authenticator seed, account status</td><td>You or your atelier administrator</td></tr>
            <tr><td>Authentication and security</td><td>Session identifiers, one-time challenge records, source IP address, device and browser user agent, ban records, security events</td><td>Your device and our security controls</td></tr>
            <tr><td>Appointment and client records</td><td>Client name, email, phone, visit history, service notes and appointment status</td><td>You or atelier staff</td></tr>
            <tr><td>Services and invoices</td><td>Service names, durations, prices, invoice numbers, amounts, currency and payment status</td><td>Atelier staff</td></tr>
            <tr><td>Audit records</td><td>Action, actor, timestamp, outcome, correlation identifier, resource and tamper-evident hash metadata</td><td>Generated automatically</td></tr>
            <tr><td>Preferences</td><td>Analytics consent choice, Global Privacy Control signal, theme and accessibility preferences</td><td>Your browser and choices</td></tr>
            <tr><td>Analytics data (only with consent)</td><td>Pages viewed, interactions, approximate location derived from IP, device type, browser, session recordings with content masked</td><td>Google Analytics 4, Microsoft Clarity and PostHog, when enabled by the operator</td></tr>
          </tbody>
        </table>
        <p>
          We do not ask for government identifiers, payment card numbers, health records or biometric templates in
          the Portal. Please do not place sensitive information in free-text appointment notes. If your atelier needs
          to record health or allergy information, it should use a lawful basis for special-category data and a
          separate, access-controlled process.
        </p>
      </>
    ),
  },
  {
    id: 'purposes',
    title: 'Why we use personal data and our lawful bases',
    content: (
      <>
        <table tabIndex={0}>
          <thead>
            <tr><th>Purpose</th><th>Lawful basis (GDPR / UAE PDPL)</th></tr>
          </thead>
          <tbody>
            <tr><td>Create and secure your account, authenticate you and enforce mandatory MFA</td><td>Performance of a contract; legitimate interests in security; legal obligation where records must be kept</td></tr>
            <tr><td>Manage appointments, client records, services and invoices</td><td>Performance of a contract with you or your atelier; legitimate interests of the atelier</td></tr>
            <tr><td>Detect, investigate and prevent fraud, abuse and unauthorised access</td><td>Legitimate interests in protecting the Portal and its users; legal obligation</td></tr>
            <tr><td>Maintain tamper-evident audit logs and respond to lawful requests</td><td>Legal obligation; legitimate interests in accountability and dispute resolution</td></tr>
            <tr><td>Measure portal performance with Google Analytics 4, Microsoft Clarity and PostHog</td><td>Your consent, which you may withdraw at any time</td></tr>
            <tr><td>Send service, security and legal notices</td><td>Performance of a contract; legal obligation; legitimate interests</td></tr>
          </tbody>
        </table>
        <p>
          We do not use Portal data for advertising, profiling with legal or significant effects, or the sale or
          sharing of personal information for cross-context behavioural advertising. We do not knowingly process
          children’s data through the Portal.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and analytics choices',
    content: (
      <>
        <p>
          Strictly necessary storage keeps you signed in and protects requests against cross-site forgery. Analytics
          storage is optional and is blocked until you choose “Allow analytics”. A Global Privacy Control signal
          automatically keeps analytics off. You can reopen <a href="/legal/cookies">Cookie settings</a> at any time.
        </p>
        <p>
          When enabled, Google Analytics 4, Microsoft Clarity and PostHog may receive pseudonymous identifiers,
          page and interaction events, approximate location, device and browser information. Clarity session
          recordings are configured to mask the Portal’s main content and form inputs. We enable Google Consent Mode
          v2 with advertising storage, advertising user data and advertising personalisation denied. See the{' '}
          <a href="/legal/cookies">Cookie notice</a> for the full inventory and retention periods.
        </p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'How we share data',
    content: (
      <>
        <p>We share personal data only where necessary and with appropriate safeguards:</p>
        <ul>
          <li><strong>Service providers.</strong> Hosting, database, email delivery, security monitoring and support providers that process data on documented instructions.</li>
          <li><strong>Analytics providers, with consent.</strong> Google LLC (Google Analytics 4), Microsoft Corporation (Clarity) and PostHog Inc. or a self-hosted PostHog instance, depending on the operator’s configuration.</li>
          <li><strong>Your atelier.</strong> Authorised owners, administrators and staff who need the data to provide services to you.</li>
          <li><strong>Professional advisers and authorities.</strong> Where required by law, a valid legal request, or to establish, exercise or defend legal claims.</li>
          <li><strong>Business transfer.</strong> In connection with a merger, acquisition or transfer of the atelier, subject to confidentiality and applicable notice requirements.</li>
        </ul>
        <p>
          We do not sell personal information, and we do not share it for cross-context behavioural advertising. We
          do not disclose client records to other atelier tenants. Tenant isolation is enforced in the database with
          row-level security and in the application with tenant-scoped queries.
        </p>
      </>
    ),
  },
  {
    id: 'transfers',
    title: 'International transfers',
    content: (
      <>
        <p>
          KOKO operates from the United Arab Emirates and may use providers in the European Economic Area, the
          United Kingdom, the United States and other countries. Where personal data leaves the UAE or the EEA, we
          rely on an adequacy decision where one applies, or on appropriate safeguards such as the European
          Commission’s Standard Contractual Clauses, the UK International Data Transfer Addendum, and contractual
          commitments required under the UAE PDPL. We assess providers’ security and transfer practices before
          onboarding and review them periodically.
        </p>
        <p>
          Because the Portal can be self-hosted, the operator of a self-hosted instance chooses its hosting region.
          That operator is responsible for its own transfer impact assessment and for publishing its own notice.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep data',
    content: (
      <>
        <p>
          We keep data only as long as needed for the purposes described above, then delete or anonymise it. The
          default retention periods are:
        </p>
        <table tabIndex={0}>
          <thead>
            <tr><th>Record</th><th>Default retention</th></tr>
          </thead>
          <tbody>
            <tr><td>Account and profile</td><td>While the account is active, then up to 30 days after closure, unless a longer period is required by law</td></tr>
            <tr><td>Appointments, client records and invoices</td><td>As configured by the atelier, normally up to 7 years for tax and accounting records</td></tr>
            <tr><td>Authentication and security events</td><td>Up to 12 months, with shorter retention for raw network identifiers where feasible</td></tr>
            <tr><td>Audit chain</td><td>Up to 12 months by default; the operator may extend this for accountability or legal hold</td></tr>
            <tr><td>Analytics</td><td>Per the configured vendor settings; typically up to 14 months in Google Analytics 4, 30 days in Microsoft Clarity and 12 months in PostHog</td></tr>
            <tr><td>Consent preference</td><td>Until you clear browser storage or the consent version changes</td></tr>
          </tbody>
        </table>
        <p>
          Backup copies may persist for a limited disaster-recovery window. We isolate and delete them when they
          expire. Where a legal hold applies, we preserve only the records reasonably necessary and restrict access.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'How we protect data',
    content: (
      <>
        <p>
          The Portal is designed with a default-deny, zero-trust posture. Controls include Argon2id password hashing,
          mandatory TOTP multi-factor authentication, encrypted authenticator seeds, opaque session tokens with
          rotation and revocation, exact-origin and CSRF validation, tenant row-level security, least-privilege
          database roles, rate limiting, IP and CIDR bans, a nonce-based Content Security Policy, and an
          HMAC-SHA256 chained audit log. Production deployments require TLS and a trusted reverse proxy that
          overwrites client-IP headers.
        </p>
        <p>
          No system is perfectly secure. If we become aware of a breach that is likely to result in a risk to your
          rights, we will notify the relevant regulator and affected individuals without undue delay and in line
          with the GDPR, the UAE PDPL and applicable US state breach laws.
        </p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your privacy rights',
    content: (
      <>
        <p>Subject to the law that applies to you, you may have the right to:</p>
        <ul>
          <li>know whether we process your personal data and request a copy;</li>
          <li>correct inaccurate or incomplete data;</li>
          <li>delete data, subject to legal retention obligations;</li>
          <li>restrict or object to certain processing, including direct marketing;</li>
          <li>receive portable data in a structured, commonly used format;</li>
          <li>withdraw consent for analytics at any time, without affecting processing already carried out;</li>
          <li>opt out of sale or sharing (we do not sell or share for behavioural advertising);</li>
          <li>limit the use of sensitive personal information (we do not intentionally collect it);</li>
          <li>use an authorised agent, and not be discriminated against for exercising your rights; and</li>
          <li>lodge a complaint with a supervisory authority.</li>
        </ul>
        <p>
          To make a request, email <a href="mailto:privacy@kokodidthat.com">privacy@kokodidthat.com</a>. We will verify
          your identity using information already associated with your account and will not ask you to send a
          password or one-time code. California residents may also use an authorised agent with written permission.
          If we deny a request, you may appeal by replying to our decision; we will explain the outcome in writing.
        </p>
        <p>
          <strong>Supervisory authorities.</strong> In the UAE, you may contact the UAE Data Office. In the EEA, you
          may complain to your local supervisory authority. In the UK, you may contact the Information
          Commissioner’s Office. In the United States, you may contact your state attorney general. We would welcome
          the chance to resolve your concern first.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes, contact and children',
    content: (
      <>
        <p>
          The Portal is intended for atelier staff and adult clients. It is not directed to children under 18, and we
          do not knowingly collect their data. If you believe a child has created an account, contact us so we can
          investigate and delete it.
        </p>
        <p>
          We may update this notice to reflect changes in the Portal or the law. We will post the new version here,
          update the date, and provide a prominent notice in the Portal where the change is material. Where consent
          is the lawful basis, we will ask again before using data for a new purpose.
        </p>
        <p>
          <strong>Controller contact:</strong> KOKO DID THAT, Dubai, United Arab Emirates.
          Email <a href="mailto:privacy@kokodidthat.com">privacy@kokodidthat.com</a>.
          Security reports: <a href="mailto:security@kokodidthat.com">security@kokodidthat.com</a>.
        </p>
        <div className="legal-callout">
          <p>
            <strong>Important.</strong> This notice describes the software’s privacy design and the intended
            practices of the KOKO atelier. It is not a substitute for legal advice. The entity operating your
            deployment must confirm its legal name, registered address, representative, retention schedule and
            transfer mechanism before going live, and should have counsel review this notice against its actual
            processing.
          </p>
        </div>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalShell
      eyebrow="Privacy & data protection"
      title="Your data, held with care."
      description="A clear account of what the KOKO DID THAT portal collects, why it is needed, how it is protected, and the choices and rights available to you under the GDPR, the UAE PDPL and US state privacy laws."
      updated="12 December 2026"
      sections={sections}
    />
  );
}
