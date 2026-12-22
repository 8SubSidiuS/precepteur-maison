import { useId } from 'react';
import type { LayeredMapCalquePrimitive } from '@/ai/schemas/jit-widget.schema';
import { PRESET_JIT_WIDGETS_CATALOG } from '@/engines/data-intelligence/jit-widget-compiler';
import { withMinusSign } from '../shared';
import { bassin, plateau, talus, terre } from './mediterranee';

const overlayKinds = {
  'layer-ferry-route': 'route',
  'layer-bathymetry-canyon': 'fonds',
  'layer-wind-corridors': 'vents',
} as const;
type Overlay = (typeof overlayKinds)[keyof typeof overlayKinds];

// The primitive carries labels and switches only. This one catalogue tool has authored geometry.
const mediterraneanMap = PRESET_JIT_WIDGETS_CATALOG.find(widget => widget.widget_id === 'jit-layered-map-mediterranee')
  ?.primitives.find(primitive => primitive.type === 'LAYERED_MAP_CALQUE');

function illustratedLayer(base: string, layer: LayeredMapCalquePrimitive['overlay_layers'][number]): Overlay | undefined {
  if (!mediterraneanMap || base !== mediterraneanMap.base_layer_label || !mediterraneanMap.overlay_layers.some(reference =>
    reference.id === layer.id && reference.label === layer.label)) return undefined;
  return overlayKinds[layer.id as keyof typeof overlayKinds];
}

// Quitte la rade à l’est de Saint-Mandrier, passe au sud des îles d’Hyères puis contourne le cap Corse.
const crossing = 'M90.9 157.7 L91.1 160.6 96.1 163.3 100.6 164.7 103 169.6 103.7 186.2 Q113 190 131.8 189.5 L524.8 165.8 Q544 161 555.5 175.2 Q562 188 554.2 208.2 L542.1 228.1';

const DEPTH_ZONES = [
  {
    rank: '1',
    x: 548,
    y: 86,
    fill: '#a5d6c8',
    stroke: '#4c958d',
    title: 'Assez profond',
    detail: 'près des côtes : plus de 200 m',
  },
  {
    rank: '2',
    x: 499,
    y: 92,
    fill: '#75b5b4',
    stroke: '#508e90',
    title: 'Profond',
    detail: 'pente sous l’eau : plus de 1 000 m',
  },
  {
    rank: '3',
    x: 320,
    y: 225,
    fill: '#508c9c',
    stroke: '#336f80',
    title: 'Très profond',
    detail: 'grand fond marin : plus de 2 000 m',
  },
] as const;

function OverlayDrawing({ kind }: { kind: Overlay }) {
  const mask = useId();
  switch (kind) {
    case 'route':
      return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <defs><mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="440">
          <path className="invention-traversee" d={crossing} pathLength="1" strokeDasharray="1 1" stroke="white" strokeWidth="12" />
        </mask></defs>
        <g mask={`url(#${mask})`}>
          <path d={crossing} stroke="#ffedc7" strokeWidth="8" />
          <path d={crossing} stroke="#95451d" strokeDasharray="9 6" strokeWidth="5" />
        </g>
      </g>;
    case 'fonds':
      return <g strokeWidth="1.3" strokeLinejoin="round">
        <path d={plateau} fill="#a5d6c8" stroke="#4c958d" />
        <path d={talus} fill="#75b5b4" stroke="#508e90" />
        <path d={bassin} fill="#508c9c" stroke="#336f80" />
        <g aria-hidden="true">
          {DEPTH_ZONES.map((zone) => (
            <g key={zone.rank} transform={`translate(${zone.x}, ${zone.y})`}>
              <circle r="10.5" fill={zone.fill} stroke="#fff2d4" strokeWidth="2.4" />
              <circle r="10.5" fill="none" stroke={zone.stroke} strokeWidth="1.2" />
              <text y="4" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#183238" stroke="#fff2d4" strokeWidth="2.4" paintOrder="stroke">
                {zone.rank}
              </text>
            </g>
          ))}
        </g>
      </g>;
    case 'vents':
      return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {['M40 209 Q75 217 112 221 l-12 -9 M112 221 l-14 5',
          'M94 247 Q137 252 180 247 l-12 -7 M180 247 l-11 9',
          'M304 342 Q337 319 362 284 l-13 4 M362 284 l0 14',
          'M352 352 Q390 325 411 292 l-13 4 M411 292 l0 14'].map(d =>
          <g key={d}><path d={d} stroke="#f9f0de" strokeWidth="8"/><path d={d} stroke="#514468" strokeWidth="4"/></g>)}
        <g className="invention-nom-carte"><text x="72" y="277">Mistral</text><text x="293" y="382">Libeccio</text></g>
      </g>;
  }
}

export function LayersView({ prim, visible, onToggle, childExample = false }: {
  prim: LayeredMapCalquePrimitive; visible: Record<string, boolean>; onToggle: (id: string) => void; childExample?: boolean;
}) {
  const id = useId();
  const layers = prim.overlay_layers.map(layer => ({ ...layer, kind: illustratedLayer(prim.base_layer_label, layer) }));
  const illustrated = layers.flatMap(layer => layer.kind ? [{ ...layer, kind: layer.kind }] : []);
  const showMap = illustrated.length === layers.length;
  const active = layers.filter(layer => visible[layer.id]);
  const count = active.length;
  const counter = <strong>{count} calque{count > 1 ? 's' : ''} sur {layers.length}</strong>;
  return <div className="invention-atlas">
    {showMap ? <figure className="invention-panneau" data-invention="carte">
      <svg className="invention-carte" viewBox="0 0 640 440" role="img" aria-label={prim.base_layer_label}>
        <defs>
          <pattern id={`${id}-terre`} width="400" height="240" patternUnits="userSpaceOnUse">
            <image href="/illustrations/gouache-v1/invention-terre.webp" width="400" height="240" preserveAspectRatio="xMidYMid slice" />
          </pattern>
          <pattern id={`${id}-papier`} width="220" height="180" patternUnits="userSpaceOnUse">
            <image href="/illustrations/gouache-v1/papier.webp" width="220" height="180" preserveAspectRatio="xMidYMid slice" />
          </pattern>
        </defs>
        <rect width="640" height="440" fill="var(--mer-carte)" />
        {illustrated.filter(l => l.kind === 'fonds').map(layer => <g key={layer.id} className="invention-calque" data-pose={Boolean(visible[layer.id])}>
          <OverlayDrawing kind={layer.kind}/></g>)}
        <rect width="640" height="440" fill={`url(#${id}-papier)`} opacity=".14" />
        <path d="M0 178 H640 M0 347 H640 M100 0 V440 M228 0 V440 M356 0 V440 M484 0 V440 M612 0 V440" stroke="#6f9690" opacity=".35" fill="none" strokeDasharray="4 5" />
        <path d={terre} fill={`url(#${id}-terre)`} fillRule="evenodd" stroke="#f4dfb1" strokeWidth="5" strokeLinejoin="round" />
        <path d={terre} fill="none" stroke="#68664c" strokeWidth="1.6" strokeLinejoin="round" />
        {illustrated.filter(l => l.kind !== 'fonds').map(layer => <g key={layer.id} className="invention-calque" data-pose={Boolean(visible[layer.id])}>
          <OverlayDrawing kind={layer.kind}/></g>)}
        {[[90.9,157.7],[542.1,228.1]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="4.8" fill="#493e31" stroke="#fff2d2" strokeWidth="2.5"/>)}
        <g className="invention-nom-carte">
          <text x="82" y="146" textAnchor="middle">Toulon</text>
          <text x="631" y="254" textAnchor="end">Bastia</text>
          <text x="452" y="369" fontStyle="italic">Corse</text>
        </g>
      </svg>
      <figcaption className="invention-legende">{counter}
        <span>Exemple de Précepteur · Traversée Toulon–Bastia</span>
        <span>Carte simplifiée. Un calque est comme une feuille transparente posée sur la carte.</span>
        {childExample ? <p className="basis-full">Ici, tu t’entraînes avec la traversée Toulon–Bastia. Pour dessiner ta propre carte, cherche un plan du lieu que tu as choisi. Note d’où il vient dans la légende, juste en dessous.</p> : null}
        {layers.some(layer => layer.kind === 'fonds' && visible[layer.id]) && <ul className="invention-profondeurs" aria-label="Profondeurs">
          {DEPTH_ZONES.map((zone) => (
            <li key={zone.rank} className="invention-pastille-fond">
              <span
                aria-hidden="true"
                className="invention-couleur-fond"
                style={{ backgroundColor: zone.fill, borderColor: zone.stroke }}
              >
                {zone.rank}
              </span>
              <span>
                <strong className="text-ink">{zone.title}</strong> ({zone.detail})
              </span>
            </li>
          ))}
        </ul>}
      </figcaption>
    </figure> : <section aria-labelledby={id} className="space-y-2 rounded-card border border-line bg-raised p-4 break-words">
      <h3 id={id} className="font-display text-xl">{prim.base_layer_label}</h3>
      <p>Un calque est comme une feuille transparente posée sur ton plan. Il ajoute une information : un chemin, la profondeur de l’eau ou le vent. Touche un bouton pour poser ou retirer un calque.</p>
      <div role="status" className="space-y-2">
        {counter}
        {active.length > 0 ? <ul aria-label="Calques posés" className="list-disc space-y-1 pl-5">
          {active.map(layer => <li key={layer.id}>{withMinusSign(layer.label)}</li>)}
        </ul> : null}
      </div>
    </section>}
    <div className="grid content-start gap-2" role="group" aria-label="Les calques">
      {layers.map(layer => <button key={layer.id} type="button" className="invention-bouton-calque tap" aria-pressed={Boolean(visible[layer.id])}
        onClick={() => onToggle(layer.id)}>
        <span className="invention-etat-calque">{showMap ? <i aria-hidden="true" data-signe={layer.kind} /> : null}{visible[layer.id] ? 'Calque posé' : 'Calque caché'}</span>
        {withMinusSign(layer.label)}
      </button>)}
    </div>
  </div>;
}
