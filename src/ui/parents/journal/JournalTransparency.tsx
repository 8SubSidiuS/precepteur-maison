'use client';

import { useEffect, useRef, useState } from 'react';
import { JOURNAL_RETENTION_DAYS } from '@/stores/journalEvents';
import { MIN_STEPS_FOR_POINT, recentWorkedDays, type JournalReport } from '@/stores/journalAggregates';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useJournalStore } from '@/stores/useJournalStore';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { Button, ButtonLink } from '@/ui/kit';
import { de, que } from '@/ui/text';
import { Disclosure, LiveNote, Subhead, useLiveMessage } from '../blocks';
import { isoDayLabel } from '../format';

/** Définitions simples de chaque mesure : on ne montre rien dont on ne puisse expliquer le calcul. */
const DEFINITIONS: Array<[string, string]> = [
  [
    'Une semaine',
    `Les 7 jours qui se terminent aujourd’hui. Une semaine n’a son point sur la courbe qu’à partir de ${MIN_STEPS_FOR_POINT} étapes. Il faut au moins deux semaines pour voir une courbe.`,
  ],
  [
    'Temps pour démarrer',
    'Le temps entre l’arrivée sur une étape et le premier geste pour répondre : taper, poser une étiquette ou parler. Demander de l’aide ne compte pas comme un départ. Le chiffre montré est celui du milieu : la moitié des départs sont plus rapides, l’autre moitié plus lents. Une longue pause ne le fausse donc pas.',
  ],
  [
    'Du premier coup',
    'Une étape réussie dès le premier essai, sans que l’écran réponde « pas encore ». Quand vous saisissez un devoir vous-même, Précepteur ne connaît pas la réponse et ne dit jamais « pas encore ». Cette mesure n’existe donc que pour un devoir dont la réponse est connue.',
  ],
  [
    'Sans aide',
    'Une étape réussie sans toucher de bouton d’aide. Dans « Mes aides », quatre boutons comptent : texte plus court, autre explication, début de réponse, moins écrire. Les indices qui s’ouvrent après une réponse « pas encore » ne comptent pas comme une aide demandée.',
  ],
  [
    'Façon de répondre',
    'Au clavier, avec des étiquettes à toucher, ou à la voix. À la voix, le bouton « Dire mon idée » sert à dicter, ou à donner quelques mots que Précepteur met en phrase.',
  ],
  [
    'Niveau d’aide dans les étapes',
    'Le niveau d’aide réglé au moment où l’étape a été réussie, de « presque autonome » à « aide maximale ». Il décide du début de réponse et du premier indice proposés. Il ne dit pas si votre enfant a demandé de l’aide. Pour certaines anciennes étapes, ce niveau n’est plus connu : ce graphique ne les compte pas.',
  ],
];

/**
 * Glass-Box du journal : comment chaque chiffre est calculé, quelles soirées ont été mises de côté (et
 * comment les reprendre), et l'effacement du journal. Rien de ce que l'enfant écrit ou dit n'est gardé.
 */
export function JournalTransparency({ report, childName }: { report: JournalReport; childName: string }) {
  const events = useJournalStore((s) => s.events);
  const quarantinedDays = useJournalStore((s) => s.quarantinedDays);
  const setDayQuarantined = useJournalStore((s) => s.setDayQuarantined);
  const clear = useJournalStore((s) => s.clear);
  const [confirming, setConfirming] = useState(false);
  const note = useLiveMessage();
  // La question « Effacer le journal ? » remplace le bouton : en se refermant, elle lui rend le focus.
  const askClear = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askClear);
  // Coffre de la famille allumé : le journal fait partie de la copie gardée sur le serveur de la famille.
  const vaultOn = useFamilyStore((s) => s.serverBackup);
  const name = childName.trim() || 'votre enfant';
  // « Mettre de côté » ne propose que les 5 dernières soirées travaillées. Une soirée plus ancienne reprise en compte ici n'y était plus
  // dans aucune des deux listes : le geste ne pouvait plus se défaire, et le focus (qui suivait son bouton) tombait sur la page. Les
  // soirées reprises pendant cette visite restent donc proposées.
  const [reinstated, setReinstated] = useState<string[]>([]);
  // (Seulement celles qui ont encore des séances : après « Effacer le journal », il n'y a plus rien à mettre de côté.)
  const recent = [
    ...new Set([
      ...recentWorkedDays(events, quarantinedDays),
      ...reinstated.filter((day) => !quarantinedDays.includes(day) && events.some((event) => event.d === day)),
    ]),
  ]
    .sort()
    .reverse();
  // Une soirée change de liste (« Mettre de côté » -> « Compter de nouveau », et inversement) : son bouton disparaît d'une liste
  // et réapparaît dans l'autre, et le focus le suit (au lieu de tomber sur la page). `moved` : « <geste>:<jour> » du nouveau bouton.
  const lists = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<string | null>(null);
  useEffect(() => {
    if (moved === null) return;
    const buttons = Array.from(lists.current?.querySelectorAll<HTMLElement>('[data-quarantine-action]') ?? []);
    buttons.find((button) => button.getAttribute('data-quarantine-action') === moved)?.focus();
    setMoved(null);
  }, [moved]);

  return (
    <Disclosure summary="Comment ces chiffres sont calculés, et vos choix">
      <dl className="space-y-2">
        {DEFINITIONS.map(([term, text]) => (
          <div key={term}>
            <dt className="font-semibold text-ink">{term}</dt>
            <dd className="text-ink-soft">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="text-ink-soft">
        {`Le journal garde des durées, des nombres et la façon de répondre. Il ne garde jamais ce ${que(name)} écrit ou dit, ni diagnostic, ni donnée de santé. Il est gardé dans ce navigateur. Les séances de plus de ${JOURNAL_RETENTION_DAYS} jours sont effacées.`}
      </p>

      <div ref={lists} className="space-y-2 border-t border-line/60 pt-3">
        <Subhead>Soirées mises de côté</Subhead>
        {report.excludedDays.length === 0 ? (
          <p className="text-ink-soft">
            {`Aucune soirée n’est mise de côté. Pour un soir inhabituel (fièvre, gros chagrin), utilisez l’interrupteur « Soirée mise de côté » du Laboratoire. Les séances ${de(name)} ce soir-là ne compteront ni dans les moyennes, ni dans les courbes, ni dans les soirs travaillés.`}
          </p>
        ) : (
          <>
            <p className="text-ink-soft">Ces soirées ne comptent ni dans les moyennes, ni dans les courbes, ni dans les soirs travaillés. Vous pouvez changer d’avis à tout moment.</p>
            <ul className="divide-y divide-line/50 rounded-card border border-line/70 bg-raised">
              {report.excludedDays.map((day) => (
                <li key={day} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <span className="text-ink">{isoDayLabel(day)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Compter de nouveau la soirée du ${isoDayLabel(day)}`}
                    data-quarantine-action={`include:${day}`}
                    onClick={() => {
                      // « Soirée mise de côté » (Laboratoire) et cette soirée mise de côté sont le même fait : l'interrupteur suit le journal
                      // (`syncSessionQuarantine`), il ne reste pas « actif » là-bas avec le niveau d'aide verrouillé.
                      setDayQuarantined(day, false);
                      setReinstated((days) => (days.includes(day) ? days : [...days, day]));
                      note.say(`La soirée du ${isoDayLabel(day)} compte de nouveau.`);
                      setMoved(`aside:${day}`);
                    }}
                  >
                    Compter de nouveau
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {recent.length > 0 ? (
          <>
            <p className="text-ink-soft">Une soirée récente a été difficile ? Vous pouvez la mettre de côté ici.</p>
            <ul className="divide-y divide-line/50 rounded-card border border-line/70 bg-raised">
              {recent.map((day) => (
                <li key={day} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <span className="text-ink">{isoDayLabel(day)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Mettre de côté la soirée du ${isoDayLabel(day)}`}
                    data-quarantine-action={`aside:${day}`}
                    onClick={() => {
                      setDayQuarantined(day, true);
                      note.say(`La soirée du ${isoDayLabel(day)} est mise de côté.`);
                      setMoved(`include:${day}`);
                    }}
                  >
                    Mettre de côté
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <ButtonLink href="/parents/labo#garde-fous" variant="ghost" size="sm">
          Ouvrir « Soirs difficiles »
        </ButtonLink>
      </div>

      <div className="space-y-2 border-t border-line/60 pt-3">
        <Subhead>Effacer le journal</Subhead>
        <p className="text-ink-soft">
          Efface les séances enregistrées pour {name} : les courbes repartent de zéro. Les devoirs et la progression ne sont pas touchés.
        </p>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="quiet-danger"
              size="sm"
              onClick={() => {
                // La soirée en cours, si elle est mise de côté, le reste (voir `clear`) : « Soirée mise de côté » est un réglage de ce soir.
                clear();
                setConfirming(false);
                note.say('Le journal des séances est effacé.');
              }}
            >
              Oui, effacer le journal
            </Button>
            {/* La question remplace le bouton activé : le focus y va, sur le choix sans risque (sinon il tombait sur la page). */}
            <Button variant="ghost" size="sm" aria-label="Garder le journal des séances" onClick={() => setConfirming(false)} autoFocus>
              Garder
            </Button>
          </div>
        ) : (
          <Button ref={askClear} variant="quiet-danger" size="sm" onClick={() => setConfirming(true)}>
            Effacer le journal des séances
          </Button>
        )}
        <LiveNote message={note.message} />
      </div>
    </Disclosure>
  );
}
