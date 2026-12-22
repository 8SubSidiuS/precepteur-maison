import { activeChildStorageKey, refreshProgressBeforeDelivery } from './childStorage';
import { unwrittenValue } from './storageHealth';
import { CHILD_STORAGE_KEYS } from './storageKeys';
import { usePrecepteurStore } from './usePrecepteurStore';

type State = ReturnType<typeof usePrecepteurStore.getState>;
export const progressOwner = () => activeChildStorageKey(CHILD_STORAGE_KEYS.progression);

/** Écriture synchrone. En cas de refus, la saisie reste dans le formulaire,
 * pas dans la progression ni dans la file de réécriture du profil. */
export function commitProgress(owner: ReturnType<typeof progressOwner>, change: (state: State) => Partial<State> | undefined) {
  if (!owner || owner !== progressOwner() || !refreshProgressBeforeDelivery()) return false;
  const before = usePrecepteurStore.getState();
  const patch = change(before);
  if (!patch) return false;
  usePrecepteurStore.setState(patch);
  if (owner !== progressOwner()) return false;
  if (unwrittenValue(owner) === null) return true;
  usePrecepteurStore.setState(before, true);
  return false;
}
