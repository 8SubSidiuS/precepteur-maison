import { dueStatus } from '@/shared/agent/practice-plan';
import { addDaysToIsoDay } from '@/engines/daily-life/day-clock';
import { availability, receiptStatus } from './publication-info';
import { titleKey } from './publication-title';
import type { Draft } from './storage';

export const dueDay = (d: Draft) => d.delivery?.mission?.dueOnIso ?? ('due_on' in d.payload ? d.payload.due_on : undefined);

function deadline(d: Draft, today: string, tomorrow: string) {
  const due = dueDay(d);
  if (!due) return 'unspecified';
  if (due < today) return 'past';
  if (due === today) return 'today';
  return due === tomorrow ? 'tomorrow' : 'later';
}

const scope = 'Totaux avant filtres et pagination, sur les devoirs publiés par le connecteur encore conservés. Réception sur les devoirs disponibles uniquement. Échéances sur les disponibles et programmés. L’échéance est la date « À rendre » affichée à l’enfant et au parent. Elle ne dit pas si le devoir est déjà fait. Une date passée ne prouve donc aucun retard. La réalisation, les imports locaux et les contrôles du calendrier privé sont inconnus.';

/** Use the same snapshot for the parent overview and every page of list_missions. */
export function missionIndex(drafts: Draft[], child: string, today: string) {
  const tomorrow = addDaysToIsoDay(today, 1);
  const rows = drafts.filter(d => d.child === child && d.kind === 'mission' && d.status === 'published')
    .reverse().sort((a, b) => (b.review?.at ?? b.created) - (a.review?.at ?? a.created));
  const counts = { available: 0, scheduled: 0, unavailable: 0, total: rows.length };
  const receipt_counts = { confirmed: 0, unconfirmed: 0 };
  const deadline_counts = { past: 0, today: 0, tomorrow: 0, later: 0, unspecified: 0 };
  const due_counts = {unknown:0, none:0, dated:0};
  const groups = new Map<string, Draft[]>();
  const titles = new Map<Draft, Draft[]>();
  for (const d of rows) {
    const state = availability(d, today);
    counts[state]++;
    if (state === 'unavailable') continue;
    if (state === 'available') receipt_counts[receiptStatus(d)]++;
    deadline_counts[deadline(d, today, tomorrow)]++;
    due_counts[dueStatus(dueDay(d))]++;
    const key = titleKey(d);
    if (!key) continue;
    const group = groups.get(key) ?? [];
    group.push(d);
    groups.set(key, group);
    titles.set(d, group);
  }
  const same_title_groups = [...groups.values()].filter(group => group.length > 1).length;
  function details(d: Draft) {
    if (d.kind !== 'mission' || availability(d, today) === 'unavailable') return {};
    const group = titles.get(d);
    // Always compare in publication order, even when starting from the older item.
    const older = group && (group[0] === d ? group[1] : d);
    const ref = (row: Draft) => ({ draft_id: row.id, version: row.version });
    return {
      due_status: dueStatus(dueDay(d)),
      deadline_status: deadline(d, today, tomorrow),
      ...(group && older && { same_title: {
        other_count: group.length - 1,
        compare: { tool: 'compare_drafts', arguments: { child, before: ref(older), after: ref(group[0]) } },
      } }),
    };
  }
  const undated = deadline_counts.unspecified;
  const summary = [
    counts.available
      ? 'Devoirs disponibles (' + counts.available + '). Réception confirmée sur au moins un appareil pour ' + receipt_counts.confirmed + ' sur ' + counts.available + '. Précepteur ne dit pas à Claude lesquels sont terminés.'
      : 'Aucun devoir préparé avec Claude n’est disponible pour l’instant.',
    counts.available + counts.scheduled > 0 && (undated === counts.available + counts.scheduled
      ? 'Aucun de ces devoirs n’a de date « À rendre ».' + (due_counts.unknown ? ' Impossible de savoir lesquels sont prévus pour demain.' : '')
      : 'À rendre aujourd’hui (' + deadline_counts.today + ') et demain (' + deadline_counts.tomorrow + '), envois programmés compris.' +
        (undated ? ' Ce compte laisse de côté ' + undated + (undated === 1 ? ' devoir sans date.' : ' devoirs sans date.') : '')),
    due_counts.unknown && 'Date de rendu inconnue pour ' + due_counts.unknown + (due_counts.unknown === 1 ? ' devoir.' : ' devoirs.'),
    due_counts.none && 'Absence d’échéance confirmée (' + due_counts.none + ').',
    same_title_groups > 0 && 'Des devoirs portent le même titre dans une même matière. Ce ne sont pas forcément des doublons.',
  ].filter(Boolean).join(' ');
  return {
    rows, details, summary,
    totals: { counts, due_counts, scope, tomorrow, deadline_counts, receipt_counts, same_title_groups },
  };
}
