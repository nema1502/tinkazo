/**
 * Qué piezas le tocan a cada persona. Todo sale de la clave, sin azar, y nada de acá sabe quién está en la lista ni qué salió.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 */

import { SEPARADOR, VESTIDOR, type Clave } from "./clave";
import { CARAS, NOMBRES } from "./dibujos";
import { leerNombre, NOMBRE_PRIMERO, type LecturaConFuente } from "./genero";
import type { Gesto } from "./poses";
import { semilla } from "./semilla";

/** Las piezas de un grupo, en su orden. */
const nombres = (grupo: string): readonly string[] => (NOMBRES[grupo] as string).split(" ");

/** Todas las piezas, en el orden que decide a quién le toca cada una. */
export const PIEZAS = /* @__PURE__ */ (() => ({
  cabezas: nombres("cabezas"),
  pelos: nombres("pelos"),
  caras: Object.keys(CARAS),
  cuerpos: nombres("cuerpos"),
  detalles: ["nada", ...nombres("detalles")],
  tonos: ["claro", "oscuro"],
  poses: ["quieta", "ladeada", "atenta"],
  lados: ["izquierda", "derecha"],
}) as const)();

type Tono = (typeof PIEZAS.tonos)[number];
/** Qué puede llevar encima cada ropa, en el orden que decide a quién le toca. La que no está no lleva nada. */
export const LLEVA: Readonly<Record<string, readonly string[]>> = { campera: ["nada", "camara", "mochila"], buzo: ["nada", "credencial", "camara"], camisa: ["nada", "camara"], tejido: ["nada", "mochila", "camara"] };
export const NO_VAN = /^(?:chulo|vincha|trenzas|sombrero) (?:poncho|tejido)|(?:chulo|trenzas) remera|flequillo poncho/; // dos guiños juntos parecían un disfraz
export const GORRO = /gorra|sombrero|boina|chulo|lana|auri|reves/; // el pelo que asoma va siempre en medio

/**
 * Cómo lee la sala cada pelo, una letra por cada uno y en su orden: m de varón, f de mujer, t las trenzas (solo con un nombre de
 * la lista), v la vincha, b el flequillo, c los rulos, g la gorra y el sombrero, y s los otros gorros, que le quedan a cualquiera
 * con el largo de pelo que corresponda.
 */
export const SE_LEE = "mmmmffbcfmmggsmsvsts";

/** El pelo que cae debajo de un gorro, de la vincha o del flequillo. */
type Suelto = "nada" | "suelto" | "largo";

/** Las piezas que le tocaron a alguien. */
export interface Eleccion {
  readonly cabeza: string;
  readonly pelo: string;
  readonly tonoPelo: Tono;
  /** Hasta la mandíbula si el nombre no dice nada seguro, y hasta el hombro si se lee de mujer. */
  readonly suelto: Suelto;
  readonly cara: string;
  readonly cuerpo: string;
  readonly tonoCuerpo: Tono;
  readonly detalle: string;
  readonly pose: (typeof PIEZAS.poses)[number];
  readonly lado: (typeof PIEZAS.lados)[number];
}

/** Las letras de `SE_LEE` que le pueden tocar a cada nombre. */
const LETRAS: Readonly<Record<LecturaConFuente, string>> = { "": "g", m: "gsbvmc", M: "gsbvmc", f: "gsbvf", F: "gsbvft" };

/** Qué piezas le tocan a una clave. Cada grupo se elige aparte, para que dos nombres parecidos no compartan media figura. */
export function elegir(clave: Clave): Eleccion {
  // Lo que suma una lista (ver `lista.ts`): qué vuelta le tocó y cómo está escrita.
  const [nombre = "", de, formato] = clave.split(SEPARADOR), vuelta = +(de ?? 0);
  const lectura = leerNombre(nombre, de ? formato ?? NOMBRE_PRIMERO : undefined);
  // La vuelta cambia primero el pelo, y más lejos la ropa y la cara.
  const toca = <T>(que: string, lista: readonly T[], v = 0): T => lista[semilla(que + (v ? `${v}.` : "") + nombre) % lista.length] as T;
  const pueden = LETRAS[lectura], pelo = toca("pelo ", PIEZAS.pelos.filter((_, i) => pueden.includes(SE_LEE[i] as string)), vuelta);
  let cara = toca("cara ", PIEZAS.caras, vuelta >> 3);
  const cuerpo = toca("cuerpo ", PIEZAS.cuerpos.filter((c) => !NO_VAN.test(`${pelo} ${c}`)), vuelta >> 2);
  let tonoPelo = toca("tono pelo ", PIEZAS.tonos, vuelta);
  if (cara === "sol" && /lana|chulo|alto/.test(pelo)) cara = "carcajada"; // parecía encapuchado, y con el corte alto, un guardia
  if ((CARAS[cara]?.split(" ")[2] || cuerpo === "tejido" || pelo === "trenzas") && !GORRO.test(pelo)) tonoPelo = "oscuro"; // pelo claro con lentes parecía canoso
  return VESTIDOR.viste<Eleccion>({
    cabeza: toca("cabeza ", PIEZAS.cabezas), pelo, tonoPelo, cara,
    cuerpo, tonoCuerpo: toca("tono cuerpo ", PIEZAS.tonos, vuelta >> 2), detalle: toca("detalle ", LLEVA[cuerpo] ?? ["nada"], vuelta >> 2),
    pose: toca("pose ", PIEZAS.poses), lado: toca("lado ", PIEZAS.lados),
    suelto: lectura === "" ? "suelto" : lectura.toLowerCase() === "f" && pelo !== "trenzas" ? "largo" : "nada",
  }, clave);
}

/** Lo que hace la cara. Saludar levanta además una mano. */
export type Expresion = Exclude<Gesto, "gana"> | "rie" | "sorpresa" | "contenta";

/**
 * Lo que se ve de alguien en una lista, en un texto: dos personas con el mismo se confunden. No cuenta cómo inclina la cabeza, ni lo que
 * tapa el pelo: con la melena o las trenzas no se nota si además lleva el pelo suelto, y con el flequillo dos caras son la misma.
 */
export function seVe({ cabeza, pelo, tonoPelo, suelto, cara, cuerpo, tonoCuerpo, detalle, lado }: Eleccion): string {
  const tapado = suelto === "nada" && /melena|trenzas/.test(pelo), igual = cara === "maravilla" && pelo === "flequillo";
  return [cabeza, pelo, tonoPelo, tapado ? "suelto" : suelto, igual ? "alegre" : cara, cuerpo, tonoCuerpo, detalle, lado].join(" ");
}
