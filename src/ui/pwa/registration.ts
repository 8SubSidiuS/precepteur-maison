/**
 * Fonctions pures de l'application installable : adresse du service worker, retour depuis la
 * page hors-ligne, et explication « installer ou pas » selon le navigateur. Rien ici ne touche
 * au navigateur : tout se teste sans DOM.
 */

/** Adresse du service worker. La version vient du build : une nouvelle version = un nouveau worker. */
export function swScriptUrl(version: string | undefined): string {
  const clean = (version ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  return clean ? `/sw.js?v=${clean}` : '/sw.js';
}

/**
 * Nom du repère laissé par le coupe-circuit du worker (voir `killMarkerName` dans public/sw.js,
 * test de concordance dans registration.test.ts). Présent : la page ne réenregistre pas le worker.
 */
export function killMarkerCacheName(version: string | undefined): string {
  const clean = (version ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  return `precepteur-killed-${clean || 'dev'}`;
}

/**
 * Où revenir depuis la page hors-ligne (`?retour=`). Uniquement un chemin de l'application :
 * jamais une autre adresse, jamais une route d'API, jamais la page hors-ligne elle-même.
 */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || raw.length > 300) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\u0000-\u001f\\]/.test(raw)) return '/';
  try {
    const url = new URL(raw, 'https://precepteur.invalid');
    if (url.origin !== 'https://precepteur.invalid') return '/';
    const path = url.pathname;
    if (path === '/hors-ligne' || path.startsWith('/hors-ligne/')) return '/';
    if (path === '/api' || path.startsWith('/api/')) return '/';
    return path + url.search;
  } catch {
    return '/';
  }
}

export type BrowserId = 'edge' | 'chrome' | 'firefox' | 'safari' | 'opera' | 'other';
export type PlatformId = 'windows' | 'mac' | 'ios' | 'android' | 'linux' | 'other';

export function detectBrowser(userAgent: string): BrowserId {
  if (/\bEdg(?:e|A|iOS)?\//.test(userAgent)) return 'edge';
  if (/\bOPR\/|\bOpera\b/.test(userAgent)) return 'opera';
  if (/\bFirefox\/|\bFxiOS\//.test(userAgent)) return 'firefox';
  if (/\bChrome\/|\bCriOS\//.test(userAgent)) return 'chrome';
  if (/\bSafari\//.test(userAgent)) return 'safari';
  return 'other';
}

export function detectPlatform(userAgent: string): PlatformId {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (/Windows/.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'mac';
  if (/Linux|X11/.test(userAgent)) return 'linux';
  return 'other';
}

export interface InstallEnvironment {
  userAgent: string;
  /** L'application tourne déjà dans sa propre fenêtre (display-mode standalone). */
  standalone: boolean;
  /** Le navigateur a proposé l'installation (`beforeinstallprompt`), et elle n'a pas encore été utilisée. */
  canPrompt: boolean;
  /** Adresse sécurisée (https ou localhost). */
  secure: boolean;
  /** Le navigateur sait faire des service workers. */
  workerSupported: boolean;
  /** `navigator.maxTouchPoints` : un iPad récent se présente comme un Mac, seul l'écran tactile le trahit. */
  touchPoints?: number;
}

export type InstallAdvice =
  | { state: 'installed' }
  | { state: 'prompt' }
  | { state: 'manual'; steps: string; note?: string; title?: string }
  | { state: 'unavailable'; reason: string };

/** Où retrouver une application déjà installée : le menu Démarrer n'existe que sous Windows. */
function alreadyInstalledNote(platform: PlatformId): string {
  const where =
    platform === 'windows'
      ? 'le menu Démarrer ou la barre des tâches'
      : platform === 'mac'
        ? 'le Dock ou le dossier Applications'
        : 'le menu des applications';
  return `Si ce menu ne propose rien, Précepteur est peut-être déjà installé : ouvrez-le depuis ${where}.`;
}

/** Le système, avec l'iPad qui demande le « site pour ordinateur » (il se déclare Mac) reconnu à son écran tactile. */
function platformOf(env: Pick<InstallEnvironment, 'userAgent' | 'touchPoints'>): PlatformId {
  const detected = detectPlatform(env.userAgent);
  return detected === 'mac' && (env.touchPoints ?? 0) > 1 ? 'ios' : detected;
}

/**
 * Comment le parent appelle ce qu'il tient en main : « cet ordinateur » (le portable de la maison, le cas d'origine), mais
 * « cet appareil » sur un iPad, un iPhone ou un téléphone Android : « Installer Précepteur sur cet ordinateur » y serait faux.
 */
export function installDeviceWord(env: Pick<InstallEnvironment, 'userAgent' | 'touchPoints'>): 'cet ordinateur' | 'cet appareil' {
  const platform = platformOf(env);
  return platform === 'ios' || platform === 'android' ? 'cet appareil' : 'cet ordinateur';
}

/** Ce qu'on dit au parent : installer d'un clic, installer à la main, ou pourquoi ce n'est pas possible. */
export function describeInstall(env: InstallEnvironment): InstallAdvice {
  if (env.standalone) return { state: 'installed' };
  if (!env.secure) {
    return {
      state: 'unavailable',
      reason: 'Pour installer Précepteur, ouvrez-le avec son adresse qui commence par « https:// ».',
    };
  }
  if (env.canPrompt) return { state: 'prompt' };

  const browser = detectBrowser(env.userAgent);
  // iPadOS demande le « site pour ordinateur » : son navigateur se déclare Mac, mais un Mac n'a pas d'écran tactile.
  const platform = platformOf(env);

  if (platform === 'ios') {
    return {
      state: 'manual',
      // Safari n'a jamais de bouton « Installer » : « pour l'instant » laisserait croire qu'il va arriver.
      title: 'Sur iPad et iPhone, l’installation se fait depuis Safari',
      // L'application installée a son propre stockage : elle démarre sans les données de Safari (voir « Sauvegarde » dans les Réglages).
      steps:
        'L’application installée démarre vide, sans le travail déjà fait dans Safari. Faites d’abord un fichier de sauvegarde (Réglages › Sauvegarde) : il servira à retrouver ce travail. Ensuite, touchez le bouton « Partager » de Safari, puis « Sur l’écran d’accueil ».',
    };
  }
  // Firefox sur Android sait installer (menu « ⋮ » puis « Installer ») ; c'est sur ordinateur qu'il ne le sait pas.
  if (browser === 'firefox' && platform === 'android') {
    return {
      state: 'manual',
      title: 'Sur Android, l’installation se fait depuis le menu de Firefox',
      steps: 'Ouvrez le menu « ⋮ » de Firefox, puis « Installer ».',
      note: alreadyInstalledNote(platform),
    };
  }
  if (browser === 'firefox') {
    return {
      state: 'unavailable',
      reason:
        'Sur ordinateur, Précepteur ne s’installe pas depuis Firefox. Pour l’installer, ouvrez cette page dans Edge ou Chrome. Sinon, vous pouvez continuer dans Firefox.',
    };
  }
  if (!env.workerSupported) {
    return {
      state: 'unavailable',
      reason: 'Ce navigateur ne permet pas d’installer l’application. Ouvrez cette page dans Edge ou Chrome.',
    };
  }
  if (platform === 'android' && (browser === 'chrome' || browser === 'edge')) {
    return {
      state: 'manual',
      steps: 'Ouvrez le menu « ⋮ » du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
      note: alreadyInstalledNote(platform),
    };
  }
  if (browser === 'edge') {
    return {
      state: 'manual',
      steps: 'Dans Edge, ouvrez le menu « … » en haut à droite, puis « Applications » et « Installer ce site en tant qu’application ».',
      note: alreadyInstalledNote(platform),
    };
  }
  if (browser === 'chrome') {
    return {
      state: 'manual',
      steps:
        'Dans Chrome, cliquez sur l’icône d’installation, à droite de la barre d’adresse. Si elle n’y est pas, ouvrez le menu « ⋮ ». Choisissez « Diffuser, enregistrer et partager », puis « Installer la page en tant qu’application ».',
      note: alreadyInstalledNote(platform),
    };
  }
  if (browser === 'safari') {
    return {
      state: 'manual',
      // Sans titre, l'écran disait « pour l'instant » : Safari sur Mac n'aura pas de bouton « Installer », c'est le menu « Fichier ».
      title: 'Sur Mac, l’installation se fait depuis le menu « Fichier » de Safari',
      steps: 'Dans Safari, ouvrez le menu « Fichier », puis « Ajouter au Dock ».',
    };
  }
  return {
    state: 'unavailable',
    reason:
      platform === 'android'
        ? 'Ce navigateur ne propose pas l’installation. Sur Android, ouvrez cette page dans Chrome ou Edge.'
        : 'Ce navigateur ne propose pas l’installation. Sur ordinateur, ouvrez cette page dans Edge ou Chrome.',
  };
}
