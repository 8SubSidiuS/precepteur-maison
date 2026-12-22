import type { Draft } from './storage';

export const publicationDates = 'created_at indique la création de la fiche. published_at indique quand la version actuelle a été publiée. first_published_at indique le premier envoi si connu. release_on est le jour de disponibilité prévu. Il peut être antérieur au dernier envoi quand une correction conserve la date initiale. updated_at indique le dernier enregistrement de la fiche ou de ses réglages. Ces dates ne prouvent ni réception ni lecture.';

export function availability(d: Draft, today: string) {
  const v = d.delivery;
  if (d.status !== 'published' || !v || v.id !== d.id || v.status !== 'published' || v.child !== d.child || v.kind !== d.kind || v.version !== d.version ||
      !(d.kind === 'mission' ? v.mission : v.lesson)) return 'unavailable';
  return v.release_on > today ? 'scheduled' : 'available';
}

export function knownDate(time: number | undefined): number | undefined {
  return typeof time === 'number' && Number.isFinite(new Date(time).getTime()) ? time : undefined;
}

// Older records can predate the first-publication field. Never reconstruct it from
// the draft creation date, the availability day or a replacement's publication.
export function firstPublication(d: Draft) {
  return knownDate(d.firstPublishedAt) ??
    (d.version === 1 && !d.lastRevision && !d.delivery?.lesson?.contentRevision ? knownDate(d.review?.at) : undefined);
}

export const activityNote = 'latest_receipt_at indique le dernier accusé de la version concernée. last_activity_at retient le plus récent entre une sauvegarde de la fiche ou de ses réglages (record) et un accusé (receipt). En cas d’égalité, last_activity_kind vaut both. Aucun de ces événements ne prouve que l’enfant a ouvert ou fait le travail.';

export function receiptStatus(d: Draft) {
  return Object.values(d.receipts).some(r => r.status === 'delivered') ? 'confirmed' : 'unconfirmed';
}

function latestReceipt(d: Draft, today: string) {
  const available = availability(d, today) === 'available';
  let latest = 0;
  for (const r of Object.values(d.receipts)) {
    if (available ? r.status === 'delivered' : d.status === 'retracted' && r.status !== 'delivered')
      latest = Math.max(latest, r.at);
  }
  return latest;
}

// A late receipt is useful to the parent, but must not extend content retention.
export function lastActivity(d: Draft, today: string) {
  return Math.max(d.updated, latestReceipt(d, today));
}

export function deliveryActivity(d: Draft, today: string) {
  const latest = latestReceipt(d, today);
  return {
    updated_at: new Date(d.updated).toISOString(),
    last_activity_at: new Date(Math.max(d.updated, latest)).toISOString(),
    last_activity_kind: latest > d.updated ? 'receipt' : latest > 0 && latest === d.updated ? 'both' : 'record',
    ...(latest > 0 && { latest_receipt_at: new Date(latest).toISOString() }),
  };
}

export function publicationInfo(d: Draft, today: string) {
  const state = availability(d, today);
  const published = knownDate(d.review?.at);
  const first = firstPublication(d);
  return {
    availability: state,
    receipt_confirmed: state === 'available' && receiptStatus(d) === 'confirmed',
    ...(published !== undefined && { published_at: new Date(published).toISOString() }),
    ...(first !== undefined && { first_published_at: new Date(first).toISOString() }),
  };
}
