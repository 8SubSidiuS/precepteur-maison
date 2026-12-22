# Installer le serveur de votre famille

**Vous utilisez un seul ordinateur ?** Commencez par [le lanceur local](../README.md). Il fonctionne sans abonnement. Si vous avez déjà des profils, exportez une sauvegarde par enfant et les projets du Studio avant de changer d’adresse. Rien ne sera transféré automatiquement.

Pour être accompagné, ouvrez [les demandes prêtes à copier](../README.md#faire-installer-précepteur-par-votre-ia). Si vous avez déjà une adresse de connexion, demandez au responsable de la famille de vous inviter avant de louer quoi que ce soit.

## 1. Choisir les services

Le cartable, la synchronisation et la protection du site sont inclus. Toutes les options ci-dessous sont désactivées au départ. Vous pouvez les ajouter plus tard. Chaque prestataire applique ses propres conditions, limites d’usage et tarifs. Gardez les abonnements au nom d’un adulte. Les enfants n’ont besoin que de leur accès au site.

| Besoin | À prévoir | Ce qui peut quitter le serveur |
| --- | --- | --- |
| Préparer un devoir ou une leçon à partir d’une consigne | Compte Claude autorisant un connecteur personnalisé | Les documents fournis à Claude et les informations que vous l’autorisez à consulter |
| Créer dans Mon jeu avec Piko | Codex avec un compte éligible ou une clé API OpenAI dédiée | Les éléments de jeu nécessaires à la demande |
| Obtenir une correction écrite, orale, sur carte ou sur papier | Codex et option Corrections | Consigne et réponse, transcription, tracés ou feuille photographiée selon l’exercice |
| Faire lire les contenus scolaires en français et anglais | Clé API ElevenLabs avec crédits et deux identifiants de voix | Passages scolaires autorisés pour la synthèse |
| Programmer dans l’Atelier | Serveur suffisamment puissant et téléchargement de plusieurs Go | Le modèle est téléchargé une fois. Les demandes de programmation sont traitées sur le serveur. |
| Recevoir des rappels | Navigateur compatible autorisé sur chaque appareil | Abonnement et messages chiffrés via le service de notification du navigateur |
| Dicter | Micro et navigateur compatible | Selon le navigateur, la voix peut être transmise à son fournisseur. Ce choix vaut pour toute la famille. |

Le QR code sert à photographier une feuille depuis un téléphone pour un exercice compatible avec la correction sur papier. Le téléphone doit pouvoir ouvrir le site HTTPS. Cadrez la réponse seule, sans nom, visage, établissement ni autres élèves. Un texte ou une photo peut contenir des renseignements personnels même si le logiciel ne joint aucun identifiant.

## 2. Préparer l’installation

Un adulte installe le site sur son propre serveur pour une famille, même si les parents vivent à des adresses différentes. Cette procédure vise un serveur Linux avec Docker, Docker Compose récent, Node.js 24 et npm. Les services Codex utilisent les binaires Linux x86-64 ou ARM64 correspondant au moteur Docker. Prévoyez de l’espace pour la compilation, les images et les sauvegardes. Pour l’Atelier, prévoyez au moins 8 Go de mémoire sur la machine.

1. Réservez un domaine dédié, par exemple `ecole.example.org`. Faites pointer son enregistrement DNS vers le serveur. Vérifiez aussi l’adresse IPv6 si elle existe. Les ports 80 et 443 doivent être libres sur cette machine et accessibles pour [le HTTPS automatique de Caddy](https://caddyserver.com/docs/automatic-https). Si un autre site occupe déjà ces ports, utilisez une machine dédiée. L’assistant ne modifie aucun autre site.
2. Extrayez une archive neuve dans un dossier privé sur ce serveur. Ouvrez un terminal à cet endroit, avec le même compte système pour toutes les étapes. Avant la première installation, utilisez `npm run verifier:vierge` pour le ZIP ou `npm run verifier:clone` pour un clone Git neuf.
3. Lancez `npm run famille`. Indiquez le domaine et le nombre d’accès enfant. Sélectionnez seulement les services voulus. Validez l’enregistrement des réglages. Aucun site ne démarre à cette étape.
4. Lancez `npm run famille -- verifier` pour contrôler la distribution et la composition des services hors ligne. Cette vérification laisse vos crédits intacts. Elle ne teste ni la validité des abonnements ni l’accès au domaine.
5. Quand vous êtes prêt, lancez `npm run famille -- demarrer` puis confirmez. Le premier démarrage télécharge les composants, construit l’application et vous guide pour la connexion Codex si vous l’avez choisie. Seule l’entrée HTTPS est destinée à la navigation. Le serveur redirige HTTP vers HTTPS.
6. Sur un terminal privé, lancez `npm run famille -- acces`. Notez le mot de passe de chaque compte et le **code famille** dans un gestionnaire de mots de passe. Cette commande masque les clés des prestataires. Elle affiche les mots de passe à l’écran, y compris dans le défilement du terminal.

### Vérifier sur cet ordinateur sans ouvrir le site au réseau

Avec Docker Desktop, la commande `npm run famille:essai` crée un foyer séparé dans `~/.precepteur-essai`. Réservez-le aux exemples fictifs. Il utilise un cartable, des comptes, des clés et des volumes distincts. Un appel réel à un fournisseur peut consommer votre forfait, même pendant un essai.

- Lancez `npm run famille:essai -- verifier`, puis `npm run famille:essai -- demarrer`. Le seul port publié est le 38443 sur la boucle locale IPv4. Les services de cet essai ne redémarrent pas automatiquement.
- Lancez `npm run famille:essai -- etat` pour contrôler HTTPS, le refus de l’accès anonyme et les identités avec l’autorité de certification de cette installation. Ce contrôle ne modifie pas les certificats de l’ordinateur. Le certificat public de cet essai est copié dans `~/.precepteur-essai/essai.crt`.
- Pour ouvrir `https://localhost:38443`, créez un profil Firefox réservé à cet essai et importez ce certificat dans **Paramètres → Vie privée et sécurité → Certificats → Afficher les certificats → Autorités**. Réservez ce profil à ce site. Ne modifiez pas les certificats de votre ordinateur ou de votre navigateur habituel. Supprimez le profil à la fin de votre essai.
- Les connecteurs distants de Claude et les téléphones extérieurs ne peuvent pas joindre cet essai. Un client de test sur la même machine peut utiliser le MCP local avec autorisation parentale, OAuth et PKCE. L’adresse de retour locale autorisée uniquement dans ce mode est `http://127.0.0.1:38444/callback`.
- Utilisez `npm run famille:essai -- deconnecter` si vous avez lié Codex, puis `npm run famille:essai -- arreter`. Les données restent sur votre ordinateur. Les réglages de cet essai ne sont pas repris par le serveur familial.

## 3. Créer le cartable

- **Parent**. Ouvrez votre domaine HTTPS et identifiez-vous avec `parent` et son mot de passe. Choisissez un pseudo et votre code parent à quatre chiffres dans l’application. Ouvrez `/parents/famille`. Le code famille long permet d’enregistrer votre première clé d’accès sur l’appareil du parent. Confirmez votre rôle de responsable et ajoutez les enfants manquants.
- **Enfant**. Utilisez une session système ou un profil de navigateur distinct, même sur un seul ordinateur. La connexion du site reste mémorisée par le navigateur. Ouvrez le même domaine avec `enfant1` et son mot de passe. Choisissez « Devoirs de ma famille » ou ouvrez `/devoirs-famille`, puis « Afficher mon code ». Reportez ce code temporaire dans le profil correspondant sur `/parents/famille`. Répétez avec `enfant2`, etc.
- **Appareils**. Dans Parents → Réglages → Appareils, associez le navigateur avec le code famille lorsque cette étape est proposée. Confirmez les destinataires. Vérifiez avec un exercice fictif que chaque enfant retrouve son propre travail. Conservez une sauvegarde séparée avant de restaurer un profil.
- **Confidentialité**. Le mot de passe du site, le code parent local, le code famille et la clé d’accès parent ont des rôles différents. Réservez les trois derniers à l’adulte. L’assistant crée un compte responsable, jusqu’à douze accès enfant et, sur demande, un deuxième compte parent.

### Deux maisons

Une installation peut servir **la même famille à plusieurs adresses**. Il suffit que chaque maison puisse ouvrir le même site HTTPS. L’adresse locale `127.0.0.1` fonctionne seulement sur l’ordinateur où Précepteur est installé. Deux installations indépendantes ne regroupent pas automatiquement leurs travaux.

**Décidez ensemble du partage avant de commencer.** Chaque parent pourra consulter le travail partagé de tous les enfants actuels et futurs, préparer des contenus, modifier les réglages familiaux et utiliser les services autorisés. Seul le responsable peut inviter un adulte. Il n’existe pas de cloisonnement par enfant entre ces deux parents. Si certains profils doivent rester séparés, n’activez pas ce partage. La personne qui administre le serveur a aussi la maîtrise technique des données et des mots de passe du site.

1. **Préparer le compte.** Dans `npm run famille`, indiquez le nombre d’enfants, puis répondez oui au deuxième compte parent. Si le site existe déjà dans cette édition, sauvegardez-le avant la modification. Appliquez avec `npm run famille -- verifier` puis `npm run famille -- demarrer`. Le nouveau compte `parent2` n’a encore aucun droit sur les enfants.
2. **Créer le lien.** Le responsable se connecte avec `parent` et crée d’abord le profil de l’enfant. Dans **Parents → Famille** (`/parents/famille`), ouvrez **Partager entre deux maisons**. Indiquez un pseudo, confirmez que vous partagez tous les profils et choisissez **Créer le lien privé**. Copiez le lien et donnez-le directement à l’adulte concerné. Aucun service d’e-mail n’est nécessaire.
3. **Transmettre l’accès.** Dans un terminal privé, consultez `npm run famille -- acces`. Transmettez uniquement le mot de passe de `parent2` par un autre moyen sûr. Ne partagez jamais le reste de l’écran, le code famille, le compte responsable ou vos abonnements personnels.
4. **Accepter.** Dans les 72 heures, l’autre parent ouvre le lien dans un profil de navigateur réservé à cet adulte, se connecte avec `parent2` et son mot de passe et vérifie les pseudos. Il sélectionne **Accepter l’invitation** puis choisit son code local. Pour revenir, ouvrir `/famille` sur le même site. Si l’écran montre le compte de l’enfant, ouvrez le lien dans un autre profil de navigateur.
5. **Essayer dans les deux sens.** Utilisez un seul profil et un seul compte par enfant. Le premier parent prépare un devoir fictif. Vérifiez sa présence depuis l’autre maison et sa reprise par l’enfant. Pour un élément manquant, vérifiez l’adresse, le profil et l’état de synchronisation avant de recréer un devoir. Les documents et projets purement locaux nécessitent un export.

**Changer d’avis.** Avant acceptation, le responsable peut annuler le lien. Après acceptation, dans la section des parents invités, **Retirer cet accès** retire les droits sur le cartable. Les copies déjà téléchargées restent sur les appareils. Pour bloquer aussi la connexion au site, arrêtez-le, exécutez `npm run famille -- suspendre`, choisissez `parent2` et redémarrez. Une réactivation après suspension change le mot de passe et nécessite une nouvelle invitation. Avant de changer de destinataire, retirez les droits précédents et renouvelez impérativement le mot de passe du compte. En cas de perte du lien ou de fuite du mot de passe, annulez le lien et remplacez le mot de passe avant de poursuivre.

## 4. Brancher vos abonnements

[Créer les comptes pas à pas](../README.md#choisir-ses-comptes). Un adulte peut configurer les voix et la correction pour la famille. Chaque adulte qui souhaite préparer des leçons dans Claude utilise son propre compte et sa propre autorisation.

### Claude et le connecteur MCP

[Les connecteurs distants de Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) demandent une adresse accessible depuis les serveurs d’Anthropic. Une adresse locale ou un domaine accessible seulement derrière un réseau privé ne convient pas à cette option.

Avec le compte parent, allez dans **Parents → Réglages → Claude**. Suivez le guide pour créer le connecteur personnalisé dans Claude, avec l’adresse HTTPS terminée par `/mcp` et les informations de connexion fournies dans l’application. Validez l’autorisation sur votre propre domaine. Commencez avec la relecture obligatoire. Ne donnez ni mot de passe, ni clé, ni code famille dans une conversation.

Premier essai conseillé dans Claude, en utilisant le pseudo de test choisi dans l’application.

> Prépare un brouillon de trois questions sur les saisons. Montre-moi ce que je dois vérifier avant de l’envoyer. Ne publie rien.

Contrôlez le destinataire, les documents, les réponses attendues et les règles de correction dans « À valider ». Une autorisation d’envoi direct se décide séparément pour chaque enfant.

### Codex, Piko et les corrections

L’assistant propose deux modes indépendants. Pour les usages automatisés, [OpenAI recommande une clé API](https://developers.openai.com/codex/auth/). Choisissez `api` et saisissez la clé à l’invite masquée pendant le démarrage. La facturation est distincte du forfait ChatGPT. Fixez vos limites et surveillez vos consommations chez le fournisseur.

Si votre offre et les conditions du fournisseur permettent cet usage privé avec [Codex inclus dans ChatGPT](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), choisissez `chatgpt`. Ouvrez vous-même le lien officiel indiqué par Codex et validez l’appareil. Gardez le code d’association et vos identifiants pour vous. Le serveur utilise un volume de session dédié à chaque mode.

Le moteur attend précisément `gpt-6.3-astra`. Une connexion réussie ne garantit ni l’accès à ce modèle, ni des crédits disponibles. Une substitution de modèle est refusée. Dans Parents, autorisez Piko pour l’enfant choisi. Pour les corrections, activez aussi l’option serveur et vérifiez le règlement de l’exercice et l’accord parental. Une interdiction scolaire reste prioritaire. Essayez avec une consigne et une réponse fictives. Seul cet essai réel valide l’accès au modèle et il peut consommer votre forfait.

### ElevenLabs

Dans votre espace ElevenLabs, créez [une clé API dédiée](https://elevenlabs.io/docs/api-reference/authentication) avec accès à la synthèse vocale et un plafond adapté. Dans la bibliothèque de voix, copiez l’identifiant d’une voix française puis d’une voix anglaise que vous êtes autorisé à utiliser. Le terminal demande la clé en saisie masquée, puis les deux identifiants de 20 caractères. Pour varier les dialogues, séparez plusieurs identifiants par des virgules.

La préparation vise les passages scolaires compatibles du connecteur. Un texte libre de l’enfant ou une page dépourvue d’enregistrement peut rester silencieux. Après activation, essayez une très courte leçon fictive et vérifiez chaque langue. Cette génération consomme des crédits. Le paquet n’inclut aucun enregistrement de famille.

### Essayer les rappels sur votre appareil

Dans **Mes rappels**, ouvrez **Notifications sur cet appareil**, puis **Activer sur cet appareil**. Choisissez un ordinateur ou un téléphone personnel. Relier un autre appareil remplace le précédent pour ce compte. Le navigateur vous demandera votre accord.

Choisissez **Tester sur cet appareil**. Cherchez « Voici le rappel d’essai que tu as demandé. » dans les notifications de votre appareil. La vérification dure au maximum une minute. Vous pouvez revenir à l’écran d’accueil du téléphone pendant ce temps.

- « Reçu par ce navigateur » confirme que le navigateur a accepté la demande d’affichage. Seul un appui sur la notification permet à Précepteur de signaler son ouverture pendant l’essai.
- Si aucune bannière n’apparaît, ouvrez le volet de notifications. Sur Android, [Chrome peut masquer le texte derrière un avertissement](https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=fr). Si vous attendiez ce rappel et reconnaissez l’adresse exacte de votre installation, choisissez **Afficher la notification** sur cette seule carte. En cas de doute, laissez-la fermée. Conservez les protections de Chrome.
- La rubrique **Je ne vois pas le rappel** indique l’adresse à comparer. Si le volet est vide, vérifiez le mode silencieux et les réglages d’affichage de votre appareil.
- Si la réception reste incertaine, vérifiez la connexion, les autorisations du site dans le navigateur et celles du navigateur dans les réglages du téléphone. Un nouvel essai est possible après une minute.
- Si l’inscription a expiré, choisissez de nouveau **Activer sur cet appareil** pour la renouveler.

Pour arrêter les envois, choisissez **Désactiver les notifications**.

### Essayer la dictée

Après un changement du réglage, relancez le serveur familial et rouvrez Précepteur pour charger la mise à jour. Dans une leçon avec réponse orale, choisissez **Dis-le à voix haute** et essayez « Le ciel est bleu ». Le navigateur peut demander l’accès au micro et transmettre la voix à son fournisseur. L’enfant peut relire, réenregistrer ou valider sa réponse. S’il manque le bouton, vérifiez le réglage de dictée et la compatibilité du navigateur. Les voix de lecture ElevenLabs se règlent séparément.

### Photographier deux étapes d’un devoir

Sur l’ordinateur, ouvrez un exercice autorisé et choisissez **Vérifier ma feuille en photo**. Scannez le QR dans les cinq minutes. Comparez le code affiché sur les deux appareils. Sur le téléphone, cadrez uniquement la réponse, vérifiez l’aperçu puis confirmez l’envoi à Codex. Laissez cette page ouverte. Pour la suite du même devoir, redemandez une photo sur l’ordinateur et vérifiez le numéro de l’étape sur le téléphone. Si la liaison a expiré, affichez un nouveau QR. Ce parcours nécessite que le téléphone puisse joindre le domaine HTTPS du foyer.

## 5. Contrôler ou modifier les services

- `npm run famille -- etat` indique les conteneurs et la présence de la session Codex. Consultez aussi **Guide des parents → Configurer les services de ma famille**. Le guide indique les options sélectionnées sur le serveur, sans afficher de clé. Vérifiez chaque droit côté parent.
- Pour modifier un choix ou ajouter un enfant, relancez `npm run famille`. Entrée conserve le choix proposé. Appliquez avec `npm run famille -- demarrer`. Les services redémarrent. Les comptes existants, les volumes et les clés de notifications sont conservés. Ne réattribuez jamais un compte enfant à un autre enfant.
- `npm run famille -- connecter` reconnecte Codex. Avant de changer de mode, de céder la machine ou de désactiver le service, utilisez `npm run famille -- deconnecter` sur le mode actif. Révoquez aussi les connexions chez les fournisseurs concernés. Révoquez Claude dans Précepteur et chez Claude.
- `npm run famille -- arreter` arrête le site en conservant les volumes. Pour mettre à jour, sauvegardez d’abord, extrayez la nouvelle version ailleurs puis réutilisez le même compte système et le même domaine.
- Les réglages privés sont conservés dans `~/.precepteur-maison` sur le serveur. Ce dossier et les volumes Docker contiennent des données sensibles. Limitez l’accès au compte système et aux administrateurs Docker. Les clés locales sont protégées par les permissions du système de fichiers et restent lisibles par son administrateur. Gardez les sauvegardes chiffrées hors du dossier de l’application. Une copie des sources ne sauvegarde ni les profils, ni les volumes, ni vos clés.
- Si le site ne répond pas, vérifiez le domaine, les ports, les ressources et Docker. Si une option reste indisponible, contrôlez d’abord le compte connecté, le profil associé et l’autorisation parentale. En cas de doute, désactivez l’option et conservez le travail de l’enfant. Ne publiez jamais la sortie complète de Docker, un code, une photo de travail ou le dossier privé.

## 6. Protéger le cartable

Ces opérations s’effectuent sur le serveur avec le compte système de l’installation. Pour un essai local, remplacez partout `famille` par `famille:essai`. Gardez uniquement des contenus fictifs dans ce mode. L’assistant sépare les deux installations.

### Sauvegarder avant une mise à jour

1. Finissez la synchronisation, exportez une sauvegarde par enfant et les projets locaux. Fermez les navigateurs du foyer. Gardez aussi le ZIP de la version qui fonctionne.
2. Lancez `npm run famille -- arreter`. Attendez la fin de la commande. Le cartable doit être au repos.
3. Lancez `npm run famille -- sauvegarder`. Choisissez un fichier neuf avec un chemin complet se terminant par `.pfoyer`, dans un dossier privé existant hors de Précepteur. Par exemple, sur un disque externe monté sous Linux, `/media/coffre/cartable-01.pfoyer`. Utilisez une longue phrase secrète unique d’au moins 16 caractères. Gardez-la séparément dans votre gestionnaire de mots de passe.
4. Attendez la confirmation. Pour vérifier plus tard que la copie est lisible, utilisez `npm run famille -- controler`. Essayez régulièrement une restauration sur une autre machine isolée, sans exposer de second serveur sur Internet.
5. Pour reprendre immédiatement, utilisez `npm run famille -- demarrer`. Pour mettre à jour, lancez la même commande depuis la nouvelle extraction vérifiée avec le même compte système. Vérifiez le contenu de chaque cartable avec des comptes séparés.

La copie rassemble le volume de données partagé et les réglages du foyer, y compris les mots de passe, les droits et les clés configurées dans ces réglages. Elle est chiffrée avec AES-256-GCM et une clé dérivée de la phrase par scrypt. La phrase perdue ne peut pas être récupérée. Les sessions Codex, les certificats, les modèles téléchargés, les fichiers de l’ordinateur et les données restées dans un navigateur demandent une reprise séparée. Conservez plusieurs copies datées hors du serveur.

### Reprendre après une panne ou revenir à la version précédente

- Utilisez une machine propre ou un autre compte système avec un dossier privé vide et un moteur Docker local. Conservez l’ancienne installation arrêtée. Choisissez le ZIP correspondant à la sauvegarde, vérifiez-le et gardez le même domaine pour les clés d’accès. Installez l’image utilitaire avec `docker pull node:24-alpine` si elle est absente.
- Lancez `npm run famille -- restaurer`. Indiquez la copie et sa phrase, puis vérifiez le domaine avant de confirmer. L’outil ne remplace aucun foyer existant. Il crée un volume distinct et laisse le site fermé.
- Vérifiez les accès avant toute remise en ligne. Une sauvegarde ancienne peut rétablir un compte suspendu, des autorisations, des clés et d’anciens travaux. Renouvelez les accès concernés. Vérifiez le serveur avec `npm run famille -- verifier`. Rétablissez le domaine, démarrez et reconnectez Codex si nécessaire. Vérifiez le compte parent, les associations, la progression et les rappels sur les appareils.
- Avant de réutiliser l’ancienne version, gardez aussi une copie de la version actuelle. Pour retrouver les données à la date précédente, restaurez son fichier sur une installation vide. Les modifications postérieures restent dans la copie la plus récente.

### Bloquer un accès ou retirer un profil

Arrêtez d’abord le site. Une modification du cartable nécessite temporairement assez de place pour en garder une deuxième copie. Choisissez le compte ou le profil avec soin. Les commandes demandent confirmation.

| Besoin | Commande |
| --- | --- |
| Changer un mot de passe sans changer le destinataire | `npm run famille -- renouveler` |
| Suspendre un compte enfant ou le deuxième parent | `npm run famille -- suspendre` |
| Rouvrir ce même accès avec un nouveau mot de passe | `npm run famille -- reactiver` |
| Effacer un profil partagé du serveur | `npm run famille -- effacer` |

La suppression demande de recopier la confirmation affichée. Elle retire les travaux, copies identifiées du coffre, photos de réponse, autorisations, rappels et progressions liés à la clé choisie. Les comptes enfant associés sont suspendus. Les ressources partagées avec d’autres enfants sont conservées. Les copies sans destinataire, les contenus du navigateur, les anciennes archives et les services tiers demandent [une vérification séparée](../CONFIDENTIALITE.md). Ne réattribuez jamais un compte à un autre enfant.

Redémarrez ensuite le serveur. Récupérez le nouveau mot de passe avec `npm run famille -- acces`. Un renouvellement ou une suspension peut nécessiter de réassocier des appareils et de réactiver les rappels. Vérifiez aussi l’accès Claude dans les réglages parentaux.

### En cas de difficulté

- **Une opération est déjà en cours.** Attendez sa fin. Après une panne, vérifiez qu’aucun assistant ni conteneur de copie ne travaille encore. Contrôlez les sauvegardes avant de retirer uniquement le dossier vide `.operation` du dossier privé.
- **Copie refusée.** Vérifiez le choix du fichier et de la phrase. Essayez la copie datée précédente. Gardez tous les volumes tant que la reprise n’a pas été vérifiée.
- **Le téléphone ne se connecte pas.** Le mode d’essai local reste limité à l’ordinateur. Pour les photos, vérifiez le domaine HTTPS depuis le téléphone et affichez un nouveau QR si le premier a expiré.
- **Claude ne voit aucun cours.** Vérifiez l’autorisation du connecteur, le pseudo associé et les brouillons en attente de relecture. Le mode privé local ne permet pas à un connecteur distant de rejoindre le site.
- **Une aide ne répond pas.** Vérifiez l’option serveur puis le droit de l’enfant. Contrôlez le forfait et l’accès au modèle sur le site du fournisseur. Gardez les clés et journaux privés.
