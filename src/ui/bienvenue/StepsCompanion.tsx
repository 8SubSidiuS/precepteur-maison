'use client';

/**
 * Rencontre, chapitre 1 : le compagnon apparaît, l'enfant choisit la couleur de son écharpe, lui donne un nom
 * (première appropriation, comme dans Finch), puis lui dit bonjour en écrivant son prénom
 * (mesure furtive de la vitesse de frappe, sans rien afficher).
 */

import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { ReadingGroup } from '@/ui/moi/ComfortGroups';
import { useAgeUi, useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Button, Companion, ReadAloudButton } from '@/ui/kit';
import { COMPANION_NAME_MAX, COMPANION_NAME_SUGGESTIONS, DEFAULT_COMPANION_NAME, isCatalogCompanionName } from './catalog';
import { ColorSwatches } from './ColorSwatches';
import { RENCONTRE_DUREE } from './duree';
import { StepScreen } from './MeetingFrame';
import type { StealthMeasures } from './stealth';

export interface NavProps {
  next: () => void;
  back?: () => void;
}

const INPUT =
  'tap w-full rounded-btn border-2 border-line bg-raised px-4 text-[1.1rem] text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none';

/**
 * La première rencontre découvre Cap au bord du lac. Le fondu respecte le réglage de mouvement.
 */
function Appear({ children }: { children: ReactNode }) {
  const tokens = useMotionTokens();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={tokens.calm ? { duration: 0 } : { duration: tokens.base, delay: 0.1 }}
    >
      {children}
    </motion.div>
  );
}

export function SalutStep({ next, onSkipAll }: { next: () => void; onSkipAll: () => void }) {
  const byAge = useByAge();
  const { band } = useAgeUi();
  const visible = useProfileStore((s) => s.companion.visible);
  const line = byAge({
    explorateur: 'Salut ! Je suis ton coéquipier. Je ne mets pas de notes : je t’aide.',
    aventurier: 'Salut ! Je suis ton coéquipier, pas un prof qui met des notes.',
    pilote: 'Salut. Je suis ton coéquipier, pas un prof qui met des notes.',
  });
  const goal = byAge({
    explorateur: 'On va essayer des aides pour tes devoirs. Tu me diras ce qui te convient.',
    aventurier: 'Mon but : te proposer des aides pour tes devoirs. Tu choisis celles qui te conviennent.',
    pilote: 'Mon but : te proposer des aides adaptées à ton travail. On peut les ajuster selon tes besoins.',
  });

  return (
    <StepScreen
      eyebrow={`Rencontre · ${RENCONTRE_DUREE}`}
      title={byAge({ explorateur: 'Coucou !', aventurier: 'On fait connaissance', pilote: 'Bienvenue' })}
      primary={{ label: 'C’est parti', iconRight: <ArrowRight />, onClick: next, sound: 'whoosh' }}
      onSkip={onSkipAll}
      skipLabel="Passer la rencontre"
    >
      <div className="flex flex-col items-center gap-5 py-2 text-center">
        {visible ? (
          <Appear>
            <Companion mood="joie" size={band === 'explorateur' ? 190 : 150} scene="moment" playground light="couchant" />
          </Appear>
        ) : null}
        <div className="max-w-lg space-y-3 rounded-card border border-line/70 bg-raised px-6 py-5 shadow-soft">
          <p className="font-display text-[1.35rem] leading-snug text-ink">{line}</p>
          <p className="text-ink-soft">{goal}</p>
          <ReadAloudButton text={`${line} ${goal}`} />
        </div>
        <details className="w-full max-w-lg rounded-btn border border-line px-4 py-2 text-left">
          <summary className="cursor-pointer py-2 font-semibold">Agrandir le texte ou couper en syllabes</summary>
          <ReadingGroup simple />
        </details>
        <p className="text-[0.88rem] text-ink-faint">Tu peux garder les choix proposés et les changer plus tard.</p>
      </div>
    </StepScreen>
  );
}

export function CouleurStep({ next, back }: NavProps) {
  const byAge = useByAge();
  const { band } = useAgeUi();
  const accent = useProfileStore((s) => s.companion.accent);
  const setCompanion = useProfileStore((s) => s.setCompanion);
  const speech = byAge({
    // Depuis le 2026-10-21 (Tome 13, D3) : le pelage de Cap est naturel ; la couleur choisie est celle de son écharpe (l'anneau du Hublot).
    explorateur: 'Voici mon écharpe ! Quelle couleur te plaît ?',
    aventurier: 'Voici mon écharpe. Quelle couleur te plaît ?',
    pilote: 'Choisis la couleur de mon anneau.',
  });

  return (
    <StepScreen
      title={byAge({ explorateur: 'Choisis la couleur de mon écharpe', aventurier: 'Choisis la couleur de mon écharpe', pilote: 'La couleur de mon anneau' })}
      speech={speech}
      speechText={speech}
      mood="joie"
      companionSize={band === 'explorateur' ? 150 : 120}
      primary={{ label: 'Garder cette couleur', onClick: next }}
      onBack={back}
    >
      <ColorSwatches
        label="Couleur du compagnon"
        value={accent}
        onChange={(next_) => setCompanion({ accent: next_ })}
        className="justify-center sm:justify-start"
      />
    </StepScreen>
  );
}

export function NomStep({ next, back }: NavProps) {
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();
  const current = useProfileStore((s) => s.companion.name);
  const setCompanion = useProfileStore((s) => s.setCompanion);
  const [name, setName] = useState(current || DEFAULT_COMPANION_NAME);
  const suggestions = [DEFAULT_COMPANION_NAME, ...COMPANION_NAME_SUGGESTIONS].slice(0, Math.max(3, maxChoices));

  const commit = () => {
    setCompanion({ name: name.trim() || DEFAULT_COMPANION_NAME });
    next();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    commit();
  };
  const speech = byAge({
    explorateur: 'Donne-moi un nom. Je m’appelle Cap, mais tu peux changer.',
    aventurier: 'Donne-moi un nom. Pour l’instant je m’appelle Cap, mais c’est toi qui décides.',
    pilote: 'Donne-moi un nom. Par défaut : Cap.',
  });

  return (
    <StepScreen
      title={byAge({ explorateur: 'Choisis mon nom', aventurier: 'Choisis mon nom', pilote: 'Mon nom' })}
      speech={speech}
      speechText={speech}
      mood="curieux"
      companionSize={110}
      primary={{ label: 'Valider ce nom', onClick: commit }}
      onBack={back}
      onSkip={name.trim() !== current ? next : undefined}
      skipLabel="Garder le nom d’avant"
      focusTitle={false}
    >
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="compagnon-nom" className="block font-medium text-ink">
          Son nom
        </label>
        <input
          id="compagnon-nom"
          value={name}
          maxLength={COMPANION_NAME_MAX}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setName(e.target.value)}
          className={INPUT}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Idées de noms">
          {suggestions.map((suggestion) => (
            <Button
              key={suggestion}
              variant={name.trim() === suggestion ? 'soft' : 'secondary'}
              size="md"
              onClick={() => setName(suggestion)}
            >
              {suggestion}
            </Button>
          ))}
        </div>
      </form>
    </StepScreen>
  );
}

/**
 * « Dis-moi bonjour » : le prénom a déjà été saisi par le parent, l'enfant n'a pas à le retaper. Il le voit
 * proposé et dit « C'est moi ! » (un clic, ou Entrée). Écrire son prénom reste possible, facultatif : c'est
 * seulement la mesure silencieuse du rythme de frappe, rien n'est affiché de ce qu'elle donne.
 */
export function BonjourStep({
  next,
  back,
  measures,
}: NavProps & { measures: StealthMeasures }) {
  const byAge = useByAge();
  const childName = useProfileStore((s) => s.childName).trim();
  const companionName = useProfileStore((s) => s.companion.name);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  // Cas rare (aucun prénom connu) : l'enfant doit alors l'écrire, une fois, pour que la suite puisse l'appeler.
  const nameKnown = childName.length > 0;

  // Mesure furtive n°1 : on note seulement le rythme des frappes, jamais le contenu.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length === 1 || event.key === 'Backspace') {
      measures.recordKey(event.key, typed.length);
    }
  };

  // Entrée, le bouton et le champ mènent tous ici : un geste a toujours un effet ou un message.
  const confirm = () => {
    if (!nameKnown) {
      const written = typed.trim();
      if (!written) {
        setMessage('Écris ton prénom ou choisis « Passer sans écrire ».');
        return;
      }
      useProfileStore.getState().setChildName(written);
      usePrecepteurStore.getState().setLearnerName(written);
    }
    next();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    confirm();
  };

  // La bulle dit d'abord son nom, puis invite l'enfant. Le nom est libre (l'enfant l'a peut-être tapé lui-même) : les voix
  // enregistrées ne connaissent que les noms proposés. Avec un autre nom, l'énoncé audio omet la phrase qui le dit
  // (le texte affiché ne change pas), pour que le reste soit quand même lu par la voix enregistrée.
  const nameLine = byAge({
    explorateur: `Moi, c’est ${companionName}.`,
    aventurier: `Moi, c’est ${companionName}.`,
    pilote: `${companionName}.`,
  });
  const askLine = nameKnown
    ? byAge({
        explorateur: 'Et toi ? Dis-moi bonjour !',
        aventurier: 'Et toi ? On m’a soufflé ton prénom : c’est bien toi ?',
        pilote: 'Et toi ? Voici le prénom que j’ai reçu.',
      })
    : byAge({
        explorateur: 'Et toi ? Écris ton prénom pour me dire bonjour.',
        aventurier: 'Et toi ? Écris ton prénom au clavier pour me dire bonjour.',
        pilote: 'Et toi ? Écris ton prénom pour te présenter.',
      });
  const speech = `${nameLine} ${askLine}`;
  const speechText = isCatalogCompanionName(companionName) ? speech : askLine;

  return (
    <StepScreen
      title={byAge({ explorateur: 'Dis-moi bonjour', aventurier: 'Dis-moi bonjour', pilote: 'Présentation' })}
      speech={speech}
      speechText={speechText}
      mood="ecoute"
      companionSize={110}
      primary={{ label: nameKnown ? 'C’est moi !' : 'Dire bonjour', onClick: confirm }}
      onBack={back}
      onSkip={nameKnown ? undefined : next}
      skipLabel="Passer sans écrire"
      focusTitle={nameKnown}
    >
      {nameKnown ? (
        <div className="rounded-card border border-line/70 bg-raised px-6 py-5 text-center shadow-soft">
          <p className="text-[0.88rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">Ton prénom</p>
          {/* Le prénom (24 lettres au plus) tient dans la carte : un long prénom sans tiret se coupe plutôt que de déborder. */}
          <p className="mt-1 font-display text-[2.4rem] leading-tight text-ink [overflow-wrap:anywhere]">{childName}</p>
        </div>
      ) : null}
      <form onSubmit={submit} className="space-y-2">
        <label htmlFor="bonjour-prenom" className="block font-medium text-ink">
          {nameKnown ? 'Pour t’entraîner, tu peux recopier ton prénom' : 'Ton prénom'}
        </label>
        <input
          id="bonjour-prenom"
          value={typed}
          maxLength={24}
          autoFocus={!nameKnown}
          autoComplete="off"
          spellCheck={false}
          // Une consigne, jamais un prénom : un texte gris qui ressemble à une valeur fait croire que le champ est rempli.
          placeholder="Écris ton prénom ici…"
          onKeyDown={onKeyDown}
          onChange={(e) => {
            if (e.target.value === '') measures.resetKeys();
            setTyped(e.target.value);
            setMessage('');
          }}
          className={cn(INPUT, 'text-[1.3rem]')}
        />
        <p role="status" aria-live="polite" className="min-h-[1.25rem] text-[0.9rem] text-hint">
          {message}
        </p>
      </form>
    </StepScreen>
  );
}

