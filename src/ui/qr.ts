/**
 * El QR del comprobante, generado acá.
 *
 * Antes se pedía a un servicio ajeno, y eso tenía dos problemas de fondo.
 *
 * El primero es de privacidad, y es el que importa. El comprobante viaja en el
 * fragmento de la URL justamente para que los nombres de los participantes no
 * lleguen ni a los registros del hosting. Mandar esa misma URL como parámetro
 * de consulta a otro servidor tiraba toda esa disciplina a la basura: los
 * nombres salían del navegador igual, solo que a otro lado.
 *
 * El segundo es práctico. El QR aparece en el momento del ganador, con la sala
 * mirando, y dependía del wifi del evento. Ahora se dibuja en el navegador y
 * funciona con la red caída.
 *
 * Se usa `qrcode-generator`, que es una implementación conocida y chica, en vez
 * de escribir una a mano: un QR mal armado falla en silencio y recién se
 * descubre cuando alguien no puede escanearlo.
 */

import { marcarQr } from "../contar";
import { loQueDice } from "./qr-dicho";

/** Cuánto mide el QR chico en píxeles de CSS, como mínimo. */
const SIZE = 200;
/** Margen obligatorio alrededor, en módulos. Sin esto muchos lectores fallan. */
const QUIET = 4;
/** Hasta este largo, el enlace es corto y el QR lleva más corrección de errores. */
const CORTO = 80;

/**
 * Dibuja el QR del enlace y devuelve una imagen lista para `src`.
 *
 * Devuelve `null` si el enlace no entra en un QR, que pasa con listas muy
 * grandes. En ese caso quien llama debería esconder el recuadro en vez de
 * mostrar uno roto: el enlace de todos modos se puede copiar y compartir.
 */
export async function qrDataUrl(text: string): Promise<string | null> {
  return (await dibujar(text, SIZE))?.url ?? null;
}

/**
 * Pone el QR en la imagen al tamaño en que se dibujó, para que el navegador
 * no lo reescale. Reescalado, un comprobante largo perdía módulos: de 339 a
 * 140 px quedaba en 1,2 px por módulo y no lo leía ningún celular (revisión
 * del 16 de octubre de 2026). `ancho` es lo que se quiere ocupar, en px de CSS.
 */
export async function pintarQr(img: HTMLImageElement, text: string, ancho = SIZE, fijo = false, exigirLegible = false, alto = Infinity): Promise<boolean> {
  if (fijo) return pintarQrFijo(img, text, ancho, exigirLegible, alto);
  const qr = await dibujar(text, ancho);
  if (!qr) return false;
  loQueDice.set(img, text);
  img.src = qr.url;
  img.style.width = img.style.height = `${qr.lado}px`;
  return true;
}

/** Lo menos que mide un módulo del QR fijo: en px de CSS al elegir el tamaño y en px del equipo al dibujarlo. */
const MODULO_FIJO_MIN = 3;

/**
 * Las medidas del QR de tamaño fijo, para un QR de `total` módulos (con su margen) en un espacio de `disponible` px de CSS.
 *
 * - El tamaño en pantalla (`lado`) es un número entero de px de CSS por módulo y NO mira la densidad de la pantalla: con
 *   el zoom o en otra pantalla el QR mide lo mismo.
 * - El lienzo se dibuja con `cell` px del equipo por módulo, que alcanza para la densidad de ahora (nunca menos de 3). Con una
 *   densidad entera es exacto: cada módulo cae en píxeles enteros y nada se reescala.
 */
export function medidasFijas(total: number, disponible: number, dpr: number): { modulo: number; lado: number; cell: number; entra: boolean } {
  const entero = Math.floor(disponible / total);
  const modulo = Math.max(MODULO_FIJO_MIN, entero);
  // `entra`: con el lugar que hay, cada módulo mide al menos lo mínimo. Si no, el QR de 3 px por módulo se pasaría del lugar y
  // el navegador lo achicaría (`max-width`), dejando módulos que ninguna cámara lee: quien pide que se lea no lo dibuja.
  return { modulo, lado: modulo * total, cell: Math.max(MODULO_FIJO_MIN, Math.ceil(modulo * dpr)), entra: entero >= MODULO_FIJO_MIN };
}

/** Lo menos que mide un módulo cuando la ventana es tan baja que no entra el de siempre: en px del equipo y en px de CSS. */
const MODULO_JUSTO = { equipo: 4, css: 2 };

/**
 * Con el zoom alto el lugar se achica en px de CSS pero no en la pantalla: 2,5 px de CSS al 200 % son 5 px del equipo, más que los 3 de
 * siempre sin zoom. Cada módulo cae en px enteros del equipo, así el navegador no lo reescala y se lee. `zoom` va aparte de la densidad: en
 * una pantalla Retina sin zoom esos 2,5 px se verían más chicos que los de siempre. Así nunca se ven más chicos. `null` si ni así entra.
 */
export function medidasConZoom(total: number, disponible: number, dpr: number, zoom: number): { lado: number; cell: number } | null {
  const cell = Math.floor((disponible * dpr) / total), css = cell / dpr;
  return cell >= MODULO_JUSTO.equipo && css >= MODULO_JUSTO.css && css * Math.min(zoom, dpr) >= MODULO_FIJO_MIN ? { lado: (cell * total) / dpr, cell } : null;
}

/** El zoom de la página: con él cambia el ancho de adentro de la ventana y no el de afuera. Donde cambian los dos, dice 1, que no achica nada. */
const zoomDeLaPagina = (): number => Math.max(1, window.outerWidth / window.innerWidth || 1);

/**
 * Las medidas de un QR que se tiene que leer, o `null` si no entra de ninguna forma. `alto` es lo que conviene que mida como mucho en una
 * ventana baja: lo achica solo si así todavía se lee. Si no, sale con los módulos de siempre y se llega a él corriendo la página.
 */
export function medidasLegibles(total: number, lugar: number, alto: number, dpr: number, zoom = 1): { lado: number; cell: number } | null {
  const bajo = Math.min(lugar, alto), fijas = medidasFijas(total, bajo, Math.min(dpr, 3));
  if (fijas.entra) return fijas;
  const justas = medidasConZoom(total, bajo, dpr, zoom);
  if (justas) return justas;
  const deSiempre = medidasFijas(total, Math.min(lugar, MODULO_FIJO_MIN * total), Math.min(dpr, 3));
  return deSiempre.entra ? deSiempre : medidasConZoom(total, lugar, dpr, zoom);
}

/** Cuánto lugar tiene el QR en su recuadro, en px de CSS: lo que mide el recuadro menos el borde, y como mucho `tope`. */
function lugarDelQr(img: HTMLImageElement, tope: number): number {
  const caja = img.parentElement;
  const ancho = caja ? caja.clientWidth : 0;
  if (!(ancho > 0)) return tope;
  const borde = (Number.parseFloat(getComputedStyle(img).borderLeftWidth) || 0) * 2;
  return Math.max(0, Math.min(tope, ancho - borde));
}

/**
 * El QR de un panel que se queda a la vista: mide siempre lo mismo en pantalla, aunque cambie el zoom o la densidad de la
 * pantalla, y se dibuja nítido para la densidad de ese momento. Quien lo llama lo vuelve a pedir cuando cambia la ventana.
 * El tamaño se pone antes que la imagen, para que nada se mueva mientras carga. `exigirLegible` (el QR de un pago): si el lugar
 * no alcanza para módulos de 3 px ni con el zoom (`medidasLegibles`), devuelve `false`, no toca la imagen y deja `data-qr-angosto="1"`, porque un QR de pago
 * achicado por el navegador no se lee. Sin pedirlo (el QR de la sala), se dibuja siempre con 3 px por módulo como mínimo. `alto`: lo que
 * conviene que mida como mucho en una ventana baja, sin que por eso deje de salir.
 */
export async function pintarQrFijo(img: HTMLImageElement, text: string, ancho = SIZE, exigirLegible = false, alto = Infinity): Promise<boolean> {
  const turno = String(Number(img.dataset.qrTurno ?? "0") + 1);
  img.dataset.qrTurno = turno;
  const qr = await armar(text);
  // Otro dibujo más nuevo ya salió: este no pisa a ese.
  if (!qr || img.dataset.qrTurno !== turno) return false;
  const dpr = window.devicePixelRatio || 1, lugar = lugarDelQr(img, ancho);
  const m = exigirLegible ? medidasLegibles(qr.total, lugar, alto, dpr, zoomDeLaPagina()) : medidasFijas(qr.total, lugar, Math.min(dpr, 3));
  // No entra con módulos legibles (zoom alto, ventana angosta): no se dibuja, y quien lo pidió deja los datos a la vista.
  img.dataset.qrAngosto = m ? "0" : "1";
  if (!m) return false;
  const canvas = cuadro(qr, m.cell);
  if (!canvas) return false;
  img.style.width = img.style.height = `${m.lado}px`;
  loQueDice.set(img, text);
  img.src = canvas.toDataURL("image/png");
  return true;
}

/**
 * El QR de un comprobante: con la marca `o=qr` antes del `#` (`marcarQr` en
 * src/contar.ts), para que la página sepa que se abrió desde el QR, y sin ella
 * si así no entra.
 */
export async function pintarQrDelComprobante(img: HTMLImageElement, enlace: string, ancho = SIZE): Promise<boolean> {
  const marcado = marcarQr(enlace);
  const listo = (await pintarQr(img, marcado, ancho)) || (marcado !== enlace && (await pintarQr(img, enlace, ancho)));
  if (listo) loQueDice.set(img, enlace);
  return listo;
}

/** Baja la librería del QR de antemano: con el wifi caído al final del show, igual se dibuja. */
export function precargarQr(): Promise<unknown> {
  return import("qrcode-generator").catch(() => undefined);
}

/**
 * El QR como lienzo, para componerlo en otra imagen (la tarjeta para compartir).
 * `ancho` es lo que se quiere ocupar en px del equipo, y `dpr` la densidad: con
 * 1 el lienzo sale del tamaño exacto que se pide, sin el redondeo de la pantalla.
 * `forma` cambia la corrección de errores y el margen: en la foto del resultado el
 * QR va chico, y conviene que cada cuadrito sea más grande.
 */
export async function qrLienzo(
  text: string,
  ancho: number,
  dpr = Math.min(window.devicePixelRatio || 1, 3),
  forma: FormaDelQr = {},
): Promise<{ canvas: HTMLCanvasElement; lado: number; modulo: number; modulos: number } | null> {
  const qr = await armar(text, forma);
  if (!qr) return null;
  // Cada módulo es un número entero de píxeles del equipo, y nunca menos de
  // dos: si no, el redondeo deja costuras y los lectores se confunden. Se
  // muestra a ese mismo tamaño (`lado`), sin que el navegador lo estire.
  const cell = Math.max(2, Math.floor((ancho * dpr) / qr.total));
  const canvas = cuadro(qr, cell);
  if (!canvas) return null;
  return { canvas, lado: canvas.width / dpr, modulo: cell / dpr, modulos: qr.total };
}

/** Cómo se arma un QR que va adentro de otra imagen: cuánto aguanta tapado y cuántos módulos de margen trae. */
export interface FormaDelQr {
  nivel?: "L" | "M" | "Q";
  margen?: number;
}

/** Un QR ya armado: cuántos módulos mide de lado con su margen, y cuáles son oscuros. */
interface QrArmado {
  count: number;
  total: number;
  margen: number;
  oscuro: (fila: number, columna: number) => boolean;
}

async function armar(text: string, { nivel = text.length <= CORTO ? "Q" : "L", margen = QUIET }: FormaDelQr = {}): Promise<QrArmado | null> {
  const { default: qrcode } = await import("qrcode-generator");
  let qr: ReturnType<typeof qrcode>;
  try {
    // Versión 0 es automática: elige la más chica que entre. Con el enlace
    // largo, corrección "L": es largo y la pantalla está limpia, sin sol ni
    // manchas. Con el corto (tinkazo.app/c/…, unos 55 caracteres) sobra lugar
    // y va "Q", que aguanta un cuarto del QR tapado o borroso: lo escanean
    // desde el fondo de la sala o de una foto recomprimida por WhatsApp.
    qr = qrcode(0, nivel);
    qr.addData(text);
    qr.make();
  } catch {
    return null;
  }
  const count = qr.getModuleCount();
  return { count, total: count + margen * 2, margen, oscuro: (r, c) => qr.isDark(r, c) };
}

/** El QR dibujado con `cell` píxeles del equipo por módulo. */
function cuadro(q: QrArmado, cell: number): HTMLCanvasElement | null {
  const side = cell * q.total;
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const c = canvas.getContext("2d");
  if (!c) return null;

  // Oscuro sobre claro, siempre, sin importar el tema de la página. Usar la
  // tinta de la paleta parecía elegante y rompía el QR en tema oscuro, donde
  // la tinta es casi blanca: quedaba claro sobre blanco y ningún lector lo
  // encontraba. Un QR no tiene tema.
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, side, side);
  c.fillStyle = "#191919";
  for (let r = 0; r < q.count; r++) {
    for (let col = 0; col < q.count; col++) {
      if (!q.oscuro(r, col)) continue;
      c.fillRect((col + q.margen) * cell, (r + q.margen) * cell, cell, cell);
    }
  }
  return canvas;
}

async function dibujar(text: string, ancho: number): Promise<{ url: string; lado: number } | null> {
  const q = await qrLienzo(text, ancho);
  return q ? { url: q.canvas.toDataURL("image/png"), lado: q.lado } : null;
}
