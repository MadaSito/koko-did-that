import type { Metadata } from 'next';
import { LegalShell, type LegalSection } from '@/components/legal/LegalShell';

export const metadata: Metadata = {
  title: 'Accessibility statement',
  description: 'The KOKO DID THAT portal accessibility statement: WCAG 2.2 AA design targets, testing, known limitations and how to request assistance.',
  robots: { index: false, follow: false },
};

const sections: LegalSection[] = [
  {
    id: 'commitment',
    title: 'Our commitment',
    content: (
      <>
        <p>
          KOKO DID THAT is committed to making the Portal usable by clients and atelier team members with diverse
          abilities, devices and assistive technologies. Accessibility is part of the design system, not a final
          layer of fixes: the Portal uses semantic HTML, visible focus, generous target sizes, responsive reflow,
          reduced-motion support and tested colour contrast.
        </p>
        <p>
          The Portal is designed to meet the Web Content Accessibility Guidelines (WCAG) 2.2 Level AA, the standard
          most commonly used to assess compliance with the Americans with Disabilities Act (ADA) and accessibility
          laws in the UAE and the European Union. WCAG 2.2 AA is also the reference standard for EN 301 549.
        </p>
      </>
    ),
  },
  {
    id: 'measures',
    title: 'What we have done',
    content: (
      <>
        <ul>
          <li><strong>Perceivable.</strong> Text and interface colours target at least 4.5:1 for normal text and 3:1 for large text and meaningful non-text elements. Information is never conveyed by colour alone; badges include text labels.</li>
          <li><strong>Operable.</strong> Every interactive control is reachable and usable by keyboard. Focus is visible, the tab order follows the visual order, and a skip link moves focus to the main content. Primary controls meet a 44px target where practical; all controls meet the WCAG 2.2 minimum target size.</li>
          <li><strong>Understandable.</strong> Pages have descriptive titles and headings, form fields have persistent labels and instructions, errors are announced and associated with the relevant field, and destructive actions require confirmation.</li>
          <li><strong>Robust.</strong> Components use native semantics and ARIA only where necessary. Dialogs trap focus, restore focus on close, close with Escape and expose an accessible name. Live status messages announce saves and errors.</li>
          <li><strong>Responsive.</strong> The Portal reflows from 320px mobile screens through tablets, laptops and wide desktops without loss of content or horizontal scrolling at 320px, other than data tables which scroll within a labelled region.</li>
          <li><strong>Motion and preference.</strong> Animations are subtle and are reduced or removed when the operating system requests reduced motion. The interface respects browser zoom, text resizing and high-contrast settings.</li>
          <li><strong>Media.</strong> Decorative imagery is hidden from assistive technology. Informative imagery has alternative text. The Portal does not autoplay audio or video.</li>
          <li><strong>Consent.</strong> The privacy banner and preferences dialog are keyboard operable, labelled, dismissible and do not trap focus outside the dialog. Refusing analytics is as easy as accepting it.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'testing',
    title: 'How we test',
    content: (
      <>
        <p>
          We combine automated and manual checks. The release gate includes TypeScript and unit tests, a production
          build, and Playwright accessibility scans using axe-core at mobile, tablet, laptop and desktop widths. We
          also test keyboard-only navigation, visible focus, zoom to 200 percent, reduced motion, browser text
          resizing and the consent and sign-in flows.
        </p>
        <p>
          Automated tools cannot detect every barrier. Before a production launch, the operator should commission a
          manual audit by an accessibility specialist, including testing with NVDA and Firefox on Windows, VoiceOver
          and Safari on macOS and iOS, and TalkBack on Android. Accessibility is reviewed when components change, not
          only at release.
        </p>
      </>
    ),
  },
  {
    id: 'conformance',
    title: 'Conformance status',
    content: (
      <>
        <p>
          The Portal is designed and tested against WCAG 2.2 Level AA. At the date of this statement, we regard it as
          substantially conformant, with the known limitations below. “Substantially conformant” means that most
          provisions are met, but some content or functionality may not yet fully conform.
        </p>
        <p>
          The ADA does not issue an accessibility certificate, and no vendor can truthfully guarantee “100 percent”
          compliance in every combination of browser, assistive technology and content. We commit to identifying and
          correcting barriers promptly, and to providing an alternative way to complete a task when a barrier cannot
          be fixed immediately.
        </p>
        <div className="legal-callout">
          <p>
            <strong>Known limitations.</strong> Third-party analytics interfaces are not part of the Portal and are
            not controlled by us. Data tables with many columns scroll horizontally inside a focusable region on
            narrow screens. User-entered client notes may contain content whose readability depends on the author.
            PDF or exported files may not be tagged unless the operator enables tagged export. We continue to review
            these areas.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'compatibility',
    title: 'Compatibility',
    content: (
      <>
        <p>
          The Portal is tested with current versions of Chrome, Edge, Firefox and Safari on Windows, macOS, iOS and
          Android. It is designed to work with current screen readers, speech input, switch access and browser zoom.
          Older browsers may not support the security features the Portal requires, and we recommend keeping your
          browser and operating system up to date.
        </p>
        <p>
          The Portal requires JavaScript for authenticated workspace features. The legal pages and sign-in
          instructions are readable without JavaScript, but signing in requires it. We do not use CAPTCHAs that rely
          on visual puzzles; security challenges are based on rate limits and multi-factor authentication.
        </p>
      </>
    ),
  },
  {
    id: 'feedback',
    title: 'Feedback and enforcement',
    content: (
      <>
        <p>
          If you encounter a barrier, need content in another format, or need help completing a task, contact{' '}
          <a href="mailto:accessibility@kokodidthat.com">accessibility@kokodidthat.com</a>. Please include the page,
          what you were trying to do, the browser or assistive technology you used, and your preferred contact
          method. We aim to acknowledge accessibility reports within two business days and to provide a workaround or
          a remediation plan within ten business days.
        </p>
        <p>
          If you are not satisfied with our response, you may contact the relevant equality or disability authority
          in your jurisdiction. In the UAE, you may raise the matter with the relevant consumer protection or
          disability affairs authority. In the United States, you may contact the U.S. Department of Justice or your
          state’s protection and advocacy agency. In the EU and UK, you may contact the relevant national
          accessibility or equality body.
        </p>
        <p>
          <strong>Statement prepared:</strong> 12 December 2026. <strong>Next review:</strong> 12 June 2027, or sooner
          after a material interface change.
        </p>
        <div className="legal-callout">
          <p>
            <strong>Operator note.</strong> A self-hosted deployment is responsible for its own accessibility
            statement, manual audit and remediation record. This statement describes the software as delivered and
            the KOKO atelier’s intended practice; it is not a certification by KOKO or by any regulator.
          </p>
        </div>
      </>
    ),
  },
];

export default function AccessibilityPage() {
  return (
    <LegalShell
      eyebrow="Accessibility"
      title="An atelier open to everyone."
      description="The Portal is designed to WCAG 2.2 Level AA and tested across screen sizes, keyboards and assistive technologies. Here is what we have done, what we are still improving, and how to reach us."
      updated="12 December 2026"
      sections={sections}
    />
  );
}
