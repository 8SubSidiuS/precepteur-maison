'use client';
import { type CSSProperties, useRef, useState } from 'react';
import { JOURNEY_DRAWING_COLORS } from '@/engines/journey/drawing';
import { meaningfulDrawing, type JourneyDrawing } from '@/stores/projects/journey';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';

export const SKETCH_COLORS = JOURNEY_DRAWING_COLORS;
export function SketchView({ drawing, label }: { drawing: JourneyDrawing; label: string }) {
  return <figure className="space-y-2"><svg viewBox="0 0 80 80" width="192" height="192" role="img" aria-label={drawing.caption || label} className="max-w-full rounded-xl border border-line">{[...drawing.cells].map((color, i) => <rect key={i} x={i % 8 * 10} y={Math.floor(i / 8) * 10} width="10" height="10" fill={SKETCH_COLORS[Number(color)].color} />)}</svg><figcaption className="text-sm">{drawing.caption || label}</figcaption></figure>;
}
export function SketchPad({ label, drawing, onChange }: { label: string; drawing: JourneyDrawing | null; onChange: (drawing: JourneyDrawing | null) => void }) {
  const [color, setColor] = useState('1'), [cursor, setCursor] = useState(0), [history, setHistory] = useState<string[]>([]);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const remove = () => { onChange(null); setHistory([]); setConfirmRemoval(false); };
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const paint = (index: number) => {
    if (!drawing || drawing.cells[index] === color) return;
    setHistory(p => [...p, drawing.cells].slice(-30));
    onChange({ ...drawing, cells: drawing.cells.slice(0, index) + color + drawing.cells.slice(index + 1) });
  };
  if (!drawing) return <Button size="sm" onClick={() => { setHistory([]); onChange({ cells: '0'.repeat(64), caption: '' }); }}>Ajouter un dessin : {label.toLowerCase()}</Button>;
  return <section className="space-y-3 rounded-xl border border-line p-3" aria-label={`Dessin : ${label}`}>
    <p className="font-semibold">{label} · une mosaïque de 8 × 8 cases</p>
    <label className="block">Couleur pour {label.toLowerCase()}<select className={CONTROL} value={color} onChange={e => setColor(e.target.value)}>{SKETCH_COLORS.map((item, index) => <option key={index} value={index}>{item.label}</option>)}</select></label>
    <div aria-hidden="true" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
      {SKETCH_COLORS.map((item, index) => (
        <span key={item.label} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${Number(color) === index ? 'border-ink font-semibold text-ink' : 'border-line'}`}>
          <span className="size-3 rounded-sm border border-ink/30" style={{ backgroundColor: item.color }} />
          <span>{index === 0 ? `${item.label} (gomme)` : item.label}</span>
        </span>
      ))}
    </div>
    <p className="text-sm">1. Choisis une couleur. 2. Touche une case (ou déplace-toi avec les flèches et appuie sur Espace).</p>
    <p aria-hidden="true" className="text-xs text-ink-soft">Colonnes 1 → 8 · Lignes 1 ↓ 8</p>
    <div className="hp-mosaique grid w-full max-w-[19rem] grid-cols-8 gap-0.5 rounded-lg border border-line p-2" style={{ '--hp-encre': SKETCH_COLORS[Number(color)].color } as CSSProperties} role="group" aria-label={`Cases : ${label}`}>
      {[...drawing.cells].map((value, index) => <button type="button" key={index} ref={node => { cells.current[index] = node; }} tabIndex={cursor === index ? 0 : -1} onFocus={() => setCursor(index)} aria-label={`${label}, ligne ${Math.floor(index / 8) + 1}, colonne ${index % 8 + 1} : ${SKETCH_COLORS[Number(value)].label}`} className="relative aspect-square min-w-0 rounded-sm border border-ink/25 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" style={{ backgroundColor: SKETCH_COLORS[Number(value)].color }} onClick={() => paint(index)} onKeyDown={e => {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
        if (offset === undefined) return;
        e.preventDefault();
        const col = index % 8;
        if ((offset === -1 && col === 0) || (offset === 1 && col === 7)) return;
        const next = index + offset;
        if (next >= 0 && next < 64) cells.current[next]?.focus();
      }} />)}
    </div>
    <label className="block">Description du dessin : {label.toLowerCase()}<input className={CONTROL} maxLength={500} value={drawing.caption} onChange={e => onChange({ ...drawing, caption: e.target.value })} /></label>
    <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!history.length} onClick={() => { onChange({ ...drawing, cells: history.at(-1)! }); setHistory(p => p.slice(0, -1)); }}>Annuler une case : {label.toLowerCase()}</Button><Button size="sm" variant="ghost" onClick={() => meaningfulDrawing(drawing) ? setConfirmRemoval(true) : remove()}>Retirer le dessin : {label.toLowerCase()}</Button></div>
    {confirmRemoval && <div className="space-y-2"><p>Retirer toutes les cases et la description de ce dessin ?</p><Button onClick={() => setConfirmRemoval(false)}>Garder mon dessin</Button><Button onClick={remove}>Retirer ce dessin</Button></div>}
  </section>;
}
