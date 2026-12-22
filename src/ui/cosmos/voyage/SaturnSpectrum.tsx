import type { SaturnBand } from '@/engines/cosmos/renderer/saturnWeather';

export function SaturnSpectrum({
  band,
  change,
  enter,
}: {
  band: SaturnBand;
  change: (band: SaturnBand) => void;
  enter?: () => void;
}) {
  return (
    <section className="exo-instruments" aria-label="Atmosphère de Saturne">
      <h3>Nuages de Saturne</h3>
      <div className="exo-rail">
        <button type="button" aria-pressed={band === 'visible'} onClick={() => change('visible')}>
          Lumière visible
        </button>
        <button type="button" aria-pressed={band === '727'} onClick={() => change('727')}>
          Filtre du méthane
        </button>
        <button type="button" aria-pressed={band === 'indice'} onClick={() => change('indice')}>
          Carte du méthane
        </button>
        {enter && (
          <button type="button" onClick={enter}>
            Survoler les nuages
          </button>
        )}
      </div>
      {band === '727' && (
        <p>
          Le méthane, un gaz de Saturne, absorbe une partie de la lumière. Sur le globe en gris, les nuages hauts
          ressortent mieux. Les anneaux restent en lumière visible.
        </p>
      )}
      {band === 'indice' && (
        <p>
          Cette carte compare deux couleurs de lumière : le méthane absorbe la première et laisse passer la
          seconde.
          <span className="saturn-index-scale" aria-label="Échelle de la carte du méthane">
            <span>0,23</span>
            <i />
            <span>0,57</span>
          </span>
          Plus c’est clair, moins le méthane situé au-dessus des nuages a absorbé de lumière.
        </p>
      )}
      <details>
        <summary>Comment lire ces nuages ?</summary>
        <p>
          Le télescope Hubble a mesuré la lumière renvoyée par les nuages, de l’équateur aux pôles. Il a mesuré le
          nord en juin 2018 et le sud en septembre 2026. La couleur visible est approximative : elle est calculée
          à partir de six couleurs mesurées.
        </p>
        <p>
          Autour du pôle Nord, un courant de nuages dessine un hexagone, une figure à six côtés. Son contour a été relevé en 2018, pendant deux tours de la planète.
        </p>
        <p>
          L’ordinateur dessine les filaments et les déplace selon les vents mesurés par la sonde Cassini. Les
          tourbillons et les ombres sont simulés : personne ne les a observés à la date du vol.
        </p>
        <p>
          La carte du méthane divise la lumière renvoyée à 727 nanomètres de longueur d’onde par celle renvoyée
          à 631 nanomètres. L’effet de l’éclairage du Soleil est retiré.
        </p>
        <p>
          Cassini a observé un cyclone à chaque pôle. Au sud, deux murs de nuages entourent le centre.
          Au nord, le cyclone tourne à l’intérieur de l’hexagone.
          {' '}<a href="https://science.nasa.gov/resource/looking-saturn-in-the-eye/">Pôle Sud</a> ·{' '}
          <a href="https://science.nasa.gov/science-research/planetary-science/29apr_saturnhurricane/">Pôle Nord</a>
        </p>
        <p>
          <a href="https://archive.stsci.edu/hlsp/opal/opal-saturn-cycle-25">Hubble 2018</a> ·{' '}
          <a href="https://archive.stsci.edu/hlsp/opal/opal-saturn-cycle-33">Hubble 2026</a> ·{' '}
          <a href="https://doi.org/10.17189/1518962">Vents de Cassini</a>
        </p>
      </details>
    </section>
  );
}
