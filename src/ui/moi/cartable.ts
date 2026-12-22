/**
 * Mon cartable : recherche et regroupement des fichiers rangés, par matière.
 * Fonctions pures, sans React ni store (testables).
 */

export interface CartableLike {
  id: string;
  displayLabel: string;
  normalizedPdfFilename: string;
  subjectBridgeColor: string;
  createdAt: string;
}

/** Minuscules sans accents, pour chercher « francais » et trouver « Français ». */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Garde les fichiers dont le nom, le libellé ou la matière contient tous les mots cherchés. */
export function filterFiles<T extends CartableLike>(
  files: T[],
  query: string,
  subjectLabel: (subject: T['subjectBridgeColor']) => string
): T[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return files;
  return files.filter((file) => {
    const haystack = normalizeText(
      `${file.displayLabel} ${file.normalizedPdfFilename} ${subjectLabel(file.subjectBridgeColor)}`
    );
    return words.every((word) => haystack.includes(word));
  });
}

/** Regroupe par matière (dans l'ordre donné) ; les fichiers les plus récents d'abord. */
export function groupBySubject<T extends CartableLike>(
  files: T[],
  order: Array<T['subjectBridgeColor']>
): Array<{ subject: T['subjectBridgeColor']; files: T[] }> {
  const known = new Set<string>(order);
  const subjects = [...order, ...files.map((f) => f.subjectBridgeColor).filter((s) => !known.has(s))];
  return Array.from(new Set(subjects))
    .map((subject) => ({
      subject,
      files: files
        .filter((f) => f.subjectBridgeColor === subject)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }))
    .filter((group) => group.files.length > 0);
}

/** Jour local d'un instant enregistré en UTC (`toISOString()`) : `slice(0, 10)` donnait la veille entre minuit et 2 h. */
function localDayOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** « 2026-10-14 - Maths - Ex4p52 - FerryVoitures » → date + « Ex4p52 · FerryVoitures ». */
export function describeFile(file: Pick<CartableLike, 'displayLabel' | 'createdAt'>): {
  dateIso: string;
  title: string;
} {
  const parts = file.displayLabel.split(' - ').map((p) => p.trim());
  const first = parts[0] ?? '';
  const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(first);
  const rest = hasDate ? parts.slice(2) : parts;
  return {
    dateIso: hasDate ? first : localDayOf(file.createdAt),
    title: rest.length > 0 ? rest.join(' · ') : file.displayLabel,
  };
}
