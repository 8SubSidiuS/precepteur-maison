'use client';

import { notFound } from 'next/navigation';
import { use, type ComponentType } from 'react';
import { dossierParId } from '@/ui/hors-piste/donnees';
import { AVueDeNez } from '@/ui/hors-piste/dossiers/AVueDeNez';
import { ChasseBluff } from '@/ui/hors-piste/dossiers/ChasseBluff';
import { FabriqueMagicien } from '@/ui/hors-piste/dossiers/FabriqueMagicien';
import { MachineOuHumain } from '@/ui/hors-piste/dossiers/MachineOuHumain';
import { RobotOuiOui } from '@/ui/hors-piste/dossiers/RobotOuiOui';
import { SousLeCapot } from '@/ui/hors-piste/dossiers/SousLeCapot';
import { TroisPhares } from '@/ui/hors-piste/dossiers/TroisPhares';
import { ZeroFlatterie } from '@/ui/hors-piste/dossiers/ZeroFlatterie';
import type { DossierId } from '@/ui/hors-piste/progression';

const DOSSIERS: Record<DossierId, ComponentType> = {
  bluff: ChasseBluff,
  nez: AVueDeNez,
  robot: RobotOuiOui,
  phares: TroisPhares,
  magicien: FabriqueMagicien,
  flatterie: ZeroFlatterie,
  capot: SousLeCapot,
  machine: MachineOuHumain,
};

/** Un dossier du détective (`/hors-piste/detective/bluff`, `/nez`, `/robot`…). */
export default function DossierPage({ params }: { params: Promise<{ dossier: string }> }) {
  const { dossier } = use(params);
  const meta = dossierParId(dossier);
  if (!meta) notFound();
  const Dossier = DOSSIERS[meta.id];
  return <Dossier key={meta.id} />;
}
