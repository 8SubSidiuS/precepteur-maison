'use client';

/**
 * « Résoudre un problème » : l'entonnoir à trois étages, pour n'importe quel énoncé.
 * 1. Je repère les données : elle colle ou tape son énoncé, les nombres avec leur unité sont proposés en pastilles,
 *    elle garde ceux qui servent.
 * 2. J'écris le calcul : elle clique les pastilles et les signes, ou elle tape. L'outil calcule CE qu'elle a écrit,
 *    sans chercher de réponse attendue, et ne signale qu'une incohérence d'unités.
 * 3. Je réponds par une phrase avec l'unité, à partir d'un modèle de phrase.
 */

import { Check, ChevronRight, Delete, PencilLine, Plus, Repeat2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { analyzeUnits, parseExpression, type KnownQuantity } from '@/engines/numbers/expression';
import {
  checkSentence,
  extractQuantities,
  extractQuestion,
  makeQuantity,
  mixedUnits,
  questionNoun,
  quantityValue,
  sentenceModels,
  type Quantity,
} from '@/engines/numbers/statement';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Card, Chip, Eyebrow } from '@/ui/kit';
import { CopyResultButton, FREE_TEXT } from './shared';
import { conversionTargetOf } from './conversions/convertible';
import { ExpressionField, eraseLast, insertInto } from './conversions/ExpressionField';
import { NumberField, TwoStepButton, UndoBar, ignoreHeldEnter } from './nombres/parts';
import { useUndo } from './nombres/useUndo';

export interface ProblemDraft {
  stage: 1 | 2 | 3;
  text: string;
  /** Identifiants des données gardées par l'enfant. */
  kept: string[];
  /** Les données qu'elle a ajoutées elle-même (ou rapportées du tableau de conversion). */
  extras: Array<{ id: string; numberText: string; unit: string | null }>;
  expr: string;
  sentence: string;
}

export const EMPTY_PROBLEM: ProblemDraft = { stage: 1, text: '', kept: [], extras: [], expr: '', sentence: '' };

export function isProblemDraft(v: unknown): v is ProblemDraft {
  if (typeof v !== 'object' || v === null) return false;
  const d = v as Partial<ProblemDraft>;
  return (
    (d.stage === 1 || d.stage === 2 || d.stage === 3) &&
    typeof d.text === 'string' &&
    Array.isArray(d.kept) &&
    d.kept.every((k) => typeof k === 'string') &&
    Array.isArray(d.extras) &&
    d.extras.every((e) => typeof e === 'object' && e !== null && typeof e.id === 'string' && typeof e.numberText === 'string') &&
    typeof d.expr === 'string' &&
    typeof d.sentence === 'string'
  );
}

/** L'ancien exemple, gardé pour découvrir l'outil : les voitures sur le pont du ferry. */
export const EXAMPLE_PROBLEM =
  'Sur un ferry, une file de stationnement mesure 146 m. On garde 3,5 m libres à l’entrée. Chaque voiture mesure 375 cm de long. Combien de voitures peut-on garer à la suite, sans laisser d’espace entre elles ?';

export function FunnelPanel({
  draft,
  setDraft,
  onSolved,
  onConvert,
}: {
  draft: ProblemDraft;
  setDraft: Dispatch<SetStateAction<ProblemDraft>>;
  /** Le problème est mené jusqu'à la phrase-réponse. */
  onSolved: () => void;
  /** Convertir une donnée dans le tableau (ou l'outil des durées). */
  onConvert: (q: Quantity) => void;
}) {
  const { maxChoices } = useAgeUi();
  const autoDigits = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const { apply, undo, canUndo, forget, onKeyDown } = useUndo<ProblemDraft>(setDraft);
  const exprWrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const statement = useRef<HTMLTextAreaElement>(null);
  /** L'étage où le focus doit aller quand il s'ouvre (et s'il faut viser son champ plutôt que l'étage lui-même). */
  const focusNext = useRef<{ stage: 1 | 2 | 3; field: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [newNumber, setNewNumber] = useState('');
  const [newUnit, setNewUnit] = useState('');

  const detected = useMemo(() => extractQuantities(draft.text), [draft.text]);
  const extras = useMemo(() => draft.extras.map((e) => makeQuantity(e.numberText, e.unit, e.id)), [draft.extras]);
  const all = useMemo(() => [...detected, ...extras], [detected, extras]);
  const kept = useMemo(() => all.filter((q) => draft.kept.includes(q.id)), [all, draft.kept]);
  const question = useMemo(() => extractQuestion(draft.text), [draft.text]);
  const parsed = useMemo(() => parseExpression(draft.expr), [draft.expr]);
  const known = useMemo<KnownQuantity[]>(
    () =>
      all.flatMap((q) => {
        const value = quantityValue(q);
        return value ? [{ value, unit: q.unit }] : [];
      }),
    [all]
  );
  const unitCheck = useMemo(() => (parsed.ok ? analyzeUnits(parsed.ast, known) : null), [parsed, known]);
  const mixed = useMemo(() => mixedUnits(kept), [kept]);
  const sentence = useMemo(
    () => checkSentence(draft.sentence, parsed.ok ? parsed.value : null, parsed.ok ? parsed.text : ''),
    [draft.sentence, parsed]
  );

  const solved = draft.stage === 3 && parsed.ok && sentence.status === 'complete';
  useEffect(() => {
    if (solved) onSolved();
  }, [solved, onSolved]);

  const canStage2 = kept.length > 0;
  const canStage3 = parsed.ok;
  const goto = (stage: 1 | 2 | 3, options: { field?: boolean } = {}) => {
    if (stage === 2 && !canStage2) return;
    if (stage === 3 && !(canStage2 && canStage3)) return;
    // Le bouton (ou le champ) qui a le focus se replie avec son étage : le focus suit l'enfant dans l'étage qui s'ouvre
    // (au clavier, sinon il tombait sur la page, et ce qu'elle tapait ensuite n'allait nulle part).
    focusNext.current = stage === draft.stage ? null : { stage, field: Boolean(options.field) };
    apply((d) => ({ ...d, stage }));
  };
  useEffect(() => {
    const wanted = focusNext.current;
    if (!wanted || wanted.stage !== draft.stage) return;
    focusNext.current = null;
    const section = panel.current?.querySelector<HTMLElement>(`[data-etage="${wanted.stage}"]`);
    const field = wanted.field ? section?.querySelector<HTMLElement>('input, textarea') : null;
    (field ?? section)?.focus();
  }, [draft.stage]);

  const toggle = (id: string) =>
    apply((d) => ({ ...d, kept: d.kept.includes(id) ? d.kept.filter((k) => k !== id) : [...d.kept, id] }));
  const setExpr = (expr: string) => apply((d) => ({ ...d, expr }), { coalesce: 'calcul' });
  const addToken = (token: string) => insertInto(exprWrap.current, draft.expr, token, (expr) => apply((d) => ({ ...d, expr }), { coalesce: `jeton-${token}` }));
  const hasWork = draft.text !== '' || draft.expr !== '' || draft.sentence !== '';

  const addButton = useRef<HTMLButtonElement>(null);
  const addExtra = () => {
    const numberText = newNumber.trim();
    if (!/\d/.test(numberText)) return;
    const id = `manuel-${Date.now().toString(36)}`;
    apply((d) => ({
      ...d,
      extras: [...d.extras, { id, numberText, unit: newUnit.trim() || null }],
      kept: [...d.kept, id],
    }));
    setNewNumber('');
    setNewUnit('');
    setAdding(false);
    // Le formulaire se referme (« Ajouter » ou Entrée dans un de ses champs disparaît) : le focus revient à « J'ajoute une
    // donnée », qui l'avait ouvert, au lieu de retomber sur la page.
    addButton.current?.focus();
  };

  const sentenceField = useRef<HTMLInputElement>(null);
  const finalNumber = parsed.ok ? parsed.text : '';
  const models = finalNumber ? sentenceModels(finalNumber).slice(0, Math.max(3, maxChoices)) : [];
  const suggestions = useMemo(() => {
    const list: string[] = [];
    const push = (word: string | null | undefined) => {
      if (word && !list.includes(word)) list.push(word);
    };
    push(questionNoun(question));
    for (const q of kept) push(q.unit);
    for (const q of kept) push(q.noun);
    return list.slice(0, Math.max(4, maxChoices));
  }, [question, kept, maxChoices]);

  const copyText = [
    `Données : ${kept.map((q) => q.label).join(' ; ') || '—'}`,
    parsed.ok ? `Calcul : ${parsed.equation}` : null,
    draft.sentence.trim() ? `Réponse : ${/[.!?]$/.test(draft.sentence.trim()) ? draft.sentence.trim() : `${draft.sentence.trim()}.`}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div ref={panel} className={cn('space-y-3', FREE_TEXT)} onKeyDown={onKeyDown}>
      {/* Étape 1 : large */}
      <Stage
        n={1}
        title="Je choisis les nombres utiles"
        active={draft.stage === 1}
        done={kept.length > 0}
        width="w-full"
        tone="border-cap/40 bg-cap-soft"
        summary={kept.length > 0 ? kept.map((q) => q.label).join(' · ') : 'Aucun nombre choisi'}
        onOpen={() => goto(1)}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="probleme-enonce" className="block font-medium text-ink">
              Mon énoncé
            </label>
            <textarea
              ref={statement}
              id="probleme-enonce"
              value={draft.text}
              rows={5}
              maxLength={2000}
              onChange={(e) => apply((d) => ({ ...d, text: e.target.value }), { coalesce: 'enonce' })}
              placeholder="Écris ou colle ton problème ici."
              className="reading w-full max-w-none resize-y rounded-btn border-2 border-line bg-raised px-3.5 py-3 text-ink outline-none focus:border-accent"
            />
            {draft.text === '' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  apply((d) => ({ ...d, text: EXAMPLE_PROBLEM, kept: [] }));
                  // Le bouton disparaît (il n'est proposé que sur un énoncé vide) : le focus va dans l'énoncé, qui est lu avec son texte.
                  statement.current?.focus();
                }}
              >
                Essayer avec un exemple
              </Button>
            ) : null}
          </div>

          {draft.text.trim() !== '' || extras.length > 0 ? (
            <div className="space-y-2">
              <p className="font-medium text-ink" id="pastilles-titre">
                Clique sur les nombres dont tu as besoin
              </p>
              {all.length === 0 ? (
                <Hint tone="info">Je ne trouve aucun nombre dans ton texte. Tu peux en ajouter un toi-même.</Hint>
              ) : (
                <ul className="flex flex-wrap gap-2" aria-labelledby="pastilles-titre">
                  {all.map((q) => {
                    const on = draft.kept.includes(q.id);
                    return (
                      <li key={q.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          title={q.context}
                          onClick={() => toggle(q.id)}
                          className={cn(
                            'tap flex max-w-[16rem] cursor-pointer flex-col items-start rounded-btn border-2 px-3.5 py-1.5 text-left transition-colors',
                            on ? 'border-kelp bg-kelp-soft' : 'border-line bg-raised hover:border-ink-faint'
                          )}
                        >
                          <span className="flex items-center gap-1.5 font-display text-[1.15rem] text-ink">
                            {on ? <Check className="size-4 text-kelp" aria-hidden="true" /> : null}
                            {q.label}
                          </span>
                          <span className="line-clamp-1 text-[0.72rem] text-ink-soft">{q.context}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                {all.length > 0 ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => apply((d) => ({ ...d, kept: all.map((q) => q.id) }))}>
                      Tout garder
                    </Button>
                    <Button variant="ghost" size="sm" disabled={draft.kept.length === 0} onClick={() => apply((d) => ({ ...d, kept: [] }))}>
                      Ne rien garder
                    </Button>
                  </>
                ) : null}
                <Button ref={addButton} variant="ghost" size="sm" icon={<Plus />} onClick={() => setAdding((on) => !on)} onKeyDown={ignoreHeldEnter} aria-expanded={adding}>
                  J’ajoute un nombre
                </Button>
              </div>
              {adding ? (
                <Card tone="plain" className="flex flex-wrap items-end gap-3 p-3">
                  <label className="space-y-1">
                    <span className="block text-[0.85rem] font-medium text-ink-soft">Le nombre</span>
                    <NumberField value={newNumber} onValueChange={setNewNumber} label="Le nombre à ajouter" className="w-28" onEnter={addExtra} />
                  </label>
                  {/* min-w-0 / max-w-full : à 320 px et texte très grand, les 9 rem du champ (236 px) dépassaient de la carte. */}
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[0.85rem] font-medium text-ink-soft">Son unité (si elle en a une)</span>
                    <input
                      value={newUnit}
                      maxLength={12}
                      onChange={(e) => setNewUnit(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addExtra();
                      }}
                      aria-label="L’unité du nombre à ajouter"
                      placeholder="m, kg, billes…"
                      className="tap w-36 max-w-full rounded-btn border-2 border-line bg-raised px-3 text-ink outline-none focus:border-accent"
                    />
                  </label>
                  <Button variant="secondary" onClick={addExtra} disabled={!/\d/.test(newNumber)}>
                    Ajouter
                  </Button>
                </Card>
              ) : null}
            </div>
          ) : null}

          {mixed.length > 0 ? (
            <div className="space-y-2">
              <Hint tone="hint">
                Tes nombres ne sont pas tous dans la même unité : {mixed.map((m) => `${m.units.join(' et ')} (${m.dimension})`).join(' ; ')}. Pense à convertir avant de calculer.
              </Hint>
              <div className="flex flex-wrap gap-2">
                {kept
                  // Seulement les données que le tableau ou l'outil des durées savent convertir (pas des € ni des km/h).
                  .filter((q) => conversionTargetOf(q.unit) && mixed.some((m) => m.units.includes(q.unit ?? '') && m.dimension === q.dimension))
                  .slice(0, Math.max(3, maxChoices))
                  .map((q) => (
                    <Button key={q.id} variant="soft" size="sm" icon={<Repeat2 />} onClick={() => onConvert(q)}>
                      Convertir {q.label}
                    </Button>
                  ))}
              </div>
            </div>
          ) : null}

          {all.length > 0 ? (
            <Button variant="primary" size="lg" iconRight={<ChevronRight />} disabled={!canStage2} onClick={() => goto(2)}>
              J’écris le calcul
            </Button>
          ) : null}
        </div>
      </Stage>

      {/* Étape 2 : le milieu */}
      <Stage
        n={2}
        title="J’écris le calcul"
        active={draft.stage === 2}
        done={parsed.ok && draft.stage === 3}
        locked={!canStage2}
        width="sm:w-[94%]"
        tone="border-lilac/40 bg-lilac-soft"
        summary={parsed.ok ? parsed.equation : draft.expr}
        onOpen={() => goto(2)}
      >
        <div className="space-y-4">
          {question ? (
            <div className="reading rounded-btn bg-raised/70 px-3 py-2 text-ink">
              <Eyebrow className="mb-0.5">La question</Eyebrow>
              <p>{question}</p>
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="font-medium text-ink" id="calcul-donnees">
              Mes nombres
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="calcul-donnees">
              {kept.length === 0 ? <span className="text-ink-soft">Aucun nombre choisi.</span> : null}
              {kept.map((q) => (
                <Button key={q.id} variant="secondary" aria-label={`Ajouter ${q.label} au calcul`} onClick={() => addToken(q.expr)}>
                  {q.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Les signes du calcul">
              {[
                ['+', 'plus'],
                ['−', 'moins'],
                ['×', 'fois'],
                ['÷', 'divisé par'],
                ['(', 'parenthèse ouvrante'],
                [')', 'parenthèse fermante'],
              ].map(([sign, name]) => (
                <Button key={sign} variant="secondary" aria-label={`Ajouter ${name}`} className="min-w-12 font-display text-xl" onClick={() => addToken(sign)}>
                  {sign}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-medium text-ink" htmlFor="calcul-champ">
              Mon calcul
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-60" id="calcul-champ">
                <ExpressionField value={draft.expr} onValueChange={setExpr} label="Mon calcul" wrapRef={exprWrap} onEnter={() => canStage3 && goto(3, { field: true })} />
              </div>
              <Button variant="ghost" icon={<Delete />} aria-label="Effacer le dernier morceau du calcul" disabled={draft.expr === ''} onClick={() => setExpr(eraseLast(draft.expr))}>
                Effacer
              </Button>
            </div>
            <p className="text-[0.85rem] text-ink-soft">
              Tu peux aussi taper <kbd className="font-semibold">:</kbd> pour ÷ et <kbd className="font-semibold">x</kbd> pour ×.
              {autoDigits
                ? ' Les touches du haut écrivent des chiffres. Pour les parenthèses et le signe −, utilise les boutons.'
                : ''}
            </p>
          </div>

          <div aria-live="polite" className="space-y-2">
            {draft.expr.trim() === '' ? (
              <Hint tone="info">Clique sur tes nombres et sur les signes, ou tape ton calcul.</Hint>
            ) : parsed.ok ? (
              <Hint tone="good">
                Ton calcul donne <strong>{parsed.text}</strong>
                {parsed.exact ? '' : ' (une valeur arrondie : la division ne tombe pas juste)'}.
              </Hint>
            ) : parsed.problem.unfinished ? (
              <Hint tone="info">{parsed.problem.message}</Hint>
            ) : (
              <Hint tone="hint">Pas encore. {parsed.problem.message}</Hint>
            )}
            {parsed.ok && parsed.steps.length > 1 ? (
              <p className="text-[0.92rem] text-ink-soft" aria-label="Le calcul pas à pas">
                Pas à pas : <span className="font-medium text-ink">{parsed.steps.join('  →  ')}</span>
              </p>
            ) : null}
            {unitCheck && unitCheck.issues.length > 0 ? <Hint tone="hint">{unitCheck.issues[0].message}</Hint> : null}
          </div>

          <Button variant="primary" size="lg" iconRight={<ChevronRight />} disabled={!canStage3} onClick={() => goto(3)}>
            J’écris ma réponse
          </Button>
        </div>
      </Stage>

      {/* Étape 3 : la pointe */}
      <Stage
        n={3}
        title="Je réponds par une phrase avec l’unité"
        active={draft.stage === 3}
        done={solved}
        locked={!(canStage2 && canStage3)}
        width="sm:w-[88%]"
        tone="border-kelp/50 bg-kelp-soft"
        summary={draft.sentence}
        onOpen={() => goto(3)}
      >
        <div className="space-y-4">
          {question ? (
            <div className="reading rounded-btn bg-raised/70 px-3 py-2 text-ink">
              <Eyebrow className="mb-0.5">La question</Eyebrow>
              <p>{question}</p>
            </div>
          ) : null}
          <p className="text-ink">
            Mon calcul : <strong className="font-display text-[1.15rem]">{parsed.ok ? parsed.equation : '—'}</strong>
          </p>

          <div className="space-y-1.5">
            <label className="block font-medium text-ink" htmlFor="phrase-champ">
              Ma phrase-réponse
            </label>
            <input
              id="phrase-champ"
              ref={sentenceField}
              value={draft.sentence}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => apply((d) => ({ ...d, sentence: e.target.value }), { coalesce: 'phrase' })}
              className="tap w-full rounded-btn border-2 border-line bg-raised px-3.5 text-[1.05rem] text-ink outline-none focus:border-accent"
            />
            {sentence.status === 'vide' ? (
              <div className="space-y-2">
                <p className="text-ink-soft" id="phrase-modeles">Écris ta réponse ou choisis un début de phrase.</p>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="phrase-modeles">
                  {models.map((m) => (
                    <Button key={m.id} variant="secondary" size="sm" onClick={() => {
                      apply((d) => ({ ...d, sentence: m.text }));
                      sentenceField.current?.focus();
                    }}>
                      {m.text.trim().replace(finalNumber, '…')}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            {sentence.kind === 'sans-unite' && suggestions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Des unités ou des mots pour finir ma phrase">
                <span className="text-[0.85rem] text-ink-soft">Pour finir</span>
                {suggestions.map((word) => (
                  <Button
                    key={word}
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      apply((d) => ({ ...d, sentence: `${d.sentence.trimEnd().replace(/[.!]$/, '')} ${word}` }));
                      sentenceField.current?.focus();
                    }}
                  >
                    {word}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          <div aria-live="polite">
            {sentence.status === 'complete' ? (
              <Hint tone="good">Tu as écrit le résultat. Relis ta phrase pour vérifier qu’elle répond à la question.</Hint>
            ) : sentence.kind === 'sans-unite' ? (
              <Hint tone="info">Ajoute l’unité ou le nom de ce que tu as compté.</Hint>
            ) : sentence.status !== 'vide' ? (
              <Hint tone="info">{sentence.hint}</Hint>
            ) : null}
          </div>

          {solved ? <CopyResultButton text={copyText} label="Copier pour mon cahier" /> : null}
        </div>
      </Stage>

      <div className="pt-1">
        <UndoBar
          onUndo={undo}
          canUndo={canUndo}
          onRestart={() => {
            forget();
            setDraft(EMPTY_PROBLEM);
          }}
          hasWork={hasWork}
          restartLabel="Nouveau problème"
          restartQuestion="Tout effacer pour un nouveau problème ?"
        />
      </div>
    </div>
  );
}

/** Un étage de l'entonnoir : ouvert quand c'est l'étage en cours, résumé en une ligne sinon. */
function Stage({
  n,
  title,
  active,
  done,
  locked = false,
  width,
  tone,
  summary,
  onOpen,
  children,
}: {
  n: 1 | 2 | 3;
  title: string;
  active: boolean;
  done: boolean;
  locked?: boolean;
  width: string;
  tone: string;
  summary: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  // Garde les brouillons quand l’enfant revient en arrière, sans annoncer les étapes encore vides.
  if (!active && !summary.trim()) return null;

  return (
    <section
      aria-label={`Étape ${n} sur 3 : ${title}`}
      aria-current={active ? 'step' : undefined}
      data-etage={n}
      tabIndex={-1}
      className={cn(
        'mx-auto rounded-card border-2 p-4 outline-none transition-colors focus-visible:ring-4 focus-visible:ring-accent/40',
        width,
        tone,
        !active && 'opacity-90',
        locked && !active && 'opacity-60'
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[0.74rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">Étape {n} sur 3</p>
          <h2 className="text-[1.15rem] text-ink">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {done && !active ? (
            <Chip tone="kelp" icon={<Check />}>
              Fait
            </Chip>
          ) : null}
          {!active && !locked ? (
            <Button variant="ghost" size="sm" icon={done ? <PencilLine /> : <ChevronRight />} onClick={onOpen}>
              {done ? 'Modifier' : 'Ouvrir'}
            </Button>
          ) : null}
        </div>
      </header>
      {active ? (
        <div className="mt-3">{children}</div>
      ) : (
        <p className="mt-1 line-clamp-2 text-[0.92rem] text-ink-soft">{summary}</p>
      )}
    </section>
  );
}
