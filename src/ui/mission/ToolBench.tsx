'use client';

/** L'outil ouvert dans la feuille « Mes outils ». Chargé seulement quand l'enfant en ouvre un. */

import type { ToolId } from '@/ui/dojo/curriculum';
import { ToolInHomeworkProvider } from '@/ui/outils/place';
import { TOOL_COMPONENTS } from '@/ui/outils/toolComponents';

export default function ToolBench({ tool }: { tool: ToolId }) {
  const Tool = TOOL_COMPONENTS[tool];
  return (
    <ToolInHomeworkProvider value>
      <div className="atelier-outil" data-atelier={tool}><Tool /></div>
    </ToolInHomeworkProvider>
  );
}
