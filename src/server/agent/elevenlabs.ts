export type VoiceErrorCode = 'invalid_word' | 'disabled' | 'quota' | 'rate_limited' | 'configuration' | 'unavailable' | 'timeout' | 'settings_changed';

const MESSAGES: Record<VoiceErrorCode, string> = {
  invalid_word: 'Le texte doit contenir un mot ou un extrait anglais de 40 caractères au plus.',
  disabled: 'La préparation des voix est désactivée sur ce serveur Précepteur.',
  quota: 'Le compte du service vocal manque de crédits.',
  rate_limited: 'Le service vocal reçoit trop de demandes. Réessayez dans quelques minutes.',
  configuration: 'Le service vocal refuse la connexion de Précepteur. La personne qui gère le serveur doit vérifier la clé de ce service.',
  unavailable: 'La prononciation ne peut pas être préparée pour le moment. Réessayez plus tard.',
  timeout: 'La prononciation a été trop longue à préparer. Réessayez dans un instant.',
  settings_changed: 'Les réglages de voix ont changé depuis l’envoi de cet enregistrement. Il ne peut pas être refait à l’identique.',
};

export class VoiceError extends Error {
  readonly code: VoiceErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: VoiceErrorCode, retryAfterSeconds?: number) {
    super(MESSAGES[code]);
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.name = 'VoiceError';
  }
}

async function estQuotaHistorique(response: Response): Promise<boolean> {
  if (!response.body || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return false;
  const tailleMax = 4096;
  if (Number(response.headers.get('content-length')) > tailleMax) return false;
  const lecteur = response.body.getReader();
  const blocs: Uint8Array[] = [];
  let taille = 0;
  try {
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      taille += value.length;
      if (taille > tailleMax) return false;
      blocs.push(value);
    }
    const detail = JSON.parse(Buffer.concat(blocs, taille).toString('utf8'))?.detail;
    return [detail?.code, detail?.status].some(code => code === 'quota_exceeded' || code === 'insufficient_credits');
  } catch {
    return false;
  } finally {
    await lecteur.cancel().catch(() => undefined);
    lecteur.releaseLock();
  }
}

async function codeErreurFournisseur(response: Response): Promise<VoiceErrorCode> {
  const { status } = response;
  if ((status === 400 || status === 401) && await estQuotaHistorique(response)) return 'quota';
  await response.body?.cancel().catch(() => undefined);
  if (status === 402) return 'quota';
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'configuration';
  return 'unavailable';
}

function delaiFournisseur(response: Response): number | undefined {
  const header = response.headers.get('retry-after')?.trim();
  if (!header) return;
  const secondes = /^\d+$/u.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  if (Number.isSafeInteger(secondes) && secondes >= 0) return secondes;
}

export async function fetchVoiceBytes(requete: { text: string; language_code?: string; model_id: string; voice_settings?: Record<string, number | boolean> }, voix: string,
  cle: string, delaiMs: number, format: string, mime: string, maxBytes: number): Promise<Buffer> {
  const signal = AbortSignal.timeout(delaiMs);
  try {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voix}?output_format=${format}`, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { 'xi-api-key': cle, 'Content-Type': 'application/json', Accept: mime },
      body: JSON.stringify(requete),
    });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== mime ||
        !response.body || Number(response.headers.get('content-length')) > maxBytes) {
      const code = await codeErreurFournisseur(response);
      throw new VoiceError(code, code === 'rate_limited' ? delaiFournisseur(response) : undefined);
    }

    const lecteur = response.body.getReader();
    const morceaux: Uint8Array[] = [];
    let taille = 0;
    try {
      for (;;) {
        const { value, done } = await lecteur.read();
        if (done) break;
        taille += value.length;
        if (taille > maxBytes) {
          await lecteur.cancel();
          throw new VoiceError('unavailable');
        }
        morceaux.push(value);
      }
    } finally {
      lecteur.releaseLock();
    }
    const bytes = Buffer.concat(morceaux, taille);
    return bytes;
  } catch (erreur) {
    if (erreur instanceof VoiceError) throw erreur;
    throw new VoiceError(signal.aborted ? 'timeout' : 'unavailable');
  }
}
