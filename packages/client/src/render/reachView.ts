/**
 * Alcance del ataque al poseer: anillo en el suelo con el alcance de la criatura poseída, aros rojos bajo los enemigos
 * que tiene a tiro y, al golpear, un abanico (cuerpo a cuerpo) o un trazo (a distancia) que se apaga enseguida.
 * La lógica está en `feel/attackReach.ts`.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { MatchState, rulesOf } from '@dm/shared';
import { MELEE_HALF_ARC, reachOf, swingOf, swingPose, type Swing } from '../feel/attackReach';

/** Altura del dibujo sobre el suelo (por encima de las losas). */
const FLOOR_Y = 0.12;
/** Aros bajo enemigos a tiro, como mucho. */
const MAX_MARKS = 8;

function glowMaterial(scene: Scene, name: string, color: Color3, alpha: number): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.emissiveColor = color;
  m.specularColor = new Color3(0, 0, 0);
  m.disableLighting = true;
  m.alpha = alpha;
  m.backFaceCulling = false;
  return m;
}

/** Abanico plano de radio 1 hacia +z (de −half a +half), para escalarlo al alcance y girarlo al rumbo. */
function sectorMesh(scene: Scene, half: number): Mesh {
  const steps = 20;
  const positions = [0, 0, 0];
  const indices: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = -half + (2 * half * k) / steps;
    positions.push(Math.sin(a), 0, Math.cos(a));
    if (k > 0) indices.push(0, k, k + 1);
  }
  const mesh = new Mesh('reachSector', scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  vd.normals = normals;
  vd.applyToMesh(mesh);
  return mesh;
}

export class ReachView {
  private readonly ring: Mesh;
  private readonly ringMat: StandardMaterial;
  private readonly marks: Mesh[] = [];
  private readonly sector: Mesh;
  private readonly sectorMat: StandardMaterial;
  private readonly tracer: Mesh;
  private readonly tracerMat: StandardMaterial;
  private swing: Swing | null = null;
  /** Último `attackReadyTick` visto de la criatura poseída: si sube, acaba de golpear. */
  private lastReady = new Map<number, number>();

  constructor(scene: Scene) {
    this.ringMat = glowMaterial(scene, 'reachRingMat', new Color3(1, 0.95, 0.75), 0.45);
    this.ring = CreateTorus(
      'reachRing',
      { diameter: 2, thickness: 0.025, tessellation: 64 },
      scene,
    );
    this.ring.material = this.ringMat;
    const markMat = glowMaterial(scene, 'reachMarkMat', new Color3(1, 0.25, 0.2), 0.8);
    for (let k = 0; k < MAX_MARKS; k++) {
      const m = CreateTorus(
        `reachMark${k}`,
        { diameter: 0.55, thickness: 0.035, tessellation: 24 },
        scene,
      );
      m.material = markMat;
      this.marks.push(m);
    }
    this.sectorMat = glowMaterial(scene, 'reachSectorMat', new Color3(1, 0.85, 0.4), 0.5);
    this.sector = sectorMesh(scene, MELEE_HALF_ARC);
    this.sector.material = this.sectorMat;
    this.tracerMat = glowMaterial(scene, 'reachTracerMat', new Color3(1, 0.9, 0.5), 0.9);
    this.tracer = CreateBox('reachTracer', { width: 0.06, height: 0.06, depth: 1 }, scene);
    this.tracer.material = this.tracerMat;
    for (const m of [this.ring, this.sector, this.tracer, ...this.marks]) {
      m.isPickable = false;
      m.setEnabled(false);
    }
  }

  /**
   * Cada frame: con una criatura poseída (`creatureId`, y su posición suavizada `at`), anillo, aros y destello; sin
   * ella, nada.
   */
  update(
    state: MatchState,
    rules: ReturnType<typeof rulesOf>,
    creatureId: number | null,
    at: { x: number; y: number; facing: number } | null,
    now: number,
  ): void {
    const c = creatureId === null ? undefined : state.creatures.find((k) => k.id === creatureId);
    if (!c || !at) {
      for (const m of [this.ring, this.sector, this.tracer, ...this.marks]) m.setEnabled(false);
      this.swing = null;
      return;
    }
    const pos = { x: at.x, y: at.y, facing: at.facing };
    const reach = reachOf(state, rules, c);
    // Anillo del alcance alrededor de los pies.
    this.ring.setEnabled(true);
    this.ring.position.set(pos.x, FLOOR_Y, pos.y);
    this.ring.scaling.set(reach.reach, 1, reach.reach);
    // Más vivo cuando hay alguien a tiro.
    this.ringMat.alpha = reach.inReach.length > 0 ? 0.7 : 0.35;
    // Aros rojos bajo los enemigos a tiro.
    this.marks.forEach((m, k) => {
      const e = reach.inReach[k];
      m.setEnabled(!!e);
      if (e) m.position.set(e.x, FLOOR_Y, e.y);
    });
    // ¿Acaba de golpear? (su `attackReadyTick` sube con cada golpe o habilidad).
    const before = this.lastReady.get(c.id);
    if (before !== undefined && c.attackReadyTick > before) this.swing = swingOf(pos, reach, now);
    this.lastReady.set(c.id, c.attackReadyTick);
    this.drawSwing(now);
  }

  private drawSwing(now: number): void {
    const s = this.swing;
    const p = s ? swingPose(s, now) : null;
    if (!s || !p || p.done) {
      this.sector.setEnabled(false);
      this.tracer.setEnabled(false);
      this.swing = null;
      return;
    }
    if (s.ranged) {
      // Trazo que sale de la criatura y llega al objetivo (o al final de su alcance).
      this.sector.setEnabled(false);
      const dx = s.toX - s.x;
      const dz = s.toY - s.y;
      const len = Math.hypot(dx, dz) * p.sweep;
      this.tracer.setEnabled(len > 0.01);
      const ux = dx / (Math.hypot(dx, dz) || 1);
      const uz = dz / (Math.hypot(dx, dz) || 1);
      this.tracer.position.set(s.x + (ux * len) / 2, 0.45, s.y + (uz * len) / 2);
      this.tracer.scaling.set(1, 1, Math.max(0.01, len));
      this.tracer.rotation.y = Math.atan2(dx, dz);
      this.tracerMat.alpha = 0.9 * p.alpha;
      return;
    }
    // Abanico delante, del alcance de la criatura, que se abre y se apaga.
    this.tracer.setEnabled(false);
    this.sector.setEnabled(true);
    this.sector.position.set(s.x, FLOOR_Y + 0.01, s.y);
    const r = s.reach * (0.4 + 0.6 * p.sweep);
    this.sector.scaling.set(r, 1, r);
    this.sector.rotation.y = s.facing;
    this.sectorMat.alpha = 0.55 * p.alpha;
  }
}
