import { type Lang, textos } from "../idioma";
import { lugaresDeMeta, premioDeLugarEn } from "../ui/lugares-de-meta";
import { withRepeatCounts } from "../ui/repeated-names";
import { isTurnOrder, ordenSinComprobante, turnOrderText } from "./turnos";

/**
 * Los mensajes que salen de Tinkazo hacia un chat: una línea que dice qué es y el enlace en el renglón de abajo. Nada más. Una
 * línea larga queda tapada en el chat, y con dos enlaces se arma la vista previa del equivocado. La foto dice el resto.
 *
 * Los usan el resultado (`draw.ts`), la pantalla de compartir (`compartir.ts`), Mis sorteos, el celular de quien mira y la página
 * de verificación: un mismo sorteo se cuenta igual desde todos lados. Por eso sale todo de `idioma.ts`, sin el diccionario entero.
 *
 * Lo que protege a quien lo recibe va adentro de la línea: Sorteo de prueba adelante, sin sello al final, y en el aviso a quien
 * ganó, de qué sorteo es y si es de prueba. Un ganaste con un enlace, sin decir dónde, es la forma exacta de una estafa, y en Prueba
 * armar un sorteo no cuesta nada.
 */

/** El texto de una clave en el idioma pedido. Si falta, la clave misma. */
function cad(lang: Lang, clave: string): string {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
}

/** Reemplaza las marcas {así} en una sola pasada: lo que se pone no se vuelve a mirar. */
function rellenar(plantilla: string, datos: Record<string, string | number>): string {
  return plantilla.replace(/\{(\w+)\}/g, (marca, clave: string) => (clave in datos ? String(datos[clave]) : marca));
}

/** "Ana, Beto y Carla" / "Ana, Beto and Carla". */
const lista = (lang: Lang, nombres: readonly string[]): string => new Intl.ListFormat(lang === "es" ? "es" : "en-GB", { type: "conjunction" }).format(nombres);

const minuscula = (texto: string): string => texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1);

/** La línea, y el enlace en el renglón de abajo. Sin enlace, la línea sola. */
const conEnlace = (linea: string, enlace: string): string => (enlace ? `${linea}\n${enlace}` : linea);

/** Lo que el mensaje cuenta de un sorteo. */
export interface SorteoDelMensaje {
  /** El enlace del comprobante, o "" si no hay. */
  enlace: string;
  /** Quienes salieron, en orden, con el nombre que se muestra y sin la marca de la línea sellada. */
  ganadores: readonly string[];
  /** Cuántas líneas tiene la lista. */
  total: number;
  /** Cuántas personas, si no es una línea por persona: ahí quien salió más de una vez va una sola vez, con su cuenta. */
  personas?: number;
  premio: string;
  /** Cuándo se selló, en segundos. */
  fecha?: number;
  /** La red donde se selló: "testnet" es el modo Prueba. */
  red?: string;
  sinSello?: boolean;
  /** La lista es de equipos. */
  equipos?: boolean;
  /** La empresa que sortea, si es su campaña. */
  empresa?: { nombre: string };
}

/** Hasta cuántas personas se nombran. Con más, cuántas son: la foto y el enlace dicen quiénes. */
export const A_NOMBRAR = 3;

const juntaPersonas = (d: SorteoDelMensaje): boolean => d.personas !== undefined && d.personas !== d.total;

/** Si el sorteo es de Prueba: un sorteo sin sello no se selló en ninguna red, y lo dice él. */
const dePrueba = (d: SorteoDelMensaje): boolean => d.red === "testnet" && !d.sinSello;

/** Adelante de la línea va lo que hay que saber primero: que es un sorteo de prueba, y de qué empresa es. */
function conQuien(lang: Lang, d: SorteoDelMensaje, linea: string): string {
  const antes = [dePrueba(d) ? cad(lang, "msgPrueba") : "", d.empresa?.nombre ?? ""].filter(Boolean).join(", ");
  return antes ? `${antes}: ${linea}` : linea;
}

/**
 * El mensaje de un sorteo: "Ganó Gabriela Flores" y el enlace. Un orden de turnos dice que es un orden, y no quién ganó. Si no tiene
 * comprobante no hay enlace que lo muestre, así que ahí el orden entero va en el mensaje.
 */
export function mensajeDeSorteo(lang: Lang, d: SorteoDelMensaje): string {
  const deTurnos = isTurnOrder(d.total, d.ganadores.length, d.premio);
  if (deTurnos) {
    if (ordenSinComprobante(d.total, d.ganadores.length, d.premio, !!d.sinSello)) return rellenar(cad(lang, "turnsMsgSin"), { orden: turnOrderText(d.ganadores) });
    const linea = cad(lang, "turnsMsgCab");
    const suelta = conQuien(lang, d, linea) === linea;
    return conEnlace(conQuien(lang, d, suelta ? linea : minuscula(linea)), d.enlace);
  }
  const quienes = juntaPersonas(d) ? withRepeatCounts(lang, d.ganadores) : [...d.ganadores];
  const n = quienes.length;
  const plantilla = n === 1 ? "msgGano" : n <= A_NOMBRAR ? "msgGanaron" : d.equipos && !juntaPersonas(d) ? "fotoGanaronEquipos" : "fotoGanaron";
  // El verbo va primero en español: después de los dos puntos, en minúscula. En inglés va primero el nombre, que no se toca.
  const texto = cad(lang, plantilla);
  const sola = conQuien(lang, d, "") === "";
  const linea = rellenar(!sola && lang === "es" ? minuscula(texto) : texto, { w: lista(lang, quienes), n });
  return conEnlace(conQuien(lang, d, d.sinSello ? rellenar(cad(lang, "msgSinSello"), { m: linea }) : linea), d.enlace);
}

/**
 * El aviso de un turno: "Te toca el turno 3 de 12" y el enlace. `turn` cuenta desde 1. Sin sello no hay enlace que lo muestre. Con
 * `sorteo`, dice de cuál es y si es de prueba, como el aviso a quien ganó: Te toca el turno 3 de 12 en el sorteo de prueba del 16
 * de diciembre.
 */
export function turnNotice(lang: Lang, d: { turn: number; of: number; enlace: string; sinSello?: boolean; sorteo?: SorteoDelMensaje }): string {
  const linea = d.sorteo
    ? rellenar(cad(lang, "turnsTellEn"), { k: d.turn, n: d.of, sorteo: elSorteo(lang, { ...d.sorteo, ...(d.sinSello ? { sinSello: true } : {}) }) })
    : rellenar(cad(lang, d.sinSello ? "turnsTellSin" : "turnsTell"), { k: d.turn, n: d.of });
  return conEnlace(linea, d.sinSello ? "" : d.enlace);
}

/**
 * El mensaje del grupo para un Amigo secreto: que ya salió y que cada quien recibe el suyo. Sin el reparto y sin enlace: el
 * comprobante completo lo revela, y se comparte después del intercambio. Con nombre propio lo dice, con el de por siempre no.
 */
export function amigoMessage(lang: Lang, d: { prize?: string }): string {
  const propio = (d.prize ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
  const esElDeSiempre = !propio || /^(?:amigo\s+secreto|secret\s+santa)$/i.test(propio);
  return esElDeSiempre ? cad(lang, "amigoMsgCab") : rellenar(cad(lang, "amigoMsgNombre"), { nombre: propio });
}

/**
 * El mensaje de un evento: "Meetup de diciembre: 3 sorteos" y su enlace, o los de sus partes. Uno de Prueba lo dice al contar: 3
 * sorteos de prueba. Si el nombre ya dice que son sorteos, va adelante: De prueba: Sorteos del 20 de octubre. Uno que junta los dos
 * modos (`algunosDePrueba`) dice cuántos son de prueba: 3 sorteos, 1 de prueba.
 */
export function mensajeDeEvento(lang: Lang, d: { titulo: string; sorteos: number; enlaces: string; sinSello?: number; prueba?: boolean; algunosDePrueba?: number }): string {
  const sin = d.sinSello ?? 0;
  const dePrueba = d.algunosDePrueba ?? 0;
  // El nombre por defecto ya dice que son sorteos: Sorteos del 20 de octubre de 2026.
  const yaLoDice = /^\s*(?:sorteos|draws)\s/i.test(d.titulo);
  const todos = !!d.prueba && !dePrueba;
  const prueba = todos && !yaLoDice;
  const cuantos = d.sorteos === 1 ? cad(lang, prueba ? "evUnSorteoPrueba" : "evUnSorteo") : rellenar(cad(lang, prueba ? "evNSorteosPrueba" : "evNSorteos"), { n: d.sorteos });
  const linea = [
    yaLoDice ? d.titulo : `${d.titulo}: ${cuantos}`,
    ...(dePrueba ? [rellenar(cad(lang, dePrueba === 1 ? "msgEvUnoDePrueba" : "msgEvAlgunosDePrueba"), { k: dePrueba })] : []),
    ...(sin === 0 ? [] : [sin === d.sorteos ? cad(lang, "msgEvSinSello") : rellenar(cad(lang, "msgEvAlgunosSin"), { s: sin })]),
  ].join(", ");
  return conEnlace(todos && yaLoDice ? `${cad(lang, "fotoPrueba")}: ${linea}` : linea, d.enlaces);
}

/** Un premio que empieza con un artículo o un número entra en la frase en español: ganaste una mochila. Uno que no, se deja como se escribió. */
export const premioConArticulo = (premio: string): string | null => (/^(?:un|una|unos|unas|el|la|los|las|dos|tres|\d+)\s/i.test(premio) ? minuscula(premio) : null);

/** Las palabras con las que un nombre no puede quedar solo: los de Los Cóndores. */
const SUELTAS = /^(?:de|del|la|las|los|el|y|da|do|dos|van|von|san|santa|the|of|team|equipo|grupo|mesa)$/iu;

/** Cómo se le habla a una persona: por su primer nombre. Un equipo, un usuario o cualquier cosa que no parezca un nombre va entera. */
export function nombreDePila(nombre: string): string {
  const partes = nombre.trim().split(/\s+/u);
  const [primero = ""] = partes;
  const parecenNombres = partes.length > 1 && partes.every((p) => /^\p{L}[\p{L}\p{M}'’-]*\.?$/u.test(p));
  return parecenNombres && primero.length > 2 && !primero.endsWith(".") && !SUELTAS.test(primero) ? primero : nombre.trim();
}

/** "16 de diciembre" / "December 16". */
const diaYMes = (lang: Lang, segundos: number): string => new Intl.DateTimeFormat(lang === "es" ? "es" : "en-US", { day: "numeric", month: "long" }).format(new Date(segundos * 1000));

/** De qué sorteo es, con la empresa o con la fecha, y si es de prueba o sin sello: el sorteo de prueba del 16 de diciembre. */
function elSorteo(lang: Lang, d: SorteoDelMensaje): string {
  const cual = d.empresa?.nombre ? rellenar(cad(lang, "msgDeEmpresa"), { e: d.empresa.nombre }) : d.fecha ? rellenar(cad(lang, "msgDelDia"), { f: diaYMes(lang, d.fecha) }) : "";
  return rellenar(cad(lang, d.sinSello ? "msgElSorteoSin" : dePrueba(d) ? "msgElSorteoPrueba" : "msgElSorteo"), { de: cual }).replace(/\s+/g, " ").trim();
}

/**
 * La línea del aviso a quien ganó: "Gabriela, ganaste una mochila en el sorteo de Café del Centro". Dice siempre de qué sorteo es,
 * con la empresa o con la fecha, y si es de prueba: el sorteo de prueba del 16 de diciembre. Si el premio no empieza con un
 * artículo va al final, para no romper una marca.
 */
export function lineaParaQuienGano(lang: Lang, d: SorteoDelMensaje): string {
  const quienes = juntaPersonas(d) ? [...new Set(d.ganadores)] : [...d.ganadores];
  const varios = quienes.length > 1;
  // Con un premio por lugar, a quien ganó uno solo se le dice el suyo, y a varios los de sus lugares, sin los rótulos. Si son más de
  // los que se leen en una línea, la línea no los nombra: los dice la foto.
  const deLugar = lugaresDeMeta(d.premio) ? [...new Set(d.ganadores.map((_, i) => premioDeLugarEn(d.premio, i + 1) ?? "").filter(Boolean))] : null;
  const suyos = deLugar && (!varios || deLugar.length <= A_NOMBRAR) ? deLugar.map((p, i) => (i > 0 && lang === "es" ? (premioConArticulo(p) ?? p) : p)) : null;
  const premio = suyos ? lista(lang, suyos) : deLugar ? "" : d.premio.trim();
  const sorteo = elSorteo(lang, d);
  if (quienes.length > A_NOMBRAR) {
    const cuantos = rellenar(cad(lang, d.equipos && !juntaPersonas(d) ? "fotoGanaronEquipos" : "fotoGanaron"), { n: quienes.length });
    return rellenar(cad(lang, premio ? "msgTellMuchosPremio" : "msgTellMuchos"), { cuantos, sorteo, premio });
  }
  const pila = quienes.map((q) => (d.equipos ? q : nombreDePila(q)));
  // Dos personas con el mismo primer nombre van con el nombre entero: las dos tienen que saber que es para ellas.
  const w = lista(lang, pila.map((p, i) => (pila.indexOf(p) !== pila.lastIndexOf(p) ? (quienes[i] ?? p) : p)));
  const adentro = lang === "es" && !varios ? premioConArticulo(premio) : null;
  const clave = !premio ? (varios ? "msgTellVarios" : "msgTell") : adentro ? "msgTellPremioAdentro" : varios ? "msgTellVariosPremio" : "msgTellPremio";
  return rellenar(cad(lang, clave), { w, sorteo, premio: adentro ?? premio });
}

/** El aviso a quien ganó: su línea y el enlace. */
export const mensajeParaQuienGano = (lang: Lang, d: SorteoDelMensaje): string => conEnlace(lineaParaQuienGano(lang, d), d.enlace);
