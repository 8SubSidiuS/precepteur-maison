# Composants et ressources de tiers

La licence de Précepteur porte sur les créations originales. Les licences et crédits propres aux éléments ci-dessous restent applicables, y compris si elles permettent un usage commercial.

- Les dépendances sont téléchargées lors de l’installation. Leurs versions, empreintes et indications de licence figurent dans `package-lock.json`. Consultez les notices des paquets installés avant toute redistribution d’une version compilée.
- Le lexique de lecture dérive de Lexique 4.10. Voir la [notice Lexique](src/engines/french/data/NOTICE-Lexique.md) et la [licence CC BY-SA 4.0](src/engines/french/data/LICENSE-CC-BY-SA-4.0.txt).
- Les motifs de césure anglais conservent leur [notice](src/engines/english/NOTICE-hyphenation-en-US.md) et le [texte amont](public/licenses/hyphenation-en-US-README.txt).
- Les polices Noto conservent leur [licence OFL](public/fonts/NotoSans-LICENSE.txt). Les notices intégrées aux fichiers statiques sont conservées. Noto Sans © 2015–2021 Google LLC, Noto Sans Math © 2018 Google LLC, Noto Sans Symbols © 2016 Google LLC, Noto Sans Symbols 2 © 2017 Google Inc. [Provenance des polices](public/fonts/README.md).
- Les [échantillons instrumentaux](public/licenses/music-instruments.txt) sont crédités séparément.
- La comparaison de rotation galactique utilise uniquement le modèle de galaxie spirale du moteur. Les données scientifiques disposent de leurs références dans les fichiers de données et le manifeste de l’observatoire. Les références aux programmes scolaires figurent dans `scripts/programmes/sources-2026-2027.json`. Ces références ne constituent pas une autorisation de republier les documents sources.
- Les données des villes proviennent de [GeoNames](https://www.geonames.org/) et conservent leur [licence CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les informations utiles à l’observation sont extraites et simplifiées.
- Les aperçus réduits de la Terre reprennent les données de la NASA [Blue Marble](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) et [Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/). Le relief et les nuances de la Lune utilisent les observations [LRO, LOLA et LROC](https://svs.gsfc.nasa.gov/4720/) de la NASA, Goddard Space Flight Center et Arizona State University. Ces aperçus ont été simplifiés pour l’affichage hors ligne.
- Les fonds cartographiques proviennent de Natural Earth via world-atlas. Les autres ressources conservent les mentions de leurs auteurs respectifs.
- Les peintures de Thomas Cole et d’Édouard Manet sont issues des collections en accès ouvert de la National Gallery of Art. Les photographies de feuilles de Rob Duval et Alex Abair ont été converties en WebP. Les sources, noms d’auteur et liens de licence CC BY-SA 3.0 et CC BY 4.0 sont conservés dans le [catalogue des œuvres](src/engines/lesson-visual/activities/artworks.ts).
- Les peintures servant de couvertures aux leçons dans `public/illustrations/gouache-v1` ont été créées pour Précepteur avec l’aide d’ImageGen. Ces images décoratives ne sont pas des documents scientifiques ou historiques de référence.

## Options du serveur familial

Les composants suivants sont téléchargés seulement lors de l’installation des services concernés. Le paquet contient les recettes de construction. Il ne contient aucun binaire Codex, poids de modèle, compte, abonnement ou enregistrement privé.

- [Node.js](https://github.com/nodejs/node/blob/main/LICENSE) et [Caddy](https://github.com/caddyserver/caddy/blob/master/LICENSE) exécutent le site et sa porte HTTPS. Chaque image conserve aussi les licences des composants système qu’elle embarque, dont les outils de rendu, de conversion audio et de lecture des PDF.
- [Codex CLI](https://github.com/openai/codex/blob/main/LICENSE) exécute les tâches autorisées. Les droits d’utilisation des services hébergés restent ceux de votre fournisseur.
- L’Atelier facultatif utilise [Ollama](https://github.com/ollama/ollama/blob/main/LICENSE) et le modèle [Qwen3 4B Instruct 2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507). Conservez leurs notices si vous rediffusez des composants téléchargés.
