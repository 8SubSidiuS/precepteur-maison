'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { TOOL_HREF, type ToolId } from '@/ui/dojo/curriculum';

export type ToolLinkSource = 'tiroir' | 'recherche' | 'reprise';
type ReturnPoint = { tool: ToolId; source: ToolLinkSource; query?: string; profile: string };

export function toolLinkId(source: ToolLinkSource, tool: ToolId) {
  return `instrument-${source}-${tool}`;
}

export function toolReturnPoint(): ReturnPoint | null {
  const point = window.history.state?.toolReturn;
  if (!point?.profile || point.profile !== useFamilyStore.getState().activeProfileId ||
      !Object.hasOwn(TOOL_HREF, point.tool) || !['tiroir', 'recherche', 'reprise'].includes(point.source) ||
      (point.query !== undefined && typeof point.query !== 'string')) return null;
  return point;
}

/** Un changement de tiroir ou de recherche remplace le point de retour de cette entrée d’historique. */
export function forgetToolReturn() {
  if (window.location.hash.startsWith('#instrument-')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

/** L’outil et les tiroirs sont deux vues de /outils. L’adresse reste utilisable dans un autre onglet.
 * Le retour de cet onglet retrouve le contexte de départ, même après rechargement hors ligne. */
export function ToolLink({ tool, source, query, ...props }: {
  tool: ToolId; source: ToolLinkSource; query?: string;
} & Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate' | 'id'>) {
  const id = toolLinkId(source, tool);
  return <Link {...props} href={TOOL_HREF[tool]} id={id} onNavigate={event => {
    const profile = useFamilyStore.getState().activeProfileId;
    if (!profile) return;
    event.preventDefault();
    const toolReturn: ReturnPoint = { tool, source, query, profile };
    window.history.replaceState({ toolReturn }, '', '#' + id);
    window.history.pushState({ toolReturn }, '', TOOL_HREF[tool]);
  }} />;
}
