/**
 * Lo que alguien puede cambiarle a su personaje, y el código corto que lo guarda.
 *
 * El código es `1` y un carácter por cada campo de `CAMPOS`, en su orden: `0` es lo que sale del nombre, y lo demás, su lugar en el
 * catálogo contando desde uno. Los que faltan al final valen `0`. No trae ningún texto de nadie: solo elige entre lo que hay acá, así que
 * uno escrito a mano da a lo sumo otro personaje de los que se pueden armar.
 *
 * Los códigos ya guardados mandan sobre este archivo: un campo o una opción nueva se suma al final de su lista, y nunca se saca, se
 * cambia de lugar ni se renombra.
 */
import { CARAS } from "../personajes/dibujos";
import { SEPARADOR, type Clave, type VESTIDOR } from "../personajes/clave";
import { GORRO } from "../personajes/motor";
import * as TINTA from "../personajes/tintas";

export const VERSION = "1";
export const CAMPOS = ["piel", "cabeza", "gesto", "pestanas", "lentes", "peinado", "colorPelo", "barba", "bigote", "colorBarba", "gorro", "colorGorro", "ropa", "colorRopa", "colorDetalle", "lleva", "festejo"] as const;
export type Campo = (typeof CAMPOS)[number];
/** Lo elegido: por cada campo, su lugar en el catálogo contando desde uno, o cero si queda lo del nombre. */
export type Puesto = Readonly<Record<Campo, number>>;

/** Una tela: el color, su versión clara, su sombra y con cuál combina si no se elige otra. */
interface Tela { readonly id: string; readonly color: string; readonly claro: string; readonly sombra: string; readonly con: string; /** Se muestra solo a quien ya la lleva por su nombre. */ readonly propia?: boolean }
const CRUDO = "#fff0dc";
/** Ninguna se parece al dorado de quien gana, ni para quien no distingue el rojo del verde (`codigo.test.ts` lo mide). */
export const TELAS: readonly Tela[] = [
  { id: "rosa", color: "#e93d9c", claro: "#ff88cc", sombra: "#992266", con: "menta" },
  { id: "rosita", color: "#ff88cc", claro: "#ffc2e4", sombra: "#c04d8d", con: "morado" },
  { id: "rojo", color: "#d42f3c", claro: "#f27d80", sombra: "#8a1a2b", con: "blanco" },
  { id: "naranja", color: "#ff7a1a", claro: "#ff9988", sombra: "#aa4411", con: "azul" },
  { id: "durazno", color: "#ff9988", claro: "#ffc4b8", sombra: "#aa4411", con: "morado", propia: true },
  { id: "verde", color: "#3f9950", claro: "#8fd097", sombra: "#235f34", con: "blanco" },
  { id: "agua", color: "#00a896", claro: "#55ddcc", sombra: "#006666", con: "blanco" },
  { id: "menta", color: "#55ddcc", claro: "#b4f3ea", sombra: "#1f8f86", con: "rosa" },
  { id: "celeste", color: "#7cc4f5", claro: "#c0e4fd", sombra: "#3a7fb4", con: "azul" },
  { id: "azul", color: "#2f6fd6", claro: "#86b2f5", sombra: "#1c4291", con: "blanco" },
  { id: "morado", color: "#6c4ce0", claro: "#aa88ff", sombra: "#332299", con: "rosita" },
  { id: "lila", color: "#aa88ff", claro: "#d8c8ff", sombra: "#6a48c4", con: "morado" },
  { id: "blanco", color: "#eceef6", claro: "#ffffff", sombra: "#a9aec4", con: "azul" },
  { id: "grafito", color: "#4a4260", claro: "#8d84a6", sombra: "#2a2438", con: "celeste" },
];
/** El pelo: su color, su sombra y su brillo. La sombra también dibuja la boca cerrada, así que va siempre oscura: una sonrisa azul parecía de frío. Los tres primeros castaños son los que tocan por el nombre. */
export const PELOS = [
  ["negro", "#2a2230", "#17121c", "#4d4158"], ["cafeOscuro", "#442222", "#221111", "#664433"], ["cafe", "#664422", "#332222", "#996644"], ["castano", "#aa6644", "#553322", "#dd9966"],
  ["rubio", "#c79a6b", "#5a3a22", "#e2c19a"], ["colorado", "#b5432a", "#6e2015", "#dc7a55"], ["canoso", "#b9b4bd", "#4d4652", "#dedbe2"], ["azul", "#3d62c4", "#1b2850", "#7c9cea"],
  ["turquesa", "#1fa7a0", "#0d3b40", "#6bd6cc"], ["violeta", "#8a4fd0", "#311d55", "#b98cf0"], ["rosa", "#ec6fae", "#64233f", "#f9a9cf"],
] as const;
/** La piel, su sombra y el rubor de los cachetes, de la más clara a la más oscura. */
export const PIELES = [
  ["porcelana", "#fbdcc6", "#dfae92", "#f58c76"], ["clara", "#f6c09c", "#db9872", "#f58c76"], ["dorada", "#e8a87f", "#c47d57", "#ee7f66"], ["triguena", "#cf8e5f", "#a5683f", "#d96f55"],
  ["canela", "#b0714a", "#855032", "#c65b49"], ["marron", "#93593a", "#6b3e27", "#b04c40"], ["oscura", "#7f4f37", "#593525", "#a0453a"], ["ebano", "#69422f", "#472a1d", "#8c3a30"],
] as const;

/** Cada peinado: su corte, lo que cae y lo que asoma debajo de un gorro. */
const PEINADOS: readonly (readonly [id: string, pelo: string, suelto: string, bajo: string])[] = [
  ["raya", "raya", "nada", "nada"], ["jopo", "jopo", "nada", "nada"], ["puntas", "puntas", "nada", "nada"], ["mechon", "mechon", "nada", "nada"], ["alto", "alto", "nada", "nada"], ["revuelto", "revuelto", "nada", "nada"],
  ["flequillo", "flequillo", "nada", "nada"], ["rulos", "rulos", "nada", "nada"], ["hastaLaCara", "cortina", "suelto", "suelto"], ["melena", "melena", "suelto", "suelto"], ["ondas", "ondas", "suelto", "suelto"],
  ["largo", "cortina", "largo", "largo"], ["largoFlequillo", "flequillo", "largo", "largo"], ["trenzas", "trenzas", "nada", "largo"],
];
const GORROS = ["nada", "gorra", "reves", "lana", "boina", "sombrero", "chulo", "vincha", "auriculares"] as const;
const GESTOS = ["alegre", "risa", "radiante", "firme", "curiosa", "serena", "maravilla", "carcajada"] as const;
const LENTES = ["nada", "redondos", "cuadrados", "sol"] as const;
/** El gesto y los lentes de las caras que ya vienen con lentes. */
const CON_LENTES: Readonly<Record<string, readonly [string, string]>> = { redondos: ["alegre", "redondos"], cuadrados: ["firme", "cuadrados"], contenta: ["risa", "redondos"], sol: ["alegre", "sol"] };

/** Todo lo que se puede elegir. La barba, el bigote y su color ya tienen su lugar en el código, y todavía ninguna pieza. */
export const CATALOGO: Readonly<Record<Campo, readonly string[]>> = {
  piel: PIELES.map(([id]) => id), cabeza: ["recta", "suave", "redonda", "larga"], gesto: GESTOS, pestanas: ["cortas", "largas"], lentes: LENTES,
  peinado: PEINADOS.map(([id]) => id), colorPelo: PELOS.map(([id]) => id), barba: [], bigote: [], colorBarba: [], gorro: GORROS, colorGorro: TELAS.map(({ id }) => id),
  ropa: ["remera", "campera", "buzo", "camisa", "saco", "poncho", "tejido", "chalina"], colorRopa: TELAS.map(({ id }) => id), colorDetalle: TELAS.map(({ id }) => id),
  lleva: ["nada", "mochila", "credencial", "camara"], festejo: ["trofeo", "saltos", "baile", "zapateo"],
};

export const NADA = /* @__PURE__ */ Object.fromEntries(CAMPOS.map((c) => [c, 0])) as Puesto;

/** Lo que dice un código, o nada si no es uno de los nuestros. Una opción que acá no existe queda en lo del nombre. */
export function leer(texto: unknown): Puesto | null {
  if (typeof texto !== "string" || !/^1[0-9a-z]{1,32}$/.test(texto)) return null;
  return Object.fromEntries(CAMPOS.map((c, i) => {
    const va = parseInt(texto[i + 1] ?? "0", 36);
    return [c, va <= CATALOGO[c].length ? va : 0];
  })) as Puesto;
}
/** El código de lo elegido. Si no se cambió nada, ninguno. */
export function escribir(p: Puesto): string {
  const van = CAMPOS.map((c) => p[c].toString(36)).join("").replace(/0+$/, "");
  return van && VERSION + van;
}

/** Lo que hace falta saber de las piezas de alguien. */
export interface Piezas { readonly cabeza: string; readonly pelo: string; readonly suelto: string; readonly cara: string; readonly cuerpo: string; readonly detalle: string; readonly suma?: string; readonly festejo?: string }
const primera = (x: string): string => x.split(" ")[0] ?? "";
const elige = <T>(lista: readonly T[], n: number): T | undefined => (n ? lista[n - 1] : undefined);

/** El gorro y el peinado de alguien. A quien ya va con gorro se le supone el pelo que le asoma. */
function deLaCabeza({ pelo, suelto }: Piezas): { gorro: string; peinado: string } {
  const corte = primera(pelo), conGorro = GORRO.test(corte) || corte === "vincha";
  const peinado = conGorro ? (suelto === "largo" ? "largo" : suelto === "suelto" ? "hastaLaCara" : "raya") : corte === "cortina" ? (suelto === "largo" ? "largo" : "hastaLaCara") : corte === "flequillo" && suelto === "largo" ? "largoFlequillo" : corte;
  return { gorro: conGorro ? corte : "nada", peinado };
}
const deLaCara = (cara: string): readonly [gesto: string, lentes: string] => CON_LENTES[cara] ?? [cara, "nada"];

/** La cara de un gesto con unos lentes puestos: se anota con las demás la primera vez. Detrás del vidrio los ojos van más chicos, y detrás de uno negro no se ven. */
function caraCon(gesto: string, lentes: string): string {
  if (lentes === "nada") return gesto;
  const id = `${gesto} ${lentes}`, [ojos, ...resto] = (CARAS[gesto] ?? "0 0  3 1").split(" ");
  resto[1] = String(LENTES.indexOf(lentes as (typeof LENTES)[number]) - 1);
  (CARAS as Record<string, string>)[id] ??= [lentes === "sol" ? "" : ojos === "0" ? "1" : ojos, ...(lentes === "sol" ? resto.slice(0, 4) : resto)].join(" ");
  return id;
}

/** Con qué ropa se puede llevar cada cosa: las demás quedan tapadas o se meten en la tela. */
export const VA_CON: Readonly<Record<string, RegExp>> = { mochila: /campera|remera|buzo|camisa|tejido/, credencial: /remera|buzo|camisa|tejido|campera/, camara: /remera|campera|buzo|camisa|tejido/ };
const LARGOS = /^(?:largo|largoFlequillo)$/;

/** Si dos cosas elegidas quedan bien juntas. */
export const vaLleva = (lleva: string, ropa: string, peinado: string): boolean => lleva === "nada" || ((VA_CON[lleva]?.test(ropa) ?? false) && !(lleva === "mochila" && LARGOS.test(peinado)));

/** El código que trae una clave al final, si es la de alguien que eligió. */
export const codigoDe = (clave: string): string => clave.split(SEPARADOR)[3] ?? "";
/** Lo que se le enchufa a los personajes para que quien se llama así salga con lo que eligió. `sola` es la clave de su nombre. */
export function enchufe(sola: string, codigo: string): Required<typeof VESTIDOR> {
  const puesta = [sola, "", "", codigo].join(SEPARADOR) as Clave;
  return {
    viste<T extends object | string>(loSuyo: T, clave: Clave): T {
      if (typeof loSuyo === "string") return loSuyo === sola ? (puesta as unknown as T) : loSuyo;
      const suyo = codigoDe(clave);
      return !suyo ? loSuyo : Array.isArray(loSuyo) ? (vestirColores(loSuyo as string[], suyo) as unknown as T) : (piezas(loSuyo as object, suyo) as T);
    },
    // Si en la lista hay dos que se llaman igual, es el primero. A los demás no les cambia nada: su lugar ya está buscado.
    lista(van) {
      const i = van.findIndex((k) => k?.split(SEPARADOR)[0] === sola);
      return van.map((k, j) => (j === i ? puesta : k));
    },
  };
}
const vestirColores = (tenia: readonly string[], codigo: string): readonly string[] => {
  const van = [...tenia];
  colores(codigo).forEach((c, i) => { if (c) van[i] = c; });
  return van;
};

/** Las piezas de alguien con lo elegido puesto. Lo que no se tocó queda exactamente como salía de su nombre. */
export function piezas<T extends object>(de: T, puesto: string): T {
  const p = leer(puesto), tenia = de as T & Piezas;
  if (!p) return de;
  const van: Record<string, string> = {}, va = (c: Campo): string | undefined => elige(CATALOGO[c], p[c]);
  const { gorro: suGorro, peinado: suPeinado } = deLaCabeza(tenia), gorro = va("gorro") ?? (p.peinado ? "nada" : suGorro), peinado = va("peinado") ?? suPeinado;
  if (p.gorro || p.peinado) {
    const [, pelo = "raya", suelto = "nada", bajo = "nada"] = PEINADOS.find(([id]) => id === peinado) ?? [];
    Object.assign(van, gorro === "nada" ? { pelo, suelto } : { pelo: gorro, suelto: bajo });
  }
  if (p.cabeza) van.cabeza = va("cabeza")!;
  if (p.gesto || p.lentes) {
    const [gesto, lentes] = deLaCara(tenia.cara);
    van.cara = caraCon(va("gesto") ?? gesto, va("lentes") ?? lentes);
  }
  if (p.ropa) van.cuerpo = va("ropa")!;
  // Lo que lleva encima se saca solo si con la ropa o el pelo de ahora no va.
  const lleva = va("lleva") ?? tenia.detalle;
  if (p.ropa || p.lleva || p.peinado) van.detalle = vaLleva(lleva, primera(van.cuerpo ?? tenia.cuerpo), peinado) ? lleva : "nada";
  if (p.pestanas && tenia.suma !== undefined) van.suma = [tenia.suma.replace("pestañas", ""), p.pestanas === 2 ? "pestañas" : ""].join(" ").trim();
  if (p.festejo && tenia.suma !== undefined) van.festejo = va("festejo")!;
  return { ...de, ...van };
}

const telaDe = (n: number): Tela | undefined => elige(TELAS, n);
const cual = (id: string): Tela => TELAS.find((x) => x.id === id) as Tela;
const guardados = new Map<string, readonly (string | undefined)[]>();
/** Los colores que cambian, cada uno en su lugar de la paleta. */
export function colores(puesto: string): readonly (string | undefined)[] {
  const ya = guardados.get(puesto);
  if (ya) return ya;
  const p = leer(puesto), van: (string | undefined)[] = [];
  if (p) {
    const piel = elige(PIELES, p.piel), pelo = elige(PELOS, p.colorPelo), ropa = telaDe(p.colorRopa), gorro = telaDe(p.colorGorro), detalle = telaDe(p.colorDetalle) ?? (ropa && cual(ropa.con));
    if (piel) [, van[TINTA.piel], van[TINTA.pielSombra], van[TINTA.rubor]] = piel;
    if (pelo) [, van[TINTA.pelo], van[TINTA.peloSombra], van[TINTA.peloClaro]] = pelo;
    if (ropa) [van[TINTA.ropa], van[TINTA.ropaSombra], van[TINTA.destello]] = [ropa.color, ropa.sombra, ropa.claro];
    if (detalle) [van[TINTA.ropa2], van[TINTA.ropa3], van[TINTA.zapato], van[TINTA.cosa], van[TINTA.cosa2]] = [detalle.color, detalle.claro, detalle.color, detalle.id === "blanco" ? detalle.color : detalle.sombra, detalle.id === "blanco" ? "#8a90ac" : CRUDO];
    // El paño de adelante de la gorra lleva un dibujo oscuro, así que va siempre claro.
    if (gorro) [van[TINTA.gorro], van[TINTA.gorro2]] = [gorro.color, gorro.id === "blanco" ? "#c0e4fd" : cual(gorro.con).claro];
  }
  if (guardados.size > 200) guardados.clear();
  guardados.set(puesto, van);
  return van;
}

/** Qué está puesto en cada campo, contando lo que sale del nombre: es lo que se marca en el vestidor. Cero, si es algo que no está en el catálogo. */
export function seVePuesto(tenia: Piezas, suyos: readonly string[], p: Puesto): Puesto {
  const lugar = (c: Campo, id: string | undefined): number => CATALOGO[c].indexOf(id ?? "") + 1;
  const deColor = (lista: readonly (readonly [string, string])[], c: string | undefined): number => lista.findIndex(([, x]) => x === c?.toLowerCase()) + 1, telas = TELAS.map(({ id, color }) => [id, color] as const);
  const { gorro, peinado } = deLaCabeza(tenia), [gesto, lentes] = deLaCara(tenia.cara);
  const nombre: Puesto = {
    ...NADA, piel: deColor(PIELES.map(([a, b]) => [a, b] as const), suyos[TINTA.piel]), cabeza: lugar("cabeza", tenia.cabeza), gesto: lugar("gesto", gesto), lentes: lugar("lentes", lentes), pestanas: tenia.suma?.includes("pestañas") ? 2 : 1,
    peinado: lugar("peinado", peinado), colorPelo: deColor(PELOS.map(([a, b]) => [a, b] as const), suyos[TINTA.pelo]), gorro: lugar("gorro", gorro), colorGorro: deColor(telas, suyos[TINTA.gorro]),
    ropa: lugar("ropa", primera(tenia.cuerpo)), colorRopa: deColor(telas, suyos[TINTA.ropa]), colorDetalle: deColor(telas, suyos[TINTA.ropa2]), lleva: lugar("lleva", tenia.detalle), festejo: 1,
  };
  const van = Object.fromEntries(CAMPOS.map((c) => [c, p[c] || nombre[c]])) as Record<Campo, number>;
  if (p.peinado && !p.gorro) van.gorro = 1;
  if (p.colorRopa && !p.colorDetalle) van.colorDetalle = lugar("colorDetalle", telaDe(p.colorRopa)?.con);
  const id = (c: Campo): string => elige(CATALOGO[c], van[c]) ?? "";
  if (!vaLleva(id("lleva") || "nada", id("ropa"), id("peinado"))) van.lleva = 1;
  return van;
}

/** Las opciones de un campo que se muestran, por su lugar: las que no van con lo que ya está puesto no aparecen. */
export function ofrece(campo: Campo, van: Puesto): number[] {
  const id = (c: Campo): string => elige(CATALOGO[c], van[c]) ?? "";
  return CATALOGO[campo].map((x, i) => ({ x, n: i + 1 })).filter(({ x, n }) => {
    if (n === van[campo]) return true;
    if (campo === "lleva") return vaLleva(x, id("ropa"), id("peinado"));
    // Se parecen tanto a otros gestos que solo los ve quien ya tenía uno.
    if (campo === "gesto") return !/firme|curiosa/.test(x);
    if (campo === "colorRopa" || campo === "colorGorro") return !telaDe(n)?.propia;
    if (campo === "colorDetalle") return !telaDe(n)?.propia && n !== van.colorRopa;
    return true;
  }).map(({ n }) => n);
}

/** Lo elegido, después de tocar una opción. `van` es lo que se ve ahora. */
export function tocar(p: Puesto, van: Puesto, campo: Campo, n: number): Puesto {
  const queda = { ...p, [campo]: n } as Record<Campo, number>;
  // Un peinado se elige para verlo: el gorro que lo tapaba se saca. Y un gesto no se ve detrás de unos lentes negros.
  if (campo === "peinado" && van.gorro > 1 && elige(GORROS, van.gorro) !== "vincha" && elige(GORROS, van.gorro) !== "auriculares") queda.gorro = 1;
  if (campo === "gorro" && n > 1 && !p.peinado) queda.peinado = van.peinado;
  if (campo === "peinado" && !queda.gorro) queda.gorro = van.gorro;
  // Elegir el color de un gorro que no está lo pone: ningún toque queda sin hacer nada.
  if (campo === "colorGorro" && van.gorro <= 1) queda.gorro = 2;
  if (campo === "gesto" && elige(LENTES, van.lentes) === "sol") queda.lentes = 1;
  if (campo === "colorRopa" && van.colorDetalle === n) queda.colorDetalle = 0;
  if (campo === "colorDetalle") queda.colorRopa ||= van.colorRopa;
  return queda;
}

/** Dos guiños del altiplano juntos parecen un disfraz, y un sombrero de ala no va con cualquier cosa: se pueden elegir, pero no salen al azar. */
const NO_AL_AZAR = /^(?:chulo|vincha|sombrero|trenzas) (?:poncho|tejido)|^sombrero (?:campera|buzo)|^auriculares (?:poncho|tejido|saco)/;
/**
 * Uno al azar entre los que quedan bien. La piel no se toca: es de cada quien. Las pestañas, la cabeza y el festejo tampoco, para que
 * siga siendo la misma persona con otra pinta. `azar` da un número entre 0 y 1.
 */
export function sorpresa(p: Puesto, van: Puesto, azar: () => number): Puesto {
  const una = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(azar() * l.length))] as T;
  const n = (c: Campo, id: string): number => CATALOGO[c].indexOf(id) + 1;
  // El pelo, casi siempre de un color de los que nacen con uno.
  const colorPelo = una(azar() < 0.8 ? ["negro", "cafeOscuro", "cafe", "castano", "colorado", "rubio"] : ["azul", "turquesa", "violeta", "rosa"]);
  const telas = TELAS.filter(({ propia }) => !propia), tela = una(telas);
  // Con qué combina: con la suya, con las que combinan con ella, y con blanco o grafito, que van con todo.
  const combina = telas.filter(({ id, con }) => id !== tela.id && (id === tela.con || con === tela.id || id === "blanco" || id === "grafito"));
  for (let vuelta = 0; ; vuelta++) {
    const ropa = una(CATALOGO.ropa), peinado = una(PEINADOS)[0], gorro = azar() < 0.55 ? "nada" : una(GORROS.slice(1)), lentes = azar() < 0.65 ? "nada" : una(LENTES.slice(1)), lleva = una(CATALOGO.lleva);
    if (vuelta < 50 && (NO_AL_AZAR.test(`${gorro} ${ropa}`) || NO_AL_AZAR.test(`${peinado} ${ropa}`) || !vaLleva(lleva, ropa, peinado) || (lentes === "sol" && /lana|chulo/.test(gorro)))) continue;
    const nuevo: Puesto = {
      ...p, gesto: una(ofrece("gesto", NADA)), lentes: n("lentes", lentes), peinado: n("peinado", peinado), colorPelo: n("colorPelo", colorPelo), gorro: n("gorro", gorro),
      ropa: n("ropa", ropa), lleva: n("lleva", lleva), colorRopa: n("colorRopa", tela.id), colorDetalle: azar() < 0.5 ? 0 : n("colorDetalle", una(combina).id), colorGorro: n("colorGorro", una([tela, ...combina]).id),
    };
    if (vuelta >= 50 || nuevo.ropa !== van.ropa || nuevo.peinado !== van.peinado || nuevo.gorro !== van.gorro) return nuevo;
  }
}
