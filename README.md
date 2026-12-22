# Précepteur à la maison

Précepteur aide votre enfant à revoir une leçon, à s’exercer et à comprendre ses erreurs. **Pour essayer, un ordinateur suffit.** Vous pouvez commencer sans serveur, sans compte d’intelligence artificielle et sans carte bancaire.

## Par où commencer ?

| Votre situation | Le choix le plus simple |
| --- | --- |
| Je veux essayer sur un ordinateur | Suivez les trois étapes ci-dessous. Le travail reste dans ce navigateur. |
| Mon enfant change de maison ou d’ordinateur | [Un seul cartable pour deux maisons](#un-cartable-dans-deux-maisons). Chaque parent a son accès. |
| Je veux préparer des leçons depuis une photo, faire corriger une réponse ou écouter l’anglais | [Choisissez uniquement le service utile](#choisir-ses-comptes). Ces options utilisent le serveur familial. |
| Un proche a déjà installé Précepteur pour notre famille | Demandez-lui l’adresse du site et votre accès personnel. Il suffit d’un navigateur. |

## Essayer sur un ordinateur

1. **Préparez le dossier.** Téléchargez le ZIP de l’édition familiale, puis choisissez « Extraire tout » sous Windows ou ouvrez le ZIP sur Mac. Placez le dossier `precepteur` dans vos documents personnels, hors d’un dossier partagé.
2. **Lancez Précepteur.** Installez [Node.js version 24 avec npm](https://nodejs.org/fr/download) en gardant les options proposées. Double-cliquez sur **Lancer.cmd** sous Windows ou **Lancer.command** sur Mac. Internet est nécessaire la première fois. Laissez la fenêtre ouverte quelques minutes.
3. **Faites un essai.** Dans le navigateur, choisissez un pseudo. Préparez un devoir très court dans l’espace Parents. Fermez puis rouvrez l’onglet dans le même navigateur pour vérifier que vous retrouvez votre travail.

Si le navigateur ne s’ouvre pas, utilisez [l’adresse locale habituelle](http://127.0.0.1:3210) ou celle affichée dans la fenêtre. Pour arrêter, appuyez sur **Ctrl+C** dans le terminal. Au prochain démarrage, utilisez le même lanceur. Sous Linux, ou si le double-clic est bloqué, ouvrez le terminal dans le dossier et lancez `npm start` (`npm.cmd start` sous Windows).

## Faire installer Précepteur par votre IA

Utilisez un assistant qui peut travailler sur votre ordinateur, par exemple [Codex](https://developers.openai.com/codex/app/). Connectez-vous vous-même. Ouvrez le dossier extrait qui contient ce README et démarrez une conversation dans ce dossier. Si votre assistant ne peut que discuter, demandez-lui de vous guider, un écran à la fois.

**Pour essayer sur ce PC ou ce Mac**, copiez cette demande.

> Installe Précepteur pour un seul ordinateur en suivant INSTALLATION-IA.md. Vérifie le dossier et Node.js, lance l’application et teste un devoir fictif. Garde tout en local. Ne supprime aucune donnée. Explique-moi comment rouvrir l’application et sauvegarder le travail.

**Pour utiliser plusieurs appareils**, copiez plutôt cette demande.

> Aide-moi à installer un seul Précepteur pour notre famille en suivant INSTALLATION-IA.md. Demande-moi combien de parents et d’enfants l’utiliseront et si nous avons déjà un serveur. Présente les frais récurrents et les étapes avant toute commande payante ou ouverture sur Internet. Laisse-moi saisir mes secrets moi-même.

[Consulter les étapes de l’assistant et le test Windows](INSTALLATION-IA.md).

L’assistant qui installe le logiciel et les services utilisés ensuite par l’enfant sont deux choix indépendants. **Ne collez jamais dans une conversation un mot de passe, un code de connexion, une clé API, une sauvegarde ou une vraie copie d’élève.**

## Un cartable dans deux maisons

Un **VPS** est un ordinateur que vous louez et qui reste allumé quand les ordinateurs des parents sont éteints. Une seule installation et une seule adresse suffisent pour la famille. Prévoyez le prix mensuel du serveur, le renouvellement de l’adresse du site et les sauvegardes. Demandez qui effectuera les mises à jour et la récupération en cas de panne. Si un serveur est déjà disponible, vérifiez d’abord qu’il convient.

1. Un adulte suit le [guide du serveur familial](serveur/GUIDE.md) ou utilise la demande ci-dessus. Il choisit le deuxième compte parent si nécessaire. Pour commencer, il peut laisser toutes les options d’IA désactivées.
2. Le responsable crée **un profil par enfant**. Dans **Parents → Famille → Partager entre deux maisons**, il invite l’autre parent. L’autre parent ouvre le lien privé sous 72 heures avec son compte `parent2` et accepte l’invitation. Transmettez son mot de passe séparément. Gardez le compte `parent` et le code famille pour le responsable.
3. Dans les deux maisons, l’enfant utilise la même adresse et son même compte enfant, dans un profil de navigateur distinct. Essayez un devoir fictif, vérifiez que son état est à jour ailleurs, puis commencez les vrais exercices. Les documents restés uniquement dans un navigateur demandent un export séparé.

**Les deux parents ont accès à tous les enfants du cartable, actuels et futurs.** Si chacun doit voir des enfants différents, utilisez des installations séparées. [Voir les droits, la première connexion et le retrait d’un accès](serveur/GUIDE.md#deux-maisons).

## Choisir ses comptes

Les comptes ci-dessous appartiennent aux adultes. L’enfant utilise uniquement Précepteur. Commencez par le besoin prioritaire. Vérifiez le tarif, les limites et [les données transmises](CONFIDENTIALITE.md) avant d’activer un service. Une clé API est un mot de passe destiné à un logiciel. Saisissez-la uniquement dans l’invite masquée du serveur.

| Vous voulez… | Compte utile | Frais à vérifier |
| --- | --- | --- |
| Préparer des cours depuis des photos | Claude, chez Anthropic | Accès aux connecteurs et limites de votre offre |
| Faire corriger les réponses et créer avec Piko | OpenAI | API à l’usage ou offre compatible avec Codex |
| Écouter les passages scolaires | ElevenLabs | Crédits de synthèse vocale |

Ouvrez seulement la rubrique qui vous intéresse.

<details>
<summary><strong>Claude · Préparer une leçon ou un devoir</strong></summary>

1. Ouvrez [Claude, le service d’Anthropic](https://claude.ai/login). Choisissez votre adresse e-mail ou une connexion proposée et suivez la vérification. Vérifiez que vous pouvez ajouter un connecteur personnalisé. Vous pouvez utiliser votre compte existant. Aucune clé API Anthropic n’est à saisir dans Précepteur.
2. Activez Claude dans l’assistant du serveur. Dans **Parents → Réglages → Claude**, copiez l’adresse terminée par `/mcp`. Dans Claude, ouvrez **Connecteurs**, ajoutez un connecteur personnalisé web et suivez les indications de Précepteur. Validez sur le site de la famille. [Aide officielle](https://support.claude.com/fr/articles/11175166-commencer-avec-les-connecteurs-personnalises-utilisant-mcp-distant).
3. Essayez « Prépare un brouillon de trois questions sur les saisons. Montre-moi ce qu’il faut vérifier. Ne publie rien. » Retrouvez-le dans **À valider**. Pour une photo, masquez d’abord le nom, l’école et les visages. Demandez à Claude de signaler les éléments illisibles avant de créer le devoir.

</details>

<details>
<summary><strong>OpenAI · Corriger les réponses ou créer avec Piko</strong></summary>

1. Ouvrez [ChatGPT](https://chatgpt.com/auth/login), choisissez l’inscription si nécessaire et terminez la vérification. Si vous avez déjà un compte, connectez-vous. Vérifiez l’accès à Codex et au modèle demandé dans le [guide du serveur](serveur/GUIDE.md) avant tout achat.
2. Pour les tâches automatiques, utilisez de préférence une [clé API OpenAI dédiée](https://platform.openai.com/api-keys). Choisissez votre projet, créez la clé et vérifiez [la facturation de l’API](https://platform.openai.com/settings/organization/billing/overview), séparée de ChatGPT. Choisissez `api` dans l’assistant du serveur. Si votre abonnement et ses conditions autorisent cet usage, vous pouvez choisir `chatgpt` et valider l’appareil sur le site officiel. [Modes de connexion](https://developers.openai.com/codex/auth/).
3. Activez les corrections souhaitées et vérifiez les autorisations parentales et scolaires. Essayez une réponse inventée. Une connexion réussie ne garantit pas que le modèle demandé soit disponible. Les essais réels peuvent consommer des crédits.

</details>

<details>
<summary><strong>ElevenLabs · Écouter les passages en français et en anglais</strong></summary>

1. [Créez un compte ElevenLabs](https://elevenlabs.io/sign-up) ou connectez-vous. Vérifiez votre adresse et les crédits disponibles.
2. Dans **API Keys**, créez une [clé dédiée](https://elevenlabs.io/docs/api-reference/authentication) limitée à la synthèse vocale, avec un plafond de crédits. Dans **My Voices**, écoutez les voix puis ouvrez **… → Copy voice ID** pour une voix française et une anglaise. [Trouver ces identifiants](https://elevenlabs.io/docs/help-center/technical/how-do-i-find-the-voice-id-of-my-voices-via-the-website-and-api).
3. Activez les voix dans l’assistant du serveur. Saisissez la clé puis les deux identifiants. Demandez une courte fiche fictive avec une phrase dans chaque langue et vérifiez la prononciation. Seuls les passages pédagogiques compatibles sont préparés.

</details>

Pour ajouter une option plus tard, suivez [les étapes de configuration et de redémarrage](serveur/GUIDE.md). Gardez toujours une sauvegarde avant de changer d’installation.

## Découvrir les possibilités de Précepteur

Dans l’espace Parents, ouvrez **Guide des parents**. La rubrique « Partir d’une photo » explique comment récupérer une consigne à partir du cahier. Le guide présente aussi les aides à la lecture, les révisions et la sauvegarde. Les exemples du connecteur MCP montrent ce que permet un site familial configuré avec Claude. Cette édition locale fonctionne sans ce service.

## Garder le travail de mon enfant sur cet ordinateur

La progression dépend du profil du navigateur et de l’adresse exacte, numéro de port compris. Réutilisez le même navigateur et évitez le mode privé. Sur un ordinateur partagé, utilisez des comptes système distincts. Le code parent protège l’accès aux réglages dans l’application.

- **Sauvegarder** — Dans l’espace Parents, ouvrez Réglages, puis Sauvegarde. Téléchargez un fichier par enfant. Rangez-le dans un endroit privé, hors du dossier de Précepteur. Le fichier et son nom peuvent contenir des informations personnelles. Ne placez jamais de documents dans le sous-dossier `public`, dont le contenu est accessible depuis le navigateur. Pour le Studio, choisissez « Télécharger mes créations » dans Mes projets. Pour chaque programme de l’Atelier, choisissez « Garder une copie .txt ».
- **Restaurer** — Au premier écran, choisissez « Retrouver un profil », puis sélectionnez votre fichier. Vous pouvez aussi restaurer une copie depuis les réglages. Vérifiez le profil et la date avant de confirmer le remplacement. Sur une installation neuve, choisissez un nouveau code parent. Le fichier ne contient pas le code précédent.
- **Changer de version** — Exportez d’abord une sauvegarde, arrêtez la version précédente et décompressez la nouvelle dans un dossier vide. Gardez le même port et le même navigateur. Vérifiez votre progression avant de retirer l’ancienne version.

## Régler le port et la dictée

La configuration par défaut convient pour un seul ordinateur. Le lanceur crée `configuration.json` au premier démarrage. Il écoute sur `127.0.0.1` uniquement. Gardez cette installation sur l’ordinateur familial, sans l’exposer à Internet.

Pour modifier les réglages, arrêtez Précepteur, puis tapez `npm run configurer` dans le dossier. Sous Windows, remplacez `npm` par `npm.cmd`. Appuyez sur Entrée pour conserver un choix. Relancez ensuite l’application.

- **Port occupé** — Vérifiez d’abord si Précepteur fonctionne déjà. Le port habituel est 3210. Si vous devez le changer, sauvegardez d’abord la progression. Utilisez ensuite l’adresse affichée au démarrage.
- **Dictée** — Elle est désactivée au départ. Si vous l’activez pour cette installation et autorisez le micro, le navigateur peut transmettre la voix à son fournisseur. Ce choix s’applique à tous les enfants sur cette installation et déclenche une nouvelle préparation. La saisie au clavier reste disponible.

## Ce que contient cette édition

Les profils, les outils et les exercices locaux fonctionnent sur cet ordinateur. L’Observatoire propose des schémas agrandissables. Pour la matière noire, les deux vitesses sont calculées dans une galaxie simulée. La comparaison sert à comprendre ce que change le halo.

Les enregistrements vocaux, les grandes planches illustrées, les portraits et les textures HD sont exclus. Les couvertures de leçon figurent dans les deux modes. Certaines vues et activités d’écoute ne sont donc pas disponibles en entier. La correction distante, la génération par IA, l’association d’un téléphone, les notifications serveur et la synchronisation entre appareils se règlent avec [l’assistant du serveur familial](serveur/GUIDE.md). Les liens pédagogiques externes nécessitent Internet.

## Si le premier démarrage bloque

- **Windows** — Extrayez tout le ZIP dans un dossier court, puis essayez `npm.cmd start` dans le terminal de ce dossier. Si npm est absent, installez Node 24, fermez le terminal et ouvrez-le à nouveau.
- **Mac** — Si le double-clic est bloqué, conservez vos protections. Ouvrez Terminal dans le dossier extrait et utilisez `npm start` après vérification de la provenance du paquet.
- **Page vide** — Attendez le message de fin de préparation et utilisez l’adresse indiquée dans la fenêtre. Si un autre programme occupe ce port, consultez la section sur le port avant tout changement.
- **Installation interrompue** — Vérifiez l’espace disque et la connexion. Gardez vos sauvegardes en dehors de Précepteur. Réessayez depuis un dossier neuf avec le même navigateur et le même port.

## Vérifier et modifier les sources

- Après un clonage Git, utilisez `npm run verifier:clone` avant la première installation. Seul le dossier technique Git à la racine est écarté de ce contrôle. Réservez `npm run verifier:vierge` aux archives extraites.

- Avant la première utilisation, `npm run verifier:vierge` vérifie l’extraction et refuse tout ajout, y compris les réglages, un historique Git ou une installation antérieure.
- `npm run verifier` compare les fichiers distribués à l’inventaire et vérifie la configuration, sans installer l’application. Il signale les fichiers supplémentaires, en ignorant les répertoires techniques de Git, de Next et des dépendances, ainsi que les fichiers locaux attendus. Au lancement, un fichier imprévu dans `public` empêche le démarrage. Déplacez-le dans un endroit privé, puis relancez. Ce contrôle ne certifie pas la provenance de l’archive.
- En cas d’erreur sur une copie d’origine, repartez d’une extraction vierge. Pour compiler vos propres modifications ou réparer une installation incomplète, utilisez `npm run installer`. Cette commande réinstalle les dépendances et reconstruit l’application sans ouvrir de serveur.
- Après installation, `npm test` et `npm run typecheck` permettent de contrôler les changements.

Le code original est proposé pour les usages non commerciaux selon [la licence jointe](LICENSE). Les [ressources tierces](TIERS.md) conservent leurs conditions. Partagez uniquement une archive vierge. Ne joignez ni copie d’élève, ni enregistrement, ni sauvegarde, ni journal privé à un signalement.
