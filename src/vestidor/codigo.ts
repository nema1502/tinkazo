/**
 * Lo que alguien puede cambiarle a su personaje, y el código corto que lo guarda.
 *
 * El código es `1` o `2` y un carácter por cada campo de `CAMPOS`, en su orden: `0` es lo que no se tocó, y lo demás, su lugar en el
 * catálogo contando desde uno. Los que faltan al final valen `0`. No trae ningún texto de nadie: solo elige entre lo que hay acá, así que
 * uno escrito a mano da a lo sumo otro personaje de los que se pueden armar.
 *
 * El primero dice de dónde sale lo que no se tocó, para que quien elige tenga en todos lados al personaje que vio al elegir. Con `2` sale de
 * su nombre solo, como en Tu cuenta y en el celular de una campaña, que no ven la lista. Con `1`, del que le tocó en su lista
 * (`src/personajes/lista.ts`), que es el que se ve en la sala de juegos.
 *
 * Los códigos ya guardados mandan sobre este archivo: un campo o una opción nueva se suma al final de su lista, y nunca se saca, se
 * cambia de lugar ni se renombra.
 */
import { CARAS } from "../personajes/dibujos";
import { SEPARADOR, type Clave, type VESTIDOR } from "../personajes/clave";
import { GORRO } from "../personajes/motor";
import * as TINTA from "../personajes/tintas";

export const VERSION = "1";
const DE_SU_NOMBRE = "2";
export const CAMPOS = ["piel", "cabeza", "gesto", "pestanas", "lentes", "peinado", "colorPelo", "barba", "bigote", "colorBarba", "gorro", "colorGorro", "ropa", "colorRopa", "colorDetalle", "lleva", "festejo", "calzado", "medias", "colorStellar", "parche"] as const;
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
  ["rulosCortos", "rulos cortos", "nada", "nada"], ["rapado", "raya rapado", "nada", "nada"], ["atado", "raya atado", "nada", "atado"],
];
/**
 * Las piezas con dos palabras bajan aparte (`src/games/tres/gente/ropero-piezas.ts`). La primera es la de siempre que más se le parece: con esa
 * se dibujan en la lista, y también en 3D hasta que llegan.
 */
const GORROS = ["nada", "gorra", "reves", "lana", "boina", "sombrero", "chulo", "vincha", "auriculares", "gorra visera", "gorra stellar"] as const;
/** Lo de la colección de Stellar va en su propia parte del vestidor, y en negro o en blanco. */
export const deStellar = (id: string): boolean => id.endsWith(" stellar");
const GESTOS = ["alegre", "risa", "radiante", "firme", "curiosa", "serena", "maravilla", "carcajada"] as const;
const LENTES = ["nada", "redondos", "cuadrados", "sol", "aviador", "lectura"] as const;
/** A cuáles de los de la lista se parecen los que bajan aparte, y detrás de cuáles no se ven los ojos. */
const PARECIDOS: Readonly<Record<string, string>> = { aviador: "sol", lectura: "redondos" }, OSCUROS = /^(?:sol|aviador)$/;
/** El gesto y los lentes de las caras que ya vienen con lentes. */
const CON_LENTES: Readonly<Record<string, readonly [string, string]>> = { redondos: ["alegre", "redondos"], cuadrados: ["firme", "cuadrados"], contenta: ["risa", "redondos"], sol: ["alegre", "sol"] };

/**
 * El parche de un evento: quien estuvo lo puede llevar cosido. Todavía no hay ninguno, y mientras la lista esté vacía el vestidor no dice
 * nada de esto. Uno nuevo se suma al final, con su dibujo de 640 por 256 y su nombre en `textos.ts`.
 */
export interface ParcheDeEvento { readonly id: string; readonly dibujo: string; /** El día del evento, como 2027-01-31. */ readonly dia: string }
export const PARCHES: readonly ParcheDeEvento[] = [];

/** Todo lo que se puede elegir. */
export const CATALOGO: Readonly<Record<Campo, readonly string[]>> = {
  piel: PIELES.map(([id]) => id), cabeza: ["recta", "suave", "redonda", "larga"], gesto: GESTOS, pestanas: ["cortas", "largas"], lentes: LENTES,
  peinado: PEINADOS.map(([id]) => id), colorPelo: PELOS.map(([id]) => id), barba: ["nada", "corta", "completa"], bigote: ["nada", "clasico"], colorBarba: PELOS.map(([id]) => id), gorro: GORROS, colorGorro: TELAS.map(({ id }) => id),
  ropa: ["remera", "campera", "buzo", "camisa", "saco", "poncho", "tejido", "chalina", "buzo cierre", "campera deportiva", "remera estampa", "buzo stellar", "remera stellar", "campera stellar"], colorRopa: TELAS.map(({ id }) => id), colorDetalle: TELAS.map(({ id }) => id),
  lleva: ["nada", "mochila", "credencial", "camara", "mochila urbana", "mochila stellar"], festejo: ["trofeo", "saltos", "baile", "zapateo"],
  calzado: ["zapatos", "zapatillas"], medias: ["cortas", "altas", "altas stellar"], colorStellar: ["negro", "blanco"], parche: PARCHES.map(({ id }) => id),
};

export const NADA = /* @__PURE__ */ Object.fromEntries(CAMPOS.map((c) => [c, 0])) as Puesto;

/** Lo que dice un código, o nada si no es uno de los nuestros. Una opción que acá no existe queda en lo del nombre. */
export function leer(texto: unknown): Puesto | null {
  if (typeof texto !== "string" || !/^[12][0-9a-z]{1,32}$/.test(texto)) return null;
  return Object.fromEntries(CAMPOS.map((c, i) => {
    const va = parseInt(texto[i + 1] ?? "0", 36);
    return [c, va <= CATALOGO[c].length ? va : 0];
  })) as Puesto;
}
/** El código de lo elegido. Si no se cambió nada, ninguno. `suelto`: lo demás sale de su nombre solo, esté en la lista que esté. */
export function escribir(p: Puesto, suelto = false): string {
  const van = CAMPOS.map((c) => p[c].toString(36)).join("").replace(/0+$/, "");
  return van && (suelto ? DE_SU_NOMBRE : VERSION) + van;
}
/** El mismo código, escrito como lo escribe el vestidor, o nada si no es uno de los nuestros. */
export function limpiar(codigo: unknown): string {
  const p = leer(codigo);
  return p ? escribir(p, String(codigo).startsWith(DE_SU_NOMBRE)) : "";
}

/** Lo que hace falta saber de las piezas de alguien. */
export interface Piezas { readonly cabeza: string; readonly pelo: string; readonly suelto: string; readonly cara: string; readonly cuerpo: string; readonly detalle: string; readonly suma?: string; readonly festejo?: string; readonly pies?: string }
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
  const negros = OSCUROS.test(lentes);
  resto[1] = String(LENTES.indexOf((PARECIDOS[lentes] ?? lentes) as (typeof LENTES)[number]) - 1);
  (CARAS as Record<string, string>)[id] ??= [negros ? "" : ojos === "0" ? "1" : ojos, ...(negros ? resto.slice(0, 4) : resto)].join(" ");
  return id;
}

/** Con qué ropa se puede llevar cada cosa: las demás quedan tapadas o se meten en la tela. */
export const VA_CON: Readonly<Record<string, RegExp>> = { mochila: /campera|remera|buzo|camisa|tejido/, credencial: /remera|buzo|camisa|tejido|campera/, camara: /remera|campera|buzo|camisa|tejido/ };
const LARGOS = /^(?:largo|largoFlequillo)$/;
/** El peinado como se dibuja: debajo de un gorro, las trenzas son pelo largo. */
const comoCae = (peinado: string, gorro: string): string => (peinado === "trenzas" && gorro !== "nada" ? "largo" : peinado);

/** Si dos cosas elegidas quedan bien juntas. El logo de una prenda queda siempre a la vista: nada le cuelga adelante, y en la espalda no va una mochila. */
export const vaLleva = (lleva: string, ropa: string, peinado: string): boolean => {
  const cosa = primera(lleva);
  if (deStellar(ropa) && lleva !== "nada" && (cosa === "mochila") === ropa.startsWith("campera")) return false;
  return lleva === "nada" || ((VA_CON[cosa]?.test(ropa) ?? false) && !(cosa === "mochila" && (LARGOS.test(peinado) || (lleva === cosa && deStellar(ropa)))));
};

/** El código que trae una clave al final, si es la de alguien que eligió. */
export const codigoDe = (clave: string): string => clave.split(SEPARADOR)[3] ?? "";
/** Cómo dice una clave que su lista va con el nombre primero (`src/personajes/lista.ts` lo calla, y acá después va el código). */
const NOMBRE_PRIMERO = "nombre primero";
/** La clave de alguien con ese código puesto, o sin ninguno. Si es la que le tocó en una lista, lo que no eligió sigue siendo lo de ahí. */
export function conCodigo(clave: Clave, codigo: string): Clave {
  const [sola = "", vuelta = "", formato = NOMBRE_PRIMERO] = clave.split(SEPARADOR);
  const deLaLista = vuelta && !codigo.startsWith(DE_SU_NOMBRE) ? [vuelta, formato] : ["", ""];
  if (codigo) return [sola, ...deLaLista, codigo].join(SEPARADOR) as Clave;
  return codigoDe(clave) ? ([sola, ...(vuelta ? deLaLista : [])].join(SEPARADOR) as Clave) : clave;
}
/** Lo que se le enchufa a los personajes para que quien se llama así salga con lo que eligió. `sola` es la clave de su nombre. */
export type Enchufe = Required<typeof VESTIDOR>;
export function enchufe(sola: string, codigo: string): Enchufe {
  const puesta = conCodigo(sola as Clave, codigo);
  return {
    viste<T extends object | string>(loSuyo: T, clave: Clave): T {
      if (typeof loSuyo === "string") return loSuyo === sola ? (puesta as unknown as T) : loSuyo;
      const suyo = codigoDe(clave);
      return !suyo ? loSuyo : Array.isArray(loSuyo) ? (vestirColores(loSuyo as string[], suyo) as unknown as T) : (piezas(loSuyo as object, suyo) as T);
    },
    // Si en la lista hay dos que se llaman igual, es el primero. A los demás no les cambia nada: su lugar ya está buscado.
    lista(van) {
      const i = van.findIndex((k) => k?.split(SEPARADOR)[0] === sola);
      return van.map((k, j) => (k && j === i ? conCodigo(k, codigo) : k));
    },
  };
}
const vestirColores = (tenia: readonly string[], codigo: string): readonly string[] => {
  const van = [...tenia];
  // La paleta de la lista ya viene entera, y no lleva los que son solo del 3D.
  colores(codigo).forEach((c, i) => { if (c && (i < tenia.length || !tenia.length)) van[i] = c; });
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
  if (p.ropa || p.lleva || p.peinado) van.detalle = vaLleva(lleva, van.cuerpo ?? tenia.cuerpo, comoCae(peinado, gorro)) ? lleva : "nada";
  // La figura plana lleva la pieza parecida: lo que sigue es solo del muñeco en 3D.
  if (tenia.suma === undefined) {
    for (const c of ["pelo", "cuerpo", "detalle"]) if (van[c]) van[c] = primera(van[c]);
    if (van.suelto === "atado") van.suelto = "nada";
    return { ...de, ...van };
  }
  const lucen = ["pelo", "cuerpo", "detalle"].map((c) => van[c] ?? ""), medias = va("medias") ?? "cortas", enLaCara = [p.barba > 1 && `barba ${va("barba")}`, p.bigote > 1 && "bigote"].filter((x) => x) as string[];
  if (p.pestanas || enLaCara.length) van.suma = [p.pestanas ? tenia.suma.replace("pestañas", "") : tenia.suma, p.pestanas === 2 ? "pestañas" : "", ...enLaCara].join(" ").trim();
  if (p.festejo) van.festejo = va("festejo")!;
  const pies = [p.calzado > 1 ? "zapatillas" : "", medias === "cortas" ? "" : "altas"].join(" ").trim();
  if (pies) van.pies = pies;
  if (lucen.some(deStellar)) van.stellar = va("colorStellar") ?? "negro";
  const nuevo = !!pies || enLaCara.length > 0 || van.suelto === "atado" || lucen.some((x) => x.includes(" ")) || /aviador|lectura/.test(van.cara ?? "");
  return { ...de, ...van, ...(nuevo ? { nuevo } : {}) };
}

const telaDe = (n: number): Tela | undefined => elige(TELAS, n);
const cual = (id: string): Tela => TELAS.find((x) => x.id === id) as Tela;
/** Los colores de la colección: negro o blanco, y el amarillo de su marca solo en un detalle, porque el dorado entero es de quien gana. */
const DE_STELLAR = { negro: ["#1b1b1f", "#060608", "#34343a", "#fdda24"], blanco: ["#f3f3f0", "#a9a9b2", "#26262b", "#fdda24"] } as const;
/** El lugar de los colores que la lista no dibuja: los que siguen en la paleta del 3D (`TINTA`, en `src/games/tres/gente/cosas.ts`). */
const BARBA = 21, MEDIA = 22, MEDIA2 = 23, VIVO = 25;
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
    van[BARBA] = elige(PELOS, p.colorBarba)?.[1];
    // Lo de Stellar va siempre en sus colores, con lo demás como esté.
    const id = (c: Campo): string => elige(CATALOGO[c], p[c]) ?? "", [liso, sombra, otro, amarillo] = DE_STELLAR[p.colorStellar === 2 ? "blanco" : "negro"];
    if (deStellar(id("ropa"))) [van[TINTA.ropa], van[TINTA.ropaSombra], van[TINTA.ropa2], van[VIVO]] = [liso, sombra, otro, amarillo];
    if (deStellar(id("gorro"))) [van[TINTA.gorro], van[TINTA.gorro2]] = [liso, amarillo];
    if (deStellar(id("lleva"))) [van[TINTA.cosa], van[TINTA.cosa2]] = [liso, amarillo];
    if (deStellar(id("medias"))) [van[MEDIA], van[MEDIA2]] = [liso, amarillo];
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
    ropa: lugar("ropa", primera(tenia.cuerpo)), colorRopa: deColor(telas, suyos[TINTA.ropa]), colorDetalle: deColor(telas, suyos[TINTA.ropa2]), lleva: lugar("lleva", tenia.detalle), festejo: 1, barba: 1, bigote: 1, calzado: 1, medias: 1,
  };
  const van = Object.fromEntries(CAMPOS.map((c) => [c, p[c] || nombre[c]])) as Record<Campo, number>;
  if (p.peinado && !p.gorro) van.gorro = 1;
  if (p.colorRopa && !p.colorDetalle) van.colorDetalle = lugar("colorDetalle", telaDe(p.colorRopa)?.con);
  const id = (c: Campo): string => elige(CATALOGO[c], van[c]) ?? "";
  if (!vaLleva(id("lleva") || "nada", id("ropa"), comoCae(id("peinado"), id("gorro") || "nada"))) van.lleva = 1;
  van.colorBarba ||= van.colorPelo;
  // Lo de Stellar no lleva el color que se había elegido: ninguno queda marcado, y tocar cualquiera vuelve a la prenda lisa.
  if (deStellar(id("ropa"))) van.colorRopa = 0;
  if (deStellar(id("gorro"))) van.colorGorro = 0;
  van.colorStellar = (["ropa", "gorro", "lleva", "medias"] as const).some((c) => deStellar(id(c))) ? van.colorStellar || 1 : 0;
  return van;
}

/**
 * Las opciones de un campo que se muestran, por su lugar: las que no van con lo que ya está puesto no aparecen. Las de Stellar se ofrecen en
 * su colección, junto con sacárselas, y en las demás partes solo si están puestas. La que está puesta va siempre: sin ella no quedaba ninguna
 * marcada, y el foco se perdía.
 */
export function ofrece(campo: Campo, van: Puesto, coleccion = false): number[] {
  const id = (c: Campo): string => elige(CATALOGO[c], van[c]) ?? "", lisa = campo === "ropa" ? (deStellar(id("ropa")) ? primera(id("ropa")) : "") : CATALOGO[campo][0];
  return CATALOGO[campo].map((x, i) => ({ x, n: i + 1 })).filter(({ x, n }) => {
    if (n === van[campo]) return true;
    if (coleccion ? !deStellar(x) && campo !== "colorStellar" && x !== lisa : deStellar(x)) return false;
    if (campo === "lleva") return vaLleva(x, id("ropa"), comoCae(id("peinado"), id("gorro") || "nada"));
    // Se parecen tanto a otros gestos que solo los ve quien ya tenía uno.
    if (campo === "gesto") return !/firme|curiosa/.test(x);
    if (campo === "colorRopa" || campo === "colorGorro") return !telaDe(n)?.propia;
    if (campo === "colorDetalle") return !telaDe(n)?.propia && n !== van.colorRopa;
    return true;
  }).map(({ n }) => n);
}

const lugarDe = (c: Campo, id: string): number => CATALOGO[c].indexOf(id) + 1;
/** Lo elegido, después de tocar una opción. `van` es lo que se ve ahora. */
export function tocar(p: Puesto, van: Puesto, campo: Campo, n: number): Puesto {
  const queda = { ...p, [campo]: n } as Record<Campo, number>;
  // Un peinado se elige para verlo: el gorro que lo tapaba se saca. Y un gesto no se ve detrás de unos lentes negros.
  if (campo === "peinado" && van.gorro > 1 && elige(GORROS, van.gorro) !== "vincha" && elige(GORROS, van.gorro) !== "auriculares") queda.gorro = 1;
  if (campo === "gorro" && n > 1 && !p.peinado) queda.peinado = van.peinado;
  if (campo === "peinado" && !queda.gorro) queda.gorro = van.gorro;
  // Elegir el color de un gorro que no está lo pone: ningún toque queda sin hacer nada.
  if (campo === "colorGorro" && van.gorro <= 1) queda.gorro = 2;
  if (campo === "gesto" && OSCUROS.test(elige(LENTES, van.lentes) ?? "")) queda.lentes = 1;
  if (campo === "colorBarba" && van.barba <= 1 && van.bigote <= 1) queda.barba = 2;
  if (campo === "colorStellar" && !van.colorStellar) queda.ropa = lugarDe("ropa", "buzo stellar");
  // El color de una prenda de Stellar no se cambia: se pasa a la misma prenda, lisa.
  if (campo === "colorRopa" && deStellar(elige(CATALOGO.ropa, van.ropa) ?? "")) queda.ropa = lugarDe("ropa", primera(CATALOGO.ropa[van.ropa - 1]!));
  if (campo === "colorGorro" && deStellar(elige(GORROS, van.gorro) ?? "")) queda.gorro = lugarDe("gorro", "gorra visera");
  if (campo === "colorRopa" && van.colorDetalle === n) queda.colorDetalle = 0;
  if (campo === "colorDetalle") queda.colorRopa ||= van.colorRopa;
  return queda;
}

/** Dos guiños del altiplano juntos parecen un disfraz, y un sombrero de ala no va con cualquier cosa: se pueden elegir, pero no salen al azar. */
const NO_AL_AZAR = /^(?:chulo|vincha|sombrero|trenzas) (?:poncho|tejido)|^sombrero (?:campera|buzo)|^auriculares (?:poncho|tejido|saco)/;
/**
 * Uno al azar entre los que quedan bien. La piel no se toca: es de cada quien. Las pestañas, la cabeza y el festejo tampoco, para que
 * siga siendo la misma persona con otra pinta. La barba tampoco, y lo de Stellar se elige a propósito. `azar` da un número entre 0 y 1.
 */
export function sorpresa(p: Puesto, van: Puesto, azar: () => number): Puesto {
  const una = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(azar() * l.length))] as T;
  const n = lugarDe, lisas = <T extends string>(l: readonly T[]): readonly T[] => l.filter((x) => !deStellar(x));
  // El pelo, casi siempre de un color de los que nacen con uno.
  const colorPelo = una(azar() < 0.8 ? ["negro", "cafeOscuro", "cafe", "castano", "colorado", "rubio"] : ["azul", "turquesa", "violeta", "rosa"]);
  const telas = TELAS.filter(({ propia }) => !propia), tela = una(telas);
  // Con qué combina: con la suya, con las que combinan con ella, y con blanco o grafito, que van con todo.
  const combina = telas.filter(({ id, con }) => id !== tela.id && (id === tela.con || con === tela.id || id === "blanco" || id === "grafito"));
  for (let vuelta = 0; ; vuelta++) {
    const ropa = una(lisas(CATALOGO.ropa)), peinado = una(PEINADOS)[0], gorro = azar() < 0.55 ? "nada" : una(lisas(GORROS.slice(1))), lentes = azar() < 0.65 ? "nada" : una(LENTES.slice(1)), lleva = una(lisas(CATALOGO.lleva));
    if (vuelta < 50 && (NO_AL_AZAR.test(`${gorro} ${ropa}`) || NO_AL_AZAR.test(`${peinado} ${ropa}`) || !vaLleva(lleva, ropa, comoCae(peinado, gorro)) || (OSCUROS.test(lentes) && /lana|chulo/.test(gorro)))) continue;
    const nuevo: Puesto = {
      ...p, gesto: una(ofrece("gesto", NADA)), lentes: n("lentes", lentes), peinado: n("peinado", peinado), colorPelo: n("colorPelo", colorPelo), gorro: n("gorro", gorro),
      ropa: n("ropa", ropa), lleva: n("lleva", lleva), colorRopa: n("colorRopa", tela.id), colorDetalle: azar() < 0.5 ? 0 : n("colorDetalle", una(combina).id), colorGorro: n("colorGorro", una([tela, ...combina]).id), calzado: azar() < 0.5 ? 1 : 2, medias: azar() < 0.8 ? 1 : 2,
    };
    if (vuelta >= 50 || nuevo.ropa !== van.ropa || nuevo.peinado !== van.peinado || nuevo.gorro !== van.gorro) return nuevo;
  }
}
