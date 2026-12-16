import type { Metadata } from 'next';
import { LandingNav } from '@/components/landing/landing-nav';
import { LandingHero } from '@/components/landing/landing-hero';
import { LandingFeatures } from '@/components/landing/landing-features';
import { LandingPlans } from '@/components/landing/landing-plans';
import { LandingChannels } from '@/components/landing/landing-channels';
import { LandingContact } from '@/components/landing/landing-contact';
import { LandingFooter } from '@/components/landing/landing-footer';

const title = 'Tano — POS web para bares y restaurantes';
const description =
  'Tomá pedidos, cobrá con QR de Mercado Pago, cerrá la caja y vendé por tu propia carta QR y WhatsApp, sin comisiones. Pedí una demo gratis.';

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'website', locale: 'es_AR', siteName: 'Tano' },
};

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <LandingHero />
      <LandingFeatures />
      <LandingPlans />
      <LandingChannels />
      <LandingContact />
      <LandingFooter />
    </div>
  );
}
