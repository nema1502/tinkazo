/**
 * Qué dibujo le toca a lo que la persona escribió. Se decide acá mismo, en su aparato: este archivo no pide nada a la red, no
 * guarda nada y no toca lo que se sella. El nombre del premio queda tal como lo escribió.
 *
 * Lo que manda es lo que se regala, y eso depende del idioma. En español va primero («Mochila para laptop») y en inglés va al
 * final («Laptop backpack»), antes del primer «for» u «of». Lo que no se reconoce es la caja sorpresa.
 */

import type { Lang } from "../idioma";
import { COSAS, SIN_DIBUJO, type Cosa } from "./catalogo";
import type { Dibujo } from "./dibujos";

/** Un dibujo, o ninguno para lo que se reconoce y va igual con la caja sorpresa. */
type Destino = Dibujo | "ninguno";

/** Lo escrito, sin tildes ni mayúsculas, en palabras, números y signos. */
const partes = (texto: string): string[] => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z]+|\d+(?:x\d+)?|[$€%]/g) ?? [];

/** Una palabra sin su plural, para comparar. Se le hace lo mismo a la lista y a lo escrito, así que no importa si queda rara. */
function raiz(palabra: string): string {
  const corta = palabra.replace(/([^s])s$/, "$1").replace(/e$/, "");
  return (corta.length < 3 ? palabra : corta).replace(/z$/, "c").replace(/([^aeiou])y$/, "$1i");
}

interface Entrada {
  readonly destino: Destino;
  /** Vale solo si no hay ninguna otra palabra conocida. */
  readonly floja: boolean;
}

type Indice = ReadonlyMap<string, Entrada>;
let indices: Readonly<Record<Lang, Indice>> | undefined;

function armar(idioma: Lang): Indice {
  const salida = new Map<string, Entrada>();
  for (const [destino, [es, en, ambos = ""]] of [...Object.entries(COSAS), ["ninguno", SIN_DIBUJO]] as [Destino, Cosa][]) {
    // Antes de la barra va el nombre, que es una frase entera. Lo que no tiene dibujo no tiene nombre.
    const propias = (idioma === "es" ? es : en).split("|"), nombre = destino === "ninguno" ? [] : propias.splice(0, 1);
    for (const p of [...ambos.split(" "), ...propias.join(" ").split(" "), ...nombre]) if (p) salida.set(partes(p).map(raiz).join(" "), { destino, floja: p[0] === "?" });
  }
  return salida;
}

/** «Gorrito», «tacita» y «cafecito» son una gorra, una taza y un café. */
function sinDiminutivo(palabra: string): string[] {
  const base = /^(.{2,})it[oa]$/.exec(palabra)?.[1];
  return base ? [base, `${base}o`, `${base}a`, base.replace(/c$/, "za"), base.replace(/c$/, "")].map(raiz) : [];
}

interface Hallazgo {
  readonly lugar: number;
  /** Lo que quiere decir en cada idioma. En algunos falta, y en pocos cambia. */
  readonly es?: Entrada;
  readonly en?: Entrada;
}

/** Hasta tres palabras seguidas forman una frase. */
const LARGO = 3;
const DEL_ESPANOL = new Set("a al con de del el en la las los para por un una unas unos y".split(" "));
const DEL_INGLES = new Set("and at for from in of on the to with your".split(" "));

/** Un premio que lleva a otro adentro: una entrada al cine es el cine, y una bolsa de dulces son los dulces. */
const ADENTRO: Readonly<Partial<Record<Destino, readonly Destino[]>>> = {
  entrada: ["cine", "credencial", "gimnasio", "viaje", "curso", "ninguno"],
  bolsa: ["chocolate", "cafe", "ninguno"],
  termo: ["ninguno"],
  taza: ["ninguno"],
  vale: ["descuento", "usdc"],
};

/** «50% off», «20 % en tu compra» y «2x1». Un 100% suelto no: es el algodón de la polera o la beca entera. */
const ES_DESCUENTO = /\d ?%? ?off\b|\d ?% ?(?:en|on)\b|\b[2-9] ?x ?[1-9]\b(?! ?c?m\b)/i;

/**
 * El dibujo de un premio. `idioma` es el de la pantalla y solo desempata: se puede escribir en cualquiera de los dos. Un
 * «notebook», por ejemplo, es una laptop en español y una libreta en inglés.
 */
export function cualPremio(texto: string, idioma: Lang = "es"): Dibujo {
  indices ??= { es: armar("es"), en: armar("en") };
  const palabras = partes(texto), raices = palabras.map(raiz);
  const buscar = (clave: string, lugar: number): Hallazgo | undefined => {
    const es = indices?.es.get(clave), en = indices?.en.get(clave);
    return es || en ? { lugar, es, en } : undefined;
  };
  const hallazgos: Hallazgo[] = [];
  let ingles = 0, espanol = 0, corte = Infinity;
  for (let i = 0; i < palabras.length; ) {
    let hay: Hallazgo | undefined, largo = Math.min(LARGO, palabras.length - i);
    for (; largo > 0; largo--) if ((hay = buscar(raices.slice(i, i + largo).join(" "), i))) break;
    const suelta = palabras[i] ?? "";
    hay ??= sinDiminutivo(suelta).map((clave) => buscar(clave, i)).find(Boolean);
    if (hay) hallazgos.push(hay);
    else if (DEL_ESPANOL.has(suelta)) espanol++;
    else if (DEL_INGLES.has(suelta)) {
      ingles++;
      corte = Math.min(corte, i);
    }
    i += Math.max(1, largo);
  }
  if (ES_DESCUENTO.test(texto)) return "descuento";
  if (!hallazgos.length) return palabras.includes("%") ? "descuento" : "sorpresa";
  // En qué idioma está escrito: lo dicen las palabras de enlace, después las que existen en uno solo y al final la pantalla.
  const soloEn = (l: Lang, otro: Lang): boolean => hallazgos.some((h) => h[l] && !h[otro]);
  const enIngles = espanol !== ingles ? ingles > espanol : soloEn("es", "en") !== soloEn("en", "es") ? soloEn("en", "es") : idioma === "en";
  const vistos = hallazgos.map(({ lugar, es, en }) => ({ lugar, ...((enIngles ? en ?? es : es ?? en) as Entrada) }));
  const firmes = vistos.filter((h) => !h.floja), sirven = firmes.length ? firmes : vistos;
  const antes = enIngles ? sirven.filter((h) => h.lugar < corte) : [];
  const elegido = antes[antes.length - 1] ?? sirven[0];
  const { destino } = sirven.find((h) => elegido && ADENTRO[elegido.destino]?.includes(h.destino)) ?? elegido ?? { destino: "ninguno" };
  return destino === "ninguno" ? "sorpresa" : destino;
}
