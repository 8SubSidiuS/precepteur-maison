'use client';

import { awaitingReview } from '@/stores/missionContinuity';
import { examSubjectFromBridge } from '@/ui/lecons/subjects';
import { useMemo, useState } from 'react';
import { ChevronDown, Sprout } from 'lucide-react';
import { frenchDayMonth } from '@/engines/daily-life/day-clock';
import { delayedSummary, skillForExam, summarizeSkills, type Skill } from '@/engines/daily-life/skills';
import { outcomeLabel } from '@/engines/daily-life/practice-history';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink } from '@/ui/kit';
import { Section } from '../blocks';
import { isReadableExam } from '../lisible';

export function useSkills() {
  const log = usePrecepteurStore(s => s.practiceLog);
  const reviews = usePrecepteurStore(s=>s.answerReviews);
  const hold = usePrecepteurStore(s=>s.ferryHoldMissions);
  return useMemo(()=>{
    const key = (v:string) => v.trim().normalize('NFC').replace(/’/g,"'").replace(/\s+/gu,' ').toLowerCase();
    const pending = hold.flatMap(m=>awaitingReview(reviews,m.missionId).flatMap(([number])=>{
      const notion = m.steps.find(s=>s.stepNumber === Number(number))?.notion;
      const subject = m.subjectBridgeColor === 'GRIS_AUTRE' ? m.subjectLabel : examSubjectFromBridge(m.subjectBridgeColor);
      return notion ? [[key(subject),key(notion)]] : [];
    }));
    return summarizeSkills(log).map(skill=>{
      const count = pending.filter(([subject,notion])=>subject === key(skill.latest.subject) && notion === key(skill.latest.notion)).length;
      return {...skill, pending:count,needsHelp:skill.needsHelp || count>0};
    }).sort((a,b)=>b.pending-a.pending);
  },[log,hold,reviews]);
}

export function PracticeBrief({ skill, exam = false }: { skill: Skill & {pending?:number}; exam?: boolean }) {
  const { notion, subject } = skill.latest;
  return <div className="space-y-2 rounded-btn bg-bg/70 p-3">
    <p className="text-sm font-semibold">{subject} · {notion}</p>
    <p className="text-sm">{exam
      ? 'Proposez une question sur cette notion. Laissez votre enfant essayer seul pendant cinq minutes, puis comparez sa réponse avec la leçon.'
      : skill.pending || skill.needsHelp
        ? 'Reprenez un exemple ensemble. Changez un détail, puis laissez votre enfant essayer et expliquer son choix.'
        : 'Demandez à votre enfant d’inventer un autre exemple et de vous expliquer comment le résoudre.'}</p>
    <ButtonLink href="/parents/devoirs" size="sm" variant="secondary">Préparer un exercice</ButtonLink>
  </div>;
}

const kindLabel = { exercise:'Devoir', lesson: 'Leçon', challenge: 'Défi', review: 'Révision' };
export function Skills({ compact = false }: { compact?: boolean }) {
  const skills = useSkills();
  const lessons = usePrecepteurStore(s => s.importedLessons);
  const catalog = usePrecepteurStore(s => s.echo20sCatalog);
  const log = usePrecepteurStore(s => s.practiceLog);
  const exams = usePrecepteurStore(s => s.horizonExams);
  const [subject, setSubject] = useState('');
  if (!skills.length) return null;
  const first = skills[0];
  const subjects = [...new Set(skills.map(s => s.latest.subject))].sort();
  const filter = subjects.includes(subject) ? subject : '';
  const delayed = compact ? null : delayedSummary(catalog, log, filter);
  if (compact) return <div className="flex flex-wrap items-center gap-3 rounded-btn bg-kelp-soft px-4 py-3">
    <Sprout className="text-kelp" aria-hidden/>
    <div className="min-w-0 flex-1 basis-44 break-words">
      <p className="text-sm">{first.latest.subject} · {first.label}</p>
      <strong>{first.latest.notion}</strong>
      {first.pending > 0 && <p>Relecture en famille à terminer</p>}
    </div>
    <ButtonLink href="/parents/controles#notions" variant="secondary" size="sm">Voir les notions</ButtonLink>
  </div>;
  return <Section id="notions" title="Notions travaillées"
    lead="Ouvrez une notion pour revoir les essais. « Autre exemple réussi » demande deux exemples différents réussis sans aide sur deux jours. « Réussi en situation nouvelle » demande en plus d’appliquer la même règle dans un nouveau contexte vérifié.">
    {subjects.length > 1 && <label className="flex flex-wrap items-center gap-2 text-sm">Matière
      <select className="tap max-w-full rounded-btn border border-line bg-raised px-3 text-ink" value={filter}
        onChange={event => setSubject(event.target.value)}>
        <option value="">Toutes les matières</option>
        {subjects.map(s => <option key={s}>{s}</option>)}
      </select>
    </label>}
    {delayed && (delayed.attempted + delayed.pending + delayed.viewed > 0) &&
      <details className="rounded-btn bg-surface p-3 text-sm">
        <summary className="tap cursor-pointer font-semibold">Autres exemples, les jours suivants</summary>
        <p>{delayed.attempted ? 'Réussis sans aide · ' + delayed.independent + ' sur ' + delayed.attempted + ' essais' : 'Pas encore d’essai enregistré'}</p>
        <p>Avec aide · {delayed.assisted} · À reprendre · {delayed.missed}</p>
        {!!delayed.recognized && <p>Résultats reconnus parmi les choix · {delayed.recognized}</p>}
        <p>Solution consultée sans réponse · {delayed.viewed} · En attente aujourd’hui · {delayed.pending}</p>
        <p className="text-ink-soft">Sur les séries présentes dans le journal récent. Seuls les essais comptent dans le résultat.</p>
      </details>}
    <div className="divide-y divide-line">
      {skills.filter(skill => !filter || skill.latest.subject === filter).map(skill => {
        const { latest, entries } = skill;
        const origin=latest.source.match(/^echo-(lecon-.+)-e(\d+)(?:-trap)?$/u);
        const duplicate=origin && skills.some(other=>other.id!==skill.id && other.latest.subject===latest.subject && other.latest.notion===latest.notion);
        const chapter=duplicate && (lessons.find(l=>l.lessonId===origin[1] && (l.contentRevision??0)===(latest.contentRevision??0))?.chapterTitle ??
          catalog.find(e=>e.sourceLessonId===origin[1] && (e.contentRevision??0)===(latest.contentRevision??0))?.sourceTitleFr);
        const exam = exams.filter(isReadableExam).filter(e => skillForExam(e,skill))
          .sort((a,b) => a.daysUntilExam - b.daysUntilExam)[0];
        return <details key={skill.id} className="group py-1">
          <summary className="tap flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden/>
            <span className="min-w-0 flex-1 basis-40 break-words">
              <span className="block text-sm text-ink-soft">{latest.subject} · {frenchDayMonth(latest.day)}</span>
              <strong>{latest.notion}</strong>
              {duplicate && <span className="block text-sm">{chapter || 'Leçon'} · Question {origin[2]}
                {!!latest.contentRevision && ' · Version '+latest.contentRevision}</span>}
            </span>
            <span className={skill.needsHelp ? 'text-sm font-semibold text-ink' : 'text-sm text-ink-soft'}>{skill.label}{entries[0].consultedOnly && !latest.consultedOnly && ' · Règle relue le ' + frenchDayMonth(entries[0].day)}{skill.pending > 0 && ' · À relire ensemble'}</span>
          </summary>
          <div className="space-y-3 pb-3 sm:pl-7">
            <ol className="space-y-1 border-l-2 border-line pl-3 text-sm">
              {[...entries].reverse().map(({day, outcome, kind, workStep, method, consultedOnly, recovered, cueShown, trapMisses}, i) =>
                <li key={i}>{frenchDayMonth(day)} · {trapMisses ? 'Vrai ou piège' : kindLabel[kind]} · {consultedOnly ? 'Règle consultée, sans réponse' :
                  kind==='exercise' ? 'Étape '+workStep+(recovered ? ' · Corrigée après un premier essai' : ' · À retravailler') :
                  recovered ? 'Premier essai à revoir · Retrouvé après correction' :
                    cueShown && outcome==='hint' ? 'Trouvé avec une piste affichée' : trapMisses ? (trapMisses === 1 ? 'Une hésitation à revoir' : trapMisses + ' hésitations à revoir') : method==='choice' && (outcome==='correct' || outcome==='independent') ? 'Reconnu parmi les choix' :
                      method==='written' && outcome==='correct' ? 'Réponse écrite sans les choix' :
                      method==='spoken' && outcome==='correct' ? 'Réponse dictée sans les choix' :
                      method==='number' && (outcome==='correct' || outcome==='independent') ? 'Résultat écrit sans les choix' : outcomeLabel[outcome]}</li>)}
            </ol>
            {exam && <p>Contrôle le {frenchDayMonth(exam.examDateIso)}</p>}
            {skill.pending > 0 && <ButtonLink variant="secondary" href="/parents#relecture" size="sm">Relire ensemble ({skill.pending})</ButtonLink>}
            <PracticeBrief skill={skill} exam={!!exam}/>
          </div>
        </details>;
      })}
    </div>
  </Section>;
}
