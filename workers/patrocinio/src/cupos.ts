/**
 * Los cupos y el gasto: todo lo que el portero guarda, en el SQLite de su objeto.
 *
 * Guarda cuenta (G…), mes, contador, los hashes que se pagaron con su resultado y
 * el gasto; en mainnet con altas, también el libro de cuentas y sus tablas (huellas de
 * cupones, el identificador de Pollar, derechos y pagos). Nada más: ni nombres, ni
 * correos, ni listas, ni direcciones IP, ni códigos en claro. Las clases del objeto
 * solo llaman a estas funciones y a las de los archivos que tienen su propio SQL:
 * `altas.ts` (los cupones), `cobros.ts` (las órdenes y los pagos), `compras.ts` (la
 * compra con QR), `pagos-uso.ts` (los pagos de premios y los retiros), `altas-premio.ts`
 * (el alta de quien ganó), `altas-pagadas.ts` (el evento pagado detrás de ella) y los de la llave de quien organiza (`llave/tablas-llave.ts`,
 * `llave/personas.ts` y `llave/relleno-huellas.ts`), `eventos.ts` (el evento que cuenta como uno), `packs.ts` (el tope de los packs) y `eventos-v3.ts` (los eventos del contrato v3). Ningún SQL queda afuera de este archivo
 * y de esos, para poder migrar el día que haga falta (ver README.md).
 *
 * Es código síncrono a propósito: un objeto de Cloudflare atiende de a uno mientras
 * no haya un `await` en el medio, así que comprobar el cupo y reservarlo es una sola
 * jugada. Treinta pedidos a la vez de una cuenta no pasan del tope.
 *
 * El reloj entra como argumento (`ahora`, en ms): las pruebas lo corren a mano.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { AJUSTE_TOPE_EMPRESA, Apartado, CIERRE_CARO, DE_PAGO, type QuienPaga, type SoloDe, soloDe } from "./apartado";
import { DIA_MS, NO_VENCE_MS, RESERVA_SORTEO_MS, type ReglaDeApartar, inicioDelMesQueViene, mesUtc } from "./config";
import { type Dueno, EVENTO_MS, type EventoParaElSitio, Eventos, type LoQueCabe, type Plan, type ReglaDelEvento, SELLOS_DE_REGALO, TANDAS_CON_LLAVE, TANDAS_DE_CORTESIA, TANDAS_SIN_LLAVE, cortesiaDe, planDe } from "./eventos";
import { CuentaDelEvento, EventosV3, type MetodoDeEvento, type NoDelEvento, RESERVA_DE_EVENTO_MS, cuentaDeReserva, esMetodoDeEvento, sorteosPorPremios } from "./eventos-v3";
import type { LlamadaV3 } from "./lista-blanca-v3";
import { type LoDelPack, Packs } from "./packs";

/** Un texto no vacío de hasta `max` caracteres. */
export const texto = (s: unknown, max: number): s is string => typeof s === "string" && s.length > 0 && s.length <= max;
/** Un entero entre `min` y `max`. */
export const entre = (n: unknown, min: number, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

export interface Cursor {
  toArray(): Array<Record<string, unknown>>;
}
/** Lo que usa de `ctx.storage.sql` de un Durable Object (y de un SQLite de prueba). */
export interface Sql {
  exec(consulta: string, ...enlaces: unknown[]): Cursor;
  /** Todo o nada: `ctx.storage.transactionSync` en el objeto. Si `fn` lanza, no queda nada escrito. */
  transaccion<T>(fn: () => T): T;
}

/** Por qué una cuenta entró al libro: un cupón, un pago, un alta a mano o el premio de un sorteo (la nombró quien lo organizó). */
export type MotivoAlta = "cupon" | "pago" | "admin" | "premio";
const MOTIVOS_ALTA: readonly MotivoAlta[] = ["cupon", "pago", "admin", "premio"];

/**
 * Las tablas de las altas (ver el modelo de datos del diseño de cupones). Viven en el mismo SQLite que los cupos para
 * que el libro, los sorteos que le quedan a una cuenta, el cupo del mes y el presupuesto se decidan en la misma jugada.
 * En testnet quedan vacías: nada las escribe.
 */
const TABLAS_ALTAS = [
  "CREATE TABLE IF NOT EXISTS cupones (huella TEXT PRIMARY KEY, lote TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, usos_max INTEGER NOT NULL DEFAULT 1, usos INTEGER NOT NULL DEFAULT 0, sorteos INTEGER NOT NULL, dias INTEGER NOT NULL, anulado INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS cupones_lote ON cupones (lote)",
  "CREATE TABLE IF NOT EXISTS canjes (huella TEXT NOT NULL, usuario TEXT NOT NULL, lote TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (huella, usuario))",
  "CREATE UNIQUE INDEX IF NOT EXISTS canjes_lote_usuario ON canjes (lote, usuario)",
  "CREATE TABLE IF NOT EXISTS altas (usuario TEXT PRIMARY KEY, motivo TEXT NOT NULL, ref TEXT NOT NULL, cuenta TEXT, pedido TEXT, estado TEXT NOT NULL, creada INTEGER NOT NULL, actualizada INTEGER NOT NULL)",
  "CREATE UNIQUE INDEX IF NOT EXISTS altas_cuenta ON altas (cuenta) WHERE cuenta IS NOT NULL",
  "CREATE TABLE IF NOT EXISTS derechos (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, cuenta TEXT, origen TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, sorteos INTEGER NOT NULL, usados INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, vence INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS derechos_cuenta ON derechos (cuenta, vence)",
  "CREATE INDEX IF NOT EXISTS derechos_usuario ON derechos (usuario)",
  // Las inscripciones de campaña que Tinkazo devolvió (`Altas.devolverOrganizadora`): cuántos sorteos se habían dado y usado
  // cuando se devolvió, y el `ref` de quien opera. Un evento devuelto no vuelve a dar acceso.
  "CREATE TABLE IF NOT EXISTS campanas_devueltas (evento TEXT PRIMARY KEY, cuenta TEXT NOT NULL, dados INTEGER NOT NULL, usados INTEGER NOT NULL, ref TEXT NOT NULL, ms INTEGER NOT NULL)",
  // Un sello de más de 50 ganadores gasta dos sorteos y los puede tomar de dos derechos: una fila por derecho.
  "CREATE TABLE IF NOT EXISTS consumos (hash TEXT NOT NULL, derecho INTEGER NOT NULL, cuantos INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (hash, derecho))",
  "CREATE TABLE IF NOT EXISTS sellos_portero (hash TEXT PRIMARY KEY, organizador TEXT NOT NULL, huella_lista TEXT NOT NULL, ronda INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sellos_portero_clave ON sellos_portero (organizador, huella_lista, ronda)",
  "CREATE TABLE IF NOT EXISTS ordenes (id TEXT PRIMARY KEY, usuario TEXT NOT NULL, producto TEXT NOT NULL, monto INTEGER NOT NULL, sorteos INTEGER NOT NULL, dias INTEGER NOT NULL, creada INTEGER NOT NULL, vence INTEGER NOT NULL, pagada INTEGER, metodo TEXT, ref TEXT)",
  "CREATE INDEX IF NOT EXISTS ordenes_usuario ON ordenes (usuario, producto, pagada)",
  "CREATE TABLE IF NOT EXISTS pagos (operacion TEXT PRIMARY KEY, paging_token TEXT NOT NULL, tx TEXT NOT NULL, orden TEXT NOT NULL, de TEXT NOT NULL, monto INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS pagos_orden ON pagos (orden)",
  "CREATE TABLE IF NOT EXISTS pagos_sueltos (operacion TEXT PRIMARY KEY, tx TEXT NOT NULL, de TEXT NOT NULL, activo TEXT NOT NULL, monto INTEGER NOT NULL, nota TEXT, motivo TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'suelto', orden TEXT, ref TEXT, ms INTEGER NOT NULL)",
  // La compra con QR (`compras.ts`): una fila por compra, la orden que lleva su recargo y la lista del piloto.
  // Nace con `avisada`: en un portero que todavía no tenía la tabla no hace falta sumarla después (`COLUMNAS_NUEVAS`).
  "CREATE TABLE IF NOT EXISTS compras_qr (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, producto TEXT NOT NULL, creada INTEGER NOT NULL, desde INTEGER NOT NULL, reserva INTEGER NOT NULL, recargo INTEGER NOT NULL, primera INTEGER NOT NULL, nueva INTEGER NOT NULL, cargada INTEGER, cerrada INTEGER, motivo TEXT, avisada INTEGER)",
  "CREATE INDEX IF NOT EXISTS compras_qr_usuario ON compras_qr (usuario, id)",
  "CREATE TABLE IF NOT EXISTS compras_qr_ordenes (orden TEXT PRIMARY KEY, compra INTEGER NOT NULL, recargo INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_qr_ordenes_compra ON compras_qr_ordenes (compra)",
  "CREATE TABLE IF NOT EXISTS compras_piloto (cuenta TEXT PRIMARY KEY, creada INTEGER NOT NULL)",
  // Cada vez que una persona anuló su compra cargada (`compras.ts`, `soltarReserva`): el tope es por persona y por semana.
  "CREATE TABLE IF NOT EXISTS compras_anulaciones (id INTEGER PRIMARY KEY AUTOINCREMENT, compra INTEGER NOT NULL, usuario TEXT NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_anulaciones_usuario ON compras_anulaciones (usuario, ms)",
  // Cada aviso de carga que dio el sí (`compras.ts`, `marcarCargada`): el tope es por compra y por semana.
  "CREATE TABLE IF NOT EXISTS compras_avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, compra INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_avisos_compra ON compras_avisos (compra, ms)",
];

/**
 * Las columnas que se suman a tablas que ya existían en un portero desplegado. Se agregan una sola vez (si ya están, no
 * se tocan) y aceptan null o traen su valor por defecto: la versión anterior del código sigue andando sobre los mismos
 * datos, porque escribe nombrando sus columnas y lee con `SELECT *`.
 */
const COLUMNAS_NUEVAS: ReadonlyArray<readonly [tabla: string, columna: string, alter: string]> = [
  // Las del libro, en `cuenta_app`.
  ["cuenta_app", "motivo", "ALTER TABLE cuenta_app ADD COLUMN motivo TEXT"],
  ["cuenta_app", "permanente", "ALTER TABLE cuenta_app ADD COLUMN permanente INTEGER NOT NULL DEFAULT 0"],
  // Cuándo se reemplazó una orden (`cobros.ts`): un pago con su nota que entró a la red hasta 2 minutos después se honra.
  // Null en las de antes y en las que reemplace la versión anterior: esas no se honran.
  ["ordenes", "reemplazada", "ALTER TABLE ordenes ADD COLUMN reemplazada INTEGER"],
  // El último aviso de carga que dio el sí (`compras.ts`): a menos de 3 minutos de ese, otro aviso da `409 cargando`.
  // Null en las compras que cargó la versión anterior: esas cuentan desde `cargada`, el primer aviso.
  ["compras_qr", "avisada", "ALTER TABLE compras_qr ADD COLUMN avisada INTEGER"],
];

/**
 * Las columnas de la llave de quien organiza (`llave/`), en una lista aparte de `COLUMNAS_NUEVAS`: si una no se puede
 * sumar, la venta NO se cierra (lo que falta va a `faltanLlave`, no a `faltan`) y solo las rutas de la llave quedan en 503.
 * Aceptan null, así lo de hoy (las cuentas G) sigue escribiendo sin nombrarlas y la versión anterior del código las ignora.
 *  - `uso.titular`: la persona (`v1:…`) dueña del cupo, de los derechos y de las devoluciones de lo que pidió con su llave.
 *    NULL en todo lo de hoy.
 *  - `derechos.pagador`: quién paga los sorteos de un derecho. NULL o `proveedor` es lo de hoy; `portero`, los de la persona
 *    de la llave, que salen de la patrocinadora y no cuentan en el piso de créditos del proveedor.
 * Después de su columna, el índice `uso_titular`, con su propio try/catch.
 */
const COLUMNAS_DE_LLAVE: ReadonlyArray<readonly [tabla: string, columna: string, alter: string]> = [
  ["uso", "titular", "ALTER TABLE uso ADD COLUMN titular TEXT"],
  ["derechos", "pagador", "ALTER TABLE derechos ADD COLUMN pagador TEXT"],
];
const INDICE_DE_LLAVE: readonly [nombre: string, consulta: string] = ["uso_titular", "CREATE INDEX IF NOT EXISTS uso_titular ON uso (titular, creado)"];

export type Estado = "reservado" | "enviado" | "ok" | "fallo" | "devuelto";
/**
 * Lo que se pagó: un sello o un sorteo (los de siempre, que cuentan en el cupo del mes) y, con la llave, la creación de una
 * cuenta y la extensión de su renta (`reservarGasto`: una fila en `uso` y nada más). Los `v3-…` son de los eventos del contrato v3
 * (`reservarV3`), que cuentan por evento.
 */
export type Metodo = "seal" | "draw" | "crear" | "extender" | "permiso" | MetodoDeEvento;
/** Lo que pasa por `reservar`: lo que cuenta en el cupo del mes. */
export type MetodoDeSorteo = "seal" | "draw";
/** Lo que pasa por `reservarGasto`: lo de la llave que no es un sello ni un sorteo. */
export type MetodoDeGasto = "crear" | "extender" | "permiso";
/** De qué bolsa sale cada uno. */
const BOLSA_DEL_GASTO: Readonly<Record<MetodoDeGasto, Exclude<Bolsa, "sello">>> = { crear: "crear", extender: "renta", permiso: "permiso" };
/** Quién paga los sorteos de un derecho (`derechos.pagador`). Sin decir nada, el proveedor, como siempre. */
export type Pagador = "proveedor" | "portero";
/** Las bolsas de 24 horas de la llave (`gastoDeBolsa`): cada una con su techo en el código (`llave/topes-llave.ts`). */
export type Bolsa = "crear" | "sello" | "renta" | "permiso";

export interface FilaUso {
  hash: string;
  cuenta: string;
  metodo: Metodo;
  mes: string;
  creado: number;
  estado: Estado;
  estimado: number;
  real: number | null;
  /** Hasta cuándo vale la transacción (`maxTime`), en segundos de la red. */
  vence: number;
  /** La persona de la llave dueña de lo pedido, o null (lo de hoy). Falta si la columna no se pudo sumar. */
  titular?: string | null;
}

/** Una persona de la llave (`llave/personas.ts`): `v1:` y 64 letras hex. */
const ES_PERSONA = /^v1:[0-9a-f]{64}$/;

/**
 * El filtro de las filas de `derechos` de las cuentas de antes unidas a una persona de la llave (#570): por su usuario del proveedor
 * (o `cuenta:G`), por la cuenta G que guarda la unión, por la G de `cuenta:G` y por la del alta de cada usuario unido. `persona` es
 * una expresión de SQL (`?`, que aparece cuatro veces, o una columna como `c.persona`) y `d` el prefijo de las columnas de `derechos`
 * en la consulta (`""` o `"d."`). Lee `uniones` y `altas` con subconsultas, no como una lista de valores: el SQLite de los objetos
 * durables acepta como mucho 100 valores por consulta, y una persona puede tener muchas uniones. No mira el pagador. Lo usa la bolsa
 * (`dondeDeLaBolsa`). La renta de las cuentas de sellar (`llave/renta.ts`) lee las mismas filas al revés, con
 * `personasDeLasCuentasDeAntes`: si cambia una regla acá, cambia allá también.
 */
export function deLasCuentasDeAntes(persona: string, d = ""): string {
  const unidos = `SELECT u.usuario FROM uniones u WHERE u.persona = ${persona}`;
  return [
    `${d}usuario IN (${unidos})`,
    `${d}cuenta IN (SELECT u.cuenta FROM uniones u WHERE u.persona = ${persona} AND u.cuenta IS NOT NULL)`,
    `${d}cuenta IN (SELECT substr(u.usuario, 8) FROM uniones u WHERE u.persona = ${persona} AND substr(u.usuario, 1, 7) = 'cuenta:')`,
    `${d}cuenta IN (SELECT a.cuenta FROM altas a WHERE a.cuenta IS NOT NULL AND a.usuario IN (${unidos}))`,
  ].join(" OR ");
}

/**
 * Al revés de `deLasCuentasDeAntes`: de unas filas de `derechos` (`v`, una tabla o el nombre de una CTE con `usuario` y `cuenta`),
 * las personas de la llave a cuyas cuentas de antes pertenecen, con las mismas cuatro reglas. Va como brazos de un `UNION` (cada
 * uno empieza con `SELECT`), sin enlaces y sin nada que dependa de la fila de afuera: la consulta que la usa la calcula una vez, no
 * una por cada persona. No mira el pagador: lo filtra quien arma `v`. Lo usa la renta de las cuentas de sellar (`llave/renta.ts`).
 */
export function personasDeLasCuentasDeAntes(v: string): string[] {
  return [
    `SELECT u.persona FROM ${v} JOIN uniones u ON u.usuario = ${v}.usuario`,
    `SELECT u.persona FROM ${v} JOIN uniones u ON u.cuenta = ${v}.cuenta WHERE u.cuenta IS NOT NULL`,
    `SELECT u.persona FROM ${v} JOIN uniones u ON substr(u.usuario, 1, 7) = 'cuenta:' AND substr(u.usuario, 8) = ${v}.cuenta`,
    `SELECT u.persona FROM ${v} JOIN altas a ON a.cuenta = ${v}.cuenta JOIN uniones u ON u.usuario = a.usuario WHERE a.cuenta IS NOT NULL`,
  ];
}

export interface Limites {
  /** Sellos por mes de esta cuenta. */
  maxSellos: number;
  /** Sorteos por mes de esta cuenta. */
  maxSorteos: number;
  /** Lo más que se gasta en 24 h móviles, en stroops. */
  topeGeneral: number;
  /** Lo que se guarda, fijo, para el sorteo de cada sello (stroops). Nunca sale de lo que declara el cliente. */
  reservaSorteo: number;
  /**
   * Si cada sello gasta sorteos oficiales de los derechos de la cuenta (mainnet con altas). Sin esto, como siempre:
   * los derechos ni se miran.
   */
  porSorteos?: boolean;
  /**
   * El evento entero cuenta como uno (`EVENTO_CUENTA_UNO`, `eventos.ts`). Sin esto, cada sello gasta lo suyo, como siempre: solo el
   * evento que ya estaba abierto sigue hasta su hora 12.
   */
  evento?: ReglaDelEvento;
  /**
   * Lo de abajo, solo con lo apartado para quien pagó (`apartado.ts`) y solo para un sello por el proveedor. `soloPagado`: los créditos
   * que quedan son de quien pagó, así que este sello sale de un evento pagado o no sale. `faltanCreditos`: el saldo no alcanza para todo
   * lo pagado.
   */
  soloPagado?: boolean;
  faltanCreditos?: boolean;
}
/** Lo que mira el tope de 24 horas de una persona (`Cupos.topeDe`). */
type LimDelDia = Pick<Limites, "evento" | "topeGeneral" | "reservaSorteo">;
/**
 * Lo que dice ese tope: su número, cuántos más deja y, lleno, cuándo vuelve. `regalo`: el de quien solo tiene sorteos de regalo, con
 * cuántos de los suyos usó y si puede pasarlos. `crece`: después de sellar puede dejar más de los que dice. `prestado`: los que deja no
 * están apartados, y se los puede llevar otro.
 */
interface TopeDelDia {
  max: number;
  quedan: number;
  liberaEn: number | null;
  crece?: boolean;
  prestado?: boolean;
  regalo?: { usados: number; entra: boolean };
}
/** Cuántos sellos tienen que quedar en la bolsa después de uno de cortesía que pasa los de regalo: otra persona abre su evento y sella otra vez. */
const LUGAR_PARA_OTRO = 2;

/** De qué bolsa de red del día sale un sello: la de la llave, la de las cuentas G o, con lo apartado, la de los eventos de empresa. */
type Lado = "llave" | "cuentas" | "empresa";

export type Reservado =
  | { ok: true; quedan: number; quedanSorteos: number; yaContado: boolean }
  | { ok: false; motivo: "cupo-cuenta"; que: "sellos" | "sorteos"; liberaEn: number; max: number }
  | { ok: false; motivo: "fondo" }
  /** No le quedan sorteos oficiales que alcancen. `vencieron`: los que se le vencieron sin usar. */
  | { ok: false; motivo: "sin-sorteos"; vencieron: number };

/** Cómo termina una reserva de un evento del contrato v3. */
export type ReservadoV3 = { ok: true; yaContado: boolean } | ({ ok: false } & NoDelEvento) | Extract<Reservado, { ok: false }>;

/**
 * De dónde salen unos sorteos oficiales. `gratis` es el regalo de bienvenida: el código de antes lo lee sin romper (un sorteo
 * devuelto de un origen que no conoce vuelve como `admin`, y lo demás no mira el origen). `campana` son los de quien organiza
 * una campaña, que pide la sala con su secreto.
 */
export type OrigenDerecho = "cupon" | "alta" | "paquete" | "admin" | "gratis" | "campana";
const ORIGENES: readonly OrigenDerecho[] = ["cupon", "alta", "paquete", "admin", "gratis", "campana"];

/**
 * Pasados estos días sin abrir, un alta autorizada o pedida deja de contar en el piso, ella y sus sorteos (con las
 * variables por encima de 0, deja de apartar créditos): quien entró y nunca activó no frena a los demás para siempre.
 * Si vuelve y activa, su firma sale del margen: el piso es un colchón, no una cuenta exacta.
 */
export const ALTA_SIN_ABRIR_DIAS = 7;

/** Lo que le queda a una cuenta (o a una persona) de sorteos oficiales sin vencer. */
export interface Quedan {
  quedan: number;
  /** El próximo vencimiento con sorteos sin usar, y cuántos vencen ese momento. */
  proximoVence: { fecha: number; cuantos: number } | null;
  /** Los que se vencieron sin usar. */
  vencieron: number;
}

/**
 * Lo mínimo que tiene que quedarle a un derecho para que el sorteo de un sello que entró tarde vuelva a él
 * (`devolverSelloTardio`). Con menos, o ya vencido, vuelve en un derecho nuevo: la persona que vio fallar su sello tiene
 * que tener tiempo de leer el aviso, esperar a que el sorteo vuelva y sellar otra vez. Media hora alcanza para eso.
 */
export const MINIMO_PARA_USAR_MS = 30 * 60_000;
/**
 * Cuánto dura el derecho nuevo de un sorteo devuelto que no podía volver al suyo: un día. Alcanza para volver a sellar
 * esa misma noche o al día siguiente, sin regalar un sorteo que dure lo que un paquete.
 */
export const VIGENCIA_DEVUELTO_MS = DIA_MS;

/** Hasta cuántos ganadores un sello gasta un sorteo oficial; de ahí al tope del contrato (300), dos. */
export const GANADORES_POR_SORTEO = 50;

/** Cuántos sorteos oficiales gasta un sello con estos ganadores. Lo que no se pueda leer cuenta como lo más caro. */
export function sorteosDeUnSello(ganadores: number | null | undefined): number {
  return typeof ganadores === "number" && Number.isInteger(ganadores) && ganadores >= 1 && ganadores <= GANADORES_POR_SORTEO ? 1 : 2;
}

/** Lo que hace un sello con los eventos de su dueño, y los derechos de donde sale lo que gasta. */
interface PlanConSorteos {
  plan: Plan;
  dueno: Dueno;
  /** Los eventos abiertos del dueño: lo que apartaron es para él. */
  propios: number[];
  tomar: Array<{ id: number; cuantos: number }>;
  deCampana: boolean;
  /** Cuántos cierres por el proveedor da lo que estrena, si no son los de siempre. */
  cierres?: number;
  /** Lo paga un evento de empresa. Solo con lo apartado, y nunca con la llave. */
  deEmpresa: boolean;
}

/** Cómo terminó atar una cuenta a una persona. */
export type Atado = "ok" | "sin-alta" | "cuenta-de-otro";

/** Un alta: quién, por qué, su cuenta si ya se sabe, el pedido de apertura (fase 2) y en qué está. */
export interface FilaAlta {
  usuario: string;
  motivo: MotivoAlta;
  cuenta: string | null;
  pedido: string | null;
  estado: "autorizada" | "pedida" | "abierta";
}

function filaAlta(f: Record<string, unknown>): FilaAlta {
  const estado = String(f.estado);
  return {
    usuario: String(f.usuario),
    motivo: String(f.motivo) as MotivoAlta,
    cuenta: f.cuenta === null || f.cuenta === undefined ? null : String(f.cuenta),
    pedido: f.pedido === null || f.pedido === undefined ? null : String(f.pedido),
    estado: estado === "pedida" || estado === "abierta" ? estado : "autorizada",
  };
}

export interface Cupo {
  mes: string;
  sellos: number;
  sorteos: number;
  maxSellos: number;
  maxSorteos: number;
  quedan: number;
  quedanSorteos: number;
  /** Cuándo se libera el cupo del mes (ms). */
  liberaEn: number;
}

/** Cuánto se guarda lo ya cerrado. Alcanza para conciliar con la red y aclarar un reclamo. */
export const PURGA_USO_MS = 35 * DIA_MS;

/**
 * Cuánto dura un sorteo para el tope de cada sorteo (`sorteos_devueltos`, `mismo-sorteo`). La huella es la de la lista y
 * nada más: una comunidad que sortea cada semana con la misma lista sella siempre la misma huella, y cada semana es otro
 * sorteo. El mismo sorteo que se vuelve a intentar se intenta en las horas o los días que siguen. Pasado este plazo, la
 * misma lista de la misma cuenta cuenta como otro sorteo.
 */
export const VENTANA_MISMO_SORTEO_MS = 3 * DIA_MS;

/**
 * Por qué un sello que entró tarde quedó para devolverlo a mano (`anotarPorDevolver`): un tope, el de cada sorteo sin su tabla,
 * o (`sin-diagnosticos`, paquete D) un sello con la llave que pudo entrar tarde sin eventos de diagnóstico que lo prueben.
 */
export type MotivoPorDevolver = "tope" | "tope-general" | "mismo-sorteo" | "sin-tope-por-sorteo" | "sin-diagnosticos";

const ESTADOS_QUE_GASTAN = "('reservado','enviado','ok','fallo')";

/** El orden en que se gastan los sorteos: lo que vence primero, con lo de una campaña sin estrenar antes de todo o al final. */
const ordenDeLosDerechos = (campana: "primera" | "ultima" | null): string => `${campana === null ? "" : `(origen = 'campana' AND usados = 0) ${campana === "primera" ? "DESC" : "ASC"}, `}vence, id`;

/** Las altas de la puerta general que abrieron una cuenta nueva desde una hora (ver `Cupos.altasGeneralesDesde`). */
const ALTA_GENERAL_NUEVA = "substr(ref, 1, 7) = 'gratis:' AND creada > ? AND NOT (estado = 'abierta' AND actualizada = creada)";

export class Cupos {
  /** Las columnas de `COLUMNAS_NUEVAS` que no se pudieron sumar al arrancar (`tabla.columna`), y el primer error. */
  private readonly faltan: string[] = [];
  private errorAlSumar: string | null = null;
  /** Si la tabla `sorteos_de_sellos` no se pudo crear al arrancar: sin ella ningún sello respalda un premio ni un alta. */
  private sinSorteosDeSellos = false;
  /**
   * Lo de `COLUMNAS_DE_LLAVE` que no se pudo sumar al arrancar (`tabla.columna`, o el nombre del índice). Aparte de `faltan`:
   * no cierra la venta, solo deja las rutas de la llave en 503.
   */
  private readonly faltanLlave: string[] = [];
  /**
   * Si `sorteos_devueltos` no se creó al arrancar, y el error recortado. Sin ella no se puede mirar el tope de cada sorteo, así
   * que ningún sello que entró tarde se devuelve solo: todos quedan para devolverlos a mano (`sin-tope-por-sorteo`).
   */
  private sinSorteosDevueltos = false;
  /** Si la tabla `devoluciones_a_mano` no se pudo crear al arrancar: ver `crearDevolucionesAMano`. */
  private sinDevolucionesAMano = false;
  private errorAlCrearSorteosDevueltos: string | null = null;
  /**
   * Si `sorteos_conocidos` no se creó al arrancar, y el error recortado. Sin ella el servicio no sabe en el acto qué sorteos
   * reservó, y el ocupado temprano de `/v1/sorteo` deja de valer: cada pedido sigue el camino completo.
   */
  private sinSorteosConocidos = false;
  private errorAlCrearSorteosConocidos: string | null = null;
  /**
   * Si una escritura en `sorteos_conocidos` falló desde que arrancó el objeto: un sorteo que no está ahí puede ser uno que el
   * servicio pagó sin poder anotarlo. Vive en la memoria del objeto y dura hasta que se reinicie.
   */
  private sorteosConocidosDudosos = false;
  /** Si la tabla `draws_de_sorteos` no se pudo crear al arrancar: sin ella no hay tope de `draw` fallidos. */
  private sinDrawsDeSorteos = false;
  /** El tope de sorteos de los packs de eventos (`packs.ts`): hasta que se vende uno, no existe. */
  readonly packs: Packs;
  /** Los eventos que cuentan como uno, con sus dos tablas (`eventos.ts`). */
  readonly eventos: Eventos;
  /** Los eventos del contrato v3, con sus dos tablas (`eventos-v3.ts`): hasta que se abre uno, no existen. */
  readonly eventosV3: EventosV3;
  /** Lo que se aparta para quien pagó (`apartado.ts`), o null: apagado, y todo sale de la misma bolsa, como siempre. */
  apartado: Apartado | null = null;
  /** Si hay sellos anotados en la bolsa de red de los eventos de empresa: con la llave prendida, o con una que se apagó. */
  private conBolsaDeEmpresa = false;

  constructor(private readonly sql: Sql) {
    for (const q of [
      "CREATE TABLE IF NOT EXISTS uso (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, metodo TEXT NOT NULL, mes TEXT NOT NULL, creado INTEGER NOT NULL, estado TEXT NOT NULL, estimado INTEGER NOT NULL, real INTEGER, vence INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS uso_cuenta ON uso (cuenta, creado)",
      "CREATE INDEX IF NOT EXISTS uso_creado ON uso (creado)",
      "CREATE TABLE IF NOT EXISTS cuentas (cuenta TEXT NOT NULL, mes TEXT NOT NULL, sellos INTEGER NOT NULL DEFAULT 0, sorteos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (cuenta, mes))",
      "CREATE TABLE IF NOT EXISTS reserva (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, creado INTEGER NOT NULL, stroops INTEGER NOT NULL, usada TEXT)",
      "CREATE INDEX IF NOT EXISTS reserva_creado ON reserva (creado)",
      "CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, cambiado INTEGER NOT NULL)",
      "CREATE TABLE IF NOT EXISTS cuenta_app (cuenta TEXT PRIMARY KEY, visto INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS cuenta_app_visto ON cuenta_app (visto)",
      // Los sellos que entraron tarde y el contrato rechazó, con lo que se les devolvió (`devolverSelloTardio`). Una fila
      // por hash: es lo que hace que se devuelva una sola vez. Nace vacía en un portero ya desplegado.
      "CREATE TABLE IF NOT EXISTS devoluciones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, ms INTEGER NOT NULL, sorteos INTEGER NOT NULL, ronda INTEGER NOT NULL, faltaban INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS devoluciones_cuenta ON devoluciones (cuenta, ms)",
      // Los sellos fallidos que no se devolvieron solos (`anotarSinProbar`, `anotarPorDevolver`): `sin-datos`, que la alarma
      // vuelve a probar, y los que quedan para devolver a mano (`sin-probar`, `tope`, `tope-general`, `mismo-sorteo` y
      // `sin-tope-por-sorteo`). Nace vacía.
      "CREATE TABLE IF NOT EXISTS devoluciones_pendientes (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, ms INTEGER NOT NULL, motivo TEXT NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, ultimo INTEGER NOT NULL)",
      ...TABLAS_ALTAS,
    ]) {
      this.sql.exec(q);
    }
    this.sumarColumnas();
    this.sumarColumnasDeLlave();
    this.crearSorteosDeSellos();
    this.crearSorteosDevueltos();
    this.crearDevolucionesAMano();
    this.crearSorteosConocidos();
    this.crearIndiceDeSueltos();
    this.crearDrawsDeSorteos();
    this.packs = new Packs(sql);
    this.eventos = new Eventos(sql, this.packs);
    this.eventosV3 = new EventosV3(sql);
  }

  /**
   * La tabla que ata cada sello del portero a UN sorteo: el primero cuyo `draw` pagó el portero con ese sello. Se crea con su
   * propio try/catch y no en la lista de arriba: un `CREATE` que lanzara tumbaría el objeto entero, y con él los sellos del
   * evento. Si falla, los premios y las altas de quien ganó fallan cerrados (`selloDelSorteo` da null) y todo lo demás sigue.
   */
  private crearSorteosDeSellos(): void {
    const consultas = [
      [
        "CREATE TABLE IF NOT EXISTS sorteos_de_sellos (sello TEXT PRIMARY KEY, contrato TEXT NOT NULL, sorteo TEXT NOT NULL,",
        "draw TEXT NOT NULL, ms INTEGER NOT NULL)",
      ].join(" "),
      "CREATE UNIQUE INDEX IF NOT EXISTS sorteos_de_sellos_sorteo ON sorteos_de_sellos (contrato, sorteo)",
    ];
    try {
      for (const q of consultas) {
        this.sql.exec(q);
      }
    } catch {
      this.sinSorteosDeSellos = true;
    }
  }

  /**
   * Esta tabla se crea con su propio try/catch y no en la lista del constructor: un `CREATE` que lanzara tumbaría el
   * objeto entero, y con él los sellos del evento. Si falla, queda anotado (`faltaSorteosDevueltos`, con su error) para que
   * el registro y el estado lo digan, y ninguna devolución sale sola: sin el tope de cada sorteo, todas van a mano.
   */
  private crearSorteosDevueltos(): void {
    // Los sorteos que ya tuvieron su devolución por un sello que entró tarde, sola (`devolverSelloTardio`) o apartada
    // para hacerla a mano por un tope del día (`anotarPorDevolver`): la cuenta y la huella de la lista del sello (volver
    // a sellar la misma lista da la misma huella), con ese sello. Es lo que hace que cada sorteo se devuelva una sola
    // vez, dentro de `VENTANA_MISMO_SORTEO_MS`. Nace vacía en un portero ya desplegado y se purga como `devoluciones`.
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS sorteos_devueltos (cuenta TEXT NOT NULL, huella_lista TEXT NOT NULL, hash TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (cuenta, huella_lista))");
    } catch (e) {
      this.sinSorteosDevueltos = true;
      this.errorAlCrearSorteosDevueltos = String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }

  /**
   * Los sellos con la llave que se devolvieron a mano (`devolverSelloAMano`): a qué persona, por qué motivo habían quedado
   * pendientes, con qué referencia y cuándo. Cada uno tiene además su fila en `devoluciones`, como los que vuelven solos. Esta los
   * distingue, para que lo hecho a mano no ocupe los topes del día de lo que vuelve solo. Con su propio try/catch, como
   * `sorteos_devueltos`: si falla, solo la devolución a mano queda cerrada. Nace vacía, y el código que no la conoce no la mira.
   */
  private crearDevolucionesAMano(): void {
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS devoluciones_a_mano (hash TEXT PRIMARY KEY, persona TEXT NOT NULL, motivo TEXT NOT NULL, ref TEXT NOT NULL, sorteos INTEGER NOT NULL, ms INTEGER NOT NULL)");
    } catch {
      this.sinDevolucionesAMano = true;
    }
  }

  /**
   * El índice con el que se cuentan los pagos sueltos de una orden (`Cobros`). Con su propio try/catch: sin él, esa cuenta
   * recorre la tabla una vez por orden y por vuelta de lectura, más lento y con el mismo resultado.
   */
  private crearIndiceDeSueltos(): void {
    try {
      this.sql.exec("CREATE INDEX IF NOT EXISTS pagos_sueltos_orden ON pagos_sueltos (orden) WHERE orden IS NOT NULL");
    } catch {
      // Todo sigue igual sin el índice.
    }
  }

  /**
   * De qué sorteo es cada `draw` firmado por una cuenta que pagó el portero: con `uso`, que dice cómo terminó, da cuántos fallaron de cada
   * sorteo. Con su propio try/catch, como las demás de este tipo: si falla, no hay tope y lo sellado se sortea como siempre.
   */
  private crearDrawsDeSorteos(): void {
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS draws_de_sorteos (draw TEXT PRIMARY KEY, contrato TEXT NOT NULL, sorteo TEXT NOT NULL, ms INTEGER NOT NULL)");
      this.sql.exec("CREATE INDEX IF NOT EXISTS draws_de_sorteos_sorteo ON draws_de_sorteos (contrato, sorteo)");
    } catch {
      this.sinDrawsDeSorteos = true;
    }
  }

  /** Anota de qué sorteo es un `draw` recién reservado. Nunca lanza: corre entre reservar y mandar. */
  anotarDraw(p: { draw: string; contrato: string; sorteo: string }, ahora: number): void {
    if (this.sinDrawsDeSorteos) return;
    try {
      this.sql.exec("INSERT OR IGNORE INTO draws_de_sorteos (draw, contrato, sorteo, ms) VALUES (?, ?, ?, ?)", p.draw, p.contrato, p.sorteo, ahora);
    } catch {
      // Ese no se cuenta: un sorteo de más es mejor que uno que no se manda.
    }
  }

  /**
   * Cuántos `draw` de este sorteo firmados por esta cuenta, anotados desde `desde`, fallaron en la red o todavía pueden entrar. Los que no
   * entraron nunca, porque la red no los tomó o porque vencieron, no cuentan.
   */
  drawsSinExito(p: { contrato: string; sorteo: string; cuenta: string; desde: number }, ahora: number): number {
    if (this.sinDrawsDeSorteos) return 0;
    return this.numero(
      "SELECT COUNT(*) AS n FROM draws_de_sorteos d JOIN uso u ON u.hash = d.draw WHERE d.contrato = ? AND d.sorteo = ? AND d.ms > ? AND u.cuenta = ? AND (u.estado = 'fallo' OR (u.estado IN ('reservado','enviado') AND u.vence >= ?))",
      p.contrato,
      p.sorteo,
      p.desde,
      p.cuenta,
      Math.floor(ahora / 1000),
    );
  }

  /** Si la tabla `sorteos_devueltos` no se pudo crear al arrancar: ningún sello que entró tarde se devuelve solo. */
  faltaSorteosDevueltos(): boolean {
    return this.sinSorteosDevueltos;
  }

  /** El error al crear `sorteos_devueltos`, recortado (sin datos de nadie: es el de un `CREATE` fijo), o null. */
  errorDeSorteosDevueltos(): string | null {
    return this.errorAlCrearSorteosDevueltos;
  }

  /**
   * Los sorteos cuyo `draw` reservó el servicio, por cualquiera de los dos caminos, aunque después ese `draw` no haya entrado:
   * el contrato y el número, en decimal, con la hora. Se anotan al reservar y no se desanotan si el `draw` se devuelve. Siempre, también cuando el `draw` no se puede atar a un sello (`atarSorteo`: un sorteo gemelo que ya no
   * tiene sello libre, un sello que no está en `sellos_portero` o una escritura que falló). Es lo que deja al servicio
   * reconocer en el acto un pedido repetido de un sorteo suyo (`sorteoConocido`). Se crea con su propio try/catch, como
   * `sorteos_devueltos`: un `CREATE` que lanzara tumbaría el objeto entero. Nace vacía en un portero ya desplegado y se purga
   * como `uso`.
   */
  private crearSorteosConocidos(): void {
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS sorteos_conocidos (contrato TEXT NOT NULL, sorteo TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (contrato, sorteo))");
    } catch (e) {
      this.sinSorteosConocidos = true;
      this.errorAlCrearSorteosConocidos = String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }

  /** Si la tabla `sorteos_conocidos` no se pudo crear al arrancar: el servicio no contesta ocupado antes de leer ningún sorteo. */
  faltaSorteosConocidos(): boolean {
    return this.sinSorteosConocidos;
  }

  /** El error al crear `sorteos_conocidos`, recortado (es el de un `CREATE` fijo, sin datos de nadie), o null. */
  errorDeSorteosConocidos(): string | null {
    return this.errorAlCrearSorteosConocidos;
  }

  /**
   * Los `ALTER` de `COLUMNAS_NUEVAS`, solo si la tabla no tiene la columna: correr esto dos veces no rompe nada. Si uno
   * falla por algo que no es una columna que ya estaba (la base llena, un error raro), NO se lanza: el objeto entero
   * (sellos, sorteos y cupones del evento) no se puede caer por una columna de la venta. La columna queda anotada en
   * `columnasQueFaltan`, la venta queda cerrada (`rutas-altas.ts`) y el estado lo dice para que la vigilancia avise.
   */
  private sumarColumnas(): void {
    const leidas = new Map<string, Set<string> | null>();
    const columnasDe = (tabla: string): Set<string> | null => {
      if (!leidas.has(tabla)) {
        try {
          leidas.set(tabla, new Set(this.filas(`PRAGMA table_info(${tabla})`).map((f) => String(f.name))));
        } catch {
          leidas.set(tabla, null);
        }
      }
      return leidas.get(tabla) ?? null;
    };
    for (const [tabla, columna, alter] of COLUMNAS_NUEVAS) {
      const hay = columnasDe(tabla);
      if (hay?.has(columna)) continue;
      try {
        this.sql.exec(alter);
      } catch (e) {
        // Sin poder leer las columnas, una que ya estaba da este error y se sigue; cualquier otro queda anotado.
        if (hay === null && /duplicate column/i.test(String(e))) continue;
        this.faltan.push(`${tabla}.${columna}`);
        this.errorAlSumar ??= String(e instanceof Error ? e.message : e).slice(0, 120);
      }
    }
  }

  /**
   * Las columnas de la llave (`COLUMNAS_DE_LLAVE`) y su índice, con el mismo molde que `sumarColumnas` pero anotando lo que
   * falta en `faltanLlave`: la venta sigue abierta y solo las rutas de la llave quedan en 503. Nunca lanza. El índice se crea
   * solo si su columna está.
   */
  private sumarColumnasDeLlave(): void {
    for (const [tabla, columna, alter] of COLUMNAS_DE_LLAVE) {
      let hay: Set<string> | null;
      try {
        hay = new Set(this.filas(`PRAGMA table_info(${tabla})`).map((f) => String(f.name)));
      } catch {
        hay = null;
      }
      if (hay?.has(columna)) continue;
      try {
        this.sql.exec(alter);
      } catch (e) {
        if (hay === null && /duplicate column/i.test(String(e))) continue;
        this.faltanLlave.push(`${tabla}.${columna}`);
      }
    }
    const [indice, consulta] = INDICE_DE_LLAVE;
    if (!this.hayTitular) {
      this.faltanLlave.push(indice);
      return;
    }
    try {
      this.sql.exec(consulta);
    } catch {
      this.faltanLlave.push(indice);
    }
  }

  /**
   * Lo de la llave que no se pudo sumar al arrancar (`uso.titular`, `derechos.pagador` o el índice `uso_titular`). Vacío si
   * está todo. Con algo acá, las rutas de la llave contestan 503 y la venta sigue como siempre.
   */
  columnasDeLlaveQueFaltan(): string[] {
    return [...this.faltanLlave];
  }

  /** Si `uso.titular` está: sin ella ningún SQL la nombra y nunca se registra algo de la llave sin su persona. */
  get hayTitular(): boolean {
    return !this.faltanLlave.includes("uso.titular");
  }

  /** Si `derechos.pagador` está: sin ella ningún SQL la nombra y nunca se da un derecho del portero. */
  get hayPagador(): boolean {
    return !this.faltanLlave.includes("derechos.pagador");
  }

  /** Las columnas nuevas que no se pudieron sumar al arrancar, como `tabla.columna`. Vacío si está todo. */
  columnasQueFaltan(): string[] {
    return [...this.faltan];
  }

  /** Si esta columna nueva no se pudo sumar al arrancar: quien la usa consulta sin ella. */
  faltaColumna(tabla: string, columna: string): boolean {
    return this.faltan.includes(`${tabla}.${columna}`);
  }

  /** El primer error al sumar una columna, recortado (sin datos de nadie: es el de un `ALTER` fijo), o null. */
  errorDeColumnas(): string | null {
    return this.errorAlSumar;
  }

  /**
   * Prende lo apartado para quien pagó, o lo apaga con null. Sin sus tablas queda apagado: devuelve si quedó como se pidió. Al apagarla, lo
   * que ya salió de la bolsa de los eventos de empresa sigue aparte hasta que pasan sus 24 horas: juntar las dos bolsas de golpe pasaría el
   * tope general y no sellaría nadie.
   */
  usarApartado(regla: ReglaDeApartar | null): boolean {
    const nuevo = regla ? new Apartado(this.sql, regla) : null;
    this.apartado = nuevo?.listo() ? nuevo : null;
    this.conBolsaDeEmpresa = this.apartado !== null || this.filas("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'sellos_empresa'").length > 0;
    return regla === null || this.apartado !== null;
  }

  /** Todo o nada (ver `Sql.transaccion`). Lo que vale plata se escribe adentro. */
  transaccion<T>(fn: () => T): T {
    return this.sql.transaccion(fn);
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  private numero(consulta: string, ...enlaces: unknown[]): number {
    return Number(this.filas(consulta, ...enlaces)[0]?.n ?? 0);
  }

  // ---------- lo que se pagó ----------

  buscar(hash: string): FilaUso | undefined {
    return this.filas("SELECT * FROM uso WHERE hash = ?", hash)[0] as unknown as FilaUso | undefined;
  }

  /**
   * Lo gastado en las últimas 24 h por las cuentas G (el tope general), en stroops: lo real si se sabe, lo estimado si no.
   * Lo devuelto no cuenta. Lo de la llave (con titular, o una creación o una extensión) va en sus bolsas (`gastoDeBolsa`) y
   * nunca acá: el tope general no lo paga la llave ni al revés. Con lo apartado para quien pagó, lo de los eventos de empresa va en su
   * propia bolsa (`deEmpresa`) y tampoco cuenta acá.
   */
  gastoDeLaVentana(ahora: number, deEmpresa = false): number {
    const soloG = this.hayTitular ? " AND titular IS NULL AND (metodo IN ('seal','draw') OR substr(metodo, 1, 3) = 'v3-')" : "";
    return this.numero(`SELECT COALESCE(SUM(COALESCE(real, estimado)), 0) AS n FROM uso WHERE creado > ? AND estado IN ${ESTADOS_QUE_GASTAN}${soloG}${this.delLado("hash", deEmpresa)}`, ahora - DIA_MS);
  }

  /** El filtro de las transacciones de los eventos de empresa, o de las que no lo son. Si nunca se prendió, ninguno: hay una sola bolsa. */
  private delLado(columna: string, deEmpresa: boolean): string {
    return this.conBolsaDeEmpresa ? ` AND ${columna} ${deEmpresa ? "IN" : "NOT IN"} (SELECT hash FROM sellos_empresa)` : "";
  }

  /**
   * Cuánto vale lo que un sello guardó para su sorteo. Con lo apartado para quien pagó, lo que dura un evento: una lista cerrada al empezar
   * la noche se sortea igual al final.
   */
  private duraLaReserva(conLlave: boolean): number {
    return this.apartado && !conLlave ? EVENTO_MS : RESERVA_SORTEO_MS;
  }

  /**
   * Lo guardado para los sorteos de los sellos de las cuentas G que todavía no sortearon. Lo guardado para el sorteo de un
   * sello con llave es de la bolsa de sellos de la llave. Lo de un evento del contrato v3 cuenta mientras el evento dura.
   */
  reservadoParaSorteos(ahora: number, deEmpresa = false): number {
    const cuenta = "r.usada IS NULL AND (r.creado > ? OR (r.creado > ? AND substr(r.cuenta, 1, 3) = 'v3:'))";
    const deLasG = this.hayTitular ? " AND NOT EXISTS (SELECT 1 FROM uso u WHERE u.hash = r.hash AND u.titular IS NOT NULL)" : "";
    return this.numero(`SELECT COALESCE(SUM(r.stroops), 0) AS n FROM reserva r WHERE ${cuenta}${deLasG}${this.delLado("r.hash", deEmpresa)}`, ahora - this.duraLaReserva(false), ahora - RESERVA_DE_EVENTO_MS);
  }

  /**
   * Lo gastado en las últimas 24 h de una bolsa de la llave, en stroops (lo real si se sabe, lo estimado si no; lo devuelto
   * no cuenta). `crear`: las creaciones. `renta`: las extensiones. `permiso`: los permisos por horas. `sello`: los sellos y los sorteos con titular, más lo
   * guardado para el sorteo de cada sello con llave que todavía no sorteó. Sin `uso.titular` no hay nada de la llave: 0.
   */
  gastoDeBolsa(bolsa: Bolsa, ahora: number): number {
    if (!this.hayTitular) return 0;
    const desde = ahora - DIA_MS;
    const suma = (donde: string) => this.numero(`SELECT COALESCE(SUM(COALESCE(real, estimado)), 0) AS n FROM uso WHERE creado > ? AND estado IN ${ESTADOS_QUE_GASTAN} AND ${donde}`, desde);
    if (bolsa === "crear") return suma("metodo = 'crear'");
    if (bolsa === "renta") return suma("metodo = 'extender'");
    if (bolsa === "permiso") return suma("metodo = 'permiso'");
    const guardado = this.numero(
      "SELECT COALESCE(SUM(r.stroops), 0) AS n FROM reserva r JOIN uso u ON u.hash = r.hash WHERE r.usada IS NULL AND r.creado > ? AND u.titular IS NOT NULL",
      ahora - RESERVA_SORTEO_MS,
    );
    return suma("titular IS NOT NULL AND metodo IN ('seal','draw')") + guardado;
  }

  /**
   * Si a la bolsa del día de quien va a sellar no le queda lugar para un sello más. Es la misma cuenta de `reservar`: lo gastado, lo que
   * apartaron los eventos de los demás (solo si todavía no abrió el suyo) y lo que hace falta para uno. Cuánto va a costar no se sabe
   * hasta simularlo: va el promedio de lo que se reservó por cada sello de ese lado en el último día. Si a esa persona le queda una
   * tanda apartada, va lo que se apartó por ella: los sellos más caros de los demás no le quitan su lugar. Solo con la regla del evento.
   * Sin ella nadie aparta nada, y es lo de siempre: lo gastado contra el tope.
   */
  bolsaLlena(p: { cuenta: string; titular: string | null }, ahora: number, lim: Limites): boolean {
    const conRegla = lim.evento !== undefined && this.eventos.listos();
    const propios = conRegla ? this.eventos.abiertos(this.duenoDe(p.titular, p.cuenta), ahora).map((ev) => ev.id) : [];
    return this.sinLugar(p.titular !== null ? "llave" : "cuentas", propios, ahora, lim);
  }

  /**
   * Si a la bolsa de sellos de la llave no le queda lugar, para no vender un sorteo que después no se puede sellar: la misma cuenta que
   * `bolsaLlena`. Sin `persona`, para cualquiera que todavía no tiene un evento abierto.
   */
  sinLugarParaVender(persona: string | null, ahora: number, lim: Limites): boolean {
    return persona === null ? this.sinLugar("llave", [], ahora, lim) : this.bolsaLlena({ cuenta: "", titular: persona }, ahora, lim);
  }

  /** `quien`: quién pagó lo que usa ese sello, y a cuántos les deja lugar. Lo que cambia con eso es lo mismo que en `reservar`. */
  private sinLugar(donde: Lado, propios: readonly number[], ahora: number, lim: Limites, quien: { paga: QuienPaga | null; primeros: number } = { paga: null, primeros: 0 }): boolean {
    const conLlave = donde === "llave";
    const deEmpresa = quien.paga === "empresa";
    const tope = this.topeDelLado(donde, lim);
    const gasto = this.gastoDelDia(donde, ahora);
    if (!lim.evento || !this.eventos.listos()) return gasto >= tope;
    // Lo de una empresa se calcula con el último sello y no con el promedio del día: la red pudo subir esta noche.
    const uno = deEmpresa
      ? this.numero(`SELECT COALESCE((SELECT estimado ${this.sellosDelDia(conLlave)} ORDER BY creado DESC, rowid DESC LIMIT 1), 0) AS n`, ahora - DIA_MS)
      : this.selloDelDia(conLlave, ahora);
    const suyo = this.eventos.costoApartado(conLlave, ahora, propios);
    const cuesta = deEmpresa ? Math.max(1, uno + Math.max(uno, lim.reservaSorteo)) : Math.min(Math.max(1, uno + lim.reservaSorteo), suyo ?? Infinity);
    const apartado = deEmpresa || propios.length ? 0 : this.eventos.apartado(conLlave, ahora);
    return gasto + apartado + cuesta > tope || (cuesta > (suyo ?? 0) && cuesta > this.sinTocarLosPrimeros(donde, quien, ahora, lim));
  }

  /** Los sellos del último día de ese lado, para leer lo que se reservó por ellos. */
  private sellosDelDia(conLlave: boolean): string {
    const lado = this.hayTitular ? ` AND titular IS ${conLlave ? "NOT " : ""}NULL` : "";
    return `FROM uso WHERE creado > ? AND metodo = 'seal' AND estado IN ${ESTADOS_QUE_GASTAN}${lado}`;
  }

  /** El promedio de lo que se reservó por cada sello de ese lado en el último día, sin los de los eventos de empresa. */
  private selloDelDia(conLlave: boolean, ahora: number): number {
    return this.numero(`SELECT COALESCE(CAST(AVG(estimado) AS INTEGER), 0) AS n ${this.sellosDelDia(conLlave)}${conLlave ? "" : this.delLado("hash", false)}`, ahora - DIA_MS);
  }

  /** Lo que hoy le queda a una de las dos bolsas de red, sin lo que apartaron los eventos gratis que ya empezaron. */
  private libreDeLaBolsa(donde: "empresa" | "cuentas", ahora: number, lim: Pick<Limites, "topeGeneral">): number {
    return Math.max(0, this.topeDelLado(donde, lim) - this.gastoDelDia(donde, ahora) - (donde === "cuentas" ? this.eventos.apartado(false, ahora) : 0));
  }

  /**
   * Lo que hay que dejar en una de las dos bolsas para que entren esos cierres de lista con la red en lo más caro: los que no caben en lo que
   * hoy le queda a la otra. Es la única cuenta de las dos bolsas: con ella se deja lugar y con ella se vende.
   */
  private paraCierres(donde: "empresa" | "cuentas", cierres: number, ahora: number, lim: Pick<Limites, "topeGeneral">): number {
    const enLaOtra = Math.floor(this.libreDeLaBolsa(donde === "empresa" ? "cuentas" : "empresa", ahora, lim) / CIERRE_CARO);
    return Math.max(0, cierres - enLaOtra) * CIERRE_CARO;
  }

  /**
   * Lo que se puede gastar hoy de esa bolsa sin sacarle el lugar a esos primeros cierres (`primerosDeOtros`). Lo que alguien compró para su
   * gente no espera por eso en la general, que es la suya. En la de los eventos de empresa, sí.
   */
  private sinTocarLosPrimeros(donde: Lado, { paga, primeros }: { paga: QuienPaga | null; primeros: number }, ahora: number, lim: Pick<Limites, "topeGeneral">): number {
    if (donde === "llave" || primeros <= 0 || (paga === "gente" && donde === "cuentas")) return Infinity;
    const deja = this.paraCierres(donde, primeros, ahora, lim);
    return deja === 0 ? Infinity : this.libreDeLaBolsa(donde, ahora, lim) - deja;
  }

  /**
   * A cuántos eventos de empresa les tiene que dejar ese sello el lugar de su primer cierre: a todos los que todavía no cerraron ninguna
   * lista. El primer cierre de uno pagado no le deja lugar a nadie, y el lugar del suyo no frena a su dueño. Así, quien pagó cierra su lista
   * al menos una vez aunque lo gratis, los sorteos de listas gratis o los que vuelven a cerrar quieran lo mismo.
   */
  private primerosDeOtros(cuenta: string, plan: PlanConSorteos | null, paga: QuienPaga | null, ahora: number, lim: Pick<Limites, "evento">): number {
    if (!this.apartado || paga === null || this.esPrimerCierre(plan)) return 0;
    const suyo = paga === "empresa" && this.esPrimerCierre(this.planCon({ cuenta, ganadores: 1 }, ahora, lim, "empresa")) ? 1 : 0;
    return this.apartado.sinCerrar(ahora) - suyo;
  }

  /** Si ese sello es el primer cierre de un evento de empresa: lo estrena, o los que tuvo fallaron en la red. */
  private esPrimerCierre(plan: PlanConSorteos | null): boolean {
    if (!this.apartado || !plan?.deEmpresa) return false;
    return this.deEmpresaEntre(plan.tomar).length > 0 || (plan.plan.que === "entra" && !this.apartado.cerro(plan.plan.evento));
  }

  /**
   * Quién pagó lo que usa el sello de ese plan. Una cuenta con un evento de empresa, en curso o sin usar, sella también como quien pagó en
   * un evento gratis que ya tenía abierto: así no gasta el pagado sin saberlo. El gratis que abre es gratis como cualquiera. Null con lo
   * apartado apagado, y sin nada con qué sellar.
   */
  private quienPaga(cuenta: string, plan: PlanConSorteos | null, ahora: number, lim: Pick<Limites, "evento">): QuienPaga | null {
    if (!this.apartado || !plan) return null;
    const { tomar, plan: que } = plan;
    if (plan.deEmpresa || (que.que === "entra" && this.planCon({ cuenta, ganadores: 1 }, ahora, lim, "empresa")?.deEmpresa)) return "empresa";
    const pagado = tomar.length > 0 ? tomar.every((t) => this.filas(`SELECT 1 AS n FROM derechos WHERE id = ?${soloDe("pagado")}`, t.id).length > 0) : que.que === "entra" && this.apartado.eventoDe("pagado", que.evento);
    return pagado ? "gente" : "nadie";
  }

  /** Lo gastado y lo guardado del día: lo de la persona sale de su bolsa de sellos, y lo de las G, del tope general. */
  private gastoDelDia(donde: Lado, ahora: number): number {
    if (donde === "llave") return this.gastoDeBolsa("sello", ahora);
    return this.gastoDeLaVentana(ahora, donde === "empresa") + this.reservadoParaSorteos(ahora, donde === "empresa");
  }

  /** El tope del día de una bolsa. El de los eventos de empresa se mueve en caliente con su ajuste, como el general. */
  private topeDelLado(donde: Lado, lim: Pick<Limites, "topeGeneral">): number {
    if (donde !== "empresa" || !this.apartado) return lim.topeGeneral;
    const puesto = Number(this.ajuste(AJUSTE_TOPE_EMPRESA) ?? 0);
    return Number.isInteger(puesto) && puesto > 0 ? puesto : this.apartado.regla.topeRed;
  }

  /**
   * Lo gastado y lo guardado del día de los eventos de empresa, su tope y lo que pedirían una noche cara los eventos vendidos
   * (`Apartado.cierresVendidos`). Va en el estado: con eso se sube el tope antes de la noche y no después. Sin cuentas.
   */
  redDeEmpresa(ahora: number): { gasto24h: number; tope: number; vendido: number } {
    return { gasto24h: this.gastoDelDia("empresa", ahora), tope: this.topeDelLado("empresa", { topeGeneral: 0 }), vendido: (this.apartado?.cierresVendidos(ahora) ?? 0) * CIERRE_CARO };
  }

  /**
   * Si la red alcanza para vender otro evento de empresa: que su primer cierre entre en lo que hoy les queda a las dos bolsas junto con los
   * que pueden pedir los ya vendidos (`Apartado.cierresVendidos`), aunque todos se hagan la misma noche y con la red en lo más caro.
   * Apagado, siempre sí.
   */
  cabeOtroEventoEnLaRed(ahora: number, lim: Pick<Limites, "topeGeneral">): boolean {
    return !this.apartado || this.paraCierres("cuentas", this.apartado.cierresVendidos(ahora) + 1, ahora, lim) <= this.libreDeLaBolsa("cuentas", ahora, lim);
  }

  /**
   * El cupo de una cuenta en el mes de `ahora`, o en otro que se diga. Con los topes de la regla del evento (`lim.evento.porDia`), los sellos son los de la
   * persona por todos sus caminos, como en el tope del día: con la llave y con una cuenta de antes unida no tiene dos topes.
   */
  consultar(cuenta: string, ahora: number, lim: Pick<Limites, "maxSellos" | "maxSorteos" | "evento">, mes = mesUtc(ahora)): Cupo {
    const f = this.filas("SELECT sellos, sorteos FROM cuentas WHERE cuenta = ? AND mes = ?", cuenta, mes)[0];
    const porPersona = lim.evento !== undefined && lim.evento.porDia !== null && this.eventos.listos();
    const deTodosLados = porPersona ? this.eventos.delMes(ES_PERSONA.test(cuenta) ? this.duenoDe(cuenta, "") : this.duenoDe(null, cuenta), mes) : 0;
    const sellos = Math.max(Number(f?.sellos ?? 0), deTodosLados);
    const sorteos = Number(f?.sorteos ?? 0);
    return {
      mes,
      sellos,
      sorteos,
      maxSellos: lim.maxSellos,
      maxSorteos: lim.maxSorteos,
      quedan: Math.max(0, lim.maxSellos - sellos),
      quedanSorteos: Math.max(0, lim.maxSorteos - sorteos),
      liberaEn: inicioDelMesQueViene(ahora),
    };
  }

  /**
   * Reserva de una vez el cupo de la cuenta y el presupuesto general. Síncrono.
   *
   * - Un `seal` cuenta un sello y guarda también un monto FIJO para su sorteo
   *   (`lim.reservaSorteo`, el costo medido de un `draw`): se acepta solo si queda para
   *   el sello y para ese monto, así lo sellado siempre se puede sortear. Lo guardado
   *   no depende de lo que declare nadie: 8 sellos retienen 8 montos fijos, no más.
   * - Un `draw` no se frena por el cupo de sellos. Si la cuenta tiene un sello con lo
   *   guardado, usa la reserva hasta `2 × reservaSorteo`: lo que su estimado pase de eso
   *   se comprueba contra el presupuesto como un pedido nuevo (si no hay, `fondo`). Sin
   *   sello guardado compite por el presupuesto por todo su estimado.
   * - Un hash que ya estaba devuelto se reserva de nuevo (la red lo había rechazado).
   *   Los otros estados los resuelve quien llama antes de reservar.
   * - Con `lim.porSorteos`, un `seal` gasta además uno o dos sorteos oficiales de la cuenta (dos con más de
   *   `GANADORES_POR_SORTEO` ganadores), de los derechos sin vencer que vencen primero. Si no alcanzan, `sin-sorteos`
   *   sin escribir nada. Un `draw` nunca gasta sorteos oficiales.
   * - Con `lim.porSorteos` y `p.sello`, el `seal` queda además en `sellos_portero` con el organizador (la cuenta: la lista
   *   blanca exige que sean la misma), la huella de la lista y la ronda, en la misma transacción.
   * - Un `draw` con `p.selloHash` (el hash del sello del portero que sortea) usa lo guardado para ESE sello y no el primero
   *   de la cuenta, y queda anotado en la fila de `reserva` del sello (`usada`) aunque lo guardado ya haya vencido: así se
   *   sabe qué `draw` se pagó para cada sello (`sorteoDelSello`). Sin `selloHash`, como siempre.
   * - Con `p.titular` (la persona de la llave, `v1:…`), lo pedido es de esa persona y no de la cuenta: el cupo del mes es el de
   *   la persona (una persona con cuatro cuentas C tiene un solo cupo), los sorteos oficiales salen de sus derechos del portero
   *   (`usuario` igual a la persona y `pagador` igual a `portero`, también en la red de prueba) y el gasto se compara con
   *   `lim.topeGeneral`, que para la persona es su bolsa de sellos (`gastoDeBolsa("sello")`), nunca con el tope de las G.
   *   `uso.cuenta`, `reserva` y `sellos_portero` siguen guardando la cuenta (la C). Sin titular, nada cambia.
   * - Con `lim.evento`, un `seal` que entra en el evento abierto de su dueño no gasta sorteos oficiales, y el que abre uno aparta en
   *   la bolsa del día lo de la tanda que sigue (`eventos.ts`). Lo apartado para otros no lo puede gastar quien todavía no abrió el
   *   suyo. Un `draw` no lo mira: lo sellado siempre se puede sortear.
   * - Con lo apartado para quien pagó (`usarApartado`), lo que no es el primer cierre de un evento de empresa, ni el sorteo de su lista,
   *   deja lugar para los primeros cierres que faltan (`sinTocarLosPrimeros`). También lo que cuesta de más el sorteo de una lista gratis.
   */
  reservar(
    p: {
      hash: string;
      cuenta: string;
      metodo: MetodoDeSorteo;
      estimado: number;
      vence: number;
      ganadores?: number | null;
      sello?: { huellaLista: string; ronda: number } | null;
      selloHash?: string | null;
      titular?: string | null;
    },
    ahora: number,
    lim: Limites,
  ): Reservado {
    if (p.metodo !== "seal" && p.metodo !== "draw") throw new Error("reservar-metodo");
    const titular = p.titular ?? null;
    // Nunca se registra algo de la llave sin su persona, ni una persona con otra forma.
    if (titular !== null && (!this.hayTitular || !this.hayPagador || !ES_PERSONA.test(titular))) throw new Error("reservar-titular");
    // El cupo del mes y las devoluciones son de la persona si hay titular; si no, de la cuenta, como siempre.
    const clave = titular ?? p.cuenta;
    const porSorteos = titular !== null || lim.porSorteos === true;
    const cupo = this.consultar(clave, ahora, lim);
    // Otro pedido del mismo hash llegó antes (hubo un await entre mirar y reservar): ya está contado, no se cuenta dos veces.
    const previa = this.buscar(p.hash);
    if (previa && previa.estado !== "devuelto") return { ok: true, quedan: cupo.quedan, quedanSorteos: cupo.quedanSorteos, yaContado: true };
    // Los sorteos oficiales van antes que el cupo del mes: sin sorteos no se gasta nada más.
    let tomar: Array<{ id: number; cuantos: number }> = [];
    let evento: PlanConSorteos | null = null;
    if (p.metodo === "seal" && porSorteos) {
      evento = this.planDelSello(p, ahora, lim);
      if (!evento) {
        // Le quedan sorteos, y son gratis: los créditos que hay son de quien pagó.
        if (lim.soloPagado && this.planDelSello(p, ahora, { ...lim, soloPagado: false })) return { ok: false, motivo: "fondo" };
        const vencieron = titular !== null ? this.quedanDeLaBolsa(titular, ahora).vencieron : this.quedanDeLaCuenta(p.cuenta, ahora).vencieron;
        return { ok: false, motivo: "sin-sorteos", vencieron };
      }
      tomar = evento.tomar;
    }
    const tope = p.metodo === "seal" ? cupo.maxSellos : cupo.maxSorteos;
    const usados = p.metodo === "seal" ? cupo.sellos : cupo.sorteos;
    if (usados >= tope) return { ok: false, motivo: "cupo-cuenta", que: p.metodo === "seal" ? "sellos" : "sorteos", liberaEn: cupo.liberaEn, max: tope };
    const dia = p.metodo === "seal" ? this.topeDe({ cuenta: p.cuenta, titular }, ahora, lim) : null;
    if (dia && dia.liberaEn !== null) return { ok: false, motivo: "cupo-cuenta", que: "sellos", liberaEn: dia.liberaEn, max: dia.max };
    // Si con este sello y los que siguen en su evento pasa de lo que tiene siempre, lo que sigue queda dado mientras el evento dure: el que
    // llega a 8 ya lo recibe, y no el noveno. También en el que se abre con otro que ya lo tenía: ese termina antes.
    const trae = evento?.plan.que !== "abre" ? 2 : titular !== null ? TANDAS_CON_LLAVE : TANDAS_SIN_LLAVE;
    const pase = dia?.regalo?.entra === true && dia.regalo.usados + trae > SELLOS_DE_REGALO;

    // Lo de la persona sale de su bolsa de sellos; lo de las G, del tope general. Ninguno toca al otro.
    let guardada: string | null = null;
    let loGuardado = lim.reservaSorteo;
    if (p.metodo === "draw") {
      const desde = ahora - this.duraLaReserva(titular !== null);
      const r = p.selloHash
        ? this.filas("SELECT hash, stroops FROM reserva WHERE hash = ? AND usada IS NULL AND creado > ?", p.selloHash, desde)[0]
        : this.filas("SELECT hash, stroops FROM reserva WHERE cuenta = ? AND usada IS NULL AND creado > ? ORDER BY creado LIMIT 1", p.cuenta, desde)[0];
      guardada = r ? String(r.hash) : null;
      if (r) loGuardado = Number(r.stroops);
    }
    // Con lo apartado para quien pagó hay dos bolsas. Quien pagó un evento de empresa sella en cualquiera de las dos. Un sorteo también mira
    // las dos, sea de quien sea la lista: primero la de su sello, que es donde está lo que guardó. Lo gratis sella solo en la general.
    const lista = p.selloHash ?? guardada;
    const paga = titular !== null || !this.apartado ? null : p.metodo === "draw" ? this.apartado.quienPagoLaLista(lista) : this.quienPaga(p.cuenta, evento, ahora, lim);
    // En las dos bolsas se deja el primer cierre de cada evento pagado que todavía no cerró. No lo deja quien hace el suyo, ni el sorteo de
    // una lista que pagó una empresa: esa ya cerró.
    const quien = { paga, primeros: p.metodo === "seal" ? this.primerosDeOtros(p.cuenta, evento, paga, ahora, lim) : paga === null || paga === "empresa" ? 0 : (this.apartado?.sinCerrar(ahora) ?? 0) };
    const lados: readonly Lado[] =
      titular !== null ? ["llave"] : !this.apartado ? ["cuentas"] : p.metodo === "seal" ? this.bolsasDe(paga) : this.apartado.esDeEmpresa(lista) ? ["empresa", "cuentas"] : ["cuentas", "empresa"];
    // Con la red cara grabar el sorteo también sale caro: el sello de quien pagó guarda para él tanto como cuesta.
    const guarda = paga === "empresa" ? Math.max(lim.reservaSorteo, p.estimado) : lim.reservaSorteo;
    // Lo que apartaron los eventos de los demás no se puede gastar para abrir el primero. A quien está en el medio del suyo no lo frena:
    // solo lo gastado, igual que sin la regla. A quien pagó un evento de empresa, tampoco.
    const apartado = evento && lim.evento && paga !== "empresa" ? this.eventos.apartado(titular !== null, ahora, evento.propios) : 0;
    // La tanda que un evento apartó al abrir es su lugar: usarla no le saca nada a nadie.
    const suyo = evento ? (this.eventos.costoApartado(titular !== null, ahora, evento.propios) ?? 0) : 0;
    const enBolsa = (donde: Lado, i: number) => {
      const falta = p.metodo === "seal" ? p.estimado + guarda : guardada && i === 0 ? Math.max(0, p.estimado - 2 * Math.max(loGuardado, lim.reservaSorteo)) : p.estimado;
      const queda = this.topeDelLado(donde, lim) - this.gastoDelDia(donde, ahora) - falta;
      const sobra = this.sinTocarLosPrimeros(donde, quien, ahora, lim) - falta;
      // Un sorteo que cabe en lo guardado (falta = 0) no vuelve a pedirle al presupuesto: lo sellado siempre se puede sortear.
      return { deEmpresa: donde === "empresa", falta, libre: Math.min(queda - apartado, sobra), cabe: falta === 0 || (queda - (evento?.propios.length ? 0 : apartado) >= 0 && (sobra >= 0 || falta <= suyo)) };
    };
    const bolsa = lados.map(enBolsa).find((b) => b.cabe);
    if (!bolsa) return { ok: false, motivo: "fondo" };
    const { deEmpresa } = bolsa;

    this.sql.transaccion(() => {
      if (titular === null) this.apartado?.anotarSello(p.hash, deEmpresa, ahora);
      if (titular === null) {
        this.sql.exec(
          "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, ?, ?, ?, 'reservado', ?, NULL, ?) ON CONFLICT(hash) DO UPDATE SET cuenta = excluded.cuenta, metodo = excluded.metodo, mes = excluded.mes, creado = excluded.creado, estado = 'reservado', estimado = excluded.estimado, real = NULL, vence = excluded.vence",
          p.hash,
          p.cuenta,
          p.metodo,
          cupo.mes,
          ahora,
          p.estimado,
          p.vence,
        );
      } else {
        this.sql.exec(
          "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence, titular) VALUES (?, ?, ?, ?, ?, 'reservado', ?, NULL, ?, ?) ON CONFLICT(hash) DO UPDATE SET cuenta = excluded.cuenta, metodo = excluded.metodo, mes = excluded.mes, creado = excluded.creado, estado = 'reservado', estimado = excluded.estimado, real = NULL, vence = excluded.vence, titular = excluded.titular",
          p.hash,
          p.cuenta,
          p.metodo,
          cupo.mes,
          ahora,
          p.estimado,
          p.vence,
          titular,
        );
      }
      this.sql.exec("INSERT OR IGNORE INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, ?, 0, 0)", clave, cupo.mes);
      this.sql.exec(`UPDATE cuentas SET ${p.metodo === "seal" ? "sellos = sellos + 1" : "sorteos = sorteos + 1"} WHERE cuenta = ? AND mes = ?`, clave, cupo.mes);
      if (p.metodo === "seal") this.sql.exec("INSERT OR REPLACE INTO reserva (hash, cuenta, creado, stroops, usada) VALUES (?, ?, ?, ?, NULL)", p.hash, p.cuenta, ahora, guarda);
      else if (guardada) this.sql.exec("UPDATE reserva SET usada = ? WHERE hash = ?", p.hash, guardada);
      if (p.metodo === "draw" && p.selloHash) {
        // Un `draw` del sello que ya entró bien, o que todavía puede entrar, no pierde su lugar: si este se devuelve, el sello sigue
        // sabiendo cuál se pagó.
        const vivos = "SELECT hash FROM uso WHERE metodo = 'draw' AND (estado = 'ok' OR (estado IN ('reservado','enviado') AND vence >= ?))";
        const anotar = `UPDATE reserva SET usada = ? WHERE hash = ? AND (usada IS NULL OR usada NOT IN (${vivos}))`;
        this.sql.exec(anotar, p.hash, p.selloHash, Math.floor(ahora / 1000));
      }
      if (p.metodo === "seal" && porSorteos && p.sello) {
        this.sql.exec("INSERT OR REPLACE INTO sellos_portero (hash, organizador, huella_lista, ronda, ms) VALUES (?, ?, ?, ?, ?)", p.hash, p.cuenta, p.sello.huellaLista, p.sello.ronda, ahora);
      }
      for (const t of tomar) {
        this.sql.exec("UPDATE derechos SET usados = usados + ? WHERE id = ?", t.cuantos, t.id);
        this.sql.exec("INSERT INTO consumos (hash, derecho, cuantos) VALUES (?, ?, ?) ON CONFLICT(hash, derecho) DO UPDATE SET cuantos = consumos.cuantos + excluded.cuantos", p.hash, t.id, t.cuantos);
      }
      if (evento) {
        const { plan, dueno, propios, deCampana, cierres } = evento;
        const llave = titular !== null;
        // Quien pagó no aparta la tanda que sigue: su lugar sería el del primer cierre de otra empresa que también pagó.
        const aparta = plan.que === "abre" && paga !== "empresa" ? this.eventos.cuantasAparta(bolsa.libre, bolsa.falta, llave, deCampana) : 0;
        this.eventos.anotar(plan, { hash: p.hash, dueno, llave, ganadores: p.ganadores, deCampana, ...(cierres === undefined ? {} : { cierres }), aparta, reserva: guarda, propios, pase }, ahora);
        // El tope del pack, en la misma jugada que gasta el evento: dos sellos a la vez no toman el último lugar los dos.
        if (llave) this.packs.anotar(p.hash, ahora);
      }
    });
    const despues = this.consultar(clave, ahora, lim);
    return { ok: true, quedan: despues.quedan, quedanSorteos: despues.quedanSorteos, yaContado: false };
  }

  // ---------- el evento entero cuenta como uno (`eventos.ts`) ----------

  /** De quién son los eventos de un sello: la persona de la llave, o la cuenta G con la persona a la que está unida. */
  private duenoDe(titular: string | null, cuenta: string): Dueno {
    return titular !== null ? { persona: titular, cuenta: null } : { persona: this.personaUnida({ cuenta }), cuenta };
  }

  /**
   * Qué hace este sello con los eventos de su dueño y de qué derechos sale lo que gasta, sin escribir nada. null si no alcanzan. Un
   * evento que se abre por el proveedor sale primero de los sorteos de una campaña, si los hay: con ellos entran las 8 tandas. Y el que
   * agranda uno abierto los deja para el final, por los dos caminos: así no le saca las 8 al evento de la campaña si hay otro.
   *
   * La cortesía es para la persona que no tiene ningún sorteo, y solo para un sello que gastaría uno: con más de 50 premios, o con un
   * sorteo todavía libre, no pasa.
   *
   * Con lo apartado para quien pagó, un evento nuevo puede tener que salir de lo pagado (`soloPagado`): lo que no lo es no se mira, y `/cupo`
   * ya lo dijo antes del toque. El que ya empezó sigue hasta donde da, sea de quien sea: a nadie se lo corta entre un sorteo y el que sigue,
   * con la gente mirando.
   */
  private planDelSello(p: { cuenta: string; ganadores?: number | null; titular?: string | null }, ahora: number, lim: Pick<Limites, "evento" | "soloPagado">): PlanConSorteos | null {
    const plan = this.planCon(p, ahora, lim);
    if (p.titular || !this.apartado || !lim.soloPagado || plan?.plan.que === "entra") return plan;
    return this.planCon(p, ahora, lim, "pagado");
  }

  /**
   * El tope de sellos de una persona en 24 horas, cuántos más deja y, si está lleno, cuándo vuelve. null sin la regla del evento o con una
   * cuenta verificada, que tiene los suyos.
   *
   * Son `porDia` para todos menos para quien solo tiene sorteos de regalo (`regalo`), que tiene siempre `SELLOS_DE_REGALO` y llega a los
   * demás si entran: así en la bolsa del día queda lugar para todos. Los que fallaron o entraron tarde cuentan para `porDia`
   * y no para los suyos. Entran si ya se los dieron en uno de sus eventos abiertos, o si lo ocupado (lo gastado, lo apartado y lo que ya se
   * les dio a otros) y lo que a esta persona le falta para `porDia` caben en la parte de la bolsa que dice `parteDelRegalo` (`entra`: hay
   * que anotarlo al sellar). La misma cuenta para avisar y para sellar: cada sello va al promedio del día, y no a lo que cuesta este.
   *
   * Mientras no se los dieron, `quedan` dice solo los que le faltan para los suyos: lo dicho antes de abrir puede crecer (`crece`), y no
   * achicarse a mitad del evento. El sello que llega a los suyos le da los demás, si entran. Si ese día no entraban y recién después hay
   * lugar, dice uno solo: los que siguen quedan dados con él, y hasta entonces se lo puede llevar otro (`prestado`).
   *
   * Sin ningún sorteo y con su evento abierto pasan también las tandas de cortesía, las que entren dejando lugar para que otra persona
   * abra el suyo y selle otra vez. Y si ya no puede hacer nada sin sumar un sorteo, no se le habla de los de regalo.
   */
  private topeDe(p: { cuenta: string; titular: string | null }, ahora: number, lim: LimDelDia): TopeDelDia | null {
    const { porDia = null, parteDelRegalo } = lim.evento ?? {};
    if (porDia === null) return null;
    const dueno = this.duenoDe(p.titular, p.cuenta);
    const dia = this.eventos.delDia(dueno, ahora, porDia);
    const entero: TopeDelDia = { max: porDia, quedan: Math.max(0, porDia - dia.usados), liberaEn: dia.liberaEn };
    if (parteDelRegalo === undefined || !this.eventos.listos() || entero.quedan === 0 || !this.soloTieneRegalo(p, dueno.persona) || !this.leAlcanza({ ...p, ganadores: 1 }, ahora, lim)) return entero;
    const llave = p.titular !== null;
    const propios = this.eventos.abiertos(dueno, ahora);
    const { usados, liberaEn } = this.eventos.delDia(dueno, ahora, SELLOS_DE_REGALO, true);
    if (this.eventos.tienePase(propios, llave)) return { ...entero, regalo: { usados, entra: true } };
    const donde = llave ? "llave" : "cuentas";
    const mios = propios.map((ev) => ev.id);
    // Quien pagó o recibió otra cosa tiene los 12 sin pase: lo que le falta no es un lugar dado.
    const otros = this.eventos.conPase(llave, ahora).filter((o) => !o.eventos.some((id) => mios.includes(id)) && this.soloTieneRegalo({ cuenta: o.dueno.cuenta ?? "", titular: o.dueno.persona }, this.duenoDe(o.dueno.persona, o.dueno.cuenta ?? "").persona));
    const dados = otros.reduce((n, o) => n + Math.max(0, porDia - this.eventos.delDia(o.dueno, ahora, porDia).usados), 0);
    const cadaUno = Math.max(1, this.selloDelDia(llave, ahora) + lim.reservaSorteo);
    const ocupado = this.gastoDelDia(donde, ahora) + this.eventos.apartado(llave, ahora, [...mios, ...otros.flatMap((o) => o.eventos)]) + dados * cadaUno;
    const bolsa = this.topeDelLado(donde, lim);
    const entra = ocupado + entero.quedan * cadaUno <= (bolsa * parteDelRegalo) / 100;
    const regalo = { usados, entra };
    if (usados < SELLOS_DE_REGALO) {
      const quedan = Math.min(entero.quedan, SELLOS_DE_REGALO - usados);
      return { max: SELLOS_DE_REGALO, quedan, liberaEn: null, crece: entra && quedan < entero.quedan, regalo };
    }
    if (entra) return { ...entero, quedan: 1, crece: entero.quedan > 1, prestado: true, regalo };
    const conCortesia = SELLOS_DE_REGALO + TANDAS_DE_CORTESIA;
    const deCortesia = llave && mios.length > 0 && !this.elegirPara("entra", p.cuenta, p.titular, 1, ahora) ? Math.min(entero.quedan, conCortesia - usados, Math.floor((bolsa - ocupado) / cadaUno) - LUGAR_PARA_OTRO) : 0;
    return deCortesia > 0 ? { max: conCortesia, quedan: deCortesia, liberaEn: null, prestado: true, regalo } : { max: SELLOS_DE_REGALO, quedan: 0, liberaEn, regalo };
  }

  /**
   * Cuántas personas con solo sorteos de regalo llegaron a `SELLOS_DE_REGALO`, tienen un evento abierto y hoy no pueden seguir, en cada
   * bolsa. Para el estado de quien opera: con eso el vigilante avisa que hay que subir el tope. También si ya llenaron ese evento: con
   * sorteos sin usar, su lista que sigue es la que no entra, y no hay cómo saber si la quieren. Los sellos se suman por persona, como en
   * el tope, y cada persona se cuenta una vez. Sin cuentas. `limDe`: los límites de cada una.
   */
  esperanPorRegalo(ahora: number, limDe: (p: { cuenta: string; titular: string | null }) => LimDelDia): { esperanCuentas: number; esperanLlave: number } {
    const n = { esperanCuentas: 0, esperanLlave: 0 };
    const quien = this.hayTitular ? "titular" : "NULL";
    const personas = new Map<string, { sellos: number; caminos: Array<{ cuenta: string; titular: string | null }> }>();
    for (const f of this.filas(
      `SELECT ${quien} AS titular, MIN(cuenta) AS cuenta, COUNT(*) AS sellos FROM uso WHERE creado > ? AND metodo = 'seal' AND estado IN ${ESTADOS_QUE_GASTAN} GROUP BY COALESCE(${quien}, cuenta) ORDER BY ${quien} IS NULL`,
      ahora - DIA_MS,
    )) {
      const p = { cuenta: String(f.cuenta), titular: f.titular === null ? null : String(f.titular) };
      const suya = this.duenoDe(p.titular, p.cuenta).persona ?? p.cuenta;
      const de = personas.get(suya) ?? { sellos: 0, caminos: [] };
      de.sellos += Number(f.sellos);
      de.caminos.push(p);
      personas.set(suya, de);
    }
    const espera = (p: { cuenta: string; titular: string | null }): boolean => {
      const dia = this.topeDe(p, ahora, limDe(p));
      return dia?.regalo !== undefined && dia.liberaEn !== null && this.eventos.abiertos(this.duenoDe(p.titular, p.cuenta), ahora).length > 0;
    };
    for (const { sellos, caminos } of personas.values()) {
      const por = sellos < SELLOS_DE_REGALO ? undefined : caminos.find(espera);
      if (por) n[por.titular === null ? "esperanCuentas" : "esperanLlave"]++;
    }
    return n;
  }

  /** Si tuvo sorteos y todos son de regalo (`gratis`), también los usados y los vencidos: quien pagó una vez queda afuera para siempre. */
  private soloTieneRegalo(p: { cuenta: string; titular: string | null }, persona: string | null): boolean {
    const [donde, enlaces] = persona !== null ? this.dondeDeLaBolsa(persona, p.titular === null ? p.cuenta : null) : (["cuenta = ?", [p.cuenta]] as const);
    return this.filas(`SELECT MAX(origen <> 'gratis') AS otro FROM derechos WHERE ${donde}`, ...enlaces)[0]?.otro === 0;
  }

  /** De qué bolsas de red puede salir un sello por el proveedor, en el orden en que se prueban, según quién pagó. */
  private bolsasDe(paga: QuienPaga | null): readonly Lado[] {
    return paga === "empresa" ? ["empresa", "cuentas"] : ["cuentas"];
  }

  private planCon(p: { cuenta: string; ganadores?: number | null; titular?: string | null }, ahora: number, lim: Pick<Limites, "evento">, solo?: SoloDe): PlanConSorteos | null {
    const titular = p.titular ?? null;
    const llave = titular !== null;
    const prendida = lim.evento !== undefined && this.eventos.listos();
    const dueno = this.duenoDe(titular, p.cuenta);
    const abiertos = this.abiertosPara(dueno, llave, ahora);
    const propios = abiertos.map((ev) => ev.id);
    const apartado = llave ? null : this.apartado;
    const plan = planDe(apartado && solo ? abiertos.filter((ev) => apartado.eventoDe(solo, ev.id)) : abiertos, p.ganadores, llave, prendida);
    const enUnoDeEmpresa = apartado !== null && plan.que === "entra" && apartado.eventoDe("empresa", plan.evento);
    if (plan.cuantos === 0) return { plan, dueno, propios, tomar: [], deCampana: false, deEmpresa: enUnoDeEmpresa };
    const tomar = this.elegirPara(plan.que, p.cuenta, titular, plan.cuantos, ahora, solo);
    if (tomar) {
      const deCampana = plan.que !== "suelto" && this.algunoDeCampana(tomar);
      // Los cierres son los de su pago también si lo estrena con la llave. La bolsa de los eventos de empresa, nunca con ella.
      const lleva = this.apartado;
      const suyos = lleva ? this.deEmpresaEntre(tomar) : [];
      const cierres = lleva && deCampana ? { cierres: Math.max(...suyos.map((id) => lleva.cierresDe(id))) } : {};
      return { plan, dueno, propios, tomar, deCampana, ...cierres, deEmpresa: enUnoDeEmpresa || (apartado !== null && suyos.length > 0) };
    }
    const cortesia = prendida && sorteosDeUnSello(p.ganadores) === 1 ? cortesiaDe(abiertos, llave) : null;
    return cortesia ? { plan: { que: "entra", evento: cortesia.evento, cuantos: 0, cortesia: true }, dueno, propios, tomar: [], deCampana: false, deEmpresa: false } : null;
  }

  /** Los eventos abiertos donde puede entrar quien cierra así: el que abrió un pack, solo con la huella. */
  private abiertosPara(dueno: Dueno, llave: boolean, ahora: number): ReturnType<Eventos["abiertos"]> {
    const abiertos = this.eventos.abiertos(dueno, ahora);
    return llave ? abiertos : abiertos.filter((ev) => !this.packs.abrio(ev.id));
  }

  /** De qué derechos sale lo que gasta un sello según lo que hace: el mismo orden para sellar y para avisar antes del toque. */
  private elegirPara(que: Plan["que"], cuenta: string, titular: string | null, cuantos: number, ahora: number, solo?: SoloDe): Array<{ id: number; cuantos: number }> | null {
    const campana = que === "entra" ? "ultima" : que === "abre" && titular === null ? "primera" : null;
    return titular !== null ? this.elegirDerechosDePersona(titular, cuantos, ahora, campana) : this.elegirDerechos(cuenta, cuantos, ahora, campana, solo);
  }

  /** De esos derechos, los de una empresa. */
  private deEmpresaEntre(tomar: ReadonlyArray<{ id: number }>): number[] {
    return tomar.map((t) => t.id).filter((id) => this.filas(`SELECT 1 AS n FROM derechos WHERE id = ?${soloDe("empresa")}`, id).length > 0);
  }

  /** Si con alguno de estos se estrena lo que dio la inscripción paga de una campaña: las tandas de más son del primer evento que lo gasta, y no de cada uno. */
  private algunoDeCampana(tomar: ReadonlyArray<{ id: number }>): boolean {
    return tomar.some((t) => this.filas("SELECT 1 AS n FROM derechos WHERE id = ? AND origen = 'campana' AND usados = 0", t.id).length > 0);
  }

  /** El tope de sellos de una persona cada 24 horas, si está lleno: cuándo vuelve y cuántos son. Solo con la regla del evento. */
  topeDelDia(p: { cuenta: string; titular?: string | null }, ahora: number, lim: LimDelDia): { liberaEn: number; max: number } | null {
    const dia = this.topeDe({ cuenta: p.cuenta, titular: p.titular ?? null }, ahora, lim);
    return !dia || dia.liberaEn === null ? null : { liberaEn: dia.liberaEn, max: dia.max };
  }

  /** Si a este sello le alcanzan los sorteos ahora, con los eventos contados. Solo mira: lo que vale se vuelve a mirar al reservar. */
  leAlcanza(p: { cuenta: string; titular: string | null; ganadores: number }, ahora: number, lim: Pick<Limites, "evento">): boolean {
    return this.planDelSello(p, ahora, lim) !== null;
  }

  /**
   * Lo del evento de hoy para quien pregunta por una cuenta o por una persona de la llave, para que la página lo diga antes del toque.
   * null con la regla apagada y sin ningún evento abierto: entonces la respuesta del portero es la de siempre.
   */
  eventoDe(p: { cuenta: string; titular: string | null }, ahora: number, lim: Limites): EventoParaElSitio | null {
    const prendida = lim.evento !== undefined && this.eventos.listos();
    const llave = p.titular !== null;
    const dueno = this.duenoDe(p.titular, p.cuenta);
    const abiertos = this.abiertosPara(dueno, llave, ahora);
    if (!prendida && !abiertos.length) return null;
    const mes = this.consultar(p.titular ?? p.cuenta, ahora, lim);
    const dia = this.topeDe(p, ahora, lim);
    const quedanHoy = dia ? dia.quedan : mes.quedan;
    // De los dos topes, el que deja menos. Sin ninguno para sellar, el que tarda más en volver.
    const manda = quedanHoy < mes.quedan ? "dia" : "mes";
    const vuelve = Math.max(mes.quedan <= 0 ? mes.liberaEn : 0, dia?.liberaEn ?? 0);
    const tope = { quedan: Math.min(quedanHoy, mes.quedan), max: manda === "dia" && dia ? dia.max : mes.maxSellos, faltaMs: vuelve > 0 ? Math.max(0, vuelve - ahora) : null, ...(dia?.regalo && (dia.liberaEn !== null || dia.prestado) && mes.quedan > 0 ? { deRegalo: true as const } : {}), ...(dia?.crece && manda === "dia" ? { crece: true as const } : {}) };
    // De dónde sale lo que gastaría cada sello, con el mismo orden que usa al reservar: la llave también puede estrenar lo de una campaña,
    // y con más de 50 premios puede ser el segundo que gasta.
    const apartado = llave ? null : this.apartado;
    // Con los créditos que hay reservados para quien pagó, solo lo que abre un evento sale de lo pagado (`planDelSello`).
    const solo = apartado && lim.soloPagado ? "pagado" : undefined;
    const queTomaria = (que: Plan["que"], cuantos: number) => this.elegirPara(que, p.cuenta, p.titular, cuantos, ahora, que === "abre" ? solo : undefined) ?? [];
    const estrena = (que: Plan["que"], cuantos: number): boolean => this.algunoDeCampana(queTomaria(que, cuantos));
    const campana = { uno: estrena("abre", 1), dos: estrena("abre", 2), alAgrandar: abiertos.length > 0 && estrena("entra", 1) };
    if (!apartado || !prendida) return this.eventos.paraElSitio(abiertos, { llave, prendida, campana, lugar: !prendida || !this.bolsaLlena(p, ahora, lim), caben: prendida ? this.cuantosCaben(llave ? "llave" : "cuentas", abiertos, ahora, lim) : undefined, tope }, ahora);
    const cierres = campana.uno ? Math.max(...this.deEmpresaEntre(queTomaria("abre", 1)).map((id) => apartado.cierresDe(id))) : undefined;
    const empresa = this.loDeLaEmpresa(p.cuenta, abiertos, ahora, lim);
    return this.eventos.paraElSitio(
      abiertos,
      { llave, prendida, campana: { ...campana, ...(cierres === undefined ? {} : { cierres }) }, ...this.lugarDe(p.cuenta, abiertos, ahora, lim), tope, ...(empresa ? { empresa } : {}) },
      ahora,
    );
  }

  /**
   * Si hoy entra otro sello de esta cuenta, con lo apartado para quien pagó: en alguna bolsa de donde saldría, y si no es gratis cuando ya no
   * queda para lo gratis. Y cuántos caben, salvo para quien pagó un evento de empresa, que tiene sus cierres guardados en dos bolsas.
   */
  private lugarDe(cuenta: string, abiertos: ReadonlyArray<{ id: number }>, ahora: number, lim: Limites): { lugar: boolean; caben?: LoQueCabe } {
    const plan = this.planDelSello({ cuenta, ganadores: 1 }, ahora, lim);
    if (!plan && lim.soloPagado && this.planDelSello({ cuenta, ganadores: 1 }, ahora, { ...lim, soloPagado: false })) return { lugar: false };
    const paga = this.quienPaga(cuenta, plan, ahora, lim);
    const quien = { paga, primeros: this.primerosDeOtros(cuenta, plan, paga, ahora, lim) };
    const lugar = this.bolsasDe(paga).some((donde) => !this.sinLugar(donde, abiertos.map((ev) => ev.id), ahora, lim, quien));
    return { lugar, ...(paga === "empresa" ? {} : { caben: this.cuantosCaben("cuentas", abiertos, ahora, lim, quien) }) };
  }

  /**
   * Cuántos sellos de una persona caben hoy en su bolsa, para no prometerle más. `seguros` deja quieto lo que apartaron los demás. Pero
   * después de abrir su evento a la persona la frena nada más que lo gastado, y puede que ellos no usen lo suyo: son `todos`.
   */
  private cuantosCaben(donde: "llave" | "cuentas", propios: ReadonlyArray<{ id: number }>, ahora: number, lim: Limites, quien: { paga: QuienPaga | null; primeros: number } = { paga: null, primeros: 0 }): LoQueCabe {
    const conLlave = donde === "llave";
    const cadaUno = Math.max(1, this.selloDelDia(conLlave, ahora) + lim.reservaSorteo);
    const libre = this.topeDelLado(donde, lim) - this.gastoDelDia(donde, ahora);
    const deja = this.sinTocarLosPrimeros(donde, quien, ahora, lim);
    const con = (apartado: number): number => Math.max(1, Math.floor(Math.min(libre - apartado, deja) / cadaUno));
    return { seguros: con(propios.length ? 0 : this.eventos.apartado(conLlave, ahora)), todos: con(0) };
  }

  /** El evento de empresa de esta cuenta, en curso o sin usar: cuántos cierres le quedan y qué le falta al servicio. null si no tiene. */
  private loDeLaEmpresa(cuenta: string, abiertos: ReadonlyArray<{ id: number; maxSinLlave: number; sinLlave: number }>, ahora: number, lim: Limites): EventoParaElSitio["empresa"] | null {
    const plan = this.planCon({ cuenta, ganadores: 1 }, ahora, lim, "empresa");
    if (!this.apartado || !plan?.deEmpresa) return null;
    const { plan: que, cierres } = plan;
    const enCurso = que.que === "entra" ? abiertos.find((ev) => ev.id === que.evento) : undefined;
    const quedan = enCurso ? Math.max(0, enCurso.maxSinLlave - enCurso.sinLlave) : (cierres ?? TANDAS_SIN_LLAVE);
    // Falta red si su próximo cierre, con la red en lo más caro, no entra en ninguna de las dos bolsas: se avisa antes de que suba.
    const quien = { paga: "empresa", primeros: this.primerosDeOtros(cuenta, plan, "empresa", ahora, lim) } as const;
    const entra = this.bolsasDe("empresa").some((donde) => Math.min(this.topeDelLado(donde, lim) - this.gastoDelDia(donde, ahora), this.sinTocarLosPrimeros(donde, quien, ahora, lim)) >= CIERRE_CARO);
    const falta = !entra ? "red" : lim.faltanCreditos ? "creditos" : null;
    return { cierres: quedan, ...(falta ? { falta } : {}) };
  }

  // ---------- los eventos del contrato v3 (`eventos-v3.ts`) ----------

  /**
   * Por qué no se paga esta llamada en un evento, o null. Es de quien la firma: el evento lo abrió el servicio y la cuenta está anotada.
   * Y es una sola a la vez por paso: con otra en camino, la segunda fallaría y la red la cobraría igual.
   */
  noVaV3(p: { hash: string; cuenta: string; llamada: LlamadaV3 }, ahora: number): NoDelEvento | null {
    const { llamada: l, cuenta } = p;
    const ev = this.eventosV3.leer(l.evento);
    if (l.metodo === "open") return ev?.entro ? { motivo: "evento-abierto" } : (ev?.enCamino(l, p.hash, ahora) ?? null);
    if (!ev?.abierto || (l.metodo === "draw" && !ev.sello(l.tanda))) return { motivo: "evento-ajeno" };
    if (!ev.puedeSellar(cuenta)) return { motivo: "cuenta-sin-anotar" };
    return l.metodo === "seal" && l.ronda !== null && l.ronda > ev.termina ? { motivo: "fuera-de-plazo" } : ev.enCamino(l, p.hash, ahora);
  }

  /**
   * Reserva una llamada de un evento, de una vez y sin escribir nada si no va. Abrir gasta un sorteo oficial, o dos si se declaran o
   * trae más de 50 premios, y cuenta otro tanto en el mes de quien abre. Lo demás no gasta nada, salvo el sello que pasa de 50 premios
   * sin que nadie lo haya declarado, que toma el segundo. Lo declarado y el pase valen solo al abrir: si valieran en un sello, un
   * aparato gastaría el segundo sorteo de quien abrió sin sellar esos premios. Todo cuenta en el tope del día, como los sellos y los sorteos de la v2.
   */
  reservarV3(
    p: { hash: string; cuenta: string; llamada: LlamadaV3; estimado: number; vence: number; declarados: number; pase: string | null },
    ahora: number,
    lim: Limites & { topeTx: number },
  ): ReservadoV3 {
    const l = p.llamada;
    const previa = this.buscar(p.hash);
    if (previa && previa.estado !== "devuelto") return { ok: true, yaContado: true };
    const no = this.noVaV3(p, ahora);
    if (no) return { ok: false, ...no };
    const ev = this.eventosV3.leer(l.evento) ?? new CuentaDelEvento({ evento: l.evento, cuenta: p.cuenta, mes: mesUtc(ahora), sorteos: 0, pase: p.pase, ampliado: 0, topeTx: lim.topeTx, entro: false }, []);
    const { sorteos: tenia } = ev.guardado;
    const sella = l.metodo === "open" || l.metodo === "seal";
    const declarados = l.metodo === "open" ? p.declarados : 0;
    const pide = sella ? sorteosPorPremios(Math.max(ev.premios(l), declarados)) : 0;
    const sorteos = Math.max(tenia, pide);
    const tope = ev.entra(l, sorteos, { estimado: p.estimado, grabar: 2 * lim.reservaSorteo, topeTx: lim.topeTx });
    if (tope) return { ok: false, ...tope };
    const toma = this.tomarParaElEvento(ev.guardado, sorteos - tenia, ahora, lim);
    if (!toma.ok) return toma;
    // Un evento que pagó un pack: cada sello ocupa uno de sus sorteos. Si lo abrió otro derecho y el pack solo lo agrandó, lleno el pack sigue igual.
    const packs = sella ? this.packs.delGasto(l.evento, toma.derechos) : [];
    if (packs.length && !this.packs.tieneLugar(packs) && this.packs.atado(l.evento, this.eventosV3.gastoAlAbrir(l.evento), toma.derechos)) return { ok: false, motivo: "sin-sorteos", vencieron: this.quedanDeLaCuenta(p.cuenta, ahora).vencieron };

    const guardada = l.metodo === "draw" ? this.eventosV3.guardadoPara(l.evento, l.tanda) : null;
    const falta = sella ? p.estimado + lim.reservaSorteo : guardada ? Math.max(0, p.estimado - 2 * lim.reservaSorteo) : p.estimado;
    if (falta > 0 && this.gastoDeLaVentana(ahora) + this.reservadoParaSorteos(ahora) + falta > lim.topeGeneral) return { ok: false, motivo: "fondo" };

    const metodo: MetodoDeEvento = `v3-${l.metodo}`;
    this.sql.transaccion(() => {
      this.sql.exec(
        "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, ?, ?, ?, 'reservado', ?, NULL, ?) ON CONFLICT(hash) DO UPDATE SET cuenta = excluded.cuenta, metodo = excluded.metodo, mes = excluded.mes, creado = excluded.creado, estado = 'reservado', estimado = excluded.estimado, real = NULL, vence = excluded.vence",
        p.hash,
        p.cuenta,
        metodo,
        mesUtc(ahora),
        ahora,
        p.estimado,
        p.vence,
      );
      this.eventosV3.anotar({ hash: p.hash, llamada: l, guardado: { ...ev.guardado, sorteos, pase: p.pase ?? ev.guardado.pase }, declarados, pide }, ahora);
      toma.escribir();
      this.packs.ocupar(p.hash, packs, ahora);
      if (sella) this.sql.exec("INSERT OR REPLACE INTO reserva (hash, cuenta, creado, stroops, usada) VALUES (?, ?, ?, ?, NULL)", p.hash, cuentaDeReserva(l.evento), ahora, lim.reservaSorteo);
      else if (guardada) this.sql.exec("UPDATE reserva SET usada = ? WHERE hash = ?", p.hash, guardada);
    });
    return { ok: true, yaContado: false };
  }

  /** La cuenta que abrió un evento, si sigue abierto y el pase es el suyo, o por qué no se le suma nada. */
  duenoDelPase(p: { evento: string; pase: string }): { ok: true; cuenta: string } | { ok: false; motivo: "evento-ajeno" } | { ok: false; motivo: "pase" } {
    const ev = this.eventosV3.leer(p.evento);
    if (!ev?.abierto) return { ok: false, motivo: "evento-ajeno" };
    if (ev.guardado.pase === null || ev.guardado.pase !== p.pase) return { ok: false, motivo: "pase" };
    return { ok: true, cuenta: ev.guardado.cuenta };
  }

  /**
   * Suma premios a un evento abierto, antes de sellarlos: si pasa de 50 toma el segundo sorteo oficial de quien lo abrió. Pide el pase
   * que se dejó al abrir (`pase` es su huella), porque el número del evento lo ve cualquiera. Si ya lo tenía no gasta
   * nada, pero lo deja fijo: podía ser de un sello en el aire, y se devolvería si ese sello no entra.
   */
  ampliarV3(p: { evento: string; premios: number; pase: string }, ahora: number, lim: Limites): ReservadoV3 | { ok: false; motivo: "pase" } {
    const de = this.duenoDelPase(p);
    if (!de.ok) return de;
    const ev = this.eventosV3.leer(p.evento);
    if (!ev) return { ok: false, motivo: "evento-ajeno" };
    const sorteos = sorteosPorPremios(p.premios);
    const termino = ahora > ev.termina * 1_000;
    if (sorteos <= ev.guardado.sorteos) {
      // Con uno no hay nada que fijar, y terminada la noche nadie sella más.
      if (sorteos > Math.max(1, ev.guardado.ampliado) && !termino) this.eventosV3.ampliar(p.evento, sorteos);
      return { ok: true, yaContado: true };
    }
    if (termino) return { ok: false, motivo: "fuera-de-plazo" };
    const toma = this.tomarParaElEvento(ev.guardado, sorteos - ev.guardado.sorteos, ahora, lim);
    if (!toma.ok) return toma;
    this.sql.transaccion(() => {
      this.eventosV3.ampliar(p.evento, sorteos);
      toma.escribir();
      this.packs.ajustar(toma.derechos);
    });
    return { ok: true, yaContado: false };
  }

  /**
   * De dónde salen los sorteos que gasta un evento, sin escribir nada hasta `escribir`. Van en `consumos` con el número del evento y no
   * con el de una transacción: son del evento entero. Cuentan en el mes en que se abrió, y es ese el que se mira.
   */
  private tomarParaElEvento(
    ev: { evento: string; cuenta: string; mes: string },
    cuantos: number,
    ahora: number,
    lim: Limites,
  ): { ok: true; escribir: () => void; derechos: number[] } | Extract<Reservado, { ok: false }> {
    if (cuantos <= 0) return { ok: true, escribir: () => {}, derechos: [] };
    const tomar = lim.porSorteos ? this.elegirDerechos(ev.cuenta, cuantos, ahora, null, undefined, true) : [];
    if (!tomar) return { ok: false, motivo: "sin-sorteos", vencieron: this.quedanDeLaCuenta(ev.cuenta, ahora).vencieron };
    const cupo = this.consultar(ev.cuenta, ahora, lim, ev.mes);
    if (cupo.sellos + cuantos > cupo.maxSellos) return { ok: false, motivo: "cupo-cuenta", que: "sellos", liberaEn: cupo.liberaEn, max: cupo.maxSellos };
    const escribir = () => {
      this.sql.exec("INSERT INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, ?, ?, 0) ON CONFLICT(cuenta, mes) DO UPDATE SET sellos = cuentas.sellos + excluded.sellos", ev.cuenta, ev.mes, cuantos);
      for (const t of tomar) {
        this.sql.exec("UPDATE derechos SET usados = usados + ? WHERE id = ?", t.cuantos, t.id);
        this.sql.exec("INSERT INTO consumos (hash, derecho, cuantos) VALUES (?, ?, ?) ON CONFLICT(hash, derecho) DO UPDATE SET cuantos = consumos.cuantos + excluded.cuantos", ev.evento, t.id, t.cuantos);
      }
    };
    return { ok: true, escribir, derechos: tomar.map((t) => t.id) };
  }

  /**
   * Una transacción de un evento que nunca entró. Sale de sus topes y vuelve lo que gastó de más: todo si el evento no se llegó a
   * abrir, o el segundo sorteo si lo había tomado un sello y ya nadie lo necesita. Vuelven primero los que vencen más tarde, al revés de
   * como se tomaron, y con la misma regla de `devolver` para una renovación del mes ya vencida.
   */
  private devolverV3(f: FilaUso, ahora?: number): void {
    this.sql.transaccion(() => {
      this.sql.exec("UPDATE uso SET estado = 'devuelto' WHERE hash = ?", f.hash);
      this.packs.soltar(f.hash);
      const sale = this.eventosV3.soltar(f.hash);
      if (!sale) return;
      const { evento: ev, sobran } = sale;
      this.sql.exec("UPDATE cuentas SET sellos = MAX(0, sellos - ?) WHERE cuenta = ? AND mes = ?", sobran, ev.cuenta, ev.mes);
      let faltan = sobran;
      for (const c of this.consumosDe(ev.evento).sort((a, b) => Number(b.vence) - Number(a.vence) || Number(b.derecho) - Number(a.derecho))) {
        const cuantos = Math.min(faltan, Number(c.cuantos));
        if (cuantos <= 0) break;
        faltan -= cuantos;
        if (ahora !== undefined && String(c.ref).startsWith("mes:") && Number(c.vence) - ahora < MINIMO_PARA_USAR_MS) this.derechoDevuelto({ ...f, cuenta: ev.cuenta }, c, f.hash, cuantos, ahora, "gratis");
        else this.sql.exec("UPDATE derechos SET usados = MAX(0, usados - ?) WHERE id = ?", cuantos, Number(c.derecho));
        this.sql.exec("UPDATE consumos SET cuantos = cuantos - ? WHERE hash = ? AND derecho = ?", cuantos, ev.evento, Number(c.derecho));
        this.packs.ajustar([Number(c.derecho)]);
      }
      this.sql.exec("DELETE FROM consumos WHERE hash = ? AND cuantos <= 0", ev.evento);
    });
  }

  /**
   * El gasto de la llave que no es un sello ni un sorteo: la creación de una cuenta (`crear`, de la bolsa de crear) y la
   * extensión de su renta (`extender`, de la bolsa de renta), y abrir o renovar un permiso por horas (`permiso`, de la suya).
   * Escribe una sola fila en `uso`, con su titular si lo hay, y no toca `cuentas`, `reserva` ni `sellos_portero`. `bolsa` es el tope de su bolsa en 24 horas, en stroops: si lo gastado más
   * este estimado lo pasa, `bolsa` sin escribir nada. Síncrono, como `reservar`. Sin `uso.titular` lanza: lo de la llave
   * nunca se anota sin poder separarlo del tope de las G. Un hash ya reservado y no devuelto no se cuenta dos veces.
   */
  reservarGasto(
    p: { hash: string; cuenta: string; titular: string | null; metodo: MetodoDeGasto; estimado: number; vence: number },
    ahora: number,
    bolsa: number,
  ): { ok: true; yaContado: boolean } | { ok: false; motivo: "bolsa" } {
    if (!this.hayTitular) throw new Error("gasto-sin-titular");
    if (!Object.hasOwn(BOLSA_DEL_GASTO, p.metodo)) throw new Error("gasto-metodo");
    if (p.titular !== null && !ES_PERSONA.test(p.titular)) throw new Error("gasto-titular");
    if (!entre(p.estimado, 0, Number.MAX_SAFE_INTEGER) || !entre(bolsa, 0, Number.MAX_SAFE_INTEGER)) throw new Error("gasto-forma");
    const previa = this.buscar(p.hash);
    if (previa && previa.estado !== "devuelto") return { ok: true, yaContado: true };
    const gastado = this.gastoDeBolsa(BOLSA_DEL_GASTO[p.metodo], ahora);
    if (gastado + p.estimado > bolsa) return { ok: false, motivo: "bolsa" };
    this.sql.exec(
      "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence, titular) VALUES (?, ?, ?, ?, ?, 'reservado', ?, NULL, ?, ?) ON CONFLICT(hash) DO UPDATE SET cuenta = excluded.cuenta, metodo = excluded.metodo, mes = excluded.mes, creado = excluded.creado, estado = 'reservado', estimado = excluded.estimado, real = NULL, vence = excluded.vence, titular = excluded.titular",
      p.hash,
      p.cuenta,
      p.metodo,
      mesUtc(ahora),
      ahora,
      p.estimado,
      p.vence,
      p.titular,
    );
    return { ok: true, yaContado: false };
  }

  marcarEnviado(hash: string): void {
    this.sql.exec("UPDATE uso SET estado = 'enviado' WHERE hash = ? AND estado = 'reservado'", hash);
  }

  /**
   * La transacción entró a un ledger: se pagó, salió bien o no. Cuenta igual (la red cobró).
   * Si un sello falló, su sorteo no va a existir: se suelta lo guardado para él. Si salió
   * bien, lo guardado para su sorteo NO cambia: se queda en el monto fijo hasta que el sorteo
   * cierre (el costo del sello es otro costo que el del sorteo).
   *
   * Una fila devuelta no se resucita: se anota lo que cobró la red, pero sigue devuelta y no
   * vuelve a contar el cupo, el gasto ni lo guardado para el sorteo. Para volver a contar tiene
   * que pasar por `reservar`, que es quien comprueba el cupo y el presupuesto.
   */
  cerrar(hash: string, estado: "ok" | "fallo", real: number | null): void {
    const f = this.buscar(hash);
    if (!f) return;
    if (f.estado === "devuelto") {
      this.sql.exec("UPDATE uso SET real = ? WHERE hash = ? AND estado = 'devuelto'", real, hash);
      return;
    }
    this.sql.exec("UPDATE uso SET estado = ?, real = ? WHERE hash = ?", estado, real, hash);
    // Un sello que falló no hizo ningún sorteo: su lugar en el pack vuelve. Lo que gastó sigue pagando su evento.
    if (estado === "fallo") this.packs.soltar(hash);
    if (esMetodoDeEvento(f.metodo)) return this.eventosV3.alCerrar(hash, estado);
    if (f.metodo === "seal" && estado === "fallo") {
      this.sql.exec("DELETE FROM reserva WHERE hash = ? AND usada IS NULL", hash);
      // Un sello que falló no creó ningún sorteo: no queda como sello del portero.
      this.sql.exec("DELETE FROM sellos_portero WHERE hash = ?", hash);
    }
  }

  /**
   * La red la rechazó sin que entrara a ningún ledger: no se pagó nada, el cupo vuelve.
   * Lo guardado para su sorteo se suelta (un sello) o se devuelve al sello que lo tenía (un sorteo). Los sorteos
   * oficiales que gastó un sello vuelven a sus derechos.
   *
   * Con `ahora`: un sorteo que salió de una renovación del gratis por mes (`mes:<AAAA-MM>:<persona>`, que vence el último
   * instante de su mes) que ya venció, o a la que le queda menos que `MINIMO_PARA_USAR_MS`, no vuelve a ella: vuelve en un
   * derecho nuevo del mismo dueño y el mismo origen que vence `VIGENCIA_DEVUELTO_MS` después, como en `devolverSelloTardio`.
   * Así el sello del último día que se devuelve después del cambio de mes no pierde su sorteo. Los demás derechos, como
   * siempre: sin renovaciones (con `GRATIS_MES` en "0") nada cambia.
   */
  devolver(hash: string, ahora?: number): void {
    const f = this.buscar(hash);
    if (!f || f.estado === "devuelto") return;
    if (esMetodoDeEvento(f.metodo)) return this.devolverV3(f, ahora);
    // Una creación, una extensión o un permiso de la llave no tocó el cupo, lo guardado ni los derechos: solo vuelve su fila.
    if (f.metodo === "crear" || f.metodo === "extender" || f.metodo === "permiso") {
      this.sql.exec("UPDATE uso SET estado = 'devuelto' WHERE hash = ?", hash);
      return;
    }
    // El cupo del mes es de la persona si el pedido tenía titular, y de la cuenta si no.
    const clave = f.titular ?? f.cuenta;
    this.sql.transaccion(() => {
      this.sql.exec("UPDATE uso SET estado = 'devuelto' WHERE hash = ?", hash);
      this.sql.exec(`UPDATE cuentas SET ${f.metodo === "seal" ? "sellos = MAX(0, sellos - 1)" : "sorteos = MAX(0, sorteos - 1)"} WHERE cuenta = ? AND mes = ?`, clave, f.mes);
      if (f.metodo === "seal") {
        this.sql.exec("DELETE FROM reserva WHERE hash = ?", hash);
        // Suelta su lugar en el evento: vuelve solo lo que el evento ya no necesita para seguir pagado.
        this.eventos.soltar(hash);
        this.packs.soltar(hash);
        const consumos = this.consumosDe(hash);
        for (const c of consumos) {
          const cuantos = Number(c.cuantos);
          const deUnaRenovacion = typeof c.ref === "string" && c.ref.startsWith("mes:");
          if (ahora !== undefined && deUnaRenovacion && c.vence !== null && c.vence !== undefined && Number(c.vence) - ahora < MINIMO_PARA_USAR_MS) {
            this.derechoDevuelto(f, c, hash, cuantos, ahora, "gratis");
            continue;
          }
          this.sql.exec("UPDATE derechos SET usados = MAX(0, usados - ?) WHERE id = ?", cuantos, Number(c.derecho));
        }
        this.packs.ajustar(consumos.map((c) => Number(c.derecho)));
        this.sql.exec("DELETE FROM consumos WHERE hash = ?", hash);
        this.sql.exec("DELETE FROM sellos_portero WHERE hash = ?", hash);
      } else this.sql.exec("UPDATE reserva SET usada = NULL WHERE usada = ?", hash);
    });
  }

  /** Lo que gastó un sello, derecho por derecho, con lo que hace falta para devolverlo (y `pagador`, si la columna está). */
  private consumosDe(hash: string): Array<Record<string, unknown>> {
    const pagador = this.hayPagador ? ", d.pagador AS pagador" : "";
    return this.filas(
      `SELECT c.derecho AS derecho, c.cuantos AS cuantos, d.vence AS vence, d.usuario AS usuario, d.cuenta AS cuenta, d.origen AS origen, d.ref AS ref${pagador} FROM consumos c LEFT JOIN derechos d ON d.id = c.derecho WHERE c.hash = ?`,
      hash,
    );
  }

  /**
   * El derecho nuevo de un sorteo devuelto que no puede volver al suyo (vencido o por vencer): con el mismo dueño, la misma
   * cuenta, el mismo origen y el mismo pagador que la fila de donde salió, y que vence `VIGENCIA_DEVUELTO_MS` después. Con la
   * bolsa de una persona (#570) un sello con la llave puede gastar una fila del proveedor de su cuenta de antes, y uno por el
   * proveedor una fila del portero de la persona: cada sorteo vuelve a su mundo, nunca al del pedido. Sin la fila de origen, el
   * dueño es el titular del pedido (una fila del portero sin cuenta) o, sin titular, la cuenta (`cuenta:G…`, del proveedor), como
   * siempre. Nunca nace una fila del portero que no sea de una persona `v1:` sin cuenta, ni una del proveedor de una persona
   * `v1:` (la regla de los dos mundos de `otorgar`): si la fila de origen no la cumple, lanza y la devolución no se escribe.
   */
  private derechoDevuelto(f: FilaUso, c: Record<string, unknown>, hash: string, cuantos: number, ahora: number, origenPorDefecto: OrigenDerecho): void {
    const origen = ORIGENES.includes(String(c.origen) as OrigenDerecho) ? String(c.origen) : origenPorDefecto;
    const titular = f.titular ?? null;
    const conOrigen = c.usuario !== null && c.usuario !== undefined;
    const usuario = conOrigen ? String(c.usuario) : (titular ?? `cuenta:${f.cuenta}`);
    const cuenta = conOrigen ? (c.cuenta === null || c.cuenta === undefined ? null : String(c.cuenta)) : titular !== null ? null : f.cuenta;
    const pagador = conOrigen ? (c.pagador === null || c.pagador === undefined ? null : String(c.pagador)) : titular !== null ? "portero" : null;
    const delPortero = pagador === "portero";
    if (delPortero ? !ES_PERSONA.test(usuario) || cuenta !== null : usuario.startsWith("v1:")) throw new Error("devuelto-dos-mundos");
    const ref = `devuelto:${hash}:${Number(c.derecho)}`;
    if (this.hayPagador && pagador !== null) {
      this.sql.exec(
        "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)",
        usuario,
        cuenta,
        origen,
        ref,
        cuantos,
        ahora,
        ahora + VIGENCIA_DEVUELTO_MS,
        pagador,
      );
      this.packs.heredar(Number(c.derecho), ref);
      return;
    }
    this.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, ?, ?, ?, 0, ?, ?)", usuario, cuenta, origen, ref, cuantos, ahora, ahora + VIGENCIA_DEVUELTO_MS);
    this.packs.heredar(Number(c.derecho), ref);
  }

  /**
   * Un sello que entró a un ledger y el contrato rechazó por la ronda muy cerca (lo comprueba quien llama con lo que
   * guardó la red, `sello-tarde.ts`): la cuenta vuelve a como estaba antes de ese intento. Vuelven los sorteos oficiales
   * que gastó (los de `consumos`, a sus derechos) y el sello del mes. La comisión que cobró la red sigue contada en el
   * gasto (la fila queda en `fallo` con lo real), y la fila de `devoluciones` lo deja anotado.
   *
   * Una sola vez por intento: con la fila de `devoluciones` de ese hash, `repetido`. Una sola vez por sorteo: si en los
   * últimos `VENTANA_MISMO_SORTEO_MS` otro sello de la cuenta con la misma lista (`huellaLista`, en `sorteos_devueltos`) ya
   * tuvo su devolución, sola o apartada para hacerla a mano, `mismo-sorteo`. Y a lo sumo `tope`
   * por cuenta en 24 horas móviles (`tope`) y, con `topeGeneral`, a lo sumo eso entre todas las cuentas en 24 horas
   * (`tope-general`): así lo que se paga dos veces queda acotado. Solo un `seal` en `fallo`; lo demás es `no-aplica`. Todo
   * en una transacción, sin `await`: un reintento que reserva en el medio no puede tomar un sorteo a medio devolver.
   *
   * Sin la tabla `sorteos_devueltos` (no se pudo crear al arrancar) no se puede saber si el sorteo ya tuvo su devolución, así
   * que nada vuelve solo: `sin-tope-por-sorteo`, y quien llama lo deja para devolverlo a mano.
   *
   * Si el derecho del que salió un sorteo ya venció, o le queda menos que `MINIMO_PARA_USAR_MS`, volver a él no serviría:
   * la cuenta seguiría sin sorteo aunque el registro dijera devuelto. Entonces ese sorteo vuelve en un derecho nuevo, del
   * mismo dueño y el mismo origen, que vence `VIGENCIA_DEVUELTO_MS` después, y el viejo queda como estaba (lo que no se
   * usó de él sigue vencido). `aNuevo` dice cuántos fueron así.
   *
   * La tanda de un evento que no tiene nada que devolver (entró sin gastar, o lo que gastó sigue pagando a las otras) solo suelta su
   * lugar (`soltarSinDevolver`): no gasta el tope del día de la persona ni el de todas, que son para el sello que sí pagó.
   */
  devolverSelloTardio(
    hash: string,
    ahora: number,
    d: { ronda: number; huellaLista: string; faltaban: number; tope: number; topeGeneral?: number; topePersonas?: number },
  ):
    | { que: "devuelto"; sorteos: number; aNuevo?: number }
    | { que: "repetido" | "mismo-sorteo" | "sin-tope-por-sorteo" | "tope" | "tope-general" | "no-aplica" } {
    const f = this.buscar(hash);
    if (!f || f.metodo !== "seal" || f.estado !== "fallo") return { que: "no-aplica" };
    if (this.filas("SELECT 1 AS n FROM devoluciones WHERE hash = ?", hash).length) return { que: "repetido" };
    if (this.sinSorteosDevueltos) return { que: "sin-tope-por-sorteo" };
    const huella = d.huellaLista.toLowerCase();
    // Con titular, las devoluciones y sus topes son de la persona, no de cada una de sus cuentas.
    const clave = f.titular ?? f.cuenta;
    if (this.eventos.loQueVolveria(hash) === 0) return this.soltarSinDevolver(hash, clave, ahora, d);
    if (this.sorteoYaDevuelto(clave, huella, hash, ahora)) return { que: "mismo-sorteo" };
    const lleno = this.topeDeDevoluciones(clave, ahora, d);
    if (lleno) return { que: lleno };
    return this.sql.transaccion(() => {
      const { sorteos, aNuevo } = this.devolverLoGastado(f, ahora, { ronda: d.ronda, huella, faltaban: d.faltaban });
      return { que: "devuelto" as const, sorteos, ...(aNuevo ? { aNuevo } : {}) };
    });
  }

  /**
   * Un sello tardío que no tiene nada que devolver: suelta su lugar en el evento y queda anotado con 0 sorteos, para no mirarlo dos
   * veces y para que `/cupo` diga que ya se resolvió (`sinNadaQueDevolver`). No anota su lista en `sorteos_devueltos` y no cuenta en `topeDeDevoluciones`. Su
   * lugar en el tope de sellos del día y en el del mes no vuelve: es lo que acota cuántas veces se paga uno así.
   */
  private soltarSinDevolver(hash: string, clave: string, ahora: number, d: { ronda: number; faltaban: number }): { que: "devuelto"; sorteos: number } {
    return this.sql.transaccion(() => {
      this.eventos.soltar(hash, true);
      this.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, 0, ?, ?)", hash, clave, ahora, d.ronda, Math.round(d.faltaban));
      this.sql.exec("DELETE FROM devoluciones_pendientes WHERE hash = ?", hash);
      return { que: "devuelto" as const, sorteos: 0 };
    });
  }

  /**
   * Lo que hace una devolución, sola o a mano, dentro de la transacción de quien llama: los sorteos que gastó el sello vuelven a
   * sus derechos (o a uno nuevo, si el suyo venció o está por vencer), vuelve su lugar en el mes, y queda anotado en
   * `devoluciones` y en `sorteos_devueltos`. Con titular, todo es de la persona.
   */
  private devolverLoGastado(f: FilaUso, ahora: number, d: { ronda: number; huella: string; faltaban: number }): { sorteos: number; aNuevo: number } {
    const { hash } = f;
    const clave = f.titular ?? f.cuenta;
    let sorteos = 0;
    let aNuevo = 0;
    const sinNada = this.eventos.loQueVolveria(hash) === 0;
    this.eventos.soltar(hash);
    const consumos = this.consumosDe(hash);
    for (const c of consumos) {
      const cuantos = Number(c.cuantos);
      sorteos += cuantos;
      if (c.vence !== null && c.vence !== undefined && Number(c.vence) - ahora >= MINIMO_PARA_USAR_MS) {
        this.sql.exec("UPDATE derechos SET usados = MAX(0, usados - ?) WHERE id = ?", cuantos, Number(c.derecho));
        continue;
      }
      // Vencido o por vencer (o un derecho que ya no está): vuelve en uno nuevo, con el mismo dueño, origen y pagador.
      this.derechoDevuelto(f, c, hash, cuantos, ahora, "admin");
      aNuevo += cuantos;
    }
    this.packs.ajustar(consumos.map((c) => Number(c.derecho)));
    this.sql.exec("DELETE FROM consumos WHERE hash = ?", hash);
    this.sql.exec("UPDATE cuentas SET sellos = MAX(0, sellos - 1) WHERE cuenta = ? AND mes = ?", clave, f.mes);
    this.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, ?, ?, ?)", hash, clave, ahora, sorteos, d.ronda, Math.round(d.faltaban));
    // De una tanda que no tenía nada que devolver no volvió ningún sorteo: si la misma lista se paga después y llega tarde, ese sí vuelve.
    if (!sinNada) this.anotarSorteoDevuelto(clave, d.huella, hash, ahora);
    this.sql.exec("DELETE FROM devoluciones_pendientes WHERE hash = ?", hash);
    return { sorteos, aNuevo };
  }

  /**
   * Devuelve a mano lo que gastó un sello con la llave que quedó en `devoluciones_pendientes` (un tope, o una falla que no se pudo
   * probar): lo pide quien opera después de mirar ese sello (`llave/devolver-a-mano.ts`). Vuelve a su persona exactamente lo que
   * ese sello gastó, con las reglas de `devolverSelloTardio` menos sus topes, y queda anotado con su motivo y su referencia.
   *
   * Nunca crea sorteos: solo un `seal` con titular, cobrado y fallido, que sigue pendiente y con algo gastado. Una sola vez por
   * sello: con su fila en `devoluciones`, vuelta sola o a mano, `repetido`. Uno que la alarma todavía prueba (`sin-datos`) espera:
   * `en-prueba`. No cuenta en los topes del día (`topeDeDevoluciones`), pero su sorteo sí queda como ya devuelto. Síncrono.
   */
  devolverSelloAMano(
    hash: string,
    ahora: number,
    d: { ref: string; ronda: number; huellaLista: string },
  ): { que: "devuelto"; sorteos: number; aNuevo: number; motivo: string } | { que: "repetido"; sorteos: number } | { que: "sin-tabla" | "sello" | "no-fallo" | "no-pendiente" | "en-prueba" | "sin-consumo" } {
    if (this.sinDevolucionesAMano) return { que: "sin-tabla" };
    const f = this.buscar(hash);
    const persona = f?.titular;
    if (!f || f.metodo !== "seal" || persona === null || persona === undefined) return { que: "sello" };
    const ya = this.filas("SELECT sorteos FROM devoluciones WHERE hash = ?", hash)[0];
    if (ya) return { que: "repetido", sorteos: Number(ya.sorteos) };
    if (f.estado !== "fallo") return { que: "no-fallo" };
    const pendiente = this.filas("SELECT motivo FROM devoluciones_pendientes WHERE hash = ?", hash)[0];
    if (!pendiente) return { que: "no-pendiente" };
    const motivo = String(pendiente.motivo);
    if (motivo === "sin-datos") return { que: "en-prueba" };
    // Una tanda de un evento puede no haber gastado nada: devolverla le suelta el lugar.
    if (this.consumosDe(hash).length === 0 && !this.eventos.tieneTanda(hash)) return { que: "sin-consumo" };
    return this.sql.transaccion(() => {
      // `faltaban` en 0: a mano no se mide cuánto le faltaba a la ronda.
      const { sorteos, aNuevo } = this.devolverLoGastado(f, ahora, { ronda: d.ronda, huella: d.huellaLista.toLowerCase(), faltaban: 0 });
      this.sql.exec("INSERT INTO devoluciones_a_mano (hash, persona, motivo, ref, sorteos, ms) VALUES (?, ?, ?, ?, ?, ?)", hash, persona, motivo, d.ref, sorteos, ahora);
      return { que: "devuelto" as const, sorteos, aNuevo, motivo };
    });
  }

  /**
   * Si otro sello de esta cuenta con esta lista ya tuvo su devolución en los últimos `VENTANA_MISMO_SORTEO_MS`. El mismo
   * hash no cuenta: un intento que vuelve a probarse es el mismo intento, y ese lo cuida `repetido`.
   */
  private sorteoYaDevuelto(cuenta: string, huella: string, hash: string, ahora: number): boolean {
    if (this.sinSorteosDevueltos) return false;
    return this.filas("SELECT 1 AS n FROM sorteos_devueltos WHERE cuenta = ? AND huella_lista = ? AND hash <> ? AND ms > ?", cuenta, huella, hash, ahora - VENTANA_MISMO_SORTEO_MS).length > 0;
  }

  /** Este sorteo ya tuvo su devolución. Una fila de fuera de la ventana se reemplaza, y una de dentro queda como estaba. */
  private anotarSorteoDevuelto(cuenta: string, huella: string, hash: string, ahora: number): void {
    if (this.sinSorteosDevueltos) return;
    this.sql.exec(
      "INSERT INTO sorteos_devueltos (cuenta, huella_lista, hash, ms) VALUES (?, ?, ?, ?) ON CONFLICT(cuenta, huella_lista) DO UPDATE SET hash = excluded.hash, ms = excluded.ms WHERE sorteos_devueltos.ms <= ?",
      cuenta,
      huella,
      hash,
      ahora,
      ahora - VENTANA_MISMO_SORTEO_MS,
    );
  }

  /**
   * Qué tope de devoluciones está lleno ahora para esta cuenta, o `null` si ninguno: `tope` si la cuenta ya tuvo `tope`
   * devoluciones en las últimas 24 horas, y `tope-general` si el portero ya hizo su tope de todas en 24 horas. Ese tope de
   * todas tiene dos bolsas que no se cruzan: las cuentas G (`topeGeneral`, sin contar a ninguna persona de la llave) y las
   * personas de la llave (`v1:…`, `topePersonas`). Así las devoluciones de unas nunca frenan las de las otras. Lo usan
   * `devolverSelloTardio`, para no devolver, y `prometeDevolucion`, para no prometer en `/cupo` lo que no va a pasar. Lo que se
   * le devolvió a mano a una persona (`devolverSelloAMano`) no cuenta: ponerse al día con lo pendiente no frena lo que vuelve solo.
   * Tampoco la tanda de un evento que no tenía nada que devolver (`soltarSinDevolver`).
   */
  topeDeDevoluciones(cuenta: string, ahora: number, d: { tope: number; topeGeneral?: number; topePersonas?: number }): "tope" | "tope-general" | null {
    const esPersona = ES_PERSONA.test(cuenta);
    const solas =
      (esPersona && !this.sinDevolucionesAMano ? " AND hash NOT IN (SELECT hash FROM devoluciones_a_mano)" : "") +
      (this.eventos.listos() ? " AND NOT (sorteos = 0 AND hash IN (SELECT hash FROM eventos_tandas WHERE evento = 0))" : "");
    if (this.numero(`SELECT COUNT(*) AS n FROM devoluciones WHERE cuenta = ? AND ms > ?${solas}`, cuenta, ahora - DIA_MS) >= d.tope) return "tope";
    // Además del de la cuenta, el de todo el portero, en la bolsa de su lado: muchas cuentas no lo pasan entre todas.
    const deTodas = esPersona ? d.topePersonas : d.topeGeneral;
    const delLado = esPersona ? "substr(cuenta, 1, 3) = 'v1:'" : "substr(cuenta, 1, 3) <> 'v1:'";
    if (deTodas !== undefined && this.numero(`SELECT COUNT(*) AS n FROM devoluciones WHERE ${delLado} AND ms > ?${solas}`, ahora - DIA_MS) >= deTodas) return "tope-general";
    return null;
  }

  /**
   * Si un sello tardío NUEVO de esta cuenta volvería solo. Es solo la promesa para lo que viene, y nunca dice que algo
   * ya volvió (eso es `devueltoEste`). Es `false` con el tope de la cuenta o el general lleno, con la tabla del tope
   * de cada sorteo sin crear, y con cualquier fila de la cuenta en `sorteos_devueltos` dentro de la ventana de
   * `VENTANA_MISMO_SORTEO_MS`, devuelta o apartada: `/cupo` no recibe la huella de la próxima lista, así que no puede
   * descartar que choque con la regla de una devolución por sorteo.
   */
  prometeDevolucion(cuenta: string, ahora: number, d: { tope: number; topeGeneral?: number }): boolean {
    if (this.sinSorteosDevueltos) return false;
    if (this.topeDeDevoluciones(cuenta, ahora, d) !== null) return false;
    return this.numero("SELECT COUNT(*) AS n FROM sorteos_devueltos WHERE cuenta = ? AND ms > ?", cuenta, ahora - VENTANA_MISMO_SORTEO_MS) === 0;
  }

  /**
   * Si el sorteo de ESTE sello (el hash que mandó el sitio) volvió de verdad: una fila de la cuenta en `devoluciones`, y no una de `sinNadaQueDevolver`.
   * Un sello apartado para devolver a mano (`devoluciones_pendientes`) no cuenta, y tampoco una devolución de otro sello
   * de la misma cuenta. No promete nada del futuro: dice lo que ya pasó con ese intento.
   */
  devueltoEste(cuenta: string, hash: string): boolean {
    return this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE cuenta = ? AND hash = ?", cuenta, hash.toLowerCase()) > 0 && !this.sinNadaQueDevolver(cuenta, hash);
  }

  /**
   * Si ESTE sello ya se resolvió sin nada que devolver: la tanda de un evento que entró sin gastar, o cuyo sorteo sigue pagando a las
   * otras (`soltarSinDevolver`). No volvió nada, y tampoco hay nada en camino.
   */
  sinNadaQueDevolver(cuenta: string, hash: string): boolean {
    return this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE cuenta = ? AND hash = ? AND sorteos = 0", cuenta, hash.toLowerCase()) > 0 && this.eventos.soltoSinDevolver(hash.toLowerCase());
  }

  /**
   * Un sello fallido que no se pudo probar con lo que trajo la red (`sin-datos`): queda para que la alarma vuelva a
   * preguntar (`porProbar`). Cada vez suma un intento, y con `max` intentos pasa a `sin-probar`: se deja de preguntar y
   * queda para devolverlo a mano. Devuelve los intentos y si se agotaron con este.
   */
  anotarSinProbar(hash: string, cuenta: string, ahora: number, max: number): { intentos: number; agotado: boolean } {
    this.sql.exec(
      "INSERT INTO devoluciones_pendientes (hash, cuenta, ms, motivo, intentos, ultimo) VALUES (?, ?, ?, 'sin-datos', 1, ?) ON CONFLICT(hash) DO UPDATE SET intentos = devoluciones_pendientes.intentos + 1, ultimo = excluded.ultimo WHERE devoluciones_pendientes.motivo = 'sin-datos'",
      hash,
      cuenta,
      ahora,
      ahora,
    );
    const f = this.filas("SELECT intentos, motivo FROM devoluciones_pendientes WHERE hash = ?", hash)[0];
    const intentos = Number(f?.intentos ?? 0);
    const agotado = f?.motivo === "sin-datos" && intentos >= max;
    if (agotado) this.sql.exec("UPDATE devoluciones_pendientes SET motivo = 'sin-probar' WHERE hash = ?", hash);
    return { intentos, agotado };
  }

  /**
   * Un sello que entró tarde y no se devolvió solo por un tope (`tope`, `tope-general` o `mismo-sorteo`), o porque sin la
   * tabla `sorteos_devueltos` no se puede mirar el tope de cada sorteo (`sin-tope-por-sorteo`): queda para devolverlo a mano.
   * Con un tope del día y la huella de su lista, ese sorteo queda además como ya devuelto (`sorteos_devueltos`): su devolución
   * es la que se hace a mano, y si otro sello del mismo sorteo vuelve a entrar tarde no vuelve solo. Con `mismo-sorteo` no se
   * toca: la ventana sigue contando desde la primera. Sin la tabla, no hay dónde anotarlo. `sin-diagnosticos` (paquete D): un
   * sello con la llave que pudo entrar tarde pero sin eventos de diagnóstico que lo prueben; queda para mirarlo a mano y no
   * toca `sorteos_devueltos`, porque todavía no se sabe si hay algo que devolver.
   */
  anotarPorDevolver(hash: string, cuenta: string, ahora: number, motivo: MotivoPorDevolver, huellaLista?: string): void {
    this.sql.exec("INSERT INTO devoluciones_pendientes (hash, cuenta, ms, motivo, intentos, ultimo) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(hash) DO UPDATE SET motivo = excluded.motivo, ultimo = excluded.ultimo", hash, cuenta, ahora, motivo, ahora);
    // El sorteo ya devuelto es de la persona si el sello tenía titular (como en `devolverSelloTardio`), y de la cuenta si no.
    if ((motivo === "tope" || motivo === "tope-general") && huellaLista) this.anotarSorteoDevuelto(this.buscar(hash)?.titular ?? cuenta, huellaLista.toLowerCase(), hash, ahora);
  }

  /** Cuántas veces se probó ya un sello fallido que espera volver a probarse (`sin-datos`), o 0. */
  intentosDePrueba(hash: string): number {
    return this.numero("SELECT COALESCE(MAX(intentos), 0) AS n FROM devoluciones_pendientes WHERE hash = ? AND motivo = 'sin-datos'", hash);
  }

  /** Ya no hay nada que devolver de ese sello (se probó que la falla fue otra): sale de lo pendiente. */
  soltarPendiente(hash: string): void {
    this.sql.exec("DELETE FROM devoluciones_pendientes WHERE hash = ? AND motivo = 'sin-datos'", hash);
  }

  /**
   * Los sellos `sin-datos` que la alarma tiene que volver a probar: los que se miraron por última vez en `antes` (ms) o
   * antes. Con la espera cumplida justo, se prueba: si no, cada intento se corría una vuelta entera de la alarma.
   */
  porProbar(antes: number): string[] {
    return this.filas("SELECT hash FROM devoluciones_pendientes WHERE motivo = 'sin-datos' AND ultimo <= ? ORDER BY ultimo LIMIT 20", antes).map((f) => String(f.hash));
  }

  /** Cuántos sellos esperan que la alarma los vuelva a probar: mientras haya, la alarma sigue. */
  cuantosPorProbar(): number {
    return this.numero("SELECT COUNT(*) AS n FROM devoluciones_pendientes WHERE motivo = 'sin-datos'");
  }

  /** Los sellos de una cuenta que siguen en el aire, creados después de `desde` (ms), los más nuevos primero, a lo sumo `max`. */
  sellosEnElAire(cuenta: string, desde: number, max: number): FilaUso[] {
    return this.filas("SELECT * FROM uso WHERE cuenta = ? AND metodo = 'seal' AND estado IN ('reservado','enviado') AND creado > ? ORDER BY creado DESC LIMIT ?", cuenta, desde, max) as unknown as FilaUso[];
  }

  /**
   * Lo que sigue en el aire desde antes de `antes` (ms): para preguntarle a la red qué fue de cada una. Con `sinSellosDeLlave`,
   * sin los sellos con titular (los de la llave, que cierra su propia parte de la alarma, `llave/sellar.ts`): así tampoco le
   * quitan lugar a lo de las cuentas G. Sin `uso.titular` no hay ninguno.
   */
  pendientes(antes: number, sinSellosDeLlave = false): FilaUso[] {
    const sinLlave = sinSellosDeLlave && this.hayTitular ? " AND NOT (titular IS NOT NULL AND metodo = 'seal')" : "";
    return this.filas(`SELECT * FROM uso WHERE estado IN ('reservado','enviado') AND creado < ?${sinLlave} ORDER BY creado LIMIT 50`, antes) as unknown as FilaUso[];
  }

  /** Cuántas hay en el aire, para saber si queda trabajo para la alarma. */
  enElAire(): number {
    return this.numero("SELECT COUNT(*) AS n FROM uso WHERE estado IN ('reservado','enviado')");
  }

  // ---------- los sellos que pagó el portero ----------

  /**
   * El hash del sello del portero que creó el sorteo de este organizador, con esta huella de la lista y esta ronda (lo
   * que devuelve `get_raffle`). null si el portero no pagó ese sello.
   */
  selloDelPortero(organizador: string, huellaLista: string, ronda: number): string | null {
    const f = this.filas("SELECT hash FROM sellos_portero WHERE organizador = ? AND huella_lista = ? AND ronda = ? ORDER BY ms DESC LIMIT 1", organizador, huellaLista.toLowerCase(), ronda)[0];
    return f ? String(f.hash) : null;
  }

  /**
   * Ata un sello del portero a UN sorteo: el del primer `draw` que el portero paga con ese sello (`draw` es su hash). El contrato
   * deja sellar varias veces la misma lista con la misma ronda y cada sello crea un sorteo nuevo, así que el organizador, la huella
   * y la ronda no alcanzan para saber cuál de esos sorteos selló el portero: sin esto, un solo sello pagado respaldaría todos los
   * sorteos iguales que la cuenta sellara por fuera.
   *
   * - Si ese sorteo ya está atado a un sello, no cambia nada (un `draw` que se reintenta no ata otro).
   * - Si no, se ata al sello más viejo con el mismo organizador, huella y ronda que todavía no respalda a ningún sorteo. Un sello
   *   ya atado nunca se desata ni se ata a otro sorteo.
   * - Sin un sello libre, no se ata nada: ese sorteo no tiene premios ni altas por el portero.
   *
   * Nunca lanza: lo llama el camino del sorteo, que no se puede caer por esto. Devuelve false si la tabla no está o algo falló.
   */
  atarSorteo(p: { sello: string; contrato: string; sorteo: string; draw: string }, ahora: number): boolean {
    if (this.sinSorteosDeSellos) return false;
    try {
      const s = this.filas("SELECT organizador, huella_lista, ronda FROM sellos_portero WHERE hash = ?", p.sello)[0];
      if (!s) return true;
      if (this.filas("SELECT 1 AS n FROM sorteos_de_sellos WHERE contrato = ? AND sorteo = ?", p.contrato, p.sorteo).length > 0) return true;
      const libre = this.selloLibre(String(s.organizador), String(s.huella_lista), Number(s.ronda));
      if (libre === null) return true;
      const insertar = "INSERT OR IGNORE INTO sorteos_de_sellos (sello, contrato, sorteo, draw, ms) VALUES (?, ?, ?, ?, ?)";
      this.sql.exec(insertar, libre, p.contrato, p.sorteo, p.draw, ahora);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * El sello del portero con el que se puede pagar el `draw` de ESTE sorteo (el contrato y el número, en decimal), con el
   * organizador, la huella y la ronda que dice la red: el que ya está atado a él o, si todavía no tiene ninguno, el más viejo igual
   * que no respalda a otro sorteo (el mismo que ata `atarSorteo`). null si el portero no pagó un sello para él: cada sello paga un
   * solo sorteo, y otro igual sellado por fuera se sortea por fuera. Si la tabla no está o no se deja leer, el de siempre
   * (`selloDelPortero`): un sorteo sellado nunca se queda sin sortear por eso.
   */
  selloParaSortear(contrato: string, sorteo: string, enRed: { organizador: string; huellaLista: string; ronda: number }): string | null {
    const deSiempre = this.selloDelPortero(enRed.organizador, enRed.huellaLista, enRed.ronda);
    if (deSiempre === null || this.sinSorteosDeSellos) return deSiempre;
    try {
      return this.selloDelSorteo(contrato, sorteo, enRed) ?? this.selloLibre(enRed.organizador, enRed.huellaLista.toLowerCase(), enRed.ronda);
    } catch {
      return deSiempre;
    }
  }

  /** El sello más viejo de este organizador, con esta huella y esta ronda, que todavía no respalda a ningún sorteo. null si no hay. */
  private selloLibre(organizador: string, huellaLista: string, ronda: number): string | null {
    const f = this.filas(
      [
        "SELECT s.hash AS hash FROM sellos_portero s LEFT JOIN sorteos_de_sellos d ON d.sello = s.hash",
        "WHERE s.organizador = ? AND s.huella_lista = ? AND s.ronda = ? AND d.sello IS NULL ORDER BY s.ms, s.hash LIMIT 1",
      ].join(" "),
      organizador,
      huellaLista,
      ronda,
    )[0];
    return f ? String(f.hash) : null;
  }

  /**
   * El sello del portero que respalda ESTE sorteo (el contrato y el número, en decimal), si el portero pagó su `draw` con un sello
   * del mismo organizador, huella y ronda que dice la red. null si no lo pagó, si el sello es de un sorteo gemelo, si es un sello
   * de antes de que se guardara esto o si la tabla no está: el premio y el alta de quien ganó fallan cerrados.
   */
  selloDelSorteo(contrato: string, sorteo: string, enRed: { organizador: string; huellaLista: string; ronda: number }): string | null {
    if (this.sinSorteosDeSellos) return null;
    const f = this.filas(
      [
        "SELECT s.hash AS hash FROM sorteos_de_sellos d JOIN sellos_portero s ON s.hash = d.sello",
        "WHERE d.contrato = ? AND d.sorteo = ? AND s.organizador = ? AND s.huella_lista = ? AND s.ronda = ? LIMIT 1",
      ].join(" "),
      contrato,
      sorteo,
      enRed.organizador,
      enRed.huellaLista.toLowerCase(),
      enRed.ronda,
    )[0];
    return f ? String(f.hash) : null;
  }

  /**
   * Anota que el servicio reservó un `draw` de este sorteo (el contrato y el número, en decimal). Si ya estaba, no cambia nada.
   * Nunca lanza: lo llama el camino del sorteo, que no se puede caer por esto. false si la tabla no está o la escritura falló,
   * y entonces, hasta que el objeto se reinicie, un sorteo que no se encuentra deja de darse por desconocido (`sorteoConocido`
   * da null).
   */
  anotarSorteoConocido(contrato: string, sorteo: string, ahora: number): boolean {
    if (this.sinSorteosConocidos) {
      this.sorteosConocidosDudosos = true;
      return false;
    }
    try {
      this.sql.exec("INSERT OR IGNORE INTO sorteos_conocidos (contrato, sorteo, ms) VALUES (?, ?, ?)", contrato, sorteo, ahora);
      return true;
    } catch {
      this.sorteosConocidosDudosos = true;
      return false;
    }
  }

  /**
   * Si el servicio reservó un `draw` de este sorteo (el contrato y el número, en decimal) por cualquiera de los dos caminos. Solo
   * mira la base, nunca la red. true si está en `sorteos_conocidos` o atado a un sello en `sorteos_de_sellos`. false solo si
   * se pudieron leer las dos tablas, ninguna lo tiene y ninguna escritura de `sorteos_conocidos` falló desde que arrancó el
   * objeto. Si no, null: no se puede saber. Nunca lanza.
   */
  sorteoConocido(contrato: string, sorteo: string): boolean | null {
    let dudoso = this.sorteosConocidosDudosos;
    const tablas = [
      { falta: this.sinSorteosConocidos, consulta: "SELECT 1 AS n FROM sorteos_conocidos WHERE contrato = ? AND sorteo = ? LIMIT 1" },
      { falta: this.sinSorteosDeSellos, consulta: "SELECT 1 AS n FROM sorteos_de_sellos WHERE contrato = ? AND sorteo = ? LIMIT 1" },
    ];
    for (const t of tablas) {
      if (t.falta) {
        dudoso = true;
        continue;
      }
      try {
        if (this.filas(t.consulta, contrato, sorteo).length > 0) return true;
      } catch {
        dudoso = true;
      }
    }
    return dudoso ? null : false;
  }

  /**
   * El `draw` que se pagó para un sello del portero, si se sabe: en qué quedó, de qué cuenta es, cuándo se reservó (ms) y hasta
   * cuándo podía entrar (en segundos). Sirve para no mandar dos veces el mismo sorteo. Lo devuelto no cuenta (la red no lo tomó).
   * null si no hay ninguno.
   */
  sorteoDelSello(selloHash: string): { hash: string; estado: Estado; cuenta: string; creado: number; vence: number } | null {
    const f = this.filas("SELECT u.hash AS hash, u.estado AS estado, u.cuenta AS cuenta, u.creado AS creado, u.vence AS vence FROM reserva r JOIN uso u ON u.hash = r.usada WHERE r.hash = ? AND u.metodo = 'draw'", selloHash)[0];
    if (!f || f.estado === "devuelto") return null;
    return { hash: String(f.hash), estado: String(f.estado) as Estado, cuenta: String(f.cuenta), creado: Number(f.creado), vence: Number(f.vence) };
  }

  // ---------- cuentas abiertas por nuestra app, y el libro ----------

  cuentaConocida(cuenta: string): boolean {
    return this.filas("SELECT 1 AS n FROM cuenta_app WHERE cuenta = ?", cuenta).length > 0;
  }

  /** Solo cambia cuándo se la vio: si la cuenta está en el libro, sigue en el libro. */
  recordarCuenta(cuenta: string, ahora: number): void {
    this.sql.exec("INSERT INTO cuenta_app (cuenta, visto) VALUES (?, ?) ON CONFLICT(cuenta) DO UPDATE SET visto = excluded.visto", cuenta, ahora);
  }

  /**
   * Mete la cuenta en el libro (`permanente = 1`): la escribe el servidor cuando confirma un cupón, un pago o un alta a
   * mano, nunca el navegador. Lo del libro no se purga. Si ya estaba, se queda con el primer motivo.
   */
  admitir(cuenta: string, motivo: MotivoAlta, ahora: number): void {
    if (!MOTIVOS_ALTA.includes(motivo)) throw new Error("motivo-de-alta");
    this.sql.exec(
      "INSERT INTO cuenta_app (cuenta, visto, motivo, permanente) VALUES (?, ?, ?, 1) ON CONFLICT(cuenta) DO UPDATE SET visto = excluded.visto, motivo = COALESCE(cuenta_app.motivo, excluded.motivo), permanente = 1",
      cuenta,
      ahora,
      motivo,
    );
  }

  /** ¿Está en el libro? Solo lo que se admitió: una cuenta vista antes no alcanza. */
  estaEnElLibro(cuenta: string): boolean {
    return this.filas("SELECT 1 AS n FROM cuenta_app WHERE cuenta = ? AND permanente = 1", cuenta).length > 0;
  }

  // ---------- los derechos: los sorteos oficiales de cada persona ----------

  /**
   * Le da sorteos oficiales a una persona (`usuario`, el id de Pollar, o `cuenta:G…` si la admitió administración),
   * con su cuenta si ya se sabe. Vencen `dias` días después de `ahora`. El `ref` dice de dónde salen (`cupon:<huella>:<usuario>`,
   * `orden:<id>`, `admin:<ref>`) y es único: el mismo `ref` otra vez no suma nada (`repetido`), aunque lo demás cambie. Con
   * `vence` (un instante en ms, después de `ahora` y a menos de `dias` días), vencen ahí: la renovación del gratis por mes vence a fin de mes.
   * Lo comprado con `dias` en 0 no vence (`NO_VENCE_MS`).
   */
  otorgar(
    d: { usuario: string; cuenta: string | null; origen: OrigenDerecho; ref: string; sorteos: number; dias: number; vence?: number; pagador?: Pagador },
    ahora: number,
  ): { repetido: boolean } {
    if (!texto(d.usuario, 200) || !texto(d.ref, 400)) throw new Error("derecho-forma");
    if (d.cuenta !== null && !StrKey.isValidEd25519PublicKey(d.cuenta)) throw new Error("derecho-cuenta");
    if (!ORIGENES.includes(d.origen)) throw new Error("derecho-origen");
    const noVence = d.dias === 0 && d.origen === "paquete";
    if (!entre(d.sorteos, 1, 1000) || (!noVence && !entre(d.dias, 1, 3650))) throw new Error("derecho-cantidad");
    if (d.vence !== undefined && !entre(d.vence, ahora + 1, ahora + 3650 * DIA_MS)) throw new Error("derecho-vence");
    // Dos mundos que no se cruzan: un derecho del portero es de una persona de la llave (sin cuenta: la persona tiene varias)
    // y uno del proveedor nunca es de una persona de la llave.
    const delPortero = d.pagador === "portero";
    if (delPortero && (!this.hayPagador || !ES_PERSONA.test(d.usuario) || d.cuenta !== null)) throw new Error("derecho-pagador");
    if (!delPortero && d.usuario.startsWith("v1:")) throw new Error("derecho-usuario");
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", d.ref).length) return { repetido: true };
    const vence = d.vence ?? (noVence ? NO_VENCE_MS : ahora + d.dias * DIA_MS);
    if (delPortero) {
      this.sql.exec(
        "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, NULL, ?, ?, ?, 0, ?, ?, 'portero')",
        d.usuario,
        d.origen,
        d.ref,
        d.sorteos,
        ahora,
        vence,
      );
      return { repetido: false };
    }
    this.sql.exec(
      "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
      d.usuario,
      d.cuenta,
      d.origen,
      d.ref,
      d.sorteos,
      ahora,
      vence,
    );
    return { repetido: false };
  }

  /**
   * Los sorteos oficiales sin usar y sin vencer, de una cuenta (lo que mira el sello) o de una persona (lo que mira la
   * pantalla antes de saber su cuenta), con el próximo vencimiento y cuántos vencen ese momento. Lo que no vence cuenta y no da ninguna fecha.
   * `sinPacks`: sin los de un pack, que por el proveedor no se gastan.
   */
  quedan(clave: { cuenta: string } | { usuario: string }, ahora: number, pagador: Pagador = "proveedor", sinPacks = false): Quedan {
    const [columna, valor] = "cuenta" in clave ? ["cuenta", clave.cuenta] : ["usuario", clave.usuario];
    // Los de un camino nunca cuentan en el otro. Sin la columna no hay derechos del portero: es lo de hoy.
    const delPagador = this.hayPagador ? (pagador === "portero" ? " AND pagador = 'portero'" : " AND COALESCE(pagador, 'proveedor') = 'proveedor'") : pagador === "portero" ? " AND 0" : "";
    const donde = `${columna} = ? AND usados < sorteos${delPagador}${sinPacks ? this.packs.sinPacks() : ""}`;
    const quedan = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${donde} AND vence > ?`, valor, ahora);
    const prox = this.filas(`SELECT vence, SUM(sorteos - usados) AS n FROM derechos WHERE ${donde} AND vence > ? AND vence < ${NO_VENCE_MS} GROUP BY vence ORDER BY vence LIMIT 1`, valor, ahora)[0];
    const vencieron = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${donde} AND vence <= ?`, valor, ahora);
    return { quedan, proximoVence: prox ? { fecha: Number(prox.vence), cuantos: Number(prox.n) } : null, vencieron };
  }

  /**
   * De qué derechos salen `cuantos` sorteos de una cuenta: los sin vencer que vencen primero. null si no alcanzan. Los del
   * proveedor de esa cuenta y, si la cuenta es de una cuenta de antes unida a una persona de la llave, también los de la bolsa
   * de esa persona (`dondeDeLaBolsa`): una bolsa por persona, que se lee desde los dos lados sin mover ninguna fila. Con
   * `campana` (ver `elegirPara`), los de una campaña con inscripción paga que no gastó ninguno van antes que nada o al final.
   *
   * Lo que vino de un pack queda afuera: se gasta solo cerrando con la huella. `conPacks`: en un evento del contrato v3, que no pasa por el proveedor.
   */
  private elegirDerechos(cuenta: string, cuantos: number, ahora: number, campana: "primera" | "ultima" | null = null, solo?: SoloDe, conPacks = false): Array<{ id: number; cuantos: number }> | null {
    const orden = ordenDeLosDerechos(campana);
    const sinPacks = conPacks ? "" : this.packs.sinPacks();
    const persona = this.personaUnida({ cuenta });
    if (persona !== null) {
      const [donde, enlaces] = this.dondeDeLaBolsa(persona, cuenta);
      return this.tomarDe(this.filas(`SELECT id, sorteos - usados AS libres FROM derechos WHERE ${donde} AND vence > ? AND usados < sorteos${soloDe(solo)}${sinPacks} ORDER BY ${orden}`, ...enlaces, ahora), cuantos);
    }
    const delProveedor = this.hayPagador ? " AND COALESCE(pagador, 'proveedor') = 'proveedor'" : "";
    return this.tomarDe(this.filas(`SELECT id, sorteos - usados AS libres FROM derechos WHERE cuenta = ? AND vence > ? AND usados < sorteos${delProveedor}${soloDe(solo)}${sinPacks} ORDER BY ${orden}`, cuenta, ahora), cuantos);
  }

  /**
   * Lo mismo para una persona de la llave: su bolsa (`dondeDeLaBolsa`), los que vencen primero. Sin cuentas de antes unidas, sus
   * derechos del portero, como siempre.
   */
  private elegirDerechosDePersona(persona: string, cuantos: number, ahora: number, campana: "primera" | "ultima" | null = null): Array<{ id: number; cuantos: number }> | null {
    const [donde, enlaces] = this.dondeDeLaBolsa(persona, null);
    return this.tomarDe(this.filas(`SELECT id, sorteos - usados AS libres FROM derechos WHERE ${donde} AND vence > ? AND usados < sorteos ORDER BY ${ordenDeLosDerechos(campana)}`, ...enlaces, ahora), cuantos);
  }

  // ---------- la bolsa de una persona: lo de antes y lo de la llave, leído desde los dos lados (#570) ----------

  /**
   * Las filas de `uniones` (de `llave/uniones.ts`, una tabla opcional de la llave) que pide la consulta, o ninguna si la tabla
   * falta o no se puede leer: sin ella no hay bolsa y cada camino ve lo suyo, como antes de las uniones. Nunca lanza.
   */
  private filasDeUniones(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    try {
      return this.filas(consulta, ...enlaces);
    } catch {
      return [];
    }
  }

  /**
   * La persona de la llave (`v1:…`) a la que está unida una cuenta de antes: por su usuario del proveedor (o `cuenta:G`), o por su
   * cuenta G (la que guarda la unión, la de `cuenta:G` o la del alta del usuario unido). null si no está unida, si la columna
   * `derechos.pagador` falta (sin ella no hay derechos del portero que juntar) o si `uniones` no se puede leer.
   */
  personaUnida(clave: { usuario: string } | { cuenta: string }): string | null {
    if (!this.hayPagador) return null;
    const f =
      "usuario" in clave
        ? this.filasDeUniones("SELECT persona FROM uniones WHERE usuario = ? LIMIT 1", clave.usuario)[0]
        : this.filasDeUniones(
            "SELECT persona FROM uniones WHERE cuenta = ? OR usuario = ? OR usuario IN (SELECT usuario FROM altas WHERE cuenta = ?) ORDER BY creado, usuario LIMIT 1",
            clave.cuenta,
            `cuenta:${clave.cuenta}`,
            clave.cuenta,
          )[0];
    const persona = f ? String(f.persona) : null;
    return persona !== null && ES_PERSONA.test(persona) ? persona : null;
  }

  /**
   * Los usuarios del proveedor (o `cuenta:G`) unidos a una persona: los que miran el gratis del mes y el lote de la persona. Todos,
   * sin tope, como la bolsa: así el gratis y la bolsa leen las mismas uniones. Vacío si no tiene o si `uniones` no se puede leer.
   * Quien la usa no la manda entera como valores de una consulta (el tope de 100 valores): la recorre, o la parte. La bolsa no usa
   * esta lista: lee las uniones con subconsultas (`dondeDeLaBolsa`).
   */
  usuariosDeAntes(persona: string): string[] {
    return this.filasDeUniones("SELECT usuario FROM uniones WHERE persona = ? ORDER BY creado, usuario", persona).map((f) => String(f.usuario));
  }

  /**
   * Los regalos del proveedor (`origen` gratis, del proveedor) que caen en la bolsa de una persona, con la misma regla que la bolsa:
   * los de sus cuentas de antes por usuario y por cuenta G. Así el gratis del mes ve también al usuario que llega a la persona solo
   * por su cuenta G (`personaUnida({ cuenta })`), aunque no figure en `uniones`. Su `ref` y cuándo se dio. Vacío sin uniones, sin
   * `derechos.pagador` o si `uniones` no se puede leer. Solo lee, con los mismos pocos valores siempre.
   */
  regalosDeAntes(persona: string): Array<{ ref: string; creado: number }> {
    if (!this.hayPagador) return [];
    return this.filasDeUniones(
      `SELECT ref, creado FROM derechos WHERE origen = 'gratis' AND COALESCE(pagador, 'proveedor') = 'proveedor' AND (${deLasCuentasDeAntes("?")})`,
      persona,
      persona,
      persona,
      persona,
    ).map((f) => ({ ref: String(f.ref), creado: Number(f.creado) }));
  }

  /**
   * El filtro de `derechos` de la bolsa de una persona, con sus enlaces: sus derechos del portero (`usuario` la persona y `pagador`
   * `portero`) y los del proveedor (`pagador` NULL o `proveedor`) de sus cuentas de antes, por usuario y por cuenta G. Con `cuenta`
   * (el sello por el proveedor), además los del proveedor de esa cuenta, aunque la unión no la tenga anotada. Nada se mueve de fila:
   * deshacer una unión deja a cada camino con lo suyo.
   *
   * Las cuentas de antes se leen con subconsultas sobre `uniones` y `altas`, no como una lista de valores: el SQLite de los objetos
   * durables acepta como mucho 100 valores por consulta, y una persona puede tener muchas uniones. Esta consulta lleva siempre los
   * mismos pocos. Si `uniones` no se puede leer o la persona no tiene ninguna, solo lo suyo del portero (y, con `cuenta`, lo de esa
   * cuenta), como antes de las uniones.
   */
  private dondeDeLaBolsa(persona: string, cuenta: string | null): [string, unknown[]] {
    const portero = this.hayPagador ? "(usuario = ? AND pagador = 'portero')" : "0";
    const enlaces: unknown[] = this.hayPagador ? [persona] : [];
    const delProveedor: string[] = [];
    const conUniones = this.filasDeUniones("SELECT 1 AS n FROM uniones WHERE persona = ? LIMIT 1", persona).length > 0;
    if (conUniones) delProveedor.push(deLasCuentasDeAntes("?"));
    const deAntes: unknown[] = conUniones ? [persona, persona, persona, persona] : [];
    if (cuenta !== null) {
      delProveedor.push("cuenta = ?");
      deAntes.push(cuenta);
    }
    if (!delProveedor.length) return [`(${portero})`, enlaces];
    const proveedor = this.hayPagador ? "COALESCE(pagador, 'proveedor') = 'proveedor'" : "1";
    return [`(${portero} OR (${proveedor} AND (${delProveedor.join(" OR ")})))`, [...enlaces, ...deAntes]];
  }

  /**
   * Lo que le queda a la bolsa de una persona: sus sorteos del portero y los de sus cuentas de antes unidas, sin vencer, con el
   * próximo vencimiento y los que se vencieron sin usar. Con `cuenta` (lo que pregunta el camino del proveedor), también los de esa
   * cuenta. Es el mismo número desde los dos caminos, salvo los packs, que se gastan solo con la huella: `sinPacks` los deja afuera. Sin cuentas de
   * antes, lo de siempre de la persona.
   */
  quedanDeLaBolsa(persona: string, ahora: number, cuenta: string | null = null, sinPacks = false): Quedan {
    const [donde, enlaces] = this.dondeDeLaBolsa(persona, cuenta);
    const vivos = `${donde} AND usados < sorteos${sinPacks ? this.packs.sinPacks() : ""}`;
    const quedan = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${vivos} AND vence > ?`, ...enlaces, ahora);
    const prox = this.filas(`SELECT vence, SUM(sorteos - usados) AS n FROM derechos WHERE ${vivos} AND vence > ? AND vence < ${NO_VENCE_MS} GROUP BY vence ORDER BY vence LIMIT 1`, ...enlaces, ahora)[0];
    const vencieron = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${vivos} AND vence <= ?`, ...enlaces, ahora);
    return { quedan, proximoVence: prox ? { fecha: Number(prox.vence), cuantos: Number(prox.n) } : null, vencieron };
  }

  /**
   * Lo que le queda a una cuenta del camino del proveedor: si es de una cuenta de antes unida, la bolsa de su persona
   * (`quedanDeLaBolsa`); si no, lo de siempre (`quedan`). Sin los packs: por ahí no se gastan.
   */
  quedanDeLaCuenta(cuenta: string, ahora: number): Quedan {
    const persona = this.personaUnida({ cuenta });
    return persona === null ? this.quedan({ cuenta }, ahora, undefined, true) : this.quedanDeLaBolsa(persona, ahora, cuenta, true);
  }

  /** Los packs con algo sin usar de una persona de la llave (su bolsa) o de un usuario del proveedor, con la misma cuenta que lo demás. */
  packsDe(quien: { persona: string } | { usuario: string; cuenta: string | null }, ahora: number): LoDelPack[] {
    const persona = "persona" in quien ? quien.persona : (this.personaUnida({ usuario: quien.usuario }) ?? (quien.cuenta ? this.personaUnida({ cuenta: quien.cuenta }) : null));
    const cuenta = "persona" in quien ? null : quien.cuenta;
    if (persona !== null) return this.packs.conAlgo(...this.dondeDeLaBolsa(persona, cuenta), ahora);
    if ("persona" in quien) return [];
    return this.packs.conAlgo("(usuario = ? OR cuenta = ?)", [quien.usuario, cuenta], ahora);
  }

  private tomarDe(filas: Array<Record<string, unknown>>, cuantos: number): Array<{ id: number; cuantos: number }> | null {
    const elegidos: Array<{ id: number; cuantos: number }> = [];
    let falta = cuantos;
    for (const f of filas) {
      const toma = Math.min(falta, Number(f.libres));
      elegidos.push({ id: Number(f.id), cuantos: toma });
      falta -= toma;
      if (falta === 0) return elegidos;
    }
    return null;
  }

  /**
   * Si atar esta cuenta a esta persona choca con lo que ya está escrito: la persona ya tiene otra cuenta, o la cuenta es de
   * otra persona. Una cuenta que administración admitió a mano (`cuenta:G…`) no choca: es la misma cuenta.
   */
  cuentaDeOtro(usuario: string, cuenta: string): boolean {
    const suya = this.filas("SELECT cuenta FROM altas WHERE usuario = ?", usuario)[0];
    if (suya && suya.cuenta !== null && suya.cuenta !== cuenta) return true;
    return this.filas("SELECT 1 AS n FROM altas WHERE cuenta = ? AND usuario <> ? AND usuario <> ?", cuenta, usuario, `cuenta:${cuenta}`).length > 0;
  }

  /**
   * Ata la cuenta de una persona con alta: el alta la guarda (si nadie más la tiene), sus derechos sin cuenta pasan a
   * contar para esa cuenta y la cuenta entra al libro con el motivo del alta. Todo o nada. Sin alta no ata nada; si la
   * cuenta choca (`cuentaDeOtro`), tampoco.
   */
  atarCuenta(usuario: string, cuenta: string, ahora: number): Atado {
    return this.transaccion(() => this.atar(usuario, cuenta, ahora));
  }

  /**
   * Lo mismo que `atarCuenta`, sin abrir una transacción: para quien ya está adentro de una (el canje). Así no se anida
   * una `transactionSync` adentro de otra.
   */
  atar(usuario: string, cuenta: string, ahora: number): Atado {
    if (!texto(usuario, 200) || !StrKey.isValidEd25519PublicKey(cuenta)) throw new Error("atar-forma");
    const alta = this.filas("SELECT motivo, cuenta FROM altas WHERE usuario = ?", usuario)[0];
    if (!alta) return "sin-alta";
    if (this.cuentaDeOtro(usuario, cuenta)) return "cuenta-de-otro";
    // Pasado `cuentaDeOtro`, otra alta con esta cuenta solo puede ser la que administración admitió a mano: esa se queda con ella.
    const laTieneAdministracion = this.filas("SELECT 1 AS n FROM altas WHERE cuenta = ? AND usuario <> ?", cuenta, usuario).length > 0;
    if (alta.cuenta === null && !laTieneAdministracion) this.sql.exec("UPDATE altas SET cuenta = ?, actualizada = ? WHERE usuario = ?", cuenta, ahora, usuario);
    this.sql.exec("UPDATE derechos SET cuenta = ? WHERE usuario = ? AND cuenta IS NULL", cuenta, usuario);
    this.admitir(cuenta, String(alta.motivo) as MotivoAlta, ahora);
    return "ok";
  }

  /** Cuántas altas por la bolsa (`bolsa:<usuario>`) nacieron desde `desde`. Solo lee. */
  altasPorLaBolsaDesde(desde: number): number {
    return this.numero("SELECT COUNT(*) AS n FROM altas WHERE substr(ref, 1, 6) = 'bolsa:' AND creada > ?", desde);
  }

  /**
   * Cuántas cuentas nuevas abrió la puerta general (`gratis:<usuario>`, `Altas.darBienvenida`) desde `desde`, para su tope del día.
   * Quien llegó con su cuenta ya abierta en la red no cuenta: su alta nace y queda `abierta` en la misma jugada. Solo lee.
   */
  altasGeneralesDesde(desde: number): number {
    return this.numero(`SELECT COUNT(*) AS n FROM altas WHERE ${ALTA_GENERAL_NUEVA}`, desde);
  }

  /** Cuándo vuelve a haber lugar con ese tope de cuentas nuevas en 24 horas, si ahora está lleno (ms). Solo lee. */
  cuandoHayLugarGeneral(tope: number, ahora: number): number {
    const f = this.filas(`SELECT creada FROM altas WHERE ${ALTA_GENERAL_NUEVA} ORDER BY creada DESC LIMIT 1 OFFSET ?`, ahora - DIA_MS, tope - 1)[0];
    return (f ? Number(f.creada) : ahora) + DIA_MS;
  }

  /**
   * El alta de una cuenta de antes unida que no tenía ninguna y cuya persona tiene sorteos en su bolsa (#570, `rutas-altas.ts`): un
   * alta a mano (`admin`) con la referencia `bolsa:<usuario>`. Si ya tenía una, no la toca. Síncrono, para la jugada que escribe.
   */
  darAltaPorLaBolsa(usuario: string, ahora: number): void {
    if (!texto(usuario, 200) || usuario.startsWith("v1:")) throw new Error("alta-bolsa-usuario");
    this.sql.exec(
      "INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES (?, 'admin', ?, NULL, NULL, 'autorizada', ?, ?) ON CONFLICT(usuario) DO NOTHING",
      usuario,
      `bolsa:${usuario}`,
      ahora,
      ahora,
    );
  }

  /** El alta de una persona (o de `cuenta:G…`, si la admitió administración), o null. */
  altaDe(usuario: string): FilaAlta | null {
    const f = this.filas("SELECT usuario, motivo, cuenta, pedido, estado FROM altas WHERE usuario = ?", usuario)[0];
    return f ? filaAlta(f) : null;
  }

  /** El alta que tiene esta cuenta atada, sea de quien sea, o null. */
  altaDeCuenta(cuenta: string): FilaAlta | null {
    const f = this.filas("SELECT usuario, motivo, cuenta, pedido, estado FROM altas WHERE cuenta = ?", cuenta)[0];
    return f ? filaAlta(f) : null;
  }

  /**
   * Lo que ya se prometió y todavía le puede costar créditos de Pollar a Tinkazo: los sorteos oficiales sin usar de
   * derechos sin vencer, y las altas que todavía no se activaron. Es la base del piso de créditos. Un alta autorizada o
   * pedida que no se movió en `ALTA_SIN_ABRIR_DIAS` días ya no cuenta, ni ella ni los sorteos de su dueño.
   */
  prometido(ahora: number): { sorteos: number; altas: number } {
    const desde = ahora - ALTA_SIN_ABRIR_DIAS * DIA_MS;
    // COALESCE: un derecho sin alta (la unión da NULL) cuenta siempre.
    const dormida = "COALESCE(a.estado IN ('autorizada','pedida') AND a.actualizada <= ?, 0)";
    // Los derechos del portero (de las personas de la llave) los paga la patrocinadora: no le cuestan créditos al proveedor.
    const delProveedor = this.hayPagador ? " AND COALESCE(d.pagador, 'proveedor') = 'proveedor'" : "";
    // Lo pagado ya lo aparta `apartado.ts`: contarlo también acá lo apartaría dos veces.
    const gratis = this.apartado ? ` AND d.origen NOT IN ${DE_PAGO}` : "";
    return {
      sorteos: this.numero(
        "SELECT COALESCE(SUM(d.sorteos - d.usados), 0) AS n FROM derechos d LEFT JOIN altas a ON a.usuario = d.usuario " +
          `WHERE d.vence > ? AND d.usados < d.sorteos AND NOT ${dormida}${delProveedor}${gratis}`,
        ahora,
        desde,
      ),
      altas: this.numero("SELECT COUNT(*) AS n FROM altas WHERE estado IN ('autorizada','pedida') AND actualizada > ?", desde),
    };
  }

  /** La cuenta del alta ya existe en la red: deja de contar como activación pendiente. */
  marcarAbierta(usuario: string, ahora: number): void {
    this.sql.exec("UPDATE altas SET estado = 'abierta', actualizada = ? WHERE usuario = ? AND estado <> 'abierta'", ahora, usuario);
  }

  /**
   * Fase 2: Pollar dejó un pedido para abrir la cuenta del alta (`wallets/fund`, su `requestId`). Sigue contando como
   * activación pendiente hasta que la cuenta exista. Una ya abierta no cambia.
   */
  marcarPedida(usuario: string, pedido: string, ahora: number): void {
    if (!texto(pedido, 200)) throw new Error("pedido-forma");
    this.sql.exec("UPDATE altas SET pedido = ?, estado = 'pedida', actualizada = ? WHERE usuario = ? AND estado <> 'abierta'", pedido, ahora, usuario);
  }

  /**
   * Las firmas de cuentas de Google que explican nuestros números desde `desde` (ms), para la vigilancia de firmas: los
   * sellos (y, si `sorteos`, los sorteos) que llegaron al portero desde cuentas del libro, en cualquier estado (la
   * persona firmó aunque la red los haya rechazado), y las activaciones (altas que pasaron a abiertas después de nacer;
   * una que nació con la cuenta ya abierta no tuvo activación). Con el sorteo del servidor, el `draw` lo firma la
   * sorteadora y no cuenta como firma de Pollar. `eventos` son los pasos de los eventos del contrato v3, y va solo si hay
   * alguno: abrir, sellar, grabar y cerrar los firma siempre la persona, aunque `sorteos` sea falso, porque la sorteadora no
   * los manda. Sin cuentas: solo cifras.
   */
  firmasExplicadas(desde: number, o: { sorteos: boolean }): { sellos: number; sorteos: number; activaciones: number; eventos?: number } {
    const eventos = this.numero("SELECT COUNT(*) AS n FROM uso u JOIN cuenta_app c ON c.cuenta = u.cuenta AND c.permanente = 1 WHERE substr(u.metodo, 1, 3) = 'v3-' AND u.creado > ?", desde);
    const delLibro = (m: Metodo) => this.numero("SELECT COUNT(*) AS n FROM uso u JOIN cuenta_app c ON c.cuenta = u.cuenta AND c.permanente = 1 WHERE u.metodo = ? AND u.creado > ?", m, desde);
    return {
      sellos: delLibro("seal"),
      sorteos: o.sorteos ? delLibro("draw") : 0,
      activaciones: this.numero("SELECT COUNT(*) AS n FROM altas WHERE estado = 'abierta' AND actualizada > ? AND actualizada > creada", desde),
      ...(eventos ? { eventos } : {}),
    };
  }

  // ---------- ajustes ----------

  ajuste(clave: string): string | undefined {
    const f = this.filas("SELECT valor FROM ajustes WHERE clave = ?", clave)[0];
    return f ? String(f.valor) : undefined;
  }

  fijarAjuste(clave: string, valor: string, ahora: number): void {
    this.sql.exec("INSERT OR REPLACE INTO ajustes (clave, valor, cambiado) VALUES (?, ?, ?)", clave, valor, ahora);
  }

  // ---------- limpieza y exportación ----------

  /** Borra lo viejo. Se llama al escribir, no hace falta una alarma aparte. */
  purgar(ahora: number): void {
    // Primero los eventos: uno se va entero, y mientras siga guardado sus transacciones siguen en `uso`.
    try {
      this.eventosV3.purgar(ahora - PURGA_USO_MS);
    } catch {
      // Esto corre entre reservar y mandar, también en un sorteo de la v2: una limpieza que falla se hace en la próxima vuelta.
    }
    this.sql.exec(`DELETE FROM uso WHERE creado < ? AND estado NOT IN ('reservado','enviado')${this.eventosV3.menosLasSuyas}`, ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM reserva WHERE creado < ?", ahora - PURGA_USO_MS);
    this.eventos.purgar(ahora - PURGA_USO_MS);
    this.apartado?.purgar(ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM devoluciones WHERE ms < ?", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM devoluciones_pendientes WHERE ms < ?", ahora - PURGA_USO_MS);
    if (!this.sinSorteosDevueltos) this.sql.exec("DELETE FROM sorteos_devueltos WHERE ms < ?", ahora - PURGA_USO_MS);
    if (!this.sinDevolucionesAMano) this.sql.exec("DELETE FROM devoluciones_a_mano WHERE ms < ?", ahora - PURGA_USO_MS);
    // Los sorteos que reservó el servicio, con la misma ventana que `uso` y `reserva`: de ahí sale el repetido del camino completo.
    if (!this.sinSorteosConocidos) this.sql.exec("DELETE FROM sorteos_conocidos WHERE ms < ?", ahora - PURGA_USO_MS);
    if (!this.sinDrawsDeSorteos) this.sql.exec("DELETE FROM draws_de_sorteos WHERE ms < ?", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM cuentas WHERE mes < ?", mesUtc(ahora - 400 * DIA_MS));
    // Lo del libro no se purga: es el registro de a quién se le dio acceso.
    this.sql.exec("DELETE FROM cuenta_app WHERE visto < ? AND permanente = 0", ahora - 400 * DIA_MS);
  }

  /**
   * Las filas de `tabla` para el exporte, con sus columnas por nombre y en su orden: las que tiene la tabla (las de siempre y las
   * que sumó `COLUMNAS_NUEVAS`) y, solo `conLlave`, las de `COLUMNAS_DE_LLAVE`. Así, con la llave apagada, `titular` y
   * `pagador` no aparecen aunque la tabla las tenga. Si `PRAGMA table_info` falla (o no da columnas), vuelve al exporte de
   * siempre, `SELECT *`, y con la llave apagada le saca a cada fila las columnas de la llave: el exporte, que es el respaldo de
   * los cupos y las altas, nunca falla por armar su lista.
   */
  private filasDelExporte(tabla: "uso" | "derechos", orden: string, conLlave: boolean): Array<Record<string, unknown>> {
    const deLlave = new Set(COLUMNAS_DE_LLAVE.filter(([t]) => t === tabla).map(([, c]) => c));
    let columnas: string[] = [];
    try {
      columnas = this.filas(`PRAGMA table_info(${tabla})`)
        .map((f) => String(f.name))
        .filter((c) => conLlave || !deLlave.has(c));
    } catch {
      columnas = [];
    }
    if (columnas.length) return this.filas(`SELECT ${columnas.map((c) => `"${c}"`).join(", ")} FROM ${tabla} ORDER BY ${orden}`);
    const filas = this.filas(`SELECT * FROM ${tabla} ORDER BY ${orden}`);
    return conLlave ? filas : filas.map((f) => Object.fromEntries(Object.entries(f).filter(([c]) => !deLlave.has(c))));
  }

  /** Si hay algo de la llave guardado en `uso` o en `derechos`: un `titular` o un `pagador` puestos. */
  private hayFilasDeLlave(): boolean {
    if (this.hayTitular && this.filas("SELECT 1 AS n FROM uso WHERE titular IS NOT NULL LIMIT 1").length > 0) return true;
    return this.hayPagador && this.filas("SELECT 1 AS n FROM derechos WHERE pagador IS NOT NULL LIMIT 1").length > 0;
  }

  /**
   * Todo lo que hay, para el exporte semanal (con la clave de administración). Con `conAltas` (el portero de mainnet),
   * también las tablas de las altas: huellas de cupones, canjes, altas, derechos, las inscripciones de campaña devueltas,
   * consumos, sellos, órdenes y pagos. `uso` y `derechos` salen con su lista de columnas por nombre (`filasDelExporte`):
   * con la llave apagada y sin nada suyo guardado, exactamente las de siempre; con la llave prendida (`llavePrendida`) o con
   * filas suyas, además `titular` y `pagador`.
   */
  exportar(conAltas = false, llavePrendida = false): Record<string, Array<Record<string, unknown>>> {
    const conLlave = llavePrendida || this.hayFilasDeLlave();
    return {
      uso: this.filasDelExporte("uso", "creado", conLlave),
      cuentas: this.filas("SELECT * FROM cuentas ORDER BY mes, cuenta"),
      reserva: this.filas("SELECT * FROM reserva ORDER BY creado"),
      ajustes: this.filas("SELECT * FROM ajustes ORDER BY clave"),
      cuenta_app: this.filas("SELECT * FROM cuenta_app ORDER BY cuenta"),
      ...this.eventosV3.exportar(),
      ...(conAltas
        ? {
            cupones: this.filas("SELECT * FROM cupones ORDER BY creado, huella"),
            canjes: this.filas("SELECT * FROM canjes ORDER BY creado"),
            // El alta de quien ganó (`ALTA_DE_QUIEN_GANO` de `altas.ts`) sale como la de cualquiera, que es como queda al día siguiente: una
            // copia guardaría que ganó más de lo que dicen los Términos.
            altas: this.filas("SELECT * FROM altas ORDER BY creada").map((f) => (String(f.ref).startsWith("gano:") ? { ...f, ref: `gratis:${String(f.usuario)}` } : f)),
            derechos: this.filasDelExporte("derechos", "id", conLlave),
            // Las inscripciones de campaña que Tinkazo devolvió (`devolverOrganizadora`): lo que decide que un evento no vuelva a dar acceso.
            campanas_devueltas: this.filas("SELECT * FROM campanas_devueltas ORDER BY ms, evento"),
            consumos: this.filas("SELECT * FROM consumos ORDER BY hash, derecho"),
            // Los sellos que entraron tarde y se devolvieron (`devolverSelloTardio`): van con los consumos que devolvieron.
            devoluciones: this.filas("SELECT * FROM devoluciones ORDER BY ms, hash"),
            // Los que no se devolvieron solos: los que la alarma vuelve a probar y los que hay que devolver a mano.
            devoluciones_pendientes: this.filas("SELECT * FROM devoluciones_pendientes ORDER BY ms, hash"),
            // Los sorteos que ya se devolvieron una vez, con la huella de su lista.
            sorteos_devueltos: this.sinSorteosDevueltos ? [] : this.filas("SELECT * FROM sorteos_devueltos ORDER BY ms, cuenta"),
            // Los sellos con la llave que se devolvieron a mano, con su motivo y su referencia. Solo con la llave, como lo demás suyo.
            ...(conLlave ? { devoluciones_a_mano: this.sinDevolucionesAMano ? [] : this.filas("SELECT * FROM devoluciones_a_mano ORDER BY ms, hash") } : {}),
            // Los sorteos cuyo `draw` reservó el servicio, con la hora: los que reconoce en el acto con la sorteadora tomada.
            sorteos_conocidos: this.sinSorteosConocidos ? [] : this.filas("SELECT * FROM sorteos_conocidos ORDER BY ms, sorteo"),
            sellos_portero: this.filas("SELECT * FROM sellos_portero ORDER BY ms"),
            ordenes: this.filas("SELECT * FROM ordenes ORDER BY creada"),
            pagos: this.filas("SELECT * FROM pagos ORDER BY ms"),
            pagos_sueltos: this.filas("SELECT * FROM pagos_sueltos ORDER BY ms"),
            compras_qr: this.filas("SELECT * FROM compras_qr ORDER BY id"),
            compras_qr_ordenes: this.filas("SELECT * FROM compras_qr_ordenes ORDER BY compra, orden"),
            compras_piloto: this.filas("SELECT * FROM compras_piloto ORDER BY creada, cuenta"),
            compras_anulaciones: this.filas("SELECT * FROM compras_anulaciones ORDER BY id"),
            compras_avisos: this.filas("SELECT * FROM compras_avisos ORDER BY id"),
            // Los eventos que cuentan como uno, con los sellos de cada uno. Solo si alguna vez se abrió uno.
            ...this.eventos.exportar(),
            // El tope de los packs de eventos. Solo si alguna vez se vendió uno.
            ...this.packs.exportar(),
            // Lo que se apartó para quien pagó, si alguna vez se prendió.
            ...Apartado.guardadas(this.sql),
          }
        : {}),
    };
  }

  /**
   * Las sumas del día móvil, sin ninguna cuenta. `devueltos24h` son los sellos que entraron tarde y se devolvieron: siguen
   * en `sellos24h` (la red los cobró) y su comisión en `gasto24h`. `porDevolver24h`: los del último día que no se
   * devolvieron solos y quedan para devolver a mano (un tope o una falla que nunca se pudo probar).
   */
  resumen(ahora: number): { gasto24h: number; sellos24h: number; sorteos24h: number; reservadoParaSorteos: number; enElAire: number; devueltos24h: number; porDevolver24h: number } {
    // Los de las cuentas G: lo de la llave tiene su propio bloque en el estado.
    const soloG = this.hayTitular ? " AND titular IS NULL" : "";
    const n = (m: Metodo) => this.numero(`SELECT COUNT(*) AS n FROM uso WHERE creado > ? AND metodo = ? AND estado IN ${ESTADOS_QUE_GASTAN}${soloG}`, ahora - DIA_MS, m);
    return {
      gasto24h: this.gastoDeLaVentana(ahora),
      sellos24h: n("seal"),
      sorteos24h: n("draw"),
      reservadoParaSorteos: this.reservadoParaSorteos(ahora),
      enElAire: this.enElAire(),
      devueltos24h: this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE ms > ?", ahora - DIA_MS),
      porDevolver24h: this.numero("SELECT COUNT(*) AS n FROM devoluciones_pendientes WHERE motivo <> 'sin-datos' AND ms > ?", ahora - DIA_MS),
    };
  }

  /**
   * Las devoluciones de `resumen` (`devueltos24h` y `porDevolver24h` son el total de los dos caminos) separadas: las de las
   * personas de la llave y las de las demás cuentas. De las personas, además, cuántas de las del día se hicieron a mano y cuántas
   * siguen pendientes en total, también las de antes: la fila sale de pendientes al devolverla. Va al bloque `passkey` del estado.
   */
  resumenDeDevoluciones(ahora: number): { personas: { devueltos24h: number; aMano24h: number; porDevolver24h: number; porDevolver: number }; cuentas: { devueltos24h: number; porDevolver24h: number } } {
    const desde = ahora - DIA_MS;
    // En `devoluciones`, la persona (`v1:…`) o la cuenta G. En las pendientes, siempre la cuenta: la C es la de una persona.
    const dePersona = "substr(cuenta, 1, 3) = 'v1:'";
    const deContrato = "substr(cuenta, 1, 1) = 'C'";
    const devueltos = (donde: string): number => this.numero(`SELECT COUNT(*) AS n FROM devoluciones WHERE ${donde} AND ms > ?`, desde);
    const pendientes = (donde: string, hace: number): number => this.numero(`SELECT COUNT(*) AS n FROM devoluciones_pendientes WHERE motivo <> 'sin-datos' AND ${donde} AND ms > ?`, hace);
    return {
      personas: {
        devueltos24h: devueltos(dePersona),
        aMano24h: this.sinDevolucionesAMano ? 0 : this.numero("SELECT COUNT(*) AS n FROM devoluciones_a_mano WHERE ms > ?", desde),
        porDevolver24h: pendientes(deContrato, desde),
        porDevolver: pendientes(deContrato, 0),
      },
      cuentas: { devueltos24h: devueltos(`NOT ${dePersona}`), porDevolver24h: pendientes(`NOT ${deContrato}`, desde) },
    };
  }
}
