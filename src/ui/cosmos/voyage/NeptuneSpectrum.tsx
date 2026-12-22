import {
  methaneRatio,
  type NeptuneBand,
} from "@/engines/cosmos/renderer/neptuneWeather";

import {
  deficitScale,
  vortexSample,
  vortexTarget,
  vortexWest,
} from "@/engines/cosmos/renderer/neptuneVortex";
import type { NeptuneVisit } from "@/engines/cosmos/renderer/neptuneFlight";

export function VortexReading({ view, track }: NeptuneVisit) {
  if (view !== "vortex" && view !== "cirrus") return null;
  const { latitude, longitude, widthKm } = vortexTarget(view, track);
  if (widthKm !== undefined)
    return (
      <p>
        À cet endroit, la bande de nuages mesure environ{" "}
        <strong>{Math.round(widthKm / 10) * 10} km</strong> du nord au sud,
        d’après les mesures de Voyager 2.
      </p>
    );
  const rad = Math.PI / 180;
  const loss =
    100 *
    deficitScale *
    vortexSample(longitude * rad, latitude * rad, vortexWest(0), 0);
  return (
    <p>
      Au point visé, la tache renvoie environ{" "}
      <strong>
        {loss.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
      </strong>{" "}
      de lumière en moins que les nuages autour d’elle. Ce nombre vient des
      mesures de Voyager 2.
    </p>
  );
}

export function NeptuneSpectrum({
  band,
  change,
  enter,
  vortex,
}: {
  band: NeptuneBand;
  change: (band: NeptuneBand) => void;
  enter?: () => void;
  vortex?: () => void;
}) {
  return (
    <section className="exo-instruments" aria-label="Atmosphère de Neptune">
      <h3>Nuages de Neptune</h3>
      <div className="exo-rail">
        <button
          type="button"
          aria-pressed={band === "visible"}
          onClick={() => change("visible")}
        >
          Lumière visible
        </button>
        <button
          type="button"
          aria-pressed={band === "889"}
          onClick={() => change("889")}
        >
          Filtre du méthane
        </button>
        {vortex && (
          <button type="button" onClick={vortex}>
            Voir la Grande Tache sombre
          </button>
        )}
        {enter && (
          <button type="button" onClick={enter}>
            Survoler les nuages
          </button>
        )}
      </div>
      <p>
        {band === "visible"
          ? "Près de l’équateur, les nuages filent vers l’ouest. Plus près des pôles, ils filent vers l’est."
          : "Le méthane, un gaz de Neptune, absorbe une partie de la lumière infrarouge. La planète paraît sombre, et les nuages les plus hauts ressortent."}
      </p>
      <details>
        <summary>La Grande Tache sombre de 1989</summary>
        <p>
          Le 22 août 1989, Voyager 2 a mesuré le contour sombre de cette tempête
          et les nuages clairs qui la bordent. Le survol reprend leurs formes,
          avec la lumière du Soleil à la date du voyage. La hauteur et
          l’épaisseur des nuages clairs sont simulées. Pendant le
          survol en lumière visible, « Renforcer le contraste ×3 » aide à voir
          le contour de la tempête.
        </p>
        <p>
          En lumière visible, la tache est une brume profonde, plus sombre surtout
          dans le bleu. Avec le filtre du méthane, cette brume devient
          invisible. Les nuages élevés ressortent.
        </p>
        <a href="https://nssdc.gsfc.nasa.gov/imgcat/html/object_page/vg2_1131446.html">
          Mesure de Voyager 2
        </a>{" "}
        · <a href="https://doi.org/10.1029/2023JE007980">Spectres de Neptune</a>
      </details>
      <details>
        <summary>Ce que les télescopes ont mesuré</summary>
        <p>
          Le filtre du méthane garde une lumière infrarouge, de 889 nanomètres de
          longueur d’onde. Selon une mesure de 1995, Neptune y renvoie environ{" "}
          {methaneRatio} fois moins de lumière que dans le vert (550
          nanomètres). L’image du filtre est affichée en gris. La vitesse des
          nuages suit les vents mesurés par Voyager 2.
        </p>
        <p>
          <a href="https://doi.org/10.17189/2bp8-k793">
            Spectres de l’Observatoire européen austral
          </a>{" "}
          ·{" "}
          <a href="https://ntrs.nasa.gov/citations/20260008847">
            Vents de Neptune
          </a>
        </p>
      </details>
      <details>
        <summary>Les nuages observés par Voyager 2</summary>
        <p>
          Le 25 août 1989, Voyager 2 a vu des bandes de nuages de 50 à 200 km de
          large. Leurs ombres tombaient sur une couche plus profonde. L’ordinateur
          reconstruit ces bandes dans une région de l’hémisphère nord.
        </p>
        <p>
          Au départ, la lumière vient de côté. Les nuages de glace de méthane sont
          placés environ 66 km au-dessus de la couche du dessous. Cette
          hauteur, l’épaisseur des nuages et la météo à la date du vol sont
          simulées.
        </p>
        <p>
          Neptune n’a pas de sol. L’altitude 0 est donc le niveau où la pression
          vaut 1 bar. C’est à peu près celle de l’air au bord de la mer, sur
          Terre.
        </p>
        <p>
          <a href="https://science.nasa.gov/photojournal/neptune-clouds-showing-vertical-relief/">
            Observation de Voyager 2
          </a>{" "}
          ·{" "}
          <a href="https://doi.org/10.1029/2022JE007189">
            Structure de l’atmosphère
          </a>
        </p>
      </details>
    </section>
  );
}
