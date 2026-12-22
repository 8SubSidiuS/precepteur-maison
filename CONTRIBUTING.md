# Contribuer à Précepteur

Lisez la [licence non commerciale](LICENSE) et les [crédits des ressources tierces](TIERS.md). Proposez uniquement des éléments que vous pouvez partager dans ces conditions. Documentez les sources, les modifications et leur date. Pour une ressource tierce, précisez aussi son auteur et le lien vers sa licence.

## Reproduire sans données privées

Préparez un exemple court avec deux pseudos fictifs. Distinguez l’écran parent de l’écran enfant. Pour un problème de confidentialité ou d’accès, suivez [SECURITY.md](SECURITY.md). Vérifiez le nom et l’adresse d’auteur de vos commits avant de les partager.

## Essayer la version

Depuis un clone neuf, exécutez `npm run verifier:clone`. Pour le ZIP, utilisez `npm run verifier:vierge`. Installez Node 24, puis lancez `npm run installer`, `npm test` et `npm run typecheck`. Après une modification locale, le contrôle d’intégrité signale les différences avec la version distribuée. L’assistant du serveur familial exige une édition vérifiée.

Vérifiez un écran étroit et un grand écran. Testez le clavier, un texte agrandi et les aides désactivées. Un enfant doit pouvoir comprendre la prochaine action, corriger une erreur et reprendre son travail. Ajoutez un test pour la situation corrigée.

Privilégiez une modification à la fois. Dans la demande, expliquez le besoin, ce qui change et les limites de vos vérifications. Excluez les profils, travaux, paramètres, sauvegardes et documents d’école. Une demande de contribution contient uniquement les sources utiles.
