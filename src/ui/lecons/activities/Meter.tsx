'use client';
import { useState } from 'react';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { meterState, meterDrawing, type CurrentStep } from '@/engines/lesson-visual/activities/meter';
import { french } from '@/engines/lesson-visual/activities/figures';
import { Button } from '@/ui/kit';
import { Picture } from './Placement';

export function Meter({
  activity: a,
  onAttempt,
  stacked = false,
}: {
  activity: ActivityOf<'electric_meter'>;
  onAttempt?: () => void;
  stacked?: boolean;
}) {
  const [bypass, setBypass] = useState(false);
  const [compared, setCompared] = useState(false);
  const [mode, setMode] = useState<'ammeter' | 'voltmeter'>('ammeter');
  const [step, setStep] = useState<CurrentStep>(0);
  const [series, setSeries] = useState<boolean | null>(null);
  const amps = mode === 'ammeter';
  const unit = amps ? 'A' : 'V';
  const reading = (direct: boolean) => {
    const s = meterState(a, direct);
    return french(amps ? s.current_amp : s.load_volts) + ' ' + unit;
  };
  const pathCaption = [
    '',
    amps ? 'Le courant sort du + de la pile et passe dans l’ampèremètre A.' : 'Le courant sort du + de la pile et suit le fil du haut.',
    bypass ? 'Au croisement, le courant contourne le frein R par le fil direct.' : 'Le courant descend dans le frein R.',
    'Le fil du bas ramène le courant au − de la pile. La boucle est fermée.',
  ][step];
  const feedback = series === null ? '' : series === amps
    ? amps ? 'Exact ! Tout le courant de la boucle passe dans A. C’est un branchement en série.'
      : 'Exact ! V relie les deux côtés de R pour mesurer la tension. C’est un branchement en dérivation.'
    : amps ? 'Suis le fil du haut. Peut-on aller du + au frein R sans passer par le rond A ?'
      : 'Pars du rond V. Regarde où chacun de ses deux fils rejoint le frein R.';

  return (
    <div className={stacked ? 'space-y-4' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'}>
      <div className="min-w-0 space-y-2">
        <div role="group" aria-label="Appareil de mesure" className="flex flex-wrap gap-1 rounded-btn bg-raised p-1">
          {(['ammeter', 'voltmeter'] as const).map(m => <Button key={m} size="sm"
            className="grow basis-auto px-2.5" variant={mode === m ? 'secondary' : 'ghost'} aria-pressed={mode === m}
            onClick={() => { if (mode !== m) { setMode(m); setSeries(null); } }}>
            {m === 'ammeter' ? 'Ampèremètre' : 'Voltmètre'}
          </Button>)}
        </div>
        <Picture drawing={meterDrawing(a, bypass, mode, step)}
          alt={`Circuit ${bypass ? 'avec' : 'sans'} fil direct. ${amps ? 'A se trouve sur le fil du haut' : 'V est relié aux deux côtés de R'}. Mesure affichée : ${reading(bypass)}.`} />
        <Button size="sm" variant="secondary" onClick={() => {
          setStep(step === 1 ? 2 : step === 2 ? 3 : 1);
          onAttempt?.();
        }}>{step === 0 ? 'Suivre le courant' : step === 3 ? 'Revoir le trajet' : 'Étape suivante'}</Button>
        <p role="status" aria-atomic="true" className="text-sm text-ink empty:hidden">
          {step > 0 && <><strong>{step} sur 3</strong> · {pathCaption}</>}
        </p>
      </div>
      <div className="min-w-0 space-y-4">
        <fieldset className="space-y-2">
          <legend className="font-semibold text-ink">Que devient {amps ? 'l’intensité du courant' : 'la tension aux bornes de R'} avec un fil direct ?</legend>
          <div className="grid grid-cols-2 gap-2">
            {[false, true].map(direct => <Button key={String(direct)} size="sm"
              className="py-2" variant={bypass === direct ? 'soft' : 'secondary'} aria-pressed={bypass === direct}
              onClick={() => {
                if (bypass === direct) return;
                setBypass(direct);
                setCompared(true);
                onAttempt?.();
              }}>
              <span className="block">{direct ? 'Avec le fil' : 'Sans le fil'}</span>
              <span className="block font-semibold tabular-nums">{!direct || compared ? reading(direct) : 'Essayer'}</span>
            </Button>)}
          </div>
          {compared && <p role="status" className="text-sm text-ink">{bypass
            ? `Avec le fil direct, ${amps ? 'l’intensité du courant augmente.' : 'la tension aux bornes de R tombe à zéro.'}`
            : 'Sans le fil direct, le courant traverse à nouveau le frein R.'}</p>}
          {bypass && <p className="text-sm text-ink-soft">Fais ce court-circuit seulement à l’écran. Avec une vraie pile, la pile et les fils peuvent chauffer très fort.</p>}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-semibold text-ink">Comment est branché le rond {unit} ?</legend>
          <div className="flex flex-wrap gap-2">
            {[true, false].map(choice => <Button key={String(choice)} size="sm"
              variant={series === choice ? 'soft' : 'secondary'} aria-pressed={series === choice}
              onClick={() => { setSeries(choice); onAttempt?.(); }}>
              {choice ? 'Sur le même chemin (en série)' : 'De chaque côté de R (en dérivation)'}
            </Button>)}
          </div>
          <p role="status" className="text-sm text-ink empty:hidden">{feedback}</p>
        </fieldset>

        <details className="rounded-btn bg-raised px-3 text-sm text-ink">
          <summary className="min-h-11 cursor-pointer content-center font-medium">Lire les symboles du circuit</summary>
          <ul className="space-y-1 pb-3">
            <li><strong>G = la pile.</strong> Elle fournit l’énergie du circuit.</li>
            <li><strong>R = le frein électrique.</strong> Cette résistance limite le courant.</li>
            <li><strong>Ampères (A).</strong> Ils mesurent l’intensité du courant, son débit.</li>
            <li><strong>Volts (V).</strong> Ils mesurent la tension entre deux points.</li>
          </ul>
        </details>
      </div>
    </div>
  );
}
