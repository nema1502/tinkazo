/**
 * Los packs de eventos como los dice el servicio de comisiones: qué hay a la venta, si hoy se pueden pagar con el QR del banco y cómo va una
 * compra. Las formas son las mismas de los dos lados: el servicio las importa de acá. Puro: sin red, sin pantalla y sin textos.
 *
 * Lo que no se entiende entero no se muestra a medias: la lista queda vacía, el QR se toma por cerrado y una compra rara es null.
 */
import { type PorFirmar, leerPorFirmar } from "../cuenta-para-pagar/contrato";
import { CUENTA } from "../cuenta-para-pagar/red";
import type { FormaDePagar } from "../precios/primera-forma";

/** Un pack a la venta. `bs` viene solo si el QR está abierto para quien preguntó. */
export interface PackALaVenta {
  id: string;
  eventos: number;
  /** Cuántos sorteos como máximo entre todos sus eventos. */
  sorteos: number;
  /** Para cuántos días son. Con 0, no vencen. */
  dias: number;
  /** El precio en dólares digitales, con punto. */
  usdc: string;
  bs?: string;
}

/**
 * Por qué hoy no se ofrece el QR. `tope-semanal`: ya se vendió lo de la
 * semana. `cambio`: el dólar se movió. `proveedor` y `credito`: el cobro no está disponible. `bolsa`: hoy no hay lugar para más sorteos.
 * `guardado`: falta cubrir lo que ya se vendió.
 */
export const MOTIVOS_DEL_QR = ["apagado", "venta-pausada", "altas-pausadas", "fuera-del-piloto", "bolsa", "credito", "tope-semanal", "cambio", "proveedor", "guardado"] as const;
export type PorQueNo = (typeof MOTIVOS_DEL_QR)[number];

/** Lo que le queda a un pack de una persona. `vence` en ms, o null si no vence. */
export interface LoDelPack {
  eventos: number;
  sorteos: number;
  vence: number | null;
}

export interface OfertaDePacks {
  packs: PackALaVenta[];
  qr: { abierto: true } | { abierto: false; motivo: PorQueNo };
  /** Los packs que esa persona ya tiene. null si se preguntó sin sesión. */
  tuyos: LoDelPack[] | null;
  /** Las formas de pagar, en el orden que gana cuando hay dudas, y desde qué país se conecta. Solo si se preguntó para pagar. */
  formas: FormaDePagar[];
  desde: string | null;
  /** Cuántos sorteos entran por día y por mes, o null si no se sabe. */
  topes?: Topes | null;
}
export interface Topes {
  dia: number;
  mes: number;
}

/** Trae tantos eventos como sorteos: lo que se compra son sorteos, y así se dice. */
export const sonSueltos = (p: Pick<PackALaVenta, "eventos" | "sorteos">): boolean => p.eventos === p.sorteos;

/** Las formas de pagar que esta página sabe atender. Una que no conoce cuenta como cerrada. */
export type Forma = "qr-bo" | "dolares";
export const esForma = (x: unknown): x is Forma => x === "qr-bo" || x === "dolares";

/** Lo que cuesta un pack con esa forma, con punto, o null si no se vende así. Nadie más elige entre los dos precios. */
export const precioEn = (p: Pick<PackALaVenta, "bs" | "usdc">, forma: string): string | null => (forma === "qr-bo" ? (p.bs ?? null) : forma === "dolares" ? p.usdc : null);

interface DeLaCompra {
  /** El número de la compra: con él se escribe si algo no sale. */
  orden: string;
  producto: string;
  bs: string;
  /** Son sorteos sueltos, y así se dicen. */
  sueltos?: boolean;
}
/** Cómo va una compra con QR. */
export type CompraDePack =
  | { estado: "ninguna" }
  /** Se está pidiendo el QR. `tarda`: hace más de unos segundos. `fila`: hay muchos juntos y espera su turno. */
  | ({ estado: "preparando"; tarda: boolean; fila: boolean; reintentarEn: number } & DeLaCompra)
  /**
   * `qr` es la imagen para mostrar, o null si ya no sirve para pagar: pasó su hora y falta confirmar. `falta`: después de pagar hay que volver a
   * confirmar que es ella.
   */
  | ({ estado: "esperando"; vence: number; qr: string | null; falta: boolean } & DeLaCompra)
  /** Falta su huella: antes del QR (`firmar`), o con la plata ya en su cuenta (`toque`). */
  | PorFirmar
  /** El pago llegó. El pack viene en menos de un minuto. `falta`: los dólares están en camino, y cuando entren tiene que confirmar. */
  | ({ estado: "visto"; falta?: boolean } & DeLaCompra)
  /** `hasta` es null si no vence. */
  | ({ estado: "listo"; eventos: number; sorteos: number; hasta: number | null } & DeLaCompra)
  /** `falta`: si lo paga tarde, igual tiene que volver a confirmar. `sinQr`: nunca hubo un QR que pagar. `devuelta`: lo que pagó volvió a su banco. */
  | ({ estado: "vencida"; falta?: boolean; sinQr?: boolean; devuelta?: boolean } & DeLaCompra)
  /** Lo que llegó no alcanza para este pack y quedó en su cuenta. `usd` con punto. */
  | ({ estado: "menos"; usd: string } & DeLaCompra)
  /** Algo no salió como tenía que salir y lo está mirando una persona. El pago no se pierde. `sinPago`: no hubo ni QR ni pago. */
  | ({ estado: "mirando"; sinPago?: boolean } & DeLaCompra);

/** Lo que a una persona le quedó en su cuenta para pagar. */
export interface LoQueQuedo {
  hay: boolean;
  /** En millonésimas de dólar, y dicho, con punto. */
  saldo: number;
  usd: string;
  /** Para qué packs alcanza. */
  alcanza: string[];
  /** El pack que pagó con esa plata y espera que confirme, o null. */
  espera: string | null;
  /** Lo de esa compra son sorteos sueltos. */
  sueltos?: boolean;
  /** Lo último que se mandó a otra cuenta. */
  salida: { id: string; estado: "cobrando" | "listo" | "caida"; destino: string; monto: number } | null;
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const entero = (x: unknown, desde = 0): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= desde;
const esMonto = (x: unknown): x is string => typeof x === "string" && /^\d{1,6}(?:\.\d{1,7})?$/.test(x) && Number(x) > 0;
/** Solo una imagen en base64: es lo único que se pone en un `img`. */
const esImagen = (x: unknown): x is string => typeof x === "string" && /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(x);

const ID = /^eventos[1-9]\d{0,2}$/;
const ORDEN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

function pack(x: unknown): PackALaVenta | null {
  const p = objeto(x);
  if (!p || typeof p.id !== "string" || !ID.test(p.id) || !entero(p.eventos, 1) || !entero(p.sorteos, 1) || !entero(p.dias) || !esMonto(p.usdc)) return null;
  return { id: p.id, eventos: p.eventos, sorteos: p.sorteos, dias: p.dias, usdc: p.usdc, ...(esMonto(p.bs) ? { bs: p.bs } : {}) };
}

const tuyo = (x: unknown): LoDelPack | null => {
  const t = objeto(x);
  return t && entero(t.eventos) && entero(t.sorteos) && (t.vence === null || entero(t.vence)) ? { eventos: t.eventos, sorteos: t.sorteos, vence: t.vence } : null;
};

/** Las formas como las manda el servicio. Uno de antes, que no las dice, tiene las tres de siempre con lo que se sabe del QR. */
function formasDe(x: unknown, qrAbierto: boolean): FormaDePagar[] {
  const f = Array.isArray(x)
    ? x.map((y): FormaDePagar | null => {
        const o = objeto(y);
        return o && typeof o.id === "string" && (o.pais === null || (typeof o.pais === "string" && /^[A-Z]{2}$/.test(o.pais))) && typeof o.moneda === "string" && /^[A-Z]{3}$/.test(o.moneda)
          ? { id: o.id, pais: o.pais, moneda: o.moneda as FormaDePagar["moneda"], abierta: o.abierta === true && esForma(o.id), ...(o.vuelve === true ? { vuelve: true } : {}) }
          : null;
      })
    : [];
  if (f.length && !f.includes(null)) return f as FormaDePagar[];
  return [
    { id: "qr-bo", pais: "BO", moneda: "BOB", abierta: qrAbierto },
    { id: "pix", pais: "BR", moneda: "BRL", abierta: false },
    { id: "dolares", pais: null, moneda: "USD", abierta: false },
  ];
}

/** Lee los packs de `GET /v1/alta/precios`. Un servicio que todavía no los conoce da la lista vacía. */
export function leerOfertaDePacks(cuerpo: unknown): OfertaDePacks {
  const o = objeto(cuerpo);
  const packs = Array.isArray(o?.packs) ? o.packs.map(pack) : [];
  const tuyos = Array.isArray(o?.tuyos) ? o.tuyos.map(tuyo).filter((t): t is LoDelPack => t !== null) : null;
  if (!packs.length || packs.includes(null)) return { packs: [], qr: { abierto: false, motivo: "apagado" }, tuyos, formas: formasDe(null, false), desde: null };
  const qr = objeto(o?.qr);
  const motivo = MOTIVOS_DEL_QR.find((m) => m === qr?.motivo) ?? "apagado";
  const abierto = qr?.abierto === true;
  const topes = objeto(o?.topes);
  const desde = typeof o?.desde === "string" && /^[A-Z]{2}$/.test(o.desde) ? o.desde : null;
  return { packs: packs as PackALaVenta[], qr: abierto ? { abierto } : { abierto: false, motivo }, tuyos, formas: formasDe(o?.formas, abierto), desde, topes: topes && entero(topes.dia, 1) && entero(topes.mes, 1) ? { dia: topes.dia, mes: topes.mes } : null };
}

/** Lee lo que contestan `POST /v1/packs/qr/preparar`, `POST /v1/packs/qr/firmar` y `GET /v1/packs/qr/estado`, o null si no se entiende. */
export function leerCompraDePack(cuerpo: unknown): CompraDePack | null {
  const c = objeto(cuerpo);
  if (c?.estado === "ninguna") return { estado: "ninguna" };
  if (c?.estado === "firmar" || c?.estado === "toque") return leerPorFirmar(c);
  if (!c || typeof c.orden !== "string" || !ORDEN.test(c.orden) || typeof c.producto !== "string" || !ID.test(c.producto) || !esMonto(c.bs)) return null;
  const suya = { orden: c.orden, producto: c.producto, bs: c.bs, ...(c.sueltos === true ? { sueltos: true } : {}) };
  switch (c.estado) {
    case "preparando":
      return entero(c.reintentarEn) ? { estado: "preparando", tarda: c.tarda === true, fila: c.fila === true, reintentarEn: c.reintentarEn, ...suya } : null;
    case "esperando":
      return entero(c.vence) ? { estado: "esperando", vence: c.vence, qr: esImagen(c.qr) ? c.qr : null, falta: c.falta === true, ...suya } : null;
    case "listo":
      return entero(c.eventos) && entero(c.sorteos) && (c.hasta === null || entero(c.hasta)) ? { estado: "listo", eventos: c.eventos, sorteos: c.sorteos, hasta: c.hasta, ...suya } : null;
    case "menos":
      return esMonto(c.usd) ? { estado: "menos", usd: c.usd, ...suya } : null;
    case "vencida":
      return { estado: "vencida", ...(c.falta === true ? { falta: true } : {}), ...(c.sinQr === true ? { sinQr: true } : {}), ...(c.devuelta === true ? { devuelta: true } : {}), ...suya };
    case "visto":
      return { estado: "visto", ...(c.falta === true ? { falta: true } : {}), ...suya };
    case "mirando":
      return { estado: "mirando", ...(c.sinPago === true ? { sinPago: true } : {}), ...suya };
    default:
      return null;
  }
}

const SALIDAS = ["cobrando", "listo", "caida"] as const;

/** Lee `GET /v1/packs/cuenta`, o null si no se entiende. */
export function leerLoQueQuedo(cuerpo: unknown): LoQueQuedo | null {
  const c = objeto(cuerpo);
  if (!c || typeof c.hay !== "boolean" || !entero(c.saldo) || typeof c.usd !== "string" || !/^\d{1,6}(?:\.\d{1,7})?$/.test(c.usd) || !Array.isArray(c.alcanza) || !c.alcanza.every((x) => typeof x === "string")) return null;
  const s = objeto(c.salida);
  const estado = SALIDAS.find((x) => x === s?.estado);
  const salida = s && estado && typeof s.id === "string" && typeof s.destino === "string" && CUENTA.test(s.destino) && entero(s.monto) ? { id: s.id, estado, destino: s.destino, monto: s.monto } : null;
  return { hay: c.hay, saldo: c.saldo, usd: c.usd, alcanza: c.alcanza as string[], espera: typeof c.espera === "string" && ID.test(c.espera) ? c.espera : null, ...(c.sueltos === true ? { sueltos: true } : {}), salida };
}
