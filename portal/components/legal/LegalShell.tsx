import Link from 'next/link';
import type { ReactNode } from 'react';
import { ConsentSettingsButton } from '@/components/consent/ConsentProvider';

export type LegalSection = {
  id: string;
  title: string;
  content: ReactNode;
};

type LegalShellProps = {
  eyebrow: string;
  title: string;
  description: string;
  updated: string;
  sections: LegalSection[];
  children?: ReactNode;
};

const navigation = [
  { href: '/legal/privacy', label: 'Privacy' },
  { href: '/legal/cookies', label: 'Cookies' },
  { href: '/legal/accessibility', label: 'Accessibility' },
  { href: '/legal/terms', label: 'Terms' },
];

export function LegalShell({ eyebrow, title, description, updated, sections }: LegalShellProps) {
  return (
    <div className="legal-page">
      <header className="legal-header">
        <div className="legal-header-inner">
          <Link href="/login" aria-label="KOKO DID THAT portal home">
            <img src="/brand/logos/nav-light.svg" alt="KOKO DID THAT" width={220} height={15} />
          </Link>
          <nav aria-label="Legal and portal">
            {navigation.map((item) => (
              <Link key={item.href} href={item.href}>{item.label}</Link>
            ))}
            <Link href="/login">Portal</Link>
          </nav>
        </div>
      </header>

      <div className="legal-hero">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="legal-meta">
          <span>Last updated {updated}</span>
          <span>Version 1.0</span>
          <span>Applies to the KOKO DID THAT client and atelier portal</span>
        </div>
      </div>

      <div className="legal-layout">
        <aside className="legal-toc" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            {sections.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>
                  <span className="legal-toc-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <span>{section.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </aside>

        <article className="legal-content" id="main-content" tabIndex={-1}>
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`${section.id}-heading`}>
              <h2 id={section.id}>
                <span id={`${section.id}-heading`}>{section.title}</span>
              </h2>
              {section.content}
            </section>
          ))}
          <div className="legal-callout">
            <p>
              <strong>Questions or a privacy request?</strong> Write to{' '}
              <a href="mailto:privacy@kokodidthat.com">privacy@kokodidthat.com</a>. We aim to acknowledge
              verified requests within five business days and to resolve them within the period required by
              applicable law. Never send passwords, one-time codes or identity documents by email.
            </p>
          </div>
        </article>
      </div>

      <footer className="legal-footer">
        <div className="legal-footer-inner">
          <span>© {new Date().getFullYear()} KOKO DID THAT. All rights reserved.</span>
          <nav aria-label="Legal footer" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
            {navigation.map((item) => (
              <Link key={item.href} href={item.href}>{item.label}</Link>
            ))}
            <ConsentSettingsButton inline>Cookie settings</ConsentSettingsButton>
          </nav>
        </div>
      </footer>
    </div>
  );
}
