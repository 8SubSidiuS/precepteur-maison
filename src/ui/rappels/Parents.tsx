'use client';
import { useState } from 'react';
import { Bell, HandHeart } from 'lucide-react';
import { frenchDayMonth } from '@/engines/daily-life/day-clock';
import { END, hour, reasons, reminderDelay, WEEK, type Panel } from '@/shared/reminders';
import { Button, ButtonLink, Card } from '@/ui/kit';
import { de } from '@/ui/text';
import { Device, Feedback } from './Device';
import { useReminderChild, useReminders, type Control } from './useReminders';

function Time({ value, set, label }: { value: number; set: (n: number) => void; label: string }) {
  return (
    <input
      type="time"
      value={hour(value)}
      min="08:00"
      max="20:29"
      aria-label={label}
      className="tap max-w-full rounded-btn border border-line bg-paper p-2"
      onChange={(e) => {
        const [h, m] = e.target.value.split(':').map(Number);
        if (Number.isFinite(m)) set(h * 60 + m);
      }}
    />
  );
}
// Une relève automatique ne doit pas écraser un formulaire en cours de saisie.
function useDraft<T extends Panel['settings'] | Panel['prefs']>(saved: T) {
  const [draft, setDraft] = useState<{ previous: T; value: T }>();
  const previous = draft?.previous ?? saved;
  const same = (value: T) =>
    JSON.stringify(value, Object.keys(value).sort()) === JSON.stringify(saved, Object.keys(saved).sort());
  const changed = !!draft && !same(previous);
  function edit(value: T) {
    setDraft(same(value) ? undefined : { previous, value });
  }
  const reset = () => setDraft(undefined);
  const conflict = changed && (
    <div role="alert" className="space-y-2 text-sm">
      <p>Les réglages ont changé ailleurs. Votre saisie n’a pas été enregistrée.</p>
      <Button size="sm" onClick={reset}>
        Afficher les réglages enregistrés
      </Button>
    </div>
  );
  return { value: draft?.value ?? saved, edit, previous, changed, reset, conflict };
}
function Hours({ p, control }: { p: Panel; control: Control }) {
  const { value: settings, edit, previous, changed, reset, conflict } = useDraft(p.settings);
  const setDay = (day: number, at: number | null) =>
    edit({ ...settings, hours: settings.hours.map((v, i) => (i === day ? at : v)) });
  const bad = settings.hours.some(
    (h) => h !== null && (h < 480 || h + (settings.style === 'backup' ? 15 : 0) >= END),
  );
  return (
    <details className="border-t border-line">
      <summary className="tap cursor-pointer py-3 font-semibold">Horaires {de(p.name)}</summary>
      <div className="space-y-3 pb-3">
        <label className="block">
          Quand rappeler le travail ?
          <select
            className="tap mt-1 block w-full min-w-0 rounded-btn border border-line bg-paper px-2"
            value={settings.style}
            onChange={(e) => edit({ ...settings, style: e.target.value as typeof settings.style })}
          >
            <option value="normal">À l’heure convenue</option>
            <option value="backup">Laisser 15 minutes pour commencer</option>
            <option value="chosen">Seulement sur demande</option>
          </select>
        </label>
        {settings.style !== 'chosen' &&
          [1, 2, 3, 4, 5, 6, 0].map((day) => (
            <div key={day} className="flex flex-wrap items-center justify-between gap-2">
              <label className="tap flex items-center gap-2">
                <input
                  className="size-5"
                  type="checkbox"
                  checked={settings.hours[day] !== null}
                  onChange={(e) => setDay(day, e.target.checked ? 1050 : null)}
                />
                {WEEK[day]}
              </label>
              {settings.hours[day] !== null && (
                <Time label={'Heure du ' + WEEK[day]} value={settings.hours[day]} set={(n) => setDay(day, n)} />
              )}
            </div>
          ))}
        <label className="flex flex-wrap items-center justify-between gap-2">
          Suspendre jusqu’au soir du
          <input
            type="date"
            className="tap min-w-0 max-w-full rounded-btn border border-line bg-paper p-2"
            value={settings.pauseUntil}
            onChange={(e) => edit({ ...settings, pauseUntil: e.target.value })}
          />
        </label>
        <p className="text-sm">
          Heure de Paris. La suspension arrête aussi le message du soir. Les demandes d’aide restent possibles.
        </p>
        {bad && <p role="alert">Le rappel doit arriver entre 8 h et 20 h 29, délai compris.</p>}
        {conflict}
        <Button
          disabled={changed || bad || control.busy}
          onClick={async () => {
            if (await control.run({ action: 'settings', settings, previous }, 'Horaires enregistrés.')) reset();
          }}
        >
          Enregistrer les horaires
        </Button>
      </div>
    </details>
  );
}
function Options({ p, control }: { p: Panel; control: Control }) {
  const { value: prefs, edit: set, previous, changed, reset, conflict } = useDraft(p.prefs);
  return (
    <details className="border-t border-line">
      <summary className="tap cursor-pointer py-3 font-semibold">Mes alertes pour la famille</summary>
      <div className="space-y-2 pb-3">
        {(
          [
            ['help', 'Demandes d’aide dès leur envoi'],
            ['evening', 'Un message le soir si un devoir reste à faire pour demain'],
            ['challenge', 'Défis proposés par les enfants'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="tap flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0"
              checked={prefs[k]}
              onChange={(e) => set({ ...prefs, [k]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        {prefs.evening && (
          <label className="flex flex-wrap items-center gap-2">
            Heure du message du soir <Time label="Heure du message du soir" value={prefs.at} set={(at) => set({ ...prefs, at })} />
          </label>
        )}
        <p className="text-sm">Un seul message automatique par soir, en plus des demandes d’aide.</p>
        {conflict}
        <Button
          disabled={changed || control.busy || prefs.at < 480 || prefs.at >= END}
          onClick={async () => {
            if (await control.run({ action: 'prefs', prefs, previous }, 'Préférences enregistrées.')) reset();
          }}
        >
          Enregistrer mes choix
        </Button>
      </div>
    </details>
  );
}
function RequestCard({ p, control }: { p: Panel; control: Control }) {
  const r = p.request;
  if (!r) return null;
  const { run, busy } = control;
  return (
    <div className="space-y-3 border-l-4 border-kelp pl-4">
      <h3 className="text-lg font-bold">
        <HandHeart aria-hidden className="mr-2 inline text-kelp" />
        {p.name} demande un coup de main
      </h3>
      <p>{reasons[r.reason]}</p>
      {!p.tip && <p className="text-sm">Demandez à voir l’exercice sur son écran.</p>}
      {p.tip && (
        <div>
          <p className="font-semibold">
            {p.tip.title}
            {p.tip.step ? ' · Étape ' + p.tip.step : ''}
          </p>
          <p>{p.tip.line}</p>
          <details>
            <summary className="tap cursor-pointer py-3 font-semibold">Une piste pour aider</summary>
            <p>{p.tip.question}</p>
          </details>
        </div>
      )}
      {r.owner ? (
        <p role="status">{r.mine ? 'Vous avez proposé votre aide.' : r.owner + ' a proposé son aide.'}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            variant="primary"
            onClick={() => void run({ action: 'claim', id: r.id, minutes: 0 })}
          >
            J’arrive
          </Button>
          <Button disabled={busy} onClick={() => void run({ action: 'claim', id: r.id, minutes: 10 })}>
            Dans 10 minutes
          </Button>
        </div>
      )}
      {r.mine && (
        <Button disabled={busy} onClick={() => void run({ action: 'close', id: r.id })}>
          C’est réglé
        </Button>
      )}
    </div>
  );
}
export function ParentReminders({
  settings = false,
  selected,
  opened = false,
  showAccount = true,
}: {
  settings?: boolean;
  selected?: string;
  opened?: boolean;
  showAccount?: boolean;
}) {
  const active = useReminderChild();
  const control = useReminders(selected ?? active, 'parent');
  const { panel: p, run, busy } = control;
  if (!p) {
    if (opened && control.off) return <p>Les rappels sont désactivés pour cette famille.</p>;
    if (opened && !control.error) return <p role="status">Vérification des demandes…</p>;
    if (control.off || !control.error || (!settings && !opened)) return null;
    if (selected && !opened)
      return (
        <p className="text-sm">
          Impossible d’afficher les rappels pour le moment.{' '}
          <button className="underline" onClick={() => void control.refresh()}>
            Réessayer
          </button>
        </p>
      );
    return (
      <Card className="space-y-2 p-4">
        <Feedback control={control} />
        <ButtonLink size="sm" href={opened ? '/parents/reglages/agent' : '/parents/rappels'}>
          Vérifier mon accès parent
        </ButtonLink>
      </Card>
    );
  }
  const s = p.suggestion;
  if (!settings && !opened && !p.request && !p.challenge && !s && !p.overloaded) return null;
  return (
    <Card tone="raised" className="space-y-4 p-5 [overflow-wrap:anywhere]">
      <h2 className="text-xl font-bold">
        <Bell aria-hidden size={21} className="mr-2 inline text-kelp" />
        Rappels et entraide
      </h2>
      <RequestCard p={p} control={control} />
      {opened && !p.request && (
        <div className="space-y-2">
          <p className="font-semibold">Pour {p.name}</p>
          {!p.reliable ? (
            <p>La liste des devoirs n’est peut-être pas à jour. Vérifiez-la avec votre enfant.</p>
          ) : p.tomorrow.length ? (
            <>
              <p>À vérifier pour demain</p>
              <ul>
                {p.tomorrow.map((t) => (
                  <li key={t.token}>{t.title}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>Aucun devoir en attente pour demain.</p>
          )}
          {p.reliable && p.dinner && (
            <details>
              <summary className="tap cursor-pointer py-3">Une question à table</summary>
              <p>{p.dinner}</p>
            </details>
          )}
          {p.live && <p>Précepteur est déjà ouvert. Le travail a pu avancer.</p>}
        </div>
      )}
      {p.challenge && (
        <div>
          <p className="font-semibold">{p.name} vous propose une devinette</p>
          <p>{p.challenge.question}</p>
          <details>
            <summary className="tap cursor-pointer py-3">Vérifier ma réponse</summary>
            <p>{p.challenge.answer}</p>
          </details>
        </div>
      )}
      {s && (
        <div className="space-y-2">
          <p>
            {WEEK[s.weekday]}, le rappel a été décalé plusieurs fois. Essayer un rappel à{' '}
            {hour(s.at + reminderDelay(p.settings))}{' '}
            {p.settings.style === 'backup' ? '(avec les 15 minutes laissées pour commencer) ' : ''}?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              size="sm"
              onClick={() =>
                void run(
                  {
                    action: 'settings',
                    previous: p.settings,
                    settings: {
                      ...p.settings,
                      hours: p.settings.hours.map((h, i) => (i === s.weekday ? s.at : h)),
                    },
                  },
                  'Nouvel horaire enregistré.',
                )
              }
            >
              Essayer
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void run({ action: 'dismiss', previous: p.settings })}
            >
              Garder l’heure actuelle
            </Button>
          </div>
        </div>
      )}
      {p.overloaded && p.reliable && (
        <p>
          Au moins trois devoirs pour le {frenchDayMonth(p.overloaded)}. Voulez-vous en avancer un ensemble ?{' '}
          <a href="/parents/devoirs" className="underline">
            Voir les devoirs
          </a>
        </p>
      )}
      {settings || opened ? (
        <div>
          {!opened && (
            <ButtonLink variant="ghost" size="sm" href="/parents/rappels">
              Voir les demandes et les devoirs de demain
            </ButtonLink>
          )}
          {showAccount && (
            <>
              <Device key={p.context} control={control} />
              <Options key={'prefs-' + p.context} p={p} control={control} />
            </>
          )}
          {p.canManage && <Hours key={'hours-' + p.context} p={p} control={control} />}
          <details className="border-t border-line">
            <summary className="tap cursor-pointer py-3 font-semibold">Les sept derniers jours</summary>
            <p>Rappels non envoyés, car inutiles · {p.skipped}</p>
            <p>Rappels repoussés par l’enfant · {p.postponed}</p>
            <p>Demandes d’aide auxquelles un adulte a répondu · {p.taken}</p>
          </details>
        </div>
      ) : (
        <ButtonLink size="sm" variant="ghost" href="/parents/reglages#rappels">
          Régler les notifications
        </ButtonLink>
      )}
      <Feedback control={control} />
    </Card>
  );
}
