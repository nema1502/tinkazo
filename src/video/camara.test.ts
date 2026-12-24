import { Group, Mesh, PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FiguraDelJuego } from "../games/para-el-video";
import { ponerLaCamara, type CamaraDelCuarto } from "./camara";

const siempre = { mirar: PerspectiveCamera.prototype.lookAt };
let figuras: FiguraDelJuego[] = [], camara: CamaraDelCuarto;
beforeAll(() => {
  vi.stubGlobal("innerWidth", 720);
  vi.stubGlobal("innerHeight", 1280);
  camara = ponerLaCamara(() => figuras);
});
afterAll(() => {
  PerspectiveCamera.prototype.lookAt = siempre.mirar;
  // La de siempre es de la clase de arriba.
  Reflect.deleteProperty(Scene.prototype, "onBeforeRender");
  vi.unstubAllGlobals();
});
/** Un cuadro del juego: pone su cámara de siempre, y la del video la cambia. */
const cuadro = (escena: Scene): PerspectiveCamera => {
  const c = new PerspectiveCamera(36, 720 / 1280, 0.1, 500);
  c.position.set(0, 30, 40);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  escena.onBeforeRender(null as unknown as WebGLRenderer, escena, c, null as never, null as never, null as never);
  return c;
};

describe("la cámara del video adentro de un juego", () => {
  it("lo que marca a alguien o taparía la pantalla no se dibuja, esté donde esté en la escena", () => {
    const escena = new Scene(), grupo = new Group(), marca = new Mesh(), suelta = new Mesh(), resto = new Mesh();
    marca.userData["fueraDelVideo"] = suelta.userData["fueraDelVideo"] = true;
    grupo.add(new Group().add(marca), resto);
    escena.add(grupo, suelta);
    camara.mirar(null, true);
    cuadro(escena);
    expect([marca.visible, suelta.visible, resto.visible, escena.visible]).toEqual([false, false, true, true]);
  });

  it("si la escena hace algo suyo antes de dibujar, la toma se aplica igual, y lo suyo corre con la cámara del video ya puesta", () => {
    // Como el cielo del sapo, que sigue a la cámara.
    const escena = new Scene(), vio: number[] = [];
    escena.onBeforeRender = (_r, _e, c) => void vio.push(c.position.x);
    camara.mirar(null, true);
    const show = cuadro(new Scene()).position.x;
    camara.mirar({ gira: 60, sube: 20, cuadro: 0.5, lente: 40 }, true);
    const c = cuadro(escena);
    expect(c.position.x).toBeGreaterThan(show + 5);
    expect(vio).toEqual([c.position.x]);
    // La de otra escena no la corre.
    cuadro(new Scene());
    expect(vio).toHaveLength(1);
  });

  it("mirando de abajo no se mete debajo del piso", () => {
    const escena = new Scene();
    camara.mirar({ gira: 0, sube: -16, cuadro: 0.56, lente: 58 }, true);
    const c = cuadro(escena);
    expect(c.position.y).toBeGreaterThan(0);
    // Al ras: se sigue mirando de abajo.
    expect(c.position.y).toBeLessThan(0.1 * Math.hypot(c.position.x, c.position.z));
  });

  it("con tres muy separados mira a los que siguen juntos, y el que se fue no la trae de vuelta", () => {
    const escena = new Scene(), en = (persona: number, x: number, alto = 60): FiguraDelJuego => ({ persona, x, y: 640 - alto, alto }), toma = { grupo: "piso", gira: 0, sube: 20, cuadro: 2, lente: 40, entran: 4.4 } as const;
    const mira = (c: PerspectiveCamera): number => c.position.x;
    figuras = [en(1, 100), en(2, 150), en(3, 260)];
    camara.mirar(toma, true);
    const juntos = mira(cuadro(escena));
    figuras = [en(1, 100), en(2, 150)];
    camara.mirar(toma, true);
    expect(juntos).toBeCloseTo(mira(cuadro(escena)), 6);
    // El que ya quedó afuera se acerca: en el mismo plano no vuelve a entrar.
    figuras = [en(1, 100), en(2, 150), en(3, 260)];
    camara.mirar(toma, true);
    cuadro(escena);
    figuras = [en(1, 100), en(2, 150), en(3, 165)];
    camara.mirar(toma, false);
    expect(mira(cuadro(escena))).toBeCloseTo(juntos, 6);
    // Y a uno que se está apagando tampoco lo sigue.
    figuras = [en(1, 100), en(2, 150), en(3, 165, 4)];
    camara.mirar(toma, true);
    expect(mira(cuadro(escena))).toBeCloseTo(juntos, 6);
  });
});
