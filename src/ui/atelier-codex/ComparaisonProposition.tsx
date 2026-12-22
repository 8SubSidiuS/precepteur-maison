import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/ui/kit';
import { comparerCodes } from './comparerCodes';

const EXTRAIT = 5;
const CARACTERE_INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Z}]/gu;
const AUTRE_INVISIBLE = /(?![ \t\u2028\u2029])[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Z}]/u;

function rendreVisibles(ligne: string, espaces: boolean, invisibles: boolean): string {
  if (ligne === '') return '⟦Ligne vide⟧';
  return ligne.replace(CARACTERE_INVISIBLE, caractere => {
    if (caractere === ' ') return espaces ? '·' : caractere;
    if (caractere === '\t') return espaces ? '→' : caractere;
    if (!invisibles && caractere !== '\u2028' && caractere !== '\u2029') return caractere;
    return `⟦U+${caractere.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟧`;
  });
}

function Extrait({ lignes, espaces, invisibles }: { lignes: string[]; espaces: boolean; invisibles: boolean }) {
  if (lignes.every(ligne => ligne === '')) {
    return <p className="text-sm italic text-ink-soft">{lignes.length === 1 ? 'Ligne vide' : `${lignes.length} lignes vides`}</p>;
  }
  return (
    <pre tabIndex={0} className="m-0 max-h-60 overflow-auto whitespace-pre-wrap rounded-card bg-raised p-2 font-mono text-sm text-ink [overflow-wrap:anywhere]">
      <code>{lignes.map(ligne => rendreVisibles(ligne, espaces, invisibles)).join('\n')}</code>
    </pre>
  );
}

function Passage({ titre, ton, debut, lignes, espaces, invisibles }: { titre: string; ton: 'avant' | 'apres'; debut: number; lignes: string[]; espaces: boolean; invisibles: boolean }) {
  if (lignes.length === 0) return null;
  const repere = lignes.length === 1 ? `ligne ${debut}` : `lignes ${debut} à ${debut + lignes.length - 1}`;
  const restantes = lignes.length - EXTRAIT;
  return (
    <div className={`min-w-0 space-y-1 rounded-card border-l-4 p-2.5 ${ton === 'avant' ? 'border-wax bg-wax-soft/30' : 'border-kelp bg-kelp-soft/30'}`}>
      <dt className="flex flex-wrap items-center gap-2 font-medium text-ink">
        <span aria-hidden="true" className="rounded bg-raised px-2 py-0.5 text-xs font-semibold">
          {ton === 'avant' ? '① Avant (−)' : '② Après (+)'}
        </span>
        <span>{titre}, {repere}</span>
      </dt>
      <dd>
        <Extrait lignes={lignes.slice(0, EXTRAIT)} espaces={espaces} invisibles={invisibles} />
        {restantes > 0 && (
          <details>
            <summary className="tap inline-flex min-h-11 cursor-pointer items-center py-1 text-sm font-semibold text-ink">
              {restantes === 1 ? 'Voir la ligne suivante' : `Voir les ${restantes} lignes suivantes`}
            </summary>
            <Extrait lignes={lignes.slice(EXTRAIT)} espaces={espaces} invisibles={invisibles} />
          </details>
        )}
      </dd>
    </div>
  );
}

function Changements({ base, source }: { base: string; source: string }) {
  const comparaison = useMemo(() => comparerCodes(base, source), [base, source]);
  const [index, choisir] = useState(0);
  const [espaces, montrerEspaces] = useState(false);
  const [invisibles, montrerInvisibles] = useState(false);
  if (comparaison.type !== 'changements') {
    const textes = {
      identiques: 'Les deux codes sont identiques.',
      'fins-de-ligne': 'Les lignes affichées sont identiques. Seules des marques invisibles en fin de ligne changent.',
      'trop-grand': 'Il y a beaucoup de lignes modifiées : ouvre le code proposé ou le code envoyé pour tout relire.',
    };
    return <p className="reading text-ink">{textes[comparaison.type]}</p>;
  }
  const { avant, apres } = comparaison.changements[index];
  const total = comparaison.changements.length;
  const ancien = avant.lignes.join('\n');
  const nouveau = apres.lignes.join('\n');
  const lignes = [...avant.lignes, ...apres.lignes];
  const ligneDeBlancs = lignes.some(ligne => /^[ \t]+$/.test(ligne));
  const indiquerInvisibles = lignes.some(ligne => AUTRE_INVISIBLE.test(ligne));
  const indiquerEspaces = ligneDeBlancs || (/[ \t]/.test(ancien + nouveau) &&
    ancien.replace(/[ \t]/g, '') === nouveau.replace(/[ \t]/g, ''));
  return (
    <>
      <p role="status" aria-atomic="true" className="font-semibold text-ink">{total === 1 ? '1 changement' : `Changement ${index + 1} sur ${total}`}</p>
      {total > 1 && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" sound={index === 0 ? null : 'tap'} aria-disabled={index === 0} className="aria-disabled:opacity-50"
            onClick={() => { if (index > 0) choisir(index - 1); }}>Changement précédent</Button>
          <Button size="sm" variant="secondary" sound={index === total - 1 ? null : 'tap'} aria-disabled={index === total - 1} className="aria-disabled:opacity-50"
            onClick={() => { if (index + 1 < total) choisir(index + 1); }}>Changement suivant</Button>
        </div>
      )}
      <dl key={index} className="min-w-0 space-y-2">
        <Passage ton="avant" titre="Retiré du code envoyé" {...avant} espaces={indiquerEspaces && espaces} invisibles={indiquerInvisibles && invisibles} />
        <Passage ton="apres" titre="Ajouté dans la proposition" {...apres} espaces={indiquerEspaces && espaces} invisibles={indiquerInvisibles && invisibles} />
      </dl>
      {(indiquerEspaces || indiquerInvisibles) && (
        <details className="rounded-card border border-line bg-bg px-3 py-1 text-sm">
          <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-medium text-ink-soft">
            Voir les espaces cachés
          </summary>
          <div className="space-y-2 pb-2">
            {indiquerEspaces && (
              <label className="tap flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="size-4 shrink-0" checked={espaces} onChange={event => montrerEspaces(event.target.checked)} />
                <span>Montrer les espaces (·) et les grands blancs (→)</span>
              </label>
            )}
            {indiquerInvisibles && (
              <label className="tap flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="size-4 shrink-0" checked={invisibles} onChange={event => montrerInvisibles(event.target.checked)} />
                <span>Voir les signes cachés</span>
              </label>
            )}
          </div>
        </details>
      )}
      <p className="reading text-sm text-ink-soft">Devine ce que ce changement va produire à l’écran avant de l’essayer.</p>
    </>
  );
}

export function ComparaisonProposition({ base, source, children }: { base: string; source: string; children: ReactNode }) {
  const [ouvert, ouvrir] = useState(false);
  const cle = useMemo(() => JSON.stringify([base, source]), [base, source]);
  return (
    <details className="min-w-0 space-y-2 rounded-card border border-line bg-bg/60 px-3 py-1" onToggle={event => ouvrir(event.currentTarget.open)}>
      <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold text-ink">Comparer avec le code envoyé</summary>
      {ouvert && (
        <section aria-label="Changements proposés" className="min-w-0 space-y-3 border-l-2 border-accent pb-2 pl-3">
          <Changements key={cle} base={base} source={source} />
        </section>
      )}
      {children}
    </details>
  );
}
