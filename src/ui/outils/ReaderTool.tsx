'use client';

/**
 * Lecteur — une consigne ou une page de leçon, lue ligne par ligne.
 *
 * Aide l'enfant à rester sur SA ligne (règle de lecture : la ligne en cours en évidence, les autres estompées ou
 * cachées), à entendre le texte (enregistrement public disponible) et à déchiffrer
 * (syllabes, groupes de lettres et lettres muettes, indépendamment). Le texte reste dans le navigateur.
 *
 * Écrit : `lecteur/` ; moteurs : `engines/french/texte.ts`, `syllabes.ts` et `lecture.ts`.
 */

import { useState } from 'react';
import { useToolDraft } from './useToolDraft';
import { ReaderEditor } from './lecteur/ReaderEditor';
import { ReadingView } from './lecteur/ReadingView';
import { isString } from './lecteur/reglages';
import { useReaderSettings } from './lecteur/useReaderSettings';

export function ReaderTool() {
  const [text, setText] = useToolDraft<string>('lecteur/texte', '', isString);
  const [settings, setSettings] = useReaderSettings();
  // Si elle revient avec un texte déjà collé, elle reprend là où elle en était.
  const [view, setView] = useState<'ecrire' | 'lire'>(() => (text.trim() ? 'lire' : 'ecrire'));
  // Elle revient à la saisie depuis la lecture (« Modifier mon texte ») : la zone de texte prend le focus.
  const [fromReading, setFromReading] = useState(false);

  if (view === 'ecrire') {
    return (
      <ReaderEditor
        text={text}
        onChange={(next) => {
          setText(next);
          // Un texte changé : on repart du début.
          setSettings((prev) => (prev.pos === 0 ? prev : { ...prev, pos: 0 }));
        }}
        onRead={() => setView('lire')}
        focusOnOpen={fromReading}
      />
    );
  }

  const edit = () => {
    setFromReading(true);
    setView('ecrire');
  };
  return <ReadingView text={text} settings={settings} setSettings={setSettings} onEdit={edit} />;
}
