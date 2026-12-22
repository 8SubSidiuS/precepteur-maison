'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { addDaysToIsoDay, isIsoDay } from '@/engines/daily-life/day-clock';
import { COLOR_META, ThreeColorBar } from '@/ui/copie/visuals';
import { parseGrade } from '@/ui/copie/logic';
import { useCopyEntry } from '@/ui/copie/PreparedExam';
import { Button } from '@/ui/kit';
import { Section } from '../blocks';
import { CheckRow, SelectField, TextField } from '../fields';
import { formatPoints, isoDayLabel } from '../format';
import { EXAM_SUBJECTS, type ExamSubject } from '../labels';
import { useToday } from '../useToday';
import { buildCustomCopy, round2 } from './buildCopy';

/** Une copie corrigée date de l'année écoulée au plus (le formulaire n'est pas un classeur d'archives). */
const COPY_MAX_AGE_DAYS = 366;

/** Ajouter une copie corrigée : trois totaux de points, une astuce, et l’entraînement papier. */
export function AddCopyForm({ onAdded }: { onAdded: (copyId: string) => void }) {
  const entry=useCopyEntry();
  const failure=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{
    // Sur téléphone, l'apparition de l'alerte peut repousser le bouton sous l'écran.
    if (entry.failed) failure.current?.scrollIntoView?.({block:'center'});
  },[entry.failed]);
  const [subject, setSubject] = useState<ExamSubject>('Mathématiques');
  const [title, setTitle] = useState('');
  const [green, setGreen] = useState('');
  const [orange, setOrange] = useState('');
  const [blue, setBlue] = useState('');
  const [tip, setTip] = useState('');
  const [reviewPoints, setReviewPoints] = useState(0);
  const [paper, setPaper] = useState(false);
  // La date de la copie : aujourd'hui tant que le parent n'en a pas choisi une autre (la copie est souvent rendue le jour même ou la veille).
  const { todayIso, refresh: refreshToday } = useToday();
  const [copyDate, setCopyDate] = useState('');
  const [dateChosen, setDateChosen] = useState(false);
  useEffect(() => {
    if (todayIso && !dateChosen) setCopyDate(todayIso);
  }, [todayIso, dateChosen]);

  const toNum = (raw: string) => (raw.trim() === '' ? 0 : parseGrade(raw) ?? NaN);
  const g = toNum(green);
  const o = toNum(orange);
  const b = toNum(blue);
  const invalid = [g, o, b].some((n) => !Number.isFinite(n) || n < 0 || n > 20);
  const total = useMemo(() => round2((Number.isFinite(g) ? g : 0) + (Number.isFinite(o) ? o : 0) + (Number.isFinite(b) ? b : 0)), [g, o, b]);
  const overflow = total > 20;
  const hasGrade = green.trim() !== '';
  const unassigned = !overflow && !invalid && hasGrade ? round2(20 - total) : 0;
  const review = unassigned > 0 && reviewPoints === unassigned;
  const oldest = todayIso ? addDaysToIsoDay(todayIso, -COPY_MAX_AGE_DAYS) : undefined;
  const dateProblem =
    !todayIso || copyDate === ''
      ? null
      : !isIsoDay(copyDate)
        ? 'Date incomplète : saisissez le jour, le mois et l’année en 4 chiffres.'
        : copyDate > todayIso
          ? 'Une copie corrigée ne peut pas être datée d’un jour à venir.'
          : oldest && copyDate < oldest
            ? 'Choisissez une date des douze derniers mois.'
            : null;
  const dateOk = Boolean(todayIso) && isIsoDay(copyDate) && dateProblem === null;
  const canSubmit = title.trim().length > 0 && hasGrade && !overflow && !invalid && dateOk;
  // Un bouton inactif dit pourquoi (et le lien est fait pour un lecteur d'écran) : sans cela, « Analyser cette copie » restait grisé sans raison.
  const missing = [
    title.trim().length === 0 ? 'l’intitulé du contrôle' : null,
    !hasGrade && !invalid && !overflow ? 'la note sur 20' : null,
    !dateOk && dateProblem === null ? 'la date de la copie' : null,
  ].filter((part): part is string => part !== null);
  const blocker = canSubmit
    ? null
    : invalid || overflow
      ? 'Corrigez les totaux de points avant d’analyser cette copie.'
      : dateProblem
        ? 'Corrigez la date de la copie avant de l’analyser.'
        : missing.length > 0
          ? `Pour analyser cette copie, il manque ${missing.join(' et ')}.`
          : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    // Le jour a changé depuis la dernière lecture (formulaire resté ouvert après minuit) : on relit, et la date est jugée à nouveau.
    if (refreshToday() !== todayIso) return;
    const copy = buildCustomCopy({ subject, title, green: g, orange: o, blue: b, review, tip, hadPaperPractice: paper, date: copyDate });
    if (!entry.save(copy)) return;
    // La lecture de la copie s'affiche tout en haut de la page, loin de ce formulaire : la page lui donne le focus (elle y défile)
    // et son titre est annoncé, sinon rien ne semblait se passer.
    onAdded(copy.id);
    setTitle('');
    setGreen('');
    setOrange('');
    setBlue('');
    setTip('');
    setReviewPoints(0);
    setPaper(false);
    // La copie suivante repart d'aujourd'hui.
    setDateChosen(false);
    if (todayIso) setCopyDate(todayIso);
  };

  const pointsField = (color: keyof typeof COLOR_META, label: string, hint: string, value: string, set: (v: string) => void) => (
    <TextField
      label={<><span className="copy-symbol" aria-hidden="true" style={{ backgroundColor: COLOR_META[color].soft }}>{COLOR_META[color].icon}</span>{label}</>}
      hint={hint}
      inputMode="decimal"
      placeholder="0"
      value={value}
      onChange={(e) => { setReviewPoints(0); set(e.target.value); }}
      maxLength={5}
    />
  );

  return (
    <Section
      id="ajouter-copie"
      title="Ajouter une copie corrigée"
      lead="Indiquez la note sur 20. Si elle est sur 10, multipliez-la par 2. Une copie sans note ne peut pas être ajoutée ici. Si vous savez pourquoi des points ont été perdus, répartissez-les dans les cases. Sinon, laissez-les de côté : vous pourrez cocher « Notion à revoir »."
    >
      <form onSubmit={submit} className="space-y-4">
        {entry.picker(item=>{
          setDateChosen(!!item);
          setCopyDate(item?.day ?? todayIso ?? '');
          setTitle(item?.title ?? '');
          if(item) setSubject(item.subject);
        })}
        <div className="copy-subject grid grid-cols-1 gap-4">
          <SelectField label="Matière" value={subject} onChange={(e) => {entry.select('');setSubject(e.target.value as ExamSubject);}}>
            {EXAM_SUBJECTS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Intitulé du contrôle"
            placeholder="Ex. Contrôle n° 2 : périmètres et conversions"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
          />
          <TextField
            label="Date de la copie"
            type="date"
            value={copyDate}
            min={oldest}
            max={todayIso ?? undefined}
            onChange={(e) => {
              setDateChosen(true);
              setCopyDate(e.target.value);
            }}
            hint={isIsoDay(copyDate) && dateProblem === null ? `${isoDayLabel(copyDate)}.` : ' '}
            error={dateProblem ?? undefined}
          />
        </div>
        <div className="copy-points grid grid-cols-1 gap-4 sm:grid-cols-3">
          {pointsField('vert', 'Points acquis (note sur 20)', 'Note exacte, même si elle est de zéro.', green, setGreen)}
          {pointsField('orange', 'Points perdus par piège de consigne', 'Deux demandes dans une consigne, unité oubliée, erreur de recopie…', orange, setOrange)}
          {pointsField('bleu', 'Points non traités (manque de temps)', 'Fin de copie laissée blanche.', blue, setBlue)}
        </div>

        <div className="copy-distribution">
          {hasGrade && !invalid && !overflow && (
            <ThreeColorBar parts={[
              { id: 'vert', points: g },
              { id: 'orange', points: o },
              { id: 'bleu', points: b },
            ]} unplaced={unassigned} />
          )}
        </div>
        <p
          role="status"
          aria-live="polite"
          className={overflow || invalid ? 'text-[0.88rem] font-medium text-hint' : 'text-[0.88rem] text-ink-soft'}
        >
          {invalid
            ? 'Saisissez un nombre de 0 à 20, avec deux chiffres au plus après la virgule.'
            : overflow
              ? `Le total fait ${formatPoints(total)} points : il ne peut pas dépasser 20.`
              : `Points répartis : ${formatPoints(total)} sur 20.${
                  unassigned > 0
                    ? ` ${review ? 'Notion à revoir' : 'À comprendre ensemble'} : ${formatPoints(unassigned)} ${unassigned >= 2 ? 'points' : 'point'}.`
                    : ''
                }`}
        </p>

        {unassigned > 0 && <CheckRow checked={review} onChange={v => setReviewPoints(v ? unassigned : 0)}
          label="Notion à revoir" description="Cochez si vous savez quelle notion explique les points qui restent." />}
        <TextField
          label="Une astuce pour le prochain contrôle (facultatif)"
          hint="Une seule, concrète. Si vous laissez ce champ vide, Précepteur en propose une."
          placeholder="Ex. Surligner le mot « témoin » dans chaque consigne."
          value={tip}
          onChange={(e) => setTip(e.target.value)}
          maxLength={160}
        />

        <CheckRow
          checked={paper}
          onChange={setPaper}
          label="Un exercice a été écrit sur cahier avant le contrôle"
          description="Utile pour comparer ce qui se passe à l’écran et sur papier."
        />

        {entry.failed && <p ref={failure} role="alert" className="rounded-btn bg-cap-soft p-3 font-semibold">La copie n’a pas été enregistrée. Votre saisie est toujours là. Il n’y a peut-être plus de place sur cet appareil. Supprimez quelques fichiers, puis réessayez ici.</p>}
        <Button type="submit" variant="secondary" disabled={!canSubmit} aria-describedby={blocker ? 'copie-bouton-inactif' : undefined}>
          {entry.failed ? 'Réessayer d’enregistrer la copie' : 'Analyser cette copie'}
        </Button>
        {blocker ? (
          <p id="copie-bouton-inactif" className="text-[0.85rem] text-ink-soft">
            {blocker}
          </p>
        ) : null}
      </form>
    </Section>
  );
}
