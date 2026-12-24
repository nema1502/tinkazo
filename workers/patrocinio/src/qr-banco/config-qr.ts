/**
 * La configuración del cobro con el QR de un banco (#775), aparte de `config.ts`: nadie más la lee.
 *
 * Se prende solo con `QR_BANCO = "1"`, en la red principal, con las altas y con sus tres secretos: la clave de cobros
 * (`QR_BANCO_CLAVE`), el secreto con que se firman los avisos (`QR_BANCO_SECRETO`) y la dirección donde se crea un cobro
 * (`QR_BANCO_URL`). Si falta uno, o algo está mal escrito, queda apagada: sus rutas contestan como una que no existe. Lo que falta
 * va en `falta`, con nombres fijos y sin valores.
 *
 * `mira` es otra cosa: si se le puede preguntar al servicio por lo que ya se abrió. Vale también con el interruptor en "0", así
 * apagarlo con un QR a la vista de alguien no pierde ese pago.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { ES_PERSONA } from "../llave/personas";

export interface EnvQrBanco {
  /** Solo `1` lo prende. */
  QR_BANCO?: string;
  /** El precio en bolivianos de cada producto, `producto:bolivianos` separados por coma: `sorteo:6,treinta:60`. */
  QR_BANCO_PRECIOS?: string;
  /** Cuántos sorteos se venden por día (UTC) con el QR, entre todas las personas. Aparte de los que se dan a mano. Vacía: 100. */
  QR_BANCO_DIA?: string;
  /** Quiénes pueden comprar mientras se prueba: cuentas `G…` o personas de la huella (`v1:…`) separadas por coma. Vacía: cualquiera. */
  QR_BANCO_PILOTO?: string;
  /** Secreto: la clave de cobros del servicio. Una de prueba (`sk_test_`) no vale en la red principal. */
  QR_BANCO_CLAVE?: string;
  /** Secreto: con qué firma el servicio sus avisos. Distinto de la clave. */
  QR_BANCO_SECRETO?: string;
  /** Secreto: la dirección (https) donde se crea un cobro. El estado de un cobro se pregunta solo en ese mismo servidor. */
  QR_BANCO_URL?: string;
}

/** El precio de un producto: su id en `PRECIOS` y los centavos de boliviano. */
export interface PrecioQr {
  id: string;
  centavos: number;
}

export interface ConfigQr {
  /** Vende: sus rutas existen. */
  activa: boolean;
  /** Puede preguntar por los cobros que ya se abrieron, venda o no. */
  mira: boolean;
  precios: PrecioQr[];
  /** Los sorteos por día (UTC): pasado eso no sale un QR nuevo. */
  dia: number;
  /** Hasta cuántos se entregan por día de lo que ya se pagó: el doble. El tope frena QR nuevos, no a quien pagó el que tenía. */
  entrega: number;
  /** Quiénes pueden comprar, o null si no hay lista. */
  piloto: ReadonlySet<string> | null;
  clave: string;
  secreto: string;
  url: string;
  falta: string[];
}

export const QR_DIA_POR_DEFECTO = 100;
/** Lo más que puede valer el tope del día: más es un error de tipeo. */
export const TECHO_QR_DIA = 1_000;
/** Lo más corto que se acepta de la clave y del secreto. */
export const SECRETO_QR_MINIMO = 16;
/** Una clave de prueba: sus QR no se pueden pagar. */
const CLAVE_DE_PRUEBA = "sk_test_";

/** Los centavos de un monto escrito con punto y hasta dos decimales, o null. Nunca pasa por una cuenta con decimales. */
export function centavosDe(x: unknown): number | null {
  if (typeof x !== "string" && typeof x !== "number") return null;
  const m = /^(\d{1,7})(?:\.(\d{1,2})0*)?$/.exec(String(x).trim());
  if (!m?.[1]) return null;
  const n = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return n > 0 ? n : null;
}

/** Un monto en centavos como se muestra: `"6"`, `"5.99"`, `"7.50"`. */
export function bolivianos(centavos: number): string {
  const resto = centavos % 100;
  return resto ? `${Math.floor(centavos / 100)}.${String(resto).padStart(2, "0")}` : String(centavos / 100);
}

/** Lee `QR_BANCO_PRECIOS`. Como `PRECIOS`, cualquier cosa mal escrita rechaza todo (null): un precio a medias no se cobra. */
export function leerPreciosQr(s: string): PrecioQr[] | null {
  const precios: PrecioQr[] = [];
  for (const parte of s.split(",")) {
    const campos = parte.trim().split(":");
    const id = campos[0] ?? "";
    const centavos = centavosDe(campos[1]);
    if (campos.length !== 2 || !/^[a-z][a-z0-9]{0,19}$/.test(id) || centavos === null || precios.some((p) => p.id === id)) return null;
    // El primer paquete activa una cuenta del proveedor: no se vende con el QR.
    if (id === "alta") return null;
    precios.push({ id, centavos });
  }
  return precios;
}

/** La lista de prueba, null vacía o `"mal"`: con algo mal escrito no se toma a medias. */
function leerPiloto(s: string): ReadonlySet<string> | null | "mal" {
  if (!s) return null;
  const quienes = s.split(",").map((x) => x.trim());
  return quienes.every((x) => ES_PERSONA.test(x) || StrKey.isValidEd25519PublicKey(x)) ? new Set(quienes) : "mal";
}

/** La dirección del servicio: https, sin usuario, sin consulta y sin ancla. */
function direccion(s: string): string | null {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash ? u.href : null;
  } catch {
    return null;
  }
}

/** `conAltas`: si el portero es el de la red principal y tiene el libro de cuentas prendido. */
export function leerConfigQr(env: EnvQrBanco, conAltas: boolean): ConfigQr {
  const pedida = env.QR_BANCO === "1";
  const clave = (env.QR_BANCO_CLAVE ?? "").trim();
  const secreto = (env.QR_BANCO_SECRETO ?? "").trim();
  const url = direccion((env.QR_BANCO_URL ?? "").trim());
  const precios = leerPreciosQr((env.QR_BANCO_PRECIOS ?? "").trim());
  const diaTexto = (env.QR_BANCO_DIA ?? "").trim();
  const dia = diaTexto === "" ? QR_DIA_POR_DEFECTO : /^\d{1,4}$/.test(diaTexto) ? Number(diaTexto) : 0;
  const diaVale = dia >= 1 && dia <= TECHO_QR_DIA;
  const piloto = leerPiloto((env.QR_BANCO_PILOTO ?? "").trim());
  const falta: string[] = [];
  if (!conAltas) falta.push("altas");
  if (clave.length < SECRETO_QR_MINIMO) falta.push("clave");
  else if (clave.startsWith(CLAVE_DE_PRUEBA)) falta.push("clave-de-prueba");
  if (url === null) falta.push("url");
  const mira = falta.length === 0;
  if (secreto.length < SECRETO_QR_MINIMO) falta.push("secreto");
  else if (secreto === clave) falta.push("claves-iguales");
  if (precios === null) falta.push("precios");
  if (!diaVale) falta.push("dia");
  if (piloto === "mal") falta.push("piloto");
  return {
    activa: pedida && falta.length === 0,
    mira,
    precios: precios ?? [],
    dia,
    entrega: 2 * (diaVale ? dia : QR_DIA_POR_DEFECTO),
    piloto: piloto === "mal" ? new Set() : piloto,
    clave,
    secreto,
    url: url ?? "",
    falta: pedida ? falta : [],
  };
}
