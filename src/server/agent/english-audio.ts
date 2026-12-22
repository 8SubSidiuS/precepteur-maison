import { createHash } from 'node:crypto';
import { normalizeEnglishAudioWord } from '@/shared/agent/english-pronunciation';
import { fetchVoiceBytes, VoiceError as EnglishAudioError } from './elevenlabs';
import { ensureVoiceFile, readVoiceFile, type StartVoiceRequest } from './voice-cache';
export { VoiceError as EnglishAudioError, type VoiceErrorCode as EnglishAudioErrorCode } from './elevenlabs';
export { voiceGeneration as englishAudioGeneration, purgeFamilyVoices as purgeEnglishAudio } from './voice-cache';

export { normalizeEnglishAudioWord };

const VOIX_ANGLAISE = '';
const MODELE = 'eleven_flash_v2_5';
const MODELE_PHONEME = 'eleven_flash_v2';
const EMPLOIS_VERBAUX_WIND = new Set([
  'wind the string',
  'wind the thread',
  'wind the rope',
  'wind the clock',
  'wind the watch',
]);
const FORMAT = 'mp3_44100_64';
const IDENTIFIANT = /^[0-9a-f]{64}$/u;
const TAILLE_MAX = 128 * 1024;
function estMp3(bytes: Buffer) {
  return bytes.length >= 64 && bytes.length <= TAILLE_MAX &&
    (bytes.subarray(0, 3).toString('ascii') === 'ID3' ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));
}

export async function readEnglishAudio(id: string): Promise<Buffer | null> {
  if (!IDENTIFIANT.test(id)) return null;
  const bytes = await readVoiceFile(id + '.mp3', TAILLE_MAX);
  return bytes && estMp3(bytes) ? bytes : null;
}

function requetePrononciation(mot: string, historique = false) {
  const phonetique = !historique && EMPLOIS_VERBAUX_WIND.has(mot.toLowerCase());
  const texte = phonetique
    ? `<phoneme alphabet="cmu-arpabet" ph="W AY1 N D">${mot.slice(0, 4)}</phoneme>${mot.slice(4)}`
    : mot;
  return { text: texte, model_id: phonetique ? MODELE_PHONEME : MODELE, language_code: 'en' };
}

function identifiantAudio(voix: string, requete: ReturnType<typeof requetePrononciation>) {
  return createHash('sha256').update(JSON.stringify([requete.language_code, requete.model_id, FORMAT, voix, requete.text])).digest('hex');
}

export function voixAnglaise() {
  return process.env.PRECEPTEUR_ENGLISH_AUDIO_VOICE_ID?.trim() || VOIX_ANGLAISE;
}

/** Les brouillons doivent régénérer les enregistrements d’une expression dont le réglage a été corrigé. */
export function isCurrentEnglishAudioClip(mot: string, clipId: string): boolean {
  return !EMPLOIS_VERBAUX_WIND.has(mot.toLowerCase()) ||
    identifiantAudio(voixAnglaise(), requetePrononciation(mot)) === clipId;
}

/** Une réparation doit reproduire l’identifiant déjà livré avec les réglages d’origine. */
export async function ensureEnglishAudio(
  input: string,
  generationAttendue?: string,
  clipAttendu?: string,
  demarrerRequete?: StartVoiceRequest,
): Promise<string> {
  const mot = normalizeEnglishAudioWord(input);
  if (!mot) throw new EnglishAudioError('invalid_word');
  const voix = voixAnglaise();
  if (!/^[A-Za-z0-9]{20,40}$/u.test(voix)) throw new EnglishAudioError('unavailable');
  let requete = requetePrononciation(mot);
  let id = identifiantAudio(voix, requete);
  if (clipAttendu !== undefined && clipAttendu !== id) {
    // La réparation d’un cours livré reproduit seulement ses réglages et son identifiant historiques.
    requete = requetePrononciation(mot, true);
    id = identifiantAudio(voix, requete);
    if (clipAttendu !== id) throw new EnglishAudioError('settings_changed');
  }
  await ensureVoiceFile({
    id, extension: 'mp3', generation: generationAttendue, start: demarrerRequete,
    read: () => readEnglishAudio(id),
    generate: async (key, timeout) => {
      const bytes = await fetchVoiceBytes(requete, voix, key, timeout, FORMAT, 'audio/mpeg', TAILLE_MAX);
      if (!estMp3(bytes)) throw new EnglishAudioError('unavailable');
      return bytes;
    },
  });
  return id;
}
