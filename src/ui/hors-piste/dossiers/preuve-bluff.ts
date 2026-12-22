import type { ControlledPedagogicalGlitch } from '@/engines/critical-ai/glitch-injector';

export function phrasesDeLaFiche(source: string): string[] {
  return source.split(/(?<=\.)\s+/u);
}

export function lireQuestionPreuveBluff(glitch: ControlledPedagogicalGlitch): string {
  return glitch.sourceQuestion + ' ' + glitch.sourceExcerpt;
}

export function lireBilanPreuveBluff(glitch: ControlledPedagogicalGlitch): string {
  return glitch.f6VictoryExplanation + ' ' + glitch.contradictingDocumentFact;
}
