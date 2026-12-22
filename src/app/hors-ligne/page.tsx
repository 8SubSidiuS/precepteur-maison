import type { Metadata } from 'next';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { OfflineScreen } from '@/ui/pwa/OfflineScreen';

export function generateMetadata(): Metadata {
  const metadata = { title: 'Pas de réseau', robots: { index: false, follow: false } };
  if (process.env.NODE_ENV !== 'production') return metadata;
  // At prerender time Next has emitted its lazy chunks. The shell worker discovers static URLs in
  // this page when it installs and when it checks readiness. A meta tag does not load them in the tab.
  const manifest = JSON.parse(readFileSync(path.join(process.cwd(), '.next/react-loadable-manifest.json'), 'utf8')) as Record<string, { files: string[] }>;
  const entry = Object.keys(manifest).find(key => key.replaceAll('\\', '/').endsWith('ui/cosmos/LazyObservatoryExercise.tsx -> ./ObservatoryExercise'));
  const files = entry ? manifest[entry].files : [];
  if (!files.some(file => file.endsWith('.js'))) throw new Error('Les fichiers du simulateur de devoirs sont absents du build.');
  return { ...metadata, other: { 'precepteur-offline-assets': files.map(file => '/_next/' + file).join(' ') } };
}

/**
 * Page de repli du service worker (public/sw.js) : servie quand une page n'est ni sur le réseau ni
 * en cache. Volontairement hors des coquilles enfant et parents : aucune barrière, rien à charger.
 */
export default function OfflinePage() {
  return <OfflineScreen />;
}
