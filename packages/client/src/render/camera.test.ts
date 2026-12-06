import { describe, expect, it } from 'vitest';
import {
  FOLLOW_ZOOM,
  ISO,
  followCamera,
  cameraBasis,
  centerOn,
  centerOnAboveHud,
  defaultCamera,
  orthoBounds,
  panCamera,
  pickTile,
  pickTiles,
  pointAtHeight,
  rayAt,
  rotateCamera,
  worldToScreen,
  zoomCamera,
  type CameraState,
} from './cameraMath';
import {
  CAMERA_CONTROLS,
  applyRotateKey,
  applyPinch,
  applyWheel,
  panByPixels,
  panDirection,
  updateCamera,
} from './cameraController';

const map = { width: 64, height: 64 };
const noWalls = () => 0.1;
const cam = (over: Partial<CameraState> = {}): CameraState => ({
  ...defaultCamera({ x: 30, y: 30 }),
  ...over,
});

describe('ejes de la cámara', () => {
  it.each([0, 1, 2, 3])('con rotación %i los ejes son unitarios y perpendiculares', (r) => {
    const { forward, right, up } = cameraBasis(r);
    const dot = (a: readonly number[], b: readonly number[]) =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(dot(forward, forward)).toBeCloseTo(1);
    expect(dot(right, right)).toBeCloseTo(1);
    expect(dot(up, up)).toBeCloseTo(1);
    expect(dot(forward, right)).toBeCloseTo(0);
    expect(dot(forward, up)).toBeCloseTo(0);
    expect(dot(right, up)).toBeCloseTo(0);
    expect(forward[1]).toBeLessThan(0); // mira hacia el suelo
    expect(up[1]).toBeGreaterThan(0); // "arriba" en pantalla sube
  });
});

describe('seleccionar el tile bajo el ratón', () => {
  it.each([0, 1, 2, 3])('el centro de la pantalla es el tile de mira (rotación %i)', (r) => {
    const c = cam({ rotation: r });
    expect(pickTile(c, 0, 0, noWalls, map)).toEqual({ x: 30, y: 30 });
  });

  it.each([0, 1, 2, 3])(
    'ida y vuelta: el centro de cualquier tile se proyecta y se recupera (rotación %i)',
    (r) => {
      const c = cam({ rotation: r, zoom: 10 });
      for (const t of [
        { x: 27, y: 28 },
        { x: 33, y: 31 },
        { x: 30, y: 25 },
        { x: 24, y: 33 },
      ]) {
        const s = worldToScreen(c, t.x + 0.5, 0, t.y + 0.5);
        expect(Math.abs(s.nx) <= 1 && Math.abs(s.ny) <= 1, `${t.x},${t.y} fuera de pantalla`).toBe(
          true,
        );
        expect(pickTile(c, s.nx, s.ny, noWalls, map)).toEqual(t);
      }
    },
  );

  it('un muro tapa el suelo de detrás: al apuntar a su cara superior se elige el muro', () => {
    const c = cam({ zoom: 10 });
    const wall = { x: 30, y: 30 };
    const s = worldToScreen(c, wall.x + 0.5, ISO.wallHeight, wall.y + 0.5);
    const isWall = (t: { x: number; y: number }) =>
      t.x === wall.x && t.y === wall.y ? ISO.wallHeight : 0.1;
    expect(pickTile(c, s.nx, s.ny, isWall, map)).toEqual(wall);
    // Sin ese muro, el mismo punto de pantalla cae en otro tile del suelo.
    expect(pickTile(c, s.nx, s.ny, noWalls, map)).not.toEqual(wall);
  });

  it('apuntar a la cara lateral de un muro elige ese muro, no el suelo escondido detrás', () => {
    const c = cam({ zoom: 10 });
    const wall = { x: 30, y: 30 };
    const heights = (t: { x: number; y: number }) =>
      t.x === wall.x && t.y === wall.y ? ISO.wallHeight : 0.1;
    // La cara que ve la cámara (giro 0: hacia +x y +z), a media altura y casi arriba.
    for (const y of [0.3, 0.7, 1.2])
      for (const [px, pz] of [
        [wall.x + 1, wall.y + 0.5],
        [wall.x + 0.5, wall.y + 1],
      ] as const) {
        const s = worldToScreen(c, px, y, pz);
        expect(pickTile(c, s.nx, s.ny, heights, map), `${px},${pz} a ${y}`).toEqual(wall);
      }
  });

  it('dice qué suelo cruzó el rayo antes de tocar el muro (el callejón de delante)', () => {
    const c = cam({ zoom: 10 });
    // Callejón en z = 31 entre dos filas de muros: z = 30 detrás y z = 32 delante, bajada (como los muros delanteros).
    const heights = (t: { x: number; y: number }) =>
      t.y === 30 ? ISO.wallHeight : t.y === 32 ? 0.35 : t.y === 31 ? 0.1 : 0.1;
    // Apuntando a lo alto de la cara del muro de detrás.
    const s = worldToScreen(c, 30.5, 1.2, 31);
    const hit = pickTiles(c, s.nx, s.ny, heights, map)!;
    expect(hit.tile).toEqual({ x: 30, y: 30 });
    expect(hit.floorBefore?.y).toBe(31);
    // Apuntando a la tapa del muro, no hay suelo de delante que valga: se apuntó al muro de verdad. Sí está el suelo
    // que el muro esconde detrás (más lejos de la cámara, z < 30).
    const top = worldToScreen(c, 30.5, ISO.wallHeight, 30.5);
    const onTop = pickTiles(c, top.nx, top.ny, heights, map)!;
    expect(onTop.tile).toEqual({ x: 30, y: 30 });
    expect(onTop.floorBefore).toBeNull();
    expect(onTop.floorBehind!.y).toBeLessThan(30);
    // Y apuntando al suelo del callejón, el callejón.
    const f = worldToScreen(c, 30.5, 0.1, 31.5);
    expect(pickTile(c, f.nx, f.ny, heights, map)).toEqual({ x: 30, y: 31 });
  });

  it('fuera del mapa no hay tile', () => {
    const c = cam({ targetX: 0.5, targetZ: 0.5, zoom: 6 });
    expect(pickTile(c, -0.95, 0, noWalls, map)).toBeNull();
  });

  it('los rayos son paralelos (cámara ortográfica)', () => {
    const c = cam();
    expect(rayAt(c, -0.5, 0.3).direction).toEqual(rayAt(c, 0.7, -0.2).direction);
  });

  it('la pantalla ancha ve más ancho que alto', () => {
    const b = orthoBounds(cam({ aspect: 2, zoom: 10 }));
    expect(b.right - b.left).toBeCloseTo(40);
    expect(b.top - b.bottom).toBeCloseTo(20);
  });
});

describe('rotación', () => {
  it('da la vuelta en 4 pasos y vuelve atrás', () => {
    let c = cam();
    for (let i = 0; i < 4; i++) c = rotateCamera(c, 1);
    expect(c.rotation).toBe(0);
    expect(rotateCamera(cam(), -1).rotation).toBe(3);
  });

  it('girar no mueve el punto de mira', () => {
    const c = rotateCamera(cam(), 1);
    expect(pickTile(c, 0, 0, noWalls, map)).toEqual({ x: 30, y: 30 });
  });

  it('Z y X giran en sentidos opuestos y otras teclas no hacen nada', () => {
    expect(applyRotateKey(cam(), 'x').rotation).toBe(1);
    expect(applyRotateKey(cam(), 'z').rotation).toBe(3);
    expect(applyRotateKey(cam(), 'q')).toEqual(cam());
  });
});

describe('zoom', () => {
  it('respeta los límites', () => {
    expect(zoomCamera(cam(), 0.0001).zoom).toBe(ISO.minZoom);
    expect(zoomCamera(cam(), 1000).zoom).toBe(ISO.maxZoom);
  });

  it('la rueda hacia arriba acerca y hacia abajo aleja', () => {
    expect(applyWheel(cam(), -100).zoom).toBeLessThan(cam().zoom);
    expect(applyWheel(cam(), 100).zoom).toBeGreaterThan(cam().zoom);
    expect(applyWheel(cam(), 0)).toEqual(cam());
  });

  it('acercar mantiene el tile del centro', () => {
    expect(pickTile(zoomCamera(cam(), 0.5), 0, 0, noWalls, map)).toEqual({ x: 30, y: 30 });
  });
});

describe('desplazamiento', () => {
  it.each([0, 1, 2, 3])(
    '"hacia arriba" en pantalla acerca el punto de mira a lo que se ve arriba (rotación %i)',
    (r) => {
      const c = cam({ rotation: r });
      const moved = panCamera(c, 0, 5, map);
      const before = worldToScreen(c, moved.targetX, 0, moved.targetZ);
      expect(before.ny).toBeGreaterThan(0);
      expect(Math.abs(before.nx)).toBeLessThan(1e-9);
    },
  );

  it('"derecha" mueve hacia la derecha de la pantalla', () => {
    const c = cam({ rotation: 1 });
    const moved = panCamera(c, 4, 0, map);
    const s = worldToScreen(c, moved.targetX, 0, moved.targetZ);
    expect(s.nx).toBeGreaterThan(0);
    expect(Math.abs(s.ny)).toBeLessThan(1e-9);
  });

  it('no sale del mapa', () => {
    const c = panCamera(cam(), -1000, -1000, map);
    expect(c.targetX).toBeGreaterThanOrEqual(0);
    expect(c.targetZ).toBeGreaterThanOrEqual(0);
    const d = panCamera(cam(), 1000, 1000, map);
    expect(d.targetX).toBeLessThanOrEqual(64);
    expect(d.targetZ).toBeLessThanOrEqual(64);
  });

  it('centerOn pone la mira en un tile', () => {
    expect(pickTile(centerOn(cam(), { x: 10, y: 12 }), 0, 0, noWalls, map)).toEqual({
      x: 10,
      y: 12,
    });
  });
});

describe('controles', () => {
  const idle = { up: false, down: false, left: false, right: false, mouse: null };

  it('sin entrada no hay movimiento', () => {
    expect(panDirection(idle)).toEqual({ x: 0, y: 0 });
    const c = cam();
    expect(updateCamera(c, idle, 0.016, map)).toBe(c);
  });

  it('el borde de la pantalla desplaza la cámara hacia ese lado', () => {
    expect(panDirection({ ...idle, mouse: { x: 0.001, y: 0.5 } })).toEqual({ x: -1, y: 0 });
    expect(panDirection({ ...idle, mouse: { x: 0.999, y: 0.5 } })).toEqual({ x: 1, y: 0 });
    expect(panDirection({ ...idle, mouse: { x: 0.5, y: 0.001 } })).toEqual({ x: 0, y: 1 });
    expect(panDirection({ ...idle, mouse: { x: 0.5, y: 0.999 } })).toEqual({ x: 0, y: -1 });
    expect(panDirection({ ...idle, mouse: { x: 0.5, y: 0.5 } })).toEqual({ x: 0, y: 0 });
  });

  it('en diagonal no es más rápido, y teclas opuestas se anulan', () => {
    const d = panDirection({ ...idle, up: true, right: true });
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(panDirection({ ...idle, left: true, right: true })).toEqual({ x: 0, y: 0 });
  });

  it('el ratón fuera de la ventana no cuenta', () => {
    expect(panDirection({ ...idle, mouse: { x: -0.1, y: 0.5 } })).toEqual({ x: 0, y: 0 });
  });

  it('la velocidad es proporcional al zoom: se recorre la misma fracción de pantalla', () => {
    const near = updateCamera(cam({ zoom: 6 }), { ...idle, up: true }, 0.5, map);
    const far = updateCamera(cam({ zoom: 24 }), { ...idle, up: true }, 0.5, map);
    const dist = (c: CameraState) => Math.hypot(c.targetX - 30.5, c.targetZ - 30.5);
    expect(dist(far) / dist(near)).toBeCloseTo(4);
    expect(dist(near)).toBeCloseTo(6 * 2 * CAMERA_CONTROLS.panScreensPerSecond * 0.5);
  });
});

describe('centrar por encima de la botonera', () => {
  it('deja el tile en la parte alta de la pantalla, con cualquier giro y zoom', () => {
    for (const rotation of [0, 1, 2, 3])
      for (const zoom of [5, ISO.defaultZoom, 20]) {
        const c = centerOnAboveHud(cam({ rotation, zoom }), { x: 10, y: 12 });
        const s = worldToScreen(c, 10.5, 0, 12.5);
        expect(s.nx).toBeCloseTo(0, 6); // sigue centrado en horizontal
        expect(s.ny).toBeCloseTo(ISO.hudShift, 6); // y subido el 30 % de la semialtura
      }
  });
});

describe('seguir a la criatura seleccionada', () => {
  it('el centro y el zoom se acercan poco a poco a los de destino y acaban en ellos', () => {
    let cam: CameraState = {
      ...defaultCamera({ x: 0, y: 0 }),
      targetX: 10,
      targetZ: 10,
      zoom: ISO.defaultZoom,
    };
    const one = followCamera(cam, 20, 30, FOLLOW_ZOOM, 0.1);
    expect(one.targetX).toBeGreaterThan(10);
    expect(one.targetX).toBeLessThan(20);
    expect(one.zoom).toBeLessThan(ISO.defaultZoom);
    expect(one.zoom).toBeGreaterThan(FOLLOW_ZOOM);
    for (let i = 0; i < 100; i++) cam = followCamera(cam, 20, 30, FOLLOW_ZOOM, 0.1);
    expect(cam.targetX).toBeCloseTo(20, 3);
    expect(cam.targetZ).toBeCloseTo(30, 3);
    expect(cam.zoom).toBeCloseTo(FOLLOW_ZOOM, 3);
    // Sin tiempo no se mueve; un zoom fuera de los límites se recorta.
    expect(followCamera(cam, 0, 0, FOLLOW_ZOOM, 0)).toEqual(cam);
    expect(followCamera(cam, 20, 30, 0.01, 100).zoom).toBeCloseTo(ISO.minZoom, 5);
  });
});

describe('cámara táctil', () => {
  it.each([0, 1, 2, 3])('con rotación %i el suelo sigue a los dos dedos', (rotation) => {
    const c = cam({ rotation, zoom: 8, aspect: 2 });
    const H = 400;
    const W = H * c.aspect;
    const before = worldToScreen(c, 30, 0, 30);
    const moved = panByPixels(c, 60, -40, H, map);
    const after = worldToScreen(moved, 30, 0, 30);
    // En píxeles: el punto se movió lo mismo que los dedos (y de pantalla hacia abajo).
    expect(((after.nx - before.nx) * W) / 2).toBeCloseTo(60, 3);
    expect((-(after.ny - before.ny) * H) / 2).toBeCloseTo(-40, 3);
  });

  it('separar los dedos acerca y juntarlos aleja', () => {
    const c = cam({ zoom: 8 });
    expect(applyPinch(c, 2).zoom).toBeLessThan(8);
    expect(applyPinch(c, 0.5).zoom).toBeGreaterThan(8);
    expect(applyPinch(c, 1)).toBe(c);
  });
});

describe('la mano a su altura', () => {
  it('el punto del rayo a cualquier altura se ve justo bajo el puntero, gire como gire la cámara', () => {
    for (const rotation of [0, 1, 2, 3]) {
      const cam: CameraState = { ...defaultCamera({ x: 20, y: 30 }), rotation };
      for (const [nx, ny] of [
        [0, 0],
        [0.4, -0.3],
        [-0.8, 0.7],
      ] as const)
        for (const h of [0, 1.5, 3.3]) {
          const p = pointAtHeight(cam, nx, ny, h);
          expect(p).not.toBeNull();
          const s = worldToScreen(cam, p!.x, h, p!.z);
          expect(s.nx).toBeCloseTo(nx, 6);
          expect(s.ny).toBeCloseTo(ny, 6);
        }
    }
  });
});
