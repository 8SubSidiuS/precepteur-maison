'use client';
import { GeographicMap } from '@/ui/geographie/GeographicMap';
import { InlineSvgFigure } from '@/ui/lecons/InlineSvgFigure';
import { studyMapDrawing } from '@/engines/lesson-visual/activities/figures';
import type { StudyMap } from '@/engines/lesson-visual/activities/schema';

const earth: StudyMap = { type: 'map', base: 'world', places: [] };

export function GlobeTool() {
  return <GeographicMap map={earth} free flat={
    <InlineSvgFigure description="Planisphère avec les contours des pays, le nord en haut." svg={studyMapDrawing(earth)} />
  } />;
}
