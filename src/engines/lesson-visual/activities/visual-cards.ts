import { z } from 'zod';
import { text } from '@/shared/agent/plain-text';

const line = (length: number) => text(length).regex(/^[^\p{Cc}]+$/u);
const integer = (min: number, max: number) => z.number().int().min(min).max(max);

// The author supplies the values, never SVG, CSS, executable code or URLs.
export const cardGraphic = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fraction'), parts: integer(2, 12), filled: integer(0, 12) }).strict()
    .refine(g => g.filled <= g.parts, 'Le nombre de parts coloriées dépasse le nombre de parts.'),
  z.object({ type: z.literal('clock'), hour: integer(0, 11), minute: integer(0, 59) }).strict()
    .describe('Cadran de 12 heures. Utiliser 0 pour midi ou minuit.'),
  z.object({ type: z.literal('angle'), degrees: integer(5, 180) }).strict(),
  z.object({ type: z.literal('rhythm'), beats: z.array(z.enum(['hit', 'rest'])).min(2).max(8) }).strict()
    .refine(g => g.beats.includes('hit'), 'Prévoir au moins une pulsation jouée.'),
  z.object({ type: z.literal('route'), moves: z.array(z.enum(['up', 'right', 'down', 'left'])).min(1).max(6) }).strict()
    .refine(g => {
      let x = 0, y = 0;
      const seen = new Set(['0,0']);
      for (const move of g.moves) {
        const [dx, dy] = directions[move];
        x += dx; y += dy;
        const key = x + ',' + y;
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    }, 'Choisir un trajet qui ne repasse pas par la même case.'),
  z.object({ type: z.literal('composition'), horizon: integer(20, 80), sun: integer(10, 90) }).strict()
    .describe('Paysage schématique. Hauteur de l’horizon depuis le haut et position horizontale du soleil en pourcentage.'),
]);

export const directions = { up: [0,-1], down: [0,1], left: [-1,0], right: [1,0] } as const;

const card = z.object({
  clue: line(96).describe('Observation ou phrase à étudier, sans le nom à retrouver.'),
  focus: line(36).optional().describe('Fragment exact et unique de la phrase à souligner.'),
  graphic: cardGraphic.optional(),
  label: line(40).describe('Étiquette attendue. Réutilisable pour classer plusieurs cas.'),
  explanation: line(150).describe('Pourquoi ce choix convient. Visible en cours et seulement après réussite en exercice.'),
}).strict().refine(c => !c.focus || (c.clue.includes(c.focus) && c.clue.indexOf(c.focus) === c.clue.lastIndexOf(c.focus)),
  { path: ['focus'], message: 'Le fragment à souligner doit apparaître une seule fois dans la phrase.' });

const canonical = (s: string) => s.normalize('NFC').replace(/\s+/gu, ' ').toLocaleLowerCase('fr');
export const visualCards = z.object({
  type: z.literal('visual_cards'),
  cards: z.array(card).min(2).max(6),
}).strict().superRefine(({ cards }, ctx) => {
  const identities = new Set<string>();
  const labels = new Map<string, string>();
  cards.forEach(({ clue, focus, graphic, label }, i) => {
    const key = JSON.stringify([canonical(clue), focus && canonical(focus), graphic]);
    if (identities.has(key)) ctx.addIssue({ code: 'custom', path: ['cards', i], message: 'Deux fiches auraient le même indice visible.' });
    identities.add(key);
    const name = canonical(label);
    if (labels.has(name) && labels.get(name) !== label) ctx.addIssue({
      code: 'custom', path: ['cards', i, 'label'], message: 'Écrire une même catégorie de la même façon sur chaque fiche.',
    });
    labels.set(name, label);
  });
  if (labels.size < 2) ctx.addIssue({ code: 'custom', path: ['cards'], message: 'Prévoir au moins deux étiquettes différentes.' });
});

export type VisualCards = z.infer<typeof visualCards>;
export type VisualCard = VisualCards['cards'][number];
export type CardGraphic = z.infer<typeof cardGraphic>;

export function cardChoices(activity: VisualCards) {
  return [...new Set(activity.cards.map(c => c.label))].sort((a, b) => a.localeCompare(b, 'fr'));
}

// Describe what is visible, not the label to choose.
export function graphicDescription(g: CardGraphic): string {
  switch (g.type) {
    case 'fraction': return 'Une bande de ' + g.parts + ' parts égales. Nombre de parts hachurées : ' + g.filled + '.';
    case 'clock': return 'Grande aiguille sur la graduation ' + g.minute + ' des minutes. Petite aiguille ' +
      (g.minute ? 'entre ' + (g.hour || 12) + ' et ' + (g.hour + 1) : 'sur le ' + (g.hour || 12)) + '.';
    case 'angle': return 'Ouverture de ' + g.degrees + ' degrés depuis la demi-droite horizontale.';
    case 'rhythm': return g.beats.map(beat => beat === 'hit' ? 'frappe' : 'silence').join(', ') + '.';
    case 'route': return 'Depuis le départ, une case par flèche. ' +
      g.moves.map(move => ({ up: 'haut', right: 'droite', down: 'bas', left: 'gauche' })[move]).join(', ') + '.';
    case 'composition': return 'L’horizon est à ' + g.horizon + ' % de la hauteur depuis le haut. Le soleil est à ' + g.sun + ' % de la largeur depuis la gauche.';
  }
}
