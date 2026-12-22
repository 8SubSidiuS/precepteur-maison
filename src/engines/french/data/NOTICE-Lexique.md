# Repères de lecture : données et limites

`lexique-lecture.json` est une adaptation de **Lexique 4.10**, de Boris New,
Christophe Pallier et collaborateurs, diffusée ici sous **CC BY-SA 4.0**.

- Source : <https://www.lexique.org/>.
- Archive : <https://www.lexique.org/databases/Lexique410/Lexique4.1.zip>.
- Licence : <https://creativecommons.org/licenses/by-sa/4.0/> ; texte joint dans `LICENSE-CC-BY-SA-4.0.txt`.
- Référence : New, B., Pallier, C., Schalchli, G., Bourgin, J., & Gimenes, M.
  (2026). *Lexique 4: A major upgrade of the “Lexique” French lexical database*.
  Behavior Research Methods, 58(5), 140.
- Empreinte SHA-256 du TSV : `f112ad487334c8ab702e6b95cf08110b2ac534d1896e1643f9c669f91a139a84`.

## Transformation reproductible

Extraire `Lexique4.1/Lexique4.1.tsv` de l'archive, puis, avec Node 24 :

```sh
node scripts/lecture/generer-lexique.mjs /chemin/vers/Lexique4.1.tsv
```

Le script contrôle l'empreinte, regroupe les prononciations d'une même orthographe
et les aligne sur les graphies françaises reconnues. Il n'utilise ni fréquence
pour choisir une lecture, ni LLM, ni service distant. Une lecture non alignable
fait rejeter le mot entier. Parmi les alignements minimaux et les prononciations,
seuls les repères communs sont conservés. Le pluriel de *fil*, /fil/, est ajouté
aux lectures de *fils*, absent sous cette prononciation dans la source.

Masque par caractère NFC : `0` ordinaire, `1` début d'un groupe, `2` suite du
groupe, `3` lettre muette. Les groupes sont conservés ou rejetés entiers.
Il n'y a pas de règle de secours sur les mots inconnus. Le JSON est chargé à
l'ouverture du lecteur, ou à l'activation des repères dans une consigne ou une
leçon, dans un module séparé, également mis en cache par le
service worker comme les autres modules de l'application. Le texte à annoter
reste local ; aucune recherche de mot n'est envoyée au serveur.

## Choix de fiabilité

- *chou* : `ch` et `ou`, *bateau* : `eau`, *chat* : `t` muet.
- *parlent* : `ent` muet ; *souvent* : `en` est un groupe, seul `t` est muet.
- *couvent* : `ou` et `t` sont communs aux lectures du nom et du verbe ;
  `en`/`ent` reste ordinaire, sans prétendre résoudre la grammaire.
- Devant un mot commençant par voyelle, h ou y, une consonne finale susceptible
  de liaison reste ordinaire. Un groupe nasal terminal est aussi retiré pour
  éviter une fausse indication en cas de dénasalisation (*bon ami*).
- Les mots avec tirets, sigles, identifiants et fragments d'URL ne reçoivent pas
  ces repères. Les élisions simples sont traitées sans retirer l'apostrophe.
- La casse, les accents décomposés et la ponctuation sont conservés à l'affichage.

Cela reste une aide conservatrice et incomplète : le lexique peut contenir des
erreurs, ne couvre pas tous les noms propres, variantes régionales et mots
nouveaux, et ne modélise pas la prosodie, l'assimilation ni toute la syntaxe.
Ne pas annoncer une transcription phonétique parfaite ou une efficacité clinique.
Le découpage en syllabes écrites est une couche distincte, toujours heuristique.

## Réglages

Règle de lecture, syllabes, groupes soulignés, lettres muettes et surlignage vocal
sont indépendants. Les syllabes ont deux palettes ; les groupes peuvent être
filtrés par famille ; les lettres muettes peuvent être grisées ou soulignées en
pointillés. Taille, interligne, largeur et espacement restent réglables. Les
lettres grisées utilisent le jeton `ink-faint`, sans opacité supplémentaire sur
la ligne active. Les repères ne changent pas le texte lu par la voix.

Les préférences restent dans le brouillon de chaque enfant. Les anciens réglages
reçoivent les nouveaux champs sans perdre leur position, leur texte ni leurs
préférences. En cas d'échec du chargement du lexique, le texte et les autres aides
restent utilisables, avec une action de nouvelle tentative.

Les consignes, énoncés complets, indices, résumés et questions des leçons utilisent
les mêmes réglages via `src/ui/reading`. Le panneau « Mes aides de lecture » les
modifie immédiatement. Les repères sont calculés sur le texte complet avant
d'être projetés dans ses surlignages pédagogiques. Les mots du brouillard restent
cachés ; les briques anglaises ne reçoivent pas de repères français.

La règle suit les lignes réellement affichées, se remesure après un changement de
taille ou de largeur, et possède une position propre à chaque passage. Elle ne
déplace pas la reprise du Lecteur. Les flèches haut/bas, Début et Fin la déplacent
quand le passage a le focus. Le suivi vocal des passages utilise les frontières de
mots fournies par la synthèse vocale. Le bouton « Mot à mot » des consignes possède
un repli par durées estimées quand ces frontières manquent ; dès qu'un vrai repère
arrive, il prend la priorité pour éviter deux mots suivis à la fois. Seule la fin
effective de la voix retire son bouton d'arrêt. La vitesse est commune ; l'unité
de lecture et l'enchaînement automatique restent propres au Lecteur.
Les frontières de la synthèse sont reportées dans le texte affiché : « fois »
renvoie au signe de multiplication, et les marques de mise en forme retirées
de la voix ne décalent pas les mots suivants.

Les phrases cliquables des défis gardent leur contexte pour les liaisons, et le
nom accessible de chaque réponse reste le texte continu, sans espaces introduits
par les repères visuels. Les leçons raccourcies gardent les mêmes préférences de
taille, d'espacement et de règle. Les syllabes sont calculées une seule fois par
source puis réutilisées dans ses fragments ; une règle désactivée ne mesure plus
les lignes ni leurs changements pendant la lecture vocale.
