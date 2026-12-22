'use client';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { editableAnswer, saveAnswer } from '@/ui/mission/saveAnswer';
import { citationKey, changedCitation } from '@/ui/lecons/sketchWork';
import { useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { activeChildStorageKey } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { unwrittenValue } from '@/stores/storageHealth';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { submissionParts, type SubmissionPart } from '@/ui/mission/submission';
import { CompassConstruction } from '@/ui/lecons/CompassConstruction';
import { compassWorkKey } from '@/ui/lecons/compassWork';
import { MapSketch } from '@/ui/lecons/MapSketch';
import { InlineSvgFigure } from '@/ui/lecons/InlineSvgFigure';
import { studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { Button } from '@/ui/kit';

type Mission = SlicedHomeworkMission;
function Part({mission,part}: {mission:Mission;part:SubmissionPart}) {
  const [partial,setPartial] = useState(false);
  const [failed,setFailed] = useState(false);
  const {key,step,paper,missing} = part;
  const owner = activeChildStorageKey(CHILD_STORAGE_KEYS.outils);
  const drafts = useToolDraftStore(s=>s.drafts);
  const id = mission.missionId;
  const number = step.stepNumber;
  const line = usePrecepteurStore(s=>s.completedStepsMap[id]?.[number]);
  const reviewed = usePrecepteurStore(s=>s.answerReviews[id]?.[number]);
  const citation = part.kind === 'map' ? citationKey(part.workKey,part.map) : undefined;
  const change = citation && part.kind === 'map' && !part.attached && part.sketch
    ? changedCitation(line,drafts[citation],part.sketch.legend) : undefined;
  function choose(value?:string, update?:string) {
    const store = useToolDraftStore.getState();
    if (!owner || activeChildStorageKey(CHILD_STORAGE_KEYS.outils) !== owner || store.drafts !== drafts) return setFailed(true);
    if (update && citation && part.kind === 'map' && part.sketch && value) {
      if (!line || !saveAnswer(id,{step,line:update,draft:''},line)) return setFailed(true);
      useToolDraftStore.setState(s=>({drafts:{...s.drafts,[key]:value,[citation]:part.sketch!.legend}}));
    } else if (value) store.setDraft(key,value);
    else store.clearDraft(key);
    if (owner !== activeChildStorageKey(CHILD_STORAGE_KEYS.outils)) return;
    const refused = unwrittenValue(owner) !== null;
    if (refused) useToolDraftStore.setState({drafts});
    setPartial(refused && !!update);
    setFailed(refused);
  }
  const ready = part.kind === 'map' && !!part.signature;
  const inPdf = part.kind === 'map' ? part.attached : !!part.circle;
  return <section className="@container/experience grid min-w-0 grid-cols-1 justify-items-start gap-3 rounded-card [&>details]:w-full border border-line bg-surface p-4 print:hidden">
    <h3 className="font-semibold break-words">Étape {step.stepNumber} · {part.title}</h3>
    <p role="status" className="text-sm">{inPdf ? 'Dans ton PDF · Pense aussi au dessin si tu rends ton cahier.'
      : paper ? 'Sur papier · Pense à joindre ta feuille.' : ready ? 'Ton croquis est prêt. Vérifie la légende puis choisis comment le rendre.'
      : step.visualOutput === 'paper' && part.kind === 'figure' ? 'Dessin demandé sur papier.' : missing ? 'À terminer ici ou à joindre sur papier.' : 'Tu peux joindre ton croquis si tu veux.'}</p>
    {!paper && part.kind === 'figure' && step.visualOutput === 'paper' &&
      <p className="text-sm">Dessine sur ta feuille puis garde-la avec tes réponses.</p>}
    {!paper && part.kind === 'figure' && step.visualOutput === 'submit' && step.visual?.kind === 'plane_geometry' && step.visual.construction &&
      <details>
        <summary className="tap cursor-pointer py-2 font-semibold text-kelp">{part.circle ? 'Revoir mon cercle' : 'Terminer mon cercle'}</summary>
        <CompassConstruction workKey={compassWorkKey(mission,step)} task={step.visual.construction} />
      </details>}
    {!paper && part.kind === 'map' && <>
      {part.sketch && <div className="mx-auto w-full max-w-[19rem]">
        <InlineSvgFigure svg={studyMapDrawing(part.sketch.figure)} description={part.sketch.legend}/>
        <p className="mt-2 break-words text-sm">{part.sketch.legend}</p>
      </div>}
      {!part.attached && <>
        {!ready && <p className="text-sm text-ink-soft">{part.map.sketch_output === 'both' ? 'Trace une surface et une flèche.'
          : part.map.sketch_output === 'area' ? 'Trace une surface.' : part.map.sketch_output === 'flow' ? 'Trace une flèche.' : 'Trace une surface ou une flèche.'} Complète chaque légende.</p>}
        <MapSketch map={part.map} workKey={part.workKey}/>
      </>}
      {change && part.sketch && <div className="w-full space-y-3 rounded-btn bg-cap-soft p-3 break-words">
        <p className="font-semibold">La légende a changé. Vérifie ta réponse avant de joindre la carte.</p>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><strong>Dans ta réponse</strong><p className="whitespace-pre-wrap">{line}</p></div>
          <div><strong>Sur le croquis</strong><p>{part.sketch.legend}</p></div>
        </div>
        {change.updated && !reviewed && editableAnswer(mission,step)
          ? <Button size="sm" onClick={()=>choose(part.signature,change.updated)}>Mettre à jour ma réponse et joindre</Button>
          : <p className="text-sm">Tu peux corriger le dessin ou revenir à la relecture de ta réponse.</p>}
      </div>}
      {part.signature && <Button size="sm" variant={part.attached || change ? 'secondary' : 'primary'} onClick={()=>choose(part.attached ? undefined : part.signature)}>
        {part.attached ? 'Retirer le croquis du PDF' : change ? 'Garder ma phrase et joindre' : 'Joindre mon croquis'}
      </Button>}
    </>}
    {!inPdf && part.required && <Button size="sm" variant="secondary" onClick={()=>choose(paper ? undefined : 'papier')}>
      {paper ? 'Je ne l’ai pas fait sur ma feuille' : 'Je l’ai fait sur ma feuille'}
    </Button>}
    {failed && <p role="alert">{partial ? 'Ta phrase est enregistrée. Ton croquis reste à joindre. Réessaie avec « Joindre mon croquis ».' : 'Ton choix n’est pas enregistré. Réessaie sans quitter la page.'}</p>}
  </section>;
}

export function SubmissionPanel({mission}: {mission:Mission}) {
  const drafts = useToolDraftStore(s=>s.drafts);
  const parts = submissionParts(mission,drafts);
  return <>{parts.map(part=><Part key={part.key} part={part} mission={mission}/>)}</>;
}
