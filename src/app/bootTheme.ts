import { AVENTURIER_MAX_AGE, DEFAULT_PROFILE_AGE, EXPLORATEUR_MAX_AGE } from '@/stores/ageBands';

/**
 * Script posé dans le <head> : applique l'affichage du profil actif sur <html> AVANT le premier rendu, pour qu'aucun
 * flash de couleurs ni aucun saut de mise en page n'apparaisse quand `ThemeController` prend ensuite le relais
 * (mêmes règles que lui : thème, palier d'âge, couleur, police, taille du texte, interlettrage, mouvement).
 * Partagé par la mise en page racine et par l'écran d'erreur de dernier recours (`global-error.tsx`), qui remplace
 * la mise en page racine : il garde ainsi le thème choisi par l'enfant.
 *
 * Registre `precepteur-famille` puis `precepteur-profil@<profil>` (ancienne clé unique en repli). Un stockage absent,
 * illisible ou sans `state` ne casse rien : la feuille de style garde ses valeurs par défaut.
 */
export const BOOT_THEME_SCRIPT =
  "(function(){" +
  "var r=document.documentElement,p={};" +
  // Relire le profil est le seul geste qui peut échouer pour une raison étrangère à l'affichage (stockage refusé en navigation privée,
  // JSON abîmé) : il a son propre essai. Un seul essai pour tout le script laissait la page SANS thème, ni palier, ni couleur dès que
  // la lecture échouait, alors que les valeurs de départ (l'heure, le palier par défaut) ne dépendent d'aucun stockage.
  "try{" +
  "var ls=localStorage;" +
  "var f=(JSON.parse(ls.getItem('precepteur-famille')||'{}')||{}).state||{};" +
  "var id=f.activeProfileId;" +
  "var raw=id?ls.getItem('precepteur-profil@'+id):ls.getItem('precepteur-profil');" +
  "p=(raw&&JSON.parse(raw)||{}).state||{};" +
  "}catch(e){p={};}" +
  "try{" +
  "var h=new Date().getHours();var ev=h>=18||h<7;" +
  "var m=p.colorMode||'auto';" +
  "r.dataset.theme=m==='auto'?(ev?'soir':'doux'):m;" +
  // L'âge de départ et les seuils des paliers sont ceux du profil (`@/stores/ageBands`) : une seule définition.
  "var a=p.age||" + DEFAULT_PROFILE_AGE + ";" +
  "r.dataset.age=p.ageBandOverride||(a<=" + EXPLORATEUR_MAX_AGE + "?'explorateur':a<=" + AVENTURIER_MAX_AGE + "?'aventurier':'pilote');" +
  "r.dataset.accent=p.accent||'lagon';" +
  "r.dataset.font=p.readingFont||'lexend';" +
  "r.dataset.spacing=p.extraSpacing?'large':'normal';" +
  "r.dataset.motion=p.reducedMotion?'reduced':'full';" +
  "r.style.setProperty('--text-scale',String(p.textScale||1));" +
  "}catch(e){}" +
  "})();";
