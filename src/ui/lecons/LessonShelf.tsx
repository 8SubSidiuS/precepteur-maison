'use client';

/**
 * « Gérer les leçons » : archiver, ressortir ou supprimer des leçons, une par une ou plusieurs à la fois. Le choix des leçons est
 * libre ; le geste lui-même demande le code parent de l'appareil (le même que celui de l'Espace Parents, avec le même compte de codes
 * faux). Saisir le code ici n'ouvre pas l'Espace Parents : il ne vaut que pour ce geste.
 *
 * - Archiver : la leçon quitte « Mes leçons » (liste, choix rapide, leçon mise en avant) et reste là avec tout ce qui a été fait.
 *   L'onglet « Archivées » la montre ; « Ressortir » la remet dans la liste.
 * - Supprimer : définitif. La leçon n'apparaît plus, même dans « Archivées », ne s'ouvre plus par son adresse, et son contenu reçu est
 *   effacé de l'appareil avec son point de reprise. Une leçon de la famille relue par le compte ne revient pas (la marque est gardée
 *   par identifiant). Ce qui a déjà été fait (« Déjà faite ») reste dans l'historique.
 * - Archiver, ressortir et supprimer valent sur tous les appareils d'un enfant suivi par la famille (état partagé de la famille,
 *   `src/ui/sync/sharedState.ts`) ; sur cet appareil seulement pour un profil qui ne suit aucun enfant de la famille. Le code à
 *   4 chiffres, lui, ne vaut que sur cet appareil, et le contenu publié reste sur le serveur : une leçon publiée se retire pour tous
 *   les enfants depuis l'Espace Parents (« Demander le retrait »), avec l'accès parent.
 */

import { Archive, ArchiveRestore, Check, ListChecks, Minus, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { hasSharedState } from '@/stores/sharedStateBase';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { Button, Sheet, SUBJECTS } from '@/ui/kit';
import { subjectNameOf } from '@/ui/kit/Subject';
import { judgeParentCode, remainingWaitMs } from '@/ui/lib/parentAttempts';
import { PinPad } from '@/ui/shell/ParentPin';
import type { PlayableLesson } from './data';
import { lessonHeading } from './text';
import { partLabel } from './lessonParts';
import { AddedDate } from '@/ui/AddedDate';
import { useLessonProgress } from './useLessonProgress';

export type ShelfTab = 'list' | 'archived';
export type ShelfAction = 'archive' | 'restore' | 'delete';

const french = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

function count(n: number): string {
  return n > 1 ? `${n} leçons` : '1 leçon';
}

/**
 * Le geste, une fois le code accepté. La suppression efface aussi le contenu reçu de ces leçons (`importedLessons`) : une leçon
 * transmise par Claude ou ouverte depuis le compte ne reste pas stockée sur l'appareil. La réception (`applyAgentDelivery`) ne remet
 * jamais une leçon retirée localement, et la liste écarte toute leçon marquée supprimée, y compris celles que le compte relit.
 */
export function applyShelfAction(action: ShelfAction, lessonIds: string[]): void {
  if (!lessonIds.length) return;
  const progress = useLessonProgress.getState();
  if (action === 'archive') progress.archiveLessons(lessonIds);
  else if (action === 'restore') progress.restoreLessons(lessonIds);
  else {
    progress.deleteLessons(lessonIds);
    const ids = new Set(lessonIds);
    const { importedLessons } = usePrecepteurStore.getState();
    if (importedLessons.some((lesson) => ids.has(lesson.lessonId))) {
      usePrecepteurStore.setState({ importedLessons: importedLessons.filter((lesson) => !ids.has(lesson.lessonId)) });
    }
  }
}

/** `shared` : le profil suit un enfant de la famille, dont l'état est le même sur tous ses appareils. */
function actionTexts(action: ShelfAction, n: number, shared: boolean) {
  const many = n > 1;
  switch (action) {
    case 'archive':
      return {
        title: `Archiver ${count(n)} ?`,
        detail: many
          ? 'Elles quittent la liste et restent dans « Archivées », avec ce qui a déjà été fait. Pour les ressortir, il faudra aussi le code parent.'
          : 'Elle quitte la liste et reste dans « Archivées », avec ce qui a déjà été fait. Pour la ressortir, il faudra aussi le code parent.',
        done: many ? `${n} leçons archivées. Elles sont dans « Archivées ».` : '1 leçon archivée. Elle est dans « Archivées ».',
        verb: 'archiver',
      };
    case 'restore':
      return {
        title: `Ressortir ${count(n)} ?`,
        detail: many ? 'Elles reviennent dans la liste, avec ce qui a déjà été fait.' : 'Elle revient dans la liste, avec ce qui a déjà été fait.',
        done: many ? `${n} leçons ressorties. Elles sont de retour dans la liste.` : '1 leçon ressortie. Elle est de retour dans la liste.',
        verb: 'ressortir',
      };
    default:
      if (!shared) {
        return {
          title: `Supprimer ${count(n)} de cet appareil ?`,
          detail: (many
            ? 'C’est définitif. Elles disparaissent de cet appareil, même des leçons archivées. Elles ne reviendront pas quand les appareils se mettront à jour. '
            : 'C’est définitif. Elle disparaît de cet appareil, même des leçons archivées. Elle ne reviendra pas quand les appareils se mettront à jour. ')
            + 'Ce qui a déjà été fait reste dans l’historique.',
          done: many ? `${n} leçons supprimées de cet appareil.` : '1 leçon supprimée de cet appareil.',
          verb: 'supprimer',
        };
      }
      return {
        title: `Supprimer ${count(n)} ?`,
        detail: (many
          ? 'C’est définitif. Elles disparaissent de tous les appareils de l’enfant, même des leçons archivées. Elles ne reviendront pas quand les appareils se mettront à jour. '
          : 'C’est définitif. Elle disparaît de tous les appareils de l’enfant, même des leçons archivées. Elle ne reviendra pas quand les appareils se mettront à jour. ')
          + 'Ce qui a déjà été fait reste dans l’historique.',
        done: many ? `${n} leçons supprimées.` : '1 leçon supprimée.',
        verb: 'supprimer',
      };
  }
}

/** Une case à cocher de 44 px, dessinée comme « Afficher les leçons terminées ». */
function Box({ checked, mixed = false }: { checked: boolean; mixed?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-5 place-items-center rounded border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-1',
        checked || mixed ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-transparent'
      )}
    >
      {mixed && !checked ? <Minus className="size-3.5" strokeWidth={3} /> : <Check className="size-3.5" strokeWidth={3} />}
    </span>
  );
}

const TRIGGER =
  'press tap inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-btn px-1.5 font-medium text-ink-soft underline decoration-line underline-offset-4 hover:text-ink [&>svg]:size-4';

export function LessonShelf({
  lessons,
  archived,
  statusFor,
  showManage = true,
  createdAt,
}: {
  showManage?: boolean;
  createdAt?: ReadonlyMap<string, string>;
  /** Les leçons de la liste (ni archivées ni supprimées). */
  lessons: PlayableLesson[];
  archived: PlayableLesson[];
  statusFor: (lessonId: string) => string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ShelfTab>('list');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [step, setStep] = useState<{ action: ShelfAction; ids: string[]; titles: string[] } | null>(null);
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const parentPin = useFamilyStore((s) => s.parentPin);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  const followed = useFamilyStore((s) => typeof s.profiles.find((p) => p.id === s.activeProfileId)?.syncChildKey === 'string');
  // Suivi par la famille : un enfant choisi pour ce profil, ou un état déjà échangé (le compte de l'enfant lui-même, sans choix).
  const shared = useMemo(
    () => followed || (step !== null && activeProfileId !== null && hasSharedState(activeProfileId)),
    [followed, step, activeProfileId],
  );
  const outcomeRef = useRef<HTMLElement>(null);
  const hintId = useId();
  const stepTitleId = useId();

  const shown = useMemo(() => {
    const source = tab === 'list' ? lessons : archived;
    return [...source].sort((a, b) =>
      french.compare(subjectNameOf(a.subjectBridgeColor, a.subjectLabel, true), subjectNameOf(b.subjectBridgeColor, b.subjectLabel, true))
      || french.compare(a.chapterTitle, b.chapterTitle) || (a.part?.number ?? 0) - (b.part?.number ?? 0));
  }, [tab, lessons, archived]);
  // Une leçon qui a quitté l'onglet (relue par le compte, rangée dans un autre onglet du navigateur) n'est plus choisie.
  const chosen = shown.filter((lesson) => selected.has(lesson.lessonId));
  const all = shown.length > 0 && chosen.length === shown.length;

  // Après un geste, le focus va au compte rendu : le pavé du code a disparu avec l'étape.
  useEffect(() => {
    if (!step && outcome) outcomeRef.current?.focus({ preventScroll: true });
  }, [step, outcome]);

  function show(next: ShelfTab) {
    setTab(next);
    setSelected(new Set());
    setStep(null);
    setOutcome('');
    setOpen(true);
  }

  // Le compte rendu du dernier geste reste en place pendant qu'on choisit d'autres leçons : le retirer décalait la feuille
  // (centrée), et le bouton visé glissait sous le doigt.
  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function ask(action: ShelfAction) {
    if (!chosen.length) return;
    setError(null);
    const wait = remainingWaitMs();
    setWaitUntil(wait > 0 ? Date.now() + wait : null);
    setOutcome('');
    setStep({ action, ids: chosen.map((lesson) => lesson.lessonId), titles: chosen.map((lesson) => lessonHeading(lesson).main) });
  }

  function judge(pin: string) {
    if (!step) return;
    const verdict = judgeParentCode(pin, parentPin);
    if (verdict.kind === 'wait') {
      setError(null);
      setWaitUntil(Date.now() + verdict.waitMs);
      return;
    }
    if (verdict.kind === 'wrong') {
      setError('Code incorrect.');
      return;
    }
    applyShelfAction(step.action, step.ids);
    setSelected(new Set());
    setOutcome(actionTexts(step.action, step.ids.length, shared).done);
    setStep(null);
  }

  const texts = step ? actionTexts(step.action, step.ids.length, shared) : null;
  const listLabel = tab === 'list' ? 'Leçons de la liste' : 'Leçons archivées';

  const footer = step ? undefined : (
    <div className="flex flex-wrap items-center gap-2">
      <p aria-live="polite" className="mr-auto text-sm font-medium text-ink-soft">
        {chosen.length ? `${count(chosen.length)} choisie${chosen.length > 1 ? 's' : ''}` : 'Aucune leçon choisie'}
      </p>
      {tab === 'list' ? (
        <Button variant="secondary" size="md" icon={<Archive />} disabled={!chosen.length} onClick={() => ask('archive')}>
          Archiver
        </Button>
      ) : (
        <Button variant="secondary" size="md" icon={<ArchiveRestore />} disabled={!chosen.length} onClick={() => ask('restore')}>
          Ressortir
        </Button>
      )}
      <Button variant="ghost" size="md" icon={<Trash2 />} disabled={!chosen.length} onClick={() => ask('delete')}>
        Supprimer
      </Button>
    </div>
  );

  return (
    <>
      {showManage && <button type="button" className={TRIGGER} aria-haspopup="dialog" onClick={() => show('list')}>
        <ListChecks aria-hidden="true" /> Gérer les leçons
      </button>}
      {archived.length > 0 ? (
        <button type="button" className={TRIGGER} aria-haspopup="dialog" onClick={() => show('archived')}>
          <Archive aria-hidden="true" /> Leçons archivées ({archived.length})
        </button>
      ) : null}
      <Sheet open={open} onClose={() => { setOpen(false); setStep(null); }} title="Gérer les leçons" size="lg" footer={footer}>
        {step && texts ? (
          <section aria-labelledby={stepTitleId} className="space-y-4">
            <h3 id={stepTitleId} className="text-[1.15rem] text-ink">{texts.title}</h3>
            <ul className="list-disc space-y-0.5 pl-5 text-ink">
              {step.titles.slice(0, 5).map((title, index) => <li key={step.ids[index]}>{title}</li>)}
              {step.titles.length > 5 ? <li>{step.titles.length - 5 > 1 ? `et ${step.titles.length - 5} autres` : 'et 1 autre'}</li> : null}
            </ul>
            <p className="text-ink-soft">{texts.detail}</p>
            {step.action === 'delete' ? (
              <p className="text-sm text-ink-soft">
                {shared
                  ? 'Une leçon envoyée par un parent reste dans la famille, pour les autres enfants. Pour la retirer partout, un parent utilise '
                  : 'Rien n’est retiré des autres appareils de la famille. Pour retirer partout une leçon envoyée, un parent utilise '}
                « Demander le retrait » dans l’Espace Parents.
              </p>
            ) : null}
            {parentPin ? (
              <div className="rounded-card border border-line bg-raised/60 p-4">
                <PinPad
                  variant="inline"
                  title="Code parent"
                  lead={`Un parent saisit son code à 4 chiffres pour ${texts.verb}.`}
                  error={error}
                  waitUntil={waitUntil}
                  onComplete={judge}
                />
              </div>
            ) : (
              <p role="alert" className="rounded-card border border-line bg-raised/60 p-4 text-ink">
                Aucun code parent n’est encore choisi sur cet appareil. Un parent le crée en ouvrant l’Espace Parents, puis revient ici.
              </p>
            )}
            <Button variant="ghost" size="md" onClick={() => setStep(null)}>
              Annuler
            </Button>
          </section>
        ) : (
          <div className="space-y-3">
            <div role="group" aria-label="Quelles leçons ?" className="flex flex-wrap gap-2">
              <Button variant={tab === 'list' ? 'primary' : 'secondary'} size="sm" aria-pressed={tab === 'list'} onClick={() => show('list')}>
                Ma liste ({lessons.length})
              </Button>
              <Button variant={tab === 'archived' ? 'primary' : 'secondary'} size="sm" aria-pressed={tab === 'archived'} onClick={() => show('archived')}>
                Archivées ({archived.length})
              </Button>
            </div>
            {/* Le focus y va par programme après un geste : une `section` n'a alors pas de cadre (globals.css). */}
            {outcome ? (
              <section ref={outcomeRef} tabIndex={-1} role="status" className="rounded-card bg-kelp-soft px-3 py-2 font-medium text-ink">
                {outcome}
              </section>
            ) : null}
            {shown.length === 0 ? (
              <p className="text-ink-soft">
                {tab === 'list' ? 'Aucune leçon dans la liste.' : 'Aucune leçon archivée. Les leçons archivées attendent ici qu’on les ressorte.'}
              </p>
            ) : (
              <fieldset aria-describedby={hintId}>
                <legend className="sr-only">{listLabel}</legend>
                <p id={hintId} className="text-sm text-ink-soft">
                  Choisis une ou plusieurs leçons. Un parent confirme avec son code.
                </p>
                <label className="tap mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-btn pr-2 text-sm font-semibold text-ink">
                  <span className="relative grid size-11 shrink-0 place-items-center">
                    <input
                      type="checkbox"
                      className="tap peer absolute inset-0 size-full cursor-pointer opacity-0"
                      checked={all}
                      ref={(input) => { if (input) input.indeterminate = chosen.length > 0 && !all; }}
                      onChange={() => setSelected(all ? new Set() : new Set(shown.map((lesson) => lesson.lessonId)))}
                    />
                    <Box checked={all} mixed={chosen.length > 0} />
                  </span>
                  <span>Tout choisir ({shown.length})</span>
                </label>
                <ul aria-label={listLabel} className="divide-y divide-line border-t border-line">
                  {shown.map((lesson) => {
                    const subject = SUBJECTS[lesson.subjectBridgeColor];
                    const status = statusFor(lesson.lessonId);
                    const checked = selected.has(lesson.lessonId);
                    return (
                      <li key={lesson.lessonId}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-btn py-1.5 pr-1 hover:bg-accent-soft sm:gap-3">
                          <span className="relative grid size-11 shrink-0 place-items-center">
                            <input
                              type="checkbox"
                              className="tap peer absolute inset-0 size-full cursor-pointer opacity-0"
                              checked={checked}
                              onChange={() => toggle(lesson.lessonId)}
                            />
                            <Box checked={checked} />
                          </span>
                          <span aria-hidden="true" style={{ backgroundColor: subject.soft, color: subject.color }}
                            className="grid size-8 shrink-0 place-items-center rounded-full [&>svg]:size-4">{subject.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold leading-tight text-ink">{lessonHeading(lesson).main}</span>
                            <span className="block text-sm text-ink-soft">
                              {subjectNameOf(lesson.subjectBridgeColor, lesson.subjectLabel, true)}{lesson.part && ` · ${partLabel(lesson.part)}`}{status && ` · ${status}`}
                            </span>
                            <AddedDate kind="lesson" iso={createdAt?.get(lesson.lessonId)} />
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
