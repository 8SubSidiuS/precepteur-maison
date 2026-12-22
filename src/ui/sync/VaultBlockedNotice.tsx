'use client';

import { Callout } from '@/ui/parents/blocks';
import { de } from '@/ui/text';
import type { VaultBlockReason } from './vaultRecord';

/** Pourquoi le serveur refuse cette copie, et ce qui peut y changer quelque chose. */
const REASONS: Record<VaultBlockReason, string> = {
  full: 'Le coffre compte déjà 12 profils. Supprimez-en un (« Sauvegardes dans le coffre », plus bas, avec votre accès parent confirmé), ou gardez une copie en fichier.',
  'too-big': 'Cette progression est trop grosse pour le coffre, qui accepte 1 Mo. Téléchargez plutôt une sauvegarde en fichier : elle accepte 6 Mo.',
  refused:
    'Le serveur a refusé la copie. Vérifiez que cet appareil est bien relié à la famille (section « Appareils de la famille »). Si c’est bien le cas, demandez à la personne qui a installé Précepteur.',
  'not-this-child':
    'Cet appareil n’est pas relié à cet enfant. Dans la section « Appareils de la famille », choisissez de qui il reçoit les devoirs (le code famille est demandé).',
};

/**
 * Réglages › Sauvegarde : le serveur a refusé la copie d'un profil pour une raison qu'un nouvel essai ne change pas. L'envoi automatique
 * s'est arrêté pour CE contenu au lieu de réessayer sans fin ; le parent le sait, et sait ce qui le relance.
 */
export function VaultBlockedNotice({ name, reason }: { name: string; reason: VaultBlockReason }) {
  return (
    <Callout tone="care" title={`La copie ${de(name)} n’est pas partie dans le coffre`}>
      <p>{REASONS[reason]}</p>
      <p>
        L’envoi automatique est arrêté pour ce profil : il reprendra dès que son contenu change, ou quand vous toucherez
        « Sauvegarder maintenant dans le coffre ».
      </p>
    </Callout>
  );
}
