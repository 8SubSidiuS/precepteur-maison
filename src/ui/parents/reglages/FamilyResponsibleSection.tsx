'use client';

import { UserCheck } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { claimFamilyResponsible, fetchFamilyMe, type FamilyMe } from '@/ui/famille/client';
import { claimResponsibleErrorText } from '@/ui/famille/messages';
import { NO_PASSWORD_MANAGER } from '@/ui/lib/codeField';
import { SYNC_CODE_MIN_LENGTH } from '@/ui/sync/client';
import { guillemets } from '@/ui/text';
import { BusyButton, LiveNote, Section, useLiveMessage } from '../blocks';
import { TextField } from '../fields';

/** Longueur d'un nom d'adulte (`MAX_ADULT_NAME_LENGTH` côté serveur). */
const NAME_MAX_LENGTH = 40;

/**
 * Responsable de la famille (Tome 15, lot 1) : ce que le serveur de la famille sait du compte connecté au site.
 *
 * La section n'existe que si le serveur a reconnu un compte pour cette visite : sans le réglage de la porte du site,
 * les Réglages restent ceux d'avant. Seul le compte désigné sur le serveur peut initialiser le rôle de responsable ; le code n'est gardé nulle part sur l'appareil.
 */
export function FamilyResponsibleSection() {
  const [me, setMe] = useState<FamilyMe | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const nameError = useLiveMessage();
  const codeError = useLiveMessage();
  const note = useLiveMessage();
  // Le formulaire disparaît quand la demande aboutit : le focus va à la phrase qui le remplace, pas à la page.
  const [justClaimed, setJustClaimed] = useState(false);
  const outcome = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let alive = true;
    void fetchFamilyMe().then((next) => {
      if (alive) setMe(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (justClaimed) outcome.current?.focus({ preventScroll: true });
  }, [justClaimed]);

  if (!me?.identity) return null;

  const claim = async (event: FormEvent) => {
    event.preventDefault();
    const typedName = name.trim();
    const typedCode = code.trim();
    if (!typedName || !typedCode || busy) return;
    nameError.clear();
    codeError.clear();
    if (typedCode.length < SYNC_CODE_MIN_LENGTH) {
      codeError.say(`Le code famille compte ${SYNC_CODE_MIN_LENGTH} caractères au moins : vérifiez qu’il est complet.`, 'trouble');
      return;
    }
    setBusy(true);
    const result = await claimFamilyResponsible(typedName, typedCode);
    if (result.ok) {
      setBusy(false);
      setCode('');
      setMe({ identity: true, responsibleExists: true, adult: result.adult });
      setJustClaimed(true);
      note.say('C’est enregistré sur le serveur de votre famille.');
      return;
    }
    const text = claimResponsibleErrorText(result);
    if (result.reason === 'taken') {
      // Un autre compte l'est devenu entre-temps : on relit ce que le serveur dit maintenant de celui-ci.
      const next = await fetchFamilyMe();
      setBusy(false);
      if (next?.identity) {
        setCode('');
        setMe(next);
        note.say(text, 'trouble');
        return;
      }
    }
    setBusy(false);
    (result.reason === 'invalid-name' ? nameError : codeError).say(text, 'trouble');
  };

  return (
    <Section
      id="responsable"
      title="Responsable de la famille"
      lead="Le rôle, dans la famille, du compte Précepteur avec lequel vous êtes connecté."
    >
      {me.adult ? (
        <p ref={outcome} tabIndex={-1} className="flex items-start gap-2 text-[0.95rem] text-ink">
          <UserCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-kelp" />
          {/* Un nom de 40 caractères sans espace passe à la ligne au lieu d'élargir la page sur un téléphone. */}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {me.adult.responsible
              ? `Ce compte est le responsable de cette famille, sous le nom ${guillemets(me.adult.name)}.`
              : `Ce compte est relié à cette famille, sous le nom ${guillemets(me.adult.name)}.`}
          </span>
        </p>
      ) : me.responsibleExists ? (
        <p className="text-[0.95rem] text-ink">Ce compte n’est pas encore relié à cette famille. Demandez une invitation à son responsable.</p>
      ) : !me.canClaim ? (
        <p>Seul le compte désigné pour cette famille peut devenir responsable.</p>
      ) : (
        <form onSubmit={claim} className="space-y-3">
          <p className="reading text-[0.9rem] text-ink">
            Votre compte a été désigné pour cette famille. Saisissez votre nom et le code famille pour devenir responsable.
          </p>
          <TextField
            label="Votre nom"
            hint={`Les autres parents vous verront sous ce nom (${NAME_MAX_LENGTH} caractères au plus).`}
            {...NO_PASSWORD_MANAGER}
            autoCapitalize="words"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              nameError.clear();
            }}
            error={nameError.message?.text}
            errorKey={nameError.message?.n}
            className="max-w-sm"
          />
          <TextField
            label="Code famille"
            hint={`Le code qui relie les appareils de la famille, ${SYNC_CODE_MIN_LENGTH} caractères au moins. Il n’est pas enregistré sur l’appareil.`}
            type="password"
            {...NO_PASSWORD_MANAGER}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              codeError.clear();
            }}
            error={codeError.message?.text}
            errorKey={codeError.message?.n}
            className="max-w-sm"
          />
          <BusyButton type="submit" variant="secondary" icon={<UserCheck />} disabled={!name.trim() || !code.trim()} busy={busy}>
            Devenir le responsable de la famille
          </BusyButton>
        </form>
      )}
      <LiveNote message={note.message} />
    </Section>
  );
}
