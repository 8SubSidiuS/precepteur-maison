import { useToolDraft } from '../useToolDraft';

interface MapDraft {
  legend: string;
  source: string;
}

const EMPTY_DRAFT: MapDraft = { legend: '', source: '' };
const MAX_NOTE_LENGTH = 160;
const INPUT_CLASS = 'tap block w-full resize-y rounded-btn border border-line bg-surface px-3 py-2 text-ink';
export const MAP_DRAFT_PREFIX = 'micro/cartes/';

export function isMapDraft(value: unknown): value is MapDraft {
  if (!value || typeof value !== 'object') return false;
  const { legend, source } = value as Partial<MapDraft>;
  return typeof legend === 'string' && legend.length <= MAX_NOTE_LENGTH &&
    typeof source === 'string' && source.length <= MAX_NOTE_LENGTH;
}

export function PersonalMapDraft({ widgetId }: { widgetId: string }) {
  const [draft, setDraft] = useToolDraft(MAP_DRAFT_PREFIX + widgetId, EMPTY_DRAFT, isMapDraft);

  return (
    <fieldset className="min-w-0 space-y-3 rounded-card border border-line bg-raised p-4">
      <legend className="px-1 font-display text-xl">La légende de ma carte</legend>
      <p className="text-ink-soft">Note un repère ou un trajet que tu veux dessiner. Tu retrouveras ces notes ici.</p>
      <label className="block space-y-1">
        <span className="block font-semibold">Mon repère ou mon trajet</span>
        <textarea rows={2} className={INPUT_CLASS} value={draft.legend} maxLength={MAX_NOTE_LENGTH}
          placeholder="Ex. Le chemin de l’école au parc"
          onChange={event => setDraft(previous => ({ ...previous, legend: event.target.value }))} />
      </label>
      <label className="block space-y-1">
        <span className="block font-semibold">D’où vient mon information ?</span>
        <textarea rows={2} className={INPUT_CLASS} value={draft.source} maxLength={MAX_NOTE_LENGTH}
          placeholder="Ex. Le plan affiché à l’entrée du parc"
          onChange={event => setDraft(previous => ({ ...previous, source: event.target.value }))} />
      </label>
    </fieldset>
  );
}
