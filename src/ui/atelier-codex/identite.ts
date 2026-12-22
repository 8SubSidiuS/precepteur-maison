import type { ChildProfileEntry, FamilyState } from '@/stores/useFamilyStore';

/** Le suffixe du profil permet à sa suppression d’emporter aussi les projets créés après une restauration. */
export function espaceAtelier(profil: ChildProfileEntry): string {
  return profil.atelierGeneration ? `${profil.atelierGeneration}@${profil.id}` : profil.id;
}

export function espaceAtelierActif(famille: Pick<FamilyState, 'activeProfileId' | 'profiles'>): string | null {
  const profil = famille.profiles.find(entree => entree.id === famille.activeProfileId);
  return profil ? espaceAtelier(profil) : null;
}
