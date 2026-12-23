// @vitest-environment jsdom
import { InstancedMesh, Matrix4, Vector3, type Mesh, type Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { TAM3D, ZC, escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { hocicoDe } from "./carrera-3d-fiesta";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { crearCamara3D } from "./carrera-camara";
import { pantallaDe } from "./carrera-camara-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { geometriaDe } from "./carrera-caminata-datos";
import { ctxDe } from "./carrera-prueba";
import { CINTA_ANTES, CINTA_CAE, cintaEn, puntoDeLaCinta, queLaToca, type MomentoDeLaCinta } from "./carrera-cinta";
import { LLAMA_ALTO, LLAMA_HOCICO } from "./carrera-forma";
import { MARGENES } from "./carrera-llegada-pareja";
import { RECTA, planCarrera } from "./carrera-show";
import { FOTO, encendidosEn, estadoFoto } from "./foto-de-llegada";
import { Odometro } from "./llama-marcha";

/** El arco de la fiesta: la cinta la toca una sola, la que cruza primera, y se corta con el golpe. La walqa no se ve antes de que se encienda. */
vi.setConfig({ testTimeout: 60_000 });

const e = (o: Partial<MomentoDeLaCinta> = {}): MomentoDeLaCinta => ({ zA: -6, zB: 6, alto: 3.4, hocicos: [], desde: 0, t: 0, ...o });
const toda = (m: MomentoDeLaCinta) => ([0, 1] as const).flatMap((lado) => Array.from({ length: 21 }, (_, i) => ({ ...puntoDeLaCinta(10, m, queLaToca(10, m.hocicos), lado, i / 20) })));

describe("la cinta del arco", () => {
  it("cierra el arco de poste a poste, debajo de las caras, y quien no llegó no la mueve", () => {
    const sola = toda(e()), conGente = toda(e({ hocicos: [{ x: 9.99, y: 2.9, z: 1 }] }));
    expect(conGente).toEqual(sola);
    expect(Math.min(...sola.map((p) => p.z))).toBe(-6);
    expect(Math.max(...sola.map((p) => p.z))).toBe(6);
    for (const p of sola) expect(p.y).toBeLessThan(0.62 * 3.4);
  });

  it("se estira en una punta justo donde la toca el primer hocico, y a los costados queda como estaba", () => {
    const h = { x: 10.3, y: 2.8, z: 2 }, puntos = toda(e({ hocicos: [{ x: 10.1, y: 2.8, z: -2 }, h] })), punta = puntos.reduce((a, b) => (b.x > a.x ? b : a));
    expect(punta.x).toBeCloseTo(h.x, 2);
    expect(punta.z).toBeCloseTo(h.z, 6);
    for (const p of puntos.filter((q) => Math.abs(q.z - h.z) > 3.5)) expect(p.x).toBeLessThan(10.04);
  });

  it("con el golpe se corta sin saltar, y las dos puntas terminan colgadas de su poste, afuera de la pista", () => {
    const hocicos = [{ x: 10.3, y: 2.8, z: 2 }], justo = toda(e({ hocicos })), apenas = toda(e({ hocicos, desde: 1e-4 })), fin = toda(e({ hocicos, desde: CINTA_CAE }));
    justo.forEach((p, i) => expect(Math.hypot(p.x - apenas[i]!.x, p.y - apenas[i]!.y, p.z - apenas[i]!.z)).toBeLessThan(0.05));
    for (const p of fin) {
      expect(Math.abs(p.z)).toBeGreaterThanOrEqual(6);
      expect(Math.abs(p.z)).toBeLessThan(6.5);
      expect(p.y).toBeGreaterThan(0);
    }
    toda(e({ hocicos, desde: 60 })).forEach((p, i) => expect(p.y).toBeCloseTo(fin[i]!.y, 9));
  });

  it("va más cerca de la línea que lo que le saca la primera a la que sigue", () => {
    expect(CINTA_ANTES).toBeLessThan(MARGENES[0][0]);
  });
});

/** Dónde quedó cada una de las copias de una pieza de la llama. */
function piezas(escena: Scene, que: string): Matrix4[] {
  let sale: Matrix4[] = [];
  escena.traverse((o) => {
    if (o.userData.que !== que || !(o as InstancedMesh).isInstancedMesh) return;
    const im = o as InstancedMesh;
    sale = Array.from({ length: im.count }, (_, i) => {
      const m = new Matrix4();
      im.getMatrixAt(i, m);
      return m;
    });
  });
  return sale;
}
const seVe = (m: Matrix4): boolean => m.getMaxScaleOnAxis() > 1e-6;
const xDeLaCinta = (escena: Scene): { x: number; z: number } => {
  let punta = { x: -Infinity, z: 0 };
  escena.traverse((o) => {
    if (o.userData.que !== "cinta") return;
    const p = (o as Mesh).geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) if (p.getX(i) > punta.x) punta = { x: p.getX(i), z: p.getZ(i) };
  });
  return punta;
};

describe("la llegada a la fiesta", () => {
  for (const [w, h] of [[1366, 768], [390, 844]] as const) it(`${w}x${h}: en la foto toca la cinta una sola, la que ganó, y su walqa se ve recién cuando se enciende`, async () => {
    const P = pantallaDe(w, h), s = escala3D(P.u);
    for (const [n, premios] of [[2, 1], [3, 1], [5, 1], [8, 1], [12, 1], [12, 2], [12, 3], [8, 5], [12, 8]] as const) for (const semilla of [1, 2, 3]) {
      const d = planCarrera(ctxDe(n, semilla, "es", premios)).datos, g = geometriaDe(d, P), Xs = g.F0 + d.distAbre * P.w, metaX = Xs + RECTA * P.w + LLAMA_HOCICO * g.carr.esc;
      const G: Geometria3D = {
        ...bordesDelMundo({ d, grupo: g.forma, corre: 0, tanda: null, carr: g.carr, Xs, u: P.u }), w, h, u: P.u, F0: g.F0, Xs, metaX, gateX: 0, y0: g.forma.y0, y1: g.forma.y1, carY0: g.carr.y0, carY1: g.carr.y1, carN: g.carr.n,
        zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: d.tAbre, corral: 500, escRecta: g.carr.esc, rotuloMeta: "FIESTA", rotuloSalida: "", vallas: [], rocas: [],
      };
      const { frame } = await escenaDePrueba(G), donde = `${n} personas, ${premios} premios, ronda ${semilla}`, encendidas = (a: number): number[] => encendidosEn(a, d.horasFoto).map((lugar) => d.premiadas[lugar]!);
      const pasos = d.lanes.map((p) => new Odometro((t) => { const c = g.tr.posicion(p, t); return { x: c.x, y: c.y * ZC, esc: c.esc * TAM3D, ritmo: 1, apura: 1, visible: t > d.tAbre && c.visible }; }, (p * 0.618) % 1));
      const cuadro = (t: number, corona: number, gana: number): Scene => frame({
        t, w, h, u: P.u, corona, campeona: d.campeona, foto: gana < 0 ? null : estadoFoto(gana, false, d.horasFoto), encendidas: gana < 0 ? [] : encendidas(gana), pose: { pos: [metaX * s, 3, 20], mira: [metaX * s, 1, 0], fov: 0.4, giro: 0 },
        gente: d.lanes.map((persona, i) => { const c = g.tr.posicion(persona, t); return { persona, x: c.x, y: c.y, esc: c.esc, salto: 0, velocidad: 1, momento: c.momento, andar: pasos[i]!.en(t), semilla: (persona * 0.37) % 1 }; }),
      });
      const hocicos = (escena: Scene): Vector3[] => piezas(escena, "cabeza").map((m) => hocicoDe({ cabeza: { matrixWorld: m } } as never, new Vector3())), yo = d.lanes.indexOf(d.campeona), xc = cintaEn(G);
      // Un rato antes no llegó nadie.
      expect(hocicos(cuadro(d.tCrown - 0.4, -0.4, -1)).every((q) => q.x < xc), donde).toBe(true);
      const foto = cuadro(d.tCrown, 0, 0.5), narices = hocicos(foto);
      narices.forEach((q, i) => expect(q.x > xc, `${donde}, la ${i}`).toBe(i === yo));
      expect(narices[yo]!.x, donde).toBeCloseTo(metaX * s, 2);
      const punta = xDeLaCinta(foto);
      expect(punta.z, donde).toBeCloseTo(narices[yo]!.z, 1);
      expect(piezas(foto, "walqa").some(seVe), donde).toBe(false);
      expect(piezas(cuadro(d.tCrown, 0, FOTO.enciende - 0.01), "walqa").some(seVe), donde).toBe(false);
      // Del último lugar al primero: a cada hora llevan la walqa las que ya se encendieron y ninguna más, y en el golpe, todas las premiadas.
      for (const hora of d.horasFoto.enciende) expect(piezas(cuadro(d.tCrown, 0, hora + 0.1), "walqa").map(seVe), donde).toEqual(d.lanes.map((p) => d.premiadas.some((q, lugar) => q === p && d.horasFoto.enciende[lugar]! <= hora + 0.1)));
      expect(piezas(cuadro(d.tCrown, 0, d.horasFoto.golpe), "walqa").filter(seVe), donde).toHaveLength(premios);
      expect(G.altoLlama).toBeGreaterThan(LLAMA_ALTO * g.carr.esc);
    }
  });
});

describe("el letrero de la meta", () => {
  for (const quieto of [false, true]) it(`en la foto está entero y en la fiesta se va${quieto ? " de una, con el movimiento apagado" : " en medio segundo"}: ahí va el título de quien ganó`, async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: quieto && q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      const P = pantallaDe(1366, 768), d = planCarrera(ctxDe(5, 1)).datos, g = geometriaDe(d, P), Xs = g.F0 + d.distAbre * P.w, metaX = Xs + RECTA * P.w + LLAMA_HOCICO * g.carr.esc;
      const { vista, frame } = await escenaDePrueba({
        ...bordesDelMundo({ d, grupo: g.forma, corre: 0, tanda: null, carr: g.carr, Xs, u: P.u }), w: P.w, h: P.h, u: P.u, F0: g.F0, Xs, metaX, gateX: 0, y0: g.forma.y0, y1: g.forma.y1, carY0: g.carr.y0, carY1: g.carr.y1, carN: g.carr.n,
        zonas: [], pasoPostes: 0.2 * P.w, conPorton: false, conPortonesRecta: false, tAbre: d.tAbre, corral: 500, escRecta: g.carr.esc, rotuloMeta: "FIESTA", rotuloSalida: "", vallas: [], rocas: [],
      });
      const alto = (t: number, corona: number): number => {
        let y = NaN;
        frame({ t, corona, w: P.w, h: P.h }).traverse((o) => { if (o.userData.que === "letrero") y = o.scale.y; });
        return y;
      };
      expect(alto(10, -1)).toBe(1);
      const foto = alto(10, 0);
      expect(foto).toBeGreaterThan(0.2);
      vista.fiesta?.({} as never);
      expect(alto(10, 0)).toBeCloseTo(quieto ? 0 : foto, 6);
      if (!quieto) {
        expect(alto(10.25, 0.25)).toBeGreaterThan(0);
        expect(alto(10.25, 0.25)).toBeLessThan(foto);
      }
      for (const s of [0.5, 0.9, 3, 60]) expect(alto(10 + s, s)).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("la cámara de la llegada", () => {
  it("de frente la cinta no le tapa la cara a nadie", async () => {
    for (const [w, h] of [[1366, 768], [390, 844]] as const) {
      const P = pantallaDe(w, h), s = escala3D(P.u), d = planCarrera(ctxDe(8, 1)).datos, g = geometriaDe(d, P), Xs = g.F0 + d.distAbre * P.w, metaX = Xs + RECTA * P.w + LLAMA_HOCICO * g.carr.esc;
      const puestosEn = (t: number) => d.lanes.map((persona) => ({ ...g.tr.posicion(persona, t), persona })), camara = crearCamara3D({ marco: { w, h, u: P.u }, tAbre: d.tAbre, tCrown: d.tCrown, tGolpe: d.tCrown + FOTO.golpe, metaX, carriles: { y0: g.carr.y0, y1: g.carr.y1, n: g.carr.n, esc: g.carr.esc } });
      for (const antes of [2.8, 1.5, 0.3]) {
        const t = d.tCrown - antes, { pose, angosta } = camara.cuadro({ t, puestos: puestosEn(t), puestosEn, base: { pos: [0, 5, 20], mira: [0, 0, 0], fov: 0.4, giro: 0 }, ganadora: -1, golpeEn: null });
        expect(angosta).toBeTruthy();
        // La línea del ojo a la cara más baja pasa por encima de la cinta.
        const alto = LLAMA_ALTO * TAM3D * g.carr.esc * s, ojo = pose!.pos, xc = cintaEn({ metaX, w, u: P.u });
        for (const p of puestosEn(t)) {
          const x = (p.x + LLAMA_HOCICO * p.esc) * s, k = (xc - ojo[0]) / (x - ojo[0]);
          if (x < xc) expect(ojo[1] + (0.75 * alto - ojo[1]) * k, `${w}x${h}, a ${antes} s`).toBeGreaterThan(0.62 * alto);
        }
      }
    }
  });
});
