export interface WorkReturn { href: string; label: string; nextMissionQuery?: string }

/** Use a known list or family lesson as the destination, including on a direct launch. */
export function workReturn(params: Pick<URLSearchParams, 'get'>, lessonId?: string): WorkReturn | undefined {
  const origin = params.get('depuis');
  if (origin === 'missions' && !lessonId) return { href: '/missions', label: 'Mes devoirs', nextMissionQuery: 'depuis=missions' };
  if (origin === 'devoirs') {
    const child = params.get('enfant');
    const search = child ? '?' + new URLSearchParams({ enfant: child }) : '';
    const next = new URLSearchParams({ depuis: 'devoirs' });
    if (child) next.set('enfant', child);
    return { href: '/devoirs-famille' + search, label: 'Devoirs de ma famille', nextMissionQuery: next.toString() };
  }
  if (origin === 'lecons-famille' && lessonId) {
    return { href: '/lecons-famille?' + new URLSearchParams({ cours: lessonId }), label: 'La leçon de la famille' };
  }
}
