/** Valeur exposée par un textarea, y compris quand la source d’origine vient de Windows. */
export function texteDuChamp(source: string) {
  return source.replace(/\r\n?/g, '\n');
}

/** Les séparateurs Unicode comptent comme des retours dans JavaScript et restent visibles dans une comparaison. */
export function lignesDuCode(texte: string): string[] {
  const lignes: string[] = [];
  let debut = 0;
  for (const separateur of texte.matchAll(/[\n\u2028\u2029]/g)) {
    const apres = separateur.index + 1;
    lignes.push(texte.slice(debut, separateur[0] === '\n' ? separateur.index : apres));
    debut = apres;
  }
  lignes.push(texte.slice(debut));
  return lignes;
}

export function montrerLigne(champ: HTMLTextAreaElement | null, source: string, numero: number) {
  if (!champ || !Number.isSafeInteger(numero) || numero < 1 || champ.value !== texteDuChamp(source)) return;
  const lignes = lignesDuCode(champ.value);
  if (numero > lignes.length) return;
  const sansSeparateur = (ligne: string) => ligne.replace(/[\u2028\u2029]$/, '');
  const debut = lignes.slice(0, numero - 1).reduce((offset, ligne) => offset + sansSeparateur(ligne).length + 1, 0);
  const fin = debut + sansSeparateur(lignes[numero - 1]).length;

  for (let details = champ.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
    details.open = true;
  }
  champ.setSelectionRange(debut, fin);
  champ.focus({ preventScroll: true });
  if (champ.scrollHeight > champ.clientHeight) {
    // Chrome ne défile pas lors d’une sélection par script. Le même champ, à la même largeur
    // utile, permet de mesurer les lignes visuelles déjà repliées au-dessus de la sélection.
    const mesure = champ.cloneNode(false) as HTMLTextAreaElement;
    mesure.removeAttribute('id');
    mesure.removeAttribute('name');
    mesure.setAttribute('aria-hidden', 'true');
    mesure.inert = true;
    Object.assign(mesure.style, {
      position: 'fixed', top: '0', left: '0', visibility: 'hidden', pointerEvents: 'none',
      width: champ.clientWidth + 'px', boxSizing: 'border-box', border: '0', height: '0', minHeight: '0',
      maxHeight: 'none', overflow: 'hidden',
    });
    try {
      champ.after(mesure);
      mesure.value = champ.value.slice(0, debut);
      champ.scrollTop = Math.max(0, mesure.scrollHeight - champ.clientHeight / 2);
    } finally {
      mesure.remove();
    }
  }
  champ.scrollIntoView({ block: 'nearest' });
}
