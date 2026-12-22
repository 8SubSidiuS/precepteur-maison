'use client';

/**
 * Les outils facultatifs sous la réponse : « Dire mon idée » (voix ou mots en vrac) et le clavier à l'écran.
 * Rien ne s'ouvre tout seul à l'écran (sauf le passage en voix quand l'écriture coûte trop).
 */

import { Keyboard as KeyboardIcon, Mic } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { Button } from '@/ui/kit';
import { IdeaShelf } from './IdeaShelf';
import { RadarKeyboard } from './RadarKeyboard';

/** Au clic souris, le focus revient à la page : Entrée valide ensuite la réponse. */
function releaseFocus(event: MouseEvent<HTMLElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

export function AnswerTools({
  shelfOpen,
  onToggleShelf,
  showRadar,
  numeric,
  autoDigitsWithoutShift,
  preserveMathSymbols,
  starter,
  language,
  subject,
  hitboxPx,
  disabled,
  onPose,
  onListeningChange,
}: {
  shelfOpen: boolean;
  onToggleShelf: () => void;
  /** Le clavier à l'écran n'a de sens que si le champ clavier est visible. */
  showRadar: boolean;
  numeric: boolean;
  autoDigitsWithoutShift: boolean;
  preserveMathSymbols?: boolean;
  starter: string;
  language?: 'en'|'fr';
  subject: SubjectBridgeColor;
  hitboxPx: number;
  disabled: boolean;
  onPose: (sentence: string, rawIdea: string) => void;
  onListeningChange: (listening: boolean) => void;
}) {
  const [radarOpen, setRadarOpen] = useState(false);
  const [radarTarget, setRadarTarget] = useState<string | null>(null);
  const choices = numeric
    ? ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', ',', ' ']
    : ['é', 'è', 'à', 'ç', "'", ',', ' '];

  return (
    <div className="space-y-3 border-t border-line/60 pt-3">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Aides pour répondre">
        <Button
          variant="ghost"
          size="sm"
          icon={<Mic />}
          onClick={(event) => {
            onToggleShelf();
            releaseFocus(event);
          }}
        >
          {shelfOpen ? 'Fermer mes idées en vrac' : 'Dire mon idée'}
        </Button>
        {showRadar ? (
          <Button
            variant="ghost"
            size="sm"
            icon={<KeyboardIcon />}
            onClick={(event) => {
              setRadarOpen((open) => !open);
              releaseFocus(event);
            }}
          >
            {radarOpen ? 'Fermer le clavier' : 'Où est la touche ?'}
          </Button>
        ) : null}
      </div>

      {shelfOpen ? (
        <IdeaShelf language={language}
          starter={starter}
          subject={subject}
          hitboxPx={hitboxPx}
          disabled={disabled}
          onPose={onPose}
          onListeningChange={onListeningChange}
          preserveAnswerText={preserveMathSymbols}
        />
      ) : null}
      {radarOpen && showRadar ? <RadarKeyboard target={radarTarget} choices={choices} onTarget={setRadarTarget} autoDigitsWithoutShift={autoDigitsWithoutShift} preserveMathSymbols={preserveMathSymbols} /> : null}
    </div>
  );
}
