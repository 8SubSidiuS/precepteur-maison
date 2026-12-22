'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AGE_MAX, AGE_MIN, ageToBand } from '@/stores/ageBands';
import { cleanChildName } from '@/stores/childName';
import { activeChildStorageKey } from '@/stores/childStorage';
import { useChildProfiles } from '@/stores/profiles';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { getStorageHealth } from '@/stores/storageHealth';
import { sameChildName } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { AGE_UI } from '@/ui/age';
import { Button } from '@/ui/kit';
import { LiveNote, Section, useLiveMessage } from '../blocks';
import { TextField } from '../fields';
import { de } from '@/ui/text';

const trim = (value: string) => value.trim();
const normalizeAge = (value: string) => value.trim() && Number.isInteger(Number(value)) ? String(Number(value)) : value;

/** Le champ sale conserve sa saisie et la valeur de départ, même pendant une relecture. */
function useProfileField(current: string, normalize: (value: string) => string) {
  const [draft, setDraft] = useState({ value: current, base: current });
  useEffect(() => {
    setDraft(previous => {
      if (previous.base === current) return previous;
      const typed = normalize(previous.value);
      return typed === previous.base || typed === current ? { value: current, base: current } : previous;
    });
  }, [current, normalize]);
  const value = current === draft.base || normalize(draft.value) !== draft.base ? draft.value : current;
  const changed = normalize(value) !== current;
  const conflict = changed && current !== draft.base;
  return {
    value, changed, conflict,
    edit: (next: string) => setDraft({ value: next, base: current }),
    error: conflict
      ? `Ce champ a changé dans un autre onglet. Il contient maintenant « ${current || 'rien'} ». Retapez ici ce que vous voulez garder.`
      : undefined,
  };
}

/** Profil de l’enfant : prénom, âge, classe, et comment il appelle son parent. */
export function ProfileSection() {
  const childName = useProfileStore((s) => s.childName);
  const age = useProfileStore((s) => s.age);
  const nickname = useProfileStore((s) => s.parentNickname);
  const gradeLevel = usePrecepteurStore((s) => s.gradeLevel);
  const updateDisplayedProfile = useProfileStore((s) => s.updateDisplayedProfile);
  const displayedGrade = useProfileStore((s) => s.gradeLevel);
  const updateLearnerProfile = usePrecepteurStore((s) => s.updateLearnerProfile);

  const name = useProfileField(childName, cleanChildName);
  const birthday = useProfileField(String(age), normalizeAge);
  const grade = useProfileField(gradeLevel, trim);
  const parentNickname = useProfileField(nickname, trim);
  const saved = useLiveMessage();
  // Coffre allumé : une copie du profil est aussi gardée sur le serveur de la famille. La promesse doit rester exacte.
  const vaultOn = useFamilyStore((s) => s.serverBackup);

  const ageValue = Number(birthday.value);
  const ageValid = Number.isInteger(ageValue) && ageValue >= AGE_MIN && ageValue <= AGE_MAX;
  // Le store garde le prénom NETTOYÉ (sans caractère invisible, espaces réduites) : « valide » et « modifié » se jugent sur ce prénom-là.
  // Un prénom fait de caractères invisibles était accepté, puis vidé en silence (« Modifications enregistrées »).
  const cleanedName = cleanChildName(name.value);
  const nameValid = cleanedName.length > 0;
  // Un autre profil de l'appareil porte le même prénom : les devoirs envoyés à distance sont adressés PAR PRÉNOM, ils pourraient arriver
  // chez l'un ou chez l'autre. Ce n'est pas une erreur (deux frères peuvent s'appeler pareil) : le champ le dit, et l'enregistrement reste permis.
  const profiles = useChildProfiles();
  const homonym = nameValid && profiles.some((p) => !p.active && !p.demo && sameChildName(p.childName, cleanedName));
  const gradeValid = grade.value.trim().length > 0;
  const fields = [name, birthday, grade, parentNickname];
  const canSave = nameValid && ageValid && gradeValid && fields.some(field => field.changed) && !fields.some(field => field.conflict);

  const bandOfDraft = ageValid ? AGE_UI[ageToBand(ageValue)].label : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    // Un seul instantané de progression pour les champs réellement modifiés.
    const savedGrade = updateLearnerProfile({
      learnerName: name.changed ? cleanedName : undefined,
      gradeLevel: grade.changed ? grade.value : undefined,
    });
    updateDisplayedProfile({
      childName: name.changed ? cleanedName : undefined,
      age: birthday.changed ? ageValue : undefined,
      parentNickname: parentNickname.changed ? parentNickname.value : undefined,
      gradeLevel: savedGrade !== displayedGrade ? savedGrade : undefined,
    });
    const refused = getStorageHealth().keys;
    const pending = [CHILD_STORAGE_KEYS.profil, CHILD_STORAGE_KEYS.progression].some(base => {
      const key = activeChildStorageKey(base);
      return key !== null && refused.includes(key);
    });
    saved.say(pending ? 'Vos modifications ne sont pas encore enregistrées sur cet appareil. Gardez cette page ouverte.' : 'Modifications enregistrées sur cet appareil.');
  };

  return (
    <Section
      id="profil"
      title={childName ? `Profil ${de(childName)}` : 'Profil de l’enfant'}
      lead={`${
        vaultOn
          ? 'Ces informations sont gardées sur cet appareil, avec une copie sur le serveur de votre famille (le coffre familial, allumé dans « Sauvegarde »).'
          : 'Ces informations sont gardées sur cet appareil et, s’il est relié, sur le serveur de votre famille.'
      } Elles servent à adapter le ton, la taille des textes et les phrases adressées à l’enfant. Claude ne voit rien tant que vous ne le connectez pas. Ensuite, il voit le prénom, et le reste si vous le partagez.`}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Prénom"
            value={name.value}
            onChange={(e) => name.edit(e.target.value)}
            maxLength={24}
            autoComplete="off"
            hint={
              homonym
                ? `Un autre profil de cet appareil s’appelle déjà ${cleanedName}. Les devoirs envoyés depuis un autre appareil suivent le prénom : ils pourraient arriver chez l’un ou chez l’autre. Ajoutez par exemple l’initiale du nom pour les distinguer.`
                : undefined
            }
            error={name.error ?? (nameValid ? undefined : 'Le prénom ne peut pas être vide.')}
          />
          <TextField
            label="Âge"
            type="number"
            inputMode="numeric"
            min={AGE_MIN}
            max={AGE_MAX}
            value={birthday.value}
            onChange={(e) => birthday.edit(e.target.value)}
            hint={bandOfDraft ? `Style de l’interface à cet âge : ${bandOfDraft}.` : undefined}
            error={birthday.error ?? (ageValid ? undefined : `Indiquez un âge entre ${AGE_MIN} et ${AGE_MAX} ans.`)}
          />
          <TextField
            label="Classe"
            placeholder="6e"
            value={grade.value}
            onChange={(e) => grade.edit(e.target.value)}
            maxLength={12}
            error={grade.error ?? (gradeValid ? undefined : 'Indiquez une classe, par exemple 6e.')}
          />
          <TextField
            label="Comment l’enfant vous appelle"
            placeholder="Papa, Maman, Mamie…"
            value={parentNickname.value}
            onChange={(e) => parentNickname.edit(e.target.value)}
            error={parentNickname.error}
            maxLength={24}
            hint="Précepteur emploie ce nom quand il parle de vous à l’enfant. Si vous laissez vide, il dit « ta famille »."
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={!canSave}>
            Enregistrer
          </Button>
          <LiveNote message={saved.message} />
        </div>
      </form>
    </Section>
  );
}
