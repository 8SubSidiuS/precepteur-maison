'use client';

// Les réglages rapides restent visibles. Une seule famille d’aides supplémentaires peut être ouverte.
import { ChevronDown, ZoomIn, ZoomOut } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button, Eyebrow, Segmented, Toggle } from '@/ui/kit';
import {
  LABELS,
  SIZE_STEPS,
  type ColumnWidth,
  type LineSpacing,
  type ReaderMode,
  type ReaderSettings,
  type VoiceSpeed,
  type VoiceUnit,
  type SyllablePalette,
  type SilentStyle,
  type LetterSpacing,
  type GroupFamily,
} from './reglages';

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Eyebrow>{title}</Eyebrow>
      {children}
    </div>
  );
}

function options<T extends string>(labels: Record<T, string>): Array<{ value: T; label: string }> {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

export function ReaderSettingsPanel({
  settings,
  sizeIndex,
  maxChoices,
  onChange,
  scope = 'lecteur',
  voice = true,
}: {
  settings: ReaderSettings;
  sizeIndex: number;
  maxChoices: number;
  onChange: (patch: Partial<ReaderSettings>) => void;
  scope?: 'lecteur' | 'contenus';
  /** Faux quand le texte n'a pas de voix enregistrée : les réglages de la voix le disent. */
  voice?: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const id = useId();
  const noVoice = voice ? null : (
    <p className="text-[0.85rem] text-ink-soft">Ton texte n’a pas de voix enregistrée. Les réglages de la voix ne servent pas ici.</p>
  );
  const rows: Array<{ id: string; node: ReactNode }> = [
    {
      id: 'taille',
      node: (
        <Row title="Taille du texte">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              icon={<ZoomOut />}
              disabled={sizeIndex <= 0}
              onClick={() => onChange({ taille: sizeIndex - 1 })}
              aria-label="Texte plus petit"
            >
              Plus petit
            </Button>
            <Button
              variant="secondary"
              icon={<ZoomIn />}
              disabled={sizeIndex >= SIZE_STEPS.length - 1}
              onClick={() => onChange({ taille: sizeIndex + 1 })}
              aria-label="Texte plus grand"
            >
              Plus grand
            </Button>
            <span className="text-[0.85rem] text-ink-soft" aria-live="polite">
              Taille {sizeIndex + 1} sur {SIZE_STEPS.length}
            </span>
          </div>
        </Row>
      ),
    },
    {
      id: 'syllabes',
      node: (
        <div className="space-y-3">
          <Toggle
            label="Syllabes en couleur"
            description="Chaque syllabe change de couleur. Certains mots peuvent être mal découpés."
            checked={settings.syllabes}
            onChange={(syllabes) => onChange({ syllabes })}
          />
          {settings.syllabes ? (
            <Segmented<SyllablePalette> label="Couleurs des syllabes" value={settings.palette}
              onChange={(palette) => onChange({ palette })} options={options(LABELS.palette)} />
          ) : null}
        </div>
      ),
    },
    {
      id: 'vitesse',
      node: (
        <Row title="Vitesse de la voix">
          <Segmented<VoiceSpeed>
            label="Vitesse de la voix"
            value={settings.vitesse}
            onChange={(vitesse) => onChange({ vitesse })}
            options={options(LABELS.vitesse)}
          />
          {noVoice}
        </Row>
      ),
    },
    {
      id: 'regle',
      node: (
        <div className="space-y-2">
          <Toggle label="Règle de lecture" description="Fais ressortir la ligne que tu lis."
            checked={settings.regle} onChange={(regle) => onChange({ regle })} />
          {settings.regle ? <Row title="Les autres lignes"><Segmented<ReaderMode>
            label="Les autres lignes"
            value={settings.mode}
            onChange={(mode) => onChange({ mode })}
            options={options(LABELS.mode)}
          /></Row> : null}
        </div>
      ),
    },
    {
      id: 'groupes',
      node: (
        <div className="space-y-3">
          <Toggle label="Groupes de lettres" description="Souligne les lettres qui font un seul son, comme « ch » dans « chat »."
            checked={settings.groupes} onChange={(groupes) => onChange({ groupes })} />
          {settings.groupes ? <Segmented<GroupFamily> label="Groupes à repérer" value={settings.groupesCibles}
            onChange={(groupesCibles) => onChange({ groupesCibles })} options={options(LABELS.groupesCibles)} /> : null}
        </div>
      ),
    },
    {
      id: 'muettes',
      node: (
        <div className="space-y-3">
          <Toggle label="Lettres muettes" description="Marque les lettres que tu n’entends pas, comme le « s » de « chats »."
            checked={settings.muettes} onChange={(muettes) => onChange({ muettes })} />
          {settings.muettes ? <Segmented<SilentStyle> label="Repères des lettres muettes" value={settings.styleMuettes}
            onChange={(styleMuettes) => onChange({ styleMuettes })} options={options(LABELS.styleMuettes)} /> : null}
          {settings.groupes || settings.muettes ? <p className="text-[0.85rem] text-ink-soft">
            Certains mots restent sans repère. Par exemple, le « s » de « les amis » se prononce.
          </p> : null}
        </div>
      ),
    },
    {
      id: 'interligne',
      node: (
        <Row title="Espace entre les lignes">
          <Segmented<LineSpacing>
            label="Espace entre les lignes"
            value={settings.interligne}
            onChange={(interligne) => onChange({ interligne })}
            options={options(LABELS.interligne)}
          />
        </Row>
      ),
    },
    {
      id: 'largeur',
      node: (
        <Row title="Largeur des lignes">
          <Segmented<ColumnWidth>
            label="Largeur des lignes"
            value={settings.largeur}
            onChange={(largeur) => onChange({ largeur })}
            options={options(LABELS.largeur)}
          />
        </Row>
      ),
    },
    {
      id: 'espacement',
      node: (
        <Row title="Espace entre les lettres">
          <Segmented<LetterSpacing> label="Espace entre les lettres" value={settings.espacement}
            onChange={(espacement) => onChange({ espacement })} options={options(LABELS.espacement)} />
        </Row>
      ),
    },
    {
      id: 'suiviVoix',
      node: <Toggle label="Surligner avec la voix" description={scope === 'contenus'
        ? 'La ligne s’éclaire pendant la lecture. Tu peux déplacer la règle sans couper le son.'
        : 'Le mot que tu entends est surligné. Cela ne marche pas avec toutes les voix.'}
        checked={settings.suiviVoix} onChange={(suiviVoix) => onChange({ suiviVoix })} />,
    },
    {
      id: 'unite',
      node: (
        <Row title="La voix lit">
          <Segmented<VoiceUnit>
            label="La voix lit"
            value={settings.unite}
            onChange={(unite) => onChange({ unite })}
            options={options(LABELS.unite)}
          />
        </Row>
      ),
    },
    {
      id: 'enchainer',
      node: (
        <Toggle
          label="Lire la suite automatiquement"
          description="Tu peux arrêter la voix avec « Stop »."
          checked={settings.enchainer}
          onChange={(enchainer) => onChange({ enchainer })}
        />
      ),
    },
  ];

  const quick = rows.slice(0, Math.min(4, maxChoices));
  const groups = [
    { key: 'sons', label: 'Lettres et sons', ids: ['groupes', 'muettes'] },
    { key: 'lignes', label: 'Lignes et espaces', ids: ['regle', 'interligne', 'largeur', 'espacement'] },
    { key: 'voix', label: 'Voix et surlignage', ids: scope === 'contenus' ? ['suiviVoix'] : ['suiviVoix', 'unite', 'enchainer'] },
  ];
  return (
    <section aria-label="Réglages de lecture" className="space-y-4">
      {quick.map(row => <div key={row.id}>{row.node}</div>)}
      <div className="divide-y divide-line border-y border-line">
        {groups.map(group => {
          const open = expanded === group.key;
          const panelId = id + group.key;
          return (
            <div key={group.key}>
              <button type="button" className="tap flex min-h-12 w-full items-center justify-between gap-2 rounded-btn py-2 text-left font-semibold text-ink focus-visible:outline-accent"
                aria-expanded={open} aria-controls={panelId} onClick={() => setExpanded(open ? null : group.key)}>
                {group.label}
                <ChevronDown aria-hidden="true" size={20} className={open ? 'rotate-180' : ''} />
              </button>
              <div id={panelId} hidden={!open}>
                {open && <div className="space-y-4 pb-4">
                  {group.key === 'voix' && noVoice}
                  {rows.filter(row => !quick.includes(row) && group.ids.includes(row.id))
                    .map(row => <div key={row.id}>{row.node}</div>)}
                  {group.key === 'sons' && (
                    <details className="text-[0.85rem] text-ink-soft">
                      <summary className="cursor-pointer rounded-btn py-2 font-medium focus-visible:outline-accent">À propos des repères de lettres</summary>
                      <p className="mt-2">
                        Repères adaptés par Précepteur à partir de{' '}
                        <a href="https://www.lexique.org/" target="_blank" rel="noreferrer" className="underline">Lexique 4.10</a>{' '}
                        (Boris New, Christophe Pallier et collaborateurs), sous licence{' '}
                        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="underline">CC BY-SA 4.0</a>.
                        {' '}Certains mots et certaines lectures restent sans repère. Choisis les aides qui te conviennent.
                      </p>
                    </details>
                  )}
                </div>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
