/**
 * Activar una campaña al pagar: la sala firma el archivo de una campaña con una segunda llave (automática) cuando comprueba en
 * la red que el evento se pagó desde la cuenta de Google de quien organiza. Es lo que permite que cualquier
 * cuenta arme su campaña sin que nadie de Tinkazo firme a mano. La llave de siempre sigue valiendo igual.
 *
 * Esta parte no depende de Cloudflare: la usan `index.ts` y las pruebas en Node. Lee la red (Horizon, solo lectura, sin llave)
 * y nunca firma con la duda: si Horizon no contesta, o hay más pagos de los que se alcanzan a mirar, contesta 502 y no firma.
 * Los topes diarios por cuenta guardan una huella con sal del día. La lista de Tus campañas guarda la cuenta en claro junto con el
 * texto firmado de su campaña, hasta 30 días después del sorteo (ver `activar-cupos.ts`).
 */
import {
  CENTAVO,
  DOLAR,
  LLEGA_MINIMO_DEL_RETIRO,
  notaDeLaComision,
  costoQueSeDescuenta,
  umbralPagado,
} from "../../../src/campana/comision";
import { eventoDeLaCampana } from "../../../src/campana/cobro-evento";
import type { CobroDelEvento } from "../../../src/campana/cobro-evento";
import { HASTA_MS, umbralDeAntes } from "../../../src/campana/precio-de-antes";
import { esDeCuentasConDolares, reglaQueFalla } from "../../../src/campana/reglas-de-activar";
import { leerElCobroDelEvento } from "../../../src/stellar/evento-config";
import { TOPE_DEL_COSTO, leerElCosto, leerLaCuenta } from "../../../src/stellar/retiro-config";
import { formaDeToken } from "../../patrocinio/src/pollar";
import type { Pollar } from "../../patrocinio/src/pollar";
import type { AntesDeActivar, CampanaParaGuardar, HorarioParaActivar, TipoDeTope } from "./activar-cupos";
import { leerDatosDeLista, leerTextoDeCampana, viaPermitida } from "./campana";
import type { Registrar } from "./correo";
import type { EventoParaElLugar } from "./lugares-sql";
import type { LecturaDeLista } from "./campana";
import { firmarConLlaveAuto, llavePublicaAuto } from "./firma";
import type { VariablesDeLlaveAuto } from "./firma";
import { personasPrendido } from "./personas";
import { type Propia, type QuienEs, esSesionPropia } from "./quien-organiza";
import type { VariablesDePersonas } from "./personas";

/** Lo más que pesa el pedido de activación: el texto de la campaña y la sesión de quien organiza. */
export const MAX_CUERPO_ACTIVAR = 24_000;
/**
 * Los premios que puede llevar una campaña de personas que se activa sola. En esas campañas quien organiza le manda el premio
 * a cada persona que gana, y cada envío sale de su cuenta por el servicio de comisiones, que acepta 10 envíos por cuenta y por
 * día. El pago del costo del servicio de la campaña viaja por ese mismo camino y gasta uno: con 8 premios queda uno de
 * margen para un intento que falle. Una campaña de cuentas sigue llevando hasta 10.
 */
export const PREMIOS_CON_ENVIO_MAXIMOS = 8;
/**
 * Lo menos que puede ser cada premio de una campaña de personas que se activa sola: lo menos que llega con un envío que paga su
 * costo (1 dólar digital). Con un premio menor quien organiza pagaría el servicio y no podría mandar el premio.
 */
export const PREMIO_MINIMO_CON_ENVIO = LLEGA_MINIMO_DEL_RETIRO;
/** Campañas distintas que una misma cuenta verificada puede activar por día (repetir el mismo evento no suma). */
export const ACTIVACIONES_POR_DIA = 5;
/** Pedidos de activación por conexión y por ventana de 10 minutos: cada uno cuesta una mirada a la red. */
export const ACTIVAR_POR_CONEXION = 60;
/**
 * Pedidos de las rutas de Tus campañas (listar y usar en otra compu) por conexión y por ventana de 10 minutos, en un grupo
 * propio que no gasta el de activar. Alcanza para un recinto con 20 empresas y 3 compus cada una, con un listado, una toma y
 * dos reintentos por compu (240).
 */
export const CUENTA_POR_CONEXION = 300;
/** Listados y tomas por cuenta y por ventana de 10 minutos, contados después de verificar la sesión. */
export const LISTADOS_POR_CUENTA = 30;
export const TOMAS_POR_CUENTA = 10;
/** El emisor del dólar digital de Circle (USDC) en la red principal. Una prueba lo compara con el del sitio. */
export const EMISOR_USDC = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
/** Horizon de la red principal: se lee sin llave y sin guardar nada. */
export const HORIZON_PRINCIPAL = "https://horizon.stellar.org";
/** Cuánto espera cada pedido a la red, y lo más que se lee de cada respuesta. */
export const ESPERA_RED_MS = 8_000;
export const MAX_RESPUESTA_RED = 1_000_000;
/** Páginas de pagos que se miran como mucho, y pagos por página (el máximo de Horizon). */
export const PAGINAS_DE_PAGOS = 3;
export const PAGOS_POR_PAGINA = 200;
/** Las transacciones que se leen por su hash en un pedido, como mucho: el pago, y lo que se haya sumado después. */
export const PAGOS_DICHOS_MAXIMOS = 4;
/** Lo más corto que puede ser el secreto compartido con el portero: el mismo mínimo que exige el portero. */
export const SALA_SECRETO_MINIMO = 32;
/** Hasta cuándo atrás cuenta un pago. */
export const DIAS_DEL_PAGO = 30;

/** Las variables del Worker que prenden y configuran la activación al pagar. */
export interface VariablesDeActivar {
  /** Solo con "1" la activación está prendida. */
  ACTIVAR_AL_PAGAR?: string;
  /** Lo que cuesta un sorteo de empresa, con premio en mano o en dólares, en dólares digitales con punto y hasta dos decimales. */
  EVENTO_EMPRESA_PRECIO?: string;
  /** Hasta cuántas personas se anotan en uno. */
  EVENTO_EMPRESA_PERSONAS?: string;
  /** El costo fijo del retiro por el que viaja el cobro, en dólares digitales. */
  COSTO_RETIRO?: string;
  /** Lo que cuesta mandar cada premio, en dólares digitales. Vacía: lo mismo que el retiro. */
  COSTO_PREMIO?: string;
  /** El costo del retiro que había antes de un cambio. Con valor, un evento que se pagó con él también abre. Vacía, no hay cambio. */
  COSTO_RETIRO_ANTES?: string;
  /** La cuenta de Tinkazo que recibe lo que paga la empresa. */
  COMISION_CUENTA?: string;
  /** La dirección del portero, que le da acceso a quien organiza. */
  PORTERO_URL?: string;
  /** El secreto compartido con el portero. Se carga con `wrangler secret put`, nunca en el archivo. */
  SALA_SECRETO?: string;
  /** Solo con "1": el lugar del día se aparta antes de cobrar, y el evento que ya se pagó lo tiene siempre (`lugar.ts`). */
  PRECIO_EMPRESA?: string;
  /**
   * Dato histórico del cambio de las campañas de cuentas, en milisegundos Unix: se guarda al desplegar y no se consulta para
   * decidir activaciones. Se pasa una vez (`--var`). Solo adelanta el valor guardado, nunca lo atrasa (ver `leerCorteDeCuentas`).
   */
  CORTE_CUENTAS_MS?: string;
}

/** Lo que se cobra y a quién, ya leído y comprobado. */
export interface ConfigDeActivar extends CobroDelEvento {
  costo: bigint;
  /** Lo que tiene que haber en la cuenta para mandar cada premio (`costoDeCadaEnvio`). */
  envio: bigint;
  /** El costo de antes de un cambio, o null si no se está cambiando nada. */
  antes: bigint | null;
  cuenta: string;
  portero: string;
}

/** Los tres costos de la sala, con los mismos lectores que el sitio. `premio` es null si está mal escrito o no hay ninguno. */
export function costosDeLaSala(env: VariablesDeActivar): { retiro: bigint | null; premio: bigint | null; antes: bigint | null } {
  const leer = (x: string | undefined): bigint | null => {
    const l = leerElCosto(x);
    return l.tipo === "valido" && l.stroops > 0n ? l.stroops : null;
  };
  const retiro = leer(env.COSTO_RETIRO);
  return { retiro, premio: (env.COSTO_PREMIO ?? "").trim() === "" ? retiro : leer(env.COSTO_PREMIO), antes: leer(env.COSTO_RETIRO_ANTES) };
}

/**
 * Lo que se pide tener para mandar cada premio. Mientras dura un cambio, quien pagó desde una página abierta antes dejó en su cuenta
 * lo que esa página le dijo: vale el menor de los dos, así un evento pagado abre igual.
 */
const costoDeCadaEnvio = (premio: bigint, antes: bigint | null): bigint => (antes !== null && antes < premio ? antes : premio);

/**
 * Lo más que puede llevar de costo el pago de un premio que la sala aparta: el del retiro, o el de antes mientras dura un cambio. Aparte
 * vale, exacto, el de mandar un premio (`costosDeLaSala`). Con otro número, adentro podría ir otro premio. Sin un costo escrito, el
 * tope del sitio.
 */
export function costoMaximoAlApartar(env: VariablesDeActivar): bigint {
  const retiro = leerElCosto(env.COSTO_RETIRO);
  if (retiro.tipo !== "valido") return TOPE_DEL_COSTO;
  const { antes } = costosDeLaSala(env);
  return antes !== null && antes > retiro.stroops ? antes : retiro.stroops;
}

/**
 * La configuración de la activación, o null si está apagada o mal puesta. Usa los mismos lectores que el sitio: los números
 * valen lo mismo en los dos lados. Una variable fuera de forma deja todo apagado: nunca se cobra ni se firma con un monto dudoso.
 */
export function configDeActivar(env: VariablesDeActivar): ConfigDeActivar | null {
  if (env.ACTIVAR_AL_PAGAR !== "1") return null;
  const costo = leerElCosto(env.COSTO_RETIRO);
  const cuenta = leerLaCuenta(env.COMISION_CUENTA);
  if (costo.tipo !== "valido" || costo.stroops === 0n || cuenta.tipo !== "valida") return null;
  const cobro = leerElCobroDelEvento({ precio: env.EVENTO_EMPRESA_PRECIO, personas: env.EVENTO_EMPRESA_PERSONAS }, costo.stroops);
  if (cobro === null) return null;
  const { premio, antes } = costosDeLaSala(env);
  if (premio === null) return null;
  const portero = (env.PORTERO_URL ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(portero)) return null;
  return { ...cobro, costo: costo.stroops, envio: costoDeCadaEnvio(premio, antes), antes, cuenta: cuenta.cuenta, portero };
}

/** Lo que paga cada sorteo y hasta cuántas personas (`src/campana/cobro-evento.ts`), de la misma configuración, o null si está apagada. */
export function configDelEvento(env: VariablesDeActivar): CobroDelEvento | null {
  const config = configDeActivar(env);
  return config === null ? null : { precio: config.precio, personas: config.personas };
}

/** Las reglas de la campaña que se activa sola viven en el sitio: el panel las mira antes de cobrar con el mismo archivo. */
export { DIAS_PARA_CERRAR, nombreImita } from "../../../src/campana/reglas-de-activar";

/** Una campaña que se puede activar: el texto compacto que se firma y lo que se necesita para cobrarla. */
export interface CampanaParaActivar {
  /** El JSON compacto (sin espacios) que se firma, tal como lo normaliza el firmador de Tinkazo. */
  compacto: string;
  evento: string;
  /** La cuenta que nombra el texto. Null solo en la de una empresa que entra con su cuenta de Tinkazo: la dueña la sabe la sala. */
  organizadora: string | null;
  premios: bigint[];
  cierraMs: number;
  sorteoMs: number;
  /** Lo que Tus campañas necesita del texto. Si falta algo, la campaña se firma igual y solo no aparece en la lista. */
  lista: LecturaDeLista;
  /**
   * Solo viene, con el valor `persona`, en una campaña de personas: la gente se anota con Google y quien organiza le manda el
   * premio a cada persona que gana. Una campaña de cuentas no trae la clave.
   */
  identidad?: "persona";
  /** Solo viene en una campaña con premio en mano: no tiene premios en dólares ni envíos. */
  enMano?: true;
  /** El tamaño que trae el texto, si trae uno. */
  aforo?: number;
  /** Solo viene si su tamaño no es uno de los que se venden hoy: vale nada más que con un pago hecho con el precio de antes. */
  soloDeAntes?: true;
}

export type LecturaParaActivar =
  | ({ ok: true } & CampanaParaActivar)
  | { ok: false; error: "forma" | "red" | "en-mano"; campo: string };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Lee el texto de una campaña que se quiere activar sola. Además del lector de la sala (el mismo que corre al crear), exige: red
 * principal, entrada con Google, abierta, sin anotadas ni contrato, promo o comprobante, de 1 a 10 premios del mismo monto
 * (cada uno de 1 a 10.000 dólares digitales en centavos justos), cierre dentro de los próximos 7 días, sorteo hasta un día después
 * del cierre, la cuenta de quien organiza escrita y un nombre de empresa que no imita a Tinkazo. `campo` dice cuál no sirvió.
 *
 * Una campaña de personas (`"identidad": "persona"`) con premios en dólares se lee igual, con hasta 8 premios
 * (`PREMIOS_CON_ENVIO_MAXIMOS`), ninguno menor a lo menos que llega con un envío (`PREMIO_MINIMO_CON_ENVIO`), y su lectura suma
 * `identidad`. Con `premio_en_mano` lleva hasta 10 premios, todos en "0", y la lectura suma `enMano`. Si la sala tiene las campañas de
 * personas prendidas lo mira `activarCampana`, no este lector.
 *
 * `cobro` es lo que se cobra (`configDelEvento`). Una campaña de personas trae en su `aforo` hasta cuántas entran, sin pasar de lo que se
 * vende. Las armadas antes del precio fijo no lo traen, o traen uno más grande: se leen con `soloDeAntes`, y solo se activan si se pagaron
 * con el precio de entonces. Sin el cobro, la de premio en mano no se activa sola.
 *
 * `propia`: la pide una empresa con su cuenta de Tinkazo. Va solo con premio en mano (con dólares, `en-mano`: eso sigue con el proveedor)
 * y su texto, que es público, no nombra a nadie: `organizadora` en null.
 */
export function leerParaActivar(texto: string, ahora: number, cobro: CobroDelEvento | null = null, propia = false): LecturaParaActivar {
  const forma = (campo: string): LecturaParaActivar => ({ ok: false, error: "forma", campo });
  const base = leerTextoDeCampana(texto, ahora, true);
  if (!base.ok) return forma(base.campo);
  if (base.red !== "mainnet") return { ok: false, error: "red", campo: "red" };
  const c = JSON.parse(texto) as unknown;
  if (!esObjeto(c)) return forma("texto");
  // Si la campaña entra en lo que se vende se decide acá, con la misma cuenta que el panel. El lector de la sala ya rechaza un premio
  // en mano sin identidad de persona.
  const enMano = c.premio_en_mano !== undefined;
  if (propia && !enMano) return { ok: false, error: "en-mano", campo: "premio_en_mano" };
  const evento = eventoDeLaCampana({ identidad: base.identidad, enMano, aforo: base.aforo }, cobro);
  const soloDeAntes = evento.tipo === "no-se-activa" && evento.campo === "aforo";
  if (evento.tipo === "no-se-activa" && !soloDeAntes) return forma(evento.campo);
  if (c.entrada !== "google") return forma("entrada");
  if (c.estado !== "abierta") return forma("estado");
  if (c.anotadas !== 0) return forma("anotadas");
  if (c.contrato !== null) return forma("contrato");
  if (c.promo !== null) return forma("promo");
  if (c.comprobante !== null) return forma("comprobante");
  const organizadora = base.organizadora;
  if ((organizadora === null) !== propia) return forma("organizadora");
  const premios = Array.isArray(c.premios) ? (c.premios as unknown[]) : [];
  const montos: bigint[] = [];
  for (const premio of premios) {
    // El lector de la sala ya exigió cifras: acá solo se pasan a números.
    if (typeof premio !== "string") return forma("premios");
    montos.push(BigInt(premio));
  }
  // En una campaña de personas cada premio es un envío desde la cuenta de quien organiza: no entran más de los que esa cuenta
  // puede mandar en un día, ni un premio menor a lo menos que llega con un envío. Las reglas de abajo ya piden 1 dólar por premio
  // en todas las campañas, pero el piso de mandar es otro y no baja si ese baja.
  // Con premio en mano no hay envíos: estos topes son solo de las campañas de personas con dólares.
  const dePersonas = base.identidad === "persona";
  const conEnvios = dePersonas && !enMano;
  if (conEnvios && montos.length > PREMIOS_CON_ENVIO_MAXIMOS) return forma("premios");
  if (conEnvios && montos.some((p) => p < PREMIO_MINIMO_CON_ENVIO)) return forma("premios");
  const empresa = c.empresa;
  const nombre = esObjeto(empresa) ? empresa.nombre : null;
  const falla = reglaQueFalla(
    { premios: montos, cierraMs: base.cierraMs, sorteoMs: base.sorteoMs, nombre, ...(enMano ? { enMano: true as const } : {}) },
    ahora,
  );
  if (falla !== null) return forma(falla);
  const compacto = JSON.stringify(c);
  return {
    ok: true,
    compacto,
    evento: base.evento,
    organizadora,
    premios: montos,
    cierraMs: base.cierraMs,
    sorteoMs: base.sorteoMs,
    lista: leerDatosDeLista(compacto),
    // La clave va solo en una campaña de personas: la lectura de una de cuentas tiene las claves de siempre.
    ...(dePersonas ? { identidad: "persona" as const } : {}),
    ...(enMano ? { enMano: true as const } : {}),
    ...(base.aforo !== undefined ? { aforo: base.aforo } : {}),
    ...(soloDeAntes ? { soloDeAntes: true as const } : {}),
  };
}

/* ---------------------------------------------------------------- la mirada a la red */

type Pedir = typeof fetch;
const ES_MONTO = /^\d{1,13}(\.\d{1,7})?$/;
const ES_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const ES_FICHA = /^\d{1,30}$/;
const ES_NOTA = /^\d{1,20}$/;
const ES_HASH = /^[0-9a-f]{64}$/;

const stroopsDe = (monto: string): bigint => {
  const [enteros = "0", decimales = ""] = monto.split(".");
  return BigInt(enteros) * DOLAR + BigInt(decimales.padEnd(7, "0"));
};

/** Un JSON de Horizon: `null` si no contesta, no se entiende o pasa del tope; `"no-existe"` con un 404. Nunca lanza. */
async function leerHorizon(f: Pedir, ruta: string): Promise<unknown> {
  try {
    const r = await f(`${HORIZON_PRINCIPAL}${ruta}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(ESPERA_RED_MS) });
    if (r.status === 404) return "no-existe";
    if (!r.ok) return null;
    const largo = Number(r.headers.get("content-length") ?? "0");
    if (Number.isFinite(largo) && largo > MAX_RESPUESTA_RED) return null;
    const texto = await r.text();
    if (texto.length > MAX_RESPUESTA_RED) return null;
    return JSON.parse(texto) as unknown;
  } catch {
    return null;
  }
}

/** Los segundos Unix de un instante de Horizon, o null si no tiene la forma. */
function horaDe(x: unknown): number | null {
  if (typeof x !== "string" || !ES_HORA.test(x)) return null;
  const s = Math.floor(Date.parse(x) / 1000);
  return Number.isSafeInteger(s) && s > 0 ? s : null;
}

/** Lo que un registro de pagos aporta a la comisión, o null si no cuenta. Solo cuenta lo que sale de la cuenta de quien organiza. */
function aporteDelPago(rec: Record<string, unknown>, b: BusquedaDeComision): bigint | null {
  if (rec.type !== "payment" && rec.type !== "path_payment_strict_send" && rec.type !== "path_payment_strict_receive") return null;
  const tx = rec.transaction;
  if (rec.transaction_successful === false || !esObjeto(tx) || tx.successful === false) return null;
  if (rec.to !== b.cuenta || rec.from !== b.origen || rec.asset_type !== "credit_alphanum4") return null;
  if (rec.asset_code !== "USDC" || rec.asset_issuer !== EMISOR_USDC) return null;
  // La nota tiene que ser un número (memo `id`): una nota de texto no cuenta, aunque diga el mismo número.
  const memo = tx.memo;
  if (tx.memo_type !== "id" || typeof memo !== "string" || !ES_NOTA.test(memo) || BigInt(memo) !== BigInt(b.nota)) return null;
  const monto = rec.amount;
  if (typeof monto !== "string" || !ES_MONTO.test(monto)) return null;
  const stroops = stroopsDe(monto);
  return stroops >= CENTAVO ? stroops : null;
}

export interface BusquedaDeComision {
  /** La cuenta de Tinkazo que recibe la comisión. */
  cuenta: string;
  /** La cuenta de quien organiza: el pago tiene que salir de ella. */
  origen: string;
  /** La nota numérica del evento. */
  nota: string;
  /** Lo que alcanza para darla por pagada. */
  umbral: bigint;
  /** Los pagos anteriores a este instante (segundos Unix) no cuentan. */
  desdeS: number;
  /** Con esto, tampoco cuentan los posteriores: se busca lo que se pagó con el precio de antes. */
  hastaS?: number;
}

export type LecturaDelPago = { tipo: "ok"; suma: bigint } | { tipo: "red" };

/**
 * Suma lo que recibió la cuenta de Tinkazo desde la de quien organiza, con la nota del evento, en los últimos 30 días. Se
 * miran los pagos de la cuenta de quien organiza y no los de la cuenta de Tinkazo: todo pago que sale de ella está en su
 * historia, y la de Tinkazo la puede llenar cualquiera con pagos chicos hasta dejar el de una empresa fuera de las páginas que
 * se miran. Mira hasta 3 páginas de 200, de lo más nuevo a lo más viejo. Corta apenas la suma llega al umbral (ya está pagada).
 * Si Horizon no contesta, contesta algo raro o quedan páginas sin mirar sin haber llegado al umbral, es `red`: no se firma
 * con la duda. Una cuenta que no existe no mandó nada.
 */
export async function sumarLaComision(f: Pedir, b: BusquedaDeComision): Promise<LecturaDelPago> {
  let suma = 0n;
  let cursor = "";
  for (let pagina = 0; pagina < PAGINAS_DE_PAGOS; pagina++) {
    const ruta =
      `/accounts/${encodeURIComponent(b.origen)}/payments?join=transactions&order=desc&limit=${PAGOS_POR_PAGINA}` +
      `&include_failed=false${cursor ? `&cursor=${cursor}` : ""}`;
    const json = await leerHorizon(f, ruta);
    if (json === "no-existe" && pagina === 0) return { tipo: "ok", suma };
    if (!esObjeto(json) || !esObjeto(json._embedded) || !Array.isArray(json._embedded.records)) return { tipo: "red" };
    const registros = json._embedded.records as unknown[];
    for (const rec of registros) {
      if (!esObjeto(rec)) continue;
      const creado = horaDe(rec.created_at);
      // Un registro sin fecha no se puede ubicar: no cuenta, pero tampoco corta la mirada.
      if (creado === null) continue;
      if (creado < b.desdeS) return { tipo: "ok", suma };
      if (b.hastaS !== undefined && creado > b.hastaS) continue;
      const aporte = aporteDelPago(rec, b);
      if (aporte !== null) suma += aporte;
      if (suma >= b.umbral) return { tipo: "ok", suma };
    }
    if (registros.length < PAGOS_POR_PAGINA) return { tipo: "ok", suma };
    const ultimo = registros[registros.length - 1];
    const ficha = esObjeto(ultimo) ? ultimo.paging_token : undefined;
    if (typeof ficha !== "string" || !ES_FICHA.test(ficha)) return { tipo: "red" };
    cursor = ficha;
  }
  // Quedaron páginas sin mirar y la suma no llegó: no se puede decir que no está pagada, ni darla por pagada.
  return { tipo: "red" };
}

/** Los hash de los pagos que dice el panel: sin repetir, hasta `PAGOS_DICHOS_MAXIMOS`. Lo que no tiene la forma se ignora. */
export function pagosDichos(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const hashes = x.slice(0, 20).filter((h): h is string => typeof h === "string" && ES_HASH.test(h));
  return [...new Set(hashes)].slice(0, PAGOS_DICHOS_MAXIMOS);
}

/**
 * Lo que suman las transacciones que nombra el panel, leídas una por una. Decir un hash no prueba nada: cada pago pasa por las mismas
 * comprobaciones que en la historia (`aporteDelPago` y la fecha). Una operación cuenta una sola vez aunque su transacción venga
 * nombrada por fuera y por dentro. Lo que no se pudo leer no suma, y entonces decide la historia.
 */
async function sumarLosPagosDichos(f: Pedir, b: BusquedaDeComision, hashes: readonly string[]): Promise<bigint> {
  const lecturas = await Promise.all(hashes.map((h) => leerHorizon(f, `/transactions/${h}/payments?join=transactions&limit=${PAGOS_POR_PAGINA}`)));
  const vistas = new Set<string>();
  let suma = 0n;
  for (const json of lecturas) {
    if (!esObjeto(json) || !esObjeto(json._embedded) || !Array.isArray(json._embedded.records)) continue;
    for (const rec of json._embedded.records as unknown[]) {
      if (!esObjeto(rec) || typeof rec.id !== "string" || vistas.has(rec.id)) continue;
      vistas.add(rec.id);
      const creado = horaDe(rec.created_at);
      if (creado === null || creado < b.desdeS || (b.hastaS !== undefined && creado > b.hastaS)) continue;
      suma += aporteDelPago(rec, b) ?? 0n;
    }
  }
  return suma;
}

/**
 * Si la comisión está pagada: primero con las transacciones que dice el panel, que se encuentran de una vez por más larga que sea la
 * historia de la cuenta. Si no alcanzan o no se pudieron leer, y con un sitio que no las manda, con la historia
 * (`sumarLaComision`). La historia ya incluye esas transacciones, así que las dos sumas nunca se juntan: vale la más grande.
 */
export async function mirarElPagoDeLaComision(f: Pedir, b: BusquedaDeComision, hashes: readonly string[]): Promise<LecturaDelPago> {
  const dicha = hashes.length > 0 ? await sumarLosPagosDichos(f, b, hashes) : 0n;
  if (dicha >= b.umbral) return { tipo: "ok", suma: dicha };
  const historia = await sumarLaComision(f, b);
  if (historia.tipo === "red") return historia;
  return { tipo: "ok", suma: historia.suma > dicha ? historia.suma : dicha };
}

export type LecturaDelSaldo = { tipo: "ok"; saldo: bigint } | { tipo: "red" };

/** El saldo de dólares digitales de Circle de una cuenta. Una cuenta que no existe tiene cero. */
export async function saldoDeDolares(f: Pedir, cuenta: string): Promise<LecturaDelSaldo> {
  const json = await leerHorizon(f, `/accounts/${encodeURIComponent(cuenta)}`);
  if (json === "no-existe") return { tipo: "ok", saldo: 0n };
  if (!esObjeto(json) || !Array.isArray(json.balances)) return { tipo: "red" };
  for (const linea of json.balances as unknown[]) {
    if (!esObjeto(linea) || linea.asset_type !== "credit_alphanum4") continue;
    if (linea.asset_code !== "USDC" || linea.asset_issuer !== EMISOR_USDC) continue;
    if (typeof linea.balance !== "string" || !ES_MONTO.test(linea.balance)) return { tipo: "red" };
    return { tipo: "ok", saldo: stroopsDe(linea.balance) };
  }
  return { tipo: "ok", saldo: 0n };
}

/**
 * Lo que dijo el portero al pedirle acceso: dado, el tope del día lleno (con cuántos segundos faltan), la inscripción de ese evento
 * devuelta (`409 evento-devuelto`: no se arregla reintentando) o cualquier otra cosa.
 */
export type AccesoDelPortero = { tipo: "dado" } | { tipo: "cupo"; esperaS: number } | { tipo: "devuelto" } | { tipo: "no" };

/** Lo más que se le dice a quien organiza que espere por el tope del día del portero: el día entero. */
const ESPERA_MAXIMA_S = 86_400;

/**
 * Le pide al portero que le dé acceso a quien organiza. Es idempotente: repetir el mismo pedido es inofensivo. Con cualquier
 * cosa que no sea un 200 (no contesta, rechaza, tarda de más) no hay acceso y la sala no firma. Un 429 con su hora es el tope
 * del día del portero: se devuelve aparte para que el panel diga que espere, y no que pruebe de nuevo enseguida. Un 409 que dice
 * `evento-devuelto` también se devuelve aparte: Tinkazo devolvió la inscripción de ese evento y reintentar no la reabre.
 *
 * `premios`: cuántos premios en dólares anuncia (cero con el premio en mano), y `sorteoMs`, cuándo se sortea. Con eso el portero aparta lo
 * que va a hacer falta para entregarlos, y hasta cuándo. Uno de antes no los mira.
 */
export async function darAcceso(
  f: Pedir,
  o: { portero: string; secreto: string; cuenta: string; evento: string; premios: number; sorteoMs: number; ahora: number },
): Promise<AccesoDelPortero> {
  try {
    const r = await f(`${o.portero}/v1/alta/organizadora`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sala-secreto": o.secreto },
      body: JSON.stringify({ cuenta: o.cuenta, evento: o.evento, premios: o.premios, sorteo: o.sorteoMs }),
      signal: AbortSignal.timeout(ESPERA_RED_MS),
    });
    if (r.status === 200) return { tipo: "dado" };
    if (r.status === 409) {
      const dicho = (await r.json().catch(() => null)) as unknown;
      return esObjeto(dicho) && dicho.motivo === "evento-devuelto" ? { tipo: "devuelto" } : { tipo: "no" };
    }
    if (r.status !== 429) return { tipo: "no" };
    const x = (await r.json().catch(() => null)) as unknown;
    const libera = esObjeto(x) ? x.liberaEn : undefined;
    const faltaS = typeof libera === "number" && Number.isFinite(libera) ? Math.ceil((libera - o.ahora) / 1000) : ESPERA_MAXIMA_S;
    return { tipo: "cupo", esperaS: Math.min(Math.max(faltaS, 60), ESPERA_MAXIMA_S) };
  } catch {
    return { tipo: "no" };
  }
}

/** Cuánto espera la pregunta de si un evento se devolvió: es una consulta chica y, si tarda, la sala sigue sin ella. */
export const ESPERA_DEVUELTO_MS = 3_000;

/** Los estados que se cuentan aparte en la consulta de devolución, o `estado` para el resto. */
const codigoDeEstado = (estado: number): string => {
  if (estado === 404) return "sin-ruta";
  if (estado === 401) return "secreto";
  if (estado === 503) return "apagado";
  return "estado";
};

/** Si un error del pedido vino del corte de la espera: `AbortSignal.timeout` lanza uno con ese nombre. */
const esDeTiempo = (e: unknown): boolean => esObjeto(e) && e.name === "TimeoutError";

/**
 * Si Tinkazo devolvió la inscripción de ese evento, según el portero (`POST /v1/alta/organizadora/devuelto`, de solo lectura, con el
 * mismo secreto de la sala). Solo un `200` con `{"devuelto": true}` dice que sí. Todo lo demás (el portero no contesta, tarda, contesta
 * mal, es uno de antes sin la ruta, está apagado o rechaza el secreto) es `false`: la sala sigue como siempre, porque un corte del
 * portero nunca tiene que frenar un evento en vivo. Cada falla deja una línea `evento-devuelto-consulta` con un código fijo (sin el
 * evento, el secreto ni la cuenta): `sin-ruta`, `secreto`, `apagado`, `estado`, `cuerpo`, `tiempo` o `red`. Nunca lanza.
 */
export async function eventoDevueltoEnElPortero(
  f: Pedir,
  o: { portero: string; secreto: string; evento: string },
  registrar: Registrar = () => {},
): Promise<boolean> {
  try {
    const r = await f(`${o.portero}/v1/alta/organizadora/devuelto`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sala-secreto": o.secreto },
      body: JSON.stringify({ evento: o.evento }),
      signal: AbortSignal.timeout(ESPERA_DEVUELTO_MS),
    });
    if (r.status !== 200) {
      registrar("evento-devuelto-consulta", { codigo: codigoDeEstado(r.status) });
      return false;
    }
    let x: unknown = null;
    try {
      x = await r.json();
    } catch (e) {
      // El cuerpo que no se lee es `cuerpo`, y el que se cortó por la espera mientras llegaba es `tiempo`.
      registrar("evento-devuelto-consulta", { codigo: esDeTiempo(e) ? "tiempo" : "cuerpo" });
      return false;
    }
    if (esObjeto(x) && typeof x.devuelto === "boolean") return x.devuelto;
    registrar("evento-devuelto-consulta", { codigo: "cuerpo" });
    return false;
  } catch (e) {
    registrar("evento-devuelto-consulta", { codigo: esDeTiempo(e) ? "tiempo" : "red" });
    return false;
  }
}

/**
 * Si el texto firmado de una campaña es de una que puede tener su inscripción devuelta: una de cuentas (pasó por el portero al pagar
 * su comisión) o una de personas con tamaño (`aforo`), que es la que paga el evento. Una de personas sin tamaño es de antes o firmada a
 * mano, y no pregunta nada. Un texto que no se lee, tampoco.
 */
export function conInscripcionDelEvento(texto: string): boolean {
  try {
    const c = JSON.parse(texto) as unknown;
    return esObjeto(c) && (c.identidad !== "persona" || c.aforo !== undefined);
  } catch {
    return false;
  }
}

/**
 * Lo mismo con la configuración de la sala y el texto firmado de la campaña: sin la activación configurada (la dirección del portero)
 * o sin su secreto no hay a quién preguntarle, y con un texto que no puede tener su inscripción devuelta no hace falta: es `false`.
 * Lo usan recuperar una campaña y crear su sala, que ya no pasan por `activarCampana`.
 */
export function eventoDevueltoDeLaSala(
  f: Pedir,
  env: VariablesDeActivar,
  evento: string,
  texto: string,
  registrar: Registrar = () => {},
): Promise<boolean> {
  const config = configDeActivar(env);
  const secreto = env.SALA_SECRETO;
  if (config === null || typeof secreto !== "string" || secreto.length < SALA_SECRETO_MINIMO) return Promise.resolve(false);
  if (!conInscripcionDelEvento(texto)) return Promise.resolve(false);
  return eventoDevueltoEnElPortero(f, { portero: config.portero, secreto, evento }, registrar);
}

/** Cuánto se recuerda que el portero atiende a la sala, para no preguntarle en cada consulta del panel. */
export const MEMORIA_DEL_PORTERO_MS = 60_000;
let porteroAtiendeHasta: { portero: string; hasta: number } | null = null;

/** Los premios en dólares que lleva una campaña, como mucho. */
const PREMIOS_MAXIMO = 10;
/** Los premios que dice la pregunta del panel. Lo que no se entiende es como no decirlo: el portero cuenta los más que lleva una. */
const premiosPreguntados = (x: unknown): { premios?: number } => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= PREMIOS_MAXIMO ? { premios: x } : {});

/**
 * Si el portero atiende a la sala con su secreto, sin escribir nada: se le manda un cuerpo sin cuenta y, con el secreto bien y la
 * ruta prendida, contesta 400 forma. Apagada contesta 503, con otro secreto 401, y el portero de antes no tiene la ruta (404).
 * Solo se recuerda que sí, por un minuto: un arreglo se nota enseguida. Si el portero aparta lo de quien pagó, contesta también si hoy cabe
 * otro evento con esos premios (`sin-lugar` si no). Ese sí trae `lugar` y no se recuerda: el que paga en el medio se lleva el lugar.
 */
export async function porteroAtiende(f: Pedir, o: { portero: string; secreto: string; premios?: unknown; ahora: number }): Promise<boolean | "sin-lugar"> {
  const visto = porteroAtiendeHasta;
  if (visto !== null && visto.portero === o.portero && visto.hasta > o.ahora) return true;
  porteroAtiendeHasta = null;
  try {
    const r = await f(`${o.portero}/v1/alta/organizadora`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sala-secreto": o.secreto },
      body: JSON.stringify(premiosPreguntados(o.premios)),
      signal: AbortSignal.timeout(ESPERA_RED_MS),
    });
    const x = (await r.json().catch(() => null)) as unknown;
    if (r.status === 503 && esObjeto(x) && x.detalle === "sin-lugar") return "sin-lugar";
    const atiende = r.status === 400 && esObjeto(x) && x.motivo === "forma";
    if (atiende && x.lugar === undefined) porteroAtiendeHasta = { portero: o.portero, hasta: o.ahora + MEMORIA_DEL_PORTERO_MS };
    return atiende;
  } catch {
    return false;
  }
}

/* --------------------------------------------------------------------- el pedido entero */

/** Lo que `POST /v1/activar` le pide a los topes por conexión y por cuenta (viven en el objeto `Cupos`). */
export interface TopesDeActivar {
  antes(ip: string, ficha: string): Promise<AntesDeActivar>;
  rechazo(ip: string, ficha: string): Promise<void>;
  cuenta(cuenta: string, evento: string): Promise<{ ok: true } | { ok: false; esperaS: number }>;
  anotar(cuenta: string, evento: string): Promise<void>;
  /**
   * Toma la nota de la comisión para este evento: `false` si ya es de otro evento (ver `tomarNota`). `cuentas` dice si la toma
   * una campaña de cuentas.
   */
  nota(nota: string, evento: string, cuentas: boolean): Promise<boolean>;
  /**
   * Con qué forma ya se activó este evento con su pago, sin tomar la nota: `cuentas`, `otra` (de personas) o null si la nota no
   * es de este evento (ver `formaDeLaNota`).
   */
  formaDeLaNota(nota: string, evento: string): Promise<"cuentas" | "otra" | null>;
  /** Si este evento no tiene otra dueña. Antes de esto se mira, si hace falta, las salas anteriores a la dueña. */
  eventoLibre(cuenta: string, evento: string): Promise<boolean>;
  /** Si el evento se puede activar con estas horas: no, si ya se activó con otra hora de abrir. No anota nada (ver `horarioDelEvento`). */
  horario(h: HorarioParaActivar): Promise<boolean>;
  /** La firma que ya tiene guardada esta cuenta para este mismo texto del evento, o null (ver `firmaGuardada`). */
  guardada(cuenta: string, evento: string, texto: string): Promise<string | null>;
  /**
   * Guarda la campaña de la cuenta para Tus campañas y, con ella ya guardada, deja fijas sus horas (ver `guardarConSuHorario`). Con
   * `campana` en null, un texto que no entra en la lista, solo las horas. `ajeno` si el evento ya es de otra cuenta.
   */
  guardarCampana(h: HorarioParaActivar, campana: Omit<CampanaParaGuardar, "ahora"> | null, otroDia?: boolean): Promise<{ ok: true } | { ok: false; motivo: "ajeno" | "otra-hora" }>;
  /**
   * Anota que el pago de este evento ya se vio, y cuánto (en stroops, como texto): su lugar y su texto quedan, falle lo que falle
   * después. Solo con `PRECIO_EMPRESA`.
   */
  lugarPagado?(evento: EventoParaElLugar, suma: string): Promise<void>;
  /** Lo que ya se vio pagado de este evento desde esta cuenta, o null. También apagado: lo que se guardó sigue valiendo. */
  sumaPagada?(cuenta: string, evento: string): Promise<string | null>;
  /** Lo que la sala ya sabe de las devoluciones, y cómo lo anota (`marcarDevuelto`). Las dos, solo con `PRECIO_EMPRESA`. */
  fueDevuelto?(evento: string): Promise<boolean>;
  marcarDevuelto?(evento: string): Promise<void>;
  /** Si el evento ya se usó: se selló, o tuvo sala y no se puede activar con estas horas. Sin `horario`, si tuvo alguna sala. Solo con `PRECIO_EMPRESA`. */
  eventoUsado?(cuenta: string, evento: string, horario: HorarioParaActivar | null): Promise<boolean>;
  /** Lo mismo para una empresa con su cuenta, siempre: puede pasar su evento a otro día mientras no haya tenido sala. */
  eventoUsadoPropio?(persona: string, evento: string, horario: HorarioParaActivar): Promise<boolean>;
}

export interface DepsDeActivar {
  env: VariablesDeActivar & VariablesDeLlaveAuto & VariablesDePersonas & { SOLO_GOOGLE?: string };
  ahora: number;
  ip: string;
  f: Pedir;
  /** El proveedor de cuentas de la sala (el mismo del alta), o null si no está configurado. */
  proveedor: Pick<Pollar, "verificar" | "billeteraDe"> | null;
  /** Las empresas con su cuenta de Tinkazo (`quien-organiza.ts`), o null si está apagado. */
  propia?: Propia | null;
  topes: TopesDeActivar;
  /** Deja un código fijo en el registro: nunca una cuenta, una sesión ni un nombre. */
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

/** Lo que contesta la activación: el estado, el cuerpo y, en un 429, cuánto esperar. */
export interface RespuestaDeActivar {
  estado: number;
  cuerpo: Record<string, unknown>;
  esperaS?: number;
}

const error = (estado: number, codigo: string, extra: Record<string, unknown> = {}): RespuestaDeActivar => ({
  estado,
  cuerpo: { error: codigo, ...extra },
});

/** Lo que hace falta para saber quién es quien organiza: la conexión, el proveedor de cuentas y los topes de antes y de rechazos. */
export interface DepsDeVerificar {
  ip: string;
  /** El proveedor de cuentas de la sala (el mismo del alta), o null si no está configurado. */
  proveedor: Pick<Pollar, "verificar" | "billeteraDe"> | null;
  propia?: Propia | null;
  topes: { antes: TopesDeActivar["antes"]; rechazo: TopesDeActivar["rechazo"] };
  /** Deja un código fijo en el registro: nunca una cuenta, una sesión ni un nombre. */
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

/**
 * Quién es la cuenta de esta sesión: `cuenta` es null si la sesión no trae cuenta y el proveedor no tiene una billetera para
 * ella. Quien llama decide qué responder en ese caso, porque no es lo mismo al activar que al listar.
 */
export type QuienOrganiza =
  /** `propia`: entró con su cuenta de Tinkazo, y `cuenta` es su persona. */
  | { ok: true; cuenta: string | null; propia?: QuienEs }
  | { ok: false; respuesta: RespuestaDeActivar };

/** Lo que se le dice además al portero cuando la sesión es de una cuenta de Tinkazo. */
export type ParaElPortero = Omit<Parameters<Propia["quien"]>[0], "sesion">;

/** Quién es la persona de una sesión propia, según el portero. */
async function verificarPropia(sesion: string, propia: Propia, d: DepsDeVerificar, mas: ParaElPortero): Promise<QuienOrganiza> {
  const r = await propia.quien({ sesion, ...mas });
  if (r.ok) return { ok: true, cuenta: r.persona, propia: r };
  if (r.motivo === "sesion") await d.topes.rechazo(d.ip, sesion);
  const estado = { sesion: 401, bloqueada: 403, apagada: 503, red: 502 }[r.motivo];
  return { ok: false, respuesta: error(estado, r.motivo === "apagada" ? "empresa-apagada" : r.motivo) };
}

/**
 * Verifica la sesión de quien organiza, en el orden en que cuesta menos: los topes de la conexión y de la ficha antes de llamar
 * a nadie, el proveedor configurado (503 sin-pollar), la sesión (502 red si el proveedor falla, 401 sesion y un rechazo
 * contado si no la reconoce), solo Google y siempre en modo estricto (403 no-google y un rechazo) y, por último, la cuenta de la
 * sesión o la billetera del usuario (502 red si el proveedor falla). La cuenta sale siempre del proveedor, nunca del pedido.
 * La sesión de una cuenta de Tinkazo, con eso prendido, la reconoce el portero (`verificarPropia`), después de los mismos topes.
 */
export async function verificarQuienOrganiza(sesion: string, d: DepsDeVerificar, mas: ParaElPortero = {}): Promise<QuienOrganiza> {
  // Antes de llamar al proveedor: los topes de rechazos y de pedidos de esta conexión y de esta sesión.
  const antes = await d.topes.antes(d.ip, sesion);
  if (!antes.ok) return { ok: false, respuesta: { ...error(429, antes.motivo), esperaS: antes.esperaS } };
  if (d.propia && esSesionPropia(sesion)) return verificarPropia(sesion, d.propia, d, mas);
  if (d.proveedor === null) return { ok: false, respuesta: error(503, "sin-pollar") };
  const verificada = await d.proveedor.verificar(sesion);
  if (!verificada.ok) {
    if (verificada.motivo === "pollar") return { ok: false, respuesta: error(502, "red") };
    await d.topes.rechazo(d.ip, sesion);
    return { ok: false, respuesta: error(401, "sesion") };
  }
  // Solo Google y siempre en modo estricto, aunque la lista de la sala esté en modo suave: una sesión que no dice por dónde
  // entró no firma campañas ni recibe acceso en el portero.
  const via = viaPermitida(verificada.via, "estricto");
  if (!via.ok) {
    // Una línea con lo que mandó el proveedor (ya saneado, sin nada de la persona): si todos quedaran afuera, se ve por qué.
    d.registrar?.("via-rechazada", { valor: verificada.viaCruda ?? "sin-campo", modo: "estricto" });
    await d.topes.rechazo(d.ip, sesion);
    return { ok: false, respuesta: error(403, "no-google") };
  }
  let cuenta = verificada.cuenta;
  if (cuenta === null) {
    const billetera = await d.proveedor.billeteraDe(verificada.usuario);
    if (!billetera.ok) return { ok: false, respuesta: error(502, "red") };
    cuenta = billetera.cuenta;
  }
  return { ok: true, cuenta };
}

/** Los topes propios de las rutas de Tus campañas (viven en el objeto `Cupos`). */
export interface TopesDeCuenta {
  /** Rechazos de la conexión y de la ficha, y el ritmo del grupo propio de la conexión (una sesión conocida no lo suma). */
  antes(ip: string, ficha: string, conocida: boolean): Promise<AntesDeActivar>;
  /** Una sesión que el proveedor rechazó: la ficha es la de activar, y la conexión suma en su grupo propio. */
  rechazo(ip: string, ficha: string): Promise<void>;
  /** Los listados y las tomas por cuenta, ya verificada la sesión. */
  tope(cuenta: string, tipo: TipoDeTope): Promise<{ ok: true } | { ok: false; esperaS: number }>;
}

export interface DepsDeCuenta {
  ip: string;
  ahora: number;
  proveedor: Pick<Pollar, "verificar" | "billeteraDe" | "conocida"> | null;
  propia?: Propia | null;
  topes: TopesDeCuenta;
  /** Deja un código fijo en el registro: nunca una cuenta, una sesión ni un nombre. */
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

/**
 * Si el texto tiene la forma de una sesión del proveedor de cuentas: un JWT de tres partes (`formaDeToken` ya mira la carga y
 * el vencimiento). La sesión que da el proveedor es un JWT: un texto sin puntos no lo es, y no se lo verifica.
 */
export function formaDeSesionDeTresPartes(t: unknown, ahora: number): t is string {
  return formaDeToken(t, ahora) && t.split(".").length === 3;
}

/**
 * La cuenta de quien pide listar o usar una campaña en otra compu. Es la verificación de activar con tres cosas más, en este
 * orden: sin forma de sesión de tres partes no se cuenta nada ni se llama a nadie (401 sesion), así un vecino de la misma
 * conexión con textos inventados no llena los topes de la conexión. El ritmo y los rechazos de la conexión tienen su grupo
 * propio, aparte de los de activar, y una sesión que el proveedor ya dio por buena no los suma. Después de verificar hay un tope
 * por cuenta (429 cupo-cuenta). Sin cuenta, 409 sin-billetera. Una cuenta sin campañas y una que nunca existió reciben lo mismo:
 * eso lo decide quien llama.
 */
export async function verificarCuentaDeCampanas(
  sesion: unknown,
  tipo: TipoDeTope,
  d: DepsDeCuenta,
): Promise<{ ok: true; cuenta: string; /** Solo con una cuenta de Tinkazo: las de antes unidas a ella. */ antes?: string[] } | { ok: false; respuesta: RespuestaDeActivar }> {
  // Una sesión de Tinkazo se mira antes: `formaDeSesionDeTresPartes` es la del proveedor y la usan también otras rutas.
  const propia = d.propia && esSesionPropia(sesion) ? d.propia : null;
  if (!propia && !formaDeSesionDeTresPartes(sesion, d.ahora)) return { ok: false, respuesta: error(401, "sesion") };
  if (!propia && d.proveedor === null) return { ok: false, respuesta: error(503, "sin-pollar") };
  const conocida = propia || d.proveedor === null ? false : await d.proveedor.conocida(sesion as string);
  const quien = await verificarQuienOrganiza(sesion as string, {
    ip: d.ip,
    proveedor: d.proveedor,
    propia,
    topes: { antes: (ip, ficha) => d.topes.antes(ip, ficha, conocida), rechazo: (ip, ficha) => d.topes.rechazo(ip, ficha) },
    registrar: d.registrar,
  }, tipo === "listado" ? { paraListar: true } : {});
  if (!quien.ok) return quien;
  if (quien.cuenta === null) return { ok: false, respuesta: error(409, "sin-billetera") };
  const cupo = await d.topes.tope(quien.cuenta, tipo);
  if (!cupo.ok) return { ok: false, respuesta: { ...error(429, "cupo-cuenta"), esperaS: cupo.esperaS } };
  return { ok: true, cuenta: quien.cuenta, ...(quien.propia ? { antes: quien.propia.antes } : {}) };
}

/** Lo que tiene que haber llegado para dar por pagado este sorteo. */
export const umbralDeLaCampana = (config: ConfigDeActivar): bigint => umbralPagado(config.precio, costoQueSeDescuenta(config.precio, config.costo, config.antes));

/** Lo mismo con el precio de antes, que vale para lo que se pagó hasta `HASTA_MS`. */
const umbralDelDeAntes = (campana: CampanaParaActivar, config: ConfigDeActivar): bigint =>
  umbralDeAntes({ premios: campana.premios, enMano: campana.enMano === true, aforo: campana.aforo }, config.costo, config.antes);

/**
 * Si lo que la sala ya anotó como pagado de este evento alcanza. Se anota solo lo que alcanzó al mirarlo, con el precio de entonces: por eso
 * vale también el de antes, sin volver a mirar cuándo se pagó.
 */
export function alcanzaLoAnotado(suma: bigint, campana: CampanaParaActivar, config: ConfigDeActivar): boolean {
  return (!campana.soloDeAntes && suma >= umbralDeLaCampana(config)) || suma >= umbralDelDeAntes(campana, config);
}

/** Las horas de este texto, con la nota de su evento, para saber si se puede activar con ellas (`horarioDelEvento`). */
export const horarioDeLaCampana = (campana: CampanaParaActivar): HorarioParaActivar => ({
  nota: notaDeLaComision(campana.evento),
  evento: campana.evento,
  abreMs: campana.lista.ok ? campana.lista.abreMs : null,
  sorteoMs: campana.sorteoMs,
});

type DepsDeDevueltos = Pick<DepsDeActivar, "registrar"> & { topes: Pick<TopesDeActivar, "fueDevuelto" | "marcarDevuelto"> };

/** La sala se enteró de una devolución, por el camino que sea: queda anotada. Que no se pueda anotar no cambia la respuesta. */
async function anotarDevuelto(d: DepsDeDevueltos, evento: string): Promise<void> {
  await d.topes.marcarDevuelto?.(evento).catch(() => d.registrar?.("lugar-pagado", { codigo: "devuelto" }));
}

/** Si la sala ya anotó que este evento se devolvió. Sin poder leerlo es `false`: se le pregunta al portero, como siempre. */
export const yaSeDevolvio = async (d: DepsDeDevueltos, evento: string): Promise<boolean> => (await d.topes.fueDevuelto?.(evento).catch(() => false)) === true;

/** Si este evento se devolvió: lo que la sala ya anotó o, si no, lo que dice el portero, que queda anotado. */
export async function seDevolvio(d: DepsDeDevueltos & Pick<DepsDeActivar, "f" | "env">, evento: string, texto: string): Promise<boolean> {
  if (await yaSeDevolvio(d, evento)) return true;
  if (!(await eventoDevueltoDeLaSala(d.f, d.env, evento, texto, d.registrar))) return false;
  await anotarDevuelto(d, evento);
  return true;
}

/** Lo que la sala ya vio pagado de este evento, o null. Que no se pueda leer no frena nada: se mira la red, como siempre. */
export async function loYaPagado(topes: TopesDeActivar, cuenta: string, evento: string): Promise<bigint | null> {
  const suma = (await topes.sumaPagada?.(cuenta, evento).catch(() => null)) ?? null;
  return suma === null ? null : BigInt(suma);
}

/**
 * Cuánto falta en la cuenta para los premios que se van a pagar: 0 si alcanza, o `red` si no se pudo leer el saldo. En una campaña de
 * personas va además el costo de mandar cada uno: lo pone quien organiza, y así a quien gana le llega el premio entero. Con premio en
 * mano no hay nada que mandar y no se mira el saldo.
 */
async function faltaParaLosPremios(
  f: Pedir,
  cuenta: string,
  c: { premios: readonly bigint[]; identidad?: "persona"; enMano?: true },
  envio: bigint,
): Promise<bigint | "red"> {
  if (c.enMano === true) return 0n;
  const saldo = await saldoDeDolares(f, cuenta);
  if (saldo.tipo === "red") return "red";
  const premios = c.premios.reduce((a, p) => a + p, 0n);
  const fondos = c.identidad === "persona" ? premios + envio * BigInt(c.premios.length) : premios;
  return saldo.saldo < fondos ? fondos - saldo.saldo : 0n;
}

/**
 * Le pide el acceso al portero (`darAcceso`), con los premios en dólares que hay que entregar y cuándo se sortea: null si lo dio, o lo que
 * contesta la activación.
 */
async function pedirElAcceso(
  d: DepsDeActivar,
  portero: string,
  secreto: string,
  cuenta: string,
  c: { evento: string; premios: readonly bigint[]; enMano?: true; sorteoMs: number },
): Promise<RespuestaDeActivar | null> {
  const premios = c.enMano === true ? 0 : c.premios.length;
  const acceso = await darAcceso(d.f, { portero, secreto, cuenta, evento: c.evento, premios, sorteoMs: c.sorteoMs, ahora: d.ahora });
  if (acceso.tipo === "dado") return null;
  if (acceso.tipo === "cupo") return { ...error(429, "cupo-portero"), esperaS: acceso.esperaS };
  // Tinkazo devolvió la inscripción de este evento: no se firma, y reintentar no lo arregla. Es un 409, no un 502 que se reintenta solo.
  if (acceso.tipo !== "devuelto") return error(502, "acceso");
  await anotarDevuelto(d, c.evento);
  return error(409, "evento-devuelto");
}

/** Le pide al portero que esa persona pueda cerrar ese evento: null si dijo que sí, o lo que contesta la activación. */
async function pedirElPermiso(d: DepsDeActivar, propia: Propia, persona: string, c: CampanaParaActivar): Promise<RespuestaDeActivar | null> {
  const r = await propia.permiso({ persona, evento: c.evento, sorteo: c.sorteoMs, premios: c.premios.length });
  if (r === "ok") return null;
  if (r === "sin-derecho") return error(402, "sin-derecho");
  if (r === "evento-usado") return error(409, "evento-usado");
  return r === "apagada" ? error(503, "empresa-apagada") : error(502, "acceso");
}

/**
 * Activa una campaña: comprueba la sesión, el texto, el pago y los fondos, le da acceso a quien organiza en el
 * portero y recién entonces firma. El orden va del más barato al más caro, y nada se firma si algún paso duda.
 *
 * Una campaña de cuentas (sin `"identidad": "persona"`) ya no se activa sola: contesta `409 cuentas-con-dolares`. Crea una
 * cuenta por cada persona que se anota, y eso cuesta por persona. La única excepción es la que ya se activó de cuentas con su
 * pago, porque el panel la vuelve a pedir para crear la sala más cerca de la hora. Si su nota no figura como de cuentas, es
 * `409` antes del tope por cuenta y de la red. Sin esa marca, un pago no prueba que fuera para esa forma: la nota es la misma
 * para las dos, y pudo haberse pagado una campaña de personas que nunca llegó a activarse.
 *
 * Una campaña de personas paga un solo precio, con el premio en mano o en dólares. Con premios en dólares hay dos condiciones propias: la sala tiene que
 * tener las campañas de personas prendidas (si no, `503 personas-apagadas`, porque después no podría crear su sala) y en la
 * cuenta de quien organiza tienen que estar los premios más el costo de mandar cada uno, que pone quien organiza para que el
 * premio llegue entero. No se pide el acceso de ninguna ganadora: en esas campañas nadie recibe una cuenta al anotarse.
 *
 * El panel puede decir con qué transacciones pagó (`pagos`): se leen esas antes que la historia. Y activar otra vez el mismo texto
 * que esta sala ya firmó para la cuenta devuelve esa firma sin buscar el pago, que ya se vio la primera vez. Los fondos de los premios
 * sí se miran, porque pudieron salir de la cuenta desde entonces: si no están se dice antes de abrir la inscripción, y si la red no
 * contesta se entrega la firma igual. El portero se mira siempre, así un evento devuelto no se entrega de nuevo.
 *
 * Con la sesión de una cuenta de Tinkazo (`propia`) no se mira ningún pago ni saldo: el portero dice si esa persona puede cerrar ese
 * evento, y solo con su sí se firma. La dueña queda guardada en la sala y nunca en el texto. `correo`, el que dice la página, se guarda
 * solo si el portero dice que es el suyo: ahí llega el aviso de que alguien siguió la campaña en otra compu.
 */
export async function activarCampana(cuerpo: unknown, d: DepsDeActivar): Promise<RespuestaDeActivar> {
  const config = configDeActivar(d.env);
  if (config === null) return error(503, "apagada");
  const cobroDelEvento = configDelEvento(d.env);
  if (llavePublicaAuto(d.env) === null) return error(503, "sin-llave");
  const secreto = d.env.SALA_SECRETO;
  // Sin el secreto compartido no hay forma de darle acceso a quien organiza: tampoco se firma. El mismo largo mínimo que el
  // portero: con uno más corto el portero no atiende y cada activación terminaría en un 502 después de mirar la red.
  if (typeof secreto !== "string" || secreto.length < SALA_SECRETO_MINIMO) return error(503, "sin-llave");
  if (!esObjeto(cuerpo)) return error(400, "forma", { campo: "cuerpo" });
  const { texto, sesion } = cuerpo;
  if (texto === undefined && sesion === undefined) {
    // La pregunta del panel antes de cobrar, sin texto ni sesión: si la sala y el portero están listos contesta 400 forma,
    // como cualquier cuerpo sin texto. Si el portero no la atiende, 503 sin-portero, y el panel no ofrece pagar. Con `premios`, los en
    // dólares de esa campaña: si hoy no cabe otro evento así, 503 sin-lugar, que no se arregla reintentando.
    const atiende = await porteroAtiende(d.f, { portero: config.portero, secreto, premios: cuerpo.premios, ahora: d.ahora });
    if (atiende !== true) return error(503, atiende === "sin-lugar" ? "sin-lugar" : "sin-portero");
    return error(400, "forma", { campo: "texto" });
  }
  if (typeof texto !== "string") return error(400, "forma", { campo: "texto" });
  if (typeof sesion !== "string") return error(400, "forma", { campo: "sesion" });
  const propia = d.propia && esSesionPropia(sesion) ? d.propia : null;
  const campana = leerParaActivar(texto, d.ahora, cobroDelEvento, propia !== null);
  if (!campana.ok) return error(campana.error === "en-mano" ? 409 : 400, campana.error, { campo: campana.campo });
  // Una campaña de personas se firma solo si la sala la va a poder crear. Se dice antes de mirar la sesión, los topes o la red:
  // así nadie gasta un tope ni paga por una campaña que después no abre.
  const dePersonas = campana.identidad === "persona";
  if (dePersonas && !personasPrendido(d.env)) return error(503, "personas-apagadas");

  // La sesión de quien organiza: topes, proveedor, vía de Google y cuenta, en este orden y con las mismas respuestas de siempre.
  const correo = propia !== null && typeof cuerpo.correo === "string" && cuerpo.correo.length <= 254 ? cuerpo.correo : undefined;
  const quien = await verificarQuienOrganiza(sesion, d, propia === null ? {} : { empezar: campana.evento, ...(correo ? { correo } : {}) });
  if (!quien.ok) return quien.respuesta;
  const cuenta = quien.cuenta;
  if (cuenta === null || (propia === null && cuenta !== campana.organizadora)) return error(403, "organizadora");

  // Una campaña de cuentas con premios en dólares ya no se activa sola: crea una cuenta por cada persona que se anota, y eso
  // cuesta por persona. Solo vuelve a activarse la que ya figura como activada de cuentas. Con la nota libre, un pago no prueba
  // que fuera para esta forma: pudo ser para una de personas con el mismo evento, que usa la misma nota.
  const deCuentas = esDeCuentasConDolares(campana);
  const nota = notaDeLaComision(campana.evento);
  const desdeS = Math.floor(d.ahora / 1000) - DIAS_DEL_PAGO * 86_400;
  if (deCuentas && (await d.topes.formaDeLaNota(nota, campana.evento)) !== "cuentas") {
    return error(409, "cuentas-con-dolares");
  }

  // Un evento tiene una sola dueña: si ya es de otra cuenta, ni se mira la red. Con la misma respuesta aunque la sala no exista.
  if (!(await d.topes.eventoLibre(cuenta, campana.evento))) return error(409, "evento-ajeno");
  // Un borrador viejo de un evento que ya se hizo no se firma con otro día: no podría crear su sala, y taparía el de Tus campañas.
  const horario = horarioDeLaCampana(campana);
  const usado = propia === null ? d.topes.eventoUsado?.(cuenta, campana.evento, horario) : d.topes.eventoUsadoPropio?.(cuenta, campana.evento, horario);
  if (await usado) return error(409, "evento-usado");
  if (await yaSeDevolvio(d, campana.evento)) return error(409, "evento-devuelto");

  // Un evento que ya se activó con otra hora de abrir no se activa de nuevo con ese pago: es otra campaña. El sorteo sí se corre, en
  // las 12 horas después de abrir.
  if (propia === null && !(await d.topes.horario(horario))) return error(409, "evento-otra-hora");

  // El mismo texto que ya se firmó para esta cuenta: vale si la firma guardada es la que esta sala haría hoy. Una fila con la firma
  // de otra llave (hecha a mano, o de antes de cambiarla) sigue el camino entero.
  const firmada = await d.topes.guardada(cuenta, campana.evento, campana.compacto);
  if (firmada !== null && firmada === firmarConLlaveAuto(d.env, campana.compacto)) {
    const falta = await faltaParaLosPremios(d.f, cuenta, campana, config.envio);
    if (typeof falta === "bigint" && falta > 0n) return error(402, "sin-fondos", { falta: falta.toString() });
    const otraVez = propia === null ? await pedirElAcceso(d, config.portero, secreto, cuenta, campana) : await pedirElPermiso(d, propia, cuenta, campana);
    return otraVez ?? { estado: 200, cuerpo: { texto: campana.compacto, firma: firmada, evento: campana.evento, organizadora: campana.organizadora } };
  }

  // El tope por cuenta va antes de mirar la red. La campaña de cuentas que no va a abrir ya salió con su 409, sin gastar este
  // tope ni pedirle páginas a Horizon.
  const cupo = await d.topes.cuenta(cuenta, campana.evento);
  if (!cupo.ok) return { ...error(429, "cupo-cuenta"), esperaS: cupo.esperaS };
  if (propia !== null) return (await pedirElPermiso(d, propia, cuenta, campana)) ?? firmarYGuardar(d, campana, cuenta, { otroDia: true, ...(quien.propia?.correo === true && correo ? { correo, idioma: cuerpo.idioma === "en" ? "en" : "es" } : {}) });

  // Lo que cuesta y su nota, con las mismas funciones que el panel. Viaja en un solo pago.
  const umbral = umbralDeLaCampana(config);
  // Lo que ya se vio pagado vale aunque el evento se haya pasado de día y su pago ya no entre en los 30 días que se miran en la red.
  let suma = await loYaPagado(d.topes, cuenta, campana.evento);
  if (suma === null || !alcanzaLoAnotado(suma, campana, config)) {
    const busca = { cuenta: config.cuenta, origen: cuenta, nota, umbral, desdeS };
    const dichos = pagosDichos(cuerpo.pagos);
    const pagos = await mirarElPagoDeLaComision(d.f, busca, dichos);
    if (pagos.tipo === "red") return error(502, "red");
    suma = pagos.suma;
    if (suma < umbral || campana.soloDeAntes) {
      // Lo que se pagó con el precio de antes sigue valiendo: se cuenta aparte, solo con los pagos de entonces.
      const deAntes = umbralDelDeAntes(campana, config);
      const viejos = suma < deAntes ? null : await mirarElPagoDeLaComision(d.f, { ...busca, umbral: deAntes, hastaS: Math.floor(HASTA_MS / 1000) }, dichos);
      if (viejos?.tipo === "red") return error(502, "red");
      if (viejos === null || viejos.suma < deAntes) {
        // Un texto sin el tamaño que se vende hoy no se activa con el precio de ahora: se arma de nuevo, que es el mismo evento.
        return campana.soloDeAntes ? error(400, "forma", { campo: "aforo" }) : error(402, "no-pagada", { falta: (umbral - suma).toString(), nota });
      }
      suma = viejos.suma;
    }
  }
  // Pagado: desde acá su lugar es suyo y su cuenta lo encuentra desde cualquier aparato, aunque lo que sigue falle. Que no se pueda
  // anotar no frena la activación.
  if (d.topes.lugarPagado && campana.lista.ok) {
    const { empresa, zona, abreMs } = campana.lista;
    const deEste = { cuenta, evento: campana.evento, texto: campana.compacto, empresa, zona, abreMs, cierraMs: campana.cierraMs, sorteoMs: campana.sorteoMs };
    await d.topes.lugarPagado(deEste, suma.toString()).catch(() => d.registrar?.("lugar-pagado", { codigo: "guardar" }));
  }

  const falta = await faltaParaLosPremios(d.f, cuenta, campana, config.envio);
  if (falta === "red") return error(502, "red");
  if (falta > 0n) return error(402, "sin-fondos", { falta: falta.toString() });

  // Un pago sirve a un solo evento: si otro evento con la misma nota ya se activó con ella, para este no hay pago.
  if (!(await d.topes.nota(nota, campana.evento, deCuentas))) return error(402, "no-pagada", { falta: umbral.toString(), nota });

  const sinAcceso = await pedirElAcceso(d, config.portero, secreto, cuenta, campana);
  if (sinAcceso !== null) return sinAcceso;
  return firmarYGuardar(d, campana, cuenta);
}

/** Lo último: la firma, y la campaña guardada con sus horas a nombre de su dueña. `otroDia`: puede cambiar las que tenía. */
async function firmarYGuardar(d: DepsDeActivar, campana: CampanaParaActivar, cuenta: string, o: { otroDia?: boolean; correo?: string; idioma?: "es" | "en" } = {}): Promise<RespuestaDeActivar> {
  const horario = horarioDeLaCampana(campana);
  const firma = firmarConLlaveAuto(d.env, campana.compacto);
  if (firma === null) return error(503, "sin-llave");
  // La campaña queda guardada para Tus campañas y recién ahí sus horas quedan fijas, en una sola jugada: si la escritura falla no quedó
  // ninguna de las dos, y el panel reintenta (activar de nuevo es gratis). Si el texto no trae algo de lo que la lista necesita, se firma
  // igual y solo no aparece en ella.
  const { lista } = campana;
  const paraLaLista = lista.ok
    ? { cuenta, evento: campana.evento, texto: campana.compacto, firma, empresa: lista.empresa, zona: lista.zona, abreMs: lista.abreMs, cierraMs: campana.cierraMs, sorteoMs: campana.sorteoMs, ...(o.correo === undefined ? {} : { correo: o.correo, idioma: o.idioma ?? "es" }) }
    : null;
  let guardada: Awaited<ReturnType<TopesDeActivar["guardarCampana"]>>;
  try {
    guardada = await (o.otroDia ? d.topes.guardarCampana(horario, paraLaLista, true) : d.topes.guardarCampana(horario, paraLaLista));
  } catch {
    return error(503, "ocupado");
  }
  if (!guardada.ok) return error(409, guardada.motivo === "ajeno" ? "evento-ajeno" : "evento-otra-hora");
  if (!lista.ok) d.registrar?.("activar-sin-lista", { codigo: lista.campo.slice(0, 40) });
  await d.topes.anotar(cuenta, campana.evento);
  return { estado: 200, cuerpo: { texto: campana.compacto, firma, evento: campana.evento, organizadora: campana.organizadora } };
}
