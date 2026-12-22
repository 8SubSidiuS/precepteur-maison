'use client';

import { examDays } from '@/engines/daily-life/horizon-radar';
import { announceExam } from '@/stores/examDates';
import { progressOwner } from '@/stores/commitProgress';
import { isoDayLabel } from '@/ui/parents/format';
import { useToday } from '@/ui/parents/useToday';
import { ExamDateField, useExamChoice } from './ExamDate';
import { useEffect, useId, useState } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { Discipline } from '@/engines/daily-life/exam-subject';
import { ExamDiscipline, needsName } from './ExamDiscipline';
import type { UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { Button, Sheet, SUBJECTS } from '@/ui/kit';
import { examSubjectFromBridge, untitledExamTitle } from './subjects';
import { SubjectPicker } from './SubjectPicker';
import { VoiceButton } from './VoiceButton';

export function ExamSheet({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (exam: UpcomingExamHorizonItem) => void;
}) {
  const exams = usePrecepteurStore(s=>s.horizonExams);
  const {todayIso,refresh} = useToday();
  const [owner,setOwner] = useState(progressOwner);
  const [failed,setFailed] = useState(false);
  const byAge = useByAge();
  const topicId = useId();
  const [subject, setSubject] = useState<SubjectBridgeColor | null>(null);
  const [discipline, setDiscipline] = useState<Discipline>({});
  const [topic, setTopic] = useState('');
  const [chosen,setChosen] = useState<string>();
  const date = chosen ?? '';
  const days = examDays(todayIso,date);
  const identity = subject ? {...discipline,subject:examSubjectFromBridge(subject),
    topicTitleFr:topic.trim() || untitledExamTitle(subject, SUBJECTS[subject].short)} : undefined;
  const match = useExamChoice(exams,identity,setChosen);
  const {previous,needsChoice} = match;
  const unchanged = date===previous?.examDateIso;
  const focusDate = () => {
    const group = document.getElementById(topicId + '-date');
    const field = group?.querySelector<HTMLInputElement>(needsChoice ? 'input[type=radio]' : 'input[type=date]');
    if (!field) return;
    field.focus({ preventScroll: true });
    group?.scrollIntoView?.({ block: 'start' });
  };
  // Entrée dans le champ du sujet avant d'avoir choisi la matière : un geste a toujours un effet ou un message.
  const [needSubject, setNeedSubject] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNeedSubject(false);
    setSubject(null);
    setDiscipline({});
    setTopic('');
    setChosen(undefined);
    match.reset();
    setFailed(false);
    setOwner(progressOwner());
  }, [open]);

  const submit = () => {
    if (!subject) {
      setNeedSubject(true);
      return;
    }
    if (needsChoice || unchanged || !days) { focusDate(); return; }
    if (!identity || needsName(discipline) || refresh()!==todayIso) return;
    const saved = announceExam(owner,{...identity,examDateIso:date,announcedBySource:'CHILD_ENTRY'},match.choice);
    if (!saved) { setFailed(true); return; }
    onAdded(saved.exam);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={byAge({ explorateur: 'Tu as un contrôle ?', aventurier: 'J’ai un contrôle', pilote: 'Ajouter un contrôle' })}
      footer={
        <div className="exam-actions flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-ink-soft">
            <button type="button" className="tap font-semibold text-accent-deep underline underline-offset-4"
              onClick={focusDate}>
              {needsChoice ? 'Vérifier le contrôle' : days ? 'Date · '+isoDayLabel(date) : 'Choisir la date'}
            </button>
            <p>{needsChoice ? 'La date a changé ou tu as un autre contrôle ?' : unchanged ? 'Choisis la nouvelle date.' : !days ? '' : previous ? 'Tes révisions déjà faites restent cochées.' : days === 1 ? 'Une révision aujourd’hui.' : Math.min(3, days) + ' révisions, une par jour.'}</p>
          </div>
          <Button variant="primary" size="lg" disabled={(!days && !needsChoice) || !subject || unchanged || needsName(discipline)} onClick={submit}>
            {needsChoice ? 'Choisir le contrôle' : previous ? 'Enregistrer la date' : 'Ajouter le contrôle'}
          </Button>
        </div>
      }
    >
      <form
        noValidate
        className="exam-form space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <fieldset className="min-w-0 space-y-2.5">
          <legend className="mb-2 font-semibold text-ink">
            Dans quelle matière ?
          </legend>
          <SubjectPicker
            value={subject}
            onChange={(next) => {
              setNeedSubject(false);
              setSubject(next);
              setDiscipline({});
            }}
            label="Matière du contrôle"
          />
          {subject === 'GRIS_AUTRE' && <ExamDiscipline value={discipline} onChange={setDiscipline}/>}
          <p role="status" aria-live="polite" className="text-[0.92rem] font-medium text-hint empty:m-0">
            {needSubject && !subject ? 'Choisis d’abord une matière.' : ''}
          </p>
        </fieldset>

        <div className="space-y-2">
          <label htmlFor={topicId} className="block font-semibold text-ink">
            Sujet du contrôle <span className="font-normal text-ink-soft">(facultatif)</span>
          </label>
          <div className="flex flex-wrap items-start gap-2">
            <input
              id={topicId}
              onKeyDown={e=>{if(e.key==='Enter' && subject && !e.nativeEvent.isComposing){e.preventDefault();focusDate();}}}
              type="text"
              value={topic}
              maxLength={80}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setTopic(event.target.value)}
              placeholder={byAge({ explorateur: 'Les fractions…', aventurier: 'Ex. : les fractions, Athènes…', pilote: 'Sujet' })}
              className="tap min-w-0 flex-1 basis-60 rounded-btn border-2 border-line bg-raised px-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
            />
            <VoiceButton mode="field" size="md" fallback="write" label="Dicter le sujet" onHeard={(text) => setTopic(text.slice(0, 80))} />
          </div>
        </div>

        <div id={topicId+'-date'} className="space-y-3">
          {match.options}
          {!needsChoice && <ExamDateField today={todayIso} date={date} stepper exam={previous} onChange={next=>{setChosen(next);setFailed(false);}}/>}

          {failed && <p role="alert">Ton contrôle n’est pas enregistré. Garde cette fenêtre ouverte et réessaie.</p>}
        </div>
        <button type="submit" hidden>Valider</button>
      </form>
    </Sheet>
  );
}
