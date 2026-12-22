'use client';
import { useState, useRef, useEffect } from 'react';
import { ArrowRight, Bell, Bookmark, Monitor, Undo2 } from 'lucide-react';
import { addDaysToIsoDay, frenchDayMonth } from '@/engines/daily-life/day-clock';
import { END, hour, taskHref, type Panel, type SchoolTask } from '@/shared/reminders';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, ButtonLink, Card } from '@/ui/kit';
import { Device, Feedback } from './Device';
import { Ask } from './Help';
import { useReminderChild, useReminders, type Control } from './useReminders';

export function ReminderLink() {
  const child = useReminderChild();
  const { panel } = useReminders(child, 'child');
  return panel ? (
    <ButtonLink size="sm" href="/moi/rappels" variant="soft" icon={<Bell size={18} aria-hidden />}>
      Mes rappels
    </ButtonLink>
  ) : null;
}
function Appointment({ p, task, control }: { p: Panel; task: SchoolTask; control: Control }) {
  const todayAllowed = p.minute < END - 1 && !p.usedReport && p.settings.pauseUntil < p.day;
  const tomorrow = addDaysToIsoDay(p.day, 1);
  const [later, setLater] = useState(p.later?.day === tomorrow);
  const [time, setTime] = useState(
    hour(p.later?.at ?? (todayAllowed ? Math.min(END - 1, Math.max(1050, p.minute + 20)) : 1050)),
  );
  const [h, m] = time.split(':').map(Number);
  const at = h * 60 + m;
  const canWait = task.kind !== 'exam' && (!task.due || task.due > tomorrow);
  const day = !todayAllowed || later ? tomorrow : p.day;
  if ((!canWait && day !== p.day) || p.settings.pauseUntil >= (canWait ? tomorrow : p.day)) return null;
  return (
    <details className="space-y-2">
      <summary className="tap cursor-pointer py-3 font-semibold">Choisir mon heure</summary>
      <div className="flex flex-wrap items-end gap-3">
        {canWait && (
          <label>
            Jour
            <select
              className="tap ml-2 rounded-btn border border-line bg-paper p-2"
              value={day}
              onChange={(e) => setLater(e.target.value === tomorrow)}
            >
              <option value={p.day} disabled={!todayAllowed}>
                Aujourd’hui
              </option>
              <option value={tomorrow}>Demain</option>
            </select>
          </label>
        )}
        <label>
          Heure
          <input
            className="tap ml-2 max-w-full rounded-btn border border-line bg-paper p-2"
            type="time"
            min="08:00"
            max="20:29"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          disabled={
            control.busy ||
            !time ||
            at < 480 ||
            at >= END ||
            (p.later?.day === day && p.later.at === at && p.later.token === task.token) ||
            day <= p.settings.pauseUntil ||
            (day === p.day && (at <= p.minute || p.usedReport))
          }
          onClick={() =>
            void control.run(
              { action: 'book', previous: p.later, day, at, token: task.token },
              'Ton rendez-vous est enregistré.',
            )
          }
        >
          {p.later ? 'Remplacer mon rendez-vous' : 'Choisir'}
        </Button>
      </div>
      {day === p.day && at <= p.minute ? (
        <p>Cette heure est passée. Choisis une heure plus tardive.</p>
      ) : (
        <p className="text-sm">Choisis un moment entre 8 h et 20 h 29, heure de Paris.</p>
      )}
      {!p.subscribed && (
        <p className="text-sm">
          Les notifications du téléphone ne sont pas activées. Tu verras ton rendez-vous seulement dans Précepteur.
        </p>
      )}
    </details>
  );
}

function MyTask({ task, p, control }: { task: SchoolTask; p: Panel; control: Control }) {
  const held = usePrecepteurStore((s) => s.ferryHoldMissions.some((m) => m.missionId === task.id));
  const { run, busy } = control;
  const prompt = task.prompt;
  const token = task.token;
  const [help, setHelp] = useState(false);
  return (
    <div className="space-y-3">
      <div className="border-l-4 border-kelp pl-4">
        <p className="text-sm font-semibold text-kelp">
          {task.kind === 'exam'
            ? 'Ta révision'
            : task.started
              ? 'Pour reprendre'
              : task.kind === 'lesson'
                ? 'Ta leçon'
                : 'Ton devoir'}
        </p>
        <h2 className="text-xl font-bold">{task.title}</h2>
        {task.due && (
          <p className="text-sm">
            {task.kind === 'exam' ? 'Contrôle le ' : 'Pour le '}
            {frenchDayMonth(task.due)}
          </p>
        )}
      </div>
      {prompt?.curiosity && <p className="font-semibold">{prompt.curiosity}</p>}
      {prompt?.materials && <p>{prompt.materials}</p>}
      {prompt?.first_action && <p>{prompt.first_action}</p>}
      <div className="flex flex-wrap gap-2">
        <ButtonLink variant="primary" iconRight={<ArrowRight aria-hidden />} href={taskHref(task, p.child, held)}>
          {task.kind === 'mission' && !held ? 'Voir mes devoirs' : task.started ? 'Reprendre' : 'Je commence'}
        </ButtonLink>
        {p.pc !== token && (
          <Button
            disabled={busy}
            icon={<Monitor size={19} aria-hidden />}
            onClick={() =>
              void run(
                { action: 'pc', previous: p.later, token },
                'Ouvre l’accueil de Précepteur sur ton ordinateur pour retrouver cette étape.',
              )
            }
          >
            Sur mon ordinateur
          </Button>
        )}
      </div>
      {prompt?.offline && (
        <details>
          <summary className="tap cursor-pointer py-3 font-semibold">Un défi sans écran</summary>
          <p>{prompt.offline}</p>
        </details>
      )}
      <details className="border-t border-line">
        <summary className="tap cursor-pointer py-3 font-semibold">Autres choix</summary>
        <div className="flex flex-wrap gap-2">
          {(!p.later || p.later.day === p.day) &&
            !p.usedReport &&
            p.minute + 20 < END &&
            p.minute >= 480 &&
            p.settings.pauseUntil < p.day && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void run({ action: 'postpone', previous: p.later, token }, 'Ton horaire a changé.')}
              >
                Dans 20 minutes
              </Button>
            )}
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void run({ action: 'elsewhere', token }, 'C’est noté. Tu pourras annuler ce choix.')}
          >
            Je l’ai fait ailleurs
          </Button>
          {!p.request && (
            <Button size="sm" disabled={busy} onClick={() => setHelp(!help)} aria-expanded={help}>
              Demander de l’aide
            </Button>
          )}
        </div>
        {help && !p.request && (
          <div className="mt-4">
            <Ask
              key={task.instruction}
              work={task.id}
              step={task.step}
              instruction={task.instruction}
              control={control}
            />
          </div>
        )}
        <Appointment key={p.day + JSON.stringify(p.later)} p={p} task={task} control={control} />
        {!p.muted && p.settings.pauseUntil < p.day && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              void run({ action: 'quiet', previous: p.later }, 'Tes rappels sont en pause pour aujourd’hui.')
            }
          >
            Pas de rappel ce soir
          </Button>
        )}
      </details>
    </div>
  );
}
export function ChildReminders() {
  const child = useReminderChild();
  const control = useReminders(child, 'child', 'home');
  const { panel: p, run, busy } = control;
  const response = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Après un choix au bas de la carte, montrer le résultat une fois. Le suivi en arrière-plan ne déplace jamais la page.
    if (!control.ack || !response.current?.textContent) return;
    response.current.focus({ preventScroll: true });
    response.current.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [control.ack]);
  return (
    <div className="mx-auto max-w-xl space-y-4 [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-bold">Mes rappels</h1>
      <Card tone="raised" className="space-y-4 p-5">
        {!child ? (
          <p>Les rappels marchent seulement avec un profil relié à la famille. Demande à un adulte de vérifier le tien.</p>
        ) : control.off ? (
          <p>Les rappels ne sont pas activés pour cette famille.</p>
        ) : !p && !control.error ? (
          <p role="status">Je vérifie ton programme…</p>
        ) : null}
        <div ref={response} tabIndex={-1} className="space-y-3 outline-none empty:hidden">
          {p?.request && <Ask work="" control={control} />}
          {p?.later && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <Bookmark aria-hidden className="mr-1 inline text-kelp" size={18} />
                Ton rendez-vous {p.later.day === p.day ? 'aujourd’hui' : 'le ' + frenchDayMonth(p.later.day)} à{' '}
                {hour(p.later.at)}
              </p>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void run({ action: 'cancelBook', booking: p.later! }, 'Rendez-vous annulé.')}
              >
                Annuler ce rendez-vous
              </Button>
            </div>
          )}
          {p && p.settings.pauseUntil >= p.day ? (
            <p>Les rappels sont en pause jusqu’au soir du {frenchDayMonth(p.settings.pauseUntil)}.</p>
          ) : p?.muted ? (
            <p>Pas de rappel automatique aujourd’hui.</p>
          ) : null}
          {p && !p.reliable && <p>Ce programme n’est peut-être pas à jour. Regarde aussi dans « Mes devoirs ».</p>}
          <Feedback control={control} />
        </div>
        {p?.changed ? (
          <p role="status">Le programme a changé depuis ce rappel. Regarde ton accueil pour savoir où tu en es.</p>
        ) : p?.next && p.reliable ? (
          <MyTask key={p.next.token} p={p} control={control} task={p.next} />
        ) : p?.reliable ? (
          <p>Rien à prévoir ici pour le moment.</p>
        ) : null}
        {p?.elsewhere.length ? (
          <details>
            <summary className="tap cursor-pointer py-3 font-semibold">Fait ailleurs</summary>
            {p.elsewhere.map((t) => (
              <div key={t.token} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{t.title}</span>
                <Button
                  size="sm"
                  icon={<Undo2 size={16} />}
                  disabled={busy}
                  onClick={() => void run({ action: 'undo', token: t.token })}
                >
                  Remettre
                </Button>
              </div>
            ))}
          </details>
        ) : null}
        {p?.challenge && !p.sharedChallenge && (
          <details>
            <summary className="tap cursor-pointer py-3 font-semibold">Poser une colle à ma famille</summary>
            <p className="mb-3">{p.challenge.question}</p>
            <Button
              disabled={busy}
              onClick={() =>
                void run({ action: 'share', token: p.challenge!.token }, 'Ton défi est dans l’Espace Parents.')
              }
            >
              Partager ce défi
            </Button>
          </details>
        )}
        <Device key={p?.context} control={control} />
      </Card>
      <ButtonLink variant="ghost" href="/">
        Retour à l’accueil
      </ButtonLink>
    </div>
  );
}
