'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { readToolingRfcTestsStatus } from '@/ai/schemas/why-trace.schema';
import {
  buildRfcProposalFromToolingGapCluster,
  detectToolingGapFromCluster,
  type ToolingClusterObservation,
} from '@/engines/data-intelligence/tooling-gap-rfc';
import { useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, Chip, Segmented, Toggle } from '@/ui/kit';
import { focusFirstField } from '@/ui/lib/focusSafety';
import { Callout, Disclosure, EmptyState, LiveNote, Section, UnreadableNote, useLiveMessage } from '../blocks';
import { TextField } from '../fields';
import { plainText } from '../format';
import { RFC_ORIGINS, RFC_STATUS, RFC_TESTS } from '../labels';
import { isReadableRfc, readable } from '../lisible';
import { rfcOriginOf, rfcTitleForParent, toolingCheckSentence } from './toolingText';
import { useChildLabel } from '@/ui/childLabel';
import { que } from '@/ui/text';

/** Longueurs sous lesquelles le moteur remplace le texte saisi par un texte générique (`buildRfcProposalFromToolingGapCluster`). */
const MIN_SUBJECT = 2;
const MIN_TOPIC = 3;

function slug(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'sujet'
  );
}

/** Propositions de nouveaux outils : approuver, écarter, ou en soumettre une à partir d’une difficulté repérée. */
export function ToolingRfcsSection() {
  const childName = useChildLabel();
  const demo = useIsDemoProfile();
  const storedRfcs = usePrecepteurStore((s) => s.toolingGapRfcs);
  const { shown: rfcs, skipped } = readable(storedRfcs, isReadableRfc);
  const update = usePrecepteurStore((s) => s.updateToolingGapRfcStatus);
  const submit = usePrecepteurStore((s) => s.submitToolingGapClusterRfc);

  const [subject, setSubject] = useState('Mathématiques 6e');
  const [topic, setTopic] = useState('');
  const [timeHigh, setTimeHigh] = useState(true);
  const [reachedTier4, setReachedTier4] = useState(false);
  const [mutations, setMutations] = useState(3);
  const note = useLiveMessage();
  // « Approuver », « Écarter », « Retirer », « Réexaminer » : le résultat est dit (hors du pli « Soumettre », fermé par défaut).
  const statusNote = useLiveMessage();
  // Une proposition change d'état (« Écarter » -> « Réexaminer »…) : ses boutons sont remplacés, et le focus va au premier des
  // nouveaux (au lieu de tomber sur la page).
  const list = useRef<HTMLUListElement>(null);
  const [changed, setChanged] = useState<string | null>(null);
  useEffect(() => {
    if (changed === null) return;
    const actions = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-rfc-actions]') ?? []);
    actions.find((row) => row.getAttribute('data-rfc-actions') === changed)?.querySelector<HTMLElement>('button')?.focus();
    setChanged(null);
  }, [changed]);
  const changeStatus = (rfcId: string, status: Parameters<typeof update>[1], title: string) => {
    const before = rfcs.find((rfc) => rfc.rfcId === rfcId)?.status;
    update(rfcId, status);
    setChanged(rfcId);
    statusNote.say(
      status === 'APPROVED_ACTIVE'
        ? `Outil approuvé : ${title}. Il est dans « Ma boîte à outils ».`
        : status === 'REJECTED'
          ? before === 'APPROVED_ACTIVE'
            ? `Outil retiré : ${title}.`
            : `Outil écarté : ${title}.`
          : `Outil remis en attente de votre avis : ${title}.`
    );
  };

  const observation: ToolingClusterObservation = {
    clusterId: `cluster-${slug(subject)}-${slug(topic)}`,
    subject6e: subject.trim(),
    topicDescriptionFr: topic.trim(),
    durationSigmaZScore: timeHigh ? 2.35 : 1.1,
    reachedStage4Autonomy: reachedTier4,
    attemptedUiMutationsCount: mutations,
    retentionDropJ10Pct: 45,
  };
  const detection = detectToolingGapFromCluster(observation);
  // Le moteur remplace en silence une matière de moins de 2 caractères et un sujet de moins de 3 par un texte générique
  // (« Notion complexe 6e ») : un sujet d'une lettre donnait une proposition qui ne dit rien. Il est refusé, et le champ dit pourquoi.
  const subjectTooShort = subject.trim().length > 0 && subject.trim().length < MIN_SUBJECT;
  const topicTooShort = topic.trim().length > 0 && topic.trim().length < MIN_TOPIC;
  const ready = subject.trim().length >= MIN_SUBJECT && topic.trim().length >= MIN_TOPIC;
  // Deux sujets qui commencent pareil donnent la même branche (le nom en garde les 28 premiers caractères) : la nouvelle proposition
  // REMPLACE l'ancienne dans la liste. Le parent le sait avant d'envoyer, et après.
  const candidateBranch = useMemo(
    () => (ready && detection.isToolingGapDetected ? buildRfcProposalFromToolingGapCluster(observation, { origin: 'PARENT_SUBMISSION' })?.gitBranchName : undefined),
    // `observation` se déduit des champs ci-dessous
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, detection.isToolingGapDetected, subject, topic, timeHigh, reachedTier4, mutations]
  );
  const replaced = candidateBranch ? storedRfcs.find((rfc) => rfc?.gitBranchName === candidateBranch) : undefined;
  const replacedTitle = replaced ? plainText(rfcTitleForParent(replaced.titleFr), childName) : '';
  const replacedIsActive = replaced?.status === 'APPROVED_ACTIVE';

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || !detection.isToolingGapDetected) return;
    if (replacedIsActive) return;
    const proposal = submit(observation);
    if (proposal) {
      note.say(
        replaced
          ? `Proposition ajoutée à la place de « ${replacedTitle} » : elle attend votre avis dans la liste ci-dessus.`
          : 'Proposition ajoutée : elle attend votre avis dans la liste ci-dessus.'
      );
    } else note.say('La proposition n’a pas été créée. Reformulez le type d’exercice, puis réessayez.', 'trouble');
    setTopic('');
    // Le sujet est vide : « Soumettre la proposition » devient inactif, le focus va au premier champ.
    focusFirstField(event.currentTarget);
  };

  return (
    <Section
      id="outils"
      title="Nouveaux outils proposés"
      lead={`Un outil est un petit support à manipuler à l’écran, dans « Ma boîte à outils ». Vous pouvez en proposer un si ${childName} bute longtemps sur un type d’exercice. Les outils ${que(childName)} invente arrivent aussi ici : vous décidez de les garder ou non.${demo ? ' Dans cette démonstration, les propositions sont des exemples inventés.' : ''}`}
    >
      {rfcs.length === 0 ? (
        <EmptyState>Aucune proposition pour l’instant.</EmptyState>
      ) : (
        <ul ref={list} className="space-y-3">
          {rfcs.map((rfc) => {
            const status = RFC_STATUS[rfc.status];
            const title = plainText(rfcTitleForParent(rfc.titleFr), childName);
            return (
              <li key={rfc.rfcId} className="space-y-2.5 rounded-card border border-line/70 bg-raised p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="min-w-0 flex-1 break-words text-[0.95rem] font-semibold leading-snug text-ink">
                    {title}
                  </h3>
                  <Chip tone={status.tone} wrap>
                    {status.label}
                  </Chip>
                </div>
                <p className="flex flex-wrap items-center gap-1.5 text-[0.8rem] text-ink-soft">
                  <Chip tone="plain" wrap>
                    {plainText(rfc.targetSubject6e, childName)}
                  </Chip>
                  <Chip tone="plain" wrap>
                    {RFC_ORIGINS[rfcOriginOf(rfc)]}
                  </Chip>
                </p>
                <p className="text-[0.86rem] text-ink-soft">
                  <span className="font-medium text-ink">Constat : </span>
                  {plainText(rfc.contextualDataFindingFr, childName)}
                </p>
                <p className="text-[0.86rem] text-ink-soft">
                  <span className="font-medium text-ink">Outil proposé : </span>
                  {plainText(rfc.proposedWidgetSpecFr, childName)}
                </p>
                <div data-rfc-actions={rfc.rfcId} className="flex flex-wrap gap-2">
                  {rfc.status === 'PENDING_PARENT_APPROVAL' ? (
                    <>
                      {/* Une carte par outil : le nom de chaque bouton dit lequel (le texte visible en est le début). */}
                      <Button size="sm" variant="secondary" aria-label={`Approuver et activer : ${title}`} onClick={() => changeStatus(rfc.rfcId, 'APPROVED_ACTIVE', title)}>
                        Approuver et activer
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Écarter : ${title}`} onClick={() => changeStatus(rfc.rfcId, 'REJECTED', title)}>
                        Écarter
                      </Button>
                    </>
                  ) : rfc.status === 'APPROVED_ACTIVE' ? (
                    <Button size="sm" variant="ghost" aria-label={`Retirer cet outil : ${title}`} onClick={() => changeStatus(rfc.rfcId, 'REJECTED', title)}>
                      Retirer cet outil
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" aria-label={`Réexaminer : ${title}`} onClick={() => changeStatus(rfc.rfcId, 'PENDING_PARENT_APPROVAL', title)}>
                      Réexaminer
                    </Button>
                  )}
                </div>
                <Disclosure summary="Détails techniques" summaryLabel={`Détails techniques : ${title}`} className="bg-transparent">
                  <p className="text-ink-soft">
                    Nom interne : <code className="break-all">{rfc.proposedWidgetName}</code> · branche prévue :{' '}
                    <code className="break-all">{rfc.gitBranchName}</code> · tests {RFC_TESTS[readToolingRfcTestsStatus(rfc)]}
                  </p>
                </Disclosure>
              </li>
            );
          })}
        </ul>
      )}
      <UnreadableNote count={skipped} />
      <LiveNote message={statusNote.message} />

      <Disclosure summary="Proposer un outil">
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-ink-soft">
            Décrivez une difficulté que vous avez remarquée. Précepteur vous dit aussitôt si un nouvel outil peut aider. Si oui, la proposition s’ajoute à la liste ci-dessus. Elle ne sort pas de votre famille : c’est vous qui l’approuvez ou l’écartez.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Matière"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={40}
              error={subjectTooShort ? `Indiquez la matière en ${MIN_SUBJECT} caractères au moins.` : undefined}
            />
            <TextField
              label="Type d’exercice qui bloque"
              placeholder="Ex. placer des fractions sur une droite graduée"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={90}
              error={topicTooShort ? `Décrivez le type d’exercice en ${MIN_TOPIC} caractères au moins.` : undefined}
            />
          </div>
          <div className="space-y-2">
            <p className="text-[0.88rem] font-medium text-ink">Temps passé sur ce type d’exercice</p>
            <Segmented<'normal' | 'long'>
              label="Temps passé"
              value={timeHigh ? 'long' : 'normal'}
              onChange={(next) => setTimeHigh(next === 'long')}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'long', label: 'Nettement plus long' },
              ]}
            />
          </div>
          <div className="space-y-2">
            <p className="text-[0.88rem] font-medium text-ink">Aides déjà essayées sans succès</p>
            <Segmented<number>
              label="Aides déjà essayées"
              value={mutations}
              onChange={setMutations}
              options={[
                { value: 1, label: '1' },
                { value: 2, label: '2' },
                { value: 3, label: '3' },
                { value: 4, label: '4 ou plus' },
              ]}
            />
          </div>
          <Toggle
            checked={reachedTier4}
            onChange={setReachedTier4}
            label="Mon enfant y arrive déjà sans aide"
            description="Si oui, aucun nouvel outil n’est nécessaire."
          />
          {/* Le verdict décide si « Soumettre la proposition » est possible : il change à chaque réglage, dans une zone d'état déjà présente. */}
          <div role="status" aria-live="polite">
            <Callout tone={detection.isToolingGapDetected ? 'care' : 'info'}>
              <p>
                {toolingCheckSentence({
                  detected: detection.isToolingGapDetected,
                  topic,
                  subject,
                  longTime: timeHigh,
                  reachedFullAutonomy: reachedTier4,
                  settingsTried: mutations,
                })}
              </p>
            </Callout>
          </div>
          {replaced ? (
            <Callout tone="care" title="Une proposition existe déjà pour ce sujet">
              <p>
                {replacedIsActive
                  ? `« ${replacedTitle} » est déjà approuvé. Pour proposer un autre outil sur ce sujet, retirez d’abord celui-ci dans la liste ci-dessus.`
                  : `« ${replacedTitle} » (${RFC_STATUS[replaced.status].label.toLowerCase()}) parle du même sujet. Si vous ajoutez celle-ci, elle la remplacera dans la liste.`}
              </p>
            </Callout>
          ) : null}
          <Button type="submit" variant="secondary" disabled={!ready || !detection.isToolingGapDetected || replacedIsActive}>
            {replaced && !replacedIsActive ? 'Remplacer la proposition' : 'Ajouter à la liste'}
          </Button>
          <LiveNote message={note.message} />
        </form>
      </Disclosure>
    </Section>
  );
}
