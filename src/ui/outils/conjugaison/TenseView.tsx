'use client';

/**
 * Un temps de conjugaison : le tableau (pronom, radical neutre, terminaison en couleur), la règle courte du temps,
 * les remarques utiles, et « Écouter ». Les lignes « il » et « ils » sont mises en avant : c'est ce que le programme
 * de 6e demande le plus.
 */

import { useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import type { ConjugationRow, ConjugationTable, Segment, VerbInfo } from '@/engines/french/conjugaison';
import { TENSES } from '@/engines/french/conjugaison';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button, Chip } from '@/ui/kit';
import { revealOnOpen, revealPanel } from '../reveal';

function SegmentView({ segment }: { segment: Segment }) {
  switch (segment.kind) {
    case 'fin':
      return <span className="verbe-fin font-bold text-cap">{segment.text}</span>;
    case 'aux':
      return <span className="verbe-aux font-semibold text-lilac">{segment.text}</span>;
    case 'plain':
      return <span className="font-normal text-ink-soft">{segment.text}</span>;
    default:
      return <span>{segment.text}</span>;
  }
}

/** « nous finissions » ; à l'impératif, « (tu) mange ». */
function rowName(row: ConjugationRow): string {
  if (row.missing) return `${row.label} : pas de forme`;
  return row.label.startsWith('(') ? `${row.label} ${row.text}` : row.text;
}

function FormObservation({ row }: { row: ConjugationRow }) {
  const [separate, setSeparate] = useState(true);
  const aux = row.segments.find(s => s.kind === 'aux');
  const ending = row.segments.find(s => s.kind === 'fin');
  const pieces = aux
    ? [{ label: 'auxiliaire', text: aux.text }, { label: 'participe passé', text: row.segments.slice(1).map(s => s.text).join('').trimStart() }]
    : row.segments.map(s => ({
        label: s.kind === 'fin' ? 'terminaison' : s.kind === 'rad' && ending ? 'radical' : '',
        text: s.text,
      }));
  const canSeparate = pieces.length > 1;
  return <div className="verbe-observation">
    <div className="verbe-composteur" data-separe={separate && canSeparate} role="status" aria-atomic="true">
      <span className="sr-only">{rowName(row)}. {separate && canSeparate &&
        pieces.filter(p => p.label).map(p => p.label + ' : ' + p.text).join('. ')}</span>
      <span aria-hidden="true" className="verbe-sujet">{row.label}{row.glue ? '' : ' '}</span>
      <span aria-hidden="true" className="verbe-morceaux">{pieces.map((piece, i) => <span key={i}
        className="verbe-morceau" data-role={piece.label}>{i === 1 && aux ? ' ' : ''}{piece.text}</span>)}</span>
    </div>
    {canSeparate ? <button className="tap verbe-assembler" type="button" onClick={() => setSeparate(v => !v)}>
      {separate ? 'Rassembler les morceaux' : 'Détacher les morceaux'}
    </button> : <p className="text-sm text-ink-soft">Ici, retiens le mot entier.</p>}
  </div>;
}

function Row({ row, big, reading, selected, onSelect }: {
  row: ConjugationRow; big: boolean; reading: boolean; selected: boolean; onSelect: () => void;
}) {
  // Sur grand écran : un vrai tableau (les formes alignées). Sur petit écran : chaque ligne se lit comme une phrase,
  // le pronom suivi de la forme, qui passe à la ligne si elle ne tient pas.
  const cells = row.emphasis ? 'bg-accent-soft' : 'bg-bg-deep/30';
  const rowBg = row.emphasis ? 'max-sm:bg-accent-soft' : 'max-sm:bg-bg-deep/30';
  return (
    <tr
      role="row"
      data-ligne-lue={reading || undefined}
      data-emphasis={row.emphasis ? 'oui' : undefined}
      aria-label={rowName(row)}
      className={cn('max-sm:mb-1 max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:rounded-btn max-sm:px-3 max-sm:py-2', rowBg)}
    >
      <th
        scope="row"
        role="rowheader"
        className={cn(
          'rounded-l-btn py-2 pl-3 text-right align-baseline font-normal text-ink-soft',
          'max-sm:rounded-none max-sm:bg-transparent max-sm:p-0 max-sm:text-left',
          row.glue ? 'pr-0' : 'pr-2.5 max-sm:pr-2',
          row.emphasis && 'font-semibold text-ink',
          cells
        )}
      >
        {row.label}
      </th>
      <td
        role="cell"
        className={cn(
          'rounded-r-btn py-2 pl-0 pr-3 align-baseline font-semibold text-ink',
          'max-sm:rounded-none max-sm:bg-transparent max-sm:p-0',
          cells,
          selected && 'max-sm:contents',
          big && 'text-[1.1em]'
        )}
      >
        {row.missing ? (
          <span className="font-normal text-ink-faint" aria-label="pas de forme">
            —
          </span>
        ) : (
          <button type="button" className="verbe-choix" aria-label={`Observer la forme ${rowName(row)}`}
            aria-expanded={selected} onClick={event => {
              const line = event.currentTarget.closest('tr');
              onSelect();
              if (line && !selected) requestAnimationFrame(() => revealPanel(line));
            }}>
            {row.segments.map((segment, i) => <SegmentView key={i} segment={segment} />)}
          </button>
        )}
        {selected && !row.missing && <FormObservation key={row.text} row={row} />}
      </td>
    </tr>
  );
}

export function TenseView({
  verb,
  table,
  heading,
  speaking,
  readPerson,
  speechSupported,
  onListen,
  onStop,
  showVerbInfo,
}: {
  verb: VerbInfo;
  table: ConjugationTable;
  /** Titre au-dessus du tableau (quand plusieurs temps sont affichés). */
  heading?: string;
  speaking: boolean;
  readPerson: ConjugationRow['person'] | null;
  speechSupported: boolean;
  onListen: () => void;
  onStop: () => void;
  showVerbInfo: boolean;
}) {
  const [person, setPerson] = useState<ConjugationRow['person'] | null>(null);
  const { band } = useAgeUi();
  const young = band === 'explorateur';
  const label = TENSES[table.tense].label;

  if (table.unavailable) {
    return (
      <section aria-label={`${verb.display}, ${label}`} className="space-y-3">
        {heading ? <h3 className="text-[1.2rem] text-ink">{heading}</h3> : null}
        <p className="rounded-btn bg-hint-soft px-4 py-3 text-ink">{table.unavailable}</p>
      </section>
    );
  }

  return (
    <section aria-label={`${verb.display}, ${label}`} className="space-y-4">
      {heading ? <h3 className="text-[1.2rem] text-ink">{heading}</h3> : null}

      <div className={cn('rounded-card border border-line/70 bg-raised p-2 sm:p-3', young ? 'text-[1.35rem] sm:text-[1.5rem]' : 'text-[1.1rem] sm:text-[1.2rem]')}>
        <p className="mb-1 px-2 text-sm text-ink-soft">Touche un mot en gras pour voir ses morceaux.</p>
        <table role="table" className="verbe-table w-full border-separate border-spacing-y-1 max-sm:block">
          <caption className="sr-only">
            {verb.display}, {label}
          </caption>
          <tbody role="rowgroup" className="max-sm:block">
            {table.rows.map((row) => (
              <Row key={row.person} row={row} big={young} reading={row.person === readPerson}
                selected={row.person === person} onSelect={() => {
                  onStop();
                  setPerson(current => current === row.person ? null : row.person);
                }} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="verbe-explications">
        {speechSupported && (
          speaking ? (
            <Button variant="soft" icon={<Square />} onClick={onStop}>Stop</Button>
          ) : (
            <Button variant="secondary" icon={<Volume2 />} onClick={onListen}
              aria-label={heading ? `Écouter : ${label}` : 'Écouter'}>Écouter</Button>
          )
        )}
        <details key={table.tense} className="child-options">
          <summary onClick={revealOnOpen}>La règle et les astuces</summary>
          <div className="space-y-3 pb-2">
            {table.rule && <p className="rounded-btn bg-cap-soft px-3 py-2 text-ink" data-regle>{table.rule}</p>}
            {table.notes.map(note => <p key={note} className="text-ink">{note}</p>)}
            {!young && showVerbInfo && (
              <div className="flex flex-wrap gap-2">
                <Chip tone="sea">{verb.groupLabel}</Chip>
                <Chip tone="plain">auxiliaire {verb.aux === 'etre' ? 'être' : 'avoir'}</Chip>
                <Chip tone="plain" className="whitespace-normal py-1.5 leading-tight">
                  participe passé : {verb.participle}
                </Chip>
              </div>
            )}
            {!speechSupported && <p className="text-sm text-ink-soft">Ce tableau n’a pas de voix enregistrée.</p>}
          </div>
        </details>
      </div>
    </section>
  );
}
