/**
 * Date affichée sous une version des réglages (fonction pure, testée).
 *
 * La version de départ (`INITIAL_SEED`) porte la date de fabrication des réglages de référence (le fichier du
 * génome, ici « 14 octobre »), pas celle de l'enfant : un profil créé le 16 octobre affichait « Réglages de départ ·
 * 14 octobre ». Les réglages de départ datent du jour où le profil a été créé ; à défaut de cette date, on n'en
 * affiche aucune plutôt qu'une date fausse.
 */

import type { GenomeMutationRecord } from '@/ai/genome-loader';
import { withFirstOrdinal } from '@/ui/text';

function dayLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), date);
}

/** « 16 octobre », ou `null` quand aucune date fiable n'existe. */
export function genomeRecordDateLabel(
  record: Pick<GenomeMutationRecord, 'author' | 'timestamp'>,
  profileCreatedAtIso: string | null | undefined
): string | null {
  if (record.author === 'INITIAL_SEED') return dayLabel(profileCreatedAtIso);
  return dayLabel(record.timestamp);
}
