'use client';

import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Card } from '@/ui/kit';
import { KeyValue, Section, Subhead } from '../../blocks';
import { formatNumber, plainText } from '../../format';
import { DENSITY_LABELS, FOCUS_MODE_LABELS, NOT_APPLIED_YET, motorModeText } from '../../labels';
import { de } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

const yes = (value: boolean) => (value ? 'Oui' : 'Non');

// Deux modes existent dans la directive mais l'écran de l'enfant ne les lit pas (`mission/directives.ts` ne lit que la saisie au clic ou à la
// voix, la loupe et l'écran d'une seule chose) : « Mots-clés seulement… » et « Écran compact et guidé » se lisaient comme appliqués. Les verbes
// et les données sont surlignés à tous les niveaux et dans tous les modes : « Verbes d'action et données surlignés » est exact.

/**
 * Disposition actuelle de l’écran de l’enfant (la « directive » calculée par le Précepteur), en trois axes.
 *
 * Seuls les réglages que l’écran de l’enfant lit vraiment sont listés (`useStepDirectives` : mode de saisie, taille des zones,
 * raccourcis, mise en avant, estompage, interligne, mots clés en gras, densité). La directive en calcule d’autres (boutons à
 * cliquer, amorce déjà posée, règle de lecture, panneaux annexes masqués, nombre de consignes visibles) que AUCUN écran ne lit :
 * les afficher sous « Voici ce qui est appliqué en ce moment » promettait des adaptations que l’enfant ne voit pas
 * (« Amorce déjà posée : Oui » pour un devoir saisi, dont le champ de réponse est vide).
 */
export function ScreenDirectiveSection() {
  const childName = useChildLabel();
  const d = usePrecepteurStore((s) => s.sduiLayoutDirective);
  const mutations = d.activeMutationsList.map((line) => plainText(line, childName));
  const why = plainText(d.whyTraceParentAudit, childName);
  // Avec des réglages actifs, le moteur écrit son « pourquoi » en recollant la liste des réglages (« a | b | c ») : la
  // lire deux fois, en liste puis en paragraphe, n'apprend rien. Le « pourquoi » reste quand il dit autre chose
  // (« Sanctuaire de Flow », « rien à ajuster »).
  const squash = (text: string) => text.replace(/[\s|]+/gu, '').toLocaleLowerCase('fr');
  const whyRepeatsList = mutations.length > 0 && squash(why) === squash(mutations.join(' '));

  return (
    <Section
      id="ecran"
      title={`Disposition actuelle de l’écran ${de(childName)}`}
      lead="Précepteur adapte l’écran selon la soirée. Voici les réglages en ce moment."
    >
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        <Card tone="plain" className="space-y-1 bg-raised p-4">
          <Subhead>Pour répondre</Subhead>
          <dl>
            <KeyValue label="Façon de répondre">
              {motorModeText(d.motorInputMode)}
            </KeyValue>
            <KeyValue label="Taille des boutons">+{Math.round((d.targetHitboxScale - 1) * 100)} %</KeyValue>
            <KeyValue label="Répondre avec les touches 1, 2, 3">{yes(d.showNumericShortcuts123)}</KeyValue>
          </dl>
        </Card>
        <Card tone="plain" className="space-y-1 bg-raised p-4">
          <Subhead>Pour lire</Subhead>
          <dl>
            <KeyValue label="Mise en avant">
              {FOCUS_MODE_LABELS[d.visualFocusMode]}
            </KeyValue>
            {/* Le moteur écrit 80 %, mais l'écran de l'enfant pose un voile plus léger (`max(valeur, 0,5) × 0,55`, soit 44 %) : le pourcentage
                n'est pas ce que l'enfant voit, on dit seulement si le reste du texte est estompé. */}
            <KeyValue label="Reste du texte estompé">{yes(d.backdropDimOpacity > 0)}</KeyValue>
            <KeyValue label="Espace entre les lignes">× {formatNumber(d.lineHeightMultiplier, 2)}</KeyValue>
            <KeyValue label="Mots-clés en gras">{yes(d.highlightPivotWordsBold)}</KeyValue>
          </dl>
        </Card>
        <Card tone="plain" className="space-y-1 bg-raised p-4">
          <Subhead>Sur l’écran</Subhead>
          <dl>
            <KeyValue label="Quantité affichée">
              {DENSITY_LABELS[d.densityLayoutMode]}
              {d.densityLayoutMode === 'COMPACT_GUIDED_CORDÉE' ? NOT_APPLIED_YET : ''}
            </KeyValue>
          </dl>
        </Card>
      </div>
      {mutations.length > 0 ? (
        <ul className="list-disc space-y-0.5 pl-5 text-[0.85rem] text-ink-soft">
          {mutations.map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      ) : null}
      {whyRepeatsList ? null : (
        <p className="text-[0.86rem] text-ink-soft">
          <span className="font-medium text-ink">Pourquoi : </span>
          {why}
        </p>
      )}
    </Section>
  );
}
