import type { Item } from './protocol';

export type EcranObserve = {
  /** null avant le premier affichage reçu ; un tableau vide représente un écran réellement vide. */
  items: ReadonlyArray<Pick<Item, 'kind' | 'text'>> | null;
  diagnostic?: { text: string; line?: number };
};

interface EcranPrecedentProps {
  origine: 'envoi' | 'proposition';
  ecran: EcranObserve;
}

export function EcranPrecedent({ origine, ecran }: EcranPrecedentProps) {
  const { items, diagnostic } = ecran;
  const version = origine === 'envoi' ? 'du code envoyé' : 'de la proposition';
  return (
    <details open className="min-w-0 space-y-3 rounded-card border border-line bg-raised p-4">
      <summary className="tap flex min-h-11 cursor-pointer items-center font-semibold text-ink">
        {items === null ? 'Essai' : 'Dernier écran'} {version}
      </summary>
      {diagnostic && <p className="reading break-words text-ink">
        {diagnostic.line === undefined ? diagnostic.text : <>Ligne {diagnostic.line}. {diagnostic.text}</>}
      </p>}
      {items === null && <p className="text-sm text-ink-soft">L’essai s’est arrêté avant d’afficher quelque chose.</p>}
      {items?.length === 0 && <p className="text-sm text-ink-soft">L’écran était vide.</p>}
      {items && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={index} className="reading whitespace-pre-wrap break-words text-ink">
              {item.kind === 'text' ? item.text : <>{item.kind === 'button' ? 'Bouton' : 'Case où répondre'} « {item.text} »</>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
