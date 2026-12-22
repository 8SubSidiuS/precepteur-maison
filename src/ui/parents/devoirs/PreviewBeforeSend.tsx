import { useId, useState } from 'react';
import { sliceRawHomeworkIntoMonoconsigneMission } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { Button } from '@/ui/kit';
import { StepsPreview } from './StepsPreview';

type Statement = Parameters<typeof sliceRawHomeworkIntoMonoconsigneMission>[0];
type Preview = {
  source: readonly Statement[];
  missions: ReturnType<typeof sliceRawHomeworkIntoMonoconsigneMission>[] | null;
};

/** Le même découpage que le formulaire, sans toucher au cartable, aux dates ni à la progression. */
export function PreviewBeforeSend({ statements, example = false }: {
  statements: readonly Statement[];
  example?: boolean;
}) {
  const panel = useId();
  const [snapshot, setSnapshot] = useState<Preview | null>(null);
  // Le formulaire fournit une nouvelle liste à chaque modification des consignes.
  const visible = snapshot?.source === statements;
  const toggle = () => {
    if (visible) return setSnapshot(null);
    try {
      setSnapshot({ source: statements, missions: statements.map(item => sliceRawHomeworkIntoMonoconsigneMission(item)) });
    } catch {
      setSnapshot({ source: statements, missions: null });
    }
  };
  return <div className="min-w-0 space-y-3">
    <Button size="sm" type="button" variant="secondary" aria-expanded={visible} aria-controls={panel} onClick={toggle}>
      {visible ? 'Fermer l’aperçu' : example ? 'Essayer le découpage' : 'Voir les étapes sans envoyer'}
    </Button>
    <div id={panel} hidden={!visible} className="min-w-0 space-y-3">
      {visible && snapshot && (!snapshot.missions ? (
        <p role="alert">Impossible d’afficher ces étapes. Vérifiez le texte de chaque question. Aucun devoir n’a été ajouté.</p>
      ) : <>
        <p role="status" className="text-sm font-semibold">Aperçu sur cet appareil. Rien n’a été envoyé ni ajouté au cartable.</p>
        {snapshot.missions.map((mission, index) => {
          const content = <StepsPreview mission={mission} childName="votre enfant" beforeSend />;
          const frame = 'min-w-0 space-y-3 rounded-btn border border-line bg-bg p-3 [overflow-wrap:anywhere]';
          return statements.length === 1 ? <div key={mission.missionId} className={frame}>{content}</div> :
            <details key={index + mission.missionId} className={frame}>
              <summary className="cursor-pointer py-2 font-semibold">Devoir {index + 1} · {mission.subjectLabel}</summary>
              {content}
            </details>;
        })}
        {!example && <p className="text-sm">Comparez les consignes avec la feuille. Pour les corriger, modifiez l’énoncé puis ouvrez de nouveau l’aperçu.</p>}
      </>)}
    </div>
  </div>;
}
