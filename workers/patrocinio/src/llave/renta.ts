/**
 * La renta de las cuentas de sellar (paquete G: decisión 19 del diseño, cambio 19 del cierre del 8-dic y la segunda opinión,
 * archivada no es alterada). Corre dentro de la alarma del objeto, una tanda por vuelta (`vueltaDeRenta`):
 *
 *  - Quién: las cuentas `activa` que sellaron en los últimos 90 días (`cuentas_llave.ultimo_sello`, que escribe el sello al
 *    reservar) o cuya persona tiene sorteos oficiales sin usar del camino de la llave (`derechos` con `pagador = 'portero'`, sin
 *    vencer). Lo que se compró y no vence la mantiene hasta un año después de la compra o de su último sello, lo que sea más nuevo
 *    (`NO_VENCE_MANTIENE_MS`): sin ese corte se pagaría para siempre. Las demás se dejan archivar y se restauran al volver (el sello restaura lo propio dentro de su tope, paquete D).
 *    Una cuenta `perdida`, `alterada`, `creando` o `rechazada` no se extiende nunca.
 *  - Cuándo: cada cuenta se mira una vez por día (`renta_llave.mirada`), de a `MAX_CUENTAS_POR_TANDA`, primero las que hace más
 *    que no se miran. Si queda lugar en la tanda, entran también las que se mirarían en las próximas seis horas: así las tandas
 *    se juntan y el objeto no despierta a cada rato. El adelanto es solo para las cuentas sanas: una que espera después de fallar,
 *    sin respuesta, sin bolsa o con error vuelve recién a su hora. Con un evento en curso (sellos, sorteos o creaciones de cuenta
 *    recientes o en el aire, `eventoEnCurso`) la renta no hace nada: el evento manda, y ella espera a la vuelta siguiente.
 *  - Qué: las claves de la cuenta que guardó su creación (`cuentas_llave.claves`: la instancia y sus datos persistentes, todas de
 *    la cuenta). Se lee la vida de cada una. Las vivas con menos de `umbral` ledgers se extienden hasta `extenderA`, los umbrales
 *    de la red (`UMBRALES_DE_RENTA`), en lotes que entran con margen en los límites de una transacción de esa red
 *    (`LIMITES_DE_LA_RED`, `MAX_CLAVES_POR_LOTE`). Las archivadas se restauran, una cuenta por transacción y dentro de su tope
 *    propio (`TOPE_RESTAURAR_CUENTA`, el mismo de la restauración propia del sello), todas las que entren en la vuelta.
 *  - Antes de pagar por una cuenta, el control en vivo del sello (`control-vivo.ts`). Alterada solo con una prueba de contenido
 *    distinto: se marca `alterada`, no se paga nada y se anota para la vigilancia. Archivada con el contenido bien (las lecturas
 *    simuladas corren sobre lo archivado): se restaura. Una lectura que no contestó no decide nada: se vuelve a mirar en una hora.
 *    Un control que salió bien vale un rato (`CONTROL_VALE_MS`, o `CONTROL_VALE_ARCHIVADA_MS` con la instancia archivada, que
 *    congela la cuenta): lo que quedó para la vuelta siguiente no se vuelve a controlar.
 *  - Cómo: una sola operación por transacción, extender (`ExtendFootprintTTL`) o restaurar (`RestoreFootprint`), las dos de umbral
 *    bajo, desde la cuenta propia de la renta (`CUENTA_RENTA`) y bajo su propio cerrojo. Nunca desde el desplegador: estas
 *    operaciones no piden la firma de nadie, así que cualquier cuenta puede mandarlas, y con una cuenta aparte la renta no comparte
 *    secuencia ni el lugar de la transacción pendiente con las creaciones. Una creación de cuenta nunca espera por ella. Se simula
 *    sin modo de autorización (el RPC no lo acepta en estas operaciones), se revisa entera (`revisarRenta`), se firma con la llave
 *    de la cuenta de la renta y se envuelve en el aumento de comisión de la patrocinadora: la cuenta de la renta no paga nada.
 *  - Lo que falla: un lote de varias cuentas que falla por su tamaño o sus cuentas sin que se sepa por cuál (la simulación, los
 *    recursos, el tope de una cuenta, la lista blanca, el sobre, un rechazo de la red por lo que lleva, algo que lanza) se parte en
 *    dos para la vuelta siguiente, sin falla para ninguna. Uno que entró y falló (se pagó) también se parte, y además cada cuenta
 *    suma su falla: así una falla de la red entera no paga una transacción por cada mitad. Lo que no es de nadie (la red pide
 *    reintentar, rechaza por la comisión, la hora, la firma o la cuenta de origen, o lo mandado nunca apareció) vuelve en una hora
 *    tal cual, sin falla ni partir. Sin lugar en la bolsa, el lote se parte solo por una hora (`BOLSA_PARTE_MS`): uno más chico
 *    puede entrar ya, pero la bolsa no dice nada del tamaño. Un lote que entra bien vuelve al tamaño de siempre. Una cuenta sola que
 *    falla espera cada vez más (`ESPERAS_TRAS_FALLA_MS`) y no suma más de `TOPE_FALLAS_POR_DIA` fallas por día: no puede vaciar la
 *    bolsa. Nada de una sola cuenta corta la vuelta de las demás.
 *  - Lo que no se puede pagar: sin la cuenta de la renta en la red (se mira antes de leer las cuentas) las cuentas quedan
 *    `sin-cuenta`, y sin lugar en la bolsa, `bolsa`. Las dos se vuelven a mirar en una hora, sin falla, y el estado las cuenta aparte.
 *  - Una clave de la cuenta que el RPC no da y que una restauración probó que no hay nada que restaurar (no existe, o ya volvió) se
 *    recuerda (`renta_llave.ausentes`) y no se vuelve a pedir: así nunca frena la extensión de las claves vivas de su cuenta.
 *  - Con qué plata: la bolsa de renta (`llave_bolsa_renta`: 2 XLM por 24 horas, con techo de 4 en el código), por
 *    `Cupos.reservarGasto` con el método `extender`, en un solo tramo sin esperas que antes vuelve a mirar que cada cuenta siga
 *    `activa` y que la llave no esté en pausa. La fila de `uso` lleva como cuenta la de la renta (una extensión sirve a varias
 *    cuentas: cuáles, en `renta_llave.hash`) y sin titular. Lo gastado sale en el bloque `passkey` de `/estado` (`resumenDeRenta`).
 *  - Cuánto tiempo: toda la renta de una alarma tiene su presupuesto (`PRESUPUESTO_RENTA_MS`, más el tope de un envío ya empezado)
 *    y cada llamada a la red su tope (`TOPE_LLAMADA_MS`). Vuelve a mirar si empezó un evento antes de leer las cuentas, antes de cada
 *    control en vivo y antes de cada envío. Lo que no entra queda para la vuelta siguiente. Lo mandado que no se confirmó lo termina
 *    una vuelta
 *    siguiente (`terminarRentas`), preguntando cada vez más espaciado y con un plazo (`PLAZO_SIN_RESOLVER_MS`).
 *  - Con la llave apagada o en pausa no se manda nada nuevo, pero lo que ya está en el aire se termina.
 *
 * Nada de lo que se anota lleva una cuenta, una persona ni un hash: solo motivos y cifras.
 */
import { Account, Address, Operation, SorobanDataBuilder, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { deBase64url } from "../../../../src/llave/contrato-portero";
import { DIA_MS, NO_VENCE_MS, type NombreRed } from "../config";
import { type Cupos, type Sql, personasDeLasCuentasDeAntes } from "../cupos";
import { ErrorDeRed } from "../red";
import { controlEnVivo, type ResultadoDelControl } from "./control-vivo";
import { claveDeInstancia, hashesDelSobre } from "./crear";
import type { Cerrojo } from "./desplegador";
import { MAX_DATOS_DE_CREACION } from "./lista-blanca-crear";
import { TOPE_RESTAURAR_PROPIA, recursosDelSello } from "./lista-blanca-sello";
import type { ConsultaLlave, EnvioLlave, LecturaDeEntradas, RedLlave, SimulacionLlave } from "./red-llave";
import { MAX_CLAVES } from "./red-llave";
import { redDelPortero } from "./redes";
import { llaveEnPausa, topeDeBolsa } from "./topes-llave";

const MINUTO_MS = 60_000;
const HORA_MS = 3_600_000;
/** Un ledger cada cinco segundos, como el resto del portero, el contrato y `scripts/check-renta.mjs`. */
export const LEDGERS_POR_DIA = 17_280;

/**
 * Los umbrales de la renta, en ledgers, por red. `umbral`: una clave viva con menos vida que esto se extiende. `extenderA`: hasta
 * dónde, contado desde el ledger en que entra la transacción (el `extendTo` de la operación). En las dos redes `extenderA` es el
 * doble de `umbral`, así cada extensión suma por lo menos `umbral` de vida:
 *  - Red principal: 30 días (lo que pide el diseño) y 60. Una cuenta nace con 120 días (la vida mínima de la red), así que la
 *    primera extensión llega a los 90. Extender a 60 y no a 120 cuesta lo mismo por día y deja de pagar antes por una cuenta que
 *    dejó de usarse.
 *  - Red de prueba: la vida mínima es de 7 días (120.960 ledgers, leído de la red el 10-dic). El umbral es esa vida: toda cuenta
 *    que la renta mira se extiende en su primera vuelta, así cada corrida de prueba pasa por la extensión, y después cada 7 días.
 */
export interface UmbralesDeRenta {
  umbral: number;
  extenderA: number;
}
export const UMBRALES_DE_RENTA: Readonly<Record<NombreRed, Readonly<UmbralesDeRenta>>> = Object.freeze({
  mainnet: Object.freeze({ umbral: 30 * LEDGERS_POR_DIA, extenderA: 60 * LEDGERS_POR_DIA }),
  testnet: Object.freeze({ umbral: 7 * LEDGERS_POR_DIA, extenderA: 14 * LEDGERS_POR_DIA }),
});

/**
 * Los límites de una transacción de Soroban en una red: entradas de la huella (lectura y escritura juntas), entradas y bytes que se
 * leen del disco, entradas y bytes que se escriben, bytes del sobre e instrucciones.
 */
export interface LimitesDeLaRed {
  huella: number;
  lecturasDeDisco: number;
  bytesDeDisco: number;
  escrituras: number;
  bytesEscritos: number;
  bytesDelSobre: number;
  instrucciones: number;
}

/**
 * Los límites de cada red, leídos de la red con `getLedgerEntries` de las `ConfigSetting` (`ContractLedgerCostExtV0`,
 * `ContractLedgerCostV0`, `ContractBandwidthV0` y `ContractComputeV0`) el 10-dic-2026 y otra vez el 13-dic, sin cambios: hoy son
 * iguales en las dos, pero cada red tiene los suyos (la de prueba suele cambiar antes). Una extensión de entradas vivas no lee del
 * disco ni escribe (medido en la red de prueba: su límite es la huella, y el RPC rechaza la simulación de más de 400 entradas). Una
 * restauración lee del disco y escribe cada entrada archivada.
 */
export const LIMITES_DE_LA_RED: Readonly<Record<NombreRed, Readonly<LimitesDeLaRed>>> = Object.freeze({
  mainnet: Object.freeze({ huella: 400, lecturasDeDisco: 200, bytesDeDisco: 200_000, escrituras: 200, bytesEscritos: 132_096, bytesDelSobre: 132_096, instrucciones: 400_000_000 }),
  testnet: Object.freeze({ huella: 400, lecturasDeDisco: 200, bytesDeDisco: 200_000, escrituras: 200, bytesEscritos: 132_096, bytesDelSobre: 132_096, instrucciones: 400_000_000 }),
});
/** Qué parte de cada límite de la red puede usar una renta: la mitad. Lo que pasa de eso no se manda y el lote se parte. */
export const MARGEN_DE_LIMITES = 0.5;
/**
 * Lo más que va en una extensión, por red: el margen del menor de los límites de entradas de esa red (las lecturas del disco, por
 * si la red algún día las cuenta en una extensión). Hoy, 100 claves en las dos, 25 cuentas: una tanda de 40 sale en dos lotes.
 */
export const MAX_CLAVES_POR_LOTE: Readonly<Record<NombreRed, number>> = Object.freeze({
  mainnet: Math.floor(Math.min(LIMITES_DE_LA_RED.mainnet.huella, LIMITES_DE_LA_RED.mainnet.lecturasDeDisco) * MARGEN_DE_LIMITES),
  testnet: Math.floor(Math.min(LIMITES_DE_LA_RED.testnet.huella, LIMITES_DE_LA_RED.testnet.lecturasDeDisco) * MARGEN_DE_LIMITES),
});

/** Una cuenta que selló dentro de esto se mantiene viva. */
export const SELLO_RECIENTE_MS = 90 * DIA_MS;
/** Hasta cuándo mantiene una cuenta lo que se compró y no vence: un año desde la compra o desde su último sello. Después la despierta el sello que vuelva. */
export const NO_VENCE_MANTIENE_MS = 365 * DIA_MS;
/** Cuántas cuentas se miran como mucho en una vuelta (cambio 19 del cierre). Con hasta cuatro claves cada una, una sola lectura. */
export const MAX_CUENTAS_POR_TANDA = 40;
/** Las claves de una cuenta: su instancia y a lo sumo los datos que escribe su creación. */
export const MAX_CLAVES_POR_CUENTA = 1 + MAX_DATOS_DE_CREACION;
/** Cada cuánto se mira una cuenta. */
export const MIRAR_CADA_MS = DIA_MS;
/** Lo que se adelanta una mirada si hay lugar en la tanda: así las tandas se juntan. */
export const ADELANTO_MS = 6 * HORA_MS;
/** Cuándo se vuelve a mirar una cuenta cuyo control no contestó, o que no entró en la bolsa: en una hora. */
export const REINTENTAR_MS = HORA_MS;
/** Lo más que se acepta del mínimo de recursos por cada cuenta de una extensión, en stroops (el orden de los otros topes). */
export const TOPE_EXTENDER_CUENTA = 2_000_000;
/** Lo más que se acepta del mínimo de recursos al restaurar lo archivado de una cuenta: el tope propio del sello (decisión 13). */
export const TOPE_RESTAURAR_CUENTA = TOPE_RESTAURAR_PROPIA;
/** La oferta de inclusión de la interna: la base de la red. La del sobre es la del portero. */
export const INCLUSION_INTERNA = 100;
/** Cuánto vale la interna de una renta, en segundos. */
export const VENTANA_RENTA_S = 60;
/** Pasado su vencimiento más esto, una renta mandada ya no puede entrar: su cerrojo queda libre y la que nadie tiene vuelve. */
export const MARGEN_RENTA_S = 60;
/** Cuántos controles en vivo a la vez. */
export const CONTROLES_A_LA_VEZ = 4;
/** Cuánto se espera a que entre una renta mandada, dentro de la vuelta, antes de dejarla para la vuelta siguiente. */
export const CONFIRMAR_CADA_MS = 1_000;
export const CONFIRMAR_EN_LA_VUELTA = 12;
/**
 * Lo más que dura la renta en una alarma, todo junto: terminar lo que quedó en el aire, leer, controlar, mandar y confirmar. Lo que
 * no entra queda para la vuelta siguiente. Así la renta nunca demora más que esto a la alarma de los sellos.
 */
export const PRESUPUESTO_RENTA_MS = 25_000;
/** El tope de cada llamada a la red de la renta, con todos sus RPC juntos. */
export const TOPE_LLAMADA_MS = 10_000;
/** Lo que tiene que quedar del presupuesto para empezar a mandar otra renta (leer la secuencia, simular y mandar). */
export const MINIMO_PARA_MANDAR_MS = 8_000;
/** Cuándo vuelve la alarma si queda trabajo de renta (la tanda no alcanzó, o algo está en el aire). */
export const VOLVER_PRONTO_MS = 20_000;
/** Lo que vale la mitad de un lote partido: después de esto la cuenta vuelve a los lotes de siempre. */
export const LOTE_VALE_MS = 7 * DIA_MS;
/** Cuánto vale el lote partido porque la bolsa no tenía lugar: una hora. La bolsa no dice nada del tamaño, solo que ahora no entra. */
export const BOLSA_PARTE_MS = HORA_MS;
/** Cuánto espera una cuenta después de su primera, segunda y tercera falla seguida (y de ahí en más, un día). */
export const ESPERAS_TRAS_FALLA_MS: readonly number[] = Object.freeze([HORA_MS, 6 * HORA_MS, DIA_MS]);
/** Cuántas fallas suma una cuenta en un día: llegado el tope, no se vuelve a probar hasta un día después de la primera. */
export const TOPE_FALLAS_POR_DIA = 2;
/** Cuánto vale un control en vivo que salió bien: lo que quedó para la vuelta siguiente no se vuelve a controlar. */
export const CONTROL_VALE_MS = 10 * MINUTO_MS;
/** Lo mismo con la instancia archivada: la cuenta no puede correr ni cambiar mientras su instancia no vuelva. */
export const CONTROL_VALE_ARCHIVADA_MS = 6 * HORA_MS;
/**
 * Pasado su vencimiento más el margen, y más esto, una renta mandada que ningún RPC pudo decidir vuelve igual: ya no puede entrar,
 * y lo reservado ya salió de la ventana de 24 horas de la bolsa.
 */
export const PLAZO_SIN_RESOLVER_MS = DIA_MS;
/** Un sello o un sorteo de hace menos que esto es un evento en curso: la renta espera. */
export const EVENTO_RECIENTE_MS = 15 * MINUTO_MS;
/** Uno en el aire cuenta como evento hasta esta edad: uno trabado de antes no frena la renta para siempre. */
export const EVENTO_EN_EL_AIRE_MS = 2 * HORA_MS;
/** Cuándo vuelve a probar la renta que esperó a un evento. */
export const ESPERA_POR_EVENTO_MS = 5 * MINUTO_MS;
/** Las notas de una cuenta sana: solo estas toman el adelanto de la tanda. Las demás vuelven recién a su hora. */
const SANAS = "('viva','extendida','restaurada')";
/** Las notas de una mirada que salió bien (la cuenta quedó al día, o no hay nada que restaurarle): las que cuenta `miradas24h`. */
const MIRADAS_BIEN = "('viva','extendida','restaurada','ausente')";
/**
 * Los rechazos de la red que pueden ser por lo que lleva la renta (su huella, sus recursos o su forma): solo esos parten un lote o le
 * suman la falla a una cuenta sola. Los demás (la comisión, la hora, la firma, la cuenta de origen) no son de ninguna cuenta.
 */
const RECHAZO_POR_LO_QUE_LLEVA = /txSorobanInvalid|Malformed|ResourceLimit|RESOURCE_LIMIT/;

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const nombreDelError = (e: unknown): string => (e instanceof Error ? e.name : "desconocido");

// ---------- la tabla ----------

/**
 * Lo que la renta recuerda de cada cuenta que miró. `mirada`: cuándo (la próxima, un día después). `nota`: en qué quedó (`viva`,
 * `pendiente`, `extendiendo`, `extendida`, `restaurando`, `restaurada`, `archivada`, `partida`, `tope`, `bolsa`, `sin-cuenta`,
 * `ausente`, `reintento`, `sin-respuesta`, `alterada`, `error` o `fallo`). `hasta`: la menor vida de sus claves en esa mirada
 * (ledger), null si alguna estaba archivada. `hash`: la interna de la última renta que la incluyó, y `hecho`, cuándo entró bien.
 * `extendida` y `restaurada`: cuándo entró bien su última extensión y su última restauración. `controlada`: cuándo salió bien su
 * último control en vivo. `consultada`: cuándo se preguntó por última vez por su renta en el aire. `fallas`, `fallas_desde` y
 * `fallas_dia`: sus fallas seguidas, desde cuándo cuenta el día y cuántas lleva en él. `lote` y `lote_hasta`: lo más grande que
 * puede ser su lote, y hasta cuándo, después de un lote partido. `ausentes`: las claves suyas que el RPC no da y que una
 * restauración probó que no hay nada que restaurar, en JSON: no se vuelven a pedir mientras el RPC no las dé. Se puede recalcular
 * entera desde la red: no va al exporte.
 */
export const TABLA_DE_RENTA: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  [
    "renta_llave",
    "CREATE TABLE IF NOT EXISTS renta_llave (cuenta TEXT PRIMARY KEY, mirada INTEGER NOT NULL, nota TEXT NOT NULL, hasta INTEGER, hash TEXT, hecho INTEGER, actualizada INTEGER NOT NULL, controlada INTEGER, consultada INTEGER, fallas INTEGER NOT NULL DEFAULT 0, fallas_desde INTEGER, fallas_dia INTEGER NOT NULL DEFAULT 0, lote INTEGER, lote_hasta INTEGER, ausentes TEXT, extendida INTEGER, restaurada INTEGER)",
  ],
  ["renta_llave_hash", "CREATE INDEX IF NOT EXISTS renta_llave_hash ON renta_llave (hash)"],
];

/** Las columnas que sumaron las versiones siguientes: una tabla de antes las recibe al arrancar. */
const COLUMNAS_NUEVAS: ReadonlyArray<readonly [string, string]> = [
  ["controlada", "INTEGER"],
  ["consultada", "INTEGER"],
  ["fallas", "INTEGER NOT NULL DEFAULT 0"],
  ["fallas_desde", "INTEGER"],
  ["fallas_dia", "INTEGER NOT NULL DEFAULT 0"],
  ["lote", "INTEGER"],
  ["lote_hasta", "INTEGER"],
  ["ausentes", "TEXT"],
  ["extendida", "INTEGER"],
  ["restaurada", "INTEGER"],
];

/**
 * Crea la tabla de la renta, aparte de las de la llave y con su propio try/catch: si falla, solo la renta queda apagada (las rutas
 * y la alarma de los sellos siguen). A una tabla de antes le suma las columnas que le falten. Devuelve si quedó lista. Nunca lanza.
 */
export function crearTablaDeRenta(sql: Sql, registrar?: (evento: string, datos: Record<string, string | number>) => void): boolean {
  for (const [nombre, consulta] of TABLA_DE_RENTA) {
    try {
      sql.exec(consulta);
    } catch (e) {
      registrar?.("error-interno", { donde: "renta-tabla", tabla: nombre, error: nombreDelError(e) });
      return false;
    }
  }
  try {
    const hay = new Set(
      sql
        .exec("PRAGMA table_info(renta_llave)")
        .toArray()
        .map((f) => String(f.name)),
    );
    for (const [columna, tipo] of COLUMNAS_NUEVAS) if (!hay.has(columna)) sql.exec(`ALTER TABLE renta_llave ADD COLUMN ${columna} ${tipo}`);
  } catch (e) {
    registrar?.("error-interno", { donde: "renta-tabla", tabla: "renta_llave-columnas", error: nombreDelError(e) });
    return false;
  }
  return true;
}

// ---------- quién ----------

/**
 * Si están las tablas que lee la bolsa de una persona además de las suyas (`uniones`, opcional, y `altas`). Sin ellas, la renta mira
 * solo lo de la llave, como antes de las uniones. Nunca lanza.
 */
function hayCuentasDeAntes(sql: Sql): boolean {
  try {
    return ["uniones", "altas"].every((t) => sql.exec(`PRAGMA table_info(${t})`).toArray().length > 0);
  } catch {
    return false;
  }
}

/**
 * La cuenta que la renta mantiene: `activa`, y que selló en los últimos 90 días o cuya persona tiene sorteos oficiales sin usar y
 * sin vencer en su bolsa (#570): los suyos del portero y los del proveedor de sus cuentas de antes unidas, las mismas filas que
 * cuenta al sellar (`deLasCuentasDeAntes` de `cupos.ts`, leída al revés con `personasDeLasCuentasDeAntes`). Lo que no vence la mantiene
 * un año desde que se compró o desde el último sello de la cuenta. Sus enlaces, en orden, los da `enlacesDeElegible`.
 *
 * Las personas con bolsa viva salen de una subconsulta que no depende de la cuenta: se calcula una vez por consulta, partiendo de
 * los derechos vivos, y no recorre `derechos` por cada cuenta (todo esto corre dentro del objeto del portero, que mientras tanto no
 * atiende a nadie más).
 */
function elegible(sql: Sql): string {
  const deAntes = hayCuentasDeAntes(sql) ? personasDeLasCuentasDeAntes("prov").map((x) => ` UNION ${x}`).join("") : "";
  const conBolsa = (cuales: string): string =>
    `WITH vivos AS (SELECT usuario, cuenta, pagador FROM derechos WHERE usados < sorteos AND ${cuales}), ` +
    "prov AS (SELECT usuario, cuenta FROM vivos WHERE COALESCE(pagador, 'proveedor') = 'proveedor') " +
    `SELECT usuario FROM vivos WHERE pagador = 'portero'${deAntes}`;
  const porLoSuyo = conBolsa(`vence > ? AND (vence < ${NO_VENCE_MS} OR creado > ?)`);
  const porLoQueNoVence = conBolsa(`vence >= ${NO_VENCE_MS}`);
  return `c.estado = 'activa' AND (c.ultimo_sello > ? OR c.persona IN (${porLoSuyo}) OR (c.ultimo_sello > ? AND c.persona IN (${porLoQueNoVence})))`;
}
/** Los enlaces de `elegible`, en su orden. */
const enlacesDeElegible = (ahora: number): number[] => [ahora - SELLO_RECIENTE_MS, ahora, ahora - NO_VENCE_MANTIENE_MS, ahora - NO_VENCE_MANTIENE_MS];
const EN_EL_AIRE = "('extendiendo','restaurando')";

export interface CuentaDeRenta {
  cuenta: string;
  persona: string;
  credencial: string;
  pub: string;
  claves: string | null;
  sobre: string | null;
  mirada: number | null;
  /** Cuándo salió bien su último control en vivo, o null. */
  controlada: number | null;
  /** Lo más grande que puede ser su lote ahora (después de un lote partido), o null. */
  lote: number | null;
  /** Las claves que una restauración probó que no hay nada que restaurar (ver la tabla). */
  ausentes: string[];
}

const numeroONulo = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x));

/** Las claves de una lista en JSON, o ninguna si no se entiende. */
const listaDeClaves = (x: unknown): string[] => {
  if (typeof x !== "string") return [];
  try {
    const v: unknown = JSON.parse(x);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
};

/**
 * La tanda de esta vuelta: hasta `MAX_CUENTAS_POR_TANDA` cuentas que mantener, las que tocan primero, sin las que están en el aire.
 * Una cuenta sana (sin fallas y con la nota de una mirada que salió bien) entra también si toca dentro de `ADELANTO_MS`. Una que
 * espera por una falla, por una lectura sin respuesta, por la bolsa o por un error, recién a su hora: el adelanto no le acorta la
 * espera ni le salta el tope de fallas del día.
 */
export function tandaDeRenta(sql: Sql, ahora: number, max = MAX_CUENTAS_POR_TANDA): CuentaDeRenta[] {
  const filas = sql
    .exec(
      `SELECT c.cuenta AS cuenta, c.persona AS persona, c.credencial AS credencial, c.pub AS pub, c.claves AS claves, c.sobre AS sobre, r.mirada AS mirada, r.controlada AS controlada, CASE WHEN r.lote_hasta > ? THEN r.lote ELSE NULL END AS lote, r.ausentes AS ausentes FROM cuentas_llave c LEFT JOIN renta_llave r ON r.cuenta = c.cuenta WHERE ${elegible(sql)} AND (r.cuenta IS NULL OR (r.nota NOT IN ${EN_EL_AIRE} AND (r.mirada <= ? OR (r.fallas = 0 AND r.nota IN ${SANAS} AND r.mirada <= ?)))) ORDER BY COALESCE(r.mirada, 0), c.creada, c.cuenta LIMIT ?`,
      ahora,
      ...enlacesDeElegible(ahora),
      ahora - MIRAR_CADA_MS,
      ahora - MIRAR_CADA_MS + ADELANTO_MS,
      max,
    )
    .toArray();
  return filas.map((f) => ({
    cuenta: String(f.cuenta),
    persona: String(f.persona),
    credencial: String(f.credencial),
    pub: String(f.pub),
    claves: typeof f.claves === "string" ? f.claves : null,
    sobre: typeof f.sobre === "string" ? f.sobre : null,
    mirada: numeroONulo(f.mirada),
    controlada: numeroONulo(f.controlada),
    lote: numeroONulo(f.lote),
    ausentes: listaDeClaves(f.ausentes),
  }));
}

/** Si alguna cuenta que mantener ya tiene que mirarse: la tanda corre solo así (con las que se adelantan, si hay lugar). */
function hayQueMirar(sql: Sql, ahora: number): boolean {
  return (
    sql
      .exec(
        `SELECT 1 AS n FROM cuentas_llave c LEFT JOIN renta_llave r ON r.cuenta = c.cuenta WHERE ${elegible(sql)} AND (r.cuenta IS NULL OR (r.nota NOT IN ${EN_EL_AIRE} AND r.mirada <= ?)) LIMIT 1`,
        ...enlacesDeElegible(ahora),
        ahora - MIRAR_CADA_MS,
      )
      .toArray().length > 0
  );
}

/**
 * Cada cuánto se pregunta por una renta mandada que todavía no aparece, según cuánto hace que se mandó: cada 20 segundos mientras
 * todavía puede entrar, y después cada minuto, cada cinco y cada media hora. Así una que no se puede decidir no hace girar la
 * alarma.
 */
export function esperaEnElAire(edadMs: number): number {
  if (edadMs < (VENTANA_RENTA_S + MARGEN_RENTA_S) * 1000 + 30_000) return VOLVER_PRONTO_MS;
  if (edadMs < 15 * MINUTO_MS) return MINUTO_MS;
  if (edadMs < 2 * HORA_MS) return 5 * MINUTO_MS;
  return 30 * MINUTO_MS;
}

/** Las rentas en el aire: su hash, cuándo se mandaron y cuándo se preguntó por última vez. */
function rentasEnElAire(sql: Sql, max = 20): Array<{ hash: string; enviada: number; consultada: number | null }> {
  return sql
    .exec(`SELECT hash, MIN(actualizada) AS enviada, MAX(consultada) AS consultada FROM renta_llave WHERE nota IN ${EN_EL_AIRE} AND hash IS NOT NULL GROUP BY hash ORDER BY enviada LIMIT ?`, max)
    .toArray()
    .map((f) => ({ hash: String(f.hash), enviada: Number(f.enviada), consultada: numeroONulo(f.consultada) }));
}

/** Cuándo toca volver a preguntar por lo que está en el aire (ms), o null si no hay nada. Lanza si la base falla. */
export function proximaEnElAire(sql: Sql, ahora: number): number | null {
  const filas = rentasEnElAire(sql, 1_000);
  if (filas.length === 0) return null;
  const cuando = Math.min(...filas.map((f) => (f.consultada ?? f.enviada) + esperaEnElAire(ahora - f.enviada)));
  return Math.max(ahora, cuando);
}

/**
 * Cuándo tiene trabajo la renta (ms), sin red: lo que está en el aire, a su ritmo (`esperaEnElAire`), y la primera cuenta que
 * mantener que toca (enseguida si ya toca). null si no hay ninguna cuenta que mantener ni nada en el aire. Nunca lanza: si la base
 * falla, en una hora.
 */
export function proximaRenta(sql: Sql, ahora: number): number | null {
  try {
    const aire = proximaEnElAire(sql, ahora);
    const f = sql
      .exec(
        `SELECT COUNT(*) AS n, MIN(COALESCE(r.mirada, 0)) AS m FROM cuentas_llave c LEFT JOIN renta_llave r ON r.cuenta = c.cuenta WHERE ${elegible(sql)} AND (r.cuenta IS NULL OR r.nota NOT IN ${EN_EL_AIRE})`,
        ...enlacesDeElegible(ahora),
      )
      .toArray()[0];
    const cuentas = !f || Number(f.n) === 0 ? null : Math.max(ahora, Number(f.m) + MIRAR_CADA_MS);
    if (aire === null) return cuentas;
    return cuentas === null ? aire : Math.min(aire, cuentas);
  } catch {
    return ahora + HORA_MS;
  }
}

/**
 * Si una renta mandada (una fila `extender` de `uso` reservada o enviada) todavía puede entrar: el cerrojo de la renta sigue
 * tomado, también después de un reinicio del objeto. Si la lectura falla, lanza: el cerrojo cuenta eso como ocupado.
 */
export function rentaEnElAire(sql: Sql, ahora: number): boolean {
  const filas = sql.exec("SELECT vence FROM uso WHERE metodo = 'extender' AND estado IN ('reservado','enviado')").toArray();
  return filas.some((f) => Math.floor(ahora / 1000) <= Number(f.vence) + MARGEN_RENTA_S);
}

/**
 * Si hay un evento en curso: un sello, un sorteo o una creación de cuenta de la llave (de las cuentas G o de la llave) de hace menos
 * de `EVENTO_RECIENTE_MS`, o uno en el aire de menos de `EVENTO_EN_EL_AIRE_MS`. Entonces la renta espera: el evento manda, y la
 * alarma queda libre para lo del evento. Si `uso` no se puede leer, se toma como evento (la renta espera). Sin las tablas de la
 * llave no hay sellos ni creaciones con la llave.
 */
export function eventoEnCurso(sql: Sql, ahora: number): boolean {
  try {
    const uso = sql
      .exec(
        "SELECT 1 AS n FROM uso WHERE creado > ? AND metodo IN ('seal','draw','crear') AND (creado > ? OR estado IN ('reservado','enviado')) LIMIT 1",
        ahora - EVENTO_EN_EL_AIRE_MS,
        ahora - EVENTO_RECIENTE_MS,
      )
      .toArray();
    if (uso.length > 0) return true;
  } catch {
    return true;
  }
  try {
    if (
      sql
        .exec(
          "SELECT 1 AS n FROM sellos_llave WHERE creado > ? AND (creado > ? OR estado IN ('reservado','enviado','ajeno-por-ver')) LIMIT 1",
          ahora - EVENTO_EN_EL_AIRE_MS,
          ahora - EVENTO_RECIENTE_MS,
        )
        .toArray().length > 0
    )
      return true;
  } catch {
    /* sin la tabla de los sellos de la llave */
  }
  try {
    return sql.exec("SELECT 1 AS n FROM cuentas_llave WHERE estado = 'creando' AND creada > ? LIMIT 1", ahora - EVENTO_EN_EL_AIRE_MS).toArray().length > 0;
  } catch {
    return false;
  }
}

// ---------- las claves de una cuenta ----------

/** Si una `LedgerKey` es un dato persistente (o la instancia) de la cuenta. */
function esClaveDe(k: xdr.LedgerKey, cuenta: string): boolean {
  if (k.type !== "contractData") return false;
  const d = k.contractData;
  if (d.contract.type !== "scAddressTypeContract" || d.durability.name !== "persistent") return false;
  return Address.fromScAddress(d.contract).toString() === cuenta;
}

/** Las claves de datos de la cuenta que escribió su creación, del sobre que entró (el de fuera). [] si no se lee. */
function clavesDelSobre(sobre: string, cuenta: string): string[] {
  try {
    const env = xdr.TransactionEnvelope.fromXDR(sobre, "base64");
    const tx = env.type === "envelopeTypeTxFeeBump" ? env.value.tx.innerTx.value.tx : env.type === "envelopeTypeTx" ? env.value.tx : null;
    if (!tx || tx.ext.type !== "sorobanData") return [];
    return tx.ext.value.resources.footprint.readWrite.filter((k) => esClaveDe(k, cuenta)).map((k) => k.toXdr("base64"));
  } catch {
    return [];
  }
}

/**
 * Las claves que la renta mantiene de una cuenta, en base64: la instancia primero, y después los datos persistentes de la cuenta
 * que guardó la creación (`claves`, o si faltan, los de la huella de escritura del sobre), sin repetidas y a lo sumo
 * `MAX_CLAVES_POR_CUENTA`. Una clave que no es de la cuenta, o que no es persistente, no entra nunca: la renta paga solo por lo
 * propio de la cuenta.
 */
export function clavesDeLaCuenta(f: Pick<CuentaDeRenta, "cuenta" | "claves" | "sobre">): string[] {
  const instancia = claveDeInstancia(f.cuenta);
  let guardadas: string[] = [];
  if (f.claves) {
    try {
      const j: unknown = JSON.parse(f.claves);
      if (Array.isArray(j)) guardadas = j.filter((x): x is string => typeof x === "string");
    } catch {
      guardadas = [];
    }
  }
  const validas = guardadas.filter((b) => {
    try {
      return esClaveDe(xdr.LedgerKey.fromXdr(b, "base64"), f.cuenta);
    } catch {
      return false;
    }
  });
  const datos = validas.length > 0 ? validas : f.sobre ? clavesDelSobre(f.sobre, f.cuenta) : [];
  const salida = [instancia];
  for (const c of datos) if (!salida.includes(c) && salida.length < MAX_CLAVES_POR_CUENTA) salida.push(c);
  return salida;
}

// ---------- lo que dice la red de cada clave ----------

export type EstadoDeClave = "bien" | "extender" | "archivada" | "ausente";

/**
 * En qué está una clave leída en el ledger `ledger` (el último cerrado): la transacción que la toque entra, como pronto, en el
 * siguiente. Sin la lectura, `ausente` (archivada y fuera de lo que sirve el RPC, o inexistente: lo dice la simulación de la
 * restauración). Con la vida en 0, sin ella, o sin llegar al ledger siguiente, `archivada`. Viva y con menos de `umbral` ledgers
 * después del siguiente, `extender`. Si no, `bien`.
 */
export function estadoDeClave(vivaHasta: number | null | undefined, ledger: number, umbral: number, leida: boolean): EstadoDeClave {
  if (!leida) return "ausente";
  if (vivaHasta === null || vivaHasta === undefined || vivaHasta <= ledger) return "archivada";
  return vivaHasta - (ledger + 1) < umbral ? "extender" : "bien";
}

/**
 * Las claves de una cuenta por lo que hay que hacer con cada una, y la menor vida de las vivas (null con alguna archivada).
 * `archivadas`: las que el RPC da sin vida. `ausentes`: las que el RPC no da (archivadas fuera de lo que sirve, o inexistentes: lo
 * dice la simulación de la restauración).
 */
export interface Clasificada {
  extender: string[];
  archivadas: string[];
  ausentes: string[];
  hasta: number | null;
}

export function clasificar(claves: readonly string[], lectura: LecturaDeEntradas, umbral: number): Clasificada {
  const extender: string[] = [];
  const archivadas: string[] = [];
  const ausentes: string[] = [];
  let hasta: number | null = null;
  for (const c of claves) {
    const e = lectura.entradas.get(c);
    const que = estadoDeClave(e?.vivaHasta, lectura.ledger, umbral, !!e);
    if (que === "extender") extender.push(c);
    else if (que === "archivada") archivadas.push(c);
    else if (que === "ausente") ausentes.push(c);
    if (e?.vivaHasta && e.vivaHasta > lectura.ledger) hasta = hasta === null ? e.vivaHasta : Math.min(hasta, e.vivaHasta);
  }
  return { extender, archivadas, ausentes, hasta: archivadas.length === 0 ? hasta : null };
}

// ---------- los lotes ----------

/** Un lote de extensión: sus cuentas y las claves que se extienden. */
export interface LoteDeRenta {
  cuentas: string[];
  claves: string[];
}

/**
 * Las cuentas que se extienden, en lotes y en el orden de la tanda: cada lote con a lo sumo `maxClaves` claves y, si una cuenta
 * viene de un lote partido (`lote`), con a lo sumo esa cantidad de cuentas. Una cuenta nunca se reparte entre dos lotes.
 */
export function lotesDeExtension(cuentas: ReadonlyArray<{ cuenta: string; claves: readonly string[]; lote: number | null }>, maxClaves: number): LoteDeRenta[] {
  const lotes: LoteDeRenta[] = [];
  let actual: (LoteDeRenta & { tope: number }) | null = null;
  for (const c of cuentas) {
    const tope = c.lote !== null && Number.isSafeInteger(c.lote) && c.lote >= 1 ? c.lote : Number.POSITIVE_INFINITY;
    if (actual && (actual.claves.length + c.claves.length > maxClaves || actual.cuentas.length + 1 > Math.min(actual.tope, tope))) {
      lotes.push({ cuentas: actual.cuentas, claves: actual.claves });
      actual = null;
    }
    if (!actual) actual = { cuentas: [], claves: [], tope: Number.POSITIVE_INFINITY };
    actual.cuentas.push(c.cuenta);
    actual.claves.push(...c.claves);
    actual.tope = Math.min(actual.tope, tope);
  }
  if (actual) lotes.push({ cuentas: actual.cuentas, claves: actual.claves });
  return lotes;
}

/**
 * Qué límite de la red `limites` pasa una renta simulada más allá del margen (`MARGEN_DE_LIMITES`), o null si entra: las entradas
 * de su huella, las que lee del disco y escribe (una restauración lee y escribe cada entrada que restaura), los bytes que lee y
 * escribe, las instrucciones y los bytes de su sobre (null si todavía no se armó). Lanza si los datos no se pueden leer.
 */
export function limiteQuePasa(tipo: TipoDeRenta, datos: string, bytesDelSobre: number | null, limites: Readonly<LimitesDeLaRed>): string | null {
  const d = xdr.SorobanTransactionData.fromXdr(datos, "base64");
  const r = d.resources;
  const tope = (limite: number) => limite * MARGEN_DE_LIMITES;
  const entradas = r.footprint.readOnly.length + r.footprint.readWrite.length;
  if (entradas > tope(limites.huella)) return "huella";
  if (tipo === "restaurar" && r.footprint.readWrite.length > tope(Math.min(limites.lecturasDeDisco, limites.escrituras))) return "entradas";
  if (Number(r.diskReadBytes) > tope(limites.bytesDeDisco)) return "lectura";
  if (Number(r.writeBytes) > tope(limites.bytesEscritos)) return "escritura";
  if (Number(r.instructions) > tope(limites.instrucciones)) return "instrucciones";
  if (bytesDelSobre !== null && bytesDelSobre > tope(limites.bytesDelSobre)) return "sobre";
  return null;
}

/** Los bytes de un sobre en base64. */
const bytesDeBase64 = (b64: string): number => Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);

// ---------- la transacción ----------

export type TipoDeRenta = "extender" | "restaurar";

/** La interna de una renta: desde la cuenta de la renta (`origen`) con la secuencia `actual + 1`, una sola operación y su huella. */
export function armarRenta(o: { tipo: TipoDeRenta; origen: string; actual: bigint; claves: readonly string[]; extenderA: number; venceS: number; passphrase: string; datos: xdr.SorobanTransactionData | null }): Transaction {
  const claves = o.claves.map((c) => xdr.LedgerKey.fromXdr(c, "base64"));
  const datos = o.datos ?? (o.tipo === "extender" ? new SorobanDataBuilder().setReadOnly(claves) : new SorobanDataBuilder().setReadWrite(claves)).build();
  const op = o.tipo === "extender" ? Operation.extendFootprintTtl({ extendTo: o.extenderA }) : Operation.restoreFootprint({});
  return new TransactionBuilder(new Account(o.origen, o.actual.toString()), { fee: String(INCLUSION_INTERNA), networkPassphrase: o.passphrase })
    .addOperation(op)
    .setSorobanData(datos)
    .setTimebounds(0, o.venceS)
    .build();
}

/** Los datos de la simulación con los recursos que pone el portero. */
function conRecursos(datos: string, recursos: number): xdr.SorobanTransactionData {
  const d = xdr.SorobanTransactionData.fromXdr(datos, "base64");
  return new xdr.SorobanTransactionData({ ext: d.ext, resources: d.resources, resourceFee: BigInt(recursos) });
}

export type MotivoDeRenta = "origen" | "secuencia" | "tiempo" | "memo" | "operaciones" | "operacion" | "origen-de-la-operacion" | "extender-a" | "huella" | "recursos";

export interface RentaEsperada {
  tipo: TipoDeRenta;
  /** La cuenta de la renta: el origen de la transacción y de su operación. */
  origen: string;
  secuencia: string;
  venceS: number;
  extenderA: number;
  /** Las claves que se pueden tocar: las de las cuentas de esta renta, en base64. */
  permitidas: ReadonlySet<string>;
  /** Lo más que puede declarar de recursos, en stroops. */
  topeRecursos: number;
}

export type RentaRevisada = { ok: true; claves: string[]; recursos: number } | { ok: false; motivo: MotivoDeRenta };

/**
 * La interna ensamblada es exactamente una renta esperada, o el primer motivo por el que no. La arma el portero con campos ya
 * validados, pero la huella y los recursos los completa un RPC: esto exige que lo que se va a firmar y pagar sea solo extender (o
 * restaurar) claves de las cuentas de esta renta. La cuenta de la renta como origen de la transacción y de la operación, su secuencia más
 * uno, el vencimiento, sin memo, una sola operación del tipo pedido (extender con el `extendTo` de la red), la huella de ese tipo
 * (extender lee y no escribe, restaurar escribe y no lee), sin repetidas y toda dentro de las permitidas, sin restauraciones
 * automáticas, los recursos dentro del tope y la comisión de la interna igual a su oferta más esos recursos.
 */
export function revisarRenta(tx: Transaction, e: RentaEsperada): RentaRevisada {
  const no = (motivo: MotivoDeRenta): RentaRevisada => ({ ok: false, motivo });
  if (tx.source !== e.origen) return no("origen");
  if (tx.sequence !== e.secuencia) return no("secuencia");
  const tiempos = tx.timeBounds;
  if (!tiempos || tiempos.minTime !== "0" || tiempos.maxTime !== String(e.venceS)) return no("tiempo");
  if (tx.memo.type !== "none") return no("memo");
  const op = tx.operations[0];
  if (tx.operations.length !== 1 || !op) return no("operaciones");
  if (e.tipo === "extender" ? op.type !== "extendFootprintTtl" : op.type !== "restoreFootprint") return no("operacion");
  if (op.source !== undefined && op.source !== e.origen) return no("origen-de-la-operacion");
  if (op.type === "extendFootprintTtl" && op.extendTo !== e.extenderA) return no("extender-a");
  const sobre = tx.toEnvelope();
  if (sobre.type !== "envelopeTypeTx" || sobre.value.tx.ext.type !== "sorobanData") return no("recursos");
  const datos = sobre.value.tx.ext.value;
  if (datos.ext.type === "resourceExt" && datos.ext.value.archivedSorobanEntries.length > 0) return no("huella");
  const h = datos.resources.footprint;
  const tocadas = e.tipo === "extender" ? h.readOnly : h.readWrite;
  const otras = e.tipo === "extender" ? h.readWrite : h.readOnly;
  if (otras.length !== 0 || tocadas.length === 0) return no("huella");
  const claves = tocadas.map((k) => k.toXdr("base64"));
  if (new Set(claves).size !== claves.length || !claves.every((c) => e.permitidas.has(c))) return no("huella");
  const recursos = Number(datos.resourceFee);
  if (!Number.isSafeInteger(recursos) || recursos < 0 || recursos > e.topeRecursos) return no("recursos");
  if (tx.fee !== String(INCLUSION_INTERNA + recursos)) return no("recursos");
  return { ok: true, claves, recursos };
}

// ---------- la vuelta ----------

export interface DependenciasDeRenta {
  sql: Sql;
  cupos: Cupos;
  red: RedLlave;
  reloj: () => number;
  cfg: { red: NombreRed; passphrase: string; inclusionBump: number };
  /**
   * El cerrojo de la cuenta propia de la renta (`CUENTA_RENTA`): una sola transacción en el aire por cuenta de origen. Nunca el del
   * desplegador. Sin él no se manda nada nuevo: solo se termina lo que está en el aire.
   */
  origen: Cerrojo | null;
  /** La interna firmada, envuelta en el aumento de comisión de la patrocinadora y firmado: el `envolver()` de hoy. */
  envolver: ((xdrInterna: string) => Promise<string>) | null;
  /** Si se puede mandar algo nuevo: la llave prendida. La pausa se mira acá adentro (`llaveEnPausa`). */
  prendida: boolean;
  /** Si hay un evento en curso (`eventoEnCurso`): entonces la renta no hace nada en esta vuelta. Sin esto, nunca. */
  evento?: () => boolean;
  registrar?: (evento: string, datos: Record<string, string | number>) => void;
  /** Cómo se espera entre una pregunta y otra a la red. Las pruebas pasan la suya. */
  esperar?: (ms: number) => Promise<void>;
  /** Lo más que dura la renta de una alarma, todo junto (por defecto `PRESUPUESTO_RENTA_MS`). */
  presupuestoMs?: number;
  /** El tope de cada llamada a la red (por defecto `TOPE_LLAMADA_MS`). */
  topeLlamadaMs?: number;
}

/** Lo que hizo una vuelta, para la bitácora y las pruebas. */
export interface VueltaDeRenta {
  miradas: number;
  extendidas: number;
  restauradas: number;
  /** Cuándo vuelve a tener trabajo la renta (ms), o null. */
  proxima: number | null;
}

/** Un rechazo dentro del tramo que reserva: lanzarlo deshace todo lo escrito en el tramo. */
class Rechazo extends Error {
  constructor(readonly motivo: string) {
    super("rechazo");
    this.name = "Rechazo";
  }
}

/** Lo que se anota de una cuenta: su nota y su mirada siempre, y las demás columnas solo si vienen. */
interface Anotacion {
  nota: string;
  mirada: number;
  ahora: number;
  hasta?: number | null;
  hash?: string | null;
  controlada?: number | null;
  consultada?: number | null;
  fallas?: number;
  fallas_desde?: number | null;
  fallas_dia?: number;
}
const COLUMNAS_OPCIONALES = ["hasta", "hash", "controlada", "consultada", "fallas", "fallas_desde", "fallas_dia"] as const;

/**
 * Anota en `renta_llave` lo que quedó de una cuenta: su nota y su mirada (la próxima es un día después). Las demás columnas, solo si
 * vienen: si no, quedan las que tenía.
 */
function anotarCuenta(sql: Sql, cuenta: string, o: Anotacion): void {
  const extra = COLUMNAS_OPCIONALES.filter((k) => o[k] !== undefined);
  const nombres = ["cuenta", "mirada", "nota", "actualizada", ...extra];
  const valores = [cuenta, o.mirada, o.nota, o.ahora, ...extra.map((k) => o[k] ?? null)];
  const cambios = ["mirada = excluded.mirada", "nota = excluded.nota", "actualizada = excluded.actualizada", ...extra.map((k) => `${k} = excluded.${k}`)];
  sql.exec(`INSERT INTO renta_llave (${nombres.join(", ")}) VALUES (${nombres.map(() => "?").join(", ")}) ON CONFLICT(cuenta) DO UPDATE SET ${cambios.join(", ")}`, ...valores);
}

/**
 * Una falla más de cada cuenta: espera `ESPERAS_TRAS_FALLA_MS` según cuántas lleva seguidas, y si en el día ya suma
 * `TOPE_FALLAS_POR_DIA`, hasta un día después de la primera de ese día. Así una cuenta que falla siempre no puede vaciar la bolsa.
 */
function anotarFalla(sql: Sql, cuentas: readonly string[], ahora: number, nota = "fallo"): void {
  for (const cuenta of cuentas) {
    const f = sql.exec("SELECT fallas, fallas_desde, fallas_dia FROM renta_llave WHERE cuenta = ?", cuenta).toArray()[0];
    const fallas = Number(f?.fallas ?? 0) + 1;
    const antes = numeroONulo(f?.fallas_desde);
    const enElDia = antes !== null && antes > ahora - DIA_MS;
    const desde = enElDia ? antes : ahora;
    const delDia = (enElDia ? Number(f?.fallas_dia ?? 0) : 0) + 1;
    let vuelve = ahora + (ESPERAS_TRAS_FALLA_MS[Math.min(fallas, ESPERAS_TRAS_FALLA_MS.length) - 1] ?? DIA_MS);
    if (delDia >= TOPE_FALLAS_POR_DIA) vuelve = Math.max(vuelve, desde + DIA_MS);
    anotarCuenta(sql, cuenta, { nota, mirada: vuelve - MIRAR_CADA_MS, ahora, fallas, fallas_desde: desde, fallas_dia: delDia });
  }
}

/**
 * Las cuentas de un lote de varias que falló van, por `vale` (`LOTE_VALE_MS`, o `BOLSA_PARTE_MS` si fue la bolsa), en lotes de a lo
 * sumo la mitad: la vuelta siguiente lo parte en dos en vez de repetir el mismo. Con `nota`, quedan con esa nota y pendientes: su
 * mirada no cambia o, con `ya`, queda para la vuelta siguiente (una renta mandada ya la había corrido a mañana). Sin `nota`, con la
 * nota y la mirada que tenían.
 */
function partirLote(sql: Sql, cuentas: readonly string[], ahora: number, nota: string | null, ya = false, vale = LOTE_VALE_MS): void {
  const mitad = Math.max(1, Math.floor(cuentas.length / 2));
  for (const cuenta of cuentas) {
    sql.exec(
      `INSERT INTO renta_llave (cuenta, mirada, nota, actualizada, lote, lote_hasta) VALUES (?, 0, ?, ?, ?, ?) ON CONFLICT(cuenta) DO UPDATE SET ${nota ? "nota = excluded.nota, " : ""}${ya ? "mirada = ?, " : ""}lote = excluded.lote, lote_hasta = excluded.lote_hasta, actualizada = excluded.actualizada`,
      cuenta,
      nota ?? "partida",
      ahora,
      mitad,
      ahora + vale,
      ...(ya ? [ahora - MIRAR_CADA_MS] : []),
    );
  }
}

/** Suma `claves` a las ausentes que la renta recuerda de `cuenta` (ver la tabla), sin repetir y con el tope de claves de una cuenta. */
function recordarAusentes(sql: Sql, cuenta: string, claves: readonly string[]): void {
  const antes = listaDeClaves(sql.exec("SELECT ausentes FROM renta_llave WHERE cuenta = ?", cuenta).toArray()[0]?.ausentes);
  const todas = [...new Set([...antes, ...claves])].slice(0, MAX_CLAVES_POR_CUENTA);
  sql.exec("UPDATE renta_llave SET ausentes = ? WHERE cuenta = ?", JSON.stringify(todas), cuenta);
}

/** Las cuentas de una renta que sigue en el aire. */
const cuentasDelHash = (sql: Sql, hash: string): string[] =>
  sql
    .exec(`SELECT cuenta FROM renta_llave WHERE hash = ? AND nota IN ${EN_EL_AIRE}`, hash)
    .toArray()
    .map((f) => String(f.cuenta));

/** Las cuentas de una renta que entró y falló (se pagó) vuelven con una falla más, y si eran varias, su lote se parte. */
function fallaDelHash(sql: Sql, hash: string, ahora: number): void {
  const cuentas = cuentasDelHash(sql, hash);
  anotarFalla(sql, cuentas, ahora);
  if (cuentas.length > 1) partirLote(sql, cuentas, ahora, null);
}

/**
 * Las cuentas de una renta que no entró sin que fuera culpa de ellas (la red pidió reintentar, o lo mandado nunca apareció) se
 * vuelven a mirar en una hora, tal cual: sin falla y sin partir el lote.
 */
function esperarDelHash(sql: Sql, hash: string, ahora: number): void {
  for (const cuenta of cuentasDelHash(sql, hash)) anotarCuenta(sql, cuenta, { nota: "reintento", mirada: ahora - MIRAR_CADA_MS + REINTENTAR_MS, ahora });
}

/**
 * Cierra una renta con lo que dijo la red, en un solo tramo: su gasto en `uso` y sus cuentas en `renta_llave`. Si entró bien, sus
 * cuentas quedan sin fallas y vuelven a los lotes de siempre. Si entró y falló (se cobró), suman una falla y, si eran varias, su
 * lote se parte.
 */
export function cerrarRenta(sql: Sql, cupos: Cupos, hash: string, q: Pick<ConsultaLlave, "status" | "feeCharged">, ahora: number): void {
  if (q.status === "NOT_FOUND") return;
  sql.transaccion(() => {
    cupos.cerrar(hash, q.status === "SUCCESS" ? "ok" : "fallo", q.feeCharged ?? null);
    if (q.status === "SUCCESS") {
      sql.exec(
        `UPDATE renta_llave SET nota = CASE nota WHEN 'restaurando' THEN 'restaurada' ELSE 'extendida' END, extendida = CASE nota WHEN 'extendiendo' THEN ? ELSE extendida END, restaurada = CASE nota WHEN 'restaurando' THEN ? ELSE restaurada END, hecho = ?, actualizada = ?, fallas = 0, fallas_desde = NULL, fallas_dia = 0, lote = NULL, lote_hasta = NULL WHERE hash = ? AND nota IN ${EN_EL_AIRE}`,
        ahora,
        ahora,
        ahora,
        ahora,
        hash,
      );
    } else fallaDelHash(sql, hash, ahora);
  });
}

/**
 * Una renta que no entró nunca: su gasto vuelve. Sin saldo en la patrocinadora (`bolsa`), sus cuentas se miran de nuevo en una
 * hora. Rechazada por la red con un código, sin que se sepa por qué cuenta (`partir`): un lote de varias se parte y sus cuentas
 * quedan para la vuelta siguiente sin falla, y una sola suma su falla. Si la red pidió reintentar, o nunca apareció (`esperar`):
 * no es de ninguna cuenta, vuelven en una hora tal cual.
 */
function devolverRenta(sql: Sql, cupos: Cupos, hash: string, ahora: number, modo: "bolsa" | "partir" | "esperar"): void {
  sql.transaccion(() => {
    cupos.devolver(hash, ahora);
    const cuentas = cuentasDelHash(sql, hash);
    if (modo === "bolsa") {
      for (const cuenta of cuentas) anotarCuenta(sql, cuenta, { nota: "bolsa", mirada: ahora - MIRAR_CADA_MS + REINTENTAR_MS, ahora });
    } else if (modo === "esperar") esperarDelHash(sql, hash, ahora);
    else if (cuentas.length > 1) partirLote(sql, cuentas, ahora, "partida", true);
    else anotarFalla(sql, cuentas, ahora);
  });
}

/**
 * Si la red prueba que una renta no entró: ningún RPC la tiene y, o todos contestaron con la hora de cierre de su último ledger
 * pasado `hastaS` (su vencimiento más el margen), o uno solo cubrió todo el tiempo en que pudo entrar (su ledger más viejo cerró
 * antes de `desdeS`, cuando se reservó, y su último después de `hastaS`): ese la habría visto. Un RPC que no contesta no decide
 * nada, pero tampoco impide que decida el que contesta.
 */
export function noEntroSegunLaRed(q: ConsultaLlave, desdeS: number, hastaS: number): boolean {
  if (q.status !== "NOT_FOUND") return false;
  if (q.completa && q.cierreS !== undefined && q.cierreS > hastaS) return true;
  return (q.ventanas ?? []).some((v) => v.desdeS <= desdeS && v.hastaS > hastaS);
}

/**
 * Termina las rentas que quedaron en el aire (de una vuelta anterior o de antes de un reinicio), cada una a su ritmo
 * (`esperaEnElAire`) y hasta `limite`. Si `Portero.reconciliar` ya cerró su fila de `uso`, solo se ponen al día sus cuentas. Si no,
 * se le pregunta a la red por el hash de la interna: entró (bien o mal), se cierra; la red prueba que no entró
 * (`noEntroSegunLaRed`), vuelve. Pasado el plazo (`PLAZO_SIN_RESOLVER_MS`) sin poder decidir, vuelve igual.
 */
export async function terminarRentas(d: Pick<DependenciasDeRenta, "sql" | "cupos" | "red" | "reloj" | "registrar">, limite = Number.POSITIVE_INFINITY): Promise<void> {
  for (const f of rentasEnElAire(d.sql)) {
    // Lo que lanza con una renta no corta las demás: se anota, y esa sigue a su ritmo (y con su plazo).
    try {
      await terminarUna(d, f, limite);
    } catch (e) {
      d.registrar?.("error-interno", { donde: "renta-terminar", error: nombreDelError(e) });
    }
  }
}

/** Una renta en el aire (ver `terminarRentas`). */
async function terminarUna(d: Pick<DependenciasDeRenta, "sql" | "cupos" | "red" | "reloj" | "registrar">, f: { hash: string; enviada: number; consultada: number | null }, limite: number): Promise<void> {
  const ahora = d.reloj();
  const u = d.cupos.buscar(f.hash);
  if (!u || u.estado === "devuelto") {
    // La devolvió la parte de los sellos de siempre: nunca apareció. No es de ninguna cuenta.
    d.sql.transaccion(() => esperarDelHash(d.sql, f.hash, ahora));
    return;
  }
  if (u.estado === "ok" || u.estado === "fallo") {
    cerrarRenta(d.sql, d.cupos, f.hash, { status: u.estado === "ok" ? "SUCCESS" : "FAILED", feeCharged: u.real ?? undefined }, ahora);
    return;
  }
  const hastaS = Number(u.vence) + MARGEN_RENTA_S;
  if (ahora > hastaS * 1000 + PLAZO_SIN_RESOLVER_MS) {
    // Ya no puede entrar, y lo reservado salió de la ventana de la bolsa: vuelve, aunque ningún RPC lo haya podido decidir.
    devolverRenta(d.sql, d.cupos, f.hash, ahora, "esperar");
    d.registrar?.("llave-renta", { resultado: "sin-resolver" });
    return;
  }
  if (ahora >= limite) return;
  if (f.consultada !== null && ahora - f.consultada < esperaEnElAire(ahora - f.enviada)) return;
  d.sql.exec(`UPDATE renta_llave SET consultada = ? WHERE hash = ? AND nota IN ${EN_EL_AIRE}`, ahora, f.hash);
  let q: ConsultaLlave;
  try {
    q = await d.red.consultar(f.hash);
  } catch (e) {
    if (e instanceof ErrorDeRed) return;
    throw e;
  }
  if (q.status !== "NOT_FOUND") {
    cerrarRenta(d.sql, d.cupos, f.hash, q, d.reloj());
    d.registrar?.("llave-renta", { resultado: q.status === "SUCCESS" ? "entro-por-la-alarma" : "fallo-por-la-alarma" });
    return;
  }
  if (noEntroSegunLaRed(q, Math.floor(Number(u.creado) / 1000), hastaS)) {
    devolverRenta(d.sql, d.cupos, f.hash, d.reloj(), "esperar");
    d.registrar?.("llave-renta", { resultado: "vencida-sin-aparecer" });
  }
}

/** Corre `fn` sobre cada elemento, a lo sumo `n` a la vez. */
async function deA<T, R>(lista: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(lista.length);
  let siguiente = 0;
  const trabajador = async (): Promise<void> => {
    while (siguiente < lista.length) {
      const i = siguiente++;
      salida[i] = await fn(lista[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, trabajador));
  return salida;
}

/** Una señal que corta cuando corta cualquiera de las dos. */
function juntar(a: AbortSignal, b: AbortSignal | null): AbortSignal {
  if (!b) return a;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const c = new AbortController();
  const cortar = (): void => c.abort();
  a.addEventListener("abort", cortar, { once: true });
  b.addEventListener("abort", cortar, { once: true });
  if (a.aborted || b.aborted) cortar();
  return c.signal;
}

/**
 * La red de la renta con topes: cada llamada corta a los `topeMs` (con todos sus RPC) o cuando corte `total`, el presupuesto de la
 * vuelta. El envío lleva solo su tope: cortarlo por el presupuesto lo dejaría incierto sin necesidad (antes de mandar se mira que
 * quede presupuesto).
 */
function conTopes(red: RedLlave, total: AbortSignal | null, topeMs: number): RedLlave {
  const senal = (): AbortSignal => juntar(AbortSignal.timeout(topeMs), total);
  return {
    simular: (x, modo) => red.simular(x, modo, senal()),
    ultimoLedger: () => red.ultimoLedger(),
    leerEntradas: (claves) => red.leerEntradas(claves, senal()),
    leerEnTodos: (claves, s, o) => red.leerEnTodos(claves, s ? juntar(s, senal()) : senal(), o),
    archivadasDe: (datos) => red.archivadasDe(datos),
    secuencia: (cuenta) => red.secuencia(cuenta, senal()),
    enviar: (x) => red.enviar(x, AbortSignal.timeout(topeMs)),
    consultar: (hash) => red.consultar(hash, senal()),
  };
}

/** Lo que usa una vuelta: sus dependencias, la red con los topes de la vuelta, la de fondo (solo con el tope de cada llamada) y cuánto le queda. */
interface Contexto {
  d: DependenciasDeRenta;
  red: RedLlave;
  redDeFondo: RedLlave;
  queda: () => number;
}

/** Lo que se le pide a la red para una renta: el tipo, las cuentas y sus claves, y el tope de los recursos. */
interface PedidoDeRenta {
  tipo: TipoDeRenta;
  cuentas: string[];
  claves: string[];
  /** Lo más que se acepta del mínimo de recursos que da la simulación. */
  tope: number;
  /**
   * En una extensión, cuánto pesa cada cuenta (en el orden de `cuentas`): los bytes de cada clave por los ledgers que se extiende,
   * lo que mueve su renta. Con eso se estima la parte de cada una en lo que cobra el lote.
   */
  pesos?: number[];
  /**
   * La secuencia que dejó en la cuenta de la renta la renta anterior de esta misma vuelta, si entró: un RPC que va un ledger atrás puede
   * dar la de antes, y la renta siguiente saldría con una secuencia ya usada. Vale la mayor (como las selladoras del sello).
   */
  usada?: bigint | null;
}

/** En qué quedó una renta mandada. `sinBolsa`: la bolsa no tenía lugar para ella. */
type Envio = { estado: "entro" | "fallo" | "en-el-aire" | "devuelta" | "nada"; hash?: string; secuencia?: bigint; sinBolsa?: boolean };

/** El tipo de error de una simulación que falla, sin su texto (que puede nombrar claves): el límite de la red, u otro. */
const claseDeFalla = (detalle: string): string => (/more than \d+ ledger entries|footprint|ResourceLimitExceeded|exceeds|too large/i.test(detalle) ? "limite" : "otra");

/**
 * Manda una renta, ya con el cerrojo de la cuenta de la renta tomado (ver el comentario del archivo). Lo que no pasa antes de reservar no
 * escribe nada y deja anotadas las cuentas con su motivo. Después de reservar, la renta queda en el aire hasta que la red dice que
 * entró (se cierra) o que no la tiene pasado su vencimiento (vuelve).
 */
async function mandarRenta(c: Contexto, p: PedidoDeRenta, cerrojo: Cerrojo, envolver: (x: string) => Promise<string>, retener: (pr: Promise<unknown>) => void): Promise<Envio> {
  const { d, red } = c;
  const { sql, cupos } = d;
  const umbrales = UMBRALES_DE_RENTA[d.cfg.red];
  const varias = p.cuentas.length > 1;
  const anotar = (resultado: string, extra: Record<string, string | number> = {}) => d.registrar?.("llave-renta", { tipo: p.tipo, resultado, cuentas: p.cuentas.length, ...extra });
  /** Las cuentas de esta renta quedan con su nota y se vuelven a mirar en `mirada` más un día. */
  const marcar = (nota: string, mirada: number) => {
    const ahora = d.reloj();
    for (const cuenta of p.cuentas) anotarCuenta(sql, cuenta, { nota, mirada, ahora });
  };
  /** Lo que no se pudo hacer ahora por la red y se vuelve a probar en una hora: nunca a cada vuelta. */
  const enUnaHora = (nota: string, resultado: string, extra: Record<string, string | number> = {}): Envio => {
    anotar(resultado, extra);
    marcar(nota, d.reloj() - MIRAR_CADA_MS + REINTENTAR_MS);
    return { estado: "nada" };
  };
  /** Lo que falló sin pagar nada y que no es de la red, con una sola cuenta: ella suma una falla. */
  const fallar = (resultado: string, extra: Record<string, string | number> = {}): Envio => {
    anotar(resultado, extra);
    const ahora = d.reloj();
    sql.transaccion(() => anotarFalla(sql, p.cuentas, ahora));
    return { estado: "nada" };
  };
  /**
   * Lo que falló sin pagar nada y sin que se sepa por qué cuenta (el tamaño, los recursos, la lista blanca, el sobre, una simulación
   * que no se lee): varias cuentas se parten para la vuelta siguiente, sin falla para ninguna; una sola suma su falla.
   */
  const partirOFallar = (resultado: string, extra: Record<string, string | number> = {}): Envio => {
    if (!varias) return fallar(resultado, extra);
    anotar(resultado, { ...extra, partido: 1 });
    const ahora = d.reloj();
    sql.transaccion(() => partirLote(sql, p.cuentas, ahora, "partida"));
    return { estado: "nada" };
  };
  let actual: bigint | null;
  try {
    actual = await red.secuencia(cerrojo.cuenta);
  } catch (e) {
    if (!(e instanceof ErrorDeRed)) throw e;
    return enUnaHora("sin-respuesta", "red-secuencia");
  }
  if (actual === null) {
    d.registrar?.("error-config", { faltaLlave: "renta-sin-cuenta-en-la-red" });
    return enUnaHora("sin-cuenta", "renta-sin-cuenta-en-la-red");
  }
  if (p.usada !== undefined && p.usada !== null && p.usada > actual) actual = p.usada;
  const venceS = Math.floor(d.reloj() / 1000) + VENTANA_RENTA_S;
  const base = { tipo: p.tipo, origen: cerrojo.cuenta, actual, extenderA: umbrales.extenderA, venceS, passphrase: d.cfg.passphrase };
  let sim: SimulacionLlave;
  try {
    sim = await red.simular(armarRenta({ ...base, claves: p.claves, datos: null }).toXDR(), null);
  } catch (e) {
    if (!(e instanceof ErrorDeRed)) throw e;
    return enUnaHora("sin-respuesta", "red-simulacion");
  }
  // Una extensión con algo que se archivó entre la lectura y la simulación: se vuelve a mirar en una hora y la restauración lo levanta.
  if (!sim.ok) return sim.motivo === "restaurar" ? enUnaHora("archivada", "se-archivo") : partirOFallar("simulacion-fallaria", { clase: claseDeFalla(sim.detalle) });
  let tocadas: string[];
  let limite: string | null;
  try {
    const h = xdr.SorobanTransactionData.fromXdr(sim.datos, "base64").resources.footprint;
    tocadas = (p.tipo === "extender" ? h.readOnly : h.readWrite).map((k) => k.toXdr("base64"));
    limite = limiteQuePasa(p.tipo, sim.datos, null, LIMITES_DE_LA_RED[d.cfg.red]);
  } catch {
    return partirOFallar("simulacion-ilegible");
  }
  if (p.tipo === "restaurar" && p.cuentas.length === 1) {
    // Lo pedido que la simulación no restaura no está archivado (no existe, o ya volvió): se recuerda y no se vuelve a pedir mientras
    // el RPC no lo dé. Así una clave que ya no existe no manda su cuenta a la restauración para siempre.
    const sinNada = p.claves.filter((k) => !tocadas.includes(k));
    if (sinNada.length > 0) recordarAusentes(sql, p.cuentas[0] as string, sinNada);
  }
  if (tocadas.length === 0) {
    // Nada que hacer: en una restauración, las claves que faltaban no están archivadas (no existen, o ya volvieron). Mañana.
    anotar("sin-nada");
    marcar(p.tipo === "restaurar" ? "ausente" : "viva", d.reloj());
    return { estado: "nada" };
  }
  if (limite !== null) return partirOFallar("recursos-grandes", { limite });
  if (sim.minResourceFee > p.tope) {
    // Pasa su tope. Con varias cuentas, una puede ser la cara: el lote se parte. Una sola no se paga: se vuelve a mirar mañana (la
    // tasa de la renta cambia despacio). Archivada sigue sin ser alterada.
    if (varias) return partirOFallar("recursos-altos", { minimo: sim.minResourceFee });
    anotar("recursos-altos", { minimo: sim.minResourceFee });
    marcar("tope", d.reloj());
    return { estado: "nada" };
  }
  // El tope es de cada cuenta, no del promedio del lote: una cara entre baratas no se lleva lo de las demás. Se estima la parte de
  // cada una por su peso (los bytes de sus claves por lo que se extienden), y si la mayor pasa el tope de una cuenta, el lote se
  // parte hasta dejarla sola (y sola, queda en `tope`).
  if (varias && p.tipo === "extender" && p.pesos && p.pesos.length === p.cuentas.length) {
    const total = p.pesos.reduce((t, x) => t + x, 0);
    const mayor = Math.max(...p.pesos);
    if (total > 0 && (sim.minResourceFee * mayor) / total > TOPE_EXTENDER_CUENTA) return partirOFallar("recursos-altos", { minimo: sim.minResourceFee, cara: 1 });
  }
  const recursos = recursosDelSello(sim.minResourceFee);
  let interna: Transaction;
  try {
    interna = armarRenta({ ...base, claves: p.claves, datos: conRecursos(sim.datos, recursos) });
  } catch {
    return partirOFallar("simulacion-ilegible");
  }
  const revisada = revisarRenta(interna, {
    tipo: p.tipo,
    origen: cerrojo.cuenta,
    secuencia: (actual + 1n).toString(),
    venceS,
    extenderA: umbrales.extenderA,
    permitidas: new Set(p.claves),
    topeRecursos: recursosDelSello(p.tope),
  });
  if (!revisada.ok) {
    d.registrar?.("error-lista-blanca-renta", { motivo: revisada.motivo });
    return partirOFallar("lista-blanca");
  }
  const firmada = await cerrojo.firmar(interna);
  const sobre = await envolver(firmada.xdr);
  const hashes = hashesDelSobre(sobre, d.cfg.passphrase);
  if (!hashes || hashes.interno !== firmada.hash) {
    d.registrar?.("error-interno", { donde: "renta-sobre" });
    return partirOFallar("sobre");
  }
  if (limiteQuePasa(p.tipo, sim.datos, bytesDeBase64(sobre), LIMITES_DE_LA_RED[d.cfg.red]) === "sobre") return partirOFallar("recursos-grandes", { limite: "sobre" });
  const estimado = recursos + 2 * d.cfg.inclusionBump;
  // Si la secuencia y la simulación se llevaron todo el presupuesto, no se empieza el envío: nada quedó escrito, y las cuentas
  // siguen pendientes para la vuelta siguiente. Un envío ya empezado sí puede pasarlo, hasta su tope (cortarlo lo dejaría incierto).
  if (c.queda() <= 0) {
    anotar("sin-tiempo");
    return { estado: "nada" };
  }
  // Un solo tramo sin esperas: cada cuenta sigue activa, la llave no está en pausa, la bolsa alcanza, y se anota todo junto.
  const ahora = d.reloj();
  try {
    sql.transaccion(() => {
      if (llaveEnPausa((k) => cupos.ajuste(k))) throw new Rechazo("pausa");
      const activas = sql.exec(`SELECT COUNT(*) AS n FROM cuentas_llave WHERE estado = 'activa' AND cuenta IN (${p.cuentas.map(() => "?").join(",")})`, ...p.cuentas).toArray()[0];
      if (Number(activas?.n ?? 0) !== p.cuentas.length) throw new Rechazo("ya-no-activa");
      const g = cupos.reservarGasto({ hash: firmada.hash, cuenta: cerrojo.cuenta, titular: null, metodo: "extender", estimado, vence: venceS }, ahora, topeDeBolsa("renta", (k) => cupos.ajuste(k)));
      if (!g.ok) throw new Rechazo("bolsa");
      for (const cuenta of p.cuentas) anotarCuenta(sql, cuenta, { nota: p.tipo === "extender" ? "extendiendo" : "restaurando", mirada: ahora, hash: firmada.hash, consultada: null, ahora });
    });
  } catch (e) {
    if (!(e instanceof Rechazo)) throw e;
    if (e.motivo === "bolsa") {
      // Sin lugar en la bolsa: un lote de varias se parte, porque uno más chico puede entrar ya, pero solo por una hora (la bolsa no
      // dice nada del tamaño del lote). Una cuenta sola espera una hora. Las dos quedan en `bolsa`, que el estado cuenta aparte.
      if (varias) {
        anotar("bolsa", { partido: 1 });
        sql.transaccion(() => partirLote(sql, p.cuentas, ahora, "bolsa", false, BOLSA_PARTE_MS));
        return { estado: "nada", sinBolsa: true };
      }
      anotar("bolsa");
      marcar("bolsa", ahora - MIRAR_CADA_MS + REINTENTAR_MS);
      return { estado: "nada", sinBolsa: true };
    }
    // Con la pausa no se anota nada: se mira cuando se saque. Una cuenta que dejó de estar activa sale sola de la tanda.
    anotar(e.motivo);
    return { estado: "nada" };
  }
  // Mandar.
  const esperarla = (): void => retener(esperarRenta(d, c.redDeFondo, firmada.hash, venceS));
  let envio: EnvioLlave;
  try {
    envio = await red.enviar(sobre);
  } catch (e) {
    if (!(e instanceof ErrorDeRed)) {
      esperarla();
      throw e;
    }
    anotar("sin-saber", { motivo: "corte" });
    esperarla();
    return { estado: "en-el-aire", hash: firmada.hash };
  }
  if (envio.status === "PENDING" || envio.status === "DUPLICATE") {
    cupos.marcarEnviado(firmada.hash);
    const esperar = d.esperar ?? dormir;
    for (let i = 0; i < CONFIRMAR_EN_LA_VUELTA && c.queda() > 0; i++) {
      await esperar(CONFIRMAR_CADA_MS);
      let q: ConsultaLlave;
      try {
        q = await red.consultar(firmada.hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      cerrarRenta(sql, cupos, firmada.hash, q, d.reloj());
      anotar(q.status === "SUCCESS" ? "entro" : "fallo-en-red", q.feeCharged !== undefined ? { cobrado: q.feeCharged } : {});
      return { estado: q.status === "SUCCESS" ? "entro" : "fallo", hash: firmada.hash, secuencia: actual + 1n };
    }
    // Todavía no entró: la termina la alarma, y el cerrojo queda tomado mientras pueda entrar.
    anotar("en-el-aire");
    esperarla();
    return { estado: "en-el-aire", hash: firmada.hash };
  }
  // Un rechazo prueba que no entró solo si ningún nodo anterior pudo haber recibido el sobre y no es de secuencia (como crear).
  const limpio = !envio.incierto && (envio.status === "TRY_AGAIN_LATER" || (envio.status === "ERROR" && !!envio.codigo && !/txBadSeq/.test(envio.codigo)));
  if (!limpio) {
    anotar("sin-saber", { motivo: envio.incierto ? "incierto" : (envio.codigo ?? envio.status) });
    esperarla();
    return { estado: "en-el-aire", hash: firmada.hash };
  }
  let q: ConsultaLlave;
  try {
    q = await red.consultar(firmada.hash);
  } catch {
    esperarla();
    return { estado: "en-el-aire", hash: firmada.hash };
  }
  if (q.status !== "NOT_FOUND") {
    cerrarRenta(sql, cupos, firmada.hash, q, d.reloj());
    return { estado: q.status === "SUCCESS" ? "entro" : "fallo", hash: firmada.hash, secuencia: actual + 1n };
  }
  if (!q.completa) {
    esperarla();
    return { estado: "en-el-aire", hash: firmada.hash };
  }
  // La red no la tomó: no se pagó nada. Vuelve: sin saldo en la patrocinadora, en una hora (en `bolsa`). Con un código que puede ser
  // por lo que lleva (`RECHAZO_POR_LO_QUE_LLEVA`), un lote de varias se parte para la vuelta siguiente y una sola suma su falla. Si
  // la red pidió reintentar, o rechazó por otra cosa (la comisión, la hora, la firma, la cuenta de origen), no es de ninguna cuenta:
  // en una hora tal cual.
  const sinSaldo = !!envio.codigo && /InsufficientBalance/.test(envio.codigo);
  const porLoQueLleva = envio.status === "ERROR" && !!envio.codigo && RECHAZO_POR_LO_QUE_LLEVA.test(envio.codigo);
  devolverRenta(sql, cupos, firmada.hash, d.reloj(), sinSaldo ? "bolsa" : porLoQueLleva ? "partir" : "esperar");
  anotar("rechazada-por-la-red", { codigo: envio.codigo ?? envio.status });
  return { estado: "devuelta", hash: firmada.hash };
}

/**
 * La espera de una renta mandada que todavía no entró, con el cerrojo retenido: se pregunta cada dos segundos hasta que entra (y se
 * cierra) o hasta que pasa su vencimiento más el margen. Con un tope de vueltas, por si el reloj no avanza. Corre después de la
 * vuelta, con el tope de cada llamada. Nunca lanza: lo que no termine acá lo termina la alarma (`terminarRentas`).
 */
async function esperarRenta(d: DependenciasDeRenta, red: RedLlave, hash: string, venceS: number): Promise<void> {
  const esperar = d.esperar ?? dormir;
  const vueltas = Math.ceil(((VENTANA_RENTA_S + MARGEN_RENTA_S) * 1000) / (2 * CONFIRMAR_CADA_MS)) + 1;
  try {
    for (let i = 0; i < vueltas; i++) {
      await esperar(2 * CONFIRMAR_CADA_MS);
      if (Math.floor(d.reloj() / 1000) > venceS + MARGEN_RENTA_S) return;
      let q: ConsultaLlave;
      try {
        q = await red.consultar(hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      cerrarRenta(d.sql, d.cupos, hash, q, d.reloj());
      return;
    }
  } catch (e) {
    d.registrar?.("error-interno", { donde: "renta-espera", error: nombreDelError(e) });
  }
}

/** Lo que salió de mirar una cuenta de la tanda. */
interface Mirada {
  fila: CuentaDeRenta;
  claves: string[];
  clasificada: Clasificada | null;
  control: ResultadoDelControl | null;
  /** El control vino de uno anterior que todavía vale (`CONTROL_VALE_MS`): no se volvió a la red. */
  reusado?: boolean;
  /** El control lanzó algo que no es de la red (el nombre del error): la cuenta suma una falla y las demás siguen. */
  excepcion?: string;
  /** Cuánto pesa su extensión: los bytes de cada clave corta por los ledgers que se extiende (ver `PedidoDeRenta.pesos`). */
  peso: number;
  /** Lo que se le restaura: sus archivadas y las ausentes que la renta todavía no sabe que no hay que restaurar. */
  pendientes: string[];
}

/**
 * Una vuelta de la renta (ver el comentario del archivo). Con un evento en curso, nada. Si no, primero termina lo que quedó en el
 * aire. Después, con la llave prendida y sin pausa, con su cerrojo libre y alguna cuenta que ya toca: la tanda, sus lecturas,
 * los controles de las que piden algo, la extensión de lo que hay que extender en lotes y la restauración de cada cuenta archivada,
 * mientras alcance el presupuesto. Devuelve lo que hizo y cuándo vuelve a tener trabajo.
 */
export async function vueltaDeRenta(d: DependenciasDeRenta): Promise<VueltaDeRenta> {
  const inicio = d.reloj();
  const presupuestoMs = Math.max(1, d.presupuestoMs ?? PRESUPUESTO_RENTA_MS);
  const topeMs = Math.max(1, d.topeLlamadaMs ?? TOPE_LLAMADA_MS);
  const limite = inicio + presupuestoMs;
  const c: Contexto = { d, red: conTopes(d.red, AbortSignal.timeout(presupuestoMs), topeMs), redDeFondo: conTopes(d.red, null, topeMs), queda: () => limite - d.reloj() };
  const salida: VueltaDeRenta = { miradas: 0, extendidas: 0, restauradas: 0, proxima: null };
  const fin = (): VueltaDeRenta => {
    salida.proxima = proximaRenta(d.sql, d.reloj());
    return salida;
  };
  /**
   * Con un evento en curso la renta no sigue: vuelve a probar en unos minutos, y la alarma queda libre para lo del evento. A mitad de
   * la vuelta (`aMitad`) queda anotado.
   */
  const porEvento = (aMitad = false): VueltaDeRenta => {
    if (aMitad) d.registrar?.("llave-renta", { resultado: "cede-a-un-evento" });
    const p = proximaRenta(d.sql, d.reloj());
    salida.proxima = p === null ? null : Math.max(p, d.reloj() + ESPERA_POR_EVENTO_MS);
    return salida;
  };
  // Un evento en curso: la renta no va a la red. Solo pone al día lo que ya se cerró sin ella (lo que la parte de los sellos ya
  // cerró, y lo vencido sin resolver), así un evento largo no deja cuentas en el aire. Vuelve a probar después.
  if (d.evento?.()) {
    await terminarRentas({ ...d, red: c.red }, d.reloj());
    return porEvento();
  }
  await terminarRentas({ ...d, red: c.red }, limite);
  if (!d.prendida || llaveEnPausa((k) => d.cupos.ajuste(k))) {
    // Apagada o en pausa: nada nuevo. Si quedó algo en el aire, se vuelve por eso, a su ritmo. Si no, no se pide la alarma: la
    // vuelve a pedir el ajuste que saca la pausa, o el arranque con la llave prendida.
    salida.proxima = proximaEnElAire(d.sql, d.reloj());
    return salida;
  }
  const cerrojo = d.origen;
  const envolver = d.envolver;
  if (!cerrojo || !envolver) {
    // Sin la cuenta de la renta o sin el sobre (la configuración no los dio): se anota y se vuelve a probar en una hora, nunca a
    // cada vuelta.
    d.registrar?.("error-config", { faltaLlave: "renta-cuenta" });
    const p = proximaRenta(d.sql, d.reloj());
    salida.proxima = p === null ? null : Math.max(p, d.reloj() + REINTENTAR_MS);
    return salida;
  }
  // Con su cerrojo ocupado (una renta suya en el aire), ni se lee: se vuelve pronto.
  if (cerrojo.ocupado()) {
    salida.proxima = hayQueMirar(d.sql, d.reloj()) ? d.reloj() + VOLVER_PRONTO_MS : proximaRenta(d.sql, d.reloj());
    return salida;
  }
  if (!hayQueMirar(d.sql, inicio)) return fin();
  // Lo que quedó en el aire se llevó el presupuesto: la tanda, en la vuelta siguiente.
  if (c.queda() < MINIMO_PARA_MANDAR_MS) return fin();
  // Las que ya no se mantienen y no están en el aire salen de la tabla: la tabla queda chica.
  d.sql.exec(`DELETE FROM renta_llave WHERE nota NOT IN ${EN_EL_AIRE} AND cuenta NOT IN (SELECT cuenta FROM cuentas_llave WHERE estado = 'activa')`);
  const tanda = tandaDeRenta(d.sql, inicio);
  // La cuenta de la renta tiene que estar en la red: sin ella no se paga nada, y leer y controlar las cuentas sería en vano. Si la
  // red dice que no está, las de la tanda quedan `sin-cuenta` (el estado las cuenta y dice `apagada: cuenta-inexistente`) y se
  // vuelven a mirar en una hora, sin falla. Si la red no contesta, no se sabe: sigue, y cada envío la vuelve a mirar.
  let origenEnLaRed: bigint | null = 0n;
  try {
    origenEnLaRed = await c.red.secuencia(cerrojo.cuenta);
  } catch (e) {
    if (!(e instanceof ErrorDeRed)) throw e;
  }
  if (origenEnLaRed === null) {
    d.registrar?.("error-config", { faltaLlave: "renta-sin-cuenta-en-la-red" });
    const ahora = d.reloj();
    for (const f of tanda) anotarCuenta(d.sql, f.cuenta, { nota: "sin-cuenta", mirada: ahora - MIRAR_CADA_MS + REINTENTAR_MS, ahora });
    return fin();
  }
  // Un evento que empezó mientras tanto: antes de leer, que es lo largo.
  if (d.evento?.()) return porEvento(true);
  const umbrales = UMBRALES_DE_RENTA[d.cfg.red];
  // Las claves de cada cuenta. Una fila que no se entiende (una dirección rota, por ejemplo) suma su falla y no corta a las demás.
  const miradas: Mirada[] = [];
  for (const fila of tanda) {
    try {
      miradas.push({ fila, claves: clavesDeLaCuenta(fila), clasificada: null, control: null, peso: 0, pendientes: [] });
    } catch (e) {
      d.registrar?.("error-interno", { donde: "renta-claves", error: nombreDelError(e) });
      anotarFalla(d.sql, [fila.cuenta], d.reloj(), "error");
    }
  }
  const todas = miradas.flatMap((m) => m.claves);
  // Las lecturas, de a `MAX_CLAVES`.
  const lecturas = new Map<string, LecturaDeEntradas>();
  let ledger = 0;
  try {
    for (let i = 0; i < todas.length; i += MAX_CLAVES) {
      const parte = todas.slice(i, i + MAX_CLAVES);
      const l = await c.red.leerEntradas(parte);
      ledger = Math.max(ledger, l.ledger);
      for (const k of parte) lecturas.set(k, l);
    }
  } catch (e) {
    if (!(e instanceof ErrorDeRed) && !(e instanceof RangeError)) throw e;
    d.registrar?.("llave-renta", { resultado: "red-lectura" });
    const ahora = d.reloj();
    for (const m of miradas) anotarCuenta(d.sql, m.fila.cuenta, { nota: "sin-respuesta", mirada: ahora - MIRAR_CADA_MS + REINTENTAR_MS, ahora });
    return fin();
  }
  salida.miradas = miradas.length;
  for (const m of miradas) {
    const entradas = new Map<string, NonNullable<ReturnType<LecturaDeEntradas["entradas"]["get"]>>>();
    for (const k of m.claves) {
      const e = lecturas.get(k)?.entradas.get(k);
      if (e) entradas.set(k, e);
    }
    m.clasificada = clasificar(m.claves, { ledger, entradas }, umbrales.umbral);
    // Las ausentes que la renta ya sabe que no hay que restaurar no se vuelven a pedir. Una que el RPC vuelve a dar, se olvida.
    const ausentes = m.clasificada.ausentes;
    const conocidas = m.fila.ausentes.filter((k) => ausentes.includes(k));
    if (conocidas.length !== m.fila.ausentes.length) d.sql.exec("UPDATE renta_llave SET ausentes = ? WHERE cuenta = ?", conocidas.length ? JSON.stringify(conocidas) : null, m.fila.cuenta);
    m.pendientes = [...m.clasificada.archivadas, ...ausentes.filter((k) => !conocidas.includes(k))];
    for (const k of m.clasificada.extender) {
      const e = entradas.get(k);
      if (e) m.peso += bytesDeBase64(e.datos) * Math.max(1, ledger + 1 + umbrales.extenderA - (e.vivaHasta ?? ledger));
    }
  }
  // Las que no piden nada quedan vivas hasta mañana, y sin fallas.
  const ahoraLectura = d.reloj();
  const piden = miradas.filter((m) => m.clasificada && (m.clasificada.extender.length > 0 || m.pendientes.length > 0));
  for (const m of miradas)
    if (!piden.includes(m)) anotarCuenta(d.sql, m.fila.cuenta, { nota: "viva", mirada: ahoraLectura, hasta: m.clasificada?.hasta ?? null, ahora: ahoraLectura, fallas: 0, fallas_desde: null, fallas_dia: 0 });
  // El control en vivo de las que piden algo, antes de pagar nada por ellas. Uno que salió bien hace poco vale (con la instancia
  // archivada, la cuenta no pudo cambiar). Las que no alcanza el presupuesto siguen pendientes. Lo que lanza en una cuenta no corta
  // a las demás.
  const fila = redDelPortero(d.cfg.red);
  const vigente = (m: Mirada): boolean => {
    if (m.fila.controlada === null || !m.clasificada) return false;
    const congelada = m.pendientes.includes(m.claves[0] as string);
    return ahoraLectura - m.fila.controlada < (congelada ? CONTROL_VALE_ARCHIVADA_MS : CONTROL_VALE_MS);
  };
  await deA(piden, CONTROLES_A_LA_VEZ, async (m) => {
    if (vigente(m)) {
      m.control = { estado: "ok" };
      m.reusado = true;
      return;
    }
    // Sin presupuesto, o con un evento que empezó: los controles que faltan quedan para la vuelta siguiente.
    if (c.queda() <= 0 || d.evento?.()) return;
    const llave = deBase64url(m.fila.pub);
    const credencial = deBase64url(m.fila.credencial);
    if (!llave || !credencial) {
      m.excepcion = "fila-ilegible";
      return;
    }
    try {
      m.control = await controlEnVivo(c.red, { cuenta: m.fila.cuenta, passphrase: d.cfg.passphrase, codigoCuenta: fila.codigoCuenta, verificador: fila.verificador, contrato: fila.contrato, verificadorPermiso: fila.verificadorPermiso, otrosContratos: fila.otrosContratos, otrosVerificadoresPermiso: fila.otrosVerificadoresPermiso, llave, credencial });
    } catch (e) {
      m.excepcion = nombreDelError(e);
    }
  });
  const ahoraControl = d.reloj();
  for (const m of piden) {
    if (m.excepcion !== undefined) {
      // Algo que no es de la red, en esta cuenta: ella suma una falla (espera cada vez más) y las demás siguen.
      d.registrar?.("error-interno", { donde: "renta-control", error: m.excepcion });
      anotarFalla(d.sql, [m.fila.cuenta], ahoraControl, "error");
      continue;
    }
    if (!m.control) continue;
    if (m.control.estado === "alterada") {
      // Una prueba de contenido distinto: la cuenta deja de sellar y de extenderse, y se avisa. Solo una activa pasa a alterada.
      d.sql.exec("UPDATE cuentas_llave SET estado = 'alterada', actualizada = ? WHERE cuenta = ? AND estado = 'activa'", ahoraControl, m.fila.cuenta);
      anotarCuenta(d.sql, m.fila.cuenta, { nota: "alterada", mirada: ahoraControl, hasta: null, ahora: ahoraControl });
      d.registrar?.("llave-alterada", { motivo: m.control.motivo, donde: "renta" });
    } else if (m.control.estado === "sin-respuesta") {
      // No decide nada: ni se marca ni se paga. Se vuelve a mirar en una hora.
      anotarCuenta(d.sql, m.fila.cuenta, { nota: "sin-respuesta", mirada: ahoraControl - MIRAR_CADA_MS + REINTENTAR_MS, ahora: ahoraControl });
      d.registrar?.("llave-renta", { resultado: "control-sin-respuesta", detalle: m.control.detalle });
    } else {
      // El contenido está bien (archivada no es alterada). Queda pendiente, con la mirada de antes, hasta que se extienda o se
      // restaure: si la vuelta no alcanza, la siguiente la atiende sin volver a controlarla.
      const archivada = m.pendientes.length > 0;
      anotarCuenta(d.sql, m.fila.cuenta, {
        nota: archivada ? "archivada" : "pendiente",
        mirada: m.fila.mirada ?? 0,
        hasta: archivada ? null : (m.clasificada?.hasta ?? null),
        ahora: ahoraControl,
        ...(m.reusado ? {} : { controlada: ahoraControl }),
      });
    }
  }
  // Un evento que empezó durante los controles: lo que ya se controló queda anotado, y no se manda nada.
  if (d.evento?.()) return porEvento(true);
  const sanas = piden.filter((m) => m.excepcion === undefined && m.control && (m.control.estado === "ok" || m.control.estado === "archivada"));
  // Una cuenta con algo que restaurar se atiende entera por la restauración: sus claves vivas se extienden cuando se la vuelva a mirar.
  // Lo que la renta ya sabe que no hay que restaurar no cuenta: esa cuenta se extiende igual.
  const aRestaurar = sanas.filter((m) => m.pendientes.length > 0);
  const aExtender = sanas.filter((m) => m.pendientes.length === 0 && (m.clasificada?.extender.length ?? 0) > 0);
  if (aExtender.length === 0 && aRestaurar.length === 0) return fin();
  const lotes = lotesDeExtension(
    aExtender.map((m) => ({ cuenta: m.fila.cuenta, claves: m.clasificada?.extender ?? [], lote: m.fila.lote })),
    MAX_CLAVES_POR_LOTE[d.cfg.red],
  );
  /** Las cuentas que quedaron sin mandar porque la bolsa no tiene lugar ni para una: en una hora. */
  const marcarSinBolsa = (cuentas: readonly string[]): void => {
    const ahora = d.reloj();
    for (const cuenta of cuentas) anotarCuenta(d.sql, cuenta, { nota: "bolsa", mirada: ahora - MIRAR_CADA_MS + REINTENTAR_MS, ahora });
  };
  /** Si alguna de estas cuentas quedó con una renta en el aire. */
  const enElAire = (cuentas: readonly string[]): boolean =>
    d.sql.exec(`SELECT 1 AS n FROM renta_llave WHERE nota IN ${EN_EL_AIRE} AND cuenta IN (${cuentas.map(() => "?").join(",")}) LIMIT 1`, ...cuentas).toArray().length > 0;
  const trabajo = cerrojo.tomar(d.reloj(), async (retener) => {
    let usada: bigint | null = null;
    /** Si empezó un evento mientras corría la renta: no se manda otra, y la alarma queda libre para lo del evento. */
    const cede = (): boolean => {
      if (!d.evento?.()) return false;
      d.registrar?.("llave-renta", { resultado: "cede-a-un-evento" });
      return true;
    };
    /**
     * Manda una renta. Lo que lanza (algo que no es de la red) no corta la vuelta de las demás: se anota, y si no llegó a quedar en
     * el aire, un lote de varias se parte (sin falla para ninguna) y una cuenta sola suma su falla. Si llegó a quedar en el aire, la
     * termina la alarma y no se manda nada más en esta vuelta.
     */
    const intentar = async (pedido: PedidoDeRenta): Promise<Envio> => {
      try {
        return await mandarRenta(c, pedido, cerrojo, envolver, retener);
      } catch (e) {
        d.registrar?.("error-interno", { donde: "renta-envio", error: nombreDelError(e) });
        if (enElAire(pedido.cuentas)) return { estado: "en-el-aire" };
        const ahora = d.reloj();
        d.sql.transaccion(() => (pedido.cuentas.length > 1 ? partirLote(d.sql, pedido.cuentas, ahora, "partida") : anotarFalla(d.sql, pedido.cuentas, ahora, "error")));
        return { estado: "nada" };
      }
    };
    for (const [i, lote] of lotes.entries()) {
      if (c.queda() < MINIMO_PARA_MANDAR_MS || cede()) return;
      const pesos = lote.cuentas.map((cu) => aExtender.find((m) => m.fila.cuenta === cu)?.peso ?? 0);
      const r = await intentar({ tipo: "extender", cuentas: lote.cuentas, claves: lote.claves, tope: lote.cuentas.length * TOPE_EXTENDER_CUENTA, pesos, usada });
      if (r.estado === "entro") salida.extendidas += lote.cuentas.length;
      // Si quedó en el aire, lo demás espera a la vuelta siguiente: la cuenta de la renta manda una sola a la vez.
      if (r.estado === "en-el-aire") return;
      if (r.secuencia !== undefined) usada = r.secuencia;
      if (r.sinBolsa) {
        // Con una sola cuenta no entra ninguna más: lo que sigue, en una hora. Un lote de varias se partió: lo que sigue, en la
        // vuelta siguiente, con lotes más chicos.
        if (lote.cuentas.length === 1) marcarSinBolsa([...lotes.slice(i + 1).flatMap((l) => l.cuentas), ...aRestaurar.map((m) => m.fila.cuenta)]);
        return;
      }
    }
    for (const [i, m] of aRestaurar.entries()) {
      if (c.queda() < MINIMO_PARA_MANDAR_MS || !m.clasificada || cede()) return;
      const r = await intentar({ tipo: "restaurar", cuentas: [m.fila.cuenta], claves: m.pendientes, tope: TOPE_RESTAURAR_CUENTA, usada });
      if (r.estado === "entro") salida.restauradas += 1;
      if (r.estado === "en-el-aire") return;
      if (r.secuencia !== undefined) usada = r.secuencia;
      if (r.sinBolsa) {
        marcarSinBolsa(aRestaurar.slice(i + 1).map((x) => x.fila.cuenta));
        return;
      }
    }
  });
  if (trabajo) await trabajo;
  return fin();
}

// ---------- para el estado del portero ----------

/**
 * Las cifras de la renta para el bloque `passkey` de `/estado`, sin ninguna cuenta: lo gastado de la bolsa en 24 horas y su tope,
 * cuántas cuentas se mantienen hoy y, de esas: cuántas miró bien en 24 horas (`miradas24h`: quedaron al día, o sin nada que
 * restaurar), cuántas se extendieron y se restauraron en 24 horas, cuántas siguen archivadas, cuántas pasan su tope (no se pagan
 * hasta que baje la tasa o suba el tope), cuántas tienen claves que no hay que restaurar (`ausentes`), las que no contestaron, las
 * que esperan después de fallar, y las que la renta no pudo pagar: sin lugar en la bolsa o sin saldo (`sinBolsa`) y sin la cuenta de
 * la renta en la red (`sinCuentaEnLaRed`). Y lo que está en el aire (todo, también lo de una cuenta que dejó de mantenerse: es plata
 * reservada) y cuándo vuelve a mirar.
 */
export function resumenDeRenta(sql: Sql, cupos: Cupos, ahora: number): Record<string, number | null> {
  const n = (consulta: string, ...enlaces: unknown[]) => Number(sql.exec(consulta, ...enlaces).toArray()[0]?.n ?? 0);
  /** Cuántas de las cuentas que hoy se mantienen cumplen `condicion`: una que dejó de mantenerse ya no cuenta, aunque siga su fila. */
  const deLasMantenidas = (condicion: string, ...enlaces: unknown[]) =>
    n(`SELECT COUNT(*) AS n FROM renta_llave r JOIN cuentas_llave c ON c.cuenta = r.cuenta WHERE ${condicion} AND ${elegible(sql)}`, ...enlaces, ...enlacesDeElegible(ahora));
  return {
    gasto24h: cupos.gastoDeBolsa("renta", ahora),
    bolsa: topeDeBolsa("renta", (k) => cupos.ajuste(k)),
    mantenidas: n(`SELECT COUNT(*) AS n FROM cuentas_llave c WHERE ${elegible(sql)}`, ...enlacesDeElegible(ahora)),
    miradas24h: deLasMantenidas(`r.nota IN ${MIRADAS_BIEN} AND r.actualizada > ?`, ahora - DIA_MS),
    extendidas24h: deLasMantenidas("r.extendida > ?", ahora - DIA_MS),
    restauradas24h: deLasMantenidas("r.restaurada > ?", ahora - DIA_MS),
    archivadas: deLasMantenidas("r.nota = 'archivada'"),
    tope: deLasMantenidas("r.nota = 'tope'"),
    ausentes: deLasMantenidas("(r.nota = 'ausente' OR (r.ausentes IS NOT NULL AND r.ausentes <> '[]'))"),
    sinRespuesta: deLasMantenidas("r.nota = 'sin-respuesta'"),
    conFallas: deLasMantenidas("r.fallas > 0"),
    sinBolsa: deLasMantenidas("r.nota = 'bolsa'"),
    sinCuentaEnLaRed: deLasMantenidas("r.nota = 'sin-cuenta'"),
    enElAire: n(`SELECT COUNT(DISTINCT hash) AS n FROM renta_llave WHERE nota IN ${EN_EL_AIRE}`),
    proxima: proximaRenta(sql, ahora),
  };
}

/** Para las pruebas: el hash hex de una interna firmada. */
export const hexDeHash = hex;
