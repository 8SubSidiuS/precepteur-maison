'use client';

/**
 * Clavier du code parent (4 chiffres) et création du code en deux saisies. Partagé par la porte de
 * l'Espace Parents (`ParentGate`) et par l'écran qui suit la restauration d'un profil dans /bienvenue :
 * un profil retrouvé ne laisse jamais l'Espace Parents ouvert au premier venu, qui choisirait le code.
 * Le pavé sert aussi, dans une feuille (`variant="inline"`), aux gestes de l'espace enfant qui demandent le code (ranger ou
 * supprimer des leçons) : il ne remplace alors pas la page et n'ouvre pas l'Espace Parents.
 */

import Link from 'next/link';
import { ArrowLeft, Lock } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { cn } from '@/ui/cn';
import { waitLabel } from '@/ui/lib/parentAttempts';

export function PinPad({
  title,
  lead,
  onComplete,
  error,
  waitUntil = null,
  backLink = true,
  variant = 'page',
}: {
  title: string;
  lead: string;
  onComplete: (pin: string) => void;
  error?: string | null;
  /**
   * Instant avant lequel le pavé n'accepte plus de code (trop de codes faux de suite, voir `parentAttempts`). Le pavé le dit, compte
   * les secondes à l'écran, ignore les touches, et annonce qu'on peut réessayer.
   */
  waitUntil?: number | null;
  /** « Retour à l'espace enfant » : absent quand le code doit être choisi avant d'y arriver. */
  backLink?: boolean;
  /**
   * `page` : le pavé remplace la page (repère « main », titre de niveau 1). `inline` : le pavé est posé dans une feuille qui porte
   * déjà son titre ; il devient un groupe nommé par `title`, sans repère « main » ni lien de retour.
   */
  variant?: 'page' | 'inline';
}) {
  const [digits, setDigits] = useState('');
  // Le pavé remplace toute la page (« Verrouiller », première ouverture, passage de « Créer le code » à « Confirmer ») : la touche ou
  // le bouton qui avait le focus a disparu, et le focus tombait sur la page. Il va au repère « main » du pavé, dont le titre
  // (« Espace parents », « Confirmer le code ») est alors annoncé, et Tab repart du pavé.
  const frame = useRef<HTMLElement>(null);
  // Un repère « main » sans nom est annoncé « main » et rien d'autre : le titre n'est lu que s'il le nomme.
  const titleId = useId();
  useEffect(() => {
    frame.current?.focus({ preventScroll: true });
  }, [title]);
  // Nombre de codes jugés : l'alerte est recréée à chaque essai (voir plus bas).
  const [judged, setJudged] = useState(0);
  // L'attente après trop de codes faux : l'heure qu'il est (au rythme d'une seconde tant que l'attente dure), et la durée annoncée
  // UNE fois (le compte à rebours, lui, est muet : une annonce par seconde serait insupportable).
  const [now, setNow] = useState(() => Date.now());
  const [announcedWait, setAnnouncedWait] = useState('');
  const waiting = waitUntil !== null && now < waitUntil;
  // L'attente vient de finir (elle a eu lieu dans cette visite) : on peut saisir de nouveau, et on le dit.
  const waitOver = waitUntil !== null && !waiting && announcedWait !== '';
  // Une touche est jugée à l'instant où elle arrive, d'après l'échéance et l'heure. Recopier `waiting` dans un effet passif ne
  // suffisait pas : React 19 rend la main au navigateur après l'affichage et ne passe ces effets qu'à la tâche suivante. Un code
  // tapé dès « Vous pouvez saisir le code de nouveau » était ignoré, chiffre par chiffre. Et `now`, qui ne suit l'heure qu'une
  // fois par seconde, refusait des touches jusqu'à une seconde après l'échéance. Seule l'échéance est recopiée, par un effet de
  // mise en page : il passe avant que le nouvel affichage soit visible.
  const waitUntilRef = useRef(waitUntil);
  useLayoutEffect(() => {
    waitUntilRef.current = waitUntil;
  });
  const waitingAt = useCallback((at: number) => waitUntilRef.current !== null && at < waitUntilRef.current, []);
  useEffect(() => {
    if (waitUntil === null) return;
    const start = Date.now();
    setNow(start);
    setAnnouncedWait(waitLabel(waitUntil - start));
    // Les touches deviennent inactives : celle qui avait le focus (le 4e chiffre du cinquième code) le perdrait, au profit de la page.
    // Le focus va au repère du pavé, dont le titre est lu ; l'alerte d'attente suit.
    frame.current?.focus({ preventScroll: true });
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= waitUntil) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waitUntil]);
  // Les chiffres saisis vivent aussi dans une référence mise à jour sur-le-champ : un écouteur de clavier qui lisait l'état
  // de son dernier rendu perdait un chiffre quand deux touches arrivaient avant que React ait réaffiché (page chargée,
  // appareil lent) : « 5821 » devenait « 821 » et le bon code était refusé.
  const typed = useRef('');
  const latestOnComplete = useRef(onComplete);
  useEffect(() => {
    latestOnComplete.current = onComplete;
  });
  // Le 4e chiffre s'affiche une fraction de seconde avant que le code soit jugé. Pendant ce temps, rien d'autre ne compte : un
  // 5e chiffre (touche tenue, frappe rapide) jugeait le même code une 2e fois, et « Effacer » laissait juger un code effacé.
  const judging = useRef<number | null>(null);
  const add = useCallback((digit: string) => {
    const at = Date.now();
    if (judging.current !== null || waitingAt(at)) return;
    const next = (typed.current + digit).slice(0, 4);
    typed.current = next;
    setDigits(next);
    // L'attente est finie, mais le compte à rebours ne l'a peut-être pas encore vue : l'affichage suit la touche acceptée.
    if (waitUntilRef.current !== null) setNow(at);
    if (next.length === 4) {
      judging.current = window.setTimeout(() => {
        judging.current = null;
        typed.current = '';
        setDigits('');
        setJudged((n) => n + 1);
        latestOnComplete.current(next);
      }, 120);
    }
  }, [waitingAt]);
  const erase = useCallback(() => {
    if (judging.current !== null || waitingAt(Date.now())) return;
    typed.current = typed.current.slice(0, -1);
    setDigits(typed.current);
  }, [waitingAt]);

  // Le pavé disparaît (retour à l'espace enfant, autre écran) avant la fin du délai : plus de code à juger.
  useEffect(
    () => () => {
      if (judging.current !== null) window.clearTimeout(judging.current);
    },
    []
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Cmd/Ctrl + 1 (changer d'onglet), Alt + chiffre… sont des raccourcis du navigateur ; une touche tenue répète le même
      // chiffre quatre fois (« 1111 ») : ni l'un ni l'autre n'est un chiffre du code.
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // Règle d'interaction A.5 : sur un clavier AZERTY, la rangée du haut donne « & é " ' » sans Maj. Elles valent « 1 2 3 4 » ici
      // comme dans la rencontre (où le parent a choisi son code avec ces touches), sinon le code créé ne s'ouvrait plus au clavier.
      const { translatedChar } = translateAzertyTopRowToDigit(e.key);
      if (/^[0-9]$/.test(translatedChar) && !e.repeat) add(translatedChar);
      if (e.key === 'Backspace') erase();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [add, erase]);

  const inline = variant === 'inline';
  const pad = (
    <>
      <div className="pin-instructions">
        <Lock className={cn('mx-auto text-ink-soft', inline ? 'size-6' : 'size-7')} />
        {inline
          ? <p id={titleId} className="mt-2 font-semibold text-ink">{title}</p>
          : <h1 id={titleId} className="mt-3 text-[1.5rem] text-ink">{title}</h1>}
        <p className="mt-1 text-[0.92rem] text-ink-soft">{lead}</p>
        <div className="mt-5 flex justify-center gap-3">
          {/* Un lecteur d'écran annonce le TEXTE qui change dans une zone « status », pas son libellé : le nombre de chiffres
              est donc écrit dedans (0 et 1 sont au singulier en français : « 1 chiffre saisi »), les pastilles restent muettes. */}
          <span role="status" className="sr-only">
            {waitOver ? 'Vous pouvez saisir le code de nouveau. ' : ''}
            {digits.length} {digits.length > 1 ? 'chiffres saisis' : 'chiffre saisi'} sur 4
          </span>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              aria-hidden="true"
              // `data-pin-dot` : en contraste élevé (forced-colors), le fond d'une pastille pleine est remplacé par celui de la page ;
              // globals.css lui rend une couleur du système pour qu'on voie combien de chiffres sont saisis.
              data-pin-dot={i < digits.length ? 'filled' : 'empty'}
              className={cn('size-4 rounded-full border-2 border-ink-faint', i < digits.length && 'border-accent bg-accent')}
            />
          ))}
        </div>
        {/* Le texte d'un second refus est le même que celui du premier : un lecteur d'écran ne ré-annonce pas un élément qui
            reste en place avec le même texte. `key` recrée l'alerte à chaque code jugé, donc chaque essai est annoncé. */}
        {error && !waiting ? (
          <p key={judged} role="alert" className="mt-3 text-[0.88rem] font-medium text-hint">
            {error}
          </p>
        ) : null}
        {/* Trop de codes faux de suite : l'attente est dite une fois (alerte), le compte à rebours est visible mais muet, et la fin de
            l'attente est annoncée (zone d'état) : le pavé ne reste pas inerte sans que personne sache pourquoi ni pour combien de temps. */}
        {waiting && waitUntil !== null ? (
          <>
            <p key={waitUntil} role="alert" className="mt-3 text-[0.88rem] font-medium text-hint">
              Trop de codes incorrects de suite. Patientez {announcedWait} avant de réessayer.
            </p>
            <p aria-hidden="true" className="mt-1 text-[0.85rem] text-ink-soft">
              Encore {waitLabel(waitUntil - now)}
            </p>
          </>
        ) : null}
        {waitOver ? (
          <p aria-hidden="true" className="mt-3 text-[0.88rem] text-ink-soft">
            Vous pouvez saisir le code de nouveau.
          </p>
        ) : null}
      </div>
      <div className="pin-keys mt-5 grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((key, i) =>
          key === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              aria-label={key === '⌫' ? 'Effacer' : key}
              disabled={waiting}
              onClick={() => (key === '⌫' ? erase() : add(key))}
              className="tap cursor-pointer rounded-btn border border-line bg-raised text-[1.2rem] font-semibold text-ink hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              {key}
            </button>
          )
        )}
      </div>
      {backLink && !inline ? (
        <Link href="/" className="mt-5 inline-flex items-center gap-1 text-[0.88rem] text-ink-soft hover:text-ink">
          <ArrowLeft className="size-4" /> Retour à l’espace enfant
        </Link>
      ) : null}
    </>
  );

  if (inline) {
    // Une `section` qui reçoit le focus par programme n'a pas de cadre (globals.css), comme le repère « main » de la page.
    return (
      <section ref={frame} role="group" tabIndex={-1} aria-labelledby={titleId} className="mx-auto w-full max-w-sm text-center">
        {pad}
      </section>
    );
  }

  return (
    <main ref={frame} id="contenu" tabIndex={-1} aria-labelledby={titleId} className="pin-page flex min-h-dvh items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-7 text-center shadow-lift">
        {pad}
      </div>
    </main>
  );
}

/**
 * Création du code parent : une saisie, puis sa confirmation (deux codes différents : on recommence).
 * `onCreated` reçoit le code ; c'est à l'appelant de l'enregistrer.
 */
export function ParentCodeCreation({
  onCreated,
  // Dit avant de choisir, pas seulement dans les Réglages : un code oublié ne se retrouve pas.
  lead = 'Choisissez 4 chiffres pour protéger l’Espace Parents, et notez-les en lieu sûr. Précepteur ne pourra pas vous les redonner. En cas d’oubli, il faudra effacer tout ce qui est sur cet appareil.',
  backLink = true,
}: {
  onCreated: (pin: string) => void;
  lead?: string;
  backLink?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return draft === null ? (
    <PinPad
      title="Créer le code parent"
      lead={lead}
      error={error}
      backLink={backLink}
      onComplete={(pin) => {
        setDraft(pin);
        setError(null);
      }}
    />
  ) : (
    <PinPad
      title="Confirmer le code"
      lead="Saisissez à nouveau les 4 chiffres."
      error={error}
      backLink={backLink}
      onComplete={(pin) => {
        if (pin === draft) {
          onCreated(pin);
        } else {
          setDraft(null);
          setError('Les deux codes ne correspondent pas. Recommencez.');
        }
      }}
    />
  );
}
