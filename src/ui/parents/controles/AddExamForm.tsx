'use client';

import { useFamilyStore } from '@/stores/useFamilyStore';
import { ExamProposal, type Proposal } from './ExamProposal';
import { announceExam } from '@/stores/examDates';
import { progressOwner } from '@/stores/commitProgress';
import { RevisionPreview, useExamChoice } from '@/ui/lecons/ExamDate';
import { examTopicInfo, type Discipline } from '@/engines/daily-life/exam-subject';
import { ExamDiscipline, needsName } from '@/ui/lecons/ExamDiscipline';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { addDaysToIsoDay, daysBetweenIsoDays, isIsoDay } from '@/engines/daily-life/day-clock';
import { HORIZON_MAX_DAYS, revisionPlan } from '@/engines/daily-life/horizon-radar';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button } from '@/ui/kit';
import { focusFirstField } from '@/ui/lib/focusSafety';
import { LiveNote, Section, useLiveMessage } from '../blocks';
import { SelectField, TextField } from '../fields';
import { daysLabel, isoDayLabel } from '../format';
import { EXAM_SUBJECTS, type ExamSubject } from '../labels';
import { examHeadingId } from './escale';
import { useToday } from '../useToday';

const DEFAULT_DAYS = 5;

/** Annoncer un contrôle à sa vraie date : le Précepteur le découpe en trois escales dans les jours précédents. */
export function AddExamForm() {
  const profile = useFamilyStore(s => s.activeProfileId);
  return <ExamFields key={profile} />;
}

function ExamFields() {
  const [link, setLink] = useState<URLSearchParams>();
  const [fromProposal, setFromProposal] = useState<Proposal>();
  useEffect(() => {
    const read = () => {
      const params = new URLSearchParams(window.location.search);
      setLink(params.has('controle') && params.has('fiche') ? params : undefined);
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);
  const owner = progressOwner();
  const exams = usePrecepteurStore(s=>s.horizonExams);
  const [failed,setFailed] = useState(false);
  const [subject, setSubject] = useState<ExamSubject>('Mathématiques');
  const [discipline, setDiscipline] = useState<Discipline>({});
  const [topic, setTopic] = useState('');
  // La date du jour n'est connue qu'au navigateur (pas de date figée au rendu serveur) et reste à jour : un formulaire laissé ouvert d'un soir
  // à l'autre validait ses dates par rapport à la veille.
  const { todayIso, refresh: refreshToday } = useToday();
  const [examDate, setExamDate] = useState('');
  // Tant que le parent n'a pas choisi de date, la date proposée (dans 5 jours) suit le jour.
  const [dateChosen, setDateChosen] = useState(false);
  const added = useLiveMessage();
  const [addedId, setAddedId] = useState<string | null>(null);
  const addedExam = usePrecepteurStore(s => addedId === null ? undefined : s.horizonExams.find(exam => exam?.examId === addedId));

  useEffect(() => {
    if (todayIso && !dateChosen) setExamDate(addDaysToIsoDay(todayIso, DEFAULT_DAYS));
  }, [todayIso, dateChosen]);

  function choose(proposal?: Proposal) {
    setLink(undefined);
    setFromProposal(proposal);
    if (!proposal) return;
    setSubject(proposal.subject);
    setDiscipline(proposal.discipline);
    setTopic(proposal.topic);
    setDateChosen(true);
    setExamDate(proposal.date);
    match.reset();
  }

  const linked = fromProposal && fromProposal.subject === subject && fromProposal.topic === topic.trim() &&
    fromProposal.discipline.lessonSubject === discipline.lessonSubject && fromProposal.discipline.subjectLabel === discipline.subjectLabel;
  const identity = {subject, ...discipline, topicTitleFr:topic.trim(),
    ...(linked && {revisionLesson:fromProposal.revisionLesson})};
  const match = useExamChoice(exams, identity, date => {
    // When rescheduling from a link, keep the proposed new day visible.
    if (!fromProposal) { setDateChosen(true); setExamDate(date); }
  });
  const {previous} = match;
  const minDate = todayIso ? addDaysToIsoDay(todayIso, 1) : undefined;
  const maxDate = todayIso ? addDaysToIsoDay(todayIso, HORIZON_MAX_DAYS) : undefined;
  const days = todayIso && isIsoDay(examDate) ? daysBetweenIsoDays(todayIso, examDate) : null;
  const dateInRange = days !== null && days >= 1 && days <= HORIZON_MAX_DAYS;
  const canSubmit = !match.needsChoice && previous?.examDateIso!==examDate && topic.trim().length > 0 && dateInRange && !needsName(discipline);
  // Ce qui empêche « Ajouter ce contrôle » doit être dit (et annoncé) : sans lui, le bouton restait inactif sans raison, et une année saisie à
  // 2 chiffres (« 05/11/26 ») ne donnait aucun message.
  const dateProblem =
    !todayIso || examDate === ''
      ? null
      : days === null
        ? 'Date incomplète : saisissez le jour, le mois et l’année en 4 chiffres.'
        : dateInRange
          ? null
          : `Choisissez une date à partir de demain, et d’ici ${HORIZON_MAX_DAYS} jours au plus.`;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    // Le jour a changé depuis la dernière lecture (minuit passé, formulaire resté ouvert) : on relit, et la date est jugée à nouveau
    // (le message dit alors ce qui ne va plus) au lieu d'être enregistrée sur la foi de la veille.
    if (refreshToday() !== todayIso) return;
    const saved = announceExam(owner,{...identity,examDateIso:examDate,announcedBySource:'PARENT_ENTRY'},match.choice);
    setFailed(!saved);
    if (!saved) return;
    const {exam,replaced} = saved;
    const count = revisionPlan(exam).microStopovers.length;
    added.say(
      replaced
        ? `Contrôle mis à jour : ${examTopicInfo(exam).subject}, ${isoDayLabel(exam.examDateIso)} (${daysLabel(exam.daysUntilExam)}). Les étapes cochées et la question choisie sont conservées.`
        : `Contrôle ajouté : ${examTopicInfo(exam).subject}, ${isoDayLabel(exam.examDateIso)} (${daysLabel(exam.daysUntilExam)}). ${count === 1 ? 'Une révision facultative de 5 minutes ce soir' : count + ' étapes prévues, une par jour'}.`
    );
    setAddedId(exam.examId);
    setFromProposal(undefined);
    setTopic('');
    match.reset();
    setDateChosen(false);
    // Le formulaire s'est vidé : « Ajouter ce contrôle » devient inactif, le focus va au premier champ (pour en annoncer un autre).
    focusFirstField(event.currentTarget);
  };

  return (
    <Section
      id="annoncer"
      title="Annoncer un contrôle"
      lead="Précepteur prévoit une courte révision par jour. 3 jours avant : lire la carte à retenir (l’essentiel de la leçon). 2 jours avant : réviser à voix haute. La veille : un Défi Flash de 5 minutes. Si le contrôle est plus proche, il y a moins d’étapes."
    >
      {/* Les colonnes suivent la largeur du bloc (conteneur, en rem : elle suit la taille du texte), pas celle de la fenêtre : sur une
          tablette de 1 024 px, texte à 125 % et style 6-8 ans, la barre latérale prend 446 px et trois colonnes de 493 px sortaient
          d'un formulaire de 405 px. */}
      {link ? <ExamProposal query={link} today={todayIso} onChoose={choose} /> :
      <div className="@container">
        <form onKeyDown={event=>{
          if(event.key==='Enter' && event.target instanceof HTMLInputElement && event.target.type==='text' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.querySelector<HTMLInputElement>(match.needsChoice?'input[type=radio]':'input[type=date]')?.focus();
          }
        }} onSubmit={submit} className="grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-[1fr_2fr_auto] @min-[36rem]:items-start">
          <div className="min-w-0 space-y-2"><SelectField label="Matière" value={subject} onChange={(e) => { setSubject(e.target.value as ExamSubject); setDiscipline({}); }}>
            {EXAM_SUBJECTS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </SelectField>
          {subject === 'Autre matière' && <ExamDiscipline value={discipline} onChange={setDiscipline}/>}</div>
          <TextField
            label="Sujet du contrôle"
            placeholder="Ex. Les besoins nutritifs des cellules"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={90}
          />
          {match.options && <div className="@min-[36rem]:col-span-3">{match.options}</div>}
          <TextField
            label="Date du contrôle"
            type="date"
            value={examDate}
            min={minDate}
            max={maxDate}
            onChange={(e) => {
              setDateChosen(true);
              setExamDate(e.target.value);
            }}
            hint={days !== null && dateInRange ? `${isoDayLabel(examDate)}, ${daysLabel(days)}.` : ' '}
            error={dateProblem ?? undefined}
          />
          <div className="@min-[36rem]:col-span-3 space-y-3">
            {previous && previous.examDateIso===examDate && <p>Choisissez la nouvelle date du contrôle.</p>}
            {!match.needsChoice && dateInRange && <RevisionPreview today={todayIso} date={examDate} exam={previous}/>}
            {failed && <p role="alert">Ce contrôle n’a pas été enregistré. Il n’y a peut-être plus de place sur cet appareil. Supprimez quelques fichiers, puis réessayez.</p>}
            <Button type="submit" variant="secondary" icon={<Plus />} disabled={!canSubmit}>
              {previous ? 'Enregistrer la date' : 'Ajouter ce contrôle'}
            </Button>
          </div>
        </form>
      </div>}
      <LiveNote message={added.message} />
      {addedExam && <a href={`#${encodeURIComponent(examHeadingId(addedExam.examId))}`}
        className="tap inline-flex max-w-full items-center break-words text-sm font-semibold text-accent underline underline-offset-4">
        <span className="min-w-0 break-words">Voir les étapes de {addedExam.topicTitleFr}</span>
      </a>}
    </Section>
  );
}
