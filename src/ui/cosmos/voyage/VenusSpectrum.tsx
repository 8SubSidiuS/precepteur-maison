import type { VenusBand } from '@/engines/cosmos/renderer/venusClouds';

export function VenusSpectrum({band, change, enter, radar}: {band: VenusBand; change: (band: VenusBand) => void; enter?: () => void; radar?: () => void}) {
  return (
    <section className="exo-instruments" aria-label="Observation des nuages de Vénus">
      <h3>Nuages de Vénus</h3>
      <div className="exo-rail">
        <button type="button" aria-pressed={band === 'visible'} onClick={() => change('visible')}>Lumière visible</button>
        <button type="button" aria-pressed={band === 'uv365'} onClick={() => change('uv365')}>Ultraviolet</button>
        {radar && <button type="button" onClick={radar}>Survoler Vénus au radar</button>}
        {enter && <button type="button" onClick={enter}>Survoler les nuages</button>}
      </div>
      <p>{band === 'uv365'
        ? 'Les ultraviolets sont une lumière que nos yeux ne voient pas. Les bandes sombres en absorbent plus que les autres. Avance l’heure pour les suivre autour de la planète.'
        : 'En lumière visible, les nuages ont presque tous le même éclat. Appuie sur « Ultraviolet » pour voir leurs bandes.'}</p>
      <details><summary>Ce que la sonde Akatsuki a mesuré</summary>
        <p>Dix mesures de février 2017 montrent les grandes zones claires et sombres des nuages en ultraviolet, à 365 nanomètres de longueur d’onde. L’ordinateur les déplace avec les vents mesurés entre 2015 et 2023. Pendant le survol, cherche les vagues de nuages : des bandes claires et sombres qui se suivent. Leur place, les filaments fins et leurs changements sont simulés. L’image en ultraviolet est affichée en gris, avec des contrastes renforcés.</p>
        <p><a href="https://doi.org/10.17597/isas.darts/vco-00016">Mesures de la caméra UVI</a> · <a href="https://doi.org/10.17597/isas.darts/vco-00020">Vents mesurés par Akatsuki</a> · <a href="https://doi.org/10.1029/2023JE008221">Analyse des vents</a> · <a href="https://doi.org/10.1029/2008JE003185">Ondes observées par Venus Express</a></p>
      </details>
    </section>
  );
}
