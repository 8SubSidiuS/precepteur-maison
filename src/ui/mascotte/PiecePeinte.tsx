import { useDecor } from '@/ui/illustrations/atelier';

// Contours relevés sur l’alpha des peintures, dans un repère de 100 × 100.
// La même silhouette donne le dessin miniature et reçoit la lumière sur la peinture.
const contours = {
  poitrail: 'M33 1L45 4L71 1L72 8L80 15L83 21L82 33L95 55L99 68L98 83L89 94L67 99L38 99L19 97L6 89L2 82L1 73L5 61L3 60L18 38L21 28L20 21L30 10Z',
  oreille: 'M43 2L64 3L85 14L94 26L96 48L90 62L81 72L72 79L63 81L47 97L38 98L32 96L23 84L8 71L3 62L1 48L2 34L5 33L7 24L13 19L14 15L20 9L23 10L27 6Z',
  patte: 'M54 2L74 4L84 10L90 18L97 35L97 59L95 65L85 77L72 82L69 88L58 95L55 100L48 93L34 99L26 90L17 91L6 82L2 73L1 62L4 52L3 47L7 37L23 15L41 4Z',
  queue: 'M91 1L95 4L99 16L99 38L93 59L82 77L72 87L50 97L28 99L7 95L2 88L1 82L3 63L7 52L13 48L21 47L45 56L58 56L75 49L88 33L91 24Z',
  moussaillon: 'M51 1L69 4L87 19L93 29L97 43L98 60L95 76L91 78L91 81L84 89L82 87L73 94L49 99L30 95L11 85L8 76L5 78L2 54L5 35L11 22L29 7Z',
  navigateur: 'M43 1L65 2L84 9L92 22L95 30L94 34L98 39L99 51L97 50L93 69L82 80L54 98L46 98L17 81L9 69L7 71L2 56L2 39L6 34L5 31L13 14L23 6Z',
} as const;

export function PiecePeinte({ nom, x, y, w, h, fond, miroir = false }: {
  nom: keyof typeof contours; x: number; y: number; w: number; h: number; fond: string; miroir?: boolean;
}) {
  const { detail } = useDecor();
  const silhouette = contours[nom];
  const plan = miroir ? 'translate(100 0) scale(-1 1)' : undefined;
  return <g transform={`translate(${x} ${y}) scale(${w/100} ${h/100})`}>
    <path transform={plan} d={silhouette} fill={fond} />
    {detail !== 'silhouette' && <image href={`/illustrations/gouache-v1/cap-${nom}.webp`} width={100} height={100} preserveAspectRatio="none" transform={plan} />}
    <path transform={plan} d={silhouette} fill={miroir ? 'var(--contrejour)' : 'var(--eclairage)'} />
  </g>;
}
