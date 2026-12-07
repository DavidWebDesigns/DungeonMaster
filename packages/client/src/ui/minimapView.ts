/**
 * Dibujo del minimapa en el DOM: un lienzo con la imagen de `minimapPixels`, el recuadro de lo que se ve en
 * pantalla y clic o arrastre para mover la cámara. Sin lógica de juego.
 */
import { minimapTileAt } from './minimap';
import { DOCK_KEYS } from './docks';

/** Lado del minimapa en píxeles de pantalla. */
const SIZE = 176;

export class MinimapView {
  readonly el: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly small: HTMLCanvasElement;
  private readonly smallCtx: CanvasRenderingContext2D;
  private image: ImageData | null = null;
  private dragging = false;
  /** Panel plegable del borde izquierdo que lo lleva (mismo marcado que `Dock` en Hud.tsx). */
  readonly dock: HTMLDivElement;
  private readonly tab: HTMLButtonElement;

  constructor(
    host: HTMLElement,
    private readonly map: { width: number; height: number },
    /** Se llama con el tile del minimapa al que apunta el jugador (clic o arrastre). */
    private readonly onTile: (tile: { x: number; y: number }) => void,
    /** Pulsó la pestaña para plegarlo o desplegarlo. */
    onToggle: () => void = () => {},
  ) {
    this.dock = document.createElement('div');
    this.dock.className = 'dock dock-left dock-minimap';
    this.dock.dataset['dock'] = 'minimap';
    const body = document.createElement('div');
    body.className = 'dock-body';
    this.tab = document.createElement('button');
    this.tab.className = 'dock-tab';
    this.tab.innerHTML = '<span class="dock-icon">◈</span><span class="dock-chev">‹</span>';
    this.tab.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggle();
    });
    this.dock.append(body, this.tab);
    host.appendChild(this.dock);
    this.el = document.createElement('canvas');
    this.el.className = 'minimap';
    this.el.width = SIZE;
    this.el.height = SIZE;
    body.appendChild(this.el);
    this.setCollapsed(false);
    const ctx = this.el.getContext('2d');
    this.small = document.createElement('canvas');
    this.small.width = map.width;
    this.small.height = map.height;
    const sctx = this.small.getContext('2d');
    if (!ctx || !sctx) throw new Error('El navegador no ofrece canvas 2D para el minimapa.');
    this.ctx = ctx;
    this.smallCtx = sctx;
    const point = (e: PointerEvent) => {
      const r = this.el.getBoundingClientRect();
      const t = minimapTileAt(
        ((e.clientX - r.left) / r.width) * SIZE,
        ((e.clientY - r.top) / r.height) * SIZE,
        { w: SIZE, h: SIZE },
        this.map,
      );
      if (t) this.onTile(t);
    };
    this.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dragging = true;
      this.el.setPointerCapture(e.pointerId);
      point(e);
    });
    this.el.addEventListener('pointermove', (e) => {
      if (this.dragging) point(e);
    });
    const stop = () => (this.dragging = false);
    this.el.addEventListener('pointerup', stop);
    this.el.addEventListener('pointercancel', stop);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Pliega (solo se ve la pestaña en el borde) o despliega el minimapa. */
  setCollapsed(collapsed: boolean): void {
    this.dock.classList.toggle('collapsed', collapsed);
    this.tab.title = `${collapsed ? 'Mostrar' : 'Esconder'} el minimapa (${DOCK_KEYS.minimap.toUpperCase()})`;
    const chev = this.tab.querySelector('.dock-chev');
    if (chev) chev.textContent = collapsed ? '›' : '‹';
  }

  /** Nueva imagen del mapa (un píxel por tile). */
  setPixels(px: Uint8ClampedArray): void {
    this.image = new ImageData(new Uint8ClampedArray(px), this.map.width, this.map.height);
    this.smallCtx.putImageData(this.image, 0, 0);
  }

  /**
   * Repinta: el mapa, encima el área visible (puntos del suelo en tiles) y, poseyendo, un punto en la posición de la
   * criatura poseída (en tiles) con el color que toque.
   */
  draw(
    view: ReadonlyArray<{ x: number; z: number }>,
    marker: { x: number; y: number; color: string } | null = null,
  ): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(this.small, 0, 0, SIZE, SIZE);
    const sx = SIZE / this.map.width;
    const sy = SIZE / this.map.height;
    if (marker) {
      ctx.beginPath();
      ctx.arc(marker.x * sx, marker.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = marker.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.stroke();
      return;
    }
    if (view.length < 3) return;
    ctx.beginPath();
    view.forEach((p, i) => {
      const x = Math.max(0, Math.min(SIZE, p.x * sx));
      const y = Math.max(0, Math.min(SIZE, p.z * sy));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 240, 160, 0.95)';
    ctx.stroke();
  }
}
