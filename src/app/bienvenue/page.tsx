'use client';

import { FamilyEntry } from '@/ui/famille/FamilyEntry';
import { Bienvenue } from '@/ui/bienvenue/Bienvenue';

/** La rencontre : étape 0 pour le parent, puis quelques minutes avec l'enfant (voir `duree.ts`). */
export default function BienvenuePage() {
  return <FamilyEntry><Bienvenue /></FamilyEntry>;
}
