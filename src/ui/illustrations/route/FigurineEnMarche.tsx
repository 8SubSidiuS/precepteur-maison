import type { ComponentProps } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { EtudePeinte } from '../atelier/Peinture';

type FigurineProps = ComponentProps<typeof EtudePeinte> & {
  autre: 'randonnee-pas' | 'grimpe-appui';
  arret?: 'randonnee-repos';
  pas?: MotionValue<number>;
};

function Poses({ pas, autre, arret, nom, children, ...cadre }: FigurineProps & { pas: MotionValue<number> }) {
  const repos = useTransform(pas, (valeur) => valeur === 0 ? 1 : 0);
  const extension = useTransform(pas, (valeur) => valeur === 1 || (!arret && valeur === 0) ? 1 : 0);
  const appui = useTransform(pas, (valeur) => valeur === 2 ? 1 : 0);
  const dessin = <EtudePeinte nom={nom} {...cadre}>{children}</EtudePeinte>;
  return (
    <>
      {arret && <motion.g data-pose="arret" style={{ opacity: repos }}>
        <EtudePeinte nom={arret} {...cadre}>{dessin}</EtudePeinte>
      </motion.g>}
      <motion.g style={{ opacity: extension }}>{dessin}</motion.g>
      <motion.g data-pose="passage" style={{ opacity: appui }}>
        <EtudePeinte nom={autre} {...cadre}>{dessin}</EtudePeinte>
      </motion.g>
    </>
  );
}

export function FigurineEnMarche({ pas, autre, arret, nom, ...props }: FigurineProps) {
  if (pas) return <Poses {...props} nom={nom} autre={autre} arret={arret} pas={pas} />;
  const dessin = <EtudePeinte {...props} nom={nom} />;
  return arret ? <EtudePeinte {...props} nom={arret}>{dessin}</EtudePeinte> : dessin;
}
