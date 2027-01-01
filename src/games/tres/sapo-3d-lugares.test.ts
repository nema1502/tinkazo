import { describe, expect, it } from "vitest";
import { medidasMarcador, reservaDeMarcas } from "../pixi/kit/marcador";
import { ALTO_DE_CORONADA, creceLaCoronada, EN_EL_AGUA, EN_EL_BORDE, lugarEnLaFuente, tamDeRanita } from "../pixi/sapo-coro";
import { anclaDelNombre, apartarDelMedio, acomodarFichas, loQueTapa, lugarDelCasi, seConfunde, type Lugar as Rect, nombreEnEl3D, nombreSobreLaCabeza, puntoDelNombre } from "../pixi/sapo-fichas";
import { holeLayout, SAPO_MAX } from "../pixi/sapo-plan";
import { PerspectiveCamera, Vector3 } from "three";
import { aplicarPose, crearMapa } from "./camara";
import { anchoCajon, camaraDeLaUltima, camaraDelSapo, camaraDelTiro, conCielo, FOV, fondoCajon, lugarDelMundo, perfilDeLaUltima, perfilDelTiro, perfilSapo, PILA, pisoLibre, proyectorDe } from "./sapo-3d";
import { cajaDePersona, camaraDeLaFiesta, caraDePersona, lugaresDeLaFiesta, type ZonaLibre } from "./sapo-3d-final";
import { PISO_Y } from "./sapo-3d-patio";
import { penumbraDelSapo, personaDelSapo, quienesMiran, TOPE_GENTE, type MomentoDeLaGente } from "./sapo-3d-gente";
import { EN_PENUMBRA } from "../pixi/salida";
import { alCostadoDeQuienGano, FIESTA, JUNTO_A_LA_PILA, medioDelFondo, quienVaDonde, TABLAS, tablasPara, type Lugar } from "./sapo-3d-lugares";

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

describe("«¡Casi!» no tapa el nombre que va sobre la cabeza de su ranita", () => {
  for (const p of PANTALLAS) it(`${p.nombre}: en el agujero del fondo, al medio, con cualquier cantidad`, () => {
    const parado = p.h > p.w, w = 92 * p.u, h = 40 * p.u;
    for (const n of [2, 3, 5, 8, 12, 24]) for (const toma of ["quieta", "tiro"] as const) {
      const q = conMesa(p, n), L = lugaresDe(n, q), T = TOMAS[toma], [x0, y0, zoom] = q[toma], H = holeLayout(Math.min(SAPO_MAX, n)), s = H.holes.findIndex(nombreSobreLaCabeza), hoyo = H.holes[s]!;
      const cam = camaraDelTiro(camaraDelSapo({ x: x0, y: y0, zoom, rot: 0, sacudonX: 0, sacudonY: 0 }, p.w, p.h), T.tiro, { x: 0, y: 0 }, q.mesa), perfil = conCielo(perfilDelTiro(perfilSapo(q.mesa.tilt, T.delta), T.tiro, q.mesa.tilt), q.mesa.tilt, zoom);
      const l = lugarDelMundo(crearMapa(perfil, p.u), q.mesa), en = proyectorDe(cam, p.w, p.h, p.u, perfil) as (x: number, y: number, z: number) => { x: number; y: number }, R = H.holeR * tamDeRanita(parado);
      const a = (x: number, alto: number): { x: number; y: number } => en(l.px + l.K * x, l.K * alto, l.pz + l.Kz * hoyo.y);
      const rana: Rect = { x0: a(hoyo.x - R, 0).x, x1: a(hoyo.x + R, 0).x, y0: a(hoyo.x, 1.75 * R).y, y1: a(hoyo.x, 0).y }, [nx, ny, nw, nh] = enPantalla(q, L.a, L.tam, toma).nombres[s]!, nombre: Rect = { x0: nx, x1: nx + nw, y0: ny, y1: ny + nh };
      const casi = lugarDelCasi(rana, w, h, p.u, nombreSobreLaCabeza(hoyo));
      expect(loQueTapa(casi, nombre), `${n}, ${toma}`).toBe(0);
      expect(loQueTapa(casi, rana), `${n}, ${toma}`).toBe(0);
    }
  });
});

/* ------------------------------------------------------------------ la toma del final */

/** Hasta dónde baja el cartel, según cuántas ganan, y dónde empieza el relator (`placaBajo` y `bottom` de `stage.ts`). */
const zonaDelFinal = (p: Pantalla, ganan: number): ZonaLibre => {
  const parado = p.h > p.w, k = p.u, alto = (18 + 38 + 24 + 44 * Math.min(ganan, 6)) * k, centro = Math.max((parado ? 0.24 : 0.26) * p.h, 12 * k + alto / 2);
  return { x0: 8 * k, y0: centro + alto / 2 + 14 * k, x1: p.w - 8 * k, y1: p.h - (p.w <= 520 ? 118 : 106) - 6 * k };
};

/** La fiesta con la cámara del final: quiénes están, dónde cae cada punto en la pantalla y lo que tapa cada ranita con corona. */
function laFiesta(p: Pantalla, n: number, coronadas: readonly number[], golpe: number): { L: ReturnType<typeof lugaresDe>; zona: ZonaLibre; en(x: number, y: number, z: number): { x: number; y: number }; pared: number; hondo: number; radios: number[]; H: ReturnType<typeof holeLayout> } {
  const parado = p.h > p.w, hondo = p.mesa.tilt * perfilSapo(p.mesa.tilt).zc, pared = -(fondoCajon(1.55) / 2) * hondo - 1.45, L = lugaresDe(n, p), H = holeLayout(Math.min(SAPO_MAX, n));
  const puestas = coronadas.map((slot) => ({ slot, t: 0 })), radios = coronadas.map((s) => H.holeR * tamDeRanita(parado) * creceLaCoronada(s, 9, puestas, H, parado)), zona = zonaDelFinal(p, coronadas.length);
  const puntos = lugaresDeLaFiesta({ personas: L.a, tam: L.tam, piso: PISO_Y, pared, fuente: PILA[parado ? "parado" : "ancho"], coronadas: coronadas.map((s, i) => ({ x: (H.holes[s] as { x: number }).x, z: (H.holes[s] as { y: number }).y * hondo, r: 1.1 * (radios[i] as number), alto: ALTO_DE_CORONADA * (radios[i] as number) })) });
  const camara = new PerspectiveCamera(), v = new Vector3();
  aplicarPose(camara, camaraDeLaFiesta(puntos, L.tam, zona, p.w, p.h, FOV, golpe), p.w / p.h);
  return { L, zona, pared, hondo, radios, H, en: (x, y, z) => { v.set(x, y, z).project(camara); return { x: ((v.x + 1) / 2) * p.w, y: ((1 - v.y) / 2) * p.h }; } };
}
/** Las pantallas del final. */
const DEL_FINAL: readonly Pantalla[] = [...PANTALLAS, { ...(PANTALLAS[0] as Pantalla), nombre: "cuadrada", w: 1024, h: 768, mesa: { cx: 512, cy: 368, sc: 170, tilt: 0.62 } }];
/** Quiénes ganan: una, cada una de las que hay, y varios grupos de tres. */
const quienesGanan = (n: number): number[][] => {
  const k = Math.min(SAPO_MAX, n), una = Array.from({ length: k }, (_, s) => [s]);
  return k < 4 ? una : [...una, ...una.map(([s]) => [s as number, ((s as number) + 1) % k, ((s as number) + Math.floor(k / 2)) % k]), Array.from({ length: k }, (_, s) => s)];
};

describe("en el final se ve la fiesta entera: desde que cae la última argolla y también con el golpe", () => {
  for (const p of DEL_FINAL) it(`${p.nombre}: todas las cabezas, todas las coronadas, el sapo y la fuente, debajo del cartel y arriba del relator`, () => {
    for (const n of CUANTOS) for (const ganan of quienesGanan(n)) for (const golpe of [-1, 0.2, 5]) {
      const f = laFiesta(p, n, ganan, golpe), quien = `${n} personas, ganan ${ganan.join(",")}, golpe ${golpe}`, pila = PILA[p.h > p.w ? "parado" : "ancho"];
      const puntos = [
        ...f.L.a.flatMap((l) => cajaDePersona(l, f.L.tam, PISO_Y)).map(([x, y, z]) => f.en(x, y, z + f.pared)),
        ...ganan.flatMap((s, i) => { const h = f.H.holes[s] as { x: number; y: number }, r = f.radios[i] as number; return [f.en(h.x - r, r, h.y * f.hondo), f.en(h.x + r, r, h.y * f.hondo), f.en(h.x, ALTO_DE_CORONADA * r, h.y * f.hondo)]; }),
        ...[-1, 1].map((x) => f.en(0.45 * x * 0.34, 1.42 * 0.34, 0)),
        ...Array.from({ length: 12 }, (_, i) => f.en(pila.x + pila.r * Math.cos(i * 0.5236), PISO_Y + 0.4 * pila.r, f.pared + pila.z + pila.r * Math.sin(i * 0.5236))),
      ];
      const xs = puntos.map((q) => q.x), ys = puntos.map((q) => q.y);
      expect(Math.min(...xs), quien).toBeGreaterThan(f.zona.x0 - 1);
      expect(Math.max(...xs), quien).toBeLessThan(f.zona.x1 + 1);
      expect(Math.max(...ys), quien).toBeLessThan(f.zona.y1 + 1);
      // Arriba, el cartel. Con doce nombres ocupa media pantalla: ahí nadie sale del cuadro, pero las de atrás quedan detrás de él.
      // En un celular acostado con tres nombres queda tan poco que el cartel llega a los sombreros. A la cara, nunca: los 14 son el aire que la zona deja debajo del cartel.
      const justo = p.nombre === "acostado" && ganan.length === 3;
      expect(Math.min(...ys), quien).toBeGreaterThan(ganan.length > 3 || justo ? 0 : f.zona.y0 - 1);
      if (justo) for (const l of f.L.a) { const [x, y, z, r] = caraDePersona(l, f.L.tam, PISO_Y); expect(f.en(x, y + r, z + f.pared).y, quien).toBeGreaterThan(f.zona.y0 - 14 * p.u); }
    }
  });

  it("con el golpe se arrima sin que se vea un salto, y la coronada se ve grande", () => {
    for (const p of DEL_FINAL) for (const n of [2, 12, 40]) {
      const ancho = (golpe: number): number => { const f = laFiesta(p, n, [0], golpe), r = f.radios[0] as number, h = f.H.holes[0] as { x: number; y: number }; return f.en(h.x + r, r, h.y * f.hondo).x - f.en(h.x - r, r, h.y * f.hondo).x; };
      expect(ancho(1) / ancho(-1), `${p.nombre} ${n}`).toBeGreaterThan(1.06);
      for (let x = 0; x < 0.6; x += 1 / 60) expect(ancho(x + 1 / 60) / ancho(x), `${p.nombre} ${n} a ${x}`).toBeLessThan(1.02);
      expect(ancho(1), `${p.nombre} ${n}`).toBeGreaterThan(Math.min(p.w, p.h) * (p.nombre === "acostado" ? 0.055 : 0.08));
    }
  });

  it("la corona de la que ganó no le llega a la cara a nadie de atrás", () => {
    for (const p of DEL_FINAL) for (const n of CUANTOS) for (const [s] of quienesGanan(n).filter((g) => g.length === 1) as [number][]) {
      const f = laFiesta(p, n, [s], 5), h = f.H.holes[s] as { x: number; y: number }, r = f.radios[0] as number, z = h.y * f.hondo;
      const punta = f.en(h.x, ALTO_DE_CORONADA * r, z).y, izq = f.en(h.x - 0.7 * r, r, z).x, der = f.en(h.x + 0.7 * r, r, z).x, e = (1.6 * f.L.tam) / 56;
      const tapadas = f.L.a.filter((l) => {
        const y = PISO_Y + l.banca + 43 * e, c = f.en(l.x, y, l.z + f.pared), radio = f.en(l.x + 14 * e, y, l.z + f.pared).x - c.x;
        return l.z + f.pared < z && c.x + 0.3 * radio > izq && c.x - 0.3 * radio < der && punta < c.y + 0.55 * radio;
      });
      expect(tapadas, `${p.nombre} ${n}, agujero ${s}`).toEqual([]);
    }
  });
});

describe("el nombre de cada coronada, en la toma del final", () => {
  for (const p of DEL_FINAL) it(`${p.nombre}: con uno, dos o tres premios va cada uno al lado de su ranita, sin pisarse y casi nunca encima de una cara`, () => {
    const parado = p.h > p.w, m = 7 * p.u, ve = { x0: 4 + m, x1: p.w - 4 - m, y0: 82 + m, y1: p.h - (parado ? 118 : 106) - m };
    for (const n of [2, 5, 12, 40]) {
      const k = Math.min(SAPO_MAX, n), todos = Array.from({ length: k }, (_, s) => s);
      // Todos los grupos que pueden salir, en cualquier orden de premios. De a tres, uno de cada dos.
      const grupos = todos.flatMap((a) => [[a], ...todos.filter((b) => b !== a).flatMap((b) => [[a, b], ...todos.filter((c) => c !== a && c !== b && (a + b + c) % 2 === 0).map((c) => [a, b, c])])]);
      let sinNombre = 0, tapadas = 0, deTres = 0, confusas = 0;
      for (const ganan of grupos) {
        const f = laFiesta(p, n, ganan, -1), uno = ganan.length === 1, w = parado ? (uno ? 132 : 120) : p.ficha[0] * (uno ? 1.35 : 1), alto = parado ? 34 : p.ficha[1] * (uno ? 1.35 : 1);
        const ranas = ganan.map((s, i): Rect => { const h = f.H.holes[s] as { x: number; y: number }, r = f.radios[i] as number, z = h.y * f.hondo, a = f.en(h.x - r, 0, z), b = f.en(h.x + r, 0, z); return { x0: a.x, x1: b.x, y0: f.en(h.x, ALTO_DE_CORONADA * r, z).y, y1: a.y + 4 * p.u }; });
        const caras = f.L.a.map((l): Rect => { const [x, y, z, r] = caraDePersona(l, f.L.tam, PISO_Y), c = f.en(x, y, z + f.pared), q = f.en(x + r, y, z + f.pared).x - c.x; return { x0: c.x - q, x1: c.x + q, y0: c.y - q, y1: c.y + q }; });
        const van = acomodarFichas(ranas.map((rana) => ({ rana, w, alto })), 2 * m, ve, caras), quien = `${n} personas, ganan ${ganan.join(",")}`;
        van.forEach((v, i) => {
          if (ganan.length < 3) expect(v, quien).not.toBeNull();
          if (!v) { sinNombre++; return; }
          for (const o of [...van.filter((x, j): x is NonNullable<typeof x> => j !== i && x !== null), ...ranas.filter((_, j) => j !== i)]) expect(loQueTapa(v, o), quien).toBeLessThan(0.02);
          const tapa = Math.max(...caras.map((c) => loQueTapa(v, c)));
          if (uno) expect(tapa, quien).toBeLessThan(0.05);
          if (tapa > 0.25) tapadas++;
          if (seConfunde(v, ranas[i] as Rect, ranas.filter((_, j) => j !== i))) confusas++;
        });
        if (ganan.length === 3) deTres++;
      }
      expect(sinNombre, `${n}: sin nombre`).toBeLessThanOrEqual(deTres * 0.03);
      // En un celular acostado las caras son muy chicas contra una ficha que se lea.
      expect(tapadas, `${n}: tapadas`).toBeLessThanOrEqual(deTres * (p.nombre === "acostado" ? 1.1 : 0.75));
      // Y casi siempre queda más cerca de la suya que de otra: menos de una de cada cinco no lo logra, y a esa la señala su pico.
      expect(confusas, `${n}: junto a otra`).toBeLessThanOrEqual(deTres * 0.6);
    }
  });
});

describe("cada una en su lugar", () => {
  const todas = PANTALLAS.flatMap((p) => CUANTOS.concat(8, 13, 33, 90, 120).map((n) => ({ p, n, L: lugaresDe(n, p) })));

  it("en un celular ninguna ranita del piso se sienta donde pisa una persona, y con doscientas entran todas", () => {
    for (const parado of [true, false]) {
      const f = PILA[parado ? "parado" : "ancho"], todasLas = Array.from({ length: 200 }, (_, k) => lugarEnLaFuente(k, 200, (x, z) => pisoLibre(f.x + x * f.r, f.z + z * f.r, parado))).filter((l) => l.donde === "piso");
      expect(new Set(todasLas.map((l) => `${l.x} ${l.z}`)).size).toBe(200 - EN_EL_AGUA - EN_EL_BORDE);
      if (parado) for (const l of todasLas) for (const [x, z] of JUNTO_A_LA_PILA) expect(Math.hypot(f.x + l.x * f.r - x, f.z + l.z * f.r - z)).toBeGreaterThan(0.3);
    }
  });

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

  it("con la última argolla en el aire nadie pone cara de perder: quien espera hasta la corona festeja con todos", () => {
    const hace = (t: number, ultima: number, sale: number): string => quien(12, 3, momento(t, { ultima, adentro: t >= ultima ? ultima : -1 }), sale).hace;
    for (let t = 19; t < 20; t += 0.05) expect(hace(t, 20, 20.5)).not.toBe("asusta");
    for (let t = 20.2; t < 22; t += 0.05) expect(hace(t, 20, 20.5)).toBe("festeja");
    // Con un susto de antes, sí.
    expect(hace(10.2, 20, 10.5)).toBe("asusta");
  });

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
      expect(despues.banca).toBe(antes.banca);
    }
  });

  it("cuando su ranita salta a la fuente, su persona salta con ella y se queda", () => {
    const alto = Math.max(...Array.from({ length: 40 }, (_, k) => quien(40, 20, momento(1.2 + k * 0.02), 1.2).salta));
    expect(alto).toBeGreaterThan(0.1);
    expect(quien(40, 20, momento(3), 1.2)).toMatchObject({ salta: 0, ...(({ x, z }) => ({ x, z }))(quien(40, 20, momento(0))) });
  });

  it("con el golpe se agarra la cara, y la que se salva festeja recién cuando la argolla se va", () => {
    const L = lugaresDe(12, p), casi = (t: number): string => personaDelSapo(3, { de: L.de[3] as Lugar, a: L.a[3] as Lugar, tam: L.tam }, momento(t), undefined, [10]).hace;
    expect([casi(9.2), casi(9.5), casi(9.95), casi(10.3)]).toEqual(["mira", "asusta", "asusta", "alienta"]);
    expect([quien(12, 3, momento(9.5), 10).hace, quien(12, 3, momento(10.9), 10).hace]).toEqual(["asusta", "mira"]);
  });

  it("queda en penumbra cuando su ranita ya está en el agua, y todas vuelven a la luz cuando cae la última argolla", () => {
    expect(penumbraDelSapo(Infinity, momento(30))).toBe(0);
    expect(penumbraDelSapo(10, momento(10.6))).toBe(0);
    expect(penumbraDelSapo(10, momento(12))).toBeCloseTo(EN_PENUMBRA);
    expect(penumbraDelSapo(10, momento(20.5, { adentro: 20 }))).toBe(0);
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

/* ------------------------------------------------------------------ la fiesta de quien ganó, con pocas personas */

describe("con pocas personas, nadie desaparece detrás de quien ganó", () => {
  /** Los podios de la fiesta, la primera al medio, y el alto de cada uno, en las medidas del muñeco. */
  const podios = (k: number, parado: boolean): { x: number; y: number }[] => Array.from({ length: k }, (_, i) => ({ x: (i - (k - 1) / 2) * (parado ? 47 : 68), y: k === 1 ? 11 : 15 }));
  /** Qué parte de la cara se ve de cada una de las que no ganaron, con la cámara de la fiesta: de frente, un poco alta, y con el podio y el premio enteros. */
  const seVe = (p: Pantalla, n: number, ganan: readonly number[], corridas: boolean): number[] => {
    const parado = p.h > p.w, f = FIESTA[parado ? "parado" : "ancho"], u = f.alto / 56, L = lugaresDe(n, p), quedan = L.a.filter((_, i) => !ganan.includes(i)), van = alCostadoDeQuienGano(quedan, ganan.length, parado);
    const libre = parado ? { y: 0.16 * p.h, h: 0.42 * p.h } : { y: 0.16 * p.h, h: 0.48 * p.h }, sube = 0.16, mira = 121 / 2 - 11, separa = parado ? 47 : 68;
    const ve = Math.max((121 * p.h) / (libre.h * 0.97), ((ganan.length === 1 ? 74 : ganan.length * separa + 8) * p.h) / (p.w * 0.97)), lejos = ve / (2 * Math.tan(Math.PI / 12));
    const en = (x: number, y: number, z: number): { x: number; y: number; hondo: number; k: number } => {
      const alto = (y - mira) * Math.cos(sube) - z * Math.sin(sube), hondo = lejos - (y - mira) * Math.sin(sube) - z * Math.cos(sube), k = (p.h / 2 / Math.tan(Math.PI / 12)) / hondo;
      return { x: p.w / 2 + x * k, y: libre.y + libre.h / 2 - alto * k, hondo, k };
    };
    const caras = quedan.map((l, i) => { const q = (corridas && van[i]) || l, e = (1.62 * L.tam) / f.alto; return { ...en(q.x / u, (q.banca / u) + 43 * e, (q.z - f.z) / u), e }; });
    // Quien ganó tapa con su cuerpo, y arriba con los brazos y el premio.
    const tapan = podios(ganan.length, parado).map((o) => { const a = en(o.x, o.y + 90, 0), b = en(o.x, 0, 0); return { x0: a.x - 15 * a.k, x1: a.x + 15 * a.k, y0: a.y, y1: b.y }; });
    return caras.map((c, i) => {
      let ve = 0, hay = 0;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
        if (a * a + b * b > 9.5) continue;
        const x = c.x + (a / 3) * 8.4 * c.e * c.k, y = c.y + (b / 3) * 7.7 * c.e * c.k;
        hay++;
        if (x > 0 && x < p.w && y > 0 && y < p.h && !tapan.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1) && !caras.some((o, j) => j !== i && o.hondo < c.hondo && Math.hypot(x - o.x, y - o.y) < 13 * o.e * o.k)) ve++;
      }
      return ve / hay;
    });
  };
  for (const p of PANTALLAS) it(`${p.nombre}: de dos a seis personas, se ve la cara de todas`, () => {
    for (let n = 2; n <= 6; n++) for (let k = 1; k < n; k++) for (const ganan of [Array.from({ length: k }, (_, i) => i), Array.from({ length: k }, (_, i) => n - 1 - i)]) {
      const van = seVe(p, n, ganan, true);
      expect(Math.min(...van), `${n} personas, ganan ${ganan.join()}: ${van.map((x) => x.toFixed(2)).join(" ")}`).toBeGreaterThan(0.5);
    }
  });
});
