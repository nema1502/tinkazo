/** Lo que el servicio le pide firmar a la página. Las dos partes usan esta forma, y cada una la lee entera o no la usa. */
import { CUENTA, DUENO } from "./red";
import { CUENTA_DEL_DEPOSITO, CUENTA_DEL_QR, type RedDeDeposito, esRedDeDeposito } from "./redes";

export interface DuenoParaFirmar {
  /** La credencial de la huella, en base64url. */
  credencial: string;
  pub: string;
  aparato: "celular" | "compu";
}

/** Con qué se paga y cuánto, en la moneda de esa forma, con punto. */
export interface PrecioDeUnaForma {
  forma: "qr-bo" | "dolares";
  moneda: "BOB" | "USD";
  monto: string;
}

export interface PorFirmar {
  /** `firmar`: antes del QR. `toque`: la plata ya está en su cuenta y falta su huella. */
  estado: "firmar" | "toque";
  /** El pago de la compra, que la cuenta es suya, o mandar lo que quedó. */
  que: "pago" | "constancia" | "salida";
  /** El número de la compra, o el de la salida. */
  orden: string;
  producto: string;
  /** Los bolivianos del QR. Vacío en lo demás. */
  bs: string;
  precio: PrecioDeUnaForma;
  /** En qué red, y cuál de las cuentas de esa huella: la del QR o la de los depósitos. */
  red: RedDeDeposito;
  cual: number;
  /** Las redes que hoy se ofrecen para depositar. Vacía si no es un depósito. */
  redes: RedDeDeposito[];
  /** Por qué hace falta otra huella con la plata ya adentro: su app descontó, o llegó por la otra red. Y cuánto falta, que va por nuestra cuenta. */
  porQue: "comision" | "red" | null;
  descuento: number;
  /** Millonésimas de dólar. 0 en la constancia. */
  monto: number;
  cuenta: string;
  destino: string;
  numero: string;
  desde: 0;
  /** En segundos. */
  hasta: number;
  duenos: DuenoParaFirmar[];
  /** Solo en la constancia: el texto que se firma. */
  texto: string | null;
  /** Hasta cuándo vale este precio, en ms. */
  vale: number;
  /** Se paga con lo que ya tiene: no hay QR. */
  conSaldo: boolean;
  /** Con `conSaldo`: todo lo que tiene, en millonésimas, y si en lugar de eso puede pagar con un QR. */
  tiene: number;
  puedeQr: boolean;
  /** El precio cambió mientras confirmaba. */
  otraVez: boolean;
}

/** Lo que vuelve de la página con la huella puesta. Todo lo que no es la huella lo sabe el servicio. */
export interface Firmado {
  orden: string;
  monto: number;
  /** En qué red, si es de un depósito. */
  red?: RedDeDeposito;
  credencial: string;
  authenticatorData: string;
  clientDataJSON: string;
  firma: string;
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const texto = (x: unknown, forma: RegExp): x is string => typeof x === "string" && forma.test(x);
const entero = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

export const NUMERO = /^0x[0-9a-f]{64}$/;
export const ORDEN = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const PRODUCTO = /^[a-z]{0,20}\d{0,3}$/;
const BS = /^\d{0,6}(?:\.\d{1,2})?$/;
const MONTO = /^(?:\d{1,6}(?:\.\d{1,6})?)?$/;
const BASE64URL = /^[A-Za-z0-9_-]{1,2000}$/;
const MAX_DUENOS = 20;

function dueno(x: unknown): DuenoParaFirmar | null {
  const d = objeto(x);
  return d && texto(d.credencial, BASE64URL) && texto(d.pub, DUENO) && (d.aparato === "celular" || d.aparato === "compu") ? { credencial: d.credencial, pub: d.pub, aparato: d.aparato } : null;
}

/** El precio en su forma. Un servicio de antes no lo manda, y es el del QR. */
export function leerPrecio(x: unknown, bs: string): PrecioDeUnaForma | null {
  if (x === undefined) return { forma: "qr-bo", moneda: "BOB", monto: bs };
  const p = objeto(x);
  if (!p || !texto(p.monto, MONTO)) return null;
  return p.forma === "dolares" && p.moneda === "USD" ? { forma: "dolares", moneda: "USD", monto: p.monto } : p.forma === "qr-bo" && p.moneda === "BOB" ? { forma: "qr-bo", moneda: "BOB", monto: p.monto } : null;
}

/** Las redes que se ofrecen, sin las que esta página no conoce. */
export const leerRedes = (x: unknown): RedDeDeposito[] => (Array.isArray(x) ? x.filter(esRedDeDeposito) : []);

/** Lo que pide firmar el servicio, o null si falta algo o no se entiende. */
export function leerPorFirmar(x: unknown): PorFirmar | null {
  const o = objeto(x);
  if (!o || (o.estado !== "firmar" && o.estado !== "toque") || (o.que !== "pago" && o.que !== "constancia" && o.que !== "salida")) return null;
  const duenos = Array.isArray(o.duenos) && o.duenos.length > 0 && o.duenos.length <= MAX_DUENOS ? o.duenos.map(dueno) : [null];
  if (duenos.includes(null) || !texto(o.orden, ORDEN) || !texto(o.producto, PRODUCTO) || !texto(o.bs, BS)) return null;
  if (!entero(o.monto) || !entero(o.hasta) || !entero(o.vale) || o.desde !== 0 || !texto(o.cuenta, CUENTA) || !texto(o.destino, CUENTA) || !texto(o.numero, NUMERO)) return null;
  const precio = leerPrecio(o.precio, o.bs);
  const red = o.red === undefined ? "polygon" : o.red;
  const cual = o.cual === undefined ? CUENTA_DEL_QR : o.cual;
  if (!precio || !esRedDeDeposito(red) || (cual !== CUENTA_DEL_QR && cual !== CUENTA_DEL_DEPOSITO)) return null;
  // El QR cobra en una sola red y de su propia cuenta: un pedido que los mezcla no es de nadie.
  if (precio.forma === "dolares" ? cual !== CUENTA_DEL_DEPOSITO : cual === CUENTA_DEL_QR ? red !== "polygon" : o.que !== "salida") return null;
  const constancia = o.que === "constancia";
  if (constancia ? typeof o.texto !== "string" || o.texto.length > 400 || o.monto !== 0 : o.texto !== null || o.monto === 0) return null;
  return {
    estado: o.estado,
    que: o.que,
    orden: o.orden,
    producto: o.producto,
    bs: o.bs,
    precio,
    red,
    cual,
    redes: leerRedes(o.redes),
    porQue: o.porQue === "comision" || o.porQue === "red" ? o.porQue : null,
    descuento: entero(o.descuento) ? o.descuento : 0,
    monto: o.monto,
    cuenta: o.cuenta,
    destino: o.destino,
    numero: o.numero,
    desde: 0,
    hasta: o.hasta,
    duenos: duenos as DuenoParaFirmar[],
    texto: constancia ? (o.texto as string) : null,
    vale: o.vale,
    conSaldo: o.conSaldo === true,
    tiene: entero(o.tiene) ? o.tiene : 0,
    puedeQr: o.puedeQr === true,
    otraVez: o.otraVez === true,
  };
}

/** Lo firmado que llega de la página, o null. */
export function leerFirmado(x: unknown): Firmado | null {
  const o = objeto(x);
  if (!o || !texto(o.orden, ORDEN) || !entero(o.monto)) return null;
  if (o.red !== undefined && !esRedDeDeposito(o.red)) return null;
  const { credencial, authenticatorData, clientDataJSON, firma } = o;
  if (![credencial, authenticatorData, clientDataJSON, firma].every((b) => texto(b, BASE64URL))) return null;
  return { orden: o.orden, monto: o.monto, ...(o.red === undefined ? {} : { red: o.red }), credencial: credencial as string, authenticatorData: authenticatorData as string, clientDataJSON: clientDataJSON as string, firma: firma as string };
}
