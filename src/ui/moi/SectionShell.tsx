'use client';

/**
 * Briques communes des sections de « Mon espace » : le cadre d'une section (retour + titre),
 * les panneaux à onglets, un champ de réglage.
 */

import { ArrowLeft } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { ButtonLink, PageHeader, Segmented } from '@/ui/kit';
import { useFocusRescue } from '@/ui/kit/Controls';

export function SectionShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  // Un réglage qui change l'écran en entier (« Plus de réglages », le style d'interface) fait disparaître le bouton qui avait le focus :
  // le focus revient alors au cadre de la section, et non en haut de la page.
  const cadre = useRef<HTMLDivElement>(null);
  useFocusRescue(cadre);
  const section = usePathname()?.split('/')[2];
  return (
    <div ref={cadre} tabIndex={-1} className="space-y-6 outline-none">
      <ButtonLink href={section ? `/moi#rubrique-${section}` : '/moi'} variant="ghost" size="sm" icon={<ArrowLeft />} className="-ml-2">
        Mon espace
      </ButtonLink>
      <PageHeader title={title} lead={lead} />
      {children}
    </div>
  );
}

export interface PanelDef {
  id: string;
  label: string;
  icon?: ReactNode;
  content: ReactNode;
}

/**
 * Un panneau à la fois, même avec le style épuré.
 */
export function Panels({
  label,
  panels,
  initial,
}: {
  label: string;
  panels: PanelDef[];
  initial?: string;
}) {
  const [active, setActive] = useState(initial ?? panels[0]?.id ?? '');
  const current = panels.find((p) => p.id === active) ?? panels[0];
  return (
    <div className="space-y-5">
      <Segmented
        label={label}
        value={current.id}
        onChange={setActive}
        options={panels.map((p) => ({ value: p.id, label: p.label, icon: p.icon }))}
      />
      <div key={current.id} role="region" aria-label={current.label} className="moi-panneau space-y-5">
        {current.content}
      </div>
    </div>
  );
}

/** Un réglage : un titre, le contrôle, une aide courte. */
export function Field({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2.5">
      <p data-page-stop={title} className="font-medium text-ink">{title}</p>
      {children}
      {hint ? <p className="text-[0.85rem] text-ink-soft">{hint}</p> : null}
    </div>
  );
}
