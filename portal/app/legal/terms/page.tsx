import type { Metadata } from 'next';
import { LegalShell, type LegalSection } from '@/components/legal/LegalShell';

export const metadata: Metadata = {
  title: 'Terms of use',
  description: 'Terms governing use of the KOKO DID THAT client and atelier portal, including account security, acceptable use, client data and liability.',
  robots: { index: false, follow: false },
};

const sections: LegalSection[] = [
  {
    id: 'agreement',
    title: 'Agreement and eligibility',
    content: (
      <>
        <p>
          These terms govern access to the KOKO DID THAT client and atelier portal (the “Portal”). By signing in,
          creating an account or using the Portal, you agree to these terms. If you use the Portal for an atelier,
          salon or other business, you confirm that you are authorised to accept these terms for that business.
        </p>
        <p>
          The Portal is intended for adults aged 18 or over. It is not directed to children. If you do not agree to
          these terms, do not use the Portal. A separate signed service agreement, order form or data processing
          agreement may apply; if it conflicts with these terms, the signed agreement prevails for the services it
          covers.
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'Accounts and security',
    content: (
      <>
        <p>
          Access is by invitation or authorised setup. You must provide accurate account information and keep it
          current. Local accounts require a strong password and a verified time-based one-time password (TOTP). You
          must not share your password, authenticator seed, one-time codes or session with anyone, including another
          team member. Each person must use their own account.
        </p>
        <p>
          You are responsible for activity under your account. Tell us immediately at{' '}
          <a href="mailto:security@kokodidthat.com">security@kokodidthat.com</a> if you suspect unauthorised access,
          a lost device or a compromised authenticator. We may revoke sessions, require re-enrolment, suspend an
          account or restrict network access to protect the Portal and its users.
        </p>
        <p>
          Federated sign-in through Microsoft Entra ID, Google or a generic OpenID Connect provider is available only
          when the atelier operator has configured and enabled it. Local MFA remains available as the default.
        </p>
      </>
    ),
  },
  {
    id: 'services',
    title: 'The Portal and atelier services',
    content: (
      <>
        <p>
          The Portal provides tools to manage appointments, client records, services, invoices and security settings.
          It is a record-keeping and workflow tool. It does not itself provide hair, beauty or medical services, and
          nothing in the Portal is medical, dermatological or financial advice. Service descriptions, prices,
          availability and outcomes are set by the atelier, not by the software.
        </p>
        <p>
          The public demo uses synthetic records and cannot create real appointments, take payments or change a live
          account. Live booking, payment processing and messaging integrations may be added or changed by the
          operator. Where a payment provider is used, its own terms and privacy notice apply.
        </p>
        <p>
          You are responsible for the accuracy of client records you enter, for having a lawful basis to contact
          clients, and for honouring appointment, cancellation and consumer-protection commitments you make to them.
        </p>
      </>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    content: (
      <>
        <p>You must not:</p>
        <ul>
          <li>access the Portal without authorisation, or attempt to bypass authentication, MFA, tenant isolation, rate limits or network bans;</li>
          <li>probe, scan, overload, disrupt or reverse engineer the Portal, or introduce malware or harmful code;</li>
          <li>use another person’s account, impersonate another person, or misrepresent your affiliation;</li>
          <li>upload or enter unlawful, infringing, abusive, discriminatory or malicious content;</li>
          <li>use the Portal to send spam, harass anyone, or process data you have no lawful basis to process;</li>
          <li>scrape or extract data at scale, or use the Portal to build a competing product, except as permitted by law or a separate licence;</li>
          <li>remove copyright, security or attribution notices; or</li>
          <li>use the Portal in breach of sanctions, export controls, privacy law or other applicable law.</li>
        </ul>
        <p>
          Security research is welcome when conducted responsibly. Do not access other users’ data, degrade the
          service, or publish a vulnerability before we have had a reasonable opportunity to fix it. Report findings
          to <a href="mailto:security@kokodidthat.com">security@kokodidthat.com</a>.
        </p>
      </>
    ),
  },
  {
    id: 'client-data',
    title: 'Client data and confidentiality',
    content: (
      <>
        <p>
          As between you and KOKO, you retain ownership of the client, appointment and transaction records you enter.
          You grant KOKO a limited licence to host, process, back up and display that data solely to provide and
          secure the Portal. Where KOKO processes personal data on your behalf, the parties will comply with the
          applicable data processing agreement and privacy law.
        </p>
        <p>
          You must collect client data fairly, provide any required notice, and respect access, correction and
          deletion requests. Do not enter payment card numbers, government identifiers, health records or other
          sensitive data unless the Portal expressly supports that data type and you have a lawful basis and
          appropriate safeguards.
        </p>
        <p>
          We treat your data as confidential and restrict access to authorised personnel and processors who need it.
          We may disclose data where required by law, a valid legal request or to protect the rights, safety and
          security of the Portal, our users or the public, subject to appropriate notice where lawful.
        </p>
      </>
    ),
  },
  {
    id: 'intellectual-property',
    title: 'Intellectual property',
    content: (
      <>
        <p>
          The Portal, its software, design system, text, graphics, logos and documentation are owned by KOKO or its
          licensors and are protected by intellectual-property laws. These terms grant you a limited, revocable,
          non-exclusive, non-transferable right to use the Portal for its intended purpose while your account is
          active. No other rights are granted.
        </p>
        <p>
          “KOKO DID THAT”, the KOKO wordmark and associated marks may not be used without written permission. You may
          not copy, modify, distribute, sell, sublicense or create derivative works from the Portal except as allowed
          by law or a separate written licence. Open-source components remain subject to their own licences.
        </p>
      </>
    ),
  },
  {
    id: 'availability',
    title: 'Availability, changes and support',
    content: (
      <>
        <p>
          We work to keep the Portal available and secure, but we do not promise uninterrupted or error-free service.
          Maintenance, security updates, provider outages and events beyond our reasonable control may interrupt
          access. Where a signed service agreement includes a service level, that agreement governs.
        </p>
        <p>
          We may change, deprecate or add features, and may update these terms. Material changes will be notified in
          the Portal or by email before they take effect where reasonably practicable. Continued use after the
          effective date means you accept the updated terms. If you do not agree, you may stop using the Portal and
          close your account.
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: 'Disclaimers and liability',
    content: (
      <>
        <p>
          To the fullest extent permitted by law, the Portal is provided “as is” and “as available”. We disclaim
          implied warranties of merchantability, fitness for a particular purpose, non-infringement and
          uninterrupted availability. Nothing in these terms excludes liability that cannot lawfully be excluded,
          including liability for death or personal injury caused by negligence, fraud, or any non-excludable
          consumer right.
        </p>
        <p>
          To the extent permitted by law, we are not liable for indirect, incidental, special, consequential or
          punitive loss, or for loss of profit, revenue, goodwill, business opportunity or data, arising from your
          use of or inability to use the Portal. Our aggregate liability arising out of or relating to the Portal is
          limited to the amount you or your atelier paid for the Portal in the twelve months before the event giving
          rise to the claim, or AED 1,000 if no amount was paid.
        </p>
        <p>
          You are responsible for maintaining independent copies of business-critical records and for configuring
          backups and retention appropriate to your business. The Portal’s audit chain supports integrity checking;
          it is not a substitute for a backup or a legal archive.
        </p>
      </>
    ),
  },
  {
    id: 'termination',
    title: 'Suspension and termination',
    content: (
      <>
        <p>
          We may suspend or terminate access if you breach these terms, create a security risk, fail to pay amounts
          due, or if required by law. Where practicable, we will give notice and an opportunity to remedy the issue.
          You may stop using the Portal at any time and ask your atelier administrator to close your account.
        </p>
        <p>
          On termination, your right to use the Portal ends. We will retain and delete data according to the privacy
          notice, the data processing agreement and legal retention obligations. Provisions that by their nature
          should survive termination, including intellectual property, confidentiality, liability and governing law,
          will survive.
        </p>
      </>
    ),
  },
  {
    id: 'law',
    title: 'Governing law and disputes',
    content: (
      <>
        <p>
          These terms are governed by the federal laws of the United Arab Emirates, as applied in the Emirate of
          Dubai, unless a mandatory consumer-protection law in your country of residence gives you a more favourable
          right. The courts of Dubai have exclusive jurisdiction, subject to any right you have to bring a claim in
          your local courts or to use a mandatory dispute-resolution process.
        </p>
        <p>
          Before starting formal proceedings, please contact us at{' '}
          <a href="mailto:legal@kokodidthat.com">legal@kokodidthat.com</a> so we can try to resolve the matter in
          good faith. Nothing in this section prevents either party from seeking urgent injunctive relief to protect
          security, confidentiality or intellectual property.
        </p>
      </>
    ),
  },
  {
    id: 'general',
    title: 'General and contact',
    content: (
      <>
        <p>
          If any provision is found unenforceable, the remainder stays in effect. A failure to enforce a provision is
          not a waiver. You may not assign these terms without our written consent; we may assign them in connection
          with a reorganisation, merger or transfer of the Portal, subject to applicable law. These terms, together
          with the privacy notice and any signed agreement, are the entire agreement about the Portal.
        </p>
        <p>
          <strong>Contact:</strong> KOKO DID THAT, Dubai, United Arab Emirates.
          Legal: <a href="mailto:legal@kokodidthat.com">legal@kokodidthat.com</a>.
          Privacy: <a href="mailto:privacy@kokodidthat.com">privacy@kokodidthat.com</a>.
          Security: <a href="mailto:security@kokodidthat.com">security@kokodidthat.com</a>.
        </p>
        <p><strong>Effective:</strong> 12 December 2026.</p>
        <div className="legal-callout">
          <p>
            <strong>Operator note.</strong> A self-hosted deployment must replace the contracting entity, address,
            liability cap, governing law and contact details with its own, and have counsel review the result. These
            terms are a starting point, not legal advice.
          </p>
        </div>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalShell
      eyebrow="Terms of use"
      title="Clear terms. Considered service."
      description="The rules that apply when you use the KOKO DID THAT portal, including account security, acceptable use, client data and how disputes are handled."
      updated="12 December 2026"
      sections={sections}
    />
  );
}
