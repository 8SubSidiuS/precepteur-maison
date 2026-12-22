/** Two open corners leave the observed object, its colour and its trajectory visible. */
export function ObservationMark({ x, y, radius = 10 }: { x: number; y: number; radius?: number }) {
  const corners = 'M-1 -.35V-1h.65M.35 1H1v-.65';
  return <g aria-hidden="true" className="cap-observation-mark" transform={`translate(${x} ${y}) scale(${radius})`}
    fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
    <path d={corners} stroke="#293340" strokeWidth="3.4" vectorEffect="non-scaling-stroke" />
    <path d={corners} stroke="#ffe2a6" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
  </g>;
}
