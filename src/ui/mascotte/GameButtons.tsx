import { Button } from '@/ui/kit/Button';
import { CAP_GAMES, type CapGame } from './games';

export function GameButtons({ onPlay, actif }: { actif?: CapGame; onPlay: (kind: CapGame) => void }) {
  return <div role="group" aria-label="Jeux du compagnon" className="flex flex-wrap justify-center gap-2">
    {CAP_GAMES.map(game =>
      <Button key={game.id} variant={actif === game.id ? 'soft' : 'secondary'} aria-pressed={actif === game.id} size="sm" sound={null} onClick={() => onPlay(game.id)}>
        {game.label}
      </Button>
    )}
  </div>;
}
