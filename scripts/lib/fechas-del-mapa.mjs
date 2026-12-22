/**
 * La fecha de cada página en el mapa del sitio (`public/sitemap.xml`), que tiene que ser la del último cambio de su texto: un
 * buscador le hace caso solo si es cierta.
 *
 * `fechas-del-mapa.json` guarda, por página, su fecha y la huella de lo que decía ese día (`huellaDeLaPagina`). Si el texto
 * cambia, la huella deja de coincidir y la prueba (`fechas-del-mapa.test.mjs`) lo dice. `node scripts/fechas-del-mapa.mjs` pone
 * al día las dos cosas.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { direccionDe, paginasPublicas } from "./paginas-publicas.mjs";
import { huellaDeLaPagina } from "./texto-de-la-pagina.mjs";

/** Dónde vive el registro, desde la raíz del repositorio. */
export const REGISTRO = "scripts/lib/fechas-del-mapa.json";
export const MAPA = "public/sitemap.xml";

/** La huella de cada página pública, tal como está escrita hoy: `{ "precios.html": "a1b2..." }`. */
export function huellasDeHoy(raiz, diccionario) {
  return Object.fromEntries(paginasPublicas(raiz).map((p) => [p, huellaDeLaPagina(readFileSync(join(raiz, p), "utf8"), diccionario)]));
}

/** Las fechas del mapa: `{ "precios.html": "2026-12-22" }`, por la dirección de cada página. */
export function fechasDelMapa(xml, paginas) {
  const porDireccion = new Map([...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g)].map((m) => [m[1], m[2]]));
  return Object.fromEntries(paginas.map((p) => [p, porDireccion.get(direccionDe(p)) ?? null]));
}

/** Qué está mal, en frases para quien cambió el texto. Vacío: el mapa dice la verdad. */
export function problemasDelMapa({ huellas, registro, xml }) {
  const problemas = [];
  const enElMapa = fechasDelMapa(xml, Object.keys(huellas));
  for (const [pagina, huella] of Object.entries(huellas)) {
    const anotada = registro[pagina];
    if (enElMapa[pagina] === null) problemas.push(`${pagina} no está en ${MAPA}: sumá su entrada, igual que las otras.`);
    else if (!anotada || anotada.huella !== huella) problemas.push(`Cambió el texto de ${pagina} y su fecha en el mapa del sitio no.`);
    else if (enElMapa[pagina] !== anotada.fecha) problemas.push(`${MAPA} dice ${enElMapa[pagina]} para ${pagina}, y su texto cambió por última vez el ${anotada.fecha}.`);
  }
  for (const pagina of Object.keys(registro)) if (!(pagina in huellas)) problemas.push(`${pagina} ya no es una página pública y sigue en ${REGISTRO}.`);
  return problemas;
}

/**
 * El registro y el mapa puestos al día: las páginas cuyo texto cambió llevan la fecha `hoy`, y las demás, la que tenían.
 * Lanza un error si a una página le falta su entrada en el mapa: qué dice de ella se escribe a mano.
 */
export function alDia({ huellas, registro, xml, hoy }) {
  const nuevo = {};
  const cambiaron = [];
  let mapa = xml;
  for (const [pagina, huella] of Object.entries(huellas)) {
    const igual = registro[pagina]?.huella === huella;
    if (!igual) cambiaron.push(pagina);
    nuevo[pagina] = igual ? registro[pagina] : { fecha: hoy, huella };
    const entrada = `<loc>${direccionDe(pagina)}</loc>`;
    const desde = mapa.indexOf(entrada);
    const abre = mapa.indexOf("<lastmod>", desde);
    const cierra = mapa.indexOf("</lastmod>", abre);
    if (desde < 0 || abre < 0 || cierra < 0 || abre > mapa.indexOf("</url>", desde)) throw new Error(`${pagina} no está en ${MAPA}: sumá su entrada, igual que las otras.`);
    mapa = `${mapa.slice(0, abre)}<lastmod>${nuevo[pagina].fecha}${mapa.slice(cierra)}`;
  }
  return { registro: nuevo, xml: mapa, cambiaron };
}

/** El registro como se guarda: un renglón por página, para que dos cambios a la vez no se pisen. */
export function registroEnTexto(registro) {
  const renglones = Object.entries(registro).map(([pagina, r]) => `  ${JSON.stringify(pagina)}: { "fecha": ${JSON.stringify(r.fecha)}, "huella": ${JSON.stringify(r.huella)} }`);
  return `{\n${renglones.join(",\n")}\n}\n`;
}
