/** Lo que el servicio le pide firmar a la página. Las dos partes usan esta forma, y cada una la lee entera o no la usa. */
import { CUENTA, DUENO } from "./red";

export interface DuenoParaFirmar {
  /** La credencial de la huella, en base64url. */
  credencial: string;
  pub: string;
  aparato: "celular" | "compu";
}

export interface PorFirmar {
  /** `firmar`: antes del QR. `toque`: la plata ya está en su cuenta y falta su huella. */
  estado: "firmar" | "toque";
  /** El pago de la compra, que la cuenta es suya, o mandar lo que quedó. */
  que: "pago" | "constancia" | "salida";
  /** El número de la compra, o el de la salida. */
  orden: string;
  producto: string;
  bs: string;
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
  /** La hora del servicio, en ms: contra ella se mide cuánto dura el pago. Null si no la manda. */
  ahora: number | null;
  /** Lo que se compra son sorteos sueltos: tantos eventos como sorteos. */
  sueltos: boolean;
}

/** Lo que vuelve de la página con la huella puesta. Todo lo que no es la huella lo sabe el servicio. */
export interface Firmado {
  orden: string;
  monto: number;
  credencial: string;
  authenticatorData: string;
  clientDataJSON: string;
  firma: string;
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const texto = (x: unknown, forma: RegExp): x is string => typeof x === "string" && forma.test(x);
const entero = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

/**
 * Cuánto más que su precio en dólares se puede pagar por una compra con el QR. El servicio no ofrece más que eso, y la página no firma más que eso:
 * es la misma cuenta de los dos lados, o alguien pagaría un QR que después no puede confirmar.
 */
const DE_MAS = 1.25;
/** Lo más que se firma por algo que vale eso. En la unidad en que llega, para abajo. */
export const topeDelPago = (vale: number): number => Math.floor(vale * DE_MAS);

export const NUMERO = /^0x[0-9a-f]{64}$/;
export const ORDEN = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const PRODUCTO = /^[a-z]{0,20}\d{0,3}$/;
const BS = /^\d{0,6}(?:\.\d{1,2})?$/;
const BASE64URL = /^[A-Za-z0-9_-]{1,2000}$/;
const MAX_DUENOS = 20;

function dueno(x: unknown): DuenoParaFirmar | null {
  const d = objeto(x);
  return d && texto(d.credencial, BASE64URL) && texto(d.pub, DUENO) && (d.aparato === "celular" || d.aparato === "compu") ? { credencial: d.credencial, pub: d.pub, aparato: d.aparato } : null;
}

/** Lo que pide firmar el servicio, o null si falta algo o no se entiende. */
export function leerPorFirmar(x: unknown): PorFirmar | null {
  const o = objeto(x);
  if (!o || (o.estado !== "firmar" && o.estado !== "toque") || (o.que !== "pago" && o.que !== "constancia" && o.que !== "salida")) return null;
  const duenos = Array.isArray(o.duenos) && o.duenos.length > 0 && o.duenos.length <= MAX_DUENOS ? o.duenos.map(dueno) : [null];
  if (duenos.includes(null) || !texto(o.orden, ORDEN) || !texto(o.producto, PRODUCTO) || !texto(o.bs, BS)) return null;
  if (!entero(o.monto) || !entero(o.hasta) || !entero(o.vale) || o.desde !== 0 || !texto(o.cuenta, CUENTA) || !texto(o.destino, CUENTA) || !texto(o.numero, NUMERO)) return null;
  const constancia = o.que === "constancia";
  if (constancia ? typeof o.texto !== "string" || o.texto.length > 400 || o.monto !== 0 : o.texto !== null || o.monto === 0) return null;
  return {
    estado: o.estado,
    que: o.que,
    orden: o.orden,
    producto: o.producto,
    bs: o.bs,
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
    ahora: entero(o.ahora) && o.ahora > 0 ? o.ahora : null,
    sueltos: o.sueltos === true,
  };
}

/** Lo firmado que llega de la página, o null. */
export function leerFirmado(x: unknown): Firmado | null {
  const o = objeto(x);
  if (!o || !texto(o.orden, ORDEN) || !entero(o.monto)) return null;
  const { credencial, authenticatorData, clientDataJSON, firma } = o;
  if (![credencial, authenticatorData, clientDataJSON, firma].every((b) => texto(b, BASE64URL))) return null;
  return { orden: o.orden, monto: o.monto, credencial: credencial as string, authenticatorData: authenticatorData as string, clientDataJSON: clientDataJSON as string, firma: firma as string };
}
