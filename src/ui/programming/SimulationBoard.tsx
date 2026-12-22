'use client';

import { motion } from 'framer-motion';
import type { Execution } from '@/engines/programming';
import { useMotionTokens } from '@/ui/hooks';
import { findNumberedBlock, HEADING, OP_LABELS } from './editing';

const ARROWS = { north: '↑', east: '→', south: '↓', west: '←' };
const BEARINGS = { north: 0, east: 90, south: 180, west: 270 };
const ART = '/illustrations/gouache-v1/hp-';

export function SimulationBoard({ execution, planning = false }: { execution: Execution; planning?: boolean }) {
  const { slow } = useMotionTokens();
  const { scene, state, currentBlockId, error } = execution;
  const trace = error?.code !== 'step-limit' && execution.trace?.blockId === currentBlockId ? execution.trace : null;
  const description = `Grille de ${scene.width} colonnes et ${scene.height} lignes. Quai en colonne ${scene.goal.x + 1}, ligne ${scene.goal.y + 1}. Obstacles : ${scene.obstacles.length ? scene.obstacles.map(p => `colonne ${p.x + 1}, ligne ${p.y + 1}`).join(' ; ') : 'aucun'}.`;
  const previous = trace?.before ?? state;
  const bearing = BEARINGS[state.direction];
  const current = currentBlockId ? findNumberedBlock(execution.program.blocks, currentBlockId) : undefined;
  const turn = trace?.op === 'turn' && current?.block.op === 'turn' ? current.block.angle : 0;
  const feedback = error?.message ?? trace?.message;
  const stepLabel = error?.code === 'step-limit' ? `Arrêt avant le pas ${execution.steps + 1}` : `Pas ${execution.steps}`;
  const arrival = state.x === scene.goal.x && state.y === scene.goal.y;
  // Les consignes et les blocs disent toujours « Cap », même quand le compagnon est masqué.
  const activeLabel = 'Cap';

  return <div className="space-y-2.5">
    <div aria-hidden="true" className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
      <span className="rounded border border-dashed border-ink/50 bg-surface px-2 py-0.5 font-medium text-ink">
        Départ : colonne {scene.initial.x + 1}, ligne {scene.initial.y + 1}
      </span>
      <span className="rounded border border-cap bg-cap-soft px-2 py-0.5 font-medium text-ink">
        Arrivée : quai (colonne {scene.goal.x + 1}, ligne {scene.goal.y + 1}{scene.goal.direction ? `, vers ${HEADING[scene.goal.direction]} ${ARROWS[scene.goal.direction]}` : ''})
      </span>
      {scene.obstacles.length > 0 && (
        <span className="rounded border border-line bg-raised px-2 py-0.5 font-medium text-ink">Rocher = case bloquée</span>
      )}
    </div>

    <div className="mx-auto w-full max-w-lg space-y-1">
      <div aria-hidden="true" className="grid pl-10 text-center text-[0.72rem] font-semibold text-ink-soft"
        style={{ gridTemplateColumns: `repeat(${scene.width}, minmax(0, 1fr))` }}>
        {Array.from({ length: scene.width }, (_, col) => <span key={col}>Col. {col + 1}</span>)}
      </div>
      <div className="flex items-stretch gap-1">
        <div aria-hidden="true" className="grid w-9 shrink-0 items-center pr-1 text-right text-[0.72rem] font-semibold text-ink-soft"
          style={{ gridTemplateRows: `repeat(${scene.height}, minmax(0, 1fr))` }}>
          {Array.from({ length: scene.height }, (_, row) => <span key={row}>Lig. {row + 1}</span>)}
        </div>
        <div role="img" aria-label={description} className="relative grid min-w-0 flex-1 overflow-hidden rounded-2xl border-2 border-cap bg-sea bg-cover"
          style={{ gridTemplateColumns: `repeat(${scene.width}, minmax(0, 1fr))`, backgroundImage: `url(${ART}grille-eau.webp)` }}>
          {Array.from({ length: scene.width * scene.height }, (_, i) => {
            const x = i % scene.width, y = Math.floor(i / scene.width);
            const start = scene.initial.x === x && scene.initial.y === y;
            const goal = scene.goal.x === x && scene.goal.y === y;
            const obstacle = scene.obstacles.some(p => p.x === x && p.y === y);
            const tokenHere = state.x === x && state.y === y;
            return <div key={i} aria-hidden="true"
              className={`relative aspect-square min-w-0 border text-slate-950 ${goal ? 'border-2 border-wax bg-wax/20' : start ? 'border-dashed border-white/85' : 'border-white/45'}`}>
              {start && !goal && !tokenHere && (
                <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[0.65rem] font-semibold leading-tight sm:text-xs">
                  <span className="rounded border border-dashed border-slate-700 bg-white/90 px-1.5 py-0.5">Départ</span>
                </span>
              )}
              {obstacle && <img src={ART + 'rocher.webp'} alt="" className="absolute left-[16%] top-[14%] h-[56%] w-[68%] object-contain" />}
              {goal && <img src={ART + 'quai.webp'} alt="" className="absolute right-[4%] top-[12%] h-[60%] w-[28%] object-contain" />}
              {(goal || obstacle) && <span className="absolute inset-x-0 bottom-1 text-center text-[0.65rem] font-semibold leading-tight sm:text-xs">
                <span className="rounded bg-white/95 px-1.5 py-0.5 shadow-sm">{goal ? `Quai${scene.goal.direction ? ` ${ARROWS[scene.goal.direction]}` : ''}` : 'Rocher'}</span>
              </span>}
            </div>;
          })}
          {trace?.op === 'move' && (previous.x !== state.x || previous.y !== state.y) && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${scene.width} ${scene.height}`} aria-hidden="true">
              <line x1={previous.x + .5} y1={previous.y + .5} x2={state.x + .5} y2={state.y + .5}
                stroke="#163b4b" strokeWidth=".11" strokeLinecap="round" />
              <line x1={previous.x + .5} y1={previous.y + .5} x2={state.x + .5} y2={state.y + .5}
                stroke="#ecf8f5" strokeWidth=".055" strokeLinecap="round" strokeDasharray=".04 .1" />
              <circle cx={previous.x + .5} cy={previous.y + .5} r=".09" fill="#163b4b" stroke="#ecf8f5" strokeWidth=".04" />
            </svg>
          )}
          <motion.div key={`${scene.id}-${execution.steps}`} aria-hidden="true" className="pointer-events-none absolute"
            style={{ left: `${100 * state.x / scene.width}%`, top: `${100 * state.y / scene.height}%`,
              width: `${100 / scene.width}%`, height: `${100 / scene.height}%` }}
            initial={slow && trace ? { x: `${100 * (previous.x - state.x)}%`, y: `${100 * (previous.y - state.y)}%` } : false}
            animate={{ x: '0%', y: '0%' }} transition={{ duration: slow, ease: 'easeOut' }}>
            <motion.div className="absolute left-[20%] top-[16%] h-[58%] w-[60%]" initial={slow && trace ? { rotate: bearing - turn } : false}
              animate={{ rotate: bearing }} transition={{ duration: slow, ease: 'easeOut' }}>
              <svg viewBox="0 0 20 14" className="absolute -top-2 left-1/2 h-3.5 w-4 -translate-x-1/2 drop-shadow-[0_1px_2px_rgba(15,23,42,0.85)]" aria-hidden="true">
                <path d="M10 1 L18 12 H2 Z" fill="#fef08a" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
              </svg>
              <img src={ART + 'pion.webp'} alt="" className="h-full w-full object-contain" />
              {state.signal && <span className="absolute left-1/2 top-[29%] size-[18%] -translate-x-1/2 rounded-full border border-white bg-amber-300 shadow-[0_0_5px_2px_#ffe595]" />}
            </motion.div>
            {arrival ? (
              <span className="absolute left-1 top-1 rounded bg-slate-900/90 px-1 py-0.5 text-[0.65rem] font-bold leading-none text-white">{ARROWS[state.direction]}</span>
            ) : (
              <span className="absolute inset-x-0 bottom-1 text-center text-[0.65rem] font-semibold leading-tight text-slate-950 sm:text-xs">
                <span className="rounded bg-white/95 px-1.5 py-0.5 shadow-sm">{activeLabel} {ARROWS[state.direction]}</span>
              </span>
            )}
          </motion.div>
        </div>
      </div>
    </div>

    <div role="status" aria-atomic="true" className="space-y-1.5 rounded-xl border border-line bg-raised p-3 text-sm">
      <p className="text-ink-soft">{activeLabel} : colonne {state.x + 1}, ligne {state.y + 1}, vers {HEADING[state.direction]}. Lumière {state.signal ? 'allumée' : 'éteinte'}. Compteur : {state.variable}.</p>
      {current && <p className="font-semibold">{stepLabel} · Bloc {current.number} · {OP_LABELS[current.block.op]}</p>}
      {!planning && <p className="text-base text-ink">{feedback ?? (scene.goal.signalChanges === undefined
        ? 'Avant de lancer ton programme, imagine le trajet.'
        : 'La lumière reste sur place. Combien de fois va-t-elle s’allumer ?')}</p>}
    </div>

    <details className="rounded-xl border border-line bg-surface px-3 py-1 text-xs text-ink">
      <summary className="tap flex min-h-11 cursor-pointer items-center font-semibold text-ink-soft">
        Aide boussole (quart de tour)
      </summary>
      <div className="space-y-2 pb-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold">Boussole :</span>
          <span className="rounded bg-raised px-1.5 py-0.5 font-medium">Nord ↑</span>
          <span className="rounded bg-raised px-1.5 py-0.5 font-medium">Est →</span>
          <span className="rounded bg-raised px-1.5 py-0.5 font-medium">Sud ↓</span>
          <span className="rounded bg-raised px-1.5 py-0.5 font-medium">Ouest ←</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2 py-1 font-medium text-ink">
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0 text-cap" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 16V9a4 4 0 0 0-4-4H5" />
              <path d="M8 2 5 5l3 3" />
            </svg>
            <span>Quart de tour à gauche (−90°)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2 py-1 font-medium text-ink">
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0 text-cap" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 16V9a4 4 0 0 1 4-4h5" />
              <path d="m12 2 3 3-3 3" />
            </svg>
            <span>Quart de tour à droite (+90°)</span>
          </span>
        </div>
      </div>
    </details>
  </div>;
}
