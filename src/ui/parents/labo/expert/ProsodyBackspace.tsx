'use client';

import { useMemo, useState } from 'react';
import { analyzeBackspaceStream } from '@/engines/telemetry-n1/implicit-sensors';
import { analyzeVocalProsodyAndLinguistics } from '@/engines/telemetry-n1/prosody-analyzer';
import { Callout, ExampleBadge, KeyValue, Section, Subhead } from '../../blocks';
import { TextField } from '../../fields';
import { formatNumber } from '../../format';

/** Exemples fixes (aucune donnée réelle) : de quoi comprendre ce que le Précepteur « écoute » et « regarde ». */
const BACKSPACE_DEMO = {
  totalKeystrokesCount: 42,
  samples: [
    { deletedCharsCount: 1, durationMs: 220, deletedText: 'r', replacementKey: 't', remainingTextLengthAfterDelete: 12 },
    { deletedCharsCount: 1, durationMs: 190, deletedText: 'y', replacementKey: 'u', remainingTextLengthAfterDelete: 18 },
    { deletedCharsCount: 3, durationMs: 650, deletedText: 'Je ', remainingTextLengthAfterDelete: 0 },
  ],
};

/** Voix et effacements : comment le Précepteur lit une réponse dictée et les corrections au clavier. */
export function ProsodyBackspaceSection() {
  const [text, setText] = useState('euh attends… je crois que c’est peut-être 142,5 parce qu’on enlève le portail');
  const [pitch, setPitch] = useState(6);
  // La durée de la dictée était figée à 5,5 s quelle que soit la phrase : 35 mots « dits » en 5,5 s donnaient plus de 380 mots par minute.
  // Elle se règle, avec une valeur de départ qui va avec la phrase d'exemple.
  const [seconds, setSeconds] = useState(5.5);
  // Une phrase vide n'a ni débit, ni hésitations, ni mots de doute : rien n'est lu (le moteur rendrait des zéros présentés comme une mesure).
  const dictated = text.trim().length > 0;

  const prosody = useMemo(
    () =>
      analyzeVocalProsodyAndLinguistics({
        transcript: text,
        durationSeconds: seconds,
        silentPauseDurationMs: 400,
        pitchF0Hz: Math.round(235 * (1 + pitch / 100)),
        baselinePitchF0Hz: 235,
        isAnswerAcademicallyCorrect: true,
      }),
    [text, pitch, seconds]
  );
  const backspace = useMemo(() => analyzeBackspaceStream(BACKSPACE_DEMO), []);

  return (
    <Section
      id="voix-effacements"
      title="Voix et effacements"
      lead="Un essai sur un texte inventé, sans microphone. Ces nombres ne disent ni l’humeur, ni la fatigue, ni ce qu’un enfant a compris."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-card border border-line/70 bg-raised p-4">
          <div className="flex items-center gap-2">
            <Subhead>Essayer avec une phrase</Subhead>
            <ExampleBadge />
          </div>
          <TextField label="Phrase d’exemple (modifiable)" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
          <div className="space-y-1.5">
            <label htmlFor="pitch-range" className="block text-[0.88rem] font-medium text-ink">
              Voix plus haute ou plus basse (inventé) : {pitch > 0 ? '+' : ''}
              {pitch} %
            </label>
            <input
              id="pitch-range"
              type="range"
              min={-20}
              max={20}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="h-11 w-full cursor-pointer accent-[var(--c-accent)]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="duration-range" className="block text-[0.88rem] font-medium text-ink">
              Durée de la dictée : {formatNumber(seconds, 1)} s
            </label>
            <input
              id="duration-range"
              type="range"
              min={2}
              max={30}
              step={0.5}
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value))}
              className="h-11 w-full cursor-pointer accent-[var(--c-accent)]"
            />
          </div>
          {!dictated ? (
            <p className="rounded-btn bg-bg-deep/40 px-2.5 py-2 text-[0.86rem] text-ink-soft">
              Écrivez une phrase pour voir ce que Précepteur compte.
            </p>
          ) : null}
          {/* Seuls les comptes, le texte saisi et les paramètres fictifs sont montrés (Tome 12 P0) : ni « ce que cela évoque », ni
              interprétation du moteur, ni décision qu'il en tirerait (ne pas interrompre, rappel dans 3 jours). */}
          {dictated ? <dl>
            <KeyValue label="Vitesse de parole">{prosody.speechRateWpm} mots par minute</KeyValue>
            {/* Le moteur calcule la part des PAUSES faite de « euh » (temps des « euh » sur temps de toutes les pauses), pas la part des mots :
                « Hésitations parlées 76 % » se lisait comme trois mots sur quatre. */}
            <KeyValue label="Part des pauses faite de « euh »">{Math.round(prosody.filledPauseRatio * 100)} %</KeyValue>
            <KeyValue label="Mots de doute · mots de raisonnement">
              {prosody.epistemicHedgeCount} · {prosody.causalConnectorCount}
            </KeyValue>
            <KeyValue label="Voix plus haute ou plus basse">{prosody.pitchF0DeltaPct} %</KeyValue>
          </dl> : null}
          <p className="text-[0.84rem] text-ink-soft">Dire « euh » ou « parce que » ne prouve rien. Cet essai ne change aucun réglage.</p>
        </div>

        <div className="space-y-3 rounded-card border border-line/70 bg-raised p-4">
          <div className="flex items-center gap-2">
            <Subhead>Ce qui est effacé au clavier</Subhead>
            <ExampleBadge />
          </div>
          <p className="text-[0.86rem] text-ink-soft">
            Cet exemple compte les fautes de frappe corrigées et les phrases effacées. On peut effacer pour corriger, ou parce
            qu’on a une meilleure idée. Cela ne dit donc rien de l’état d’un enfant.
          </p>
          <dl>
            <KeyValue label="Touches voisines confondues">
              {backspace.motorNeighborCount} ({Math.round(backspace.motorNeighborSharePct)} %)
            </KeyValue>
            <KeyValue label="Phrases recommencées">{backspace.semanticBurstCount}</KeyValue>
            <KeyValue label="Faux départs abandonnés">{backspace.abortedFalseStartsCount}</KeyValue>
          </dl>
          <Subhead>Ce que vous pouvez faire</Subhead>
          <p className="text-[0.85rem] text-ink-soft">Demandez à votre enfant s’il préfère dicter, toucher des étiquettes ou faire une pause. Ce qu’il vous dit compte plus que ces nombres.</p>
        </div>
      </div>
      <Callout>
        <p>
          Ici, tout est inventé. Dans les devoirs, la dictée passe par votre navigateur (Chrome, Safari…), qui peut envoyer le son à
          son propre service pour le transformer en texte. Précepteur ne garde jamais le son. Il garde seulement le texte, avec le
          travail.
        </p>
      </Callout>
    </Section>
  );
}
