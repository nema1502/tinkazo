/**
 * Qué se toma de cada pieza del muñeco para su contorno (`contornos.mjs`), y las líneas que van a mano: los pliegues, las rayas y las
 * guardas, que a este tamaño se ven mejor como un trazo. `figuras-de-vinilo.mjs` guarda el resultado en `src/personajes/contornos.ts`.
 *
 * Los puntos se cuentan desde el centro de la cabeza o, los del cuerpo, desde la altura 20.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import "./importar-ts.mjs";
import { curvas, mirar, pedazos } from "./contornos.mjs";

const G = "../../src/games/tres/gente/";
const { Taller } = await import(`${G}malla.ts`), { moldearCuerpo } = await import(`${G}ropa.ts`), { craneo, moldearCabeza, CENTRO } = await import(`${G}cabeza.ts`), { moldearPelo } = await import(`${G}pelos.ts`);
const { PIEZAS, LLEVA } = await import("../../src/personajes/motor.ts"), { CON_CONTORNO } = await import("../../src/personajes/dibujos.ts");
const { HUESO, TINTA: M } = await import(`${G}cosas.ts`), { TINTA } = await import("../../src/personajes/paleta.ts");

const moldear = (hace, y = 0) => {
  const t = new Taller(0);
  t.cero = [0, y, 0];
  hace(t);
  return t;
};
const S = craneo("suave");
const laCabeza = (cual = "suave", orejas = true) => moldear((t) => moldearCabeza(t, craneo(cual), "alegre", orejas, ""), CENTRO);
const elPelo = (pelo, suelto = "nada") => moldear((t) => moldearPelo(t, S, pelo, suelto), CENTRO);
const laRopa = (cuerpo, detalle = "nada") => moldear((t) => moldearCuerpo(t, cuerpo, detalle, ""));
const esBrazo = (h) => (h >= HUESO.brazo && h < HUESO.pierna) || h === HUESO.dedo || h === HUESO.dedos, esPierna = (h) => h >= HUESO.pierna && h <= HUESO.pie + 3;
const solo = (t, va) => ({ pos: t.pos, dat: t.dat, idx: t.idx, va: (d, i) => va(d[4 * i], d[4 * i + 3]) });

/** La forma más grande que tienen esos colores en ese lugar. `vol` le da volumen, `par` la repite del otro lado y `fino` la deja solo para la grande. */
const forma = (tinta, de, donde = () => true, o = {}) => ({ tinta, de, donde, ...o });
/** Un trazo a mano: qué tan grueso es y por dónde pasa. */
const trazo = (tinta, ancho, v, o = {}) => ({ tinta, ancho, v, ...o });
/** Una forma a mano, con los dos costados iguales: solo el de la derecha. */
const pareja = (tinta, v, o = {}) => ({ tinta, v, parejo: true, ...o });

const PELO = [M.pelo, M.peloClaro], GORRO = [M.gorro, M.gorro2, M.tinta, M.cosa, M.peloSombra];
const suPelo = (abajo = -3.5, o = {}) => forma("pelo", PELO, (_x, y) => y > abajo, { vol: 1, tol: 0.5, ...o });
const VOL = { vol: 1 }, PAR = { par: 1 }, FINO = { fino: 1 };
/** Un zigzag entre dos alturas, de `-w` a `w`, siguiendo una curva. */
const zigzag = (n, w, y0, y1, cae = 0) => Array.from({ length: n + 1 }, (_, i) => { const x = -w + (2 * w * i) / n; return [x, (i % 2 ? y1 : y0) - cae * (1 - (x / w) ** 2)]; });
const recta = (w, y, cae = 0) => [[-w, y], [0, y - 2 * cae], [w, y]];

/** La llama de la gorra y de la remera, en pocas líneas gruesas: el cuello, la cabeza, la oreja, el lomo, las patas y la cola. */
const llama = (tinta, x, y, k, mira) => [[[0, 4.4], [0, 0.4]], [[0, 4.6], [-1.6, 4.5]], [[0.3, 5.4], [0.4, 6.1]], [[0.4, 0.5], [5.2, 0.5]], [[0, -0.4], [5.4, -0.4]], [[0, 0], [0, -4]], [[1.9, 0], [1.9, -4]], [[3.7, 0], [3.7, -4]], [[5.5, 0], [5.5, -4]], [[5.8, 0.8], [6.5, 1.7]]].map((v) => trazo(tinta, 1.5 * k, v.map(([a, b]) => [x + mira * k * (a - 2), y + k * b])));

/** Lo que cae por detrás de la cabeza y del cuerpo. */
const atras = (pelo, suelto, abajo, tol = 0.7) => ({ ...forma("peloSombra", PELO, (_x, y) => y < 6 && y > abajo, { tol, espejo: true }), suelta: true, molde: [pelo, suelto] });
const FIJA = { fijo: 1, vol: 1 }, DOS = { par: 1, fijo: 1 };

export const CABEZA = {
  ...Object.fromEntries(["recta", "suave", "redonda", "larga"].map((c) => [c, [{ ...forma("piel", [M.piel, M.pielSombra, M.rubor, M.peloClaro, M.tinta, M.peloSombra, M.blanco, M.lengua, M.destello], undefined, { vol: 1, espejo: true, tol: 0.15, fijo: 1 }), craneo: c }]])),
  nuca: [pareja("peloSombra", [[0, 3], [12.6, 4], [13, -4], [10.6, -10], [0, -10.4]])],
  "melena-": [atras("melena", "nada", -20)], "ondas-": [atras("ondas", "nada", -20)], "largo-": [atras("lana", "largo", -20)],
  // El que llega a la oreja termina parejo, un poco más arriba que el de los costados: así no le cuelga ninguna punta. En la grande sigue la nuca, como en cualquiera.
  "suelto-": [pareja("peloSombra", [[0, 4.4], [14.8, 6], [14.9, -5], [0, -5.4]])],
  bajo: [pareja("pelo", [[0, 7.8], [12.6, 8], [14.4, 6.6], [14.8, 1], [13.6, -1.8], [12.2, 1.2], [11.6, 3.6], [9, 5], [0, 5.3]])],
  suelto: [{ tinta: "pelo", v: [[13, 4.6], [15, 3], [15.5, -2.4], [14.9, -6.6], [11.9, -6.6], [11.6, -4.4], [12.4, -1.4], [11.6, 2], [9.4, 4.8]], ...PAR, vol: 1 }],
  largo: [{ tinta: "pelo", v: [[13, 4.6], [14.8, 3], [15, -6], [15.4, -16], [14, -21.4], [10.8, -20], [10.6, -10], [12.2, -3], [11.6, 2], [9.4, 4.8]], ...PAR, vol: 1 }],
  raya: [suPelo()], jopo: [suPelo()], puntas: [suPelo(undefined, { tol: 0.4 })], cortina: [suPelo(-16)], melena: [suPelo(-16)], ondas: [suPelo(-16)], flequillo: [suPelo(undefined, { tol: 0.36 })], alto: [suPelo()], revuelto: [suPelo(-6, { tol: 0.4 })],
  rulos: [
    ...[[13.3, 2.4], [12.6, 8.4], [9, 13], [3.2, 15.4]].map((p) => trazo("pelo", 7.4, [p], DOS)), trazo("pelo", 5, [[14, -1.4]], DOS),
    pareja("pelo", [[0, 17.6], [8.6, 16.8], [14.2, 10.6], [14.6, 1], [12.6, 0.4], [11.4, 4.6], [6, 7.4], [0, 7.2]], VOL), ...[[-8.6, 9.6], [-3, 12.6], [3, 9.8], [8.4, 11.6]].map(([x, y]) => trazo("peloSombra", 0.8, [[x - 2, y - 0.8], [x, y + 2.6], [x + 2, y - 0.8]], FINO)),
  ],
  mechon: [suPelo(), trazo("peloClaro", 0.9, [[-9.6, 6.6], [-7, 11.6], [-1.6, 13.6]], FINO), trazo("peloClaro", 0.9, [[-3.6, 8.6], [-1.4, 12.8], [3.6, 13.4]], FINO), trazo("peloClaro", 0.9, [[3.8, 8.8], [6.2, 12.4], [9.6, 9.6]], FINO)],
  trenzas: [
    ...[[13.4, 2.4], [14.4, -1.2], [14.6, -4.8], [14.4, -8.2]].map((p) => trazo("pelo", 5.4, [p], DOS)), trazo("pelo", 3.6, [[14.2, -14]], DOS), trazo("gorro2", 3.2, [[13.7, -11.2], [14.9, -11.2]], DOS),
    ...[[14, 0.6], [14.6, -3], [14.6, -6.5]].map(([x, y]) => trazo("peloSombra", 0.6, [[x - 2.1, y - 0.3], [x, y - 1], [x + 2.1, y + 0.5]], { ...PAR, fino: 1 })), suPelo(-1, { tol: 0.34 }),
  ],
  gorra: [forma("gorro", GORRO, (_x, y) => y > 5.6, VOL), forma("gorro2", [M.gorro2, M.tinta], (_x, y) => y > 5.9 && y < 17, { tol: 0.36 }), ...llama("tinta", 1, 11.2, 0.86, -1), pareja("gorro", [[0, 7], [11.6, 7.2], [14.4, 6.2], [11.6, 4], [0, 3.8]]), trazo("gorro2", 1, [[-14, 6.9], [0, 6.1], [14, 6.9]], { fijo: 1 })],
  reves: [trazo("gorro", 1.8, [[12.6, 5.6], [18, 5]], { fijo: 1 }), forma("gorro", GORRO, (x, y) => x < 15 && y > 5, VOL), forma("gorro2", [M.gorro2, M.peloSombra], (_x, y) => y < 13, { tol: 0.36 }), forma("peloSombra", [M.peloSombra])],
  sombrero: [
    pareja("gorro", [[0, 9.6], [13.4, 10], [21.8, 9.6], [18, 5.4], [9, 4.7], [0, 4.6]], FIJA), pareja("gorro", [[0, 19.2], [10, 19.2], [12.8, 17], [13.6, 9], [12, 7.7], [0, 7.4]], FIJA),
    pareja("gorro2", [[0, 11.4], [12.6, 11.6], [13.8, 11], [14, 8.4], [12.6, 7.9], [0, 7.6]], { fijo: 1 }), trazo("cosa", 1, zigzag(12, 12.4, 8.8, 10.4, -0.2), FINO),
  ],
  boina: [pareja("gorro2", [[0, 9.4], [13, 9.4], [16.8, 7.4], [16.4, 5], [13, 4.7], [0, 4.7]]), forma("gorro", [M.gorro], undefined, VOL)],
  chulo: [
    forma("gorro", [M.gorro, M.gorro2, M.tinta], (x, y) => x > 0 && y < 5 && y > -8, { ...PAR, vol: 1 }), trazo("gorro2", 1.2, [[13.2, -7.4], [13.2, -11], [12.7, -14.4]], PAR), trazo("gorro2", 4, [[12.7, -15.6]], PAR), trazo("gorro2", 1, [[13, 0], [13.4, -3.4]], { ...PAR, fino: 1 }),
    trazo("gorro2", 6.8, [[0, 16.8]], { fijo: 1 }), forma("gorro", GORRO, (_x, y) => y > 4.8 && y < 16.4, VOL), forma("gorro2", [M.gorro2, M.tinta], (_x, y) => y > 4.4 && y < 13, VOL), trazo("tinta", 1.2, zigzag(10, 12.4, 10.6, 7.6, 0)),
  ],
  lana: [
    pareja("gorro", [[0, 18], [8, 18], [14, 14.6], [14, 9], [0, 9]], FIJA), pareja("gorro2", [[0, 11.4], [13.4, 11.5], [16.4, 11], [16.4, 5.2], [13.4, 4.8], [0, 4.8]], FIJA),
    trazo("gorro", 0.5, [[0, 5.8], [0, 10.4]], FINO), trazo("gorro", 0.5, [[4.8, 5.8], [4.8, 10.4]], { ...PAR, fino: 1 }), trazo("gorro", 0.5, [[9.2, 5.8], [9.2, 10.4]], { ...PAR, fino: 1 }),
  ],
  vincha: [forma("pelo", [...PELO, M.gorro2, M.gorro], (x, y) => x < 13.6 && y > -3.5, VOL), forma("gorro", [M.gorro], (x) => x > 13, { vol: 1, tol: 0.36 }), forma("gorro2", [M.gorro2, M.gorro], (x) => x < 14.6), trazo("gorro", 0.8, zigzag(12, 12.6, 8.4, 6.6))],
  auriculares: [suPelo(), trazo("gorro", 2.8, [[-16.2, 0], [-16, 10.6], [-9.4, 17], [0, 17.8], [9.4, 17], [16, 10.6], [16.2, 0]], { fijo: 1 }), trazo("gorro", 5.2, [[16.4, 1.4], [16.4, -4.4]], DOS), trazo("tinta", 3.2, [[13.9, 1.6], [13.9, -4.6]], DOS), trazo("gorro2", 1.9, [[18.2, 0.4], [18.2, -3.4]], DOS)],
};

/** Una línea que sigue la caída del poncho, a esa altura. */
const deCaida = (y, w) => [-1, -0.8, -0.42, 0, 0.42, 0.8, 1].map((k) => { const a = Math.asin(k), baja = Math.min(1, Math.max(0, (27 - y) / 13)); return [k * w, y - 20 - baja * (2.6 * Math.cos(a) ** 1.6 - 1.6 * k * k)]; });
const PIE = { pie: 1 }, collar = (o = {}) => forma("ropa2", [M.ropa2], (_x, y) => y > 5.4, o);
const boton = (tinta, x, y, r) => trazo(tinta, 2 * r, [[x, y]]);

export const CUERPO = {
  tronco: [{ ...forma("ropa", null, undefined, { vol: 1, espejo: true }), molde: ["remera"] }],
  remera: [collar(), ...llama("ropa2", 0.4, -0.6, 1, -1), trazo("ropa2", 1.7, recta(7.9, -9.4, 0.1), PIE)],
  campera: [forma("ropa", null, undefined, { vol: 1, espejo: true, tol: 0.36 }), ...[-5.6, -0.9, 3.8].map((y) => trazo("ropaSombra", 0.6, recta(8.2, y, 0.3))), trazo("ropaSombra", 1, [[0, -9.4], [0, 5.4]]), collar({ vol: 1 }), boton("ropa2", 0, 6.2, 1.05)],
  buzo: [forma("ropa2", [M.ropa2], (_x, y) => y > 7), trazo("ropaSombra", 0.6, [[-5.4, -7.6], [-3.6, -1.6], [-3.6, -1.6], [3.6, -1.6], [3.6, -1.6], [5.4, -7.6]]), trazo("blanco", 0.85, [[2.1, 6.6], [2.3, 4.6], [2.2, 2.8]], PAR), trazo("ropa3", 1.2, [[2.2, 2.2], [2.2, 1.7]], PAR), trazo("ropa2", 2.2, recta(7.8, -9.2, 0.1), PIE)],
  camisa: [
    ...[2.9, 6.6].map((x) => trazo("ropa2", 0.8, [[x, -10], [x, 7.6]], PAR)), ...[-8, -4.2, -0.4, 3.4].map((y) => trazo("ropa2", 0.8, recta(8.4, y, 0.2))), trazo("ropa3", 0.85, [[2.9, 3.1], [2.9, -8.3]], PAR), trazo("ropa", 1.9, [[0, -10], [0, 6]]), ...[-3.2, 0.6, 4.2].map((y) => boton("ropa2", 0, y, 0.5)), pareja("ropa2", [[0, 9.6], [5, 9.8], [6.4, 8], [5, 3.6], [2.6, 4.4], [0.8, 7.2], [0, 7.4]]),
  ],
  saco: [pareja("ropa2", [[0, 10.4], [5, 10.4], [6.6, 8.4], [5.6, 6], [6.8, 4], [3, -1], [0, -5.4], [0, -5.4]]), pareja("blanco", [[0, 8.8], [3.8, 8.8], [3.6, 6], [0, -4.4], [0, -4.4]]), ...[[0.9, -1.4], [1.5, 0.7], [2.1, 2.8], [2.7, 4.9], [3.3, 7]].map(([w, y]) => trazo("ropa3", 1, recta(w, y))), boton("ropa2", 0, -5.4, 0.8), trazo("ropa2", 1.4, [[4, 1.9], [6, 1.9]])],
  poncho: [
    forma("ropa", null, undefined, { vol: 1, espejo: true, tol: 0.36 }), { ...forma("ropaSombra", [M.ropaSombra, M.blanco, M.ropa3, M.ropa2, M.ropa], (_x, y) => y < 1.4, { espejo: true, tol: 0.36 }), franja: [21.4, 12.9] },
    trazo("blanco", 1.7, zigzag(8, 14.2, 0.2, -3, 2.4)), trazo("ropa2", 1, deCaida(21.4, 13.9)), trazo("ropa2", 1, deCaida(16, 15)), trazo("ropa3", 0.9, deCaida(15.1, 15.1)), trazo("ropa2", 0.9, deCaida(14.2, 15.2)), collar(),
  ],
  tejido: [trazo("ropa3", 0.9, recta(7.8, 4.2, 0.1)), trazo("ropa2", 1.3, zigzag(8, 8.2, 2.2, -1.8)), trazo("ropa2", 0.9, recta(8.4, -4.2, 0.1)), trazo("ropa2", 0.9, recta(8.4, -6.6, 0.1)), collar(VOL), trazo("ropa2", 2.2, recta(7.8, -9.2, 0.1), PIE)],
  chalina: [trazo("ropaSombra", 0.7, [[0, -10], [0, 6]]), boton("ropaSombra", 2.6, -2.4, 0.95), boton("ropaSombra", 2.6, -6.6, 0.95), { tinta: "ropa2", v: [[-5.2, 7.4], [-2, 6.6], [-2.9, 1], [-2.8, -5.4], [-3.5, -7], [-4.5, -5.2], [-5.4, -7.2], [-6.3, -5.2], [-7.4, -7], [-7.9, -5], [-7.4, 1], [-7.9, 6.4]], vol: 1 }, ...[3.2, -0.4, -4].map((y) => trazo("ropa3", 1.3, [[-6.2, y], [-3.2, y + 0.3]])), forma("ropa2", [M.ropa2], (_x, y) => y > 4.6, VOL)],
  camara: [
    trazo("cosa2", 1.3, [[4.6, 0.6], [5.2, 4], [4.8, 8.4]], PAR), pareja("cosa", [[0, 1.4], [5.4, 1.5], [6.6, 0.9], [6.6, -5], [5.4, -5.8], [0, -5.8]]), trazo("cosa", 2, [[-1.6, 1.5], [1.6, 1.5]]), trazo("cosa2", 1.7, [[-5.2, -2], [5.2, -2]]), boton("blanco", 0, -2, 2.7), boton("tinta", 0, -2, 2), boton("blanco", -0.7, -1.2, 0.5),
  ],
  credencial: [trazo("cosa2", 1.1, [[0.6, 1.8], [2.6, 4.8], [4.8, 8]], PAR), { ...forma("blanco", [M.blanco, M.cosa, M.tinta], (_x, y) => y < 2, { espejo: true }), detalle: 1 }, trazo("cosa", 2.6, [[0, -1.6]], {}), trazo("tinta", 0.8, [[-1.4, -4.6], [1.4, -4.6]])],
  mochila: [trazo("cosa", 2.9, [[5.2, -7], [5.4, -2], [5.2, 3], [4.8, 8]], PAR), trazo("cosa2", 1.7, [[4.3, 0.4], [6.1, 0.4]], PAR)],
  piernas: [trazo("pantalon", 7.6, [[3.9, -8.4], [3.9, -12.6]], PAR), trazo("ropa2", 1.5, [[0.8, -15.8], [7.1, -15.8]], { ...PAR, fino: 1 }), { ...forma("zapato", [M.zapato, M.suela], (x) => x > 0, { par: 1, vol: 1 }), pierna: 1 }, trazo("suela", 1.7, [[1.2, -19.1], [6.7, -19.1]], PAR)],
};

/**
 * Una huella de todo lo que decide un contorno: las piezas del muñeco, cómo se siguen sus bordes, cómo se escriben y lo que va a mano. Va
 * escrita en `contornos.ts`: si algo de eso cambia y el contorno no, la de ahora es otra. Los puntos se redondean a un centésimo, para que
 * no dependa del último decimal de cada compu.
 */
export function huellaDeLosMoldes() {
  const h = createHash("sha256").update(JSON.stringify([Object.entries(TINTA).sort(), CON_CONTORNO])), suma = ({ pos, dat, idx }) => h.update(`${Array.from(pos, (v) => Math.round(v * 100) || 0)};${dat};${idx}\n`);
  for (const guion of ["contornos", "contornos-piezas", "contornos-texto"]) h.update(readFileSync(new URL(`${guion}.mjs`, import.meta.url), "utf8").replaceAll("\r", ""));
  for (const cual of PIEZAS.cabezas) suma(laCabeza(cual));
  for (const pelo of PIEZAS.pelos) for (const suelto of ["nada", "suelto", "largo"]) suma(elPelo(pelo, suelto));
  for (const cuerpo of PIEZAS.cuerpos) for (const detalle of LLEVA[cuerpo] ?? ["nada"]) suma(laRopa(cuerpo, detalle));
  return h.digest("hex").slice(0, 16);
}

/** Cada pieza con sus formas ya en pocas curvas: `{ tinta, vol, par, fino, pie, ancho, parejo, v, z }`. */
export function sacarContornos(avisa = () => undefined) {
  const cabeza = laCabeza(), liso = laRopa("remera"), salida = {};
  const poner = (nombre, partes, y0, moldes, tapa) => {
    const vistas = new Map(), mira = (llave, f) => vistas.get(llave) ?? vistas.set(llave, f()).get(llave);
    salida[nombre] = partes.map((p, i) => {
      if (p.v) return { ...p, v: p.v, z: p.z };
      const vista = mira(JSON.stringify([p.molde, p.craneo, p.suelta, p.detalle, p.pierna, !p.de]), () => {
        if (p.craneo) { const t = laCabeza(p.craneo, false); return mirar([solo(t, (h, c) => h === HUESO.cabeza && c !== M.peloClaro)]); }
        if (y0 === CENTRO) return mirar([elPelo(...(p.molde ?? [nombre]))], p.suelta ? [] : [cabeza, liso]);
        const t = p.detalle ? laRopa("buzo", nombre) : p.pierna ? liso : laRopa(p.molde?.[0] ?? nombre);
        if (p.pierna) return mirar([solo(t, (h) => esPierna(h))]);
        return mirar([solo(t, (h, c) => !esBrazo(h) && !esPierna(h) && c !== M.piel && c !== M.pantalon)]);
      });
      const es = (q, x, y) => q >= 0 && (!p.de || p.de.includes(q)) && p.donde(x / 12 - 28, (864 - y) / 12 - 2 - y0) && !(p.franja && y0 !== CENTRO && !enFranja(x / 12 - 28, (864 - y) / 12 - 2, p.franja[0]));
      const [grande] = pedazos(vista, es, 0.3);
      if (!grande) throw new Error(`${nombre} ${i}: no hay nada de ese color`);
      const c = curvas(grande, p);
      avisa(nombre, i, c);
      return { ...p, v: c.v.map(([x, y]) => [x, y - y0]), parejo: c.parejo, z: grande.z };
    });
  };
  const enFranja = (x, y, alto) => { const k = Math.min(1, Math.abs(x) / 14), baja = Math.min(1, (27 - alto) / 13); return y < alto - baja * (2.6 * (1 - k * k) ** 0.8 - 1.6 * k * k); };
  for (const [n, partes] of Object.entries(CABEZA)) poner(n, partes, CENTRO);
  for (const [n, partes] of Object.entries(CUERPO)) poner(n, partes, 20);
  return Object.fromEntries(CON_CONTORNO.split(" ").map((n) => [n, salida[n]]));
}
export { TINTA };
