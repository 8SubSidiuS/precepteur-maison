'use client';

/**
 * Opérations posées — les quatre opérations de l'école, posées comme sur le cahier :
 * - addition et soustraction alignées sur la virgule (retenues en petit au-dessus, soustraction « par compensation ») ;
 * - multiplication à la française : produits partiels décalés, addition des lignes, puis la virgule ;
 * - division en potence, guidée étape par étape (euclidienne ou décimale).
 * L'enfant écrit SON calcul d'abord, calcule lui-même case par case, et demande « Vérifier » quand il veut.
 * Valide la compétence 4.1 du Permis PC quand une opération est réussie sans voir la solution.
 */

import { History, PencilLine } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  buildOperation,
  checkColumns,
  checkDivisionStep,
  checkMultiplication,
  groupThousands,
  parseOperand,
  resultStatement,
  solveColumns,
  solveMultiplication,
  symbolText,
  type CheckSummary,
  type ColumnsCheck,
  type DivisionMode,
  type MultiplicationCheck,
  type OperationPlan,
} from '@/engines/arithmetic';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { Hint } from '@/ui/dojo/games/parts';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { GRADES, resolveGrade } from '@/ui/grade';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Celebrate, Kbd } from '@/ui/kit';
import { ActionBar } from './operations/Actions';
import { WorkshopPainting } from './WorkshopHeader';
import { CalcEntry } from './operations/CalcEntry';
import { EXAMPLES, EXAMPLES_LUDIQUE, EXAMPLES_LUDIQUE_ALL } from './operations/examples';
import { ColumnsGrid } from './operations/ColumnsGrid';
import { DivisionPotence } from './operations/DivisionPotence';
import {
  EMPTY_WORK,
  INITIAL_OPERATIONS_DRAFT,
  isOperationsDraft,
  sameCalc,
  workSize,
  type Entry,
  type OperationsDraft,
  type Posed,
  type Work,
} from './operations/draft';
import { focusGridCell, type Tone } from './operations/GridCells';
import { MultiplicationGrid } from './operations/MultiplicationGrid';
import { columnsProgress, multiplicationProgress, progressText } from './operations/progress';
import { TablesHelp } from './operations/TablesHelp';
import { useWorkHistory } from './operations/useWork';
import { TableOfN } from './tables/TableOfN';
import { CopyResultButton, SkillBanner, useToolSkill } from './shared';
import { useToolInHomework } from './place';
import { useToolDraft } from './useToolDraft';

/** `correct` : le message vient d'une vérification réussie ; il ne vaut plus dès qu'une case change. */
type Message = { tone: 'hint' | 'info' | 'good'; text: string; correct?: boolean };

/** Les textes des deux nombres tels que le plan les a lus (« 007 » devient « 7 »). */
function operandTexts(plan: OperationPlan): [string, string] {
  return plan.kind === 'division' ? [plan.dividend.text, plan.divisor.text] : [plan.a.text, plan.b.text];
}

function marksFromCheck(check: ColumnsCheck | MultiplicationCheck): Record<string, Tone> {
  const marks: Record<string, Tone> = {};
  for (const [id, status] of Object.entries(check.cellStatus)) if (status === 'ok') marks[id] = 'ok';
  for (const [id, status] of Object.entries(check.aidStatus)) {
    if (status === 'wrong') marks[id] = 'wrong';
    else if (status === 'ok') marks[id] = 'ok';
  }
  if ('decimalsStatus' in check) {
    if (check.decimalsStatus === 'ok') marks.dec = 'ok';
    if (check.commaStatus === 'ok') marks.comma = 'ok';
  }
  if (check.firstWrong) marks[check.firstWrong] = 'wrong';
  return marks;
}

function messageFromCheck(check: CheckSummary, plan: OperationPlan, solutionSeen: boolean): Message {
  if (check.correct) {
    return solutionSeen
      ? { tone: 'info', correct: true, text: 'C’est la bonne réponse, mais tu avais vu la solution. Recommence ce calcul toi-même, ou essaie-en un autre : il comptera pour ton Permis PC.' }
      : { tone: 'good', correct: true, text: `Tout est juste : ${resultStatement(plan).split('\n')[0]}.` };
  }
  if (check.firstWrong) return { tone: 'hint', text: `Pas encore. ${check.hint}` };
  return { tone: 'info', text: check.hint };
}

export function OperationsTool() {
  const skill = useToolSkill('dojo-4-1');
  const play = useUiSound();
  const apple = useAppleKeyboard();
  const { band } = useAgeUi();
  const inHomework = useToolInHomework();
  const grade = usePrecepteurStore((s) => s.gradeLevel);
  const age = useProfileStore((s) => s.age);
  const [draft, setDraft] = useToolDraft<OperationsDraft>('operations/courante', INITIAL_OPERATIONS_DRAFT, isOperationsDraft);
  const { entry, posed, work, previous } = draft;

  const [error, setError] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  const [marks, setMarks] = useState<Record<string, Tone>>({});
  const [flagged, setFlagged] = useState<string | null>(null);
  const [divHint, setDivHint] = useState('');
  const [divWrong, setDivWrong] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const section = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);

  // Le palier Ludique, avant le CE2, commence par + et − ; la multiplication et la division sont derrière « Plus d'opérations ».
  const level = resolveGrade(grade, age);
  const beforeCE2 = level !== null && GRADES.indexOf(level as (typeof GRADES)[number]) !== -1 && GRADES.indexOf(level as (typeof GRADES)[number]) < GRADES.indexOf('CE2');
  const restricted = band === 'explorateur' && beforeCE2;
  const allOps = !restricted || expanded || entry.op === '×' || entry.op === '÷' || posed?.op === '×' || posed?.op === '÷';

  const posedKey = posed ? `${posed.a}|${posed.op}|${posed.b}|${posed.mode}|${posed.decimals}|${posed.method}` : '';
  const built = useMemo(
    () => (posed ? buildOperation({ a: posed.a, op: posed.op, b: posed.b, mode: posed.mode, decimals: posed.decimals, method: posed.method }) : null),
    [posed]
  );
  const plan: OperationPlan | null = built && built.ok ? built.plan : null;

  const write = useCallback((next: Work) => setDraft((d) => ({ ...d, work: next })), [setDraft]);
  const { commit, undo, reset, canUndo } = useWorkHistory(work, write, posedKey);

  const clearFeedback = useCallback(() => {
    setMessage(null);
    setMarks({});
    setFlagged(null);
    setDivHint('');
    setDivWrong(false);
  }, []);

  // Un autre calcul : le retour de la vérification et le panneau de table de l'ancien ne le concernent plus.
  useEffect(() => {
    clearFeedback();
    setTableOpen(false);
  }, [posedKey, clearFeedback]);

  // La compétence se valide quand l'opération est réussie sans avoir vu la solution.
  const solvedFresh = work.solved && !work.usedSolution;
  const { complete: completeSkill } = skill;
  useEffect(() => {
    if (solvedFresh) completeSkill();
  }, [solvedFresh, completeSkill]);
  const wasSolved = useRef(work.solved);
  useEffect(() => {
    if (work.solved && !wasSolved.current) play('success');
    wasSolved.current = work.solved;
  }, [work.solved, play]);

  // La case que la grille surligne (la prochaine à remplir) : c'est là que vont les chiffres tapés ensuite.
  const focusCurrent = useCallback(() => {
    focusGridCell(section.current?.querySelector<HTMLElement>('[data-current="true"], [data-autofocus="true"]'));
  }, []);

  // Après avoir posé une opération, le curseur est déjà sur la première case à remplir.
  useEffect(() => {
    if (editing) {
      top.current?.querySelector('input')?.focus();
    } else if (posedKey) {
      focusCurrent();
      // Un calcul déjà rempli n’a plus de case active. En quittant l’éditeur, retrouver son titre au clavier.
      const current = section.current;
      if (current && !current.contains(document.activeElement)) current.querySelector('h2')?.focus();
    }
  }, [posedKey, editing, focusCurrent]);

  // Après « Recommencer » : la grille est vidée, le focus va sur sa première case (une fois la grille redessinée).
  const refocusAfterRender = useRef(false);
  useEffect(() => {
    if (!refocusAfterRender.current) return;
    refocusAfterRender.current = false;
    focusCurrent();
  });

  const parsedA = parseOperand(entry.a);
  const parsedB = parseOperand(entry.b);
  const integers = (!parsedA.ok || parsedA.value.scale === 0) && (!parsedB.ok || parsedB.value.scale === 0);

  const pose = useCallback(
    (source: Entry) => {
      const a = parseOperand(source.a);
      const b = parseOperand(source.b);
      const whole = a.ok && b.ok && a.value.scale === 0 && b.value.scale === 0;
      const mode: DivisionMode = whole ? source.mode : 'decimale';
      const result = buildOperation({ a: source.a, op: source.op, b: source.b, mode, decimals: source.decimals, method: source.method });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError('');
      setEditing(false);
      const [ta, tb] = operandTexts(result.plan);
      const next: Posed = { a: ta, op: source.op, b: tb, mode, decimals: source.decimals, method: source.method };
      setDraft((d) => {
        if (d.posed && sameCalc(d.posed, next)) return { ...d, entry: source };
        // Un calcul commencé n'est jamais perdu : le précédent reste à portée d'un clic.
        const archive = d.posed && workSize(d.work) > 0 ? { posed: d.posed, work: d.work } : d.previous;
        return { ...d, entry: source, posed: next, work: EMPTY_WORK, previous: archive };
      });
    },
    [setDraft]
  );

  const changeEntry = (change: Partial<Entry>) => {
    setDraft((d) => ({ ...d, entry: { ...d.entry, ...change } }));
    if (error) setError('');
  };

  const restorePrevious = () => {
    setDraft((d) =>
      d.previous
        ? {
            ...d,
            entry: { ...d.entry, a: d.previous.posed.a, op: d.previous.posed.op, b: d.previous.posed.b, mode: d.previous.posed.mode, decimals: d.previous.posed.decimals, method: d.previous.posed.method },
            posed: d.previous.posed,
            work: d.previous.work,
            previous: d.posed ? { posed: d.posed, work: d.work } : null,
          }
        : d
    );
  };

  const touch = useCallback(
    (id: string) => {
      setMarks((m) => {
        if (!(id in m)) return m;
        const next = { ...m };
        delete next[id];
        return next;
      });
      if (id === flagged) {
        setMessage(null);
        setFlagged(null);
      } else {
        // « Tout est juste » ne vaut plus dès qu'une case change : il ne doit pas rester affiché à côté d'un chiffre modifié.
        setMessage((m) => (m?.correct ? null : m));
      }
    },
    [flagged]
  );

  const verify = () => {
    if (!plan || plan.kind === 'division') return;
    const check =
      plan.kind === 'columns'
        ? checkColumns(plan, { cells: work.cells, aids: work.aids })
        : checkMultiplication(plan, { cells: work.cells, aids: work.aids, decimalsCount: work.decimalsCount, commaAt: work.commaAt });
    setMarks(marksFromCheck(check));
    setFlagged(check.firstWrong);
    setMessage(messageFromCheck(check, plan, work.usedSolution));
    if (check.correct) {
      commit((w) => (w.solved ? w : { ...w, solved: true }), false);
    } else if (check.firstWrong) {
      // Le curseur va tout seul sur la case à revoir : il n'y a plus qu'à la corriger.
      focusGridCell(section.current?.querySelector<HTMLElement>(`[data-cell="${check.firstWrong}"]`));
    }
  };

  const showSolution = () => {
    if (!plan) return;
    clearFeedback();
    if (plan.kind === 'division') {
      const step = plan.steps[work.div.length];
      if (!step) return;
      commit((w) => {
        const div = [...w.div, step.answer];
        return { ...w, div, pending: '', usedSolution: true, solved: div.length === plan.steps.length };
      });
      return;
    }
    if (plan.kind === 'columns') {
      const solution = solveColumns(plan);
      commit((w) => ({ ...w, cells: solution.cells, aids: solution.aids, usedSolution: true, solved: false }));
    } else {
      const solution = solveMultiplication(plan);
      commit((w) => ({
        ...w,
        cells: solution.cells,
        aids: solution.aids,
        decimalsCount: solution.decimalsCount,
        commaAt: solution.commaAt,
        usedSolution: true,
        solved: false,
      }));
    }
    setMessage({ tone: 'info', text: 'Voilà la solution. Quand tu veux, « Recommencer » efface tout pour que tu refasses le calcul toi-même.' });
  };

  const restart = () => {
    clearFeedback();
    refocusAfterRender.current = true;
    reset(EMPTY_WORK);
  };

  const onUndo = () => {
    clearFeedback();
    undo();
  };

  const anotherCalc = () => {
    setDraft((d) => ({ ...d, entry: { ...d.entry, a: '', b: '' } }));
    setError('');
    setEditing(true);
  };

  const onKeyDownSection = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      onUndo();
    }
  };

  // Division : une question à la fois, chaque réponse se range dans la potence.
  const divStep = plan?.kind === 'division' ? plan.steps[work.div.length] : undefined;
  const divLength = divStep ? (divStep.kind === 'times' ? 1 : divStep.answer.length) : 0;

  const acceptDivision = () => {
    if (!plan || plan.kind !== 'division' || !divStep) return;
    play('step');
    setDivHint('');
    setDivWrong(false);
    commit((w) => {
      const div = [...w.div, divStep.answer];
      return { ...w, div, pending: '', solved: div.length === plan.steps.length ? true : w.solved };
    });
  };

  const onDivisionDigits = (digits: string[]) => {
    if (!plan || plan.kind !== 'division' || !divStep || divStep.kind === 'bring' || divStep.kind === 'comma') return;
    // Les chiffres s'écrivent de droite à gauche ; un nouvel essai après une erreur repart de la première case.
    const typed = ((work.pending.length >= divLength ? '' : work.pending) + digits.join('')).slice(0, divLength);
    if (typed.length < divLength) {
      setDivWrong(false);
      setDivHint('');
      commit((w) => ({ ...w, pending: typed }), false);
      return;
    }
    const given = typed.split('').reverse().join('');
    // Un nombre tapé d'un trait dans l'ordre de lecture (« 220696 ») s'est rangé à l'envers dans les cases : c'est
    // pourtant le bon nombre, on l'accepte et il s'écrit à l'endroit dans la potence.
    const readingOrder = typed.length > 1 && typed === divStep.answer;
    const result = readingOrder ? { ok: true, hint: '' } : checkDivisionStep(plan, work.div.length, given);
    if (result.ok) {
      acceptDivision();
    } else {
      setDivWrong(true);
      setDivHint(result.hint);
      commit((w) => ({ ...w, pending: typed }), false);
    }
  };

  const onDivisionBackspace = () => {
    setDivWrong(false);
    setDivHint('');
    commit((w) => ({ ...w, pending: w.pending.slice(0, -1) }), false);
  };

  const heading = plan
    ? plan.kind === 'division'
      ? `${groupThousands(plan.dividend.text)} ÷ ${groupThousands(plan.divisor.text)}`
      : `${groupThousands(plan.a.text)} ${symbolText(plan.kind === 'columns' ? plan.op : '×')} ${groupThousands(plan.b.text)}`
    : '';

  const progress = plan
    ? plan.kind === 'columns'
      ? columnsProgress(plan, work)
      : plan.kind === 'multiplication'
        ? multiplicationProgress(plan, work)
        : null
    : null;

  const divisorNumber = plan?.kind === 'division' ? Number(plan.divisorValue) : 0;
  const tableAid =
    plan?.kind === 'division'
      ? {
          label: divisorNumber > 12 ? `Montrer les multiples de ${groupThousands(plan.divisorValue)}` : `Montrer la table de ${divisorNumber}`,
          open: tableOpen,
          onToggle: () => setTableOpen((o) => !o),
        }
      : plan?.kind === 'multiplication'
        ? { label: 'Montrer les tables', open: tableOpen, onToggle: () => setTableOpen((o) => !o) }
        : undefined;

  const examples = restricted && !allOps ? EXAMPLES_LUDIQUE : restricted ? EXAMPLES_LUDIQUE_ALL : EXAMPLES;
  const divisionDone = plan?.kind === 'division' && work.div.length === plan.steps.length;
  const finished = work.solved || divisionDone;
  const successLine = plan && finished ? resultStatement(plan) : '';

  return (
    <div className="space-y-5" data-tool-practice="">
      {!plan || editing ? (
        <>
          <div ref={top} className="calcul-depart">
            <CalcEntry
              entry={entry}
              onChange={changeEntry}
              onPose={() => pose(entry)}
              allOps={allOps}
              integers={integers}
              onMoreOps={() => setExpanded(true)}
              examples={examples}
              onExample={(example) => pose({ ...entry, a: example.a, op: example.op, b: example.b })}
              compactMethods={band === 'explorateur'}
            />
            <WorkshopPainting tool="operations" thumbnail />
          </div>
          {error ? <Hint tone="hint">{error}</Hint> : null}
          {plan ? (
            <Button variant="ghost" onClick={() => { setError(''); setEditing(false); }}>
              Reprendre {heading}
            </Button>
          ) : null}
        </>
      ) : null}

      {plan && !editing ? (
        <section ref={section} onKeyDown={onKeyDownSection} className="space-y-4" aria-label="Ton opération">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 tabIndex={-1} className="font-display text-[1.6rem] tabular-nums text-ink">{heading}</h2>
              {progress ? (
                <p className="text-ink-soft" aria-live="polite">
                  {progress.full && work.solved ? null : progressText(progress)}
                </p>
              ) : null}
            </div>
            <Button variant="secondary" size="sm" icon={<PencilLine />} onClick={() => setEditing(true)}>
              Modifier le calcul
            </Button>
            {previous ? (
              <Button variant="ghost" size="sm" icon={<History />} onClick={restorePrevious}>
                Retrouver {groupThousands(previous.posed.a)} {symbolText(previous.posed.op)} {groupThousands(previous.posed.b)}
              </Button>
            ) : null}
          </div>

          {tableOpen && plan.kind === 'division' ? (
            <Card tone="plain" className="p-3">
              <TableOfN n={divisorNumber} />
            </Card>
          ) : null}
          {tableOpen && plan.kind === 'multiplication' ? <TablesHelp /> : null}

          {plan.kind === 'columns' ? (
            <ColumnsGrid plan={plan} work={work} commit={commit} marks={marks} onTouch={touch} onSubmit={verify} />
          ) : plan.kind === 'multiplication' ? (
            <MultiplicationGrid plan={plan} work={work} commit={commit} marks={marks} onTouch={touch} onSubmit={verify} />
          ) : (
            <DivisionPotence
              plan={plan}
              doneCount={work.div.length}
              pending={work.pending}
              hint={divHint}
              wrong={divWrong}
              verify={work.verify}
              onDigits={onDivisionDigits}
              onBackspace={onDivisionBackspace}
              onAction={acceptDivision}
              // Ce qu'elle tape ici est un geste comme un chiffre dans une case : « Annuler » et Ctrl + Z le défont
              // (sinon, ils reculaient d'une étape de la division pendant qu'elle corrigeait sa vérification).
              onVerify={(value) => commit((w) => ({ ...w, verify: value }))}
            />
          )}

          {message ? <Hint tone={message.tone}>{message.text}</Hint> : null}
          {work.solved && plan.kind !== 'division' && !message ? (
            <Hint tone={work.usedSolution ? 'info' : 'good'}>
              {work.usedSolution ? 'C’est la solution.' : 'Tout est juste :'} {successLine.split('\n')[0]}.
            </Hint>
          ) : null}

          {finished ? (
            <div className="flex flex-wrap items-center gap-3">
              <CopyResultButton text={successLine} label="Copier pour mon cahier" />
              <Button variant="soft" icon={<PencilLine />} onClick={anotherCalc}>
                Un autre calcul
              </Button>
            </div>
          ) : null}

          {/* Un autre calcul, une barre neuve : une question restée ouverte (« voir la solution ? ») ne la suit pas. */}
          <ActionBar
            key={posedKey}
            onVerify={plan.kind === 'division' ? undefined : verify}
            canUndo={canUndo}
            onUndo={onUndo}
            solutionLabel={plan.kind === 'division' ? 'Voir la réponse de cette étape' : 'Voir la solution'}
            solutionAsk={plan.kind === 'division' ? 'Essaie d’abord la case surlignée.' : 'Essaie d’abord la colonne surlignée.'}
            onSolution={showSolution}
            hasSolution={!inHomework && !(plan.kind === 'division' && divisionDone)}
            onReset={restart}
            onDeclined={focusCurrent}
            confirmReset={workSize(work) >= 6}
            table={tableAid}
          />

          {plan.kind === 'division' && !divisionDone && (
            <p>Tape d’abord le chiffre des unités : les chiffres se rangent de droite à gauche. Tu peux aussi taper tout le nombre d’un coup.</p>
          )}
          <details className="child-options">
            <summary>Comment utiliser le clavier ?</summary>
            <ul className="space-y-2 text-ink-soft">
              {plan.kind === 'division' ? (
                <li><Kbd>Retour arrière</Kbd> efface un chiffre.</li>
              ) : <>
                <li><Kbd>↑</Kbd> va dans les petites cases au-dessus.</li>
                <li><Kbd>←</Kbd> et <Kbd>→</Kbd> changent de colonne.</li>
                <li><Kbd>{apple ? '⌘' : 'Ctrl'}</Kbd> + <Kbd>Z</Kbd> annule.</li>
              </>}
              <li>Les touches du haut écrivent les chiffres sans Maj.</li>
            </ul>
          </details>
        </section>
      ) : null}

      <SkillBanner skillId="dojo-4-1" earned={skill.earned} />
      <Celebrate show={skill.celebrating} message="Défi réussi" onDone={skill.stop} />
    </div>
  );
}
