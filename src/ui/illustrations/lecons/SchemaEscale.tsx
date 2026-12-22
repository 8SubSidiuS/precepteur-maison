'use client';

/**
 * Schémas explicatifs de cours pour chaque escale du catalogue (dès 8 ans).
 * Principes :
 * - Ordre de lecture explicite (① → ② → ③ + flèches directionnelles) ;
 * - Double codage systématique (forme/icône SVG + teinte douce du thème + étiquette concrète courte) ;
 * - Repères visuels anti-dyscalculie (grille 1 sur 10 pour « 10 % », jauge 0 → 10 pour les adverbes) ;
 * - Accessibilité native (`role="region"` + `aria-label` explicite, textes en vrai HTML qui suivent la police dys).
 */

import { cn } from '@/ui/cn';

function ArrowRightSvg({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 16" className={cn('h-4 w-7 shrink-0 text-ink-soft', className)}>
      <path d="M2 8H23M18 3L24 8L18 13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowUpDownSvg() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 32" className="h-7 w-6 shrink-0 text-ink-soft">
      <path d="M12 4V28M7 9L12 3L17 9M7 23L12 29L17 23" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SunPicto() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mr-1 inline-block size-4 align-[-2px] text-ink">
      <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 1.4V3.2M8 12.8V14.6M1.4 8H3.2M12.8 8H14.6M3.4 3.4L4.7 4.7M11.3 11.3L12.6 12.6M12.6 3.4L11.3 4.7M4.7 11.3L3.4 12.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AirPicto() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mr-1 inline-block size-4 align-[-2px] text-ink">
      <path d="M1.5 6.2H11.2C12.5 6.2 13.5 5.2 13.5 4C13.5 2.8 12.5 1.8 11.3 1.8M1.5 10H9.5C10.8 10 11.8 11 11.8 12.2C11.8 13.4 10.8 14.2 9.6 14.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function DropPicto() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mr-1 inline-block size-4 align-[-2px] text-ink">
      <path d="M8 2C8 2 3.8 7.1 3.8 10.2C3.8 12.6 5.7 14.4 8 14.4C10.3 14.4 12.2 12.6 12.2 10.2C12.2 7.1 8 2 8 2Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function SaltsPicto() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mr-1 inline-block size-4 align-[-2px] text-ink">
      <path d="M5 3.5L8.2 6.7L5 9.9L1.8 6.7Z M11 6.1L14.2 9.3L11 12.5L7.8 9.3Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export const frequencesFerry = [
  { en: 'Never', fr: 'jamais', jours: 0 },
  { en: 'Sometimes', fr: 'parfois', jours: 3 },
  { en: 'Often', fr: 'souvent', jours: 6 },
  { en: 'Usually', fr: 'd’habitude', jours: 8 },
  { en: 'Always', fr: 'toujours', jours: 10 },
] as const;

export function SchemaEscale({ nom, actif }: { nom: string; actif: number }) {
  switch (nom) {
    case 'athenes':
      return (
        <div
          role="region"
          aria-label="Schéma : opposition entre le haut et le bas de la cité d’Athènes"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Le haut et le bas de la cité
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <div className={cn('flex-1 rounded-btn border-2 p-3 transition-colors', actif === 0 ? 'border-accent bg-wax-soft/70' : 'border-line bg-raised')}>
              <div className="flex items-center gap-2 font-semibold text-ink">
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-wax text-[0.8rem] font-bold text-ink">1</span>
                <span>EN HAUT · L’Acropole</span>
              </div>
              <p className="mt-1 text-[0.88rem] text-ink-soft">Colline sacrée des dieux · Temple du <strong className="text-ink">Parthénon</strong> (Athéna).</p>
            </div>
            <div className="flex justify-center"><ArrowUpDownSvg /></div>
            <div className={cn('flex-1 rounded-btn border-2 p-3 transition-colors', actif === 1 ? 'border-accent bg-cap-soft/70' : 'border-line bg-raised')}>
              <div className="flex items-center gap-2 font-semibold text-ink">
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-cap-soft text-[0.8rem] font-bold text-ink">2</span>
                <span>EN BAS · L’Agora</span>
              </div>
              <p className="mt-1 text-[0.88rem] text-ink-soft">Grande place ouverte · <strong className="text-ink">Marché</strong>, boutiques et débats.</p>
            </div>
          </div>
        </div>
      );

    case 'habitants':
      return (
        <div
          role="region"
          aria-label="Schéma des habitants d’Athènes : 1 habitant sur 10 vote, 9 habitants sur 10 ne votent pas"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-3"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Sur 10 habitants, qui vote ?
          </p>
          <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
            {Array.from({ length: 10 }, (_, index) => (
              <span
                key={index}
                className={cn(
                  'inline-flex h-9 w-8 flex-col items-center justify-center rounded-md border-2 text-[0.72rem] font-bold leading-none',
                  index === 0
                    ? 'border-kelp bg-kelp-soft text-ink'
                    : 'border-dashed border-line bg-bg-deep/60 text-ink-soft'
                )}
              >
                <svg viewBox="0 0 16 16" className="size-3.5">
                  <circle cx="8" cy="4.5" r="2.6" fill="currentColor" />
                  <path d="M3.5 14C3.5 10.8 5.5 9.2 8 9.2C10.5 9.2 12.5 10.8 12.5 14" fill="currentColor" />
                </svg>
                <span>{index === 0 ? '✓' : '–'}</span>
              </span>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 text-[0.86rem]">
            <div className="rounded-btn border border-kelp/50 bg-kelp-soft/60 px-3 py-2 text-ink">
              <strong>① 1 sur 10 (10 %) · Citoyens (✓ vote)</strong>
              <p className="text-ink-soft">Hommes nés de père et mère athéniens.</p>
            </div>
            <div className="rounded-btn border border-line bg-raised px-3 py-2 text-ink">
              <strong>② 9 sur 10 (90 %) · Exclus du vote (–)</strong>
              <p className="text-ink-soft">Femmes · Enfants · Métèques (étrangers <strong>libres</strong>) · Esclaves (non libres).</p>
            </div>
          </div>
        </div>
      );

    case 'assemblee':
      return (
        <div
          role="region"
          aria-label="Schéma en 2 étapes : la Boulè prépare la loi, puis l’Ecclésia la vote sur la Pnyx"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Comment une loi est votée
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <div className="flex-1 rounded-btn border border-line bg-raised p-3">
              <p className="font-semibold text-ink">① Préparer · La Boulè</p>
              <p className="text-[0.86rem] text-ink-soft">Citoyens tirés au sort : ils écrivent le projet de loi.</p>
            </div>
            <div className="flex justify-center"><ArrowRightSvg className="rotate-90 sm:rotate-0" /></div>
            <div className="flex-1 rounded-btn border-2 border-kelp/60 bg-kelp-soft/60 p-3">
              <p className="font-semibold text-ink">② Voter · L’Ecclésia (sur la Pnyx)</p>
              <p className="text-[0.86rem] text-ink-soft">Tous les citoyens peuvent débattre. Ils votent à main levée.</p>
            </div>
          </div>
        </div>
      );

    case 'racines':
      return (
        <div
          role="region"
          aria-label="Schéma des entrées de la plante : lumière et CO₂ par les feuilles, eau et sels minéraux par les racines"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Par où entrent les 4 besoins ?
          </p>
          <div className="grid gap-2 sm:grid-cols-2 text-[0.88rem]">
            <div className={cn('rounded-btn border-2 p-3', actif === 0 ? 'border-accent bg-kelp-soft/70' : 'border-line bg-raised')}>
              <p className="font-semibold text-ink">① En bas · Par les racines</p>
              <p className="text-ink-soft">
                <DropPicto /><strong className="text-ink">Eau</strong> + <SaltsPicto /><strong className="text-ink">sels minéraux</strong> puisés dans le sol (jamais de terre !).
              </p>
            </div>
            <div className={cn('rounded-btn border-2 p-3', actif === 1 ? 'border-accent bg-wax-soft/70' : 'border-line bg-raised')}>
              <p className="font-semibold text-ink">② En haut · Par les feuilles</p>
              <p className="text-ink-soft">
                <SunPicto /><strong className="text-ink">Lumière</strong> du soleil + <AirPicto />gaz <strong className="text-ink">CO₂</strong> pris dans l’air.
              </p>
            </div>
          </div>
        </div>
      );

    case 'feuille':
      return (
        <div
          role="region"
          aria-label="Schéma de la photosynthèse : l’eau et le CO₂ entrent dans la feuille. Au soleil, elle fabrique des sucres et libère du dioxygène."
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            La recette de la photosynthèse
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center text-[0.86rem]">
            <div className="flex-1 rounded-btn border border-line bg-raised p-2.5">
              <p className="font-semibold text-ink">① Ce qui entre</p>
              <p className="text-ink-soft">Eau des racines + CO₂ de l’air</p>
            </div>
            <div className="flex justify-center"><ArrowRightSvg className="rotate-90 sm:rotate-0" /></div>
            <div className="flex-1 rounded-btn border-2 border-wax bg-wax-soft/70 p-2.5">
              <p className="font-semibold text-ink">② Feuille + Soleil</p>
              <p className="text-ink-soft">La photosynthèse transforme l’eau et le CO₂.</p>
            </div>
            <div className="flex justify-center"><ArrowRightSvg className="rotate-90 sm:rotate-0" /></div>
            <div className="flex-1 rounded-btn border-2 border-kelp/60 bg-kelp-soft/70 p-2.5">
              <p className="font-semibold text-ink">③ Ce que la feuille fabrique</p>
              <p className="text-ink-soft"><strong>Sucres</strong> pour grandir + dioxygène (O₂) libéré dans l’air</p>
            </div>
          </div>
        </div>
      );

    case 'pots':
      return (
        <div
          role="region"
          aria-label="Comparaison du pot témoin et du pot testé : une seule chose change"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Règle d’or : ne changer qu’une seule chose
          </p>
          <div className="grid gap-2 sm:grid-cols-2 text-[0.86rem]">
            <div className="rounded-btn border border-kelp/60 bg-kelp-soft/50 p-3">
              <p className="font-semibold text-ink">① Pot A · Pot témoin</p>
              <p className="text-ink-soft">✓ Eau · ✓ Sels minéraux · <strong>✓ Lumière</strong> → La plante grandit.</p>
            </div>
            <div className={cn('rounded-btn border-2 p-3', actif === 1 ? 'border-accent bg-wax-soft/60' : 'border-line bg-raised')}>
              <p className="font-semibold text-ink">② Pot B · Pot testé</p>
              <p className="text-ink-soft">
                ✓ Eau · ✓ Sels minéraux ·{' '}
                <strong>{actif === 1 ? '✗ Noir (caché)' : '✓ Lumière'}</strong>
                {actif === 1 ? ' → 1 seule différence : la lumière !' : ' → Aucun changement pour l’instant.'}
              </p>
            </div>
          </div>
        </div>
      );

    case 'traversees': {
      const current = frequencesFerry[actif] ?? frequencesFerry[0];
      return (
        <div
          role="region"
          aria-label="Schéma : échelle des adverbes anglais de 0 sur 10 à 10 sur 10 et ordre des mots dans la phrase"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-3"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Le sens du mot et sa place dans la phrase
          </p>
          <p className="text-[0.9rem] text-ink">
            <strong lang="en">{current.en}</strong> veut dire « <strong>{current.fr}</strong> ». Dans cet exemple, combien de jours prends-tu le ferry ? <strong>{current.jours} sur 10</strong> ({current.jours * 10} %).
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-[0.86rem]">
            <span className="rounded-md border border-line bg-raised px-2.5 py-1 font-medium text-ink" lang="en">I</span>
            <ArrowRightSvg className="w-5" />
            <span className="rounded-md border-2 border-accent bg-wax-soft px-2.5 py-1 font-bold text-ink" lang="en">
              ① {current.en.toLowerCase()}
            </span>
            <ArrowRightSvg className="w-5" />
            <span className="rounded-md border border-kelp/60 bg-kelp-soft px-2.5 py-1 font-semibold text-ink" lang="en">
              ② take
            </span>
            <span className="rounded-md border border-line bg-raised px-2.5 py-1 text-ink-soft" lang="en">the ferry.</span>
          </div>
          <p className="text-[0.82rem] text-ink-soft">Dans cette phrase, l’adverbe (①) se place <strong>avant</strong> le verbe d’action (②).</p>
        </div>
      );
    }

    case 'passerelle':
      return (
        <div
          role="region"
          aria-label="Schéma : avec he, she ou it, le verbe anglais prend un -s au présent simple"
          className="rounded-card border border-line/80 bg-surface p-3.5 space-y-2.5"
        >
          <p className="text-[0.76rem] font-semibold uppercase tracking-wider text-ink-soft">
            Le « -s » au présent simple
          </p>
          <div className="grid gap-2 sm:grid-cols-2 text-[0.88rem]">
            <div className={cn('rounded-btn border-2 p-2.5', actif === 0 ? 'border-accent bg-raised' : 'border-line bg-raised/70')}>
              <p className="font-semibold text-ink"><span lang="en">I / You / We / They</span></p>
              <p className="text-ink-soft">Pas de -s → <strong className="text-ink" lang="en">I check</strong> · <span lang="en">I watch</span></p>
            </div>
            <div className={cn('rounded-btn border-2 p-2.5', actif === 1 ? 'border-accent bg-wax-soft/70' : 'border-line bg-raised/70')}>
              <p className="font-semibold text-ink"><span lang="en">He / She / It</span> (1 personne)</p>
              <p className="text-ink-soft">Ajoute <strong>-s</strong> ou <strong>-es</strong> → <strong className="text-ink" lang="en">She checks</strong> · <span lang="en">She watches</span></p>
            </div>
          </div>
        </div>
      );

    default:
      return null;
  }
}
