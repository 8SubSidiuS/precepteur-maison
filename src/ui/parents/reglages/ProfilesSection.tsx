'use client';

/**
 * Enfants de cet appareil (Tome 6, gestion multi-enfants) : qui est suivi, passer de l’un à l’autre,
 * ajouter un enfant (rencontre vierge), supprimer un profil. Et le profil de démonstration (l’enfant,
 * données d’exemple), activable ici sans jamais toucher aux profils réels.
 */

import { useRouter } from 'next/navigation';
import { PlayCircle, Trash2, UserPlus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { retryStorageWrites } from '@/stores/childStorage';
import { openDemoProfile } from '@/stores/demoProfile';
import { PROFILE_DELETION_REFUSED } from '@/stores/profileCleanup';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import {
  activateProfile,
  createChildProfile,
  forgetSessionChoice,
  deleteProfile,
  isUntouchedProfile,
  useChildProfiles,
  type ChildProfileSummary,
} from '@/stores/profiles';
import { DEMO_PROFILE_ID, useFamilyStore, useIsDemoProfile } from '@/stores/useFamilyStore';
import { Button, Card, Chip } from '@/ui/kit';
import { ProfileAvatar } from '@/ui/shell/ProfileAvatar';
import { de } from '@/ui/text';
import { LiveNote, Section, useLiveMessage } from '../blocks';

function displayName(profile: ChildProfileSummary): string {
  return profile.childName || 'Nouveau profil';
}

const NBSP = '\u00A0';

/**
 * « niveau collège » : les espaces sont insécables, la ligne ne se coupe jamais entre l'âge et « ans » ou autour du point
 * (sur téléphone, elle s'affichait « 11 / ans / · 6e » sur trois lignes). Seul « rencontre à terminer » peut passer à la ligne.
 */
export function profileDetails(profile: Pick<ChildProfileSummary, 'age' | 'gradeLevel' | 'welcomed' | 'childName'>): string {
  if (!profile.welcomed && !profile.childName) return 'Rencontre à faire';
  const parts = [`${profile.age}${NBSP}ans`];
  if (profile.gradeLevel) parts.push(profile.gradeLevel.replace(/ /g, NBSP));
  const line = parts.join(`${NBSP}·${NBSP}`);
  return profile.welcomed ? line : `${line} · rencontre à terminer`;
}

function ProfileRow({ profile, onDeleted }: { profile: ChildProfileSummary; onDeleted: (name: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const vaultOn = useFamilyStore((s) => s.serverBackup);
  const name = displayName(profile);
  // « de Zoé », mais « sans prénom » (et non « de Nouveau profil » : l'en-tête dit « Suivi d'un nouveau profil »).
  const ofName = profile.childName ? de(profile.childName) : 'sans prénom';
  // « Annuler » referme la question : le focus revient à « Supprimer », pas à la page.
  const askDelete = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askDelete);
  const deleteQuestionId = useId();

  return (
    <li className="space-y-3 rounded-card border border-line/70 bg-raised p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <ProfileAvatar name={name} accent={profile.accent} />
        {/* Largeur minimale : les boutons passent à la ligne plutôt que d'écraser le nom et l'âge. */}
        <div className="min-w-[min(10rem,100%)] flex-1">
          {/* Un prénom de 24 lettres d'un seul tenant ne doit pas élargir la page : il se coupe où il faut. */}
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink [overflow-wrap:anywhere]">
            {name}
            {profile.demo ? <Chip tone="wax">Démonstration</Chip> : null}
          </p>
          <p className="text-[0.85rem] text-ink-soft">{profileDetails(profile)}</p>
        </div>
        {/* `min-w-0` : sans lui, le groupe garde la largeur de ses boutons (201 px pour « Suivre ce profil » dans une ligne de 165 px) : un
            pourcentage (`max-w-full`) ne compte pas dans sa largeur minimale. */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {profile.active ? (
            <Chip tone="accent" wrap>
              Suivi en ce moment
            </Chip>
          ) : (
            <>
              {/* Une ligne par enfant : sans l'objet dans le nom, un lecteur d'écran lit « Suivre ce profil » autant de fois
                  qu'il y a d'enfants. Le texte visible reste le début du nom (commande vocale). */}
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Suivre ce profil ${ofName}`}
                onClick={() => {
                  activateProfile(profile.id);
                  // Suivre un profil n'est pas choisir qui travaille : l'espace de l'enfant redemandera « Qui travaille ce soir ? ».
                  forgetSessionChoice();
                }}
              >
                Suivre ce profil
              </Button>
              <Button
                ref={askDelete}
                size="sm"
                variant="ghost"
                icon={<Trash2 />}
                aria-label={`Supprimer le profil ${ofName}`}
                onClick={() => setConfirming(true)}
              >
                Supprimer
              </Button>
            </>
          )}
        </div>
      </div>
      {confirming ? (
        <Card tone="buoy" role="region" aria-label={`Supprimer le profil ${ofName}`} className="space-y-3 p-4">
          <div id={deleteQuestionId} className="space-y-1.5 text-[0.9rem] text-ink">
            <p>
              Supprimer le profil {ofName} de cet appareil, avec sa progression, ses PDF et ses projets ? Cette action est définitive. Les
              autres profils ne sont pas touchés. Vos fichiers téléchargés resteront sur l’ordinateur.
            </p>
            {/* Sans prénom, aucune sauvegarde ne peut être téléchargée ; la démonstration se rouvre à neuf. */}
            {profile.childName && !profile.demo ? (
              <p>Pour en garder une copie, téléchargez d’abord une sauvegarde, dans la section « Sauvegarde ».</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" aria-describedby={deleteQuestionId} onClick={() => setConfirming(false)} autoFocus>
              Annuler
            </Button>
            <Button
              variant="quiet-danger"
              size="sm"
              icon={<Trash2 />}
              onClick={() => {
                try { deleteProfile(profile.id); }
                catch { setDeleteError(PROFILE_DELETION_REFUSED); return; }
                // De la place est libérée : ce qui n'était que dans la mémoire de la page (stockage plein) est réécrit tout de suite.
                retryStorageWrites();
                onDeleted(ofName);
              }}
            >
              Oui, supprimer
            </Button>
          </div>
          {deleteError ? <p role="alert" className="text-sm text-hint">{deleteError}</p> : null}
        </Card>
      ) : null}
    </li>
  );
}

/** Liste des enfants de l’appareil, bascule, ajout et suppression. */
export function ProfilesSection() {
  const router = useRouter();
  const profiles = useChildProfiles();
  const note = useLiveMessage();
  const shared = profiles.length > 1;

  return (
    <Section
      id="enfants"
      title="Enfants de cet appareil"
      lead="Chaque enfant a son propre profil : sa progression, ses passions et ses réglages ne se mélangent jamais. Avec plusieurs profils, l’Espace enfant demande « Qui travaille ce soir ? » à l’ouverture."
    >
      <ul className="space-y-2.5">
        {profiles.map((profile) => (
          <ProfileRow
            key={profile.id}
            profile={profile}
            onDeleted={(ofName) => note.say(`Le profil ${ofName} a été supprimé de cet appareil.`)}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          icon={<UserPlus />}
          onClick={() => {
            // Le profil vierge d'un clic précédent attend déjà sa rencontre (double clic, retour sur les Réglages) : on le reprend
            // au lieu d'en ajouter un deuxième, qui resterait en double dans la liste.
            const current = useFamilyStore.getState().activeProfileId;
            if (!(current && isUntouchedProfile(current))) createChildProfile();
            router.push('/bienvenue');
          }}
        >
          Ajouter un enfant
        </Button>
        <p className="text-[0.85rem] text-ink-soft">
          {shared
            ? '« Suivre ce profil » affiche cet enfant dans l’Espace Parents. « Supprimer » efface pour de bon son profil et tout son travail sur cet appareil. Pour supprimer l’enfant affiché en ce moment, suivez d’abord un autre enfant.'
            : 'Vous indiquerez ensuite son prénom, son âge et sa classe.'}
        </p>
      </div>
      <LiveNote message={note.message} />
    </Section>
  );
}

/** Profil de démonstration : données d’exemple (graine « l’enfant »), dans un profil séparé. */
export function DemoSection() {
  const demoExists = useFamilyStore((s) => s.profiles.some((p) => p.id === DEMO_PROFILE_ID));
  const demoActive = useIsDemoProfile();
  const note = useLiveMessage();

  return (
    <Section
      id="demo"
      title="Profil de démonstration"
      lead="Essayez les outils dans un profil vierge et séparé. Vous pourrez le retirer et le rouvrir à neuf."
    >
      <div className="flex flex-wrap items-center gap-2">
        {demoActive ? (
          <Chip tone="wax" wrap>
            Vous suivez la démonstration
          </Chip>
        ) : (
          <Button
            variant="secondary"
            icon={<PlayCircle />}
            onClick={() => {
              openDemoProfile();
              // Comme « Suivre ce profil » : suivre la démonstration n'est pas choisir qui travaille ce soir.
              forgetSessionChoice();
            }}
          >
            {demoExists ? 'Revenir à la démonstration' : 'Ouvrir la démonstration'}
          </Button>
        )}
        {demoExists ? (
          <Button variant="ghost" icon={<Trash2 />} onClick={() => {
              try { deleteProfile(DEMO_PROFILE_ID); }
              catch { note.say(PROFILE_DELETION_REFUSED, 'trouble'); return; }
              note.clear();
              retryStorageWrites();
            }}>
            Retirer la démonstration
          </Button>
        ) : null}
      </div>
      <LiveNote message={note.message} />
    </Section>
  );
}
