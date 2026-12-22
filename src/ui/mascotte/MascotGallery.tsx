'use client';

/**
 * Galerie de Cap pour le parent : contrôle visuel des 3 allures × 7 humeurs × 3 scènes, des accessoires du
 * carnet, des trois thèmes, et de chaque signal du bus. Elle sert à la QA visuelle ; elle ne change aucun
 * réglage du profil de l'enfant (tout reste local à la page) et vit derrière le code parent comme `/parents`.
 */

import { useEffect, useState, type ReactNode } from 'react';
import {
  OUTFIT_CHOICES,
  SCARF_CHOICES,
  useProfileStore,
  type AccentId,
  type OutfitChoice,
  type ScarfChoice,
} from '@/stores/useProfileStore';
import { AGE_UI } from '@/ui/age';
import { Button, Card, Chip, PageHeader, Segmented, Toggle } from '@/ui/kit';
import { ACCENT_VAR } from '@/ui/kit/Companion';
import { Cap } from './Cap';
import { GameButtons } from './GameButtons';
import type { GameRequest } from './games';
import { CAP_SOUND_FILES, previewCapSound } from './sounds';
import { speak, stopSpeaking } from '@/ui/lib/speech';
import {
  emitMascot,
  useMascotBus,
  type MascotMood,
  type MascotScene,
  type MascotSignalKind,
  type MascotStage,
} from './contract';

/** Phrase de la rencontre, enregistrée avec la voix de Jeanne (ElevenLabs). */
const VOICE_SAMPLE = 'Salut ! Je suis ton coéquipier, pas un prof qui met des notes.';

const STAGES: { id: MascotStage; label: string; ages: string }[] = [
  { id: 'moussaillon', label: 'Moussaillon', ages: AGE_UI.explorateur.ages },
  { id: 'navigateur', label: 'Navigateur', ages: AGE_UI.aventurier.ages },
  { id: 'hublot', label: 'Hublot', ages: AGE_UI.pilote.ages },
];

const MOODS: { id: MascotMood; label: string }[] = [
  { id: 'calme', label: 'Calme' },
  { id: 'joie', label: 'Joie' },
  { id: 'curieux', label: 'Curieux' },
  { id: 'fier', label: 'Fier' },
  { id: 'ecoute', label: 'Écoute' },
  { id: 'soutien', label: 'Soutien' },
  { id: 'endormi', label: 'Endormi' },
];

const SCENES: { id: MascotScene; label: string; hint: string }[] = [
  { id: 'focus', label: 'Concentration', hint: 'L’enfant réfléchit : Cap lit son carnet, respire, cligne rarement. Aucun geste spontané.' },
  { id: 'ambient', label: 'Ambiance', hint: 'Écrans de navigation : vivante mais discrète, petits gestes espacés.' },
  { id: 'moment', label: 'Moment', hint: 'Transitions et célébrations : gestes francs et courts, étincelles.' },
];

/** Les noms des fichiers de sons, dits comme on les dirait (« coucou-1 » est le premier coucou, « entree » l'entrée de Cap). */
const SOUND_LABELS: Record<string, string> = {
  'coucou-1': 'Coucou 1',
  'coucou-2': 'Coucou 2',
  curieux: 'Curieux',
  fete: 'Fête',
  entree: 'Entrée',
};
const soundLabel = (name: string): string => SOUND_LABELS[name] ?? name.replace(/-/gu, ' ');

const SIGNALS: { id: MascotSignalKind; label: string; hint: string }[] = [
  { id: 'reussite', label: 'Réussite', hint: 'Étape validée : hochement et pouce' },
  { id: 'essai', label: 'Essai', hint: 'Pas encore juste : regard curieux, jamais triste' },
  { id: 'indice', label: 'Indice', hint: 'Se penche vers la consigne' },
  { id: 'relance', label: 'Relance', hint: 'Un seul coup d’œil vers l’exercice' },
  { id: 'fete', label: 'Fête', hint: 'Célébration, étincelles si autorisées' },
  { id: 'coucou', label: 'Coucou', hint: 'Geste joueur : salut, galet ou pirouette' },
];

const ACCENT_LABELS: Record<AccentId, string> = {
  corail: 'Corail',
  lagon: 'Lagon',
  menthe: 'Menthe',
  lilas: 'Lilas',
  soleil: 'Soleil',
};

/** Les motifs d'écharpe du carnet (la couleur est celle du compagnon : un don de départ, Tome 14 C-01). */
const SCARF_LABELS: Record<ScarfChoice, string> = {
  aucune: 'Sans motif',
  rayures: 'Rayures',
  pois: 'Pois',
  vagues: 'Vagues',
  etoiles: 'Étoiles',
};

const OUTFIT_LABELS: Record<OutfitChoice, string> = {
  aucune: 'Aucune',
  capitaine: 'Capitaine',
  grimpeur: 'Grimpeur',
  astronaute: 'Astronaute',
  pilote: 'Pilote',
  explorateur: 'Explorateur',
};

const ACCENTS: AccentId[] = ['lagon', 'corail', 'menthe', 'lilas', 'soleil'];

type ThemeChoice = 'profil' | 'jour' | 'doux' | 'soir';

/** Thème d'aperçu : posé sur <html> le temps de la visite, puis remis comme il était. */
function usePreviewTheme(choice: ThemeChoice) {
  useEffect(() => {
    if (choice === 'profil') return undefined;
    const root = document.documentElement;
    const before = root.dataset.theme;
    root.dataset.theme = choice;
    return () => {
      if (before) root.dataset.theme = before;
    };
  }, [choice]);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[0.8rem] font-semibold text-ink-soft">{label}</p>
      {children}
    </div>
  );
}

interface Look {
  fur: string;
  scarf: ScarfChoice;
  outfit: OutfitChoice;
  calm: boolean;
  still: boolean;
}

function Specimen({
  playground = false,
  game,
  stage,
  mood,
  scene,
  size,
  look,
  reactive,
  voice,
}: {
  playground?: boolean;
  game?: GameRequest;
  stage: MascotStage;
  mood: MascotMood;
  scene: MascotScene;
  size: number;
  look: Look;
  reactive?: boolean;
  voice?: boolean;
}) {
  return (
    // Le nom que lit le lecteur d'écran est celui qu'on voit (« Moussaillon », « Écoute », « Ambiance »), pas l'identifiant interne.
    <span
      role="img"
      aria-label={`Cap, ${STAGES.find((s) => s.id === stage)?.label ?? stage}, ${MOODS.find((m) => m.id === mood)?.label ?? mood}, scène ${SCENES.find((s) => s.id === scene)?.label ?? scene}`}
      className="inline-block text-ink"
      style={{ width: playground ? size * 176 / 138 : size, height: size }}
    >
      <Cap
        playground={playground}
        light={playground ? "couchant" : undefined}
        game={game}
        stage={stage}
        mood={mood}
        scene={scene}
        size={size}
        fur={look.fur}
        scarf={look.scarf}
        outfit={look.outfit}
        calm={look.calm}
        still={look.still}
        reactive={reactive}
        voice={voice}
      />
    </span>
  );
}

export function MascotGallery() {
  const accentOfChild = useProfileStore((s) => s.companion.accent);
  const [accent, setAccent] = useState<AccentId>(accentOfChild);
  const [scarf, setScarf] = useState<ScarfChoice>('aucune');
  const [outfit, setOutfit] = useState<OutfitChoice>('aucune');
  const [calm, setCalm] = useState(false);
  const [still, setStill] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>('profil');
  const [sceneView, setSceneView] = useState<MascotScene | 'toutes'>('ambient');
  const [trialMood, setTrialMood] = useState<MascotMood>('calme');
  const [game, setGame] = useState<GameRequest>();
  const speaking = useMascotBus((s) => s.speaking);
  const listening = useMascotBus((s) => s.listening);
  usePreviewTheme(theme);

  // Le bus est partagé avec toute l'application : « Lecture à voix haute » et « Dictée en cours » laissés allumés en
  // quittant la page feraient parler la bouche de la vraie mascotte de l'enfant sans fin. On les éteint en partant.
  useEffect(
    () => () => {
      // une vraie lecture lancée ici (« Phrase de Jeanne ») s'arrête avec la galerie
      stopSpeaking();
      const bus = useMascotBus.getState();
      bus.setSpeaking(false);
      bus.setListening(false);
    },
    []
  );

  const look: Look = {
    fur: ACCENT_VAR[accent],
    scarf,
    outfit,
    calm,
    still,
  };
  const shownScenes = sceneView === 'toutes' ? SCENES : SCENES.filter((s) => s.id === sceneView);
  const trialScene: MascotScene = sceneView === 'toutes' ? 'ambient' : sceneView;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Espace Parents · Laboratoire"
        title="Cap, le compagnon"
        lead="Les trois allures, les sept humeurs et les trois scènes de mouvement, pour vérifier le dessin dans chaque thème. Rien de ce qui est réglé ici ne touche au profil de l’enfant."
        action={
          <div className="flex flex-wrap gap-2">
            <Chip tone="accent">3 allures</Chip>
            <Chip tone="sea">7 humeurs</Chip>
            <Chip tone="kelp">3 scènes</Chip>
          </div>
        }
      />

      <Card as="section" tone="plain" aria-label="Aperçu" className="space-y-4 p-4 sm:p-5">
        <h2 className="text-[1.15rem] text-ink">Aperçu</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Thème">
            <Segmented<ThemeChoice>
              label="Thème d’aperçu"
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'profil', label: 'Celui du profil' },
                { value: 'jour', label: 'Jour' },
                { value: 'doux', label: 'Doux' },
                { value: 'soir', label: 'Soir' },
              ]}
            />
          </Field>
          <Field label="Scène">
            <Segmented<MascotScene | 'toutes'>
              label="Scène de mouvement"
              value={sceneView}
              onChange={next => { setGame(undefined); setSceneView(next); }}
              options={[
                { value: 'focus', label: 'Concentration' },
                { value: 'ambient', label: 'Ambiance' },
                { value: 'moment', label: 'Moment' },
                { value: 'toutes', label: 'Les trois' },
              ]}
            />
          </Field>
          <Field label="Couleur du compagnon (l’écharpe, l’anneau du Hublot)">
            <Segmented<AccentId>
              label="Couleur du compagnon"
              value={accent}
              onChange={setAccent}
              options={ACCENTS.map((id) => ({
                value: id,
                label: (
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="size-3.5 rounded-full border border-ink/20" style={{ background: ACCENT_VAR[id] }} />
                    {ACCENT_LABELS[id]}
                  </span>
                ),
              }))}
            />
          </Field>
          <Field label="Motif de l’écharpe du carnet (la couleur reste celle du compagnon)">
            <Segmented<ScarfChoice>
              label="Motif de l’écharpe"
              value={scarf}
              onChange={setScarf}
              options={SCARF_CHOICES.map((id) => ({ value: id, label: SCARF_LABELS[id] }))}
            />
          </Field>
          <Field label="Tenue (aucune coiffe par défaut)">
            <Segmented<OutfitChoice>
              label="Tenue"
              value={outfit}
              onChange={setOutfit}
              options={OUTFIT_CHOICES.map((id) => ({ value: id, label: OUTFIT_LABELS[id] }))}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Toggle checked={calm} onChange={setCalm} label="Compagnon calme" description="Pas de gestes spontanés, réactions réduites, pas d’étincelles." />
          <Toggle checked={still} onChange={setStill} label="Image fixe" description="Comme avec « moins de mouvement » : l’humeur se lit par le visage." />
        </div>
      </Card>

      <Card as="section" tone="tinted" aria-label="Terrain d’essai" className="space-y-4 p-4 sm:p-5">
        <div className="space-y-1">
          <h2 className="text-[1.15rem] text-ink">Terrain d’essai</h2>
          <p className="reading text-[0.9rem] text-ink-soft">
            Ces trois Cap bougent comme celle que voit l’enfant pendant un devoir. Choisissez une réaction ou une humeur, ou lancez la lecture à voix haute.
            Cap ne fait que les gestes de la scène choisie (« {SCENES.find((s) => s.id === trialScene)?.label} »).
          </p>
        </div>
        <div className="flex flex-wrap items-end justify-around gap-4" data-testid="terrain-d-essai">
          {STAGES.map((stage) => (
            <figure key={stage.id} className="flex flex-col items-center gap-1.5">
              <Specimen stage={stage.id} mood={trialMood} scene={trialScene} size={150} look={look} playground={trialScene !== 'focus'} game={game} reactive voice />
              <figcaption className="text-center text-[0.8rem] text-ink-soft">
                <span className="font-semibold text-ink">{stage.label}</span> · {stage.ages}
              </figcaption>
            </figure>
          ))}
        </div>
        <Field label="Humeur (geste d’arrivée joué une fois)">
          <Segmented<MascotMood>
            label="Humeur du terrain d’essai"
            value={trialMood}
            onChange={next => { setGame(undefined); setTrialMood(next); }}
            options={MOODS.map((mood) => ({ value: mood.id, label: mood.label }))}
          />
        </Field>
        {trialScene !== 'focus' && <Field label="Jeux du compagnon">
          <GameButtons onPlay={kind => { setTrialMood('calme'); setGame({ kind }); }} />
        </Field>}
        <Field label="Réactions pendant un devoir">
          <div className="flex flex-wrap gap-2">
            {SIGNALS.map((signal) => (
              <Button key={signal.id} size="sm" variant="secondary" sound={null} title={signal.hint} onClick={() => { setGame(undefined); emitMascot(signal.id); }}>
                {signal.label}
              </Button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Toggle
            checked={speaking}
            onChange={(on) => useMascotBus.getState().setSpeaking(on)}
            label="Lecture à voix haute"
            description="La bouche bouge doucement tant que la lecture dure."
          />
          <Toggle
            checked={listening}
            onChange={(on) => useMascotBus.getState().setListening(on)}
            label="Dictée en cours"
            description="Humeur « écoute » : oreilles dressées."
          />
        </div>
      </Card>

      {shownScenes.map((scene) => (
        <Card as="section" key={scene.id} tone="plain" className="space-y-3 p-4 sm:p-5" aria-label={`Scène ${scene.label}`}>
          <div className="space-y-1">
            <h2 className="text-[1.15rem] text-ink">Scène « {scene.label} »</h2>
            <p className="reading text-[0.9rem] text-ink-soft">{scene.hint}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[44rem] border-separate border-spacing-1.5 text-center">
              <thead>
                <tr>
                  <th className="w-24 text-left text-[0.75rem] font-medium text-ink-faint" scope="col">
                    Allure
                  </th>
                  {MOODS.map((mood) => (
                    <th key={mood.id} scope="col" className="text-[0.75rem] font-medium text-ink-soft">
                      {mood.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {STAGES.map((stage) => (
                  <tr key={stage.id}>
                    <th scope="row" className="text-left text-[0.8rem] font-semibold text-ink">
                      {stage.label}
                      <span className="block text-[0.7rem] font-normal text-ink-faint">{stage.ages}</span>
                    </th>
                    {MOODS.map((mood) => (
                      <td key={mood.id} className="rounded-card bg-bg-deep/40 p-1.5">
                        <Specimen stage={stage.id} mood={mood.id} scene={scene.id} size={92} look={look} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <Card tone="plain" className="space-y-3 p-4 sm:p-5">
        <div className="space-y-1">
          <h2 className="text-[1.15rem] text-ink">Silhouettes, de 44 à 160 px</h2>
          <p className="reading text-[0.9rem] text-ink-soft">La silhouette doit rester nette à la taille du rail comme à celle de la rencontre.</p>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-5">
          {STAGES.map((stage) => (
            <div key={stage.id} className="space-y-1.5">
              <p className="text-[0.8rem] font-semibold text-ink">{stage.label}</p>
              <div className="flex flex-wrap items-end gap-3">
                {[44, 64, 96, 160].map((size) => (
                  <Specimen key={size} stage={stage.id} mood="calme" scene="ambient" size={size} look={look} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
