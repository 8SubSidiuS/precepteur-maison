'use client';

/**
 * « Qui travaille ce soir ? » — à l'ouverture, quand plusieurs enfants partagent l'appareil.
 * Un clic (ou la touche 1, 2, 3…) sur son prénom : chacun retrouve sa base, sa progression et ses
 * réglages. Aucun chiffre, aucune comparaison entre enfants. Ajouter un profil se fait côté parents.
 */

import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { activateProfile, useChildProfiles } from '@/stores/profiles';
import { useUiSound } from '@/ui/hooks';
import { Companion, Kbd } from '@/ui/kit';
import { ProfileAvatar } from './ProfileAvatar';

export function WhoIsWorkingTonight() {
  const profiles = useChildProfiles();
  const play = useUiSound();
  // « Changer d'enfant » remplace toute la coque par ce sélecteur : le bouton activé a disparu et le focus tombait sur la page, sans
  // rien d'annoncé. Il va au titre (comme le pavé du code parent), et Tab repart du sélecteur.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      // La rangée du haut d'un clavier AZERTY (« & é " ' ») vaut 1 2 3 4 sans Maj : le repère « 1 » promet cette touche.
      const index = Number(translateAzertyTopRowToDigit(event.key).translatedChar) - 1;
      const target = Number.isInteger(index) ? profiles[index] : undefined;
      if (!target) return;
      event.preventDefault();
      activateProfile(target.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profiles]);

  return (
    <main
      id="contenu"
      className="relative z-[1] mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center justify-center gap-8 px-4 py-10 text-center"
    >
      <Companion mood="curieux" size={110} title="Précepteur" />
      <div className="space-y-2">
        <h1 ref={title} tabIndex={-1} className="text-[2rem] text-ink sm:text-[2.4rem]">
          Qui travaille ce soir ?
        </h1>
        <p className="text-ink-soft">Choisis ton prénom pour retrouver ton travail.</p>
      </div>

      <ul aria-label="Profils de cet appareil" className="grid w-full gap-3 sm:grid-cols-2">
        {profiles.map((profile, index) => {
          const name = profile.childName || 'Nouveau profil';
          const note = !profile.welcomed ? 'Rencontre à terminer' : profile.demo ? 'Démonstration' : null;
          return (
            <li key={profile.id}>
              <button
                type="button"
                // La touche 1, 2… est un raccourci, pas une partie du nom : le lecteur d'écran lisait « Léa 1 ».
                aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
                onClick={() => {
                  play('pick');
                  activateProfile(profile.id);
                }}
                className="tap flex w-full cursor-pointer items-center gap-4 rounded-card border-2 border-line bg-surface px-5 py-4 text-left shadow-soft transition-colors hover:border-accent focus-visible:border-accent"
              >
                <ProfileAvatar name={name} accent={profile.accent} size="lg" />
                <span className="min-w-0 flex-1">
                  {/* Le prénom est ce que l'enfant cherche : il passe à la ligne (jusqu'à 24 lettres, 320 px, texte agrandi) au lieu de se
                      couper en « Marie-Charl… » ; deux prénoms qui commencent pareil ne se distinguaient plus. */}
                  <span className="block font-display text-[1.35rem] text-ink [overflow-wrap:anywhere]">{name}</span>
                  {note ? <span className="block text-[0.88rem] text-ink-soft">{note}</span> : null}
                </span>
                {/* Le repère « touche 1, 2… » n'a de sens qu'avec un clavier : masqué sur écran tactile et étroit. */}
                {index < 9 ? (
                  <Kbd aria-hidden="true" className="hidden sm:pointer-fine:inline-flex">
                    {index + 1}
                  </Kbd>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      <Link
        href="/parents"
        className="inline-flex min-h-11 items-center gap-2 rounded-chip px-3 text-[0.9rem] text-ink-faint hover:bg-ink/5 hover:text-ink"
      >
        <Lock className="size-4" /> Espace Parents
      </Link>
    </main>
  );
}
