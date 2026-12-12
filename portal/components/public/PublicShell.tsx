'use client';
import Link from 'next/link';
import { CalendarDays, ShoppingBag, UserRound, LogIn } from 'lucide-react';
import { LanguageSwitcher, useI18n } from '@/components/i18n/LocaleProvider';
import { useCartCount } from '@/lib/cart';

export function PublicShell({ children, narrow = false }: { children: React.ReactNode; narrow?: boolean }) {
 const { t } = useI18n();
 const cartCount = useCartCount();
 return <div className="kdt-public">
  <header className="kdt-public-header">
   <Link href="/" aria-label="KOKO DID THAT home"><img src="/brand/logos/nav-light.svg" alt="KOKO DID THAT" width="230" height="15" /></Link>
   <nav aria-label="Public navigation">
    <Link href="/book"><CalendarDays size={15} aria-hidden="true" />{t('bookAppointment')}</Link>
    <Link href="/order"><ShoppingBag size={15} aria-hidden="true" />{t('orderNow')}{cartCount > 0 && <span className="kdt-cart-count" aria-label={`${cartCount} items in cart`}>{cartCount}</span>}</Link>
    <Link href="/account"><UserRound size={15} aria-hidden="true" />{t('myAccount')}</Link>
    <Link href="/signin"><LogIn size={15} aria-hidden="true" />{t('signIn')}</Link>
   </nav>
   <LanguageSwitcher compact />
  </header>
  <main id="main-content" className="kdt-public-main" style={narrow ? { maxWidth: 820 } : undefined}>{children}</main>
  <footer className="kdt-public-footer"><div className="kdt-public-footer-inner"><span>© {new Date().getFullYear()} KOKO DID THAT · Self-hosted by the house.</span><nav aria-label="Legal"><Link href="/legal/privacy">{t('privacy')}</Link><Link href="/legal/cookies">Cookies</Link><Link href="/legal/accessibility">{t('accessibility')}</Link><Link href="/legal/terms">{t('terms')}</Link></nav></div></footer>
 </div>;
}
