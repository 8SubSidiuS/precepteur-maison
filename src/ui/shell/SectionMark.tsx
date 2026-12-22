import type { ReactNode } from 'react';
import { PIKO_HREF } from '@/ui/piko/PikoDoor';
import { PikoFace } from '@/ui/piko/PikoFace';
import { PICTOS } from '@/ui/pictos';

// Même dessin dans le menu, la barre du bas et les résultats de recherche.
// Le trait suit la couleur du texte, y compris sur le fond actif et en contraste forcé.
const paper = 'var(--mark-paper)';
const paint = 'var(--mark-paint)';
const marks: Record<string, ReactNode> = {
  '/': <>
    <path d="M5 12v12h18V12L14 4z" fill={paper}/>
    <path d="M2 12 14 2l12 10-2 2-10-8-10 8z" fill={paint}/>
    <path d="M11 24v-7a3 3 0 0 1 6 0v7" fill={paint}/>
  </>,
  '/lecons': <>
    <circle cx="14" cy="14" r="11.5" fill={paper}/>
    <path d="m21 7-4 10-10 4 4-10z" fill={paint}/>
    <path d="m11 11 6 6-10 4z" fill={paper}/>
  </>,
  '/outils': <>
    <path d="m11 5 5-2 10 19-5 3z" fill={paper}/>
    <path d="m16 9 2-1m1 6 2-1m0 6 2-1"/>
    <path d="M3 19 14 3q2-2 5 2L8 22l-6 3z" fill={paint}/>
    <path d="m3 19 5 3-6 3z" fill={paper}/><path d="m12 6 5 3"/>
  </>,
  '/moi': <>
    <path d="M4 24v-2a10 8 0 0 1 20 0v2z" fill={paint}/>
    <circle cx="14" cy="8" r="5.5" fill={paper}/>
    <path d="M10 15q4 7 8 0" fill={paper}/>
  </>,
};

export function sectionMark(href: string) {
  if (href === PIKO_HREF) return <svg aria-hidden="true" focusable="false" width="28" height="24" viewBox="-110 -85 220 170">
    <PikoFace />
  </svg>;
  const section = '/' + href.split(/[/?#]/u)[1];
  if (section === '/missions') return PICTOS.missions;
  if (section === '/dojo') return PICTOS.permis;
  if (section === '/hors-piste') return PICTOS.horsPiste;
  return <svg aria-hidden="true" focusable="false" className="section-mark" data-section={section}
    width="24" height="24" viewBox="0 0 28 28" stroke="currentColor" fill="none"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {marks[section] ?? marks['/lecons']}
  </svg>;
}
