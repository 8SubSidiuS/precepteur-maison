'use client';

/**
 * 5.2 · Un bon nom de fichier — le Précepteur préremplit [date]_[matière]_[exercice] ;
 * l'enfant ne tape que le mot-clé. Le fichier rejoint ensuite son cartable.
 * Remplace l'ancien bloc « Étiquetage Automatique Sans Effort » du DojoErgotherapyHub.
 */

import { Illustration } from './Illustration';
import { FolderInput } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { buildAutoTaggedSchoolFilename } from '@/engines/hardware-ergonomics/dojo-engine';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useUiSound } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { folderLabel, Hint } from './parts';
import type { GameProps } from '../scale';

const SUBJECT = 'ROUGE_MATHS' as const;
const EXERCISE = 'Ex4p52';

export function NamingGame({ onWin }: GameProps) {
  const play = useUiSound();
  const fileDocument = usePrecepteurStore((s) => s.fileDocumentInBridgeCartable);
  const inputRef = useRef<HTMLInputElement>(null);
  const [keyword, setKeyword] = useState('');
  const [filed, setFiled] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  // Même date que celle qu'utilise le cartable (jour local).
  const [dateIso] = useState(() => localIsoDay(new Date()));

  const winTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    inputRef.current?.focus();
    return () => window.clearTimeout(winTimer.current);
  }, []);

  const tagged = buildAutoTaggedSchoolFilename({
    dateIso,
    subjectBridgeColor: SUBJECT,
    exerciseNumber: EXERCISE,
    childKeyword: keyword,
  });
  const ready = (keyword.match(/\p{L}/gu)?.length ?? 0) >= 2;

  const file = () => {
    if (filed) return;
    if (!ready) {
      setHint('Il faut au moins deux lettres pour nommer la fiche.');
      return;
    }
    fileDocument({ subjectBridgeColor: SUBJECT, exerciseNumber: EXERCISE, childKeyword: keyword });
    setFiled(true);
    play('step');
    winTimer.current = window.setTimeout(onWin, 700);
  };

  return (
    <div className="space-y-3">
      <div data-rangee={filed} className="dojo-fiche-nommee flex items-center gap-3 rounded-card border border-line bg-raised px-5 py-4 shadow-soft">
        <Illustration motif="fiche" className="h-16 w-[clamp(4rem,18%,9rem)] shrink-0 rounded-lg" />
        <div>
          <p className="text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Document à nommer</p>
          <p className="font-display text-[1.2rem] text-ink">Fiche de maths · exercice 4, page 52</p>
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="mot-cle" className="block font-semibold text-ink">
          Quel mot t’aidera à retrouver cette fiche ?
        </label>
        <p id="aide-mot-cle" className="text-sm text-ink-soft">Écris au moins deux lettres. Par exemple, « fractions ».</p>
        <input
          id="mot-cle"
          aria-describedby="aide-mot-cle"
          ref={inputRef}
          readOnly={filed}
          type="text"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value.slice(0, 24));
            setHint(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              file();
            }
          }}
          disabled={filed}
          placeholder="ex. Fractions"
          autoComplete="off"
          className="w-full rounded-lg border-2 border-accent bg-raised px-3 py-1.5 font-semibold text-ink outline-none focus:ring-4 focus:ring-accent/25"
        />
        <p className="text-[0.9rem] text-ink-soft" aria-live="polite">
          {ready && <>Nom du fichier · <strong className="break-all text-ink">{tagged.normalizedPdfFilename}</strong></>}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.9rem] text-ink-soft">
          Dossier · {folderLabel(tagged.targetBridgeFolder)}
        </p>
        <Button variant="primary" icon={<FolderInput />} onClick={file} disabled={filed} hint="Entrée">
          Ranger dans mon cartable
        </Button>
      </div>
      <Hint tone={hint ? 'hint' : filed ? 'good' : 'info'}>
        {hint ?? (filed ? 'Rangé et bien nommé !' : null)}
      </Hint>
    </div>
  );
}
