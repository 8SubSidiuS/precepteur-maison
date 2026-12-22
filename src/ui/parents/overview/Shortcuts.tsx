'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PARENT_NAV } from '@/ui/shell/ParentShell';
import { Section } from '../blocks';

const DESCRIPTIONS: Record<string, string> = {
  '/parents/devoirs': 'Coller un énoncé : Précepteur le découpe en étapes.',
  '/parents/controles': 'Annoncer un contrôle et suivre les révisions.',
  '/parents/journal': 'Le résumé de la semaine, les courbes, une fiche pour le professeur.',
  '/parents/copies': 'Comprendre où les points ont été perdus sur une copie corrigée.',
  '/parents/labo': 'Pourquoi l’écran s’adapte, et comment bloquer un réglage.',
  '/parents/guide': 'Partir d’une photo, vérifier les réglages et préparer les révisions.',
  '/parents/reglages': 'Enfants, taille du texte, sauvegarde, code parent.',
};

/** Accès rapide aux autres pages de l’Espace Parents. */
export function Shortcuts() {
  const links = PARENT_NAV.filter((item) => item.href !== '/parents');
  // À partir de 1 024 px, le menu latéral montre déjà ces pages, toujours à l'écran : ce bloc n'était qu'un doublon de plus en bas d'une
  // longue page. Il reste au téléphone et à la tablette, où le menu est replié derrière « Rubriques ».
  return (
    <Section title="Aller plus loin" className="lg:hidden">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="press-surface group flex min-h-16 items-center gap-3 rounded-card border border-line/70 bg-raised px-3.5 py-3 hover:border-ink-faint"
            >
              <span aria-hidden="true" className="text-ink-soft [&>svg]:size-5">
                {item.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.92rem] font-semibold text-ink">{item.label}</span>
                <span className="block text-[0.8rem] text-ink-soft">{DESCRIPTIONS[item.href]}</span>
              </span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
