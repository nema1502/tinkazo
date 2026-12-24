import type { AcordeId } from "../sonidos/carrera";

/**
 * La pieza que acompaña todo el sorteo (#852): la herramienta, la espera, la entrada al juego, el festejo y el resultado.
 *
 * Es una sola música en la menor pentatónica, la misma escala de los juegos y de sus efectos, al mismo pulso con el que arranca la
 * música del juego: por eso el paso de una a otra cae en el compás. Acá están solo las partituras, en datos: qué instrumento toca en
 * cada semicorchea. Se tocan una vez con los instrumentos de la casa y quedan grabadas en la memoria (`grabar.ts`), así que
 * acompañar no le cuesta nada al aparato mientras corre un juego.
 *
 * El compás es de dos por cuatro: ocho semicorcheas. Una frase son cuatro compases, ocho pulsos.
 */

/** Las muestras por segundo de lo grabado: la mitad que el parlante, alcanza para estos instrumentos y ocupa la mitad de memoria. */
export const FRECUENCIA = 24_000;
/** Las muestras de un pulso: un número entero y múltiplo de cuatro, para que los bucles cierren justo. */
export const MUESTRAS_POR_PULSO = 13_092;
/** Un pulso, en segundos: 110 por minuto. */
export const PULSO = MUESTRAS_POR_PULSO / FRECUENCIA;
export const PULSOS_POR_COMPAS = 2;
export const PULSOS_POR_FRASE = 8;
export const PASOS_POR_COMPAS = 8;
export const COMPAS = PULSO * PULSOS_POR_COMPAS;

/** Los grados de la zampoña que se graban: del la de 440 para arriba, en la pentatónica. */
export const GRADOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** Un instrumento de la paleta, por su nombre. */
export type Voz =
  | "bombo" | "kick" | "palmas" | "platillo" | "chajchas" | "chaj"
  | `charango-${AcordeId}-${"baja" | "sube"}`
  | `cana-${number}` | `cana-${number}-larga`
  | `cuerda-${number}` | `bajo-${AcordeId}`;

/** Una nota de la partitura: en qué semicorchea entra, con qué, cuán fuerte y a qué lado (de -1 a 1). */
export interface Nota {
  readonly paso: number;
  readonly voz: Voz;
  readonly v: number;
  readonly pan?: number;
}

export interface Parte {
  readonly compases: number;
  /** El compás desde donde se repite. Sin esto, desde el principio. */
  readonly vuelveA?: number;
  /** A cuántos dB queda, medida en promedio: es lo que deja parejas las partes entre sí. */
  readonly nivel: number;
  readonly notas: readonly Nota[];
}

const VUELTA_A: readonly AcordeId[] = ["AM", "AM", "C", "G", "AM", "G", "EM", "AM"];
const VUELTA_B: readonly AcordeId[] = ["C", "G", "AM", "AM", "C", "G", "EM", "AM"];

/* Las melodías, un renglón por compás: un número es un grado de la escala y un punto, que la nota de antes sigue. */
const CANTO = ["5.565.3.", "3.343.5.", "6.676.4.", "4.434.2.", "5.565.7.", "7.676.4.", "3.343.2.", "5.5.5..."];
const CONTESTA = ["8.....6.", "........", "6.7.8...", "7.......", "8.8.6.5.", "7...4...", "3.5.3...", "5......."];
const FIESTA = ["8.898.6.", "6.656.5.", "7.797.4.", "5.5.5.3.", "8.898.6.", "6.676.8.", "7.676.4.", "5...5..."];

const letra = (c: string | undefined): number => (c === undefined || c === "." ? -1 : Number.parseInt(c, 36));

function melodia(renglones: readonly string[], desdeCompas: number, v: number, mas = 0, pan = 0.35): Nota[] {
  const todo = renglones.join(""), salida: Nota[] = [];
  for (let i = 0; i < todo.length; i++) {
    const g = letra(todo[i]);
    if (g < 0) continue;
    let dura = 1;
    while (dura < 6 && todo[i + dura] === ".") dura++;
    // Dos cañas que se contestan, una a cada lado, como tocan los sikuris.
    const lado = Math.floor(i / PASOS_POR_COMPAS) % 2 === 0 ? -pan : pan;
    salida.push({ paso: desdeCompas * PASOS_POR_COMPAS + i, voz: dura >= 4 ? `cana-${g + mas}-larga` : `cana-${g + mas}`, v, pan: lado });
  }
  return salida;
}

/** Un compás de huayno: larga, corta, corta. `fuerza` baja o sube todo; `aire` saca el segundo rasgueo de algunos pulsos. */
function huayno(compas: number, acorde: AcordeId, fuerza: number, aire: boolean): Nota[] {
  const p = compas * PASOS_POR_COMPAS, salida: Nota[] = [];
  for (const pulso of [0, 4]) {
    salida.push({ paso: p + pulso, voz: `charango-${acorde}-baja`, v: fuerza, pan: -0.12 });
    if (!(aire && pulso === 4)) salida.push({ paso: p + pulso + 2, voz: `charango-${acorde}-baja`, v: 0.55 * fuerza, pan: -0.12 });
    salida.push({ paso: p + pulso + 3, voz: `charango-${acorde}-sube`, v: 0.48 * fuerza, pan: -0.12 });
  }
  return salida;
}

const golpes = (compas: number, dibujo: string, voz: Voz, v: number, pan = 0): Nota[] =>
  [...dibujo].flatMap((c, i) => (c === "." ? [] : [{ paso: compas * PASOS_POR_COMPAS + i, voz, v: v * (c === "X" ? 1 : c === "x" ? 0.62 : 0.36), pan }]));

/**
 * La espera: treinta y dos compases con cuatro vueltas distintas, para mover la cabeza. Al final de la segunda y de la cuarta, la
 * sorpresa: todo se corta en el uno y contestan las palmas. La primera es la presentación, sin melodía, y suena una sola vez: si la
 * espera es más larga que la pieza, se repiten las otras tres y el final nunca queda vacío.
 */
function espera(): Parte {
  const notas: Nota[] = [];
  for (let c = 0; c < 32; c++) {
    const vuelta = Math.floor(c / 8), enVuelta = c % 8, corte = c === 15 || c === 31;
    const acorde = (vuelta === 1 || vuelta === 3 ? VUELTA_B : VUELTA_A)[enVuelta] as AcordeId;
    if (corte) {
      notas.push(...golpes(c, "X.......", "bombo", 1), { paso: c * 8, voz: "charango-AM-baja", v: 1 }, { paso: c * 8, voz: "platillo", v: 0.35 }, ...golpes(c, "..x.xxX.", "palmas", 1.25));
      continue;
    }
    notas.push(...huayno(c, acorde, vuelta === 0 ? 0.85 : 1, vuelta === 0 && enVuelta % 2 === 1));
    notas.push(...golpes(c, enVuelta % 4 === 3 ? "X..xx.x." : "X.....x.", "bombo", 0.9));
    notas.push(...golpes(c, "X.....x.", `bajo-${acorde}`, 0.8));
    notas.push(...golpes(c, enVuelta === 7 ? "x.x.xxxx" : "..x...x.", "chajchas", 0.6, 0.4));
    if (vuelta > 0) notas.push(...golpes(c, enVuelta === 3 ? "....X.xx" : "....X...", "palmas", 0.8, -0.1));
  }
  notas.push(...melodia(CONTESTA.slice(0, 7), 8, 0.62), ...melodia(CANTO, 16, 0.8), ...melodia(CANTO.slice(0, 7), 24, 0.72), ...melodia(CONTESTA.slice(0, 7), 24, 0.4, 0, -0.5));
  return { compases: 32, vuelveA: 8, nivel: -28, notas };
}

/**
 * Lo que se suma encima cuando falta poco y al entrar al juego: el bombo en cada pulso, las chajchas parejas y más palmas. Mide ocho
 * compases, y en el último para: así cae siempre en los cortes de la espera, que se repite cada veinticuatro, y la sorpresa se oye.
 */
function arriba(): Parte {
  const notas: Nota[] = [];
  for (let c = 0; c < 8; c++) {
    if (c === 7) {
      notas.push(...golpes(c, "X.......", "kick", 1), ...golpes(c, "....xxxX", "bombo", 0.8));
      continue;
    }
    notas.push(...golpes(c, "X...X...", "kick", 0.95), ...golpes(c, "..X...X.", "chaj", 0.9, 0.3), ...golpes(c, "xo.oxo.o", "chaj", 0.42, -0.3));
    if (c % 2 === 1) notas.push(...golpes(c, "....x..x", "palmas", 0.7, 0.2));
    if (c % 4 === 3) notas.push(...golpes(c, "....x.xX", "bombo", 0.7));
  }
  return { compases: 8, nivel: -31, notas };
}

/** El festejo, y lo que queda sonando con el resultado a la vista. */
function fiesta(): Parte {
  const notas: Nota[] = [{ paso: 0, voz: "platillo", v: 0.7 }];
  for (let c = 0; c < 16; c++) {
    const e = c % 8, acorde = (c < 8 ? ["AM", "AM", "G", "AM", "AM", "C", "G", "AM"] : VUELTA_B)[e] as AcordeId;
    notas.push(...huayno(c, acorde, 1, false), ...golpes(c, e === 7 ? "X.x.X.xX" : "X..xX.x.", "bombo", 0.95), ...golpes(c, "X.....x.", `bajo-${acorde}`, 0.9));
    notas.push(...golpes(c, "X...X...", "kick", 0.5), ...golpes(c, e % 4 === 3 ? "..X.X.XX" : "..X...X.", "palmas", 0.8), ...golpes(c, "xoxoxoxo", "chajchas", 0.45, 0.35));
  }
  notas.push(...melodia(FIESTA, 0, 0.85), ...melodia(CANTO, 8, 0.85), ...melodia(CONTESTA, 8, 0.45, 0, -0.5));
  return { compases: 16, nivel: -26, notas };
}

/** La herramienta: el charango punteado, apenas un bombo y mucho aire. De fondo, para media hora. */
function suave(): Parte {
  const notas: Nota[] = [], punteo: Readonly<Record<AcordeId, string>> = { AM: "0.2.3.5.", C: "1.3.4.6.", G: "2.4.5.7.", EM: "3.4.5.7." };
  for (let c = 0; c < 16; c++) {
    const acorde = (c < 8 ? VUELTA_A : VUELTA_B)[c % 8] as AcordeId, dibujo = punteo[acorde];
    [...dibujo].forEach((ch, i) => {
      const g = letra(ch);
      if (g >= 0) notas.push({ paso: c * 8 + i, voz: `cuerda-${c % 4 === 3 && i === 6 ? g - 2 : g}`, v: i === 0 ? 0.9 : 0.62, pan: i % 4 === 0 ? -0.25 : 0.25 });
    });
    notas.push(...golpes(c, "X.......", `bajo-${acorde}`, 0.7), ...golpes(c, c % 2 === 0 ? "x......." : "x.....o.", "bombo", 0.55), ...golpes(c, "....o...", "chajchas", 0.6, 0.4));
  }
  return { compases: 16, nivel: -36, notas };
}

/** Las frases de caña que entran cada tanto sobre la suave, nunca la misma dos veces seguidas: así no se repite igual. */
const FRASES: readonly (readonly string[])[] = [
  ["5...6.5.", "3.......", "6...7.6.", "4.......", "5.......", "7...6.4.", "3...2...", "5......."],
  ["........", "3.5.6...", "8.......", "7.......", "....5.6.", "7.6.4...", "3.......", "........"],
  ["8.....6.", "5.......", "........", "4.5.7...", "8.......", "........", "3.4.3...", "2......."],
  ["........", "5.......", "6.......", "7...4...", "5...3...", "........", "3...5...", "5......."],
];

export type NombreDeParte = "suave" | "espera" | "arriba" | "fiesta";
export const PARTES: Readonly<Record<NombreDeParte, Parte>> = { suave: suave(), espera: espera(), arriba: arriba(), fiesta: fiesta() };

export const FRASES_SUAVES: readonly Parte[] = FRASES.map((f) => ({ compases: 8, nivel: -40, notas: melodia(f, 0, 0.7, 0, 0.4) }));

/**
 * Lo que queda cuando el juego calla la banda, antes de quien gana y cuando mira el guajojó: apenas unas semillas que tiemblan y un
 * latido. Se siente el vacío, y nadie cree que se cortó el sonido.
 */
export const HILO: Parte = { compases: 1, nivel: -40, notas: [...golpes(0, "xoxoxoxo", "chaj", 1, 0.2), ...golpes(0, "x..x....", "bombo", 0.5)] };

/** El golpe de quien gana, para cuando la música del juego no lo toca: lo mismo que se oye siempre, en datos. */
export const GOLPE: Parte = {
  compases: 2, nivel: -27, notas: [
    { paso: 0, voz: "bombo", v: 1.4 }, { paso: 0, voz: "kick", v: 1 }, { paso: 0, voz: "platillo", v: 1 }, { paso: 0, voz: "cana-10-larga", v: 1.1, pan: -0.3 }, { paso: 0, voz: "cana-5-larga", v: 0.8, pan: 0.3 },
    ...Array.from({ length: 8 }, (_, i): Nota => ({ paso: i, voz: i % 2 ? "charango-AM-sube" : "charango-AM-baja", v: 0.9 - i * 0.07 })),
    { paso: 4, voz: "palmas", v: 1 }, { paso: 6, voz: "palmas", v: 1 }, { paso: 8, voz: "bombo", v: 1 }, { paso: 8, voz: "charango-AM-baja", v: 1 },
    // Dos golpecitos que llevan a la fiesta, que entra en el pulso que sigue.
    { paso: 10, voz: "palmas", v: 0.7 }, { paso: 11, voz: "palmas", v: 0.9 }, { paso: 11, voz: "charango-AM-sube", v: 0.5 },
  ],
};

/** El golpe de una persona: qué nota lleva, y si va con platillo. */
export interface GolpeDePersona {
  readonly grado: number;
  readonly platillo: boolean;
}
/**
 * Los golpes de `n` personas que ganan juntas, cada uno una nota más arriba que el de antes. Hasta cuatro van con su platillo. Con más
 * salen al doble de rápido: la escalera termina justo en la nota más alta con la última persona, y solo ella lleva platillo.
 */
export function gradosDe(n: number): GolpeDePersona[] {
  const arriba = GRADOS.length;
  return Array.from({ length: n }, (_, i) => (n <= 4 ? { grado: 3 + i, platillo: true } : { grado: Math.max(1, arriba - n + 1 + i), platillo: i === n - 1 }));
}
/** Todos los golpes distintos que hacen falta, hasta `tope` personas. El primero de cada vez no: ese lo toca la banda, o `GOLPE`. */
export function golpesQueHay(tope: number): GolpeDePersona[] {
  const hay = new Map<string, GolpeDePersona>();
  for (let n = 2; n <= tope; n++) for (const g of gradosDe(n).slice(1)) hay.set(`${g.grado}${g.platillo}`, g);
  return [...hay.values()];
}
export function golpeDe({ grado, platillo }: GolpeDePersona): Parte {
  const acorde: AcordeId = grado % 3 === 1 ? "C" : grado % 3 === 2 ? "G" : "AM";
  return { compases: 1, nivel: -26, notas: [
    { paso: 0, voz: "bombo", v: 1.2 }, { paso: 0, voz: `charango-${acorde}-baja`, v: 1.2 }, { paso: 0, voz: `cana-${grado}`, v: 1.2, pan: grado % 2 ? -0.3 : 0.3 },
    { paso: 0, voz: "palmas", v: 1.1 }, ...(platillo ? [{ paso: 0, voz: "platillo", v: 0.3 } as const] : []),
  ] };
}

/** El mismo golpe sin notas, para cuando suena una música de archivo, que está en otro tono. */
export const GOLPE_SECO: Parte = { compases: 1, nivel: -26, notas: [{ paso: 0, voz: "bombo", v: 1.2 }, { paso: 0, voz: "palmas", v: 1.2 }, { paso: 0, voz: "platillo", v: 0.4 }] };

/** Los soniditos de la herramienta: alguien que entra, un premio que se suma, el juego que se elige. */
export type Toquecito = "persona" | "premio" | "juego";
const ESCALERA = [5, 6, 7, 8, 7, 6] as const;
export function toquecito(cual: Toquecito, vez: number): readonly Nota[] {
  const g = ESCALERA[vez % ESCALERA.length] ?? 5;
  if (cual === "persona") return [{ paso: 0, voz: `cuerda-${g}`, v: 1, pan: vez % 2 ? 0.2 : -0.2 }];
  if (cual === "premio") return [{ paso: 0, voz: "cana-5", v: 0.7 }, { paso: 1, voz: "cana-8", v: 0.8 }, { paso: 1, voz: "chajchas", v: 0.7 }];
  return [{ paso: 0, voz: "bombo", v: 0.8 }, { paso: 0, voz: "charango-AM-baja", v: 0.8 }, { paso: 1, voz: "charango-C-sube", v: 0.6 }];
}

/** Todas las voces que piden las partituras: la paleta graba estas y ninguna más. */
export function vocesUsadas(): Voz[] {
  const v = new Set<Voz>();
  for (const p of [...Object.values(PARTES), ...FRASES_SUAVES, HILO, GOLPE, ...golpesQueHay(10).map(golpeDe)]) for (const n of p.notas) v.add(n.voz);
  for (const c of ["persona", "premio", "juego"] as const) for (let i = 0; i < ESCALERA.length; i++) for (const n of toquecito(c, i)) v.add(n.voz);
  return [...v].sort();
}
