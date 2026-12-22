'use client';

/**
 * Étape 0 — pour le parent (≈ 30 s). Ton adulte, vouvoiement.
 * L'âge est saisi par le parent (jamais deviné), avec un aperçu du style qui en découle.
 * Rien n'est écrit dans le profil avant « Continuer » : l'interface ne bouge pas pendant la saisie.
 */

import { ArrowRight, Minus, Plus, ShieldCheck } from 'lucide-react';
import { useId, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { RENCONTRE_DUREE, RENCONTRE_PARENT_DUREE } from './duree';
import { useEnterKey, useFocusOnMount } from './keys';
import { requestPersistentStorage } from '@/stores/persistence';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ageToBand, useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { Button, Card, Chip, Companion, Eyebrow } from '@/ui/kit';
import { PIN_FIELD, pastedCodeProblem } from '@/ui/lib/codeField';
import { INTERFACE_STYLES } from './ageStyle';
import { AGE_MAX, AGE_MIN, GRADES, clampAge, gradeForAge, isValidPin, sanitizePin } from './catalog';
import { RetrieveProfile, type RetrievedInfo } from './RetrieveProfile';

const NICKNAME_SUGGESTIONS = ['Papa', 'Maman', 'Mamie', 'Papi'];

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block font-medium text-ink">
          {label}
        </label>
      ) : (
        <p className="font-medium text-ink">{label}</p>
      )}
      {children}
      {hint ? <p className="text-[0.85rem] text-ink-soft">{hint}</p> : null}
    </div>
  );
}

const INPUT =
  'tap w-full min-w-0 rounded-btn border-2 border-line bg-raised px-4 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none';

export function ParentStep({
  onDone,
  onCancel,
  onRetrieved,
  backFromHandoff = false,
  onRestoringChange,
  cancellationError,
}: {
  onDone: () => void;
  /** Ajout d'un enfant depuis les réglages : on peut renoncer et revenir aux autres profils. */
  onCancel?: () => void;
  /**
   * Premier lancement sur un appareil sans autre profil : propose de retrouver un profil déjà créé
   * (coffre de la famille ou fichier de sauvegarde) au lieu d'en commencer un vierge. Appelé avec
   * l'identifiant du profil restauré et ce que l'écran de fin doit savoir (rôle de cet appareil).
   */
  onRetrieved?: (profileId: string, info: RetrievedInfo) => void;
  /**
   * Retour du passage de relais (« Modifier les réglages du parent ») : l'ordinateur est déjà devant l'enfant. Les champs de création
   * du code ne reviennent pas : l'enfant ne choisit pas le code qui ferme l'Espace Parents à ses parents. Un parent qui n'en a pas
   * choisi le fera à la première ouverture de l'Espace Parents, qui l'exige.
   */
  backFromHandoff?: boolean;
  /** Une restauration commence ou finit dans « Retrouver un profil » : la page garde cette étape jusqu'au retour (voir `Bienvenue`). */
  onRestoringChange?: (restoring: boolean) => void;
  cancellationError?: string;
}) {
  const ids = { name: useId(), grade: useId(), nickname: useId(), pin: useId(), pinConfirm: useId() };
  // Valeurs de départ lues une seule fois. Un profil neuf est vierge (prénom et classe vides : rien n'est
  // pré-rempli), mais en revenant du passage de relais (« Modifier les réglages du parent »), le parent
  // retrouve ce qu'il vient de saisir.
  const [name, setName] = useState(() => useProfileStore.getState().childName);
  const [age, setAge] = useState(() => clampAge(useProfileStore.getState().age));
  const [grade, setGrade] = useState(
    () => usePrecepteurStore.getState().gradeLevel || gradeForAge(clampAge(useProfileStore.getState().age))
  );
  // Une classe enregistrée n'a été « choisie » par le parent que si elle diffère de celle que l'âge suggère : en
  // revenant du passage de relais, la classe proposée automatiquement continue de suivre l'âge qu'il corrige.
  const [gradeTouched, setGradeTouched] = useState(() => {
    const saved = usePrecepteurStore.getState().gradeLevel;
    return saved !== '' && saved !== gradeForAge(clampAge(useProfileStore.getState().age));
  });
  const [nickname, setNickname] = useState(() => useProfileStore.getState().parentNickname);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  // Un code collé avec des symboles (« - », « ' », « ( ») est refusé avec une explication, au lieu d'être traduit chiffre par chiffre.
  const [pastedProblem, setPastedProblem] = useState<string | null>(null);
  const refusePastedSymbols = (event: ClipboardEvent<HTMLInputElement>) => {
    const problem = pastedCodeProblem(event.clipboardData.getData('text'));
    if (!problem) return;
    event.preventDefault();
    setPastedProblem(problem);
  };
  const hasExistingPin = useFamilyStore.getState().parentPin !== null;
  const vaultOn = useFamilyStore((s) => s.serverBackup);

  const style = INTERFACE_STYLES[ageToBand(age)];
  const gradeOptions = (GRADES as readonly string[]).includes(grade) ? [...GRADES] : [grade, ...GRADES];
  const pinIncomplete = pin.length > 0 && !isValidPin(pin);
  // Le code se tape deux fois, comme à la porte de l'Espace Parents : les points cachent une faute de frappe, et un code
  // mal tapé fermerait l'Espace Parents sans recours (rien ne permet de le retrouver).
  const pinAsked = isValidPin(pin);
  const pinMismatch = pinAsked && pinConfirm.length === 4 && pinConfirm !== pin;
  const pinUnconfirmed = pinAsked && pinConfirm !== pin;
  const canContinue = name.trim().length > 0 && !pinIncomplete && !pinUnconfirmed;

  const changeAge = (next: number) => {
    const value = clampAge(next);
    setAge(value);
    if (!gradeTouched) setGrade(gradeForAge(value));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canContinue) return;
    const profile = useProfileStore.getState();
    const learnerName = name.trim();
    profile.setChildName(learnerName);
    profile.setAge(age);
    profile.setParentNickname(nickname);
    // Le code parent est commun à tous les enfants de l'appareil.
    if (isValidPin(pin)) useFamilyStore.getState().setParentPin(pin);
    const precepteur = usePrecepteurStore.getState();
    precepteur.setLearnerName(learnerName);
    precepteur.setGradeLevel(grade);
    // Dernier geste du parent avant de passer l'ordinateur à l'enfant : on demande au navigateur de garder
    // ces données (Firefox peut afficher une invite, ici c'est le bon moment). Jamais dans l'espace de l'enfant.
    void requestPersistentStorage();
    onDone();
  };

  return (
    <main id="contenu" className="mx-auto w-full max-w-3xl space-y-7 px-4 py-8 sm:px-6 sm:py-12">
      <header className="first-meeting space-y-3">
        <div className="flex items-center gap-3">
          <Companion mood="calme" size={56} title="Précepteur" />
          <Eyebrow>Pour vous, parent · {RENCONTRE_PARENT_DUREE}</Eyebrow>
        </div>
        <h1 className="text-[2rem] text-ink sm:text-[2.5rem]">Bienvenue dans Précepteur</h1>
        <p className="reading text-ink-soft">
          Choisissez un pseudo. La progression sera enregistrée dans ce navigateur. Vous pourrez en garder une copie dans l’espace Parents.
        </p>
      </header>
      {cancellationError ? <p role="alert" className="text-sm text-hint">{cancellationError}</p> : null}

      {onRetrieved ? <RetrieveProfile onRestored={onRetrieved} onRestoringChange={onRestoringChange} /> : null}

      <form onSubmit={submit} className="space-y-6">
        <Card tone="raised" className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Field label="Pseudo de votre enfant" htmlFor={ids.name}>
            <input
              id={ids.name}
              value={name}
              maxLength={24}
              autoFocus
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              placeholder="Un pseudo suffit"
              className={INPUT}
            />
          </Field>

          <Field label="Âge" hint="Il sert à adapter le style, la taille des boutons et le ton.">
            <div role="group" aria-label="Âge de votre enfant" className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                variant="secondary"
                size="lg"
                aria-label="Un an de moins"
                icon={<Minus />}
                className="px-4"
                disabled={age <= AGE_MIN}
                onClick={() => changeAge(age - 1)}
              />
              <output aria-live="polite" className="min-w-[4.5rem] whitespace-nowrap text-center font-display text-[1.6rem] text-ink sm:text-[1.9rem]">
                {age} ans
              </output>
              <Button
                variant="secondary"
                size="lg"
                aria-label="Un an de plus"
                icon={<Plus />}
                className="px-4"
                disabled={age >= AGE_MAX}
                onClick={() => changeAge(age + 1)}
              />
            </div>
          </Field>

          <div aria-live="polite" className="rounded-btn bg-accent-soft px-4 py-3 sm:col-span-2">
            <p className="flex flex-wrap items-center gap-2 text-[0.8rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
              Style proposé
              <Chip tone="plain" className="bg-raised text-ink normal-case tracking-normal">
                {style.name}
              </Chip>
            </p>
            <p className="mt-1.5 text-[0.9rem] leading-snug text-ink">{style.forParent}</p>
          </div>

          <Field label="Classe" htmlFor={ids.grade}>
            <select
              id={ids.grade}
              value={grade}
              onChange={(e) => {
                setGrade(e.target.value);
                setGradeTouched(true);
              }}
              className={cn(INPUT, 'cursor-pointer')}
            >
              {gradeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>

          <Field
            // Espace insécable avant « ? » : sur un écran étroit, le point d'interrogation ne reste pas seul sur sa ligne.
            label={'Comment votre enfant vous appelle-t-il ?'}
            htmlFor={ids.nickname}
            hint="Facultatif. Sinon, Précepteur dira « ta famille »."
          >
            <input
              id={ids.nickname}
              value={nickname}
              maxLength={24}
              autoComplete="off"
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Papa, Maman…"
              className={INPUT}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {NICKNAME_SUGGESTIONS.map((suggestion) => (
                <Button
                  key={suggestion}
                  variant={nickname === suggestion ? 'soft' : 'ghost'}
                  size="sm"
                  onClick={() => setNickname(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </Field>

          {hasExistingPin ? (
            // Un code existe déjà : on ne le change pas ici. Cette étape se rejoue pour un enfant ajouté ou une rencontre à refaire,
            // parfois devant l'enfant, et rien n'y demande le code actuel ; « Réglages › Code parent » le demande, lui.
            <Field label="Code parent" hint="Pour le changer : Réglages › Code parent (le code actuel y est demandé).">
              <p className="rounded-btn bg-bg-deep/50 px-4 py-3 text-[0.95rem] text-ink">Un code est déjà défini sur cet appareil.</p>
            </Field>
          ) : backFromHandoff ? (
            <Field label="Code parent" hint="L’Espace Parents vous le fera choisir à sa première ouverture.">
              <p className="rounded-btn bg-bg-deep/50 px-4 py-3 text-[0.95rem] text-ink">Pas de code pour l’instant.</p>
            </Field>
          ) : (
            <>
              <Field
                label="Code parent à 4 chiffres (facultatif)"
                htmlFor={ids.pin}
                hint={pin.length === 0
                  ? 'Il protège l’Espace Parents, où vous trouvez le suivi et les réglages. Si vous laissez vide, la première personne qui ouvre l’Espace Parents choisira le code : votre enfant, peut-être.'
                  : 'Notez-le en lieu sûr : Précepteur ne pourra pas vous le redonner. En cas d’oubli, il faudra effacer tout ce qui est sur cet appareil.'}
              >
                <input
                  id={ids.pin}
                  value={pin}
                  // `password` masque les chiffres sur tous les navigateurs (la règle CSS `-webkit-text-security`, seule, laissait
                  // le code en clair là où elle n'existe pas) ; `numeric` garde le pavé de chiffres sur un téléphone ; aucun
                  // gestionnaire de mots de passe n'est invité à retenir ce code (voir `PIN_FIELD`).
                  {...PIN_FIELD}
                  onPaste={refusePastedSymbols}
                  onChange={(e) => {
                    const next = sanitizePin(e.target.value);
                    if (next !== pin) setPinConfirm('');
                    setPastedProblem(null);
                    setPin(next);
                  }}
                  placeholder="••••"
                  aria-invalid={pinIncomplete}
                  className={cn(INPUT, 'tracking-[0.5em]')}
                />
                {pinIncomplete ? <p className="text-[0.85rem] font-medium text-hint">Le code compte 4 chiffres.</p> : null}
                {pastedProblem ? (
                  <p key={pastedProblem} role="alert" className="text-[0.85rem] font-medium text-hint">
                    {pastedProblem}
                  </p>
                ) : null}
              </Field>

              {pinAsked ? (
                <Field
                  label="Confirmez le code parent"
                  htmlFor={ids.pinConfirm}
                  hint="Tapez-le une seconde fois. Avec une faute de frappe, vous ne pourriez plus ouvrir l’Espace Parents."
                >
                  <input
                    id={ids.pinConfirm}
                    value={pinConfirm}
                    {...PIN_FIELD}
                    onPaste={refusePastedSymbols}
                    onChange={(e) => {
                      setPastedProblem(null);
                      setPinConfirm(sanitizePin(e.target.value));
                    }}
                    placeholder="••••"
                    aria-invalid={pinMismatch}
                    className={cn(INPUT, 'tracking-[0.5em]')}
                  />
                  {pinMismatch ? <p className="text-[0.85rem] font-medium text-hint">Les deux codes ne correspondent pas.</p> : null}
                </Field>
              ) : null}
            </>
          )}
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="flex max-w-md items-start gap-2 text-[0.85rem] text-ink-soft">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {vaultOn
              ? 'Ces informations sont enregistrées sur cet appareil. Une copie va aussi dans le coffre familial, sur le serveur de votre famille, car vous l’avez allumé dans les Réglages.'
              : 'Ces informations restent enregistrées sur cet appareil.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onCancel ? (
              <Button variant="ghost" onClick={onCancel}>
                Annuler l’ajout
              </Button>
            ) : null}
            <Button type="submit" variant="primary" size="lg" iconRight={<ArrowRight />} disabled={!canContinue}>
              Continuer
            </Button>
          </div>
        </div>
      </form>
    </main>
  );
}

/** Passage de relais : la suite se fait avec l'enfant. */
export function HandoffScreen({
  childName,
  onStart,
  onBack,
}: {
  childName: string;
  onStart: () => void;
  onBack: () => void;
}) {
  // L'écran qui arrive prend le focus (sur le titre) et Entrée le valide : le parent qui vient d'appuyer sur
  // Entrée dans le champ du prénom n'a pas à chercher la souris pour passer l'ordinateur.
  const titleRef = useFocusOnMount<HTMLHeadingElement>();
  useEnterKey(onStart);

  return (
    <main id="contenu" className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center gap-7 px-4 py-10 text-center">
      <Companion mood="joie" size={120} title="Précepteur" scene="moment" />
      <div className="space-y-3">
        <Eyebrow>Étape suivante</Eyebrow>
        <h1 ref={titleRef} tabIndex={-1} className="hyphens-auto text-[2rem] text-ink outline-none [overflow-wrap:anywhere] sm:text-[2.5rem]">
          Passez maintenant l’appareil à {childName}.
        </h1>
        <p className="text-ink-soft">
          La suite se fait avec {childName} et dure {RENCONTRE_DUREE}. Vous pouvez rester à côté, sans aider. Un bouton
          « Passer » permet de sauter un écran.
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        {/* Le nom accessible reste « Je suis là » : « Entrée » n'est qu'un repère visuel pour le clavier. */}
        <Button variant="primary" size="xl" iconRight={<ArrowRight />} hint="Entrée" aria-label="Je suis là" onClick={onStart}>
          Je suis là
        </Button>
        <Button variant="ghost" size="sm" onClick={onBack}>
          Modifier les réglages du parent
        </Button>
      </div>
    </main>
  );
}
