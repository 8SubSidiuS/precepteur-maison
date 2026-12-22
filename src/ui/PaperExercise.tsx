'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useHomeworkPhone } from './paper/HomeworkPhone';
import { PhoneCode, receivePhoto, type CameraCode } from './paper/PhoneCode';
import { Camera, ImagePlus, QrCode } from 'lucide-react';
import { z } from 'zod';
import { paperFeedback, type PaperFeedback, type PaperTarget } from '@/shared/paper';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Sheet } from './kit';
import { PhotoFraming } from './lecons/PhotoFraming';
import { photograph } from './lecons/photograph';
import { useToolDraft } from './outils/useToolDraft';
import { requestCorrection } from './requestCorrection';

type Props = {
  target: PaperTarget;
  onOpen?: (open: boolean) => void;
  onReviewed?: (status: PaperFeedback['status']) => void;
  onFinish?: (status: PaperFeedback['status'], improved: boolean) => void;
  includeGivens?: boolean;
  disabled?: boolean;
  review?: boolean;
  saveFailed?: boolean;
};

const labels = {
  solide: 'Bien compris',
  incomplet: 'Une partie à compléter',
  erreur: 'Un point à reprendre',
  formulation: 'Une phrase à préciser',
  incertain: 'À vérifier avec un adulte',
  reprendre: 'Reprends la photo',
};
const history = z.array(paperFeedback).max(3);
const validHistory = (data: unknown): data is PaperFeedback[] => history.safeParse(data).success;
const none: PaperFeedback[] = [];

function Advice({ result, image }: { result: PaperFeedback; image?: string }) {
  const [markers, show] = useState(true);
  const badge = (i: number) => (
    <span
      aria-hidden
      className={
        'grid size-7 shrink-0 place-items-center rounded-full border-2 border-white text-sm font-bold text-white shadow ' +
        (result.marks[i].kind === 'acquis' ? 'bg-teal-800' : 'bg-amber-900')
      }
    >
      {i + 1}
    </span>
  );
  return (
    <div className={image ? 'paper-comparison grid items-start gap-2' : ''}>
      {image && (
        <div className="min-w-0 text-center">
          <div className="relative mx-auto w-fit max-w-full">
            <img
              src={image}
              alt="Ma réponse sur papier"
              className="block max-h-[39dvh] max-w-full rounded-lg"
            />
            {markers &&
              result.marks.map((m, i) => (
                <span
                  key={i}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: 'clamp(.875rem, ' + m.x + '%, 100% - .875rem)',
                    top: 'clamp(.875rem, ' + m.y + '%, 100% - .875rem)',
                  }}
                >
                  {badge(i)}
                </span>
              ))}
          </div>
          {!!result.marks.length && (
            <button type="button" className="tap text-sm underline" onClick={() => show(!markers)}>
              {markers ? 'Cacher' : 'Afficher'} les numéros
            </button>
          )}
        </div>
      )}
      <div className="paper-advice flex min-w-0 flex-col gap-3">
        <strong className="block text-lg" role="status">
          {labels[result.status]}
        </strong>
        <p>{result.explanation}</p>
        {!!result.marks.length && (
          <ol className="space-y-2">
            {result.marks.map((m, i) => (
              <li key={i} className="flex items-start gap-2">
                {image && badge(i)}
                <span>
                  <strong>{m.kind === 'acquis' ? 'Réussi' : 'À revoir'}</strong> · {m.label}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="rounded-btn bg-cap-soft p-3">{result.hint}</p>
        <p className="text-sm text-ink-soft">
          Codex peut se tromper. {image && !!result.marks.length && 'Les numéros sur la photo sont placés à peu près. '}Compare ce conseil avec ce que tu as écrit ou dessiné.
        </p>
      </div>
    </div>
  );
}

export function PaperExercise(props: Props) {
  const profile = useFamilyStore(selectActiveProfile);
  if (!profile || profile.demo || !isSyncChildKey(profile.syncChildKey)) return null;
  return (
    <PaperPanel
      key={JSON.stringify([profile.id, profile.syncChildKey, props.target])}
      child={profile.syncChildKey}
      {...props}
    />
  );
}

function PaperPanel({
  child,
  target,
  onOpen,
  onFinish,
  onReviewed,
  includeGivens,
  disabled,
  review,
  saveFailed,
}: Props & { child: string }) {
  const phoneSession = useHomeworkPhone();
  const association = 'missionId' in target ? phoneSession : undefined;
  const key =
    'missionId' in target
      ? 'devoir/' + target.missionId + '/' + target.step
      : 'lecon/' + target.lessonId + '/' + target.revision + '/' + JSON.stringify(target.question);
  // Seul le conseil suit le profil. Le fichier, l'original et le cadrage disparaissent à la fermeture.
  const [previous, save] = useToolDraft(key + '/papier', none, validHistory);
  const [open, setOpen] = useState(false);
  const [handheld, setHandheld] = useState(false);
  const [code, display] = useState<CameraCode>();
  const [ready, allow] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, say] = useState('');
  const hadDifficulty = useRef(false);
  const [result, setResult] = useState<PaperFeedback>();
  const [original, source] = useState('');
  const [image, preview] = useState('');
  const [framing, frame] = useState(false);
  const [confirmed, confirm] = useState(false);
  const running = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const openCallback = useRef(onOpen);
  useLayoutEffect(() => {
    openCallback.current = onOpen;
  });
  useLayoutEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    if (open) return () => openCallback.current?.(false);
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    for (const selector of ['.sheet-content', '.sheet-frame']) {
      const area = panel.current.closest(selector);
      if (area) area.scrollTop = 0;
    }
    panel.current.focus({ preventScroll: true });
  }, [open, code, image, framing, result]);

  function reset() {
    source('');
    preview('');
    setResult(undefined);
    frame(false);
    confirm(false);
    say('');
  }
  function stopPhone() {
    running.current?.abort();
    running.current = null;
    display(undefined);
    say('');
    setBusy('');
  }
  function close() {
    stopPhone();
    reset();
    setBusy('');
    allow(false);
    setOpen(false);
  }
  async function run(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (running.current || disabled) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(label);
    say('');
    try {
      await action(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) {
        if (e === 410) {
          say('Ce code a expiré. Choisis à nouveau « Utiliser un téléphone » pour en créer un autre.');
          return;
        }
        if (e === 403 || e === 409) allow(false);
        say(
          e === 429
            ? 'Codex est occupé. Attends un peu avant de réessayer.'
            : e === 403 || e === 409
              ? 'Tu ne peux plus envoyer de photo pour le moment. Demande à un adulte de vérifier l’autorisation.'
              : e === 422
                ? 'Cadre uniquement ta réponse, sans nom. Reprends une photo bien nette.'
                : 'La correction n’est pas disponible. Tu peux réessayer ou continuer sans photo.',
        );
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy('');
      }
    }
  }
  function start() {
    setHandheld(!!window.matchMedia?.('(pointer: coarse) and (max-width: 48rem)')?.matches);
    setOpen(true);
    onOpen?.(true);
    if (association?.link) {
      phone();
      return;
    }
    void run('Je vérifie si tu peux envoyer ta feuille…', async (signal) => {
      const data = await requestCorrection({ child, paper: target }, signal);
      if (signal.aborted) return;
      if (data.allowed === true) allow(true);
      else say('La correction sur photo n’est pas activée pour cet exercice. Vérifie avec un adulte.');
    });
  }
  function pick(file?: File) {
    if (!file) return;
    void run('Je vérifie la netteté…', async (signal) => {
      try {
        const value = await photograph(file);
        if (!signal.aborted) {
          reset();
          source(value);
          preview(value);
        }
      } catch (e) {
        if (!signal.aborted)
          say(
            e instanceof Error && !(e instanceof DOMException)
              ? e.message
              : 'Je n’arrive pas à ouvrir cette photo. Essaie avec une autre photo.',
          );
      }
    });
  }
  async function correct(jpeg: string, signal: AbortSignal) {
    const data = await requestCorrection(
      { child, paper: target, submission: { jpeg, confirmed: true } },
      signal,
    );
    if (signal.aborted) return;
    const feedback = paperFeedback.parse(data.feedback);
    setResult(feedback);
    if (feedback.status !== 'reprendre') {
      save((old) => [feedback, ...old].slice(0, 3));
      if (['erreur','incomplet','formulation'].includes(feedback.status)) hadDifficulty.current = true;
      onReviewed?.(feedback.status);
    }
  }
  function send() {
    if (!confirmed || !ready || !image || framing || result) return;
    void run('Codex regarde ta feuille…', (signal) => correct(image, signal));
  }
  function phone(retry = false) {
    if ((!ready && !association?.link) || (!retry && (image || result))) return;
    allow(true);
    void run(association?.link ? 'Je retrouve le téléphone…' : 'Je prépare le QR code…', async (signal) => {
      try {
        association?.begin(stopPhone);
        const jpeg = await receivePhoto({ child, paper: target }, signal, display, association).finally(() =>
          association?.finish(stopPhone),
        );
        if (signal.aborted) return;
        source(jpeg);
        preview(jpeg);
        confirm(true);
        display(undefined);
        setBusy('Photo reçue. Codex regarde ta feuille…');
        await correct(jpeg, signal);
      } finally {
        if (!signal.aborted) display(undefined);
      }
    });
  }
  const input = (capture: boolean) => (
    <input
      hidden
      type="file"
      ref={capture ? camera : album}
      aria-label={capture ? 'Appareil photo' : 'Photo enregistrée'}
      accept="image/jpeg,image/png,image/webp"
      capture={capture ? 'environment' : undefined}
      onChange={(e) => {
        const f = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        pick(f);
      }}
    />
  );
  const usePhone = (
    <Button
      block
      variant={handheld ? 'ghost' : 'primary'}
      icon={<QrCode aria-hidden />}
      onClick={() => phone()}
    >
      {association?.link
        ? 'Reprendre sur le téléphone'
        : handheld
          ? 'Utiliser un autre téléphone'
          : 'Utiliser un téléphone'}
    </Button>
  );
  const title = result
    ? 'Ta correction'
    : code
      ? 'Avec ton téléphone'
      : image
        ? 'Vérifie la photo'
        : 'Ta feuille en photo';
  const actions = code ? (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button variant="secondary" onClick={stopPhone}>
        {code.paired ? 'Utiliser cet ordinateur' : 'Annuler le QR code'}
      </Button>
      {code.paired && association && (
        <Button variant="ghost" onClick={association.disconnect}>
          Déconnecter le téléphone
        </Button>
      )}
    </div>
  ) : result ? (
    <>
      {saveFailed && <p role="alert">Je n’ai pas pu enregistrer cette étape. Réessaie avant de quitter.</p>}
      <div className="paper-actions flex flex-wrap items-center justify-end gap-2">
        <Button
          variant={result.status === 'solide' ? 'secondary' : 'primary'}
          onClick={() => {
            reset();
            if (association?.link) phone(true);
          }}
        >
          {result.status === 'reprendre' ? (
            'Reprendre la photo'
          ) : (
            <>
              Je réessaie<span className="paper-qualifier"> sur papier</span>
            </>
          )}
        </Button>
        {result.status !== 'reprendre' && (
          <Button
            variant={result.status === 'solide' ? 'primary' : 'secondary'}
            disabled={disabled}
            onClick={() => onFinish ? onFinish(result.status, result.status === 'solide' && hadDifficulty.current) : close()}
          >
            {onFinish ? (
              <>
                Continuer<span className="paper-qualifier"> avec ma réponse sur papier</span>
              </>
            ) : review ? (
              'Retour à ma correction'
            ) : (
              'Retour à l’exercice'
            )}
          </Button>
        )}
      </div>
    </>
  ) : busy ? (
    <Button variant="ghost" onClick={close}>
      Arrêter
    </Button>
  ) : image && ready && !framing ? (
    <Button block className="paper-send" variant="primary" disabled={!confirmed || disabled} onClick={send}>
      Envoyer à Codex
    </Button>
  ) : null;
  return (
    <div className="min-w-0 space-y-2 print:hidden" data-study-document>
      {review && previous[0] && <Advice result={previous[0]} />}
      <Button variant="secondary" disabled={disabled} icon={<Camera aria-hidden />} onClick={start}>
        {review && previous.length ? 'Vérifier une nouvelle photo' : 'Vérifier ma feuille en photo'}
      </Button>
      <Sheet
        open={open}
        onClose={close}
        size={result || code || framing ? 'lg' : 'md'}
        title={title + ('missionId' in target ? ' · Étape ' + target.step : '')}
        footer={actions}
      >
        <div ref={panel} tabIndex={-1} className="space-y-3 outline-none">
          {code ? (
            <PhoneCode code={code} />
          ) : result ? (
            <Advice result={result} image={image} />
          ) : (
            ready && (
              <>
                {!image && !busy && <p>{includeGivens ? 'Cadre ta réponse et les données de cet exercice, sans nom ni autre question.' : 'Pose ta feuille à plat. Cadre seulement ta réponse, sans ton nom.'}</p>}
                {image && !framing && (
                  <img
                    src={image}
                    className="mx-auto max-h-[32dvh] max-w-full rounded-lg"
                    alt="Vérifie ce qui sera envoyé"
                  />
                )}
                {framing && (
                  <PhotoFraming
                    source={original}
                    onCancel={() => frame(false)}
                    onApply={(value) => {
                      preview(value);
                      frame(false);
                      confirm(false);
                    }}
                  />
                )}
                {!busy && !framing && (
                  <>
                    {input(true)}
                    {input(false)}
                    {image ? (
                      <div className="paper-actions flex flex-wrap items-center justify-center gap-2">
                        <Button
                          variant="secondary"
                          onClick={() => {
                            frame(true);
                            confirm(false);
                          }}
                        >
                          Recadrer ou tourner
                        </Button>
                        <Button variant="ghost" onClick={reset}>
                          Changer de photo
                        </Button>
                      </div>
                    ) : (
                      <>
                        {!handheld && usePhone}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            block={handheld}
                            variant={handheld ? 'primary' : 'secondary'}
                            icon={<Camera aria-hidden />}
                            onClick={() => camera.current?.click()}
                          >
                            Prendre une photo
                          </Button>
                          <Button
                            block={handheld}
                            variant={handheld ? 'secondary' : 'ghost'}
                            icon={<ImagePlus aria-hidden />}
                            onClick={() => album.current?.click()}
                          >
                            Choisir une photo
                          </Button>
                        </div>
                        {handheld && usePhone}
                      </>
                    )}
                    {image && (
                      <>
                        <label className="flex min-h-11 items-center gap-3">
                          <input
                            type="checkbox"
                            className="size-5 shrink-0"
                            checked={confirmed}
                            onChange={(e) => confirm(e.target.checked)}
                          />
                          Seul mon exercice est visible, sans nom, visage ni information personnelle.
                        </label>
                        <p className="text-sm">
                          Codex va corriger ta feuille. Codex est une intelligence artificielle de l’entreprise OpenAI.
                          OpenAI recevra la photo et la consigne. Précepteur garde les conseils, mais pas la photo.
                        </p>
                      </>
                    )}
                  </>
                )}
              </>
            )
          )}
          {!code && (message || busy) && <p role="status">{message || busy}</p>}
        </div>
      </Sheet>
      {previous.slice(review || (result && result.status !== 'reprendre') ? 1 : 0).map((entry, i) => (
        <details className="child-options" key={i}>
          <summary>{i ? 'Conseil plus ancien' : 'Relire le conseil précédent'}</summary>
          <Advice result={entry} />
        </details>
      ))}
    </div>
  );
}
