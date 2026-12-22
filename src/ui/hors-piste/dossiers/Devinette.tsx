'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Button, ReadAloudButton } from '@/ui/kit';
import { useBrouillonPersonnel } from './brouillon-personnel';
import { AIDES_DEVINETTE, CHOIX_PHARE, DEVINETTE_CORRIGEE, FICHE_PHARE, INDICE_PHARE } from './devinette-textes';

type Demande = keyof typeof AIDES_DEVINETTE;
const LIMITE = 280;
const CLE = 'precepteur-devinette-phare';

export function DevinetteGardee() {
  const { texte } = useBrouillonPersonnel(CLE, LIMITE);
  const [ouverte, ouvrir] = useState(false);
  if (!texte && !ouverte) return null;
  return <details onToggle={event => ouvrir(event.currentTarget.open)} className="rounded-card border border-line p-3">
    <summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Retrouver ma devinette</summary>
    <div className="mt-3"><Devinette /></div>
  </details>;
}

export function Devinette() {
  const { texte, garder } = useBrouillonPersonnel(CLE, LIMITE);
  const [demande, choisir] = useState<Demande | null>(null);
  const [cible, choisirCible] = useState<string | null>(null);
  const [texteEnJeu, jouer] = useState<string | null>(null);
  const [revelee, reveler] = useState(false);
  const champ = useRef<HTMLTextAreaElement>(null);
  const presentation = useRef<HTMLHeadingElement>(null);
  const retourAuChamp = useRef(false);
  const id = useId();
  const aide = demande && AIDES_DEVINETTE[demande];
  const peutJouer = Boolean(texte.trim()) && texte.trim() !== AIDES_DEVINETTE.debut.reponse;
  const presente = texteEnJeu !== null && texteEnJeu === texte && peutJouer;
  useEffect(() => {
    if (texteEnJeu !== null && texteEnJeu !== texte) {
      // Une retouche dans un autre onglet demande une nouvelle décision avant de la montrer.
      jouer(null);
      reveler(false);
      if (document.activeElement === document.body) champ.current?.focus();
    }
  }, [texteEnJeu, texte]);
  useEffect(() => {
    if (presente) presentation.current?.focus();
    else if (retourAuChamp.current) { retourAuChamp.current = false; champ.current?.focus(); }
  }, [presente]);

  if (presente) return <section aria-labelledby={id} className="space-y-3 rounded-card border border-cap/30 bg-surface p-4">
    <h3 id={id} ref={presentation} tabIndex={-1} className="font-display text-xl">À toi de faire deviner</h3>
    <p className="reading whitespace-pre-wrap break-words">{texte}</p>
    {texte.trim() !== DEVINETTE_CORRIGEE && <p className="text-sm text-ink-soft">Ton texte reste privé. Tu peux le relire à voix haute.</p>}
    <ReadAloudButton text={texte} privateText={texte.trim() !== DEVINETTE_CORRIGEE} about="ma devinette" />
    <Button variant="secondary" aria-expanded={revelee} onClick={() => reveler(!revelee)}>{revelee ? 'Cacher la réponse' : 'Montrer la réponse'}</Button>
    {revelee && <div className="space-y-1" role="status"><p className="reading">Le phare.</p><ReadAloudButton text="Le phare." about="la réponse" /></div>}
    <Button variant="ghost" onClick={() => { retourAuChamp.current = true; jouer(null); reveler(false); }}>Retoucher ma devinette</Button>
  </section>;

  return <section aria-labelledby={id} className="space-y-3 rounded-card border border-cap/30 bg-surface p-4">
    <h3 id={id} className="font-display text-xl">Fais deviner le phare</h3>
    <p className="reading">{FICHE_PHARE}</p>
    <ReadAloudButton text={FICHE_PHARE} about="la fiche du phare" />
    <div role="group" aria-label="Choisir une aide pour ma devinette" className="flex flex-wrap gap-2">
      {(['debut', 'proposition'] as const).map(cle => <Button variant="secondary" key={cle} aria-pressed={demande === cle} onClick={() => choisir(cle)}>{AIDES_DEVINETTE[cle].demande}</Button>)}
    </div>
    {aide && <div className="space-y-2 rounded-card bg-raised p-3">
      <p className="text-sm text-ink-soft">Réponse simulée</p>
      <p className="reading font-medium">{aide.reponse}</p><p className="reading">{aide.consigne}</p>
      <ReadAloudButton text={`${aide.reponse} ${aide.consigne}`} about="l’aide choisie" />
      {demande === 'proposition' && <>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Qui suit la lumière dans la fiche ?">
          {CHOIX_PHARE.map(choix => <Button key={choix} size="sm" variant="secondary" aria-pressed={cible === choix} onClick={() => choisirCible(choix)}>{choix}</Button>)}
        </div>
        {cible && <div className="space-y-2" role="status">
          <p className="reading">{cible === 'Les bateaux' ? DEVINETTE_CORRIGEE : INDICE_PHARE}</p>
          <ReadAloudButton text={cible === 'Les bateaux' ? DEVINETTE_CORRIGEE : INDICE_PHARE} about="la vérification de l’indice" />
        </div>}
        {cible === 'Les bateaux' && !texte && <Button size="sm" variant="secondary" onClick={() => { garder(DEVINETTE_CORRIGEE); champ.current?.focus(); }}>Reprendre la devinette corrigée</Button>}
      </>}
      {demande === 'debut' && !texte && <Button size="sm" variant="secondary" onClick={() => { garder(aide.reponse); champ.current?.focus(); }}>Reprendre ces mots</Button>}
    </div>}
    <label htmlFor={id + '-texte'} className="block font-medium">Ma devinette</label>
    <textarea id={id + '-texte'} aria-describedby={id + '-local'} ref={champ} value={texte} rows={2} maxLength={LIMITE}
      onChange={e => garder(e.target.value)} autoComplete="off" className="reading w-full rounded-card border border-line bg-bg p-3" />
    <p id={id + '-local'} className="text-sm text-ink-soft">Tu retrouves ta devinette sur cette carte, sur cet appareil.</p>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!peutJouer} onClick={() => { reveler(false); jouer(texte); }}>Faire deviner</Button>
      {texte && <Button variant="ghost" onClick={() => { garder(''); champ.current?.focus(); }}>Effacer mon texte</Button>}
    </div>
  </section>;
}
