export {
  MOON_UNIFORM_FLOATS,
  MOON_UNIFORM_BYTES,
  MOON_REFLECTANCE_MODE_REGOLITH,
  MOON_REFLECTANCE_MODE_LAMBERTIAN,
  MOON_WGSL,
  evaluateLunarFragmentEclipse,
  shouldDiscardMoonFragmentBelowHorizon,
  evaluateLambertianRadiance,
  evaluateLunarRegolithBrdf,
  integrateSpherePhaseFlux,
  type LunarFragmentEclipseEvaluation,
} from './moon.wgsl';

export {
  SUN_UNIFORM_FLOATS,
  SUN_UNIFORM_BYTES,
  SUN_CORONA_UNIFORM_FLOATS,
  SUN_CORONA_UNIFORM_BYTES,
  SUN_PHOTOSPHERE_WGSL,
  SUN_CORONA_WGSL,
  SUN_WGSL,
  evaluateSolarLimbDarkening,
  evaluateSolarCoronaRadialRadiance,
  shouldDiscardSunFragmentBelowHorizon,
} from './sun.wgsl';

export {
  EARTH_UNIFORM_FLOATS,
  EARTH_UNIFORM_BYTES,
  EARTH_WGSL,
  computeApparentGeocentricOffsetM,
  evaluateAnalyticalDiscEclipse,
  evaluateEarthSurfaceEclipseAtSite,
  evaluateEarthSurfaceEclipseFromSnapshot,
  type AnalyticalDiscEclipseResult,
  type EarthSurfaceEclipseOptions,
} from './earth.wgsl';

export {
  SHADOW_CONE_UNIFORM_FLOATS,
  SHADOW_CONE_UNIFORM_BYTES,
  SHADOW_CONE_WGSL,
} from './shadow_cone.wgsl';

export {
  STARFIELD_UNIFORM_FLOATS,
  STARFIELD_UNIFORM_BYTES,
  STARFIELD_WGSL,
} from './starfield.wgsl';

export {
  SCALE_PROXY_UNIFORM_FLOATS,
  SCALE_PROXY_UNIFORM_BYTES,
  PROXY_KIND_SUN,
  PROXY_KIND_EARTH,
  PROXY_KIND_GALAXY,
  PROXY_KIND_GENERIC,
  SCALE_PROXY_SPHERE_WGSL,
  LINE_OVERLAY_UNIFORM_FLOATS,
  LINE_OVERLAY_UNIFORM_BYTES,
  LINE_OVERLAY_WGSL,
} from './scale_proxy.wgsl';

export {
  POSTPROCESS_UNIFORM_FLOATS,
  POSTPROCESS_UNIFORM_BYTES,
  BLOOM_DOWNSAMPLE_WGSL,
  POSTPROCESS_COMPOSITE_WGSL,
} from './postprocess.wgsl';
