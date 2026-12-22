import type { ImageAnswer } from './image-work';
import type { ImageContent } from './study-image';

export const visualReviewGuide =
  'Pour relire une production visuelle que le parent joint dans la conversation, distinguer le document à étudier de la production de l’élève. Examiner les pixels et les marques de la version choisie. Citer un détail visible et sa position, puis le relier à un critère fourni. Si une preuve manque ou si la photo est illisible, le préciser et demander ce qui permettrait de la vérifier. Poser une seule question qui aide à réviser. Laisser au parent le choix du retour et de l’évaluation.';

export function visualReviewRequest(
  title: string,
  instruction: string,
  criteria: ImageContent['review_prompts'],
  answer: ImageAnswer,
  version: number
) {
  const marks = answer.marks.map((m, i) => {
    const paired = ['area', 'circle', 'arrow', 'link'].includes(m.kind);
    const label = {
      point: 'point',
      area: 'cadre',
      circle: 'cercle',
      arrow: 'flèche',
      link: 'liaison',
      label: 'étiquette',
    }[m.kind];
    return (
      i +
      1 +
      '. ' +
      label +
      ' à ' +
      m.x +
      ' %, ' +
      m.y +
      ' %' +
      (paired ? ' jusqu’à ' + m.endX + ' %, ' + m.endY + ' %' : '') +
      ' · ' +
      m.note
    );
  });
  return [
    'Aide-moi à relire cette copie, version ' + version + '.',
    'Document étudié · ' + title,
    'Consigne donnée · ' + instruction,
    'Critères de relecture · ' +
      (criteria?.map((p) => p.criterion).join(' / ') ||
        'Désigner un indice observable et expliquer ce qu’il permet de comprendre.'),
    ...marks,
    'Explication écrite par l’élève · ' + (answer.reason || 'Aucun texte remis.'),
    'Les positions sont mesurées depuis le coin supérieur gauche du document entier.',
    answer.paper
      ? 'La photo de la copie et le document étudié sont deux pièces distinctes.'
      : 'Les repères numérotés décrivent le travail à l’écran sur le document étudié.',
    visualReviewGuide,
  ].join('\n');
}
