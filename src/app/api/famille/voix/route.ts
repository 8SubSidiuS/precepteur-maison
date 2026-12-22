import { scheduleContentVoices, voiceIndex } from '@/server/agent/content-voice';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
import { lessonAccess } from '@/server/famille/lesson-access';
import { jsonNoStore } from '@/server/sync/http';

export const dynamic = 'force-dynamic';

/**
 * Clés (`audioKey`) des phrases des leçons et devoirs publiés qui ont déjà leur voix ElevenLabs, pour les enfants que cet
 * appareil ou ce compte reçoit (même portée que `/api/famille/lecons`). Ne renvoie aucun texte. Relance au passage la
 * préparation des voix qui manquent (en tâche de fond).
 *
 * Hors de la famille, la liste est simplement vide (200, et non 403) : chaque écran qui parle la demande, et un refus
 * s'inscrirait en erreur dans la console du navigateur à chaque chargement.
 */
export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const { scope } = await lessonAccess(request);
    if (scope instanceof Response) return jsonNoStore({ cles: [] });
    let index: Awaited<ReturnType<typeof voiceIndex>> = { cles: [], autorisees: [] };
    try {
      index = await voiceIndex(scope);
    } catch {
      // Cache des voix illisible : aucune autorisation déduite d’un échec.
    }
    scheduleContentVoices();
    return jsonNoStore(index);
  });
}
