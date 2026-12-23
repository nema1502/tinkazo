/**
 * La cara de la gente: ojos redondos con su brillo, cejas arqueadas, nariz de botón, la boca de cada gesto y los lentes. Qué ojos y qué
 * boca le tocan a cada uno sale de la lista (`CARAS`), así que quien sonríe con los dientes en la lista sonríe igual acá.
 */
import { CARAS, NOMBRES } from "../../../personajes/dibujos";
import type { Craneo } from "./cabeza";
import { HUESO, TINTA } from "./cosas";
import { alFrente, bulto, girada, LADOS, parejo, pot, TAU, tubo, type Forma, type P3, type Taller } from "./malla";

/** Los cortes de una pieza de cerca, y los de lejos y muy lejos, que acá se dicen justos para que nada se deforme. */
const cortes = (t: Taller, cerca: number, lejos: number, muyLejos = lejos): number | readonly number[] => (t.fino ? cerca : parejo(t.nivel < 2 ? lejos : muyLejos));

/** Cuánto más gruesa va una línea según desde dónde se mira: a cuarenta píxeles de alto, una sonrisa fina no se ve. */
const trazoDe = (t: Taller): number => [1, 1.4, 3][t.nivel]!;
/** Un punto apoyado en la cara, `sale` más afuera. */
const enLaCara = (s: Craneo, x: number, y: number, sale = 0): P3 => [x, y, alFrente(s, x, y) + sale];
/** Una gota apoyada en la cara: redonda en el borde y alta en el medio. */
export const gota = (s: Craneo, x: number, y: number, rx: number, ry: number, alto: number, sale = 0.04): Forma => (u, v) => {
  const k = 1 - v;
  return enLaCara(s, x + rx * k * Math.sin(TAU * u), y - ry * k * Math.cos(TAU * u), sale + alto * Math.sqrt(1 - k * k));
};
/** Un trazo de pincel sobre la cara: por dónde pasa y qué tan grueso es en cada punto. */
const trazo = (s: Craneo, puntos: readonly (readonly [x: number, y: number, r: number])[], sale = 0.1, chato = 0.7): Forma => tubo(puntos.map(([x, y, r]) => [...enLaCara(s, x, y, sale), r] as const), chato, 0.06);

/** Las bocas: medio ancho, altura, cuánto suben las puntas y cuánto se abre. */
const BOCAS: Readonly<Record<string, readonly [ancho: number, y: number, sube: number, abre: number]>> = {
  sonrisa: [3.1, -7.5, 1.15, 0], cerrada: [3.6, -7.5, 1.45, 0], chica: [2.3, -7.4, 0.7, 0], triste: [2.7, -6.9, -1, 0], amplia: [3.5, -6.9, 1.15, 1.5], dientes: [3.7, -6.7, 1.05, 2], risa: [3.9, -6.3, 0.95, 3.4], redonda: [1.7, -6.3, 0, 2.9],
};
function moldearBoca(t: Taller, s: Craneo, cual: string, pintados: boolean): void {
  const [ancho, y0, sube, abre] = BOCAS[cual] ?? BOCAS.sonrisa!;
  // El borde de arriba de la boca, y el de abajo cuando se abre.
  const arriba = (k: number): number => y0 + sube * Math.abs(k) ** 1.7, abajo = (k: number): number => arriba(k) - abre * (1 - k * k) ** 0.55;
  const entre = (de: (k: number) => number, a: (k: number) => number, w: number, sale: number): Forma => (u, v) => { const k = (2 * u - 1) * w; return enLaCara(s, k * ancho, de(k) + (a(k) - de(k)) * v, sale); };
  const labio = (de: (k: number) => number, corre: number, gruesos: readonly number[], sale: number): Forma => trazo(s, gruesos.map((r, i) => { const k = (2 * i) / (gruesos.length - 1) - 1; return [k * ancho, de(k) + corre * (1 - k * k), r] as const; }), sale, 0.8);
  if (abre) {
    t.tinta = TINTA.tinta;
    t.superficie(entre(abajo, arriba, 0.97, 0.1), cortes(t, 10, 6, 4), cortes(t, 2, 1));
    if (abre > 2.5 && t.fino) { t.tinta = TINTA.rubor; t.superficie(entre(abajo, (k) => abajo(k) + abre * 0.42 * (1 - k * k), 0.62, 0.2), 6, 1); }
    if (cual !== "redonda") { t.tinta = TINTA.blanco; t.superficie(entre((k) => Math.max(abajo(k) + 0.1, arriba(k) - 1.25 * (1 - k ** 4)), arriba, 0.9, 0.24), cortes(t, 10, 6, 4), cortes(t, 1, 1)); }
  }
  // Los labios pintados tienen cuerpo. Sin pintar, la boca abierta lleva un borde fino y la cerrada es un solo trazo.
  const g = (pintados ? 1 : 0.55) * (t.nivel > 1 ? 1.6 : 1), [vuelta, pasos] = t.fino ? (pintados ? [6, 14] : [4, 9]) : [4, 4];
  t.tinta = pintados ? TINTA.lengua : TINTA.pielSombra;
  if (abre || pintados) {
    if (pintados && t.nivel < 2) t.superficie(labio(arriba, (abre ? 0.28 : 0.34) * g, [0.1, 0.34, 0.5, 0.42, 0.5, 0.34, 0.1].map((r) => r * g), 0.2), vuelta, pasos);
    t.superficie(labio(abre ? abajo : arriba, (abre ? -0.22 : -0.52) * g, [0.1, 0.42, 0.66, 0.74, 0.66, 0.42, 0.1].map((r) => r * g), 0.2), vuelta, pasos);
  }
  if (abre || (pintados && !t.fino)) return;
  t.tinta = t.fino ? TINTA.peloSombra : TINTA.tinta;
  const r = (pintados ? 0.13 : 0.24) * trazoDe(t);
  t.superficie(trazo(s, [-1, -0.6, 0, 0.6, 1].map((k) => [k * (ancho + 0.35), arriba(k) + (Math.abs(k) === 1 ? 0.12 : -0.04), r] as const), pintados ? 0.68 : t.nivel > 1 ? 0.25 : 0.42), cortes(t, 5, 3), cortes(t, 10, 6, 4));
}

/** Un ojo: abierto, con su brillo y sus pestañas, con el párpado bajo o riéndose. */
function moldearOjo(t: Taller, s: Craneo, l: 1 | -1, cerrado: "" | "parpado" | "feliz", largas: boolean, mira = 0, grande = 1): void {
  const x = 5.4 * l, y = 0.7, rx = 2.2 * grande, ry = 2.5 * grande;
  t.tinta = TINTA.tinta;
  if (cerrado) {
    // El párpado que baja es un arco hacia abajo, y el ojo que se ríe, uno hacia arriba.
    const c = cerrado === "feliz" ? -1 : 1, base = y - 0.2 - (c < 0 ? 0.7 : 0);
    t.superficie(trazo(s, [[x - 2.4 * l, base, 0.2], [x - 1.3 * l, base - 0.95 * c, 0.36], [x + 0.5 * l, base - 1.1 * c, 0.4], [x + 2.1 * l, base - 0.1 * c, 0.3], ...(largas ? [[x + 3.1 * l, base + 0.75, 0.1]] as const : [])].map(([a, b, r]) => [a!, b!, r! * trazoDe(t)] as const)), t.fino ? 4 : 3, t.fino ? 8 : 4);
    return;
  }
  const bola = (px: number, py: number): number => 0.6 * Math.sqrt(Math.max(0, 1 - ((px - x) / rx) ** 2 - ((py - y) / ry) ** 2));
  const encima = (cx: number, cy: number, a: number, b: number, sale: number): Forma => (u, v) => { const px = cx + a * (1 - v) * Math.sin(TAU * u), py = cy - b * (1 - v) * Math.cos(TAU * u); return enLaCara(s, px, py, 0.05 + bola(px, py) + sale); };
  t.superficie(gota(s, x, y, rx, ry, 0.6), cortes(t, 16, 9, 6), cortes(t, 3, 2, 1));
  // El castaño de abajo y los dos brillos.
  t.tinta = TINTA.destello;
  if (t.nivel < 2) t.superficie(t.fino ? encima(x + mira, y - 1.05, 1.45, 1.25, 0.07) : encima(x + mira, y - 1.3, 1.3, 0.95, 0.07), cortes(t, 12, 7), cortes(t, 2, 1));
  t.tinta = TINTA.tinta;
  if (t.fino) t.superficie(encima(x + mira, y - 0.45, 1.15, 1.2, 0.1), 12, 2);
  t.tinta = TINTA.blanco;
  t.superficie(encima(x - 0.62 + mira, y + 1.12, 0.8, 0.95, 0.13), cortes(t, 10, 6, 4), cortes(t, 2, 1));
  if (!t.fino) return;
  t.superficie(encima(x + 0.85 + mira * 0.5, y - 0.95, 0.36, 0.42, 0.15), 7, 1);
  // La línea de arriba. Con pestañas largas termina en punta hacia afuera.
  t.tinta = TINTA.tinta;
  if (!largas) return t.superficie(trazo(s, [[x - 2.3 * l, y + 0.6, 0.12], [x - 1.5 * l, y + 2, 0.3], [x + 0.1 * l, y + 2.65, 0.36], [x + 1.7 * l, y + 2, 0.3], [x + 2.4 * l, y + 0.7, 0.12]].map(([a, b, r]) => [x + (a! - x) * grande, y + (b! - y) * grande, r!] as const), 0.25), 4, 8);
  t.superficie(trazo(s, [[x - 2.35 * l, y + 0.3, 0.14], [x - 1.55 * l, y + 1.95, 0.32], [x + 0.2 * l, y + 2.7, 0.4], [x + 1.8 * l, y + 1.95, 0.4], [x + 2.6 * l, y + 1.25, 0.32], [x + 3.6 * l, y + 1.7, 0.08]], 0.25), 5, 11);
  t.superficie(trazo(s, [[x + 1.5 * l, y + 2.2, 0.22], [x + 2.4 * l, y + 2.75, 0.17], [x + 3 * l, y + 3.2, 0.05]], 0.25), 4, 4);
}

/** Un juego de ojos o una boca. `dibujado` es el de la lista, por su nombre o su lugar, y `suma`, lo que lleva esa cara de más. */
export function moldearRasgo(t: Taller, s: Craneo, deOjos: boolean, dibujado: string, suma: string): void {
  const cual = NOMBRES[deOjos ? "ojos" : "bocas"]?.split(" ")[+dibujado] ?? dibujado;
  if (!deOjos) return moldearBoca(t, s, cual === "amplia" && suma.includes("serena") ? "cerrada" : cual, suma.includes("labios"));
  for (const l of LADOS) moldearOjo(t, s, l, cual === "serenos" ? "parpado" : cual === "felices" ? "feliz" : "", suma.includes("pestañas"), cual === "costado" ? 0.5 : 0, cual === "grandes" ? 1.14 : cual === "firmes" ? 0.92 : cual === "detras" ? 0.86 : 1);
}

/** Los lentes puestos: redondos, cuadrados de puntas suaves o de sol, con sus patillas. */
export function moldearLentes(t: Taller, s: Craneo, cara: string): void {
  const puestos = CARAS[cara]?.split(" ")[2];
  if (!puestos) return;
  const cual = NOMBRES.lentes?.split(" ")[+puestos], cuadrado = cual === "cuadrados", sol = cual === "sol", rx = sol ? 4 : 3.55, ry = sol ? 2.9 : cuadrado ? 3 : 3.45, k = cuadrado ? 0.5 : sol ? 0.72 : 1;
  t.huesos = HUESO.cabeza;
  // Un plano apenas curvo, delante de los ojos.
  const z = (x: number): number => alFrente(s, 0, 0.7) + 0.9 - 0.022 * x * x;
  for (const l of LADOS) {
    const x = 5.35 * l, y = 0.75, en = (a: number, m: number): [number, number] => [x + rx * m * pot(Math.sin(a), k), y - ry * m * pot(Math.cos(a), k)];
    if (sol) {
      t.tinta = TINTA.tinta;
      t.superficie((u, v) => { const [px, py] = en(TAU * u, 1 - v); return [px, py, z(px) + 0.5 * Math.sqrt(1 - (1 - v) ** 2)]; }, cortes(t, 18, 9, 6), cortes(t, 3, 2, 1));
      t.tinta = TINTA.blanco;
      if (t.fino) t.superficie(girada(bulto([x - 1.5, y + 1.1, z(x - 1.5) + 0.42], [0.95, 0.3, 0.14]), 2, 24, [x - 1.5, y + 1.1, 0]), 10, 4);
    }
    t.tinta = sol ? TINTA.peloSombra : TINTA.tinta;
    t.superficie((u, v) => { const a = TAU * u, g = TAU * v, [px, py] = en(a, 1 + (0.4 * Math.cos(g)) / rx); return [px, py, z(px) + 0.42 * Math.sin(g) + 0.1]; }, cortes(t, 20, 9, 7), cortes(t, 4, 3));
  }
  t.tinta = sol ? TINTA.peloSombra : TINTA.tinta;
  t.superficie(tubo([[-1.95, 1.3, z(1.9), 0.34], [-0.8, 1.9, z(0) + 0.25, 0.34], [0.8, 1.9, z(0) + 0.25, 0.34], [1.95, 1.3, z(1.9), 0.34]], 1, 0.05), cortes(t, 5, 3), cortes(t, 5, 2, 1));
  // Las patillas rodean la cabeza y se pierden atrás de la oreja.
  const borde = 5.35 + rx;
  for (const l of LADOS) t.superficie(tubo([[(borde - 0.2) * l, 1.5, z(borde), 0.36], [11.4 * l, 1.6, 8.2, 0.34], [13.5 * l, 1.5, 3.8, 0.34], [14.2 * l, 1.1, 0, 0.34], [13.7 * l, 0, -2.6, 0.24]], 1, 0.05), cortes(t, 5, 3), cortes(t, 7, 3, 2));
}

/** Las cejas arqueadas y la nariz redonda, que no cambian con el gesto. */
export function moldearRasgosFijos(t: Taller, s: Craneo): void {
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.peloClaro;
  for (const l of LADOS) t.superficie(trazo(s, [[2.5 * l, 5.75, 0.36], [4.1 * l, 6.2, 0.48], [5.8 * l, 6.3, 0.44], [7.5 * l, 5.65, 0.32], [8.8 * l, 4.6, 0.1]], 0.12, 0.6), t.fino ? 4 : 3, t.fino ? 7 : 3);
  t.tinta = TINTA.piel;
  const z = alFrente(s, 0, -3);
  t.superficie(bulto([0, -2.95, z], [1.75, 1.15, 1.2], 0.95), t.fino ? 11 : 6, t.fino ? 5 : 3);
  if (!t.fino) return;
  for (const l of LADOS) t.superficie(bulto([1.35 * l, -3.2, z - 0.15], [0.75, 0.68, 0.75]), 6, 3);
  t.tinta = TINTA.pielSombra;
  for (const l of LADOS) t.superficie(bulto([0.75 * l, -3.88, z + 0.3], [0.45, 0.22, 0.4]), 5, 2);
}

