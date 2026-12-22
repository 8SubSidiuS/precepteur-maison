# Motifs de césure de l’anglais américain

`hyphenation-en-us.ts` adapte les motifs de `hyph_en_US.dic`, version annoncée
2011-10-07, convertis et modifiés par László Németh à partir des tables Plain TeX
et des exceptions de TUGboat. La notice amont contient les autorisations et
attributions propres à ces deux sources.

La [notice amont complète](../../../public/licenses/hyphenation-en-US-README.txt)
est conservée sans modification dans `public/licenses/`, pour être servie avec
l’application et copiée par le Dockerfile. Elle conserve la mention « BSD-style »
et les permissions originales ; aucune licence BSD standard particulière n’est
attribuée par déduction. La future licence du projet ne remplace pas ces pièces.

## Source et transformation vérifiées

Révision immuable du dépôt officiel LibreOffice/dictionaries :
[`a4473e06b56bfe35187e302754f6baaa8d75e54f`](https://github.com/LibreOffice/dictionaries/tree/a4473e06b56bfe35187e302754f6baaa8d75e54f/en).

- [Dictionnaire amont](https://raw.githubusercontent.com/LibreOffice/dictionaries/a4473e06b56bfe35187e302754f6baaa8d75e54f/en/hyph_en_US.dic) : 106 414 octets ; SHA-256 `486fb6840b1049d5d252ef784be11cd4dc2be0bf296568b74b41e4f4e17cba7d`.
- [Notice amont](https://raw.githubusercontent.com/LibreOffice/dictionaries/a4473e06b56bfe35187e302754f6baaa8d75e54f/en/README_hyph_en_US.txt) : 1 888 octets ; SHA-256 `9bcae072bff45cc0333d6b3c508c92d85b9065fc861c743c1506b303eba3f4a1`.

La séquence locale contient exactement les **9 782 lignes** du dictionnaire qui
correspondent entièrement à `[.a-z0-9]+`, dans le même ordre, regroupées par
espaces. Les directives et les motifs avec ligatures non ASCII sont écartés.
L’empreinte des motifs ainsi joints est
`e639df5d615030f4d60349d15e8b2251699578aead19a66031370c04ed741ba5`.
Ce rapprochement a été effectué par lecture et comparaison en Python, sans
exécuter le moteur de Précepteur.

La table est exploitée par `hyphenation-en.ts` puis par l’heuristique de syllabes.
Les paramètres de coupure sont ceux du code de Précepteur ; la directive amont
`RIGHTHYPHENMIN 3` n’est pas importée (la fonction locale utilise 2 par défaut).
Le rapprochement prouve la provenance des motifs, pas la qualité pédagogique
ou phonétique du découpage. Les autres dépendances et médias demandent leurs
propres notices et vérifications de redistribution.
