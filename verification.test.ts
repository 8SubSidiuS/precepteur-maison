import { orbitalSpeed } from '@/ui/cosmos/galaxies/RotationEvidence';
import { sceneArt } from '@/ui/cosmos/layers';
import { sketch } from '@/ui/cosmos/QuestionPainting';
import { skyQuestions } from '@/ui/cosmos/questionCatalogue';
import { expect, it } from 'vitest';
import { getInitialValidatedGenome } from '@/ai/genome-loader';
import { createNeutralProgressState } from '@/stores/seeds/neutral';
import { readingUnits } from '@/shared/agent/reading-voice';
import { choiceIssue } from '@/shared/agent/question-integrity';
import { readSyncConfig } from '@/server/sync/config';
import { safeShort } from '@/shared/agent/geometry-data';
it('démarre sans famille ni historique',()=>{
  const s=createNeutralProgressState();
  expect(s.importedLessons).toEqual([]);
  expect(s.ferryHoldMissions).toEqual([]);
  expect(s.echo20sCatalog).toEqual([]);
  expect(getInitialValidatedGenome().passions_20_80_policy.active_passions).toEqual([]);
});
it('la synchronisation reste optionnelle',()=>expect(readSyncConfig({}).enabled).toBe(false));
it('respecte la langue du mot cité',()=>expect([...readingUnits('Le mot anglais « school ».')]).toContainEqual({sentence:'school',language:'en'}));
it('signale un corrigé incohérent',()=>expect(choiceIssue('Calcule 27 − 8.',['21'],['19','25'])).toBeTruthy());
it('conserve le bon calcul',()=>expect(safeShort('Calcule 27 − 8.','Calcule 27 + 8.')).toBe('Calcule 27 − 8.'));

it('la simulation garde une référence moins rapide à rayon constant',()=>{
  for (const r of [20,30]) {
    expect(orbitalSpeed(r,false)).toBeGreaterThan(0);
    expect(orbitalSpeed(r,true)).toBeGreaterThan(orbitalSpeed(r,false));
  }
});
it('présente un schéma et une explication par sujet sans téléchargement',()=>{
  for(const item of Object.values(skyQuestions)) {
    const {src,caption}=sketch(item.art);
    expect(src.startsWith('data:image/svg+xml')).toBe(true);
    expect(caption.length).toBeGreaterThan(25);
  }
});

it('conserve les objets à repérer sur les schémas',()=>{
  for (const name of ['seau','nuage','noyau','jets','station-exterieure','spirale','andromede']) {
    expect(sceneArt(name)).toMatch(/^data:image\/svg\+xml/);
  }
});

it('propose au moins dix couvertures différentes par matière sur cet appareil', async () => {
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { collegeSubjects } = await import('@/shared/agent/college-subjects');
  const { chapterCovers, lessonCovers } = await import('@/shared/lesson-covers');
  for (const subject of collegeSubjects) {
    const sample = chapterCovers(subject).map((_, index) => ({ id: String(index), subject, chapter: 'Chapitre ' + index }));
    const ids = [...lessonCovers(sample).values()];
    const hashes = ids.map(id => createHash('sha256').update(readFileSync('public/illustrations/gouache-v1/' + id + '.webp')).digest('hex'));
    expect(new Set(hashes).size, subject).toBeGreaterThanOrEqual(10);
  }
});
