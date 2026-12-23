// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { planNombres } from "../nombres";
import { minimoPx, tamanoLetra } from "../pixi/kit/nombres";
import { bordesDelMundo } from "./carrera-bordes";
import { correr, pantallaDe } from "./carrera-camara-prueba";
import { geometriaDe } from "./carrera-caminata-datos";
import { enLaPantalla, escenaDePrueba } from "./carrera-3d-escena-prueba";
import { RENGLONES_DE_FRENTE, alturaDeFrente, asomaDeFrente, formaDeFrente, libreDeFrente, lugaresDeFrente, renglonesPara, techoDeFrente, type Hoja } from "./carrera-fichas-frente";
import { QUIETA } from "./llama-marcha";

/**
 * Los nombres en el cabeza a cabeza, el cuadro que toda la sala mira: con la cámara y la escena de verdad, en cada pantalla, ninguno pisa a otro ni tapa
 * el cartel de la meta, y no falta ninguno.
 */
vi.setConfig({ testTimeout: 60_000 });

type Caja = { x0: number; x1: number; y0: number; y1: number };
const sePisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;
/** Una lista con los apellidos largos de verdad, y con dos que se llaman igual. */
const LARGOS = ["Rodrigo Villarroel", "Valentina Gutiérrez", "Carlos Choque", "Carlos Choque", "Guadalupe Terrazas", "Ana Paz", "Maximiliano Zambrana", "Lucía Flores"];
const CORTOS = ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo", "Wara", "Luz"];

async function mirar(w: number, h: number, n: number, lista: readonly string[]) {
  const P = pantallaDe(w, h), c = correr(n, 3, P, 0), u = P.u, grupo = geometriaDe(c.d, P).forma;
  const G = {
    ...bordesDelMundo({ d: c.d, grupo, corre: 0, tanda: null, carr: c.carr, Xs: c.Xs, u }), w, h, u, F0: -100, Xs: c.Xs, metaX: c.metaX, gateX: 0, y0: grupo.y0, y1: grupo.y1,
    carY0: c.carr.y0, carY1: c.carr.y1, carN: c.carr.n, zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: c.d.tAbre, corral: 500, rotuloMeta: "META", rotuloSalida: "SALIDA", vallas: [], rocas: [],
  };
  const { vista, frame } = await escenaDePrueba(G), formas = planNombres(c.d.lanes.map((_, i) => lista[i % lista.length]!)).formas;
  const px = Math.max(tamanoLetra("nombre", u), minimoPx("nombre", w, h)), conCara = !P.retrato && h >= 500, alto = px * 1.28, mide = (conCara ? 2 * px : alto) + 4 * u;
  const ancho = (carril: number, nivel: 2 | 3): number => formas[carril]![nivel - 1]!.length * 0.56 * px + px * (conCara ? 2.1 : 0.5);
  let plan: ReturnType<typeof formaDeFrente> | null = null, metas = 0, sobreLaViga = 0;
  const cuadros = c.cuadros.filter((q) => q.angosta);
  for (const q of cuadros) {
    const escena = frame({ t: q.t, w, h, pose: q.pose, angosta: q.angosta!, gente: q.puestos.map((p) => ({ ...p, salto: 0, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 })) });
    // La vista mira también las echadas y las que quedaron afuera de la pantalla. Acá van solo las finalistas a la vista.
    const vistas = c.d.lanes.flatMap((persona, carril) => { const pan = vista.pantallaDe(persona); return pan && asomaDeFrente(pan, w) ? [{ carril, pan }] : []; }).sort((a, b) => a.pan.x - b.pan.x);
    const aire = 4 * u, hoja: Hoja = { ancho: w, borde: 6 * u, aire, carrilPx: q.angosta!.carrilPx }, techo = techoDeFrente(vistas.map((v) => v.pan), u), letreros = vista.letreros(), legibles = letreros.filter((m) => m.x1 - m.x0 > m.y1 - m.y0);
    plan ??= formaDeFrente(([3, 2] as const).map((nivel) => ({ anchos: vistas.map((v) => ancho(v.carril, nivel)), renglon: mide })), libreDeFrente(techo, P.top - alto / 2, letreros, aire), hoja);
    const nivel = plan.forma ? 2 : 3, donde = `${w}x${h}, ${n} personas, t ${q.t.toFixed(2)}`;
    const cajas = lugaresDeFrente(vistas.map((v) => ({ x: v.pan.x, izq: ancho(v.carril, nivel) / 2, der: ancho(v.carril, nivel) / 2 })), Math.min(plan.renglones, vistas.length), hoja).map((l, i): Caja => {
      const y = alturaDeFrente(techo, l.renglon, mide, alto, aire), a = ancho(vistas[i]!.carril, nivel);
      return { x0: l.x - a / 2, x1: l.x + a / 2, y0: y + alto / 2 - mide + aire, y1: y + alto / 2 };
    });
    expect(vistas.length, donde).toBe(c.d.lanes.length);
    cajas.forEach((a, i) => {
      for (const b of cajas.slice(i + 1)) expect(sePisan(a, b), `${donde}: dos nombres`).toBe(false);
      for (const m of legibles) expect(sePisan(a, m), `${donde}: un nombre y META`).toBe(false);
      expect(a.x0, donde).toBeGreaterThanOrEqual(0);
      expect(a.x1, donde).toBeLessThanOrEqual(w);
      // Se ve entero: ninguno queda debajo de la barra de arriba.
      expect(a.y0, donde).toBeGreaterThanOrEqual(P.top - alto / 2 - (mide - alto) - 1);
      for (const v of vistas) expect(a.y1, donde).toBeLessThanOrEqual(v.pan.y);
    });
    // La viga a cuadros: un nombre encima compite con el damero.
    const viga = enLaPantalla(escena, "viga", w, h);
    if (!viga) throw new Error("la meta no tiene viga");
    sobreLaViga = Math.max(sobreLaViga, ...cajas.map((a) => viga.y1 - a.y0));
    // El cartel tiene su medida: contra una caja vacía todo da bien.
    metas += legibles.filter((m) => m.x1 - m.x0 > 40 && m.y1 - m.y0 > 15).length;
  }
  return { plan: plan!, metas, sobreLaViga, cuadros: cuadros.length };
}

describe("los nombres en el cabeza a cabeza", () => {
  for (const [w, h] of [[390, 844], [360, 640], [320, 568], [430, 932], [844, 390], [768, 1024], [1366, 768], [1920, 1080]] as const) {
    it(`${w}x${h}: ninguno pisa a otro, ninguno tapa META y están todos`, async () => {
      for (const n of [2, 5, 8, 12]) for (const lista of [LARGOS, CORTOS]) {
        const r = await mirar(w, h, n, lista);
        expect(r.cuadros).toBeGreaterThan(100);
        // Con la inicial, un nombre larguísimo puede pedir un renglón más. Con los de siempre, nunca.
        expect(r.plan.renglones).toBeLessThanOrEqual(RENGLONES_DE_FRENTE + (lista === LARGOS ? 1 : 0));
        // En el celular parado el cartel de la meta está siempre a la vista: si no se lo miró, el verde no dice nada.
        // Con lugar de sobra, el nombre y el apellido.
        if (w > h && h > 500) expect(r.plan.forma, `${n} personas`).toBe(0);
        // Debajo de la viga a cuadros hay lugar para los nombres de siempre. Con cuatro renglones, que piden los larguísimos, el de arriba puede rozarla.
        if (r.plan.renglones <= RENGLONES_DE_FRENTE) expect(r.sobreLaViga, `${n} personas, sobre la viga`).toBeLessThanOrEqual(1);
        if (h > w) expect(r.metas).toBeGreaterThanOrEqual(r.cuadros);
      }
    });
  }
});

describe("cómo se reparten", () => {
  const hoja: Hoja = { ancho: 390, borde: 6, aire: 5, carrilPx: 49 };
  it("con lugar va el nombre con su apellido, y si no entra en tres renglones pasan todos a la inicial", () => {
    const largo = { anchos: Array<number>(8).fill(160), renglon: 27 }, corto = { anchos: Array<number>(8).fill(90), renglon: 27 };
    expect(formaDeFrente([largo, corto], 200, { ...hoja, ancho: 600, carrilPx: 60 })).toEqual({ forma: 0, renglones: 3 });
    expect(formaDeFrente([largo, corto], 200, hoja)).toEqual({ forma: 1, renglones: 2 });
    // Tampoco si el alto no alcanza hasta el cartel.
    expect(formaDeFrente([largo, corto], 60, { ...hoja, ancho: 600, carrilPx: 60 })).toEqual({ forma: 1, renglones: 2 });
    // Si el alto da para un solo renglón y a lo ancho entran, va en ese. Si tampoco, en los que hagan falta.
    expect(formaDeFrente([largo, corto], 30, { ...hoja, ancho: 844 })).toEqual({ forma: 1, renglones: 1 });
    expect(formaDeFrente([largo, corto], 30, hoja)).toEqual({ forma: 1, renglones: 2 });
  });
  it("los de un mismo renglón entran a lo ancho, y si no hacen falta más renglones", () => {
    expect(renglonesPara([90, 90, 90, 90, 90, 90, 90, 90], { ...hoja, carrilPx: 200 })).toBe(2);
    expect(renglonesPara([90], hoja)).toBe(1);
    expect(renglonesPara([], hoja)).toBe(1);
  });
  it("en el borde se corren para adentro sin pisarse, en el orden de los carriles", () => {
    const l = lugaresDeFrente([0, 40, 370, 388].map((x) => ({ x, izq: 45, der: 45 })), 1, hoja);
    expect(l[0]!.x - 45).toBeGreaterThanOrEqual(6);
    expect(l[3]!.x + 45).toBeLessThanOrEqual(384);
    for (let i = 1; i < 4; i++) expect(l[i]!.x - l[i - 1]!.x).toBeGreaterThanOrEqual(95 - 1e-9);
    // Lejos del borde, los que se tocan se corren lo mismo para cada lado.
    expect(lugaresDeFrente([180, 200].map((x) => ({ x, izq: 45, der: 45 })), 1, hoja).map((q) => q.x)).toEqual([142.5, 237.5]);
  });
});
