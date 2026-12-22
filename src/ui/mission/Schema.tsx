'use client';

/**
 * F2 « Change d’angle » : l’étape racontée par un vrai schéma visuel (barres de quantités, règle d’unités ou loupe de lecture).
 * Chaque donnée reste un bouton unique à toucher pour repérer où elle se cache dans la consigne (zéro texte doublon, cibles ≥ 44 px).
 */

import { useState } from 'react';
import { cn } from '@/ui/cn';
import type { MonoconsigneStep } from '@/ai/schemas/monoconsigne.schema';
import { buildSegments, expectedUnit, tokenLabel } from './text';

interface ParsedMeasure {
  value: number;
  unit: string;
}

type SchemaKind = 'enlever' | 'convertir' | 'comparer' | 'assembler' | 'texte';

function parseMeasure(label: string): ParsedMeasure | null {
  const clean = label.replace(/\u00a0|\u202f/gu, ' ').trim();
  const match = /^(\d+(?:[.,]\d+)?)\s*([a-zA-Z°€%µ²³]*)$/u.exec(clean);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, unit: match[2].trim() };
}

/** Une seule soustraction, écrite avec son signe : « Calcule 45 − 18 ». */
const ONE_SUBTRACTION = /^\D*\d[\d\s,.]*(?:\p{L}{1,3}|€|%)?\s*[−–-]\s*\d[\d\s,.]*(?:\p{L}{1,3}|€|%)?\D*$/u;

function detectSchemaKind(verb: string, instruction: string | undefined, labels: string[], measures: Array<ParsedMeasure | null>, words: boolean): SchemaKind {
  // En français ou en anglais, « Transforme les phrases 1 à 3 » n'est ni une conversion ni un calcul.
  if (words) return 'texte';
  const hay = `${verb} ${instruction ?? ''}`;
  const hasDigits = labels.some((label) => /\d/u.test(label));
  if (/converti|transform|exprim|change.*unit|en\s+(?:mètres|cm|mm|km|dm|litres|grammes|kg)\b/iu.test(hay) && hasDigits) {
    return 'convertir';
  }
  if (
    measures.length >= 2 &&
    measures[0] !== null &&
    measures[1] !== null &&
    measures[0].value > measures[1].value &&
    (/soustrai|retir|enlèv|enlev|écart|ecart|différence|sans compter|portail|reste-t-il|manque/iu.test(hay) ||
      ONE_SUBTRACTION.test(instruction ?? ''))
  ) {
    return 'enlever';
  }
  if (/compar|range|ordonn|plus grand|plus petit|plus haut|plus bas/iu.test(hay) && hasDigits) {
    return 'comparer';
  }
  if (hasDigits || /calcul|additionn|multipli|divis|simplifi|résous|resous/iu.test(verb)) {
    return 'assembler';
  }
  return 'texte';
}

function gestureCaption(kind: SchemaKind, verb: string, instruction?: string): string {
  const text = instruction ?? '';
  if (kind === 'enlever') return `${verb} : pars du tout et enlève un morceau`;
  if (kind === 'convertir') return `${verb} : garde la même mesure, change l’unité`;
  if (kind === 'comparer') return `${verb} : place les valeurs côte à côte`;
  if (kind === 'assembler') {
    if (/périmètre|tour\b/iu.test(text) && !/cercle|disque/iu.test(text)) return `${verb} : mets tous les côtés bout à bout`;
    // « Partage 24 billes entre 4 enfants » ne répète rien : seulement une multiplication écrite, ou un prix à l'unité.
    if (/×|multipli|chaque\s+\p{L}+\s+coûte\s+\d/iu.test(`${verb} ${text}`)) return `${verb} : répète la même quantité`;
    return `${verb} : utilise les nombres de la consigne`;
  }
  return `${verb} : repère l’indice, puis réponds avec tes mots`;
}

function DataTokenButton({
  label,
  active,
  onClick,
  tone = 'default',
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  tone?: 'default' | 'wax' | 'side';
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`Repérer ${label}`}
      onClick={onClick}
      className={cn(
        'tap inline-flex min-h-11 cursor-pointer items-center justify-center rounded-btn border-2 px-3 py-1.5 font-display text-[0.98rem] font-bold transition-colors',
        active
          ? 'border-accent bg-accent-soft text-ink shadow-soft'
          : tone === 'side'
            ? 'border-accent-deep bg-raised text-accent-deep'
            : tone === 'wax'
            ? 'border-wax/60 bg-raised text-ink hover:border-accent'
            : 'border-kelp/45 bg-raised text-ink hover:border-accent'
      )}
    >
      {label}
    </button>
  );
}

/** Ne pas déduire une figure de deux nombres seuls. Les dimensions du
 * rectangle doivent être celles de la consigne et utiliser la même unité. */
function rectangleSides(instruction: string, measures: (ParsedMeasure | null)[]) {
  const [a, b] = measures;
  if (measures.length !== 2 || !a || !b || a.unit !== b.unit || !/^(?:mm|cm|dm|m|dam|hm|km)$/.test(a.unit)) return;
  if (!/périmètre|tour complet/iu.test(instruction) || /triangle|diagonale|portail|ouverture/iu.test(instruction)) return;
  const pair = /\brectangle\s+de\s+(\d+(?:[.,]\d+)?)\s*([a-z]+)\s*(?:sur|×|x)\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)\b/iu.exec(instruction);
  if (!pair || pair[2] !== a.unit || pair[4] !== b.unit) return;
  const x = Number(pair[1].replace(',', '.')), y = Number(pair[3].replace(',', '.'));
  if (!(x === a.value && y === b.value) && !(x === b.value && y === a.value)) return;
  const ratio = Math.min(x, y) / Math.max(x, y);
  // Un rectangle très fin ne laisserait plus de place aux mesures tactiles.
  if (ratio < .35) return;
  return { horizontal: a.value >= b.value ? 0 : 1, ratio };
}

function RectangleTour({ horizontal, ratio, labels, selected, toggle }: {
  horizontal: number; ratio: number; labels: string[]; selected: number | null; toggle: (index: number) => void;
}) {
  const vertical = 1 - horizontal;
  const h = 240 * ratio;
  const stroke = (index: number) => selected === index ? 8 : 4;
  // Deux cases distinctes pour les boutons : même avec le texte agrandi,
  // les mesures ne peuvent pas se recouvrir ni cacher le tracé.
  return <div className="mx-auto grid max-w-[19rem] grid-cols-[auto_minmax(0,1fr)] items-center justify-items-center gap-2 pb-2 pr-2">
    <div className="col-start-2 max-w-full">
      <DataTokenButton label={labels[horizontal]} active={selected === horizontal} onClick={() => toggle(horizontal)} />
    </div>
    <div className="col-start-1 row-start-2">
      <DataTokenButton label={labels[vertical]} active={selected === vertical} onClick={() => toggle(vertical)} tone="side" />
    </div>
    <svg aria-hidden="true" viewBox={`0 0 240 ${h}`} className="col-start-2 row-start-2 block w-full overflow-visible bg-kelp-soft/40"
      fill="none" stroke="currentColor" strokeLinecap="round">
      <g className="text-kelp" strokeWidth={stroke(horizontal)}>
        <path d={`M0 0H240 M0 ${h}H240`} />
        <path d={`M120 -7v14 M120 ${h - 7}v14`} strokeWidth="3" />
      </g>
      <g className="text-accent-deep" strokeWidth={stroke(vertical)}>
        <path d={`M0 0V${h} M240 0V${h}`} />
        <path d={`M-7 ${h / 2 - 4}h14 m-14 8h14 M233 ${h / 2 - 4}h14 m-14 8h14`} strokeWidth="3" />
      </g>
    </svg>
  </div>;
}

export function StepSchema({
  step,
  expected,
  instruction,
  preserveData = false,
  words = false,
}: {
  instruction?: string;
  step: MonoconsigneStep;
  expected: string;
  preserveData?: boolean;
  /** Matière de mots (français, anglais) : toujours le schéma de lecture. */
  words?: boolean;
}) {
  const unit = step.answerUnit ?? expectedUnit(expected);
  const labels = step.extractedDataTokens.map((token) => (preserveData ? token : tokenLabel(token)));
  const [choisi, choisir] = useState<number | null>(null);
  const token = choisi === null ? undefined : step.extractedDataTokens[choisi];
  const extrait = instruction && token ? buildSegments(instruction, [], [token], preserveData) : null;

  const measures = labels.map(parseMeasure);
  const kind = detectSchemaKind(step.actionVerbDetected, instruction, labels, measures, words);
  const rectangle = kind === 'assembler' && labels.every(label => label.length <= 6)
    ? rectangleSides(instruction ?? '', measures) : undefined;
  const caption = gestureCaption(kind, step.actionVerbDetected, instruction);
  const targetLabel = unit ? `? ${unit}` : '?';

  const toggle = (index: number) => choisir(choisi === index ? null : index);

  const numericWeights = (() => {
    const valid = measures.map((m) => (m ? m.value : null));
    if (valid.length < 2 || valid.some((v) => v === null)) return labels.map(() => 1);
    const nums = valid as number[];
    const total = nums.reduce((acc, v) => acc + v, 0) || 1;
    // Proportions bornées pour que chaque barre montre la vraie différence de taille tout en gardant son bouton bien lisible.
    return nums.map((v) => Math.min(0.68, Math.max(0.32, v / total)));
  })();

  const removeCutPct = (() => {
    if (kind !== 'enlever' || !measures[0] || !measures[1]) return 32;
    const raw = (measures[1].value / measures[0].value) * 100;
    return Math.round(Math.min(52, Math.max(26, raw)));
  })();

  return (
    <figure
      className="space-y-3 rounded-card border border-line bg-surface px-4 py-3.5"
      aria-label={`Schéma : ${labels.join(' et ')}. Ce qu’il faut faire : ${step.actionVerbDetected}.`}
    >
      {rectangle ? <p className="font-semibold">Fais le tour des quatre côtés.</p> : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[0.74rem] font-semibold uppercase tracking-[0.08em] text-ink-soft">
            En schéma
          </span>
          <span className="rounded-chip border border-kelp/35 bg-kelp-soft px-2.5 py-0.5 text-[0.8rem] font-semibold text-ink">
            {caption}
          </span>
        </div>
      )}

      {kind === 'enlever' && labels.length >= 2 ? (
        <div className="space-y-1.5">
          {/* Barre du tout connu */}
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 transition-colors',
              choisi === 0 ? 'border-accent bg-accent-soft/60' : 'border-kelp/45 bg-kelp-soft/75'
            )}
          >
            <span className="text-[0.78rem] font-semibold text-ink-soft">Tout au départ</span>
            <DataTokenButton label={labels[0]} active={choisi === 0} onClick={() => toggle(0)} />
          </div>

          {/* Accolade visuelle de découpe */}
          <svg viewBox="0 0 320 22" className="h-5 w-full text-ink-soft" aria-hidden="true">
            <path d="M8 2 V10 H312 V2" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            <path d="M210 4 L204 18 M216 4 L210 18" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>

          {/* Barre découpée : ce qu'on garde + le morceau retiré */}
          <div className="flex flex-wrap items-stretch gap-2 sm:flex-nowrap">
            <div
              style={{ flexGrow: 100 - removeCutPct, flexBasis: `${100 - removeCutPct}%` }}
              className="flex min-w-[9rem] flex-col justify-center rounded-xl border-2 border-dashed border-accent bg-raised/80 px-3 py-2"
            >
              <span className="text-[0.75rem] font-semibold text-ink-soft">Ce qu’il reste à trouver</span>
              <span className="font-display text-[1.15rem] font-bold text-accent-deep">{targetLabel}</span>
            </div>

            <div
              style={{ flexGrow: removeCutPct, flexBasis: `${removeCutPct}%` }}
              className={cn(
                'flex min-w-[8.5rem] flex-wrap items-center justify-between gap-1.5 rounded-xl border-2 px-2.5 py-2 transition-colors',
                choisi === 1 ? 'border-accent bg-accent-soft/60' : 'border-wax/60 bg-wax-soft'
              )}
            >
              <span className="text-[0.75rem] font-semibold text-ink-soft">On enlève (−)</span>
              <DataTokenButton label={labels[1]} active={choisi === 1} onClick={() => toggle(1)} tone="wax" />
            </div>
          </div>

          {labels.length > 2 ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[0.76rem] text-ink-soft">Autres nombres :</span>
              {labels.slice(2).map((label, extraIdx) => {
                const idx = extraIdx + 2;
                return <DataTokenButton key={idx} label={label} active={choisi === idx} onClick={() => toggle(idx)} />;
              })}
            </div>
          ) : null}
        </div>
      ) : kind === 'convertir' ? (
        <div className="space-y-1.5">
          {/* Barre de départ : même longueur */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-kelp/45 bg-kelp-soft/75 px-3 py-2">
            <span className="text-[0.78rem] font-semibold text-ink-soft">Ce que je connais</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {labels.length > 0 ? (
                labels.map((label, index) => (
                  <DataTokenButton key={index} label={label} active={choisi === index} onClick={() => toggle(index)} />
                ))
              ) : (
                <span className="text-sm text-ink-soft">Dans l’énoncé</span>
              )}
            </div>
          </div>

          {/* Double graduation alignée : la longueur ne bouge pas, seule l'unité change */}
          <svg viewBox="0 0 320 30" className="h-7 w-full text-ink-soft" aria-hidden="true">
            <line x1="12" y1="6" x2="308" y2="6" stroke="currentColor" strokeWidth="2" />
            <line x1="12" y1="2" x2="12" y2="28" stroke="currentColor" strokeWidth="1.75" strokeDasharray="3 2" />
            <line x1="308" y1="2" x2="308" y2="28" stroke="currentColor" strokeWidth="1.75" strokeDasharray="3 2" />
            {[71, 130, 190, 249].map((x) => (
              <line key={x} x1={x} y1="18" x2={x} y2="26" stroke="currentColor" strokeWidth="1.5" />
            ))}
            <path d="M160 8 V21 M155 16 L160 22 L165 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>

          {/* Barre d'arrivée de même largeur */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-accent bg-raised/80 px-3 py-2">
            <span className="text-[0.78rem] font-semibold text-ink-soft">La même mesure dans la nouvelle unité</span>
            <span className="font-display text-[1.15rem] font-bold text-accent-deep">{targetLabel}</span>
          </div>
        </div>
      ) : kind === 'comparer' && labels.length >= 2 ? (
        <div className="space-y-2">
          <div className="space-y-1.5 rounded-xl border border-line bg-raised/50 p-2.5">
            {labels.map((label, index) => {
              const widthPct = Math.round(numericWeights[index] * 100);
              return (
                <div key={index} className="flex items-center gap-2">
                  <div
                    style={{ width: `${Math.max(42, widthPct)}%` }}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg border-2 px-2.5 py-1.5 transition-colors',
                      choisi === index
                        ? 'border-accent bg-accent-soft/70'
                        : index % 2 === 0
                          ? 'border-kelp/45 bg-kelp-soft/75'
                          : 'border-wax/60 bg-wax-soft'
                    )}
                  >
                    <span className="text-[0.75rem] font-semibold text-ink-soft">Valeur {index + 1}</span>
                    <DataTokenButton
                      label={label}
                      active={choisi === index}
                      onClick={() => toggle(index)}
                      tone={index % 2 === 0 ? 'default' : 'wax'}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between rounded-xl border-2 border-dashed border-accent bg-raised/80 px-3.5 py-2">
            <span className="text-[0.78rem] font-semibold text-ink-soft">Ce que je cherche</span>
            <span className="font-display text-[1.12rem] font-bold text-accent-deep">{targetLabel}</span>
          </div>
        </div>
      ) : kind === 'assembler' ? (
        <div className="space-y-1.5">
          {rectangle ? <RectangleTour {...rectangle} labels={labels} selected={choisi} toggle={toggle} /> : <>
            <div className="flex flex-wrap items-stretch gap-1.5">
              {labels.length > 0 ? (
                labels.map((label, index) => (
                  <div
                    key={index}
                    style={{ flexGrow: numericWeights[index] ?? 1, flexBasis: `${Math.round((numericWeights[index] ?? 0.45) * 100)}%` }}
                    className={cn(
                      'flex min-w-[7.5rem] flex-1 flex-wrap items-center justify-between gap-1.5 rounded-xl border-2 px-2.5 py-2 transition-colors',
                      choisi === index
                        ? 'border-accent bg-accent-soft/65'
                        : index % 2 === 0
                          ? 'border-kelp/45 bg-kelp-soft/75'
                          : 'border-wax/55 bg-wax-soft/85'
                    )}
                  >
                    <span className="text-[0.74rem] font-semibold text-ink-soft">
                      {labels.length === 1 ? 'Point de départ' : `Nombre ${index + 1}`}
                    </span>
                    <DataTokenButton
                      label={label}
                      active={choisi === index}
                      onClick={() => toggle(index)}
                      tone={index % 2 === 0 ? 'default' : 'wax'}
                    />
                  </div>
                ))
              ) : (
                <div className="flex w-full items-center justify-between rounded-xl border border-line bg-raised/70 px-3 py-2">
                  <span className="text-[0.78rem] font-semibold text-ink-soft">Ce que je connais</span>
                  <span className="text-sm text-ink-soft">Nombres de l’énoncé</span>
                </div>
              )}
            </div>

            {/* Accolade totale qui rassemble les morceaux vers le résultat */}
            <svg viewBox="0 0 320 24" className="h-6 w-full text-ink-soft" aria-hidden="true">
              <path
                d="M10 3 Q10 12 22 12 H148 Q160 12 160 21 Q160 12 172 12 H298 Q310 12 310 3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>

          </>}

          {/* Barre du total cherché */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-accent bg-raised/80 px-3.5 py-2">
            <span className="text-[0.78rem] font-semibold text-ink-soft">{rectangle ? 'Périmètre' : 'Ce que je cherche'}</span>
            <span className="font-display text-[1.15rem] font-bold text-accent-deep">{targetLabel}</span>
          </div>
        </div>
      ) : (
        /* Schéma de lecture / indice -> geste -> réponse */
        <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <div className="space-y-2 rounded-xl border-2 border-kelp/45 bg-kelp-soft/65 p-3">
            <div className="flex items-center gap-2 text-[0.76rem] font-semibold text-ink-soft">
              <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-kelp" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="M15.5 15.5 L21 21" strokeLinecap="round" />
              </svg>
              <span>Indice à repérer dans le texte</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {labels.length > 0 ? (
                labels.map((label, index) => (
                  <DataTokenButton key={index} label={label} active={choisi === index} onClick={() => toggle(index)} />
                ))
              ) : (
                <span className="text-sm text-ink-soft">Relis le passage qui parle de la question</span>
              )}
            </div>
          </div>

          <svg viewBox="0 0 36 24" className="mx-auto h-6 w-9 rotate-90 text-ink-soft sm:rotate-0" aria-hidden="true">
            <path d="M4 12 H29 M23 6 L30 12 L23 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>

          <div className="space-y-1 rounded-xl border-2 border-dashed border-accent bg-raised/80 p-3">
            <span className="text-[0.76rem] font-semibold text-ink-soft">Ma réponse courte</span>
            <p className="font-display text-[1.08rem] font-bold text-accent-deep">
              {unit ? targetLabel : 'Une phrase ou un mot'}
            </p>
          </div>
        </div>
      )}

      {token ? (
        <figcaption className="whitespace-pre-wrap break-words rounded-lg bg-raised px-3 py-2 text-sm text-ink" aria-live="polite">
          {extrait?.located.size ? (
            extrait.segments.map((segment, i) =>
              segment.role === 'data' ? (
                <mark key={i} className="planche-encre">
                  {segment.text}
                </mark>
              ) : (
                segment.text
              )
            )
          ) : (
            <>
              À retenir pour cette étape :{' '}
              <mark className="planche-encre">{preserveData ? token : tokenLabel(token)}</mark>
            </>
          )}
        </figcaption>
      ) : labels.length > 0 ? (
        <figcaption className="text-[0.82rem] text-ink-soft">
          {rectangle ? 'Touche une mesure pour retrouver les deux côtés de même longueur.'
            : 'Touche une étiquette pour la retrouver dans la consigne.'}
        </figcaption>
      ) : null}
    </figure>
  );
}

