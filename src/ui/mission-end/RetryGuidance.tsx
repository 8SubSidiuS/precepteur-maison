import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { consecutiveMisses } from '@/engines/daily-life/recall-series';
import { isCalculationSeries, subtractionSteps } from '@/shared/agent/calculation-variants';
import { ReadAloudButton } from '@/ui/kit';

/** Même aide dans la correction et à sa réouverture. Aucune saisie utilisée. */
export function RetryGuidance({echo}: {echo: Echo20sFlashChallenge}) {
  if (!echo.series || consecutiveMisses(echo)<2) return null;
  const topic=echo.practice?.notion;
  const help = topic==='Soustraction de deux entiers' && isCalculationSeries(topic,echo.series.cards)
    ? subtractionSteps(echo.question20sFr) : undefined;
  return <div className="space-y-1 rounded-btn bg-raised p-3">
    {help ? <>
      <strong>Essaie en deux étapes</strong>
      <p className="reading">{help}</p>
      <ReadAloudButton text={help} about="les deux étapes" />
    </> : <p>Essaie avec un adulte. Faites le début ensemble, puis explique la suite avec tes mots.</p>}
  </div>;
}
