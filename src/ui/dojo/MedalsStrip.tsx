'use client';

import Link from 'next/link';
import { useAgeUi } from '@/ui/age';
import { Meter } from '@/ui/kit';
import { TOOL_HREF, TOTAL_SKILLS, type DojoProgress } from './curriculum';
import { SkillMedal } from './medals';
import { TracksAttempt } from './TracksAttempt';

/** Les 17 badges d'un coup d'œil, rangés par niveau, avec le compteur « 6 / 17 ». */
export function MedalsStrip({ progress }: { progress: DojoProgress }) {
  const { band } = useAgeUi();
  const size = band === 'explorateur' ? 52 : 42;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="badges-titre" className="text-[1.15rem] text-ink">
          Tes {TOTAL_SKILLS} défis
        </h2>
        <p className="font-display text-[1.3rem] text-ink">
          {progress.done} / {TOTAL_SKILLS}
          <span className="sr-only"> {progress.done > 1 ? 'défis réussis' : 'défi réussi'}</span>
        </p>
      </div>
      <Meter value={progress.done} max={TOTAL_SKILLS} tone="kelp" label="Défis réussis" />
      <ul className="flex flex-wrap gap-x-6 gap-y-4" aria-labelledby="badges-titre">
        {progress.levels.map((level) => (
          <li key={level.level} className="space-y-1.5">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Niveau {level.level}</p>
            {/* Une rangée de 4 médailles (niveaux 1 et 2) demande 247 px à 6-8 ans : à 320 px et texte à 125 %, la carte n'en laisse que 202. */}
            <ul className="flex flex-wrap gap-2">
              {level.skills.map((skill) => {
                const medal = <SkillMedal skillId={skill.skillId} level={skill.level} done={skill.done} size={size} />;
                const label = `${skill.text.title}${skill.done ? ' : réussi' : ' : à faire'}`;
                // Une compétence d'outil acquise avant l'ouverture de son niveau reste un lien (l'outil est ouvert) et se dit « réussi » :
                // la bande ne l'annonce jamais « pas encore ouvert » (B-04, K10).
                const reachable = skill.playable || (skill.done && Boolean(skill.text.tool));
                return (
                  <li key={skill.skillId} title={label}>
                    {reachable ? (
                      <TracksAttempt skillId={skill.skillId}>
                        <Link
                          href={skill.text.tool ? TOOL_HREF[skill.text.tool] : `/dojo/${skill.skillId}`}
                          aria-label={label}
                          className="block rounded-full transition-transform hover:scale-110"
                        >
                          {medal}
                        </Link>
                      </TracksAttempt>
                    ) : (
                      <span role="img" aria-label={skill.done ? label : `${skill.text.title} : pas encore ouvert`} className={skill.done ? 'block' : 'block opacity-70'}>
                        {medal}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
