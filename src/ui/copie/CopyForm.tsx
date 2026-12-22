'use client';

/**
 * Ajouter une copie en deux petits pas guidés :
 *  1) la matière, un titre facultatif, la note. 2) Enregistrer ou préciser ce qui a gêné.
 * La répartition est facultative. Les points non attribués ne disent rien sur la compréhension.
 */

import { Minus, Plus } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { useCopyEntry } from './PreparedExam';
import { bridgeFromExamSubject } from '@/ui/lecons/subjects';
import { useByAge } from '@/ui/age';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { Button, Sheet, Toggle } from '@/ui/kit';
import { SubjectPicker } from '@/ui/lecons/SubjectPicker';
import { buildCopy, clampPoints, formatPoints, MAX_POINTS, parseGrade, POINT_STEP, pointsWord, splitPoints } from './logic';
import { COLOR_META, type ColorId } from './visuals';

function PointsStepper({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Un demi-point de moins pour : ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(clampPoints(value - POINT_STEP, 0, max))}
        className="tap flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-raised text-ink hover:border-ink-faint disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="size-5" />
      </button>
      <p aria-live="polite" className="min-w-[4rem] text-center font-display text-[1.35rem] text-ink">
        {formatPoints(value)} <span className="text-[1rem] text-ink-soft">{value >= 2 ? 'pts' : 'pt'}</span>
      </p>
      <button
        type="button"
        aria-label={`Un demi-point de plus pour : ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clampPoints(value + POINT_STEP, 0, max))}
        className="tap flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-raised text-ink hover:border-ink-faint disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="size-5" />
      </button>
    </div>
  );
}

function QuestionCard({
  id,
  question,
  help,
  children,
}: {
  id: ColorId;
  question: string;
  help: string;
  children: ReactNode;
}) {
  const meta = COLOR_META[id];
  return (
    <div
      role="group"
      className="space-y-3 rounded-card border-2 bg-surface p-4"
      style={{ borderColor: meta.color }}
      aria-label={`${meta.label} : ${question}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl text-ink [&>svg]:size-5"
          style={{ background: meta.soft }}
        >
          {meta.icon}
        </span>
        <div className="min-w-0">
          <p className="font-semibold leading-snug text-ink">{question}</p>
          <p className="text-[0.88rem] leading-snug text-ink-soft">{help}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

/**
 * Le cadre d'un pas du formulaire. Il prend le focus à son arrivée (le bouton « Continuer » qui l'avait vient de
 * disparaître) ; Entrée sur le cadre lui-même valide le pas.
 */
function StepFrame({ onEnter, children }: { onEnter: () => void; children: ReactNode }) {
  const ref = useFocusOnMount<HTMLDivElement>();
  // Selon la taille de l’écran, la feuille entière ou son contenu a défilé jusqu’au bouton Continuer.
  useEffect(() => {
    const sheet = ref.current?.closest('.sheet-panel');
    sheet?.querySelectorAll<HTMLElement>('.sheet-frame, .sheet-content').forEach(part => { part.scrollTop = 0; });
  }, [ref]);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="outline-none"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.repeat && event.target === event.currentTarget) {
          event.preventDefault();
          onEnter();
        }
      }}
    >
      {children}
    </div>
  );
}

export function CopyForm({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (copyId: string) => void;
}) {
  const entry=useCopyEntry();
  const byAge = useByAge();
  const titleId = useId();
  const gradeId = useId();
  const [step, setStep] = useState<1 | 2>(1);
  const [subject, setSubject] = useState<SubjectBridgeColor | null>(null);
  const [title, setTitle] = useState('');
  const [gradeText, setGradeText] = useState('');
  const [blue, setBlue] = useState(0);
  const [orangeOverride, setOrangeOverride] = useState(0);
  const [reviewPoints, setReviewPoints] = useState(0);
  const [paperPractice, setPaperPractice] = useState(false);
  // Ce que dit la feuille quand Entrée ne peut pas encore avancer : un geste a toujours un effet ou un message.
  const [hint, setHint] = useState('');

  useEffect(() => {
    if (!open) return;
    setHint('');
    entry.select('');
    entry.setFailed(false);
    setStep(1);
    setSubject(null);
    setTitle('');
    setGradeText('');
    setBlue(0);
    setOrangeOverride(0);
    setReviewPoints(0);
    setPaperPractice(false);
  }, [open]);

  const grade = parseGrade(gradeText);
  const lost = grade === null ? 0 : clampPoints(MAX_POINTS - grade);
  const safeBlue = clampPoints(blue, 0, lost);
  const maxOrange = clampPoints(lost - safeBlue);
  const orange = clampPoints(orangeOverride, 0, maxOrange);
  const split = splitPoints(grade ?? 0, safeBlue, orange);
  const review = split.unplaced > 0 && reviewPoints === split.unplaced;
  const canContinue = Boolean(subject) && grade !== null;

  const stepGrade = (delta: number) => {
    const current = grade ?? 10;
    setReviewPoints(0);
    setGradeText(formatPoints(clampPoints(current + delta)));
  };

  // Entrée dans un champ du pas 1 : on avance si la matière et la note sont là, sinon on dit ce qui manque.
  const advance = () => {
    if (canContinue) {
      setHint('');
      // Si la note a changé, ne pas réintroduire des points invisibles en touchant l’autre compteur.
      setBlue(safeBlue);
      setOrangeOverride(orange);
      if (!review) setReviewPoints(0);
      setStep(2);
      return;
    }
    setHint(subject ? 'Écris la note de ta copie, par exemple 9,5.' : 'Choisis d’abord la matière.');
  };
  const onEnterKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return false;
    event.preventDefault();
    if (!event.repeat) advance();
    return true;
  };

  // Clavier AZERTY : la rangée du haut écrit des chiffres sans avoir à tenir Maj.
  const onGradeKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (onEnterKey(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
    const { translatedChar, wasAutoConverted } = translateAzertyTopRowToDigit(event.key);
    if (!wasAutoConverted) return;
    event.preventDefault();
    const input = event.currentTarget;
    input.setRangeText(translatedChar, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end');
    setGradeText(input.value);
  };

  const submit = () => {
    if (!subject || grade === null) return;
    const now = new Date();
    const dateIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const copy = buildCopy(
      { subject, title, grade, blue: safeBlue, orange, paperPractice, review },
      { id: `copy-custom-${now.getTime()}`, dateIso }
    );
    if (!entry.save({...copy,examDateIso:entry.linked?.day ?? dateIso})) return;
    onAdded(copy.id);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="md"
      title={byAge({ explorateur: 'Ajoute ta copie', aventurier: 'Ajouter une copie', pilote: 'Nouvelle copie' })}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {entry.failed && <p role="alert" className="rounded-btn bg-cap-soft p-2">Ta copie n’est pas enregistrée. Garde cette fenêtre ouverte et réessaie.</p>}
          <p className="text-[0.85rem] text-ink-faint">Étape {step} sur 2</p>
          <div className="flex flex-wrap items-center gap-3">
            {step === 2 ? (
              <Button variant="ghost" size="md" onClick={() => setStep(1)}>
                Retour
              </Button>
            ) : (
              <Button variant="ghost" size="md" onClick={onClose}>
                Annuler
              </Button>
            )}
            {step === 1 ? (
              <Button variant="primary" size="lg" disabled={!canContinue} hint={canContinue ? 'Entrée' : undefined} onClick={advance}>
                Continuer
              </Button>
            ) : (
              <Button variant="primary" size="lg" hint="Entrée" onClick={submit}>
                {entry.failed ? 'Réessayer' : 'Enregistrer ma copie'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {step === 1 ? (
        <StepFrame key="pas-1" onEnter={advance}>
          <div className="space-y-6">
            {entry.picker(item=>{
              setTitle(item?.title ?? '');
              setSubject(item ? bridgeFromExamSubject(item.subject) : null);
            })}
            <fieldset className="space-y-2.5">
              <legend className="mb-2 font-semibold text-ink">C’était dans quelle matière ?</legend>
              <SubjectPicker
                value={subject}
                onChange={(next) => {
                  setHint('');
                  entry.select('');
                  setSubject(next);
                }}
                label="Matière de la copie"
              />
            </fieldset>

            <div className="space-y-2">
              <label htmlFor={gradeId} className="block font-semibold text-ink">
                Quelle note as-tu eue sur 20 ?
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Un demi-point de moins pour la note"
                  onClick={() => stepGrade(-POINT_STEP)}
                  className="tap flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-raised text-ink hover:border-ink-faint"
                >
                  <Minus className="size-5" />
                </button>
                <div className="flex items-baseline gap-2">
                  <input
                    id={gradeId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={gradeText}
                    onChange={(event) => {
                      setHint('');
                      setGradeText(event.target.value);
                      setReviewPoints(0);
                    }}
                    onKeyDown={onGradeKeyDown}
                    // Pas de texte d'exemple dans la case : une note grise (« 9,5 ») se lit comme une note déjà écrite.
                    // La case vide et le « / 20 » à côté suffisent.
                    aria-invalid={gradeText !== '' && grade === null}
                    className={cn(
                      'tap w-24 rounded-btn border-2 bg-raised px-3 text-center font-display text-[1.6rem] text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none',
                      gradeText !== '' && grade === null ? 'border-hint' : 'border-line'
                    )}
                  />
                  <span className="text-[1.1rem] text-ink-soft">/ 20</span>
                </div>
                <button
                  type="button"
                  aria-label="Un demi-point de plus pour la note"
                  onClick={() => stepGrade(POINT_STEP)}
                  className="tap flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-raised text-ink hover:border-ink-faint"
                >
                  <Plus className="size-5" />
                </button>
              </div>
              <p className="text-[0.88rem] text-ink-soft">
                {gradeText !== '' && grade === null
                  ? 'Écris une note entre 0 et 20, par exemple 9,5.'
                  : 'Tu peux écrire une note à virgule, comme 12,25.'}
              </p>
              <p className="text-[0.88rem] text-ink-soft">
                Note sur 10 ? Multiplie-la par 2 : 7 sur 10, c’est 14 sur 20. Pas de note ? Touche « Annuler » : rien n’est obligatoire.
              </p>
              <p role="status" aria-live="polite" className="empty:hidden text-[0.88rem] font-medium text-hint">
                {hint}
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor={titleId} className="block font-semibold text-ink">
                Titre du contrôle <span className="font-normal text-ink-soft">(facultatif)</span>
              </label>
              <input
                id={titleId}
                type="text"
                value={title}
                maxLength={80}
                onChange={(event) => {
                  setHint('');
                  setTitle(event.target.value);
                }}
                onKeyDown={onEnterKey}
                placeholder="Par exemple, Les fractions"
                className="tap w-full rounded-btn border-2 border-line bg-raised px-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </StepFrame>
      ) : (
        <StepFrame key="pas-2" onEnter={submit}>
          <div className="space-y-5">
            {lost === 0 ? <p>Tu as eu 20 sur 20 ! Tu peux enregistrer ta copie.</p> : (
              <>
                <div className="space-y-2">
                  <h3 className="font-display text-xl">Ta note est de {formatPoints(split.green)} sur 20.</h3>
                  <p>Tu peux déjà enregistrer ta copie. Si tu veux, ajoute ce que tu as remarqué.</p>
                </div>
                <details className="child-options">
                  <summary>Qu’est-ce qui t’a gêné ?</summary>
                  <div className="space-y-3">
                    <p>Regarde les points indiqués sur ta copie. Si tu ne sais pas, laisse le compteur à zéro.</p>
                    <QuestionCard id="bleu" question="As-tu manqué de temps ?"
                      help="Combien de points valaient les questions que tu n’as pas eu le temps de faire ?">
                      <PointsStepper label="Questions laissées de côté par manque de temps" value={safeBlue} max={clampPoints(lost - orange)}
                        onChange={v => { setReviewPoints(0); setBlue(v); }} />
                    </QuestionCard>
                    <QuestionCard id="orange" question="As-tu oublié un détail ?"
                      help="Combien de points as-tu perdus pour une unité oubliée, un mot sauté ou une erreur en recopiant ?">
                      <PointsStepper label="Détails oubliés" value={orange} max={maxOrange}
                        onChange={v => { setReviewPoints(0); setOrangeOverride(v); }} />
                    </QuestionCard>
                    <p role="status" className="text-sm text-ink-soft">
                      {split.unplaced > 0
                        ? `Il reste ${pointsWord(split.unplaced)} sans explication. Tu peux t’arrêter ici.`
                        : 'Tous les points sont comptés. Pour changer la répartition, utilise d’abord le bouton −.'}
                    </p>
                    {split.unplaced > 0 && (
                      <Toggle checked={review} onChange={v => setReviewPoints(v ? split.unplaced : 0)}
                        label="Je dois revoir ma leçon pour ces points" description="Si tu hésites, laisse ce bouton désactivé." />
                    )}
                  </div>
                </details>
                {(safeBlue > 0 || orange > 0 || review) && <ul aria-label="Ce que tu as indiqué" className="flex flex-wrap gap-2 text-sm text-ink-soft">
                  {safeBlue > 0 && <li>Manque de temps · {pointsWord(safeBlue)}</li>}
                  {orange > 0 && <li>Détails oubliés · {pointsWord(orange)}</li>}
                  {review && <li>À revoir · {pointsWord(split.unplaced)}</li>}
                </ul>}
              </>
            )}
            <Toggle
              checked={paperPractice}
              onChange={setPaperPractice}
              label="Avant le contrôle, j’ai fait des exercices sur papier"
              description="Facultatif"
            />
          </div>
        </StepFrame>
      )}
    </Sheet>
  );
}
