'use client';

import { ObservationPhoto } from './ObservationPhoto';
import { useId, useMemo, useState } from 'react';
import type { LunarEclipseContactTable, ObserverSite, WorldSnapshot } from '@/engines/cosmos/types';
import { OBSERVER_SITE_MONTREAL, OBSERVER_SITE_PARIS } from '@/engines/cosmos/physics/constants';
import { LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA, LUNAR_ECLIPSE_2025_AFTER_PENUMBRA } from '@/engines/cosmos/labs/scenarios';
import { CityPicker } from './CityPicker';
import { formatDiscPercentFr } from './formatTime';
import { lunarPassage } from './lunarPassage';
import { LunarEclipseSky } from './LunarEclipseSky';
import { LunarShadowSection } from './LunarShadowSection';
import { landmarks } from './observationLandmarks';
import { SkyPlayback } from './SkyPlayback';
import { atCity } from './solar/solarControls';
import { useEclipsePlayback } from './useEclipsePlayback';
import { useSceneObservation } from './useSceneObservation';

const endpoints = [0, 120] as const;

export function LunarEclipseQuestion({ snapshot, contacts, onDate, onSite, suspended }: {
  snapshot: WorldSnapshot; contacts: LunarEclipseContactTable | null; onSite: (site: ObserverSite) => void;
  onDate: (iso: string, save: boolean) => void; suspended: boolean;
}) {
  const id = useId(), [refracted, setRefracted] = useState(true);
  const {meta, lunarEclipse: moon, validWindow} = snapshot;
  const start = Math.max(Date.parse(validWindow.startUtcIso), Date.parse(LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA));
  const end = Math.min(Date.parse(validWindow.endUtcIso), Date.parse(LUNAR_ECLIPSE_2025_AFTER_PENUMBRA));
  const now = Date.parse(meta.instantUtcIso), site = meta.site;
  const passage = useMemo(() => lunarPassage(contacts, start, end), [contacts, start, end]);
  const { clock, skyFigure, ticks, film, pause, seek, revealSky } = useEclipsePlayback(passage, passage?.stops ?? endpoints,
    now, contacts?.p1 ? Date.parse(contacts.p1.utcIso) : start, site, suspended, onDate);
  const observer = useSceneObservation([now, site.id, refracted].join(), landmarks.lunarEclipse,
    refracted && (moon?.umbralObscuration ?? 0) > .12 ? 'cuivre' : 'espace');
  if (!moon) return null;
  const leaving = passage && now > passage.maximum;
  const local = snapshot.lunar.topocentric.discHorizonStatus;
  const visibility = atCity(site.nameFr, true) + (local === 'below' ? ', la Lune est sous l’horizon.' :
    local === 'above' ? ', la Lune est au-dessus de l’horizon.' : ', l’horizon coupe le disque de la Lune.');
  const clues = {
    none: leaving ? 'La pleine lune a retrouvé tout son éclat. Le Soleil l’éclaire de nouveau directement.' : 'Repère les taches grises de la pleine lune. Que deviennent-elles quand l’ombre arrive ?',
    penumbral: leaving ? 'Le bord sombre a disparu. La Lune traverse encore la pénombre et retrouve peu à peu son éclat.'
      : 'Un bord perd doucement son éclat. Là, la Terre cache déjà un morceau du Soleil. C’est la pénombre. Le compteur attend que la Lune entre dans l’ombre centrale.',
    partial: leaving ? 'Le bord clair grandit. La lumière directe du Soleil revient sur les régions qui sortent de l’ombre.'
      : 'Suis la limite arrondie qui avance sur les taches grises. C’est l’ombre de la Terre qui glisse sur la Lune.',
    total: refracted ? 'Tout le disque est dans l’ombre. Regarde les taches de la Lune. Elles reçoivent encore un peu de lumière rouge qui a traversé l’air au bord de la Terre.'
      : 'Tu as coupé la lumière qui traverse l’air terrestre. Dans cet essai, la Lune devient presque noire.',
  };
  const other = site.id === 'montreal' ? OBSERVER_SITE_PARIS : OBSERVER_SITE_MONTREAL;
  const inside = moon.umbralObscuration > 0;
  const partial = contacts?.u1 && contacts.u2 ? (Date.parse(contacts.u1.utcIso) + Date.parse(contacts.u2.utcIso)) / 2 : null;
  function jump(instant: number) { seek(instant); revealSky(); }
  function compare(place: ObserverSite) { pause(); onSite(place); revealSky(); }
  return <section className="sky-manipulation" aria-labelledby={id} {...observer.controls}>
    <div className="observation-intro">
      <ObservationPhoto subject="eclipse-lunaire-2025-03-14" />
      <h1 className="font-serif text-2xl font-semibold leading-tight md:text-3xl" id={id}>Pourquoi la Lune devient-elle rouge ?</h1>
      <p>À Montréal, dans la nuit du 13 au 14 mars 2025, la pleine lune change de couleur. Si la Terre lui cache le Soleil, qu’est-ce qui peut encore l’éclairer ?</p>
    </div>
    <div className="grid items-start gap-x-5 gap-y-3 md:grid-cols-2">
      <div className="grid gap-2">
        <figure ref={skyFigure} tabIndex={-1} aria-labelledby={id+'-sky'} className="grid gap-2">
          <h2 id={id+'-sky'}>Dans le ciel de {site.nameFr}</h2>
          <LunarEclipseSky snapshot={snapshot} moon={moon} refracted={refracted} moving={film.playing}/>
          <span className="text-sm"><time dateTime={meta.instantUtcIso}>{clock.format(now)}</time> · heure locale<br/>
            <output aria-live="off">Lune dans l’ombre centrale · {formatDiscPercentFr(moon.umbralObscuration)}</output></span>
          {passage && <SkyPlayback film={film}/>}
          <figcaption><strong>{visibility}</strong> {local === 'below' ? 'La Terre te cache la vue. Le dessin de côté te montre ce qui se passe encore dans l’espace.' : clues[moon.phase]}</figcaption>
        </figure>
        <button type="button" disabled={!inside} aria-pressed={refracted} onClick={() => { pause(); setRefracted(!refracted); }}>
          Lumière déviée par l’atmosphère
        </button>
        <small>{inside ? (refracted ? 'Allumée dans le dessin. Coupe-la, puis rallume-la au même instant pour comparer.' : 'Coupée dans le dessin. Rallume-la pour retrouver la couleur.')
          : 'L’atmosphère, c’est l’air autour de la Terre. Quand la Lune entrera dans l’ombre centrale, tu pourras couper puis remettre cette lumière dans le dessin.'}</small>
        {passage && ticks && <>
          <label>Avancer ou reculer dans l’éclipse
            <input type="range" aria-label="Parcourir le passage de l’éclipse" min={0} max={ticks.lastTick} step={1}
              value={ticks.currentTick} aria-valuetext={clock.format(now)} onChange={e => seek(ticks.instantAt(e.currentTarget.valueAsNumber))}/>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => jump(start)}>Avant le passage</button>
            {partial !== null && <button type="button" onClick={() => jump(partial)}>Pendant l’entrée dans l’ombre</button>}
            <button type="button" onClick={() => jump(passage.maximum)}>Voir le maximum</button>
            <button type="button" onClick={() => jump(end)}>Après le passage</button>
          </div>
        </>}
        {!passage && <p>Les heures de cette éclipse n’ont pas pu être calculées. Recharge la page pour réessayer.</p>}
      </div>
      <div className="grid gap-2">
        <h2>Par où passe la lumière ?</h2>
        <LunarShadowSection moon={moon} atmosphere={refracted}/>
        {inside && <p>Dans le vrai ciel, la lumière du Soleil frôle la Terre et traverse son enveloppe d’air, l’atmosphère. L’air envoie surtout le bleu dans d’autres directions. Il dévie aussi un peu la lumière qui continue son chemin. Du rouge et de l’orange atteignent ainsi la Lune, qui nous renvoie cette lumière.</p>}
        <h2 className="mt-2">Que voit-on d’une autre ville ?</h2>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => compare(other)}>Comparer depuis {other.nameFr}</button>
          <CityPicker label="Choisir ma ville" site={site} onOpen={pause} onSelect={compare}/></div>
        <small>Tu changes de place au même instant. La Lune traverse la même ombre pour tout le monde. Pour la voir, il faut qu’elle soit au-dessus de ton horizon.</small>
      </div>
    </div>
    {local !== 'below' && observer.cap}
    <details><summary className="cursor-pointer py-2">Pourquoi pas à chaque pleine lune ?</summary>
      <p>Le chemin de la Lune autour de la Terre est un peu penché. À la pleine lune, elle passe souvent au-dessus ou au-dessous de l’ombre. Cette nuit-là, son chemin traverse l’ombre.</p></details>
    <details><summary className="cursor-pointer py-2">Et si je vois une Lune orange qui se lève ?</summary>
      <p>Près de l’horizon, la lumière de la Lune traverse beaucoup d’air avant d’arriver à tes yeux. Elle peut te sembler orange, même un soir sans éclipse. Pendant une éclipse, la lumière du Soleil traverse l’air de la Terre <em>avant</em> d’arriver sur la Lune.</p></details>
    <details><summary className="cursor-pointer py-2">Comment lire les dessins et les mesures ?</summary>
      <p>Le pourcentage compte la partie du disque dans l’ombre centrale. Même à 100 %, un peu de lumière peut y parvenir par l’air terrestre. Le rouge réel varie avec les nuages et la poussière dans cet air.</p>
      <p>La vue de côté tourne pour toujours montrer la Lune et le centre de l’ombre. Les tailles et les distances y sont ajustées. Dans le ciel de la ville, l’horizon est dessiné tout plat. L’animation accélère les heures et s’attarde sur les étapes.</p>
      {contacts && contacts.totalityDurationSec > 0 && <p>Dans le ciel, la Lune passe environ {Math.round(contacts.totalityDurationSec/60)} minutes tout entière dans l’ombre centrale pendant cette éclipse.</p>}
    </details>
  </section>;
}
