import type { Metadata } from 'next';
import { LegalShell, type LegalSection } from '@/components/legal/LegalShell';
import { ConsentSettingsButton } from '@/components/consent/ConsentProvider';

export const metadata: Metadata = {
  title: 'Cookie notice',
  description: 'The cookies and browser storage used by the KOKO DID THAT portal, including Google Analytics 4, Microsoft Clarity and PostHog, and how to control them.',
  robots: { index: false, follow: false },
};

const sections: LegalSection[] = [
  {
    id: 'principles',
    title: 'Our approach',
    content: (
      <>
        <p>
          The Portal uses the smallest amount of browser storage needed to keep you signed in, protect your session
          and remember your privacy choice. Analytics storage is optional. Google Analytics 4, Microsoft Clarity and
          PostHog are not loaded until you select “Allow analytics”, and they stop being used when you withdraw
          consent.
        </p>
        <p>
          We do not use advertising cookies, cross-site tracking pixels, social media pixels or data brokers. We do
          not sell or share personal information for cross-context behavioural advertising. If your browser sends a
          Global Privacy Control (GPC) signal, analytics is automatically kept off and the preference control shows
          why.
        </p>
      </>
    ),
  },
  {
    id: 'necessary',
    title: 'Strictly necessary storage',
    content: (
      <>
        <p>
          These items are required for the Portal to function securely. They are set on the basis of our legitimate
          interests in providing a secure service and, where applicable, performance of our contract with you. They
          cannot be switched off through the consent dialog.
        </p>
        <table tabIndex={0}>
          <thead>
            <tr><th>Name</th><th>Type</th><th>Purpose</th><th>Lifetime</th></tr>
          </thead>
          <tbody>
            <tr><td><code>kdt_session</code></td><td>First-party cookie, HttpOnly, Secure, SameSite</td><td>Maintains your authenticated session and binds it to the server-side session record</td><td>8 hours, or until you sign out or the session is revoked</td></tr>
            <tr><td><code>kdt.portal.consent.v1</code></td><td>First-party localStorage</td><td>Remembers your analytics choice and the consent version</td><td>Until you clear browser storage or the consent version changes</td></tr>
            <tr><td>Session and CSRF values</td><td>Server-side records and response data</td><td>Protect authenticated requests against cross-site request forgery and replay</td><td>Same as the session</td></tr>
          </tbody>
        </table>
        <p>
          The Portal does not use a separate marketing cookie. Security events, including source IP address and user
          agent, are recorded server-side for rate limiting, ban enforcement and the audit chain as described in the{' '}
          <a href="/legal/privacy">privacy notice</a>.
        </p>
      </>
    ),
  },
  {
    id: 'analytics',
    title: 'Optional analytics storage',
    content: (
      <>
        <p>
          With your consent, the Portal can load up to three analytics tools. The operator may enable all, some or
          none of them. The exact names and lifetimes can vary with vendor updates and configuration, so the table
          below describes the default behaviour of each tool. The Portal does not enable advertising features.
        </p>
        <table tabIndex={0}>
          <thead>
            <tr><th>Provider</th><th>Typical storage</th><th>Purpose and lifetime</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>Google Analytics 4</td>
              <td><code>_ga</code>, <code>_ga_&lt;container&gt;</code></td>
              <td>Distinguishes users and sessions and measures page views and events. Typically up to 2 years for <code>_ga</code> and <code>_ga_&lt;container&gt;</code>. Advertising storage, advertising user data and advertising personalisation are denied through Consent Mode v2.</td>
            </tr>
            <tr>
              <td>Microsoft Clarity</td>
              <td><code>_clck</code>, <code>_clsk</code>, <code>CLID</code>, <code>MUID</code>, <code>ANONCHK</code>, <code>SM</code></td>
              <td>Measures interaction, heatmaps and session replays. Typically <code>_clck</code> and <code>CLID</code> for 1 year, <code>_clsk</code> for 1 day, <code>MUID</code> for 1 year and the remaining items for the session. Portal content and form inputs are masked.</td>
            </tr>
            <tr>
              <td>PostHog</td>
              <td><code>ph_&lt;project&gt;_posthog</code> and related <code>ph_*</code> keys; <code>posthog_session_id</code></td>
              <td>Product analytics, page views and consented custom events. Persistent identifiers typically last up to 1 year; the session identifier lasts for the session. The operator may use PostHog Cloud or a self-hosted instance.</td>
            </tr>
          </tbody>
        </table>
        <p>
          Analytics events are deliberately limited. The Portal does not send names, email addresses, phone numbers,
          appointment notes, invoice amounts, passwords or authentication codes to analytics providers. Session
          recordings mask the workspace’s main content and form inputs. IP addresses may be processed by the vendor
          for approximate location and security; where the vendor supports IP anonymisation, it is enabled.
        </p>
      </>
    ),
  },
  {
    id: 'control',
    title: 'How to control analytics',
    content: (
      <>
        <p>
          You can change your choice at any time using the <span id="consent-control"><ConsentSettingsButton inline>Cookie settings</ConsentSettingsButton></span> control
          on this page, or the “Cookie settings” link in the Portal. Selecting “Essential only” withdraws
          analytics consent, clears the Portal’s consent-gated analytics state and prevents the vendor scripts from
          being loaded on subsequent pages.
        </p>
        <p>
          You can also block or delete storage in your browser. Blocking strictly necessary cookies will prevent you
          from signing in. Browser controls vary; see the help pages for Chrome, Safari, Firefox and Edge. If you use
          a GPC-enabled browser or extension, the Portal will honour the signal and keep analytics off.
        </p>
        <p>
          The consent control is available in the footer of every legal page and in the Portal’s account menu. If you
          have already chosen, the banner will not reappear; use the footer control to revisit your choice.
        </p>
      </>
    ),
  },
  {
    id: 'third-party',
    title: 'Third-party privacy resources',
    content: (
      <>
        <p>Each analytics provider controls its own processing. Their privacy notices are the authoritative source for their practices:</p>
        <ul>
          <li><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a> and <a href="https://policies.google.com/technologies/cookies" target="_blank" rel="noopener noreferrer">Google cookie information</a>.</li>
          <li><a href="https://privacy.microsoft.com/privacystatement" target="_blank" rel="noopener noreferrer">Microsoft Privacy Statement</a> and <a href="https://learn.microsoft.com/en-us/clarity/faq" target="_blank" rel="noopener noreferrer">Clarity FAQ</a>.</li>
          <li><a href="https://posthog.com/privacy" target="_blank" rel="noopener noreferrer">PostHog Privacy Policy</a> and <a href="https://posthog.com/docs/privacy" target="_blank" rel="noopener noreferrer">PostHog privacy documentation</a>.</li>
        </ul>
        <p>
          Where a provider is not enabled by the operator, its scripts and storage are not present. The Portal reads
          the enabled configuration from its own server at runtime, so a vendor cannot be activated by a browser-side
          change.
        </p>
      </>
    ),
  },
  {
    id: 'updates',
    title: 'Updates and contact',
    content: (
      <>
        <p>
          We review this inventory when we add or remove a provider, when a vendor changes its storage, or when the
          law changes. The “Last updated” date at the top of this page shows the current version. Material changes
          will be announced in the Portal and, where required, will prompt a fresh choice.
        </p>
        <p>
          Questions about cookies or analytics: <a href="mailto:privacy@kokodidthat.com">privacy@kokodidthat.com</a>.
          Security concerns: <a href="mailto:security@kokodidthat.com">security@kokodidthat.com</a>.
        </p>
        <div className="legal-callout">
          <p>
            <strong>Operator note.</strong> A self-hosted deployment must confirm which analytics providers it has
            enabled and update this notice accordingly. Vendor cookie names and lifetimes can change; verify them in
            the browser before publishing. This notice is not legal advice.
          </p>
        </div>
      </>
    ),
  },
];

export default function CookiesPage() {
  return (
    <LegalShell
      eyebrow="Cookies & analytics"
      title="Nothing optional, until you choose."
      description="The Portal keeps essential storage to a minimum and loads Google Analytics 4, Microsoft Clarity and PostHog only after clear, revocable consent."
      updated="12 December 2026"
      sections={sections}
    />
  );
}
