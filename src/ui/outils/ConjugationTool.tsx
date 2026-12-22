'use client';

/**
 * Conjugaison — l'enfant écrit un verbe à l'infinitif, choisit un temps, et voit sa conjugaison : le radical en
 * couleur neutre, la terminaison en couleur, la règle courte du temps. Un temps à la fois (ou tous, en option),
 * « Écouter », « Copier pour mon cahier », et un mode « je m'entraîne » sans score.
 *
 * Le moteur (`engines/french/conjugaison/`) est pur et testé : il connaît les verbes des tables et dit
 * « Je ne connais pas encore ce verbe » plutôt que d'inventer une forme.
 */

import { Dumbbell, Pencil, Sliders, Table2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  conjugate,
  conjugateAll,
  resolveVerb,
  suggestVerbs,
  tableAsText,
  TENSES,
  verbsFromForm,
  type ConjugationTable,
  type TenseId,
} from '@/engines/french/conjugaison';
import { WorkshopPainting } from './WorkshopHeader';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, Segmented, Toggle } from '@/ui/kit';
import { INITIAL_STATE, isConjugationState, tensesFor } from './conjugaison/etat';
import { Practice } from './conjugaison/Practice';
import { TenseView } from './conjugaison/TenseView';
import { VerbPicker } from './conjugaison/VerbPicker';
import { CopyResultButton, FREE_TEXT } from './shared';
import { revealOnOpen, revealPanel } from './reveal';
import { useToolDraft } from './useToolDraft';
import { hasLocalVoice } from '@/ui/lib/voicePlayer';
import { useSynthese } from './voix/useSynthese';

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function ConjugationTool() {
  const { band, maxChoices } = useAgeUi();
  const young = band === 'explorateur';
  const [state, setState] = useToolDraft('conjugaison/verbe', INITIAL_STATE, isConjugationState);
  const { speak, stop, speaking, supported } = useSynthese();
  const [speakingTense, setSpeakingTense] = useState<TenseId | null>(null);
  const [readPerson, setReadPerson] = useState<ConjugationTable['rows'][number]['person'] | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** Revenir au titre après un changement explicite de vue ou de verbe. */
  const focusTitle = useRef(false);

  // Une saisie incomplète ne doit jamais laisser le tableau du verbe précédent à l'écran.
  const current = state.affiche.trim() === state.verbe.trim() ? state.affiche.trim() : '';
  const result = useMemo(() => current ? resolveVerb(current) : null, [current]);
  const verb = result?.ok ? result.verb : null;

  // « mangeais », « je suis » : le mot de son texte, pas un infinitif. On lui propose le verbe d'où il vient.
  const origins = useMemo(
    () => (current && result && !result.ok && !result.candidates ? verbsFromForm(current, maxChoices) : []),
    [current, result, maxChoices]
  );

  const tenses = tensesFor(band, state.conditionnel && !young);
  const tense: TenseId = tenses.includes(state.temps) ? state.temps : 'present';
  const practicing = Boolean(verb && state.entrainement);
  const showAll = state.tous && !young && !state.entrainement;

  const suggestions = useMemo(() => {
    const typed = state.verbe.trim();
    const list = suggestVerbs(typed, maxChoices);
    // Rien à proposer quand le verbe est déjà écrit en entier.
    return verb && typed.toLocaleLowerCase('fr') === verb.infinitive ? [] : list;
  }, [state.verbe, maxChoices, verb]);

  const type = (value: string) => {
    stopListening();
    setEditing(true);
    const attempt = resolveVerb(value);
    setState((prev) => ({ ...prev, verbe: value, affiche: attempt.ok && attempt.verb.verified ? value : '' }));
  };
  const pick = (value: string) => {
    stopListening();
    focusTitle.current = resolveVerb(value).ok;
    setEditing(false);
    setMoreOpen(false);
    setState((prev) => ({ ...prev, verbe: value, affiche: value }));
  };
  function editVerb() {
    stopListening();
    setEditing(true);
    requestAnimationFrame(() => {
      const field = search.current;
      if (!field) return;
      revealPanel(field, field);
      field.select();
    });
  }

  // La saisie au clavier garde la main. Seul un choix explicite amène au résultat.
  // Sans liste de dépendances : le drapeau est baissé au rendu qui suit le choix, que le verbe ait changé ou non (le même verbe
  // choisi deux fois), pour qu'il ne reste pas levé et ne vole pas le focus pendant qu'elle écrit plus tard.
  useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    if (verb && title.current) {
      const section = title.current.closest('section');
      if (section) revealPanel(section);
      title.current.focus({ preventScroll: true });
    }
  });

  const listen = (table: ConjugationTable) => {
    let text = '';
    const rows = table.rows.filter(row => !row.missing).map(row => {
      if (text) text += ', ';
      const start = text.length;
      text += row.spoken;
      return { person: row.person, start, end: text.length };
    });
    setSpeakingTense(table.tense);
    setReadPerson(null);
    speak(text, {
      lang: 'fr', rate: .85,
      onWord: i => setReadPerson(rows.find(row => i >= row.start && i < row.end)?.person ?? null),
      onEnd: () => { setSpeakingTense(null); setReadPerson(null); },
    });
  };
  const stopListening = () => {
    if (speakingTense) stop();
    setSpeakingTense(null);
    setReadPerson(null);
  };
  const tables = useMemo(
    () => (verb ? (showAll ? conjugateAll(verb, state.conditionnel) : [conjugate(verb, tense)]) : []),
    [verb, showAll, state.conditionnel, tense]
  );
  const copyText = verb ? tables.map((table) => tableAsText(verb, table)).join('\n\n') : '';

  const options = useRef<HTMLDivElement>(null);
  const tenseOptions = useRef<HTMLDetailsElement>(null);
  const showPicker = !practicing && (!verb || editing);
  function chooseTense(next: TenseId) {
    stopListening();
    if (practicing && tenseOptions.current) tenseOptions.current.open = false;
    focusTitle.current = practicing;
    setEditing(false);
    setState(prev => ({ ...prev, temps: next }));
  }

  function togglePractice() {
    stopListening();
    setEditing(false);
    setMoreOpen(false);
    focusTitle.current = true;
    setState(prev => ({ ...prev, entrainement: !practicing }));
  }

  return (
    // Le champ des plus jeunes porte déjà une consigne avec son bouton d’écoute.
    <div className={cn('space-y-4', FREE_TEXT)} data-tool-practice={young || !showPicker ? '' : undefined}>
      {showPicker && (
        <div className="atelier-depart">
          <VerbPicker
            inputRef={search}
            value={state.verbe}
            onChange={type}
            onSubmit={() => pick(state.verbe.trim())}
            suggestions={origins.length ? origins : suggestions}
            suggestionsTitle={origins.length ? `« ${current} » vient du verbe :` : state.verbe.trim() ? 'Tu veux écrire :' : 'Pour commencer :'}
            onPick={pick}
          />
          <WorkshopPainting tool="conjugaison" thumbnail />
        </div>
      )}
      {result && !result.ok && result.message && !origins.length ? <Hint>{result.message}</Hint> : null}

      {verb && (
        <section aria-label={`Conjugaison de ${verb.display}`} className="verbe-fiche">
          <header className="verbe-entete">
            <h2 ref={title} tabIndex={-1} className={cn('outline-none text-ink', practicing ? 'verbe-consigne' : 'text-[1.65rem]')}>
              {practicing ? <>Conjugue le verbe <strong>{verb.display}</strong> {TENSES[tense].intro.toLowerCase()}.</> : verb.display}
            </h2>
            {!practicing && !showPicker && (
              <Button variant="ghost" size="sm" icon={<Pencil />} onClick={editVerb}>Changer de verbe</Button>
            )}
            {!practicing && (
              <div className="verbe-commandes">
                {showAll ? (
                  <Button variant="soft" onClick={() => {
                    stopListening();
                    focusTitle.current = true;
                    setState(prev => ({ ...prev, tous: false }));
                  }}>Un seul temps</Button>
                ) : (
                  <select className="tap rounded-btn border-2 border-line bg-raised px-3 font-semibold text-ink"
                    aria-label="Choisis un temps" value={tense}
                    onChange={event => chooseTense(event.target.value as TenseId)}>
                    {tenses.map(id => <option key={id} value={id}>{capitalized(TENSES[id].label)}</option>)}
                  </select>
                )}
                <Button variant="secondary" size="sm" icon={<Dumbbell />} onClick={togglePractice}>Je m’entraîne</Button>
              </div>
            )}
          </header>

          {!verb.verified ? (
            <Hint tone="info">
              Ce verbe n’est pas dans ma liste : je l’ai conjugué comme un verbe du 1er groupe (-er). Vérifie dans ton cahier.
            </Hint>
          ) : null}

          {practicing ? (
            <>
              <Practice key={`${verb.display}|${tense}`} verb={verb} tense={tense} />
              <div className="verbe-navigation">
                <Button size="sm" variant="ghost" icon={<Table2 />} onClick={togglePractice}>Revoir le tableau</Button>
                <details className="child-options" ref={tenseOptions}>
                  <summary onClick={revealOnOpen}>Changer de temps</summary>
                  <Segmented<TenseId> label="Choisis un temps" value={tense} onChange={chooseTense}
                    options={tenses.map(id => ({ value: id, label: capitalized(TENSES[id].label) }))} />
                </details>
              </div>
            </>
          ) : (
            <div className="space-y-8">
              {tables.map((table) => (
                <TenseView
                  key={showAll ? verb.display + table.tense : verb.display}
                  verb={verb}
                  table={{
                    ...table,
                    notes: verb.verified ? table.notes : table.notes.filter((n) => !n.includes('pas dans ma liste')),
                  }}
                  heading={showAll ? capitalized(TENSES[table.tense].label) : undefined}
                  speaking={speaking && speakingTense === table.tense}
                  readPerson={speaking && speakingTense === table.tense ? readPerson : null}
                  speechSupported={supported && hasLocalVoice(table.rows.filter(row => !row.missing).map(row => row.spoken).join(', '), 'fr')}
                  onListen={() => listen(table)}
                  onStop={stopListening}
                  showVerbInfo={table === tables[0]}
                />
              ))}
            </div>
          )}

          {!practicing && (
            <div className="flex flex-wrap items-center gap-3">
              <CopyResultButton text={copyText} label="Copier pour mon cahier" showText={false} />
              {!young && (
                <Button variant="ghost" icon={<Sliders />} aria-expanded={moreOpen} onClick={() => {
                  setMoreOpen(!moreOpen);
                  if (!moreOpen) requestAnimationFrame(() => { if (options.current) revealPanel(options.current); });
                }}>
                  Plus d’options
                </Button>
              )}
            </div>
          )}

          {moreOpen && !young && !state.entrainement ? (
            <div ref={options} className="space-y-4 rounded-card border border-line bg-bg-deep/40 p-4">
              <Toggle
                label="Voir tous les temps d’un coup"
                description="Tous les tableaux les uns sous les autres, au lieu d’un seul temps."
                checked={state.tous}
                onChange={(tous) => {
                  stopListening();
                  setMoreOpen(false);
                  focusTitle.current = true;
                  setState((prev) => ({ ...prev, tous }));
                }}
              />
              <Toggle
                label="Ajouter le conditionnel"
                description="Par exemple : « Si j’avais le temps, je viendrais. »"
                checked={state.conditionnel}
                onChange={(conditionnel) => {
                  stopListening();
                  setState((prev) => ({ ...prev, conditionnel }));
                }}
              />
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
