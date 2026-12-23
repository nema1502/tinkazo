/**
 * Los nombres dentro de un juego: qué forma va y cómo entra en su lugar.
 *
 * Las formas las arma `formas-de-nombre.ts`, la única función que acorta un nombre. Acá se numeran por nivel, de menos a más,
 * y se elige uno **para todos a la vez**: por cuántos quedan y por el lugar que hay, nunca por quién. Si uno se completara antes
 * que los demás, la sala adivinaría al ganador (auditor de delatores).
 *
 * 1. la inicial con el emblema ("M"): no es otra forma del nombre, es lo que va cuando no entra ninguna
 * 2. el nombre y la inicial del primer apellido ("María G.")
 * 3. el nombre y el primer apellido ("María Gutiérrez"), la forma de siempre
 * 4. el nombre entero ("María Fernanda Gutiérrez Villarroel"), que se guarda para quien gana
 *
 * Reglas que no se rompen:
 *
 * - **Un nombre nunca se corta a la mitad** ni termina en "…". Si no entra en una línea, se achica la letra o se parte en dos
 *   líneas, en un espacio (o después de un guion o un guion bajo).
 * - **Dos personas no se leen igual** en los niveles 2 y 3: vienen separadas de la lista entera. En el nivel 1 la inicial se
 *   repite y no pasa nada: ahí las separa el emblema.
 * - Nada de esto depende de quién gana ni usa el azar. Puro, sin DOM, para probarlo en Node.
 */

import { formasDeNombres } from "./formas-de-nombre";
import { esNombreEntero } from "./nombres-enteros";

export type Nivel = 1 | 2 | 3 | 4;

/** Una letra o un número: lo que cuenta como "empieza con". */
const LETRA = /[\p{L}\p{N}]/u;
const segmentador = new Intl.Segmenter("es", { granularity: "grapheme" });

/** Los caracteres tal como los ve una persona: una "ñ" con tilde combinada o un emoji con modificadores son uno solo. */
export function grafemas(s: string): string[] {
  return Array.from(segmentador.segment(s), (x) => x.segment);
}

/** Las palabras de un nombre, separadas por espacios, sin vacíos. */
export function palabras(nombre: string): string[] {
  return nombre.normalize("NFC").split(/\s+/u).filter(Boolean);
}

/**
 * La inicial: la primera letra o número, en mayúscula con la regla del
 * español ("ñ" es "Ñ", "Álvaro" empieza con "Á"). Se saltean emojis, comillas
 * y signos. Si no hay ninguna letra (un nombre de puros emojis), el primer
 * carácter tal cual; si no hay nada, "?".
 */
export function inicialDe(nombre: string): string {
  const gs = grafemas(nombre.normalize("NFC").trim());
  const g = gs.find((x) => LETRA.test(x)) ?? gs[0];
  return g ? g.toLocaleUpperCase("es") : "?";
}

/**
 * Lo que se escribe de una persona en cada nivel, del 1 al 4, y al final el nombre y la inicial sin separar de otra persona:
 * solo para `nombreEnCaja`, donde a cada uno lo separa su emblema.
 */
export type Formas = readonly [string, string, string, string, string];

/** Las formas de un nombre suelto, sin una lista con la que pueda confundirse. */
export const formasDe = (nombre: string): Formas => planNombres([nombre]).formas[0] as Formas;

export interface PlanNombres {
  n: number;
  /** La inicial de cada uno. */
  inicial: string[];
  /** `formas[i][nivel - 1]`: lo que se escribe de la persona `i` en cada nivel. */
  formas: Formas[];
}

/** Las formas de toda la lista, con los que se leerían igual ya separados. El nombre de un equipo va entero en todas. */
export function planNombres(nombres: readonly string[]): PlanNombres {
  const formas = formasDeNombres(nombres, esNombreEntero).map((f, i): Formas => [inicialDe(nombres[i] as string), f.inicial || "?", f.apellido || "?", f.entero || "?", f.conEmblema || "?"]);
  return { n: nombres.length, inicial: formas.map((f) => f[0]), formas };
}

/** Cómo se llama cada persona de la lista en el juego y en el relator: el nombre y el primer apellido. */
export const nombresDelJuego = (nombres: readonly string[]): string[] => planNombres(nombres).formas.map((f) => f[2]);

/**
 * A cuántos de los que ganaron se nombra, en el cartel y en el relator: hasta diez, a todos. Con más, a los tres primeros y
 * cuántos más hay, y el resultado los nombra a todos.
 */
export const cuantosSeNombran = (ganadores: number): number => (ganadores > 10 ? 3 : Math.max(0, ganadores));

/**
 * El nivel que le toca a un pelotón de `quedan` personas, solo por cantidad: hasta 12, el nombre y el primer apellido; hasta
 * 20, el nombre y la inicial; con más, el emblema. No baja nunca cuando queda menos gente. El entero es de quien gana.
 */
export function nivelPorCantidad(quedan: number): Nivel {
  if (quedan <= 12) return 3;
  if (quedan <= 20) return 2;
  return 1;
}

/**
 * Hasta qué nivel entran los nombres de los que siguen en el lugar que tiene
 * cada uno. Se mide con la **mediana** de los anchos de ese nivel en la lista,
 * nunca con el nombre de nadie en particular: un nombre larguísimo no tiene
 * que cambiar el nivel de todos (a ese solo se le achica la letra o se le
 * parte en dos líneas, ver `ajustar`).
 *
 * `ancho(nivel)` devuelve la mediana de lo que mide el texto de ese nivel, en
 * las mismas unidades que `lugar`. Devuelve al menos 1 y nunca el 4, que es de quien gana.
 */
export function nivelQueCabe(lugar: number, ancho: (nivel: Nivel) => number): Nivel {
  let mejor: Nivel = 1;
  for (const n of [2, 3] as const) if (ancho(n) <= lugar) mejor = n;
  return mejor;
}

/** El nivel de los que siguen: el que dice la cantidad, sin pasarse de lo que entra en pantalla. */
export function nivelBase(quedan: number, lugar: number, ancho: (nivel: Nivel) => number): Nivel {
  const a = nivelPorCantidad(quedan);
  const b = nivelQueCabe(lugar, ancho);
  return (a < b ? a : b) as Nivel;
}

/* ================================================== sílabas */

/** Los grupos de dos consonantes que en español no se separan: van juntos con la vocal que sigue ("a-bri-go", "Ma-chu"). */
const GRUPO_INSEPARABLE = new Set(["bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "kl", "kr", "pl", "pr", "tr", "ch", "ll", "rr", "sh", "ph", "th"]);
const SOLO_LETRAS = /^\p{L}+$/u;
/** Una vocal "fuerte": a, e, o, o una i o u con tilde. Dos fuertes juntas son un hiato y se separan; con una débil (i, u) sin tilde forman diptongo. */
function vocal(c: string): "fuerte" | "debil" | null {
  const d = c.normalize("NFD");
  const b = d[0]?.toLowerCase() ?? "";
  if (!"aeiou".includes(b)) return null;
  if ("aeo".includes(b)) return "fuerte";
  // i o u: débil, salvo con tilde (í, ú). La diéresis (ü) no la vuelve fuerte.
  return d.includes(String.fromCharCode(0x301)) ? "fuerte" : "debil";
}

/**
 * Las sílabas de una palabra con la partición simple del español: una consonante entre dos vocales va con la segunda
 * ("ma-ri-a"), dos consonantes se reparten ("ban-co") salvo los grupos que no se separan ("a-bri-go", "Ma-chu"), los
 * diptongos no se rompen ("Ju-lio") y los hiatos sí ("Ma-rí-a"). Una sílaba no queda con una sola letra al principio ni al
 * final de la palabra ("a-mi-go" se parte "ami-go", no "a-migo"). Devuelve las sílabas con las mismas letras, en orden; una
 * palabra con algo que no es una letra (un número, un emoji) o sin vocales no se parte: `[palabra]`.
 */
export function silabas(palabra: string): string[] {
  const cs = Array.from(palabra.normalize("NFC"));
  if (cs.length < 4 || !SOLO_LETRAS.test(palabra)) return [palabra];
  // Los núcleos: rachas de vocales, separadas donde hay hiato.
  const nucleos: Array<[number, number]> = [];
  for (let i = 0; i < cs.length; i++) {
    const v = vocal(cs[i] as string);
    if (!v) continue;
    const ult = nucleos[nucleos.length - 1];
    const prev = ult && ult[1] === i ? vocal(cs[i - 1] as string) : null;
    if (ult && prev && !(prev === "fuerte" && v === "fuerte")) ult[1] = i + 1;
    else nucleos.push([i, i + 1]);
  }
  const cortes: number[] = [];
  for (let n = 1; n < nucleos.length; n++) {
    const fin = (nucleos[n - 1] as [number, number])[1];
    const ini = (nucleos[n] as [number, number])[0];
    const largo = ini - fin;
    const par = largo >= 2 ? (cs[ini - 2] as string).toLowerCase() + (cs[ini - 1] as string).toLowerCase() : "";
    // A la derecha del corte va una consonante, o las dos si forman un grupo que no se separa.
    const derecha = Math.min(largo, GRUPO_INSEPARABLE.has(par) ? 2 : 1);
    cortes.push(ini - derecha);
  }
  // Sin sílabas de una sola letra en las puntas.
  const validos = cortes.filter((c) => c >= 2 && cs.length - c >= 2);
  const out: string[] = [];
  let desde = 0;
  for (const c of validos) {
    out.push(cs.slice(desde, c).join(""));
    desde = c;
  }
  out.push(cs.slice(desde).join(""));
  return out;
}

/* ================================================== entrar en una caja */

/**
 * El nivel de todos en una caja de `ancho`, con la letra normal (`medir`) o achicada hasta `piso`: la forma más larga que le
 * entra al nombre típico de la lista (en el 2, sin lo que separa a los que chocan: ver `formasDesde`). Todos llevan ese nivel, y al que tiene un nombre larguísimo lo acomoda `nombreEnCaja`.
 */
export const nivelDeTodos = (formas: readonly Formas[], ancho: number, medir: (s: string) => number, piso = 1): Nivel =>
  nivelQueCabe(ancho / piso, (nv) => mediana(formas.map((f) => medir((nv === 2 ? f[4] : f[nv - 1]) as string))));

/**
 * Lo que se prueba para uno que no entra en el nivel de todos, en orden: su forma en cada nivel de ahí para abajo, el nombre y la
 * inicial aunque choque con otro (lo separa su emblema) y la inicial sola.
 */
export const formasDesde = (f: Formas, nivel: Nivel): string[] => [...new Set([...f.slice(1, nivel).reverse(), ...(nivel > 1 ? [f[4]] : []), f[0]])];

/** Si de un nombre quedó la letra suelta: sola no dice de quién es, y va con la cara (o en su lugar, la cara). */
export const soloLetra = (f: Formas, texto: string): boolean => texto === f[0] && f[4] !== f[0];

/**
 * Si lo que quedó de un nombre no alcanza para saber de quién es: la letra suelta, o «María G.» cuando en la lista hay otra
 * (`formasDesde` la prueba al final). Donde pasa, va con la cara al lado, que es lo que los separa.
 */
export const pideCara = (f: Formas, texto: string): boolean => soloLetra(f, texto) || (texto === f[4] && !f.slice(1, 4).includes(texto));

/**
 * Un nombre en su caja, en el nivel de todos: entero en un renglón, achicado hasta `piso` o, con `renglones` 2, en dos. Solo si
 * no entra de ninguna de esas maneras baja él al nivel que sigue; si al 2 le sobra el apellido que lo separa de otro, va sin él,
 * y lo último es la inicial sola. Esas dos, con su emblema al lado.
 */
export function nombreEnCaja(f: Formas, nivel: Nivel, ancho: number, medir: (s: string) => number, piso = 1, renglones: 1 | 2 = 1): { texto: string; escala: number } {
  for (const s of formasDesde(f, nivel)) {
    const w = medir(s);
    if (w <= ancho) return { texto: s, escala: 1 };
    if (ancho / w >= Math.max(piso, 0.85)) return { texto: s, escala: ancho / w };
    if (renglones === 2) {
      const a = ajustar(s, ancho, medir, piso);
      if (!a.partida && a.escala >= piso - 1e-6) return { texto: a.lineas.join("\n"), escala: a.escala };
    } else if (ancho / w >= piso) return { texto: s, escala: ancho / w };
  }
  return { texto: f[0], escala: Math.min(1, ancho / Math.max(1, medir(f[0]))) };
}

export interface Ajuste {
  /** Una o dos líneas, nunca cortadas por el medio de una palabra. */
  lineas: string[];
  /** Cuánto se achica la letra respecto del tamaño normal (1: tal cual). */
  escala: number;
  /** Si hubo que bajar de la escala mínima y partir en el medio (una sola palabra que no entra de ninguna forma). */
  partida: boolean;
}

/** Lo que no puede quedar al final de un renglón: «María de / la Vega» se lee mal, «María / de la Vega» no. Ni el número de un premio. */
const CUELGA = /(^| )((?:(?:de|del|la|las|los|el|y|e|da|do|dos|das|van|von|der|san|santa|and|of|the|\d+\.) )+)/giu;
const PEGADO = "\u00a0";
/** El texto con esas palabras pegadas a la que sigue, con un espacio que no se parte; y al revés. */
const pegar = (t: string): string => t.replace(CUELGA, (_, antes: string, van: string) => antes + van.replaceAll(" ", PEGADO));
const soltar = (t: string): string => t.replaceAll(PEGADO, " ");

/**
 * Dónde puede partirse un texto: en los espacios, y después de un guion o un
 * guion bajo. Devuelve los cortes como largos de la primera mitad.
 */
function cortes(texto: string): number[] {
  const gs = grafemas(texto);
  const out: number[] = [];
  let largo = 0;
  gs.forEach((g, i) => {
    largo += g.length;
    const ultimo = i === gs.length - 1;
    if (ultimo) return;
    const sig = gs[i + 1] as string;
    if (g === " ") out.push(largo - 1);
    else if ((g === "_" || g === "-") && sig !== " ") out.push(largo);
  });
  return out;
}

/**
 * Acomoda un texto en una caja de `ancho` sin cortarlo:
 *
 * 1. una línea a la letra normal;
 * 2. una línea achicada hasta `minimo` (la escala más chica que se lee);
 * 3. dos líneas partidas donde se puede, repartidas para que midan casi lo
 *    mismo, a la letra normal y después achicada hasta `minimo`;
 * 4. si ni así entra (una sola palabra más ancha que la caja), la escala que
 *    haga falta hasta la mitad del mínimo, y recién entonces dos líneas por
 *    grafemas completos. Nunca "…".
 *
 * `medir(s)` es el ancho del texto a la letra normal. Se pasa de afuera para
 * probarlo con una medida fija y usarlo con el texto real de PixiJS.
 */
export function ajustar(texto: string, ancho: number, medir: (s: string) => number, minimo = 0.7): Ajuste {
  const t = texto.normalize("NFC").replace(/\s+/gu, " ").trim();
  const w = medir(t);
  const junto = pegar(t);
  if (w <= ancho) return { lineas: [t], escala: 1, partida: false };
  const mejorPartida = (): { lineas: string[]; w: number } | null => {
    let mejor: { lineas: string[]; w: number } | null = null;
    for (const c of cortes(junto)) {
      const a = t.slice(0, c).trimEnd();
      const b = t.slice(c).trimStart();
      if (!a || !b) continue;
      const m = Math.max(medir(a), medir(b));
      if (!mejor || m < mejor.w) mejor = { lineas: [a, b], w: m };
    }
    return mejor;
  };
  const dos = mejorPartida();
  // Una línea más chica o dos líneas a la letra normal: lo que menos achique.
  const una = ancho / w;
  if (dos && dos.w <= ancho) {
    // Si una sola línea achicada apenas se nota (más de 0,85) se prefiere a partir.
    return una >= 0.85 ? { lineas: [t], escala: una, partida: false } : { lineas: dos.lineas, escala: 1, partida: false };
  }
  if (una >= minimo) return { lineas: [t], escala: una, partida: false };
  if (dos) {
    const e = Math.min(1, ancho / dos.w);
    if (e >= minimo) return { lineas: dos.lineas, escala: e, partida: false };
  }
  // Una sola palabra interminable: achicar hasta la mitad del mínimo.
  const piso = minimo / 2;
  const e = dos ? Math.min(1, ancho / dos.w) : una;
  if (e >= piso) return { lineas: dos ? dos.lineas : [t], escala: e, partida: false };
  // Último recurso: dos líneas por grafemas enteros, a la escala del piso.
  const gs = grafemas(t);
  const mitad = Math.ceil(gs.length / 2);
  const a = gs.slice(0, mitad).join("");
  const b = gs.slice(mitad).join("");
  const m = Math.max(medir(a), medir(b));
  return { lineas: [a, b], escala: Math.max(piso, Math.min(1, ancho / m)), partida: true };
}

/**
 * Una palabra en renglones de a lo sumo `ancho`, cortada entre sílabas y con un guion al final de cada renglón menos el
 * último; los renglones salen parejos («Maxi- / miliano», no «Maximilia- / no»). `null` si ni la primera sílaba con su guion
 * entra. `medir(s)` es el ancho del texto a la letra que se va a dibujar.
 */
function partirPorSilabas(sil: readonly string[], ancho: number, medir: (s: string) => number): string[] | null {
  const n = sil.length;
  const voraz = (w: number): string[] | null => {
    const out: string[] = [];
    let i = 0;
    while (i < n) {
      const resto = sil.slice(i).join("");
      if (medir(resto) <= w) {
        out.push(resto);
        return out;
      }
      let k = n - 1;
      while (k > i && medir(`${sil.slice(i, k).join("")}-`) > w) k--;
      if (k <= i) return null;
      out.push(`${sil.slice(i, k).join("")}-`);
      i = k;
    }
    return out;
  };
  const base = voraz(ancho);
  if (!base) return null;
  // La misma cantidad de renglones, lo más angostos que se pueda: así ninguno queda con una sílaba suelta.
  let mejor = base;
  let lo = 0;
  let hi = ancho;
  for (let v = 0; v < 14; v++) {
    const mid = (lo + hi) / 2;
    const r = voraz(mid);
    if (r && r.length <= base.length) {
      mejor = r;
      hi = mid;
    } else lo = mid;
  }
  return mejor;
}

/**
 * El texto en renglones de a lo sumo `ancho`, partidos donde se puede: en los espacios y después de un guion o un guion
 * bajo. Una palabra más ancha que la caja se parte por letras enteras (nunca por el medio de una letra con tilde o de un
 * emoji) y nunca termina en «…». Es para el cartel de quien gana con un nombre larguísimo, que tiene que leerse entero a
 * la letra de la regla: `ajustar` parte en dos y, cuando no alcanza, achica hasta que no se lee.
 * `medir(s)` es el ancho del texto a la letra que se va a dibujar.
 */
export function envolver(texto: string, ancho: number, medir: (s: string) => number): string[] {
  return envolverConAviso(texto, ancho, medir).lineas;
}

/**
 * Como `envolver`, y además dice si tuvo que partir una palabra (`partioPalabra`): quien elige entre
 * varias escalas y varios renglones prefiere siempre la que no parte ninguna («Daniel / a Cruz» se lee mal, y a
 * una letra menos y dos renglones se lee entero). Con `conSilabas`, una palabra más ancha que la caja se parte por
 * sílabas y con guion visible («Maxi- / miliano»); solo si ni una sílaba con su guion entra, por letras enteras.
 */
export function envolverConAviso(
  texto: string,
  ancho: number,
  medir: (s: string) => number,
  conSilabas = false,
): { lineas: string[]; partioPalabra: boolean } {
  const t = texto.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!t) return { lineas: [""], partioPalabra: false };
  let partioPalabra = false;
  // Trozos: cada palabra se parte después de un guion o de un guion bajo ("Maximiliano_", "Alexander_"); el primer trozo de
  // cada palabra, menos la primera, va después de un espacio.
  const trozos: { s: string; espacio: boolean }[] = [];
  const palabrasJuntas = pegar(t).split(" ").flatMap((p) => (p.includes(PEGADO) && medir(soltar(p)) > ancho ? p.split(PEGADO) : [soltar(p)]));
  palabrasJuntas.forEach((p, i) => {
    (p.match(/[^_-]*[_-]|[^_-]+/gu) ?? [p]).forEach((trozo, j) => trozos.push({ s: trozo, espacio: i > 0 && j === 0 }));
  });
  const lineas: string[] = [];
  /** Una palabra más ancha que la caja se parte (por sílabas con guion si se pide; si no, o si ni una sílaba entra, por letras enteras); devuelve lo que queda sin partir. */
  const partir = (palabra: string): string => {
    let resto = palabra;
    if (conSilabas && medir(resto) > ancho) {
      const ls = partirPorSilabas(silabas(resto), ancho, medir);
      if (ls) {
        partioPalabra = true;
        lineas.push(...ls.slice(0, -1));
        resto = ls[ls.length - 1] as string;
      }
    }
    while (medir(resto) > ancho) {
      const gs = grafemas(resto);
      if (gs.length < 2) break;
      partioPalabra = true;
      let n = gs.length - 1;
      while (n > 1 && medir(gs.slice(0, n).join("")) > ancho) n--;
      lineas.push(gs.slice(0, n).join(""));
      resto = gs.slice(n).join("");
    }
    return resto;
  };
  let actual = "";
  for (const { s: trozo, espacio } of trozos) {
    if (!actual) {
      actual = partir(trozo);
      continue;
    }
    const candidata = espacio ? `${actual} ${trozo}` : actual + trozo;
    if (medir(candidata) <= ancho) actual = candidata;
    else {
      lineas.push(actual);
      actual = partir(trozo);
    }
  }
  lineas.push(actual);
  return { lineas, partioPalabra };
}

/** Los mismos renglones, lo más parejos que se pueda: ninguno queda con una palabra suelta si no hace falta. */
function parejos(t: string, ancho: number, medir: (s: string) => number, lineas: string[]): string[] {
  if (lineas.length < 2) return lineas;
  let mejor = lineas, lo = 0, hi = ancho;
  for (let v = 0; v < 12; v++) {
    const medio = (lo + hi) / 2;
    const r = envolverConAviso(t, medio, medir);
    if (r.lineas.length <= lineas.length && !r.partioPalabra) {
      mejor = r.lineas;
      hi = medio;
    } else lo = medio;
  }
  return mejor;
}

/**
 * Como `ajustar`, para un cartel que puede crecer hacia abajo (el de quien gana): el nombre entero en los renglones que
 * hagan falta, a la letra más grande que se pueda y **nunca bajo `piso`** (la regla de la sala: `letraMinima / talla`).
 * Prefiere, en este orden, a la escala 1 un renglón, uno achicado a 0,85 (apenas se nota), dos renglones, tres, y recién
 * después achica de a poco hasta `piso`. Recorre todo eso sin partir una palabra; solo si una palabra es más ancha que la
 * caja a la escala mínima, la parte a esa escala por sílabas y con guion visible («Maxi- / miliano»). Nunca «…».
 * Con `maxLineas` (por defecto 4) no usa más renglones que esos: si ni a `piso` entra, devuelve lo que sale a `piso`
 * (con más renglones que `maxLineas`) y `partida: true`, para que quien llama elija otra forma (un nombre más corto).
 * `medir(s)` es el ancho del texto a la letra normal (escala 1).
 */
export function ajustarEnRenglones(texto: string, ancho: number, medir: (s: string) => number, piso = 0.6, maxLineas = 4): Ajuste {
  const t = texto.normalize("NFC").replace(/\s+/gu, " ").trim();
  const p = Math.min(1, Math.max(0.05, piso));
  const todos: ReadonlyArray<readonly [number, number]> = [[1, 1], [0.85, 1], [1, 2], [0.85, 2], [0.7, 2], [1, 3], [0.7, 3], [p, 3], [p, 4]];
  const orden = [...todos.filter(([, m]) => m < maxLineas), [p, maxLineas] as const];
  // Primero todas las combinaciones, sin partir ninguna palabra: una letra menos y dos renglones antes que «Rodrig / o Peña».
  for (const [e0, maximo] of orden) {
    const e = Math.min(1, Math.max(p, e0));
    const { lineas, partioPalabra } = envolverConAviso(t, ancho / e, medir);
    if (lineas.length <= maximo && !partioPalabra) return { lineas: parejos(t, ancho / e, medir, lineas), escala: e, partida: false };
  }
  // Una palabra no entra ni a la escala del piso: se parte al piso, por sílaba y con guion («Maxi- / miliano Paz»), nunca a
  // mitad de sílaba ni a una letra más grande que la regla (`partida: true`, para que quien llama pruebe otra forma si puede).
  return { lineas: envolverConAviso(t, ancho / p, medir, true).lineas, escala: p, partida: true };
}

/**
 * Dónde va la cara del cartel de quien gana y cómo se escribe su nombre, en una pantalla angosta (un celular parado). Con la
 * cara al costado el nombre tiene `alLado` de ancho; con la cara arriba, con «GANA», `arriba` (unos 100 px más). Se queda al
 * costado, como siempre, si el nombre entra bien (a una letra de 0,7 o más y sin partir una palabra); si no, y solo si arriba
 * se lee mejor (letra más grande, o ninguna palabra partida), la cara se va arriba. `puedeArriba` es falso en horizontal, donde
 * sobra ancho. Con `medir(s)` el ancho del texto a la letra normal, igual que `ajustarEnRenglones`.
 */
export function acomodarGanador(
  nombre: string,
  alLado: number,
  arriba: number,
  medir: (s: string) => number,
  piso: number,
  puedeArriba: boolean,
): { caraArriba: boolean; ajuste: Ajuste } {
  const lateral = ajustarEnRenglones(nombre, alLado, medir, piso);
  if (puedeArriba && (lateral.partida || lateral.escala < 0.7)) {
    const alto = ajustarEnRenglones(nombre, arriba, medir, piso);
    if (alto.escala > lateral.escala + 1e-6 || (lateral.partida && !alto.partida)) return { caraArriba: true, ajuste: alto };
  }
  return { caraArriba: false, ajuste: lateral };
}

/** La mediana de una lista de números: 0 si está vacía. */
export function mediana(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}
