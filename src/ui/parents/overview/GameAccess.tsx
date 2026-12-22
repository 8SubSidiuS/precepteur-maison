'use client';

import Link from 'next/link';
import { useDisponibiliteCodex } from '@/ui/atelier-codex/disponibilite';
import { isSyncChildKey } from '@/stores/syncRecipients';

// Les mêmes lectures que le jeu. Ne pas solliciter la clé parent ni conclure
// à un refus à partir d'une panne ou d'un appareil non associé.
export function GameAccess({ child }: { child?: string | null }) {
  const key = isSyncChildKey(child) ? child : null;
  const piko = useDisponibiliteCodex(key, '/api/atelier-codex/piko');
  const levels = useDisponibiliteCodex(key, '/api/atelier-codex/piko/parcours');
  const scenes = useDisponibiliteCodex(key, '/api/atelier-codex/piko/scene');
  const label = (state: typeof piko) => state.disponible ? 'Codex disponible' :
    state.verified ? 'jeu local' : 'accès à vérifier';
  return <section aria-label="Accès de Piko" className="space-y-2 rounded-card border border-line bg-surface p-4 text-sm">
    <h2 className="font-semibold">Mon jeu · Piko sur cet appareil</h2>
    <p>Réactions · {label(piko)}<br/>Parcours · {label(levels)}<br/>Écriture à Codex · {label(scenes)}</p>
    <p>Les créations restent jouables sans IA. Quand l’écriture à Codex est active, les phrases de votre enfant sont envoyées à OpenAI. Vous pouvez la désactiver. Les accès aux réactions et aux parcours durent 30 jours. Les corrections scolaires sont réglées séparément.</p>
    <Link href="/parents/reglages/atelier-codex" prefetch={false} className="tap inline-flex items-center font-semibold underline">Régler ou désactiver Codex pour Piko</Link>
  </section>;
}
