import type { CSSProperties, ReactNode } from 'react';
import type { ToolId } from '@/ui/dojo/curriculum';

const paintings: Partial<Record<ToolId, string>> = {
  operations: 'maths-calcul', conversions: 'maths-mesure', geometrie: 'maths-trace',
  tables: 'atelier-tables', fractions: 'atelier-fractions', droite: 'atelier-droite',
  lecteur: 'atelier-lecteur', conjugaison: 'atelier-conjugaison', anglais: 'atelier-anglais',
  micro: 'atelier-inventions',
};

export function WorkshopPainting({ tool, thumbnail = false, fallback }: { tool: ToolId; thumbnail?: boolean; fallback?: ReactNode }) {
  const painting = tool === 'globe' ? 'ciel-terre' : paintings[tool];
  if (!painting) return fallback ?? null;
  return <span aria-hidden="true" className={thumbnail ? 'outil-vignette' : 'maths-tableau'} style={{
    '--planche-jour': `url("/illustrations/gouache-v1/${painting}.webp")`,
    '--planche-soir': `url("/illustrations/gouache-v1/${painting}${tool === 'globe' ? '' : '-soir'}.webp")`,
  } as CSSProperties} />;
}

export function WorkshopHeader({ tool, compact = false, children }: { tool?: ToolId; compact?: boolean; children: ReactNode }) {
  if (compact) {
    return <header className="atelier-entete">{children}</header>;
  }
  if (!tool || !paintings[tool]) return children;
  return <div className="maths-entete">{children}<WorkshopPainting tool={tool} /></div>;
}
