import {impactAtlas} from './impactAtlas';
import {galileoAtlas} from './europaIce';
import {moonDustSize,moonDust} from './martianDust';
import { epsilonPeriapses, uranusOtherBands } from '../physics/uranusEpsilon';
import { fraterniteLongitude } from '../physics/neptuneRings';
import {plutoAir} from './plutoHaze';
import { isPlutoBody,plutoRadii } from '../physics/plutoSystem';
import { mercurySolarGain } from './mercuryPhotometry';
import { waterBandMaterial } from './rheaOptics';
import {plumeGround} from './tritonPlumes';
import {isInnerIce,heatSolution,heatDimensions,iceProperties,thermalWidth,solarFluxAtIce,rotatingFrequency} from './innerIceHeat';
import { stormField as saturnField, stormFlow, stormSide } from './saturnStorm';
import { saturnTracers, saturnProfiles, saturnRates, saturnFlow } from './saturnWeather';
import { isImpactMoon } from './impactSites';
import {martianPhotometry,martianExposure} from './martianPhotometry';
import { marsShineColour } from './marsShine';
import {uranusRates,uranusCloudSurface} from './uranusWeather';
import { condensateLevels, tileSize } from './neptuneCondensate';
import { vortexWest } from './neptuneVortex';
import { neptuneFeatures, ribbonHeight, ribbonLongitude, ribbonWidth } from './neptuneRibbons';
import { neptuneRates } from './neptuneWeather';
import {titanTable, type TitanBand} from './titanHaze';
import { venusDeck, venusDrift, venusFlow, venusOptics } from './venusClouds';
import {isUranianMoon,uranianRadius} from './uranianSites';
import { isMartianMoon, martianSites } from './martianSites';
import { dustSize, tvashtarDust, type DustField } from './tvashtarDust';
import { flowSize, type StormTransport } from './jovianStorm';
import {jovianDecks,jovianFlow,windTexels} from './jovianWeather';
import {isShapedMoon, saturnSites} from './saturnSites';
import { iapetusExposure } from './iapetusMaterial';
import {s2Temperature} from '../physics/s2';
import {proximaHost,proximaTemperature,isProxima,isProximaPlanet} from '../physics/proxima';
import { hostId, isTrappist, isExoplanet, trappistHost } from '../physics/trappist';
import { moonFeature } from './moonFeature';
import { isMoon } from '../physics/galilean';
import { uploadRingAtlas } from './saturnRingGpu';
import { RING_PROFILES, opticalDepthAt } from '../physics/rings';
import { isStar, stellarNeighbours, type StarStop } from '../physics/stellarNeighbours';
import { ringSampling, discDimensions, discExtent, type DiscRequest } from './flightDisc';
import { neptuneCloudSurface,materialFor, materialWidth, materialHeight, type ModelPlanet, type PlanetSurface } from './planetMaterial';
import {renderSolarSlopes} from './solarTerrain';
import {surfaceGrain, cloudContrast} from './solarDetail';
import {jupiterAir,marsAir,saturnAir,uranusAir,venusAir} from './marsAir';
import { iceAnchor, iceFacets, iceRadius, iceSide, isIcySurface, type IcySurface } from './iceFacets';
import { grainVolume } from './regolith';
import { stellarColour } from './stellarDisc';
import { program } from './glProgram';
import { planetFragment, planetVertex } from './planetShaders';
import cassini from './cassini-ring-colours.json';

// Scale heights and equatorial radii in km. The single-scattering colour and
// reference optical depths are illustrative visible-light display parameters.
const air = {
  pluto: plutoAir,
  mercury: [0, 2439.7, 0, 0, 0, 0],
  venus: venusAir,
  mars: marsAir,
  jupiter: jupiterAir,
  saturn: saturnAir,
  uranus: uranusAir,
  neptune: [19.7, 24764, 0.09, 0.47, 0.68, 0.84],
} as const;
const kind: Record<ModelPlanet | StarStop | typeof hostId | typeof proximaHost | 's2', number> = {
  'proxima-centauri':18, 'proxima-b':15, 'proxima-d':15,
  'trappist-1': 14,
  'trappist-1-b': 15,
  'trappist-1-c': 15,
  'trappist-1-d': 15,
  'trappist-1-e': 15,
  'trappist-1-f': 15,
  'trappist-1-g': 15,
  'trappist-1-h': 15,
  pluto:32,charon:32,
  mercury: 0,
  venus: 1,
  mars: 2,
  jupiter: 3,
  saturn: 4,
  uranus: 5,
  neptune: 6,
  'alpha-centauri-a': 7,
  'sirius-a': 8,
  s2: 19,
  'alpha-centauri-b': 17,
  'sirius-b': 16,
  arcturus: 9,
  enceladus: 20, titan: 24, triton: 25, moon:27, miranda:26, ariel:26, umbriel:28, titania:26, oberon:26,
  mimas: 21,
  tethys: 21,
  dione: 21,
  rhea: 21,
  iapetus: 22, phobos: 23, deimos: 23,
  io: 10,
  europa: 11,
  ganymede: 12,
  callisto: 13,
};
function ringIntervals(id: ModelPlanet | StarStop | typeof hostId | typeof proximaHost | 's2') {
  if (id !== 'saturn' && id !== 'uranus') return new Float32Array(0);
  const { equatorialRadiusKm: radius } = RING_PROFILES[id];
  const bands = id === 'uranus' ? uranusOtherBands : RING_PROFILES[id].bands;
  const edges = [...new Set(bands.flatMap((band) => [band.innerKm, band.outerKm]))].sort((a, b) => a - b);
  const values: number[] = [];
  for (let i = 1; i < edges.length; i++) {
    const lo = edges[i - 1],
      hi = edges[i];
    const tau = opticalDepthAt(bands, (lo + hi) / 2);
    if (tau > 0) values.push(lo / radius, hi / radius, tau);
  }
  return new Float32Array(values);
}

function planetRenderer() {
  if (typeof OffscreenCanvas !== 'function') return null;
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
    antialias: false,
  });
  if (!gl) return null;
  const shader = program(gl, planetVertex, planetFragment),
    { u } = shader;
  gl.useProgram(shader.p);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const noise = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D, noise);
  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.RGBA8,
    32,
    32,
    32,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    grainVolume(),
  );
  gl.generateMipmap(gl.TEXTURE_3D);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(u.grain, 0);
  function texture(unit: number, name: string, clamp = false) {
    const handle = gl!.createTexture();
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(gl!.TEXTURE_2D, handle);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, clamp ? gl!.CLAMP_TO_EDGE : gl!.REPEAT);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.uniform1i(u[name], unit);
    return handle;
  }
  const ground = texture(1, 'ground');
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
  const slopes = texture(2, 'slopes');
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array([128, 128]));
  texture(3, 'ringColour', true);
  const ice = new Uint8Array(cassini.rgb.length * 3);
  cassini.rgb.forEach((v, i) => {
    ice[3 * i] = v >> 16;
    ice[3 * i + 1] = v >> 8;
    ice[3 * i + 2] = v;
  });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, cassini.rgb.length, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, ice);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform2f(
    u.colourSpan,
    cassini.innerKm / RING_PROFILES.saturn.equatorialRadiusKm,
    cassini.outerKm / RING_PROFILES.saturn.equatorialRadiusKm,
  );
  let dustTexture:WebGLTexture|null=null;
  const featureTexture = texture(4, 'featureData', true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const saturnLatitude = texture(4, 'featureData', true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, saturnProfiles.length / 8, 2, 0, gl.RGBA, gl.FLOAT, saturnProfiles);
  gl.bindTexture(gl.TEXTURE_2D, featureTexture);
  const ringSurvey = gl.createTexture();
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, ringSurvey);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RG16F, 1, 1, 1, 0, gl.RG, gl.FLOAT, null);
  gl.uniform1i(u.ringSurvey, 5);
  const radii=texture(6,'radialField');
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,1,1,0,gl.RG,gl.UNSIGNED_BYTE,new Uint8Array(2));
  const localTerrain=texture(9,'regionalField',true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  const surroundingTerrain=texture(10,'surroundingField',true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  const regionArray=gl.createTexture();
  gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D_ARRAY,regionArray);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,1,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.uniform1i(u.regionFields,11);
  const localOptics=gl.createTexture();
  gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D_ARRAY,localOptics);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RG8,1,1,1,0,gl.RG,gl.UNSIGNED_BYTE,null);
  gl.uniform1i(u.localOptics,12);
  let installedSurvey = false;
  let facetMap: WebGLTexture | null = null;
  let facetId: IcySurface | 'saturn' | undefined;
  const ioDustMap=texture(15,'jovianDetail',true);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,dustSize,dustSize,0,gl.RG,gl.UNSIGNED_BYTE,null);
  let lastDust:DustField|undefined;
  const stormField = texture(14, 'stormTransportField', true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, flowSize, flowSize, 0, gl.RGBA, gl.FLOAT, null);
  let lastStorm: StormTransport | undefined;
  const windProfile = texture(7,'windProfile',true);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,windTexels.length,1,0,gl.RED,gl.FLOAT,windTexels);
  const cloudField=texture(8,'cloudDensityField');
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([128]));
  const conduction=gl.createTexture();
  gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_3D,conduction);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_WRAP_R,gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,1,1,1,0,gl.RED,gl.UNSIGNED_BYTE,null);
  gl.uniform1i(u.iceConduction,13);
  let installedHeat=false;
  const maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  let resolveCanvas: OffscreenCanvas | undefined;
  let lastId: DiscRequest['id'] | undefined, lastSurvey: ReturnType<typeof renderSolarSlopes>;
  let lastIceGiantDeck:ReturnType<typeof neptuneCloudSurface>|undefined;
  let lastWaterMap: PlanetSurface | undefined;
  let lastTitanBand: TitanBand | undefined;
  let lastVenus: ReturnType<typeof venusDeck> | undefined;
  let lastJovian: ReturnType<typeof jovianDecks> | undefined;
  return (req: DiscRequest) => {
    const { id, size } = req;
    if (id === 'sun' || gl.isContextLost()) return null;
    const { width, height } = discDimensions(req, size);
    const samples = ringSampling(req, width, height);
    const sw = width * samples.x,
      sh = height * samples.y;
    if (canvas.width !== sw) canvas.width = sw;
    if (canvas.height !== sh) canvas.height = sh;
    if (id === 'saturn' && !installedSurvey) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, ringSurvey);
      uploadRingAtlas(gl);
      installedSurvey = true;
    }
    const survey=(id==='titan'||id==='venus') && !req.radarLayer ? undefined : renderSolarSlopes(id,req.wundaModel);
    const radar=req.radarLayer && survey?.titan;
    const magellan=req.radarLayer && survey?.venus;
    // Keep the software renderer available for a map above this device's GL limit.
    if(survey && Math.max(survey.colour?.width??0,survey.detail?.width??0,survey.detail?.height??0,survey.width,survey.height,survey.shape?.width??0,survey.shape?.height??0,
        survey.shape?.patch?.width??0,survey.shape?.patch?.height??0,
        (magellan?2*magellan.native.side:0),(radar ? Math.max(radar.size,radar.tileSize*2,radar.equatorial.size) : 0),survey.shape?.surroundings?.width??0,survey.shape?.surroundings?.height??0,...(survey.shape?.regions??[]).map(r=>Math.max(r.width,r.height)))>maxTextureSize)return null;
    const deck=id==='jupiter' ? jovianDecks(size,req.moving) : undefined;
    const venus = id === 'venus' && !req.radarLayer ? venusDeck(size, req.moving) : undefined;
    const titanBand = id === 'titan' && !radar ? req.titanBand ?? 'visible' : undefined;
    const waterMap=id==='rhea' && req.rheaAbsorption && survey?.waterBand ? waterBandMaterial(survey.waterBand) : undefined;
    const methane=id==='neptune' && req.neptuneBand==='889';
    const iceGiantDeck=id==='uranus'?uranusCloudSurface(size,req.moving):id==='neptune'?neptuneCloudSurface(size,req.moving,req.neptuneBand):undefined;
    if (id !== lastId || waterMap!==lastWaterMap || iceGiantDeck!==lastIceGiantDeck || titanBand!==lastTitanBand || survey!==lastSurvey || deck!==lastJovian || venus!==lastVenus) {
      if (id!==lastId && isMartianMoon(id)) {
        // Feature slot 4 is free on these moons. Keep separate wrap modes
        // from the clamped imagery used for other bodies.
        gl.activeTexture(gl.TEXTURE4);
        if(!dustTexture){
          dustTexture=texture(4,'featureData');
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,moonDustSize,moonDustSize,0,gl.RGBA,gl.UNSIGNED_BYTE,moonDust());
        }
        gl.bindTexture(gl.TEXTURE_2D,dustTexture);
      }
      else if (id !== lastId && (id === 'saturn' || lastId === 'saturn' || (lastId && isMartianMoon(lastId)))) {
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, id === 'saturn' ? saturnLatitude : featureTexture);
      }
      if (id === 'saturn' && id !== lastId) {
        const cloud = saturnTracers();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, ground);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,cloud.width,cloud.height,0,gl.RG,gl.UNSIGNED_BYTE,cloud.bytes);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, windProfile);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,181,1,0,gl.RG,gl.FLOAT,saturnRates);
      }
      if (id !== lastId && (id === 'uranus' || id === 'neptune' || id === 'venus' || id === 'jupiter')) {
        const profile = id==='uranus'?uranusRates:id==='neptune'?neptuneRates:id === 'venus' ? venusDrift : windTexels;
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, windProfile);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,profile.length,1,0,gl.RED,gl.FLOAT,profile);
      }
      if (titanBand) {
        const atlas = titanTable(titanBand);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,ground);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,atlas.width,atlas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,atlas.rgba);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform1i(u.titanUV,titanBand==='visible'?0:1);
      }
      lastTitanBand=titanBand;
      if (venus) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, ground);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,venus.width,venus.height,0,gl.RG,gl.UNSIGNED_BYTE,venus.tracer);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      // A NAC visit keeps the same global 4K colour, slope and height
      // buffers. Avoid uploading them and regenerating their mipmaps.
      const sameGlobe=id==='moon' && lastId===id && survey && survey.bytes===lastSurvey?.bytes &&
        survey.colour===lastSurvey.colour && survey.shape?.bytes===lastSurvey.shape?.bytes;
      if (!sameGlobe && (isPlutoBody(id) || isUranianMoon(id) || id === 'uranus' || id === 'neptune' || id === 'moon' || id === 'triton' || id === 'mercury' || id === 'mars' || isMartianMoon(id) || isShapedMoon(id) || id === 'enceladus' || isMoon(id) || isExoplanet(id) || isProximaPlanet(id))) {
        // CPU-generated geology: impact bowls on Mercury, measured MOLA slopes on Mars.
        const rock: PlanetSurface = waterMap ?? iceGiantDeck ?? survey?.colour ?? materialFor(id,survey?.albedo,id==='mercury' && !!survey?.shape);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, ground);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGB,
          rock.width??materialWidth,
          rock.height??materialHeight,
          0,
          gl.RGB,
          gl.UNSIGNED_BYTE,
          new Uint8Array(rock.rgb.buffer,rock.rgb.byteOffset,rock.rgb.byteLength),
        );
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, slopes);
        const gradient = survey?.bytes ?? (rock.slopes
          ? Uint8Array.from(rock.slopes, (v) => Math.max(0, Math.min(255, Math.round(128 + 100 * v))))
          : new Uint8Array([128, 128]));
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RG8,
          survey?.width ?? (rock.slopes ? materialWidth : 1),
          survey?.height ?? (rock.slopes ? materialHeight : 1),
          0,
          gl.RG,
          gl.UNSIGNED_BYTE,
          gradient,
        );
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      if(id==='neptune'){
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,slopes);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,tileSize,tileSize,0,gl.RGBA,gl.UNSIGNED_BYTE,condensateLevels()[0]);
        gl.generateMipmap(gl.TEXTURE_2D);
      }else if(lastId==='neptune'){
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,slopes);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      }
      if(id==='neptune' && id!==lastId){
        gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,featureTexture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,ribbonWidth,ribbonHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,neptuneFeatures());
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      if(isInnerIce(id)){
        gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,featureTexture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,thermalWidth,thermalWidth/2,0,gl.RG,gl.UNSIGNED_BYTE,iceProperties(id));
        gl.generateMipmap(gl.TEXTURE_2D);
        if(!installedHeat){
          gl.activeTexture(gl.TEXTURE13);gl.bindTexture(gl.TEXTURE_3D,conduction);
          gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,...heatDimensions,0,gl.RED,gl.UNSIGNED_BYTE,heatSolution());
          installedHeat=true;
        }
      }
      gl.uniform1i(u.galileoDetail,Number(id==='europa' && survey?.detail?.width===galileoAtlas.width));
      gl.uniform4fv(u.detailBounds, survey?.detail?.bounds ?? [0,0,0,0]);
      if (survey?.detail) {
        const {width,height,bytes}=survey.detail;
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D,featureTexture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,width,height,0,gl.RED,gl.UNSIGNED_BYTE,bytes);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform2f(u.siteSpan,2,0);
      }
      else if ((id==='io' || isImpactMoon(id)) && survey) gl.uniform2f(u.siteSpan,2,0);
      else if (isMoon(id)) {
        const site = moonFeature(id);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, featureTexture);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          site.size,
          site.size,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          site.bytes,
        );
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform3fv(u.siteCenter, site.center);
        gl.uniform3fv(u.siteEast, site.east);
        gl.uniform3fv(u.siteNorth, site.north);
        gl.uniform2f(u.siteSpan, site.cosLimit, 1 / site.span);
        gl.uniform3fv(
          u.siteDark,
          site.palette[0].map((x) => x / 255),
        );
        gl.uniform3fv(
          u.siteBright,
          site.palette[1].map((x) => x / 255),
        );
      }
      if(deck) {
        gl.activeTexture(gl.TEXTURE8);
        gl.bindTexture(gl.TEXTURE_2D,cloudField);
        for(let l=0;l<deck.detail.length;l++){
          const size=Math.sqrt(deck.detail[l].length);
          gl.texImage2D(gl.TEXTURE_2D,l,gl.R8,size,size,0,gl.RED,gl.UNSIGNED_BYTE,deck.detail[l]);
        }
        for(const [unit,handle,layer] of [[1,ground,deck.belts],[4,featureTexture,deck.vortex]] as const) {
          gl.activeTexture(gl.TEXTURE0+unit);
          gl.bindTexture(gl.TEXTURE_2D,handle);
          const rgba = layer.channels === 4;
          gl.texImage2D(gl.TEXTURE_2D,0,rgba ? gl.RGBA8 : gl.RGB8,layer.width,layer.height,0,rgba ? gl.RGBA : gl.RGB,gl.UNSIGNED_BYTE,layer.rgb);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
      }
      if((radar || magellan) && survey){
        const coverage=(radar||magellan)!.coverage;
        const packed=new Uint8Array(coverage.length*3);
        for(let i=0;i<coverage.length;i++){
          packed[3*i]=survey.bytes[2*i];packed[3*i+1]=survey.bytes[2*i+1];packed[3*i+2]=coverage[i];
        }
        const upload=(unit:number,handle:WebGLTexture|null,format:number,w:number,h:number,bytes:Uint8Array<ArrayBuffer>)=>{
          gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,handle);
          const storage=format===gl.RG?gl.RG8:format===gl.RGB?gl.RGB8:gl.RGBA8;
          gl.texImage2D(gl.TEXTURE_2D,0,storage,w,h,0,format,gl.UNSIGNED_BYTE,bytes);gl.generateMipmap(gl.TEXTURE_2D);
        };
        upload(2,slopes,gl.RGB,survey.width,survey.height,packed);
        if(radar){
          upload(1,ground,gl.RG,radar.size,radar.size,radar.broad);
          upload(4,featureTexture,gl.RG,2*radar.tileSize,2*radar.tileSize,radar.tiles);
          upload(10,surroundingTerrain,gl.RG,radar.equatorial.size,radar.equatorial.size,radar.equatorial.bytes);
          gl.uniform3fv(u.titanProjection,radar.projection);
          gl.uniform4fv(u.equatorialRadarBounds,radar.equatorial.bounds);
          gl.uniform4fv(u['radarBoxes[0]'],radar.bounds.flat());
        }else if(magellan){
          upload(1,ground,gl.RGBA,magellan.width,magellan.height,magellan.globe);
          upload(4,featureTexture,gl.RG,2*magellan.native.side,2*magellan.native.side,magellan.native.bytes);
          upload(10,surroundingTerrain,gl.RG,2*magellan.regional.side,2*magellan.regional.side,magellan.regional.bytes);
          gl.uniform4fv(u['venusNativeBoxes[0]'],magellan.native.bounds.flat());
          gl.uniform4fv(u['venusRegionalBoxes[0]'],magellan.regional.bounds.flat());
        }
      }
      const shape=survey?.shape;
      const regions=shape?.regions;
      gl.uniform1i(u.nacTerrain,Number(!!shape?.nac));
      gl.uniform1i(u.regionCount,regions?.length??0);
      if(regions){
        const {width:w,height:h,depth,origins}=impactAtlas(regions,maxTextureSize,id==='io'||isImpactMoon(id));
        gl.uniform3fv(u['siteOrigins[0]'],origins.flat());
        gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D_ARRAY,regionArray);
        gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,w,h,depth,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        regions.forEach((r,i)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,...origins[i],r.width,r.height,1,gl.RGBA,gl.UNSIGNED_BYTE,r.bytes));
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        if(regions.some(region=>region.optics)){
          gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D_ARRAY,localOptics);
          gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RG8,w,h,depth,0,gl.RG,gl.UNSIGNED_BYTE,null);
          regions.forEach((r,i)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,...origins[i],r.width,r.height,1,gl.RG,gl.UNSIGNED_BYTE,r.optics!));
          gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        }
        gl.uniform4fv(u['siteBounds[0]'],regions.flatMap(r=>r.bounds));
        gl.uniform2fv(u['sitePixels[0]'],regions.flatMap(r=>[r.width,r.height]));
      }
      gl.uniform4fv(u.regionalBounds,shape?.patch?.bounds ?? [0,0,0,0]);
      gl.uniform4fv(u.surroundingBounds,shape?.surroundings?.bounds ?? [0,0,0,0]);
      for(const [patch,unit,texture] of [[shape?.patch,gl.TEXTURE9,localTerrain],[shape?.surroundings,gl.TEXTURE10,surroundingTerrain]] as const){
        if(!patch)continue;
        gl.activeTexture(unit);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,patch.width,patch.height,0,gl.RGBA,gl.UNSIGNED_BYTE,patch.bytes);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.uniform2f(u.shapeRange,shape?.min ?? 0,shape?.max ?? 0);
      gl.uniform2f(u.poleRadii,(shape?.poles?.[0] ?? -65535)/65535,(shape?.poles?.[1] ?? -65535)/65535);
      if(shape&&!sameGlobe){
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D,radii);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,shape.width,shape.height,0,gl.RG,gl.UNSIGNED_BYTE,shape.bytes);
      }
      if(isMartianMoon(id)){
        const [w,g,b,h]=martianPhotometry[id];
        gl.uniform4f(u.martianOptics,w,g,b,h);
      }
      gl.uniform1i(u.kind, magellan ? 31 : radar ? 30 : id==='rhea' && survey?.colour ? 29 : kind[id]);
      const grain=surfaceGrain(id);
      gl.uniform1f(u.rockSeed,grain?.[0]??0);
      gl.uniform1f(u.grainStrength,shape && (id==='io' || isImpactMoon(id) || id==='europa' || ((isInnerIce(id) || id==='dione' || id==='rhea' || id==='iapetus') && !!survey?.colour)) ? .055 : shape && id==='mercury' ? .14 : grain?.[1]??0);
      gl.uniform1f(u.grainRadiusMetres,shape && isPlutoBody(id) ? plutoRadii[id]*1000 : shape && id==='enceladus' ? 254000 : shape && isUranianMoon(id) ? uranianRadius(id) : shape && id==='io' ? 1821490 : shape && isIcySurface(id) ? iceRadius[id] : shape && id==='moon' ? 1737400 : shape && id==='triton' ? 1352600 : shape && id==='mercury' ? 2440530 : shape && isMartianMoon(id) ? martianSites[id].radiusMetres : shape && id==='mars' ? 3396190 : shape && isShapedMoon(id) ? saturnSites[id].equatorKm*1000 : 0);
      gl.uniform1f(u.cloudContrast,cloudContrast(id));
      const optical = magellan || id==='charon' || isUranianMoon(id) || id==='moon' || id==='triton' || id==='titan' || isMartianMoon(id) || isShapedMoon(id) || id === 'enceladus' || isStar(id) || isMoon(id) || isTrappist(id) || isProxima(id) || id==='s2' ? [0, 1, 0, 0, 0, 0] : air[id];
      gl.uniform1f(u.scaleHeight, optical[0] / optical[1]);
      gl.uniform1f(u.opticalDepth, optical[2]);
      if(methane)gl.uniform3f(u.airColour,.045,.045,.045);
      else gl.uniform3f(u.airColour, optical[3], optical[4], optical[5]);
      lastWaterMap=waterMap;
      lastIceGiantDeck=iceGiantDeck;
      if (id==='s2') gl.uniform3fv(u.starColour,stellarColour(s2Temperature));
      if (isStar(id)) gl.uniform3fv(u.starColour, stellarColour(stellarNeighbours[id].temperatureK));
      if (isTrappist(id)) gl.uniform3fv(u.starColour, stellarColour(trappistHost.st_teff));
      if(isProxima(id))gl.uniform3fv(u.starColour,stellarColour(proximaTemperature));
      const bands = ringIntervals(id);
      gl.uniform1i(u.bandCount, bands.length / 3);
      if (bands.length) gl.uniform3fv(u['bands[0]'], bands);
      lastId = id;
      lastSurvey=survey;
      lastJovian=deck;
      lastVenus=venus;
    }
    // Io, Saturn and the icy moons share a single detail sampler. The
    // repeating sheets have the same addressing, unlike the bounded plume.
    const frost = isIcySurface(id) && survey?.shape && req.lens && !req.lens.nearPlane &&
      Math.hypot(...req.lens.eye) < 1.08;
    gl.uniform1i(u.icySurface, Number(!!frost));
    if (id === 'saturn' || (frost && req.lens && !req.measuredMoonOnly)) {
      gl.activeTexture(gl.TEXTURE15);
      if (!facetMap) {
        facetMap = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, facetMap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      } else gl.bindTexture(gl.TEXTURE_2D, facetMap);
      if (facetId !== id) {
        if (id === 'saturn') {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, stormSide, stormSide, 0, gl.RED, gl.UNSIGNED_BYTE, saturnField());
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, iceSide, iceSide, 0, gl.RGB, gl.UNSIGNED_BYTE, iceFacets(id));
        }
        facetId = id;
      }
      if (id !== 'saturn' && req.lens) gl.uniform3fv(u.iceOrigin, iceAnchor(req.lens.eye, id));
    } else if (id === 'io' && facetMap) {
      gl.activeTexture(gl.TEXTURE15);
      gl.bindTexture(gl.TEXTURE_2D, ioDustMap);
    }
    if(isMartianMoon(id)||isUranianMoon(id)||id==='moon'|| isIcySurface(id))gl.uniform1f(u.rockSeed,req.measuredMoonOnly?0:surfaceGrain(id)?.[0]??0);
    if(id==='pluto')gl.uniform1f(u.scaleHeight,req.surfaceLamp?0:plutoAir[0]/plutoAir[1]);
    gl.viewport(0, 0, sw, sh);
    gl.uniform1i(u.throughLens, Number(!!req.lens));
    if (req.lens) {
      gl.uniform3fv(u.lensEye, req.lens.nearPlane?.center ?? req.lens.eye);
      gl.uniform1f(u.lensNearDistance,req.lens.nearPlane?.distance ?? 0);
      gl.uniform2f(u.lensSpan, req.lens.halfWidth, req.lens.halfHeight);
      gl.uniform2f(u.lensShift,req.lens.shiftX??0,req.lens.shiftY??0);
    }
    if(radar||magellan)gl.uniform1i(u.radarMode,req.radarLayer==='emission'?4:req.radarLayer==='compose'?3:req.radarLayer==='mesures'?2:req.radarLayer==='altitude'?1:0);
    gl.uniform3fv(u.rightAxis, req.right);
    gl.uniform3fv(u.upAxis, req.up);
    gl.uniform3fv(u.front, req.front);
    gl.uniform1i(u.icePreview, Number((!!survey?.shape?.nac||isUranianMoon(id)||id==='europa'||id==='enceladus'||isImpactMoon(id)||(id==='io' && req.tvashtarSeconds===undefined)) && !!req.moving));
    gl.uniform3fv(u.sun, req.sunlight);
    gl.uniform1i(u.iceMode,waterMap?4:isInnerIce(id)?(req.iceBand==='temperature'?3:req.iceBand==='cassini'?2:1):0);
    if(isInnerIce(id))gl.uniform2f(u.iceThermalParams,solarFluxAtIce(req.sunAngularRadius),rotatingFrequency(id));
    {
      const shine=req.shine;
      gl.uniform1f(u.parentAngularRadius,shine?.angularRadius??0);
      gl.uniform1f(u.parentRange,shine?.rangeRadii??0);
      gl.uniform3fv(u.parentColour,shine?.colour??marsShineColour);
      gl.uniform4f(u.parentLight,shine?.direction[0]??0,shine?.direction[1]??0,shine?.direction[2]??0,shine?.flux??0);
    }
    if (id === 'uranus') {
      const moons = req.shepherds ?? [];
      gl.uniform1i(u.shepherdCount,moons.length);
      if (moons.length) {
        gl.uniform3fv(u['shepherdCenter[0]'],moons.flatMap(m=>m.center));
        gl.uniform2fv(u['shepherdInvAxes[0]'],moons.flatMap(m=>[m.invLong,m.invShort]));
        gl.uniform3fv(u['shepherdFill[0]'],moons.flatMap(m=>m.fill));
      }
      const peri = epsilonPeriapses(req.epochDay ?? 0);
      gl.uniform2f(u.epsilonPeri, peri[0], peri[2]);
    }
    gl.uniform1f(u.extent, req.extent ?? discExtent(id));
    gl.uniform1f(u.inverseRange, 1 / Math.max(1.01, req.distanceRadii ?? Infinity));
    gl.uniform1f(u.polar, req.flattening);
    gl.uniform1f(u.incidentGain, (req.incidentGain ?? 1) * (isMartianMoon(id) ? martianExposure : id === 'iapetus' ? iapetusExposure(req.lens?.eye,survey?.colour) : id==='mercury' && survey?.mdisSpectrum ? mercurySolarGain(req.sunAngularRadius) : 1));
    gl.uniform1f(u.sunRadius, req.sunAngularRadius ?? 0.00465);
    gl.uniform1f(u.epoch, req.epochDay ?? 0);
    if(id==='io'){
      gl.uniform1i(u.ioDustVisible,Number(req.tvashtarSeconds!==undefined));
      if(req.tvashtarSeconds!==undefined){
        const field=tvashtarDust(req.tvashtarSeconds);
        if(lastDust!==field){
          gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,ioDustMap);
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,dustSize,dustSize,gl.RG,gl.UNSIGNED_BYTE,field.bytes);
          lastDust=field;
        }
      }
    }
    if(id==='triton'){
      gl.uniform1f(u.plumeMinutes,req.tritonMinutes??-1);
      if(req.tritonMinutes!==undefined)gl.uniform2fv(u.ventGround,plumeGround(survey?.shape));
    }
    if(id==='neptune'){
      gl.uniform1f(u.fraternite,fraterniteLongitude(req.epochDay??0));
      gl.uniform1f(u.detectorGain,req.ringDetector?.gain??1);
      gl.uniform1i(u.voyagerArcs,Number(req.ringDetector?.survey===1989));
      gl.uniform1i(u.vortexReplay,Number(!!req.neptuneVortex));
      gl.uniform1f(u.vortexGain,req.neptuneVortex??1);
      gl.uniform1f(u.vortexWest,vortexWest(req.epochDay??0));
      gl.uniform1f(u.ribbonWest,ribbonLongitude(req.epochDay??0));
      gl.uniform1i(u.ribbonMethane,Number(methane));
    }
    if (id === 'venus') {
      const band = req.venusBand ?? 'visible', optics = venusOptics[band];
      gl.uniform4f(u.venusOptics, optics.base[0], optics.base[1], optics.base[2], optics.contrast);
      gl.uniform3f(u.venusTime, ...venusFlow(req.epochDay ?? 0));
      gl.uniform3f(u.airColour, 1, band === 'uv365' ? 1 : .97, band === 'uv365' ? 1 : .89);
    }
    if (id === 'saturn') {
      const flow = saturnFlow(req.epochDay ?? 0), methane = req.saturnBand === '727';
      gl.uniform1i(u.saturnMethane, Number(methane));
      gl.uniform1i(u.saturnIndex, Number(req.saturnBand==='indice'));
      gl.uniform3f(u.saturnTime,flow.seed,flow.age,flow.weight);
      const storms = stormFlow(req.epochDay ?? 0);
      gl.uniform3f(u.stormTime, storms.phase, storms.delta, storms.weight);
      gl.uniform1i(u.saturnQuick, Number(!!req.moving));
      gl.uniform3f(u.airColour, methane ? .3 : .87, methane ? .3 : .78, methane ? .3 : .58);
    }
    if(id==='jupiter'){
      const phase=jovianFlow(req.epochDay??0);
      if (lastStorm !== phase.storm) {
        gl.activeTexture(gl.TEXTURE14);
        gl.bindTexture(gl.TEXTURE_2D, stormField);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flowSize, flowSize, gl.RGBA, gl.FLOAT, phase.storm.offsets);
        lastStorm = phase.storm;
      }
      gl.uniform3f(u.jovianPhase,phase.lon,phase.storm.weight,phase.weight);
      gl.uniform4f(u.tracerTime,...phase.ages,...phase.seeds);
    }
    const blockers = req.blockers ?? [];
    gl.uniform1i(u.blockerCount, blockers.length);
    if (blockers.length) {
      gl.uniform4fv(
        u['blocker[0]'],
        blockers.flatMap((b) => [...b.center, b.radius]),
      );
      gl.uniform3fv(
        u['blockEast[0]'],
        blockers.flatMap((b) => b.east),
      );
      gl.uniform3fv(
        u['blockNorth[0]'],
        blockers.flatMap((b) => b.north.map((n) => n / b.minor)),
      );
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Rendu planétaire indisponible');
    if (samples.x * samples.y > 1) {
      resolveCanvas ??= new OffscreenCanvas(width, height);
      if (resolveCanvas.width !== width) resolveCanvas.width = width;
      if (resolveCanvas.height !== height) resolveCanvas.height = height;
      const ctx = resolveCanvas.getContext('2d');
      if (!ctx) return null;
      ctx.globalCompositeOperation = 'copy';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, width, height);
      return resolveCanvas.transferToImageBitmap();
    }
    return canvas.transferToImageBitmap();
  };
}

let draw: ReturnType<typeof planetRenderer> | undefined;
export function acceleratedPlanet(request: DiscRequest) {
  if (request.id === 'sun') return null;
  try {
    if (draw === undefined) draw = planetRenderer();
    return draw?.(request) ?? null;
  } catch (error) {
    console.warn('Rendu logiciel de la planète.', error);
    draw = null;
    return null;
  }
}
