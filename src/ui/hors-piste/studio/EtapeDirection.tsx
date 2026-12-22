'use client';

/**
 * Étape 4 — Les outils de direction. L’enfant dirige l’esquisse : il garde, il jette ce qui est
 * trop cliché, il pousse le curseur. Chaque outil a un effet visible ; il en faut au moins un :
 * jamais de bouton magique qui ferait tout à sa place.
 */

import { motion } from 'framer-motion';
import { Check, X, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StudioDirectionActionType } from '@/engines/daily-life/studio-director';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Card } from '@/ui/kit';
import { EtudeEsquisse } from '../EtudeEsquisse';
import { trouverEsquisse } from '../donnees-studio';
import { useTexte } from '../ui';
import { nettoyerTitreEsquisse } from './EtapeEsquisses';
import { dessinSeul, type PropsEtape } from './etat';
import { RelectureStudio } from './RelectureStudio';

function Outil({
  actif,
  icone,
  titre,
  detail,
  onClick,
}: {
  actif: boolean;
  icone: ReactNode;
  titre: string;
  detail: string;
  onClick: () => void;
}) {
  const play = useUiSound();
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={() => {
        play(actif ? 'tap' : 'unlock');
        onClick();
      }}
      className={cn(
        'tap flex cursor-pointer flex-col items-start gap-1.5 rounded-card border-2 px-4 py-4 text-left transition-all',
        actif ? '-translate-y-0.5 border-accent bg-accent-soft shadow-lift' : 'border-line bg-raised shadow-soft hover:border-ink-faint'
      )}
    >
      <span className="flex items-center gap-2 font-display text-[1.15rem] text-ink">
        <span className={cn('flex size-8 items-center justify-center rounded-full', actif ? 'bg-accent text-on-accent' : 'bg-bg-deep text-ink-soft')}>
          {icone}
        </span>
        {titre}
      </span>
      <span className="text-[0.88rem] text-ink-soft">{detail}</span>
    </button>
  );
}

export function EtapeDirection({ atelier, b, maj, etincelle }: PropsEtape) {
  const t = useTexte();
  const byAge = useByAge();
  const { base, calm } = useMotionTokens();
  const esquisse = trouverEsquisse(atelier, b.esquisse ?? 'A');
  const a = (action: StudioDirectionActionType) => b.actions.includes(action);
  const basculer = (action: StudioDirectionActionType) =>
    maj({ actions: a(action) ? b.actions.filter((x) => x !== action) : [...b.actions, action] });

  if (dessinSeul(b, etincelle)) return <RelectureStudio atelier={atelier} b={b} maj={maj} etincelle={etincelle} />;

  return (
    <div className="space-y-4">
      {b.relecture ? <RelectureStudio atelier={atelier} b={b} maj={maj} etincelle={etincelle} /> : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <Card tone="plain" className="space-y-1 p-4">
            <p className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-ink-faint">Ton esquisse {esquisse.sketchId}</p>
            <p className="font-display text-[1.15rem] text-ink">{t(nettoyerTitreEsquisse(esquisse.title))}</p>
            <p className="reading text-[0.95rem] text-ink-soft">{t(esquisse.pitchFr)}</p>
          </Card>

          <figure className="hp-plan relative w-full">
            <EtudeEsquisse atelier={atelier.id} variante={esquisse.sketchId} poussee={a('PUSH_CURSOR_EXTREME')} />
            {a('KEEP_ELEMENT') && <span className="hp-epingle"><Check aria-hidden="true" size={16} /> Idée gardée</span>}
            {a('REJECT_CLICHE') && b.clichePrecise.trim() && (
              <figcaption className="hp-rature"><span className="sr-only">Cliché jeté · </span><s>{b.clichePrecise.trim()}</s></figcaption>
            )}
          </figure>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5" role="group" aria-label="Outils pour retoucher ton idée">
            <Outil
              actif={a('KEEP_ELEMENT')}
              icone={<Check className="size-5" />}
              titre={byAge({ explorateur: 'Je garde', aventurier: 'Garde ça', pilote: 'Garder' })}
              detail="Cette idée me plaît, elle reste."
              onClick={() => basculer('KEEP_ELEMENT')}
            />
            <Outil
              actif={a('REJECT_CLICHE')}
              icone={<X className="size-5" />}
              titre={byAge({ explorateur: 'Je jette', aventurier: 'Jette ça', pilote: 'Jeter' })}
              detail="Un cliché, c’est une idée vue partout. Je la retire."
              onClick={() => basculer('REJECT_CLICHE')}
            />
            <Outil
              actif={a('PUSH_CURSOR_EXTREME')}
              icone={<Zap className="size-5" />}
              titre={byAge({ explorateur: 'Plus fou !', aventurier: 'Pousse l’idée à fond', pilote: 'Pousser à fond' })}
              detail="Je rends mon idée encore plus folle."
              onClick={() => basculer('PUSH_CURSOR_EXTREME')}
            />
          </div>

          {a('KEEP_ELEMENT') ? (
            <motion.div initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: base }}>
              <Card tone="kelp" className="space-y-1 p-4">
                <p className="font-display text-[1.05rem] text-ink">Idée gardée</p>
                <p className="reading text-[0.95rem] text-ink">{t(esquisse.technicalHighlightFr)}</p>
              </Card>
            </motion.div>
          ) : null}

          {a('REJECT_CLICHE') ? (
            <motion.div initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: base }}>
              <Card tone="plain" className="space-y-2 p-4">
                <label htmlFor="cliche" className="block font-display text-[1.05rem] text-ink">
                  Qu’est-ce qui est trop cliché ? <span className="text-[0.9rem] font-normal text-ink-soft">(si tu veux le dire)</span>
                </label>
                <input
                  id="cliche"
                  type="text"
                  value={b.clichePrecise}
                  maxLength={90}
                  onChange={(e) => maj({ clichePrecise: e.target.value })}
                  placeholder="Par exemple : le héros qui sauve tout le monde"
                  className="w-full rounded-card border-2 border-line bg-surface px-3 py-3 text-[1rem] text-ink focus:border-accent"
                />
              </Card>
            </motion.div>
          ) : null}

          {a('PUSH_CURSOR_EXTREME') ? (
            <motion.div initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: base }}>
              <Card tone="wax" className="space-y-3 p-4">
                <div className="flex items-center gap-3" aria-hidden="true">
                  <span className="text-[0.8rem] font-semibold text-ink-soft">Normal</span>
                  <span className="relative h-3 flex-1 rounded-full bg-raised/80">
                    <motion.span
                      initial={calm ? false : { width: '20%' }}
                      animate={{ width: '100%' }}
                      transition={{ duration: base * 3, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-y-0 left-0 rounded-full bg-wax"
                    />
                  </span>
                  <span className="text-[0.8rem] font-semibold text-ink">À fond</span>
                </div>
                <p className="reading text-[0.98rem] text-ink">{t(esquisse.pushedVariantFr.replace(/^⚡?\s*Curseur poussé\s*:\s*/u, ''))}</p>
              </Card>
            </motion.div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
