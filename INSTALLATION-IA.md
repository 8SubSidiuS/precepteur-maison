# Installer Précepteur avec un assistant

Ce guide s’adresse à l’assistant de l’adulte. Avance étape par étape et emploie des mots simples. Commence par identifier la demande. **Un essai Windows ne nécessite aucun serveur distant, abonnement ou compte enfant réel.**

## Précautions communes

- Travaille sur une extraction neuve de l’édition familiale qui contient `inventaire.json`, `Lancer.cmd` et le dossier `serveur`. Si tu es dans le dépôt de développement ou une ancienne installation, conserve-la et demande l’archive familiale. Ne publie rien.
- Vérifie l’empreinte SHA‑256 si le parent en a reçu une par un canal fiable. En cas de différence, arrête avant d’exécuter quoi que ce soit. Distingue la provenance du ZIP de la vérification des fichiers extraits.
- Si une installation ou des données existent, ne remplace rien. Prévois un dossier et un profil de navigateur distincts pour l’essai. Pour une migration, guide d’abord l’adulte dans l’export de chaque profil et la sauvegarde du serveur. Aucun compte de test ne doit rejoindre une vraie famille.
- Ne demande jamais de mot de passe, de code de connexion, de clé API, de fichier de session, de dossier de réglages ou de sauvegarde dans la conversation. Laisse l’adulte les saisir lui-même sur le site officiel ou dans son propre terminal privé. N’enregistre pas sa saisie. Ne lis pas ses fichiers privés.
- Avant une installation système, explique ce qu’il faut et garde les autres versions utilisées sur la machine. N’achète rien. Obtiens un accord explicite avant tout coût, changement de domaine, ouverture réseau ou transmission à un service externe.

## Installation sur un seul ordinateur

1. Vérifie le système, l’espace disponible et la présence de Node.js 24 et npm. Si nécessaire, utilise [le site officiel de Node.js](https://nodejs.org/fr/download) avec l’accord de l’adulte. Respecte les protections du système. Rouvre un terminal après une installation.
2. Depuis le dossier extrait, exécute `npm run verifier:vierge` avant tout autre script du paquet. Pour un clone Git neuf, utilise `npm run verifier:clone`. Sous Windows, utilise `npm.cmd` pour chaque commande. Si le contrôle échoue, ne contourne pas l’inventaire et n’efface rien.
3. Lance `npm run installer` puis `npm run verifier`. Ces étapes téléchargent les composants et compilent le logiciel. Laisse terminer. Vérifie que le port local est libre. En cas de conflit, conserve le programme en cours et choisis un autre port avec `npm run configurer` dans cette copie neuve.
4. Utilise le lanceur du système ou `npm start`. Ouvre l’adresse locale affichée dans un profil de navigateur réservé à l’essai. Crée un pseudo fictif et un exercice simple, puis rouvre l’application. Montre comment arrêter le serveur, relancer et sauvegarder le travail. La progression dépend du navigateur et de l’adresse, port compris.

## Recette Windows

Pour une demande de recette, réalise également les vérifications suivantes. Note chaque résultat comme réussi, échoué ou non testé. Ne modifie pas les sources du ZIP pendant la recette.

1. Utilise une extraction dans un chemin personnel court, avec des espaces et un accent, sur le disque local hors synchronisation. Vérifie la version de Windows, l’architecture, `node --version` et `npm.cmd --version`. Suis les étapes 1 à 3 de l’installation sur un seul ordinateur, puis lance séparément `npm.cmd test` et `npm.cmd run typecheck`.
2. Pour l’étape 4, utilise **Lancer.cmd** depuis l’Explorateur et vérifie que le navigateur s’ouvre. Si tu n’as pas accès au bureau, demande à l’adulte de double-cliquer et de confirmer ce qu’il voit. Un lancement en terminal ne valide pas le double-clic.
3. Dans un profil de navigateur de test, crée le pseudo Soleil et un devoir fictif « Combien font 3 × 4 ? ». Vérifie l’affichage du devoir côté enfant. Dans les réglages parentaux, exporte le profil hors du logiciel. Arrête uniquement ton instance, relance et vérifie la persistance du devoir.
4. Dans un deuxième profil de navigateur vide, choisis « Retrouver un profil ». Restaure l’export fictif et vérifie le pseudo et le devoir après rechargement. Laisse intacts le premier profil et les fichiers existants. Termine en arrêtant uniquement les processus lancés pour cet essai.
5. Rends un bilan court avec les versions, les étapes réellement essayées, le premier message utile de chaque erreur, les étapes pour la reproduire et les points non vérifiés. Masque les chemins personnels et les identifiants. Aucun envoi de fichier, aucune publication et aucun changement sur le VPS.

## Installation sur un serveur familial

1. Clarifie les besoins. Une même famille, un ou deux adultes, combien d’enfants, quels appareils et quelles options ? Vérifie que tous les parents peuvent légitimement accéder à tous les enfants du cartable. Sinon, propose des installations séparées. Demande si un site familial est déjà en service. Dans ce cas, commence par étudier son utilisation et sa sauvegarde.
2. Prépare deux scénarios si nécessaire, essai sur ordinateur et serveur Linux dédié. Distingue les frais récurrents du VPS, de l’adresse du site, des sauvegardes et des services optionnels. Vérifie les tarifs en vigueur avant une décision. Ne commande rien. Explique qui aura la responsabilité de la maintenance et de la reprise.
3. Sur la machine autorisée uniquement, suis [le guide du serveur](serveur/GUIDE.md). Vérifie les ressources, Docker, Docker Compose, Node.js, npm, l’adresse du site et la disponibilité des ports 80 et 443. Ne déplace aucun autre service. Si le serveur contient déjà Précepteur, préserve ses données et arrête l’installation neuve.
4. Transfère seulement le ZIP vierge validé vers le serveur autorisé. Vérifie l’empreinte et l’extraction. Guide l’adulte dans `npm run famille` sur son terminal privé. Commence avec les options IA désactivées. Exécute `npm run famille -- verifier`. Présente les choix et les effets avant d’ouvrir le site. Attends l’accord explicite de l’adulte pour démarrer.
5. Après démarrage, vérifie le HTTPS et le refus d’accès anonyme au cartable. L’adulte consulte seul `npm run famille -- acces`. N’exécute pas cette commande à sa place. Accompagne la création du responsable, la liaison du compte enfant et, si souhaité, l’invitation du second parent. Vérifie un devoir fictif sur les deux appareils avant tout vrai travail.
6. Ajoute les abonnements un à un, seulement à la demande du parent, en suivant le [README](README.md). Explique les données transmises et demande un accord avant tout essai consommant des crédits. Fais réaliser puis vérifier une sauvegarde. Remets une fiche simple avec l’adresse du site, les procédures de redémarrage, d’export, de retrait d’un accès et la date du prochain contrôle. Cette fiche ne contient aucun secret.
