import { cropPhoto, photograph, rotateFrame, rotatedPreview, type Framing } from '../lecons/photograph';
import { randomToken, sealPhoto } from './transport';

const match = /^#([a-zA-Z0-9_-]{43})\.([a-zA-Z0-9_-]{43})(\.d)?$/.exec(location.hash);
history.replaceState(null, '', location.pathname);
let writer = match?.[1] ?? '';
let key = match?.[2] ?? '';
const homework = !!match?.[3];
let claim = '',
  ticket: string | null = null,
  step = 0;
let sending = false;
let original = '',
  image = '',
  turns = 0;
const panel = document.querySelector('main')!;
const css = document.createElement('style');
css.textContent = `
*{box-sizing:border-box}
body{margin:0;color:#163448;background:#f5f3ea;font:17px/1.4 system-ui,sans-serif}
main{width:min(100%,520px);margin:auto;padding:max(14px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom))}
header{display:flex;align-items:center;justify-content:space-between;color:#115e57;font-weight:700}
b{background:#deede5;padding:6px 12px;border-radius:20px;font-size:15px;letter-spacing:1px}
h1{font-size:clamp(24px,6.6vw,32px);line-height:1.15;letter-spacing:-.03em;margin:18px 0 6px}
p{margin:8px 0 12px}
#stage{color:#116959;font-weight:650;font-size:15px;margin-top:0}
#pick{padding-top:6px}
#pick svg{width:24px;vertical-align:middle;margin-right:8px}
#pick .small{margin-top:16px}
button{color:#143d49;border:1px solid #aebfb9;border-radius:14px;background:white;padding:10px 6px;min-height:48px;width:100%;font:inherit;font-weight:650;cursor:pointer;margin-top:8px}
.primary{color:white;background:#116959;border-color:#116959}
button:disabled{opacity:.52;cursor:default}
.small{color:#455c69;font-size:15px}
figure{margin:0 auto;width:fit-content;max-width:100%;position:relative;overflow:hidden;border-radius:8px}
img{display:block;max-height:clamp(140px,calc(100dvh - 465px),45dvh);max-width:100%}
#box{position:absolute;inset:0;border:2px solid #0a6;box-shadow:0 0 0 1000px #001a}
.grid,#ranges{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
label{display:flex;gap:10px;align-items:center;min-height:44px}
#ranges label{display:block;min-width:0;font-size:15px;font-weight:600}
input[type=range]{display:block;margin:0;height:36px;width:100%;min-width:0;accent-color:#116959}
input[type=checkbox]{width:24px;height:24px;flex:none;accent-color:#116959;margin:0}
#confirm{margin:14px 0 8px}
#notice:not(:empty){border-radius:12px;padding:12px;background:#fff0cd}
#notice[data-tone=info]:not(:empty){background:#deede5;color:#134b42}
#notice:empty{margin:0}
#notice[data-tone=success]{background:transparent;padding:0;line-height:1.6}
main:has(#notice[data-tone=success]) h1:before{content:'✓';display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:#116959;color:white;margin:32px 0 16px}
fieldset{border:0;padding:0;margin:0;min-width:0}
@media(max-height:710px){h1{margin-top:10px}#tools .small{margin:6px 0}#check .small{margin-bottom:0}}
[hidden]{display:none!important}
`;
document.head.append(css);
panel.innerHTML = `
<header>Précepteur <b id="tag" hidden></b></header>
<h1 id="title">Photo de la feuille</h1>
<p id="stage" hidden></p>
<p id="notice" role="status">Connexion à l’ordinateur…</p>
<fieldset id="work" hidden>
  <div id="pick">
    <p>Pose la feuille à plat, sous une bonne lumière.</p>
    <p><strong>Cadre une seule réponse</strong> avec les mesures et la légende. Laisse les noms et les visages hors de la photo.</p>
    <input hidden id="camera" type="file" capture="environment" accept="image/jpeg,image/png,image/webp">
    <input hidden id="album" type="file" accept="image/jpeg,image/png,image/webp">
    <button id="take" class="primary"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 8q0-2 2-2h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2Z"/><circle cx="12" cy="13" r="4"/></svg>Prendre une photo</button>
    <button id="choose">Choisir une photo</button>
    <p class="small">Vérifie que le code en haut est le même que sur l’ordinateur. Garde cette page ouverte.</p>
  </div>
  <div id="preview" hidden>
    <figure><img id="photo" alt="Feuille à vérifier"><div id="box" hidden></div></figure>
    <div id="tools" hidden>
      <p class="small">Déplace les curseurs. Tu garderas la partie claire.</p>
      <div id="ranges"></div>
      <div class="grid"><button id="rotate">Tourner de 90°</button><button id="undo">Annuler</button></div>
      <button class="primary" id="apply">Garder ce cadrage</button>
    </div>
    <div id="check">
      <div class="grid"><button id="crop">Recadrer ou tourner</button><button id="retry">Changer de photo</button></div>
      <label id="confirm"><input type="checkbox" id="safe">Seul l’exercice est visible, sans nom, visage ni information personnelle.</label>
      <p class="small">Codex va corriger ta feuille. Codex est une intelligence artificielle de l’entreprise OpenAI. OpenAI recevra la photo et la consigne. Précepteur garde les conseils, mais pas la photo.</p>
      <button class="primary" disabled id="send">Envoyer à Codex</button>
    </div>
  </div>
</fieldset>`;
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const work = el('work') as HTMLFieldSetElement;
const picture = el('photo') as HTMLImageElement;
const hint = (message: string, tone: 'info' | 'success' | 'warning' = 'warning') => {
  el('notice').dataset.tone = tone;
  el('notice').textContent = message;
  if (message) window.scrollTo(0, 0);
};
const update = () => {
  (el('send') as HTMLButtonElement).disabled = !input('safe').checked;
};
function clear() {
  original = image = '';
  picture.removeAttribute('src');
  input('safe').checked = false;
  update();
}
function end(title: string, text: string) {
  clear();
  writer = key = claim = '';
  ticket = null;
  el('stage').hidden = true;
  work.hidden = true;
  el('title').textContent = title;
  hint(text, title === 'Photo envoyée' ? 'success' : 'info');
}
function expired() {
  end(
    'Code fermé ou déjà utilisé',
    'Si aucune photo n’est arrivée, affiche un nouveau QR code sur l’ordinateur.',
  );
}

async function post(data: object) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const reply = await fetch('/api/photo-feuille', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (reply.status === 410) {
      if (homework && step) end('Téléphone déconnecté', 'Il n’est plus relié au devoir. Tu peux fermer cette page.');
      else expired();
      return;
    }
    if (!reply.ok) throw reply.status;
    return (await reply.json()) as { ticket?: string | null; step?: number };
  } finally {
    clearTimeout(timer);
  }
}
function showPhoto() {
  input('safe').checked = false;
  update();
  el('pick').hidden = !!image;
  el('preview').hidden = !image;
  el('tools').hidden = el('box').hidden = true;
  el('check').hidden = false;
  if (image) picture.src = image;
  el('title').textContent = image ? 'Vérifie la photo' : 'Photo de la feuille';
  hint('');
  window.scrollTo(0, 0);
}
async function busy(message: string, task: () => Promise<void>) {
  if (work.disabled) return;
  work.disabled = true;
  hint(message, 'info');
  try {
    await task();
  } catch (e) {
    hint(
      e instanceof Error && !(e instanceof DOMException) && e.message
        ? e.message
        : 'Je n’arrive pas à ouvrir cette photo. Essaie avec une autre photo.',
    );
  } finally {
    work.disabled = false;
  }
}
for (const [button, field] of [
  ['take', 'camera'],
  ['choose', 'album'],
]) {
  let atOpen: string | null | undefined;
  el(button).onclick = () => {
    atOpen = ticket;
    input(field).click();
  };
  input(field).onchange = () => {
    const file = input(field).files?.[0];
    input(field).value = '';
    const expected = atOpen === undefined ? ticket : atOpen;
    atOpen = undefined;
    if (!file || !writer) return;
    if (homework && (!ticket || ticket !== expected)) {
      hint('L’étape a changé. Reprends une photo pour la nouvelle étape.');
      return;
    }
    void busy('Je vérifie la netteté…', async () => {
      const next = await photograph(file);
      if (!writer || ticket !== expected) return;
      original = image = next;
      showPhoto();
    });
  };
}
let crop: Framing = { left: 0, right: 0, top: 0, bottom: 0 };
const sides = { left: 'Gauche', right: 'Droite', top: 'Haut', bottom: 'Bas' };
el('crop').onclick = () => {
  picture.src = original;
  turns = 0;
  el('title').textContent = 'Ajuste le cadre';
  hint('');
  el('tools').hidden = el('box').hidden = false;
  el('check').hidden = true;
  el('ranges').replaceChildren();
  crop = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const name of Object.keys(sides) as (keyof Framing)[]) {
    const label = document.createElement('label');
    const text = document.createElement('span');
    label.append(text);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '40';
    slider.value = '0';
    slider.id = 'edge-' + name;
    slider.oninput = () => {
      text.textContent = sides[name] + ' · ' + slider.value + ' %';
      crop[name] = Number(slider.value);
      el('box').style[name] = slider.value + '%';
    };
    label.append(slider);
    el('ranges').append(label);
    slider.dispatchEvent(new Event('input'));
  }
  window.scrollTo(0, 0);
};
el('rotate').onclick = () =>
  busy('', async () => {
    const expected = ticket;
    const next = (turns + 1) % 4;
    const preview = await rotatedPreview(original, next);
    if (!writer || ticket !== expected) return;
    turns = next;
    picture.src = preview;
    const rotated = rotateFrame(crop, 1);
    for (const name of Object.keys(sides) as (keyof Framing)[]) {
      const slider = input('edge-' + name);
      slider.value = String(rotated[name]);
      slider.dispatchEvent(new Event('input'));
    }
  });
el('apply').onclick = () =>
  busy('Je recadre la photo…', async () => {
    const expected = ticket;
    const next = await cropPhoto(original, rotateFrame(crop, -turns), turns);
    if (!writer || ticket !== expected) return;
    image = next;
    showPhoto();
  });
el('undo').onclick = showPhoto;
el('retry').onclick = () => {
  clear();
  showPhoto();
};
input('safe').onchange = update;

function waiting(sent: boolean) {
  clear();
  ticket = null;
  work.hidden = true;
  el('stage').textContent = 'Téléphone relié au devoir';
  el('title').textContent = sent ? 'Photo envoyée' : 'En attente de la prochaine photo';
  hint(
    (sent ? 'La correction va apparaître sur l’ordinateur. ' : '') +
      'Garde cette page ouverte. À la prochaine étape, clique sur « Vérifier ma feuille en photo » sur l’ordinateur.',
    sent ? 'success' : 'info',
  );
}

el('send').onclick = () =>
  busy('Envoi à l’ordinateur…', async () => {
    if (!writer || !image || !input('safe').checked || (homework && !ticket)) return;
    sending = true;
    try {
      const current = ticket;
      const encrypted = await sealPhoto(image, key, current ?? undefined);
      if (!writer || current !== ticket) return;
      const sent = await post({
        ...(current ? { claim, ticket: current } : { writer }),
        confirmed: true,
        encrypted,
      });
      if (!sent || !writer) return;
      if (homework) waiting(true);
      else end('Photo envoyée', 'Regarde l’ordinateur pour suivre la correction. Tu peux fermer cette page.');
    } catch (e) {
      if (e === 409 && homework) {
        waiting(false);
        hint('La photo n’est pas partie : l’ordinateur n’attend plus cette étape. Regarde l’étape affichée sur l’ordinateur avant de reprendre une photo.');
      } else
        hint('Je ne sais pas si la photo est partie. Regarde d’abord l’ordinateur. Si elle n’est pas arrivée, réessaie.');
    } finally {
      sending = false;
    }
  });

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function followHomework() {
  claim = randomToken();
  let joined = false,
    failures = 0;
  while (writer) {
    if (sending || document.hidden) {
      await delay(750);
      continue;
    }
    const before = ticket;
    try {
      const state = await post(joined ? { claim, after: before } : { writer, claim });
      if (!writer || !state) return;
      joined = true;
      if (sending || before !== ticket) continue;
      if (failures && state.ticket === ticket) {
        if (ticket) hint('');
        else waiting(el('title').textContent === 'Photo envoyée');
      }
      failures = 0;
      if (state.ticket === ticket) continue;
      if (state.ticket && state.step) {
        const replaced = !!image;
        clear();
        ticket = state.ticket;
        step = state.step;
        el('stage').hidden = false;
        el('stage').textContent = 'Étape ' + step + ' du devoir';
        work.hidden = false;
        showPhoto();
        if (replaced) hint('L’étape a changé. Reprends une photo pour cette étape.');
      } else waiting(false);
    } catch (e) {
      if (!writer) return;
      if (++failures > 1 && !sending)
        hint('Je retrouve l’ordinateur… Vérifie ta connexion et garde cette page ouverte.');
      await delay(e === 429 ? 15000 : Math.min(failures * 1500, 10000));
    }
  }
}

window.addEventListener('pagehide', expired);
if (!writer || !key || !globalThis.crypto?.subtle) expired();
else {
  el('tag').textContent = writer.slice(0, 5).toUpperCase();
  el('tag').hidden = false;
  if (homework) void followHomework();
  else
    void post({ writer })
      .then((valid) => {
        if (valid && writer) {
          work.hidden = false;
          showPhoto();
        }
      })
      .catch(() => end('Connexion interrompue', 'Vérifie ta connexion puis scanne à nouveau le QR code.'));
}
