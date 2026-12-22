'use client';

import { useEffect, useState } from 'react';
import { Disclosure, Section } from '../blocks';

/**
 * Les mots du Précepteur, en une phrase chacun. L'Espace Parents et l'espace de l'enfant emploient ces mots sans les
 * expliquer (une « mission », la « soute », le « Défi Flash ») : un parent qui arrive ici doit pouvoir les retrouver.
 * Chaque définition dit ce que l'application fait vraiment, avec l'endroit où le voir ou le régler quand il existe.
 */
export const GLOSSARY: ReadonlyArray<{ term: string; meaning: string }> = [
  {
    term: 'Étape',
    meaning: 'Une petite partie d’un devoir. Votre enfant voit une étape à la fois, au lieu de tout l’énoncé d’un coup.',
  },
  {
    term: 'Mes devoirs',
    meaning:
      'La page où votre enfant trouve sa liste de devoirs. Elle réunit ceux que vous préparez (page « Devoirs à préparer ») et ceux qu’il ajoute lui-même.',
  },
  {
    term: 'Mes aides',
    meaning:
      'Les boutons que votre enfant touche s’il bloque pendant un devoir : texte plus court, autre explication, début de réponse…',
  },
  {
    term: 'Défi Flash',
    meaning:
      'Des questions rapides pour vérifier ce que votre enfant a retenu, sans regarder la leçon. À la fin d’un devoir : une question, 15 secondes. La veille d’un contrôle : 5 minutes.',
  },
  {
    term: 'Question éclair',
    meaning:
      'Une question de 20 secondes sur une leçon ou un devoir d’il y a quelques jours, pour vérifier que c’est resté en mémoire. Le Défi Flash, lui, porte sur le travail du moment.',
  },
  {
    term: 'Permis PC',
    meaning:
      'Des mini-jeux en cinq niveaux pour apprendre à se servir de l’ordinateur : souris, clavier, raccourcis, calcul et géométrie. Rien n’est obligatoire.',
  },
  {
    term: 'Loisirs',
    meaning:
      'La partie où votre enfant choisit, invente et joue au détective. Il apprend aussi à vérifier ce que dit une intelligence artificielle.',
  },
  {
    term: 'Soirée mise de côté',
    meaning:
      'Une soirée qui ne compte pas dans le Journal et ne change aucun réglage (fièvre, gros chagrin…). Vous la choisissez dans le Laboratoire, « Soirs difficiles ». Votre enfant peut le faire aussi. Le Journal permet de la compter de nouveau.',
  },
  {
    term: 'Code parent',
    meaning:
      'Le code à 4 chiffres qui ouvre l’Espace Parents, sur cet appareil seulement. Notez-le : s’il est oublié, il faut effacer tout ce qui est sur cet appareil.',
  },
  {
    term: 'Sauvegarde',
    meaning: 'Un fichier à télécharger dans Réglages pour chaque enfant. Il sert à retrouver son travail sur un autre ordinateur. Les créations du Studio sont à exporter séparément dans Mes projets.',
  },
  {
    term: 'Copie de sécurité',
    meaning:
      'Quand vous restaurez une sauvegarde, Précepteur garde l’état d’avant sur l’appareil. Vous pouvez ainsi revenir en arrière.',
  },
];

/**
 * « Les mots du Précepteur » : le lexique du bas de la Vue d’ensemble. Replié : c’est une référence qu’on vient chercher, pas une
 * lecture du soir ; ouvert, il ajoutait un écran et demi au téléphone sous tout le reste. Ouvert d’office quand une adresse vise `#mots`.
 */
export function GlossarySection() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openOnHash = () => {
      if (window.location.hash === '#mots') setOpen(true);
    };
    openOnHash();
    window.addEventListener('hashchange', openOnHash);
    return () => window.removeEventListener('hashchange', openOnHash);
  }, []);
  return (
    <Section
      id="mots"
      title="Les mots de Précepteur"
      lead="Les mots que vous croisez dans l’Espace Parents et sur l’écran de votre enfant, expliqués simplement."
    >
      <Disclosure key={open ? 'ouvert' : 'replié'} defaultOpen={open} summary={`Voir les ${GLOSSARY.length} mots expliqués`}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
          {GLOSSARY.map((entry) => (
            <div key={entry.term} className="min-w-0 space-y-0.5">
              <dt className="text-[0.92rem] font-semibold text-ink">{entry.term}</dt>
              <dd className="text-[0.85rem] leading-relaxed text-ink-soft">{entry.meaning}</dd>
            </div>
          ))}
        </dl>
      </Disclosure>
    </Section>
  );
}
