'use client';

/**
 * Les réglages de confort, rangés en quatre groupes : Look, Lecture, Sons & mouvement, Mon ordinateur.
 * Chaque réglage s'applique tout de suite. `simple` (6-8 ans) ne garde que l'essentiel.
 */

import { useId, useState } from 'react';
import { navigateRadios } from '@/ui/kit/Controls';
import { Check, Laptop, Mouse } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import {
  useProfileStore,
  type AgeBand,
  type ColorMode,
  type ReadingFont,
  type TextScale,
  type WritingHand,
} from '@/stores/useProfileStore';
import { ColorSwatches } from '@/ui/bienvenue/ColorSwatches';
import { INTERFACE_STYLES, STYLE_ORDER } from '@/ui/bienvenue/ageStyle';
import { ThemePicker } from '@/ui/bienvenue/ThemePicker';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Button, Card, Segmented, Toggle } from '@/ui/kit';
import { SoundPreferences } from '@/ui/shell/SoundPreferences';
import { HandsDiagram } from '@/ui/mission-end/college/HandsDiagram';
import { ReadingText } from '@/ui/reading/ReadingText';
import { useReadingSettings } from '@/ui/reading/useReadingSettings';
import { Field } from './SectionShell';

/* ---------- Look ---------- */

/**
 * Les ambiances proposées aux plus jeunes : trois, mais jamais sans celle qui est en vigueur (un enfant passé du style
 * « Équilibré » à « Ludique » peut avoir « Jour » : sinon rien ne serait coché alors que l'écran est bien en « Jour »).
 */
export function simpleThemes(current: ColorMode): ColorMode[] {
  const base: ColorMode[] = ['doux', 'soir', 'auto'];
  return base.includes(current) ? base : [current, ...base.slice(0, 2)];
}

export function LookGroup({ simple }: { simple?: boolean }) {
  const colorMode = useProfileStore((s) => s.colorMode);
  const setColorMode = useProfileStore((s) => s.setColorMode);
  const accent = useProfileStore((s) => s.accent);
  const setAccent = useProfileStore((s) => s.setAccent);
  const override = useProfileStore((s) => s.ageBandOverride);
  const setOverride = useProfileStore((s) => s.setAgeBandOverride);

  return (
    <div className={simple ? 'space-y-4' : 'space-y-6'}>
      <Field title="Couleur du fond">
        <ThemePicker
          value={colorMode}
          onChange={setColorMode}
          options={simple ? simpleThemes(colorMode) : undefined}
        />
      </Field>
      <Field title="Ma couleur préférée">
        <ColorSwatches label="Couleur préférée" value={accent} onChange={setAccent} />
      </Field>
      {simple ? null : (
        <details className="child-options">
          <summary>Style des écrans · {override ? INTERFACE_STYLES[override].name : 'Automatique'}</summary>
          <Field
            title="Choisis le style des écrans"
            hint={override ? INTERFACE_STYLES[override].forChild : 'Le style s’adapte à ton âge.'}
          >
            <Segmented<AgeBand | 'auto'>
              label="Style des écrans"
              value={override ?? 'auto'}
              onChange={(value) => setOverride(value === 'auto' ? null : value)}
              options={[
                { value: 'auto', label: 'Automatique' },
                ...STYLE_ORDER.map((band) => ({ value: band, label: INTERFACE_STYLES[band].name })),
              ]}
            />
          </Field>
        </details>
      )}
    </div>
  );
}

/* ---------- Lecture ---------- */

const FONTS: Array<{ value: ReadingFont; name: string; hint: string; sample: string; family: string }> = [
  {
    value: 'lexend',
    name: 'Lexend',
    hint: 'Lettres rondes et bien aérées pour suivre la ligne',
    sample: 'b d p q · bateau',
    family: 'var(--font-lexend)',
  },
  {
    value: 'atkinson',
    name: 'Atkinson',
    hint: 'Pour mieux distinguer le zéro et la lettre O',
    sample: '0 O · 1 l I',
    family: 'var(--font-atkinson)',
  },
  {
    value: 'andika',
    name: 'Andika',
    hint: 'Formes simples, proches de l’écriture à la main',
    sample: 'a g · b d',
    family: 'var(--font-andika)',
  },
];

const SCALE_LABELS: Array<{ value: TextScale; label: string }> = [
  { value: 1, label: 'Normal' },
  { value: 1.12, label: 'Grand' },
  { value: 1.25, label: 'Très grand' },
];

// Les exemples comprennent les sons des trois familles et des lettres muettes.
const EXAMPLES = ['Un grand bateau glisse sur l’eau.', 'Un chat blanc dort sur le pont.'];

export function ReadingPreviewCard() {
  const font = useProfileStore(s => s.readingFont);
  const extraSpacing = useProfileStore(s => s.extraSpacing);
  const [reader] = useReadingSettings();
  const spacing = reader.espacement === 'profil' ? extraSpacing : reader.espacement === 'aere';
  const [line, setLine] = useState(0);
  return (
    <Card tone="tinted" aria-label="Aperçu du texte" className="space-y-2">
      <p className="text-sm font-semibold text-ink-soft">Essaie de lire</p>
      <div
        className="reading space-y-1 text-ink"
        style={{
          fontFamily: `${FONTS.find(option => option.value === font)?.family ?? 'var(--font-lexend)'}, system-ui, sans-serif`,
          letterSpacing: spacing ? '0.08em' : undefined,
          wordSpacing: spacing ? '0.16em' : undefined,
        }}
      >
        {EXAMPLES.map((text, index) => (
          <p key={text} aria-current={reader.regle && line === index ? 'step' : undefined}
            className={cn('rounded-md px-2 py-0.5', reader.regle && (
              line === index ? 'bg-accent-soft' : reader.mode === 'cacher' ? 'invisible' : 'opacity-45'
            ))}>
            <ReadingText text={text} />
          </p>
        ))}
      </div>
      {reader.regle && (
        <Button size="sm" variant="soft" onClick={() => setLine(line === 0 ? 1 : 0)}>
          {line === 0 ? 'Voir la deuxième phrase' : 'Revoir la première phrase'}
        </Button>
      )}
    </Card>
  );
}

export function ReadingGroup({ simple }: { simple?: boolean }) {
  const group = useId();
  const play = useUiSound();
  const font = useProfileStore((s) => s.readingFont);
  const setFont = useProfileStore((s) => s.setReadingFont);
  const scale = useProfileStore((s) => s.textScale);
  const setScale = useProfileStore((s) => s.setTextScale);
  const spacing = useProfileStore((s) => s.extraSpacing);
  const setSpacing = useProfileStore((s) => s.setExtraSpacing);
  const [reader, setReader] = useReadingSettings();

  const sounds = { tous: 'ou, ch, eau, an…', voyelles: 'ou, au, eau…', consonnes: 'ch, ph, gn…', nasales: 'an, on, in…' };
  const dotted = reader.styleMuettes === 'pointillees';

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <Field title="Taille du texte et des boutons">
          <Segmented<TextScale> label="Taille du texte" value={scale} onChange={setScale} options={SCALE_LABELS} />
        </Field>
        <ReadingPreviewCard />
      </div>
      <div className="min-w-0 space-y-2">
        <details className="child-options" name={group}>
          <summary>Lettres et sons</summary>
          <div className="space-y-3">
            <Toggle checked={reader.syllabes} onChange={syllabes => setReader(prev => ({ ...prev, syllabes }))}
              label="Couper les mots en syllabes" description="Dans « bateau », lis « ba » puis « teau »." />
            <Toggle checked={reader.groupes} onChange={groupes => setReader(prev => ({ ...prev, groupes }))}
              label={`Souligner les sons (${sounds[reader.groupesCibles]})`} />
            <Toggle checked={reader.muettes} onChange={muettes => setReader(prev => ({ ...prev, muettes }))}
              label={dotted ? 'Souligner les lettres muettes en pointillés' : 'Griser les lettres muettes'}
              description="Dans « grand », le d ne se prononce pas." />
          </div>
        </details>
        <details className="child-options" name={group}>
          <summary>Lignes et espaces</summary>
          <div className="space-y-3">
            <Toggle checked={reader.espacement === 'profil' ? spacing : reader.espacement === 'aere'} onChange={value => {
              setSpacing(value);
              // Un ancien réglage du Lecteur peut sinon annuler l’écartement choisi ici.
              if (reader.espacement !== 'profil') setReader(prev => ({ ...prev, espacement: 'profil' }));
            }} label="Espacer les lettres et les mots" />
            <Toggle checked={reader.regle} onChange={regle => setReader(prev => ({ ...prev, regle }))}
              label="Règle de lecture ligne par ligne" description="La ligne que tu lis ressort du texte." />
          </div>
        </details>
        {!simple && <details className="child-options" name={group}>
          <summary>Changer la forme des lettres</summary>
          <div role="radiogroup" onKeyDown={navigateRadios} aria-label="Forme des lettres" className="grid grid-cols-1 gap-3">
            {FONTS.map((option) => {
              const selected = option.value === font;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => {
                    play('tap');
                    setFont(option.value);
                  }}
                  className={cn(
                    'tap flex cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3 text-left transition-colors',
                    selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
                  )}
                  style={{ fontFamily: `${option.family}, system-ui, sans-serif` }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[1.15rem] font-semibold text-ink">{option.name}</span>
                      <span className="rounded bg-bg-deep/70 px-2 py-0.5 text-[0.95rem] font-semibold tracking-wide text-ink">
                        {option.sample}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[0.9rem] text-ink-soft">{option.hint}.</span>
                  </span>
                  {selected ? <Check className="size-5 shrink-0 text-accent-deep dark:text-accent" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </details>}
      </div>
    </div>
  );
}

/* ---------- Sons & mouvement ---------- */

export function SoundMotionGroup({ simple }: { simple?: boolean }) {
  const reduced = useProfileStore(s => s.reducedMotion);
  const setReduced = useProfileStore(s => s.setReducedMotion);
  return (
    <div className="space-y-4">
      <SoundPreferences simple={simple} />
      {!simple && <Toggle checked={reduced} onChange={setReduced} label="Moins d’animations" description="Les images bougent moins." />}
    </div>
  );
}

/* ---------- Mon ordinateur ---------- */

type DeviceChoice = 'auto' | 'TRACKPAD_INTERNAL' | 'EXTERNAL_MOUSE';

export function DeviceGroup() {
  const device = usePrecepteurStore((s) => s.pointingDevice);
  const manual = usePrecepteurStore((s) => s.pointingDeviceManuallySet);
  const setDevice = usePrecepteurStore((s) => s.setPointingDeviceManual);
  const enableAuto = usePrecepteurStore((s) => s.enablePointingDeviceAutoDetection);
  const writingHand = useProfileStore((s) => s.writingHand);
  const setWritingHand = useProfileStore((s) => s.setWritingHand);

  return (
    <div className="space-y-6">
      <Field
        title="J’utilise"
        hint={
          manual
            ? 'Avec le pavé tactile, les boutons sont plus grands.'
            : 'L’application reconnaît ta souris ou ton pavé tactile.'
        }
      >
        <Segmented<DeviceChoice>
          label="Pavé tactile ou souris"
          value={manual ? device : 'auto'}
          onChange={(choice) => (choice === 'auto' ? enableAuto() : setDevice(choice))}
          options={[
            { value: 'auto', label: 'Automatique' },
            { value: 'TRACKPAD_INTERNAL', label: 'Le pavé tactile', icon: <Laptop /> },
            { value: 'EXTERNAL_MOUSE', label: 'Une souris', icon: <Mouse /> },
          ]}
        />
      </Field>
      <Field
        title="J’écris avec"
        hint="Tiens ton stylo de cette main. Avec l’autre, appuie sur Espace pour voir la suite."
      >
        <Segmented<WritingHand>
          label="La main qui tient le stylo"
          value={writingHand}
          onChange={setWritingHand}
          options={[
            { value: 'droite', label: 'La main droite' },
            { value: 'gauche', label: 'La main gauche' },
          ]}
        />
      </Field>
      <HandsDiagram />
    </div>
  );
}
