/**
 * Lo que se guarda de la venta con el QR del banco. Una compra (`qr_compras`) tiene un solo número, que va en lo que firma la persona: puede
 * tener varios QR (`qr_ordenes`) y aun así se cobra una vez. Cada pago que entra a la cuenta de alguien es una fila de `qr_entradas`, y dice a
 * qué compra fue o si quedó como saldo suyo. De quien paga no se guarda ni su nombre, ni su banco, ni su cuenta de banco.
 *
 * `estado` de una compra:
 *  - `preparada`: tiene su número y su precio. Falta la huella.
 *  - `pidiendo`: se está pidiendo el QR, o espera su turno.
 *  - `esperando`: su QR está a la vista.
 *  - `visto`: se vio el pago, en la red o por el proveedor. Con `llego` y la firma, está lista para cobrar.
 *  - `toque`: la plata está en su cuenta y falta su huella.
 *  - `cobrando`: va en una transacción nuestra.
 *  - `listo`: entregada. Con `adelantada` y sin `cobrado`, se entregó antes de cobrarla.
 *  - `vencida`: nadie la pagó a tiempo. Pedir otro QR sigue esta misma.
 *  - `mirando`: algo no cierra y lo ve una persona. `motivo` dice qué.
 *  - `caida`: el proveedor no quiso. Nunca hubo QR.
 *
 * `resuelto` la cierra para siempre: `dado` y `devuelto` los pone quien opera, y `mandada` quiere decir que esa plata salió de la cuenta sin
 * pagar la compra. Los montos van en millonésimas de dólar.
 *
 * Una compra es de una `forma`: con el QR (`qr-bo`) o con un depósito (`dolares`), que va en su `red` y a la segunda cuenta de la misma huella
 * (`qr_cuentas_red`). La de un depósito usa menos estados: `esperando` (firmada, falta la plata), `toque`, `visto`, `cobrando` y `listo`. Cuando se
 * deja queda `vencida` y `dejada`, y no se cuenta más.
 *
 * Las tablas nacen la primera vez que el objeto arranca con la venta prendida.
 */
import { CUENTA_DEL_DEPOSITO, CUENTA_DEL_QR, type ClaveDeRed } from "../../../../src/cuenta-para-pagar/redes";
import type { Sql } from "../cupos";

const EN_CURSO = "('preparada','pidiendo','esperando','visto','toque','cobrando','vencida')";

const TABLAS = [
  [
    "CREATE TABLE IF NOT EXISTS qr_cuentas (persona TEXT PRIMARY KEY, cuenta TEXT NOT NULL UNIQUE, duenos TEXT NOT NULL, externo TEXT NOT NULL UNIQUE, creada INTEGER NOT NULL, enlazada INTEGER,",
    "constancia TEXT, constancia_ms INTEGER, abierta INTEGER NOT NULL DEFAULT 0, saldo INTEGER NOT NULL DEFAULT 0, saldo_bloque INTEGER NOT NULL DEFAULT 0, saldo_ms INTEGER NOT NULL DEFAULT 0, leido INTEGER, proxima INTEGER)",
  ].join(" "),
  [
    "CREATE TABLE IF NOT EXISTS qr_compras (orden TEXT PRIMARY KEY, persona TEXT NOT NULL, familia TEXT NOT NULL, producto TEXT NOT NULL, centavos INTEGER NOT NULL, minimo INTEGER NOT NULL, dolares INTEGER NOT NULL,",
    "trae TEXT NOT NULL, creada INTEGER NOT NULL, numero TEXT NOT NULL UNIQUE, ofrecido INTEGER NOT NULL DEFAULT 0, hasta INTEGER NOT NULL DEFAULT 0, vale INTEGER NOT NULL DEFAULT 0, monto INTEGER NOT NULL DEFAULT 0, lugar INTEGER,",
    "firma TEXT, firma_hasta INTEGER, firmada INTEGER, estado TEXT NOT NULL, motivo TEXT, pedida INTEGER, visto INTEGER, llego INTEGER, desde_bloque INTEGER, cobro TEXT, cobrado INTEGER, adelantada INTEGER, a_mano INTEGER NOT NULL DEFAULT 0,",
    "con_saldo INTEGER NOT NULL DEFAULT 0, otra_vez INTEGER NOT NULL DEFAULT 0, dejada INTEGER NOT NULL DEFAULT 0, correo TEXT, toque_ms INTEGER, toque_avisado INTEGER, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER,",
    "avisado INTEGER NOT NULL DEFAULT 0, resuelto TEXT, ref TEXT, hecho INTEGER)",
  ].join(" "),
  "CREATE INDEX IF NOT EXISTS qr_compras_persona ON qr_compras (persona, creada)",
  "CREATE INDEX IF NOT EXISTS qr_compras_estado ON qr_compras (estado, creada)",
  "CREATE TABLE IF NOT EXISTS qr_entradas (tx TEXT NOT NULL, lugar INTEGER NOT NULL, cuenta TEXT NOT NULL, persona TEXT NOT NULL, de TEXT NOT NULL, monto INTEGER NOT NULL, bloque INTEGER NOT NULL, ms INTEGER NOT NULL, compra TEXT, quedo TEXT, PRIMARY KEY (tx, lugar))",
  "CREATE INDEX IF NOT EXISTS qr_entradas_persona ON qr_entradas (persona, ms)",
  "CREATE TABLE IF NOT EXISTS qr_pruebas (id INTEGER PRIMARY KEY, remota TEXT NOT NULL, que TEXT NOT NULL, texto TEXT NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS qr_pruebas_remota ON qr_pruebas (remota)",
  [
    "CREATE TABLE IF NOT EXISTS qr_ordenes (cotizacion TEXT PRIMARY KEY, compra TEXT NOT NULL, persona TEXT NOT NULL, previsto INTEGER NOT NULL, creada INTEGER NOT NULL, cotiza_vence INTEGER NOT NULL, pedida INTEGER, remota TEXT, version INTEGER NOT NULL DEFAULT 0,",
    "qr TEXT, mostrado INTEGER, vence INTEGER, mirada INTEGER, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER, pagada INTEGER, hecha INTEGER, cerrada INTEGER, devuelta INTEGER)",
  ].join(" "),
  "CREATE UNIQUE INDEX IF NOT EXISTS qr_ordenes_remota ON qr_ordenes (remota) WHERE remota IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_compra ON qr_ordenes (compra, creada)",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_persona ON qr_ordenes (persona, mostrado)",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_proxima ON qr_ordenes (proxima) WHERE proxima IS NOT NULL",
  // `cuenta`: la que cobra. Con otra llave los turnos empiezan de nuevo, y los de antes quedan como estaban.
  "CREATE TABLE IF NOT EXISTS qr_envios (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, turno INTEGER NOT NULL, cruda TEXT NOT NULL, lleva TEXT NOT NULL, gas TEXT NOT NULL, propina TEXT NOT NULL, tope TEXT NOT NULL, mandado INTEGER NOT NULL, bloque INTEGER, estado TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS qr_salidas (id TEXT PRIMARY KEY, persona TEXT NOT NULL, destino TEXT NOT NULL, monto INTEGER NOT NULL, numero TEXT NOT NULL UNIQUE, hasta INTEGER NOT NULL, creada INTEGER NOT NULL, lugar INTEGER, firma TEXT, firmada INTEGER, estado TEXT NOT NULL, hash TEXT, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER, hecho INTEGER)",
  "CREATE INDEX IF NOT EXISTS qr_salidas_persona ON qr_salidas (persona, creada)",
  // El número de cada pago, de una compra o de una salida: no se repite nunca entre todas.
  "CREATE TABLE IF NOT EXISTS qr_numeros (numero TEXT PRIMARY KEY, de TEXT NOT NULL)",
  // Lo que hay que recordar de la venta entera: qué correos salieron y si un turno lo usó otro.
  "CREATE TABLE IF NOT EXISTS qr_marcas (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, ms INTEGER NOT NULL)",
  // La cuenta de los depósitos de cada persona, una fila por red. `bloque`: el de lo último que salió. `proxima`: cuándo toca mirarla.
  "CREATE TABLE IF NOT EXISTS qr_cuentas_red (persona TEXT NOT NULL, cual INTEGER NOT NULL, red TEXT NOT NULL, cuenta TEXT NOT NULL, duenos TEXT NOT NULL, creada INTEGER NOT NULL, abierta INTEGER NOT NULL DEFAULT 0, saldo INTEGER NOT NULL DEFAULT 0, saldo_ms INTEGER NOT NULL DEFAULT 0, bloque INTEGER NOT NULL DEFAULT 0, proxima INTEGER, PRIMARY KEY (persona, cual, red))",
  // Lo que ponemos nosotros cuando una app descuenta su comisión: uno por compra.
  "CREATE TABLE IF NOT EXISTS qr_completados (orden TEXT PRIMARY KEY, red TEXT NOT NULL, monto INTEGER NOT NULL)",
  // Lo que alguien autorizó y después cambió por otra cosa. La firma se borra, y su número se mira hasta que vence: los servidores la vieron. `desde`:
  // hasta qué bloque ya se sabe que no se usó, o 0 si no se sabe.
  "CREATE TABLE IF NOT EXISTS qr_firmas_viejas (numero TEXT NOT NULL, red TEXT NOT NULL, orden TEXT NOT NULL, persona TEXT NOT NULL, cuenta TEXT NOT NULL, monto INTEGER NOT NULL, hasta INTEGER NOT NULL, desde INTEGER NOT NULL DEFAULT 0, usada INTEGER, avisada INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (numero, red))",
  // Lo que llegó a esa cuenta y no se puede cobrar: otra moneda, u otra red.
  "CREATE TABLE IF NOT EXISTS qr_ajenas (persona TEXT NOT NULL, red TEXT NOT NULL, que TEXT NOT NULL, monto INTEGER NOT NULL, orden TEXT, ms INTEGER NOT NULL, resuelta INTEGER, avisada INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (persona, red, que))",
];
const NOMBRES = ["qr_cuentas", "qr_compras", "qr_entradas", "qr_pruebas", "qr_ordenes", "qr_envios", "qr_salidas", "qr_numeros", "qr_marcas", "qr_cuentas_red", "qr_completados", "qr_firmas_viejas", "qr_ajenas"] as const;

/** Lo que se sumó con los depósitos. Con su valor de fábrica, lo que ya había sigue siendo del QR y de Polygon. */
const COLUMNAS: ReadonlyArray<readonly [tabla: string, columna: string, como: string]> = [
  ["qr_compras", "forma", "TEXT NOT NULL DEFAULT 'qr-bo'"],
  ["qr_compras", "red", "TEXT NOT NULL DEFAULT 'polygon'"],
  ["qr_compras", "perdonado", "INTEGER NOT NULL DEFAULT 0"],
  // Con la plata adentro y otra huella por poner: en qué red, y por qué. Lo que ya firmó sigue guardado por si todavía sirve.
  ["qr_compras", "toque_red", "TEXT"],
  ["qr_compras", "toque_porque", "TEXT"],
  // Ya se le escribió que falta una parte.
  ["qr_compras", "falta_avisada", "INTEGER"],
  ["qr_envios", "red", "TEXT NOT NULL DEFAULT 'polygon'"],
  ["qr_envios", "puso", "INTEGER NOT NULL DEFAULT 0"],
  // Cuándo hay que volver a mirar uno que se dio por bueno antes de que su bloque quedara firme.
  ["qr_envios", "repasar", "INTEGER"],
  ["qr_salidas", "red", "TEXT NOT NULL DEFAULT 'polygon'"],
  ["qr_salidas", "cual", "INTEGER NOT NULL DEFAULT 0"],
  ["qr_entradas", "red", "TEXT NOT NULL DEFAULT 'polygon'"],
];
const DESPUES = [
  // Una sola compra en curso por persona, producto y forma. Una entregada por adelantado, o una que mira una persona, no ocupa el lugar.
  "DROP INDEX IF EXISTS qr_compras_una",
  `CREATE UNIQUE INDEX IF NOT EXISTS qr_compras_una_por_forma ON qr_compras (persona, producto, forma) WHERE estado IN ${EN_CURSO} AND resuelto IS NULL AND dejada = 0`,
  "DROP INDEX IF EXISTS qr_envios_turno",
  "CREATE INDEX IF NOT EXISTS qr_envios_turno_red ON qr_envios (cuenta, red, turno)",
  "CREATE INDEX IF NOT EXISTS qr_compras_forma ON qr_compras (forma, estado)",
  "CREATE INDEX IF NOT EXISTS qr_cuentas_red_cuenta ON qr_cuentas_red (cuenta)",
];

export type EstadoDeCompra = "preparada" | "pidiendo" | "esperando" | "visto" | "toque" | "cobrando" | "listo" | "vencida" | "mirando" | "caida";
/** Por qué hay que mirar una compra a mano. */
export type MotivoDeMirar = "no-coincide" | "cuenta-distinta" | "retenida" | "demorada" | "cobro-raro" | "turno-ajeno" | "cobro-perdido" | "cobro-de-mas";
export type FormaDeCompra = "qr-bo" | "dolares";

export interface Dueno {
  credencial: string;
  pub: string;
  aparato: "celular" | "compu";
}

export interface FilaCuenta {
  persona: string;
  cuenta: string;
  duenos: Dueno[];
  externo: string;
  creada: number;
  enlazada: number | null;
  constancia: number | null;
  abierta: boolean;
  saldo: number;
  saldoMs: number;
  /** Hasta qué bloque se leyeron sus entradas. */
  leido: number | null;
}

/** La cuenta de los depósitos de una persona, en una red. */
export interface FilaCuentaRed {
  persona: string;
  cual: number;
  red: ClaveDeRed;
  cuenta: string;
  duenos: Dueno[];
  abierta: boolean;
  saldo: number;
  saldoMs: number;
  /** El bloque de lo último que salió de ahí: un servidor que va más atrás no sirve para saber cuánto hay. */
  bloque: number;
  proxima: number | null;
}

/** Lo que ponemos nosotros en una compra. */
export interface FilaCompletado {
  orden: string;
  red: ClaveDeRed;
  monto: number;
}

export interface FilaFirmaVieja {
  numero: string;
  red: ClaveDeRed;
  orden: string;
  persona: string;
  cuenta: string;
  monto: number;
  hasta: number;
  desde: number;
  usada: number | null;
}

export interface FilaAjena {
  persona: string;
  red: string;
  que: string;
  /** En millonésimas. */
  monto: number;
  orden: string | null;
  ms: number;
  resuelta: number | null;
}

export interface FilaCompra {
  orden: string;
  persona: string;
  familia: string;
  producto: string;
  centavos: number;
  minimo: number;
  /** El precio en dólares. */
  dolares: number;
  /** Lo que traía el producto cuando se ofreció. */
  trae: string;
  creada: number;
  numero: string;
  /** El precio que se le mostró, hasta cuándo valdría el pago y hasta cuándo vale el precio (ms). */
  ofrecido: number;
  hasta: number;
  vale: number;
  /** Lo autorizado, con su firma y hasta cuándo vale (s). */
  monto: number;
  lugar: number | null;
  firma: string | null;
  firmaHasta: number | null;
  firmada: number | null;
  estado: EstadoDeCompra;
  motivo: string | null;
  /** Desde cuándo espera su QR. */
  pedida: number | null;
  visto: number | null;
  llego: number | null;
  desdeBloque: number | null;
  cobro: string | null;
  cobrado: number | null;
  adelantada: number | null;
  aMano: boolean;
  conSaldo: boolean;
  otraVez: boolean;
  dejada: boolean;
  correo: string | null;
  toqueMs: number | null;
  toqueAvisado: number | null;
  fallas: number;
  proxima: number | null;
  resuelto: "dado" | "devuelto" | "mandada" | null;
  ref: string | null;
  forma: FormaDeCompra;
  red: ClaveDeRed;
  /** Cuánto de su precio va por nuestra cuenta, en millonésimas. */
  perdonado: number;
  toqueRed: ClaveDeRed | null;
  toquePorque: "comision" | "red" | null;
  faltaAvisada: number | null;
}

export interface FilaOrden {
  cotizacion: string;
  compra: string;
  persona: string;
  previsto: number;
  creada: number;
  cotizaVence: number;
  pedida: number | null;
  remota: string | null;
  version: number;
  qr: string | null;
  mostrado: number | null;
  vence: number | null;
  mirada: number | null;
  fallas: number;
  proxima: number | null;
  /** Cuándo el proveedor dijo que la vio pagada, o cuándo se vio su entrada en la red. */
  pagada: number | null;
  /** Ya se vio entrar su pago: lo que diga después el proveedor de esta orden no cambia nada. */
  hecha: number | null;
  cerrada: number | null;
  devuelta: number | null;
}

export interface FilaEntrada {
  tx: string;
  lugar: number;
  cuenta: string;
  persona: string;
  de: string;
  monto: number;
  bloque: number;
  ms: number;
  compra: string | null;
  /** `saldo`: no era de ninguna compra. `menos`: no alcanzó para la suya. */
  quedo: "saldo" | "menos" | null;
}

export interface FilaEnvio {
  hash: string;
  cuenta: string;
  turno: number;
  cruda: string;
  lleva: Array<{ que: "compra" | "salida"; id: string }>;
  gas: bigint;
  propina: bigint;
  tope: bigint;
  mandado: number;
  bloque: number | null;
  /** `en-vuelo`, `entro` o `no-entro` (la red no la va a tomar nunca). */
  estado: "en-vuelo" | "entro" | "no-entro";
  red: ClaveDeRed;
  /** Lo que completamos en esa transacción, en millonésimas. */
  puso: number;
  repasar: number | null;
}

export interface FilaSalida {
  id: string;
  persona: string;
  destino: string;
  monto: number;
  numero: string;
  hasta: number;
  creada: number;
  lugar: number | null;
  firma: string | null;
  firmada: number | null;
  estado: "preparada" | "pendiente" | "cobrando" | "listo" | "caida";
  hash: string | null;
  fallas: number;
  red: ClaveDeRed;
  cual: number;
}

type Fila = Record<string, unknown>;
const numero = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x));
const cadena = (x: unknown): string | null => (x === null || x === undefined ? null : String(x));
const si = (x: unknown): boolean => Number(x) === 1;

const compraDe = (f: Fila): FilaCompra => ({
  orden: String(f.orden),
  persona: String(f.persona),
  familia: String(f.familia),
  producto: String(f.producto),
  centavos: Number(f.centavos),
  minimo: Number(f.minimo),
  dolares: Number(f.dolares),
  trae: String(f.trae),
  creada: Number(f.creada),
  numero: String(f.numero),
  ofrecido: Number(f.ofrecido),
  hasta: Number(f.hasta),
  vale: Number(f.vale),
  monto: Number(f.monto),
  lugar: numero(f.lugar),
  firma: cadena(f.firma),
  firmaHasta: numero(f.firma_hasta),
  firmada: numero(f.firmada),
  estado: String(f.estado) as EstadoDeCompra,
  motivo: cadena(f.motivo),
  pedida: numero(f.pedida),
  visto: numero(f.visto),
  llego: numero(f.llego),
  desdeBloque: numero(f.desde_bloque),
  cobro: cadena(f.cobro),
  cobrado: numero(f.cobrado),
  adelantada: numero(f.adelantada),
  aMano: si(f.a_mano),
  conSaldo: si(f.con_saldo),
  otraVez: si(f.otra_vez),
  dejada: si(f.dejada),
  correo: cadena(f.correo),
  toqueMs: numero(f.toque_ms),
  toqueAvisado: numero(f.toque_avisado),
  fallas: Number(f.fallas),
  proxima: numero(f.proxima),
  resuelto: cadena(f.resuelto) as FilaCompra["resuelto"],
  ref: cadena(f.ref),
  forma: f.forma === "dolares" ? "dolares" : "qr-bo",
  red: String(f.red) as ClaveDeRed,
  perdonado: Number(f.perdonado),
  toqueRed: cadena(f.toque_red) as ClaveDeRed | null,
  toquePorque: cadena(f.toque_porque) as FilaCompra["toquePorque"],
  faltaAvisada: numero(f.falta_avisada),
});

const cuentaRedDe = (f: Fila): FilaCuentaRed => ({
  persona: String(f.persona),
  cual: Number(f.cual),
  red: String(f.red) as ClaveDeRed,
  cuenta: String(f.cuenta),
  duenos: JSON.parse(String(f.duenos)) as Dueno[],
  abierta: si(f.abierta),
  saldo: Number(f.saldo),
  saldoMs: Number(f.saldo_ms),
  bloque: Number(f.bloque),
  proxima: numero(f.proxima),
});

const ajenaDe = (f: Fila): FilaAjena => ({ persona: String(f.persona), red: String(f.red), que: String(f.que), monto: Number(f.monto), orden: cadena(f.orden), ms: Number(f.ms), resuelta: numero(f.resuelta) });

const firmaViejaDe = (f: Fila): FilaFirmaVieja => ({
  numero: String(f.numero),
  red: String(f.red) as ClaveDeRed,
  orden: String(f.orden),
  persona: String(f.persona),
  cuenta: String(f.cuenta),
  monto: Number(f.monto),
  hasta: Number(f.hasta),
  desde: Number(f.desde),
  usada: numero(f.usada),
});

const cuentaDeFila = (f: Fila): FilaCuenta => ({
  persona: String(f.persona),
  cuenta: String(f.cuenta),
  duenos: JSON.parse(String(f.duenos)) as Dueno[],
  externo: String(f.externo),
  creada: Number(f.creada),
  enlazada: numero(f.enlazada),
  constancia: numero(f.constancia_ms),
  abierta: si(f.abierta),
  saldo: Number(f.saldo),
  saldoMs: Number(f.saldo_ms),
  leido: numero(f.leido),
});

const ordenDe = (f: Fila): FilaOrden => ({
  cotizacion: String(f.cotizacion),
  compra: String(f.compra),
  persona: String(f.persona),
  previsto: Number(f.previsto),
  creada: Number(f.creada),
  cotizaVence: Number(f.cotiza_vence),
  pedida: numero(f.pedida),
  remota: cadena(f.remota),
  version: Number(f.version),
  qr: cadena(f.qr),
  mostrado: numero(f.mostrado),
  vence: numero(f.vence),
  mirada: numero(f.mirada),
  fallas: Number(f.fallas),
  proxima: numero(f.proxima),
  pagada: numero(f.pagada),
  hecha: numero(f.hecha),
  cerrada: numero(f.cerrada),
  devuelta: numero(f.devuelta),
});

const entradaDe = (f: Fila): FilaEntrada => ({
  tx: String(f.tx),
  lugar: Number(f.lugar),
  cuenta: String(f.cuenta),
  persona: String(f.persona),
  de: String(f.de),
  monto: Number(f.monto),
  bloque: Number(f.bloque),
  ms: Number(f.ms),
  compra: cadena(f.compra),
  quedo: cadena(f.quedo) as FilaEntrada["quedo"],
});

const envioDe = (f: Fila): FilaEnvio => ({
  hash: String(f.hash),
  cuenta: String(f.cuenta),
  turno: Number(f.turno),
  cruda: String(f.cruda),
  lleva: JSON.parse(String(f.lleva)) as FilaEnvio["lleva"],
  gas: BigInt(String(f.gas)),
  propina: BigInt(String(f.propina)),
  tope: BigInt(String(f.tope)),
  mandado: Number(f.mandado),
  bloque: numero(f.bloque),
  estado: String(f.estado) as FilaEnvio["estado"],
  red: String(f.red) as ClaveDeRed,
  puso: Number(f.puso),
  repasar: numero(f.repasar),
});

const salidaDe = (f: Fila): FilaSalida => ({
  id: String(f.id),
  persona: String(f.persona),
  destino: String(f.destino),
  monto: Number(f.monto),
  numero: String(f.numero),
  hasta: Number(f.hasta),
  creada: Number(f.creada),
  lugar: numero(f.lugar),
  firma: cadena(f.firma),
  firmada: numero(f.firmada),
  estado: String(f.estado) as FilaSalida["estado"],
  hash: cadena(f.hash),
  fallas: Number(f.fallas),
  red: String(f.red) as ClaveDeRed,
  cual: Number(f.cual),
});

/** Si alguna vez se vendió así. Nunca lanza. */
export function hayTablaDePacks(sql: Sql): boolean {
  try {
    return sql.exec("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'qr_compras'").toArray().length > 0;
  } catch {
    return false;
  }
}

/**
 * Las tablas para el exporte, sin la imagen del QR ni el correo de nadie. Nunca lanza: el exporte es el respaldo de todo lo demás. Las que están y no
 * se pudieron leer van por nombre en `incompleto`.
 */
export function exportarPacksConQr(sql: Sql): { tablas: Record<string, Array<Record<string, unknown>>>; incompleto: string[] } {
  // De a una: la que todavía no nació, porque desde que se sumó no se armó la venta, no se lleva a las demás.
  const tablas: Record<string, Array<Record<string, unknown>>> = {};
  const incompleto: string[] = [];
  if (!hayTablaDePacks(sql)) return { tablas, incompleto };
  for (const t of NOMBRES) {
    try {
      if (!sql.exec("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = ?", t).toArray().length) continue;
      tablas[t] = sql.exec(`SELECT * FROM ${t} ORDER BY rowid`).toArray().map(({ qr: _imagen, correo: _correo, ...resto }) => resto);
    } catch {
      incompleto.push(t);
    }
  }
  return { tablas, incompleto };
}

/** Los cambios de una compra, con el nombre de sus columnas. Solo el código elige los nombres. */
type Cambios = Partial<Record<"estado" | "motivo" | "ofrecido" | "hasta" | "vale" | "monto" | "lugar" | "firma" | "firma_hasta" | "firmada" | "pedida" | "visto" | "llego" | "desde_bloque" | "cobro" | "cobrado" | "adelantada" | "a_mano" | "con_saldo" | "otra_vez" | "dejada" | "correo" | "toque_ms" | "toque_avisado" | "fallas" | "proxima" | "avisado" | "resuelto" | "ref" | "hecho" | "red" | "perdonado" | "toque_red" | "toque_porque" | "falta_avisada", string | number | null>>;
type CambiosDeOrden = Partial<Record<"pedida" | "remota" | "version" | "qr" | "mostrado" | "vence" | "mirada" | "fallas" | "proxima" | "pagada" | "hecha" | "cerrada" | "devuelta", string | number | null>>;
type CambiosDeCuenta = Partial<Record<"enlazada" | "constancia" | "constancia_ms" | "abierta" | "saldo" | "saldo_bloque" | "saldo_ms" | "leido", string | number | null>>;
type CambiosDeCuentaRed = Partial<Record<"abierta" | "saldo" | "saldo_ms" | "bloque" | "proxima", string | number | null>>;
type CambiosDeSalida = Partial<Record<"lugar" | "firma" | "firmada" | "estado" | "hash" | "fallas" | "proxima" | "hecho", string | number | null>>;

const DIA = 86_400_000;

export class LibroDePacks {
  constructor(private readonly sql: Sql) {}

  crearTablas(): void {
    for (const q of TABLAS) this.sql.exec(q);
    for (const [tabla, columna, como] of COLUMNAS) if (!this.filas(`PRAGMA table_info(${tabla})`).some((f) => f.name === columna)) this.sql.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${como}`);
    for (const q of DESPUES) this.sql.exec(q);
  }

  private filas(consulta: string, ...enlaces: unknown[]): Fila[] {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }
  private uno(consulta: string, ...enlaces: unknown[]): number {
    return Number(this.filas(consulta, ...enlaces)[0]?.n ?? 0);
  }
  private cambiar(tabla: string, clave: string, valor: string, cambios: Record<string, unknown>): void {
    const columnas = Object.keys(cambios);
    if (columnas.length) this.sql.exec(`UPDATE ${tabla} SET ${columnas.map((c) => `${c} = ?`).join(", ")} WHERE ${clave} = ?`, ...Object.values(cambios), valor);
  }

  // ---------- las cuentas para pagar ----------

  cuenta(persona: string): FilaCuenta | null {
    return this.filas("SELECT * FROM qr_cuentas WHERE persona = ?", persona).map(cuentaDeFila)[0] ?? null;
  }
  cuentas(personas: readonly string[]): FilaCuenta[] {
    return personas.flatMap((p) => this.cuenta(p) ?? []);
  }
  nacerCuenta(c: Pick<FilaCuenta, "persona" | "cuenta" | "duenos" | "externo">, ahora: number): void {
    this.sql.exec("INSERT INTO qr_cuentas (persona, cuenta, duenos, externo, creada) VALUES (?, ?, ?, ?, ?)", c.persona, c.cuenta, JSON.stringify(c.duenos), c.externo, ahora);
  }
  cambiarCuenta(persona: string, cambios: CambiosDeCuenta): void {
    this.cambiar("qr_cuentas", "persona", persona, cambios);
  }

  /** La cuenta de los depósitos de esa persona en esa red, o en todas. */
  cuentaRed(persona: string, red: ClaveDeRed): FilaCuentaRed | null {
    return this.filas("SELECT * FROM qr_cuentas_red WHERE persona = ? AND cual = ? AND red = ?", persona, CUENTA_DEL_DEPOSITO, red).map(cuentaRedDe)[0] ?? null;
  }
  cuentasRed(persona: string): FilaCuentaRed[] {
    return this.filas("SELECT * FROM qr_cuentas_red WHERE persona = ? AND cual = ?", persona, CUENTA_DEL_DEPOSITO).map(cuentaRedDe);
  }
  nacerCuentaRed(c: Pick<FilaCuentaRed, "persona" | "red" | "cuenta" | "duenos">, ahora: number): void {
    this.sql.exec("INSERT OR IGNORE INTO qr_cuentas_red (persona, cual, red, cuenta, duenos, creada) VALUES (?, ?, ?, ?, ?, ?)", c.persona, CUENTA_DEL_DEPOSITO, c.red, c.cuenta, JSON.stringify(c.duenos), ahora);
  }
  cambiarCuentaRed(persona: string, red: ClaveDeRed, cambios: CambiosDeCuentaRed): void {
    const columnas = Object.keys(cambios);
    if (columnas.length) this.sql.exec(`UPDATE qr_cuentas_red SET ${columnas.map((c) => `${c} = ?`).join(", ")} WHERE persona = ? AND cual = ? AND red = ?`, ...Object.values(cambios), persona, CUENTA_DEL_DEPOSITO, red);
  }
  /** De qué cuenta sale una compra o una salida, con sus dueñas, y si ya está abierta. */
  deDondeSale(x: Pick<FilaCompra, "persona" | "forma" | "red"> | Pick<FilaSalida, "persona" | "cual" | "red">): { cuenta: string; duenos: Dueno[]; abierta: boolean; cual: number } | null {
    const delDeposito = "forma" in x ? x.forma === "dolares" : x.cual === CUENTA_DEL_DEPOSITO;
    const c = delDeposito ? this.cuentaRed(x.persona, x.red) : this.cuenta(x.persona);
    return c && { cuenta: c.cuenta, duenos: c.duenos, abierta: c.abierta, cual: delDeposito ? CUENTA_DEL_DEPOSITO : CUENTA_DEL_QR };
  }

  // ---------- las compras ----------

  compra(orden: string): FilaCompra | null {
    return this.filas("SELECT * FROM qr_compras WHERE orden = ?", orden).map(compraDe)[0] ?? null;
  }
  anotar(c: Pick<FilaCompra, "orden" | "persona" | "familia" | "producto" | "centavos" | "minimo" | "dolares" | "trae" | "numero"> & Partial<Pick<FilaCompra, "forma" | "red">>, ahora: number): void {
    this.sql.exec("INSERT INTO qr_numeros (numero, de) VALUES (?, ?)", c.numero, c.orden);
    this.sql.exec(
      "INSERT INTO qr_compras (orden, persona, familia, producto, centavos, minimo, dolares, trae, creada, numero, forma, red, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparada')",
      c.orden,
      c.persona,
      c.familia,
      c.producto,
      c.centavos,
      c.minimo,
      c.dolares,
      c.trae,
      ahora,
      c.numero,
      c.forma ?? "qr-bo",
      c.red ?? "polygon",
    );
  }
  cambiarCompra(orden: string, cambios: Cambios): void {
    this.cambiar("qr_compras", "orden", orden, cambios);
  }

  /** La compra en curso de esa persona para ese producto: la única que puede haber de cada forma. */
  enCursoDe(persona: string, producto: string, forma: FormaDeCompra = "qr-bo"): FilaCompra | null {
    return this.filas(`SELECT * FROM qr_compras WHERE persona = ? AND producto = ? AND forma = ? AND estado IN ${EN_CURSO} AND resuelto IS NULL AND dejada = 0`, persona, producto, forma).map(compraDe)[0] ?? null;
  }
  /** La compra que espera la huella de esa persona con la plata adentro, de una forma o de cualquiera. */
  enToque(persona: string, forma?: FormaDeCompra): FilaCompra | null {
    return this.filas("SELECT * FROM qr_compras WHERE persona = ? AND estado = 'toque' AND resuelto IS NULL AND forma = COALESCE(?, forma) ORDER BY toque_ms, orden LIMIT 1", persona, forma ?? null).map(compraDe)[0] ?? null;
  }
  /** Los depósitos que esperan: firmados, sin terminar y sin dejar. De una persona o de todas. */
  depositosQueEsperan(persona?: string): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE forma = 'dolares' AND estado IN ('esperando','toque') AND resuelto IS NULL AND dejada = 0 AND persona = COALESCE(?, persona) ORDER BY firmada, rowid", persona ?? null).map(compraDe);
  }
  /** Su depósito que ya va en una transacción, o que está por salir. */
  depositoEnCamino(persona: string): FilaCompra | null {
    return this.filas("SELECT * FROM qr_compras WHERE persona = ? AND forma = 'dolares' AND estado IN ('visto','cobrando') AND resuelto IS NULL ORDER BY visto, rowid LIMIT 1", persona).map(compraDe)[0] ?? null;
  }
  /** Si alguna vez alguien autorizó un depósito que hoy espera, se está cobrando o se cobró. */
  hayDepositos(): boolean {
    return this.filas("SELECT 1 AS n FROM qr_compras WHERE forma = 'dolares' AND dejada = 0 AND estado IN ('esperando','toque','visto','cobrando','mirando','listo') LIMIT 1").length > 0;
  }
  /** Cuándo cobró por última vez un depósito de esa persona, o null. */
  ultimoDepositoCobrado(persona: string): number | null {
    return numero(this.filas("SELECT MAX(cobrado) AS n FROM qr_compras WHERE persona = ? AND forma = 'dolares'", persona)[0]?.n);
  }
  /** La última que vio, para quien pregunta sin decir cuál. La que nunca pidió su QR no cuenta. */
  ultimaDe(persona: string): FilaCompra | null {
    return (
      this.enToque(persona) ??
      this.filas("SELECT * FROM qr_compras WHERE persona = ? AND estado NOT IN ('caida','preparada') AND resuelto IS NOT 'mandada' AND NOT (forma = 'dolares' AND dejada = 1) ORDER BY COALESCE(pedida, creada) DESC, rowid DESC LIMIT 1", persona).map(compraDe)[0] ??
      null
    );
  }
  comprasDe(persona: string): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE persona = ? ORDER BY creada, rowid", persona).map(compraDe);
  }
  /** Las que todavía no se cobraron y pueden ser de un pago que entró: tuvieron un QR, y no hay ya una entrada suya. */
  sinCobrar(persona: string): FilaCompra[] {
    return this.filas(
      "SELECT * FROM qr_compras c WHERE persona = ? AND cobrado IS NULL AND llego IS NULL AND resuelto IS NULL AND estado NOT IN ('caida') AND EXISTS (SELECT 1 FROM qr_ordenes o WHERE o.compra = c.orden AND o.remota IS NOT NULL) ORDER BY creada, rowid",
      persona,
    ).map(compraDe);
  }
  /** De una forma o de las dos. Quien recorre solo las suyas la dice: los depósitos esperan días, y ocuparían el lugar de las del QR. */
  enEstado(estado: EstadoDeCompra, forma?: FormaDeCompra, limite = 200): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE estado = ? AND forma = COALESCE(?, forma) AND resuelto IS NULL ORDER BY COALESCE(pedida, creada), rowid LIMIT ?", estado, forma ?? null, limite).map(compraDe);
  }
  /** Lo que falta cobrar: la plata llegó y la persona lo autorizó. También lo que se entregó por adelantado. */
  porCobrar(ahora: number, limite: number, red: ClaveDeRed = "polygon"): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE red = ? AND llego IS NOT NULL AND firma IS NOT NULL AND cobrado IS NULL AND resuelto IS NULL AND estado IN ('visto','listo') AND COALESCE(proxima, 0) <= ? ORDER BY visto, rowid LIMIT ?", red, ahora, limite).map(compraDe);
  }
  /** Las que el proveedor vio pagadas y todavía no tienen su entrada en la red. */
  vistasSinLlegar(): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE visto IS NOT NULL AND llego IS NULL AND resuelto IS NULL AND cobrado IS NULL AND con_saldo = 0 AND estado IN ('visto','mirando') ORDER BY visto, rowid").map(compraDe);
  }
  adelantadas(): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE adelantada IS NOT NULL AND cobrado IS NULL AND resuelto IS NULL ORDER BY adelantada, rowid").map(compraDe);
  }
  /** Si esa persona recibió alguna vez algo que no se llegó a cobrar. */
  tieneAdelanto(persona: string): boolean {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE persona = ? AND adelantada IS NOT NULL AND cobrado IS NULL", persona) > 0;
  }
  adelantosDesde(ms: number): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE adelantada > ? AND a_mano = 0", ms);
  }
  /** Lo entregado a mano en total, en dólares de los packs. */
  entregadoAMano(): number {
    return this.uno("SELECT COALESCE(SUM(dolares), 0) AS n FROM qr_compras WHERE a_mano = 1 AND cobrado IS NULL");
  }
  /** Cuántas terminó con el QR: lo que pagó de otra forma no dice nada de su banco. */
  terminadas(persona: string): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE persona = ? AND cobrado IS NOT NULL AND forma = 'qr-bo'", persona);
  }
  /** Cuándo fue la última vez que esa persona mandó afuera lo de una compra, o null. */
  mando(persona: string): number | null {
    return numero(this.filas("SELECT MAX(hecho) AS n FROM qr_compras WHERE persona = ? AND resuelto = 'mandada' AND forma = 'qr-bo'", persona)[0]?.n);
  }
  /** Cuántos QR pidió una persona desde `desde`, y cuándo fue el primero. */
  pedidos(persona: string, desde: number): { cuantos: number; primero: number | null } {
    const f = this.filas("SELECT COUNT(*) AS n, MIN(pedida) AS primero FROM qr_ordenes WHERE persona = ? AND pedida > ?", persona, desde)[0];
    return { cuantos: Number(f?.n ?? 0), primero: numero(f?.primero) };
  }

  // ---------- los QR ----------

  orden(cotizacion: string): FilaOrden | null {
    return this.filas("SELECT * FROM qr_ordenes WHERE cotizacion = ?", cotizacion).map(ordenDe)[0] ?? null;
  }
  porRemota(remota: string): FilaOrden | null {
    return this.filas("SELECT * FROM qr_ordenes WHERE remota = ?", remota).map(ordenDe)[0] ?? null;
  }
  ordenesDe(compra: string): FilaOrden[] {
    return this.filas("SELECT * FROM qr_ordenes WHERE compra = ? ORDER BY creada, rowid", compra).map(ordenDe);
  }
  /** El último QR de esa compra, o el precio con que se va a pedir. */
  ultimaOrden(compra: string): FilaOrden | null {
    return this.ordenesDe(compra).at(-1) ?? null;
  }
  /** Los precios que no llegaron a pedirse no sirven más: queda uno por compra. */
  cotizada(o: Pick<FilaOrden, "cotizacion" | "compra" | "persona" | "previsto" | "cotizaVence">, ahora: number): void {
    this.sql.exec("DELETE FROM qr_ordenes WHERE compra = ? AND pedida IS NULL", o.compra);
    this.sql.exec("INSERT OR IGNORE INTO qr_ordenes (cotizacion, compra, persona, previsto, creada, cotiza_vence) VALUES (?, ?, ?, ?, ?, ?)", o.cotizacion, o.compra, o.persona, o.previsto, ahora, o.cotizaVence);
  }
  cambiarOrden(cotizacion: string, cambios: CambiosDeOrden): void {
    this.cambiar("qr_ordenes", "cotizacion", cotizacion, cambios);
  }
  /** Las que esa persona tiene abiertas en el proveedor: dos abiertas del mismo usuario se traban. */
  abiertas(persona: string): FilaOrden[] {
    return this.filas("SELECT * FROM qr_ordenes WHERE persona = ? AND remota IS NOT NULL AND cerrada IS NULL AND pagada IS NULL ORDER BY creada, rowid", persona).map(ordenDe);
  }
  quitarPrecio(cotizacion: string): void {
    this.sql.exec("DELETE FROM qr_ordenes WHERE cotizacion = ? AND remota IS NULL", cotizacion);
  }
  ordenesQueTocan(ahora: number, cuantas: number): FilaOrden[] {
    return this.filas("SELECT * FROM qr_ordenes WHERE proxima <= ? ORDER BY pagada IS NULL, proxima LIMIT ?", ahora, cuantas).map(ordenDe);
  }

  // ---------- lo que entra ----------

  /** Anota una entrada. Falso si ya estaba. */
  entro(e: Omit<FilaEntrada, "compra" | "quedo">): boolean {
    if (this.filas("SELECT 1 AS n FROM qr_entradas WHERE tx = ? AND lugar = ?", e.tx, e.lugar).length) return false;
    this.sql.exec("INSERT INTO qr_entradas (tx, lugar, cuenta, persona, de, monto, bloque, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", e.tx, e.lugar, e.cuenta, e.persona, e.de, e.monto, e.bloque, e.ms);
    return true;
  }
  sinDecidir(persona: string): FilaEntrada[] {
    return this.filas("SELECT * FROM qr_entradas WHERE persona = ? AND compra IS NULL AND quedo IS NULL ORDER BY bloque, lugar", persona).map(entradaDe);
  }
  personasSinDecidir(): string[] {
    return this.filas("SELECT DISTINCT persona FROM qr_entradas WHERE compra IS NULL AND quedo IS NULL").map((f) => String(f.persona));
  }
  decidirEntrada(e: Pick<FilaEntrada, "tx" | "lugar">, compra: string | null, quedo: FilaEntrada["quedo"]): void {
    this.sql.exec("UPDATE qr_entradas SET compra = ?, quedo = ? WHERE tx = ? AND lugar = ?", compra, quedo, e.tx, e.lugar);
  }
  entradasDe(persona: string): FilaEntrada[] {
    return this.filas("SELECT * FROM qr_entradas WHERE persona = ? ORDER BY bloque, lugar", persona).map(entradaDe);
  }

  /** La prueba de que el proveedor vio un pago: nuestra, aunque ellos se corten. La misma otra vez no se repite. */
  probar(remota: string, que: "aviso" | "lectura", texto: string, ahora: number): void {
    if (this.filas("SELECT 1 AS n FROM qr_pruebas WHERE remota = ? AND que = ? AND texto = ?", remota, que, texto).length) return;
    if (this.uno("SELECT COUNT(*) AS n FROM qr_pruebas WHERE remota = ?", remota) >= 20) return;
    this.sql.exec("INSERT INTO qr_pruebas (remota, que, texto, ms) VALUES (?, ?, ?, ?)", remota, que, texto, ahora);
  }
  primeraPrueba(compra: string): number | null {
    return numero(this.filas("SELECT MIN(p.ms) AS n FROM qr_pruebas p JOIN qr_ordenes o ON o.remota = p.remota WHERE o.compra = ? AND p.que = 'lectura'", compra)[0]?.n);
  }

  // ---------- los cobros ----------

  // Los turnos son por cuenta y por red: el mismo número en dos redes son dos transacciones.
  enviosDe(cuenta: string, turno: number, red: ClaveDeRed = "polygon"): FilaEnvio[] {
    return this.filas("SELECT * FROM qr_envios WHERE cuenta = ? AND red = ? AND turno = ? ORDER BY mandado, rowid", cuenta, red, turno).map(envioDe);
  }
  /** El turno que está en vuelo, con su primera transacción y todas las que la reemplazaron. */
  enVuelo(cuenta: string, red: ClaveDeRed = "polygon"): FilaEnvio[] {
    const t = this.filas("SELECT MIN(turno) AS n FROM qr_envios WHERE cuenta = ? AND red = ? AND estado = 'en-vuelo'", cuenta, red)[0]?.n;
    return t === null || t === undefined ? [] : this.enviosDe(cuenta, Number(t), red);
  }
  ultimoTurno(cuenta: string, red: ClaveDeRed = "polygon"): number | null {
    return numero(this.filas("SELECT MAX(turno) AS n FROM qr_envios WHERE cuenta = ? AND red = ? AND estado <> 'no-entro'", cuenta, red)[0]?.n);
  }
  guardarEnvio(e: Omit<FilaEnvio, "bloque" | "estado" | "repasar">): void {
    this.sql.exec(
      "INSERT INTO qr_envios (hash, cuenta, turno, cruda, lleva, gas, propina, tope, mandado, red, puso, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en-vuelo')",
      e.hash,
      e.cuenta,
      e.turno,
      e.cruda,
      JSON.stringify(e.lleva),
      String(e.gas),
      String(e.propina),
      String(e.tope),
      e.mandado,
      e.red,
      e.puso,
    );
  }
  cerrarTurno(cuenta: string, turno: number, entro: string | null, bloque: number | null, red: ClaveDeRed = "polygon"): void {
    this.sql.exec("UPDATE qr_envios SET estado = CASE WHEN hash IS ? THEN 'entro' ELSE 'no-entro' END, bloque = CASE WHEN hash IS ? THEN ? ELSE NULL END WHERE cuenta = ? AND red = ? AND turno = ?", entro, entro, bloque, cuenta, red, turno);
  }
  /** Cuándo volver a mirar uno que entró, o null si ya quedó firme. */
  repasar(hash: string, cuando: number | null): void {
    this.sql.exec("UPDATE qr_envios SET repasar = ? WHERE hash = ?", cuando, hash);
  }
  porRepasar(cuenta: string, red: ClaveDeRed, hasta: number): FilaEnvio[] {
    return this.filas("SELECT * FROM qr_envios WHERE cuenta = ? AND red = ? AND estado = 'entro' AND repasar <= ? ORDER BY turno LIMIT 20", cuenta, red, hasta).map(envioDe);
  }
  proximoRepaso(cuenta: string, red: ClaveDeRed): number | null {
    return numero(this.filas("SELECT MIN(repasar) AS n FROM qr_envios WHERE cuenta = ? AND red = ? AND estado = 'entro'", cuenta, red)[0]?.n);
  }
  /** Su bloque se deshizo: vuelve a estar en vuelo, con las que la habían reemplazado. */
  volverAlVuelo(e: Pick<FilaEnvio, "cuenta" | "red" | "turno" | "hash">): void {
    this.sql.exec("UPDATE qr_envios SET estado = 'en-vuelo', bloque = NULL, repasar = NULL WHERE hash = ?", e.hash);
  }

  // ---------- lo que ponemos nosotros ----------

  completado(orden: string): FilaCompletado | null {
    return this.filas("SELECT * FROM qr_completados WHERE orden = ?", orden).map((f) => ({ orden: String(f.orden), red: String(f.red) as ClaveDeRed, monto: Number(f.monto) }))[0] ?? null;
  }
  /** Uno por compra: anotar otro cambia el que había. */
  completar(c: FilaCompletado): void {
    this.sql.exec("INSERT INTO qr_completados (orden, red, monto) VALUES (?, ?, ?) ON CONFLICT(orden) DO UPDATE SET red = excluded.red, monto = excluded.monto", c.orden, c.red, c.monto);
  }
  noCompletar(orden: string): void {
    this.sql.exec("DELETE FROM qr_completados WHERE orden = ?", orden);
  }
  /** Lo que pusimos desde `ms`, en lo que se cobró. */
  perdonadoDesde(ms: number): number {
    return this.uno("SELECT COALESCE(SUM(perdonado), 0) AS n FROM qr_compras WHERE cobrado > ?", ms);
  }
  /** Lo cobrado en una red: lo que tiene que haber entrado a la caja. */
  cobradoEn(red: ClaveDeRed): number {
    return this.uno("SELECT COALESCE(SUM(monto), 0) AS n FROM qr_compras WHERE red = ? AND cobrado IS NOT NULL", red);
  }

  // ---------- lo que se firmó y ya no va ----------

  dejarFirma(f: Omit<FilaFirmaVieja, "usada">): void {
    this.sql.exec("INSERT OR IGNORE INTO qr_firmas_viejas (numero, red, orden, persona, cuenta, monto, hasta, desde) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", f.numero, f.red, f.orden, f.persona, f.cuenta, f.monto, f.hasta, f.desde);
  }
  /** Volvió a firmar para esa red: es la de ahora otra vez. O su dueña la canceló: nadie la puede usar. */
  retomarFirma(numero: string, red: ClaveDeRed): void {
    this.sql.exec("DELETE FROM qr_firmas_viejas WHERE numero = ? AND red = ? AND usada IS NULL", numero, red);
  }
  /** Hasta un día después de vencidas: alguien pudo usarla a último momento. */
  firmasViejas(ahora: number): FilaFirmaVieja[] {
    return this.filas("SELECT * FROM qr_firmas_viejas WHERE usada IS NULL AND hasta > ? ORDER BY hasta LIMIT 300", Math.floor((ahora - DIA) / 1_000)).map(firmaViejaDe);
  }
  /** Hasta ese bloque no se usó. */
  sinUsarHasta(f: Pick<FilaFirmaVieja, "numero" | "red">, bloque: number): void {
    this.sql.exec("UPDATE qr_firmas_viejas SET desde = ? WHERE numero = ? AND red = ?", bloque, f.numero, f.red);
  }
  usada(f: Pick<FilaFirmaVieja, "numero" | "red">, ahora: number): void {
    this.sql.exec("UPDATE qr_firmas_viejas SET usada = ? WHERE numero = ? AND red = ?", ahora, f.numero, f.red);
  }
  cobrosDeMas(soloSinAvisar = false): FilaFirmaVieja[] {
    return this.filas(`SELECT * FROM qr_firmas_viejas WHERE usada IS NOT NULL ${soloSinAvisar ? "AND avisada = 0" : ""} ORDER BY usada LIMIT 200`).map(firmaViejaDe);
  }
  avisadoElCobroDeMas(f: Pick<FilaFirmaVieja, "numero" | "red">): void {
    this.sql.exec("UPDATE qr_firmas_viejas SET avisada = 1 WHERE numero = ? AND red = ?", f.numero, f.red);
  }

  // ---------- lo que llegó y no se puede cobrar ----------

  /** Lo que hay de otra moneda o en otra red. Nueva, o con más que antes, es de la compra que espera ahora. */
  vioAjena(a: Pick<FilaAjena, "persona" | "red" | "que" | "monto">, orden: string | null, ahora: number): boolean {
    const antes = this.filas("SELECT monto FROM qr_ajenas WHERE persona = ? AND red = ? AND que = ?", a.persona, a.red, a.que)[0];
    if (antes && Number(antes.monto) >= a.monto) {
      if (Number(antes.monto) > a.monto) this.sql.exec("UPDATE qr_ajenas SET monto = ? WHERE persona = ? AND red = ? AND que = ?", a.monto, a.persona, a.red, a.que);
      return false;
    }
    this.sql.exec("INSERT INTO qr_ajenas (persona, red, que, monto, orden, ms) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(persona, red, que) DO UPDATE SET monto = excluded.monto, orden = excluded.orden, ms = excluded.ms, resuelta = NULL, avisada = 0", a.persona, a.red, a.que, a.monto, orden, ahora);
    return true;
  }
  ajenaDe(orden: string): FilaAjena | null {
    return this.filas("SELECT * FROM qr_ajenas WHERE orden = ? AND resuelta IS NULL AND monto > 0 ORDER BY ms DESC LIMIT 1", orden).map(ajenaDe)[0] ?? null;
  }
  ajenas(soloSinAvisar = false): FilaAjena[] {
    return this.filas(`SELECT * FROM qr_ajenas WHERE resuelta IS NULL AND monto > 0 ${soloSinAvisar ? "AND avisada = 0" : ""} ORDER BY ms LIMIT 200`).map(ajenaDe);
  }
  avisadaLaAjena(a: Pick<FilaAjena, "persona" | "red" | "que">): void {
    this.sql.exec("UPDATE qr_ajenas SET avisada = 1 WHERE persona = ? AND red = ? AND que = ?", a.persona, a.red, a.que);
  }
  /** Quien opera la resolvió con la persona. Devuelve si había alguna. */
  resolverAjena(orden: string, ahora: number): boolean {
    const hay = this.ajenaDe(orden) !== null;
    this.sql.exec("UPDATE qr_ajenas SET resuelta = ? WHERE orden = ? AND resuelta IS NULL", ahora, orden);
    return hay;
  }

  // ---------- lo que alguien se manda ----------

  salida(id: string): FilaSalida | null {
    return this.filas("SELECT * FROM qr_salidas WHERE id = ?", id).map(salidaDe)[0] ?? null;
  }
  salidasDe(persona: string): FilaSalida[] {
    return this.filas("SELECT * FROM qr_salidas WHERE persona = ? ORDER BY creada, rowid", persona).map(salidaDe);
  }
  anotarSalida(s: Pick<FilaSalida, "id" | "persona" | "destino" | "monto" | "numero" | "hasta" | "red" | "cual">, ahora: number): void {
    this.sql.exec("DELETE FROM qr_salidas WHERE persona = ? AND estado = 'preparada'", s.persona);
    this.sql.exec("INSERT INTO qr_numeros (numero, de) VALUES (?, ?)", s.numero, s.id);
    this.sql.exec("INSERT INTO qr_salidas (id, persona, destino, monto, numero, hasta, creada, red, cual, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparada')", s.id, s.persona, s.destino, s.monto, s.numero, s.hasta, ahora, s.red, s.cual);
  }
  cambiarSalida(id: string, cambios: CambiosDeSalida): void {
    this.cambiar("qr_salidas", "id", id, cambios);
  }
  salidasPorMandar(ahora: number, limite: number, red: ClaveDeRed = "polygon"): FilaSalida[] {
    return this.filas("SELECT * FROM qr_salidas WHERE red = ? AND estado = 'pendiente' AND COALESCE(proxima, 0) <= ? ORDER BY firmada, rowid LIMIT ?", red, ahora, limite).map(salidaDe);
  }
  /** Un pago autorizado, por su número, tal como está guardado. */
  pago(numero: string): { que: "compra" | "salida"; id: string } | null {
    const c = this.filas("SELECT orden AS id FROM qr_compras WHERE numero = ? AND firma IS NOT NULL", numero)[0];
    const s = c ? undefined : this.filas("SELECT id FROM qr_salidas WHERE numero = ? AND firma IS NOT NULL", numero)[0];
    return c ? { que: "compra", id: String(c.id) } : s ? { que: "salida", id: String(s.id) } : null;
  }
  /** Cuándo hay algo para cobrar o mandar, o null. */
  proximoCobro(red: ClaveDeRed = "polygon"): number | null {
    return numero(
      this.filas(
        "SELECT MIN(n) AS n FROM (SELECT COALESCE(proxima, 0) AS n FROM qr_compras WHERE red = ? AND llego IS NOT NULL AND firma IS NOT NULL AND cobrado IS NULL AND resuelto IS NULL AND estado IN ('visto','listo') UNION ALL SELECT COALESCE(proxima, 0) AS n FROM qr_salidas WHERE red = ? AND estado = 'pendiente')",
        red,
        red,
      )[0]?.n,
    );
  }

  /**
   * Lo que de su saldo ya tiene destino: pagos autorizados y salidas que todavía no terminaron. Cada cuenta en cada red lleva lo suyo. De lo que
   * completamos nosotros, a su saldo le toca lo demás.
   */
  comprometido(persona: string, donde: { cual: number; red: ClaveDeRed } = { cual: CUENTA_DEL_QR, red: "polygon" }): number {
    const forma: FormaDeCompra = donde.cual === CUENTA_DEL_DEPOSITO ? "dolares" : "qr-bo";
    return (
      this.uno(
        "SELECT COALESCE(SUM(c.monto - COALESCE((SELECT p.monto FROM qr_completados p WHERE p.orden = c.orden), 0)), 0) AS n FROM qr_compras c WHERE c.persona = ? AND c.forma = ? AND c.red = ? AND c.llego IS NOT NULL AND c.firma IS NOT NULL AND c.cobrado IS NULL AND c.resuelto IS NULL",
        persona,
        forma,
        donde.red,
      ) + this.uno("SELECT COALESCE(SUM(monto), 0) AS n FROM qr_salidas WHERE persona = ? AND cual = ? AND red = ? AND estado IN ('pendiente','cobrando')", persona, donde.cual, donde.red)
    );
  }
  /** Lo que esa persona mandó afuera de la cuenta de los depósitos desde `ms`, de lo más viejo a lo más nuevo. */
  mandadoDelDeposito(persona: string, ms: number): Array<{ monto: number; ms: number }> {
    return this.filas("SELECT monto, firmada FROM qr_salidas WHERE persona = ? AND cual = ? AND firmada > ? AND estado IN ('pendiente','cobrando','listo') ORDER BY firmada", persona, CUENTA_DEL_DEPOSITO, ms).map((f) => ({ monto: Number(f.monto), ms: Number(f.firmada) }));
  }

  // ---------- los topes ----------

  /**
   * Lo vendido en siete días: lo pagado cuenta entero, termine o no en un pack. Los QR sin pagar cuentan como mucho `topeSinPagar` entre
   * todos, así nadie cierra la venta pidiendo QR que no paga.
   */
  deLaSemana(ahora: number, topeSinPagar: number): number {
    const pagado = this.uno("SELECT COALESCE(SUM(previsto), 0) AS n FROM qr_ordenes WHERE pagada > ?", ahora - 7 * DIA);
    const sinPagar = this.uno("SELECT COALESCE(SUM(previsto), 0) AS n FROM qr_ordenes WHERE pedida IS NOT NULL AND pagada IS NULL AND cerrada IS NULL AND COALESCE(vence, pedida + 900000) > ?", ahora);
    return pagado + Math.min(sinPagar, topeSinPagar);
  }
  /** Lo que pagó una persona en siete días, del más viejo al más nuevo. */
  pagadoPor(persona: string, ahora: number): Array<{ monto: number; ms: number }> {
    return this.filas("SELECT previsto, pagada FROM qr_ordenes WHERE persona = ? AND pagada > ? ORDER BY pagada", persona, ahora - 7 * DIA).map((f) => ({ monto: Number(f.previsto), ms: Number(f.pagada) }));
  }

  // ---------- a quién mirar ----------

  /**
   * Las personas cuya cuenta hay que mirar: las que vieron un QR hace menos de `vida`, y las que tienen algo a medias hace menos de un mes. El
   * que ya recibió lo suyo también: puede haber pagado dos veces.
   */
  aMirar(ahora: number, vida: number): Array<{ persona: string; mostrado: number; visto: number | null }> {
    return this.filas(
      [
        "SELECT q.persona AS persona, MAX(q.m) AS mostrado, (SELECT MAX(c.visto) FROM qr_compras c WHERE c.persona = q.persona AND c.visto IS NOT NULL AND c.llego IS NULL AND c.cobrado IS NULL AND c.resuelto IS NULL AND c.con_saldo = 0) AS visto FROM (",
        "SELECT persona, MAX(mostrado) AS m FROM qr_ordenes WHERE mostrado > ? GROUP BY persona",
        "UNION ALL SELECT persona, MAX(creada) AS m FROM qr_compras WHERE forma = 'qr-bo' AND resuelto IS NULL AND cobrado IS NULL AND (adelantada IS NOT NULL OR estado IN ('toque','mirando')) AND creada > ? GROUP BY persona",
        ") q GROUP BY q.persona",
      ].join(" "),
      ahora - vida,
      ahora - 30 * DIA,
    ).map((f) => ({ persona: String(f.persona), mostrado: Number(f.mostrado), visto: numero(f.visto) }));
  }

  proxima(): number | null {
    return numero(this.filas("SELECT MIN(proxima) AS n FROM qr_ordenes WHERE proxima IS NOT NULL")[0]?.n);
  }

  // ---------- lo que se recuerda ----------

  marca(clave: string): { valor: string; ms: number } | null {
    const f = this.filas("SELECT valor, ms FROM qr_marcas WHERE clave = ?", clave)[0];
    return f ? { valor: String(f.valor), ms: Number(f.ms) } : null;
  }
  marcar(clave: string, valor: string, ahora: number): void {
    this.sql.exec("INSERT INTO qr_marcas (clave, valor, ms) VALUES (?, ?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, ms = excluded.ms", clave, valor, ahora);
  }
  desmarcar(clave: string): void {
    this.sql.exec("DELETE FROM qr_marcas WHERE clave = ?", clave);
  }

  // ---------- lo que ve quien opera ----------

  porResolver(limite = 200): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE estado = 'mirando' AND resuelto IS NULL ORDER BY creada, orden LIMIT ?", limite).map(compraDe);
  }
  sinAvisar(): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE estado = 'mirando' AND resuelto IS NULL AND avisado = 0 ORDER BY creada, orden LIMIT 200").map(compraDe);
  }
  /** Avisadas tal como estaban: la que cambió mientras salía el correo queda para el que sigue. */
  marcarAvisadas(filas: ReadonlyArray<Pick<FilaCompra, "orden" | "motivo">>): void {
    for (const f of filas) this.sql.exec("UPDATE qr_compras SET avisado = 1 WHERE orden = ? AND motivo IS ?", f.orden, f.motivo);
  }
  enCurso(): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE estado IN ('pidiendo','esperando','visto','toque','cobrando') AND resuelto IS NULL");
  }
  /** Pagos de las últimas 24 horas que terminaron sin pack: su plata salió, o no alcanzó. */
  sinPackDesde(ms: number): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE resuelto = 'mandada' AND hecho > ?", ms) + this.uno("SELECT COUNT(*) AS n FROM qr_entradas WHERE quedo = 'menos' AND ms > ?", ms);
  }
}
