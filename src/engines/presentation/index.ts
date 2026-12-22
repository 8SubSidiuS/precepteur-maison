import { moments, recordedCue, stageBeats, takeLabel } from '@/engines/journey/rehearsal';
import { z } from 'zod';
import { ProjectStorageError, type ProjectRecord } from '@/stores/projects/types';
import { PROJECT_LIMITS, validateProject } from '@/stores/projects/validation';
import { JOURNEY_LIMITS, type Rehearsal, type JourneyDrawing, type JourneyPresentationSelection, type JourneyTest } from '@/stores/projects/journey';
import { JOURNEY_DRAWING_COLORS } from '@/engines/journey/drawing';
export type { JourneyPresentationSelection } from '@/stores/projects/journey';

/** A presentation is a projection for a reader, never a recoverable project archive. */
export const PRESENTATION_SECTIONS = [
  { id: 'need', label: 'À quoi ça sert' },
  { id: 'result', label: 'Ma réalisation' },
  { id: 'test', label: 'Un essai' },
  { id: 'correction', label: 'Ce que j’ai corrigé' },
  { id: 'help', label: 'L’aide reçue' },
  { id: 'limit', label: 'Ce qui ne marche pas encore' },
] as const;
export type PresentationSection = typeof PRESENTATION_SECTIONS[number]['id'];
export type PresentationManifest = {
  /** The title is the only always-included project content. The UI announces it. */
  title: string;
  labels: string[];
  counts: { rehearsals?: number; sections: number; versions: number; tests: number; observations: number; contributions: number };
};
export const PRESENTATION_LIMITS = { bytes: 2 * 1024 * 1024, tests: JOURNEY_LIMITS.tests } as const;
const ids = (max: number) => z.array(z.string().min(1).max(160)).max(max).refine(values => new Set(values).size === values.length, 'Le même élément est choisi deux fois. Décoche-le, puis coche-le à nouveau.');
const selectionSchema = z.object({
  includeCurrentRehearsal: z.boolean().optional(), rehearsalVersionIds: ids(PROJECT_LIMITS.versions).optional(),
  sections: z.array(z.enum(['need', 'result', 'test', 'correction', 'help', 'limit'])).max(6).refine(values => new Set(values).size === values.length, 'La même rubrique est choisie deux fois. Décoche-la, puis coche-la à nouveau.'),
  versionIds: ids(PROJECT_LIMITS.versions), testIds: ids(PRESENTATION_LIMITS.tests),
  observationIds: ids(PROJECT_LIMITS.observations), contributionIds: ids(PROJECT_LIMITS.contributions),
}).strict();

function invalid(message: string): never { throw new ProjectStorageError('invalid', message); }
/** Escapes both text and quoted attributes; user text is never interpreted as HTML. */
function escape(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
}
function paragraph(value: string): string { return `<p class="text">${escape(value || 'Rien de noté.')}</p>`; }
function field(label: string, value: string): string { return `<p class="text"><strong>${escape(label)} :</strong> ${escape(value || 'Rien de noté.')}</p>`; }
function article(label: string, contents: string): string { return `<article><h2>${escape(label)}</h2>${contents}</article>`; }

function renderRehearsal(take: Rehearsal, imported: boolean): string {
  const cue = recordedCue(take);
  const beats = stageBeats.slice(0, stageBeats.indexOf(take.beat) + 1);
  return paragraph(takeLabel(take, imported)) +
    '<ol>' + beats.map(beat => `<li><strong>${moments[beat].label}</strong> · ${moments[beat].scene} ${beat === cue ? moments[beat].result : 'Silence.'}</li>`).join('') + '</ol>';
}

function drawing(value: JourneyDrawing | null): string {
  if (!value) return '';
  // Numeric cell coordinates and fixed colors are the only generated SVG attributes.
  if (!/^[0-5]{64}$/.test(value.cells)) invalid('Un dessin est abîmé dans une version cochée. Décoche cette version, puis réessaie.');
  const pixels = [...value.cells].map((cell, index) => `<rect x="${index % 8}" y="${Math.floor(index / 8)}" width="1" height="1" fill="${JOURNEY_DRAWING_COLORS[Number(cell)].color}"/>`).join('');
  const caption = value.caption || 'Dessin sur une grille de 8 lignes et 8 colonnes.';
  return `<figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" role="img" aria-label="${escape(caption)}">${pixels}</svg><figcaption>${escape(caption)}</figcaption></figure>`;
}

function select<T extends { id: string }>(items: T[], selected: string[], label: string): { item: T; ordinal: number }[] {
  return selected.map(id => {
    const index = items.findIndex(item => item.id === id);
    if (index < 0) invalid(`Un élément que tu as coché n’est plus dans ce carnet : ${label}.`);
    return { item: items[index], ordinal: index + 1 };
  });
}

const CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f7f2e7;color:#172f43;font:18px/1.6 system-ui,sans-serif}body:focus-visible{outline:3px solid #172f43;outline-offset:-3px}main{max-width:850px;margin:0 auto;padding:32px 24px}h1,h2{line-height:1.2;overflow-wrap:anywhere}h1{font-size:2.2rem}h2{font-size:1.4rem}header,article,aside{margin:0 0 24px}article,aside{padding:24px;border:1px solid #c5c5b9;border-radius:16px;background:#fffdf7;break-inside:avoid}.text{white-space:pre-wrap;overflow-wrap:anywhere}small,footer{font-size:.88rem}figure{margin:20px 0}svg{display:block;width:min(100%,280px);border:1px solid #172f43}figcaption{margin-top:8px;white-space:pre-wrap;overflow-wrap:anywhere}ul{padding-left:24px}li{overflow-wrap:anywhere}@media print{body{background:white;font-size:12pt}main{max-width:none;padding:0}article,aside{border-color:#aaa}h1{font-size:24pt}h2{font-size:17pt}}`;

/**
 * No storage, network, date generation, script or account is needed to render/read this file.
 * Every selected object is explicitly projected; no raw draft, identifier or log is serialized.
 */
export function renderJourneyPresentation(input: ProjectRecord, requested: JourneyPresentationSelection): { html: string; manifest: PresentationManifest } {
  const checked = selectionSchema.safeParse(requested);
  if (!checked.success) invalid(checked.error.issues[0]?.message ?? 'Cette présentation ne peut pas être préparée. Vérifie ce que tu as coché, puis réessaie.');
  const selection = checked.data;
  const project = validateProject(input);
  if (project.kind !== 'journey' || !project.draft.journey) invalid('Choisis un projet long pour préparer une présentation.');
  const journey = project.draft.journey;
  const versions = select(project.versions, selection.versionIds, 'version');
  const takes = select(project.versions, selection.rehearsalVersionIds ?? [], 'scène du spectacle').map(({item, ordinal}) => {
    const take = item.draft.journey?.rehearsal;
    if (!take) invalid('Cette version ne contient pas de scène du spectacle.');
    return { label: `Scène du spectacle, version ${ordinal}`, take };
  });
  if (selection.includeCurrentRehearsal) {
    if (!journey.rehearsal) invalid('Il n’y a pas de scène du spectacle dans ce carnet.');
    takes.unshift({ label: 'Scène du spectacle', take: journey.rehearsal });
  }
  const tests = select(journey.tests, selection.testIds, 'essai');
  const observations = select(project.observations, selection.observationIds, 'explication');
  const contributions = select(project.contributions, selection.contributionIds, 'aide');
  const sections = selection.sections.map(id => PRESENTATION_SECTIONS.find(section => section.id === id)!);
  const labels = [
    ...sections.map(section => section.label),
    ...versions.map(({ ordinal }) => `Réalisation de la version ${ordinal}`),
    ...takes.map(({ label }) => label),
    ...tests.map(({ ordinal }) => `Essai ${ordinal}`),
    ...observations.map(({ ordinal }) => `Explication ${ordinal}`),
    ...contributions.map(({ ordinal }) => `Aide ou travail ${ordinal}`),
  ];
  const manifest: PresentationManifest = {
    title: project.title, labels,
    counts: { ...(takes.length && { rehearsals: takes.length }), sections: sections.length, versions: versions.length, tests: tests.length, observations: observations.length, contributions: contributions.length },
  };
  const contents = [
    ...sections.map(section => article(section.label, paragraph(journey.presentation[section.id]))),
    ...versions.map(({ item, ordinal }) => {
      if (!item.draft.journey) invalid('La version choisie ne contient pas de réalisation de projet long.');
      const artifact = item.draft.journey.artifact;
      return article(`Réalisation de la version ${ordinal}`, (artifact.text ? paragraph(artifact.text) : artifact.drawing ? '' : paragraph('Cette version ne contient ni texte ni dessin.')) + drawing(artifact.drawing));
    }),
    ...takes.map(({label, take}) => article(label, renderRehearsal(take, !!project.importedFromFile))),
    ...tests.map(({ item, ordinal }) => article(`Essai ${ordinal}`, renderTest(item))),
    ...observations.map(({ item, ordinal }) => article(`Explication ${ordinal}`,
      paragraph(item.result.replace(/^Compréhension non évaluée\. /u, '')) + `<p><small>Texte ${item.provenance === 'external-history' ? 'venu d’une copie importée' : 'gardé dans ce projet'}. Ce n’est pas une note.</small></p>`)),
    ...contributions.map(({ item, ordinal }) => article(`Aide ou travail ${ordinal}`,
      field('Fait par', item.kind === 'child' ? 'l’enfant' : item.kind === 'adult' ? 'un proche' : 'une IA') + field('Sur quelle partie', item.part) + field('Ce qui a été fait', item.description)
      + (item.provenance === 'external-history' ? '<p><small>Vient d’une copie importée.</small></p>' : ''))),
  ].join('');
  const list = labels.length ? `<ul>${labels.map(label => `<li>${escape(label)}</li>`).join('')}</ul>` : '<p>Rien d’autre n’a été coché.</p>';
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><title>${escape(project.title)}</title><style>${CSS}</style></head><body tabindex="0"><main><header><p>Présentation choisie · Précepteur</p><h1>${escape(project.title)}</h1></header><aside aria-label="Contenu choisi"><h2>Ce que contient ce fichier</h2><p>Le titre et ${labels.length} élément${labels.length > 1 ? 's' : ''} choisi${labels.length > 1 ? 's' : ''} :</p>${list}</aside>${contents}<footer><p>Cette présentation peut être lue sans compte et sans connexion. Les textes, les dessins et les résultats ne sont pas notés.</p><p>Une fois ce fichier envoyé, on ne peut plus le récupérer. Il ne permet pas de rouvrir le projet dans Précepteur : pour cela, il faut la copie complète du projet.</p></footer></main></body></html>`;
  if (new TextEncoder().encode(html).byteLength > PRESENTATION_LIMITS.bytes) invalid('Ta présentation est trop lourde (2 Mo au maximum). Choisis moins d’éléments, puis réessaie.');
  return { html, manifest };
}

// This projection is filled from the bounded journey test contract, never from a whole log.
function renderTest(value: JourneyTest): string {
  const mode = value.mode === 'simulation' ? 'simulation racontée' : value.mode === 'physical' ? 'essai sur un objet réel' : 'autre essai';
  return field('Type d’essai', mode) + field('Je prévoyais', value.prediction) + field('J’ai observé', value.observed)
    + field('Mon explication', value.explanation)
    + `<p><small>Résultat noté par l’auteur du projet${value.provenance === 'external-history' ? ', dans une copie importée' : ''}. Précepteur ne l’a pas vérifié.</small></p>`;
}
