'use client';

/**
 * Outils de régulation accessibles partout (sauf pendant un mini-jeu du Dojo) :
 * - « Respire avec moi » : 60 s de respiration guidée (inspire 4 s · souffle 6 s), arrêt à tout moment.
 * - « Sons et voix » règle la lecture, les bruits de fond et les sons des commandes.
 */

import { motion } from 'framer-motion';
import { Check, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Companion, Sheet } from '@/ui/kit';
import { useByAge } from '@/ui/age';
import { useCalmMotion } from '@/ui/hooks';
import { stopSpeaking } from '@/ui/lib/speech';
import { SoundPreferences } from './SoundPreferences';
import { useUnivers } from '@/ui/univers';

const INHALE_S = 4;
const EXHALE_S = 6;
const CYCLE_S = INHALE_S + EXHALE_S;
const BREATHS = 6;
const TOTAL_S = CYCLE_S * BREATHS;

export function BreatheSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  const calm = useCalmMotion();
  const univers = useUnivers();
  const byAge = useByAge();
  const companion = useProfileStore((s) => s.companion);

  const finished = elapsed >= TOTAL_S;
  useEffect(() => {
    if (!open) {
      setElapsed(0);
      return;
    }
    if (finished) return;
    // La consigne lue à voix haute se tait : « Inspire… » ne se dit pas par-dessus l'énoncé.
    stopSpeaking();
    const id = window.setInterval(() => setElapsed((s) => Math.min(TOTAL_S, s + 1)), 1000);
    return () => window.clearInterval(id);
  }, [open, finished]);

  const inhaling = elapsed % CYCLE_S < INHALE_S;
  const breaths = Math.floor(elapsed / CYCLE_S);

  return (
    <Sheet open={open} onClose={onClose} title={byAge({ explorateur: 'On respire ensemble', aventurier: 'Respire avec moi', pilote: 'Pause respiration' })} size="sm">
      <div className="breath-guide" data-still={calm || undefined}>
        <div className="breath-view" aria-hidden="true">
          <div className="breath-circle relative flex aspect-square max-w-full items-center justify-center">
            {/* `initial` : sans lui, le cercle naît à sa taille d'inspiration et la première inspiration (4 s) ne bouge pas. */}
            <motion.div
              className="absolute inset-0 rounded-full bg-accent-soft"
              initial={calm ? false : { scale: 0.62 }}
              animate={calm || finished ? { scale: 0.8 } : { scale: inhaling ? 1 : 0.62 }}
              transition={{ duration: inhaling ? INHALE_S : EXHALE_S, ease: 'easeInOut' }}
            />
            <motion.div
              className="absolute inset-6 rounded-full border-2 border-accent/30"
              initial={calm ? false : { scale: 0.7 }}
              animate={calm || finished ? { scale: 0.8 } : { scale: inhaling ? 1 : 0.7 }}
              transition={{ duration: inhaling ? INHALE_S : EXHALE_S, ease: 'easeInOut' }}
            />
            {companion.visible && <Companion mood={finished ? 'fier' : 'calme'} size={88} univers={univers.id}
              title={companion.name} scene="focus" />}
          </div>
        </div>
        <div className="breath-cue">
          <p aria-live="polite" aria-atomic="true" className="font-display">
            {finished ? 'Pause terminée' : inhaling ? 'Inspire…' : 'Souffle doucement…'}
          </p>
          <div className="breath-steps" aria-hidden="true">
            {Array.from({ length: BREATHS }, (_, index) =>
              <span key={index} data-step={index < breaths ? 'done' : index === breaths ? 'now' : undefined}>
                {index < breaths && <Check size={14} strokeWidth={3} />}
              </span>)}
          </div>
          <p className="text-ink-soft">
            {finished ? 'Tu peux reprendre quand tu veux.' : `Respiration ${breaths + 1} sur ${BREATHS}`}
          </p>
        </div>
        <div className="breath-actions">
          {finished && <Button variant="ghost" icon={<RotateCcw />} onClick={() => setElapsed(0)}>Encore une minute</Button>}
          <Button variant={finished ? 'primary' : 'secondary'} onClick={onClose}>
            {finished ? 'Je reprends' : 'J’arrête là'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

export { ambientButtonLabel } from './SoundPreferences';

export function AmbientSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Sons et voix" size="sm"
      footer={<Button onClick={onClose} block>Je reprends</Button>}>
      <SoundPreferences />
    </Sheet>
  );
}
