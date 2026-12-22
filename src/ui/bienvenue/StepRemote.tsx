'use client';

/** Essai local des aides. Aucun geste ici ne devient un indice sur les besoins de l’enfant. */
import { ArrowRight, LifeBuoy, Scissors } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { useAgeUi } from '@/ui/age';
import { Button, Card } from '@/ui/kit';
import { REMOTE_BUTTONS, RemoteHelpSheet, isExtraHelp } from '@/ui/shell/RemoteDock';
import { isSheetOpen } from './keys';
import { StepScreen } from './MeetingFrame';
import { PassionGlyph } from './PassionGlyph';
import type { NavProps } from './StepsCompanion';

const extra = REMOTE_BUTTONS.filter(isExtraHelp);
const long = 'Au début de la partie, tu as 3 cartes dans ta main. Tu en gagnes 2 de plus. Combien de cartes as-tu maintenant ?';
const short = 'Tu as 3 cartes. Tu en gagnes 2. Combien en tout ?';

function ExampleHelp({ active, passion }: { active: RemoteKeyId; passion?: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (active === 'F2') return (
    <div role="img" aria-label="3 cartes et encore 2 cartes" className="flex items-center justify-center gap-1">
      {[1, 2, 3, 0, 4, 5].map(i => i === 0 ? <span key={0} className="px-1 text-xl">+</span> :
        <span key={i} className={`flex aspect-[3/4] min-w-0 w-12 items-center justify-center rounded-lg border ${i < 4
          ? 'border-accent/50 bg-accent-soft text-accent' : 'border-kelp/50 bg-kelp-soft text-kelp'}`}>
          <PassionGlyph passion={{ id: '', label: passion ?? 'Animaux & nature' }} className="size-6 max-w-full" />
        </span>)}
    </div>
  );
  if (active === 'F3') return <p>Pour commencer, écris <strong>3 + 2 = …</strong></p>;
  if (active === 'F4') return (
    <div className="space-y-2">
      <p>Choisis ta réponse.</p>
      <div className="flex flex-wrap gap-2">
        {[4, 5, 6].map(n => (
          <Button key={n} size="sm" aria-pressed={picked === n} variant={picked === n ? 'soft' : 'secondary'}
            onClick={() => setPicked(n)}>{n} cartes</Button>
        ))}
      </div>
      <p role="status">{picked === null ? null : picked === 5 ? 'Oui, 3 + 2 = 5 cartes.' : 'Pars de 3 et avance de 2. Tu peux réessayer.'}</p>
    </div>
  );
  if (active === 'F6') return <p>Dans un devoir, ce bouton te permet de dire que quelque chose te semble faux.</p>;
  return null;
}

export function RemoteStep({ next, back, passion, passed, onPassed }: NavProps & {
  passion?: string;
  passed: boolean;
  onPassed: () => void;
}) {
  const { band } = useAgeUi();
  const [folded, setFolded] = useState(passed);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<RemoteKeyId>('F1');
  const message = useRef<HTMLParagraphElement>(null);
  const fold = useCallback(() => {
    if (folded) return;
    setFolded(true);
    onPassed();
  }, [folded, onPassed]);

  useEffect(() => {
    if (folded) message.current?.focus();
  }, [folded]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || isSheetOpen()) return;
      const key = REMOTE_BUTTONS.find(button => button.key === event.key)?.key;
      if (!key || (!folded && key !== 'F1')) return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === 'F1') fold();
      setActive(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fold, folded]);

  const speech = folded ? undefined : 'On va essayer des aides pour tes devoirs.';
  const quiet = active === 'F5';
  return (
    <StepScreen title={folded ? 'La même question en plus court' : 'Essaie une aide'}
      speech={speech} speechText={speech} mood="curieux" companionSize={80}
      primary={folded ? { label: 'Continuer', iconRight: <ArrowRight />, onClick: next } : undefined}
      onBack={back} onSkip={folded ? undefined : next} skipLabel="Passer cet exemple">
      <Card tone="raised" className="space-y-4">
        <p className="text-sm font-semibold text-ink-soft">Exemple</p>
        <p ref={message} data-step-title="" className="reading text-xl font-medium outline-none" tabIndex={-1}>{folded ? short : long}</p>
        {!folded ? (
          <div className="space-y-2">
            <p>Pour raccourcir la question, choisis « {REMOTE_BUTTONS[0].label[band]} ».</p>
            <Button icon={<Scissors />} hint="F1" onClick={fold} variant="primary">{REMOTE_BUTTONS[0].label[band]}</Button>
          </div>
        ) : (
          <>
            <div aria-live="polite">
              {active === 'F1' ? <p>Tu peux essayer une autre aide ou continuer.</p>
                : <ExampleHelp key={active} active={active} passion={passion} />}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button icon={<LifeBuoy />} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
                Mes aides
              </Button>
              {!quiet && <Button variant="ghost" icon={REMOTE_BUTTONS[5].icon} hint="F6"
                aria-pressed={active === 'F6'} onClick={() => setActive('F6')}>{REMOTE_BUTTONS[5].label[band]}</Button>}
              {active !== 'F1' && <Button variant="ghost" onClick={() => {
                setActive('F1');
                message.current?.focus();
              }}>Annuler l’aide</Button>}
            </div>
            <RemoteHelpSheet open={open} onClose={() => setOpen(false)} buttons={extra}
              activeKey={active} onPick={setActive} />
          </>
        )}
      </Card>
      {folded && !quiet && <details className="child-options">
        <summary>Revoir la question de départ</summary>
        <p className="reading">{long}</p>
      </details>}
    </StepScreen>
  );
}
