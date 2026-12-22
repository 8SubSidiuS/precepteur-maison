'use client';

import { useId, useState } from 'react';
import { Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { EtudeEsquisse } from '../EtudeEsquisse';
import {
  CONSIGNE_ADAPTATION_REEL, LIMITE_ADAPTATION_REEL, TESTS_REEL,
  lectureAdaptationsReel, lectureEssaisReel, nomLoiSimple,
} from '../donnees-studio';
import { Choix, Retour, useTouchesChiffres } from '../ui';
import type { PropsEtape } from './etat';

export function EtapeCrashTest({ atelier, b, maj }: PropsEtape) {
  const [dernierEssai, setDernierEssai] = useState<string | null>(b.crashTest);
  const id = useId();
  const test = atelier.realWorldCrashTest;
  const simple = TESTS_REEL[atelier.id];
  const [personnelle, setPersonnelle] = useState(b.adaptationReel !== undefined && !simple.adaptations.includes(b.adaptationReel));
  const [idee, setIdee] = useState(personnelle ? b.adaptationReel ?? '' : '');
  const essaiAccompli = test.options.some(option => option.id === b.crashTest && option.isPhysicallyValid);
  const essai = test.options.find(option => option.id === dernierEssai);
  const explication = essai ? simple.options[essai.id].explication : undefined;
  const longueurIdee = idee.trim().length;
  const tropLongue = longueurIdee > LIMITE_ADAPTATION_REEL;

  const essayer = (i: number) => {
    const option = test.options[i];
    if (!option) return;
    setDernierEssai(option.id);
    if (option.isPhysicallyValid) maj({ crashTest: option.id });
  };
  useTouchesChiffres(test.options.length, essayer, !essaiAccompli);

  return (
    <div className="space-y-5">
      <Card tone="raised" className="space-y-4 p-6">
        <EtudeEsquisse atelier={atelier.id} variante={b.esquisse ?? 'A'} poussee={b.actions.includes('PUSH_CURSOR_EXTREME')} className="max-w-sm" />
        <Eyebrow>{nomLoiSimple(test.physicalLawName)}</Eyebrow>
        <h2 className="reading text-[1.2rem] leading-snug text-ink">{simple.question}</h2>
        <ReadAloudButton text={lectureEssaisReel(simple)} about="les essais" />
        <div className="space-y-2.5" role="group" aria-label="Les essais">
          {test.options.map((option, i) => (
            <Choix
              key={option.id}
              numero={essaiAccompli ? undefined : i + 1}
              etat={dernierEssai === option.id ? 'choisi' : 'libre'}
              pressed={dernierEssai === option.id}
              onClick={() => essayer(i)}
            >
              {simple.options[option.id].texte}
            </Choix>
          ))}
        </div>
        {essai && explication && (
          <Retour ton={essai.isPhysicallyValid ? 'juste' : 'indice'} titre="Ce que montre l’essai">
            <p>{explication}</p>
            <ReadAloudButton text={explication} about="le résultat de l’essai" />
          </Retour>
        )}
      </Card>

      {essaiAccompli && (
        <Card tone="raised" className="space-y-4">
          <h2 className="text-[1.2rem] text-ink">Ce que je change</h2>
          <p className="reading">{CONSIGNE_ADAPTATION_REEL}</p>
          <ReadAloudButton text={lectureAdaptationsReel(simple)} about="les idées d’adaptation" />
          <fieldset className="space-y-2">
            <legend className="sr-only">Mon idée à garder sur la carte</legend>
            {simple.adaptations.map(adaptation => (
              <label key={adaptation} className="tap flex min-h-11 items-center gap-3 rounded-card border border-line p-3 has-[:checked]:border-accent">
                <input type="radio" name={id} checked={!personnelle && b.adaptationReel === adaptation}
                  onChange={() => {
                    setPersonnelle(false);
                    maj({ adaptationReel: adaptation });
                  }} />
                <span>{adaptation}</span>
              </label>
            ))}
            <label className="tap flex min-h-11 items-center gap-3 rounded-card border border-line p-3 has-[:checked]:border-accent">
              <input type="radio" name={id} checked={personnelle}
                onChange={() => {
                  setPersonnelle(true);
                  maj({ adaptationReel: idee });
                }} />
              <span>Écrire mon idée</span>
            </label>
          </fieldset>
          {personnelle && (
            <div className="space-y-1">
              <label htmlFor={`${id}-idee`} className="font-medium">Mon changement</label>
              <textarea id={`${id}-idee`} rows={3} value={idee} aria-describedby={`${id}-longueur`}
                aria-invalid={tropLongue || undefined}
                className="reading block w-full rounded-card border border-line bg-surface p-3 text-ink"
                onChange={event => {
                  setIdee(event.target.value);
                  maj({ adaptationReel: event.target.value });
                }} />
              <p id={`${id}-longueur`} className="text-sm text-ink-soft">
                {longueurIdee} sur {LIMITE_ADAPTATION_REEL} caractères
              </p>
              {tropLongue && <p role="status" className="reading">Ton idée est gardée entière. Raccourcis-la pour la mettre sur ta carte.</p>}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
