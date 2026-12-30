/**
 * Las páginas de lectura: los juegos, cómo funciona, seguridad, historia y términos. No se escriben de nuevo: su contenido es el de su
 * archivo, palabra por palabra, y acá se le cambia la entrada y se le ponen las piezas nuevas. Así los textos legales no pueden cambiar
 * sin querer.
 */
import type { Dibujo } from "../../premios-vivos/dibujos";
import { esDelEnvio } from "../../costo-del-envio";
import { clavesDe } from "../../numeros-en-las-paginas-build";
import type { Contexto, Pagina } from "../en-el-build";
import { aLaCarrera, aLaRuleta, conPremio, deVinilo, fotoDelMundo, mundo, mundoAtras, tx, type Aqui, type Textos } from "../piezas";
import { svgDeLlama } from "../../ui/llama-lanuda";
import { sinFlecha } from "../textos";

const COMILLAS = '"';

/** Un pedazo entre dos marcas, sin ellas, o un error si la página cambió de forma. */
export function entre(html: string, desde: string, hasta: string): string {
  const a = html.indexOf(desde), b = html.indexOf(hasta, a + desde.length);
  if (a < 0 || b < 0) throw new Error(`La página ya no trae ${desde}`);
  return html.slice(a + desde.length, b);
}

/** La clave de lo primero que lleva esa marca: el rótulo, el titular o la bajada de la página. */
export function claveDe(html: string, marca: string): string {
  const etiqueta = entre(html, marca, ">"), k = /data-i="([^"]+)"/.exec(etiqueta)?.[1];
  if (!k) throw new Error(`Lo que lleva ${marca} ya no tiene su texto`);
  return k;
}

/**
 * Los bloques que dependen de lo que está prendido, resueltos al armar: el que va sale escrito con sus números, y el que no va no viaja.
 * Un bloque del envío va con lo que cuesta mandar un premio, y no con el costo del retiro. El de la compra queda como está, porque
 * también se abre en un piloto.
 */
export function abrirMoldes(html: string, c: Contexto): string {
  let salida = html;
  for (const [marca, cual] of [["data-con-comision", c.comision], ["data-con-retiro", c.retiro], ["data-con-evento", c.evento]] as const) {
    const abre = `<template ${marca}>`, cierra = "</template>";
    for (let a = salida.indexOf(abre); a >= 0; a = salida.indexOf(abre)) {
      const b = salida.indexOf(cierra, a);
      if (b < 0) throw new Error(`Un ${abre} no se cierra`);
      const adentro = salida.slice(a + abre.length, b);
      const { poner } = cual === c.retiro && clavesDe(adentro).some(esDelEnvio) ? c.envio : cual;
      salida = salida.slice(0, a) + (cual.hay ? poner(adentro) : "") + salida.slice(b + cierra.length);
    }
  }
  return salida;
}

/**
 * El contenido de hoy sin su entrada y sin los estilos escritos a mano, que eran los del aspecto anterior. El de un dibujo se queda: el
 * molde de la llama de las tarjetas de mesa no ocupa lugar por el suyo, y con un renglón de más se imprimían en dos hojas.
 */
export function contenido(c: Contexto): string {
  const main = entre(c.deHoy, "<main>", "</main>"), fin = main.indexOf("</section>") + "</section>".length;
  return sinFlecha(abrirMoldes(main.slice(fin), c))
    .replace(/(<svg [^>]*)? style="[^"]*"/g, (todo, dibujo?: string) => (dibujo ? todo : ""))
    .replaceAll('class="primary cta cta-pagina"', 'class="primary cta cta-pagina s-tecla"')
    .replaceAll('<details class="tecnico">', '<details class="tecnico s-panel">');
}

interface Cara {
  readonly aqui: Aqui;
  readonly fondo: string;
  readonly figura: string;
  /** Lo que se le cambia al contenido, si algo. */
  readonly arreglo?: (html: string, t: Textos) => string;
  /** Su código, si no es el de todas las de lectura. */
  readonly guiones?: readonly string[];
  readonly sinSangria?: boolean;
  /** Si al final muestra guías del blog: su hoja las trae. */
  readonly conGuias?: boolean;
}

export const lectura = (nombre: string, { aqui, fondo, figura, arreglo = (h) => h, guiones = ["/src/sitio/lectura.ts"], sinSangria = false, conGuias = false }: Cara): Pagina => (c) => {
  const { t, deHoy } = c;
  return {
    aqui,
    clase: `s-lectura s-${nombre}`,
    main: `
  <section class="s-esc s-entrada">${fondo}
    <div class="s-dentro"><div class="s-dice">${tx(t, "p", claveDe(deHoy, `class=${COMILLAS}sticker${COMILLAS}`), "s-rotulo")}${tx(t, "h1", claveDe(deHoy, "<h1"), "s-titulo")}${tx(t, "p", claveDe(deHoy, `class=${COMILLAS}lead${COMILLAS}`), "lead s-bajada")}</div><div class="s-figura">${figura}</div></div>
  </section>
  <div class="s-contenido">${arreglo(contenido(c), t)}</div>`,
    guiones,
    sinSangria,
    hojas: [conGuias ? "/src/sitio/lectura-con-guias.css" : "/src/sitio/lectura.css"],
  };
};

export const quien = (nombre: string, cosa: Dibujo): string => conPremio(nombre, cosa, { muestra: "a la vista" });

/** Cada juego con su foto en 3D y su botón para verlo. La ruleta y la carrera llevan además a su página. */
function losJuegos(html: string, t: Textos): string {
  const ancho = "(min-width: 900px) calc((min(100vw, 1200px) - 68px) * 5 / 9), calc(100vw - 36px)";
  return html
    .replace(/<picture>\s*(?:<source [^>]+>\s*)*<img src="\/juegos\/([a-z]+)\.webp"[^>]*alt="([^"]*)" \/>\s*<\/picture>/g, (_, id: string, alt: string) => `<a class="s-foto" href="/?demo=${id}" tabindex="-1" aria-hidden="true">${fotoDelMundo(id, { alt, primero: id === "race", ancho })}</a><!--${id}-->`)
    .replace(/<!--([a-z]+)-->([\s\S]*?)(<\/div>\s*<\/article>)/g, (_, id: string, medio: string, cierre: string) => `${medio}<div class="s-ver">${tx(t, "a", "pjVer", "s-boton", ` href="/?demo=${id}"`)}${id === "wheel" ? aLaRuleta(t) : id === "race" ? aLaCarrera(t) : ""}</div>${cierre}`);
}

/** Donde se cuenta la llama, está la llama. */
function conLaLlama(html: string): string {
  const donde = /<article class="nota">(?=\s*<h3 data-i="hiLlamaT")/;
  if (!donde.test(html)) throw new Error("historia.html ya no cuenta la llama donde va su dibujo.");
  return html.replace(donde, () => `<article class="nota s-con-llama">${svgDeLlama("saluda", "grande")}`);
}

export const LECTURA: Readonly<Record<string, Pagina>> = {
  "juegos.html": lectura("juegos", { aqui: "juegos", fondo: mundo("toborochi", { primero: true }), figura: quien("Carla Vargas", "pelota"), arreglo: losJuegos, conGuias: true }),
  "como-funciona.html": lectura("como", { aqui: "como", fondo: mundoAtras("trompo"), figura: deVinilo("estrella"), conGuias: true }),
  "seguridad.html": lectura("seguridad", { aqui: "seguridad", fondo: mundoAtras("sapo"), figura: deVinilo("candado") }),
  "historia.html": lectura("historia", { aqui: "historia", fondo: mundo("race", { primero: true }), figura: "", arreglo: conLaLlama }),
  "terminos.html": lectura("terminos", { aqui: "terminos", fondo: mundoAtras("toborochi"), figura: quien("Nora Salazar", "libro"), guiones: ["/src/sitio/lectura.ts", "/src/evento-en-las-paginas.ts"], sinSangria: true }),
};
