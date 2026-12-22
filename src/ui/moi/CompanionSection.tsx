'use client';

/**
 * « Mon compagnon » : un aperçu vivant (on peut lui faire coucou), son allure (les étapes d'un même voyage :
 * Moussaillon, Navigateur, Hublot), son nom, la couleur de son écharpe, présent ou masqué (« je préfère sans »), et « Compagnon calme ».
 * Rien n'est obligatoire : le compagnon est un choix, jamais une contrainte.
 *
 * Un panneau à la fois. Les trois allures restent disponibles à tout âge.
 * « Comme mon style » (`auto`) est un interrupteur à part, pour que le groupe d'allures n'ait jamais plus de trois cartes.
 */

import { navigateRadios } from '@/ui/kit/Controls';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useProfileStore, type AgeBand, type MascotStage } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { COMPANION_NAME_MAX, COMPANION_NAME_SUGGESTIONS, DEFAULT_COMPANION_NAME } from '@/ui/bienvenue/catalog';
import { ColorSwatches } from '@/ui/bienvenue/ColorSwatches';
import { cn } from '@/ui/cn';
import { Button, Card, Chip, Companion, IconButton, Segmented, Toggle, type CompanionMood } from '@/ui/kit';
import { emitMascot, resolveMascotStage } from '@/ui/mascotte/contract';
import { GameButtons } from '@/ui/mascotte/GameButtons';
import { CAP_GAMES, type GameRequest } from '@/ui/mascotte/games';
import { useUnivers, type ResolvedUnivers } from '@/ui/univers';
import { Field, Panels, SectionShell } from './SectionShell';

const MOODS: Array<{ mood: CompanionMood; label: string }> = [
  { mood: 'calme', label: 'Calme' },
  { mood: 'joie', label: 'Joie' },
  { mood: 'curieux', label: 'Curiosité' },
  { mood: 'fier', label: 'Fierté' },
  { mood: 'ecoute', label: 'À l’écoute' },
  { mood: 'soutien', label: 'Soutien' },
  { mood: 'endormi', label: 'Sommeil' },
];

/** Les trois allures, dans l'ordre du voyage : on part en Moussaillon, on grandit en Navigateur, puis en Hublot. */
const STAGES: Array<{ stage: MascotStage; name: string; step: string; hint: Record<AgeBand, string> }> = [
  {
    stage: 'moussaillon',
    name: 'Moussaillon',
    step: 'Au départ',
    hint: {
      explorateur: 'Tout rond, avec de grands yeux. Il saute de joie !',
      aventurier: 'De grands yeux et de grands gestes.',
      pilote: 'Rond et expressif.',
    },
  },
  {
    stage: 'navigateur',
    name: 'Navigateur',
    step: 'En route',
    hint: {
      explorateur: 'Plus malin. Il te fait un clin d’œil.',
      aventurier: 'Il te fait parfois un clin d’œil.',
      pilote: 'Des gestes et des sourires discrets.',
    },
  },
  {
    stage: 'hublot',
    name: 'Hublot',
    step: 'Au large',
    hint: {
      explorateur: 'Un hublot et deux yeux. Tout doux.',
      aventurier: 'Deux yeux dans un cercle.',
      pilote: 'Deux yeux dans un cercle.',
    },
  },
];

const STAGE_NAME: Record<MascotStage, string> = {
  moussaillon: 'Moussaillon',
  navigateur: 'Navigateur',
  hublot: 'Hublot',
};

function PanelBody({ children }: { children: ReactNode }) {
  return <Card tone="plain" className="space-y-4">{children}</Card>;
}

function LivePreview({ visible }: { visible: boolean }) {
  const univers = useUnivers();
  const [index, setIndex] = useState(0);
  const [game, setGame] = useState<GameRequest>();
  useEffect(() => {
    if (!visible) setGame(undefined);
  }, [visible]);
  if (!visible) return <p className="text-center text-ink-soft">Tu as choisi de le masquer. Tu peux le faire revenir dans « Sa présence ».</p>;
  const current = MOODS[index];
  const move = (delta: number) => {
    setGame(undefined);
    setIndex((i) => (i + delta + MOODS.length) % MOODS.length);
  };

  return (
    <Card tone="tinted" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <IconButton label="Humeur précédente" icon={<ChevronLeft />} onClick={() => move(-1)} />
        <div className="flex min-w-0 flex-col items-center gap-2">
          {/* Seul le dessin s'estompe quand le compagnon est masqué : le nom de l'humeur reste lisible (à 40 % d'opacité il
              tombait à 2,2:1 de contraste). Seul personnage « vivant » de la page : il réagit au coucou (signal `coucou` du
              bus). `max-w-full` : à 320 px et 130 % de texte, les deux flèches ne laissent pas 190 px au dessin, qui se réduit. */}
          <div className="min-w-0 max-w-full">
            <Companion mood={current.mood} size={190} univers={univers.id} scene="moment" reactive playground light="couchant" game={game} className="h-auto! max-w-full [&>svg]:h-auto [&>svg]:max-w-full" />
          </div>
          <p aria-live="polite" className="font-display text-[1.3rem] text-ink">
            {game ? CAP_GAMES.find(item => item.id === game.kind)?.caption : current.label}
          </p>
        </div>
        <IconButton label="Humeur suivante" icon={<ChevronRight />} onClick={() => move(1)} />
      </div>
      <div className="flex justify-center">
        <Button variant="primary" size="lg" icon={<Hand />} onClick={() => { setGame(undefined); emitMascot('coucou'); }}>
          Fais-lui coucou
        </Button>
      </div>
      <details className="child-options" onToggle={event => {
        if (!event.currentTarget.open) setGame(undefined);
      }}>
        <summary>Jouer avec mon compagnon</summary>
        <GameButtons actif={game?.kind} onPlay={kind => { setIndex(0); setGame({ kind }); }} />
      </details>
    </Card>
  );
}

/** Une allure : sa carte (mini-aperçu, étape du voyage, nom, une phrase). */
function StageCard({
  item,
  selected,
  followsStyle,
  hint,
  onChoose,
}: {
  item: (typeof STAGES)[number];
  selected: boolean;
  followsStyle: boolean;
  hint: string;
  onChoose: () => void;
}) {
  const univers = useUnivers();
  const nameId = useId();
  const hintId = useId();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      aria-labelledby={nameId}
      aria-describedby={hintId}
      onClick={onChoose}
      className={cn(
        // L'aperçu et le texte passent sur deux lignes quand ils ne tiennent pas côte à côte (320 px, texte à 130 %).
        'flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-card border-2 p-3 text-left transition-colors sm:flex-col sm:text-center',
        selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
      )}
    >
      {/* Mini-aperçu décoratif : le nom de l'allure suffit à la lecture d'écran. */}
      <span aria-hidden="true" className="flex shrink-0 items-center justify-center">
        {/* Scène calme : l'aperçu vivant au-dessus est le seul personnage qui bouge vraiment sur l'écran. */}
        <Companion stage={item.stage} scene="focus" size={84} univers={univers.id} />
      </span>
      <span className="min-w-0 flex-1 basis-[9rem] space-y-0.5 break-words sm:flex-none sm:basis-auto">
        <span className="block text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">{item.step}</span>
        <span id={nameId} className="block font-display text-[1.2rem] text-ink">
          {item.name}
        </span>
        <span id={hintId} className="block text-[0.85rem] text-ink-soft">
          {hint}
        </span>
        {followsStyle ? <Chip tone="accent">Ton style</Chip> : null}
      </span>
    </button>
  );
}

/** « Son allure » : trois étapes d'un même voyage, et « Comme mon style » (`auto`). */
function LookChoice() {
  const look = useProfileStore((s) => s.mascotLook);
  const setLook = useProfileStore((s) => s.setMascotLook);
  const name = useProfileStore((s) => s.companion.name);
  const { scarf, outfit } = useProfileStore((s) => s.carnetCosmetics);
  const { companionStyle } = useAgeUi();
  const byAge = useByAge();

  // L'allure du palier d'âge (`auto`), et celle qui s'affiche vraiment.
  const styleStage = resolveMascotStage('auto', companionStyle);
  const current = resolveMascotStage(look, companionStyle);
  const dressed = scarf !== 'aucune' || outfit !== 'aucune';

  const choose = (stage: MascotStage) => {
    // Retaper l'allure déjà affichée ne change rien (et garde « Comme mon style » s'il est actif).
    if (stage !== current) setLook(stage);
  };

  return (
    <PanelBody>
      <p className="reading text-ink-soft">
        {byAge({
          explorateur: `Touche un dessin pour voir ${name} changer.`,
          aventurier: `Choisis un dessin pour ${name}. Tu peux revenir au précédent.`,
          pilote: `Essaie les trois apparences de ${name}.`,
        })}
      </p>
      <div role="radiogroup" onKeyDown={navigateRadios} data-options="" aria-label="Son allure" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {STAGES.map((item) => (
          <StageCard
            key={item.stage}
            item={item}
            selected={current === item.stage}
            followsStyle={item.stage === styleStage}
            hint={byAge(item.hint)}
            onChoose={() => choose(item.stage)}
          />
        ))}
      </div>
      {current === 'hublot' && dressed ? (
        <p className="text-[0.88rem] text-ink-soft">
          {outfit !== 'aucune'
            ? 'Le Hublot ne porte pas de tenue. Tu la retrouveras avec les autres allures.'
            : 'Sur le Hublot, le motif de l’écharpe se voit sur l’anneau.'}
        </p>
      ) : null}
      <Toggle
        checked={look === 'auto'}
        onChange={(on) => setLook(on ? 'auto' : styleStage)}
        label="Comme mon style"
        description={byAge({
          explorateur: `Avec cette option, ${name} prend la forme « ${STAGE_NAME[styleStage]} ».`,
          aventurier: `Avec cette option, ${name} suit le style des écrans. Aujourd’hui, c’est « ${STAGE_NAME[styleStage]} ».`,
          pilote: `L’apparence suit le style des écrans. Ici, c’est « ${STAGE_NAME[styleStage]} ».`,
        })}
      />
    </PanelBody>
  );
}

/** Ce que Cap porte pour chaque univers (les dessins vivent dans `carnet/cosmetics.tsx`) ; Horizon n'a pas d'accessoire. */
const ACCESSOIRE_DE: Record<ResolvedUnivers, string | null> = {
  traversee: 'Une casquette de marin',
  falaise: 'Un mousqueton de grimpeur',
  orbite: 'Une étoile sur sa tête',
  circuit: 'Un bandeau de pilote',
  horizon: null,
};

/**
 * L'accessoire d'univers : jamais porté par défaut (D5, Tome 13), seulement si l'enfant le choisit ici. Grisé quand il n'y a
 * rien à porter (Hublot, univers Horizon) ; une tenue du carnet passe avant, et la phrase le dit.
 */
function UniversAccessoryToggle() {
  const companion = useProfileStore((s) => s.companion);
  const setCompanion = useProfileStore((s) => s.setCompanion);
  const look = useProfileStore((s) => s.mascotLook);
  const { outfit } = useProfileStore((s) => s.carnetCosmetics);
  const { companionStyle } = useAgeUi();
  const univers = useUnivers();
  const hublot = resolveMascotStage(look, companionStyle) === 'hublot';
  const objet = ACCESSOIRE_DE[univers.id];
  const description = hublot
    ? 'Le Hublot ne porte pas d’accessoire.'
    : !objet
      ? `L’univers ${univers.name} n’a pas d’accessoire.`
      : outfit !== 'aucune'
        ? `${objet}, pour l’univers ${univers.name}. On ne le voit pas tant que ton compagnon porte une tenue du carnet.`
        : `${objet}, pour l’univers ${univers.name}.`;
  return (
    <Toggle
      checked={companion.universAccessory === true}
      onChange={(universAccessory) => setCompanion({ universAccessory })}
      label="L’accessoire de ton univers"
      description={description}
      disabled={hublot || !objet}
    />
  );
}

export function CompanionSection() {
  const companion = useProfileStore((s) => s.companion);
  const setCompanion = useProfileStore((s) => s.setCompanion);
  const calm = useProfileStore((s) => s.mascotCalm);
  const setCalm = useProfileStore((s) => s.setMascotCalm);
  const { maxChoices } = useAgeUi();
  const byAge = useByAge();
  const [draft, setDraft] = useState(companion.name);

  const rename = (value: string) => {
    setDraft(value);
    // Le nom s'applique en direct dès qu'il n'est pas vide.
    if (value.trim()) setCompanion({ name: value.trim() });
  };

  // Jamais plus de `maxChoices` noms proposés d'un coup (3 au minimum, comme à la rencontre).
  const names = [DEFAULT_COMPANION_NAME, ...COMPANION_NAME_SUGGESTIONS].slice(0, Math.max(3, maxChoices));

  return (
    <SectionShell
      title="Mon compagnon"
      lead={byAge({
        explorateur: 'Tu peux changer son nom ou son dessin.',
        aventurier: 'Choisis son nom et son apparence. Tu peux aussi le masquer.',
        pilote: 'Choisis son apparence ou masque-le.',
      })}
    >
      <LivePreview visible={companion.visible} />

      <Panels
        label="Réglages du compagnon"
        initial={companion.visible ? 'allure' : 'presence'}
        panels={[
          { id: 'allure', label: 'Son allure', content: <LookChoice /> },
          {
            id: 'look',
            label: 'Son nom et ses accessoires',
            content: (
              <PanelBody>
                <Field title="Son nom">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Nom du compagnon"
                      value={draft}
                      maxLength={COMPANION_NAME_MAX}
                      autoComplete="off"
                      onChange={(e) => rename(e.target.value)}
                      onBlur={() => !draft.trim() && setDraft(companion.name)}
                      className="tap w-full max-w-xs rounded-btn border-2 border-line bg-raised px-4 text-[1.1rem] text-ink focus:border-accent focus:outline-none"
                    />
                    {names.map((name) => (
                      <Button key={name} variant={companion.name === name ? 'soft' : 'ghost'} size="sm" onClick={() => rename(name)}>
                        {name}
                      </Button>
                    ))}
                  </div>
                </Field>

                <Field title="La couleur de son écharpe" hint="Pour le Hublot, c’est la couleur de son anneau.">
                  <ColorSwatches
                    label="Couleur du compagnon"
                    value={companion.accent}
                    onChange={(accent) => setCompanion({ accent })}
                  />
                </Field>

                <UniversAccessoryToggle />
              </PanelBody>
            ),
          },
          {
            id: 'presence',
            label: 'Sa présence',
            content: (
              <PanelBody>
                <Field title="Tu veux le voir dans l’application ?">
                  <Segmented
                    label="Présence du compagnon"
                    value={companion.visible ? 'avec' : 'sans'}
                    onChange={(value) => setCompanion({ visible: value === 'avec' })}
                    options={[
                      { value: 'avec', label: `Avec ${companion.name}` },
                      { value: 'sans', label: 'Je préfère sans' },
                    ]}
                  />
                </Field>
                {companion.visible && <Toggle
                  checked={calm}
                  onChange={setCalm}
                  label="Compagnon calme"
                  description={byAge({
                    explorateur: 'Il bouge moins, il reste là.',
                    aventurier: 'Il reste près de toi, sans petits gestes ni étincelles.',
                    pilote: 'Il reste visible, sans petits gestes ni étincelles.',
                  })}
                />}
              </PanelBody>
            ),
          },
        ]}
      />
    </SectionShell>
  );
}
