import { type Lang, textos } from "../idioma";
import { isTurnOrder, ordenSinComprobante, turnOrderText } from "./turnos";

/**
 * Los mensajes que salen de Tinkazo hacia un chat: una línea que invita a verlo y el enlace en el renglón de abajo. Nada más. Una
 * línea larga queda tapada en el chat, y con dos enlaces se arma la vista previa del equivocado.
 *
 * Quién ganó no se dice nunca, ni qué, ni cuántas personas: el chat lo muestra en la notificación, sin que nadie abra nada, y eso se
 * descubre viendo el show. Un orden de turnos y un Amigo secreto son otra cosa: ahí el resultado es para usarlo.
 *
 * Los usan el resultado (`draw.ts`), la pantalla de compartir (`compartir.ts`), Mis sorteos, el celular de quien mira y la página
 * de verificación: un mismo sorteo se cuenta igual desde todos lados. Por eso sale todo de `idioma.ts`, sin el diccionario entero.
 *
 * Lo que protege a quien lo recibe va adentro de la línea: de qué sorteo es, y si es de prueba o sin sello. Un mensaje con un enlace,
 * sin decir de dónde viene, es la forma exacta de una estafa, y en Prueba armar un sorteo no cuesta nada.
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
  /** El nombre del evento, si se sabe. */
  evento?: string;
}

/** Hasta cuántas personas nombra el aviso a quien ganó. Con más, la invitación de todos. */
const A_NOMBRAR = 3;

const juntaPersonas = (d: SorteoDelMensaje): boolean => d.personas !== undefined && d.personas !== d.total;

/** Si el sorteo es de Prueba: un sorteo sin sello no se selló en ninguna red, y lo dice él. */
const dePrueba = (d: SorteoDelMensaje): boolean => d.red === "testnet" && !d.sinSello;

/** Adelante de la línea va lo que hay que saber primero: que es un sorteo de prueba, y de qué empresa es. */
function conQuien(lang: Lang, d: SorteoDelMensaje, linea: string): string {
  const antes = [dePrueba(d) ? cad(lang, "msgPrueba") : "", d.empresa?.nombre ?? ""].filter(Boolean).join(", ");
  return antes ? `${antes}: ${linea}` : linea;
}

/** La invitación a verlo: "Mirá cómo salió el sorteo de Café del Centro". */
const invitacion = (lang: Lang, d: SorteoDelMensaje): string => conElEvento(d, rellenar(cad(lang, "msgMira"), { sorteo: elSorteo(lang, d) }));

/**
 * El mensaje de un sorteo: la invitación y el enlace. Un orden de turnos dice que es un orden. Si no tiene comprobante no hay enlace
 * que lo muestre, así que ahí el orden entero va en el mensaje.
 */
export function mensajeDeSorteo(lang: Lang, d: SorteoDelMensaje): string {
  const deTurnos = isTurnOrder(d.total, d.ganadores.length, d.premio);
  if (deTurnos) {
    if (ordenSinComprobante(d.total, d.ganadores.length, d.premio, !!d.sinSello)) return rellenar(cad(lang, "turnsMsgSin"), { orden: turnOrderText(d.ganadores) });
    const linea = cad(lang, "turnsMsgCab");
    const suelta = conQuien(lang, d, linea) === linea;
    return conEnlace(conQuien(lang, d, suelta ? linea : minuscula(linea)), d.enlace);
  }
  return conEnlace(invitacion(lang, d), d.enlace);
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
  return conEnlace(d.sorteo ? conElEvento(d.sorteo, linea) : linea, d.sinSello ? "" : d.enlace);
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
 * El mensaje de un evento: "Mirá cómo salió. Meetup de diciembre: 3 sorteos" y su enlace, o los de sus partes. Uno de Prueba lo dice al
 * contar: 3 sorteos de prueba. Si el nombre ya dice que son sorteos, va adelante: De prueba: Sorteos del 20 de octubre. Uno que junta los dos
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
  return conEnlace(rellenar(cad(lang, "msgMiraEvento"), { titulo: todos && yaLoDice ? `${cad(lang, "fotoPrueba")}: ${linea}` : linea }), d.enlaces);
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

/** El nombre del evento, si el sorteo es de uno. El de una empresa va con el nombre de ella. */
const suEvento = (d: SorteoDelMensaje): string => (d.empresa?.nombre ? "" : (d.evento ?? "").trim().replace(/\s+/g, " "));
/** El nombre que le puso quien organiza va aparte y como lo escribió: puede empezar con la palabra Sorteo. */
const conElEvento = (d: SorteoDelMensaje, linea: string): string => [linea, suEvento(d)].filter(Boolean).join(". ");

/** De qué sorteo es, con la empresa o con la fecha, y si es de prueba o sin sello: el sorteo de prueba del 16 de diciembre. */
function elSorteo(lang: Lang, d: SorteoDelMensaje): string {
  const cual = d.empresa?.nombre ? rellenar(cad(lang, "msgDeEmpresa"), { e: d.empresa.nombre }) : d.fecha && !suEvento(d) ? rellenar(cad(lang, "msgDelDia"), { f: diaYMes(lang, d.fecha) }) : "";
  return rellenar(cad(lang, d.sinSello ? "msgElSorteoSin" : dePrueba(d) ? "msgElSorteoPrueba" : "msgElSorteo"), { de: cual }).replace(/\s+/g, " ").trim();
}

/**
 * La línea del aviso a quien ganó: "Gabriela, tenés que ver cómo salió el sorteo de Café del Centro". La llama por su nombre y la invita,
 * sin decirle que ganó ni qué: lo descubre en el show, con el mismo enlace. Dice siempre de qué sorteo es.
 */
export function lineaParaQuienGano(lang: Lang, d: SorteoDelMensaje): string {
  const quienes = juntaPersonas(d) ? [...new Set(d.ganadores)] : [...d.ganadores];
  if (!quienes.length || quienes.length > A_NOMBRAR) return invitacion(lang, d);
  const pila = quienes.map((q) => (d.equipos ? q : nombreDePila(q)));
  // Dos personas con el mismo primer nombre van con el nombre entero: las dos tienen que saber que es para ellas.
  const w = lista(lang, pila.map((p, i) => (pila.indexOf(p) !== pila.lastIndexOf(p) ? (quienes[i] ?? p) : p)));
  return conElEvento(d, rellenar(cad(lang, quienes.length > 1 ? "msgTellVarios" : "msgTell"), { w, sorteo: elSorteo(lang, d) }));
}

/** Lo que va con la foto que manda quien ganó, la suya: de qué sorteo es. No invita a verlo, porque no lleva un enlace. */
export const lineaDeMiFoto = (lang: Lang, d: SorteoDelMensaje): string => conElEvento(d, rellenar(cad(lang, "msgMiFoto"), { sorteo: elSorteo(lang, d) }));

/** El aviso a quien ganó: su línea y el enlace. */
export const mensajeParaQuienGano = (lang: Lang, d: SorteoDelMensaje): string => conEnlace(lineaParaQuienGano(lang, d), d.enlace);
