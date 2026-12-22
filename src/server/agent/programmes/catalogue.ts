import { acceptsSubjectName, collegeSubjects, MAX_DRAFT_SUBJECT_NAME_LENGTH, subjectLabels } from '@/shared/agent/college-subjects';
import { collegeLevels, curriculumYear, type ProgrammeReference } from '@/shared/agent/programme';
import { text } from '@/shared/agent/plain-text';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import sectionsJson from './index.json';
import sourcesJson from '../../../../scripts/programmes/sources-2026-2027.json';
import { AgentError } from '../storage';

const supplementary = ['sciences_technologie', 'evars', 'francais_culture_antique', 'lsf'] as const;
const subjects = [...collegeSubjects, ...supplementary, 'autre'] as const;
const labels = {
  ...subjectLabels,
  sciences_technologie: 'Sciences et technologie',
  evars: 'Éducation à la vie affective et relationnelle, et à la sexualité',
  francais_culture_antique: 'Français et culture antique',
  lsf: 'Langue des signes française',
};
type Subject = (typeof subjects)[number];
type Level = (typeof collegeLevels)[number];
type Section = { source: string; pages: number[] };
const sections: Record<string, Section> = sectionsJson;
const sources: Record<string, { url: string }> = sourcesJson;
const languages = Object.keys(sources).filter((k) => /^lv[er]-/.test(k));
const languageAliases = new Map([
  ['occitan', 'occitan-langue-doc'],
  ['langue doc', 'occitan-langue-doc'],
  ['langue basque', 'basque'],
]);
const languageKey = (name: string) => languageAliases.get(name) ?? name.replaceAll(' ', '-');
const cycle3 = 'https://eduscol.education.gouv.fr/4356/enseigner-au-cycle-3';
const cycle4 = 'https://eduscol.education.gouv.fr/4362/enseigner-au-cycle-4';
const organisation = 'https://eduscol.education.gouv.fr/5208/l-organisation-des-enseignements-au-college';
const europeanLanguages = 'https://www.education.gouv.fr/les-langues-vivantes-etrangeres-et-regionales-11249';
const regionalLanguages = 'https://www.education.gouv.fr/bo/2026/Hebdo21/MENE2602909A';
const annual =
  'https://eduscol.education.gouv.fr/6910/reperes-annuels-de-progression-et-attendus-de-fin-d-annee-du-cp-la-troisieme';
const lsf =
  'https://eduscol.education.gouv.fr/5748/programmes-de-langue-des-signes-francaise-lsf-des-cycles-1-4';
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const curriculumWords = (value: string) =>
  value
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .replace(/[\u064b-\u0652\u0670]/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replace(/\b(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu)[’'](?=\p{L})/gu, ' ')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

function containsWord(paddedText: string, word: string) {
  // Japanese and Chinese examples can place the term inside an unspaced sentence.
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)) return paddedText.includes(word);
  const start = ' ' + word;
  if (word.length > 3) return paddedText.includes(start);
  if (paddedText.includes(start + ' ')) return true;
  // Match common plurals at a word boundary, including "ions" and "jeux".
  return /^[a-z]{2,3}$/.test(word) && (
    paddedText.includes(start + 's ') ||
    (/(?:au|eu|ou)$/.test(word) && paddedText.includes(start + 'x '))
  );
}

function curriculumExcerpt(content: string, phrase: string, words: string[]) {
  const limit = 320;
  const exact = ' ' + phrase + ' ';
  let best = '';
  let bestScore = 0;
  function consider(passage: string) {
    const text = passage.trim();
    for (let offset = 0;; offset += limit / 2) {
      const end = Math.min(offset + limit, text.length);
      let excerpt = text.slice(offset, end);
      if (offset > 0 && /\S/u.test(text[offset - 1])) excerpt = excerpt.replace(/^\S+/u, '');
      if (end < text.length && /\S/u.test(text[end])) excerpt = excerpt.replace(/\S+$/u, '');
      excerpt = excerpt.trim();
      const normalized = ' ' + curriculumWords(excerpt) + ' ';
      const hasPhrase = normalized.includes(exact);
      const score = (hasPhrase ? phrase.length + 1 : 0) +
        words.reduce((sum, word) => sum + (containsWord(normalized, word) ? word.length : 0), 0);
      if (score > bestScore || (score === bestScore && excerpt.length < best.length)) {
        best = excerpt;
        bestScore = score;
      }
      if (end === text.length) break;
    }
  }
  const lines = content.split('\n');
  for (const [index, line] of lines.entries()) {
    let passage = line.trimStart();
    consider(passage);
    if (words.length === 1 || !passage) continue;
    // Let adjacent lines contribute additional terms without crossing a blank line.
    for (let next = index + 1; next < lines.length && lines[next].trim(); next++) {
      passage += '\n' + lines[next];
      consider(passage);
      if (passage.length >= limit) break;
    }
  }
  return best;
}

const cycle =
  'Attendus de fin de cycle. Le choix de cette classe dans le cycle relève de la progression pédagogique.';
const grade =
  'Objectifs ou repères indiqués par classe. Lire la rubrique ou la colonne de la classe demandée.';
const mixed =
  'Compétences du cycle et contenus annuels. Vérifier la rubrique et la classe de chaque attendu.';
const compiled = (id: string, scope: string, note = '') => ({ id, scope, note });
const orientation = (note: string, urls: string[] = [organisation]) => ({ note, urls });
type Selection = ReturnType<typeof compiled> | ReturnType<typeof orientation>;

function select(subject: Subject, level: Level, name = ''): Selection {
  const six = level === '6e';
  const c = six ? 'c3' : 'c4';
  const suffix = six ? '6' : '5';
  const early = six || level === '5e';
  const detailedName = normalize(name);
  const isFrenchSignLanguage = /^(lsf|langue des signes francaise)$/.test(detailedName);
  if (subject === 'langue_vivante' && isFrenchSignLanguage)
    return select('lsf', level);
  if (subject === 'enseignement_complementaire' || subject === 'autre') {
    if (/^(evars|education a la vie affective.*)$/.test(detailedName)) return select('evars', level);
    if (isFrenchSignLanguage) return select('lsf', level);
    if (/^(fca|francais et culture antique)$/.test(detailedName))
      return select('francais_culture_antique', level);
    return orientation(
      'Préciser l’enseignement et la discipline de rattachement. Une option locale ou un projet interdisciplinaire peut relever de plusieurs programmes.',
    );
  }
  switch (subject) {
    case 'francais':
      return compiled(early ? 'fr' + suffix + '-' + level : 'c4-fr-' + level, early ? grade : mixed);
    case 'maths':
      return compiled(early ? 'ma' + suffix + '-' + level : 'c4-maths', early ? grade : mixed);
    case 'histoire_geo':
      return compiled(
        six ? 'c3-hg' : 'c4-hg-' + level,
        mixed,
        'Programme national. Pour un territoire d’outre-mer vérifier son adaptation officielle.',
      );
    case 'svt':
    case 'physique_chimie':
    case 'technologie':
    case 'sciences_technologie':
      if (six)
        return compiled(
          'sc6',
          grade,
          'En 6e le programme commun est Sciences et technologie, BO du 22 juin 2023. Lire la colonne de fin de sixième.',
        );
      if (subject === 'sciences_technologie')
        return orientation('Au cycle 4, choisir SVT, physique-chimie ou technologie.', [cycle4]);
      return subject === 'technologie'
        ? compiled('tech', mixed, 'Les tableaux distinguent 5e, 4e et 3e. Respecter leur colonne.')
        : compiled(subject === 'svt' ? 'c4-svt' : 'c4-physique', cycle);
    case 'eps':
      return compiled(c + '-eps', cycle);
    case 'arts_plastiques':
      return compiled(c + '-arts', cycle);
    case 'histoire_des_arts':
      return compiled(c + '-hda', cycle, 'Enseignement transversal.');
    case 'education_musicale':
      return compiled(c + '-musique', cycle);
    case 'emc':
      return compiled('emc-' + level, grade);
    case 'evars':
      return compiled('evars-' + level, grade);
    case 'chant_choral':
      return compiled('chorale-college', 'Enseignement facultatif du collège, progression pluriannuelle.');
    case 'francais_culture_antique':
      return six
        ? compiled('fca', grade, 'Enseignement facultatif en 6e.')
        : orientation(
            'Français et culture antique concerne la 6e. Au cycle 4, consulter les langues et cultures de l’Antiquité.',
            [cycle4],
          );
    case 'latin':
    case 'grec':
      return six
        ? orientation(
            'En 6e consulter français et culture antique pour l’option, ou français et histoire pour le tronc commun.',
            [cycle3],
          )
        : compiled(
            'lca-college',
            mixed,
            'Distinguer latin, grec et culture commune. Suivre les thèmes et les colonnes de langue précisés dans le BO.',
          );
    case 'education_aux_medias':
      return six
        ? compiled(
            'fr6-6e',
            grade,
            'En 6e, rattachement transversal au français pour le travail sur les sources et les documents. Pour la citoyenneté numérique consulter également EMC.',
          )
        : compiled('c4-emi', cycle, 'Éducation transversale aux médias et à l’information.');
    case 'cultures_europeennes':
      if (isFrenchSignLanguage)
        return orientation(
          'Pour le parcours bilingue LSF/français, choisir lsf. Les langues et cultures européennes s’appuient sur une langue vivante étrangère étudiée.',
          [lsf, europeanLanguages],
        );
      if (languages.includes('lvr-' + languageKey(detailedName)))
        return orientation(
          'Pour cette langue régionale, choisir langue_regionale. Les langues et cultures européennes s’appuient sur une langue vivante étrangère étudiée.',
          [regionalLanguages, europeanLanguages],
        );
      return six
        ? orientation(
            'L’enseignement facultatif de langues et cultures européennes relève du cycle 4. En 6e consulter la langue effectivement enseignée.',
          )
        : name
          ? select('langue_vivante', level, name)
          : orientation(
              'Enseignement facultatif du cycle 4 en appui sur une langue étudiée. Préciser la langue et consulter ses objectifs.',
              [organisation, cycle4],
            );
    case 'lsf':
      return compiled(
        six ? 'lsf-c3' : 'lsf-c4',
        cycle,
        'Parcours bilingue LSF/français. Consulter aussi la version en LSF sur Éduscol.',
      );
    default: {
      const regional = subject === 'langue_regionale';
      const custom = regional || subject === 'langue_vivante';
      if (!early)
        return compiled(
          'c4-lv',
          cycle,
          'Programme commun en 4e et 3e en 2026-2027. Tenir compte du statut LV1 ou LV2 et de la langue étudiée.',
        );
      if (custom && !name)
        return orientation(
          'Préciser la langue avec subject_name. Annexes disponibles : ' +
            languages
              .filter((k) => k.startsWith(regional ? 'lvr-' : 'lve-'))
              .map((k) => k.slice(4).replaceAll('-', ' '))
              .join(', '),
          [
            regional
              ? regionalLanguages
              : 'https://www.education.gouv.fr/bo/2025/Hebdo22/MENE2504621A',
          ],
        );
      const language = custom ? detailedName : subject;
      const prefix = regional ? 'lvr-' : 'lve-';
      const key = prefix + languageKey(language);
      const source = languages.includes(key)
        ? key
        : regional
          ? 'lvr-langues-vivantes-regionales'
          : 'lve-langues-vivantes';
      return compiled(
        source + '-' + level,
        grade,
        source === key
          ? 'Repères linguistiques et culturels de la langue et de la classe.'
          : 'Cadre commun des langues à faible diffusion. Vérifier le nom saisi et la disponibilité d’une annexe propre à la langue.',
      );
    }
  }
}

export const curriculumRequest = z
  .object({
    school_year: z.literal(curriculumYear).optional(),
    subject: z.enum(subjects).optional(),
    subject_name: text(65).optional().describe('Langue ou enseignement nommé, par exemple breton.'),
    level: z.enum(collegeLevels).optional(),
    query: text(100)
      .optional()
      .describe('Rechercher une notion dans les pages de cette matière et de cette classe.'),
    page: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Lire une page officielle parmi les pages de la sélection.'),
  })
  .strict();

export const curriculumBatchRequest = z.object({
  queries: z.array(curriculumRequest.omit({ page: true }).required({
    subject: true, level: true, query: true,
  })).min(1).max(8).describe('Une matière, une classe et une notion par recherche.'),
  max_matches: z.number().int().min(1).max(5).optional()
    .describe('Nombre maximal de pages par recherche. Trois par défaut, par numéro croissant.'),
}).strict();
const draftSubjectNameSchema = text(MAX_DRAFT_SUBJECT_NAME_LENGTH);
const officialDraftNames = new Map([
  ['evars', 'EVARS'],
  ['lsf', 'LSF'],
  ['fca', labels.francais_culture_antique],
]);

export function checkProgramme(subject: Subject, name: string | undefined, reference: ProgrammeReference) {
  const item = select(subject, reference.level, name);
  if (
    !('id' in item) ||
    item.id !== reference.section ||
    (item.id.startsWith('lsf-')
      ? reference.page !== undefined
      : !sections[item.id]?.pages.includes(reference.page ?? 0))
  )
    throw new AgentError(
      'La référence ne correspond pas à la matière, à la classe ou à la page. Relire get_curriculum.',
      422,
    );
}

export async function getCurriculum(args: z.infer<typeof curriculumRequest>) {
  const base = {
    school_year: curriculumYear,
    calendrier: [cycle3, cycle4],
    millesime_verifie: '2026-12-03',
  };
  if (!args.subject || !args.level) {
    if (args.query || args.page || args.subject_name)
      throw new AgentError('Choisir subject et level avant une recherche ou une lecture.', 422);
    return {
      ...base,
      subjects: (args.subject ? [args.subject] : subjects).map((id) => ({ id, label: labels[id] })),
      levels: args.level ? [args.level] : collegeLevels,
      usage:
        'Choisir une matière et une classe. query recherche dans les pages applicables, page relit le texte réglementaire. Les exemples visuels sont des propositions pédagogiques.',
    };
  }
  const selected = select(args.subject, args.level, args.subject_name);
  if (!('id' in selected)) return { ...base, status: 'orientation', ...selected };
  const draftSubjects =
    args.subject === 'sciences_technologie'
      ? ['svt', 'physique_chimie', 'technologie']
      : args.subject === 'autre' || supplementary.includes(args.subject as (typeof supplementary)[number])
        ? ['enseignement_complementaire']
        : [args.subject];
  const [programmeFamily] = selected.id.split('-');
  const namedProgramme = officialDraftNames.get(programmeFamily) ?? args.subject_name;
  const draftName = acceptsSubjectName(draftSubjects[0])
    ? draftSubjectNameSchema.safeParse(namedProgramme).data
    : undefined;
  const draftSubject = {
    draft_subjects: draftSubjects,
    ...(draftName && { draft_subject_name: draftName }),
  };
  if (selected.id.startsWith('lsf-')) {
    const six = args.level === '6e';
    if (args.page) throw new AgentError('La référence LSF désigne une annexe complète. Omettre page.', 422);
    return {
      ...base,
      ...draftSubject,
      subject: args.subject,
      level: args.level,
      section: selected.id,
      scope: selected.scope,
      note: selected.note,
      source: 'https://www.legifrance.gouv.fr/loda/id/LEGITEXT000035436160',
      annexe: six ? 4 : 5,
      version_signee: lsf,
      ressources: six
        ? 'https://eduscol.education.gouv.fr/5757/ressources-et-programme-de-langue-des-signes-francaise-au-cycle-3'
        : 'https://eduscol.education.gouv.fr/5760/ressources-et-programme-de-langue-des-signes-francaise-au-cycle-4',
      reperes: six
        ? 'Préparer et reformuler une prise de parole signée, comparer la LSF et le français écrit.'
        : 'Analyser la construction d’un discours signé, produire et interpréter des œuvres en LS-vidéo.',
      mode: 'Annexe officielle en ligne et présentation signée. Référencer la section sans numéro de page.',
    };
  }
  const file = sections[selected.id];
  const pdf = sources[file.source].url;
  const info = {
    ...base,
    ...draftSubject,
    subject: args.subject,
    level: args.level,
    section: selected.id,
    scope: selected.scope,
    note: selected.note,
    source: pdf,
    pages: file.pages,
    ...(args.subject === 'histoire_geo'
      ? {
          adaptations:
            'https://eduscol.education.gouv.fr/4815/adaptation-des-programmes-d-enseignement-dans-les-territoires-d-outre-mer',
        }
      : {}),
    ...(['francais', 'maths'].includes(args.subject) && ['4e', '3e'].includes(args.level)
      ? { reperes_annuels: annual }
      : {}),
  };
  if (args.page && args.query)
    throw new AgentError('Choisir page pour la lecture ou query pour la recherche.', 422);
  if (!args.page && !args.query)
    return {
      ...info,
      usage:
        'Chercher un mot du thème avec query, puis demander une page. Reporter la section, la page, l’objectif et la preuve attendue dans programme.',
    };
  if (args.page && !file.pages.includes(args.page))
    throw new AgentError('Page hors de la sélection pour cette matière et cette classe.', 422);
  const data: Record<string, string> = JSON.parse(
    gunzipSync(
      await readFile(
        path.join(process.cwd(), 'public/programmes', curriculumYear, selected.id + '.json.gz'),
      ),
    ).toString('utf8'),
  );
  if (args.page)
    return { ...info, page: args.page, text: data[String(args.page)], url: pdf + '#page=' + args.page };
  const phrase = curriculumWords(args.query!);
  if (!/[\p{L}\p{N}]/u.test(phrase)) throw new AgentError('Entrer au moins une lettre ou un chiffre.', 422);
  const words = [...new Set(phrase.split(' '))];
  const matches = file.pages.flatMap((page) => {
    const content = data[String(page)];
    const normalized = ' ' + curriculumWords(content) + ' ';
    if (!words.every((word) => containsWord(normalized, word))) return [];
    return [{ page, excerpt: curriculumExcerpt(content, phrase, words), url: pdf + '#page=' + page }];
  });
  return { ...info, matches };
}

export async function searchCurriculumBatch(
  { queries, max_matches = 3 }: z.infer<typeof curriculumBatchRequest>,
  signal: AbortSignal,
) {
  const results = [];
  for (const [position, query] of queries.entries()) {
    signal.throwIfAborted();
    const identity = { index: position + 1, ...query };
    try {
      const result = await getCurriculum(query);
      signal.throwIfAborted();
      if (!('matches' in result) || !result.matches) {
        results.push({ ...identity, status: 'reference', reference: result });
        continue;
      }
      const matches = [...result.matches].sort((a, b) => a.page - b.page);
      results.push({
        ...identity, status: 'ok', school_year: result.school_year, section: result.section,
        scope: result.scope, note: result.note, source: result.source,
        draft_subjects: result.draft_subjects,
        ...(result.draft_subject_name && { draft_subject_name: result.draft_subject_name }),
        ...(result.adaptations && { adaptations: result.adaptations }),
        ...(result.reperes_annuels && { reperes_annuels: result.reperes_annuels }),
        total_matches: matches.length, matches: matches.slice(0, max_matches),
      });
    } catch (error) {
      if (!(error instanceof AgentError)) throw error;
      results.push({ ...identity, status: 'error', message: error.message });
    }
  }
  return { results };
}
