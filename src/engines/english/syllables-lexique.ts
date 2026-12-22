/**
 * Le vocabulaire anglais de la 6e, pour le découpage en syllabes (`syllables.ts`).
 *
 * - `DICTIONARY_SOURCE` : les mots que les règles coupent mal, écrits comme un manuel les coupe. Surtout ceux dont la voyelle de la première syllabe est brève
 *   (« lem-on », « sev-en », « ov-en », « bod-y »), que seul le dictionnaire peut distinguer de ceux où elle est longue (« ti-ger », « pa-per »), et quelques mots que
 *   la règle découperait contre leur prononciation (« I-ta-ly » se dit « It-a-ly », « dan-ger-ous »).
 * - `STEMS_SOURCE` : les mots de base (verbes, noms, adjectifs) dont on reconnaît les formes dérivées (« visiting », « finished », « teacher », « helpless »,
 *   « quickly », « careful »…) et les mots composés (« football », « baseball », « fireworks »). Un mot de cette liste n'a pas besoin d'être coupé à la main :
 *   les règles le coupent, et ses dérivés se coupent sur lui.
 *
 * Les mots composés et les formes dérivées n'ont pas à figurer ici : ils se déduisent de leurs éléments.
 */

/** Mots coupés à la main (traits d'union entre les syllabes). Clé : le mot sans traits d'union, en minuscules. */
export const DICTIONARY_SOURCE = `
or-ange yel-low pur-ple sil-ver gold-en
moth-er fa-ther broth-er sis-ter grand-moth-er grand-fa-ther fam-i-ly ba-by un-cle cous-in par-ents chil-dren
mon-key rab-bit ti-ger el-e-phant gi-raffe croc-o-dile kan-ga-roo but-ter-fly spi-der an-i-mal chick-en dol-phin pen-guin li-on ze-bra
teach-er stu-dent pen-cil class-room home-work note-book com-pu-ter li-brar-y pic-ture his-to-ry ge-og-ra-phy Eng-lish sci-ence mu-sic les-son ques-tion an-swer win-dow ta-ble mir-ror
Mon-day Tues-day Wednes-day Thurs-day Fri-day Sat-ur-day Sun-day
Jan-u-ar-y Feb-ru-ar-y A-pril Ju-ly Au-gust Sep-tem-ber Oc-to-ber No-vem-ber De-cem-ber
morn-ing af-ter-noon eve-ning to-mor-row yes-ter-day birth-day week-end to-day
ba-na-na ap-ple lem-on sand-wich choc-o-late break-fast din-ner piz-za po-ta-to to-ma-to veg-e-ta-ble but-ter wa-ter cof-fee
kitch-en bed-room bath-room gar-den tel-e-vi-sion tel-e-phone
hel-lo good-bye wel-come sor-ry hap-py beau-ti-ful fa-vour-ite fa-vor-ite dif-fer-ent in-ter-est-ing im-por-tant to-geth-er a-gain a-bout be-cause be-fore be-tween peo-ple lit-tle ver-y ev-ery ev-ery-one ev-ery-bod-y ev-ery-where mon-ey cit-y coun-try
foot-ball bas-ket-ball swim-ming play-ground hol-i-day cin-e-ma hos-pi-tal po-lice riv-er moun-tain for-est is-land weath-er sun-ny rain-y cloud-y wind-y win-ter sum-mer au-tumn
ro-bot hun-dred mon-ster care-ful ra-di-o vid-e-o pi-an-o i-de-a lis-ten man-y nev-er o-ver o-pen ev-en sev-en e-lev-en vis-it fin-ish mag-ic plan-et num-ber
some-thing an-y-thing ev-ery-thing noth-ing
sev-en-teen nine-teen sev-en-ty nine-ty sev-enth sec-ond sec-onds
use-ful some-times some-one an-y-one friend-ly lan-guage u-su-al-ly
Scot-land Ire-land snow-y storm-y the-a-tre mu-se-um vi-o-lin

par-ent neph-ew stom-ach bod-y cam-el ko-a-la ov-en ath-let-ics ref-er-ee sta-di-um en-gi-neer me-chan-ic sci-en-tist pho-tog-ra-pher sec-re-tar-y man-ag-er
un-der-stand al-read-y read-y ug-ly dan-ger-ous It-a-ly A-mer-i-ca Can-a-da des-ert min-ute com-ic mag-a-zine
bus-y im-age mov-ie trav-el mod-el prob-lem ed-u-ca-tion cook-ie sug-ar hon-ey sal-ad on-ion lem-on-ade ce-re-al ham-burg-er
mel-on cat-er-pil-lar spin-ach Eng-land
light-ning bak-er-y cam-er-a hedge-hog qui-et gi-ant di-et po-et cru-el fu-el di-al tri-al ri-ot A-mer-i-can Dub-lin chem-ist clev-er wom-en
col-our col-or sharp-en sharp-en-er mon-u-ment cel-e-brate cel-e-bra-tion cov-er doc-u-ment doc-u-men-ta-ry
pris-on-er wiz-ard pal-ace cab-in vac-uum om-e-lette rec-og-nise i-mag-ine or-gan-ise dec-o-rate pop-u-lar cow-ard-ly hon-est dec-ade cal-en-dar av-a-lanche ice-berg
fold-er reg-is-ter lab-o-ra-to-ry caf-e-te-ri-a tab-let up-load
an-y an-y-where an-y-more an-y-bod-y no-bod-y no-where some-where some-how some-bod-y
fore-head fore-ground fore-cast for-eign for-ev-er fore-see fore-word fore-arm there-fore
dis-cov-er un-cov-er re-cov-er drag-on com-e-dy mel-o-dy trag-e-dy mem-o-ry en-er-gy en-e-my el-e-ment ex-per-i-ment pres-i-dent pos-i-tive neg-a-tive
av-er-age bal-ance bat-ter-y char-ac-ter dec-i-mal gen-er-a-tion hel-i-cop-ter kil-o-me-tre kil-o-me-ter lim-it math-e-mat-ics men-u min-is-ter mis-er-a-ble
mod-ern nov-el pan-ic par-a-chute proj-ect pub-lic rec-i-pe reg-u-lar rel-a-tive re-pub-lic sim-i-lar sol-id tal-ent tem-per-a-ture tour-ist vol-ume wom-an
thrill-er west-ern roll-er-blade jour-nal-ist scoot-er print-er jeal-ous dis-ap-point-ed sev-er-al lit-er-a-ture fa-mil-iar ri-dic-u-lous Hal-low-een
hip-po-pot-a-mus leop-ard pel-i-can rhi-noc-er-os mac-a-ro-ni cor-ner fire-place pyr-a-mid school-yard au-thor law-yer cap-i-tal chem-i-cal clin-ic clos-et
cour-age crit-ic dom-i-no fab-u-lous fig-ure grav-i-ty hab-it hes-i-tate hon-or hon-our lev-el lib-er-ty man-age met-al mys-ter-y pan-el pet-al pol-ish
prob-a-bly prod-uct prom-ise rap-id rem-e-dy rob-in rub-bish shil-ling wag-on wid-ow
a-sleep cen-tre fair-y head-ache health-y heav-y horse-back make-up meas-ure treas-ure pleas-ure nat-u-ral nurs-er-y o-pin-ion o-ver-all prop-er round-a-bout
safe-ty scare-crow shad-ow shep-herd skel-e-ton sleep-y tea-spoon teen-ag-er tel-e-scope through-out tim-id var-i-ous vis-i-tor wick-ed na-ked crook-ed rug-ged
ca-the-dral en-thu-si-as-tic pa-thet-ic Na-than E-than E-liz-a-beth Jon-a-than Ol-i-ver Thom-as Dan-iel Mi-chael Nat-a-lie Al-ice Ra-chel O-liv-i-a Sam-u-el Rob-ert Chlo-e Em-i-ly Mar-y
Switz-er-land Par-is Man-ches-ter Liv-er-pool Ed-in-burgh Cal-i-for-nia Flor-i-da I-tal-ian Jap-a-nese Aus-tral-ian I-rish Scot-tish
Ad-am Al-ex Al-ex-an-der Am-y Car-ol Dyl-an Er-ic Gar-y Hel-en Kar-en Kev-in Lil-y Meg-an Pat-rick Phil-ip Ice-land Ken-ya Pak-i-stan Phil-ip-pines Ven-ice Vi-en-na Se-at-tle Stone-henge ka-ra-te Val-en-tine Cov-ent
wood-en place-mat mile-stone a-shamed a-ston-ished tak-en giv-en fall-en eat-en beat-en ris-en driv-en cho-sen fro-zen sto-len spo-ken shak-en wak-en
ben-e-fit be-yond car-a-van cit-i-zen cow-ard dam-age dis-ease eas-i-ly east-ern south-ern north-ern ei-ther nei-ther ev-er freez-er fright-en gen-tle-man heav-en
in-ter-est keep-er knowl-edge lead-er ma-chine mead-ow min-er-al o-rig-i-nal own-er pleas-ant po-em point-er re-frig-er-a-tor re-spect toast-er trans-port
guar-an-tee ca-reer dis-hon-est hor-o-scope col-lec-tor
de-liv-er gen-er-ous busi-ness gov-ern-ment vo-cab-u-lar-y a-pol-o-gise ped-al liz-ard Brit-ain Af-ri-ca Dan-ube Am-a-zon dis-a-gree dis-ap-pear when-ev-er wher-ev-er what-ev-er how-ev-er ca-fé ré-su-mé
`;

/**
 * Mots de base de la 6e : verbes, noms et adjectifs. Leurs formes en -s, -es, -ing, -ed, -er, -est, -ly, -ful, -less, -ness, -ment, -ship, -hood, -ist
 * et leurs composés se coupent sur eux. Écrits sans traits d'union : les règles les coupent.
 */
export const STEMS_SOURCE = `
be have do go come see look watch hear speak talk say tell ask read write draw paint sing dance play run walk jump swim climb fly ride drive eat drink cook
wash clean open close start finish begin stop work study learn teach think know understand remember forget like love hate want need take give make get put
bring send buy sell pay find lose win help use try wait meet visit live sleep brush bake plan shop fish cry call fall miss build listen invite decide repeat
enjoy move agree excite hope care thank wonder peace pain fear cheer power wake hold hit let set sit stand turn push pull pick kick throw catch
sail sweat plumb train farm jog rest cycle skate ski boat manage dress count carry marry hurry worry copy reply apply collect connect correct
rain snow sun cloud wind storm fog ice art gold grass hop grand
big small tall short long old young new good bad nice kind sad happy angry quick slow clear sudden real late early fast hard soft loud quiet
warm cool cold hot wet dry dirty rich poor strong weak safe sure true fat thin high low deep wide fresh ill sick lazy lucky busy
home life time hand foot head hair eye ear nose mouth tooth neck arm leg knee back chest heart skin
fire base ball room book house door wood hill tree flower leaf grass plant sea sand
bed bath cup board cake pan pop corn paste coat man woman boy girl child friend week day night birth light ground side port plane chair table class mate shop store
break tea pot nut pea fight bow cream butter jelly honey sugar air note text black white green red blue
out down over under after some any every thing one body stairs work works
pine apple water melon police
horse spoon shoe through
`;
