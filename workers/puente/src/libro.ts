/**
 * El libro del puente: cada movimiento con sus números de transacción, sus horas y lo que gastó en cada red, y una lista de
 * sucesos con palabras fijas. Vive en el SQLite del objeto.
 *
 * Todo lo que se va a hacer se escribe acá antes de hacerlo. Cada función que escribe es una sola jugada, todo o nada, y
 * deja de una vez el estado y su suceso: un corte no puede dejar la mitad.
 *
 * Lo anotado es de una cuenta de paso. Al cambiarla, la nueva empieza de cero y lo de la vieja queda entero y a la vista.
 *
 * No guarda llaves ni nada de una persona. El puente no sabe qué ventas hay en el dinero que mueve.
 */
import type { Firmada } from "./firma";
import type { LlegadaFirmada } from "./llegada";
import { nonceDelMensaje } from "./mensaje";
import type { Contestan } from "./puertos";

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
  | "circle-en-pausa"
  | "tope-del-dia"
  | "cuenta-anterior"
  | "permiso-no-se-ve"
  | "pocos-servidores"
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
  | "comprobante-vence"
  | "llegada-sin-leer"
  | "llegada-distinta"
  | "llegada-falla"
  | "sobre-distinto";

export type Suceso =
  | Motivo
  | `va-${Estado}`
  | "reemplazo"
  | "reordenada"
  | "llegada-vencida"
  | "llegada-fallo"
  | "llegada-de-otro"
  | "salida-de-afuera"
  | "saldo-mas-bajo"
  | "ensayo"
  | "retomado"
  | "cerrado-a-mano"
  | `operar-${string}`;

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
  /** Cuántas entraron en Stellar y fallaron, que es lo que gasta, desde la última vez que lo miró una persona. */
  fallidas: number;
  /** Y cuántas dio por fallidas un servidor y otro dice que no las tiene. */
  dudosas: number;
  /** La transacción de Stellar que entregó el dinero, y si la mandó otro. */
  llegada: string | null;
  deOtro: boolean;
  /** Lo que gastó: en la moneda de la red de origen (su unidad más chica) y en stroops. */
  costoOrigen: bigint;
  costoStellar: number;
  /** Los dólares de la cuenta al armarlo, y los que tienen que quedar cuando entra. Menos que eso lo sacó otro. */
  habia: bigint;
  queda: bigint;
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

/** Cómo quedó la cuenta de paso: cuántos lugares usó y cuántos dólares tiene. */
interface Cuenta {
  usado: number;
  saldo: bigint;
}

/**
 * Hasta qué bloque se miraron las salidas, y a qué hora. `avance`: la última vez que ese bloque avanzó. Lo de antes de `inicio` es
 * de antes del puente.
 */
export interface Mirado {
  inicio: number;
  bloque: number;
  cuando: number;
  avance: number;
}

/** Lo que salió de la cuenta y no sacó el puente, sin que nadie lo diera por visto todavía. */
export interface SalidaAjena {
  desde: number;
  cuantas: number;
  /** El número de la última transacción, si se sabe cuál fue. */
  numero: string | null;
}

/** Una salida que mostró una minoría de los servidores, y desde cuándo está en duda. */
export interface Sospecha {
  numero: string;
  desde: number;
}

/** Lo que haría el puente, sin hacerlo. Nunca lleva la transacción firmada: quien la vea la puede mandar. */
export interface Ensayo {
  cuando: number;
  que: "permiso" | "pase";
  monto: bigint;
  /** Con un permiso primero, el pase que saldría después. */
  despues: bigint | null;
  destino: string;
  /** Lo más que costaría en la red de origen, en la unidad más chica de su moneda. */
  costo: bigint;
}

/** Cuánto hay y para cuántos pases alcanza la comisión en cada red. */
export interface Foto {
  cuando: number;
  saldo: bigint;
  fondos: bigint;
  pasesOrigen: number;
  /** Null si la cuenta que paga la llegada no existe. */
  libre: bigint | null;
  pasesStellar: number;
  /** Cuántos servidores de cada red contestaban. Con uno solo, la mayoría es él. */
  servidores: { origen: Contestan; stellar: Contestan };
}

/** Cuánto se sostiene un saldo más bajo que lo anotado antes de darlo por una salida: más que el atraso que se le perdona a un servidor. */
export const BAJA_FIRME_MS = 12 * 60_000;
/** Y cuánto antes de decirlo. */
export const BAJA_AVISO_MS = 60_000;
/** Cuántos sucesos se guardan. */
const SUCESOS = 5_000;

type Cambio = Partial<Omit<Movimiento, "id" | "que" | "monto" | "nonce" | "creado">>;

const TERMINADOS: readonly Estado[] = ["llegado", "permitido", "fallado"];
const DIA_MS = 86_400_000;

/** Los enteros grandes van al JSON como texto. */
const CON_GRANDES: ReadonlySet<string> = new Set(["propina", "tope", "gas", "costoOrigen", "habia", "queda", "saldo", "contra", "monto", "despues", "costo", "fondos", "libre"]);
const aTexto = (x: unknown) => JSON.stringify(x, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
const conGrandes = (k: string, v: unknown) => (CON_GRANDES.has(k) && v !== null ? BigInt(v as string) : v);
const deTexto = (t: string) => JSON.parse(t, conGrandes) as Omit<Movimiento, "id" | "que" | "estado" | "vivo" | "monto" | "nonce" | "creado">;

export class Libro {
  /** `cuenta`: la cuenta de paso de la que es todo lo que se lee y se escribe acá. */
  constructor(
    private readonly sql: Sql,
    private readonly cuenta: string,
  ) {
    sql.transaccion(() => {
      sql.exec(
        "CREATE TABLE IF NOT EXISTS movimientos (id INTEGER PRIMARY KEY AUTOINCREMENT, cuenta TEXT NOT NULL, que TEXT NOT NULL, estado TEXT NOT NULL, vivo INTEGER NOT NULL, monto TEXT NOT NULL, nonce INTEGER NOT NULL, creado INTEGER NOT NULL, lo_demas TEXT NOT NULL)",
      );
      // La base misma no deja que una cuenta tenga dos vivos.
      sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS uno_vivo ON movimientos (cuenta) WHERE vivo = 1");
      // Los números de todo lo que firmó el puente: una salida que no está acá la hizo otro.
      sql.exec("CREATE TABLE IF NOT EXISTS firmados (numero TEXT PRIMARY KEY, movimiento INTEGER NOT NULL)");
      // El número de cada comprobante y de qué pase es: el de uno no sirve para dar por llegado a otro.
      sql.exec("CREATE TABLE IF NOT EXISTS comprobantes (nonce TEXT PRIMARY KEY, movimiento INTEGER NOT NULL)");
      // `vista`: 0 hasta que una persona la da por vista, 1 después, y 2 la que dijo un servidor solo y se descartó.
      sql.exec("CREATE TABLE IF NOT EXISTS ajenas (cuenta TEXT NOT NULL, clave TEXT NOT NULL, numero TEXT, cuando INTEGER NOT NULL, vista INTEGER NOT NULL, PRIMARY KEY (cuenta, clave))");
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
    return this.uno("SELECT * FROM movimientos WHERE cuenta = ? AND vivo = 1", this.cuenta);
  }

  /** El mismo libro, para lo que es de otra cuenta de paso. */
  de(cuenta: string): Libro {
    return new Libro(this.sql, cuenta);
  }

  /** Lo que quedó sin terminar de otras cuentas de paso, de la más nueva a la más vieja, y si de esa cuenta se llevaron algo. */
  deOtrasCuentas(): Array<{ mov: Movimiento; cuenta: string; robada: boolean }> {
    return this.sql
      .exec("SELECT *, EXISTS (SELECT 1 FROM ajenas WHERE ajenas.cuenta = movimientos.cuenta AND vista < 2) AS robada FROM movimientos WHERE cuenta != ? AND vivo = 1 ORDER BY id DESC", this.cuenta)
      .toArray()
      .map((f) => ({ mov: leerFila(f), cuenta: f.cuenta as string, robada: Number(f.robada) === 1 }));
  }

  /** Los últimos de otras cuentas de paso, terminados o no. */
  anteriores(cuantos: number): Movimiento[] {
    return this.sql.exec("SELECT * FROM movimientos WHERE cuenta != ? ORDER BY vivo DESC, id DESC LIMIT ?", this.cuenta, cuantos).toArray().map(leerFila);
  }

  /** Cuántos pases llegaron a Stellar desde que existe el puente y cuántos dólares suman, de todas las cuentas de paso. */
  llegaron(): { pases: number; dolares: bigint } {
    const f = this.sql.exec("SELECT COUNT(*) AS pases, COALESCE(SUM(CAST(monto AS INTEGER)), 0) AS dolares FROM movimientos WHERE que = 'pase' AND estado = 'llegado'").toArray()[0];
    return { pases: Number(f?.pases), dolares: BigInt(Number(f?.dolares)) };
  }

  /** Los últimos, del más nuevo al más viejo. */
  ultimos(cuantos: number): Movimiento[] {
    return this.sql.exec("SELECT * FROM movimientos WHERE cuenta = ? ORDER BY id DESC LIMIT ?", this.cuenta, cuantos).toArray().map(leerFila);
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
      .exec("SELECT monto FROM movimientos WHERE cuenta = ? AND que = 'pase' AND estado != 'fallado' AND creado > ?", this.cuenta, ahora - DIA_MS)
      .toArray()
      .reduce((s, f) => s + BigInt(f.monto as string), 0n);
  }

  /**
   * Los que la red deshizo, seguidos, desde el último. Uno que no entró porque otro usó su lugar no cuenta. El que está andando
   * todavía no dice nada, y un permiso en el medio no quiere decir que los pases entren.
   */
  private deshechos(): Movimiento[] {
    const cerrados = this.ultimos(40).filter((m) => !m.vivo && m.estado !== "permitido");
    const corte = cerrados.findIndex((m) => m.estado !== "fallado" || m.motivo !== null);
    return corte < 0 ? cerrados : cerrados.slice(0, corte);
  }

  falladosSeguidos(): number {
    return this.deshechos().length;
  }

  /** Cuándo deshizo la red el último, o null si el último entró. */
  ultimoFallo(): number | null {
    return this.deshechos()[0]?.desde ?? null;
  }

  /** El último permiso que entró, si después no salió ningún pase. */
  permisoSinUsar(): { monto: bigint; desde: number } | null {
    const m = this.ultimos(1)[0];
    return m?.estado === "permitido" ? { monto: m.monto, desde: m.desde } : null;
  }

  /** Si ese comprobante ya es de otro pase. */
  comprobanteDeOtro(m: Movimiento, nonce: string): boolean {
    return this.sql.exec("SELECT 1 FROM comprobantes WHERE nonce = ? AND movimiento != ?", nonce, m.id).toArray().length > 0;
  }

  /** Si esa transacción de Stellar ya es la llegada de otro pase: una sola no puede entregar los dos. */
  llegadaDeOtro(m: Movimiento, numero: string): boolean {
    return this.sql.exec("SELECT 1 FROM movimientos WHERE id != ? AND instr(lo_demas, ?) > 0 LIMIT 1", m.id, numero).toArray().length > 0;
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

  /** Lo que salió y no sacó el puente, de esta cuenta o de una anterior, hasta que una persona lo da por visto. */
  salida(): SalidaAjena | null {
    const filas = this.sql.exec("SELECT numero, cuando FROM ajenas WHERE vista = 0 ORDER BY cuando, rowid").toArray();
    if (!filas.length) return null;
    const numeros = filas.flatMap((f) => (f.numero === null ? [] : [f.numero as string]));
    return { desde: Number(filas[0]?.cuando), cuantas: Math.max(1, numeros.length), numero: numeros.at(-1) ?? null };
  }

  /** Cuántas salidas ajenas se supieron en total, vistas o no, y la última. Solo sube: sirve para no perderse una que ya dieron por vista. */
  salidas(): { cuantas: number; ultima: string | null } {
    const filas = this.sql.exec("SELECT numero FROM ajenas WHERE vista < 2 ORDER BY cuando, rowid").toArray();
    return { cuantas: filas.length, ultima: (filas.filter((f) => f.numero !== null).at(-1)?.numero ?? null) as string | null };
  }

  /** Desde cuándo la cuenta tiene menos dólares que los anotados, sin que se sepa por qué. */
  baja(): { desde: number; contra: bigint } | null {
    return this.leerNota("baja");
  }

  /** Cuándo pidió una persona que pase lo que hay, si todavía no se cumplió. */
  pedido(): number | null {
    return this.leerNota("pedido");
  }

  mirado(): Mirado | null {
    return this.leerNota("mirado");
  }

  ensayo(): Ensayo | null {
    return this.leerNota("ensayo");
  }

  foto(): Foto | null {
    return this.leerNota("foto");
  }

  /** Si esa transacción la firmó el puente. */
  esNuestra(numero: string): boolean {
    return this.sql.exec("SELECT 1 FROM firmados WHERE numero = ?", numero).toArray().length > 0;
  }

  /** Si ya se sabe que esa salida no es del puente. */
  esAjena(numero: string): boolean {
    return this.sql.exec("SELECT 1 FROM ajenas WHERE cuenta = ? AND clave = ? AND vista < 2", this.cuenta, numero).toArray().length > 0;
  }

  /** Si la dijo un servidor solo y no se le creyó. Si después la muestra otro, se vuelve a mirar. */
  descartada(numero: string): boolean {
    return this.sql.exec("SELECT 1 FROM ajenas WHERE cuenta = ? AND clave = ? AND vista = 2", this.cuenta, numero).toArray().length > 0;
  }

  /** Salidas que mostró una minoría y todavía no se sabe si son ciertas, cada una desde cuándo. */
  sospechas(): Sospecha[] {
    return this.leerNota("sospechas") ?? [];
  }

  private nota(clave: string): string | null {
    const f = this.sql.exec("SELECT valor FROM notas WHERE clave = ?", `${this.cuenta} ${clave}`).toArray()[0];
    return f ? (f.valor as string) : null;
  }

  private leerNota<T>(clave: string): T | null {
    const t = this.nota(clave);
    return t === null ? null : (JSON.parse(t, conGrandes) as T);
  }

  /* ---------- escribir ---------- */

  private anotar(clave: string, valor: string | null): void {
    const suya = `${this.cuenta} ${clave}`;
    if (valor === null) this.sql.exec("DELETE FROM notas WHERE clave = ?", suya);
    else this.sql.exec("INSERT INTO notas (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", suya, valor);
  }

  private suceder(ahora: number, palabra: Suceso, movimiento: number | null): void {
    this.sql.exec("INSERT INTO sucesos (cuando, palabra, movimiento) VALUES (?, ?, ?)", ahora, palabra, movimiento);
    this.sql.exec("DELETE FROM sucesos WHERE id <= (SELECT MAX(id) FROM sucesos) - ?", SUCESOS);
  }

  /** Lo que hizo una persona con la clave de operar. */
  operado(accion: string, ahora: number): void {
    this.sql.transaccion(() => this.suceder(ahora, `operar-${accion}`, this.vivo()?.id ?? null));
  }

  anotarFoto(foto: Foto): void {
    this.sql.transaccion(() => this.anotar("foto", aTexto(foto)));
  }

  /** Lo último que haría el puente. Se anota como suceso solo si cambió lo que haría. */
  anotarEnsayo(e: Ensayo): void {
    const antes = this.ensayo();
    this.sql.transaccion(() => {
      this.anotar("ensayo", aTexto(e));
      if (antes?.que !== e.que || antes.monto !== e.monto) this.suceder(e.cuando, "ensayo", null);
    });
  }

  /** Una persona pidió pasar lo que hay. Queda escrito aunque ahora no pueda salir: lo que sigue tampoco junta ni espera. Null: ya se cumplió. */
  anotarPedido(ahora: number | null): void {
    if (ahora === null && this.pedido() === null) return;
    this.sql.transaccion(() => this.anotar("pedido", ahora === null ? null : String(ahora)));
  }

  /** Hasta dónde se miraron las salidas, que nunca vuelve atrás, y las que quedaron en duda. En una jugada: ninguna se pierde. */
  anotarMirado(bloque: number, ahora: number, sospechas: Sospecha[] = []): void {
    const antes = this.mirado();
    const n: Mirado = { inicio: antes?.inicio ?? bloque, bloque: Math.max(bloque, antes?.bloque ?? 0), cuando: ahora, avance: antes && bloque <= antes.bloque ? antes.avance : ahora };
    this.sql.transaccion(() => {
      this.anotar("mirado", aTexto(n));
      this.anotar("sospechas", sospechas.length ? aTexto(sospechas) : null);
    });
  }

  /**
   * Alguien sacó algo de la cuenta por afuera del puente. `numero`: la transacción, si se sabe. La que ya estaba no se repite,
   * tampoco después de darla por vista. Lo anotado de la cuenta se olvida: la mirada que sigue empieza de lo que haya.
   */
  anotarAjena(clave: string, numero: string | null, ahora: number): void {
    this.sql.transaccion(() => {
      const ya = this.esAjena(clave);
      this.anotar("cuenta", null);
      this.anotar("baja", null);
      if (ya) return;
      this.sql.exec("INSERT INTO ajenas (cuenta, clave, numero, cuando, vista) VALUES (?, ?, ?, ?, 0) ON CONFLICT (cuenta, clave) DO UPDATE SET cuando = excluded.cuando, vista = 0", this.cuenta, clave, numero, ahora);
      this.suceder(ahora, "salida-de-afuera", this.vivo()?.id ?? null);
    });
  }

  /** Una salida que dijo un servidor solo y los demás, pasado un rato, siguen sin ver. No se le cree, salvo que la muestre otro. */
  descartar(numero: string, ahora: number): void {
    this.sql.transaccion(() => this.sql.exec("INSERT OR IGNORE INTO ajenas (cuenta, clave, numero, cuando, vista) VALUES (?, ?, ?, ?, 2)", this.cuenta, numero, numero, ahora));
  }

  /** Si desde esa hora se supo de alguna salida que no es del puente. */
  private huboAjena(desde: number): boolean {
    return this.sql.exec("SELECT 1 FROM ajenas WHERE cuenta = ? AND cuando >= ? AND vista < 2 LIMIT 1", this.cuenta, desde).toArray().length > 0;
  }

  /** Anota que hay dinero, si no estaba anotado, o que ya no hay. */
  ver(hay: boolean, ahora: number): void {
    if (hay === (this.vistoDesde() !== null)) return;
    this.sql.transaccion(() => this.anotar("visto", hay ? String(ahora) : null));
  }

  /**
   * Compara la cuenta con cómo quedó la última vez, con lo que ve más de la mitad de los servidores. Un lugar más usado sin una
   * transacción del puente es una salida de afuera. Un saldo más bajo puede ser un servidor atrasado: se dice al minuto y se da
   * por una salida recién si se sostiene. La primera vez solo anota.
   *
   * `atrasada`: la red todavía no vio lo último que entró. `esperar`: el saldo acaba de bajar y conviene mirarlo otra vez antes
   * de mover nada.
   */
  mirar(v: { firme: number; saldo: bigint }, ahora: number): "bien" | "atrasada" | "esperar" {
    if (v.firme < (this.nonceSiguiente() ?? 0)) return "atrasada";
    const antes = this.leerNota<Cuenta>("cuenta");
    if (antes && v.firme > antes.usado) {
      this.anotarAjena(`lugar:${v.firme}`, null, ahora);
      return this.mirar(v, ahora);
    }
    const baja = this.baja();
    if (baja && ahora - baja.desde >= BAJA_FIRME_MS && (!antes || v.saldo < antes.saldo || antes.saldo !== baja.contra)) {
      this.anotarAjena(`saldo:${baja.desde}`, null, ahora);
      return this.mirar(v, ahora);
    }
    if (antes && v.saldo < antes.saldo) {
      if (!baja) {
        this.sql.transaccion(() => {
          this.anotar("baja", aTexto({ desde: ahora, contra: antes.saldo }));
          this.suceder(ahora, "saldo-mas-bajo", null);
        });
        return "esperar";
      }
      return ahora - baja.desde < BAJA_AVISO_MS ? "esperar" : "bien";
    }
    const usado = Math.max(v.firme, antes?.usado ?? 0);
    if (antes && antes.usado === usado && antes.saldo === v.saldo && !baja) return "bien";
    this.sql.transaccion(() => {
      this.anotar("cuenta", aTexto({ usado, saldo: v.saldo } satisfies Cuenta));
      // Volvió a lo anotado: era un servidor atrasado. Si en el medio salió un pase, ya no se puede saber y se sigue contando.
      if (baja && antes?.saldo === baja.contra) this.anotar("baja", null);
    });
    return "bien";
  }

  /** Una persona ya miró qué salió. Las que aparezcan después vuelven a avisar. */
  darPorVista(): boolean {
    const baja = this.baja();
    if (this.salida() === null && !baja) return false;
    this.sql.transaccion(() => {
      this.sql.exec("UPDATE ajenas SET vista = 1 WHERE vista = 0");
      this.anotar("baja", null);
      if (baja) this.anotar("cuenta", null);
    });
    return true;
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

  private firmar(movimiento: number, numero: string): void {
    this.sql.exec("INSERT OR IGNORE INTO firmados (numero, movimiento) VALUES (?, ?)", numero, movimiento);
  }

  /** Abre un movimiento con su transacción ya firmada. Lanza si ya hay uno vivo. */
  abrir(o: { que: "permiso" | "pase"; monto: bigint; nonce: number; envio: Envio; ahora: number; habia: bigint }): Movimiento {
    const demas = {
      desde: o.ahora,
      visto: this.vistoDesde(),
      horas: { armado: o.ahora },
      envios: [o.envio],
      quema: null,
      mensaje: null,
      comprobante: null,
      llegadas: [],
      fallidas: 0,
      dudosas: 0,
      sobre: null,
      llegada: null,
      deOtro: false,
      costoOrigen: 0n,
      costoStellar: 0,
      habia: o.habia,
      queda: o.habia,
      intentos: 0,
      noAntes: 0,
      duda: null,
      dudaDesde: 0,
      motivo: null,
      antes: null,
      detalle: null,
    };
    return this.sql.transaccion(() => {
      this.sql.exec("INSERT INTO movimientos (cuenta, que, estado, vivo, monto, nonce, creado, lo_demas) VALUES (?, ?, 'armado', 1, ?, ?, ?, ?)", this.cuenta, o.que, o.monto.toString(), o.nonce, o.ahora, aTexto(demas));
      const m = this.vivo() as Movimiento;
      this.firmar(m.id, o.envio.numero);
      this.suceder(o.ahora, "va-armado", m.id);
      this.anotar("freno", null);
      // Lo que quede sin mover empieza a contar sus horas de nuevo.
      if (o.que === "pase") {
        this.anotar("visto", null);
        // Con una salida ajena sin ver, lo que pidió una persona sigue en pie hasta que no quede nada y alguien la dé por vista.
        if (this.salida() === null) this.anotar("pedido", null);
      }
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
      if (c.mensaje) this.sql.exec("INSERT OR IGNORE INTO comprobantes (nonce, movimiento) VALUES (?, ?)", nonceDelMensaje(c.mensaje), id);
      if (suceso) this.suceder(ahora, suceso, id);
      if (pasa) {
        this.suceder(ahora, `va-${estado}`, id);
        this.anotar("freno", null);
        // La transacción entró, bien o mal: ese lugar de la cuenta ya se usó.
        if (estado === "quemado" || estado === "permitido" || estado === "fallado") {
          this.anotar("nonce", String(nonce + 1));
          // Si en el camino se llevaron algo, lo que tenía que quedar ya no sirve para comparar.
          this.anotar("cuenta", this.huboAjena(m.creado) ? null : aTexto({ usado: nonce + 1, saldo: n.queda } satisfies Cuenta));
        }
        if (estado === "fallado" && n.visto !== null) this.anotar("visto", String(n.visto));
      }
      return n;
    });
  }

  /** Una transacción más para el mismo movimiento, con el mismo nonce. Se guarda antes de mandarla. */
  reemplazar(m: Movimiento, envio: Envio, ahora: number): Movimiento {
    return this.sql.transaccion(() => {
      this.firmar(m.id, envio.numero);
      return this.cambiar(m, { envios: [...m.envios, envio], quema: null, intentos: 0, noAntes: 0 }, ahora, "reemplazo");
    });
  }

  /** Otro usó el lugar de la cuenta que era de esta transacción. Si no se sabía de ninguna salida, esto es una. */
  lugarAjeno(m: Movimiento, ahora: number): void {
    if (!this.huboAjena(m.creado)) this.anotarAjena(`lugar:${m.nonce + 1}`, null, ahora);
  }

  /** Está probado que no va a entrar: otro usó su lugar. No se movió nada y el puente sigue con lo que venga. */
  perdido(m: Movimiento, ahora: number): Movimiento {
    return this.sql.transaccion(() => {
      this.lugarAjeno(m, ahora);
      return this.cambiar(m, { estado: "fallado", motivo: "usada-por-afuera" }, ahora, "usada-por-afuera");
    });
  }

  /** La llegada firmada, guardada antes de mandarla. */
  llegando(m: Movimiento, f: LlegadaFirmada, ahora: number): Movimiento {
    return this.cambiar(m, { estado: "llegando", llegadas: [...m.llegadas, { numero: f.numero, vence: f.vence }], sobre: f.sobre }, ahora);
  }

  /**
   * Cierra el que esperaba a una persona, sin mover nada. Lo que salió sigue contando en el tope del día. El de una cuenta de
   * paso anterior se cierra como esté: el puente ya no tiene su llave. Que se pueda cerrar lo comprueba antes la máquina.
   */
  cerrarAMano(m: Movimiento, ahora: number): void {
    if (m.estado !== "a-mano" && this.vivo()?.id === m.id) throw new Error("libro-no-esta-a-mano");
    this.sql.transaccion(() => {
      this.cambiar(m, { vivo: false }, ahora, "cerrado-a-mano");
      // Quien lo cerró ya miró qué pasó con ese lugar de la cuenta. Lo que salga después se ve en la red.
      this.anotar("cuenta", null);
    });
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

