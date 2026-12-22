import type { CriticalSensors5DInput } from '@/engines/critical-ai/critical-sensors-5d';
import { bilanDesSignalements, compteBluffs } from '@/ui/hors-piste/lecture-bouclier';

export function dureeEtape(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return 'Moins d’une seconde';
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const secondes = total % 60;
  return secondes === 0 ? `${minutes} min` : `${minutes} min ${String(secondes).padStart(2, '0')} s`;
}

export function observationsDuJournal(input: CriticalSensors5DInput) {
  const observations: { titre: string; detail: string }[] = [];
  const { reperes, proposes } = compteBluffs(input);
  if (proposes > 0) observations.push({
    titre: 'Jeux de bluff et devoirs',
    detail: bilanDesSignalements({ reperes, proposes }),
  });
  // Les anciennes versions enregistraient aussi le clic sur une donnée comme une consultation.
  if (input.didSelectSuggestedData) observations.push({
    titre: 'Donnée choisie dans l’énoncé',
    detail: 'Après une réponse, votre enfant a choisi une donnée de l’énoncé parmi celles proposées.',
  });
  else if (input.didMaintainAndPointProof || input.didInspectOrHighlightSourceDocument) observations.push({
    titre: 'Indices et documents',
    detail: 'Votre enfant a ouvert ou touché un indice ou un document pendant un exercice.',
  });
  if (input.wordsProposedByCopilot > 0) observations.push({
    titre: 'Réponse proposée à l’écran',
    detail: 'Votre enfant a validé une réponse après avoir vu une proposition.',
  });
  const duree = dureeEtape(input.preAcceptanceInspectionDurationMs);
  if (duree && input.displayedAiWordCount > 0) observations.push({
    titre: 'Temps sur la dernière étape',
    detail: `${duree} entre l’affichage de la consigne ou de la proposition et la validation. Ce temps comprend la réflexion et l’écriture. Il ne dit pas si votre enfant a bien vérifié.`,
  });
  return observations;
}
