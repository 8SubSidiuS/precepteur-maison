'use client';

import { Hand, Minus, Plus, LocateFixed, Undo2, Redo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';

/** Les gestes sur la vue ne prennent la main sur le défilement qu’à la demande. Le canevas reste monté. */
export function SkyMapGestures({ children, available = true, onRotate, onZoom, onStart, onRecenter }: {
  children: ReactNode;
  available?: boolean;
  onRotate: (dx: number, dy: number) => void;
  /** Variation logarithmique de la distance, positive pour s’éloigner. */
  onZoom: (logRatio: number) => void;
  onStart?: () => void;
  onRecenter: () => void;
}) {
  const [piloting, setPiloting] = useState(false);
  const active = available && piloting;
  const surface = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pointers = useRef(new Map<number, readonly [number, number]>());
  const id = useId();
  useEffect(() => {
    if (!available) setPiloting(false);
  }, [available]);

  useEffect(() => {
    if (!active || !surface.current) return;
    const element = surface.current;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || !event.cancelable || !event.deltaY) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? element.clientHeight : 1;
      onZoom(event.deltaY * unit / 750);
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { element.removeEventListener('wheel', wheel); };
  }, [active, onZoom]);

  useEffect(() => {
    if (!active) pointers.current.clear();
  }, [active]);

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (!available || (!active && event.pointerType !== 'mouse') || event.button !== 0 || pointers.current.size >= 2 ||
        (event.target instanceof Element && event.target.closest('button, a, input'))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, [event.clientX, event.clientY]);
    onStart?.();
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const { clientX: x, clientY: y } = event;
    pointers.current.set(event.pointerId, [x, y]);
    if (pointers.current.size === 1) {
      onRotate(x - previous[0], y - previous[1]);
      return;
    }
    for (const [id, [otherX, otherY]] of pointers.current) {
      if (id === event.pointerId) continue;
      const before = Math.hypot(previous[0] - otherX, previous[1] - otherY);
      const after = Math.hypot(x - otherX, y - otherY);
      if (before > 2 && after > 2) onZoom(Math.log(before / after));
    }
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
  }

  return <div onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setPiloting(false);
  }} onKeyDown={event => {
    if (active && !event.defaultPrevented && event.key === 'Escape') {
      event.preventDefault();
      setPiloting(false);
      button.current?.focus();
    }
  }}>
    <div className="sky-map-tools flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-700 bg-[#10192b] px-3 py-1.5 text-slate-100">
      <button ref={button} type="button" disabled={!available} aria-pressed={active} aria-controls={id} data-active={active}
        onClick={() => setPiloting(!active)}
        className="tap inline-flex items-center gap-2 rounded-btn border border-slate-500 px-3 text-sm font-semibold hover:bg-slate-700 data-[active=true]:border-cyan-300 data-[active=true]:bg-cyan-300/10">
        <Hand size={16} aria-hidden="true" />{active ? 'Quitter la manipulation' : 'Manipuler la carte'}
      </button>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Commandes de la carte">
        {([{ name:'Tourner à gauche', icon:Undo2, click:() => onRotate(-40,0) }, { name:'Tourner à droite', icon:Redo2, click:() => onRotate(40,0) },
           { name:'Rapprocher la carte', icon:Plus, click:() => onZoom(-0.25) }, { name:'Éloigner la carte', icon:Minus, click:() => onZoom(0.25) },
           { name:'Recentrer', icon:LocateFixed, click:onRecenter }]).map(({name,icon:Icon,click}) =>
          <button key={name} type="button" disabled={!available} aria-label={name} title={name} onClick={click}
            className="tap inline-flex items-center justify-center gap-1 rounded-md px-2 hover:bg-slate-700"><Icon size={17}/>{name === 'Recentrer' && name}</button>)}
      </div>
      {active && <span className="text-xs text-slate-200">Glisse pour tourner. Pince ou utilise la molette pour zoomer.</span>}
    </div>
    <div ref={surface} id={id} className={`cursor-grab active:cursor-grabbing${active ? ' touch-none select-none' : ''}`}
      onPointerDown={begin} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      {children}
    </div>
  </div>;
}
