import { useState } from 'react';
import { canonicalUnit, dimensionOf } from '@/engines/numbers/statement';
import { cn } from '@/ui/cn';

/** Seulement après le refus d'une réponse numérique vérifiée. Aucune valeur saisie dans le message. */
export function unitHint(candidate: string, unit?: string) {
  if (!unit) return;
  const match = /^[+−-]?\d+(?:[.,]\d+)?\s*([\p{L}²³°€%/]+)?[.]?$/u.exec(candidate.trim());
  if (!match) return;
  const written = match[1];
  if (!written) return 'Tu as écrit un nombre. Quelle unité indique ce qu’il mesure ?';
  if (written === unit) return;
  if (written.toLowerCase() === unit.toLowerCase()) return 'Regarde les majuscules et les minuscules du symbole de l’unité.';
  const source = canonicalUnit(written), target = canonicalUnit(unit);
  if (!source || !target || source === target) return;
  const from = dimensionOf(source), to = dimensionOf(target);
  if ((from === 'aire' && to === 'longueur') || (from === 'longueur' && to === 'aire'))
    return 'Un fil suit un bord. Des carreaux couvrent une surface. Que dois-tu mesurer ici ?';
  return from === to ? 'Vérifie l’unité demandée. Si tu convertis la mesure, pense à changer aussi le nombre.'
    : 'Que dois-tu mesurer ici ? Par exemple, une longueur, une masse ou une durée. Choisis l’unité qui va avec.';
}

/** L’enfant choisit sa difficulté. Ce choix disparaît quand on quitte l’étape. */
export function StepHelp({ short, numeric, unit, document }: {
  short?: string; numeric: boolean; unit?: string; document: boolean;
}) {
  const [picked, setPicked] = useState('');
  const actions = [
    { label: 'La consigne', tip: short || 'Repère le verbe qui te dit quoi faire. Redis la question avec tes mots.' },
    ...(document ? [{ label: 'Le document', tip: 'Choisis un mot de la question. Cherche le même mot dans le document.' }] : []),
    ...(numeric ? [{ label: 'Le calcul', tip: 'Pose une seule opération. Vérifie chaque nombre dans l’énoncé avant de continuer.' }]
      : [{ label: 'Ma phrase', tip: 'Dis ta réponse à voix haute. Garde une seule idée et écris-la avec tes mots.' }]),
    ...(unit ? [{ label: 'Les unités', tip: 'Dis ce que mesure chaque nombre. Pour additionner deux mesures, écris-les dans la même unité.' }] : []),
  ];
  return <details className="rounded-btn border border-line/70 bg-raised px-3 text-ink">
    <summary className="tap cursor-pointer py-2 font-semibold">Je bloque sur…</summary>
    <div role="group" aria-label="Choisir une aide" className="flex flex-wrap gap-2 pb-3">
      {actions.map(a => <button key={a.label} type="button" aria-pressed={a.label === picked}
        onClick={() => setPicked(a.label)}
        className={cn('tap press rounded-chip border px-3 text-sm font-medium',
          a.label === picked ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface hover:border-accent')}>
        {a.label}
      </button>)}
    </div>
    <p role="status" className="reading pb-3 empty:hidden">{actions.find(a => a.label === picked)?.tip}</p>
  </details>;
}
