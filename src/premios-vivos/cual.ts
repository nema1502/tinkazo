/**
 * Qué dibujo le toca a lo que la persona escribió. Se decide acá mismo, en su aparato: este archivo no pide nada a la red, no
 * guarda nada y no toca lo que se sella. El nombre del premio queda tal como lo escribió.
 *
 * Lo que manda es lo que se regala, y eso depende del idioma. En español va primero («Mochila para laptop») y en inglés va al
 * final («Laptop backpack»), antes del primer «for» u «of». Lo que viene justo después de «para» o de «for» dice para qué sirve:
 * un soporte para celular no es un celular. Lo que no se reconoce es la caja sorpresa.
 *
 * Un vale es un vale, valga por lo que valga («Vale por una mentoría», «Gift card de Netflix»), porque eso es lo que se entrega.
 * Le ganan el descuento y el USDC, que tienen su dibujo, y lo vetado. Una tarjeta es un vale si no es una pieza (`SIN_DIBUJO`).
 */

import type { Lang } from "../idioma";
import { COSAS, SIN_DIBUJO, type Cosa } from "./catalogo";
import type { Dibujo } from "./dibujos";

/** Un dibujo, o lo que se reconoce y va igual con la caja sorpresa. */
type Destino = Dibujo | keyof typeof SIN_DIBUJO;

/** Lo escrito, sin tildes ni mayúsculas, en palabras, números y signos. */
const partes = (texto: string): string[] => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z]+|\d+(?:x\d+)?|[$€%]/g) ?? [];

/** Una palabra sin su plural, para comparar. Se le hace lo mismo a la lista y a lo escrito, así que no importa si queda rara. */
function raiz(palabra: string): string {
  const corta = palabra.replace(/([^s])s$/, "$1").replace(/e$/, "");
  return (corta.length < 3 ? palabra : corta).replace(/z(a?)$/, "c$1").replace(/([^aeiou])y$/, "$1i");
}

interface Entrada {
  readonly destino: Destino;
  /** Vale solo si no hay ninguna otra palabra conocida. */
  readonly floja: boolean;
}

/** Lo que quiere decir una palabra en cada idioma. En algunos falta, y en pocos cambia. */
type Sentidos = Readonly<Partial<Record<Lang, Entrada>>>;

let indice: Map<string, Sentidos> | undefined;

function armar(): Map<string, Sentidos> {
  const salida = new Map<string, Sentidos>();
  for (const [destino, [es, en, ambos = ""]] of Object.entries({ ...COSAS, ...SIN_DIBUJO }) as [Destino, Cosa][]) {
    for (const [idioma, propias] of Object.entries({ es, en })) {
      // Antes de la barra va el nombre, que es una frase entera. Lo que no tiene dibujo no tiene nombre.
      const [nombre = "", otras = ""] = propias.split("|");
      for (const p of [...`${ambos} ${otras}`.split(" "), nombre]) {
        const clave = partes(p).map(raiz).join(" ");
        if (clave) salida.set(clave, { ...salida.get(clave), [idioma]: { destino, floja: p[0] === "?" } });
      }
    }
  }
  return salida;
}

/**
 * Lo que puede ser una palabra sin su diminutivo: «gorrito», «tacitas» y «cafecito» son una gorra, una taza y un café. Algo
 * «bonito» no es un bono.
 */
const sinDiminutivo = (palabra: string): string[] => palabra.replace(/^(?!bonit)(.{2,}?)(c?)it[oa]s?$/, "$1$2 $1$2o $1$2a $1").split(" ").map(raiz);

interface Hallazgo extends Sentidos {
  /** Viene después de la primera palabra de enlace del inglés. */
  readonly corte: boolean;
  /** Dice para qué sirve otra cosa, y no qué se regala. */
  readonly para: boolean;
}

/** Hasta tres palabras seguidas forman una frase. */
const LARGO = 3;
const DEL_ESPANOL = /^(al?|con|del?|el|en|las?|los|para|por|[st]u|una?s?|unos|y)$/;
const DEL_INGLES = /^(and|at|for|from|in|of|on|the|to|with|your)$/;

/**
 * Un premio que lleva a otro adentro: una entrada al cine es el cine, y una bolsa de dulces son los dulces. Lo vetado también le
 * gana a lo que lo trae, como en «Botella de vino», «Boleto de rifa» y «Wine glasses».
 */
const ADENTRO: Readonly<Partial<Record<Destino, readonly Destino[]>>> = {
  entrada: ["cine", "credencial", "gimnasio", "viaje", "curso", "vetado"],
  bolsa: ["chocolate", "cafe", "vetado"],
  termo: ["vetado"],
  taza: ["vetado"],
  lentes: ["vetado"],
  lapicera: ["vetado"],
  vale: ["descuento", "usdc", "pieza", "vetado"],
};

/** Lo que igual se dibuja después de «para»: las pipocas con «Combo para el cine», y el control con «Juego para PlayStation». */
const SIGUEN: readonly Destino[] = ["cine", "consola"];

/** Lo que manda si viene primero, también en inglés: «Gift card Xbox» es un vale, y «Case iPhone 15» no es un iPhone. */
const PRIMERO: readonly (Destino | undefined)[] = ["vale", "accesorio"];

/** «50% off», «20 % en tu compra» y «2x1». Un 100% suelto no: es el algodón de la polera o la beca entera. */
const ES_DESCUENTO = /\d ?%? ?off\b|\d ?% ?(?:en|on)\b|\b[2-9] ?x ?[1-9]\b(?! ?c?m\b)/i;

/** «Cascos» solo, o inalámbricos, son los audífonos de España. Cualquier otro casco es el de la moto o el de la bici. */
const SON_AURIS = /^[\d\s]*cascos( inal| blue|\W*$)/i;

/**
 * El dibujo de un premio. `idioma` es el de la pantalla y solo desempata: se puede escribir en cualquiera de los dos. Un
 * «notebook», por ejemplo, es una laptop en español y una libreta en inglés.
 */
export function cualPremio(texto: string, idioma: Lang = "es"): Dibujo {
  if (ES_DESCUENTO.test(texto)) return "descuento";
  if (SON_AURIS.test(texto)) return "auris";
  const conocidas = (indice ??= armar()), palabras = partes(texto), raices = palabras.map(raiz), hallazgos: Hallazgo[] = [];
  // De qué idioma son las palabras de enlace y las que existen en uno solo: para arriba el inglés y para abajo el español.
  let enlaces = 0, propias = 0, corte = false, para = false;
  for (let i = 0; i < palabras.length; ) {
    const suelta = palabras[i] ?? "";
    let hay: Sentidos | undefined, largo = LARGO;
    while (largo && !(hay = conocidas.get(raices.slice(i, i + largo).join(" ")))) largo--;
    hay ??= sinDiminutivo(suelta).map((clave) => conocidas.get(clave)).find(Boolean);
    if (hay) {
      hallazgos.push({ ...hay, corte, para });
      propias += hay.en ? (hay.es ? 0 : 1) : -1;
    } else if (DEL_ESPANOL.test(suelta)) enlaces--;
    else if (DEL_INGLES.test(suelta)) {
      enlaces++;
      corte = true;
    } else para = false;
    if (/^(para|for)$/.test(suelta)) para = true;
    i += largo || 1;
  }
  // Si ni los enlaces ni las palabras dicen en qué idioma está escrito, vale el de la pantalla.
  const enIngles = (enlaces || propias || (idioma === "en" ? 1 : -1)) > 0, suyo = enIngles ? "en" : "es";
  const vistos = hallazgos.map((h) => ({ ...h, ...((h[suyo] ?? h.es ?? h.en) as Entrada) })).filter((h) => h[suyo] || h.destino !== "accesorio");
  // Lo que se puede estar regalando: lo de después de «para» no, y una palabra floja solo si no hay otra cosa.
  const cosas = vistos.filter((h) => !h.para || SIGUEN.includes(h.destino)), firmes = cosas.filter((h) => !h.floja), sirven = firmes.length ? firmes : cosas;
  const [primero] = sirven, antes = enIngles && !PRIMERO.includes(primero?.destino) ? sirven.filter((h) => !h.corte) : [];
  const elegido = antes.pop() ?? primero;
  if (!elegido) return "sorpresa";
  // Lo de adentro se busca en todo lo escrito, también en lo flojo y en lo de después de «para».
  const { destino } = vistos.find((h) => ADENTRO[elegido.destino]?.includes(h.destino)) ?? elegido;
  return destino in COSAS ? (destino as Dibujo) : "sorpresa";
}
