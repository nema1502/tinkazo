/**
 * La creación de la cuenta de sellar de una passkey (contrato de las rutas, ruta 5; decisiones 4, 7 y 13 del diseño):
 *
 *   POST /v1/llave/crear  {token?, credentialId, publicKey, clientDataJSON, authenticatorData, etiqueta}   (o la sesión de menos de 180 s)
 *     200 {estado:"activa", credentialId, cuenta, publicKey, nacimiento, sesion, vence}
 *     202 {estado:"creando", credentialId, cuenta, reintentarEn, sesion, vence}: el portero termina solo (la espera o la alarma)
 *     400 no-permitida {razon}   401 token {razon}   403 bloqueada   409 de-otra-persona
 *     429 tope-persona {que, liberaEn} | tope-crear {que}   503 bolsa | archivado {que} | ocupado {reintentarEn} | apagado pausa
 *     502 red {detalle} (con `sin-saber` el envío pudo salir) | fallo-en-red (entró y falló: cuenta en los topes)
 *
 * El orden, de lo más barato a lo más caro:
 *  1. El registro de la passkey (`revisarRegistro`): sin red y sin mirar quién es.
 *  2. El token de Google con su desafío de `crear` (`identidadDe`, de la identidad): firma, emisor, audiencia, iat de hasta 300 s
 *     y un nonce que es un desafío de crear emitido por el portero. El desafío todavía no se gasta. Sin el token (18-dic), la
 *     sesión propia de la cabecera emitida hace menos de 180 s (`identidadDeSesion`): la ventana se cuenta desde el último Google,
 *     y la sesión hace de desafío (sirve para una sola creación). Sin token ni sesión, 401 `sesion` `forma`.
 *  3. La mirada, sin esperas: si el par (`credentialId`, `publicKey`) ya tiene fila, de esta persona y `creando` o `activa`, se
 *     contesta su estado sin gastar desafío, cupo ni bolsa. Lo único que no se exige es que el desafío esté sin usar: su
 *     vencimiento se mira siempre. Lleva una sesión nueva solo si es el mismo pedido otra vez (el desafío de esa creación, con
 *     su marca, y ningún corte de sesiones desde entonces), como en la perdida. De otra persona, 409. Después, los frenos: la pausa, los topes de la persona (4 entre `creando` y `activa`, 1 por
 *     día y 3 cada 30 días, contando las que están `creando`, con la excepción después de una perdida: `topesDeCrear`), las
 *     creaciones de la hora entre todas las personas, las del grupo de dirección del día y la bolsa de crear.
 *  4. El cerrojo del desplegador (`desplegador.ts`): una creación a la vez. Ocupado: 503 `ocupado` sin gastar nada.
 *  5. La secuencia del desplegador, la interna (la creación con el desplegador como origen), la simulación en modo de grabación,
 *     lo archivado (todo es compartido en una creación: 503 `archivado` sin pagar), los recursos, la interna ensamblada y su
 *     lista blanca (`revisarCreacion`), la firma del desplegador y el sobre de la patrocinadora (`envolver()` de hoy).
 *  6. Un solo tramo sin esperas: la mirada y los frenos otra vez, la persona anotada, el desafío gastado, el gasto reservado en
 *     la bolsa de crear (`reservarGasto`), la fila `creando` con su cuenta, sus hashes y su sobre, y el freno del grupo. Si algo
 *     no pasa, no queda nada escrito. Así el tope de una por día también vale con una en `creando`: dos pedidos a la vez (o dos
 *     pestañas) no pasan los dos.
 *  7. Mandar. Tomado: se espera unos segundos a que entre (200 o `fallo-en-red`). Si no entró, 202 y el cerrojo queda retenido
 *     hasta que entra o vence. Un corte, un TRY_AGAIN_LATER, un `txBadSeq` (puede que ya haya entrado) o un rechazo después de un
 *     nodo que pudo haberlo recibido: 502 `red` `sin-saber`, la fila sigue `creando` con el desafío gastado y la termina la
 *     espera o la alarma. Solo un ERROR definitivo, con la red diciendo en todos sus RPC que no lo tiene, prueba que no se pagó
 *     nada: entonces se deshace todo (fila, gasto, freno, desafío y marca) y el mismo pedido se puede repetir. Un TRY_AGAIN_LATER
 *     del primer nodo que contestó, sin otro antes que pudiera haberlo recibido, también es un rechazo limpio.
 *
 * La alarma (`terminarCreaciones`) rechaza una `creando` sin cobrar solo si ningún RPC la tiene, la hora de cierre del último
 * ledger que vieron pasó su vencimiento más un margen (o, si ninguno da esa hora, pasó un día de su vencimiento en el reloj del
 * objeto), y la cuenta nueva no existe en la red (si existe, entró: queda `activa`). Cada vuelta tiene una hora límite que
 * cortan también las consultas a la red, y las filas rotan por la última vez que se miraron.
 *
 * El aviso por correo de crear sale una sola vez por pedido (desafío y par), justo antes de mandar el sobre: después de la lista
 * blanca y de reservar, y antes de cualquier espera, así no lo pierden un reinicio ni algo que lance después. Dice que se está
 * preparando un aparato nuevo, que es verdad aunque después falle o se deshaga. Su marca (`crear-avisado`) sobrevive a deshacer:
 * el mismo pedido repetido no avisa otra vez. El correo no se guarda.
 *
 * Una sesión nueva sale para el pedido original si, después de esperar a la red, la persona no quedó bloqueada y nada cortó sus
 * sesiones desde que se escribió la fila (aunque su desafío haya vencido mientras esperaba). La repetición del mismo pedido,
 * además, con su desafío vivo y la marca de esa creación.
 *
 * Al confirmar se guardan el ledger y el sobre que entró con su hash (el de fuera), además del hash de la interna, la huella de
 * los argumentos y las claves de datos de la cuenta nueva. Una cuenta `perdida` nunca vuelve a `activa`: lo único que pasa a
 * `activa` es una fila `creando`.
 *
 * Nada de lo que se anota lleva la persona, el correo, el token, la cuenta ni un hash: solo motivos fijos.
 */
import { Account, Address, FeeBumpTransaction, Operation, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { ERRORES, type Motivo, type PedidoCrear, SIN_SABER, deBase64url } from "../../../../src/llave/contrato-portero";
import { DIA_MS } from "../config";
import type { Cupos, Sql } from "../cupos";
import { ErrorDeRed } from "../red";
import type { Respuesta } from "../servicio";
import { diaUtc, grupoDeFreno } from "./freno-de-grupo";
import type { ContextoLlave, ManejadorLlave } from "./index-llave";
import { type CreacionDeCuenta, INCLUSION_INTERNA, TOPE_RECURSOS_CREAR, direccionDeLaCuenta, funcionDeCreacion, revisarCreacion, revisarRegistro, salDeLaCuenta } from "./lista-blanca-crear";
import { Personas, topesDeCrear } from "./personas";
import type { ConsultaLlave, EnvioLlave, RedLlave, SimulacionLlave } from "./red-llave";
import type { Desplegador } from "./desplegador";
import { copiaDe, guardadaEn } from "./copia-de-la-llave";
import { redDelPortero } from "./redes";
import { type Identidad, frenaAlGoogle, identidadDe, identidadDeSesion, sujetoDeLaUnida, unirAlEntrar } from "./rutas-identidad";
import { emitirSesion, vigente } from "./sesion";
import { creacionesPorGrupoDia, creacionesPorHora, llaveEnPausa, topeDeBolsa } from "./topes-llave";

const HORA_MS = 3_600_000;
/** Cuánto vale la interna de una creación, en segundos: tiene que entrar en el minuto. */
export const VENTANA_CREAR_S = 60;
/** Pasado el vencimiento de la interna más este margen, ya no puede estar en la cola de la red: el desplegador queda libre. */
export const MARGEN_CERROJO_S = 60;
/**
 * Una creación que ningún RPC tiene se rechaza solo cuando la hora de cierre del último ledger que vieron (la de la red, no la del
 * objeto) pasó su vencimiento más este margen: una interna vencida ya no puede entrar. Y además la cuenta nueva no existe.
 */
export const MARGEN_RECHAZO_S = 60;
/** Lo más que dura la parte de las creaciones de una vuelta de la alarma: lo que no alcanza queda para la vuelta siguiente. */
export const PRESUPUESTO_ALARMA_MS = 10_000;
/** Sin la hora de cierre de ningún RPC, una creación que nadie tiene se rechaza recién un día después de su vencimiento. */
export const RESPALDO_SIN_HORA_S = 24 * 3_600;
/** El propósito de la marca de una creación hecha, en `desafios`: la que deja dar sesión al mismo pedido repetido. */
export const MARCA_CREAR = "crear-hecha";
/** El propósito de la marca del aviso de crear ya mandado por un pedido (desafío y par), en `desafios`: no se borra al deshacer. */
export const MARCA_AVISO = "crear-avisado";
/** Cada cuánto se pregunta si la creación entró, y cuántas veces dentro del pedido antes de contestar 202. */
export const CONFIRMAR_CADA_MS = 1_000;
export const CONFIRMAR_EN_EL_PEDIDO = 10;
/** Cuándo vuelve a preguntar el sitio por una creación en curso, o a pedirla con el desplegador ocupado. */
export const REINTENTAR_EN_MS = 5_000;
/** Una persona más nueva que esto (y sin cupón) usa solo la mitad de la bolsa de crear: la otra mitad queda para las de antes. */
export const PERSONA_NUEVA_MS = 7 * DIA_MS;
/** Una fila `creando` sin envío (sin hash) pasa a `rechazada` a la hora (la purga del contrato). */
export const SIN_ENVIO_MS = HORA_MS;

/** Lo que la creación necesita del objeto. */
export interface DependenciasDeCrear {
  red: RedLlave;
  desplegador: Desplegador;
  /** La interna firmada, envuelta en el aumento de comisión de la patrocinadora y firmado: el `envolver()` de hoy. */
  envolver(xdrInterna: string): Promise<string>;
  /** Se llama al dejar una creación en el aire: el objeto programa su alarma. */
  alQuedarEnElAire?: () => void;
  /** Cómo se espera entre una pregunta y otra a la red. Las pruebas pasan la suya. */
  esperar?: (ms: number) => Promise<void>;
}

const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });
const anotar = (c: Pick<ContextoLlave, "registrar">, evento: string, datos: Record<string, string | number>): void => c.registrar?.(evento, datos);
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** Un rechazo dentro del tramo que escribe: lanzarlo deshace todo lo escrito en el tramo. */
class Rechazo extends Error {
  constructor(readonly respuesta: Respuesta) {
    super("rechazo");
    this.name = "Rechazo";
  }
}

// ---------- la fila de la cuenta ----------

export interface FilaDeCuenta {
  credencial: string;
  cuenta: string;
  persona: string;
  pub: string;
  estado: string;
  gastada: number;
  hash_interno: string | null;
  hash_externo: string | null;
  ledger_nacimiento: number | null;
  sobre: string | null;
  creada: number;
  /** El grupo de dirección (su HMAC) que contó esta creación en el freno: se devuelve si nunca se cobró. */
  grupo_ip: string | null;
}

const COLUMNAS = "credencial, cuenta, persona, pub, estado, gastada, hash_interno, hash_externo, ledger_nacimiento, sobre, creada, grupo_ip";

function deFila(f: Record<string, unknown>): FilaDeCuenta {
  const texto = (x: unknown): string | null => (typeof x === "string" ? x : null);
  return {
    credencial: String(f.credencial),
    cuenta: String(f.cuenta),
    persona: String(f.persona),
    pub: String(f.pub),
    estado: String(f.estado),
    gastada: Number(f.gastada),
    hash_interno: texto(f.hash_interno),
    hash_externo: texto(f.hash_externo),
    ledger_nacimiento: f.ledger_nacimiento === null || f.ledger_nacimiento === undefined ? null : Number(f.ledger_nacimiento),
    sobre: texto(f.sobre),
    creada: Number(f.creada),
    grupo_ip: texto(f.grupo_ip),
  };
}

function filaDelPar(sql: Sql, credencial: string, pub: string): FilaDeCuenta | null {
  const f = sql.exec(`SELECT ${COLUMNAS} FROM cuentas_llave WHERE credencial = ? AND pub = ?`, credencial, pub).toArray()[0];
  return f ? deFila(f) : null;
}

function filaDelHash(sql: Sql, hash: string): FilaDeCuenta | null {
  const f = sql.exec(`SELECT ${COLUMNAS} FROM cuentas_llave WHERE hash_interno = ?`, hash).toArray()[0];
  return f ? deFila(f) : null;
}

// ---------- el sobre ----------

/** El vencimiento (segundos de la red) de la interna de un sobre, o null si no se lee. Sin la frase de la red. */
export function venceDelSobre(sobre: string): number | null {
  try {
    const env = xdr.TransactionEnvelope.fromXDR(sobre, "base64");
    const t = env.type === "envelopeTypeTxFeeBump" ? env.value.tx.innerTx.value.tx : env.type === "envelopeTypeTx" ? env.value.tx : null;
    if (!t || t.cond.type !== "precondTime") return null;
    const n = Number(t.cond.value.maxTime);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** El hash del sobre (el de fuera) y el de su interna, o null si no es un aumento de comisión que se lea con la frase de la red. */
export function hashesDelSobre(sobre: string, passphrase: string): { externo: string; interno: string } | null {
  try {
    const t = TransactionBuilder.fromXDR(sobre, passphrase);
    if (!(t instanceof FeeBumpTransaction)) return null;
    return { externo: hex(t.hash()), interno: hex(t.innerTransaction.hash()) };
  } catch {
    return null;
  }
}

/** Si una creación mandada (una fila `creando` con su sobre) todavía puede entrar: el cerrojo del desplegador sigue tomado. */
export function creacionEnElAire(sql: Sql, ahora: number): boolean {
  const filas = sql.exec("SELECT sobre, creada FROM cuentas_llave WHERE estado = 'creando' AND hash_interno IS NOT NULL").toArray();
  return filas.some((f) => {
    const vence = typeof f.sobre === "string" ? venceDelSobre(f.sobre) : null;
    const hasta = vence ?? Math.floor(Number(f.creada) / 1000) + VENTANA_CREAR_S;
    return Math.floor(ahora / 1000) <= hasta + MARGEN_CERROJO_S;
  });
}

/** Si hay alguna creación sin terminar: el objeto pide su alarma. Nunca lanza. */
export function hayCreaciones(sql: Sql): boolean {
  try {
    return sql.exec("SELECT 1 AS n FROM cuentas_llave WHERE estado = 'creando' LIMIT 1").toArray().length > 0;
  } catch {
    return false;
  }
}

// ---------- terminar una creación ----------

/** El gasto de una creación en `uso`: `ok` o `fallo` con lo que cobró la red, también si la alarma de los sellos ya lo había devuelto. */
function cerrarGasto(sql: Sql, hash: string, estado: "ok" | "fallo", real: number | null): void {
  sql.exec("UPDATE uso SET estado = ?, real = COALESCE(?, real) WHERE hash = ? AND metodo = 'crear'", estado, real, hash);
}

/**
 * Cierra la fila `creando` de la interna `hash` con lo que dijo la red, en un solo tramo: SUCCESS la deja `activa` y cobrada
 * con su nacimiento (el ledger y el sobre que entró, si es un aumento de comisión de esta misma interna; si no, el guardado),
 * FAILED la deja `rechazada` y cobrada (cuenta en los topes). El gasto de la bolsa se cierra con lo que cobró la red. Una fila
 * que ya no está `creando` no se toca. Un SUCCESS sin ledger todavía no se cierra. Devuelve la fila como quedó, o null.
 */
export function terminarCon(sql: Sql, _cupos: Cupos, hash: string, q: ConsultaLlave, ahora: number, passphrase: string): FilaDeCuenta | null {
  return sql.transaccion(() => {
    const f = filaDelHash(sql, hash);
    if (!f || f.estado !== "creando") return f;
    if (q.status === "SUCCESS") {
      if (q.ledger === undefined) return f;
      const deLaRed = q.sobre ? hashesDelSobre(q.sobre, passphrase) : null;
      const usar = deLaRed && deLaRed.interno === hash && q.sobre ? { sobre: q.sobre, externo: deLaRed.externo } : { sobre: f.sobre, externo: f.hash_externo };
      sql.exec(
        "UPDATE cuentas_llave SET estado = 'activa', gastada = 1, ledger_nacimiento = ?, sobre = ?, hash_externo = ?, actualizada = ?, grupo_ip = NULL WHERE hash_interno = ? AND estado = 'creando'",
        q.ledger,
        usar.sobre,
        usar.externo,
        ahora,
        hash,
      );
      cerrarGasto(sql, hash, "ok", q.feeCharged ?? null);
    } else if (q.status === "FAILED") {
      sql.exec("UPDATE cuentas_llave SET estado = 'rechazada', gastada = 1, actualizada = ?, grupo_ip = NULL WHERE hash_interno = ? AND estado = 'creando'", ahora, hash);
      cerrarGasto(sql, hash, "fallo", q.feeCharged ?? null);
    }
    return filaDelHash(sql, hash);
  });
}

/**
 * Devuelve la creación que una fila contó en el freno de su grupo, el día UTC en que se creó. El grupo vive en la fila solo
 * mientras está `creando`: al salir de ese estado se borra, así no queda atado a la persona ni sale en el exporte.
 */
function devolverFreno(sql: Sql, f: Pick<FilaDeCuenta, "grupo_ip" | "creada">): void {
  if (f.grupo_ip) sql.exec("UPDATE frenos_ip SET creaciones = MAX(0, creaciones - 1) WHERE grupo = ? AND dia = ?", f.grupo_ip, diaUtc(f.creada));
}

/** Una creación que no entró nunca: `rechazada` sin cobrar (no cuenta en los topes), su gasto devuelto y su lugar en el freno también. */
function rechazarSinCobrar(sql: Sql, cupos: Cupos, hash: string, ahora: number): void {
  sql.transaccion(() => {
    const f = filaDelHash(sql, hash);
    if (!f || f.estado !== "creando") return;
    sql.exec("UPDATE cuentas_llave SET estado = 'rechazada', gastada = 0, actualizada = ?, grupo_ip = NULL WHERE hash_interno = ? AND estado = 'creando'", ahora, hash);
    cupos.devolver(hash, ahora);
    devolverFreno(sql, f);
  });
}

/**
 * Una creación que ningún RPC encuentra pero cuya cuenta existe en la red: entró (solo el desplegador, con esta sal, crea esa
 * dirección). Queda `activa` con el ledger de la instancia y el sobre guardado, y el sitio la confirma con el control en vivo.
 */
function activarPorLaInstancia(sql: Sql, hash: string, ledger: number, ahora: number): FilaDeCuenta | null {
  return sql.transaccion(() => {
    sql.exec("UPDATE cuentas_llave SET estado = 'activa', gastada = 1, ledger_nacimiento = ?, actualizada = ?, grupo_ip = NULL WHERE hash_interno = ? AND estado = 'creando'", ledger, ahora, hash);
    cerrarGasto(sql, hash, "ok", null);
    return filaDelHash(sql, hash);
  });
}

/** La `LedgerKey` (base64) de la instancia de una cuenta de contrato. */
export function claveDeInstancia(cuenta: string): string {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({ contract: Address.fromString(cuenta).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent }),
  ).toXdr("base64");
}

export interface DependenciasDeTerminar {
  sql: Sql;
  cupos: Cupos;
  red: Pick<RedLlave, "consultar" | "leerEntradas">;
  reloj: () => number;
  passphrase: string;
  registrar?: (evento: string, datos: Record<string, string | number>) => void;
  /** Lo más que dura `terminarCreaciones` (por defecto `PRESUPUESTO_ALARMA_MS`). */
  presupuestoMs?: number;
}

/**
 * La parte de la alarma que termina las creaciones (contrato de las rutas, "Purga"), con una hora límite por vuelta que cortan
 * también las consultas a la red:
 *  - una fila `creando` sin envío de hace más de una hora pasa a `rechazada` (y devuelve su lugar en el freno);
 *  - a cada una mandada, de la que hace más que no se mira a la más reciente (rotan: cada una que se mira queda al final), se le
 *    pregunta a la red por el hash de su interna, a todos los RPC. Entró: `terminarCon`.
 *  - Ningún RPC la tiene: se rechaza sin cobrar solo si la hora de cierre del último ledger que vieron pasó su vencimiento más
 *    `MARGEN_RECHAZO_S` (o, si ninguno dio esa hora, pasó `RESPALDO_SIN_HORA_S` de su vencimiento en el reloj del objeto) y la
 *    cuenta nueva no existe en la red. Si existe, entró: queda `activa`. Un RPC rezagado no decide nada. Sin red, se vuelve a
 *    mirar en la vuelta siguiente.
 * Devuelve si todavía queda alguna `creando`.
 */
export async function terminarCreaciones(d: DependenciasDeTerminar): Promise<boolean> {
  const inicio = d.reloj();
  const limite = inicio + (d.presupuestoMs ?? PRESUPUESTO_ALARMA_MS);
  const restante = (): number => limite - d.reloj();
  const sinEnvio = d.sql.exec(`SELECT ${COLUMNAS} FROM cuentas_llave WHERE estado = 'creando' AND hash_interno IS NULL AND creada < ?`, inicio - SIN_ENVIO_MS).toArray().map(deFila);
  for (const f of sinEnvio) {
    d.sql.transaccion(() => {
      d.sql.exec("UPDATE cuentas_llave SET estado = 'rechazada', gastada = 0, actualizada = ?, grupo_ip = NULL WHERE credencial = ? AND pub = ? AND estado = 'creando'", inicio, f.credencial, f.pub);
      devolverFreno(d.sql, f);
    });
  }
  if (sinEnvio.length) d.registrar?.("llave-crear", { resultado: "sin-envio", cuantas: sinEnvio.length });
  const filas = d.sql.exec(`SELECT ${COLUMNAS} FROM cuentas_llave WHERE estado = 'creando' AND hash_interno IS NOT NULL ORDER BY actualizada, creada LIMIT 20`).toArray().map(deFila);
  for (const f of filas) {
    if (restante() <= 0) break;
    const hash = f.hash_interno as string;
    // Mirada ahora: pasa al final de la fila de la vuelta siguiente.
    d.sql.exec("UPDATE cuentas_llave SET actualizada = ? WHERE hash_interno = ? AND estado = 'creando'", d.reloj(), hash);
    let q: ConsultaLlave;
    try {
      q = await d.red.consultar(hash, AbortSignal.timeout(Math.max(1, restante())));
    } catch (e) {
      if (e instanceof ErrorDeRed || e instanceof RangeError) continue;
      throw e;
    }
    if (q.status !== "NOT_FOUND") {
      const quedo = terminarCon(d.sql, d.cupos, hash, q, d.reloj(), d.passphrase);
      if (quedo && quedo.estado !== "creando") d.registrar?.("llave-crear", { resultado: quedo.estado === "activa" ? "activa-por-la-alarma" : "fallo-por-la-alarma" });
      continue;
    }
    const vence = (f.sobre ? venceDelSobre(f.sobre) : null) ?? Math.floor(f.creada / 1000) + VENTANA_CREAR_S;
    const porLaRed = q.cierreS !== undefined && q.cierreS > vence + MARGEN_RECHAZO_S;
    const porElTiempo = q.cierreS === undefined && Math.floor(d.reloj() / 1000) > vence + RESPALDO_SIN_HORA_S;
    if (!porLaRed && !porElTiempo) continue;
    const clave = claveDeInstancia(f.cuenta);
    let instancia;
    try {
      instancia = (await d.red.leerEntradas([clave], AbortSignal.timeout(Math.max(1, restante())))).entradas.get(clave);
    } catch (e) {
      if (e instanceof ErrorDeRed) continue;
      throw e;
    }
    const ahora = d.reloj();
    if (instancia) {
      activarPorLaInstancia(d.sql, hash, instancia.ultimaModificacion, ahora);
      d.registrar?.("llave-crear", { resultado: "activa-por-la-instancia" });
    } else {
      rechazarSinCobrar(d.sql, d.cupos, hash, ahora);
      d.registrar?.("llave-crear", { resultado: porLaRed ? "vencida-sin-aparecer" : "vencida-sin-hora" });
    }
  }
  return hayCreaciones(d.sql);
}

// ---------- los frenos ----------

/** Las creaciones que cuentan (en curso o cobradas) de la última hora, entre todas las personas. */
function creacionesDeLaHora(sql: Sql, ahora: number): number {
  return Number(sql.exec("SELECT COUNT(*) AS n FROM cuentas_llave WHERE creada > ? AND (estado = 'creando' OR gastada = 1)", ahora - HORA_MS).toArray()[0]?.n ?? 0);
}

function creacionesDelGrupo(sql: Sql, grupo: string, dia: string): number {
  return Number(sql.exec("SELECT creaciones FROM frenos_ip WHERE grupo = ? AND dia = ?", grupo, dia).toArray()[0]?.creaciones ?? 0);
}

/**
 * La bolsa de crear que puede usar la persona: entera si tiene más de 7 días o un cupón, y la mitad si es nueva (la otra mitad
 * queda para las de antes: decisión 13). Se mira con la fila de antes de este pedido.
 */
function bolsaPara(c: ContextoLlave, personas: Personas, persona: string, ahora: number): number {
  const tope = topeDeBolsa("crear", (k) => c.cupos.ajuste(k));
  const fila = personas.leer(persona);
  const nueva = !fila || fila.creada > ahora - PERSONA_NUEVA_MS;
  if (!nueva) return tope;
  const conCupon = c.sql.exec("SELECT 1 AS n FROM derechos WHERE usuario = ? AND origen = 'cupon' LIMIT 1", persona).toArray().length > 0;
  return conCupon ? tope : Math.floor(tope / 2);
}

type Mirada = { tipo: "respuesta"; respuesta: Respuesta } | { tipo: "estado"; fila: FilaDeCuenta } | { tipo: "nueva"; reintento: boolean; bolsa: number };

/**
 * La mirada y los frenos de crear, sin esperas ni escrituras. Persona bloqueada: 403. El par ya tiene fila: de otra persona,
 * 409 `de-otra-persona`; de esta, `creando` o `activa`, su estado (sin gastar nada); `rechazada` sin cobrar, se puede crear de
 * nuevo; `rechazada` cobrada, 502 `fallo-en-red`; `perdida` o `alterada`, 400 `no-permitida` `llave` (esa cuenta ya existe y
 * no se vuelve a crear). Si es nueva, los frenos: la pausa, los topes de la persona, la hora, el grupo y la bolsa (con
 * `estimado`, lo que costaría; sin él, solo que la bolsa no esté llena).
 */
function mirarYFrenar(c: ContextoLlave, personas: Personas, persona: string, par: { credentialId: string; publicKey: string }, grupo: string, ahora: number, estimado: number | null): Mirada {
  const respuesta = (r: Respuesta): Mirada => ({ tipo: "respuesta", respuesta: r });
  const quien = personas.leer(persona);
  if (quien && quien.bloqueada !== 0) return respuesta(error("bloqueada"));
  const f = filaDelPar(c.sql, par.credentialId, par.publicKey);
  let reintento = false;
  if (f) {
    if (f.persona !== persona) return respuesta(error("de-otra-persona"));
    if (f.estado === "creando" || f.estado === "activa") return { tipo: "estado", fila: f };
    if (f.estado === "rechazada" && f.gastada === 1) return respuesta(error("fallo-en-red"));
    if (f.estado !== "rechazada") return respuesta(error("no-permitida", { razon: "llave" }));
    reintento = true;
  }
  const ajuste = (k: string) => c.cupos.ajuste(k);
  if (llaveEnPausa(ajuste)) return respuesta(error("apagado", { detalle: "pausa" }));
  const t = topesDeCrear(personas.filasParaTopes(persona), ahora);
  if (!t.puedeCrear && t.que) return respuesta(error("tope-persona", { que: t.que, liberaEn: t.proximaEn ?? 0 }));
  if (creacionesDeLaHora(c.sql, ahora) >= creacionesPorHora(ajuste)) return respuesta(error("tope-crear", { que: "hora" }));
  if (creacionesDelGrupo(c.sql, grupo, diaUtc(ahora)) >= creacionesPorGrupoDia(ajuste)) return respuesta(error("tope-crear", { que: "ip" }));
  const bolsa = bolsaPara(c, personas, persona, ahora);
  const gastado = c.cupos.gastoDeBolsa("crear", ahora);
  if (estimado === null ? gastado >= bolsa : gastado + estimado > bolsa) return respuesta(error("bolsa"));
  return { tipo: "nueva", reintento, bolsa };
}

// ---------- las respuestas ----------

/** La marca de una creación hecha: el desafío que la pidió y el par. Un desafío es base64url y no lleva `|`. */
const marcaDeCreacion = (desafio: string, par: { credentialId: string; publicKey: string }): string => `${desafio}|${par.credentialId}|${par.publicKey}`;

/**
 * Si este pedido puede recibir una sesión nueva: es el pedido de esa creación (el desafío de esa creación, con su marca todavía
 * viva), la persona no está bloqueada y nada cortó sus sesiones desde que se escribió la fila (su `sesion_desde` es el que quedó
 * guardado en la marca), como `Personas.perdidaRepetida`. Vale igual para el pedido original, después de esperar a la red, y
 * para su repetición. Si no, el estado sale sin sesión. Solo lee.
 */
function pedidoConSesion(c: ContextoLlave, personas: Personas, id: Extract<Identidad, { ok: true }>, par: { credentialId: string; publicKey: string }, ahora: number): boolean {
  if (id.desafio.vence <= ahora) return false;
  const marca = c.sql.exec("SELECT usado FROM desafios WHERE desafio = ? AND proposito = ? AND vence > ?", marcaDeCreacion(id.desafio.desafio, par), MARCA_CREAR, ahora).toArray()[0];
  if (!marca) return false;
  const quien = personas.leer(id.persona);
  return !!quien && quien.bloqueada === 0 && quien.sesion_desde === Number(marca.usado);
}

/**
 * Una sesión nueva para la persona, con la emisión de lo que autorizó el pedido (el token de Google o la sesión), nunca la hora de
 * crear: así no estira la ventana de 180 s para crear con ella. Nunca anterior a su último corte de sesiones.
 */
async function sesionPara(c: ContextoLlave, personas: Personas, persona: string, emitido: number): Promise<{ sesion: string; vence: number }> {
  const desde = Math.max(emitido, personas.leer(persona)?.sesion_desde ?? 0);
  return emitirSesion(persona, desde, c.claves.sesion);
}

/**
 * Lo que contesta crear por una fila de la persona, según su estado y sin convertir uno en otro: `activa` con su nacimiento,
 * 200; `creando`, 202; `rechazada` cobrada, 502 `fallo-en-red`; `rechazada` sin cobrar, 502 `red` `rechazada`; `perdida` o
 * `alterada`, 400 `no-permitida` `llave`; cualquier otra cosa (una activa sin nacimiento), 500 `interno` y anotado. 200 y 202
 * llevan una sesión nueva solo con `conSesion`.
 */
async function respuestaDeFila(c: ContextoLlave, personas: Personas, f: FilaDeCuenta, conSesion: boolean, id: Extract<Identidad, { ok: true }>): Promise<Respuesta> {
  const s = async () => (conSesion ? { ...(await sesionPara(c, personas, f.persona, id.emitido)), ...sujetoDeLaUnida(id) } : {});
  if (f.estado === "activa" && f.hash_externo && f.hash_interno && f.ledger_nacimiento !== null && f.sobre) {
    const nacimiento = { hash: f.hash_externo, hashInterno: f.hash_interno, ledger: f.ledger_nacimiento, sobre: f.sobre };
    return { estado: 200, cuerpo: { estado: "activa", credentialId: f.credencial, cuenta: f.cuenta, publicKey: f.pub, nacimiento, ...(await s()) } };
  }
  if (f.estado === "creando") return { estado: 202, cuerpo: { estado: "creando", credentialId: f.credencial, cuenta: f.cuenta, reintentarEn: c.reloj() + REINTENTAR_EN_MS, ...(await s()) } };
  if (f.estado === "rechazada") return f.gastada === 1 ? error("fallo-en-red") : error("red", { detalle: "rechazada" });
  if (f.estado === "perdida" || f.estado === "alterada") return error("no-permitida", { razon: "llave" });
  anotar(c, "error-interno", { donde: "crear-estado-de-fila" });
  return error("interno");
}

/** Lo que contesta crear ante una falla de la red antes de mandar: nada salió. */
function deRed(c: ContextoLlave, e: unknown, detalle: string): Respuesta {
  if (!(e instanceof ErrorDeRed)) throw e;
  anotar(c, "llave-crear", { resultado: `red-${detalle}` });
  return error("red", { detalle });
}

function archivado(c: ContextoLlave): Respuesta {
  anotar(c, "error-archivado", { donde: "crear" });
  return error("archivado", { que: "compartido" });
}

/** La interna de la creación desde el desplegador con la secuencia `actual + 1`, sus autorizaciones y, ensamblada, sus datos. */
function armarInterna(o: { creacion: CreacionDeCuenta; actual: bigint; func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[]; venceS: number; datos: string | null }): Transaction {
  const b = new TransactionBuilder(new Account(o.creacion.desplegador, o.actual.toString()), { fee: String(INCLUSION_INTERNA), networkPassphrase: o.creacion.passphrase }).addOperation(
    Operation.invokeHostFunction({ func: o.func, auth: o.auth }),
  );
  if (o.datos) b.setSorobanData(o.datos);
  return b.setTimebounds(0, o.venceS).build();
}

// ---------- la ruta ----------

/** 5. Crear la cuenta de sellar de una passkey (ver el comentario del archivo). */
export const crear: ManejadorLlave = async (p, c) => {
  const pedido = p.pedido as PedidoCrear;
  const credencial = deBase64url(pedido.credentialId);
  const llave = deBase64url(pedido.publicKey);
  const clientDataJSON = deBase64url(pedido.clientDataJSON);
  const authenticatorData = deBase64url(pedido.authenticatorData);
  if (!credencial || !llave || !clientDataJSON || !authenticatorData) return error("forma");
  // 1. El registro, sin red.
  const razon = revisarRegistro({ credencial, llave, clientDataJSON, authenticatorData }, { rpId: c.cfg.llave.rpId ?? "", origenes: c.cfg.llave.origenes });
  if (razon) {
    anotar(c, "llave-crear", { resultado: `no-permitida-${razon}` });
    return error("no-permitida", { razon });
  }
  const d = c.crear;
  const desplegador = c.cfg.llave.desplegador;
  if (!d || !desplegador || d.desplegador.cuenta !== desplegador || !c.cfg.llave.rpId) {
    anotar(c, "error-config", { faltaLlave: "crear" });
    return error("interno");
  }
  const fila = redDelPortero(c.cfg.red);
  const creacion: CreacionDeCuenta = { passphrase: c.cfg.passphrase, desplegador, codigoCuenta: fila.codigoCuenta, verificador: fila.verificador, credencial, llave };
  const cuenta = direccionDeLaCuenta(desplegador, salDeLaCuenta(credencial, llave), creacion.passphrase);
  // 2. Quién es: el token de Google o, sin él, la sesión recién hecha. El desafío se gasta recién en el tramo que escribe.
  const id = pedido.token !== undefined ? await identidadDe(pedido.token, "crear", c) : await identidadDeSesion(p.sesion, c);
  if (!id.ok) return id.respuesta;
  // Lo único que no se exige en la mirada idempotente es que el desafío esté sin usar: su vencimiento, siempre.
  if (id.desafio.vence <= c.reloj()) {
    anotar(c, "llave-token", { razon: "nonce" });
    return id.sesion ? error("sesion", { razon: "vieja" }) : error("token", { razon: "nonce" });
  }
  const grupo = await grupoDeFreno(p.ip, c.claves.sesion);
  const personas = new Personas(c.sql, c.cupos);
  const par = { credentialId: pedido.credentialId, publicKey: pedido.publicKey };
  // 3. La mirada y los frenos, sin gastar nada.
  const antes = mirarYFrenar(c, personas, id.persona, par, grupo, c.reloj(), null);
  if (antes.tipo === "respuesta") return anotarRespuesta(c, antes.respuesta);
  if (antes.tipo === "estado") {
    const conSesion = pedidoConSesion(c, personas, id, par, c.reloj());
    anotar(c, "llave-crear", { resultado: conSesion ? "repetida" : "repetida-sin-sesion" });
    return respuestaDeFila(c, personas, antes.fila, conSesion, id);
  }
  // Una sesión que ya creó, o que abrió la huella (#557), se contesta acá, sin tomar el cerrojo ni ir a la red. En el tramo que escribe se
  // vuelve a mirar.
  if (id.sesion && !personas.desafioSinUsar(id.desafio, c.reloj())) return error("sesion", { razon: "vieja" });
  // 4. El cerrojo del desplegador.
  const copia = c.cfg.llave.permiso ? { copiada: copiaDe(authenticatorData), guardadaEn: guardadaEn(authenticatorData) } : null;
  const trabajo = d.desplegador.tomar(c.reloj(), (retener) => crearConElCerrojo({ c, d, personas, id, creacion, cuenta, par, etiqueta: pedido.etiqueta, copia, grupo, retener }));
  if (trabajo) return trabajo;
  // Ocupado. Un pedido igual pudo dejar su fila mientras tanto: entonces se contesta su estado.
  const despues = mirarYFrenar(c, personas, id.persona, par, grupo, c.reloj(), null);
  if (despues.tipo === "respuesta") return anotarRespuesta(c, despues.respuesta);
  if (despues.tipo === "estado") return respuestaDeFila(c, personas, despues.fila, pedidoConSesion(c, personas, id, par, c.reloj()), id);
  anotar(c, "llave-crear", { resultado: "ocupado" });
  return error("ocupado", { reintentarEn: c.reloj() + REINTENTAR_EN_MS });
};

function anotarRespuesta(c: ContextoLlave, r: Respuesta): Respuesta {
  const motivo = String(r.cuerpo.motivo);
  const que = typeof r.cuerpo.que === "string" ? `-${r.cuerpo.que}` : "";
  anotar(c, "llave-crear", { resultado: `${motivo}${que}` });
  return r;
}

interface Creacion {
  c: ContextoLlave;
  d: DependenciasDeCrear;
  personas: Personas;
  id: Extract<Identidad, { ok: true }>;
  creacion: CreacionDeCuenta;
  cuenta: string;
  par: { credentialId: string; publicKey: string };
  etiqueta: string;
  /** Si la llave se copia y quién la guarda (`copia-de-la-llave.ts`), o null con el permiso por horas apagado: no se guarda. */
  copia: { copiada: number; guardadaEn: string | null } | null;
  grupo: string;
  retener: (p: Promise<unknown>) => void;
}

/** 5 a 7, con el cerrojo del desplegador tomado. */
async function crearConElCerrojo(x: Creacion): Promise<Respuesta> {
  const { c, d, creacion, cuenta } = x;
  // 5. La interna, simulada, revisada, firmada y envuelta. Nada se escribe todavía.
  let actual: bigint | null;
  try {
    actual = await d.red.secuencia(creacion.desplegador);
  } catch (e) {
    return deRed(c, e, "secuencia");
  }
  if (actual === null) {
    anotar(c, "error-config", { faltaLlave: "desplegador-sin-cuenta" });
    return error("red", { detalle: "desplegador" });
  }
  const func = funcionDeCreacion(creacion);
  const venceS = Math.floor(c.reloj() / 1000) + VENTANA_CREAR_S;
  let sim: SimulacionLlave;
  try {
    sim = await d.red.simular(armarInterna({ creacion, actual, func, auth: [], venceS, datos: null }).toXDR(), "record");
  } catch (e) {
    return deRed(c, e, "simulacion");
  }
  if (!sim.ok) {
    if (sim.motivo === "restaurar") return archivado(c);
    anotar(c, "llave-crear", { resultado: "simulacion-fallaria", ...(sim.codigoContrato !== undefined ? { codigo: sim.codigoContrato } : {}) });
    return error("red", { detalle: "simulacion" });
  }
  let archivadas: string[];
  try {
    archivadas = d.red.archivadasDe(sim.datos);
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  // En una creación todo lo archivado es compartido (la cuenta todavía no existe): 503 sin pagar.
  if (archivadas.length > 0) return archivado(c);
  if (sim.minResourceFee > TOPE_RECURSOS_CREAR) {
    anotar(c, "llave-crear", { resultado: "recursos-altos", minimo: sim.minResourceFee });
    return error("bolsa");
  }
  let interna: Transaction;
  try {
    const auth = sim.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"));
    interna = armarInterna({ creacion, actual, func, auth, venceS, datos: sim.datos });
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  const secuencia = (actual + 1n).toString();
  const revisada = revisarCreacion(interna, { ...creacion, cuenta, secuencia, venceS, inclusionExterna: c.cfg.inclusionBump });
  if (!revisada.ok) {
    if (revisada.motivo === "recursos") {
      anotar(c, "llave-crear", { resultado: "recursos-altos" });
      return error("bolsa");
    }
    anotar(c, "error-lista-blanca-crear", { motivo: revisada.motivo });
    return error("red", { detalle: "creacion" });
  }
  const firmada = await d.desplegador.firmar(interna);
  const sobre = await d.envolver(firmada.xdr);
  const hashes = hashesDelSobre(sobre, creacion.passphrase);
  if (!hashes || hashes.interno !== firmada.hash) {
    anotar(c, "error-interno", { donde: "crear-sobre" });
    return error("interno");
  }
  // 6. Un solo tramo sin esperas. Lo que no pasa lanza un `Rechazo` y no queda nada escrito.
  const ahora = c.reloj();
  const dia = diaUtc(ahora);
  let escrito: { tipo: "nueva" } | { tipo: "estado"; fila: FilaDeCuenta };
  /** El corte de sesiones de la persona cuando se escribió la fila: el mismo que guarda la marca de esta creación. */
  let corte = 0;
  /** Lo que la unión sola deja para el registro (solo con un token de Google). */
  let union = null as Record<string, string | number> | null;
  try {
    escrito = c.sql.transaccion(() => {
      const m = mirarYFrenar(c, x.personas, x.id.persona, x.par, x.grupo, ahora, revisada.total);
      if (m.tipo === "respuesta") throw new Rechazo(m.respuesta);
      if (m.tipo === "estado") return m;
      // Con la sesión: que siga vigente ahora, con la fila de la persona de este tramo.
      if (x.id.sesion) {
        const v = vigente(x.id.sesion, x.personas.leer(x.id.persona), ahora);
        if (!v.ok) throw new Rechazo(error("sesion", { razon: v.razon }));
      }
      // Con Google, si ese correo ya tiene una cuenta que entra con un código: no nace una segunda.
      const falta = frenaAlGoogle(c, x.id);
      if (falta) throw new Rechazo(falta === "nonce" ? error("token", { razon: "nonce" }) : error(falta));
      if (x.personas.entrar({ persona: x.id.persona, huella: x.id.huella }, ahora) === "bloqueada") throw new Rechazo(error("bloqueada"));
      if (!x.personas.gastarDesafio(x.id.desafio, ahora)) throw new Rechazo(x.id.sesion ? error("sesion", { razon: "vieja" }) : error("token", { razon: "nonce" }));
      union = unirAlEntrar(c, x.id, ahora);
      // La marca de esta creación, con el corte de sesiones de ahora: deja dar sesión al mismo pedido repetido (y a nada más).
      corte = x.personas.leer(x.id.persona)?.sesion_desde ?? 0;
      c.sql.exec("INSERT OR IGNORE INTO desafios (desafio, proposito, vence, usado) VALUES (?, ?, ?, ?)", marcaDeCreacion(x.id.desafio.desafio, x.par), MARCA_CREAR, x.id.desafio.vence, corte);
      const g = c.cupos.reservarGasto({ hash: firmada.hash, cuenta, titular: x.id.persona, metodo: "crear", estimado: revisada.total, vence: venceS }, ahora, m.bolsa);
      if (!g.ok) throw new Rechazo(error("bolsa"));
      if (m.reintento) c.sql.exec("DELETE FROM cuentas_llave WHERE credencial = ? AND pub = ? AND estado = 'rechazada' AND gastada = 0", x.par.credentialId, x.par.publicKey);
      c.sql.exec(
        [
          "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, etiqueta, gastada, hash_interno, hash_externo, ledger_nacimiento, sobre, huella_args, claves, ultimo_sello, creada, actualizada, grupo_ip, copiada, guardada_en)",
          "VALUES (?, ?, ?, ?, ?, 'creando', ?, 0, ?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, ?)",
        ].join(" "),
        x.par.credentialId,
        cuenta,
        x.id.persona,
        x.par.publicKey,
        c.cfg.llave.rpId,
        x.etiqueta,
        firmada.hash,
        hashes.externo,
        sobre,
        revisada.huellaArgs,
        JSON.stringify(revisada.claves),
        ahora,
        ahora,
        x.grupo,
        x.copia?.copiada ?? null,
        x.copia?.guardadaEn ?? null,
      );
      c.sql.exec("DELETE FROM frenos_ip WHERE dia < ?", diaUtc(ahora - 2 * DIA_MS));
      c.sql.exec("INSERT INTO frenos_ip (grupo, dia, creaciones, entradas) VALUES (?, ?, 1, 0) ON CONFLICT(grupo, dia) DO UPDATE SET creaciones = creaciones + 1", x.grupo, dia);
      return { tipo: "nueva" as const };
    });
  } catch (e) {
    if (e instanceof Rechazo) return anotarRespuesta(c, e.respuesta);
    throw e;
  }
  if (union) anotar(c, "llave-union", union);
  if (escrito.tipo === "estado") return respuestaDeFila(c, x.personas, escrito.fila, pedidoConSesion(c, x.personas, x.id, x.par, ahora), x.id);
  d.alQuedarEnElAire?.();
  anotar(c, "llave-crear", { resultado: "reservada" });
  // 7. Mandar.
  const terminar: DependenciasDeTerminar = { sql: c.sql, cupos: c.cupos, red: d.red, reloj: c.reloj, passphrase: creacion.passphrase, ...(c.registrar ? { registrar: c.registrar } : {}) };
  /**
   * La respuesta por la fila, con sesión solo si sigue valiendo la de este pedido: la persona sin bloquear y el mismo corte de
   * sesiones que cuando se escribió la fila. Su desafío pudo vencer mientras esperaba: eso no le quita la sesión.
   */
  const porLaFila = (f: FilaDeCuenta): Promise<Respuesta> => {
    const quien = x.personas.leer(x.id.persona);
    return respuestaDeFila(c, x.personas, f, !!quien && quien.bloqueada === 0 && quien.sesion_desde === corte, x.id);
  };
  /**
   * No se sabe si llegó: la fila sigue `creando` con su sobre y el desafío gastado, el cerrojo queda retenido mientras la espera
   * pregunta, y lo que no termine ahí lo termina la alarma. El sitio pregunta antes de repetir nada.
   */
  const sinSaber = (motivo: string): Respuesta => {
    x.retener(esperarCreacion(terminar, d, firmada.hash, venceS));
    anotar(c, "llave-crear", { resultado: "sin-saber", motivo });
    return error("red", { detalle: SIN_SABER });
  };
  // El aviso, una sola vez por pedido, justo antes de mandar (ver el comentario del archivo).
  avisarUnaVez(c, x.id.desafio, x.par, x.id.correo);
  let envio: EnvioLlave;
  try {
    envio = await d.red.enviar(sobre);
  } catch (e) {
    if (e instanceof ErrorDeRed) return sinSaber("corte");
    x.retener(esperarCreacion(terminar, d, firmada.hash, venceS));
    throw e;
  }
  if (envio.status === "PENDING" || envio.status === "DUPLICATE") {
    c.cupos.marcarEnviado(firmada.hash);
    const esperar = d.esperar ?? dormir;
    for (let i = 0; i < CONFIRMAR_EN_EL_PEDIDO; i++) {
      await esperar(CONFIRMAR_CADA_MS);
      let q: ConsultaLlave;
      try {
        q = await d.red.consultar(firmada.hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      const quedo = terminarCon(terminar.sql, terminar.cupos, firmada.hash, q, terminar.reloj(), terminar.passphrase);
      if (quedo && quedo.estado !== "creando") {
        anotar(c, "llave-crear", { resultado: quedo.estado === "activa" ? "activa" : "fallo-en-red" });
        return porLaFila(quedo);
      }
    }
    // Todavía no entró: 202, el cerrojo queda retenido hasta que entre o venza, y la alarma la termina si hace falta. Si mientras
    // tanto la terminó la alarma, vale su estado (una rechazada cobrada es `fallo-en-red`, nunca `creando`).
    x.retener(esperarCreacion(terminar, d, firmada.hash, venceS));
    const f = filaDelHash(c.sql, firmada.hash);
    anotar(c, "llave-crear", { resultado: f?.estado ?? "sin-fila" });
    return f ? porLaFila(f) : error("interno");
  }
  // Un rechazo prueba que no entró solo si ningún nodo anterior pudo haber recibido el sobre (`incierto`) y es un TRY_AGAIN_LATER
  // o un ERROR con su código leído que no es de secuencia (`txBadSeq` puede ser que ya entró). Un ERROR sin código (un status
  // que no se conoce, o un resultado que no se lee) tampoco prueba nada. Todo eso es sin saber.
  const limpio = !envio.incierto && (envio.status === "TRY_AGAIN_LATER" || (envio.status === "ERROR" && !!envio.codigo && !/txBadSeq/.test(envio.codigo)));
  if (!limpio) return sinSaber(envio.incierto ? "incierto" : (envio.codigo ?? envio.status));
  // Y antes de deshacer, se le pregunta a la red, a todos los RPC: si la tiene, vale lo que dice. Se deshace solo si todos
  // contestaron que no la tienen: uno que no contestó podría tenerla.
  let q: ConsultaLlave;
  try {
    q = await d.red.consultar(firmada.hash);
  } catch {
    return sinSaber("consulta");
  }
  if (q.status === "NOT_FOUND" && !q.completa) return sinSaber("consulta-incompleta");
  if (q.status !== "NOT_FOUND") {
    const quedo = terminarCon(terminar.sql, terminar.cupos, firmada.hash, q, terminar.reloj(), terminar.passphrase);
    if (quedo && quedo.estado !== "creando") return porLaFila(quedo);
    return sinSaber("ledger");
  }
  // La red no la tomó: no entró a ningún ledger y no se pagó nada. Se deshace todo y el mismo pedido se puede repetir. Si mientras
  // tanto la alarma ya terminó la fila, no se deshace nada y vale su estado.
  if (!deshacer(c, firmada.hash, x.grupo, dia, x.id.desafio.desafio, x.par)) {
    const f = filaDelHash(c.sql, firmada.hash);
    return f ? porLaFila(f) : error("interno");
  }
  anotar(c, "llave-crear", { resultado: "rechazada-por-la-red", codigo: envio.codigo ?? envio.status });
  if (envio.status === "TRY_AGAIN_LATER" || (envio.codigo && /InsufficientFee/.test(envio.codigo))) return error("red", { detalle: "ocupada" });
  if (envio.codigo && /InsufficientBalance/.test(envio.codigo)) return error("bolsa");
  return error("red", { detalle: "rechazada" });
}

/**
 * El aviso de crear de este pedido (desafío y par), una sola vez: si su marca `crear-avisado` ya está, no se manda. La marca vive
 * lo que el desafío y no la borra deshacer, así el mismo pedido repetido después de un rechazo limpio no avisa otra vez.
 */
function avisarUnaVez(c: ContextoLlave, desafio: { desafio: string; vence: number }, par: { credentialId: string; publicKey: string }, correo: string | null): void {
  // Con la sesión no hay correo (no se guarda): el aviso sale solo con el token de Google.
  if (correo === null) return;
  // Su propia clave: la tabla tiene la clave en `desafio`, y la marca de la creación ya usa `desafío|par`.
  const marca = `${marcaDeCreacion(desafio.desafio, par)}|aviso`;
  if (c.sql.exec("SELECT 1 AS n FROM desafios WHERE desafio = ? AND proposito = ?", marca, MARCA_AVISO).toArray().length > 0) return;
  c.sql.exec("INSERT OR IGNORE INTO desafios (desafio, proposito, vence, usado) VALUES (?, ?, ?, 0)", marca, MARCA_AVISO, desafio.vence);
  c.aviso?.(correo, "crear");
}

/**
 * Deshace una creación que la red no tomó, en un solo tramo: la fila `creando` de esa interna, su gasto (vuelve), la creación
 * contada en el freno del grupo, el desafío gastado y su marca (así el mismo pedido se puede repetir mientras el token siga
 * fresco). Solo si la fila sigue `creando`: si la alarma ya la terminó, no toca nada y devuelve falso.
 */
function deshacer(c: ContextoLlave, hash: string, grupo: string, dia: string, desafio: string, par: { credentialId: string; publicKey: string }): boolean {
  const ahora = c.reloj();
  return c.sql.transaccion(() => {
    const f = filaDelHash(c.sql, hash);
    if (!f || f.estado !== "creando") return false;
    c.sql.exec("DELETE FROM cuentas_llave WHERE hash_interno = ? AND estado = 'creando'", hash);
    c.cupos.devolver(hash, ahora);
    c.sql.exec("UPDATE frenos_ip SET creaciones = MAX(0, creaciones - 1) WHERE grupo = ? AND dia = ?", grupo, dia);
    c.sql.exec("DELETE FROM desafios WHERE desafio = ? AND proposito = 'crear'", desafio);
    c.sql.exec("DELETE FROM desafios WHERE desafio = ? AND proposito = ?", marcaDeCreacion(desafio, par), MARCA_CREAR);
    return true;
  });
}

/**
 * La espera de una creación mandada que todavía no entró, con el cerrojo retenido: se pregunta cada dos segundos hasta que entra
 * (y se termina la fila) o hasta que pasa su vencimiento más `MARGEN_CERROJO_S`. Con un tope de vueltas, por si el reloj no
 * avanza. Nunca lanza: lo que no termine acá lo termina la alarma.
 */
async function esperarCreacion(t: DependenciasDeTerminar, d: DependenciasDeCrear, hash: string, venceS: number): Promise<void> {
  const esperar = d.esperar ?? dormir;
  const vueltas = Math.ceil(((VENTANA_CREAR_S + MARGEN_CERROJO_S) * 1000) / (2 * CONFIRMAR_CADA_MS)) + 1;
  try {
    for (let i = 0; i < vueltas; i++) {
      await esperar(2 * CONFIRMAR_CADA_MS);
      if (Math.floor(t.reloj() / 1000) > venceS + MARGEN_CERROJO_S) return;
      let q: ConsultaLlave;
      try {
        q = await t.red.consultar(hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      const quedo = terminarCon(t.sql, t.cupos, hash, q, t.reloj(), t.passphrase);
      if (!quedo || quedo.estado !== "creando") return;
    }
  } catch (e) {
    t.registrar?.("error-interno", { donde: "crear-espera", error: e instanceof Error ? e.name : "desconocido" });
  }
}
