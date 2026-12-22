'use client';

/**
 * Le compagnon : « Cap », une loutre de mer (nom choisi par l'enfant). Présence calme de « body doubling » :
 * elle respire, cligne des yeux, réagit aux transitions et s'efface pendant le focus, sans jamais culpabiliser
 * (Tome 11). Trois allures d'une même identité : Moussaillon (6-8), Navigateur (9-12), Hublot (13+) ; l'enfant
 * peut en choisir une autre (`mascotLook`). Le dessin et l'animation vivent dans `src/ui/mascotte/` ; ici on
 * résout l'allure, la scène et les couleurs, puis on monte `Cap`.
 */

import type { AccentId } from '@/stores/useProfileStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { universeLight, type CapLight } from '@/ui/mascotte/light';
import { Cap } from '@/ui/mascotte/Cap';
import type { ObservationRequest } from '@/ui/mascotte/observation';
import type { GameRequest } from '@/ui/mascotte/games';
import {
  defaultSceneForMood,
  resolveMascotStage,
  useMascotScene,
  type MascotMood,
  type MascotScene,
  type MascotStage,
} from '@/ui/mascotte/contract';
import { useUnivers, type ResolvedUnivers } from '@/ui/univers';

export type CompanionMood = MascotMood;

export const ACCENT_VAR: Record<AccentId, string> = {
  lagon: 'var(--c-cap)',
  corail: 'var(--c-buoy)',
  menthe: 'var(--c-kelp)',
  lilas: 'var(--c-lilac)',
  soleil: 'var(--c-wax)',
};

export function Companion({
  mood = 'calme',
  size = 72,
  univers,
  className,
  accentOverride,
  title,
  stage,
  scene,
  reactive = false,
  voice = false,
  entrance = false,
  game, observation, still, light, playground = false,
}: {
  playground?: boolean;
  light?: CapLight;
  game?: GameRequest;
  observation?: ObservationRequest;
  still?: boolean;
  mood?: CompanionMood;
  size?: number;
  /** Univers dont Cap porte l'accessoire, si l'enfant l'a choisi (sinon celui du profil). Sans choix, aucun accessoire. */
  univers?: ResolvedUnivers;
  className?: string;
  accentOverride?: AccentId;
  title?: string;
  /** Force une allure (aperçus des réglages, labo) au lieu de `mascotLook` / palier d'âge. */
  stage?: MascotStage;
  /** Force la scène au lieu de celle annoncée par `MascotSceneProvider`. */
  scene?: MascotScene;
  /** Réagit aux signaux du bus (`emitMascot`). Vrai pour la mascotte qui parle (CompanionSays), faux ailleurs. */
  reactive?: boolean;
  /** Cette mascotte « porte la voix » : sa bouche suit la lecture à voix haute en cours. */
  voice?: boolean;
  /** Entrée en scène (sort de l'eau) au premier affichage : rencontre, retour après une pause. */
  entrance?: boolean;
}) {
  const { companionStyle } = useAgeUi();
  const companion = useProfileStore((s) => s.companion);
  const look = useProfileStore((s) => s.mascotLook);
  // Extras du carnet de tampons (écharpe, tenue) : choisis par l'enfant, rien quand ils sont à « aucun ».
  const { scarf, outfit } = useProfileStore((s) => s.carnetCosmetics);
  const announcedScene = useMascotScene();
  const universDuProfil = useUnivers().id;
  // L'accessoire d'univers n'est porté que sur choix de l'enfant (Moi › Mon compagnon, D5).
  const accessoire = companion.universAccessory ? (univers ?? universDuProfil) : undefined;

  const resolvedStage = stage ?? resolveMascotStage(look, companionStyle);
  const resolvedScene = scene ?? announcedScene ?? defaultSceneForMood(mood);
  const fur = ACCENT_VAR[accentOverride ?? companion.accent];

  return (
    <span
      role="img"
      aria-label={title ?? companion.name}
      className={cn('relative inline-block shrink-0 text-ink', className)}
      style={{ width: playground ? size * 176 / 138 : size, height: size }}
    >
      <Cap
        light={light ?? universeLight[univers ?? universDuProfil]}
        stage={resolvedStage}
        mood={mood}
        scene={resolvedScene}
        size={size}
        fur={fur}
        scarf={scarf}
        outfit={outfit}
        univers={accessoire}
        reactive={reactive}
        voice={voice}
        entrance={entrance}
        playground={playground}
        game={game} observation={observation} still={still}
      />
    </span>
  );
}
