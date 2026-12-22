'use client';

/**
 * Aperçu de la bandelette PAP (16 cm) : c'est exactement ce qui s'imprime.
 * L'identifiant `pap-16cm-printable-strip` et la colonne `.pap-teacher-margin-col` sont repris
 * par la feuille d'impression de `globals.css` (fond blanc, encre foncée, 16 cm).
 * Les textes héritent leur couleur du conteneur : à l'impression, rien ne reste clair sur blanc.
 */

import { studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import { InlineSvgFigure } from '@/ui/lecons/InlineSvgFigure';
import type { homeworkDocuments } from './homeworkDocuments';
import { Scissors, ShieldCheck } from 'lucide-react';
import type { PapStrip16cmExport } from '@/engines/hardware-ergonomics/college-output-engine';
import { frenchDate, soberAutonomyCertificate, tidyStripLine } from '../text';

export function PapStrip({
  strip,
  includeDraft, documents = [], statement,
  verified = true, pending = false,
}: {
  strip: PapStrip16cmExport;
  includeDraft: boolean;
  statement?: string;
  documents?: ReturnType<typeof homeworkDocuments>;
  /** Le Précepteur connaît la solution du devoir : « Réponse validée » est vrai. Faux pour un devoir saisi. */
  verified?: boolean;
  pending?: boolean;
}) {
  return (
    // À l'écran, sur un petit écran (320 px, texte agrandi), la bandelette défile sur le côté au lieu d'élargir toute la page ;
    // à l'impression, rien ne change (`print:overflow-visible`, et la bandelette garde ses 16 cm).
    <div className="overflow-x-auto py-1 print:overflow-visible">
      <div
        id="pap-16cm-printable-strip"
        className="mx-auto w-full min-w-[20rem] max-w-[605px] space-y-3 rounded-xl border-2 border-dashed border-ink-faint bg-raised p-4 text-ink shadow-lift"
      >
        <div className="flex items-center justify-between gap-3 border-b border-dashed border-ink-faint pb-1.5 text-[0.7rem] font-semibold">
          <span className="inline-flex items-center gap-1.5 opacity-70">
            <Scissors className="size-3.5" aria-hidden="true" />
            Bandelette à découper · {strip.stripWidthCm} cm
          </span>
          <span className="opacity-70">{pending ? 'Brouillon · À relire avec un adulte' : 'Préparée avec Précepteur'}</span>
        </div>

        <div className="flex gap-3">
          {/* Marge réservée au professeur (3,5 cm à l'impression). */}
          <div className="pap-teacher-margin-col flex w-[132px] shrink-0 flex-col justify-between rounded-l border-r-2 border-buoy/70 p-2 pr-2.5 text-[0.7rem]">
            <div>
              <p className="font-bold uppercase tracking-wide">Marge du prof</p>
              <p className="mt-1 leading-snug opacity-70">Pour ses remarques et sa note.</p>
            </div>
            <p className="border-t border-buoy/40 pt-1 opacity-70">{strip.leftTeacherMarginCm} cm</p>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-ink-faint/60 pb-1.5 text-[0.78rem]">
              <p className="font-bold">
                {strip.subjectLabel} · {strip.exerciseReference}
              </p>
              <p className="opacity-80">
                {strip.learnerName} · {frenchDate(strip.headerDateFormatted)}
              </p>
            </div>

            {statement && <section className="space-y-1 break-words">
              <strong>Consignes</strong>
              <p className="whitespace-pre-line">{statement}</p>
            </section>}
            {documents.map((doc,i) => doc.circle ? <figure key={i} className="break-inside-avoid">
              <strong>{doc.title}</strong>
              <svg role="img" aria-label={doc.lines.join(' ')} className="max-w-full" style={{width:2*doc.circle.radius+'cm'}} viewBox="-50 -50 100 100">
                <circle cx="0" cy="0" r="49.7" fill="none" stroke="currentColor" strokeWidth="0.6"/>
                <circle cx="0" cy="0" r="1" fill="currentColor"/>
                <path d="M0 0 H50" stroke="currentColor" strokeWidth="0.5"/>
                <text x="-3" y="-3" fill="currentColor" fontSize="7">{doc.circle.label}</text>
              </svg>
              <figcaption className="text-sm">{doc.lines.join(' ')}{doc.circle.radius > 5 && ' · Dessin réduit'}</figcaption>
            </figure> : doc.sketch ? <figure key={i} className="break-inside-avoid">
              <strong>{doc.title}</strong>
              <InlineSvgFigure svg={studyMapDrawing(doc.sketch)} description={doc.title}/>
              <figcaption className="break-words text-sm">{doc.lines.join(' ')}</figcaption>
            </figure> : doc.separate ? <p key={i} className="text-sm">À joindre · {doc.title}</p> : null)}
            <ol className="space-y-2.5 text-[0.82rem] leading-relaxed">
              {strip.formattedAnswerLines.map((item) => {
                const line = tidyStripLine(item, { verified });
                return (
                  <li key={item.stepBadge} className="space-y-0.5">
                    <p className="whitespace-pre-wrap break-words">
                      <strong>{item.stepBadge}</strong> {line.text}{' '}
                      {line.conclusion ? (
                        <span className="font-bold underline decoration-kelp decoration-2 underline-offset-2">
                          {line.conclusion}
                        </span>
                      ) : null}
                    </p>
                    {includeDraft && item.childInitialDraft.trim() ? (
                      <p className="whitespace-pre-wrap break-words pl-4 text-[0.7rem] italic opacity-65">↳ {item.childInitialDraft}</p>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            <p className="flex items-start gap-1.5 rounded border border-ink-faint/50 p-2 text-[0.66rem] leading-snug opacity-80">
              <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Trace du travail.</strong> {soberAutonomyCertificate(strip.autonomyCertificateText)}
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
