/**
 * Contrats TypeScript partagés de l'Observatoire cosmique (Précepteur).
 *
 * Module pur TypeScript (zéro dépendance DOM / React / Zustand) partagé entre :
 * - la couche physique (`src/engines/cosmos/physics/`),
 * - les scénarios pédagogiques (`src/engines/cosmos/labs/`),
 * - le moteur graphique WebGPU (`src/engines/cosmos/renderer/`),
 * - le store et l'interface 2D / 3D (`src/stores/useCosmosStore.ts`, `src/ui/cosmos/`).
 *
 * Toutes les grandeurs physiques dans l'état du moteur sont en SI (mètres, secondes, radians, kg, W)
 * et stockées en double précision `Float64` (`number` / `Float64Array`).
 */

// ---------------------------------------------------------------------------
// 1. Primitives mathématiques Float64 & identifiants de corps
// ---------------------------------------------------------------------------

/** Vecteur 3D immuable en double précision (SI, typiquement mètres ou m/s). */
export type Vec3 = readonly [number, number, number];

/** Vecteur 3D mutable pour calculs internes avant publication immuable. */
export type MutableVec3 = [number, number, number];

/**
 * Quaternion unitaire `[x, y, z, w]` en double précision.
 * Convention Hamilton (droite) : `w` est la composante scalaire.
 */
export type Quat = readonly [number, number, number, number];

/** Identifiants canoniques des astres et systèmes du catalogue. */
export type KnownBodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'ceres'
  | 'earth-moon-barycenter'
  | 'solar-system-barycenter'
  | 'milky-way'
  | 'sgr-a-star'
  | 'm31'
  | 'm33'
  | 'lmc'
  | 'smc';

/** Identifiant d'un corps (catalogue connu ou corps ajouté en bac à sable). */
export type BodyId = KnownBodyId | (string & {});

/** Nature dynamique d'une entrée du catalogue. */
export type BodyKind = 'individual' | 'barycenter' | 'tracer' | 'galaxy';

/** Base orthogonale directe d'une caméra ou d'un repère local (vecteurs unitaires). */
export interface CameraBasis {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
}

// ---------------------------------------------------------------------------
// 2. Référentiels hiérarchiques (LocalGroup -> Galaxy -> SolarSystem -> Body)
// ---------------------------------------------------------------------------

/** Niveaux de la hiérarchie de repères utilisée pour le Relative-To-Eye Float64. */
export type CosmosFrameId = 'local-group' | 'galaxy' | 'solar-system' | 'body';

/** Strates d'échelle exposées à la navigation et au rendu multi-strates. */
export type ScaleStratum =
  | 'body'
  | 'earth-moon'
  | 'solar-system'
  | 'galaxy'
  | 'local-group';

/**
 * Position exprimée dans un repère précis de la hiérarchie.
 * Permet d'éviter la perte de précision Float64 aux distances intergalactiques
 * (à la distance de M31, 1 ULP Float64 en mètres vaut ~4 194 km).
 */
export interface HierarchicalPosition {
  readonly frame: CosmosFrameId;
  /** Obligatoire lorsque `frame === 'body'` (ou identifiant de galaxie pour `frame === 'galaxy'`). */
  readonly anchorId?: BodyId;
  /** Coordonnées locales en mètres dans le repère indiqué (axes équatoriaux ICRF). */
  readonly localPosM: Vec3;
}

/**
 * Définition d'un nœud de la hiérarchie de repères : sa position relative
 * par rapport à son parent en mètres (ICRF).
 */
export interface FrameHierarchyState {
  /** Position du centre galactique (Voie lactée) dans le repère Groupe local (m). */
  readonly galaxyInLocalGroupM: Vec3;
  /** Position du barycentre du Système solaire dans le repère Galaxie (m). */
  readonly solarSystemInGalaxyM: Vec3;
  /** Positions des corps individuels dans le repère Système solaire (m, ICRF-SSB). */
  readonly bodiesInSolarSystemM: Readonly<Record<string, Vec3>>;
  /** Positions d'autres galaxies (ex. M31, M33, LMC, SMC) dans le repère Groupe local (m). */
  readonly galaxiesInLocalGroupM?: Readonly<Record<string, Vec3>>;
}

/** Résultat d'une soustraction Relative-To-Eye dans le repère proche commun. */
export interface RteOffset {
  readonly commonFrame: CosmosFrameId;
  readonly commonAnchorId?: BodyId;
  /** Déplacement `target - eye` en mètres Float64 dans le repère commun. */
  readonly deltaM: Vec3;
  /** Déplacement converti en `Float32` après soustraction Float64 (prêt pour uniform GPU). */
  readonly deltaF32: readonly [number, number, number];
  /** Distance euclidienne en mètres (Float64). */
  readonly distanceM: number;
}

// ---------------------------------------------------------------------------
// 3. Provenance, Catalogue immuable & Jeux de données éphémérides
// ---------------------------------------------------------------------------

/** Métadonnées de source et traçabilité d'une grandeur ou d'un jeu de données. */
export interface ProvenanceRecord {
  readonly source: string;
  readonly version: string;
  readonly epoch?: string;
  readonly originalUnit: string;
  readonly uncertainty?: string;
  readonly query?: string;
  readonly url?: string;
  readonly license?: string;
  readonly notes?: string;
}

/** Métadonnées déclarées du modèle de rotation d'un corps (ex. rotation synchrone lunaire). */
export interface BodyRotationModelMetadata {
  readonly id: string;
  readonly nameFr: string;
  /** Convention d'axes du repère corps-fixe (ex. +X méridien origine face Terre moyenne, +Z pôle Nord). */
  readonly bodyAxesConvention: string;
  readonly poleDescription: string;
  readonly initialPhaseDescription: string;
  readonly librationBoundsDeg?: {
    readonly maxLongitudeDeg: number;
    readonly maxLatitudeDeg: number;
    readonly maxTotalAngleDeg: number;
  };
  readonly reference: string;
}

/** Entrée immuable et versionnée d'un corps dans le catalogue astronomique. */
export interface CatalogBodyEntry {
  readonly id: BodyId;
  readonly nameFr: string;
  readonly naifId?: number;
  readonly kind: BodyKind;
  readonly parentId: BodyId | null;
  /** Paramètre gravitationnel standard μ = GM en m³/s² (converti en SI à l'import). */
  readonly muM3PerS2: number;
  /** Indique explicitement si μ correspond à un barycentre de système (jamais additionné aux lunes résolues). */
  readonly isSystemBarycenterMu: boolean;
  /** Valeur publiée d'origine avant conversion SI (pour audit du facteur 10^9). */
  readonly muOriginalValue: number;
  readonly muOriginalUnit: 'm3/s2' | 'km3/s2';
  /** Rayon physique moyen en mètres (utilisé pour collisions, éclipses, vol rapproché). */
  readonly meanRadiusM: number;
  readonly equatorialRadiusM?: number;
  readonly polarRadiusM?: number;
  readonly rotationPeriodSec?: number;
  readonly obliquityRad?: number;
  readonly geometricAlbedo?: number;
  readonly rotationModel?: BodyRotationModelMetadata;
  readonly provenance: ProvenanceRecord;
}

/** Snapshot immuable du catalogue versionné. */
export interface CatalogSnapshot {
  readonly catalogId: string;
  readonly version: string;
  readonly bodies: Readonly<Record<string, CatalogBodyEntry>>;
}

/** Échantillon d'état géométrique barycentrique ICRF en unités SI. */
export interface EphemerisSample {
  /** Secondes TDB depuis l'époque déclarée (J2000.0 TDB = JD 2451545.0). */
  readonly tdbSec: number;
  /** Position géométrique en mètres (ICRF, origine 500@0). */
  readonly posM: Vec3;
  /** Vitesse géométrique en m/s (ICRF, origine 500@0). */
  readonly velMPerS: Vec3;
}

/** Échantillon précalculé d'orientation terrestre ITRS -> GCRS (quaternions harmonisés en signe). */
export interface EarthOrientationSample {
  readonly tdbSec: number;
  /** Quaternion unitaire `[x, y, z, w]` transformant un vecteur ITRS en vecteur GCRS/ICRF. */
  readonly itrsToGcrs: Quat;
  /** GCRS → équateur et équinoxe vrais de date (IAU 2006/2000A), depuis la révision v2. */
  readonly qGcrsToTrueOfDate?: Quat;
  /** Obliquité vraie de l’écliptique correspondante, en radians. */
  readonly trueObliquityRad?: number;
  /** UT1 - UTC en secondes (IERS). */
  readonly ut1MinusUtcSec: number;
  /** ΔT = TT - UT1 en secondes. */
  readonly deltaTSec: number;
}

/** Table d'éphémérides pour un corps donné à cadence fixe. */
export interface EphemerisBodyTable {
  readonly bodyId: BodyId;
  readonly naifId: number;
  readonly cadenceSec: number;
  readonly samples: readonly EphemerisSample[];
}

/** Jeu de données d'éphémérides complet, versionné et converti en SI. */
export interface EphemerisDataset {
  readonly schemaVersion: 'cosmos-ephemeris/1.0';
  readonly datasetId: string;
  readonly version: string;
  readonly ephemerisSource: string;
  readonly frame: 'ICRF-SSB';
  readonly timeScale: 'TDB';
  /** Étiquette UTC du zéro J2000.0 TDB, à la milliseconde (ressources v2). */
  readonly epochIso: string;
  readonly epochJdTdb: number;
  /** Bornes couvertes par les échantillons (avec marge pour interpolation). */
  readonly validStartTdbSec: number;
  readonly validEndTdbSec: number;
  /** Fenêtre affichable recommandée (strictement incluse dans [validStart, validEnd]). */
  readonly displayStartTdbSec: number;
  readonly displayEndTdbSec: number;
  /** Secondes intercalaires TAI - UTC en vigueur sur la fenêtre (37 s en 2026). */
  readonly taiMinusUtcSec: number;
  /** ΔT = TT - UT1 de référence sur la fenêtre (en secondes). */
  readonly nominalDeltaTSec: number;
  readonly bodies: Readonly<Record<string, EphemerisBodyTable>>;
  readonly earthOrientation: {
    readonly cadenceSec: number;
    readonly convention: string;
    /** Provenance reproductible de la préparation astronomique depuis la révision v2. */
    readonly sourceUrl?: string;
    readonly sourceSha256?: string;
    readonly sofaVersion?: string;
    readonly samples: readonly EarthOrientationSample[];
  };
  readonly provenance: ProvenanceRecord;
}

/** Identifiants canoniques des jeux de données d'éphémérides versionnés. */
export type CosmosDatasetId =
  | 'lunation-2026-05-de441'
  | 'eclipse-solar-2026-08-12-de441'
  | 'eclipse-lunar-2025-03-14-de441';

/** Identifiants canoniques des scènes observables (UI / URL `?scene=...`). */
export type CosmosSceneId =
  | 'lunation-2026-05'
  | 'eclipse-solaire-2026-08-12'
  | 'eclipse-lunaire-2025-03-14';

/** Entrée du manifeste scientifique `public/cosmos/manifest.json`. */
export interface CosmosManifestEntry {
  readonly id: string;
  readonly kind:
    | 'ephemeris'
    | 'verification-fixture'
    | 'phases-reference'
    | 'observer-reference'
    | 'eclipse-reference';
  readonly path: string;
  readonly version: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly requiredForCoreLunation: boolean;
  /** Identifiant de pack optionnel hors-ligne (ex. `'eclipses-j2'`). */
  readonly packId?: string;
  readonly source: string;
  readonly sourceKind: 'ephemeris' | 'measurement' | 'published-simulation' | 'analytical';
  readonly frame?: string;
  readonly units: string;
  readonly validWindowUtc?: readonly [string, string];
  readonly query?: string;
  readonly license?: string;
}

/** Manifeste scientifique des données distribuées dans `public/cosmos/manifest.json`. */
export interface CosmosScientificManifest {
  readonly schemaVersion: 'cosmos-manifest/1.0';
  readonly generatedAtIso?: string;
  readonly datasetVersion: string;
  readonly entries: readonly CosmosManifestEntry[];
}

// ---------------------------------------------------------------------------
// 4. Site d'observation WGS84 & observables des phases lunaires
// ---------------------------------------------------------------------------

/** Site d'observation en coordonnées géodésiques WGS84. */
export interface ObserverSite {
  readonly id: string;
  readonly nameFr: string;
  /** Latitude géodésique WGS84 en degrés, positive vers le Nord [-90, +90]. */
  readonly latitudeDeg: number;
  /** Longitude géodésique WGS84 en degrés, positive vers l'Est [-180, +180]. */
  readonly longitudeDeg: number;
  /** Altitude ellipsoïdale WGS84 en mètres (convention documentée). */
  readonly altitudeMeters: number;
  /** Fuseau horaire IANA pour l'affichage local (ex. 'Europe/Paris'). */
  readonly timeZone: string;
}

/** Clés canoniques des 8 phases calendaires de la Lune. */
export type LunarCalendarPhaseKey =
  | 'new-moon'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'
  | 'full-moon'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent';

/** Coordonnées locales topocentriques (sans réfraction = airless). */
export interface TopocentricCoordinates {
  /** Azimut topocentrique en degrés [0, 360), 0° = Nord, 90° = Est. */
  readonly azimuthDeg: number;
  /** Hauteur au-dessus de l'horizon géométrique (sans réfraction) en degrés [-90, +90]. */
  readonly altitudeDeg: number;
  /** Distance observateur -> centre cible en mètres. */
  readonly distanceM: number;
  /** Direction unitaire dans le repère local ENU `[Est, Nord, Zénith]`. */
  readonly enuUnit: Vec3;
  /** Rayon angulaire apparent du disque cible en degrés. */
  readonly angularRadiusDeg: number;
  /** Indique si le centre ou le bord supérieur est au-dessus de l'horizon géométrique. */
  readonly isAboveHorizon: boolean;
  /** Position fine du disque par rapport à la ligne d'horizon (bord supérieur / inférieur). */
  readonly discHorizonStatus: 'above' | 'crossing' | 'below';
}

/** Projection de la direction éclairée `ŝ - (ŝ·ô)ô` dans un plan caméra. */
export interface LitDirectionProjection {
  readonly orientationConvention: 'celestial-north-to-east' | 'local-vertical';
  /**
   * Angle de position du point subsolaire (limbe éclairé) en degrés [0, 360),
   * compté depuis le haut de référence (Nord céleste ou Zénith local) vers la gauche/Est céleste
   * selon la convention astronomique (Nord -> Est). `null` si indéfini (alignement exact).
   */
  readonly positionAngleDeg: number | null;
  /** Composante unitaire selon l'axe `right` de la caméra. */
  readonly screenRight: number;
  /** Composante unitaire selon l'axe `up` de la caméra. */
  readonly screenUp: number;
  /** Angle trigonométrique `atan2(screenUp, screenRight)` en radians, ou `null` si indéfini. */
  readonly screenAngleRad: number | null;
  /** `false` quand la projection s'annule (phase ~0° ou ~180°) : l'UI masque l'indicateur. */
  readonly isDirectionDefined: boolean;
}

/** Ensemble des observables physiques de phase lunaire publiés pour un instant et un site. */
export interface LunarPhaseObservables {
  /** Fraction du disque visible éclairée depuis le site (`k = (1 + ŝ·ô)/2`), dans [0, 1]. */
  readonly illuminatedFraction: number;
  /** Fraction éclairée géocentrique (identique pour tous les sites terrestres à même instant). */
  readonly geocentricIlluminatedFraction: number;
  /** Angle de phase Soleil–Lune–Observateur en degrés [0, 180]. */
  readonly phaseAngleDeg: number;
  /** Élongation en longitude écliptique apparente géocentrique (Lune - Soleil) mod 360°, dans [0, 360). */
  readonly apparentEclipticElongationDeg: number;
  /** Geocentric lunar latitude in the ecliptic of date; absent when the orbit is undefined. */
  readonly lunarEclipticLatitudeDeg?: number;
  /** `true` entre 0° et 180° (croissante), `false` entre 180° et 360° (décroissante). */
  readonly isWaxing: boolean;
  /** Phase calendaire géocentrique (identique à Paris et León au même instant). */
  readonly calendarPhaseKey: LunarCalendarPhaseKey;
  /** Libellé d'aspect distinguant le franchissement calculé et son voisinage (« Près du premier quartier »). */
  readonly calendarPhaseNameFr: string;
  /** `true` au franchissement de 0°/90°/180°/270°, à la tolérance numérique du solveur près. */
  readonly isExactPrincipalPhaseEvent: boolean;
  /** Direction solaire apparente à la Lune à la réflexion (axes ICRF). */
  readonly sunDirFromMoon: Vec3;
  /** Reflected-light geometry at the Moon, in metres (ICRF). */
  readonly earthOffsetFromMoonM?: Vec3;
  readonly sunDistanceFromMoonM?: number;
  /** Direction unitaire `ô` de la Lune vers l'observateur (ICRF). */
  readonly observerDirFromMoon: Vec3;
  /** Rotation du repère lunaire IAU vers ICRF à l'émission de la lumière reçue par le site. */
  readonly orientationBodyToIcrfAtEmission?: Quat;
  /** Coordonnées locales topocentriques sans réfraction depuis le site actif. */
  readonly topocentric: TopocentricCoordinates;
  /** Pôle vrai de date exprimé en GCRS, utilisé par les deux projections du ciel. */
  readonly celestialNorthPoleGcrs?: Vec3;
  /** Orientation du limbe éclairé dans le repère céleste (Nord céleste de date -> Est). */
  readonly litDirectionCelestial: LitDirectionProjection;
  /** Orientation du limbe éclairé dans le repère horizon local (Zénith vers le haut). */
  readonly litDirectionLocal: LitDirectionProjection;
  /** Angle écliptique relatif Terre->Lune par rapport à Terre->Soleil (rad, pour schéma 2D). */
  readonly moonOrbitalAngleRad: number;
  /** Direction unitaire 2D Terre->Soleil dans le plan écliptique (pour schéma 2D). */
  readonly sunDirectionEcliptic2D: readonly [number, number];
  /** Direction unitaire 2D Terre->Lune dans le plan écliptique (pour schéma 2D). */
  readonly moonDirectionEcliptic2D: readonly [number, number];
  /** Libellé explicite si la Lune est sous l'horizon (`"Lune sous l'horizon"`), sinon `null`. */
  readonly horizonLabelFr: string | null;
}

/** Événement daté d'une des quatre phases principales calculées sur l'élongation écliptique géocentrique. */
export interface PrincipalLunarPhaseEvent {
  readonly phase: 'New Moon' | 'First Quarter' | 'Full Moon' | 'Last Quarter';
  readonly phaseKey: 'new-moon' | 'first-quarter' | 'full-moon' | 'last-quarter';
  readonly labelFr: string;
  readonly targetElongationDeg: 0 | 90 | 180 | 270;
  readonly tdbSec: number;
  readonly utcIso: string;
}

/** Les quatre phases principales exactes de la lunaison (calculées par le moteur DE441). */
export interface LunationPrincipalPhases {
  readonly newMoon: PrincipalLunarPhaseEvent;
  readonly firstQuarter: PrincipalLunarPhaseEvent;
  readonly fullMoon: PrincipalLunarPhaseEvent;
  readonly lastQuarter: PrincipalLunarPhaseEvent;
  readonly nextNewMoon?: PrincipalLunarPhaseEvent;
  readonly list: readonly PrincipalLunarPhaseEvent[];
}

/** Trajectoire orbitale réelle de la Lune relative à la Terre en ICRF (mètres Float64). */
export interface LunarOrbitTrajectory {
  readonly frame: 'geocentric-icrf';
  readonly startTdbSec: number;
  readonly endTdbSec: number;
  readonly sampleCount: number;
  readonly timestampsTdbSec: readonly number[];
  readonly pointsM: readonly Vec3[];
}

/** Résultat du contrôle d'éclairage en perspective en vol rapproché (ex. 10 km d'altitude). */
export interface CloseFlybyLightingCheck {
  readonly altitudeM: number;
  readonly moonRadiusM: number;
  /** Demi-angle maximal de la calotte visible (`arccos(R / (R + h))`), en degrés (~6,14° à 10 km). */
  readonly maxVisibleNormalAngleDeg: number;
  readonly sunElevationAboveSubCameraHorizonDeg: number;
  readonly sampleCount: number;
  readonly allVisiblePointsLit: boolean;
  readonly allVisiblePointsDark: boolean;
  readonly minDotNormalSun: number;
  readonly maxDotNormalSun: number;
}

// ---------------------------------------------------------------------------
// 4b. Éclipses solaires locales, éclipses de Lune & géométrie 3D des cônes d'ombre
// ---------------------------------------------------------------------------

/** Nature d'une éclipse solaire locale à un instant donné. */
export type EclipseKind = 'none' | 'partial' | 'total' | 'annular';

/** Phase d'une éclipse de Lune (passage dans la pénombre et l'ombre terrestre). */
export type LunarEclipsePhase = 'none' | 'penumbral' | 'partial' | 'total';

/** Codes canoniques des contacts d'éclipse solaire et lunaire. */
export type SolarEclipseContactCode = 'C1' | 'C2' | 'MAX' | 'C3' | 'C4';
export type LunarEclipseContactCode = 'P1' | 'U1' | 'U2' | 'MAX' | 'U3' | 'U4' | 'P4';
export type EclipseContactCode = SolarEclipseContactCode | LunarEclipseContactCode;

/** Événement daté d'un contact d'éclipse (indépendant de la cadence d'affichage). */
export interface EclipseContactEvent {
  readonly code: EclipseContactCode;
  readonly labelFr: string;
  readonly tdbSec: number;
  readonly utcIso: string;
  readonly ut1Iso?: string;
  /** `true` si le contact correspond à une tangence rasante sans changement de signe. */
  readonly isGrazing?: boolean;
  readonly obscuration?: number;
  readonly magnitude?: number;
  readonly altitudeDeg?: number;
  readonly isAboveHorizon?: boolean;
}

/** Observables d'éclipse solaire locale pour un récepteur et un instant donnés. */
export interface SolarEclipseObservables {
  readonly kind: EclipseKind;
  /** Rayon angulaire apparent du Soleil (rad), calculé avec le rayon physique uniquement. */
  readonly sunAngularRadiusRad: number;
  /** Rayon angulaire apparent de l'occulteur lunaire (rad), rayon physique uniquement. */
  readonly moonAngularRadiusRad: number;
  /** Séparation angulaire entre centres Soleil et Lune (rad). */
  readonly angularSeparationRad: number;
  /** Obscuration surfacique géométrique f = A_∩ / (π a²) ∈ [0, 1]. */
  readonly obscuration: number;
  /** Magnitude d'éclipse (convention catalogue : (a + b - d) / (2a), 0 hors éclipse). */
  readonly magnitude: number;
  /** Transmission relative pour un Soleil uniforme : T = 1 - f ∈ [0, 1]. */
  readonly transmission: number;
  /** Transmission relative pondérée par l'assombrissement centre-bord solaire (limb darkening). */
  readonly limbDarkenedTransmission: number;
  /** Irradiance directe hors atmosphère normale aux rayons (W/m², 0 si luminosité nulle). */
  readonly directIrradianceWM2: number;
  /** Irradiance directe sur un plan horizontal au sol (hors atmosphère, W/m²). */
  readonly horizontalIrradianceWM2: number;
  /** Visibilité du Soleil par rapport à l'horizon géométrique local. */
  readonly horizonVisibility: 'above' | 'crossing' | 'below';
  /** Cosinus de l'angle d'incidence sur le sol horizontal local (= sin(hauteur solaire)). */
  readonly groundIncidenceCos: number;
  /**
   * Position angulaire relative de la Lune par rapport au Soleil dans la base caméra locale
   * (Zénith en haut, `[deltaRightRad, deltaUpRad]`), utile pour le schéma 2D du ciel.
   */
  readonly moonOffsetInSkyLocalRad?: readonly [number, number];
  /** Statut de validité géométrique (garde avant `asin(R/D)` et premier plan). */
  readonly geometryStatus: 'valid' | 'occultor-behind' | 'receiver-inside-sphere';
}

/** Observables d'éclipse de Lune (passage de la Lune dans l'ombre et la pénombre de la Terre). */
export interface LunarEclipseObservables {
  readonly phase: LunarEclipsePhase;
  /** Magnitude ombrale selon la convention NASA : (r_umbra + b_moon - d) / (2 * b_moon). */
  readonly umbralMagnitude: number;
  /** Magnitude pénombrale selon la convention NASA : (r_penumbra + b_moon - d) / (2 * b_moon). */
  readonly penumbralMagnitude: number;
  /** Profondeur d'immersion du centre lunaire dans l'ombre (1 au centre exact, 0 au bord, <0 hors ombre). */
  readonly umbralDepthAtCenter: number;
  /** Fraction surfacique géométrique du disque lunaire dans l'ombre (umbra) ∈ [0, 1]. */
  readonly umbralObscuration: number;
  /** Fraction surfacique géométrique du disque lunaire dans la pénombre ∈ [0, 1]. */
  readonly penumbralObscuration: number;
  /** Facteur d'agrandissement de la parallaxe lunaire (convention Danjon / NASA). */
  readonly effectiveUmbraScaleFactor: number;
  /** Identifiant versionné du modèle d'ombre terrestre utilisé. */
  readonly shadowModelVersion: string;
  /** Rayon angulaire apparent de l'ombre terrestre à la distance lunaire (rad). */
  readonly umbraAngularRadiusRad: number;
  /** Rayon angulaire apparent de la pénombre terrestre à la distance lunaire (rad). */
  readonly penumbraAngularRadiusRad: number;
  /** Rayon linéaire de la section d'ombre terrestre à la distance lunaire (m). */
  readonly umbraLinearRadiusM?: number;
  /** Rayon linéaire de la section de pénombre terrestre à la distance lunaire (m). */
  readonly penumbraLinearRadiusM?: number;
  /**
   * Rayon terrestre effectif en mètres correspondant à la parallaxe lunaire corrigée selon Danjon.
   */
  readonly effectiveEarthShadowRadiusM?: number;
  /** Trajet lumineux du calcul d'éclipse, exprimé par rapport au centre lunaire (ICRF, m). */
  readonly shadowLightPathFromMoonM?: {
    readonly sun: Vec3;
    readonly earth: Vec3;
  };
  /** Rayon angulaire apparent de la Lune vue depuis la Terre (rad). */
  readonly moonAngularRadiusRad: number;
  /** Séparation angulaire entre le centre lunaire et l'axe antisolaire (rad). */
  readonly angularSeparationFromAntiSunRad: number;
  /**
   * Décalage angulaire projeté du centre de l'ombre terrestre par rapport au centre lunaire
   * dans la base caméra locale du site actif (`+right` = droite écran, `+up` = zénith local, en rad).
   * La projection donne l'orientation et conserve la séparation angulaire du modèle de contacts.
   */
  readonly shadowCenterLocalOffsetRad?: {
    readonly rightRad: number;
    readonly upRad: number;
    readonly isDefined: boolean;
  };
  /** Teinte cuivrée illustrative linéaire RGB [r, g, b] due à la réfraction atmosphérique terrestre. */
  readonly illustrativeCopperTintRgb: readonly [number, number, number];
  /** Fraction estimée de lumière restante sur le disque lunaire (1 hors éclipse, 0 sans lumière). */
  readonly luminousAttenuation: number;
}

/** Géométrie 3D des cônes d'ombre et de pénombre en ICRF (pour rendu 3D et schéma 2D). */
export interface ShadowConeGeometry3D {
  readonly kind: 'solar-moon-on-earth' | 'lunar-earth-on-moon';
  readonly occultorPosM: Vec3;
  readonly occultorRadiusM: number;
  /** Axe unitaire orienté du Soleil vers l'occulteur (ICRF). */
  readonly axisUnitIcrf: Vec3;
  /** Longueur du cône d'ombre depuis le centre de l'occulteur (m). */
  readonly umbraLengthM: number;
  /** Sommet du cône d'ombre en ICRF (m). */
  readonly umbraApexM: Vec3;
  /** Demi-angle d'ouverture du cône d'ombre (rad). */
  readonly umbraHalfAngleRad: number;
  /** Sommet virtuel (côté Soleil) du cône de pénombre en ICRF (m). */
  readonly penumbraApexM: Vec3;
  /** Demi-angle d'ouverture du cône de pénombre (rad). */
  readonly penumbraHalfAngleRad: number;
  /** Distance du centre de l'occulteur au plan cible (Terre ou Lune), en m. */
  readonly targetDistanceM: number;
  /** Rayon de la section d'ombre au plan cible (m ; négatif si antéombre / éclipse annulaire). */
  readonly umbraRadiusAtTargetM: number;
  /** Rayon de la section de pénombre au plan cible (m). */
  readonly penumbraRadiusAtTargetM: number;
  /** Impact de l'axe d'ombre sur la sphère terrestre (renseigné pour une éclipse solaire). */
  readonly earthIntersectionSpot: {
    readonly hitsEarth: boolean;
    readonly latitudeDeg: number;
    readonly longitudeDeg: number;
    readonly spotPosIcrfM: Vec3;
    readonly umbraRadiusM: number;
    readonly penumbraRadiusM: number;
    readonly isAnnularAtAxis: boolean;
  } | null;
}

/** Table complète des contacts d'une éclipse solaire locale sur une fenêtre donnée. */
export interface SolarEclipseContactTable {
  readonly site: ObserverSite;
  readonly kind: EclipseKind;
  readonly contacts: readonly EclipseContactEvent[];
  readonly c1: EclipseContactEvent | null;
  readonly c2: EclipseContactEvent | null;
  readonly max: EclipseContactEvent | null;
  readonly c3: EclipseContactEvent | null;
  readonly c4: EclipseContactEvent | null;
  readonly totalityDurationSec: number;
  readonly annularityDurationSec: number;
  readonly maxObscuration: number;
  readonly maxMagnitude: number;
  readonly isVisibleAboveHorizonAtMax: boolean;
}

/** Table complète des contacts d'une éclipse de Lune (disque lunaire entier) sur une fenêtre donnée. */
export interface LunarEclipseContactTable {
  readonly phase: LunarEclipsePhase;
  readonly effectiveUmbraScaleFactor: number;
  readonly shadowModelVersion: string;
  readonly contacts: readonly EclipseContactEvent[];
  readonly p1: EclipseContactEvent | null;
  readonly u1: EclipseContactEvent | null;
  readonly u2: EclipseContactEvent | null;
  readonly max: EclipseContactEvent | null;
  readonly u3: EclipseContactEvent | null;
  readonly u4: EclipseContactEvent | null;
  readonly p4: EclipseContactEvent | null;
  readonly totalityDurationSec: number;
  readonly maxUmbralMagnitude: number;
  readonly maxPenumbralMagnitude: number;
}

/** Événement d'impact / fusion parfaitement inélastique dans le noyau dynamique. */
export interface CollisionEvent {
  readonly tick: number;
  readonly timeSinceBranchStartSec: number;
  readonly mergedBodyIds: readonly BodyId[];
  readonly survivorBodyId: BodyId;
  readonly mergedMassKg: number;
  readonly mergedRadiusM: number;
  readonly positionM: Vec3;
  readonly velocityMPerS: Vec3;
  readonly kineticEnergyLostJ: number;
  readonly terminatedRoles: readonly ('light-source' | 'observer-ground')[];
}

/** État observé d'un côté d'une branche expérimentale (`variant` ou `witness` témoin). */
export interface ExperimentBranchSideSnapshot {
  readonly bodies: Readonly<Record<string, BodyStateSnapshot>>;
  readonly lunar: LunarPhaseObservables;
  readonly sunTopocentric: TopocentricCoordinates | null;
  readonly solarEclipse: SolarEclipseObservables | null;
  readonly lunarEclipse: LunarEclipseObservables | null;
  readonly shadowGeometry: ShadowConeGeometry3D | null;
  readonly activeCollisions: readonly CollisionEvent[];
  readonly suspendedObservables: readonly ('solar-lighting' | 'earth-surface-site')[];
}

/**
 * État complet d'une branche Expérimenter exposant côte à côte :
 * - `variant` : trajectoire et observables avec les commandes appliquées,
 * - `witness` : essai témoin intégré avec le même état initial, le même solveur, le même pas `h`
 *   et les paramètres d'origine.
 */
export interface ExperimentBranchState {
  readonly branchId: string;
  readonly originTdbSec: number;
  readonly originUtcIso: string;
  readonly stepSec: number;
  readonly currentTick: number;
  readonly elapsedSec: number;
  readonly availableHistoryTicks: readonly number[];
  readonly earliestAvailableTick: number;
  /** Ligne des nœuds orbitale du scénario (vecteur unitaire ICRF) utilisée pour l'inclinaison lunaire. */
  readonly lineOfNodesIcrfUnit: Vec3;
  readonly activeParameters: Readonly<Record<string, number>>;
  readonly variant: ExperimentBranchSideSnapshot;
  readonly witness: ExperimentBranchSideSnapshot;
  /** Aperçu de l'orbite géocentrique lunaire de la variante (ICRF, m) pour comparaison 3D/2D. */
  readonly variantLunarOrbitM?: readonly Vec3[];
  /** Aperçu de l'orbite géocentrique lunaire du témoin (ICRF, m) pour comparaison 3D/2D. */
  readonly witnessLunarOrbitM?: readonly Vec3[];
}

// ---------------------------------------------------------------------------
// 5. État du monde, métadonnées de révision, registre de paramètres & commandes
// ---------------------------------------------------------------------------

/** Mode scientifique actif du moteur. */
export type CosmosMode = 'observer' | 'experiment';

/** État publié d'un corps dans un snapshot de révision. */
export interface BodyStateSnapshot {
  readonly id: BodyId;
  readonly nameFr: string;
  readonly kind: BodyKind;
  /** Position barycentrique ICRF en mètres (Float64). */
  readonly positionM: Vec3;
  /** Vitesse barycentrique ICRF en m/s (Float64). */
  readonly velocityMPerS: Vec3;
  /** Rayon physique moyen en mètres. */
  readonly radiusM: number;
  /** Paramètre gravitationnel effectif `s_G * s_i * μ_{i,0}` en m³/s². */
  readonly muEffM3PerS2: number;
  /** Multiplicateur de masse actif (1 en mode Observer). */
  readonly massScale: number;
  /**
   * Orientation corps-fixe -> ICRF (quaternion unitaire Hamilton `[x, y, z, w]`).
   * Convention Lune (`iau-2015-moon-mean-earth-polar-axis`) :
   * - `+X` corps = méridien origine (0° N, 0° E, face moyenne tournée vers la Terre),
   * - `+Z` corps = pôle Nord de rotation lunaire,
   * - `+Y` corps = `+Z × +X` (90° E sélénographique).
   */
  readonly orientationBodyToIcrf: Quat;
  /** Alias identique à `orientationBodyToIcrf` pour compatibilité. */
  readonly orientation: Quat;
  /** `false` si le corps a été absorbé/fusionné sur cette branche. */
  readonly alive: boolean;
}

/** Métadonnées d'identification de chaque révision publiée (partagées par 2D et WebGPU). */
export interface RevisionMetadata {
  readonly schemaVersion: 'cosmos-state/1.0';
  readonly modelId: string;
  readonly modelVersion: string;
  readonly catalogVersion: string;
  readonly datasetId?: CosmosDatasetId | (string & {});
  readonly datasetVersion: string;
  readonly mode: CosmosMode;
  readonly branchId: string;
  readonly revision: number;
  readonly tick: number;
  readonly site: ObserverSite;
  readonly instantTdbSec: number;
  readonly instantUtcIso: string;
  /** Source réelle du calcul des états publiés sur cette révision (jamais une loi fictive). */
  readonly stateComputationSource:
    | 'observer-ephemeris-de441'
    | 'observer-ephemeris-presentation-variant'
    | 'experimental-branch-instantaneous-geometry';
  /** `null` en mode Observer (référence datée) ; mention explicite de la portée réelle en variante. */
  readonly lightTimeApproximationNote: string | null;
  /** Domaine de l'orientation terrestre approchée hors fenêtre et comportement du retour à Observer. */
  readonly earthRotationApproximationNote?: string;
}

/**
 * Snapshot immuable et atomique publié par `physics/world.ts`.
 * La vue 2D, la vue WebGPU principale et la vue PiP « Depuis la Terre » consomment
 * strictement le même objet `WorldSnapshot` pour une révision donnée.
 */
export interface WorldSnapshot {
  readonly meta: RevisionMetadata;
  readonly bodies: Readonly<Record<string, BodyStateSnapshot>>;
  readonly frames: FrameHierarchyState;
  readonly earthOrientationItrsToGcrs: Quat;
  readonly lunar: LunarPhaseObservables;
  /** Coordonnées topocentriques locales du Soleil depuis le site actif (sans réfraction). */
  readonly sunTopocentric?: TopocentricCoordinates | null;
  /** Observables d'éclipse solaire locale depuis le site actif. */
  readonly solarEclipse?: SolarEclipseObservables | null;
  /** Observables d'éclipse de Lune (passage de la Lune dans l'ombre terrestre). */
  readonly lunarEclipse?: LunarEclipseObservables | null;
  /** Géométrie 3D des cônes d'ombre actifs (Lune->Terre ou Terre->Lune). */
  readonly shadowGeometry?: ShadowConeGeometry3D | null;
  /** État complet de la branche Expérimenter (`variant` + `witness`), `null` en mode Observer. */
  readonly experimentBranch?: ExperimentBranchState | null;
  readonly validWindow: {
    readonly startTdbSec: number;
    readonly endTdbSec: number;
    readonly startUtcIso: string;
    readonly endUtcIso: string;
  };
  readonly availableScales: readonly ScaleStratum[];
  readonly activeParameters: Readonly<Record<string, number>>;
}

/** Unités canoniques autorisées dans les commandes sérialisées. */
export type ParameterUnit = '1' | 'm' | 's' | 'm/s' | 'rad' | 'deg' | 'W' | 'kg';

/** Sémantique d'application d'une modification de paramètre. */
export type ParameterUpdateSemantics =
  | 'instant-recompute'
  | 'initial-condition'
  | 'presentation-only';

/** Définition d'un paramètre dans le registre unique (partagé UI + validation moteur). */
export interface ParameterRegistryEntry {
  readonly key: string;
  readonly type: 'number';
  readonly canonicalUnit: ParameterUnit;
  readonly defaultValue: number;
  readonly physicalMin: number;
  readonly physicalMax: number;
  readonly labMin: number;
  readonly labMax: number;
  readonly requiresBodyId: boolean;
  readonly updateSemantics: ParameterUpdateSemantics;
  readonly recomputeOutputs: readonly string[];
  readonly labelFr: string;
}

/**
 * Commande sérialisée et idempotente adressée au moteur physique.
 * Exemple :
 * `{"branchId":"essai-1","tick":120,"sequence":1,"commandId":"m1","parameter":"massScale","bodyId":"sun","value":2,"unit":"1"}`
 */
export interface CosmosCommand {
  readonly schemaVersion?: string;
  readonly modelVersion?: string;
  readonly branchId: string;
  /** Pas courant du moteur au moment de l'application. Le rejeu avance d'abord jusqu'à ce pas. */
  readonly tick: number;
  readonly sequence: number;
  readonly commandId: string;
  readonly parameter: string;
  readonly bodyId?: BodyId;
  readonly value: number;
  readonly unit: string;
}

/** Codes de refus explicites renvoyés avant tout effet de bord. */
export type CommandRejectionCode =
  | 'UNKNOWN_SCHEMA_VERSION'
  | 'UNKNOWN_MODEL_VERSION'
  | 'UNKNOWN_PARAMETER'
  | 'LAW_NOT_AVAILABLE_IN_MODEL'
  | 'INVALID_UNIT'
  | 'NON_FINITE_VALUE'
  | 'OUT_OF_BOUNDS'
  | 'INACTIVE_BRANCH'
  | 'COMMAND_TICK_MISMATCH'
  | 'BODY_NOT_FOUND'
  | 'SEQUENCE_CONFLICT'
  | 'DUPLICATE_ID_DIFFERENT_PAYLOAD'
  | 'OUT_OF_EPHEMERIS_WINDOW'
  | 'READ_ONLY_OBSERVER_MODE';

/** Accusé de réception déterministe d'une commande. */
export interface CommandReceipt {
  readonly commandId: string;
  readonly accepted: boolean;
  readonly deduplicated: boolean;
  readonly revision: number;
  readonly branchId: string;
  readonly tick: number;
  readonly sequence: number;
  readonly rejectionCode?: CommandRejectionCode;
  readonly rejectionMessageFr?: string;
}

/** Résultat explicite d'une demande de changement d'instant (interdit l'extrapolation silencieuse). */
export type SetInstantResult =
  | { readonly ok: true; readonly snapshot: WorldSnapshot }
  | {
      readonly ok: false;
      readonly code: CommandRejectionCode;
      readonly messageFr: string;
      readonly validStartUtcIso: string;
      readonly validEndUtcIso: string;
    };

/** Callback d'abonnement aux révisions publiées par le moteur. */
export type CosmosEngineListener = (snapshot: WorldSnapshot) => void;

/** Options d'ouverture d'une branche expérimentale (pas fixe Verlet h en secondes). */
export interface OpenExperimentBranchOptions {
  readonly stepSec?: number;
  readonly maxHistorySnapshots?: number;
}

/** État à rejouer depuis Observer en ouvrant une branche à cette origine et en appliquant les commandes dans l'ordre fourni. */
export interface ExperimentReplayState {
  readonly branchId: string;
  readonly originTdbSec: number;
  readonly originUtcIso: string;
  readonly originSite: ObserverSite;
  readonly stepSec: number;
  readonly currentTick: number;
  readonly commands: readonly CosmosCommand[];
  /** Plus haute séquence acceptée depuis l'ouverture, y compris après un retour arrière. */
  readonly highestSequence: number;
}

/** Interface publique du moteur de monde (un seul moteur pilote 2D + WebGPU). */
export interface CosmosWorldApi {
  getSnapshot(): WorldSnapshot;
  subscribe(listener: CosmosEngineListener): () => void;
  setInstantTdbSec(tdbSec: number): SetInstantResult;
  setInstantUtcIso(utcIso: string): SetInstantResult;
  setObserverSite(site: ObserverSite): WorldSnapshot;
  getPrincipalPhases(): LunationPrincipalPhases;
  getLunarOrbitGeocentric(sampleCount?: number): LunarOrbitTrajectory;
  openExperimentBranch(branchId: string, options?: OpenExperimentBranchOptions): WorldSnapshot;
  dispatchCommand(command: CosmosCommand): CommandReceipt;
  stepExperiment?(steps?: number): WorldSnapshot;
  rewindToTick?(tick: number): WorldSnapshot;
  getExperimentBranchState?(): ExperimentBranchState | null;
  getExperimentReplay?(): ExperimentReplayState | null;
  getSolarEclipseContacts?(site?: ObserverSite): SolarEclipseContactTable;
  getLunarEclipseContacts?(): LunarEclipseContactTable;
  setDataset?(
    dataset: EphemerisDataset,
    options?: {
      readonly initialUtcIso?: string;
      readonly initialTdbSec?: number;
      readonly initialSite?: ObserverSite;
    },
  ): WorldSnapshot;
  removeBodyForTest?(bodyId: BodyId): boolean;
  resetToObserver(): WorldSnapshot;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// 6. Contrats pédagogiques (Scénarios guidés & adaptation par âge)
// ---------------------------------------------------------------------------

/** Paliers d'âge Précepteur (alignés avec `AgeBand` dans `useProfileStore.ts`). */
export type CosmosAgeBand = 'explorateur' | 'aventurier' | 'pilote';

/** Texte adapté aux trois paliers d'âge (5-8 ans, 9-12 ans, 13 ans et +). */
export interface AgeAdaptedText {
  readonly explorateur: string;
  readonly aventurier: string;
  readonly pilote: string;
}

/** Type pédagogique d'une étape d'atelier guidé. */
export type GuidedLabStepKind = 'predict' | 'manipulate' | 'compare';

/** Option de choix visible dans une étape de prédiction ou de comparaison. */
export interface GuidedLabChoice {
  readonly id: string;
  readonly label: AgeAdaptedText;
  readonly phaseKey?: LunarCalendarPhaseKey;
  readonly isCorrect: boolean;
  readonly feedback: AgeAdaptedText;
}

/** Étape individuelle d'un atelier pédagogique guidé. */
export interface GuidedLabStep {
  readonly id: string;
  readonly kind: GuidedLabStepKind;
  readonly title: AgeAdaptedText;
  readonly instruction: AgeAdaptedText;
  readonly targetUtcIso: string;
  readonly siteId: string;
  /** Jeu de données requis pour cette étape (si différent du jeu par défaut du scénario). */
  readonly datasetId?: CosmosDatasetId;
  /** Scène associée à cette étape (`eclipse-solaire-2026-08-12`, `eclipse-lunaire-2025-03-14`, etc.). */
  readonly sceneId?: CosmosSceneId;
  /** Second site de comparaison (ex. León vs Paris sur une éclipse solaire). */
  readonly comparisonSiteId?: string;
  /** Paramètres expérimentaux proposés sur cette étape (mode Expérimenter). */
  readonly experimentParameters?: readonly string[];
  /**
   * Choix proposés par palier d'âge, respectant strictement la limite Précepteur :
   * explorateur ≤ 3, aventurier ≤ 4, pilote ≤ 5.
   */
  readonly choicesByAge?: Readonly<Record<CosmosAgeBand, readonly GuidedLabChoice[]>>;
  readonly sliderRange?: {
    readonly startUtcIso: string;
    readonly endUtcIso: string;
    readonly stepHours: number;
  };
  readonly comparisonPrompt?: AgeAdaptedText;
  readonly explanationTakeaway: AgeAdaptedText;
}

/** Question dédiée à la comparaison simultanée de deux villes au même instant (effet du lieu). */
export interface SameInstantComparisonQuestion {
  readonly id: string;
  readonly targetUtcIso: string;
  readonly siteAId: string;
  readonly siteBId: string;
  readonly title: AgeAdaptedText;
  readonly instruction: AgeAdaptedText;
  readonly caption: AgeAdaptedText;
  readonly choicesByAge: Readonly<Record<CosmosAgeBand, readonly GuidedLabChoice[]>>;
  readonly explanationTakeaway: AgeAdaptedText;
}

/** Scénario pédagogique guidé versionné (Jalon 1 : Phases de la Lune). */
export interface GuidedLabScenario {
  readonly schemaVersion: 'cosmos-scenario/1.0';
  readonly id: string;
  readonly modelId: string;
  readonly modelVersion: string;
  readonly catalogId: string;
  readonly catalogVersion: string;
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly title: AgeAdaptedText;
  readonly summary: AgeAdaptedText;
  readonly lunationWindow: {
    readonly startUtcIso: string;
    readonly endUtcIso: string;
    /** Durée exacte de cette lunaison particulière (ex. `'29 j 6 h 53 min'`). */
    readonly exactDurationFr: string;
    /** Mois synodique moyen de référence (~29,53 j). */
    readonly synodicDays: number;
    /** Mois sidéral moyen de référence (~27,32 j). */
    readonly siderealDays: number;
  };
  readonly defaultSiteId: string;
  readonly comparisonSiteId: string;
  readonly allowedParameters: readonly string[];
  readonly steps: readonly GuidedLabStep[];
}

// ---------------------------------------------------------------------------
// 7. Contrats partagés Caméra / Rendu (consommés par WebGPU et UI)
// ---------------------------------------------------------------------------

/** Mode de caméra supporté par le moteur de rendu. */
export type CameraMode = 'orbital' | 'earth-surface' | 'moon-flyby';

/** Cible suivie par la caméra « Depuis la Terre » (Lune pour phases/éclipse lunaire, Soleil pour éclipse solaire). */
export type SkyTargetBody = 'moon' | 'sun';

/** Réglages d'exposition indépendants par caméra (principale et PiP). */
export interface ExposureSettings {
  readonly mode: 'auto' | 'manual';
  readonly manualEv: number;
}

/** État du backend de rendu exposé à l'UI pour bascule 2D / WebGPU sans perte d'état. */
export interface RendererBackendStatus {
  readonly mode: '2d' | 'webgpu';
  readonly gpuReady: boolean;
  readonly gpuError: string | null;
  readonly deviceLost: boolean;
}
