// @vitest-environment node
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { altoDePersona, sitioDe } from "../../pixi/trompo-historia";
import { buscarAltura, carasALaVista, type DeAtras } from "./mirada";
import { crearPancarta } from "./pancarta";
import { podiosDe, tomaDe } from "./pasos";
import { tribunaDe } from "./tribuna";

const PANTALLAS = { compu: { W: 1366, H: 768, libre: { x: 0, y: 10, w: 1366, h: 430 } }, celular: { W: 390, H: 844, libre: { x: 0, y: 8, w: 390, h: 440 } } } as const;
const COSA = { alto: 102, ancho: 79 }, SIEMPRE = 0.16, VUELTA = 0.22;
/** La gente del Trompo en sus gradas, vista desde la tarima, como la da la vista (`TARIMA_Z` y `ALTO_EN_LA_FIESTA`). */
const delTrompo = (n: number, parada: boolean): DeAtras[] => {
  const u = 0.62 / 56, tam = altoDePersona(n) / 0.62;
  return Array.from({ length: n - 1 }, (_, i) => { const l = sitioDe(i, n, parada); return { x: l.x / u, y: l.y / u, z: (l.z - 0.5) / u, tam }; });
};

/** La altura que encuentra, y en cuántas veces. */
const buscar = (...lo: Parameters<typeof buscarAltura>): { altura: number; veces: number } => {
  const busca = buscarAltura(...lo);
  for (let veces = 1; ; veces++) {
    const altura = busca();
    if (altura !== null) return { altura, veces };
  }
};
const mejorAltura = (...lo: Parameters<typeof buscarAltura>): number => buscar(...lo).altura;

describe("desde dónde se mira la fiesta de un juego con su gente", () => {
  it("la altura que elige nunca muestra menos caras que la de siempre, contando las que deja atrás el premio", () => {
    for (const en of Object.values(PANTALLAS)) for (const n of [2, 5, 12, 18, 24, 40, 60]) {
      const gente = delTrompo(n, en.W < en.H), vale = (elevacion: number): number => ((c) => c.ven - c.tapaElPremio / 2)(carasALaVista(gente, en, COSA, { elevacion, vuelta: VUELTA }, true));
      expect(vale(mejorAltura(SIEMPRE, gente, en, COSA, VUELTA, true)), `${n} en ${en.W}`).toBeGreaterThanOrEqual(vale(SIEMPRE));
    }
  });
  it("en un celular con dieciocho y con veinticuatro se ven por lo menos la mitad más de caras", () => {
    for (const n of [18, 24]) {
      const en = PANTALLAS.celular, gente = delTrompo(n, true), caras = (elevacion: number): number => carasALaVista(gente, en, COSA, { elevacion, vuelta: VUELTA }, true).ven;
      expect(caras(mejorAltura(SIEMPRE, gente, en, COSA, VUELTA, true)), `${n}`).toBeGreaterThanOrEqual(1.5 * caras(SIEMPRE));
    }
  });
  it("con la imagen corrida como la dibuja la fiesta, nadie que entraba queda afuera de la pantalla", () => {
    // Dónde cae la cara de cada quien en la pantalla, con la cámara de verdad (`setViewOffset` en `escena.ts`).
    const entran = (gente: readonly DeAtras[], en: (typeof PANTALLAS)[keyof typeof PANTALLAS], elevacion: number): number => Math.min(...[1.5, 4, 7].map((tau) => {
      const { fov, pos, mira, corre } = tomaDe(tau, en, COSA, { elevacion, vuelta: VUELTA }), cam = new PerspectiveCamera((fov * 180) / Math.PI, en.W / en.H, 1, 1e6);
      cam.position.set(pos.x, pos.y, pos.z);
      cam.lookAt(mira.x, mira.y, mira.z);
      cam.setViewOffset(en.W, en.H, -corre[0], -corre[1], en.W, en.H);
      cam.updateMatrixWorld();
      return gente.filter((p) => {
        const v = new Vector3(p.x, p.y + 42.5 * p.tam, p.z).project(cam);
        return Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      }).length;
    }));
    for (const en of Object.values(PANTALLAS)) for (const n of [12, 18, 24, 30, 40, 60, 90]) {
      const gente = delTrompo(n, en.W < en.H);
      expect(entran(gente, en, mejorAltura(SIEMPRE, gente, en, COSA, VUELTA, true)), `${n} en ${en.W}`).toBeGreaterThanOrEqual(entran(gente, en, SIEMPRE));
    }
  });
  it("en una compu con dieciocho, el premio no deja a nadie atrás", () => {
    const en = PANTALLAS.compu, gente = delTrompo(18, false);
    expect(carasALaVista(gente, en, COSA, { elevacion: SIEMPRE, vuelta: VUELTA }, true).tapaElPremio).toBeGreaterThan(0);
    expect(carasALaVista(gente, en, COSA, { elevacion: mejorAltura(SIEMPRE, gente, en, COSA, VUELTA, true), vuelta: VUELTA }, true).tapaElPremio).toBe(0);
  });
  it("sin nadie atrás, o con tanta gente que no se prueba, la de siempre", () => {
    expect(mejorAltura(SIEMPRE, [], PANTALLAS.compu, COSA, VUELTA, true)).toBe(SIEMPRE);
    expect(mejorAltura(SIEMPRE, delTrompo(200, false), PANTALLAS.compu, COSA, VUELTA, true)).toBe(SIEMPRE);
  });
  it("mira una sola altura a una sola hora por vez, para que ningún cuadro cargue con todas, y sin nadie no prueba ninguna", () => {
    const en = PANTALLAS.celular;
    expect(buscar(SIEMPRE, delTrompo(24, true), en, COSA, VUELTA, true).veces).toBe(12);
    expect(buscar(SIEMPRE, [], en, COSA, VUELTA, true).veces).toBe(1);
    const busca = buscarAltura(SIEMPRE, delTrompo(24, true), en, COSA, VUELTA, true);
    expect(Array.from({ length: 11 }, busca).every((h) => h === null)).toBe(true);
    expect(busca()).not.toBeNull();
  });
  it("con la pancarta de una marca, no elige una altura que deje a alguien detrás de la tela", () => {
    let habia = 0, sinMirarla = 0;
    for (const en of Object.values(PANTALLAS)) for (const n of [5, 12, 18, 24, 40, 60]) {
      const gente = delTrompo(n, en.W < en.H), aspecto = en.libre.w / en.libre.h, podio = podiosDe(1), p = crearPancarta({ lienzo: { width: 1024, height: 353 } as HTMLCanvasElement, placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, marco: [0.5, 0.02], p: 3, estorbos: () => [] });
      const cosa = p.acomodar(en, { base: 102, techo: 89, podio, elevacion: SIEMPRE, vuelta: 0.07, gente }, (base, pancarta) => tribunaDe(0, { base, minimo: 79, ventana: en.H / (en.libre.h * 0.97), aspecto, tope: Infinity, elevacion: SIEMPRE, podio, conPremio: true, pancarta })), tela = p.enPantalla(cosa.alto);
      p.dispose();
      if (!tela) continue;
      habia++;
      const detras = (elevacion: number): number => Math.max(...[1.5, 4, 7].map((tau) => {
        const { fov, pos, mira, corre } = tomaDe(tau, en, cosa, { elevacion, vuelta: 0.07 }), cam = new PerspectiveCamera((fov * 180) / Math.PI, en.W / en.H, 1, 1e6);
        cam.position.set(pos.x, pos.y, pos.z);
        cam.lookAt(mira.x, mira.y, mira.z);
        cam.setViewOffset(en.W, en.H, -corre[0], -corre[1], en.W, en.H);
        cam.updateMatrixWorld();
        return gente.filter((q) => {
          const v = new Vector3(q.x, q.y + 42.5 * q.tam, q.z).project(cam), x = ((v.x + 1) / 2) * en.W, y = ((1 - v.y) / 2) * en.H;
          return q.z < tela.z && x > tela.x0 && x < tela.x1 && y > tela.y0 && y < tela.y1;
        }).length;
      }));
      expect(detras(SIEMPRE), `${n} en ${en.W}`).toBe(0);
      expect(detras(mejorAltura(SIEMPRE, gente, en, cosa, 0.07, true, tela)), `${n} en ${en.W}`).toBe(0);
      sinMirarla += detras(mejorAltura(SIEMPRE, gente, en, cosa, 0.07, true));
    }
    expect(habia).toBeGreaterThan(4);
    // Y mira de verdad: sin contarla, en alguna quedaba gente atrás.
    expect(sinMirarla).toBeGreaterThan(0);
  });
  it("da lo mismo en qué orden viene la gente", () => {
    const en = PANTALLAS.celular, gente = delTrompo(60, true), op = { elevacion: 0.24, vuelta: VUELTA };
    expect(carasALaVista([...gente].reverse(), en, COSA, op, true)).toEqual(carasALaVista(gente, en, COSA, op, true));
  });
});
