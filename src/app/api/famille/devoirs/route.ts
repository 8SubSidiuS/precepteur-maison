import { localIsoDay } from '@/engines/daily-life/day-clock';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
import { familyChildren } from '@/server/agent/service';
import { transaction } from '@/server/agent/storage';
import { lessonAccess } from '@/server/famille/lesson-access';
import { memberNameKey } from '@/server/sync/family';
import { jsonNoStore } from '@/server/sync/http';

export const dynamic = 'force-dynamic';

/**
 * Devoirs publiés ou retirés pour un profil, avec la même portée que `/api/famille/lecons` : un appareil que le compte
 * connecté autorise reçoit ses devoirs sans être associé avec le code famille, comme il voit déjà ses leçons. Les entrées
 * ont la forme de `/api/agent/deliveries` ; elles ne portent pas d'accusé, faute d'appareil à qui l'attribuer.
 */
export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const { pupil, scope } = await lessonAccess(request);
    if (scope instanceof Response) return scope;
    const query = new URL(request.url).searchParams;
    // `compte=1` : ce profil ne reçoit les devoirs d'aucun enfant de la famille.
    if (!pupil && query.get('compte') === '1') return jsonNoStore({ entries: [] });
    const key = query.get('child'), name = query.get('name');
    const children = new Set((await familyChildren()).filter(child =>
      (!key || child.key === key) &&
      (!name || memberNameKey(child.name) === memberNameKey(name)) &&
      (scope === null || scope.includes(child.key))).map(child => child.key));
    const today = localIsoDay(new Date());
    const entries = await transaction(data => data.drafts.flatMap(draft => {
      const delivery = draft.delivery;
      if (draft.kind !== 'mission' || !delivery || delivery.child !== draft.child || !children.has(draft.child) ||
          delivery.release_on > today) return [];
      if (draft.status === 'retracted') return [{ id: draft.id, version: draft.version, child: draft.child, kind: draft.kind,
        status: 'retracted' as const, release_on: delivery.release_on }];
      return draft.status === 'published' && delivery.status === 'published' && delivery.mission ? [delivery] : [];
    }), { write: false });
    return jsonNoStore({ entries });
  });
}
