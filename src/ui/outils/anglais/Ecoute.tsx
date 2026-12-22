import { Snail, Square, Volume2 } from 'lucide-react';
import { Button } from '@/ui/kit';

/** Les deux vitesses restent au même endroit pendant la lecture. */
export function Ecoute({ onListen, onStop, again = false }: {
  onListen: (slow: boolean) => void;
  onStop?: () => void;
  again?: boolean;
}) {
  return (
    <div className="anglais-vitesses flex flex-wrap gap-2">
      <Button variant={again ? 'soft' : 'primary'} icon={onStop ? <Square /> : <Volume2 />}
        onClick={onStop ?? (() => onListen(false))} sound={null}>
        {onStop ? 'Stop' : <>Écouter{again && <span className="sr-only"> encore</span>}</>}
      </Button>
      <Button variant="secondary" aria-label="Écouter lentement" icon={<Snail />} onClick={() => onListen(true)} sound={null}>
        Lentement
      </Button>
    </div>
  );
}
