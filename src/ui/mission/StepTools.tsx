'use client';

/**
 * « Mes outils » pendant une étape : l'enfant pose sa division ou cherche son verbe sans quitter son devoir.
 * La consigne reste écrite au-dessus de l'outil (elle n'a pas à la retenir) et sa réponse commencée ne bouge pas.
 */

import dynamic from 'next/dynamic';
import { ArrowLeft, Ruler } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import type { ToolId } from '@/ui/dojo/curriculum';
import { Button, Sheet } from '@/ui/kit';
import { homeworkTools, suggestTools } from '@/ui/outils/suggestTools';

const ToolBench = dynamic(() => import('./ToolBench'), {
  loading: () => <p role="status" className="py-6 text-ink-soft">Je sors l’outil…</p>,
});

export function StepTools({ instruction, subject, disabled, onOpenChange }: {
  instruction: string;
  subject: SubjectBridgeColor;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const grade = usePrecepteurStore((s) => s.gradeLevel);
  const age = useProfileStore((s) => s.age);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ToolId | null>(null);
  const suggestion = useMemo(() => suggestTools(instruction, subject, grade, age), [instruction, subject, grade, age]);
  const others = useMemo(
    () => homeworkTools(grade, age).filter((tool) => !suggestion.tools.some((t) => t.id === tool.id)),
    [grade, age, suggestion]
  );
  // Un mot de la consigne désigne l'outil, ou il n'y en a qu'un pour cette matière : il s'ouvre tout de suite.
  const tool = picked ?? (suggestion.sure || suggestion.tools.length === 1 ? suggestion.tools[0]?.id ?? null : null);

  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
  };

  return (
    <>
      <Button variant="ghost" size="sm" icon={<Ruler />} className="text-ink-soft" disabled={disabled}
        aria-haspopup="dialog" onClick={() => change(true)}>
        Mes outils
      </Button>
      <Sheet open={open} onClose={() => change(false)} title="Mes outils" size="lg"
        footer={<Button icon={<ArrowLeft />} onClick={() => change(false)}>Revenir à mon devoir</Button>}>
        <div className="space-y-4">
          <div className="rounded-btn bg-accent-soft px-3.5 py-2.5">
            <p className="text-[0.85rem] text-ink-soft">Ta consigne</p>
            <p className="reading max-h-[30dvh] overflow-y-auto whitespace-pre-line text-ink">{instruction}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choisis un outil">
            {suggestion.tools.map((item) => (
              <Button key={item.id} size="sm" variant={item.id === tool ? 'soft' : 'secondary'} aria-pressed={item.id === tool}
                onClick={() => setPicked(item.id)}>
                {item.title}
              </Button>
            ))}
            <select aria-label="Un autre outil" value={others.some((item) => item.id === tool) ? tool ?? '' : ''}
              onChange={(event) => setPicked(event.target.value as ToolId)}
              className="tap max-w-full rounded-btn border-2 border-line bg-raised px-3 text-ink">
              <option value="" disabled>Un autre outil…</option>
              {others.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </div>
          {tool ? <ToolBench key={tool} tool={tool} /> : <p className="text-ink-soft">Choisis l’outil qui peut t’aider.</p>}
        </div>
      </Sheet>
    </>
  );
}
