// @vitest-environment node
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ALTO_DE_ALGUIEN, BAJO, podiosDe, porFilaDe, separaDe, tomaDe } from "./pasos";
import { disponer } from "../../../ui/show/disposicion";
import { tribunaDe } from "./tribuna";

/** La pantalla y lo que dejan libre la placa y los botones en cada una. */
const PANTALLAS = {
  compu: { W: 1366, H: 768, libre: { x: 27, y: 9, w: 1311, h: 500 } },
  tele: { W: 1920, H: 1080, libre: { x: 38, y: 13, w: 1843, h: 700 } },
  celular: { W: 390, H: 844, libre: { x: 0, y: 50, w: 390, h: 422 } },
} as const;
const GENTE = [2, 5, 12, 18, 24, 40, 60];
const ELEVACION = 0.16;

interface Caja { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly z: number }

/** Lo que se ve en la pantalla: la cara de cada quien, con la misma cámara que usa la fiesta cuando ya llegó. */
function mirar(pantalla: keyof typeof PANTALLAS, n: number, ganan = 1, cartel: { w: number; h: number } | null = null): { caras: Caja[]; gorros: Caja[]; ganadores: Caja[]; libre: { x: number; y: number; w: number; h: number } } {
  const en = PANTALLAS[pantalla], { W, H, libre } = en, retrato = H > W, separa = separaDe(ganan, retrato), podio = podiosDe(ganan, porFilaDe(ganan, retrato), separa), ventana = H / (libre.h * 0.97);
  const base = Math.max(...podio.map((p) => p.y)) + BAJO + ALTO_DE_ALGUIEN + 24, minimo = ganan === 1 ? 74 : 2 * Math.max(...podio.map((p) => Math.abs(p.x))) + separa + 8;
  const t = tribunaDe(n - ganan, { base, minimo, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio, conPremio: true, esquinas: cartel ? [{ ancho: (cartel.w - libre.x) / libre.w, alto: (cartel.h - libre.y) / libre.h }] : [] });
  const toma = tomaDe(3, en, t, { elevacion: ELEVACION, vuelta: 0 }), c = new PerspectiveCamera((toma.fov * 180) / Math.PI, W / H, 0.5, 4000);
  c.position.set(toma.pos.x, toma.pos.y, toma.pos.z);
  c.lookAt(toma.mira.x, toma.mira.y, toma.mira.z);
  c.setViewOffset(W, H, -toma.corre[0], -toma.corre[1], W, H);
  c.updateMatrixWorld();
  const caja = (x: number, y: number, z: number, medio: number, alto: number): Caja => {
    const a = new Vector3(x - medio, y, z).project(c), b = new Vector3(x + medio, y + alto, z).project(c), px = (v: number): number => ((v + 1) / 2) * W, py = (v: number): number => ((1 - v) / 2) * H;
    return { x0: px(a.x), x1: px(b.x), y0: py(b.y), y1: py(a.y), z };
  };
  return {
    libre,
    caras: t.lugares.map((l) => caja(l.x, l.y + 32 * l.talla, l.z, 9 * l.talla, 20 * l.talla)),
    gorros: t.lugares.map((l) => caja(l.x, l.y, l.z, 13 * l.talla, 56 * l.talla)),
    ganadores: podio.flatMap((p) => [caja(p.x, p.y, p.z, 20, ALTO_DE_ALGUIEN), caja(p.x + 27, p.y + 43, p.z, 12, 26)]),
  };
}
const sePisan = (a: Caja, b: Caja): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) / ((a.x1 - a.x0) * (a.y1 - a.y0));

describe("todos los que jugaron se ven en la fiesta", () => {
  for (const pantalla of Object.keys(PANTALLAS) as (keyof typeof PANTALLAS)[]) for (const n of GENTE) it(`${n} personas, ${pantalla}: están todas, y ninguna cara queda tapada`, () => {
    const { caras, gorros, ganadores, libre } = mirar(pantalla, n);
    expect(caras).toHaveLength(n - 1);
    caras.forEach((cara, i) => {
      expect(cara.x0, `la ${i} a la izquierda`).toBeGreaterThan(libre.x - 4);
      expect(cara.x1, `la ${i} a la derecha`).toBeLessThan(libre.x + libre.w + 4);
      expect(cara.y0).toBeGreaterThan(0);
      expect(cara.y1).toBeLessThan(libre.y + libre.h);
      // Un pedacito lo puede rozar el gorro de alguien, pero la cara se reconoce.
      const tapan = [...ganadores.map((g) => sePisan(cara, g)), ...gorros.filter((g, j) => j !== i && g.z > cara.z + 1).map((g) => sePisan(cara, g))];
      expect(Math.max(0, ...tapan), `la cara ${i}`).toBeLessThan(0.3);
    });
    // Con hasta veinticuatro, cada cara se distingue: en una compu, más de 24 píxeles.
    if (n <= 24) expect(Math.min(...caras.map((c) => c.x1 - c.x0))).toBeGreaterThan(pantalla === "celular" ? 11 : 24);
  });

  it("con el aviso del ejemplo arriba a la izquierda, ninguna cara queda detrás, y siguen estando todas", () => {
    for (const [pantalla, cartel] of [["compu", { w: 533, h: 77 }], ["tele", { w: 744, h: 103 }]] as const) for (const n of [...GENTE, 100]) {
      const { caras } = mirar(pantalla, n, 1, cartel);
      expect(caras).toHaveLength(n - 1);
      for (const c of caras) expect(c.x0 < cartel.w && c.y0 < cartel.h, `${n} en ${pantalla}`).toBe(false);
    }
    // Y la prueba sirve: sin decirle nada, con sesenta alguien quedaba ahí.
    expect(mirar("compu", 60).caras.some((c) => c.x0 < 533 && c.y0 < 77)).toBe(true);
  });

  it("en un celular acostado con logo, la gente queda a los dos costados de quien ganó, y pareja si no hay además un aviso ni el nombre del evento", () => {
    for (const [W, H] of [[844, 390], [667, 375], [915, 412]] as const) for (const [ejemplo, evento, menos] of [[false, "", 0.42], [true, "", 0.15], [false, "Feria", 0.3], [false, "Sorteo del viernes", 0.27], [false, "Encuentro de fin de año de la cooperativa", 0.25]] as const) for (const n of [24, 40, 60]) {
      const { tarima: libre, esquinas: tapan } = disponer({ nombre: "Ana Paz", conQr: false, enElMundo: true, logo: true, ejemplo, evento, premio: { rotulo: "Ganó", nombre: "Termo", cual: "" } }, W, H, (texto, px) => texto.length * px * 0.55), ventana = H / (libre.h * 0.97);
      const esquinas = tapan.map((x) => ({ ancho: (x.w - libre.x) / libre.w, alto: (x.h - libre.y) / libre.h }));
      const { lugares } = tribunaDe(n - 1, { base: 91, minimo: 79, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio: podiosDe(1), conPremio: true, esquinas });
      const izquierda = lugares.filter((l) => l.x < 0).length, dice = `${n} en ${W}x${H}${ejemplo ? " de ejemplo" : evento && `, ${evento}`}: ${izquierda} y ${lugares.length - izquierda}`;
      expect(lugares, dice).toHaveLength(n - 1);
      expect(izquierda / (n - 1), dice).toBeGreaterThan(menos);
      expect(izquierda / (n - 1), dice).toBeLessThan(0.58);
    }
  });

  it("todos juntos en el podio, los demás también están", () => {
    for (const pantalla of ["compu", "celular"] as const) for (const [n, ganan] of [[12, 3], [24, 3], [24, 8]] as const) {
      const { caras, ganadores } = mirar(pantalla, n, ganan);
      expect(caras, `${n} y ganan ${ganan}, ${pantalla}`).toHaveLength(n - ganan);
      for (const cara of caras) expect(Math.max(...ganadores.map((g) => sePisan(cara, g)))).toBeLessThan(0.35);
    }
  });

  it("quien ganó sigue siendo lo más grande: con veinticuatro, la cámara se aleja poco", () => {
    const alto = (pantalla: keyof typeof PANTALLAS, n: number): number => { const g = mirar(pantalla, n).ganadores[0]!; return g.y1 - g.y0; };
    expect(alto("compu", 24)).toBeGreaterThan(alto("compu", 2) * 0.82);
    expect(alto("celular", 24)).toBeGreaterThan(alto("celular", 2) * 0.54);
  });

  it("con poca gente están abajo, al lado de quien ganó, y no solos en lo alto", () => {
    for (const pantalla of ["compu", "tele", "celular"] as const) {
      const { gorros, ganadores } = mirar(pantalla, 2);
      expect(gorros[0]!.y1, pantalla).toBeGreaterThan(ganadores[0]!.y1 - 4);
    }
  });

  it("con más de una docena, casi nunca quedan uno, dos o tres solos en lo alto, detrás de quien ganó y lejos de los demás", () => {
    let solos = 0, casos = 0;
    for (const [pantalla, carteles] of [["compu", [null, { w: 533, h: 77 }, { w: 533, h: 187 }]], ["tele", [null, { w: 744, h: 103 }, { w: 744, h: 230 }]]] as const) for (const cartel of carteles) for (let n = 14; n <= 80; n++) {
      const en = PANTALLAS[pantalla], { H, libre } = en, ventana = H / (libre.h * 0.97);
      const { lugares } = tribunaDe(n - 1, { base: 91, minimo: 79, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio: podiosDe(1), conPremio: true, esquinas: cartel ? [{ ancho: (cartel.w - libre.x) / libre.w, alto: (cartel.h - libre.y) / libre.h }] : [] });
      const fila = lugares.at(-1)?.fila ?? 0, suyos = lugares.filter((l) => l.fila === fila), cada = 33 * (suyos[0]?.talla ?? 1);
      const medio = suyos.filter((l) => Math.abs(l.x) < 25 + cada / 2), lados = suyos.filter((l) => !medio.includes(l)).map((l) => Math.abs(l.x));
      casos++;
      if ((suyos[0]?.y ?? 0) > 1 && medio.length > 0 && medio.length < 4 && (!lados.length || Math.min(...lados) - Math.max(...medio.map((l) => Math.abs(l.x))) > cada * 1.6)) solos++;
    }
    expect(casos).toBe(402);
    expect(solos).toBe(0);
  });

  it("en un celular parado, con dos o tres que ganan nadie queda solo arriba de sus cabezas", () => {
    const solos: string[] = [];
    // Lo que queda libre con el nombre, el premio y los botones, con el QR arriba a la izquierda y sin él.
    for (const libre of [{ x: 0, y: 60, w: 390, h: 422 }, { x: 0, y: 60, w: 412, h: 350 }, { x: 0, y: 60, w: 360, h: 250 }]) for (const esquinas of [[], [{ ancho: 0.3, alto: 0.15 }]]) for (const ganan of [2, 3]) for (let n = 1; n <= 60; n++) {
      const H = libre.h * 2, ventana = H / (libre.h * 0.97), podio = podiosDe(ganan, porFilaDe(ganan, true), separaDe(ganan, true)), delMedio = Math.max(...podio.map((p) => Math.abs(p.x)));
      const { lugares } = tribunaDe(n, { base: Math.max(...podio.map((p) => p.y)) + BAJO + ALTO_DE_ALGUIEN + 24, minimo: 2 * delMedio + separaDe(ganan, true) + 8, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio, conPremio: true, esquinas });
      const cada = 33 * (lugares[0]?.talla ?? 1);
      for (const fila of new Set(lugares.filter((l) => l.y > 1).map((l) => l.fila))) {
        const grupos: number[][] = [];
        for (const x of lugares.filter((l) => l.fila === fila).map((l) => l.x).sort((a, b) => a - b)) (x - (grupos.at(-1)?.at(-1) ?? -Infinity) < 1.5 * cada ? grupos.at(-1)! : grupos[grupos.push([]) - 1]!).push(x);
        if (grupos.some((g) => g.length < 4 && g.every((x) => Math.abs(x) < delMedio + 25 + cada / 2))) solos.push(`${ganan} ganan, ${n} más, ${libre.w}x${H}${esquinas.length ? " con QR" : ""}`);
      }
    }
    expect(solos).toEqual([]);
  });

  it("en un celular parado, sumar a alguien no achica a los demás de golpe: con seis y siete detrás salían a la mitad", () => {
    const cara = (n: number): number => Math.min(...mirar("celular", n).caras.map((c) => c.x1 - c.x0));
    for (let n = 3; n <= 16; n++) expect(cara(n) / cara(n - 1), `con ${n}`).toBeGreaterThan(0.84);
  });

  it("sabe quién tiene a alguien pegado al lado: ahí se festeja con los brazos más cerrados", () => {
    const { H, libre } = PANTALLAS.compu, ventana = H / (libre.h * 0.97), con = (n: number): boolean[] => tribunaDe(n, { base: 125, minimo: 74, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio: podiosDe(1), conPremio: true }).lugares.map((l) => !!l.pegado);
    expect(con(1)).toEqual([false]);
    expect(con(24).filter(Boolean).length).toBeGreaterThan(18);
  });

  it("nadie está adentro de nadie, ni adentro de un escalón", () => {
    for (const n of GENTE) {
      const { H, libre } = PANTALLAS.compu, ventana = H / (libre.h * 0.97), t = tribunaDe(n, { base: 125, minimo: 74, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: Infinity, elevacion: ELEVACION, podio: podiosDe(1), conPremio: true });
      t.lugares.forEach((a, i) => t.lugares.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(20 * Math.min(a.talla, b.talla))));
      for (const l of t.lugares) for (const g of t.gradas) if (Math.abs(l.z - g.z) < g.fondo / 2 && Math.abs(l.x - g.x) < g.ancho / 2) expect(l.y).toBeGreaterThanOrEqual(g.y - 0.01);
    }
  });
});
