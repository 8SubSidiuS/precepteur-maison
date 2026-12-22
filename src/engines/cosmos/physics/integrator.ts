/**
 * Noyau dynamique newtonien CPU en double précision (`Float64Array`) dans un repère inertiel ICRF.
 *
 * Implémente :
 * - L’intégration symplectique Velocity Verlet et sa composition d’ordre quatre sur les arcs sans contact,
 * - La séparation stricte `G_eff = s_G * G0`, `m_i = s_i * μ_{i,0} / G0`, `μ_{i,eff} = s_G * s_i * μ_{i,0}`
 *   (la commande de gravité ne modifie jamais les masses inertielles),
 * - Les traceurs sans masse (subissent le champ sans y contribuer, absorbés à l'impact, se croisent librement),
 * - La détection et le raffinement sous-pas des impacts sphère-sphère (y compris survol rapide),
 *   la fusion parfaitement inélastique par composantes connexes (invariante par permutation de la liste),
 *   la conservation de la masse et de l'impulsion, le bilan d'énergie cinétique perdue, et la fin des rôles
 *   (`light-source`, `observer-ground`),
 * - Les transformations exactes d'état initial (`lunarOrbitalInclinationDeg` autour de la ligne des nœuds,
 *   `earthMoonDistanceM` conservant vitesse relative et barycentre Terre-Lune).
 *
 * Module pur TypeScript (zéro dépendance DOM).
 */

import type { BodyId, BodyKind, CollisionEvent, Vec3 } from '../types';
import {
  computeEffectiveG,
  computeEffectiveMuM3PerS2,
  computeInertialMassKg,
  G0_M3_PER_KG_S2,
} from './constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from './ephemeris';

const CONTACT_DIST_REL_EPS = 1e-9;
// Symmetric fourth-order composition of the existing Verlet step (Yoshida 1990).
const YOSHIDA_OUTER = 1 / (2 - Math.cbrt(2));
const YOSHIDA_INNER = 1 - 2 * YOSHIDA_OUTER;

interface Contact {
  readonly tContact: number;
  readonly firstIndex: number;
  readonly secondIndex: number;
}

export interface IntegratorBodyInit {
  readonly id: BodyId;
  readonly nameFr: string;
  readonly kind: Extract<BodyKind, 'individual' | 'tracer'>;
  readonly positionM: Vec3;
  readonly velocityMPerS: Vec3;
  readonly mu0M3PerS2: number;
  readonly massScale?: number;
  readonly radiusM: number;
  readonly alive?: boolean;
  readonly isLightSource?: boolean;
  readonly isObserverGround?: boolean;
}

export interface IntegratorBodyMeta {
  id: BodyId;
  nameFr: string;
  kind: Extract<BodyKind, 'individual' | 'tracer'>;
  mu0M3PerS2: number;
  massScale: number;
  radiusM: number;
  alive: boolean;
  isLightSource: boolean;
  isObserverGround: boolean;
}

export interface IntegratorStateSnapshot {
  readonly tick: number;
  readonly elapsedSec: number;
  readonly gravityScale: number;
  readonly bodies: readonly IntegratorBodyMeta[];
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly acc: Float64Array;
  readonly collisions: readonly CollisionEvent[];
  readonly terminatedRoles: readonly ('light-source' | 'observer-ground')[];
}

export class NBodyIntegrator {
  gravityScale: number;
  tick = 0;
  elapsedSec = 0;
  bodies: IntegratorBodyMeta[] = [];
  pos: Float64Array;
  vel: Float64Array;
  acc: Float64Array;
  collisions: CollisionEvent[] = [];
  terminatedRoles = new Set<'light-source' | 'observer-ground'>();

  constructor(bodies: readonly IntegratorBodyInit[], gravityScale = 1, allowInitialOverlap = false) {
    if (!Number.isFinite(gravityScale) || gravityScale < 0) {
      throw new RangeError(`gravityScale invalide : ${gravityScale}`);
    }
    this.gravityScale = gravityScale;
    const n = bodies.length;
    this.pos = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.acc = new Float64Array(n * 3);

    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      if (
        !b.positionM.every(Number.isFinite) ||
        !b.velocityMPerS.every(Number.isFinite) ||
        !Number.isFinite(b.mu0M3PerS2) ||
        b.mu0M3PerS2 < 0 ||
        !Number.isFinite(b.radiusM) ||
        b.radiusM < 0
      ) {
        throw new RangeError(`État initial invalide pour le corps "${b.id}"`);
      }
      const massScale = b.massScale ?? 1;
      if (!Number.isFinite(massScale) || massScale <= 0) {
        throw new RangeError(`massScale invalide pour "${b.id}" : ${massScale}`);
      }
      this.bodies.push({
        id: b.id,
        nameFr: b.nameFr,
        kind: b.kind,
        mu0M3PerS2: b.mu0M3PerS2,
        massScale,
        radiusM: b.radiusM,
        alive: b.alive ?? true,
        isLightSource: b.isLightSource ?? b.id === 'sun',
        isObserverGround: b.isObserverGround ?? b.id === 'earth',
      });
      this.pos[i * 3] = b.positionM[0];
      this.pos[i * 3 + 1] = b.positionM[1];
      this.pos[i * 3 + 2] = b.positionM[2];
      this.vel[i * 3] = b.velocityMPerS[0];
      this.vel[i * 3 + 1] = b.velocityMPerS[1];
      this.vel[i * 3 + 2] = b.velocityMPerS[2];
    }

    if (!allowInitialOverlap) {
      this.assertNoInitialOverlap();
    }
    this.recomputeAccelerations();
  }

  private assertNoInitialOverlap(): void {
    const n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const bi = this.bodies[i];
      if (!bi.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const bj = this.bodies[j];
        if (!bj.alive) continue;
        if (bi.kind === 'tracer' && bj.kind === 'tracer') continue;
        const rSum = bi.radiusM + bj.radiusM;
        if (rSum <= 0) continue;
        const dx = this.pos[j * 3] - this.pos[i * 3];
        const dy = this.pos[j * 3 + 1] - this.pos[i * 3 + 1];
        const dz = this.pos[j * 3 + 2] - this.pos[i * 3 + 2];
        const d = Math.hypot(dx, dy, dz);
        if (d < rSum) {
          throw new RangeError(
            `Insertion invalide : recouvrement initial entre "${bi.id}" et "${bj.id}" (distance ${d} m < somme des rayons ${rSum} m).`,
          );
        }
      }
    }
  }

  /** Recalcule les accélérations newtoniennes `a_i = Σ_{j ≠ i} μ_{j,eff} (r_j - r_i) / |r_j - r_i|³`. */
  recomputeAccelerations(): void {
    const n = this.bodies.length;
    this.acc.fill(0);
    if (this.gravityScale === 0) return;

    for (let i = 0; i < n; i++) {
      const bi = this.bodies[i];
      if (!bi.alive) continue;
      const ix = i * 3;
      const xi = this.pos[ix];
      const yi = this.pos[ix + 1];
      const zi = this.pos[ix + 2];
      let axi = 0;
      let ayi = 0;
      let azi = 0;

      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const bj = this.bodies[j];
        if (!bj.alive || bj.kind === 'tracer') continue;
        const muEff = computeEffectiveMuM3PerS2(bj.mu0M3PerS2, this.gravityScale, bj.massScale);
        if (muEff === 0) continue;
        const jx = j * 3;
        const dx = this.pos[jx] - xi;
        const dy = this.pos[jx + 1] - yi;
        const dz = this.pos[jx + 2] - zi;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 === 0) continue;
        const invR3 = muEff / (r2 * Math.sqrt(r2));
        axi += dx * invR3;
        ayi += dy * invR3;
        azi += dz * invR3;
      }

      this.acc[ix] = axi;
      this.acc[ix + 1] = ayi;
      this.acc[ix + 2] = azi;
    }
  }

  setGravityScale(scale: number): void {
    if (!Number.isFinite(scale) || scale < 0) {
      throw new RangeError(`gravityScale invalide : ${scale}`);
    }
    this.gravityScale = scale;
    this.recomputeAccelerations();
  }

  setBodyMassScale(bodyId: BodyId, massScale: number): boolean {
    if (!Number.isFinite(massScale) || massScale <= 0) {
      throw new RangeError(`massScale invalide : ${massScale}`);
    }
    const idx = this.bodies.findIndex((b) => b.id === bodyId && b.alive);
    if (idx === -1) return false;
    this.bodies[idx].massScale = massScale;
    this.recomputeAccelerations();
    return true;
  }

  /** Ajoute dynamiquement un corps sur la branche après vérification de non-recouvrement initial. */
  addBody(b: IntegratorBodyInit): void {
    if (
      !b.positionM.every(Number.isFinite) ||
      !b.velocityMPerS.every(Number.isFinite) ||
      !Number.isFinite(b.mu0M3PerS2) ||
      b.mu0M3PerS2 < 0 ||
      !Number.isFinite(b.radiusM) ||
      b.radiusM < 0
    ) {
      throw new RangeError(`État initial invalide pour le corps "${b.id}"`);
    }
    const massScale = b.massScale ?? 1;
    if (!Number.isFinite(massScale) || massScale <= 0) {
      throw new RangeError(`massScale invalide pour "${b.id}" : ${massScale}`);
    }
    if (this.bodies.some((existing) => existing.id === b.id && existing.alive)) {
      throw new RangeError(`Un corps actif porte déjà l'identifiant "${b.id}"`);
    }
    for (let i = 0; i < this.bodies.length; i++) {
      const bi = this.bodies[i];
      if (!bi.alive) continue;
      if (b.kind === 'tracer' && bi.kind === 'tracer') continue;
      const rSum = bi.radiusM + b.radiusM;
      if (rSum <= 0) continue;
      const dx = b.positionM[0] - this.pos[i * 3];
      const dy = b.positionM[1] - this.pos[i * 3 + 1];
      const dz = b.positionM[2] - this.pos[i * 3 + 2];
      const d = Math.hypot(dx, dy, dz);
      if (d < rSum) {
        throw new RangeError(
          `Insertion invalide : recouvrement initial entre "${b.id}" et "${bi.id}" (distance ${d} m < somme des rayons ${rSum} m).`,
        );
      }
    }
    this.bodies.push({
      id: b.id,
      nameFr: b.nameFr,
      kind: b.kind,
      mu0M3PerS2: b.mu0M3PerS2,
      massScale,
      radiusM: b.radiusM,
      alive: b.alive ?? true,
      isLightSource: b.isLightSource ?? b.id === 'sun',
      isObserverGround: b.isObserverGround ?? b.id === 'earth',
    });
    this.pos = growFloat64Array(this.pos, b.positionM);
    this.vel = growFloat64Array(this.vel, b.velocityMPerS);
    this.acc = growFloat64Array(this.acc, [0, 0, 0]);
    this.recomputeAccelerations();
  }

  getBodyIndex(bodyId: BodyId): number {
    return this.bodies.findIndex((b) => b.id === bodyId);
  }

  getBodyPosition(bodyId: BodyId): Vec3 | null {
    const idx = this.getBodyIndex(bodyId);
    if (idx === -1) return null;
    const o = idx * 3;
    return [this.pos[o], this.pos[o + 1], this.pos[o + 2]];
  }

  getBodyVelocity(bodyId: BodyId): Vec3 | null {
    const idx = this.getBodyIndex(bodyId);
    if (idx === -1) return null;
    const o = idx * 3;
    return [this.vel[o], this.vel[o + 1], this.vel[o + 2]];
  }

  getBodyAcceleration(bodyId: BodyId): Vec3 | null {
    const idx = this.getBodyIndex(bodyId);
    if (idx === -1) return null;
    const o = idx * 3;
    return [this.acc[o], this.acc[o + 1], this.acc[o + 2]];
  }

  /**
   * Avance la simulation d'un pas fixe `h > 0`, par Verlet ou par composition symplectique d’ordre quatre,
   * avec détection et résolution exacte sous-pas des impacts sphère-sphère.
   */
  step(h: number, method: 'verlet' | 'symplectic4' = 'verlet'): readonly CollisionEvent[] {
    if (!Number.isFinite(h) || h <= 0) {
      throw new RangeError(`Pas de temps Verlet invalide : ${h}`);
    }
    if (method === 'symplectic4' && this.gravityScale > 0 && this.isSmoothInterval(h)) {
      this.advanceVerletNoCollision(h * YOSHIDA_OUTER);
      this.advanceVerletNoCollision(h * YOSHIDA_INNER);
      this.advanceVerletNoCollision(h * YOSHIDA_OUTER);
      this.elapsedSec += h;
      this.tick++;
      return [];
    }
    const stepCollisions: CollisionEvent[] = [];
    const stepEnd = this.elapsedSec + h;
    let remaining = h;

    while (remaining > 0) {
      const hit = this.findEarliestContactInInterval(remaining);
      if (!hit) {
        this.advanceVerletNoCollision(remaining);
        break;
      }

      const dtBefore = hit.tContact;
      if (dtBefore > 0) {
        this.advanceVerletNoCollision(dtBefore);
        this.elapsedSec += dtBefore;
        remaining -= dtBefore;
      }

      const events = this.resolveSimultaneousContacts(hit);
      for (const ev of events) {
        this.collisions.push(ev);
        stepCollisions.push(ev);
      }
      this.recomputeAccelerations();
    }

    this.elapsedSec = stepEnd;
    this.tick += 1;
    return stepCollisions;
  }

  /** A negative internal stage is allowed only if *all* stages stay away from
   * contact. Bootstrap a lower bound d/2 for every interacting separation.
   * Then the relative acceleration is at most 8 Σμ/d². Across the signed
   * kick/drift composition, each has total absolute time T; hence no pair
   * can move relatively by more than vmax*T + amax*T². Near encounters use
   * the forward contact solver with its original physical time and events. */
  private isSmoothInterval(h: number): boolean {
    let minDistance = Infinity,
      clearance = Infinity,
      maxSpeed = 0,
      systemMu = 0;
    for (let i = 0; i < this.bodies.length; i++) {
      const body = this.bodies[i];
      if (!body.alive) continue;
      if (body.kind !== 'tracer')
        systemMu += computeEffectiveMuM3PerS2(body.mu0M3PerS2, this.gravityScale, body.massScale);
      for (let j = i + 1; j < this.bodies.length; j++) {
        const other = this.bodies[j];
        if (!other.alive || (body.kind === 'tracer' && other.kind === 'tracer')) continue;
        const a = 3 * i,
          b = 3 * j;
        const d = Math.hypot(
          this.pos[a] - this.pos[b],
          this.pos[a + 1] - this.pos[b + 1],
          this.pos[a + 2] - this.pos[b + 2],
        );
        minDistance = Math.min(minDistance, d);
        clearance = Math.min(clearance, d - (body.radiusM + other.radiusM) * (1 + CONTACT_DIST_REL_EPS));
        maxSpeed = Math.max(
          maxSpeed,
          Math.hypot(
            this.vel[a] - this.vel[b],
            this.vel[a + 1] - this.vel[b + 1],
            this.vel[a + 2] - this.vel[b + 2],
          ),
        );
      }
    }
    const variation = (2 * YOSHIDA_OUTER - YOSHIDA_INNER) * h;
    const relativeTravel = maxSpeed * variation + 8 * systemMu * (variation / minDistance) ** 2;
    return relativeTravel < Math.min(minDistance / 2, clearance);
  }

  /** Effectue un pas élémentaire Velocity Verlet sans collision interne. */
  private advanceVerletNoCollision(dt: number): void {
    const n = this.bodies.length;
    const halfDt = 0.5 * dt;
    // 1. v_{1/2} = v_n + (dt/2) a_n ; r_{n+1} = r_n + dt * v_{1/2}
    for (let i = 0; i < n; i++) {
      if (!this.bodies[i].alive) continue;
      const o = i * 3;
      const vxHalf = this.vel[o] + halfDt * this.acc[o];
      const vyHalf = this.vel[o + 1] + halfDt * this.acc[o + 1];
      const vzHalf = this.vel[o + 2] + halfDt * this.acc[o + 2];
      this.vel[o] = vxHalf;
      this.vel[o + 1] = vyHalf;
      this.vel[o + 2] = vzHalf;
      this.pos[o] += dt * vxHalf;
      this.pos[o + 1] += dt * vyHalf;
      this.pos[o + 2] += dt * vzHalf;
    }
    // 2. Recalcul de a_{n+1}
    this.recomputeAccelerations();
    // 3. v_{n+1} = v_{1/2} + (dt/2) a_{n+1}
    for (let i = 0; i < n; i++) {
      if (!this.bodies[i].alive) continue;
      const o = i * 3;
      this.vel[o] += halfDt * this.acc[o];
      this.vel[o + 1] += halfDt * this.acc[o + 1];
      this.vel[o + 2] += halfDt * this.acc[o + 2];
    }
  }

  /**
   * Détecte le premier instant de contact `t ∈ [0, dt]` entre toute paire de corps actifs
   * (hors paire traceur-traceur), y compris pour un survol rapide dont les extrémités sont extérieures.
   */
  private findEarliestContactInInterval(dt: number): Contact | null {
    const n = this.bodies.length;
    let firstContact: Contact | null = null;

    for (let i = 0; i < n; i++) {
      const bi = this.bodies[i];
      if (!bi.alive) continue;
      const oi = i * 3;
      for (let j = i + 1; j < n; j++) {
        const bj = this.bodies[j];
        if (!bj.alive) continue;
        if (bi.kind === 'tracer' && bj.kind === 'tracer') continue;
        const rSum = bi.radiusM + bj.radiusM;
        if (rSum <= 0) continue;

        const oj = j * 3;
        const rx = this.pos[oj] - this.pos[oi];
        const ry = this.pos[oj + 1] - this.pos[oi + 1];
        const rz = this.pos[oj + 2] - this.pos[oi + 2];
        const vx = this.vel[oj] - this.vel[oi];
        const vy = this.vel[oj + 1] - this.vel[oi + 1];
        const vz = this.vel[oj + 2] - this.vel[oi + 2];
        const ax = this.acc[oj] - this.acc[oi];
        const ay = this.acc[oj + 1] - this.acc[oi + 1];
        const az = this.acc[oj + 2] - this.acc[oi + 2];

        const tHit = solvePairFirstContactTime(rx, ry, rz, vx, vy, vz, ax, ay, az, rSum, dt);
        if (tHit !== null && (!firstContact || tHit < firstContact.tContact)) {
          firstContact = { tContact: tHit, firstIndex: i, secondIndex: j };
        }
      }
    }

    return firstContact;
  }

  /**
   * Fusionne simultanément chaque composante connexe de corps massifs en contact (invariant
   * par permutation de l'ordre initial de la liste) et absorbe les traceurs au contact.
   */
  private resolveSimultaneousContacts(contact: Contact): CollisionEvent[] {
    const n = this.bodies.length;
    const adj: number[][] = Array.from({ length: n }, () => []);
    const massiveTouching = new Set<number>();
    const absorbedTracers = new Set<number>();

    for (let i = 0; i < n; i++) {
      const bi = this.bodies[i];
      if (!bi.alive) continue;
      const oi = i * 3;
      for (let j = i + 1; j < n; j++) {
        const bj = this.bodies[j];
        if (!bj.alive) continue;
        if (bi.kind === 'tracer' && bj.kind === 'tracer') continue;
        const rSum = bi.radiusM + bj.radiusM;
        if (rSum <= 0) continue;
        const oj = j * 3;
        const dx = this.pos[oj] - this.pos[oi];
        const dy = this.pos[oj + 1] - this.pos[oi + 1];
        const dz = this.pos[oj + 2] - this.pos[oi + 2];
        const d = Math.hypot(dx, dy, dz);
        // Le premier contact est établi en coordonnées relatives. Arrondir séparément
        // les positions barycentriques peut déplacer la paire de part et d'autre du seuil.
        const isDetectedPair = i === contact.firstIndex && j === contact.secondIndex;
        if (isDetectedPair || d <= rSum * (1 + CONTACT_DIST_REL_EPS)) {
          if (bi.kind === 'tracer') {
            absorbedTracers.add(i);
          } else if (bj.kind === 'tracer') {
            absorbedTracers.add(j);
          } else {
            adj[i].push(j);
            adj[j].push(i);
            massiveTouching.add(i);
            massiveTouching.add(j);
          }
        }
      }
    }

    for (const tracerIdx of absorbedTracers) {
      this.bodies[tracerIdx].alive = false;
    }

    const visited = new Set<number>();
    const components: number[][] = [];
    for (const start of massiveTouching) {
      if (visited.has(start)) continue;
      const comp: number[] = [];
      const stack = [start];
      visited.add(start);
      while (stack.length > 0) {
        const cur = stack.pop()!;
        comp.push(cur);
        for (const next of adj[cur]) {
          if (!visited.has(next)) {
            visited.add(next);
            stack.push(next);
          }
        }
      }
      if (comp.length >= 2) {
        // Tri canonique par identifiant pour invariance absolue par permutation de la liste initiale
        comp.sort((a, b) => this.bodies[a].id.localeCompare(this.bodies[b].id));
        components.push(comp);
      }
    }

    // Tri canonique des composantes entre elles
    components.sort((a, b) => this.bodies[a[0]].id.localeCompare(this.bodies[b[0]].id));

    const events: CollisionEvent[] = [];
    for (const comp of components) {
      let totalMassKg = 0;
      let px = 0;
      let py = 0;
      let pz = 0;
      let rxSum = 0;
      let rySum = 0;
      let rzSum = 0;
      let rCubedSum = 0;
      let keBefore = 0;
      const mergedIds: BodyId[] = [];
      const namesFr: string[] = [];
      const terminated: ('light-source' | 'observer-ground')[] = [];

      for (const idx of comp) {
        const b = this.bodies[idx];
        const m = computeInertialMassKg(b.mu0M3PerS2, b.massScale);
        const o = idx * 3;
        const vx = this.vel[o];
        const vy = this.vel[o + 1];
        const vz = this.vel[o + 2];

        totalMassKg += m;
        rxSum += m * this.pos[o];
        rySum += m * this.pos[o + 1];
        rzSum += m * this.pos[o + 2];
        px += m * vx;
        py += m * vy;
        pz += m * vz;
        rCubedSum += b.radiusM * b.radiusM * b.radiusM;
        keBefore += 0.5 * m * (vx * vx + vy * vy + vz * vz);
        mergedIds.push(b.id);
        namesFr.push(b.nameFr);
        if (b.isLightSource) {
          terminated.push('light-source');
          this.terminatedRoles.add('light-source');
        }
        if (b.isObserverGround) {
          terminated.push('observer-ground');
          this.terminatedRoles.add('observer-ground');
        }
        b.alive = false;
      }

      const posM: Vec3 = [rxSum / totalMassKg, rySum / totalMassKg, rzSum / totalMassKg];
      const velMPerS: Vec3 = [px / totalMassKg, py / totalMassKg, pz / totalMassKg];
      const mergedRadiusM = Math.cbrt(rCubedSum);
      const keAfter =
        0.5 *
        totalMassKg *
        (velMPerS[0] * velMPerS[0] + velMPerS[1] * velMPerS[1] + velMPerS[2] * velMPerS[2]);
      const kineticEnergyLostJ = Math.max(0, keBefore - keAfter);
      const survivorId = `merged:${mergedIds.join('+')}`;

      // Ajouter le corps fusionné aux tableaux Float64Array
      const newIndex = this.bodies.length;
      this.bodies.push({
        id: survivorId,
        nameFr: `Fusion (${namesFr.join(' + ')})`,
        kind: 'individual',
        mu0M3PerS2: G0_M3_PER_KG_S2 * totalMassKg,
        massScale: 1,
        radiusM: mergedRadiusM,
        alive: true,
        isLightSource: false,
        isObserverGround: false,
      });
      this.pos = growFloat64Array(this.pos, posM);
      this.vel = growFloat64Array(this.vel, velMPerS);
      this.acc = growFloat64Array(this.acc, [0, 0, 0]);
      // Sanity: newIndex corresponds to appended slot
      void newIndex;

      events.push({
        tick: this.tick,
        timeSinceBranchStartSec: this.elapsedSec,
        mergedBodyIds: mergedIds,
        survivorBodyId: survivorId,
        mergedMassKg: totalMassKg,
        mergedRadiusM,
        positionM: posM,
        velocityMPerS: velMPerS,
        kineticEnergyLostJ,
        terminatedRoles: terminated,
      });
    }

    return events;
  }

  /** Capture un instantané déterministe complet permettant un retour arrière (« Arrière ») exact. */
  takeSnapshot(): IntegratorStateSnapshot {
    return {
      tick: this.tick,
      elapsedSec: this.elapsedSec,
      gravityScale: this.gravityScale,
      bodies: this.bodies.map((b) => ({ ...b })),
      pos: new Float64Array(this.pos),
      vel: new Float64Array(this.vel),
      acc: new Float64Array(this.acc),
      collisions: this.collisions.slice(),
      terminatedRoles: Array.from(this.terminatedRoles),
    };
  }

  /** Restaure intégralement un instantané antérieur (corps, rôles, collisions, tableaux Float64Array). */
  restoreSnapshot(snap: IntegratorStateSnapshot): void {
    this.tick = snap.tick;
    this.elapsedSec = snap.elapsedSec;
    this.gravityScale = snap.gravityScale;
    this.bodies = snap.bodies.map((b) => ({ ...b }));
    this.pos = new Float64Array(snap.pos);
    this.vel = new Float64Array(snap.vel);
    this.acc = new Float64Array(snap.acc);
    this.collisions = snap.collisions.slice();
    this.terminatedRoles = new Set(snap.terminatedRoles);
  }

  /** Calcule l'impulsion totale, le barycentre et l'énergie mécanique totale du système massif actif. */
  computeSystemDiagnostics(): {
    readonly totalMassKg: number;
    readonly totalMomentumKgMPerS: Vec3;
    readonly barycenterPosM: Vec3;
    readonly barycenterVelMPerS: Vec3;
    readonly kineticEnergyJ: number;
    readonly potentialEnergyJ: number;
    readonly totalEnergyJ: number;
  } {
    const n = this.bodies.length;
    const gEff = computeEffectiveG(this.gravityScale);
    let totalMassKg = 0;
    let px = 0;
    let py = 0;
    let pz = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    let kineticEnergyJ = 0;
    let potentialEnergyJ = 0;

    for (let i = 0; i < n; i++) {
      const bi = this.bodies[i];
      if (!bi.alive || bi.kind === 'tracer') continue;
      const mi = computeInertialMassKg(bi.mu0M3PerS2, bi.massScale);
      const oi = i * 3;
      const vx = this.vel[oi];
      const vy = this.vel[oi + 1];
      const vz = this.vel[oi + 2];
      totalMassKg += mi;
      rx += mi * this.pos[oi];
      ry += mi * this.pos[oi + 1];
      rz += mi * this.pos[oi + 2];
      px += mi * vx;
      py += mi * vy;
      pz += mi * vz;
      kineticEnergyJ += 0.5 * mi * (vx * vx + vy * vy + vz * vz);

      if (gEff > 0) {
        for (let j = i + 1; j < n; j++) {
          const bj = this.bodies[j];
          if (!bj.alive || bj.kind === 'tracer') continue;
          const mj = computeInertialMassKg(bj.mu0M3PerS2, bj.massScale);
          const oj = j * 3;
          const d = Math.hypot(
            this.pos[oj] - this.pos[oi],
            this.pos[oj + 1] - this.pos[oi + 1],
            this.pos[oj + 2] - this.pos[oi + 2],
          );
          if (d > 0) {
            potentialEnergyJ -= (gEff * mi * mj) / d;
          }
        }
      }
    }

    const barycenterPosM: Vec3 =
      totalMassKg > 0 ? [rx / totalMassKg, ry / totalMassKg, rz / totalMassKg] : [0, 0, 0];
    const barycenterVelMPerS: Vec3 =
      totalMassKg > 0 ? [px / totalMassKg, py / totalMassKg, pz / totalMassKg] : [0, 0, 0];
    return {
      totalMassKg,
      totalMomentumKgMPerS: [px, py, pz],
      barycenterPosM,
      barycenterVelMPerS,
      kineticEnergyJ,
      potentialEnergyJ,
      totalEnergyJ: kineticEnergyJ + potentialEnergyJ,
    };
  }
}

function growFloat64Array(arr: Float64Array, triple: Vec3): Float64Array {
  const next = new Float64Array(arr.length + 3);
  next.set(arr, 0);
  next[arr.length] = triple[0];
  next[arr.length + 1] = triple[1];
  next[arr.length + 2] = triple[2];
  return next;
}

/**
 * Résout le premier instant de contact `t ∈ [0, dt]` pour la trajectoire relative
 * `r(t) = r0 + v0 t + 0.5 a0 t²` atteignant `|r(t)| = rSum`.
 * Les zéros de la dérivée cubique de `|r(t)|²` délimitent les intervalles monotones
 * sur lesquels on peut encadrer le contact, même si le survol est très bref.
 */
function solvePairFirstContactTime(
  rx: number,
  ry: number,
  rz: number,
  vx: number,
  vy: number,
  vz: number,
  ax: number,
  ay: number,
  az: number,
  rSum: number,
  dt: number,
): number | null {
  // Paramétrage sur le pas normalisé u = t/dt, `r(u) = r + b*u + c*u²`.
  const r: Vec3 = [rx, ry, rz];
  const b: Vec3 = [vx * dt, vy * dt, vz * dt];
  const c: Vec3 = [(0.5 * ax * dt) * dt, (0.5 * ay * dt) * dt, (0.5 * az * dt) * dt];

  // Coefficients de la demi-dérivée de |r(u)|², par puissances croissantes.
  const d0 = dot3(r, b);
  const d1 = dot3(b, b) + 2 * dot3(r, c);
  const d2 = 3 * dot3(b, c);
  const d3 = 2 * dot3(c, c);
  const initialGap = Math.hypot(rx, ry, rz) - rSum;
  if (initialGap < 0) return 0;
  if (initialGap === 0) {
    // Au contact, la vitesse radiale peut être nulle. Le premier coefficient
    // non nul donne le sens du mouvement juste après l'instant initial.
    const initialDirection = d0 || d1 || d2 || d3;
    if (initialDirection < 0) return 0;
    if (initialDirection === 0) return null;
  }

  const positionAt = (u: number): Vec3 => [
    rx + u * (b[0] + u * c[0]),
    ry + u * (b[1] + u * c[1]),
    rz + u * (b[2] + u * c[2]),
  ];
  const distanceDerivative = (u: number): number =>
    dot3(positionAt(u), [b[0] + 2 * u * c[0], b[1] + 2 * u * c[1], b[2] + 2 * u * c[2]]);
  const gap = (u: number): number => Math.hypot(...positionAt(u)) - rSum;

  // Entre les racines de sa propre dérivée (quadratique), la cubique est
  // monotone. Un changement de signe suffit à y isoler exactement un zéro.
  const derivativeBounds = quadraticRealRoots(3 * d3, 2 * d2, d1).filter((u) => u > 0 && u < 1);
  const distanceBounds: number[] = [];
  let lo = 0;
  let derivativeLo = d0;
  for (const hi of [...derivativeBounds, 1]) {
    const derivativeHi = distanceDerivative(hi);
    if (derivativeLo !== 0 && derivativeHi !== 0 && (derivativeLo < 0) !== (derivativeHi < 0)) {
      distanceBounds.push(bisectSignChange(distanceDerivative, lo, hi, derivativeLo < 0));
    } else if (derivativeHi === 0 && hi < 1) {
      distanceBounds.push(hi);
    }
    lo = hi;
    derivativeLo = derivativeHi;
  }

  // Quelques ulp de tolérance préservent le contact tangent au minimum calculé.
  const tangentToleranceM = 8 * Number.EPSILON * rSum;
  lo = 0;
  let gapLo = initialGap;
  for (const hi of [...distanceBounds, 1]) {
    const gapHi = gap(hi);
    // Si la paire part au contact en s'éloignant, le premier intervalle est sortant.
    if ((lo > 0 || initialGap > 0) && gapHi < gapLo && gapHi <= tangentToleranceM) {
      if (gapHi >= 0) return hi * dt;
      return (gapLo > 0 ? bisectSignChange(gap, lo, hi, false) : lo) * dt;
    }
    lo = hi;
    gapLo = gapHi;
  }
  return null;
}

/** Racines réelles ordonnées, avec une formule stable lorsque les modules diffèrent. */
function quadraticRealRoots(a: number, b: number, c: number): readonly number[] {
  if (a === 0) return b === 0 ? [] : [-c / b];

  const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  const aa = a / scale;
  const bb = b / scale;
  const cc = c / scale;
  const discriminant = bb * bb - 4 * aa * cc;
  if (discriminant < 0) return [];
  if (discriminant === 0) return [-bb / (2 * aa)];

  const sqrtDiscriminant = Math.sqrt(discriminant);
  const q = -0.5 * (bb + (bb < 0 ? -sqrtDiscriminant : sqrtDiscriminant));
  const first = q / aa;
  const second = cc / q;
  return first < second ? [first, second] : [second, first];
}

function bisectSignChange(
  evaluate: (u: number) => number,
  lo: number,
  hi: number,
  negativeAtLo: boolean,
): number {
  for (;;) {
    const mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi) return hi;
    const value = evaluate(mid);
    if (value === 0) return mid;
    if ((value < 0) === negativeAtLo) lo = mid;
    else hi = mid;
  }
}

// ---------------------------------------------------------------------------
// 2. Transformations exactes d'état initial (ligne des nœuds & distance Terre-Lune)
// ---------------------------------------------------------------------------

/** Formule de Rodrigues : rotation d'un vecteur `v` autour de l'axe unitaire `axisUnit` d'un angle `angleRad`. */
export function rotateVectorAroundAxis(v: Vec3, axisUnit: Vec3, angleRad: number): Vec3 {
  const k = normalize3(axisUnit);
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const kCrossV = cross3(k, v);
  const kDotV = dot3(k, v);
  return [
    v[0] * cosA + kCrossV[0] * sinA + k[0] * kDotV * (1 - cosA),
    v[1] * cosA + kCrossV[1] * sinA + k[1] * kDotV * (1 - cosA),
    v[2] * cosA + kCrossV[2] * sinA + k[2] * kDotV * (1 - cosA),
  ];
}

/**
 * Calcule la ligne des nœuds orbitale (axe unitaire ICRF) du couple Terre–Lune par rapport au plan
 * orbital Terre–Soleil. Si l'orbite est coplanaire, retourne un axe de référence mémorisé
 * (perpendiculaire au rayon Terre-Lune dans le plan écliptique) pour que l'inclinaison reste définie.
 */
export function computeLunarLineOfNodesIcrf(
  sunPosM: Vec3,
  sunVelMPerS: Vec3,
  earthPosM: Vec3,
  earthVelMPerS: Vec3,
  moonPosM: Vec3,
  moonVelMPerS: Vec3,
  memorizedFallbackAxis?: Vec3,
): Vec3 {
  const rEarthSun = sub3(earthPosM, sunPosM);
  const vEarthSun = sub3(earthVelMPerS, sunVelMPerS);
  const nEcliptic = normalize3(cross3(rEarthSun, vEarthSun));

  const rMoonEarth = sub3(moonPosM, earthPosM);
  const vMoonEarth = sub3(moonVelMPerS, earthVelMPerS);
  const nMoonOrbit = normalize3(cross3(rMoonEarth, vMoonEarth));

  const nodeRaw = cross3(nEcliptic, nMoonOrbit);
  const nodeLen = norm3(nodeRaw);
  if (nodeLen > 1e-6) {
    return scale3(nodeRaw, 1 / nodeLen);
  }
  if (memorizedFallbackAxis && norm3(memorizedFallbackAxis) > 1e-6) {
    return normalize3(memorizedFallbackAxis);
  }
  // Cas coplanaire : mémoriser un axe de référence dans le plan écliptique perpendiculaire à Terre-Lune
  const tangent = cross3(nEcliptic, normalize3(rMoonEarth));
  if (norm3(tangent) > 1e-6) {
    return normalize3(tangent);
  }
  return [1, 0, 0];
}

/**
 * Applique une variation d'inclinaison orbitale lunaire `deltaInclinationRad` autour de
 * `lineOfNodesIcrfUnit` en faisant tourner ENSEMBLE position et vitesse relatives Terre–Lune
 * tout en conservant exactement la position et la vitesse du barycentre Terre–Lune.
 */
export function applyLunarOrbitalInclinationTransform(
  earthPosM: Vec3,
  earthVelMPerS: Vec3,
  moonPosM: Vec3,
  moonVelMPerS: Vec3,
  earthMassKg: number,
  moonMassKg: number,
  lineOfNodesIcrfUnit: Vec3,
  deltaInclinationRad: number,
): {
  readonly earthPosM: Vec3;
  readonly earthVelMPerS: Vec3;
  readonly moonPosM: Vec3;
  readonly moonVelMPerS: Vec3;
} {
  const totalMass = earthMassKg + moonMassKg;
  const fEarth = moonMassKg / totalMass;
  const fMoon = earthMassKg / totalMass;

  // Barycentre Terre-Lune conservé exactement
  const baryPosM = add3(
    scale3(earthPosM, earthMassKg / totalMass),
    scale3(moonPosM, moonMassKg / totalMass),
  );
  const baryVelMPerS = add3(
    scale3(earthVelMPerS, earthMassKg / totalMass),
    scale3(moonVelMPerS, moonMassKg / totalMass),
  );

  const relPos = sub3(moonPosM, earthPosM);
  const relVel = sub3(moonVelMPerS, earthVelMPerS);

  const rotRelPos = rotateVectorAroundAxis(relPos, lineOfNodesIcrfUnit, deltaInclinationRad);
  const rotRelVel = rotateVectorAroundAxis(relVel, lineOfNodesIcrfUnit, deltaInclinationRad);

  return {
    earthPosM: sub3(baryPosM, scale3(rotRelPos, fEarth)),
    earthVelMPerS: sub3(baryVelMPerS, scale3(rotRelVel, fEarth)),
    moonPosM: add3(baryPosM, scale3(rotRelPos, fMoon)),
    moonVelMPerS: add3(baryVelMPerS, scale3(rotRelVel, fMoon)),
  };
}

/**
 * Fixe la longueur du vecteur de séparation Terre–Lune à `targetDistanceM`,
 * conserve la vitesse relative instantanée et le barycentre de la paire Terre–Lune,
 * et refuse toute séparation inférieure ou égale au contact physique `earthRadiusM + moonRadiusM`.
 */
export function applyEarthMoonDistanceTransform(
  earthPosM: Vec3,
  earthVelMPerS: Vec3,
  moonPosM: Vec3,
  moonVelMPerS: Vec3,
  earthMassKg: number,
  moonMassKg: number,
  targetDistanceM: number,
  earthRadiusM: number,
  moonRadiusM: number,
): {
  readonly earthPosM: Vec3;
  readonly earthVelMPerS: Vec3;
  readonly moonPosM: Vec3;
  readonly moonVelMPerS: Vec3;
} {
  const minSeparation = earthRadiusM + moonRadiusM;
  if (!Number.isFinite(targetDistanceM) || targetDistanceM <= minSeparation) {
    throw new RangeError(
      `Séparation Terre–Lune invalide (${targetDistanceM} m <= contact ${minSeparation} m).`,
    );
  }

  const totalMass = earthMassKg + moonMassKg;
  const fEarth = moonMassKg / totalMass;
  const fMoon = earthMassKg / totalMass;

  const baryPosM = add3(
    scale3(earthPosM, earthMassKg / totalMass),
    scale3(moonPosM, moonMassKg / totalMass),
  );

  const relPos = sub3(moonPosM, earthPosM);
  const relDir = normalize3(relPos);
  const scaledRelPos = scale3(relDir, targetDistanceM);

  // Conserve la vitesse relative instantanée et la vitesse du barycentre (donc vitesses individuelles inchangées)
  return {
    earthPosM: sub3(baryPosM, scale3(scaledRelPos, fEarth)),
    earthVelMPerS,
    moonPosM: add3(baryPosM, scale3(scaledRelPos, fMoon)),
    moonVelMPerS,
  };
}

// ---------------------------------------------------------------------------
// 3. Diagnostics analytiques à deux corps (énergie, moment cinétique, période)
// ---------------------------------------------------------------------------

export function computeTwoBodyDiagnostics(
  relPosM: Vec3,
  relVelMPerS: Vec3,
  muTotalM3PerS2: number,
): {
  readonly distanceM: number;
  readonly speedMPerS: number;
  readonly specificEnergyJPerKg: number;
  readonly specificAngularMomentumM2PerS: Vec3;
  readonly specificAngularMomentumNormM2PerS: number;
  readonly arealVelocityM2PerS: number;
  readonly circularSpeedMPerS: number | null;
  readonly escapeSpeedMPerS: number | null;
  readonly semiMajorAxisM: number | null;
  readonly orbitalPeriodSec: number | null;
} {
  const r = norm3(relPosM);
  const v = norm3(relVelMPerS);
  const hVec = cross3(relPosM, relVelMPerS);
  const hNorm = norm3(hVec);

  if (!(muTotalM3PerS2 > 0) || !(r > 0)) {
    return {
      distanceM: r,
      speedMPerS: v,
      specificEnergyJPerKg: 0.5 * v * v,
      specificAngularMomentumM2PerS: hVec,
      specificAngularMomentumNormM2PerS: hNorm,
      arealVelocityM2PerS: 0.5 * hNorm,
      circularSpeedMPerS: null,
      escapeSpeedMPerS: null,
      semiMajorAxisM: null,
      orbitalPeriodSec: null,
    };
  }

  const eps = 0.5 * v * v - muTotalM3PerS2 / r;
  const circularSpeedMPerS = Math.sqrt(muTotalM3PerS2 / r);
  const escapeSpeedMPerS = Math.sqrt((2 * muTotalM3PerS2) / r);
  const semiMajorAxisM = Math.abs(eps) > 1e-12 * (muTotalM3PerS2 / r) ? -muTotalM3PerS2 / (2 * eps) : null;
  const orbitalPeriodSec =
    semiMajorAxisM !== null && semiMajorAxisM > 0
      ? 2 * Math.PI * Math.sqrt((semiMajorAxisM * semiMajorAxisM * semiMajorAxisM) / muTotalM3PerS2)
      : null;

  return {
    distanceM: r,
    speedMPerS: v,
    specificEnergyJPerKg: eps,
    specificAngularMomentumM2PerS: hVec,
    specificAngularMomentumNormM2PerS: hNorm,
    arealVelocityM2PerS: 0.5 * hNorm,
    circularSpeedMPerS,
    escapeSpeedMPerS,
    semiMajorAxisM,
    orbitalPeriodSec,
  };
}
