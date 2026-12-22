import { useEffect, useState } from 'react';
import { Button } from '@/ui/kit';
import type { AgentProfile } from '@/shared/agent/schema';

type Child = { key: string; name: string; createdAtUtc?: string; placeholder?: boolean };
type Permissions = Record<string, string>;
export type FamilySettings = {
  profiles: AgentProfile[];
  children: Child[];
  directLessonChildren?: Permissions;
  directMissionChildren?: Permissions;
  lessonCorrectionChildren?: Permissions;
  missionCorrectionChildren?: Permissions;
  paperCorrectionChildren?: Permissions;
};

// Une inscription recréée avec le même prénom ne reprend pas les accords antérieurs.
export function allowedFor(child: Child, grants?: Permissions): boolean {
  return Boolean(!child.placeholder && child.createdAtUtc && grants?.[child.key] === child.createdAtUtc);
}

const rows = [
  ['directLessonChildren', 'envoi-lecons', 'Leçons de Claude', 'Envoi direct autorisé', 'Relecture avant envoi'],
  ['directMissionChildren', 'envoi-devoirs', 'Devoirs de Claude', 'Envoi direct autorisé', 'Relecture avant envoi'],
  ['lessonCorrectionChildren', 'correction-lecons', 'Codex pour les leçons', 'Autorisé par défaut', 'Sans accord par défaut'],
  ['missionCorrectionChildren', 'correction-devoirs', 'Codex pour les devoirs', 'Autorisé par défaut', 'Sans accord par défaut'],
  ['paperCorrectionChildren', 'correction-papier', 'Photos de réponses', 'Envoi à Codex autorisé', 'Envoi à Codex désactivé'],
] as const;

const targets = new Set<string>(['autorisations', 'profil-partage', ...rows.map(row => row[1])]);

// Les sections apparaissent seulement après la confirmation parent puis la lecture du compte.
function useSettingsAnchor() {
  useEffect(() => {
    const reveal = () => {
      const id = location.hash.slice(1);
      if (!targets.has(id)) return;
      const section = document.getElementById(id);
      if (!section) return;
      if (section instanceof HTMLDetailsElement) section.open = true;
      const heading = section.querySelector<HTMLElement>('summary, h2');
      heading?.focus({ preventScroll: true });
      section.scrollIntoView?.({ block: 'start' });
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);
}

const identity = (child: Child) => child.key + '/' + child.createdAtUtc;

/** Uniquement derrière la confirmation d’accès du parent. Réutilise les réglages déjà chargés. */
export function FamilyChoices({ data, busy, uncertain, refresh }: {
  data: FamilySettings;
  busy: boolean;
  uncertain: boolean;
  refresh: () => void;
}) {
  useSettingsAnchor();
  const children = data.children.filter(child => !child.placeholder);
  const [picked, setPicked] = useState('');
  const child = children.length === 1 ? children[0] : children.find(item => identity(item) === picked);
  const profile = child && data.profiles.find(item => item.child === child.key);
  return <details id="autorisations" className="scroll-mt-4 space-y-3 rounded-xl border border-line bg-kelp-soft p-4">
    <summary className="cursor-pointer py-2 font-semibold">Vérifier mes choix par enfant</summary>
    {children.length === 0 && <p>Ajoutez d’abord un enfant dans la liste de la famille pour choisir ses autorisations.</p>}
    {children.length > 1 && <label className="block font-semibold">Enfant à vérifier
      <select value={child ? identity(child) : ''} onChange={event => setPicked(event.target.value)}
        className="mt-1 block min-h-12 w-full min-w-0 max-w-full rounded-btn border border-line bg-raised px-3 text-base font-normal text-ink">
        <option value="">Choisir dans la famille</option>
        {children.map(item => <option key={item.key} value={identity(item)}>{item.name}</option>)}
      </select>
    </label>}
    {busy ? <p role="status">Vérification en cours…</p> : uncertain ? <p role="status">Les derniers choix ne sont pas confirmés. Relisez les réglages avant de reprendre.</p> :
      child && <div className="space-y-3 [overflow-wrap:anywhere]">
        <p><strong>{child.name}</strong> · {profile ? profile.grade + ' dans le profil destiné à Claude' : 'Classe à préciser dans votre demande à Claude.'}</p>
        <a href="#profil-partage" className="tap inline-flex items-center font-semibold underline underline-offset-4">Vérifier le profil partagé</a>
        <dl className="divide-y divide-line rounded-btn bg-raised px-3">
          {rows.map(([field, id, label, yes, no]) => (
            <div key={id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
              <dt><a href={'#' + id} className="tap inline-flex items-center font-medium underline underline-offset-4">{label}</a></dt>
              <dd className="text-sm">{!child.createdAtUtc || !data[field] ? 'À vérifier' : allowedFor(child, data[field]) ? yes : no}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm">Ces choix s’appliquent aux prochaines fiches. Pour une fiche existante, consultez « Cours et devoirs à relire ». Une interdiction de l’enseignant reste prioritaire.</p>
      </div>}
    <Button size="sm" variant="secondary" aria-disabled={busy} onClick={refresh}>Actualiser mes choix</Button>
  </details>;
}
