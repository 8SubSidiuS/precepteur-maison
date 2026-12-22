'use client';

import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, FolderOpen } from 'lucide-react';
import { Button } from '@/ui/kit';
import { MAX_CODE, MAX_TITRE, type ProjetCodex } from './stockage';

// Une unité UTF-16 occupe au plus trois octets UTF-8, plus un éventuel BOM en tête.
const MAX_OCTETS = MAX_CODE * 3 + 3;
const EXTENSION = /\.(?:txt|js)$/i;
const TROP_LONG = `Ce fichier est trop long : ${MAX_CODE} caractères au maximum.`;
const ERREUR_LECTURE = 'Ce fichier est illisible. Choisis un autre fichier .txt ou .js. Un adulte peut aussi le réenregistrer au format « UTF-8 ».';

function nomPortable(nom: string): string {
  return nom.replace(/[<>:"/\\|?*\p{Cc}\p{Bidi_Control}]/gu, '_').trim();
}

function nomCopie(titre: string): string {
  const base = nomPortable(titre) || 'Sans titre';
  const reserve = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(base);
  return `${reserve ? '_' : ''}${base}.txt`;
}

interface FichiersProjetProps {
  projet?: Pick<ProjetCodex, 'titre' | 'source'>;
  ouvrirCommeNouveau: (source: string, titre: string) => void;
}

/** La clé fournie par l’éditeur suit le profil et le projet sélectionné. */
export function FichiersProjet({ projet, ouvrirCommeNouveau }: FichiersProjetProps) {
  const champ = useRef<HTMLInputElement>(null);
  const lecture = useRef<FileReader | null>(null);
  const ouvrir = useRef(ouvrirCommeNouveau);
  const [message, setMessage] = useState('');

  useLayoutEffect(() => {
    ouvrir.current = ouvrirCommeNouveau;
  }, [ouvrirCommeNouveau]);

  useLayoutEffect(() => () => {
    const lecteur = lecture.current;
    lecture.current = null;
    lecteur?.abort();
  }, []);

  function lire(event: ChangeEvent<HTMLInputElement>) {
    const fichier = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!fichier) return;

    const precedente = lecture.current;
    lecture.current = null;
    precedente?.abort();
    setMessage('');

    if (!EXTENSION.test(fichier.name)) {
      setMessage('Choisis un fichier .txt ou .js.');
      return;
    }
    if (fichier.size > MAX_OCTETS) {
      setMessage(TROP_LONG);
      return;
    }

    const lecteur = new FileReader();
    lecture.current = lecteur;
    const signalerErreur = () => {
      if (lecture.current !== lecteur) return;
      lecture.current = null;
      setMessage(ERREUR_LECTURE);
    };

    lecteur.onerror = signalerErreur;
    lecteur.onload = () => {
      if (lecture.current !== lecteur) return;
      let source: string;
      try {
        if (typeof lecteur.result === 'string' || lecteur.result === null) throw new Error(ERREUR_LECTURE);
        // La copie .txt contient uniquement le texte de l’éditeur, dont un éventuel U+FEFF initial.
        source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: /\.txt$/i.test(fichier.name) }).decode(lecteur.result);
      } catch {
        signalerErreur();
        return;
      }
      lecture.current = null;
      if (source.length > MAX_CODE) {
        setMessage(TROP_LONG);
        return;
      }
      const titre = nomPortable(fichier.name.replace(EXTENSION, '')).slice(0, MAX_TITRE).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
      ouvrir.current(source, titre || 'Sans titre');
    };

    try {
      lecteur.readAsArrayBuffer(fichier);
    } catch {
      signalerErreur();
    }
  }

  function garderCopie() {
    if (!projet) return;
    // Blob remplace silencieusement un demi-caractère UTF-16 isolé par U+FFFD.
    if (/[\uD800-\uDFFF]/u.test(projet.source)) {
      setMessage('Ton code contient un signe abîmé, comme un émoji coupé en deux. Efface-le dans ton code, puis réessaie.');
      return;
    }
    setMessage('');
    const lien = document.createElement('a');
    try {
      const url = URL.createObjectURL(new Blob([projet.source], { type: 'text/plain;charset=utf-8' }));
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      lien.href = url;
      lien.download = nomCopie(projet.titre);
      document.body.append(lien);
      lien.click();
    } catch {
      setMessage('Le téléchargement a échoué. Tu peux copier ton code depuis l’éditeur.');
    } finally {
      lien.remove();
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {projet && (
          <Button size="sm" variant="ghost" icon={<Download />} onClick={garderCopie}>Garder une copie .txt</Button>
        )}
        <Button size="sm" variant="ghost" icon={<FolderOpen />} onClick={() => champ.current?.click()}>
          Ouvrir un fichier dans un nouveau projet
        </Button>
        <input ref={champ} type="file" accept=".txt,.js" aria-label="Fichier JavaScript à ouvrir" hidden onChange={lire} />
      </div>
      <p aria-live="assertive" aria-atomic="true" className={message ? 'reading w-full text-sm text-ink' : 'sr-only'}>{message}</p>
    </>
  );
}
