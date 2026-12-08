/**
 * Retrato del panel de criatura: un lienzo pequeño con su propio motor y escena, donde la criatura (o el Imp)
 * seleccionada se ve de frente, de cintura para arriba, respirando y mirando de un lado a otro.
 */
import { createEngine } from './createEngine';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { lookOf } from './creatureStyle';
import { playerColor } from './palette';
import {
  applyExtraPose,
  applyLimbPose,
  buildModelMesh,
  disposeModel,
  type ModelRig,
} from './modelMesh';
import { extraPose } from '../feel/extraPose';
import { CREATURE_GLB_OF_TYPE, CREATURE_MODEL_HEIGHT, CreatureModels } from './creatureModels';
import { creatureParts, impParts, rigOf } from './models';
import { limbPose } from '../feel/anim';
import { idlePose, portraitFraming } from './portrait';
import { IMP_HEIGHT, IMP_RADIUS } from './scale';

export class PortraitView {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private model: Mesh | null = null;
  private rig: ModelRig | null = null;
  private key = '';
  private seed = 0;
  private framing = { targetY: 0, distance: 2 };
  private readonly models: CreatureModels;
  /** La última unidad mostrada, para rehacerla cuando llega su modelo. */
  private shown: [kind: 'creature' | 'imp', type: string, owner: number, id: number] | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.engine = createEngine(canvas);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(0.07, 0.05, 0.04, 1);
    const sky = new HemisphericLight('portraitSky', new Vector3(0, 1, 0.4), this.scene);
    sky.intensity = 0.75;
    sky.groundColor = new Color3(0.25, 0.2, 0.3);
    const key = new DirectionalLight('portraitKey', new Vector3(-0.5, -0.6, -1), this.scene);
    key.intensity = 0.8;
    this.camera = new FreeCamera('portraitCam', new Vector3(0, 0, 2), this.scene);
    this.camera.fov = 0.7;
    this.camera.minZ = 0.01;
    // Al llegar un modelo .glb, el retrato se rehace con él en el acto (aunque el HUD no se redibuje, en pausa).
    this.models = new CreatureModels(this.scene, () => {
      this.key = '';
      if (this.shown) this.show(...this.shown);
    });
    this.engine.runRenderLoop(() => this.frame());
  }

  /** Muestra a esta unidad (si ya era ella, no reconstruye nada). */
  show(kind: 'creature' | 'imp', type: string, owner: number, id: number): void {
    this.shown = [kind, type, owner, id];
    const key = `${kind}:${type}:${owner}`;
    this.seed = id;
    if (key === this.key) return;
    this.key = key;
    if (this.model) disposeModel(this.model);
    this.rig?.skeleton.dispose();
    const look = kind === 'imp' ? null : lookOf(type);
    const modelId = kind === 'imp' ? 'creature_imp' : CREATURE_GLB_OF_TYPE[type];
    const shape = look ?? { color: playerColor(owner), radius: IMP_RADIUS, height: IMP_HEIGHT };
    const glb = modelId
      ? this.models.core(
          modelId,
          'portraitCore',
          shape.height * (CREATURE_MODEL_HEIGHT[modelId] ?? 1),
          shape.height / 2,
          playerColor(owner),
        )
      : null;
    if (glb) {
      const built = buildModelMesh(this.scene, 'portraitModel', glb.mesh, [1, 1, 1], [], owner, {
        rig: glb.rig,
        look: shape,
        prebuilt: { texture: glb.texture },
      });
      this.frameModel(built.body, built.rig);
      return;
    }
    const core = look
      ? CreateCapsule('portraitCore', { height: look.height, radius: look.radius }, this.scene)
      : CreateCapsule('portraitCore', { height: IMP_HEIGHT, radius: IMP_RADIUS }, this.scene);
    const color = look ? look.color : playerColor(owner);
    const parts = kind === 'imp' ? impParts() : creatureParts(type);
    const { body, rig } = buildModelMesh(this.scene, 'portraitModel', core, color, parts, owner, {
      rig: rigOf(shape, kind === 'imp' ? undefined : type),
      look: shape,
    });
    this.frameModel(body, rig);
  }

  private frameModel(body: Mesh, rig: ModelRig | null): void {
    this.model = body;
    this.rig = rig;
    body.refreshBoundingInfo();
    const box = body.getBoundingInfo().boundingBox;
    this.framing = portraitFraming(box.minimum.y, box.maximum.y, this.camera.fov);
  }

  private frame(): void {
    const m = this.model;
    if (m) {
      const t = performance.now() / 1000;
      const pose = idlePose(t, this.seed);
      if (this.rig) {
        applyLimbPose(this.rig, limbPose(t, this.seed, 'idle'));
        // Alas, aureola o arma con su vaivén propio (sin flotar: el retrato ya encuadra el cuerpo).
        const extra = this.shown ? extraPose(this.shown[1], t, this.seed, 'idle', false) : null;
        if (extra) applyExtraPose(this.rig, extra, lookOf(this.shown![1]).height);
      }
      m.rotation.y = pose.yaw;
      m.rotation.z = pose.tilt;
      m.scaling.set(1, pose.breathe, 1);
      m.position.y = pose.bob;
      const { targetY, distance } = this.framing;
      // La cara mira hacia +z: la cámara se pone delante.
      this.camera.position.set(0, targetY + distance * 0.08, distance);
      this.camera.setTarget(new Vector3(0, targetY, 0));
    }
    this.scene.render();
  }

  dispose(): void {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }
}
