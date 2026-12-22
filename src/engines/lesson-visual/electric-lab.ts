import type { Control, LabSetup, ResistancePosition } from './lab-recipe';
import { circle, contactRadius, label, line, noteLabel, pillBadge, svg, switchSymbol, wireArrow } from './drawing';

export type LabSettings = {
  open: readonly string[];
  reversed: readonly string[];
  resistor: ResistancePosition;
};
export const startingSettings = (s: LabSetup): LabSettings => ({
  open: s.initially_open,
  reversed: s.initially_reversed,
  resistor: s.resistor?.start ?? 'wire',
});
const nextPosition = { wire: 'series', series: 'parallel', parallel: 'wire' } as const;
const toggle = (ids: readonly string[], id: string) =>
  ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];

export function manipulate(state: LabSettings, id: Control): LabSettings {
  if (id === 'R1') return { ...state, resistor: nextPosition[state.resistor] };
  if (id.startsWith('D')) return { ...state, reversed: toggle(state.reversed, id) };
  return { ...state, open: toggle(state.open, id) };
}

export function labPartName(id: string): string {
  if (id === 'R1') return 'le frein électrique (résistance R1)';
  if (id.startsWith('L')) return `la lampe ${id}`;
  if (id.startsWith('D')) return `la diode lumineuse ${id}`;
  if (id.startsWith('M')) return `le moteur ${id}`;
  if (id.startsWith('K')) return `l’interrupteur ${id}`;
  return id;
}

export function actionLabel(state: LabSettings, id: Control) {
  if (id === 'R1')
    return {
      wire: 'Ajouter le frein R1 sur le même chemin (en série)',
      series: 'Placer le frein R1 sur un 2e chemin (en dérivation)',
      parallel: 'Retirer le frein électrique (R1)',
    }[state.resistor];
  if (id.startsWith('D')) return `Retourner la diode ${id} (inverser le sens)`;
  if (id.startsWith('K')) return `${state.open.includes(id) ? 'Fermer' : 'Ouvrir'} l’interrupteur ${id}`;
  return `${state.open.includes(id) ? 'Revisser' : 'Dévisser'} la lampe ${id}`;
}

export const lightLevels = ['Éteinte', 'Faible', 'Moyen', 'Fort'] as const;
export const motorStates = ['À l’arrêt', 'En rotation'] as const;

export function labChoiceLabel(observeId: string, rawState: string): string {
  if (observeId.startsWith('L') && rawState !== 'Éteinte') {
    return `Éclat ${rawState.toLowerCase()}`;
  }
  if (observeId.startsWith('M') && rawState === 'En rotation') {
    return 'Tourne';
  }
  return rawState;
}

export function describeLabPartState(id: string, value: string, settings: LabSettings): string {
  if (id.startsWith('L')) {
    if (settings.open.includes(id)) return `Lampe ${id} : dévissée (éteinte)`;
    return value === 'Éteinte' ? `Lampe ${id} : éteinte` : `Lampe ${id} : éclat ${value.toLowerCase()}`;
  }
  if (id.startsWith('D')) {
    const blocked = settings.reversed.includes(id);
    return `Diode ${id} : ${value.toLowerCase()} (${blocked ? 'sens bloqué, le courant ne passe pas' : 'sens passant, flèche dans le sens du courant'})`;
  }
  if (id.startsWith('M')) {
    return `Moteur ${id} : ${value === 'En rotation' ? 'tourne' : 'à l’arrêt'}`;
  }
  return `${id} : ${value}`;
}

export function labState(s: LabSetup, settings: LabSettings) {
  // Pile idéale de tension normalisée 1. Lampes identiques et moteur simplifié
  // ont une résistance de 1, R1 vaut 0,5. Une DEL passante protégée présente
  // une chute de tension de 0,2 et une résistance série de 1.
  const branches: string[][] = s.branches.map((branch) =>
    branch.flatMap((id) => (s.resistor?.near === id && settings.resistor === 'series' ? ['R1', id] : [id])),
  );
  if (s.resistor && settings.resistor === 'parallel') branches.push(['R1']);
  const states: Record<string, string> = {};
  for (const branch of branches) {
    const blocked = branch.some((id) => settings.open.includes(id) || settings.reversed.includes(id));
    const drops = branch.filter((id) => id.startsWith('D')).length * 0.2;
    const resistance = branch.reduce(
      (total, id) => total + (id.startsWith('K') ? 0 : id === 'R1' ? 0.5 : 1),
      0,
    );
    const current = blocked ? 0 : Math.max(0, 1 - drops) / resistance;
    for (const id of branch) {
      if (id.startsWith('L')) {
        const power = current * current;
        states[id] = power === 0 ? 'Éteinte' : power < 0.35 ? 'Faible' : power < 0.75 ? 'Moyen' : 'Fort';
      } else if (id.startsWith('D')) states[id] = current > 0 ? 'Allumée' : 'Éteinte';
      else if (id.startsWith('M')) states[id] = current > 0 ? 'En rotation' : 'À l’arrêt';
    }
  }
  return { branches, states, observed: states[s.observe] };
}

export function labDrawing(s: LabSetup, settings: LabSettings) {
  const { branches, states } = labState(s, settings);
  const bottom = 96 + 76 * (branches.length - 1);
  const anyFlow = branches.some((branch) => !branch.some((id) => settings.open.includes(id) || settings.reversed.includes(id)));
  const pieces = [
    noteLabel(180, 15, 'Pile (générateur G)', '#21394a', 12),
    line(14, 38, 175, 38),
    line(175, 20, 175, 56),
    line(185, 28, 185, 48),
    line(185, 38, 346, 38),
    label(157, 31, '+'),
    label(203, 31, '−'),
    line(14, 38, 14, bottom),
    line(346, 38, 346, bottom),
  ];
  if (anyFlow) {
    pieces.push(
      wireArrow(92, 38, -1),
      noteLabel(92, 30, 'courant', '#136f70', 11),
      wireArrow(268, 38, -1),
    );
  }
  branches.forEach((branch, index) => {
    const y = 96 + 76 * index;
    const blocked = branch.some((id) => settings.open.includes(id) || settings.reversed.includes(id));
    const compact = branch.length >= 3;
    let last = 14;
    branch.forEach((id, j) => {
      const x = 14 + (332 * (j + 1)) / (branch.length + 1);
      const wireOffset = id.startsWith('K') ? 16 + contactRadius : 16;
      pieces.push(line(last, y, x - wireOffset, y));
      if (!blocked && j === 0 && x - wireOffset - last >= 20) {
        pieces.push(wireArrow((last + x - wireOffset) / 2, y, 1));
      }
      pieces.push(label(x, y + 29, id));
      last = x + wireOffset;
      if (id === 'R1') {
        pieces.push(
          `<rect x="${x - 16}" y="${y - 10}" width="32" height="20" rx="2" fill="#fff7df" stroke="#21394a" stroke-width="2"/>`,
          label(x, y + 5, 'R'),
          noteLabel(x, y + 43, compact ? 'frein' : 'frein élec.', '#6b5322', 11),
        );
      } else if (id.startsWith('D')) {
        const reversed = settings.reversed.includes(id);
        const sign = reversed ? -1 : 1,
          face = x + 8 * sign,
          base = x - 8 * sign;
        const fill = states[id] === 'Allumée' ? '#e99a44' : '#fff7df';
        pieces.push(
          line(x - 16, y, x + 16, y),
          `<path d="M ${base} ${y - 9} L ${face} ${y} L ${base} ${y + 9} Z" fill="${fill}" stroke="#21394a" stroke-width="2"/>`,
          line(face, y - 10, face, y + 10),
        );
        if (reversed) {
          pieces.push(
            line(x - 4, y - 18, x + 4, y - 10, '#9b4122'),
            line(x - 4, y - 10, x + 4, y - 18, '#9b4122'),
            noteLabel(x, y + 43, 'bloquée', '#9b4122', 11),
          );
        } else {
          for (const offset of [-5, 4])
            pieces.push(
              `<path d="M ${x + offset} ${y - 11} l6 -7 m-4 0 h4 v4" fill="none" stroke="#9b5c15" stroke-width="1.8"/>`,
            );
          pieces.push(noteLabel(x, y + 43, 'passante', '#136f70', 11));
        }
      } else if (id.startsWith('K')) {
        const isOpen = settings.open.includes(id);
        pieces.push(
          ...switchSymbol(x, y, 16, isOpen),
          noteLabel(x, y + 43, isOpen ? 'ouvert' : 'fermé', isOpen ? '#9b4122' : '#136f70', 11),
        );
      } else {
        const loose = settings.open.includes(id),
          cy = loose ? y - 10 : y;
        if (!loose) pieces.push(line(x - 16, y, x + 16, y));
        const colors: Record<string, string> = {
          Éteinte: '#fffaf0',
          Faible: '#e8d199',
          Moyen: '#f6c04e',
          Fort: '#ffdc36',
          'En rotation': '#94ddc4',
        };
        pieces.push(circle(x, cy, 12, colors[states[id]] ?? '#fffaf0'));
        if (id === 'M1') {
          pieces.push(
            label(x, cy + 5, 'M'),
            noteLabel(x, y + 43, states[id] === 'En rotation' ? 'tourne' : 'arrêt', '#425b6d', 11),
          );
          if (states[id] === 'En rotation') {
            pieces.push(`<path d="M ${x - 9} ${cy - 15} A 11 11 0 0 1 ${x + 9} ${cy - 15} m -3 -2 l 3 2 l -3 2" fill="none" stroke="#136f70" stroke-width="1.8"/>`);
          }
        } else {
          pieces.push(line(x - 8, cy - 8, x + 8, cy + 8), line(x - 8, cy + 8, x + 8, cy - 8));
          const rays = lightLevels.indexOf(states[id] as (typeof lightLevels)[number]);
          for (let k = 0; k < rays; k++) {
            const dx = (k - (rays - 1) / 2) * 8;
            pieces.push(line(x + dx, cy - 15, x + dx * 1.25, cy - 19));
          }
          const lampNote = loose ? 'dévissée' : states[id] === 'Éteinte' ? 'éteinte' : compact ? states[id].toLowerCase() : `éclat ${states[id].toLowerCase()}`;
          pieces.push(noteLabel(x, y + 43, lampNote, loose ? '#9b4122' : '#425b6d', 11));
        }
      }
    });
    pieces.push(line(last, y, 346, y));
    if (!blocked && 346 - last >= 20) {
      pieces.push(wireArrow((last + 346) / 2, y, 1));
    }
    if (index < branches.length - 1) pieces.push(circle(14, y, 3, '#21394a'), circle(346, y, 3, '#21394a'));
  });
  const topology = branches.length === 1
    ? '1 seul chemin : montage en série'
    : `${branches.length} chemins séparés : montage en dérivation`;
  pieces.push(pillBadge(180, bottom + 62, topology));
  return svg(bottom + 78, pieces);
}
