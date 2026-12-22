'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { findAnalogicalEpisodicBridge } from '@/engines/data-intelligence/knowledge-graph';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { FLASH_EVIDENCE_LABELS } from '@/stores/learningEvidence';
import { Button, Card, Chip, Meter } from '@/ui/kit';
import { focusFirstField } from '@/ui/lib/focusSafety';
import { Callout, Disclosure, EmptyState, LiveNote, Section, Subhead, UnreadableNote, useLiveMessage } from '../blocks';
import { SelectField, TextField } from '../fields';
import { formatDays, plainText } from '../format';
import { EDGE_LABELS } from '../labels';
import { isReadableEdge, isReadableNode, readable } from '../lisible';
import { de, que, withFirstOrdinal } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

function frDate(iso?: string): string {
  if (!iso) return '';
  // Un jour `AAAA-MM-JJ` se lit à midi, heure locale (à minuit UTC il tomberait la veille dans un fuseau à l'ouest).
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso);
  return Number.isNaN(date.getTime()) ? '' : withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), date);
}

/**
 * Une « notion » née d'une copie corrigée ajoutée à la main (`« SVT — Contrôle n°2 »`) : le Précepteur la crée avec une maîtrise sur
 * écran de 90 % et une mémoire de 10 jours qui ne sont que des valeurs par défaut. Seule la part papier (les points reportés) est
 * connue : l'écran et le délai de rappel ne sont jamais montrés comme des mesures.
 */
function isFromCopy(canonicalKey: string): boolean {
  return canonicalKey.endsWith('_6e_exam');
}

/**
 * Mémoire des victoires : chaque déclic de l’enfant est gardé comme un souvenir, que le Précepteur
 * retrouve plus tard pour aider sur une notion voisine. Les parents peuvent en ajouter.
 */
export function VictoryMemorySection() {
  const childName = useChildLabel();
  const demo = useIsDemoProfile();
  const storedNodes = usePrecepteurStore((s) => s.knowledgeGraphNodes);
  const storedEdges = usePrecepteurStore((s) => s.knowledgeGraphEdges);
  const { shown: nodes, skipped: skippedNodes } = useMemo(() => readable(storedNodes, isReadableNode), [storedNodes]);
  const { shown: edges, skipped: skippedEdges } = useMemo(() => readable(storedEdges, isReadableEdge), [storedEdges]);
  const record = usePrecepteurStore((s) => s.recordNewEpisodicBreakthroughNode);
  const flashEvidence = usePrecepteurStore((s) => s.flashEvidenceMap);
  const missions = usePrecepteurStore((s) => s.ferryHoldMissions);
  const observations = useMemo(
    () => Object.entries(flashEvidence)
      .map(([id, evidence], index) => ({ id, evidence, index }))
      .sort((a, b) => (Date.parse(b.evidence.observedAt ?? '') || 0) - (Date.parse(a.evidence.observedAt ?? '') || 0) || b.index - a.index)
      .slice(0, 10),
    [flashEvidence]
  );

  const concepts = useMemo(() => nodes.filter((n) => n.nodeType === 'CONCEPT'), [nodes]);
  const episodes = useMemo(
    () =>
      nodes
        .filter((n) => n.nodeType === 'EPISODIC_MEMORY')
        .sort((a, b) => (b.properties.episodeDateIso ?? '').localeCompare(a.properties.episodeDateIso ?? '')),
    [nodes]
  );

  const [conceptKey, setConceptKey] = useState('');
  const activeKey = conceptKey || concepts[0]?.canonicalKey || '';
  // Uniquement les souvenirs de cet enfant (aucun repli sur un graphe d'exemple).
  const bridge = useMemo(() => findAnalogicalEpisodicBridge(activeKey, nodes), [activeKey, nodes]);
  const activeLabel = plainText(concepts.find((c) => c.canonicalKey === activeKey)?.labelFr ?? '', childName);

  const [label, setLabel] = useState('');
  const [quote, setQuote] = useState('');
  const saved = useLiveMessage();
  const canSave = label.trim().length > 0 && quote.trim().length > 0 && activeKey !== '';
  // Pourquoi « Ajouter ce souvenir » est inactif : un bouton grisé sans un mot laisse le parent chercher ce qui manque.
  const whyCannotSave =
    activeKey === ''
      ? 'Aucune notion n’est encore enregistrée. Il en faut une pour y relier le souvenir.'
      : !label.trim() && !quote.trim()
        ? 'Remplissez les deux champs pour ajouter un souvenir.'
        : !label.trim()
          ? 'Il manque « Ce qui s’est passé ».'
          : !quote.trim()
            ? `Il manque ce ${que(childName)} a dit au moment du déclic.`
            : null;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;
    // Même notion, même citation (sans tenir compte de la casse) : le souvenir précédent est remplacé, pas ajouté (le compteur ne bouge pas).
    const quoteKey = quote.trim().toLowerCase();
    // (Seul un souvenir noté par un parent est remplacé : un souvenir de l'enfant n'est jamais effacé par le vôtre.)
    const replaces = storedNodes.some(
      (n) =>
        n.nodeType === 'EPISODIC_MEMORY' &&
        n.properties?.addedBy === 'parent' &&
        n.properties?.linkedConceptKey === activeKey &&
        (n.properties?.childBreakthroughQuoteFr ?? '').trim().toLowerCase() === quoteKey
    );
    // Le souvenir porte son auteur : l'enfant le voit « noté par » vous, jamais comme ses propres mots, et il ne lui donne ni tampon ni exploit.
    record({ labelFr: label.trim(), linkedConceptKey: activeKey, childBreakthroughQuoteFr: quote.trim(), addedBy: 'parent' });
    saved.say(
      replaces
        ? `Souvenir mis à jour : il remplace celui qui portait la même phrase sur « ${activeLabel} ».`
        : `Souvenir ajouté et relié à « ${activeLabel} ».`
    );
    setLabel('');
    setQuote('');
    // Le formulaire s'est vidé : « Ajouter ce souvenir » devient inactif, le focus va au premier champ.
    focusFirstField(event.currentTarget);
  };

  // La note sur les pourcentages ne vaut que s'il y en a, et « anciennes estimations » est faux pour une copie qu'on vient d'ajouter.
  const estimated = concepts.some(
    ({ canonicalKey, properties }) =>
      !isFromCopy(canonicalKey) && (properties.masteryScreenP4Pct !== undefined || properties.masteryPaperVerifiedPct !== undefined)
  );
  const fromCopies = concepts.some(({ canonicalKey, properties }) => isFromCopy(canonicalKey) && properties.masteryPaperVerifiedPct !== undefined);

  const nodeLabel = (id: string) => plainText(nodes.find((n) => n.nodeId === id)?.labelFr ?? '', childName);

  return (
    <Section
      id="victoires"
      title="Mémoire des victoires"
      lead={`Retrouvez les souvenirs et les observations enregistrés pour ${childName}. Ils peuvent servir d’appui pour aborder une nouvelle notion.`}
    >
      <div className="space-y-2.5">
        <Subhead>Résultats des Défis Flash</Subhead>
        <p className="text-[0.86rem] text-ink-soft">
          Un Défi Flash est une petite question à la fin d’un devoir. Le réussir ne prouve pas à lui seul que la notion est acquise, et ne retire aucune aide.
        </p>
        {observations.length === 0 ? (
          <EmptyState>Aucun résultat de Défi Flash pour l’instant.</EmptyState>
        ) : (
          <ul aria-label="Résultats des Défis Flash" className="space-y-2">
            {observations.map(({ id, evidence }) => (
              <li key={id} className="space-y-1 rounded-card border border-line/70 bg-raised p-3.5">
                <p className="text-[0.92rem] font-semibold text-ink">
                  {plainText(missions.find((mission) => mission.missionId === id)?.title ?? 'Ancien devoir', childName)}
                </p>
                <p className="text-[0.86rem] text-ink">{FLASH_EVIDENCE_LABELS[evidence.scope]}</p>
                <p className="text-[0.8rem] text-ink-soft">
                  {evidence.passed ? 'Réussi' : 'Pas encore réussi'}
                  {frDate(evidence.observedAt) ? ` le ${frDate(evidence.observedAt)}.` : '. Date inconnue.'}
                  {evidence.source === 'current-flash' ? '' : ' Résultat gardé d’une ancienne version de Précepteur.'}
                </p>
              </li>
            ))}
          </ul>
        )}
        {Object.keys(flashEvidence).length > 10 ? (
          <p className="text-[0.8rem] text-ink-soft">Seuls 10 résultats sont affichés. Les autres sont gardés.</p>
        ) : null}
      </div>

      <div className="space-y-2.5">
        <Subhead>Souvenirs gardés ({episodes.length})</Subhead>
        {episodes.length === 0 ? (
          <EmptyState>Aucun souvenir pour l’instant. Ajoutez-en un ci-dessous.</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {episodes.map((episode) => (
              <li key={episode.nodeId} className="space-y-1 rounded-card border border-line/70 bg-raised p-3.5">
                <p className="text-[0.92rem] font-semibold text-ink">{plainText(episode.labelFr, childName)}</p>
                {frDate(episode.properties.episodeDateIso) || episode.properties.addedBy === 'parent' ? (
                  <p className="text-[0.78rem] text-ink-soft">
                    {[frDate(episode.properties.episodeDateIso), episode.properties.addedBy === 'parent' ? 'noté par vous' : '']
                      .filter(Boolean)
                      .join(' · ')
                      .replace(/^./u, (first) => first.toUpperCase())}
                  </p>
                ) : null}
                {episode.properties.childBreakthroughQuoteFr ? (
                  <p className="border-l-4 border-kelp pl-3 text-[0.88rem] italic text-ink-soft">
                    « {plainText(episode.properties.childBreakthroughQuoteFr, childName)} »
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <Subhead>Un souvenir pour aborder une nouvelle notion</Subhead>
        <SelectField label="Notion à aborder" value={activeKey} onChange={(e) => setConceptKey(e.target.value)}>
          {concepts.map((concept) => (
            <option key={concept.canonicalKey} value={concept.canonicalKey}>
              {plainText(concept.labelFr, childName)}
            </option>
          ))}
        </SelectField>
        {bridge ? (
          <Card tone="kelp" className="space-y-1.5 p-4">
            <p className="text-[0.88rem] text-ink-soft">
              Souvenir le plus proche : <strong className="text-ink">{plainText(bridge.matchedEpisodeNode.labelFr, childName)}</strong>{' '}
              {/* Pas de « proximité 0,99 » : ce nombre sortait de vecteurs de thèmes écrits d'avance et plafonnait à 0,99 sans rien mesurer.
                  On dit seulement comment le souvenir a été choisi. */}
              <Chip tone="plain" className="ml-1" wrap>
                {bridge.matchedEpisodeNode.properties.linkedConceptKey === bridge.targetConceptKey ? 'lié à cette notion' : 'sur un thème proche'}
              </Chip>
            </p>
            <p className="reading text-[0.95rem] font-medium leading-relaxed text-ink">
              {plainText(bridge.warmAnalogicalPromptForChildFr, childName)}
            </p>
            <p className="text-[0.8rem] text-ink-soft">
              Vous pouvez dire cette phrase à votre enfant, telle quelle ou avec vos mots.
            </p>
          </Card>
        ) : (
          <EmptyState>
            Pas encore de souvenir à proposer. Le premier déclic {de(childName)} pourra servir pour les notions proches.
          </EmptyState>
        )}
      </div>

      {/* Deux colonnes selon la largeur du bloc (conteneur, en rem), pas celle de la fenêtre : sur une tablette de 1 024 px, texte à
          125 % et style 6-8 ans, il reste 578 px pour deux cartes de 194 px, trop étroites pour « Écran / Papier » et son pourcentage. */}
      <div className="@container space-y-2.5">
        <Subhead>Où en sont les notions</Subhead>
        {concepts.length === 0 ? (
          <EmptyState>Aucune notion pour l’instant. Une copie corrigée en ajoutera une.</EmptyState>
        ) : null}
        {estimated || fromCopies ? (
          <p id="notion-estimates-note" className="text-[0.86rem] text-ink-soft">
            {estimated ? 'Ces pourcentages sont d’anciennes estimations, gardées pour mémoire.' : 'Ces pourcentages viennent des copies corrigées.'}{' '}
            Ils ne prouvent pas qu’une notion est acquise. Pour le savoir, demandez à votre enfant de l’expliquer, puis de s’en servir dans
            un autre exercice.
          </p>
        ) : null}
        <ul aria-describedby={estimated || fromCopies ? 'notion-estimates-note' : undefined} className="grid grid-cols-1 gap-2.5 @min-[32rem]:grid-cols-2">
          {concepts.map((concept) => {
            const fromCopy = isFromCopy(concept.canonicalKey);
            const screen = fromCopy ? undefined : concept.properties.masteryScreenP4Pct;
            const paper = concept.properties.masteryPaperVerifiedPct;
            const halfLife = fromCopy ? undefined : concept.properties.ebbinghausHalfLifeDays;
            return (
              <li key={concept.nodeId} className="space-y-2 rounded-card border border-line/70 bg-raised p-3.5">
                <p className="text-[0.9rem] font-semibold text-ink">{plainText(concept.labelFr, childName)}</p>
                <div className="space-y-1.5 text-[0.8rem] text-ink-soft">
                  <div className="flex items-center gap-2">
                    <span className="w-14 shrink-0">Écran</span>
                    {/* Pas de jauge à 0 pour une notion jamais mesurée : un lecteur d'écran y lirait « 0 » au lieu de « pas de mesure ». */}
                    {screen !== undefined ? (
                      <Meter value={screen} tone="cap" label={`${plainText(concept.labelFr, childName)}, sur écran : ${screen}\u00A0%`} />
                    ) : (
                      <span className="flex-1" aria-hidden="true" />
                    )}
                    <span className="min-w-9 shrink-0 whitespace-nowrap text-right font-medium text-ink">{screen !== undefined ? `${screen}\u00A0%` : '—'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-14 shrink-0">Papier</span>
                    {paper !== undefined ? (
                      <Meter value={paper} tone="kelp" label={`${plainText(concept.labelFr, childName)}, sur papier : ${paper}\u00A0%`} />
                    ) : (
                      <span className="flex-1" aria-hidden="true" />
                    )}
                    <span className="min-w-9 shrink-0 whitespace-nowrap text-right font-medium text-ink">{paper !== undefined ? `${paper}\u00A0%` : '—'}</span>
                  </div>
                </div>
                <p className="text-[0.78rem] text-ink-soft">
                  {halfLife !== undefined
                    ? `À revoir au bout d’environ ${formatDays(halfLife)}.`
                    : fromCopy
                      ? paper === undefined ? 'Vient d’une copie corrigée. Précisez ses points pour connaître la réussite sur papier.'
                        : 'Vient d’une copie corrigée : seule la réussite sur papier est connue.'
                      : 'Aucune mesure pour l’instant.'}
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      <UnreadableNote count={skippedNodes} />

      <form onSubmit={submit} className="space-y-3 rounded-card border border-line/70 bg-surface p-4">
        <Subhead>Ajouter un souvenir</Subhead>
        <p className="text-[0.85rem] text-ink-soft">
          {activeLabel ? `Il sera relié à la notion choisie plus haut (« ${activeLabel} »). ` : ''}{childName.charAt(0).toUpperCase() + childName.slice(1)} le verra dans « Mes exploits », « noté par vous ». Cela ne lui donne pas de récompense.
        </p>
        <TextField
          label="Ce qui s’est passé"
          placeholder="Ex. Le problème de fractions, trouvé sans aide"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={100}
        />
        <TextField
          label={`Ce ${que(childName)} a dit au moment du déclic`}
          placeholder="Ex. C’est comme partager une pizza en quatre"
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          maxLength={160}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button type="submit" variant="secondary" disabled={!canSave}>
            Ajouter ce souvenir
          </Button>
          {whyCannotSave ? <span className="text-[0.85rem] text-ink-soft">{whyCannotSave}</span> : null}
        </div>
        <LiveNote message={saved.message} />
      </form>

      <Disclosure summary={`Liens entre les souvenirs (${edges.length})`}>
        {edges.length === 0 ? <p className="text-ink-soft">Aucun lien entre souvenirs pour l’instant.</p> : null}
        {edges.length > 0 ? <ul className="space-y-2">
          {edges.map((edge) => (
            <li key={edge.edgeId} className="rounded-btn bg-bg-deep/40 px-3 py-2 text-[0.85rem]">
              <p className="font-medium text-ink">{EDGE_LABELS[edge.relationType]}</p>
              <p className="text-ink-soft">{plainText(edge.descriptionFr, childName)}</p>
              <p className="text-[0.78rem] text-ink-soft">
                {nodeLabel(edge.sourceNodeId)} → {nodeLabel(edge.targetNodeId)}
              </p>
            </li>
          ))}
        </ul> : null}
        <UnreadableNote count={skippedEdges} />
        <Callout>
          <p>
            Ces liens servent seulement à choisir le souvenir à proposer. Ce n’est pas un classement.
            {demo ? ' Les pourcentages sont inventés pour la démonstration.' : ''}
          </p>
        </Callout>
      </Disclosure>
    </Section>
  );
}
