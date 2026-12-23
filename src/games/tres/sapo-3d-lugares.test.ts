import { describe, expect, it } from "vitest";
import { medidasMarcador, reservaDeMarcas } from "../pixi/kit/marcador";
import { anclaDelNombre, apartarDelMedio, nombreEnEl3D, puntoDelNombre } from "../pixi/sapo-fichas";
import { holeLayout, SAPO_MAX } from "../pixi/sapo-plan";
import { crearMapa } from "./camara";
import { anchoCajon, camaraDeLaUltima, camaraDelSapo, camaraDelTiro, conCielo, fondoCajon, lugarDelMundo, perfilDeLaUltima, perfilDelTiro, perfilSapo, PILA, proyectorDe } from "./sapo-3d";
import { personaDelSapo, quienesMiran, TOPE_GENTE, type MomentoDeLaGente } from "./sapo-3d-gente";
import { bajan, medioDelFondo, quienVaDonde, TABLAS, tablasPara, type Lugar } from "./sapo-3d-lugares";

/**
 * Todas se ven. Con la cámara de verdad y las medidas de los muñecos se proyecta cada cara en la pantalla y se mira qué parte queda a la
 * vista: sin otra cabeza adelante, sin un nombre, sin el contador y sin el relator encima. Los sombreros se cuentan todos como el más grande que hay.
 * La mesa, la cámara y el tamaño de las fichas son los que el juego tiene en cada pantalla.
 */
interface Pantalla {
  nombre: string; w: number; h: number; u: number; ficha: readonly [number, number]; mesa: { cx: number; cy: number; sc: number; tilt: number };
  quieta: readonly [number, number, number]; tiro: readonly [number, number, number];
}
const PANTALLAS: readonly Pantalla[] = [
  { nombre: "compu", w: 1366, h: 768, u: 1.067, ficha: [200, 41], mesa: { cx: 683, cy: 368, sc: 219.8, tilt: 0.62 }, quieta: [683, 315, 0.84], tiro: [815, 334, 0.9] },
  { nombre: "tele", w: 1920, h: 1080, u: 1.5, ficha: [280, 58], mesa: { cx: 960, cy: 522, sc: 345.9, tilt: 0.62 }, quieta: [960, 445, 0.86], tiro: [1150, 470, 0.91] },
  { nombre: "acostado", w: 844, h: 390, u: 0.542, ficha: [100, 21], mesa: { cx: 422, cy: 181, sc: 67, tilt: 0.62 }, quieta: [422, 201, 1.12], tiro: [463, 205, 1.13] },
  { nombre: "celular", w: 390, h: 844, u: 0.929, ficha: [97, 32], mesa: { cx: 195, cy: 394, sc: 72, tilt: 0.95 }, quieta: [195, 422, 1], tiro: [195, 422, 1] },
];
const CUANTOS = [2, 5, 12, 18, 24, 40, 60];
/** La mesa que se ve con `n` personas: en un celular, con dos no hay nombres a los costados y va mucho más cerca. */
const conMesa = (p: Pantalla, n: number): Pantalla => (n < 3 && p.h > p.w ? { ...p, mesa: { ...p.mesa, cy: 384, sc: 116 } } : p);
type Caja = readonly [x: number, y: number, w: number, h: number];

/** En el orden de los agujeros, de quién es cada uno: una mezcla fija que no sigue la lista. */
const mesaDe = (n: number): number[] => {
  const k = Math.min(n, SAPO_MAX), paso = [7, 5, 11, 13].find((p) => [2, 3, 5, 7].every((q) => p % q || n % q)) ?? 1;
  return Array.from({ length: k }, (_, s) => (s * paso + 1) % n);
};

/** Los cuatro momentos de la cámara en que se los mira: recién entrados, esperando, con una argolla en el aire y con la última. */
const TOMAS = { entrada: { tiro: 0, delta: 0.09, ultima: 0 }, quieta: { tiro: 0, delta: -0.03, ultima: 0 }, tiro: { tiro: 1, delta: -0.02, ultima: 0 }, ultima: { tiro: 0, delta: -0.07, ultima: 1 } } as const;
interface Cara { x: number; y: number; r: number; z: number }

/** Cada cara y cada nombre en la pantalla, con la cámara de ese momento. */
function enPantalla(p: Pantalla, lugares: readonly Lugar[], tam: number, toma: keyof typeof TOMAS): { cabezas: Cara[]; nombres: Caja[] } {
  const parado = p.h > p.w, T = TOMAS[toma], [x0, y0, zoom] = T.tiro ? p.tiro : p.quieta, base = camaraDelSapo({ x: x0, y: y0, zoom, rot: 0, sacudonX: 0, sacudonY: 0 }, p.w, p.h);
  const cam = camaraDeLaUltima(camaraDelTiro(base, T.tiro, { x: 0, y: 0 }, p.mesa), T.ultima), perfil = conCielo(perfilDeLaUltima(perfilDelTiro(perfilSapo(p.mesa.tilt, T.delta), T.tiro, p.mesa.tilt), T.ultima), p.mesa.tilt, base.zoom);
  const l = lugarDelMundo(crearMapa(perfil, p.u), p.mesa), hondo = l.Kz / l.K, pared = -(fondoCajon(1.55) / 2) * hondo - 1.45;
  const en = proyectorDe(cam, p.w, p.h, p.u, perfil) as (x: number, y: number, z: number) => { x: number; y: number };
  const patio = (x: number, y: number, z: number): { x: number; y: number } => en(l.px + l.K * x, l.K * y, l.pz + l.K * (pared + z));
  const H = holeLayout(Math.min(SAPO_MAX, lugares.length)), [W, A] = p.ficha;
  const aire = parado ? apartarDelMedio(H.holes.map((h) => { const q = puntoDelNombre(h, H.holeR, true); return { x: p.mesa.cx + q.x * p.mesa.sc, y: p.mesa.cy + q.y * p.mesa.sc * p.mesa.tilt, ...anclaDelNombre(h), w: W }; }), A) : [];
  const nombres = H.holes.map((h, s): Caja => {
    const a = anclaDelNombre(h, aire[s]), n = nombreEnEl3D(h, H.holeR, parado), q = en(l.px + l.K * n.x, l.K * n.alto, l.pz + l.Kz * n.y);
    return [Math.min(p.w - W - 4, Math.max(4, q.x - W * a.ax)), q.y - A * a.ay, W, A];
  });
  // Una cabeza mide 26 de ancho y 26 de alto, con el centro a 43 del piso, y a todas se les cuenta el sombrero más grande. La cara es lo del medio.
  const e = (1.6 * tam) / 56, cabezas = lugares.map((q) => {
    const y = -0.98 + q.banca + 43 * e, c = patio(q.x, y, q.z), r = patio(q.x + 14 * e, y, q.z).x - c.x;
    return { ...c, r, z: q.z };
  });
  return { cabezas, nombres };
}

/** Qué parte de cada cara se ve, de 0 a 1, con la gente en esos lugares. */
function carasALaVista(p: Pantalla, lugares: readonly Lugar[], tam: number): number[] {
  const parado = p.h > p.w, k = p.w / (parado ? 390 : 1366), { cabezas, nombres: encima } = enPantalla(p, lugares, tam, "quieta");
  const m = medidasMarcador(p.u), arriba = parado ? 110 : 94 * k, marcas = reservaDeMarcas(lugares.length, p.u, p.w, parado ? Infinity : p.w * 0.27);
  encima.push([22 * p.u, arriba, 235 * p.u, m.alto], [22 * p.u, arriba + m.alto, marcas.ancho, marcas.alto], parado ? [70, 772, 250, 46] : [523 * k, 657 * k, 320 * k, 84 * k]);
  return cabezas.map((c, i) => {
    let ve = 0, hay = 0;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      if (a * a + b * b > 9.5) continue;
      const x = c.x + (a / 3) * c.r * 0.6, y = c.y + (b / 3) * c.r * 0.55;
      hay++;
      const tapa = cabezas.some((o, j) => j !== i && o.z > c.z && ((x - o.x) ** 2 + (y - o.y) ** 2 < o.r ** 2 || (Math.abs(x - o.x) < o.r * 0.7 && y > o.y) || (Math.abs(x - o.x) < o.r * 1.25 && y < o.y - o.r * 0.45 && y > o.y - o.r * 1.5)));
      if (!tapa && x > 0 && x < p.w && y > 0 && y < p.h && !encima.some(([x0, y0, w, h]) => x > x0 && x < x0 + w && y > y0 && y < y0 + h)) ve++;
    }
    return ve / hay;
  });
}

const lugaresDe = (n: number, p: Pantalla): ReturnType<typeof quienVaDonde> => quienVaDonde(n, mesaDe(n), p.h > p.w, medioDelFondo(p.w / conMesa(p, n).mesa.sc, p.h > p.w));

describe("todas las personas se ven, con su cara", () => {
  for (const p of PANTALLAS) it(`${p.nombre}: con ${CUANTOS.join(", ")}, al empezar y con las doce en la mesa`, () => {
    for (const n of CUANTOS) {
      expect(quienesMiran(n, mesaDe(n), TOPE_GENTE.minima)).toHaveLength(n);
      const L = lugaresDe(n, p);
      for (const [cuando, lugares] of [["al empezar", L.de], ["en la mesa", L.a]] as const) {
        expect(lugares.filter(Boolean)).toHaveLength(n);
        const ve = carasALaVista(conMesa(p, n), lugares, L.tam), peor = Math.min(...ve), quien = `${n} ${cuando}: ${ve.map((v) => Math.round(v * 100)).join(" ")}`;
        // De la que menos se ve se ve más de la mitad, con el sombrero más grande adelante. Las demás, enteras.
        expect(peor, quien).toBeGreaterThan(0.6);
      }
    }
  });
});

describe("ningún nombre le tapa la cara a nadie", () => {
  for (const p of PANTALLAS) it(`${p.nombre}: la boca queda por encima de las fichas de las ranitas, con cualquier cantidad y en cualquier toma`, () => {
    for (const n of CUANTOS.concat(3, 4, 6, 7, 8, 9, 10, 11, 13)) {
      const L = lugaresDe(n, p);
      for (const toma of Object.keys(TOMAS) as (keyof typeof TOMAS)[]) for (const lugares of [L.de, L.a]) {
        const { cabezas, nombres } = enPantalla(conMesa(p, n), lugares, L.tam, toma);
        // De las cejas a la boca, y lo del medio de la cara: ahí no puede haber una ficha.
        const tapadas = cabezas.flatMap((c, i) => nombres.some(([x, y, w, h]) => x < c.x + 0.3 * c.r && x + w > c.x - 0.3 * c.r && y < c.y + 0.68 * c.r && y + h > c.y - 0.5 * c.r) ? [`${lugares[i]?.x.toFixed(2)} ${lugares[i]?.z}`] : []);
        expect(tapadas, `${n}, ${toma}`).toEqual([]);
        // Y con la cámara alta del principio, a nadie le corta la cara el borde de arriba.
        expect(cabezas.filter((c) => c.y - 0.6 * c.r < 0), `${n}, ${toma}, arriba`).toEqual([]);
      }
    }
  });
});

describe("cada una en su lugar", () => {
  const todas = PANTALLAS.flatMap((p) => CUANTOS.concat(8, 13, 33, 90, 120).map((n) => ({ p, n, L: lugaresDe(n, p) })));

  it("nadie comparte lugar, ni está adentro de la mesa, de la pila o de la pared", () => {
    for (const { p, n, L } of todas) {
      const parado = p.h > p.w, medio = anchoCajon(1.55) / 2, { x, z, r } = PILA[parado ? "parado" : "ancho"], hondo = p.mesa.tilt * perfilSapo(p.mesa.tilt).zc, frente = 1.45 + fondoCajon(1.55) * hondo;
      for (const lugares of [L.de, L.a]) {
        expect(new Set(lugares.map((l) => `${l.x} ${l.z}`)).size).toBe(n);
        for (const l of lugares) {
          const quien = `${p.nombre} ${n}: ${l.x} ${l.z}`, cuerpo = 0.22 * L.tam;
          expect(l.z, quien).toBeGreaterThan(0.18);
          expect(l.z > 1.45 - cuerpo && l.z < frente + cuerpo && Math.abs(l.x) < medio + cuerpo, quien).toBe(false);
          expect(Math.hypot(l.x - x, l.z - z), quien).toBeGreaterThan(r * 1.1 + cuerpo * 0.8);
        }
      }
    }
  });

  it("la que está en alto pisa una tabla, y hay tablas para todas las filas", () => {
    for (const { p, n, L } of todas) {
      const tablas = tablasPara(L.de);
      expect(tablas.length, `${p.nombre} ${n}`).toBeLessThanOrEqual(TABLAS);
      for (const l of L.de) if (l.banca > 0) expect(tablas.some((t) => t.z === l.z && t.banca === l.banca && t.x0 < l.x && t.x1 > l.x), `${p.nombre} ${n}: ${l.x} ${l.z}`).toBe(true);
    }
  });

  it("lo que bajan las tablas con la última corona no pasa del piso, y las de atrás siguen más altas que las de adelante", () => {
    for (const { p, n, L } of todas) {
      const filas = tablasPara(L.a);
      for (const f of filas) expect(f.banca - f.baja, `${p.nombre} ${n}`).toBeGreaterThanOrEqual(-1e-9);
      const quedan = filas.filter((f) => f.x1 - f.x0 > 1).sort((a, b) => b.z - a.z).map((f) => f.banca - f.baja);
      expect(quedan, `${p.nombre} ${n}`).toEqual([...quedan].sort((a, b) => a - b));
    }
    expect([bajan(-1), bajan(0), bajan(0.6), bajan(9)]).toEqual([0, 0, 1, 1]);
  });

  it("alrededor de la mesa van en el orden de sus ranitas: la de la izquierda, a la izquierda", () => {
    for (const { n, L } of todas) {
      const mesa = mesaDe(n), H = holeLayout(mesa.length);
      mesa.forEach((persona, s) => {
        const h = H.holes[s] as { x: number; y: number }, enfrente = mesa.findIndex((_, o) => Math.abs((H.holes[o] as { x: number }).x + h.x) < 1e-6 && Math.abs((H.holes[o] as { y: number }).y - h.y) < 1e-6);
        if (h.x < -0.3 && enfrente >= 0) expect((L.a[persona] as Lugar).x, `${n}, agujero ${s}`).toBeLessThan((L.a[mesa[enfrente] as number] as Lugar).x);
      });
    }
  });

  it("con más de doce, el lugar del principio sale de la lista: no dice quién se queda en la mesa", () => {
    for (const p of PANTALLAS) for (const n of [13, 18, 40]) {
      const parado = p.h > p.w, medio = medioDelFondo(p.w / p.mesa.sc, parado), otra = Array.from({ length: SAPO_MAX }, (_, s) => (n - 1 - s) % n);
      expect(quienVaDonde(n, otra, parado, medio).de).toEqual(quienVaDonde(n, mesaDe(n), parado, medio).de);
    }
  });

  it("si no entraran todas, las de la mesa se ven siempre", () => {
    const mesa = Array.from({ length: 12 }, (_, s) => 190 - s * 3), q = quienesMiran(200, mesa, 60);
    expect(q).toHaveLength(60);
    expect(new Set(q).size).toBe(60);
    for (const m of mesa) expect(q).toContain(m);
  });
});

describe("lo que hacen, y que ninguna se va", () => {
  const p = PANTALLAS[0] as Pantalla, momento = (t: number, o: Partial<MomentoDeLaGente> = {}): MomentoDeLaGente => ({ t, golpes: [], canta: -1, adentro: -1, vuelan: 3.5, ...o });
  const quien = (n: number, i: number, m: MomentoDeLaGente, sale?: number): ReturnType<typeof personaDelSapo> => {
    const L = lugaresDe(n, p);
    return personaDelSapo(i, { de: L.de[i] as Lugar, a: L.a[i] as Lugar, tam: L.tam }, m, sale);
  };

  it("con un golpe saltan todas igual, con el coro alientan, y festejan recién cuando cayó la última argolla", () => {
    const golpes = [{ t: 6 }];
    for (let i = 0; i < 12; i++) {
      expect(quien(12, i, momento(5.9, { golpes }))).toMatchObject({ salta: 0, hace: "mira" });
      let max = 0;
      for (let t = 6; t < 6.7; t += 0.02) {
        const a = quien(12, i, momento(t, { golpes }));
        expect(a.hace).not.toBe("festeja");
        max = Math.max(max, a.salta);
      }
      expect(max).toBeCloseTo(0.055, 2);
      expect(quien(12, i, momento(8, { golpes, canta: 7 }))).toMatchObject({ hace: "alienta", va: 1 });
      const antes = quien(12, i, momento(9.99)), despues = quien(12, i, momento(11, { adentro: 10 }));
      expect(despues).toMatchObject({ hace: "festeja", x: antes.x, z: antes.z });
      // Ya sin nombres, la tabla que la subía baja con ella: de frente a la coronada, su cara no se va por arriba del cuadro.
      const suLugar = lugaresDe(12, p).a[i] as Lugar;
      expect(antes.banca).toBe(suLugar.banca);
      expect(despues.banca).toBeCloseTo(suLugar.banca - suLugar.baja, 9);
    }
  });

  it("cuando su ranita salta a la fuente, su persona salta con ella y se queda", () => {
    const alto = Math.max(...Array.from({ length: 40 }, (_, k) => quien(40, 20, momento(1.2 + k * 0.02), 1.2).salta));
    expect(alto).toBeGreaterThan(0.1);
    expect(quien(40, 20, momento(3), 1.2)).toMatchObject({ salta: 0, ...(({ x, z }) => ({ x, z }))(quien(40, 20, momento(0))) });
  });

  it("a la ronda se va de un salto, por arriba de las demás y sin saltos de lugar", () => {
    const L = lugaresDe(40, p), van = Array.from({ length: 40 }, (_, i) => i).filter((i) => L.de[i] !== L.a[i]);
    expect(van.length).toBeGreaterThan(5);
    for (const i of van) {
      let antes = quien(40, i, momento(3.4)), alto = 0;
      for (let t = 3.4; t < 5; t += 1 / 60) {
        const q = quien(40, i, momento(t));
        expect(Math.hypot(q.x - antes.x, q.z - antes.z, q.banca + q.salta - antes.banca - antes.salta), `${i} a ${t}`).toBeLessThan(0.32);
        alto = Math.max(alto, q.salta);
        antes = q;
      }
      expect(alto).toBeGreaterThan(0.65);
      expect(antes).toMatchObject({ x: (L.a[i] as Lugar).x, z: (L.a[i] as Lugar).z, salta: 0 });
    }
  });
});
