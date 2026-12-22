'use client';

import { RotateCw } from 'lucide-react';
import { useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import type { PointingDeviceType } from '@/engines/hardware-ergonomics/pointer-detector';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { sanitizePin } from '@/ui/bienvenue/catalog';
import { Button, ButtonLink, Segmented } from '@/ui/kit';
import { Callout, LiveNote, Section, useLiveMessage } from '../blocks';
import { TextField } from '../fields';
import { de } from '@/ui/text';
import { RENCONTRE_PARENT_DUREE } from '@/ui/bienvenue/duree';
import { useChildLabel } from '@/ui/childLabel';
import { PIN_FIELD, pastedCodeProblem } from '@/ui/lib/codeField';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { clearWrongCodes, recordWrongCode, remainingWaitMs, waitLabel } from '@/ui/lib/parentAttempts';

/** Trackpad ou souris : la taille minimale des zones à cliquer en dépend. */
export function PointerSection() {
  const device = usePrecepteurStore((s) => s.pointingDevice);
  const size = usePrecepteurStore((s) => s.minTargetSizePx);
  const setDevice = usePrecepteurStore((s) => s.setPointingDeviceManual);
  const manual = usePrecepteurStore((s) => s.pointingDeviceManuallySet);
  const enableAuto = usePrecepteurStore((s) => s.enablePointingDeviceAutoDetection);

  return (
    <Section
      id="pointeur"
      title="Pavé tactile ou souris"
      lead="Précepteur devine tout seul si vous utilisez une souris ou le pavé tactile de l’ordinateur. S’il se trompe, choisissez ici : avec le pavé tactile, les boutons sont plus grands. Votre enfant peut aussi le changer lui-même, dans « Mon confort » : ce réglage est partagé avec lui, et le dernier qui le change l’emporte."
    >
      <Segmented<PointingDeviceType | 'AUTO'>
        label="Pavé tactile ou souris"
        value={manual ? device : 'AUTO'}
        onChange={(value) => (value === 'AUTO' ? enableAuto() : setDevice(value))}
        options={[
          { value: 'AUTO', label: 'Détection automatique' },
          { value: 'TRACKPAD_INTERNAL', label: 'Pavé tactile de l’ordinateur' },
          { value: 'EXTERNAL_MOUSE', label: 'Souris' },
        ]}
      />
      <p className="text-[0.85rem] text-ink-soft">Taille de base des zones à cliquer : {size} pixels. Dans les devoirs, elles s’agrandissent avec le pavé tactile, ou si les clics manquent leur cible.</p>
    </Section>
  );
}

/** Changer le code à 4 chiffres de l’Espace Parents (stocké seulement sur cet appareil, commun à tous les enfants). */
export function ParentCodeSection() {
  const parentPin = useFamilyStore((s) => s.parentPin);
  const setParentPin = useFamilyStore((s) => s.setParentPin);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Nombre d'essais : une alerte au texte identique à la précédente (même code actuel faux) est recréée, donc ré-annoncée.
  const [attempts, setAttempts] = useState(0);
  const done = useLiveMessage();

  const isCode = (value: string) => /^[0-9]{4}$/.test(value);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    done.clear();
    setAttempts((n) => n + 1);
    // Ce formulaire demande le code actuel : il compte dans les mêmes codes faux de suite que le pavé de la porte (sinon il servait à
    // essayer des codes sans limite, une fois l'Espace Parents ouvert par un autre).
    const wait = remainingWaitMs();
    if (wait > 0) return setError(`Trop de codes incorrects de suite. Patientez ${waitLabel(wait)} avant de réessayer.`);
    if (current !== parentPin) {
      const { waitMs } = recordWrongCode();
      return setError(
        waitMs > 0
          ? `Le code actuel est incorrect. Trop de codes incorrects de suite : patientez ${waitLabel(waitMs)} avant de réessayer.`
          : 'Le code actuel est incorrect.'
      );
    }
    clearWrongCodes();
    if (!isCode(next)) return setError('Le nouveau code doit comporter exactement 4 chiffres.');
    if (next !== confirm) return setError('Les deux saisies du nouveau code ne correspondent pas.');
    setParentPin(next);
    setError(null);
    setCurrent('');
    setNext('');
    setConfirm('');
    done.say('Code modifié. Il vous sera demandé au prochain déverrouillage.');
  };

  // Les champs ne gardent que des chiffres (`sanitizePin`) : la rangée du haut d'un clavier AZERTY sans Maj (« & é " ' ») en fait
  // « 1 2 3 4 », comme sur le pavé qui ouvre l'espace et dans la rencontre. Un code COLLÉ avec des symboles n'est pas traduit de
  // la même façon (un « - » collé n'est pas un « 6 ») : il est refusé, avec l'explication.
  const refusePastedSymbols = (event: ClipboardEvent<HTMLInputElement>) => {
    const problem = pastedCodeProblem(event.clipboardData.getData('text'));
    if (!problem) return;
    event.preventDefault();
    setAttempts((n) => n + 1);
    setError(problem);
  };
  const codeProps = { ...PIN_FIELD, onPaste: refusePastedSymbols };
  // Corriger la saisie efface le message qui la visait (« Le code actuel est incorrect. » restait affiché sous un code déjà retapé).
  const edit = (set: (value: string) => void, raw: string) => {
    set(sanitizePin(raw));
    setError(null);
  };

  return (
    <Section
      id="code"
      title="Code parent"
      lead="Il protège l’Espace Parents, sur cet appareil seulement. Il est redemandé après 20 minutes sans activité, et dès que l’Espace enfant s’ouvre. Appuyez sur « Verrouiller » en partant : sinon, le navigateur peut rouvrir cette page sans demander le code."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TextField label="Code actuel" value={current} onChange={(e) => edit(setCurrent, e.target.value)} {...codeProps} />
          <TextField label="Nouveau code" value={next} onChange={(e) => edit(setNext, e.target.value)} {...codeProps} />
          <TextField label="Confirmer le nouveau code" value={confirm} onChange={(e) => edit(setConfirm, e.target.value)} {...codeProps} />
        </div>
        {error ? (
          <p key={attempts} role="alert" className="text-[0.88rem] font-medium text-hint">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="secondary" disabled={!current || !next || !confirm}>
            Changer le code
          </Button>
          <LiveNote message={done.message} />
        </div>
        <Callout>
          <p>
            Précepteur ne peut pas vous redonner le code parent à quatre chiffres. Si vous l’oubliez, vous ne pourrez plus ouvrir
            l’Espace Parents ici. Il faudra effacer les données de ce site dans les réglages du navigateur, et tout ce qui est sur cet
            appareil disparaîtra. Gardez donc un fichier de sauvegarde par enfant (« Sauvegarde », plus bas).
          </p>
          <p className="pt-2">
            Le code famille est différent : il relie vos appareils. Pour le récupérer, ouvrez « Appareils de la famille »,
            puis « Je n’ai plus le code famille ». Confirmez avec votre clé d’accès : votre empreinte, votre visage ou le code de votre
            téléphone.
          </p>
        </Callout>
      </form>
    </Section>
  );
}

/** Refaire la rencontre : l’accueil de l’enfant se rejoue, sans rien effacer. */
export function WelcomeSection() {
  const childName = useChildLabel();
  const restart = useProfileStore((s) => s.restartWelcome);
  const [confirming, setConfirming] = useState(false);
  const [restarted, setRestarted] = useState(false);
  const note = useLiveMessage();
  const askRestart = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askRestart);

  return (
    <Section
      id="rencontre"
      title="Refaire la rencontre"
      lead={`La rencontre, c’est l’accueil du premier jour. Elle recommencera à la prochaine visite ${de(childName)} : d’abord vos réglages de parent (${RENCONTRE_PARENT_DUREE}), puis ${childName} choisit son compagnon et ses préférences. Son profil et sa progression sont conservés.`}
    >
      {restarted ? (
        <div className="flex flex-wrap items-center gap-3">
          <ButtonLink href="/bienvenue" variant="secondary" size="sm">
            L’ouvrir maintenant
          </ButtonLink>
        </div>
      ) : confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p id="restart-welcome-question" className="mr-2 text-[0.9rem] text-ink">
            Relancer l’accueil {de(childName)} ?
          </p>
          <Button
            variant="secondary"
            icon={<RotateCw />}
            onClick={() => {
              restart();
              setRestarted(true);
              note.say(`La rencontre recommencera à la prochaine visite ${de(childName)}. Elle commencera par vos réglages de parent.`);
            }}
          >
            Oui, relancer
          </Button>
          <Button variant="ghost" aria-describedby="restart-welcome-question" onClick={() => setConfirming(false)} autoFocus>
            Annuler
          </Button>
        </div>
      ) : (
        <Button ref={askRestart} variant="secondary" icon={<RotateCw />} onClick={() => setConfirming(true)}>
          Refaire la rencontre
        </Button>
      )}
      {/* Une zone d'annonce toujours en place : créée avec son texte au « Oui, relancer », elle ne serait pas annoncée de façon fiable. */}
      <LiveNote message={note.message} className="min-h-0" />
    </Section>
  );
}
