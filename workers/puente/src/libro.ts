/**
 * El libro del puente: cada movimiento con sus números de transacción, sus horas y lo que gastó en cada red, y una lista de
 * sucesos con palabras fijas. Vive en el SQLite del objeto.
 *
 * Todo lo que se va a hacer se escribe acá antes de hacerlo. Cada función que escribe es una sola jugada, todo o nada, y
 * deja de una vez el estado y su suceso: un corte no puede dejar la mitad.
 *
 * No guarda llaves ni nada de una persona. El puente no sabe qué ventas hay en el dinero que mueve.
 */
import type { Firmada } from "./firma";
import type { LlegadaFirmada } from "./llegada";

export interface Sql {
  exec(consulta: string, ...enlaces: unknown[]): { toArray(): Array<Record<string, unknown>> };
  /** Todo o nada: `ctx.storage.transactionSync` en el objeto. */
  transaccion<T>(fn: () => T): T;
}

/**
 * Por dónde va un movimiento. Un pase recorre `armado`, `mandado`, `quemado`, `comprobado`, `llegando` y `llegado`. El
 * permiso termina en `permitido`. `fallado`: la red lo deshizo y no se movió nada. `a-mano`: hace falta una persona.
 */
export type Estado = "armado" | "mandado" | "quemado" | "comprobado" | "llegando" | "llegado" | "permitido" | "fallado" | "a-mano";

/** Por qué se para un movimiento o no arranca uno nuevo. Nada más que estas palabras, sin datos. */
export type Motivo =
  // No arranca:
  | "sin-pagadora"
  | "sin-comision-stellar"
  | "sin-comision-origen"
  | "comision-alta"
  | "destino-sin-cuenta"
  | "destino-sin-linea"
  | "destino-sin-autorizar"
  | "destino-sin-lugar"
  | "no-simula"
  | "red-atrasada"
  | "pendiente-de-afuera"
  | "tope-del-dia"
  // Espera en el camino:
  | "sin-respuesta"
  | "no-entra"
  | "comprobante-tarda"
  | "llegada-no-pasa"
  | "llegada-cara"
  // Dudas: si siguen, quedan para una persona:
  | "usada-por-afuera"
  | "nonce-con-hueco"
  | "quema-distinta"
  | "fallo-dudoso"
  | "comprobante-distinto"
  | "llegada-sin-leer"
  | "llegada-distinta"
  | "sobre-distinto";

export type Suceso =
  | Motivo
  | `va-${Estado}`
  | "reemplazo"
  | "reordenada"
  | "llegada-vencida"
  | "llegada-fallo"
  | "llegada-de-otro"
  | "uso-de-afuera"
  | "retomado"
  | "cerrado-a-mano";

export interface Envio extends Firmada {
  propina: bigint;
  tope: bigint;
  gas: bigint;
  cuando: number;
}

export interface Movimiento {
  id: number;
  que: "permiso" | "pase";
  estado: Estado;
  /** Un solo movimiento vivo a la vez: el que no terminó, y también el que espera a una persona. */
  vivo: boolean;
  monto: bigint;
  nonce: number;
  creado: number;
  /** Cuándo entró al estado en el que está. */
  desde: number;
  /** Desde cuándo esperaba el dinero al salir. Si la red deshace el pase, vuelve a esperar desde ahí. */
  visto: number | null;
  /** Cuándo entró a cada estado, la última vez. */
  horas: Partial<Record<Estado, number>>;
  /** Todas las que se firmaron para este movimiento, con el mismo nonce. Entra una sola. */
  envios: Envio[];
  /** La que entró. Si la red se reordena queda anotada, para volver a mandar esa misma. */
  quema: string | null;
  mensaje: string | null;
  comprobante: string | null;
  /** Los números de todas las llegadas que se firmaron, y el sobre de la última. */
  llegadas: Array<{ numero: string; vence: number }>;
  sobre: string | null;
  /** La transacción de Stellar que entregó el dinero, y si la mandó otro. */
  llegada: string | null;
  deOtro: boolean;
  /** Lo que gastó: en la moneda de la red de origen (su unidad más chica) y en stroops. */
  costoOrigen: bigint;
  costoStellar: number;
  /** Cuántas veces seguidas se intentó lo mismo, y antes de cuándo no hay que volver a probar. */
  intentos: number;
  noAntes: number;
  /** Algo no cuadra, desde cuándo. Si se sostiene, pasa a una persona. */
  duda: Motivo | null;
  dudaDesde: number;
  /** En `a-mano`: por qué, y desde qué estado, para poder retomarlo. */
  motivo: Motivo | null;
  antes: Estado | null;
  /** Qué dato fue el que no cuadró, con la palabra de quien lo revisó. */
  detalle: string | null;
}

/** Lo que traba al puente ahora mismo, desde cuándo. */
export interface Freno {
  motivo: Motivo;
  desde: number;
}

type Cambio = Partial<Omit<Movimiento, "id" | "que" | "monto" | "nonce" | "creado">>;

const TERMINADOS: readonly Estado[] = ["llegado", "permitido", "fallado"];
const DIA_MS = 86_400_000;

/** Los enteros grandes van al JSON como texto. */
const CON_GRANDES: ReadonlySet<string> = new Set(["propina", "tope", "gas", "costoOrigen"]);
const aTexto = (x: unknown) => JSON.stringify(x, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
const deTexto = (t: string) => JSON.parse(t, (k, v: unknown) => (CON_GRANDES.has(k) ? BigInt(v as string) : v)) as Omit<Movimiento, "id" | "que" | "estado" | "vivo" | "monto" | "nonce" | "creado">;

export class Libro {
  constructor(private readonly sql: Sql) {
    sql.transaccion(() => {
      sql.exec(
        "CREATE TABLE IF NOT EXISTS movimientos (id INTEGER PRIMARY KEY AUTOINCREMENT, que TEXT NOT NULL, estado TEXT NOT NULL, vivo INTEGER NOT NULL, monto TEXT NOT NULL, nonce INTEGER NOT NULL, creado INTEGER NOT NULL, lo_demas TEXT NOT NULL)",
      );
      // La base misma no deja que haya dos vivos.
      sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS uno_vivo ON movimientos (vivo) WHERE vivo = 1");
      sql.exec("CREATE INDEX IF NOT EXISTS por_hora ON movimientos (creado)");
      sql.exec("CREATE TABLE IF NOT EXISTS sucesos (id INTEGER PRIMARY KEY AUTOINCREMENT, cuando INTEGER NOT NULL, palabra TEXT NOT NULL, movimiento INTEGER)");
      sql.exec("CREATE TABLE IF NOT EXISTS notas (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)");
    });
  }

  /* ---------- leer ---------- */

  private uno(consulta: string, ...enlaces: unknown[]): Movimiento | null {
    const f = this.sql.exec(consulta, ...enlaces).toArray()[0];
    return f ? leerFila(f) : null;
  }

  vivo(): Movimiento | null {
    return this.uno("SELECT * FROM movimientos WHERE vivo = 1");
  }

  /** Los últimos, del más nuevo al más viejo. */
  ultimos(cuantos: number): Movimiento[] {
    return this.sql.exec("SELECT * FROM movimientos ORDER BY id DESC LIMIT ?", cuantos).toArray().map(leerFila);
  }

  sucesos(cuantos: number): Array<{ cuando: number; palabra: Suceso; movimiento: number | null }> {
    return this.sql
      .exec("SELECT cuando, palabra, movimiento FROM sucesos ORDER BY id DESC LIMIT ?", cuantos)
      .toArray()
      .map((f) => ({ cuando: Number(f.cuando), palabra: f.palabra as Suceso, movimiento: f.movimiento === null ? null : Number(f.movimiento) }));
  }

  /** Lo que salió, o puede haber salido, en las últimas 24 horas. Solo lo que la red deshizo no cuenta. */
  salidoEnElDia(ahora: number): bigint {
    return this.sql
      .exec("SELECT monto FROM movimientos WHERE que = 'pase' AND estado != 'fallado' AND creado > ?", ahora - DIA_MS)
      .toArray()
      .reduce((s, f) => s + BigInt(f.monto as string), 0n);
  }

  /** Cuántos pases seguidos, desde el último, deshizo la red. */
  falladosSeguidos(): number {
    const ultimos = this.ultimos(20);
    const corte = ultimos.findIndex((m) => m.estado !== "fallado");
    return corte < 0 ? ultimos.length : corte;
  }

  freno(): Freno | null {
    const t = this.nota("freno");
    return t ? (JSON.parse(t) as Freno) : null;
  }

  /** El nonce que tendría que seguir, según lo último que entró. Null si todavía no entró nada. */
  nonceSiguiente(): number | null {
    const t = this.nota("nonce");
    return t === null ? null : Number(t);
  }

  /** Desde cuándo hay dinero esperando, o null. */
  vistoDesde(): number | null {
    const t = this.nota("visto");
    return t === null ? null : Number(t);
  }

  private nota(clave: string): string | null {
    const f = this.sql.exec("SELECT valor FROM notas WHERE clave = ?", clave).toArray()[0];
    return f ? (f.valor as string) : null;
  }

  /* ---------- escribir ---------- */

  private anotar(clave: string, valor: string | null): void {
    if (valor === null) this.sql.exec("DELETE FROM notas WHERE clave = ?", clave);
    else this.sql.exec("INSERT INTO notas (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", clave, valor);
  }

  private suceder(ahora: number, palabra: Suceso, movimiento: number | null): void {
    this.sql.exec("INSERT INTO sucesos (cuando, palabra, movimiento) VALUES (?, ?, ?)", ahora, palabra, movimiento);
  }

  /** Anota que hay dinero, si no estaba anotado, o que ya no hay. */
  ver(hay: boolean, ahora: number): void {
    if (hay === (this.vistoDesde() !== null)) return;
    this.sql.transaccion(() => this.anotar("visto", hay ? String(ahora) : null));
  }

  /** Lo que traba. El mismo motivo conserva su hora y no se repite en los sucesos. */
  frenar(motivo: Motivo | null, ahora: number): void {
    const hay = this.freno();
    if ((hay?.motivo ?? null) === motivo) return;
    this.sql.transaccion(() => {
      this.anotar("freno", motivo ? JSON.stringify({ motivo, desde: ahora } satisfies Freno) : null);
      if (motivo) this.suceder(ahora, motivo, this.vivo()?.id ?? null);
    });
  }

  /** Abre un movimiento con su transacción ya firmada. Lanza si ya hay uno vivo. */
  abrir(o: { que: "permiso" | "pase"; monto: bigint; nonce: number; envio: Envio; ahora: number; deAfuera: boolean }): Movimiento {
    const demas = {
      desde: o.ahora,
      visto: this.vistoDesde(),
      horas: { armado: o.ahora },
      envios: [o.envio],
      quema: null,
      mensaje: null,
      comprobante: null,
      llegadas: [],
      sobre: null,
      llegada: null,
      deOtro: false,
      costoOrigen: 0n,
      costoStellar: 0,
      intentos: 0,
      noAntes: 0,
      duda: null,
      dudaDesde: 0,
      motivo: null,
      antes: null,
      detalle: null,
    };
    return this.sql.transaccion(() => {
      this.sql.exec("INSERT INTO movimientos (que, estado, vivo, monto, nonce, creado, lo_demas) VALUES (?, 'armado', 1, ?, ?, ?, ?)", o.que, o.monto.toString(), o.nonce, o.ahora, aTexto(demas));
      const m = this.vivo() as Movimiento;
      if (o.deAfuera) this.suceder(o.ahora, "uso-de-afuera", m.id);
      this.suceder(o.ahora, "va-armado", m.id);
      this.anotar("freno", null);
      // Lo que quede sin mover empieza a contar sus horas de nuevo.
      if (o.que === "pase") this.anotar("visto", null);
      return m;
    });
  }

  /**
   * Cambia el movimiento y anota el suceso, en una jugada. `m` es como se leyó: si en el medio cambió de estado, lanza y no
   * escribe nada. Al cambiar de estado se olvidan los intentos, la duda y el freno del anterior.
   */
  cambiar(m: Movimiento, c: Cambio, ahora: number, suceso: Suceso | null = null): Movimiento {
    const pasa = c.estado !== undefined && c.estado !== m.estado;
    const limpio: Cambio = pasa ? { desde: ahora, horas: { ...m.horas, [c.estado as Estado]: ahora }, intentos: 0, noAntes: 0, duda: null, dudaDesde: 0, detalle: null, vivo: !TERMINADOS.includes(c.estado as Estado) } : {};
    const n: Movimiento = { ...m, ...limpio, ...c };
    const { id, que: _que, estado, vivo, monto: _monto, nonce, creado: _creado, ...demas } = n;
    return this.sql.transaccion(() => {
      const hoy = this.uno("SELECT * FROM movimientos WHERE id = ?", id);
      if (!hoy || hoy.estado !== m.estado || !hoy.vivo || hoy.envios.length !== m.envios.length || hoy.llegadas.length !== m.llegadas.length) throw new Error("libro-cambio-en-el-medio");
      this.sql.exec("UPDATE movimientos SET estado = ?, vivo = ?, lo_demas = ? WHERE id = ?", estado, vivo ? 1 : 0, aTexto(demas), id);
      if (suceso) this.suceder(ahora, suceso, id);
      if (pasa) {
        this.suceder(ahora, `va-${estado}`, id);
        this.anotar("freno", null);
        // La transacción entró, bien o mal: ese lugar de la cuenta ya se usó.
        if (estado === "quemado" || estado === "permitido" || estado === "fallado") this.anotar("nonce", String(nonce + 1));
        if (estado === "fallado" && n.visto !== null) this.anotar("visto", String(n.visto));
      }
      return n;
    });
  }

  /** Una transacción más para el mismo movimiento, con el mismo nonce. Se guarda antes de mandarla. */
  reemplazar(m: Movimiento, envio: Envio, ahora: number): Movimiento {
    return this.cambiar(m, { envios: [...m.envios, envio], quema: null, intentos: 0, noAntes: 0 }, ahora, "reemplazo");
  }

  /** La llegada firmada, guardada antes de mandarla. */
  llegando(m: Movimiento, f: LlegadaFirmada, ahora: number): Movimiento {
    return this.cambiar(m, { estado: "llegando", llegadas: [...m.llegadas, { numero: f.numero, vence: f.vence }], sobre: f.sobre }, ahora);
  }

  /** Cierra el que esperaba a una persona, sin mover nada. Lo que salió sigue contando en el tope del día. */
  cerrarAMano(m: Movimiento, ahora: number): void {
    if (m.estado !== "a-mano") throw new Error("libro-no-esta-a-mano");
    this.cambiar(m, { vivo: false }, ahora, "cerrado-a-mano");
  }
}

function leerFila(f: Record<string, unknown>): Movimiento {
  return {
    ...deTexto(f.lo_demas as string),
    id: Number(f.id),
    que: f.que as Movimiento["que"],
    estado: f.estado as Estado,
    vivo: Number(f.vivo) === 1,
    monto: BigInt(f.monto as string),
    nonce: Number(f.nonce),
    creado: Number(f.creado),
  };
}

