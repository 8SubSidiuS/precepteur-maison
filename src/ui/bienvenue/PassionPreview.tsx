'use client';

/**
 * « Voilà comment je vais m'en servir… » : aperçu, pour l'enfant, de la matrice à trois couches
 * d'une passion (vrais mots de pro · façon d'aider · vrai chiffre). Aucun jargon de matrice à l'écran.
 */

import { BookOpen, Compass, Ruler } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { buildPassionThreeLayerMatrix } from '@/engines/scaffolding-6e/passion-weaver-20-80';
import { useAgeBand } from '@/stores/useProfileStore';
import { Card, Chip } from '@/ui/kit';

function Row({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-raised text-accent-deep dark:text-accent [&>svg]:size-4">
        {icon}
      </span>
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-semibold text-ink-soft">{title}</p>
        <div className="text-[0.95rem] leading-snug text-ink">{children}</div>
      </div>
    </div>
  );
}

export function PassionPreview({ name, nuance }: { name: string; nuance?: string }) {
  const band = useAgeBand();
  const matrix = useMemo(
    () => buildPassionThreeLayerMatrix({ passionName: name, expertDetailNote: nuance, band }),
    [name, nuance, band]
  );
  const words = matrix.layer1AuthenticTechnicalLexicon.slice(0, 5);
  return (
    <Card tone="tinted" className="space-y-4">
      <Row icon={<Compass />} title="Un conseil pour ton exercice">
        {matrix.layer2MetaphoricalStructure}
      </Row>
      <details className="child-options">
        <summary>En savoir plus</summary>
        <div className="space-y-4 pt-2">
          {matrix.layer3RealExplorationData[0] && (
            <Row icon={<Ruler />} title={matrix.lexiconSource === 'catalogue' ? 'Un exemple' : 'À chercher ensemble'}>
              {matrix.layer3RealExplorationData[0]}
            </Row>
          )}
          {words.length > 0 && (
            <Row icon={<BookOpen />} title={matrix.lexiconSource === 'catalogue' ? 'Quelques mots à découvrir' : 'Tes mots'}>
              <span className="flex flex-wrap gap-1.5">
                {words.map((word) => (
                  <Chip key={word} tone="plain" wrap className="max-w-full bg-raised text-ink">
                    {word}
                  </Chip>
                ))}
              </span>
            </Row>
          )}
        </div>
      </details>
    </Card>
  );
}
