'use client';

import { familyChallengeFor } from '@/shared/familyChallenge';
import { MessageCircleHeart, PartyPopper } from 'lucide-react';
import { useMemo } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Card, Chip } from '@/ui/kit';
import { missionShortTitle, useMissionsWithProgress } from '@/ui/missions';
import { Disclosure, EmptyState, Section } from '../blocks';
import { addressParent, personalize } from '../format';
import { isReadableExam, isReadableNode, readable } from '../lisible';
import { buildConversationIdeas } from './ideas';
import { useChildLabel } from '@/ui/childLabel';

/** Moment fierté : une colle que l’enfant peut poser en fin de séance, avec la réponse à part. */
export function PrideMomentCard() {
  const childName = useChildLabel();
  const nickname = useProfileStore((s) => s.parentNickname);
  const missions = useMissionsWithProgress();
  const pick = missions.find((m) => m.progress.finished) ?? missions.find((m) => m.progress.started) ?? missions[0];

  const challenge = pick && familyChallengeFor(pick.mission);
  return (
    <Section
      title="Moment fierté"
      tone="wax"
      lead={`Après le devoir, ${childName} peut vous poser cette devinette. C’est à vous de jouer !`}
    >
      {pick && challenge ? (
        <div className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-[0.85rem] text-ink-soft">
            <Chip tone="plain" wrap icon={<PartyPopper aria-hidden="true" />}>
              {missionShortTitle(pick.mission)}
            </Chip>
            {pick.progress.finished ? 'Devoir terminé' : pick.progress.started ? 'Devoir en cours' : 'Devoir à commencer'}
          </p>
          <blockquote className="reading rounded-card border border-wax/40 bg-raised p-4 text-[1rem] italic leading-relaxed text-ink">
            {personalize(addressParent(challenge.trapQuestionForParent, nickname), childName)}
          </blockquote>
          <Disclosure summary="Voir la réponse (pour vérifier)">
            <p className="text-ink">
              {personalize(challenge.secretAnswerKey.replace(/^Indice de championne\s*:\s*/u, ''), childName)}
            </p>
          </Disclosure>
        </div>
      ) : (
        <EmptyState>Dès qu’un devoir est prêt, une devinette de 60 secondes apparaît ici.</EmptyState>
      )}
    </Section>
  );
}

/** Trois idées de conversation tirées de la semaine réelle de l’enfant. */
export function ConversationIdeasCard() {
  const nodes = usePrecepteurStore((s) => s.knowledgeGraphNodes);
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const childName = useChildLabel();
  const missions = useMissionsWithProgress();

  const ideas = useMemo(() => {
    // Un devoir pas encore commencé ne se raconte pas (« quelle étape lui a paru la plus simple ? ») : sans devoir travaillé, l'idée
    // reste celle de la soirée en général.
    const pick = missions.find((m) => m.progress.finished) ?? missions.find((m) => m.progress.started);
    const episodes = readable(nodes, isReadableNode)
      .shown.filter((n) => n.nodeType === 'EPISODIC_MEMORY' && n.properties.childBreakthroughQuoteFr)
      .sort((a, b) => (b.properties.episodeDateIso ?? '').localeCompare(a.properties.episodeDateIso ?? ''));
    const nextExam = readable(horizonExams, isReadableExam).shown.filter(e=>e.daysUntilExam>0).sort((a, b) => a.daysUntilExam - b.daysUntilExam)[0];
    return buildConversationIdeas({
      mission: pick ? { title: missionShortTitle(pick.mission) } : null,
      episode: episodes[0]
        ? {
            label: personalize(episodes[0].labelFr, childName),
            quote: personalize(episodes[0].properties.childBreakthroughQuoteFr ?? '', childName),
          }
        : null,
      exam: nextExam ? { subject: nextExam.subject, topic: nextExam.topicTitleFr.replace(/\s*\([^)]*\)\s*$/u, '') } : null,
    });
  }, [missions, nodes, horizonExams, childName]);

  return (
    <Section
      title="Trois idées de conversation"
      lead="Pour parler de l’école autrement qu’avec « Tu as fini tes devoirs ? ». Choisissez celle qui vous plaît."
    >
      <ol className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {ideas.map((idea, index) => (
          <li key={idea.id}>
            <Card tone="plain" className="flex h-full flex-col gap-2 bg-raised p-4">
              <span className="flex items-center gap-2 text-[0.78rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                <MessageCircleHeart aria-hidden="true" className="size-4" /> Idée {index + 1}
              </span>
              <p className="break-words text-[0.95rem] font-medium leading-snug text-ink">{idea.text}</p>
              <p className="mt-auto text-[0.82rem] text-ink-soft">{idea.why}</p>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}
