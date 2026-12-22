import { ListPlus, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/ui/kit';
import type { Cell } from './PythagoreGrid';

export function CountingTray({ cell: [rows, columns], onTurn }: { cell: Cell; onTurn: () => void }) {
  const short = Math.min(rows, columns);
  const long = Math.max(rows, columns);
  const turned = rows > columns;
  const pitch = Math.min(26, 120 / long);
  const size = pitch * .86;
  const [count, setCount] = useState(0);
  const cellKey = rows + ',' + columns;
  const [previousCell, setPreviousCell] = useState(cellKey);
  if (previousCell !== cellKey) {
    setPreviousCell(cellKey);
    setCount(0);
  }
  const total = rows * columns;
  const description = rows + (rows === 1 ? ' rangée de ' : ' rangées de ') + columns + (columns === 1 ? ' jeton' : ' jetons');

  return (
    <figure className="table-plateau">
      <svg className="table-jetons" viewBox="0 0 144 144" role="img" aria-label={description}>
        {count > 0 && <rect className="table-rangee-comptee"
          x={72 - columns * pitch / 2 - 2} width={columns * pitch + 4}
          y={72 + (count - 1 - rows / 2) * pitch} height={pitch} rx={pitch / 4} />}
        <g key={short + '-' + long} style={{ transform: 'rotate(' + (turned ? 90 : 0) + 'deg)' }}>
          {Array.from({ length: total }, (_, i) => {
            const column = i % long;
            const row = Math.floor(i / long);
            const counted = (turned ? column : row) < count;
            return <image key={i} href="/illustrations/gouache-v1/maths-jeton.webp" width={size} height={size}
              opacity={count === 0 || counted ? 1 : .35}
              x={72 + (column - (long - 1) / 2) * pitch - size / 2}
              y={72 + (row - (short - 1) / 2) * pitch - size / 2} />;
          })}
        </g>
      </svg>
      <figcaption className="min-w-0 space-y-2">
        <p className="font-semibold text-ink">{description}</p>
        <p className="text-[0.88rem] text-ink-soft" aria-live="polite" aria-atomic="true">
          {count > 0 ? <>Rangée {count} sur {rows} · <strong>{(count - 1) * columns} + {columns} = {count * columns}</strong></>
            : rows === columns ? total + ' jetons disposés en carré.' : 'Même total dans les deux sens : ' + total + ' jetons en tout.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={<ListPlus />} onClick={() => setCount(n => n === rows ? 0 : n + 1)}>
            {count === 0 ? 'Compter une rangée' : count === rows ? 'Revoir le plateau entier' : 'Ajouter une rangée'}
          </Button>
          {rows !== columns && <Button variant="ghost" size="sm" icon={<RotateCw />} onClick={onTurn}>Retourner le rectangle</Button>}
        </div>
      </figcaption>
    </figure>
  );
}
