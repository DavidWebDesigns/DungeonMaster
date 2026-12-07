/**
 * Ambiente de mazmorra gótica: penumbra fría, un farol cálido que sigue a la mano (o a la criatura poseída), el
 * resplandor rojo del Corazón propio y el acabado de imagen (tonos cálidos en las luces y fríos en las sombras,
 * contraste, viñeta, bloom en lo que brilla y un poco de grano). Solo dibujo.
 */
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { postprocessMode, type GraphicsQuality } from '../ui/settings';
import { Scene } from '@babylonjs/core/scene';

/** Fondo: casi negro, con un punto de azul. */
export const VOID_COLOR = new Color4(0.025, 0.022, 0.03, 1);

/** Por debajo de estos fps durante `SLOW_SECONDS`, el acabado se aligera. */
const SLOW_FPS = 28;
const SLOW_SECONDS = 3;

export class Atmosphere {
  private readonly lantern: PointLight;
  private readonly heart: PointLight;
  private pipeline: DefaultRenderingPipeline | null = null;
  /** Segundos seguidos por debajo de `SLOW_FPS` (para aligerar el acabado). */
  private slowFor = 0;
  private lastT = -1;
  /** 0: acabado completo; 1: sin bloom, grano ni antialias múltiple; 2: sin posproceso. */
  private level = 0;
  private readonly scene: Scene;

  private readonly camera: Camera;
  private readonly softwareGpu: boolean;
  /** Con calidad automática: se aligera sola si bajan los fps. */
  private adaptive = true;

  constructor(scene: Scene, camera: Camera, quality: GraphicsQuality = 'auto') {
    this.scene = scene;
    scene.clearColor = VOID_COLOR;
    // Penumbra fría: el cielo de la luz ambiente es gris piedra y el suelo, violeta muy oscuro.
    const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.76;
    ambient.diffuse = new Color3(0.78, 0.8, 0.92);
    ambient.groundColor = new Color3(0.26, 0.22, 0.28);
    ambient.specular = new Color3(0, 0, 0);
    // Luz alta y fría que da volumen a los bloques (como luna entrando por grietas).
    const key = new DirectionalLight('sun', new Vector3(-0.5, -1, -0.3), scene);
    key.intensity = 0.9;
    key.diffuse = new Color3(0.82, 0.84, 1);
    key.specular = new Color3(0.15, 0.15, 0.2);
    // Farol: luz cálida que va con la mano.
    this.lantern = new PointLight('lantern', new Vector3(0, 3, 0), scene);
    this.lantern.diffuse = new Color3(1, 0.72, 0.42);
    this.lantern.specular = new Color3(0.3, 0.2, 0.1);
    this.lantern.range = 8.5;
    this.lantern.intensity = 0;
    // Corazón: latido rojo.
    this.heart = new PointLight('heartGlow', new Vector3(0, 2, 0), scene);
    this.heart.diffuse = new Color3(1, 0.22, 0.16);
    this.heart.specular = new Color3(0, 0, 0);
    this.heart.range = 6;
    this.heart.intensity = 0;

    // Sin tarjeta gráfica (pintado por software, como en las pruebas de navegador), el posproceso cuesta segundos
    // por frame: solo el retoque de color barato que va dentro de los materiales. En modo teléfono, con calidad
    // automática, tampoco: las texturas de coma flotante a pantalla completa del posproceso se comen la poca memoria
    // gráfica y el navegador acaba quitando el contexto (lienzo en blanco a mitad de partida).
    const gpu = (scene.getEngine() as Engine).getGlInfo?.().renderer ?? '';
    this.softwareGpu = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
    this.camera = camera;
    this.setQuality(quality);
  }

  /** Cambia la calidad gráfica (Ajustes): quita o pone el posproceso al momento. */
  setQuality(quality: GraphicsQuality): void {
    const phone =
      this.scene
        .getEngine()
        .getRenderingCanvas()
        ?.ownerDocument?.documentElement.classList.contains('mobile') ?? false;
    const mode = postprocessMode(quality, { phone, softwareGpu: this.softwareGpu });
    this.adaptive = mode === 'adaptive';
    this.slowFor = 0;
    if (mode === 'none') {
      this.pipeline?.dispose();
      this.pipeline = null;
      this.cheapGrade();
      this.level = 2;
      return;
    }
    if (this.pipeline) {
      // Ya estaba: vuelve al acabado completo (por si se había aligerado).
      this.pipeline.samples = 4;
      this.pipeline.bloomEnabled = true;
      this.pipeline.grainEnabled = true;
      this.level = 0;
      return;
    }
    this.buildPipeline();
  }

  private buildPipeline(): void {
    const scene = this.scene;
    try {
      const p = new DefaultRenderingPipeline('gothic', true, scene, [this.camera]);
      p.samples = 4;
      p.fxaaEnabled = true;
      p.bloomEnabled = true;
      p.bloomThreshold = 0.82;
      p.bloomWeight = 0.45;
      p.bloomKernel = 48;
      p.bloomScale = 0.5;
      p.grainEnabled = true;
      p.grain.intensity = 5;
      p.grain.animated = true;
      p.imageProcessingEnabled = true;
      const ip = p.imageProcessing;
      ip.toneMappingEnabled = true;
      ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
      ip.exposure = 1.55;
      ip.contrast = 1.35;
      ip.vignetteEnabled = true;
      ip.vignetteWeight = 1.4;
      ip.vignetteStretch = 0.25;
      ip.vignetteColor = new Color4(0, 0, 0, 0);
      ip.vignetteCameraFov = 0.9;
      const curves = new ColorCurves();
      // Algo menos de color, luces doradas y sombras azuladas.
      curves.globalSaturation = -18;
      curves.highlightsHue = 38;
      curves.highlightsDensity = 22;
      curves.highlightsSaturation = 30;
      curves.shadowsHue = 225;
      curves.shadowsDensity = 30;
      curves.shadowsSaturation = 25;
      ip.colorCurvesEnabled = true;
      ip.colorCurves = curves;
      this.pipeline = p;
      this.level = 0;
    } catch {
      // Sin posproceso (p. ej. un navegador sin texturas de coma flotante): solo el retoque barato.
      this.cheapGrade();
      this.level = 2;
    }
  }

  /** Retoque de color dentro de los materiales (sin posproceso): tono, contraste y viñeta. */
  private cheapGrade(): void {
    const ip = this.scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.55;
    ip.contrast = 1.35;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 1.3;
    ip.vignetteColor = new Color4(0, 0, 0, 0);
  }

  /**
   * Si el equipo no llega (más de `SLOW_SECONDS` seguidos por debajo de `SLOW_FPS`), primero se quitan bloom, grano y
   * antialias múltiple y, si aún no llega, todo el posproceso.
   */
  private adapt(t: number): void {
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(1, t - this.lastT));
    this.lastT = t;
    if (!this.adaptive || this.level >= 2 || !this.pipeline) return;
    const fps = this.scene.getEngine().getFps();
    this.slowFor = fps < SLOW_FPS ? this.slowFor + dt : 0;
    if (this.slowFor < SLOW_SECONDS) return;
    this.slowFor = 0;
    if (this.level === 0) {
      this.pipeline.samples = 1;
      this.pipeline.bloomEnabled = false;
      this.pipeline.grainEnabled = false;
      this.level = 1;
    } else {
      this.pipeline.dispose();
      this.pipeline = null;
      this.cheapGrade();
      this.level = 2;
    }
  }

  /**
   * Cada frame: farol sobre la mano (o a la altura de los ojos de la criatura poseída), latido del Corazón y la
   * niebla de la primera persona.
   */
  update(
    scene: Scene,
    t: number,
    lantern: { x: number; y: number; height: number } | null,
    heart: { x: number; y: number } | null,
    firstPerson: boolean,
  ): void {
    this.adapt(t);
    const flicker = 1 + 0.06 * Math.sin(t * 9.3) + 0.04 * Math.sin(t * 17.1);
    if (lantern) {
      this.lantern.position.set(lantern.x, lantern.height, lantern.y);
      this.lantern.intensity = (firstPerson ? 1.35 : 1.2) * flicker;
      this.lantern.range = firstPerson ? 10 : 8.5;
    } else this.lantern.intensity = 0;
    if (heart) {
      this.heart.position.set(heart.x, 1.8, heart.y);
      // Latido: dos golpes rápidos y una pausa.
      const beat = (t * 1.1) % 1;
      const pulse =
        Math.exp(-((beat - 0.1) ** 2) / 0.004) + 0.6 * Math.exp(-((beat - 0.3) ** 2) / 0.004);
      this.heart.intensity = 0.7 + 0.6 * pulse;
    } else this.heart.intensity = 0;
    // En primera persona, la oscuridad se come lo lejano.
    if (firstPerson) {
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = 0.07;
      scene.fogColor = new Color3(VOID_COLOR.r, VOID_COLOR.g, VOID_COLOR.b);
    } else scene.fogMode = Scene.FOGMODE_NONE;
    if (this.pipeline) this.pipeline.imageProcessing.vignetteWeight = firstPerson ? 2.4 : 1.4;
  }
}
