'use client';

import { Check, Eye, EyeOff, Mic, NotebookPen, Sparkles, Square } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { familyChallengeFor } from '@/shared/familyChallenge';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useParentLabel, useProfileStore } from '@/stores/useProfileStore';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { Button, Sheet } from '@/ui/kit';
import { missionShortTitle } from '@/ui/missions';
import { clearDraft, prideDraftKey, readDraft, writeDraft } from '@/ui/mission/stepDraft';
import { dictationErrorLine, useDictationCommit } from './shared';
import { cleanSecretAnswer, conceptKeyForMission, localizeParentWords, unquote } from './text';

const MAX_SENTENCE = 220;

/** Deux bonus indépendants après l'arrivée. Aucun ne pilote la progression du devoir. */
export function PrideMoment({ mission }: { mission: SlicedHomeworkMission }) {
  const parent = useParentLabel();
  const [game, setGame] = useState(false);
  const [note, setNote] = useState<'closed' | 'open' | 'saved'>('closed');
  const savedRef = useFocusOnMount<HTMLParagraphElement>(note === 'saved');
  const draft = readDraft(prideDraftKey(mission.missionId));

  return (
    <section aria-label="Bonus facultatifs" className="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-4 print:hidden max-sm:flex-col">
      <span className="text-sm text-ink-soft">Si tu veux</span>
      <Button variant="ghost" icon={<Sparkles />} onClick={() => setGame(true)} aria-haspopup="dialog">
        Jouer avec {parent}
      </Button>
      {note === 'saved' ? (
        <p role="status" ref={savedRef} tabIndex={-1} className="flex items-center gap-2 font-semibold text-kelp outline-none">
          <Check className="size-5" aria-hidden="true" /> Souvenir gardé dans Mes exploits
        </p>
      ) : (
        <Button variant="ghost" icon={<NotebookPen />} onClick={() => setNote('open')} aria-haspopup="dialog">
          {draft ? 'Reprendre mon souvenir' : 'Ajouter un souvenir'}
        </Button>
      )}
      {game && <FamilyGame mission={mission} onClose={() => setGame(false)} />}
      {note === 'open' && <PersonalNote mission={mission} onClose={saved => setNote(saved ? 'saved' : 'closed')} />}
    </section>
  );
}

function FamilyGame({ mission, onClose }: { mission: SlicedHomeworkMission; onClose: () => void }) {
  const parent = useParentLabel();
  const nickname = useProfileStore(s => s.parentNickname);
  const [revealed, setRevealed] = useState(false);
  const challenge = familyChallengeFor(mission);
  const question = localizeParentWords(unquote(challenge.trapQuestionForParent), nickname);
  const secret = localizeParentWords(cleanSecretAnswer(challenge.secretAnswerKey), nickname);

  return (
    <Sheet open onClose={onClose} title="À ta famille de deviner">
      <div className="space-y-4 [overflow-wrap:anywhere]">
        <p>Lis cette question à {parent}.</p>
        <blockquote className="reading rounded-card bg-lilac-soft px-5 py-4 font-display text-xl text-ink">
          {question}
        </blockquote>
        {secret && (
          <>
            <Button variant="secondary" icon={revealed ? <EyeOff /> : <Eye />} onClick={() => setRevealed(!revealed)}>
              {revealed ? 'Cacher la réponse' : 'Voir la réponse'}
            </Button>
            {revealed && <p role="status" className="reading rounded-card bg-kelp-soft p-4 text-ink">{secret}</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Seul un enregistrement explicite ajoute les mots de l'enfant à Mes exploits. */
function PersonalNote({ mission, onClose }: { mission: SlicedHomeworkMission; onClose: (saved: boolean) => void }) {
  const draftKey = prideDraftKey(mission.missionId);
  const [sentence, setSentence] = useState(() => readDraft(draftKey));
  const [tooShort, setTooShort] = useState(false);
  const finished = useRef(false);
  const fieldId = useId();
  const recordBreakthrough = usePrecepteurStore(s => s.recordNewEpisodicBreakthroughNode);

  function update(text: string) {
    const value = text.slice(0, MAX_SENTENCE);
    writeDraft(draftKey, value);
    setSentence(value);
    setTooShort(false);
  }
  const append = (heard: string) => `${sentence.trim()} ${heard}`.trim().slice(0, MAX_SENTENCE);
  const dictation = useDictationCommit(heard => update(append(heard)));

  function close(save: boolean) {
    if (finished.current) return;
    // Récupère aussi les derniers mots si le micro vient d'être arrêté.
    const heard = dictation.takePending();
    const quote = heard ? append(heard) : sentence.trim();
    if (heard) update(quote);
    if (save && quote.length < 3) {
      setTooShort(true);
      return;
    }
    finished.current = true;
    if (save) {
      recordBreakthrough({
        labelFr: `Victoire — ${missionShortTitle(mission) || mission.title}`,
        linkedConceptKey: conceptKeyForMission(mission),
        childBreakthroughQuoteFr: quote,
      });
      clearDraft(draftKey);
    }
    onClose(save);
  }

  return (
    <Sheet open onClose={() => close(false)} title="Mon souvenir">
      <div className="space-y-3">
        <label htmlFor={fieldId} className="block font-semibold text-ink">Un mot, une astuce ou une petite victoire</label>
        <textarea
          id={fieldId}
          value={sentence}
          onChange={event => update(event.target.value)}
          rows={3}
          maxLength={MAX_SENTENCE}
          aria-invalid={tooShort}
          className="w-full resize-none rounded-btn border-2 border-line bg-raised px-4 py-3 text-ink focus:border-accent focus:outline-none"
        />
        {tooShort && <p role="alert" className="text-hint">Il faut au moins trois caractères pour garder ce souvenir.</p>}
        {dictation.listening && <p role="status" className="text-ink-soft">Je t’écoute… {dictation.transcript}</p>}
        {dictation.error && <p role="status" className="text-hint">{dictationErrorLine(dictation.error, 'write')}</p>}
        {dictation.heardNothing && <p role="status" className="text-hint">Je n’ai rien entendu. Tu peux réessayer ou l’écrire.</p>}
        <div className="flex flex-wrap items-center gap-3">
          {dictation.supported && (
            <Button variant="secondary" icon={dictation.listening ? <Square /> : <Mic />} onClick={dictation.toggle}>
              {dictation.listening ? 'J’ai fini de parler' : 'Je le dis à voix haute'}
            </Button>
          )}
          <Button variant="primary" icon={<Check />} onClick={() => close(true)}>
            Garder dans Mes exploits
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
