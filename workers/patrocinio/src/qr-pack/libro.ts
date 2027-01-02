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
 *  - `listo`: entregada. Con `adelantada` y sin `cobrado`, se entregó antes de cobrarla. Si su plata llegó y lo firmado no sirve, también espera
 *    un toque (`esperaElToque`).
 *  - `vencida`: nadie la pagó a tiempo. Pedir otro QR sigue esta misma.
 *  - `mirando`: algo no cierra y lo ve una persona. `motivo` dice qué. No ocupa el lugar: se puede empezar otra del mismo producto. Si después se
 *    destraba y ya hay otra, sigue como `dejada`, al lado de la nueva.
 *  - `caida`: el proveedor no quiso, la venta se cerró antes de su turno, o esa persona cambió de cuenta. No se la mira más.
 *
 * `resuelto` la cierra para siempre: `dado` y `devuelto` los pone quien opera, y `mandada` quiere decir que esa plata salió de la cuenta sin
 * pagar la compra. `ref`, en una que espera su toque, es la salida que se está llevando esa plata. Los montos van en millonésimas de dólar.
 *
 * Las tablas nacen la primera vez que el objeto arranca con la venta prendida.
 */
import type { Sql } from "../cupos";

const EN_CURSO = "('preparada','pidiendo','esperando','visto','toque','cobrando','vencida')";
/** La plata está en su cuenta y falta su huella, también si lo comprado ya se entregó por adelantado. */
const ESPERA_EL_TOQUE = "resuelto IS NULL AND cobrado IS NULL AND (estado = 'toque' OR (estado = 'listo' AND adelantada IS NOT NULL AND llego IS NOT NULL AND firma IS NULL))";
/** Un correo guardado de una compra que quedó sin pagar, y cuándo fue lo último que pasó con ella. */
const CORREO_SIN_USO = "correo IS NOT NULL AND estado IN ('preparada','vencida','caida')";
const LO_ULTIMO = "MAX(creada, COALESCE(pedida, 0), COALESCE(correo_ms, 0), COALESCE((SELECT MAX(o.mostrado) FROM qr_ordenes o WHERE o.compra = qr_compras.orden), 0))";

const TABLAS = [
  [
    "CREATE TABLE IF NOT EXISTS qr_cuentas (persona TEXT PRIMARY KEY, cuenta TEXT NOT NULL UNIQUE, duenos TEXT NOT NULL, externo TEXT NOT NULL UNIQUE, creada INTEGER NOT NULL, enlazada INTEGER,",
    "constancia TEXT, constancia_ms INTEGER, abierta INTEGER NOT NULL DEFAULT 0, saldo INTEGER NOT NULL DEFAULT 0, saldo_bloque INTEGER NOT NULL DEFAULT 0, saldo_ms INTEGER NOT NULL DEFAULT 0, leido INTEGER, proxima INTEGER)",
  ].join(" "),
  // Las cuentas que alguien tuvo antes de cambiar de aparato, con lo que les haya quedado. Una fila por cada vez: con las mismas huellas vuelve la
  // misma cuenta, y se puede dejar otra vez.
  [
    "CREATE TABLE IF NOT EXISTS qr_cuentas_viejas (id INTEGER PRIMARY KEY, persona TEXT NOT NULL, cuenta TEXT NOT NULL, duenos TEXT NOT NULL, externo TEXT NOT NULL, creada INTEGER NOT NULL, enlazada INTEGER,",
    "constancia TEXT, constancia_ms INTEGER, abierta INTEGER NOT NULL, saldo INTEGER NOT NULL, saldo_bloque INTEGER NOT NULL, saldo_ms INTEGER NOT NULL, leido INTEGER, jubilada INTEGER NOT NULL, ref TEXT)",
  ].join(" "),
  "CREATE INDEX IF NOT EXISTS qr_cuentas_viejas_persona ON qr_cuentas_viejas (persona, jubilada)",
  [
    "CREATE TABLE IF NOT EXISTS qr_compras (orden TEXT PRIMARY KEY, persona TEXT NOT NULL, familia TEXT NOT NULL, producto TEXT NOT NULL, centavos INTEGER NOT NULL, minimo INTEGER NOT NULL, dolares INTEGER NOT NULL,",
    "trae TEXT NOT NULL, creada INTEGER NOT NULL, numero TEXT NOT NULL UNIQUE, ofrecido INTEGER NOT NULL DEFAULT 0, hasta INTEGER NOT NULL DEFAULT 0, vale INTEGER NOT NULL DEFAULT 0, monto INTEGER NOT NULL DEFAULT 0, lugar INTEGER,",
    "firma TEXT, firma_hasta INTEGER, firmada INTEGER, estado TEXT NOT NULL, motivo TEXT, pedida INTEGER, visto INTEGER, llego INTEGER, desde_bloque INTEGER, cobro TEXT, cobrado INTEGER, adelantada INTEGER, a_mano INTEGER NOT NULL DEFAULT 0,",
    "con_saldo INTEGER NOT NULL DEFAULT 0, otra_vez INTEGER NOT NULL DEFAULT 0, dejada INTEGER NOT NULL DEFAULT 0, correo TEXT, correo_ms INTEGER, toque_ms INTEGER, toque_avisado INTEGER, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER,",
    "avisado INTEGER NOT NULL DEFAULT 0, resuelto TEXT, ref TEXT, hecho INTEGER)",
  ].join(" "),
  // Una sola compra en curso por persona y producto. Una entregada por adelantado, o una que mira una persona, no ocupa el lugar.
  `CREATE UNIQUE INDEX IF NOT EXISTS qr_compras_una ON qr_compras (persona, producto) WHERE estado IN ${EN_CURSO} AND resuelto IS NULL AND dejada = 0`,
  "CREATE INDEX IF NOT EXISTS qr_compras_persona ON qr_compras (persona, creada)",
  "CREATE INDEX IF NOT EXISTS qr_compras_estado ON qr_compras (estado, creada)",
  "CREATE TABLE IF NOT EXISTS qr_entradas (tx TEXT NOT NULL, lugar INTEGER NOT NULL, cuenta TEXT NOT NULL, persona TEXT NOT NULL, de TEXT NOT NULL, monto INTEGER NOT NULL, bloque INTEGER NOT NULL, ms INTEGER NOT NULL, compra TEXT, quedo TEXT, PRIMARY KEY (tx, lugar))",
  "CREATE INDEX IF NOT EXISTS qr_entradas_persona ON qr_entradas (persona, ms)",
  "CREATE TABLE IF NOT EXISTS qr_pruebas (id INTEGER PRIMARY KEY, remota TEXT NOT NULL, que TEXT NOT NULL, texto TEXT NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS qr_pruebas_remota ON qr_pruebas (remota)",
  [
    "CREATE TABLE IF NOT EXISTS qr_ordenes (cotizacion TEXT PRIMARY KEY, compra TEXT NOT NULL, persona TEXT NOT NULL, previsto INTEGER NOT NULL, creada INTEGER NOT NULL, cotiza_vence INTEGER NOT NULL, pedida INTEGER, remota TEXT, version INTEGER NOT NULL DEFAULT 0,",
    "qr TEXT, mostrado INTEGER, vence INTEGER, mirada INTEGER, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER, pagada INTEGER, mando INTEGER, hecha INTEGER, cerrada INTEGER, devuelta INTEGER)",
  ].join(" "),
  "CREATE UNIQUE INDEX IF NOT EXISTS qr_ordenes_remota ON qr_ordenes (remota) WHERE remota IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_compra ON qr_ordenes (compra, creada)",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_persona ON qr_ordenes (persona, mostrado)",
  "CREATE INDEX IF NOT EXISTS qr_ordenes_proxima ON qr_ordenes (proxima) WHERE proxima IS NOT NULL",
  // `cuenta`: la que cobra. Con otra llave los turnos empiezan de nuevo, y los de antes quedan como estaban.
  "CREATE TABLE IF NOT EXISTS qr_envios (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, turno INTEGER NOT NULL, cruda TEXT NOT NULL, lleva TEXT NOT NULL, gas TEXT NOT NULL, propina TEXT NOT NULL, tope TEXT NOT NULL, mandado INTEGER NOT NULL, bloque INTEGER, estado TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS qr_envios_turno ON qr_envios (cuenta, turno)",
  "CREATE TABLE IF NOT EXISTS qr_salidas (id TEXT PRIMARY KEY, persona TEXT NOT NULL, destino TEXT NOT NULL, monto INTEGER NOT NULL, numero TEXT NOT NULL UNIQUE, hasta INTEGER NOT NULL, creada INTEGER NOT NULL, lugar INTEGER, firma TEXT, firmada INTEGER, estado TEXT NOT NULL, hash TEXT, fallas INTEGER NOT NULL DEFAULT 0, proxima INTEGER, hecho INTEGER)",
  "CREATE INDEX IF NOT EXISTS qr_salidas_persona ON qr_salidas (persona, creada)",
  // El número de cada pago, de una compra o de una salida: no se repite nunca entre todas.
  "CREATE TABLE IF NOT EXISTS qr_numeros (numero TEXT PRIMARY KEY, de TEXT NOT NULL)",
  // Lo que hay que recordar de la venta entera: qué correos salieron y si un turno lo usó otro.
  "CREATE TABLE IF NOT EXISTS qr_marcas (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, ms INTEGER NOT NULL)",
];
const NOMBRES = ["qr_cuentas", "qr_cuentas_viejas", "qr_compras", "qr_entradas", "qr_pruebas", "qr_ordenes", "qr_envios", "qr_salidas", "qr_numeros", "qr_marcas"] as const;

export type EstadoDeCompra = "preparada" | "pidiendo" | "esperando" | "visto" | "toque" | "cobrando" | "listo" | "vencida" | "mirando" | "caida";
/** Por qué hay que mirar una compra a mano. */
export type MotivoDeMirar = "no-coincide" | "cuenta-distinta" | "retenida" | "demorada" | "cobro-raro" | "turno-ajeno";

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
  /** Cuándo se la enlazó en el proveedor. Con `0` se pidió y no se supo: ya no cambia, y se vuelve a pedir. */
  enlazada: number | null;
  constancia: number | null;
  abierta: boolean;
  saldo: number;
  /** En qué bloque era ese. */
  saldoBloque: number;
  saldoMs: number;
  /** Hasta qué bloque se leyeron sus entradas. */
  leido: number | null;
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
  /** Cuántos dólares dice el proveedor que mandó, en millonésimas. */
  mando: number | null;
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
}

/** Le falta su huella con la plata adentro. Lo mismo que `ESPERA_EL_TOQUE`. */
export const esperaElToque = (c: FilaCompra): boolean =>
  c.resuelto === null && c.cobrado === null && (c.estado === "toque" || (c.estado === "listo" && c.adelantada !== null && c.llego !== null && c.firma === null));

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
  saldoBloque: Number(f.saldo_bloque),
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
  mando: numero(f.mando),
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
});

/** Si alguna vez se vendió así. Nunca lanza. */
export function hayTablaDePacks(sql: Sql): boolean {
  try {
    return sql.exec("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'qr_compras'").toArray().length > 0;
  } catch {
    return false;
  }
}

/** Las tablas para el exporte, sin la imagen del QR ni el correo de nadie. Nunca lanza: el exporte es el respaldo de todo lo demás. */
export function exportarPacksConQr(sql: Sql): Record<string, Array<Record<string, unknown>>> {
  if (!hayTablaDePacks(sql)) return {};
  try {
    return Object.fromEntries(NOMBRES.map((t) => [t, sql.exec(`SELECT * FROM ${t} ORDER BY rowid`).toArray().map(({ qr: _imagen, correo: _correo, ...resto }) => resto)]));
  } catch {
    return {};
  }
}

/** Los cambios de una compra, con el nombre de sus columnas. Solo el código elige los nombres. */
type Cambios = Partial<Record<"estado" | "motivo" | "ofrecido" | "hasta" | "vale" | "monto" | "lugar" | "firma" | "firma_hasta" | "firmada" | "pedida" | "visto" | "llego" | "desde_bloque" | "cobro" | "cobrado" | "adelantada" | "a_mano" | "con_saldo" | "otra_vez" | "dejada" | "correo" | "correo_ms" | "toque_ms" | "toque_avisado" | "fallas" | "proxima" | "avisado" | "resuelto" | "ref" | "hecho", string | number | null>>;
type CambiosDeOrden = Partial<Record<"pedida" | "remota" | "version" | "qr" | "mostrado" | "vence" | "mirada" | "fallas" | "proxima" | "pagada" | "mando" | "hecha" | "cerrada" | "devuelta", string | number | null>>;
type CambiosDeCuenta = Partial<Record<"enlazada" | "constancia" | "constancia_ms" | "abierta" | "saldo" | "saldo_bloque" | "saldo_ms" | "leido", string | number | null>>;
type CambiosDeSalida = Partial<Record<"lugar" | "firma" | "firmada" | "estado" | "hash" | "fallas" | "proxima" | "hecho", string | number | null>>;

const DIA = 86_400_000;
/** Lo que se guarda de una cuenta que se deja, y lo que vuelve si esa persona vuelve a las mismas huellas. */
const DE_LA_CUENTA = "persona, cuenta, duenos, externo, enlazada, constancia, constancia_ms, abierta, saldo, saldo_bloque, saldo_ms, leido";

export class LibroDePacks {
  constructor(private readonly sql: Sql) {}

  crearTablas(): void {
    for (const q of TABLAS) this.sql.exec(q);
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
  /** Una que ya tuvo vuelve como estaba, con su usuario en el proveedor: ese usuario tiene enlazada esa cuenta y no acepta otra. */
  nacerCuenta(c: Pick<FilaCuenta, "persona" | "cuenta" | "duenos" | "externo">, ahora: number): void {
    const antes = this.filas("SELECT id FROM qr_cuentas_viejas WHERE persona = ? AND cuenta = ? ORDER BY id DESC LIMIT 1", c.persona, c.cuenta)[0]?.id;
    if (antes !== undefined) return void this.sql.exec(`INSERT INTO qr_cuentas (${DE_LA_CUENTA}, creada) SELECT ${DE_LA_CUENTA}, ? FROM qr_cuentas_viejas WHERE id = ?`, ahora, antes);
    this.sql.exec("INSERT INTO qr_cuentas (persona, cuenta, duenos, externo, creada) VALUES (?, ?, ?, ?, ?)", c.persona, c.cuenta, JSON.stringify(c.duenos), c.externo, ahora);
  }
  /** Cuántas cuentas de antes de esa persona se enlazaron en el proveedor: cada una gastó su usuario. */
  cuentasDeAntes(persona: string): number {
    return this.uno("SELECT COUNT(DISTINCT externo) AS n FROM qr_cuentas_viejas WHERE persona = ? AND enlazada IS NOT NULL", persona);
  }
  /** La cuenta que tenía esa persona en ese momento: un QR de antes se sigue preguntando con el usuario con que se pidió. */
  cuentaEn(persona: string, ms: number): FilaCuenta | null {
    return this.filas("SELECT * FROM qr_cuentas_viejas WHERE persona = ? AND jubilada > ? ORDER BY jubilada, id LIMIT 1", persona, ms).map(cuentaDeFila)[0] ?? this.cuenta(persona);
  }
  /** Nadie la usó todavía: desde que es la suya, ninguna huella, ningún QR y nada que haya entrado. */
  cuentaSinUsar(persona: string): boolean {
    const c = this.cuenta(persona);
    return (
      c !== null &&
      c.saldo === 0 &&
      c.constancia === null &&
      this.uno(
        "SELECT (SELECT COUNT(*) FROM qr_compras WHERE persona = ? AND creada >= ? AND firma IS NOT NULL) + (SELECT COUNT(*) FROM qr_ordenes WHERE persona = ? AND creada >= ? AND pedida IS NOT NULL) + (SELECT COUNT(*) FROM qr_entradas WHERE cuenta = ?) AS n",
        persona,
        c.creada,
        persona,
        c.creada,
        c.cuenta,
      ) === 0
    );
  }
  /**
   * Por qué esa persona no puede cambiar de cuenta ahora, o null. `en-curso`: hay plata en camino, o que todavía no se sabe de qué es. `desde`: un
   * QR sin pagar, que se mira hasta ahí por si se paga tarde. `sinElToque`: las que solo esperan su huella no cuentan, porque con el aparato perdido
   * no terminan nunca.
   */
  frenaElCambio(persona: string, ahora: number, miradaMs: number, sinElToque = false): { motivo: "en-curso" | "qr-reciente"; desde?: number } | null {
    const aMedias =
      this.uno(
        `SELECT COUNT(*) AS n FROM qr_compras WHERE persona = ? AND resuelto IS NULL AND (estado IN ('pidiendo','esperando','visto','toque','cobrando','mirando') OR (adelantada IS NOT NULL AND cobrado IS NULL))${sinElToque ? ` AND NOT (${ESPERA_EL_TOQUE} AND ref IS NULL)` : ""}`,
        persona,
      ) +
      this.uno("SELECT COUNT(*) AS n FROM qr_salidas WHERE persona = ? AND estado IN ('pendiente','cobrando')", persona) +
      this.sinDecidir(persona).length;
    if (aMedias > 0) return { motivo: "en-curso" };
    const ultimo = numero(this.filas("SELECT MAX(mostrado) AS n FROM qr_ordenes WHERE persona = ? AND mostrado > ? AND pagada IS NULL AND devuelta IS NULL", persona, ahora - miradaMs)[0]?.n);
    return ultimo === null ? null : { motivo: "qr-reciente", desde: ultimo + miradaMs };
  }
  /** Guarda la cuenta de esa persona aparte, con lo que tenga. La próxima compra hace otra, y lo que había quedado sin pagar no se sigue. */
  jubilarCuenta(persona: string, ref: string | null, ahora: number): void {
    this.sql.exec(
      `INSERT INTO qr_cuentas_viejas (${DE_LA_CUENTA}, creada, jubilada, ref) SELECT ${DE_LA_CUENTA}, creada, ?, ? FROM qr_cuentas WHERE persona = ?`,
      ahora,
      ref,
      persona,
    );
    this.sql.exec("DELETE FROM qr_cuentas WHERE persona = ?", persona);
    this.sql.exec("DELETE FROM qr_salidas WHERE persona = ? AND estado = 'preparada'", persona);
    this.sql.exec("DELETE FROM qr_ordenes WHERE persona = ? AND pedida IS NULL", persona);
    this.sql.exec("UPDATE qr_ordenes SET proxima = NULL WHERE persona = ?", persona);
    this.sql.exec("UPDATE qr_compras SET estado = 'caida', motivo = NULL, correo = NULL, proxima = NULL WHERE persona = ? AND resuelto IS NULL AND estado IN ('preparada','vencida')", persona);
  }
  /**
   * Las que solo esperaban la huella de un aparato que esa persona ya no tiene, al cambiarle la cuenta: nadie puede confirmarlas. Las ve una
   * persona, que las da o las devuelve. Lo que ya se había entregado por adelantado queda entregado. Devuelve las que hay que mirar.
   */
  sinSuAparato(persona: string, ref: string, ahora: number): string[] {
    const donde = `persona = ? AND ${ESPERA_EL_TOQUE} AND ref IS NULL`;
    this.sql.exec(`UPDATE qr_compras SET resuelto = 'dado', ref = ?, hecho = ?, correo = NULL, proxima = NULL WHERE ${donde} AND estado = 'listo'`, ref, ahora, persona);
    const quedan = this.filas(`SELECT orden FROM qr_compras WHERE ${donde} ORDER BY toque_ms, orden`, persona).map((f) => String(f.orden));
    this.sql.exec(`UPDATE qr_compras SET estado = 'mirando', motivo = 'cuenta-distinta', avisado = 0, correo = NULL, proxima = NULL WHERE ${donde}`, persona);
    return quedan;
  }
  cambiarCuenta(persona: string, cambios: CambiosDeCuenta): void {
    this.cambiar("qr_cuentas", "persona", persona, cambios);
  }
  /**
   * Salió esta plata de su cuenta en ese bloque: el saldo guardado deja de contarla en el acto, sin esperar a la próxima mirada. Uno leído en ese
   * bloque o después ya la había descontado.
   */
  descontar(persona: string, cuenta: string, monto: number, bloque: number): void {
    this.sql.exec("UPDATE qr_cuentas SET saldo = MAX(0, saldo - ?), saldo_bloque = ? WHERE persona = ? AND cuenta = ? AND saldo_bloque < ?", monto, bloque, persona, cuenta, bloque);
  }

  // ---------- las compras ----------

  compra(orden: string): FilaCompra | null {
    return this.filas("SELECT * FROM qr_compras WHERE orden = ?", orden).map(compraDe)[0] ?? null;
  }
  anotar(c: Pick<FilaCompra, "orden" | "persona" | "familia" | "producto" | "centavos" | "minimo" | "dolares" | "trae" | "numero">, ahora: number): void {
    this.sql.exec("INSERT INTO qr_numeros (numero, de) VALUES (?, ?)", c.numero, c.orden);
    this.sql.exec(
      "INSERT INTO qr_compras (orden, persona, familia, producto, centavos, minimo, dolares, trae, creada, numero, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparada')",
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
    );
  }
  cambiarCompra(orden: string, cambios: Cambios): void {
    // Una que estaba afuera de las que están en curso (la miraba una persona, o se había caído) puede volver cuando ya hay otra igual: van las dos.
    const vuelve = cambios.estado !== undefined && EN_CURSO.includes(`'${cambios.estado}'`) && this.hayOtraIgual(orden);
    this.cambiar("qr_compras", "orden", orden, vuelve ? { ...cambios, dejada: 1 } : cambios);
  }
  /** Esa persona tiene otra compra en curso del mismo producto. */
  private hayOtraIgual(orden: string): boolean {
    return (
      this.uno(
        `SELECT COUNT(*) AS n FROM qr_compras c JOIN qr_compras o ON o.persona = c.persona AND o.producto = c.producto AND o.orden <> c.orden WHERE c.orden = ? AND o.estado IN ${EN_CURSO} AND o.resuelto IS NULL AND o.dejada = 0`,
        orden,
      ) > 0
    );
  }

  /** El número de esa compra ya se usó en la red: para cobrarla hace falta otro. */
  otroNumero(orden: string, numero: string): void {
    this.sql.exec("INSERT INTO qr_numeros (numero, de) VALUES (?, ?)", numero, orden);
    this.sql.exec("UPDATE qr_compras SET numero = ? WHERE orden = ?", numero, orden);
  }

  /** La compra en curso de esa persona para ese producto: la única que puede haber. */
  enCursoDe(persona: string, producto: string): FilaCompra | null {
    return this.filas(`SELECT * FROM qr_compras WHERE persona = ? AND producto = ? AND estado IN ${EN_CURSO} AND resuelto IS NULL AND dejada = 0`, persona, producto).map(compraDe)[0] ?? null;
  }
  /** La compra que espera la huella de esa persona con la plata adentro. Una cuya plata se está yendo no la espera. */
  enToque(persona: string): FilaCompra | null {
    return this.filas(`SELECT * FROM qr_compras WHERE persona = ? AND ${ESPERA_EL_TOQUE} AND ref IS NULL ORDER BY toque_ms, orden LIMIT 1`, persona).map(compraDe)[0] ?? null;
  }
  /** Las de todos que esperan su toque, de la más vieja a la más nueva. */
  esperanSuToque(): FilaCompra[] {
    return this.filas(`SELECT * FROM qr_compras WHERE ${ESPERA_EL_TOQUE} AND ref IS NULL ORDER BY toque_ms, orden LIMIT 200`).map(compraDe);
  }
  /** La plata de una compra de esa persona que esperaba su toque se está yendo a otra cuenta. */
  seEstaYendo(persona: string): boolean {
    return this.uno(`SELECT COUNT(*) AS n FROM qr_compras WHERE persona = ? AND ${ESPERA_EL_TOQUE} AND ref IS NOT NULL`, persona) > 0;
  }
  /** Borra el correo de las que nadie pagó y ya no se miran: las de antes de `ms`. */
  olvidarCorreos(ms: number): void {
    this.sql.exec(`UPDATE qr_compras SET correo = NULL WHERE ${CORREO_SIN_USO} AND ${LO_ULTIMO} <= ?`, ms);
  }
  /** De cuándo es la más vieja de esas que todavía lo tiene, o null. */
  correoMasViejo(): number | null {
    return numero(this.filas(`SELECT MIN(${LO_ULTIMO}) AS n FROM qr_compras WHERE ${CORREO_SIN_USO}`)[0]?.n);
  }
  /** La última que vio, para quien pregunta sin decir cuál. La que nunca pidió su QR no cuenta. */
  ultimaDe(persona: string): FilaCompra | null {
    return (
      this.enToque(persona) ??
      this.filas("SELECT * FROM qr_compras WHERE persona = ? AND estado NOT IN ('caida','preparada') AND resuelto IS NOT 'mandada' ORDER BY COALESCE(pedida, creada) DESC, rowid DESC LIMIT 1", persona).map(compraDe)[0] ??
      null
    );
  }
  comprasDe(persona: string): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE persona = ? ORDER BY creada, rowid", persona).map(compraDe);
  }
  /** Las que todavía no se cobraron y pueden ser de un pago que entró: tuvieron un QR de la cuenta de ahora, y no hay ya una entrada suya. */
  sinCobrar(persona: string): FilaCompra[] {
    return this.filas(
      "SELECT * FROM qr_compras c WHERE persona = ? AND cobrado IS NULL AND llego IS NULL AND resuelto IS NULL AND estado NOT IN ('caida') AND EXISTS (SELECT 1 FROM qr_ordenes o WHERE o.compra = c.orden AND o.remota IS NOT NULL) AND creada >= COALESCE((SELECT MAX(v.jubilada) FROM qr_cuentas_viejas v WHERE v.persona = c.persona), 0) ORDER BY creada, rowid",
      persona,
    ).map(compraDe);
  }
  enEstado(estado: EstadoDeCompra, limite = 200): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE estado = ? AND resuelto IS NULL ORDER BY COALESCE(pedida, creada), rowid LIMIT ?", estado, limite).map(compraDe);
  }
  /** Lo que falta cobrar: la plata llegó y la persona lo autorizó. También lo que se entregó por adelantado. */
  porCobrar(ahora: number, limite: number): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE llego IS NOT NULL AND firma IS NOT NULL AND cobrado IS NULL AND resuelto IS NULL AND estado IN ('visto','listo') AND COALESCE(proxima, 0) <= ? ORDER BY visto, rowid LIMIT ?", ahora, limite).map(compraDe);
  }
  /** Las que el proveedor vio pagadas y todavía no tienen su entrada en la red. */
  vistasSinLlegar(): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE visto IS NOT NULL AND llego IS NULL AND resuelto IS NULL AND cobrado IS NULL AND con_saldo = 0 AND estado IN ('visto','mirando') ORDER BY visto, rowid").map(compraDe);
  }
  /** Lo entregado antes de cobrarlo y que sigue sin cobrarse, también si esa plata llegó y salió por otro lado. */
  adelantadas(): FilaCompra[] {
    return this.filas("SELECT * FROM qr_compras WHERE adelantada IS NOT NULL AND cobrado IS NULL AND (resuelto IS NULL OR resuelto = 'mandada') ORDER BY adelantada, rowid").map(compraDe);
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
  terminadas(persona: string): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE persona = ? AND cobrado IS NOT NULL", persona);
  }
  /** Cuándo fue la última vez que esa persona mandó afuera lo de una compra, o null. */
  mando(persona: string): number | null {
    return numero(this.filas("SELECT MAX(hecho) AS n FROM qr_compras WHERE persona = ? AND resuelto = 'mandada'", persona)[0]?.n);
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

  enviosDe(cuenta: string, turno: number): FilaEnvio[] {
    return this.filas("SELECT * FROM qr_envios WHERE cuenta = ? AND turno = ? ORDER BY mandado, rowid", cuenta, turno).map(envioDe);
  }
  /** El turno que está en vuelo, con su primera transacción y todas las que la reemplazaron. */
  enVuelo(cuenta: string): FilaEnvio[] {
    const t = this.filas("SELECT MIN(turno) AS n FROM qr_envios WHERE cuenta = ? AND estado = 'en-vuelo'", cuenta)[0]?.n;
    return t === null || t === undefined ? [] : this.enviosDe(cuenta, Number(t));
  }
  ultimoTurno(cuenta: string): number | null {
    return numero(this.filas("SELECT MAX(turno) AS n FROM qr_envios WHERE cuenta = ? AND estado <> 'no-entro'", cuenta)[0]?.n);
  }
  guardarEnvio(e: Omit<FilaEnvio, "bloque" | "estado">): void {
    this.sql.exec(
      "INSERT INTO qr_envios (hash, cuenta, turno, cruda, lleva, gas, propina, tope, mandado, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'en-vuelo')",
      e.hash,
      e.cuenta,
      e.turno,
      e.cruda,
      JSON.stringify(e.lleva),
      String(e.gas),
      String(e.propina),
      String(e.tope),
      e.mandado,
    );
  }
  cerrarTurno(cuenta: string, turno: number, entro: string | null, bloque: number | null): void {
    this.sql.exec("UPDATE qr_envios SET estado = CASE WHEN hash IS ? THEN 'entro' ELSE 'no-entro' END, bloque = CASE WHEN hash IS ? THEN ? ELSE NULL END WHERE cuenta = ? AND turno = ?", entro, entro, bloque, cuenta, turno);
  }

  // ---------- lo que alguien se manda ----------

  salida(id: string): FilaSalida | null {
    return this.filas("SELECT * FROM qr_salidas WHERE id = ?", id).map(salidaDe)[0] ?? null;
  }
  salidasDe(persona: string): FilaSalida[] {
    return this.filas("SELECT * FROM qr_salidas WHERE persona = ? ORDER BY creada, rowid", persona).map(salidaDe);
  }
  anotarSalida(s: Pick<FilaSalida, "id" | "persona" | "destino" | "monto" | "numero" | "hasta">, ahora: number): void {
    this.sql.exec("DELETE FROM qr_salidas WHERE persona = ? AND estado = 'preparada'", s.persona);
    this.sql.exec("INSERT INTO qr_numeros (numero, de) VALUES (?, ?)", s.numero, s.id);
    this.sql.exec("INSERT INTO qr_salidas (id, persona, destino, monto, numero, hasta, creada, estado) VALUES (?, ?, ?, ?, ?, ?, ?, 'preparada')", s.id, s.persona, s.destino, s.monto, s.numero, s.hasta, ahora);
  }
  cambiarSalida(id: string, cambios: CambiosDeSalida): void {
    this.cambiar("qr_salidas", "id", id, cambios);
  }
  /** Esa salida se lleva también la plata de las compras de esa persona que esperaban su toque. */
  llevarse(s: Pick<FilaSalida, "id" | "persona">): void {
    this.sql.exec("UPDATE qr_compras SET ref = ? WHERE persona = ? AND estado = 'toque' AND resuelto IS NULL AND ref IS NULL", s.id, s.persona);
  }
  /** Salió: esas compras terminan sin entregar nada. */
  salio(id: string, hash: string, ahora: number): void {
    this.cambiarSalida(id, { estado: "listo", hash, hecho: ahora });
    this.sql.exec("UPDATE qr_compras SET estado = 'vencida', resuelto = 'mandada', hecho = ?, correo = NULL, proxima = NULL WHERE ref = ? AND estado = 'toque' AND resuelto IS NULL", ahora, id);
  }
  /** No salió: la plata sigue ahí, y esas compras siguen donde estaban. */
  noSalio(id: string, ahora: number): void {
    this.cambiarSalida(id, { estado: "caida", hecho: ahora });
    this.sql.exec("UPDATE qr_compras SET ref = NULL WHERE ref = ? AND estado = 'toque' AND resuelto IS NULL", id);
  }
  /** Las que no salieron desde `desde`, y las que siguen en camino desde antes de `antes`. */
  salidasMal(desde: number, antes: number): { caidas: number; lentas: number } {
    return {
      caidas: this.uno("SELECT COUNT(*) AS n FROM qr_salidas WHERE estado = 'caida' AND hecho > ?", desde),
      lentas: this.uno("SELECT COUNT(*) AS n FROM qr_salidas WHERE estado IN ('pendiente','cobrando') AND firmada < ?", antes),
    };
  }
  salidasPorMandar(ahora: number, limite: number): FilaSalida[] {
    return this.filas("SELECT * FROM qr_salidas WHERE estado = 'pendiente' AND COALESCE(proxima, 0) <= ? ORDER BY firmada, rowid LIMIT ?", ahora, limite).map(salidaDe);
  }
  /** Un pago autorizado, por su número, tal como está guardado. */
  pago(numero: string): { que: "compra" | "salida"; id: string } | null {
    const c = this.filas("SELECT orden AS id FROM qr_compras WHERE numero = ? AND firma IS NOT NULL", numero)[0];
    const s = c ? undefined : this.filas("SELECT id FROM qr_salidas WHERE numero = ? AND firma IS NOT NULL", numero)[0];
    return c ? { que: "compra", id: String(c.id) } : s ? { que: "salida", id: String(s.id) } : null;
  }
  /** Cuándo hay algo para cobrar o mandar, o null. */
  proximoCobro(): number | null {
    return numero(
      this.filas(
        "SELECT MIN(n) AS n FROM (SELECT COALESCE(proxima, 0) AS n FROM qr_compras WHERE llego IS NOT NULL AND firma IS NOT NULL AND cobrado IS NULL AND resuelto IS NULL AND estado IN ('visto','listo') UNION ALL SELECT COALESCE(proxima, 0) AS n FROM qr_salidas WHERE estado = 'pendiente')",
      )[0]?.n,
    );
  }

  /**
   * Lo que de su saldo ya tiene destino: pagos autorizados, lo que llegó de algo que ya se entregó, salidas que todavía no terminaron y lo que
   * entró y no se sabe de qué es.
   */
  comprometido(persona: string): number {
    return (
      this.uno(
        "SELECT COALESCE(SUM(CASE WHEN firma IS NULL THEN ofrecido ELSE monto END), 0) AS n FROM qr_compras WHERE persona = ? AND llego IS NOT NULL AND (firma IS NOT NULL OR adelantada IS NOT NULL) AND cobrado IS NULL AND resuelto IS NULL",
        persona,
      ) +
      this.sinDecidir(persona).reduce((n, e) => n + e.monto, 0) +
      this.uno("SELECT COALESCE(SUM(monto), 0) AS n FROM qr_salidas WHERE persona = ? AND estado IN ('pendiente','cobrando')", persona)
    );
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
  /** Lo que puede terminar vendido en siete días: lo pagado y todos los QR que todavía se pueden pagar, sin contar el de `menos`. */
  puedeSerDeLaSemana(ahora: number, menos: string | null = null): number {
    return this.uno(
      "SELECT COALESCE(SUM(previsto), 0) AS n FROM qr_ordenes WHERE cotizacion IS NOT ? AND (pagada > ? OR (pedida IS NOT NULL AND pagada IS NULL AND cerrada IS NULL AND devuelta IS NULL AND COALESCE(vence, pedida + 900000) + 60000 > ?))",
      menos,
      ahora - 7 * DIA,
      ahora,
    );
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
        "UNION ALL SELECT persona, MAX(creada) AS m FROM qr_compras WHERE resuelto IS NULL AND cobrado IS NULL AND (adelantada IS NOT NULL OR estado IN ('toque','mirando')) AND creada > ? GROUP BY persona",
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
  /** Pagos que el proveedor devolvió desde `ms`. */
  devueltasDesde(ms: number): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_ordenes WHERE devuelta > ?", ms);
  }
  /** Pagos de las últimas 24 horas que terminaron sin pack: su plata salió, o no alcanzó. Lo que se había entregado por adelantado sí tiene su pack. */
  sinPackDesde(ms: number): number {
    return this.uno("SELECT COUNT(*) AS n FROM qr_compras WHERE resuelto = 'mandada' AND adelantada IS NULL AND hecho > ?", ms) + this.uno("SELECT COUNT(*) AS n FROM qr_entradas WHERE quedo = 'menos' AND ms > ?", ms);
  }
}
