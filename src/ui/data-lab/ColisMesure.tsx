import type { DataCard } from '@/engines/data-lab';

export function ColisMesure({ longueur, masse, quai }: { longueur: number; masse: number; quai?: DataCard['label'] }) {
  return <div className="hp-colis" aria-hidden="true">
    <div className="hp-colis-mesure">
      <div className="hp-colis-legende">
        <span>Longueur : {longueur} cm</span>
        {quai && <span>{longueur <= 5 ? 'Quai A · 5 cm ou moins' : 'Quai B · plus de 5 cm'}</span>}
      </div>
      <div className="hp-toise">
        <img src="/illustrations/gouache-v1/hp-colis.webp" alt="" width={180} height={90} style={{ width: `${longueur * 10}%` }} />
      </div>
      <div className="hp-toise-graduations">
        <span>0 cm</span>
        <span>5 cm</span>
        <span>10 cm</span>
      </div>
    </div>
    <div className="hp-balance">
      <span className="font-semibold text-ink">Masse · {masse} g</span>
      <span className="hp-poids">{Array.from({ length: masse }, (_, i) => <i key={i} />)}</span>
      {quai && <span className="hp-etiquette" data-quai={quai ?? undefined}>
        Étiquette · Quai {quai}
      </span>}
    </div>
  </div>;
}
