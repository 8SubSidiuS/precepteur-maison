/**
 * Verbes du 2e groupe : -ir avec « -issant » (finir, choisir, grandir…). Ils se conjuguent tous pareil.
 * Seuls les verbes de cette liste sont reconnus : un autre verbe en -ir peut être du 3e groupe.
 */

import type { VerbSpec } from './types';

/** Verbes du 2e groupe courants à l'école (les infinitifs en -ir qui font « -issons »). */
export const GROUP2_VERBS: readonly string[] = [
  'finir', 'choisir', 'grandir', 'réussir', 'remplir', 'applaudir', 'bâtir', 'réfléchir', 'grossir', 'maigrir',
  'agir', 'obéir', 'désobéir', 'punir', 'saisir', 'rougir', 'vieillir', 'démolir', 'établir', 'guérir',
  'nourrir', 'ralentir', 'rafraîchir', 'réunir', 'unir', 'accomplir', 'avertir', 'définir', 'éclaircir',
  'embellir', 'enrichir', 'fleurir', 'garantir', 'jaillir', 'mincir', 'mûrir', 'pâlir', 'rajeunir', 'atterrir',
  'bondir', 'brunir', 'durcir', 'envahir', 'fournir', 'franchir', 'gémir', 'investir', 'raccourcir', 'ramollir',
  'rétrécir', 'rétablir', 'rôtir', 'salir', 'surgir', 'trahir', 'vomir', 'blanchir', 'noircir', 'verdir',
  'jaunir', 'obscurcir', 'affaiblir', 'approfondir', 'compatir', 'convertir', 'divertir', 'fléchir', 'frémir',
  'languir', 'meurtrir', 'pourrir', 'resplendir', 'subir', 'périr', 'ensevelir', 'engloutir', 'engourdir',
  'étourdir', 'abolir',
  // Les verbes des consignes et des leçons de 6e : « arrondis », « agrandis », « réagis »…
  'arrondir', 'agrandir', 'aboutir', 'réagir', 'rugir', 'élargir', 'amincir', 'adoucir', 'alourdir', 'assombrir', 'assouplir',
  'aplatir', 'affermir', 'bannir', 'rebondir', 'ternir', 'polir', 'munir', 'mollir', 'éblouir', 'hennir', 'bénir', 'assainir',
  'anéantir', 'assortir', 'brandir', 'chérir', 'dégourdir', 'dépérir', 'flétrir', 'garnir', 'mugir', 'jouir', 'réjouir', 'ahurir',
  'sévir', 'tiédir', 'vagir', 'accroupir',
  // Les verbes des contes et des dictées (« le cri retentit », « elle se blottit », « il s'évanouit », « ils gravirent la colline »).
  'retentir', 'blottir', 'évanouir', 'enfouir', 'gravir', 'ravir', 'refroidir', 'épaissir', 'emplir', 'assouvir', 'raidir', 'moisir',
  'faiblir', 'tarir', 'avilir', 'attendrir', 'abrutir', 'ébahir', 'blêmir', 'bleuir', 'enlaidir', 'effleurir', 'fraîchir', 'roussir',
  'vernir', 'amortir', 'amerrir', 'alunir', 'assagir', 'aguerrir', 'ennoblir', 'épanouir', 'abasourdir', 'rosir', 'dégarnir',
];

/** Fiche d'un verbe du 2e groupe : « finir » → finis, finissons, finissais, finirai, finis (passé simple), fini. */
export function buildGroup2(inf: string): VerbSpec {
  const b = inf.slice(0, -2); // « fin »
  return {
    inf,
    group: 2,
    aux: 'avoir',
    pp: `${b}|i`,
    pres: [`${b}|is`, `${b}|is`, `${b}|it`, `${b}|issons`, `${b}|issez`, `${b}|issent`],
    imp: Array(6).fill(`${b}iss`),
    fut: inf,
    ps: [`${b}|is`, `${b}|is`, `${b}|it`, `${b}|îmes`, `${b}|îtes`, `${b}|irent`],
    imper: [`${b}|is`, `${b}|issons`, `${b}|issez`],
    notes: [
      {
        tense: 'present',
        text: `Au pluriel, on ajoute -iss- : nous ${b}issons, ils ${b}issent.`,
      },
      { tense: 'imparfait', text: `À l’imparfait, on garde -iss- à toutes les personnes : il ${b}issait.` },
    ],
    verified: true,
  };
}
