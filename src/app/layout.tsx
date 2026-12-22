import type { Metadata, Viewport } from 'next';
import {
  Andika,
  Atkinson_Hyperlegible_Next,
  Bricolage_Grotesque,
  Fredoka,
  Lexend,
} from 'next/font/google';
import { CalendarSync } from '@/ui/CalendarSync';
import { CalmMotionConfig } from '@/ui/CalmMotionConfig';
import { FamilyLessonProgress } from '@/ui/lecons/FamilyLessonProgress';
import { FamilyHomeworkRecovery } from '@/ui/famille/FamilyHomeworkRecovery';
import { SharedStateSync } from '@/ui/sync/SharedStateSync';
import { ThemeController } from '@/ui/ThemeController';
import { PwaRuntime } from '@/ui/pwa/PwaRuntime';
import { UpdateBanner } from '@/ui/pwa/UpdateBanner';
import { ASSET_RECOVERY_ID, BOOT_ASSET_RECOVERY_SCRIPT } from './bootAssetRecovery';
import { BOOT_INSTALL_SCRIPT } from './bootInstall';
import { BOOT_THEME_SCRIPT } from './bootTheme';
import './globals.css';

const lexend = Lexend({ subsets: ['latin', 'latin-ext'], variable: '--font-lexend', display: 'swap' });
const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-atkinson',
  display: 'swap',
  // Next ne connaît pas encore ses métriques de repli : on évite l'avertissement de build.
  adjustFontFallback: false,
});
const andika = Andika({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '700'],
  variable: '--font-andika',
  display: 'swap',
});
const bricolage = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-bricolage',
  axes: ['opsz', 'wdth'],
  display: 'swap',
});
const fredoka = Fredoka({ subsets: ['latin', 'latin-ext'], variable: '--font-fredoka', display: 'swap' });

export const metadata: Metadata = {
  // Chaque page a son titre (WCAG 2.4.2) : « Missions · Précepteur ». Les pages de l'Espace Parents ont le leur (voir son layout).
  title: { default: 'Précepteur', template: '%s · Précepteur' },
  description: 'Ton coéquipier pour les devoirs : une étape à la fois, à ton rythme.',
  // (Le manifeste n'est pas déclaré ici mais par le `<link rel="manifest">` de `RootLayout` : il doit demander les identifiants.)
  // Icônes. Sans le lien `icon`, l'onglet n'a pas d'icône et chaque première page demande /favicon.ico, qui n'existe pas (404).
  // `apple` : l'écran d'accueil d'un iPad ou d'un iPhone n'utilise jamais le manifeste ni un SVG, seulement ce PNG de 180 px
  // (sans lui, iOS range une capture de la page en guise d'icône). Les PNG viennent de `scripts/icones/generer.mjs`.
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  // Lancée depuis l'écran d'accueil d'un iPad, l'application s'ouvre dans sa propre fenêtre (sans la barre de Safari), sous son nom.
  appleWebApp: { capable: true, title: 'Précepteur', statusBarStyle: 'default' },
  // Next n'écrit que `mobile-web-app-capable` ; Safari sur un iPad plus ancien (avant iOS 16.4, qui lit le manifeste) ne connaît
  // que la version à préfixe : sans elle, l'icône de l'écran d'accueil ouvre un onglet de Safari au lieu de l'application.
  other: { 'apple-mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  themeColor: '#faf7f0',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const fontVars = [lexend, atkinson, andika, bricolage, fredoka].map((f) => f.variable).join(' ');
  return (
    <html lang="fr" className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_ASSET_RECOVERY_SCRIPT }} />
        {/* Sur le serveur de la famille, tout le site est derrière une authentification Basic (Caddy). Le navigateur lit le
            manifeste SANS identifiants tant que le lien ne le demande pas (`crossOrigin="use-credentials"`) : il recevait alors un
            401, et Chrome ou Edge disaient « manifeste illisible » : ni bouton « Installer », ni invite, ni icône d'application.
            Next ne sait pas écrire cet attribut depuis `metadata.manifest`, d'où le lien posé à la main. */}
        <link rel="manifest" href="/manifest.json" crossOrigin="use-credentials" />
        <script dangerouslySetInnerHTML={{ __html: BOOT_THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_INSTALL_SCRIPT }} />
      </head>
      <body className="grain">
        <ThemeController />
        <CalendarSync />
        <FamilyHomeworkRecovery />
        <FamilyLessonProgress />
        <SharedStateSync />
        <PwaRuntime />
        <div id={ASSET_RECOVERY_ID} suppressHydrationWarning />
        {/* Mouvement réduit : fondus courts, aucune transformation (voir `CalmMotionConfig`). */}
        <CalmMotionConfig>
          {children}
          <UpdateBanner />
        </CalmMotionConfig>
      </body>
    </html>
  );
}
