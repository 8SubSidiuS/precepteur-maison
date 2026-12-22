'use client';

/**
 * Fractions égales : « couper chaque part en 2 » change 3/4 en 6/8 sans changer la quantité coloriée. Les bandes
 * s'empilent, alignées, avec un trait en pointillé qui descend du bout de la couleur : c'est la même longueur.
 * « Regrouper les parts » fait le chemin inverse (la simplification).
 */

import { Scissors, Shrink } from 'lucide-react';
import { useMemo, useRef } from 'react';
import { gcd, scaleFraction, simplifyFraction, type Fraction } from '@/engines/numbers/fractions';
import { useAgeUi } from '@/ui/age';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Segmented } from '@/ui/kit';
import { CopyResultButton } from '../shared';
import { UndoBar } from '../nombres/parts';
import { useUndo } from '../nombres/useUndo';
import { FractionSettings } from './Settings';
import { revealOnOpen } from '../reveal';
import { useToolDraft } from '../useToolDraft';
import { FractionBand, Frac, Stepper } from './parts';

export interface EqualDraft {
  /** Les fractions égales qu'elle a obtenues, de la première à la dernière. */
  chain: Fraction[];
  /** En combien elle coupe chaque part. */
  cut: number;
}

export const EMPTY_EQUAL: EqualDraft = { chain: [{ n: 3, d: 4 }], cut: 2 };

const MAX_PARTS = 60;
const CUTS = [2, 3, 4, 5, 10];
/** La chaîne gardée : au-delà, le brouillon n'est plus valide (voir `isEqualDraft`), donc la chaîne ne grandit plus. */
export const MAX_CHAIN = 12;

/**
 * Ajoute une fraction à la chaîne. Couper puis regrouper, encore et encore, allonge la chaîne sans fin ; une chaîne de plus de
 * `MAX_CHAIN` fractions rendait le brouillon invalide, et tout son travail repartait de 3/4 d'un coup. Elle garde donc la première
 * fraction (celle des boutons « Ma fraction ») et les plus récentes : les égalités qui restent sont toutes vraies.
 */
export function extendChain(chain: Fraction[], next: Fraction): Fraction[] {
  const all = [...chain, next];
  return all.length > MAX_CHAIN ? [all[0], ...all.slice(all.length - (MAX_CHAIN - 1))] : all;
}

export function isEqualDraft(v: unknown): v is EqualDraft {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Partial<EqualDraft>;
  return (
    Array.isArray(e.chain) &&
    e.chain.length >= 1 &&
    e.chain.length <= MAX_CHAIN &&
    // Des fractions de la bande (de 0 à 1 : le haut ne dépasse pas le bas) que les coupes et les regroupements fabriquent.
    e.chain.every((f) => f && Number.isInteger(f.n) && Number.isInteger(f.d) && f.d >= 1 && f.n >= 0 && f.n <= f.d && f.d <= MAX_PARTS * 2) &&
    Number.isInteger(e.cut) &&
    CUTS.includes(e.cut as number)
  );
}

const text = (f: Fraction) => `${f.n}/${f.d}`;

/** Le plus petit nombre qui permet de regrouper les parts (un diviseur commun du haut et du bas), ou 1. */
function regroupFactor(f: Fraction): number {
  const g = gcd(f.n, f.d);
  for (let p = 2; p <= g; p++) if (g % p === 0) return p;
  return 1;
}

export function EqualTab() {
  const { maxChoices } = useAgeUi();
  const [draft, setDraft] = useToolDraft<EqualDraft>('fractions/egales', EMPTY_EQUAL, isEqualDraft);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<EqualDraft>(setDraft);
  const { chain, cut } = draft;
  const last = chain[chain.length - 1];
  const first = chain[0];
  const caption = useRef<HTMLElement>(null);
  const regroup = regroupFactor(last);
  const canCut = last.d * cut <= MAX_PARTS;
  const shown = chain.slice(-2);
  const previous = shown.length === 2 ? shown[0] : undefined;
  const equalities = chain.map(text).join(' = ');
  const simple = useMemo(() => simplifyFraction(last), [last]);

  const cutChoices = CUTS.slice(0, Math.max(3, Math.min(maxChoices, CUTS.length)));
  if (!cutChoices.includes(cut)) cutChoices.push(cut);

  // Le bouton est grisé : la phrase dit ce qui est vrai (combien de parts ferait la coupe, ou combien il y en a déjà), pas « plus de 60 parts »
  // d'une fraction qui n'en a que 20 ou 40.
  const smallerCutFits = cutChoices.some((k) => last.d * k <= MAX_PARTS);
  const tooFineMessage = smallerCutFits
    ? `Couper chaque part en ${cut} ferait ${last.d * cut} parts : la bande n’en montre pas plus de ${MAX_PARTS}. Choisis un plus petit nombre${regroup > 1 ? ', ou regroupe les parts' : ''}.`
    : `Avec ${last.d} parts, on ne peut plus les couper : la bande n’en montre pas plus de ${MAX_PARTS}.${regroup > 1 ? ' Tu peux regrouper les parts.' : ''}`;

  const doCut = () => apply((e) => ({ ...e, chain: extendChain(e.chain, scaleFraction(e.chain[e.chain.length - 1], e.cut)) }));
  const doRegroup = () =>
    apply((e) => {
      const f = e.chain[e.chain.length - 1];
      const p = regroupFactor(f);
      return p > 1 ? { ...e, chain: extendChain(e.chain, { n: f.n / p, d: f.d / p }) } : e;
    });
  const setBase = (next: Fraction) => apply((e) => ({ ...e, chain: [next] }));

  const cutting = previous && last.d > previous.d;
  const factor = previous ? Math.max(last.d, previous.d) / Math.min(last.d, previous.d) : 1;
  const operation = cutting ? '×' : '÷';

  return (
    <div className="fraction-activite" onKeyDown={onKeyDown}>
      <FractionSettings label="Changer la fraction de départ" back="Revenir aux bandes">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="space-y-1">
            <span className="block text-[0.85rem] font-medium text-ink-soft">En haut · parts coloriées</span>
            <Stepper
              label="Numérateur de ma fraction"
              value={first.n}
              min={1}
              max={first.d}
              onChange={(n) => setBase({ n, d: first.d })}
              decLabel="Une part coloriée de moins"
              incLabel="Une part coloriée de plus"
            />
          </div>
          <div className="space-y-1">
            <span className="block text-[0.85rem] font-medium text-ink-soft">En bas · parts par bande</span>
            <Stepper
              label="Dénominateur de ma fraction"
              value={first.d}
              min={2}
              max={12}
              onChange={(d) => setBase({ n: Math.min(first.n, d), d })}
              decLabel="Une part de moins"
              incLabel="Une part de plus"
            />
          </div>
        </div>
      </FractionSettings>

      <figure className="fraction-preuve" aria-label="Les bandes de fractions égales">
        <figcaption tabIndex={-1} ref={caption} className="font-semibold text-ink">
          {previous ? 'La longueur coloriée reste la même.' : 'Si tu coupes les parts, la couleur ira-t-elle plus loin ?'}
        </figcaption>
        <div className="fraction-grille">
          {shown.map((f, i) => {
            const changed = i === 1;
            return <div key={i} className="fraction-ligne">
              <div className="fraction-legende">
                <span>{previous ? changed ? 'Après' : 'Avant' : 'Ta bande'}</span>
                <Frac n={f.n} d={f.d} size="md" />
              </div>
              <div className="fraction-dessin">
                <FractionBand key={text(f) + '/' + (changed ? previous?.d : '')}
                  d={f.d} n={f.n} tone="ruban" label={`Bande de ${f.n} sur ${f.d}`}
                  previousDenominator={changed ? previous?.d : undefined} />
                <span aria-hidden="true" className="fraction-fil" style={{ left: `${100 * f.n / f.d}%` }} />
              </div>
            </div>;
          })}
        </div>
        <p role="status" className="mt-2 text-[0.95rem] text-ink">
          {previous && <>
            {cutting ? `Chaque part donne ${factor} petites parts.` : `On réunit ${factor} petites parts en une.`}
            {' '}<strong>{text(previous)} = {text(last)}</strong>
          </>}
        </p>
      </figure>

      <div data-fraction-task="" className="fraction-coupes space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<number>
            label="En combien couper chaque part"
            value={cut}
            onChange={(next) => apply((e) => ({ ...e, cut: next }))}
            options={cutChoices.map((k) => ({ value: k, label: `En ${k}` }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" icon={<Scissors />} disabled={!canCut} onClick={doCut}>
            Couper chaque part en {cut}
          </Button>
          {regroup > 1 ? (
            <Button variant="secondary" icon={<Shrink />} onClick={event => {
              // Quand on ne peut plus regrouper, le bouton disparaît. Garder le clavier près du résultat.
              if (event.detail === 0 && gcd(last.n, last.d) === regroup) caption.current?.focus();
              doRegroup();
            }}>
              Regrouper les parts par {regroup}
            </Button>
          ) : null}
        </div>
        {!canCut ? <Hint tone="hint">{tooFineMessage}</Hint> : null}
        {regroup === 1 && last.n > 0 && simple.factor === 1 && chain.length > 1 ? (
          <p className="text-[0.92rem] text-ink-soft">
            {text(last)} ne peut plus être regroupée en parts plus grandes : on dit que cette fraction est irréductible.
          </p>
        ) : null}
      </div>

      {previous ? <details className="child-options">
        <summary onClick={revealOnOpen}>Voir les calculs</summary>
        <div className="space-y-2 pb-3">
          <p className="text-ink" data-testid="egalites">{equalities}</p>
          <p className="text-ink-soft">En haut : {previous.n} {operation} {factor} = {last.n}. En bas : {previous.d} {operation} {factor} = {last.d}.</p>
          <CopyResultButton text={equalities} label="Copier pour mon cahier" showText={false} />
        </div>
      </details> : null}

      <UndoBar
        hideInactive
        onUndo={undo}
        canUndo={canUndo}
        onRestart={() => {
          forget();
          setDraft(EMPTY_EQUAL);
        }}
        hasWork={chain.length > 1}
        restartQuestion="Revenir à la première fraction ?"
      />
    </div>
  );
}
