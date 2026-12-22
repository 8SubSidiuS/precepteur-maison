'use client';

import Link from 'next/link';
import { ArrowRight, BookOpen, ListChecks, Search, Telescope, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { WorkshopPainting } from '@/ui/outils/WorkshopHeader';
import { TOOL_HREF } from '@/ui/dojo/curriculum';
import { Sheet } from '@/ui/kit';
import { findTools, meaningfulWords } from '@/ui/outils/findTools';
import { searchable } from '@/ui/outils/searchTerms';
import { browseResults, focusSearchOnOpen, useFinderShortcut } from './finderKeys';
import { sectionMark } from './SectionMark';
import { FinderResults } from './FinderResults';
import { StudyLookup } from './StudyLookup';

// Les pages et outils restent indépendants du cartable. Seul « À faire » consulte le plan du profil actif.
const destinations = [
  ['Accueil', '/', 'base soir maison'],
  ['Mon espace', '/moi', 'profil réglages préférences'],
  ['Mes passions', '/moi/passions', 'univers décor thème intérêts'],
  ['Mes exploits', '/moi/exploits', 'progrès réussites semaine jours travaillés'],
  ['Ce que voient tes parents', '/moi/parents', 'confidentialité partage suivi'],
  ['Mes leçons', '/lecons', 'apprendre relire fiche cours etudier'],
  ['Mes devoirs', '/missions', 'exercices missions devoirs cartable travail'],
  ['Mes contrôles', '/lecons#controles-titre', 'réviser révisions préparer date évaluation'],
  ['Ma copie corrigée', '/copie', 'notes comprendre erreurs correction'],
  ['Ma boîte à outils', '/outils', 'instruments matières'],
  ['Permis PC', '/dojo', 'dojo taper clavier souris ordinateur entrainement'],
  ['Mon confort', '/moi/confort', 'agrandir texte lettres lecture couleurs police taille thème soir sons voix écouter lente automatique'],
  ['Mon compagnon', '/moi/compagnon', 'mascotte changer nom apparence'],
  ['Mon carnet de tampons', '/moi/carnet', 'tampons réussites'],
  ['Mon cartable', '/moi/cartable', 'pdf documents fichiers'],
  ['Mes projets', '/moi/projets', 'retrouver créations'],
  ['Loisirs', '/hors-piste', 'hors piste pause jouer explorer activités jeux'],
  ['Le bureau du détective', '/hors-piste/detective', 'enquêtes bluff indices vérifier informations'],
  ['Observatoire cosmique', '/observatoire', 'espace ciel étoiles planètes astronomie lune soleil'],
  ['Studio d’idées', '/hors-piste/studio', 'inventer dessiner construire coder programmer'],
  ['Mon carnet de créations', '/hors-piste/carnet', 'cartes postales carnet'],
  ['Le coffre à pépites', '/hors-piste/coffre', 'idées'],
  ['Atelier Codex', '/hors-piste/studio/coder', 'coder code programmation programme inventer'],
  ['Carnet de curiosités', '/hors-piste/studio/projets', 'projet question idées curiosité'],
  ['Programmer avec des blocs', '/hors-piste/studio/programmer', 'programmation cap quai'],
  ['Trier des colis', '/hors-piste/studio/donnees', 'entraîner petit modèle machine apprentissage'],
  ['Les lumières de micro:bit', '/hors-piste/studio/microbit', 'microbit carte lumieres led'],
  ['Mon idée avec mes mots', '/hors-piste/studio/double-tamis', 'reformuler idée expliquer'],
  ['Mon jeu · L’île de Piko', '/hors-piste/studio/piko', 'jouer créer mon jeu animal virtuel bébé axolotl tamagochi tamagotchi tamagotchis compagnon île élever défis IA intelligence artificielle prompts biais Codex'],
].map(([label, href, hints]) => ({ label, href, text: searchable(label + ' ' + hints) }));

export function ChildLookup({ close, children }: { close: () => void; children?: ReactNode }) {
  const { band } = useAgeUi();
  const grade = usePrecepteurStore(s => s.gradeLevel);
  const age = useProfileStore(s => s.age);
  const [query, setQuery] = useState('');
  const [study, setStudy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const tasksButton = useRef<HTMLButtonElement>(null);
  const single = useRef<HTMLAnchorElement>(null);
  const words = meaningfulWords(searchable(query).split(/\s+/u).filter(Boolean));
  const tools = findTools(words, grade, age).map(tool => ({
    label: tool.title, href: TOOL_HREF[tool.id], tool,
  }));
  const pages = words.length ? destinations.filter(page => words.every(word => page.text.includes(word))) : [];
  const isGeometryAvailable = findTools(['cercle'], grade, age).length > 0;
  const examples = [
    { text: isGeometryAvailable ? 'Tracer un cercle' : 'Lire un texte', art: isGeometryAvailable ? 'geometrie' : 'lecteur' },
    { text: 'Voir la Terre', art: 'globe' },
    { text: 'Réviser', art: null },
  ] as const;
  const matches = [...tools, ...pages.map(({ label, href }) => ({ label, href, tool: null }))];
  const direct = [
    { ...examples[0], href: TOOL_HREF[examples[0].art] },
    { ...examples[1], href: TOOL_HREF.globe },
    { text: 'Revoir une leçon', href: '/lecons', art: null },
    { text: 'Explorer le ciel', href: '/observatoire', art: null },
  ];

  function fill(value: string) {
    setQuery(value);
    field.current?.focus();
  }

  function changeScope(next: boolean, fromTransfer = false) {
    if (study === next) return;
    setStudy(next);
    // Dans le menu Plus, on peut parcourir la liste sans ouvrir le clavier tactile.
    if (fromTransfer) {
      // Ne pas faire surgir le clavier tactile en rejoignant le travail.
      tasksButton.current?.focus();
    } else if (!children && focusSearchOnOpen()) field.current?.focus();
  }

  return <div onKeyDown={browseResults} className="finder-content">
    <div className="sheet-search">
      <div className="finder-switch" role="group" aria-label="Où chercher">
        <button type="button" aria-pressed={!study} onClick={() => changeScope(false)}>Pages et outils</button>
        <button ref={tasksButton} type="button" aria-pressed={study} onClick={() => changeScope(true)}>À faire</button>
      </div>
      <div className="finder-field">
        <Search aria-hidden="true" size={20} />
        <input ref={field} type="search" autoComplete="off" maxLength={96} value={query} autoFocus={!children && focusSearchOnOpen()}
          aria-label={study ? "Chercher dans mon travail" : "Chercher une page ou un outil"}
          placeholder={study ? "Titre, matière…" : "Une page, un outil…"}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (!event.repeat) single.current?.click();
          }} />
        {query && <button className="tap" type="button" aria-label="Effacer la recherche" onClick={() => fill('')}>
          <X aria-hidden="true" size={18} />
        </button>}
      </div>
    </div>
    {study ? <StudyLookup query={query} single={single} close={close} clear={() => fill('')} /> : <>
      {!query.trim() && (children ?? <>
        <p className="finder-count">Accès directs</p>
        <div className="finder-direct">
          {direct.map(({ text, href, art }) =>
            <Link href={href} key={href} prefetch={false} onNavigate={close}>
              {art ? <span className="finder-art"><WorkshopPainting tool={art} thumbnail /></span>
                : <span className="finder-art" data-photo={href} aria-hidden="true" />}
              <span>{text}</span><ArrowRight aria-hidden size={16} />
            </Link>
          )}
        </div>
      </>)}
      {query.trim() && <p className="mb-1 text-sm text-ink-soft" role="status">
        {matches.length === 0 ? 'Aucun résultat dans les pages et les outils.' : matches.length === 1 ? 'Un résultat' : matches.length + ' résultats'}
      </p>}
      {matches.length ? <FinderResults key={query} items={matches} single={single}>
        {({ label, href, tool }, ref) => <li key={href}>
          <Link ref={ref} href={href} aria-label={label} prefetch={false} onNavigate={close}>
            {tool ? <span className="finder-art"><WorkshopPainting tool={tool.id} thumbnail /></span>
              : <span className="finder-symbol" aria-hidden="true">{href === '/observatoire' ? <Telescope aria-hidden /> : sectionMark(href)}</span>}
            <span>{label}{tool && <small>{tool.description[band]}</small>}</span>
            <ArrowRight aria-hidden="true" size={17} />
          </Link>
        </li>}
      </FinderResults> : query.trim() ? <>
        <button type="button" className="finder-transfer tap" data-finder-choice onClick={() => changeScope(true, true)}>
          <ListChecks aria-hidden size={21} />Chercher ces mots dans mes devoirs et leçons<ArrowRight aria-hidden size={17} />
        </button>
        <div className="finder-examples">
          {examples.map(({ text, art }) =>
            <button type="button" className="tap" data-finder-choice key={text} onClick={() => fill(text)}>
              {art ? <span className="finder-art"><WorkshopPainting tool={art} thumbnail /></span>
                : <BookOpen aria-hidden="true" size={20} />}
              {text}
            </button>
          )}
        </div></> : null}
    </>}
  </div>;
}

export function FinderButton() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useFinderShortcut(trigger);
  return <>
    <button ref={trigger} aria-keyshortcuts="Control+k Meta+k" title="Chercher (Ctrl K ou ⌘ K)" type="button" data-caption="Chercher" className="finder-open tap press" aria-haspopup="dialog" aria-expanded={open}
      aria-label="Chercher une page ou un outil" onClick={() => setOpen(true)}>
      <Search aria-hidden="true" size={19} /><span>Chercher</span>
    </button>
    {open && createPortal(<Sheet open onClose={close} title="Que veux-tu faire ?" size="sm" stableHeight>
      <ChildLookup close={close} />
    </Sheet>, document.body)}
  </>;
}
