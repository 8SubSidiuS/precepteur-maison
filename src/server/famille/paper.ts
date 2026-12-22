import { lessonInstruction, missingLessonContext } from './lesson-correction';
import sharp from 'sharp';
import type { Draft } from '@/server/agent/storage';
import { paperWithContext, paperTask, paperVisualTask, type PaperTarget } from '@/shared/paper';
import { explicitAiBan, lessonAiBan } from '@/shared/homeworkAnswer';

// Seule la consigne de cette édition publiée sort de l'application avec le cadrage.
export function paperInstruction(target: PaperTarget, draft: Draft) {
  if ('missionId' in target) {
    const m = draft.delivery?.mission;
    const step = m?.steps.find((s) => s.stepNumber === target.step);
    return m && step && paperTask(m, step);
  }
  const lesson = draft.delivery?.lesson;
  if (
    !lesson ||
    (lesson.contentRevision ?? 0) !== target.revision ||
    lessonAiBan(lesson)
  )
    return;
  if (typeof target.question !== 'number') {
    const question = lessonInstruction(target, lesson);
    if (!question || explicitAiBan(question)) return;
    return missingLessonContext(target,question,lesson) ? paperWithContext(question) : question;
  }
  return paperVisualTask(lesson.stopovers.find((s) => s.stopoverNumber === target.question)?.visual);
}

// Le navigateur n'est pas une frontière de confiance. Décoder une image bornée,
// retirer EXIF, profils, miniatures et tout contenu ajouté après le JPEG.
export async function paperJpeg(uri: string) {
  try {
    const input = Buffer.from(uri.slice('data:image/jpeg;base64,'.length), 'base64');
    const pipeline = sharp(input, { limitInputPixels: 1500 * 1500, failOn: 'warning' });
    const { format, width, height, pages } = await pipeline.metadata();
    if (
      format !== 'jpeg' ||
      (pages ?? 1) !== 1 ||
      Math.min(width, height) < 120 ||
      Math.max(width, height) > 1500
    )
      return;
    const output = await pipeline.autoOrient().jpeg({ quality: 85 }).toBuffer();
    if (output.length <= 430000) return output.toString('base64');
  } catch {
    /* Ne jamais journaliser de données de copie. */
  }
}
