/**
 * El sello con la llave (contrato de las rutas, rutas 8 y 9; decisiones 9 a 15 del diseño):
 *
 *   POST /v1/llave/sellar  {cuenta, func, auth}
 *     200 {estado:"enviado", hash, nonce}, o el estado del pedido repetido {estado, hash, nonce, sorteo?} (`sorteo` solo con ok)
 *     400 forma | no-permitida {razon} | vencimiento | firma {razon} | fallaria {codigoContrato}   402 sin-sorteos {vencieron, regalo?}
 *     403 llave-desconocida | llave-perdida | bloqueada   409 cuenta-alterada | firma-vieja | ronda-cerca | nonce-repetido |
 *     en-curso {nonce, hash, estado}   429 cupo-mes {liberaEn, max} | ip {reintentarEn}   503 bolsa | ocupado {reintentarEn} | archivado {que} |
 *     apagado pausa | config   409 evento {razon}   502 red {detalle} (con `sin-saber` y el `nonce`, el envío pudo salir)
 *   GET /v1/llave/sello?cuenta=C&nonce=N   200 {estado, hash?, sorteo?, venceLedger?}   solo lectura
 *
 * El orden del sello, de lo más barato a lo más caro (decisión 10):
 *  a. La forma, sin red (`leerPedidoDeSello`).
 *  c. La mirada por (C, nonce): el mismo pedido otra vez contesta su estado sin gastar nada (antes que el estado de la cuenta:
 *     un sello que ya salió se contesta aunque la cuenta se haya marcado perdida después). Con otra raíz, 409 `nonce-repetido`.
 *     Uno `devuelto` (no entró ni puede entrar) se vuelve a mandar con la misma entrada, bajo la misma fila, como uno nuevo.
 *     La pausa (`llave_pausa`) frena todo lo que sigue. Después, solo si la conexión llegó al tope de firmas que fallan en la
 *     hora (`llave_sellar_grupo_hora`), el pedido idéntico a uno que ya falló: 429 `ip` {reintentarEn} sin leer la cuenta.
 *  b. La cuenta: sin fila o sin crear, 403 `llave-desconocida`; perdida, 403; alterada, 409; la persona bloqueada, 403.
 *  d. La firma de la passkey, con WebCrypto y sin red (`firma-webauthn.ts`). Con el permiso por horas prendido (`LLAVE_PERMISO`,
 *     issue 850), también la de la llave del navegador, con la sesión de la persona: `firmaConPermiso`. Todo lo demás es igual
 *     para los dos: la lista blanca, los topes, los frenos, el control en vivo, la simulación y una sola vez cada entrada. La
 *     firma se comprueba siempre, y recién si falla se mira el freno: con la conexión en su tope y una cuenta que ya había
 *     fallado en la hora, 429 `ip` {reintentarEn}. Si no, 400 `firma` con su razón. Quien firma bien nunca lo nota.
 *  e. La intención viva: otra fila con los mismos argumentos y otro nonce, 409 `en-curso` con su estado.
 *  f. Una mirada a los derechos, al cupo del mes y a la bolsa de la persona, sin escribir nada.
 *     Con `evento` (la lista de un evento de empresa) no se miran los derechos ni los topes de la persona: se mira el permiso de ese
 *     evento (`empresa/permisos.ts`) y la bolsa. Y después del freno, antes de pagar nada, se le pregunta a la sala si esa es la lista
 *     que cerró (`laSalaDice`). Si no es, 409 `evento` y no cuenta como intento.
 *  g. El freno por persona y por conexión, en la memoria del objeto (`freno-por-hora.ts`): pasado su tope de la hora, 429 `ip`.
 *     Cuenta solo pedidos con una firma buena que están por llamar a la red. Va después de las miradas por el nonce y por la
 *     intención (quien ya tiene su sello en la red recibe siempre su estado, nunca un freno) y de la de los topes (a quien no le
 *     quedan sorteos se le dice eso, y no le gasta lugar a su conexión). Hasta acá, ninguna llamada a la red.
 *  h. El vencimiento y la ronda contra el último ledger: menos de 20 ledgers de vida, 409 `firma-vieja`; más de 120, 400
 *     `vencimiento`; menos de 50 s entre el cierre del último ledger y la ronda, 409 `ronda-cerca`. Nada de esto paga.
 *  i. El control en vivo de la cuenta (`control-vivo.ts`): alterada, se marca y 409; sin respuesta, 502 `red` `control`.
 *  j. Una selladora libre (`selladoras.ts`). Todas tomadas: 503 `ocupado`. La interna: origen la selladora, su secuencia más
 *     uno, la operación con `func` y la entrada tal cual, y `maxTime` igual al menor entre el cierre más 60 s y la ronda menos 31.
 *  k. La simulación con la autorización exigida (`enforce`): ahí la red corre la cuenta con la firma. Lo archivado compartido,
 *     503 `archivado` sin pagar; lo de la cuenta, dentro de su tope. El tope de recursos.
 *  l. Los recursos del portero (`recursosDelSello`), la interna ensamblada revisada entera (`revisarInterna`), la firma de la
 *     selladora y el sobre de la patrocinadora. El portero arma la transacción con campos ya validados: nunca firma un XDR que
 *     llegó armado.
 *  m. Un solo tramo sin esperas: la cuenta sigue activa y de la misma persona, la persona sin bloquear, la pausa, (C, nonce) y
 *     la intención otra vez, la reserva (`Cupos.reservar` con la C, la persona como titular y el sello para `sellos_portero`),
 *     la fila de `sellos_llave` con el sobre y el pendiente de la selladora. Si algo no pasa, no queda nada escrito.
 *  n. Mandar. PENDING o DUPLICATE: `enviado`, y una espera de fondo cierra la fila y suelta la selladora. Un corte, un tiempo
 *     vencido, un 5xx, un TRY_AGAIN_LATER después de un nodo incierto, un `txBadSeq`, un status desconocido o un ERROR sin
 *     código: 502 `red` `sin-saber` con el nonce; la fila sigue `reservado` y la terminan la espera o la alarma (que reenvía el
 *     mismo sobre mientras pueda entrar). Solo un rechazo limpio (un TRY_AGAIN_LATER sin nodo incierto antes, o un ERROR con su
 *     código que no es de secuencia) con NOT_FOUND en TODOS los RPC se deshace: la reserva vuelve y la fila queda `devuelto`.
 *     Mientras la ruta decide, la alarma no reenvía ese sobre, y la ruta antes espera el reenvío que ya estaba en vuelo
 *     (`TurnosDeSobres`). Deshace solo una fila que sigue `reservado`, releída en el mismo tramo: si la alarma lo reenvió y la red
 *     lo tomó, la fila ya está `enviado`, sigue en el aire y se contesta así.
 *
 * El cierre (la espera de fondo y la alarma, `terminarSellos`): SUCCESS deja `ok` con el número del sorteo que devolvió la
 * invocación. FAILED con el nonce de la entrada usado en la red (alguien mandó la misma entrada por su cuenta) deja
 * `ajeno-por-ver`; si no, `fallo` como hoy, y la parte de sellos de la alarma prueba si entró tarde con la regla de la llave
 * (`sello-tarde.ts`). Una que ningún RPC tiene cuando la hora de cierre de la red ya pasó su `max_time` más 60 s no puede entrar:
 * `devuelto` (o, si la entrada se usó, `ajeno` con el número de su sorteo, o `ajeno-por-ver` sin él). Solo la alarma, y solo con
 * esa hora, deshace una fila `enviado`. Si ningún RPC da la hora, se decide igual un día después de su `max_time`, con la firma ya
 * vencida, o se espera.
 *
 * Si la entrada se usó (`usoDeLaEntrada`): mientras la firma vive, lo dice el nonce, leído en todos los RPC que contestan (usado
 * si cualquiera tiene su entrada). Pasado `vence_ledger` la entrada temporal del nonce desaparece aunque se haya usado, y la firma
 * ya no puede entrar nunca más: decide el sorteo en el contrato (`sorteo-sellado.ts`), leído en todos los RPC con lecturas de
 * después del vencimiento. Sellado, la entrada se usó y la fila queda `ajeno` con el número de ese sorteo. No sellado, no
 * entró ni puede entrar: se devuelve como en la base, en esa misma vuelta. Si ninguna lectura sirve, no se decide nada y se vuelve
 * a mirar en la vuelta siguiente (nunca `ajeno` sin haber leído). Antes de reenviar un sobre, la alarma relee su fila en el
 * mismo tramo en que lo manda.
 *
 * El sello que entra por fuera (`ajeno-por-ver`, decisión 11): la entrada firmada no está atada a la transacción, así que quien
 * la vea puede mandarla por su cuenta. Si la simulación dice que el nonce ya existe (y la red lo confirma), o el sello del
 * portero falla con el nonce usado, la lista quedó sellada por otro envío: se guardan la fila de `sellos_portero` y el derecho
 * gastado, para que el sorteo de esa organizadora, huella y ronda salga por el servicio. Con el número de ese sorteo leído en el
 * contrato (o con el sorteo ya pedido por el servicio), queda `ajeno` y el derecho no vuelve nunca: devolverlo dejaría libre la
 * intención para pagar otro sello de la misma lista. Sin número, a las 24 horas se busca en el contrato: con sobre, hacia adelante
 * desde el número que reservó la simulación; sin sobre (el ajeno que vio la simulación), hacia atrás desde el `NextId` del
 * contrato de su pedido (`contrato`, que guarda la fila), con lecturas de después del ledger en que la simulación vio el nonce
 * usado (`visto`). Si aparece, `ajeno`; si la búsqueda cierra sin
 * él, el derecho vuelve y queda `devuelto`; si no cierra o ninguna lectura sirve, se vuelve a mirar en una hora. Hacia atrás cierra
 * solo al llegar al número 1 con todos los sorteos leídos: no se sabe cuándo se firmó la entrada, así que ningún sorteo viejo corta.
 *
 * Una fila en el aire que no se puede decidir (el sobre no se lee, ninguna lectura es de después del vencimiento, diez ventanas
 * de sorteos no cierran, o el servicio ya pidió un sorteo con su sello) sigue en el aire: nunca se decide sin prueba. Lo mismo un
 * ajeno sin número cuya búsqueda no se pudo cerrar. Con la firma ya vencida, la fila espera (`dejarEsperando`): se la vuelve a
 * mirar en una hora, o al cumplir sus tres días si es antes, y no en cada vuelta. A los tres días de su `max_time` se avisa una
 * vez (`sello-sin-decidir`), `/estado` la cuenta (`sellosSinDecidir`) y la alarma la mira una vez por hora (un ajeno sin número,
 * después del aviso, una vez por día: su búsqueda lee en todos los RPC).
 *
 * Nada de lo que se anota lleva la persona, la cuenta, un hash ni nada del pedido: solo motivos fijos.
 */
import { Account, Operation, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import deployments from "../../../../src/stellar/deployments.json";
import { type ConsultaSello, ERRORES, type EstadoSelloRepetido, type EstadoVivo, type Motivo, type PedidoSellar, SIN_SABER, aBase64url, deBase64url } from "../../../../src/llave/contrato-portero";
import { DIA_MS } from "../config";
import type { Cupos, Limites, Sql } from "../cupos";
import { ErrorDeRed } from "../red";
import { horaDeLaRonda } from "../sello-tarde";
import { Permisos, type SinPermiso, seCierraSinLaSala } from "../empresa/permisos";
import { INTENTOS_DE_PRUEBA, type Respuesta } from "../servicio";
import { controlEnVivo } from "./control-vivo";
import { hashesDelSobre } from "./crear";
import { comprobarFirmaDelSello } from "./firma-webauthn";
import type { FrenoDeSellar } from "./freno-por-hora";
import { FrenoPorHora, FrenoPorIp } from "./freno-por-hora";
import type { ContextoLlave, ManejadorLlave } from "./index-llave";
import {
  INCLUSION_INTERNA,
  type PedidoDeSelloLeido,
  claveDelNonce,
  type RazonDeSello,
  TOPE_RESTAURAR_PROPIA,
  TOPE_SELLO_EVENTO,
  TOPE_SELLO_LLAVE,
  leerPedidoDeSello,
  recursosDelSello,
  revisarInterna,
  separarArchivadas,
} from "./lista-blanca-sello";
import { CODIGO_DEL_VERIFICADOR } from "./lista-blanca-crear";
import { Personas } from "./personas";
import type { ConsultaLlave, EnvioLlave, LecturaDeEntradas, RedLlave, SimulacionLlave } from "./red-llave";
import { redDelPortero } from "./redes";
import { type FirmaDePermisoLeida, comprobarFirmaDePermiso, permisoUsable, reglaDeLaFirma } from "../../../../src/llave/permiso";
import { CODIGO_DEL_VERIFICADOR_DEL_PERMISO, permisoSeAtiende } from "./permiso-prendido";
import { personaVigente, sesionDe } from "./rutas-identidad";
import { type GrupoDeSelladoras, MARGEN_SELLADORA_S, type Selladora, type TurnosDeSobres, anotarPendiente, soltarPendiente } from "./selladoras";
import { claveDeLaInstancia, clavesDeLaVentana, juzgarHaciaAtras, juzgarVentana, siguienteDelContrato, sorteoDelSobre, ventanaHaciaAtras } from "./sorteo-sellado";
import { regaloParaElSello } from "./regalo-del-mes";
import { limitesDeTitular, llaveEnPausa, sellarPorHora } from "./topes-llave";
import { columnasOpcionalesQueFaltan } from "./tablas-llave";

/** Lo mínimo que le tiene que quedar a la firma al mandarla, en ledgers (409 `firma-vieja`). */
export const FIRMA_VIEJA_LEDGERS = 20;
/** La memoria del freno por dirección de las firmas que fallan, en la memoria del objeto: uno solo para todos. */
const fallosPorIp = new FrenoPorIp();
/**
 * Las cuentas del sello con alguna firma que falló en la última hora, en la memoria del objeto. Solo decide qué se le contesta a una
 * firma que falla: a la primera de una cuenta se le dice por qué.
 */
const fallosPorCuenta = new FrenoPorHora();
/**
 * Los pedidos cuya firma falló en la última hora, por su huella, en la memoria del objeto. Solo los que van a fallar siempre: la
 * misma entrada contra la misma llave guardada. Uno que falló por la sesión no se anota, porque con otra sesión puede valer.
 */
const pedidosFallidos = new FrenoPorHora();
/** Lo que hace idéntico a un pedido: la cuenta, la llamada, la entrada con su firma y si se la lee con el permiso por horas. */
const huellaDelPedido = (p: PedidoSellar, conPermiso: boolean): string => aBase64url(hash(JSON.stringify([p.cuenta, p.func, p.auth, conPermiso])));
/** Deja en cero los frenos de las firmas que fallan. Solo para las pruebas. */
export const reiniciarFrenosDeSellar = (): void => {
  fallosPorIp.reiniciar();
  fallosPorCuenta.reiniciar();
  pedidosFallidos.reiniciar();
};
/** Lo más que se acepta de vida de la firma, en ledgers (400 `vencimiento`). */
export const VENCIMIENTO_MAX_LEDGERS = 120;
/** Lo mínimo entre el cierre del último ledger y la ronda, en segundos (409 `ronda-cerca`). */
export const RONDA_CERCA_S = 50;
/** Cuánto vale la interna desde el cierre del último ledger, como mucho. */
export const VENTANA_SELLO_S = 60;
/** Lo que la interna deja antes de la ronda: el contrato pide 30 s entre el ledger y la ronda. */
export const ANTES_DE_LA_RONDA_S = 31;
/** Pasado `max_time` más esto en la hora de cierre de la red, un sello que ningún RPC tiene ya no puede entrar. */
export const MARGEN_DEVUELTO_S = 60;
/**
 * Sin la hora de cierre de ningún RPC, un sello que nadie tiene se decide recién un día después de su `max_time`, y por lo que se
 * lee en la red (el reloj del objeto solo dice cuándo mirar).
 */
export const RESPALDO_SIN_HORA_S = 24 * 3_600;
/** Lo que se guarda un sello que entró por fuera (`ajeno-por-ver`) esperando que se pida su sorteo. */
export const AJENO_POR_VER_MS = DIA_MS;
/** Pasado esto desde su `max_time`, una fila en el aire que no se pudo decidir se avisa (una vez) y se mira una vez por hora. */
export const SIN_DECIDIR_S = 3 * 24 * 3_600;
/** Cada cuánto se mira una fila que no se puede decidir: la que lleva tres días en el aire, o un ajeno sin número sin lectura. */
export const MIRAR_SIN_DECIDIR_MS = 3_600_000;
/**
 * Cada cuánto se mira un ajeno sin número que ya se avisó sin decidir (su mirada de después de los tres días): su búsqueda lee hasta
 * once veces en todos los RPC, y con más de 1.000 sorteos en el contrato, o alguno archivado, no cierra nunca.
 */
export const MIRAR_AJENO_AVISADO_MS = DIA_MS;
/** Cuántas ventanas de sorteos se leen, una tras otra, antes de dejar la fila para la vuelta siguiente. */
export const VENTANAS_DE_SORTEOS = 10;
/** Cuánto se guardan los sellos cerrados (la purga del contrato). */
export const PURGA_SELLOS_MS = 35 * DIA_MS;
/** Cuándo vuelve a pedir el sitio, con todas las selladoras tomadas. */
export const REINTENTAR_EN_MS = 3_000;
/** Cada cuánto pregunta la espera de fondo si el sello entró. */
export const ESPERA_ENTRE_CONSULTAS_MS = 2_000;
/** Lo más que dura la parte de los sellos de una vuelta de la alarma: lo que no alcanza queda para la siguiente. */
export const PRESUPUESTO_ALARMA_MS = 10_000;
/** Lo que puede tardar un envío a un RPC (su tope en `red-llave.ts`): la alarma reenvía un sobre solo si le queda eso. */
export const TIEMPO_DE_UN_ENVIO_MS = 8_000;
/** Cuántas filas en el aire mira cada vuelta de la alarma, de la que hace más que no se mira a la más reciente. */
export const FILAS_POR_VUELTA = 20;
/** La etiqueta del hash de un sello que entró por fuera antes de que el portero mandara nada (no hay transacción propia). */
export const ETIQUETA_AJENO = "tinkazo/llave/ajeno/v1";

/** Lo que el sello necesita del objeto. */
export interface DependenciasDeSellar {
  red: RedLlave;
  selladoras: GrupoDeSelladoras;
  /** El freno por persona y por conexión, en la memoria del objeto: uno solo para todos los pedidos. */
  freno: FrenoDeSellar;
  /** La interna firmada, envuelta en el aumento de comisión de la patrocinadora y firmado: el `envolver()` de hoy. */
  envolver(xdrInterna: string): Promise<string>;
  /** Se llama al dejar un sello en el aire: el objeto programa su alarma. */
  alQuedarEnElAire?: () => void;
  /** Cómo se espera entre una pregunta y otra a la red. Las pruebas pasan la suya. */
  esperar?: (ms: number) => Promise<void>;
  /** WebCrypto, para la firma de la passkey. Las pruebas pueden pasar la suya. */
  subtle?: SubtleCrypto;
}

const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });
const noPermitida = (razon: RazonDeSello): Respuesta => error("no-permitida", { razon });
const anotar = (c: Pick<ContextoLlave, "registrar">, datos: Record<string, string | number>): void => c.registrar?.("llave-sellar", datos);
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Cuánto se espera para volver a mirar una cuenta que todavía no muestra el permiso con el que se firmó: lo que se atrasa un nodo. */
export const OTRA_MIRADA_AL_PERMISO_MS = 2_000;
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** Un rechazo dentro del tramo que escribe: lanzarlo deshace todo lo escrito en el tramo. */
class Rechazo extends Error {
  constructor(readonly respuesta: Respuesta) {
    super("rechazo");
    this.name = "Rechazo";
  }
}

// ---------- la fila del sello ----------

export type EstadoDeFila = "reservado" | "enviado" | "ok" | "fallo" | "devuelto" | "ajeno-por-ver" | "ajeno";

export interface FilaDeSello {
  cuenta: string;
  nonce: string;
  persona: string;
  raiz: string;
  intencion: string;
  ronda: number;
  huella_lista: string;
  vence_ledger: number;
  max_time: number | null;
  selladora: string | null;
  secuencia: string | null;
  hash_interno: string | null;
  hash_externo: string | null;
  xdr_bump: string | null;
  estado: EstadoDeFila;
  sorteo: string | null;
  creado: number;
  actualizado: number;
  /** Si la interna llegó a un ledger (la red la tuvo, bien o mal): su secuencia quedó usada en la selladora. */
  entro: boolean;
  /**
   * La última vez (ms) que la alarma miró una fila que no se pudo decidir: una en el aire de más de tres días (la primera vez se
   * avisa) o un `ajeno-por-ver` sin número cuya lectura del contrato no sirvió. null si nunca.
   */
  revisado: number | null;
  /** El ledger en que la simulación vio el nonce ya usado (el ajeno sin sobre): la búsqueda de su sorteo lee después de él. */
  visto: number | null;
  /**
   * El contrato del sorteo al que apuntaba el pedido (la ruta solo acepta `seal` de ese): donde la búsqueda hacia atrás de un
   * ajeno sin sobre lee su sorteo, aunque la configuración ya apunte a otro. null en una fila de antes de guardarlo.
   */
  contrato: string | null;
  /** El evento de empresa que pagó este sello, o null. */
  evento: string | null;
}

/** Las columnas de `sellos_llave` que lee `deFila`, en orden. */
const NOMBRES_DE_COLUMNAS = [
  "cuenta",
  "nonce",
  "persona",
  "raiz",
  "intencion",
  "ronda",
  "huella_lista",
  "vence_ledger",
  "max_time",
  "selladora",
  "secuencia",
  "hash_interno",
  "hash_externo",
  "xdr_bump",
  "estado",
  "sorteo",
  "creado",
  "actualizado",
  "entro",
  "revisado",
  "visto",
  "contrato",
  "evento",
] as const;
const COLUMNAS = NOMBRES_DE_COLUMNAS.join(", ");

/**
 * Las columnas que lee `deFila` en esta base: las opcionales que no se pudieron sumar a una tabla de antes
 * (`columnasOpcionalesQueFaltan` de `tablas-llave.ts`) van vacías, así el cierre de lo ya reservado sigue sin ellas. Las rutas,
 * sin alguna, están apagadas.
 */
function columnas(sql: Sql): string {
  const faltan = columnasOpcionalesQueFaltan(sql);
  return faltan.size === 0 ? COLUMNAS : NOMBRES_DE_COLUMNAS.map((n) => (faltan.has(n) ? `NULL AS ${n}` : n)).join(", ");
}
const ESTADOS: readonly EstadoDeFila[] = ["reservado", "enviado", "ok", "fallo", "devuelto", "ajeno-por-ver", "ajeno"];

function deFila(f: Record<string, unknown>): FilaDeSello {
  const texto = (x: unknown): string | null => (typeof x === "string" ? x : null);
  const numero = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x));
  const estado = String(f.estado);
  return {
    cuenta: String(f.cuenta),
    nonce: String(f.nonce),
    persona: String(f.persona),
    raiz: String(f.raiz),
    intencion: String(f.intencion),
    ronda: Number(f.ronda),
    huella_lista: String(f.huella_lista),
    vence_ledger: Number(f.vence_ledger),
    max_time: numero(f.max_time),
    selladora: texto(f.selladora),
    secuencia: texto(f.secuencia),
    hash_interno: texto(f.hash_interno),
    hash_externo: texto(f.hash_externo),
    xdr_bump: texto(f.xdr_bump),
    // Un estado que no se conoce se lee como el más cerrado que no da nada: nunca como uno vivo.
    estado: (ESTADOS as readonly string[]).includes(estado) ? (estado as EstadoDeFila) : "fallo",
    sorteo: texto(f.sorteo),
    creado: Number(f.creado),
    actualizado: Number(f.actualizado),
    entro: Number(f.entro) === 1,
    revisado: numero(f.revisado),
    visto: numero(f.visto),
    contrato: texto(f.contrato),
    evento: texto(f.evento),
  };
}

export function filaDeSello(sql: Sql, cuenta: string, nonce: string): FilaDeSello | null {
  const f = sql.exec(`SELECT ${columnas(sql)} FROM sellos_llave WHERE cuenta = ? AND nonce = ?`, cuenta, nonce).toArray()[0];
  return f ? deFila(f) : null;
}

export function filaDelHash(sql: Sql, hash: string): FilaDeSello | null {
  const f = sql.exec(`SELECT ${columnas(sql)} FROM sellos_llave WHERE hash_interno = ?`, hash).toArray()[0];
  return f ? deFila(f) : null;
}

/** La fila viva con esta intención (la que el índice único no deja repetir), o null. */
function intencionViva(sql: Sql, intencion: string): FilaDeSello | null {
  const f = sql.exec(`SELECT ${columnas(sql)} FROM sellos_llave WHERE intencion = ? AND estado IN ('reservado','enviado','ok','ajeno-por-ver','ajeno') LIMIT 1`, intencion).toArray()[0];
  return f ? deFila(f) : null;
}

/** Si hay algún sello de la llave que la alarma tiene que mirar (en el aire o esperando su sorteo). Nunca lanza. */
export function haySellosPendientes(sql: Sql): boolean {
  try {
    return sql.exec("SELECT 1 AS n FROM sellos_llave WHERE estado IN ('reservado','enviado','ajeno-por-ver') LIMIT 1").toArray().length > 0;
  } catch {
    return false;
  }
}

/**
 * El estado de una fila como lo ve el sitio: `ajeno-por-ver` se ve como `ajeno`, y un `ok` cuyo número no se pudo leer de la
 * red se ve como `enviado` (el sitio sigue el hash en el RPC y lee el número él mismo): `ok` viaja siempre con su `sorteo`.
 */
function estadoParaElSitio(f: FilaDeSello): EstadoSelloRepetido {
  if (f.estado === "ajeno-por-ver") return "ajeno";
  if (f.estado === "ok" && f.sorteo === null) return "enviado";
  return f.estado;
}

/** Lo que contesta la ruta 8 por una fila que ya existe: su estado, su hash y su nonce, y el número del sorteo solo con `ok`. */
function respuestaDeFila(f: FilaDeSello): Respuesta {
  const estado = estadoParaElSitio(f);
  return { estado: 200, cuerpo: { estado, hash: f.hash_interno, nonce: f.nonce, ...(conNumero(estado) && f.sorteo !== null ? { sorteo: f.sorteo } : {}) } };
}

/** Con qué estados viaja el número del sorteo: `ok`, y `ajeno` si se leyó en el contrato el sorteo que dejó la entrada. */
const conNumero = (estado: string): boolean => estado === "ok" || estado === "ajeno";

/** 409 `en-curso` por la fila viva de otro nonce con la misma intención. */
function enCurso(f: FilaDeSello): Respuesta {
  const estado = estadoParaElSitio(f) as EstadoVivo;
  return error("en-curso", { nonce: f.nonce, hash: f.hash_interno, estado });
}

// ---------- la cuenta ----------

interface CuentaDeSello {
  persona: string;
  estado: string;
  credencial: string;
  pub: string;
  rpId: string;
}

export function cuentaDeSello(sql: Sql, cuenta: string): CuentaDeSello | null {
  const f = sql.exec("SELECT persona, estado, credencial, pub, rp_id FROM cuentas_llave WHERE cuenta = ?", cuenta).toArray()[0];
  return f ? { persona: String(f.persona), estado: String(f.estado), credencial: String(f.credencial), pub: String(f.pub), rpId: String(f.rp_id) } : null;
}

/** El rechazo por el estado de la cuenta, o null si puede sellar (activa). */
export function rechazoDeLaCuenta(cuenta: CuentaDeSello | null): Respuesta | null {
  if (!cuenta) return error("llave-desconocida");
  if (cuenta.estado === "perdida") return error("llave-perdida");
  if (cuenta.estado === "alterada") return error("cuenta-alterada");
  // Creando (todavía no existe en la red) o rechazada (nunca existió): no hay cuenta que selle.
  if (cuenta.estado !== "activa") return error("llave-desconocida");
  return null;
}

/** La persona dueña de una cuenta de la llave (en cualquier estado), o null: lo que mira el sorteo por el servicio. Nunca lanza. */
export function duenoDeLaCuenta(sql: Sql, cuenta: string): string | null {
  try {
    const f = sql.exec("SELECT persona FROM cuentas_llave WHERE cuenta = ?", cuenta).toArray()[0];
    return f ? String(f.persona) : null;
  } catch {
    return null;
  }
}

// ---------- la red ----------

export { claveDelNonce };

/** El número del sorteo que devolvió `seal` (un u64, en decimal), o null si no se lee. */
export function numeroDelSorteo(retorno: string | undefined): string | null {
  if (!retorno) return null;
  try {
    const v = xdr.ScVal.fromXdr(retorno, "base64");
    return v.type === "scvU64" && v.u64 >= 1n ? v.u64.toString() : null;
  } catch {
    return null;
  }
}

/** El hash del código del contrato del sorteo de la red (`wasmSha256` de `deployments.json`), o null. */
function codigoDelContrato(red: string): string | null {
  const d = (deployments as Record<string, { wasmSha256?: unknown } | undefined>)[red];
  return typeof d?.wasmSha256 === "string" && /^[0-9a-f]{64}$/.test(d.wasmSha256) ? d.wasmSha256 : null;
}

/** El hash (hex) del sello de una entrada que entró por fuera antes de que el portero mandara nada: no hay transacción propia. */
async function hashAjeno(cuenta: string, nonce: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ETIQUETA_AJENO}|${cuenta}|${nonce}`))));
}

/** La interna del sello: desde la selladora con la secuencia `actual + 1`, la llamada y la entrada tal cual, y sus datos. */
export function armarInterna(o: { passphrase: string; selladora: string; actual: bigint; func: xdr.HostFunction; entrada: xdr.SorobanAuthorizationEntry; maxTime: number; datos: xdr.SorobanTransactionData | null }): Transaction {
  const b = new TransactionBuilder(new Account(o.selladora, o.actual.toString()), { fee: String(INCLUSION_INTERNA), networkPassphrase: o.passphrase }).addOperation(
    Operation.invokeHostFunction({ func: o.func, auth: [o.entrada] }),
  );
  if (o.datos) b.setSorobanData(o.datos);
  return b.setTimebounds(0, o.maxTime).build();
}

/** Los datos de la simulación con los recursos que pone el portero. */
export function conRecursos(datos: string, recursos: number): xdr.SorobanTransactionData {
  const d = xdr.SorobanTransactionData.fromXdr(datos, "base64");
  return new xdr.SorobanTransactionData({ ext: d.ext, resources: d.resources, resourceFee: BigInt(recursos) });
}

/** Lo que contesta el sello ante una falla de la red antes de mandar: nada salió. */
function deRed(c: Pick<ContextoLlave, "registrar">, e: unknown, detalle: string): Respuesta {
  if (!(e instanceof ErrorDeRed)) throw e;
  anotar(c, { resultado: `red-${detalle}` });
  return error("red", { detalle });
}

/** La primera falla de una simulación que falló, por su encabezado: un error del contrato con su número, del nonce, de la autorización u otro. */
export function fallaDeLaSimulacion(detalle: string): { tipo: "contrato"; codigo: number } | { tipo: "nonce" } | { tipo: "autorizacion" } | { tipo: "otra" } {
  const m = /Error\((\w+), #?(\w+)\)/.exec(detalle);
  if (!m) return { tipo: "otra" };
  const [, tipo, codigo] = m;
  if (tipo === "Contract" && /^\d{1,9}$/.test(codigo ?? "")) return { tipo: "contrato", codigo: Number(codigo) };
  if (tipo === "Auth" && codigo === "ExistingValue") return { tipo: "nonce" };
  if (tipo === "Auth") return { tipo: "autorizacion" };
  return { tipo: "otra" };
}

/** Los números de error del contrato del sorteo (`contracts/raffle/src/lib.rs`): los de más arriba son de la cuenta o del verificador. */
const MAX_ERROR_DEL_SORTEO = 99;

// ---------- cerrar ----------

/** Lo que hace falta para cerrar un sello con lo que dijo la red. */
export interface DependenciasDeCerrar {
  sql: Sql;
  cupos: Cupos;
  red: Pick<RedLlave, "consultar" | "leerEnTodos" | "enviar">;
  reloj: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
  /** Se llama cuando entra el sello de un evento de empresa: hay que llevárselo a la sala. */
  alEntrar?: () => void;
}

/** Lo que dice la red del nonce de una entrada, leído en todos los RPC que contestan. */
interface LecturaDelNonce {
  /** Si cualquiera de los RPC que contestaron tiene la entrada del nonce: alguien mandó esa entrada y la red la tomó. */
  usado: boolean;
  /** El ledger más alto que leyeron: si pasó el vencimiento de la firma, la entrada ya no puede entrar. */
  ledger: number;
}

/**
 * El nonce de la entrada de una fila, leído en todos los RPC que contestan (`leerEnTodos`): usado si cualquiera tiene su entrada
 * (uno atrasado no la ve todavía), con el ledger más alto que leyeron. null si ninguno contestó: no se decide nada.
 */
async function leerNonce(d: Pick<DependenciasDeCerrar, "red">, f: Pick<FilaDeSello, "cuenta" | "nonce">, senal?: AbortSignal): Promise<LecturaDelNonce | null> {
  const clave = claveDelNonce(f.cuenta, f.nonce);
  try {
    // Un RPC que la tiene ya prueba que se usó: no se espera a los demás.
    const l = await d.red.leerEnTodos([clave], senal, { basta: (x) => x.entradas.has(clave) });
    return { usado: l.entradas.has(clave), ledger: l.ledger };
  } catch (e) {
    if (e instanceof ErrorDeRed) return null;
    throw e;
  }
}

/**
 * Si quedó sellado en el contrato un sorteo con la intención de la fila, con lecturas de después del vencimiento de su firma
 * (`sorteo-sellado.ts`): el número del sorteo, `{sellado: null}` si la ventana alcanza para negarlo, o null si ninguna lectura
 * sirve (o el sobre no dice qué número reservó). Una lectura que lo trae ya es prueba: no se espera a los demás RPC.
 */
async function leerSorteoSellado(d: Pick<DependenciasDeCerrar, "red">, f: Pick<FilaDeSello, "xdr_bump" | "intencion" | "vence_ledger">, senal?: AbortSignal): Promise<{ sellado: string | null } | null> {
  const reservado = f.xdr_bump ? sorteoDelSobre(f.xdr_bump) : null;
  if (!reservado) return null;
  // Una ventana tras otra, desde el número reservado, hasta que una cierre (o lo encuentre). Si las diez se llenan sin cerrar,
  // no se puede negar: null, y la fila sigue en el aire.
  let desde = reservado.id;
  for (let i = 0; i < VENTANAS_DE_SORTEOS; i++) {
    const claves = clavesDeLaVentana(reservado.contrato, desde);
    const juzgar = (l: LecturaDeEntradas) => juzgarVentana(l, claves, f.intencion, f.vence_ledger);
    let v: ReturnType<typeof juzgar>;
    try {
      v = juzgar(await d.red.leerEnTodos(claves, senal, { sirve: (x) => x.ledger > f.vence_ledger, basta: (x) => juzgar(x).sellado !== null }));
    } catch (e) {
      if (e instanceof ErrorDeRed) return null;
      throw e;
    }
    if (v.sellado !== null) return { sellado: v.sellado };
    if (v.completa) return { sellado: null };
    desde += BigInt(claves.length);
  }
  return null;
}

/**
 * El sorteo de un ajeno sin sobre (el que vio la simulación), buscado hacia atrás desde el `NextId` del contrato de su pedido (el
 * que guarda la fila: si el contrato se redespliega, el sorteo del tercero sigue en el de antes), con lecturas de después del ledger
 * en que la simulación vio el nonce usado (o, en una fila de antes, de después del vencimiento de la firma): el sorteo del tercero
 * se selló antes, así que esas lecturas lo ven. Una fila sin su contrato (de antes de guardarlo) no se busca. Las mismas ventanas
 * de 100 y el mismo tope de 10. Ningún sorteo viejo corta la búsqueda: el tope de vida de la firma (`VENCIMIENTO_MAX_LEDGERS`) se
 * mide al recibir el pedido, no al firmar, así que una firma con un vencimiento lejano pudo usarse mucho antes de llegar al
 * portero. La búsqueda cierra solo al llegar al número 1 con todas las ventanas leídas enteras. El número, `{sellado: null}` si
 * cierra sin él, o null si no cierra dentro del tope, si falta algún sorteo en la lectura, si el contrato no tiene ninguno, si la
 * fila no guarda su contrato o si ninguna lectura sirve: sin cerrar no se niega (un nonce usado prueba que una transacción con esa
 * entrada salió bien, y lo normal es que el sello haya entrado).
 */
async function buscarHaciaAtras(d: Pick<DependenciasDeCerrar, "red">, f: Pick<FilaDeSello, "visto" | "vence_ledger" | "intencion" | "contrato">, senal?: AbortSignal): Promise<{ sellado: string | null } | null> {
  const contrato = f.contrato;
  if (!contrato) return null;
  const despuesDe = f.visto ?? f.vence_ledger;
  const sirve = (x: LecturaDeEntradas): boolean => x.ledger > despuesDe;
  try {
    const instancia = claveDeLaInstancia(contrato);
    const siguiente = siguienteDelContrato(await d.red.leerEnTodos([instancia], senal, { sirve }), instancia);
    if (siguiente === null) return null;
    let desde = siguiente - 1n;
    // Si una ventana quedó a medias, ya no se puede negar: se sigue buscando solo para encontrarlo.
    let entera = true;
    for (let i = 0; i < VENTANAS_DE_SORTEOS; i++) {
      const ventana = ventanaHaciaAtras(contrato, desde);
      // Sin ningún sorteo en el contrato no hay nada leído que pruebe algo.
      if (ventana.claves.length === 0) return null;
      const juzgar = (l: LecturaDeEntradas) => juzgarHaciaAtras(l, ventana.claves, f.intencion, f.vence_ledger);
      const v = juzgar(await d.red.leerEnTodos(ventana.claves, senal, { sirve, basta: (x) => juzgar(x).sellado !== null }));
      if (v.sellado !== null) return { sellado: v.sellado };
      if (!v.entera) entera = false;
      if (ventana.llegaAlUno) return entera ? { sellado: null } : null;
      desde -= BigInt(ventana.claves.length);
    }
    return null;
  } catch (e) {
    if (e instanceof ErrorDeRed) return null;
    throw e;
  }
}

/**
 * Lo que se sabe de la entrada de una fila: usada (con el número del sorteo, si se lo leyó en el contrato), sin usar, o que la
 * firma venció pero el contrato no dijo si su sorteo está sellado (`usada: null`: la búsqueda no cerró o no se pudo leer).
 */
type UsoDeLaEntrada = { usada: true; sorteo: string | null } | { usada: false; vencida: boolean } | { usada: null };

/**
 * Si la entrada de una fila se usó. Mientras la firma vive (ninguna lectura del nonce pasa de `vence_ledger`), lo dice el nonce.
 * Pasado `vence_ledger` la entrada temporal del nonce desaparece aunque se haya usado, y la firma ya no puede entrar nunca más:
 * lo dice el sorteo en el contrato (`vencida`: no está sellado y la firma ya no puede entrar; `usada: null` si el contrato no lo
 * pudo decir). null si el nonce no se pudo leer.
 */
async function usoDeLaEntrada(d: Pick<DependenciasDeCerrar, "red">, f: FilaDeSello, senal?: AbortSignal): Promise<UsoDeLaEntrada | null> {
  const nonce = await leerNonce(d, f, senal);
  if (nonce === null) return null;
  if (nonce.usado) return { usada: true, sorteo: null };
  if (nonce.ledger <= f.vence_ledger) return { usada: false, vencida: false };
  const s = await leerSorteoSellado(d, f, senal);
  if (s === null) return { usada: null };
  return s.sellado !== null ? { usada: true, sorteo: s.sellado } : { usada: false, vencida: true };
}

/**
 * La fila de `hash`, si todavía está en el aire, queda como un sello que entró por fuera (la entrada se usó): `ajeno` con el número
 * de su sorteo si se lo leyó en el contrato (hay un sello y el derecho no vuelve nunca), o `ajeno-por-ver` sin él. La reserva, la
 * fila de `sellos_portero` y el derecho gastado quedan, para el sorteo de esa lista por el servicio. Su fila de `uso` se cierra sin
 * tocarlos: `fallo` con lo que cobró la red si la interna entró y falló, u `ok` sin costo si nunca entró. En un solo tramo.
 */
function pasarAAjeno(d: Pick<DependenciasDeCerrar, "sql">, hash: string, ahora: number, uso: { estado: "fallo" | "ok"; real: number | null }, sorteo: string | null = null): FilaDeSello | null {
  return d.sql.transaccion(() => {
    const f = filaDelHash(d.sql, hash);
    if (!f || (f.estado !== "reservado" && f.estado !== "enviado")) return f;
    d.sql.exec("UPDATE uso SET estado = ?, real = ? WHERE hash = ? AND estado IN ('reservado','enviado')", uso.estado, uso.real, hash);
    d.sql.exec(
      "UPDATE sellos_llave SET estado = ?, sorteo = ?, actualizado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')",
      sorteo === null ? "ajeno-por-ver" : "ajeno",
      sorteo,
      ahora,
      hash,
    );
    soltarPendiente(d.sql, hash, ahora);
    return filaDelHash(d.sql, hash);
  });
}

/** Lo que anota una fila que quedó como sello que entró por fuera (`pasarAAjeno`): `ajeno` o `ajeno-por-ver`, y desde dónde. */
function anotarAjeno(d: Pick<DependenciasDeCerrar, "registrar">, f: FilaDeSello | null, desde: string): void {
  if (f?.estado === "ajeno" || f?.estado === "ajeno-por-ver") d.registrar?.("llave-sellar", { resultado: f.estado, desde });
}

/** Los estados de una fila en el aire. */
type EnElAire = "reservado" | "enviado";
/** Lo que deshace la alarma con la hora de cierre de la red pasada: todo lo que sigue en el aire. */
const EN_EL_AIRE: readonly EnElAire[] = ["reservado", "enviado"];
/** Lo que deshace la ruta ante un rechazo limpio: solo lo que sigue sin mandar (la alarma pudo haberlo reenviado antes de su turno). */
const SIN_MANDAR: readonly EnElAire[] = ["reservado"];

/**
 * Deshace un sello que no entró ni puede entrar, en un solo tramo: su reserva vuelve (`Cupos.devolver`: el derecho, el cupo del
 * mes, lo guardado para el sorteo y la fila de `sellos_portero`), la fila queda `devuelto` y la selladora libre. Solo si la fila
 * de ese hash, releída en el mismo tramo, sigue en uno de los estados `desde`: si ya se cerró, o si la red ya la tomó y quien
 * deshace puede deshacer solo lo que sigue sin mandar, no toca nada y devuelve falso. Tampoco si el servicio ya pidió un sorteo
 * con este sello (`sellos_portero` lo nombra desde que se reservó, y un sorteo de la misma lista sellado por otra vía lo usa) o
 * la fila tiene su número: el sello está en uso, y devolverlo borraría lo guardado para ese sorteo y dejaría libre la intención
 * para pagar otro sello de la misma lista. Como no hay prueba de que este sello entró, no pasa a `ajeno`: sigue sin decidir, y a
 * los tres días se avisa (`sello-sin-decidir`).
 */
export function devolverSello(sql: Sql, cupos: Cupos, hash: string, ahora: number, desde: readonly EnElAire[]): boolean {
  return sql.transaccion(() => {
    const f = filaDelHash(sql, hash);
    if (!f || !(desde as readonly string[]).includes(f.estado)) return false;
    if (f.sorteo !== null || cupos.sorteoDelSello(hash)) return false;
    cupos.devolver(hash, ahora);
    sql.exec("UPDATE sellos_llave SET estado = 'devuelto', actualizado = ? WHERE hash_interno = ? AND estado = ?", ahora, hash, f.estado);
    soltarPendiente(sql, hash, ahora);
    return true;
  });
}

/**
 * Cierra la fila de `hash` con lo que dijo la red (SUCCESS o FAILED; NOT_FOUND no cierra nada). SUCCESS: `ok` con el número del
 * sorteo (si la meta no lo trae, `ok` sin número: el sitio lo lee). FAILED: la selladora queda libre (la interna entró) y se mira
 * el nonce de la entrada: usado por otro, `ajeno-por-ver` (o `ajeno`, si se leyó en el contrato el número de su sorteo); sin usar,
 * `fallo` como hoy (su fila de `uso` en `fallo` y lo guardado para el sorteo suelto), y queda para que la alarma pruebe si entró
 * tarde. Si el nonce no se pudo leer, la fila sigue en el aire y se decide en la vuelta siguiente. Devuelve la fila como quedó.
 */
export async function cerrarConLaRed(d: DependenciasDeCerrar, hash: string, q: ConsultaLlave, senal?: AbortSignal): Promise<FilaDeSello | null> {
  if (q.status === "SUCCESS") {
    const sorteo = numeroDelSorteo(q.retorno);
    const ahora = d.reloj();
    const quedo = d.sql.transaccion(() => {
      const f = filaDelHash(d.sql, hash);
      if (!f || (f.estado !== "reservado" && f.estado !== "enviado")) return f;
      d.cupos.cerrar(hash, "ok", q.feeCharged ?? null);
      d.sql.exec("UPDATE sellos_llave SET estado = 'ok', sorteo = ?, entro = 1, actualizado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')", sorteo, ahora, hash);
      soltarPendiente(d.sql, hash, ahora);
      return filaDelHash(d.sql, hash);
    });
    if (quedo?.estado === "ok") d.registrar?.("llave-sellar", { resultado: sorteo === null ? "ok-sin-numero" : "ok" });
    if (quedo?.estado === "ok" && quedo.evento !== null) d.alEntrar?.();
    return quedo;
  }
  if (q.status !== "FAILED") return filaDelHash(d.sql, hash);
  const f = filaDelHash(d.sql, hash);
  if (!f || (f.estado !== "reservado" && f.estado !== "enviado")) return f;
  // Entró: la secuencia de la selladora ya avanzó, así que queda libre aunque el resto se decida después. En el mismo tramo queda
  // anotado que entró, para que la secuencia del sello siguiente la cuente (`ultimaSecuenciaUsada`) pase lo que pase con la fila.
  d.sql.transaccion(() => {
    d.sql.exec("UPDATE sellos_llave SET entro = 1 WHERE hash_interno = ? AND estado IN ('reservado','enviado')", hash);
    soltarPendiente(d.sql, hash, d.reloj());
  });
  // Si la entrada se usó por fuera (el nonce mientras la firma vive, el sorteo en el contrato después): `ajeno` con el número si se
  // lo leyó, `ajeno-por-ver` sin él. Si no, `fallo` como en la base. Sin ninguna lectura que sirva, sigue en el aire.
  const uso = await usoDeLaEntrada(d, f, senal);
  if (uso === null || uso.usada === null) return filaDelHash(d.sql, hash);
  const ahora = d.reloj();
  if (uso.usada) {
    const quedo = pasarAAjeno(d, hash, ahora, { estado: "fallo", real: q.feeCharged ?? null }, uso.sorteo);
    anotarAjeno(d, quedo, "fallo");
    if (quedo?.estado === "ajeno" && quedo.evento !== null) d.alEntrar?.();
    return quedo;
  }
  const quedo = d.sql.transaccion(() => {
    const g = filaDelHash(d.sql, hash);
    if (!g || (g.estado !== "reservado" && g.estado !== "enviado")) return g;
    d.cupos.cerrar(hash, "fallo", q.feeCharged ?? null);
    d.sql.exec("UPDATE sellos_llave SET estado = 'fallo', actualizado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')", ahora, hash);
    // Que la alarma pruebe si entró tarde, con la regla de la llave (`devolverSiEntroTarde` en `servicio.ts`).
    d.cupos.anotarSinProbar(hash, g.cuenta, ahora, INTENTOS_DE_PRUEBA);
    return filaDelHash(d.sql, hash);
  });
  if (quedo?.estado === "fallo") d.registrar?.("llave-sellar", { resultado: "fallo" });
  return quedo;
}

/**
 * La espera de un sello mandado, con la selladora retenida: pregunta cada dos segundos hasta que la red lo cierra, o hasta que
 * pasa su `max_time` más el margen de la selladora. Con un tope de vueltas por si el reloj no avanza. Nunca lanza: lo que no
 * termine acá lo termina la alarma.
 */
async function esperarSello(d: DependenciasDeCerrar, esperar: (ms: number) => Promise<void>, hash: string, maxTime: number): Promise<void> {
  const vueltas = Math.ceil(((VENTANA_SELLO_S + MARGEN_SELLADORA_S) * 1000) / ESPERA_ENTRE_CONSULTAS_MS) + 1;
  try {
    for (let i = 0; i < vueltas; i++) {
      await esperar(ESPERA_ENTRE_CONSULTAS_MS);
      if (Math.floor(d.reloj() / 1000) > maxTime + MARGEN_SELLADORA_S) return;
      let q: ConsultaLlave;
      try {
        q = await d.red.consultar(hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      const f = await cerrarConLaRed(d, hash, q);
      if (!f || (f.estado !== "reservado" && f.estado !== "enviado")) return;
    }
  } catch (e) {
    d.registrar?.("error-interno", { donde: "sellar-espera", error: e instanceof Error ? e.name : "desconocido" });
  }
}

// ---------- la alarma ----------

export interface DependenciasDeTerminarSellos extends DependenciasDeCerrar {
  /** Lo más que dura la parte de los sellos (por defecto `PRESUPUESTO_ALARMA_MS`). */
  presupuestoMs?: number;
  /**
   * Los turnos de los sobres del grupo de selladoras de la ruta (`GrupoDeSelladoras.turnos`): la alarma no reenvía un sobre que
   * la ruta está decidiendo si deshace. Sin grupo armado en este objeto no hay ruta en curso, y se reenvía sin turnos.
   */
  turnos?: TurnosDeSobres;
}

/**
 * La parte de la alarma que termina los sellos de la llave, con una hora límite por vuelta que cortan también las consultas a la
 * red, y las filas rotando por la última vez que se miraron, en este orden:
 *  - la purga de los cerrados de más de 35 días;
 *  - cada uno en el aire (primero, porque tienen la plata reservada): a todos los RPC, por el hash de su interna. Entró:
 *    `cerrarConLaRed`. Nadie lo tiene y la hora de cierre de la red ya pasó su `max_time` más `MARGEN_DEVUELTO_S`: no puede
 *    entrar, y se deshace (`devuelto`, también si estaba `enviado`), salvo que la entrada se haya usado (`usoDeLaEntrada`: `ajeno`
 *    con el número del sorteo si se lo leyó en el contrato, `ajeno-por-ver` sin él). Sin esa hora, pasado un día de su `max_time`,
 *    lo mismo con la firma ya vencida, y con la firma viva espera. Sin ninguna lectura que sirva, no se decide nada. Todavía puede
 *    entrar y la red nunca lo tomó: se reenvía el mismo sobre, releyendo su fila justo antes de mandarlo. Un RPC que no contesta
 *    no decide nada;
 *  - los `ajeno-por-ver`: sin red, todos los que tienen el sorteo ya pedido por el servicio o su número leído en el contrato
 *    quedan `ajeno` (el derecho no vuelve), aunque se los haya mirado hace poco; con red y con lo que quede de la vuelta, los sin
 *    número que cumplieron 24 horas: el contrato decide (aparece: `ajeno`; la búsqueda cierra sin él: el derecho vuelve y queda
 *    `devuelto`, salvo que mientras tanto el servicio haya pedido su sorteo, y entonces `ajeno`; no cierra o sin lectura: una hora
 *    después, y desde el aviso de los tres días, un día después).
 * Devuelve cuándo hace falta volver (ms), o null si no queda nada que mirar.
 */
export async function terminarSellos(d: DependenciasDeTerminarSellos): Promise<number | null> {
  const inicio = d.reloj();
  const limite = inicio + (d.presupuestoMs ?? PRESUPUESTO_ALARMA_MS);
  const restante = (): number => limite - d.reloj();
  d.sql.exec("DELETE FROM sellos_llave WHERE creado < ? AND estado NOT IN ('reservado','enviado','ajeno-por-ver')", inicio - PURGA_SELLOS_MS);
  // Primero las filas en el aire, que tienen la plata reservada. Los `ajeno-por-ver` van después, con lo que quede de la vuelta: su
  // búsqueda en el contrato puede leer hasta diez ventanas en todos los RPC, y con un RPC lento se comería la hora límite.
  // Una fila en el aire tiene `revisado` si espera: lleva tres días sin poder decidirse, o la firma venció y la vuelta no pudo
  // cerrarla (`dejarEsperando`). Las que todavía no les toca (`mirarDeNuevo`: una hora, o al cumplir sus tres días si es antes)
  // quedan afuera, y las demás van de la que hace más que no se mira a la más reciente. Así las que esperan no tapan a las nuevas.
  const filas = d.sql
    .exec(
      [
        `SELECT ${columnas(d.sql)} FROM sellos_llave WHERE estado IN ('reservado','enviado')`,
        `AND (revisado IS NULL OR revisado <= ? OR (revisado < ${UMBRAL_SQL} AND ? >= ${UMBRAL_SQL}))`,
        `ORDER BY COALESCE(revisado, actualizado), creado LIMIT ${FILAS_POR_VUELTA}`,
      ].join(" "),
      inicio - MIRAR_SIN_DECIDIR_MS,
      inicio,
    )
    .toArray()
    .map(deFila);
  for (const f of filas) {
    if (restante() <= 0) break;
    const hash = f.hash_interno;
    if (!hash) continue;
    // Una fila que espera se mira cuando le toca (`mirarDeNuevo`), y la primera vez después de sus tres días se avisa.
    if (f.revisado !== null && mirarDeNuevo(f, inicio) > inicio) continue;
    if (sinDecidir(f, inicio)) {
      avisarSinDecidir(d, f, inicio);
      d.sql.exec("UPDATE sellos_llave SET revisado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')", inicio, hash);
    }
    // Mirada ahora: pasa al final de la fila de la vuelta siguiente.
    d.sql.exec("UPDATE sellos_llave SET actualizado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')", d.reloj(), hash);
    let q: ConsultaLlave;
    try {
      q = await d.red.consultar(hash, AbortSignal.timeout(Math.max(1, restante())));
    } catch (e) {
      if (e instanceof ErrorDeRed || e instanceof RangeError) continue;
      throw e;
    }
    if (q.status !== "NOT_FOUND") {
      await cerrarConLaRed(d, hash, q, AbortSignal.timeout(Math.max(1, restante())));
      continue;
    }
    const maxTime = maxTimeDe(f);
    if (q.cierreS === undefined && Math.floor(d.reloj() / 1000) > maxTime + RESPALDO_SIN_HORA_S) {
      // Sin la hora de cierre de ningún RPC, el reloj del objeto solo dice cuándo mirar: decide lo que se lee en la red. Usada, la
      // entrada, `ajeno` (con el número de su sorteo) o `ajeno-por-ver`. Sin usar y con la firma vencida (el contrato no tiene su
      // sorteo), no entró ni puede entrar: se deshace como en la base. Con la firma viva, espera. Sin ninguna lectura que sirva, no
      // se decide nada.
      const uso = await usoDeLaEntrada(d, f, AbortSignal.timeout(Math.max(1, restante())));
      if (uso === null) continue;
      const ahora = d.reloj();
      if (uso.usada === null) {
        // La firma venció y el contrato no dijo si su sorteo está sellado: espera.
        dejarEsperando(d.sql, hash, inicio);
      } else if (uso.usada) {
        anotarAjeno(d, pasarAAjeno(d, hash, ahora, { estado: "ok", real: 0 }, uso.sorteo), "sin-entrar");
      } else if (uso.vencida) {
        if (devolverSello(d.sql, d.cupos, hash, ahora, EN_EL_AIRE)) d.registrar?.("llave-sellar", { resultado: "vencido-sin-hora" });
        // El servicio ya pidió un sorteo con su sello: no se devuelve, y espera.
        else dejarEsperando(d.sql, hash, inicio);
      }
      continue;
    }
    if (q.cierreS !== undefined && q.cierreS > maxTime + MARGEN_DEVUELTO_S) {
      const uso = await usoDeLaEntrada(d, f, AbortSignal.timeout(Math.max(1, restante())));
      if (uso === null) continue;
      const ahora = d.reloj();
      if (uso.usada === null) {
        // La firma venció y el contrato no dijo si su sorteo está sellado: espera.
        dejarEsperando(d.sql, hash, inicio);
      } else if (uso.usada) {
        anotarAjeno(d, pasarAAjeno(d, hash, ahora, { estado: "ok", real: 0 }, uso.sorteo), "sin-entrar");
      } else if (uso.vencida) {
        // Solo con la firma vencida y sin su sorteo en el contrato. Con la firma viva, un tercero todavía podría meter la entrada en
        // otra transacción: se espera a la vuelta siguiente. Si el servicio ya pidió un sorteo con su sello, no se devuelve: espera.
        if (devolverSello(d.sql, d.cupos, hash, ahora, EN_EL_AIRE)) d.registrar?.("llave-sellar", { resultado: "vencido-sin-aparecer" });
        else dejarEsperando(d.sql, hash, inicio);
      }
      continue;
    }
    // Todavía puede entrar y la red nunca dijo que lo tenía: el mismo sobre otra vez (mismo hash, nunca otro sello). El envío no
    // se puede cortar a mitad: solo si queda en la vuelta el tiempo de un pedido entero.
    // Con los turnos de la ruta: si la ruta está decidiendo si deshace este sobre, no se reenvía. Y la lectura de arriba ya es
    // vieja (la ruta pudo deshacerlo mientras se consultaba): justo antes de mandar, en el mismo tramo y sin esperas en el medio,
    // se relee la fila, que tiene que seguir reservada con el mismo sobre.
    if (f.estado === "reservado" && f.xdr_bump && q.cierreS !== undefined && q.cierreS < maxTime && restante() > TIEMPO_DE_UN_ENVIO_MS) {
      const sobre = f.xdr_bump;
      const sigue = (): boolean => {
        const g = filaDelHash(d.sql, hash);
        return g !== null && g.estado === "reservado" && g.xdr_bump === sobre;
      };
      const reenvio = async (): Promise<void> => {
        const e = await d.red.enviar(sobre);
        if (e.status === "PENDING" || e.status === "DUPLICATE") marcarEnviado(d, hash);
      };
      try {
        if (d.turnos) await d.turnos.reenviar(hash, sigue, reenvio);
        else if (sigue()) await reenvio();
      } catch (e) {
        if (!(e instanceof ErrorDeRed)) throw e;
      }
    }
  }
  // Los `ajeno-por-ver`, después. Primero, sin red ni hora límite, los que ya tienen su sorteo: con su número leído en el contrato,
  // o con el sorteo pedido por el servicio (la entrada se usó: hay un sello). Quedan `ajeno` y el derecho no vuelve: devolverlo
  // dejaría libre la intención para pagar otro sello de la misma lista. La consulta trae solo esos (con número, o con lo guardado
  // para su sorteo ya usado por un `draw` que no se devolvió: lo que mira `Cupos.sorteoDelSello`, que igual lo confirma), así que
  // no recorre los que esperan.
  const conSorteo = d.sql
    .exec(
      [
        "SELECT s.hash_interno AS hash, s.sorteo AS sorteo FROM sellos_llave s WHERE s.estado = 'ajeno-por-ver' AND s.hash_interno IS NOT NULL",
        "AND (s.sorteo IS NOT NULL OR EXISTS (SELECT 1 FROM reserva r JOIN uso u ON u.hash = r.usada WHERE r.hash = s.hash_interno AND u.metodo = 'draw' AND u.estado <> 'devuelto'))",
      ].join(" "),
    )
    .toArray();
  for (const a of conSorteo) {
    const hash = String(a.hash);
    if (typeof a.sorteo !== "string" && !d.cupos.sorteoDelSello(hash)) continue;
    d.sql.exec("UPDATE sellos_llave SET estado = 'ajeno', actualizado = ? WHERE hash_interno = ? AND estado = 'ajeno-por-ver'", inicio, hash);
    d.registrar?.("llave-sellar", { resultado: "ajeno" });
  }
  // Después, con red y con lo que quede de la vuelta, los sin número que ya cumplieron sus 24 horas, de la que hace más que no se
  // mira a la más reciente. Los más jóvenes y los que se miraron hace poco sin poder decidirse (una hora, o un día si ya se avisó)
  // quedan fuera de la consulta: así no ocupan los lugares de los que toca mirar.
  const ajenas = d.sql
    .exec(
      [
        `SELECT ${columnas(d.sql)} FROM sellos_llave WHERE estado = 'ajeno-por-ver' AND sorteo IS NULL AND hash_interno IS NOT NULL AND actualizado <= ?`,
        // `mirarDeNuevo`, en la consulta: ya avisada (la última mirada fue desde sus tres días), un día; si no, una hora, o al
        // cumplir sus tres días si es antes.
        `AND (revisado IS NULL OR (revisado >= ${UMBRAL_SQL} AND revisado <= ?) OR (revisado < ${UMBRAL_SQL} AND (revisado <= ? OR ? >= ${UMBRAL_SQL})))`,
        "ORDER BY COALESCE(revisado, actualizado) LIMIT 50",
      ].join(" "),
      inicio - AJENO_POR_VER_MS,
      inicio - MIRAR_AJENO_AVISADO_MS,
      inicio - MIRAR_SIN_DECIDIR_MS,
      inicio,
    )
    .toArray()
    .map(deFila);
  for (const f of ajenas) {
    if (restante() <= 0) break;
    const hash = f.hash_interno;
    if (!hash || mirarDeNuevo(f, inicio) > inicio) continue;
    // Antes de devolver, el sorteo en el contrato. Con sobre, hacia adelante desde el número que reservó la simulación. Sin sobre
    // (el ajeno que vio la simulación), hacia atrás desde el `NextId`. Si aparece, `ajeno` sin devolver. Si la búsqueda cierra sin
    // él, se devuelve. Si no cierra o ninguna lectura sirve, se vuelve a mirar en una hora, y después del aviso de los tres días,
    // en un día.
    avisarSinDecidir(d, f, inicio);
    d.sql.exec("UPDATE sellos_llave SET revisado = ? WHERE hash_interno = ? AND estado = 'ajeno-por-ver'", inicio, hash);
    const senal = AbortSignal.timeout(Math.max(1, restante()));
    const s = f.xdr_bump ? await leerSorteoSellado(d, f, senal) : await buscarHaciaAtras(d, f, senal);
    if (s === null) continue;
    if (s.sellado !== null) {
      d.sql.exec("UPDATE sellos_llave SET estado = 'ajeno', sorteo = ?, actualizado = ? WHERE hash_interno = ? AND estado = 'ajeno-por-ver'", s.sellado, d.reloj(), hash);
      d.registrar?.("llave-sellar", { resultado: "ajeno", desde: "contrato" });
      continue;
    }
    // La búsqueda pudo durar toda la vuelta, y mientras tanto el servicio pudo pedir el sorteo de esa lista con este sello (o la
    // fila tomó su número). Por eso se relee todo en el mismo tramo que devuelve: con el sello en uso queda `ajeno`, y el derecho
    // no vuelve.
    const quedo = d.sql.transaccion((): "nada" | "ajeno" | "devuelto" => {
      const g = filaDelHash(d.sql, hash);
      if (!g || g.estado !== "ajeno-por-ver") return "nada";
      if (g.sorteo !== null || d.cupos.sorteoDelSello(hash)) {
        d.sql.exec("UPDATE sellos_llave SET estado = 'ajeno', actualizado = ? WHERE hash_interno = ? AND estado = 'ajeno-por-ver'", inicio, hash);
        return "ajeno";
      }
      d.cupos.devolver(hash, inicio);
      d.sql.exec("UPDATE sellos_llave SET estado = 'devuelto', actualizado = ? WHERE hash_interno = ? AND estado = 'ajeno-por-ver'", inicio, hash);
      return "devuelto";
    });
    if (quedo === "ajeno") d.registrar?.("llave-sellar", { resultado: "ajeno", desde: "servicio" });
    else if (quedo === "devuelto") d.registrar?.("llave-sellar", { resultado: "ajeno-sin-sorteo" });
  }
  return proximaVuelta(d.sql, d.reloj());
}

/** El `max_time` de una fila, o el de su creación más la ventana si no lo tiene. */
const maxTimeDe = (f: Pick<FilaDeSello, "max_time" | "creado">): number => f.max_time ?? Math.floor(f.creado / 1000) + VENTANA_SELLO_S;

/**
 * Desde cuándo (ms) una fila cuenta como sin decidir: el primer momento pasados `SIN_DECIDIR_S` de su `max_time`. Su primera
 * mirada desde ahí avisa, y una `revisado` desde ahí es de una fila ya avisada.
 */
const umbralSinDecidir = (f: Pick<FilaDeSello, "max_time" | "creado">): number => (maxTimeDe(f) + SIN_DECIDIR_S + 1) * 1000;

/** `umbralSinDecidir` en SQL, para las consultas de la alarma (las constantes van escritas: son números de este módulo). */
const UMBRAL_SQL = `((COALESCE(max_time, creado / 1000 + ${VENTANA_SELLO_S}) + ${SIN_DECIDIR_S + 1}) * 1000)`;

/** Si una fila en el aire lleva más de `SIN_DECIDIR_S` desde su `max_time`: no se pudo decidir y se mira una vez por hora. */
const sinDecidir = (f: Pick<FilaDeSello, "max_time" | "creado">, ahora: number): boolean => ahora >= umbralSinDecidir(f);

/**
 * Una fila en el aire con la firma ya vencida que la vuelta no pudo cerrar (el contrato no dijo si su sorteo está sellado, o el
 * servicio ya pidió un sorteo con su sello y no se puede devolver) no va a cambiar en la vuelta siguiente: queda esperando. Con
 * `revisado`, se la vuelve a mirar en una hora (`mirarDeNuevo`), o al cumplir sus tres días si es antes, para avisar a tiempo.
 */
function dejarEsperando(sql: Sql, hash: string, inicio: number): void {
  sql.exec("UPDATE sellos_llave SET revisado = ? WHERE hash_interno = ? AND estado IN ('reservado','enviado')", inicio, hash);
}

/**
 * El aviso de una fila sin decidir (en el aire, o un ajeno sin número), una sola vez: la primera vez que se la mira después de
 * los tres días de su `max_time` (la mirada anterior, si hubo, fue antes de ese momento). Solo los días: nada de la fila.
 */
function avisarSinDecidir(d: Pick<DependenciasDeCerrar, "registrar">, f: Pick<FilaDeSello, "max_time" | "creado" | "revisado">, ahora: number): void {
  const umbral = umbralSinDecidir(f);
  if (ahora >= umbral && (f.revisado === null || f.revisado < umbral)) d.registrar?.("sello-sin-decidir", { dias: Math.floor((Math.floor(ahora / 1000) - maxTimeDe(f)) / 86_400) });
}

/**
 * Cuándo se vuelve a mirar una fila que espera: ya si la vuelta no alcanzó a mirarla nunca (sin `revisado`: la hora límite se
 * acabó antes, o no entró entre las que se miran por vuelta). Mirada antes de sus tres días, una hora después, o al cumplirlos si
 * es antes, para avisar a tiempo. Ya avisada, una hora después (un ajeno sin número, un día). Las consultas de `terminarSellos`
 * dicen lo mismo en SQL.
 */
function mirarDeNuevo(f: Pick<FilaDeSello, "estado" | "revisado" | "max_time" | "creado">, ahora: number): number {
  if (f.revisado === null) return ahora;
  const umbral = umbralSinDecidir(f);
  if (f.revisado < umbral) return Math.max(ahora, Math.min(f.revisado + MIRAR_SIN_DECIDIR_MS, umbral));
  return Math.max(ahora, f.revisado + (f.estado === "ajeno-por-ver" ? MIRAR_AJENO_AVISADO_MS : MIRAR_SIN_DECIDIR_MS));
}

/**
 * Cuándo vuelve la alarma de los sellos (ms), o null si no queda nada que mirar. Una fila en el aire que todavía se puede
 * decidir, ya. Las que esperan (no se pudieron decidir), cuando les toca (`mirarDeNuevo`): en una hora, o al cumplir sus tres días
 * si es antes. Un `ajeno-por-ver` sin número, a las 24 horas, y si ya pasaron y su lectura no sirvió, igual, y una vez por día
 * después del aviso de los tres días.
 */
function proximaVuelta(sql: Sql, ahora: number): number | null {
  let proxima: number | null = null;
  const antes = (t: number): void => {
    proxima = proxima === null ? t : Math.min(proxima, t);
  };
  for (const f of sql.exec(`SELECT ${columnas(sql)} FROM sellos_llave WHERE estado IN ('reservado','enviado','ajeno-por-ver')`).toArray().map(deFila)) {
    // Sin hash ninguna vuelta la puede mirar (las dos la saltan): volver por ella sería girar sin hacer nada. Igual cuenta en
    // `sellosSinDecidir` a sus tres días, para quien opera.
    if (!f.hash_interno) continue;
    if (f.estado === "ajeno-por-ver") {
      // Con su número, pasa a `ajeno` en la vuelta siguiente (`pasarAAjeno` ya la deja así: es por si quedara alguna).
      if (f.sorteo !== null) {
        antes(ahora);
        continue;
      }
      const a24 = f.actualizado + AJENO_POR_VER_MS;
      antes(a24 > ahora ? a24 : mirarDeNuevo(f, ahora));
    } else if (f.revisado !== null || sinDecidir(f, ahora)) antes(mirarDeNuevo(f, ahora));
    else antes(ahora);
  }
  return proxima;
}

/**
 * Cuántas filas llevan más de tres días desde su `max_time` sin poder decidirse (para `/estado`): en el aire, o ajenas sin número
 * cuya búsqueda no cerró. Nunca lanza.
 */
export function sellosSinDecidir(sql: Sql, ahora: number): number {
  try {
    return sql
      .exec(`SELECT ${columnas(sql)} FROM sellos_llave WHERE estado IN ('reservado','enviado') OR (estado = 'ajeno-por-ver' AND sorteo IS NULL)`)
      .toArray()
      .map(deFila)
      .filter((f) => sinDecidir(f, ahora)).length;
  } catch {
    return 0;
  }
}

/** La red tomó el sobre: la fila de `uso` y la del sello pasan a `enviado`. */
function marcarEnviado(d: Pick<DependenciasDeCerrar, "sql" | "cupos" | "reloj">, hash: string): void {
  d.cupos.marcarEnviado(hash);
  d.sql.exec("UPDATE sellos_llave SET estado = 'enviado', actualizado = ? WHERE hash_interno = ? AND estado = 'reservado'", d.reloj(), hash);
}

// ---------- la ruta 8 ----------

/** Lo que se sabe del pedido al tomar una selladora. */
interface Sello {
  c: ContextoLlave;
  d: DependenciasDeSellar;
  s: PedidoDeSelloLeido;
  persona: string;
  /** La hora de cierre de la red (segundos) con que se armó: la del último ledger, o la del objeto si el RPC no la dio. */
  cierreS: number;
  horaRonda: number;
  lim: Limites;
  contrato: string;
  codigoContrato: string;
  /** Quién comprueba la firma en la red: el verificador de la passkey o, con el permiso por horas, el de la llave del navegador. */
  verificador: { contrato: string; codigo: string };
  /** El evento de empresa que lo paga, o null. */
  evento: string | null;
}

/** 8. Sellar con la llave (ver el comentario del archivo). */
export const sellar: ManejadorLlave = async (p, c) => {
  const pedido = p.pedido as PedidoSellar;
  const contrato = c.cfg.contractId;
  const codigoContrato = codigoDelContrato(c.cfg.red);
  if (!contrato || !codigoContrato) {
    c.registrar?.("error-config", { faltaLlave: "sellar-contrato" });
    return error("interno");
  }
  // a. La forma.
  const l = leerPedidoDeSello(pedido, { contrato });
  if (!l.ok) {
    anotar(c, { resultado: l.motivo === "forma" ? "forma" : `no-permitida-${l.razon}` });
    return l.motivo === "forma" ? error("forma") : noPermitida(l.razon);
  }
  const s = l.sello;
  // c. El mismo pedido otra vez: su estado, sin gastar nada. Uno devuelto sigue como uno nuevo, bajo la misma fila.
  const previa = filaDeSello(c.sql, s.cuenta, s.nonce);
  if (previa && previa.raiz !== s.raiz) {
    anotar(c, { resultado: "nonce-repetido" });
    return error("nonce-repetido");
  }
  if (previa && previa.estado !== "devuelto") {
    anotar(c, { resultado: "repetido" });
    return respuestaDeFila(previa);
  }
  const ajuste = (k: string) => c.cupos.ajuste(k);
  if (llaveEnPausa(ajuste)) return error("apagado", { detalle: "pausa" });
  // Desde acá hace falta lo del objeto: la red, las selladoras y el sobre. La configuración prendida no debería dejarlo afuera.
  const d = c.sellar;
  if (!d) {
    c.registrar?.("error-config", { faltaLlave: "sellar" });
    return error("interno");
  }
  // Con el permiso por horas prendido, una firma que nombra una regla que no es la 0 se comprueba como lo que es.
  const conPermiso = permisoSeAtiende(c) ? reglaDeLaFirma(s.entrada) !== null : false;
  // Con la conexión en su tope de firmas que fallan, el pedido idéntico a uno que ya falló no se comprueba otra vez: va a fallar
  // igual. Cualquier otro sigue, porque puede ser una firma buena.
  const topeDeFallos = sellarPorHora(ajuste).grupo;
  const conexionLlena = fallosPorIp.lleno(p.ip, topeDeFallos, c.reloj());
  const yaFallo = conexionLlena === null ? null : pedidosFallidos.lleno(huellaDelPedido(pedido, conPermiso), 1, c.reloj());
  if (conexionLlena !== null && yaFallo !== null) {
    anotar(c, { resultado: "freno-ip" });
    return error("ip", { reintentarEn: Math.min(conexionLlena, yaFallo) });
  }
  // b. La cuenta y su persona.
  const cuenta = cuentaDeSello(c.sql, s.cuenta);
  const rechazo = rechazoDeLaCuenta(cuenta);
  if (rechazo || !cuenta) {
    anotar(c, { resultado: String(rechazo?.cuerpo.motivo ?? "llave-desconocida") });
    return rechazo ?? error("llave-desconocida");
  }
  const personas = new Personas(c.sql, c.cupos);
  if ((personas.leer(cuenta.persona)?.bloqueada ?? 0) !== 0) return error("bloqueada");
  const llave = deBase64url(cuenta.pub);
  const credencial = deBase64url(cuenta.credencial);
  const fila = redDelPortero(c.cfg.red);
  if (!llave || !credencial) {
    c.registrar?.("error-interno", { donde: "sellar-cuenta" });
    return error("interno");
  }
  // d. La firma, sin red: la del permiso (`firmaConPermiso`) o la de la passkey. Con el permiso apagado, una firma hecha con él cae
  // en la de la passkey y se rechaza por su forma, como siempre.
  const conElPermiso = conPermiso ? await firmaConPermiso(p.sesion, c, s, cuenta.persona) : null;
  if (conElPermiso && "respuesta" in conElPermiso) return conElPermiso.respuesta;
  const firma = conElPermiso ?? (await comprobarFirmaDelSello(
    s.entrada,
    { vence: s.vence, passphrase: c.cfg.passphrase, verificador: fila.verificador, llave, credencial, rpId: cuenta.rpId, origenes: c.cfg.llave.origenes },
    d.subtle,
  ));
  if (!firma.ok) {
    // Solo las firmas que fallan cuentan para este freno, por conexión y por cuenta: la firma buena tiene el suyo, por persona y
    // conexión. Con la conexión en su tope y una cuenta que ya había fallado, se contesta que espere. Si no, el motivo de la firma.
    // El tope sale del ajuste en caliente (`llave_sellar_grupo_hora`), no de una constante.
    const ahora = c.reloj();
    if (firma.razon !== "permiso") pedidosFallidos.toca(huellaDelPedido(pedido, conPermiso), 1, ahora);
    const llena = fallosPorIp.lleno(p.ip, topeDeFallos, ahora);
    const cuentaFallo = llena === null ? null : fallosPorCuenta.lleno(s.cuenta, 1, ahora);
    if (llena !== null && cuentaFallo !== null) {
      anotar(c, { resultado: "freno-ip" });
      return error("ip", { reintentarEn: Math.min(llena, cuentaFallo) });
    }
    fallosPorIp.toca(p.ip, topeDeFallos, ahora);
    fallosPorCuenta.toca(s.cuenta, 1, ahora);
    anotar(c, { resultado: `firma-${firma.razon}`, motivo: firma.motivo });
    return error("firma", { razon: firma.razon });
  }
  // e. La intención viva de otro nonce. Va antes que los topes: a quien gastó su último sorteo en ese sello se le contesta que
  // ya está en curso, y no que no le quedan.
  const viva = intencionViva(c.sql, s.intencion);
  if (viva && viva.nonce !== s.nonce) {
    anotar(c, { resultado: "en-curso" });
    return enCurso(viva);
  }
  // f. Una mirada a los derechos, el cupo y la bolsa de la persona, solo con la base: un pedido que no puede salir no le cuesta
  // ninguna llamada a la red. Lo que vale se mira de nuevo al reservar.
  const lim = limitesDeTitular(c.cfg, ajuste);
  const evento = pedido.evento ?? null;
  const mirada = evento !== null ? mirarElEvento(c, evento, cuenta.persona, s.ganadores, lim) : mirarTopes(c, cuenta.persona, s.ganadores, lim);
  if (mirada) {
    anotar(c, { resultado: String(mirada.cuerpo.motivo) });
    // Sin sorteos y con los gratis para pedir: el rechazo lo dice, así la pantalla se los ofrece.
    if (mirada.cuerpo.motivo === "sin-sorteos") return { ...mirada, cuerpo: { ...mirada.cuerpo, ...(await regaloParaElSello(c, cuenta.persona, p.ip)) } };
    return mirada;
  }
  // g. El freno por persona y por conexión, en memoria. Con la firma ya comprobada (nadie le gasta el lugar a otra persona) y
  // después de la mirada: un pedido que se rechaza sin ninguna llamada a la red no cuenta.
  const frenado = d.freno.toca({ persona: cuenta.persona, ip: p.ip }, sellarPorHora(ajuste), c.reloj());
  if (frenado) {
    anotar(c, { resultado: `freno-${frenado.que}` });
    return error("ip", { reintentarEn: frenado.hasta });
  }
  if (evento !== null) {
    const noEsLaLista = await laSalaDice(c, evento, s);
    if (noEsLaLista) {
      anotar(c, { resultado: `evento-${String(noEsLaLista.cuerpo.razon)}` });
      return noEsLaLista;
    }
  }
  // h. El vencimiento y la ronda, contra el último ledger: desde acá se llama a la red. Nada de esto paga.
  let ultimo;
  try {
    ultimo = await d.red.ultimoLedger();
  } catch (e) {
    return deRed(c, e, "ledger");
  }
  const quedan = s.vence - ultimo.secuencia;
  if (quedan > VENCIMIENTO_MAX_LEDGERS) {
    anotar(c, { resultado: "vencimiento" });
    return error("vencimiento");
  }
  if (quedan < FIRMA_VIEJA_LEDGERS) {
    anotar(c, { resultado: "firma-vieja" });
    return error("firma-vieja");
  }
  const cierreS = ultimo.cierreS ?? Math.floor(c.reloj() / 1000);
  const horaRonda = horaDeLaRonda(s.ronda);
  if (horaRonda - cierreS < RONDA_CERCA_S) {
    anotar(c, { resultado: "ronda-cerca" });
    return error("ronda-cerca");
  }
  // i. El control en vivo de la cuenta.
  const controlar = () => controlEnVivo(d.red, { cuenta: s.cuenta, passphrase: c.cfg.passphrase, codigoCuenta: fila.codigoCuenta, verificador: fila.verificador, contrato: fila.contrato, verificadorPermiso: fila.verificadorPermiso, otrosContratos: fila.otrosContratos, otrosVerificadoresPermiso: fila.otrosVerificadoresPermiso, llave, credencial });
  let control = await controlar();
  /** El permiso con el que se firmó, como está en la cuenta. */
  const suPermiso = () => {
    if (!conElPermiso?.ok || (control.estado !== "ok" && control.estado !== "archivada")) return undefined;
    const { regla, llave: delNavegador } = conElPermiso.permiso;
    return control.permisos?.find((x) => x.regla === regla && iguales(x.llave, delNavegador));
  };
  // Un nodo atrasado todavía no ve la regla recién abierta: se mira una vez más, un momento después, antes de decir que no está.
  if (conElPermiso?.ok && (control.estado === "ok" || control.estado === "archivada") && !suPermiso()) {
    await (d.esperar ?? dormir)(OTRA_MIRADA_AL_PERMISO_MS);
    control = await controlar();
  }
  if (control.estado === "alterada") {
    c.sql.exec("UPDATE cuentas_llave SET estado = 'alterada', actualizada = ? WHERE cuenta = ? AND estado = 'activa'", c.reloj(), s.cuenta);
    c.registrar?.("llave-alterada", { motivo: control.motivo });
    return error("cuenta-alterada");
  }
  if (control.estado === "sin-respuesta") {
    anotar(c, { resultado: "red-control", detalle: control.detalle });
    return error("red", { detalle: "control" });
  }
  // Firmado con el permiso: la cuenta tiene que tener esa regla, con esa llave, viva y sin pasarse de lo que dura una.
  if (conElPermiso?.ok) {
    const enLaCuenta = suPermiso();
    if (!enLaCuenta || !permisoUsable(enLaCuenta, ultimo.secuencia, ultimo.secuencia + FIRMA_VIEJA_LEDGERS)) {
      anotar(c, { resultado: "firma-permiso", motivo: enLaCuenta ? "vencido" : "sin-regla" });
      return error("firma", { razon: "permiso" });
    }
  }
  const verificador = conElPermiso ? { contrato: fila.verificadorPermiso, codigo: CODIGO_DEL_VERIFICADOR_DEL_PERMISO } : { contrato: fila.verificador, codigo: CODIGO_DEL_VERIFICADOR };
  // j. Una selladora libre.
  const x: Sello = { c, d, s, persona: cuenta.persona, cierreS, horaRonda, lim, contrato, codigoContrato, verificador, evento };
  const trabajo = d.selladoras.tomar(c.reloj(), (selladora, retener) => sellarCon(x, selladora, retener));
  if (trabajo) return trabajo;
  // Todas tomadas. Un pedido igual pudo dejar su fila mientras tanto: entonces se contesta su estado.
  const despues = filaDeSello(c.sql, s.cuenta, s.nonce);
  if (despues && despues.raiz === s.raiz && despues.estado !== "devuelto") return respuestaDeFila(despues);
  anotar(c, { resultado: "ocupado" });
  return error("ocupado", { reintentarEn: c.reloj() + REINTENTAR_EN_MS });
};

/**
 * La firma de un sello hecha con el permiso por horas, sin red: la sesión de la persona de esa cuenta, viva (cerrar las sesiones en
 * todos los aparatos corta también sus permisos acá), y la firma Ed25519 sobre esta entrada. Que esa llave tenga el permiso en la
 * cuenta se mira en el control en vivo.
 */
async function firmaConPermiso(
  sesion: string | null,
  c: ContextoLlave,
  s: PedidoDeSelloLeido,
  persona: string,
): Promise<{ ok: true; permiso: FirmaDePermisoLeida } | { ok: false; razon: "permiso" | "curva"; motivo: string } | { respuesta: Respuesta }> {
  const leida = await sesionDe(sesion, c);
  if (!leida.ok) return leida;
  const v = personaVigente(leida.carga, new Personas(c.sql, c.cupos), c.reloj());
  if (!v.ok) return v;
  if (v.fila.persona !== persona) return { ok: false, razon: "permiso", motivo: "de-otra-persona" };
  const f = comprobarFirmaDePermiso(s.entrada, { cuenta: s.cuenta, passphrase: c.cfg.passphrase, verificador: redDelPortero(c.cfg.red).verificadorPermiso });
  return f.ok ? { ok: true, permiso: f.firma } : { ok: false, razon: "curva", motivo: `permiso-${f.motivo}` };
}

const noDelEvento = (razon: SinPermiso | "lista" | "sala"): Respuesta => error("evento", { razon });

/**
 * El permiso de esa persona para ese evento: null si puede seguir. Con un sello de ese evento en camino se contesta por ese, como con la
 * misma lista: reintentar con otra ronda no paga dos.
 */
function rechazoDelEvento(c: ContextoLlave, evento: string, persona: string, ganadores: number): Respuesta | null {
  const p = new Permisos(c.sql).paraSellar({ persona, evento, ganadores });
  if (p.ok) return null;
  if (p.razon === "usado") {
    const f = c.sql.exec(`SELECT ${columnas(c.sql)} FROM sellos_llave WHERE evento = ? AND estado IN ('reservado','enviado') LIMIT 1`, evento).toArray()[0];
    if (f) return enCurso(deFila(f));
  }
  return noDelEvento(p.razon);
}

/** Lo que se mira de un evento de empresa en lugar de `mirarTopes`: que esté prendido, su permiso y la bolsa. Nada de la persona. */
function mirarElEvento(c: ContextoLlave, evento: string, persona: string, ganadores: number, lim: Limites): Respuesta | null {
  if (!c.empresa) return error("apagado", { detalle: "config" });
  return rechazoDelEvento(c, evento, persona, ganadores) ?? (c.cupos.bolsaLlena({ cuenta: "", titular: persona }, c.reloj(), lim) ? error("bolsa") : null);
}

/**
 * Si la sala cerró esta misma lista, antes de pagarla: así a quien es honesto no se le gasta su evento en un sello que la sala no va a
 * aceptar. Si no contesta se sigue igual cerca de su hora, porque el momento no espera a un servicio caído.
 */
async function laSalaDice(c: ContextoLlave, evento: string, s: PedidoDeSelloLeido): Promise<Respuesta | null> {
  const dice = await c.empresa?.preguntar(evento);
  if (!dice) return seCierraSinLaSala(new Permisos(c.sql).leer(evento)?.sorteo ?? 0, c.reloj()) ? null : noDelEvento("sala");
  if (dice.quedo !== "abierto") return noDelEvento("usado");
  return dice.lista === s.huellaLista && dice.premios === s.ganadores ? null : noDelEvento("lista");
}

/** Los derechos, el cupo del mes y la bolsa de la persona, sin escribir nada: el rechazo, o null si puede seguir. */
function mirarTopes(c: ContextoLlave, persona: string, ganadores: number, lim: Limites): Respuesta | null {
  const ahora = c.reloj();
  const deLaPersona = { cuenta: "", titular: persona };
  if (!c.cupos.leAlcanza({ ...deLaPersona, ganadores }, ahora, lim)) return error("sin-sorteos", { vencieron: c.cupos.quedanDeLaBolsa(persona, ahora).vencieron });
  const cupo = c.cupos.consultar(persona, ahora, lim);
  if (cupo.sellos >= cupo.maxSellos) return error("cupo-mes", { liberaEn: cupo.liberaEn, max: cupo.maxSellos });
  const delDia = c.cupos.topeDelDia(deLaPersona, ahora, lim);
  if (delDia) return error("cupo-mes", { ...delDia });
  if (c.cupos.bolsaLlena(deLaPersona, ahora, lim)) return error("bolsa");
  return null;
}

/** El rechazo de `Cupos.reservar`, como lo contesta la ruta. */
function deLaReserva(r: { motivo: "sin-sorteos"; vencieron: number } | { motivo: "cupo-cuenta"; liberaEn: number; max: number } | { motivo: "fondo" }): Respuesta {
  if (r.motivo === "sin-sorteos") return error("sin-sorteos", { vencieron: r.vencieron });
  if (r.motivo === "cupo-cuenta") return error("cupo-mes", { liberaEn: r.liberaEn, max: r.max });
  return error("bolsa");
}

/** Lo que contesta el sello por una simulación que falló, antes de reservar nada. */
async function simulacionFallida(x: Sello, sim: Extract<SimulacionLlave, { ok: false }>): Promise<Respuesta> {
  const { c, d, s } = x;
  if (sim.motivo === "restaurar") {
    c.registrar?.("error-archivado", { donde: "sellar" });
    return error("archivado", { que: "compartido" });
  }
  const falla = fallaDeLaSimulacion(sim.detalle);
  if (falla.tipo === "contrato" && falla.codigo <= MAX_ERROR_DEL_SORTEO) {
    anotar(c, { resultado: "fallaria", codigo: falla.codigo });
    return error("fallaria", { codigoContrato: falla.codigo });
  }
  if (falla.tipo === "nonce") {
    // La entrada ya se usó en la red: si la red lo confirma (cualquiera de los RPC que contestan), la lista quedó sellada por
    // otro envío.
    const nonce = await leerNonce(d, s);
    if (nonce === null) return error("red", { detalle: "simulacion" });
    if (nonce.usado) return ajenoDesdeLaSimulacion(x, nonce.ledger);
  }
  if (falla.tipo === "contrato" || falla.tipo === "autorizacion" || falla.tipo === "nonce") {
    // La red corrió la cuenta con la firma y no la aceptó (el verificador, la cuenta o la autorización).
    anotar(c, { resultado: "firma-simulacion" });
    return error("firma", { razon: "simulacion" });
  }
  anotar(c, { resultado: "red-simulacion" });
  return error("red", { detalle: "simulacion" });
}

/**
 * La entrada ya se usó por fuera antes de que el portero mandara nada: la lista quedó sellada por otro envío y el portero no pagó
 * ese sello. Se reserva igual (el derecho y lo guardado para el sorteo, que sí sale por el servicio) con un hash propio que no es
 * de ninguna transacción, su fila de `uso` queda `ok` sin costo y la del sello `ajeno-por-ver`, en un solo tramo.
 */
async function ajenoDesdeLaSimulacion(x: Sello, visto: number): Promise<Respuesta> {
  const { c, s } = x;
  const hash = await hashAjeno(s.cuenta, s.nonce);
  const ahora = c.reloj();
  let escrito: Respuesta | null;
  try {
    escrito = c.sql.transaccion(() => {
      const ya = revisarAntesDeReservar(x);
      if (ya) return ya;
      const res = c.cupos.reservar({ hash, cuenta: s.cuenta, metodo: "seal", estimado: 0, vence: Math.floor(ahora / 1000), ganadores: s.ganadores, sello: { huellaLista: s.huellaLista, ronda: s.ronda }, titular: x.persona, deEvento: x.evento !== null }, ahora, x.lim);
      if (!res.ok) throw new Rechazo(deLaReserva(res));
      // El portero no pagó ese sello: su fila de `uso` queda cerrada sin costo, con lo guardado para el sorteo y su derecho.
      c.cupos.cerrar(hash, "ok", 0);
      escribirFila(x, { estado: "ajeno-por-ver", hash, maxTime: null, selladora: null, secuencia: null, externo: null, sobre: null, visto }, ahora);
      return null;
    });
  } catch (e) {
    if (e instanceof Rechazo) return e.respuesta;
    throw e;
  }
  if (escrito) return escrito;
  anotar(c, { resultado: "ajeno-por-ver", desde: "simulacion" });
  c.sellar?.alQuedarEnElAire?.();
  const f = filaDeSello(c.sql, s.cuenta, s.nonce);
  return f ? respuestaDeFila(f) : error("interno");
}

/**
 * Lo que se vuelve a mirar dentro del tramo que reserva (paso m): la cuenta sigue activa y de la misma persona, la persona sin
 * bloquear, la pausa, (C, nonce) y la intención. Devuelve la respuesta por la fila de un pedido igual que ya existe (sin escribir
 * nada), lanza un `Rechazo`, o null si se puede reservar.
 */
function revisarAntesDeReservar(x: Sello): Respuesta | null {
  const { c, s } = x;
  const cuenta = cuentaDeSello(c.sql, s.cuenta);
  const r = rechazoDeLaCuenta(cuenta);
  if (r) throw new Rechazo(r);
  if (!cuenta || cuenta.persona !== x.persona) throw new Rechazo(error("llave-desconocida"));
  if ((new Personas(c.sql, c.cupos).leer(x.persona)?.bloqueada ?? 0) !== 0) throw new Rechazo(error("bloqueada"));
  if (llaveEnPausa((k) => c.cupos.ajuste(k))) throw new Rechazo(error("apagado", { detalle: "pausa" }));
  const f = filaDeSello(c.sql, s.cuenta, s.nonce);
  if (f && f.raiz !== s.raiz) throw new Rechazo(error("nonce-repetido"));
  if (f && f.estado !== "devuelto") return respuestaDeFila(f);
  const v = intencionViva(c.sql, s.intencion);
  if (v && v.nonce !== s.nonce) throw new Rechazo(enCurso(v));
  const delEvento = x.evento !== null ? rechazoDelEvento(c, x.evento, x.persona, s.ganadores) : null;
  if (delEvento) throw new Rechazo(delEvento);
  return null;
}

/** La fila del sello, nueva o la de un pedido `devuelto` que se vuelve a mandar (solo desde `devuelto`). */
function escribirFila(
  x: Sello,
  o: { estado: "reservado" | "ajeno-por-ver"; hash: string; maxTime: number | null; selladora: string | null; secuencia: string | null; externo: string | null; sobre: string | null; visto: number | null },
  ahora: number,
): void {
  const { c, s } = x;
  const previa = filaDeSello(c.sql, s.cuenta, s.nonce);
  if (previa) {
    c.sql.exec(
      "UPDATE sellos_llave SET persona = ?, vence_ledger = ?, max_time = ?, selladora = ?, secuencia = ?, hash_interno = ?, hash_externo = ?, xdr_bump = ?, estado = ?, sorteo = NULL, entro = 0, revisado = NULL, visto = ?, contrato = ?, evento = ?, actualizado = ? WHERE cuenta = ? AND nonce = ? AND estado = 'devuelto'",
      x.persona,
      s.vence,
      o.maxTime,
      o.selladora,
      o.secuencia,
      o.hash,
      o.externo,
      o.sobre,
      o.estado,
      o.visto,
      x.contrato,
      x.evento,
      ahora,
      s.cuenta,
      s.nonce,
    );
  } else {
    c.sql.exec(
      [
        "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno, hash_externo, xdr_bump, estado, sorteo, creado, actualizado, visto, contrato, evento)",
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)",
      ].join(" "),
      s.cuenta,
      s.nonce,
      x.persona,
      s.raiz,
      s.intencion,
      s.ronda,
      s.huellaLista,
      s.vence,
      o.maxTime,
      o.selladora,
      o.secuencia,
      o.hash,
      o.externo,
      o.sobre,
      o.estado,
      ahora,
      ahora,
      o.visto,
      x.contrato,
      x.evento,
    );
  }
  c.sql.exec("UPDATE cuentas_llave SET ultimo_sello = ? WHERE cuenta = ?", ahora, s.cuenta);
}

/**
 * La secuencia que dejó en la cuenta el último sello de esta selladora que entró a un ledger, o null: los que la red tuvo (`entro`,
 * aunque después hayan pasado a `ajeno-por-ver`, a `ajeno` o a `devuelto`, o sigan sin cerrar), y los `ok` y `fallo`, que siempre
 * entraron. Nunca los que no llegaron a la red ni los de la simulación (sin selladora): esos no gastaron la secuencia. Mira los
 * últimos que se tocaron, no toda la tabla.
 */
export function ultimaSecuenciaUsada(sql: Sql, selladora: string): bigint | null {
  let mayor: bigint | null = null;
  const filas = sql.exec("SELECT secuencia FROM sellos_llave WHERE selladora = ? AND (entro = 1 OR estado IN ('ok','fallo')) AND secuencia IS NOT NULL ORDER BY actualizado DESC LIMIT 20", selladora).toArray();
  for (const f of filas) {
    const t = String(f.secuencia);
    if (!/^\d{1,20}$/.test(t)) continue;
    const n = BigInt(t);
    if (mayor === null || n > mayor) mayor = n;
  }
  return mayor;
}

/** i a m, con la selladora tomada. */
async function sellarCon(x: Sello, selladora: Selladora, retener: (p: Promise<unknown>) => void): Promise<Respuesta> {
  const { c, d, s } = x;
  const passphrase = c.cfg.passphrase;
  const fila = redDelPortero(c.cfg.red);
  // La secuencia de la selladora, leída de la red cada vez.
  let actual: bigint | null;
  try {
    actual = await d.red.secuencia(selladora.cuenta);
  } catch (e) {
    return deRed(c, e, "secuencia");
  }
  if (actual === null) {
    c.registrar?.("error-config", { faltaLlave: "selladora-sin-cuenta" });
    return error("red", { detalle: "selladora" });
  }
  // Un RPC atrasado puede dar la secuencia de antes del último sello de esta selladora que ya entró: vale la mayor. Así el sello
  // siguiente no sale con una secuencia usada (la red diría `txBadSeq`, que no prueba nada y deja el sello sin saber).
  const usada = ultimaSecuenciaUsada(c.sql, selladora.cuenta);
  if (usada !== null && usada > actual) actual = usada;
  actual = d.selladoras.alDia(selladora.cuenta, actual);
  const maxTime = Math.min(x.cierreS + VENTANA_SELLO_S, x.horaRonda - ANTES_DE_LA_RONDA_S);
  // k. La simulación, con la autorización exigida: la red corre la cuenta con la firma de la passkey.
  let sim: SimulacionLlave;
  try {
    sim = await d.red.simular(armarInterna({ passphrase, selladora: selladora.cuenta, actual, func: s.func, entrada: s.entrada, maxTime, datos: null }).toXDR(), "enforce");
  } catch (e) {
    return deRed(c, e, "simulacion");
  }
  if (!sim.ok) return simulacionFallida(x, sim);
  let archivadas: string[];
  try {
    archivadas = d.red.archivadasDe(sim.datos);
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  const { propias, compartidas } = separarArchivadas(archivadas, s.cuenta);
  if (compartidas.length > 0) {
    c.registrar?.("error-archivado", { donde: "sellar" });
    return error("archivado", { que: "compartido" });
  }
  const tope = (x.evento !== null ? TOPE_SELLO_EVENTO : TOPE_SELLO_LLAVE) + (propias.length > 0 ? TOPE_RESTAURAR_PROPIA : 0);
  if (sim.minResourceFee > tope) {
    anotar(c, { resultado: "recursos-altos", minimo: sim.minResourceFee });
    return noPermitida("recursos");
  }
  // l. Los recursos del portero, la interna revisada entera, la firma de la selladora y el sobre.
  const recursos = recursosDelSello(sim.minResourceFee);
  let interna: Transaction;
  try {
    interna = armarInterna({ passphrase, selladora: selladora.cuenta, actual, func: s.func, entrada: s.entrada, maxTime, datos: conRecursos(sim.datos, recursos) });
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  const secuencia = (actual + 1n).toString();
  const revisada = revisarInterna(interna, {
    selladora: selladora.cuenta,
    secuencia,
    maxTime,
    func: s.func,
    entrada: s.entrada,
    recursos,
    topeRecursos: recursosDelSello(tope),
    contrato: x.contrato,
    codigoContrato: x.codigoContrato,
    cuenta: s.cuenta,
    codigoCuenta: fila.codigoCuenta,
    verificador: x.verificador.contrato,
    codigoVerificador: x.verificador.codigo,
  });
  if (!revisada.ok) {
    c.registrar?.("error-lista-blanca-sello", { razon: revisada.razon });
    return noPermitida(revisada.razon);
  }
  const firmada = await selladora.firmar(interna);
  const sobre = await d.envolver(firmada.xdr);
  const hashes = hashesDelSobre(sobre, passphrase);
  if (!hashes || hashes.interno !== firmada.hash) {
    c.registrar?.("error-interno", { donde: "sellar-sobre" });
    return error("interno");
  }
  const estimado = recursos + 2 * c.cfg.inclusionBump;
  // m. Un solo tramo sin esperas. Lo que no pasa lanza un `Rechazo` y no queda nada escrito.
  const ahora = c.reloj();
  let escrito: Respuesta | null;
  try {
    escrito = c.sql.transaccion(() => {
      const r = revisarAntesDeReservar(x);
      if (r) return r;
      const res = c.cupos.reservar(
        { hash: firmada.hash, cuenta: s.cuenta, metodo: "seal", estimado, vence: maxTime, ganadores: s.ganadores, sello: { huellaLista: s.huellaLista, ronda: s.ronda }, titular: x.persona, deEvento: x.evento !== null },
        ahora,
        x.lim,
      );
      if (!res.ok) throw new Rechazo(deLaReserva(res));
      escribirFila(x, { estado: "reservado", hash: firmada.hash, maxTime, selladora: selladora.cuenta, secuencia, externo: hashes.externo, sobre, visto: null }, ahora);
      anotarPendiente(c.sql, selladora.cuenta, firmada.hash, maxTime, ahora);
      if (x.evento !== null) new Permisos(c.sql).sumarIntento(x.evento);
      return null;
    });
  } catch (e) {
    if (e instanceof Rechazo) {
      anotar(c, { resultado: String(e.respuesta.cuerpo.motivo) });
      return e.respuesta;
    }
    throw e;
  }
  if (escrito) return escrito;
  d.alQuedarEnElAire?.();
  anotar(c, { resultado: "reservado" });
  // n. Mandar.
  const cerrar: DependenciasDeCerrar = { sql: c.sql, cupos: c.cupos, red: d.red, reloj: c.reloj, ...(c.registrar ? { registrar: c.registrar } : {}), ...(c.empresa ? { alEntrar: c.empresa.alEntrar } : {}) };
  const esperar = d.esperar ?? dormir;
  /** No se sabe si llegó: la fila sigue en el aire con su sobre, la selladora retenida, y la terminan la espera o la alarma. */
  const sinSaber = (motivo: string): Respuesta => {
    retener(esperarSello(cerrar, esperar, firmada.hash, maxTime));
    anotar(c, { resultado: "sin-saber", motivo });
    return error("red", { detalle: SIN_SABER, nonce: s.nonce });
  };
  let envio: EnvioLlave;
  try {
    envio = await d.red.enviar(sobre);
  } catch (e) {
    if (e instanceof ErrorDeRed) return sinSaber("corte");
    retener(esperarSello(cerrar, esperar, firmada.hash, maxTime));
    throw e;
  }
  if (envio.status === "PENDING" || envio.status === "DUPLICATE") {
    marcarEnviado(cerrar, firmada.hash);
    retener(esperarSello(cerrar, esperar, firmada.hash, maxTime));
    anotar(c, { resultado: "enviado" });
    return { estado: 200, cuerpo: { estado: "enviado", hash: firmada.hash, nonce: s.nonce } };
  }
  // Un rechazo prueba que no entró solo si ningún nodo anterior pudo haber recibido el sobre y es un TRY_AGAIN_LATER o un ERROR
  // con su código leído que no es de secuencia (`txBadSeq` puede ser que ya entró). Todo lo demás es sin saber.
  const limpio = !envio.incierto && (envio.status === "TRY_AGAIN_LATER" || (envio.status === "ERROR" && !!envio.codigo && !/txBadSeq/.test(envio.codigo)));
  if (!limpio) return sinSaber(envio.incierto ? "incierto" : (envio.codigo ?? envio.status));
  // Mientras decide, la alarma no reenvía este sobre, y si ya lo estaba reenviando, primero se espera ese reenvío.
  return d.selladoras.turnos.decidir(firmada.hash, () => decidirElRechazo({ c, s, d, envio, hash: firmada.hash, maxTime, cerrar, esperar, retener, sinSaber }));
}

/** Lo que la ruta necesita para decidir un rechazo limpio de su envío. */
interface RechazoLimpio {
  c: ContextoLlave;
  s: PedidoDeSelloLeido;
  d: DependenciasDeSellar;
  envio: EnvioLlave;
  hash: string;
  maxTime: number;
  cerrar: DependenciasDeCerrar;
  esperar: (ms: number) => Promise<void>;
  retener: (p: Promise<unknown>) => void;
  sinSaber: (motivo: string) => Respuesta;
}

/**
 * Un rechazo limpio, en el turno de la ruta: a todos los RPC antes de deshacer. Si alguno tiene el sobre, vale lo que dice. Si
 * todos dicen que no, se deshace solo lo que sigue sin mandar (`devolverSello` desde `reservado`, releído en su tramo).
 */
async function decidirElRechazo(x: RechazoLimpio): Promise<Respuesta> {
  const { c, s, d, envio, cerrar, sinSaber } = x;
  // Y antes de deshacer, a todos los RPC: si la tiene alguno, vale lo que dice; se deshace solo si todos dicen que no.
  let q: ConsultaLlave;
  try {
    q = await d.red.consultar(x.hash);
  } catch {
    return sinSaber("consulta");
  }
  if (q.status === "NOT_FOUND" && !q.completa) return sinSaber("consulta-incompleta");
  if (q.status !== "NOT_FOUND") {
    const quedo = await cerrarConLaRed(cerrar, x.hash, q);
    if (quedo && quedo.estado !== "reservado" && quedo.estado !== "enviado") return respuestaDeFila(quedo);
    return sinSaber("ledger");
  }
  // Se deshace solo lo que sigue sin mandar, releído en el mismo tramo: si antes de este turno la alarma reenvió el sobre y la red
  // lo tomó, la fila ya está `enviado` y sigue en el aire (una `enviado` la deshace solo la alarma, con la hora de cierre de la red
  // pasada). Una que sigue `reservado` no se deshizo porque el servicio ya pidió un sorteo con este sello. Se contesta lo que es, y
  // la espera lo sigue con la selladora retenida.
  if (!devolverSello(c.sql, c.cupos, x.hash, c.reloj(), SIN_MANDAR)) {
    const f = filaDeSello(c.sql, s.cuenta, s.nonce);
    if (!f) return error("interno");
    if ((f.estado === "reservado" || f.estado === "enviado") && f.hash_interno === x.hash) {
      x.retener(esperarSello(cerrar, x.esperar, x.hash, x.maxTime));
      anotar(c, f.estado === "enviado" ? { resultado: "enviado", desde: "alarma" } : { resultado: "sorteo-pedido" });
    }
    return respuestaDeFila(f);
  }
  anotar(c, { resultado: "rechazada-por-la-red", codigo: envio.codigo ?? envio.status });
  if (envio.status === "TRY_AGAIN_LATER" || (envio.codigo && /InsufficientFee/.test(envio.codigo))) return error("red", { detalle: "ocupada" });
  if (envio.codigo && /InsufficientBalance/.test(envio.codigo)) return error("bolsa");
  return error("red", { detalle: "rechazada" });
}

// ---------- la ruta 9 ----------

/**
 * 9. En qué quedó un sello, por la cuenta y el nonce de su entrada. Solo lectura: sin fila, `no-recibido`. El hash viaja con lo
 * que tiene una transacción propia en la red (reservado, enviado, ok y fallo), el número del sorteo solo con `ok`, y el
 * vencimiento de la firma siempre que hay fila.
 */
export const sello: ManejadorLlave = (p, c) => {
  const q = p.pedido as ConsultaSello;
  const f = filaDeSello(c.sql, q.cuenta, q.nonce);
  if (!f) return { estado: 200, cuerpo: { estado: "no-recibido" } };
  const estado = estadoParaElSitio(f);
  const conHash = (estado === "reservado" || estado === "enviado" || estado === "ok" || estado === "fallo") && f.hash_interno !== null;
  return {
    estado: 200,
    cuerpo: { estado, ...(conHash ? { hash: f.hash_interno } : {}), ...(conNumero(estado) && f.sorteo !== null ? { sorteo: f.sorteo } : {}), venceLedger: f.vence_ledger },
  };
};
