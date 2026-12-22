import { useFamilyStore } from '../useFamilyStore';
import { announceCartableChange } from './events';
import { CartableRepository } from './repository';

export const cartableRepository = new CartableRepository({
  ownerAvailable: ownerId => useFamilyStore.getState().profiles.some(profile => profile.id === ownerId),
  onChange: announceCartableChange,
});
