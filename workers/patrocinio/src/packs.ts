/**
 * Los packs de eventos: un derecho de siempre (`derechos`, con sus eventos en `sorteos`) que además tiene un tope de sorteos entre todos
 * sus eventos. Acá vive solo ese tope. De qué derecho sale cada evento, cuándo vence y en qué orden se gasta lo decide `cupos.ts`, igual
 * que con lo demás: primero lo que vence antes.
 *
 * La regla:
 *  - Cada sello que entra en un evento que pagó un pack ocupa un sorteo del pack, gaste o no gaste un evento. Uno que la red rechazó, o que
 *    el contrato no aceptó, suelta su lugar.
 *  - Lleno el tope, el pack queda usado aunque le sobren eventos, y el evento que estaba abierto con él no recibe más sorteos: el que sigue
 *    sale de otro derecho, si hay.
 *  - El evento que abrió otro derecho, y que un pack solo agrandó por pasar los 50 premios, no queda atado a su tope: lleno el pack, ese evento
 *    sigue recibiendo lo que le entra.
 *  - Un pack se gasta solo cerrando la lista con la huella. Con la cuenta del proveedor sus eventos no se cuentan ni se gastan, y el evento que abrió un pack no recibe ese cierre (`cupos.ts`).
 *  - Nunca se muestran más eventos que los sorteos que quedan: con 3 sorteos libres, un pack con 5 eventos sin usar dice 3.
 *
 * La segunda y la última se cumplen sin tocar ninguna consulta de las que leen `derechos`: lo que el tope no deja usar se suma a `usados` y se
 * anota en `retirados`, para poder sacarlo si un sorteo vuelve (`ajustar`). Así el número que ve la persona, el que elige de dónde sale
 * cada sello y el del exporte son siempre el mismo.
 *
 * Las filas de `packs_sorteos` no se limpian con `uso`, que guarda 35 días: un pack dura mucho más, o no vence. Son a lo sumo las de su tope.
 *
 * Las tablas nacen la primera vez que se vende un pack (`crear`). Sin ellas, nada de esto hace nada y todo es como antes. Con la versión
 * anterior del código, un pack ya vendido sigue dando sus eventos: lo que no cuida es el tope.
 *
 * Todo es síncrono y se llama adentro de la transacción que reserva o devuelve el sello.
 */
import type { LoDelPack } from "../../../src/packs/contrato";
import { NO_VENCE_MS } from "./config";
import type { Sql } from "./cupos";

const TABLAS = [
  // El tope que lleva cada orden de un pack, fijo desde que nace: cambiar `PACKS` no cambia lo que alguien ya está pagando.
  "CREATE TABLE IF NOT EXISTS packs_ordenes (orden TEXT PRIMARY KEY, sorteos INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS packs (derecho INTEGER PRIMARY KEY, orden TEXT NOT NULL, sorteos INTEGER NOT NULL, retirados INTEGER NOT NULL DEFAULT 0, quitado TEXT)",
  "CREATE INDEX IF NOT EXISTS packs_orden ON packs (orden)",
  "CREATE TABLE IF NOT EXISTS packs_sorteos (hash TEXT PRIMARY KEY, derecho INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS packs_sorteos_derecho ON packs_sorteos (derecho)",
];

/** Cuánto hay que esperar, como mucho, para devolver un pack sin usar. */
export const DEVOLVER_HASTA_MS = 7 * 86_400_000;

export type { LoDelPack };

/** Cómo terminó quitar un pack. */
export type Quitado = { ok: true; repetido: boolean } | { ok: false; motivo: "sin-pack" | "usado" | "fuera-de-plazo" };

/** Cuándo vence, como se dice afuera: lo que no vence es null. */
const venceDe = (f: Record<string, unknown>): number | null => (Number(f.vence) >= NO_VENCE_MS ? null : Number(f.vence));

const LUGAR = "p.sorteos - (SELECT COUNT(*) FROM packs_sorteos s WHERE s.derecho = p.derecho)";

export class Packs {
  private hay: boolean;

  constructor(private readonly sql: Sql) {
    this.hay = this.existen();
  }

  private existen(): boolean {
    try {
      return this.filas("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('packs_ordenes','packs','packs_sorteos')")[0]?.n === 3;
    } catch {
      return false;
    }
  }

  /** Crea las tablas si faltan. Va antes de abrir la transacción que vende: si se deshace, las tablas quedan. */
  crear(): void {
    if (this.hay) return;
    for (const q of TABLAS) this.sql.exec(q);
    this.hay = true;
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  // ---------- la venta ----------

  /** El tope con que nace la orden de un pack. */
  anotarOrden(orden: string, sorteos: number): void {
    this.sql.exec("INSERT INTO packs_ordenes (orden, sorteos) VALUES (?, ?)", orden, sorteos);
  }

  /** El tope de la orden de un pack, o null si esa orden no es de un pack. */
  topeDe(orden: string): number | null {
    const f = this.hay ? this.filas("SELECT sorteos FROM packs_ordenes WHERE orden = ?", orden)[0] : undefined;
    return f ? Number(f.sorteos) : null;
  }

  /** El derecho con esta referencia es un pack. Otra vez lo mismo no cambia nada. */
  nacer(ref: string, orden: string, sorteos: number): void {
    this.sql.exec("INSERT OR IGNORE INTO packs (derecho, orden, sorteos) SELECT id, ?, ? FROM derechos WHERE ref = ?", orden, sorteos, ref);
  }

  // ---------- el tope ----------

  /** Los sorteos que le quedan a un pack, o null si ese derecho no es uno. */
  private lugarDe(derecho: number): number | null {
    const f = this.filas(`SELECT ${LUGAR} AS lugar FROM packs p WHERE p.derecho = ?`, derecho)[0];
    return f ? Math.max(0, Number(f.lugar)) : null;
  }

  /** El trozo de una consulta de `derechos` que deja afuera lo que vino de un pack. */
  sinPacks(): string {
    return this.hay ? " AND id NOT IN (SELECT derecho FROM packs)" : "";
  }

  /** Si ese evento lo abrió un pack: por ahí entra solo quien cierra con su huella. */
  abrio(evento: number): boolean {
    return this.hay && this.filas("SELECT 1 AS n FROM eventos e JOIN consumos c ON c.hash = e.abrio JOIN packs p ON p.derecho = c.derecho WHERE e.id = ? LIMIT 1", evento).length > 0;
  }

  /** Cuántos sorteos más entran en un evento por el tope de los packs que lo pagaron. null si no lo pagó ninguno, o si solo lo agrandó. */
  lugarEnElEvento(evento: number): number | null {
    if (!this.hay) return null;
    const abrieron = this.filas("SELECT c.derecho AS derecho FROM eventos e JOIN consumos c ON c.hash = e.abrio WHERE e.id = ?", evento).map((f) => Number(f.derecho));
    if (abrieron.length && abrieron.every((d) => this.lugarDe(d) === null)) return null;
    const suyos = this.filas(
      `SELECT ${LUGAR} AS lugar FROM packs p WHERE p.derecho IN (SELECT c.derecho FROM eventos_tandas t JOIN consumos c ON c.hash = t.hash WHERE t.evento = ?)`,
      evento,
    );
    return suyos.length ? suyos.reduce((n, f) => n + Math.max(0, Number(f.lugar)), 0) : null;
  }

  /**
   * Anota el sello en el pack que lo paga: el de su evento, o el que gastó él si va suelto. Con dos packs en el mismo evento, el primero
   * con lugar. Va después de anotar lo que gastó y su evento. Si no lo paga ningún pack, no hace nada.
   */
  anotar(hash: string, ahora: number): void {
    if (!this.hay) return;
    const gastaron = "SELECT ? UNION SELECT o.hash FROM eventos_tandas t JOIN eventos_tandas o ON o.evento = t.evento WHERE t.hash = ? AND t.evento > 0";
    this.ocupar(
      hash,
      this.filas(`SELECT DISTINCT p.derecho AS derecho FROM consumos c JOIN packs p ON p.derecho = c.derecho WHERE c.hash IN (${gastaron}) ORDER BY p.derecho`, hash, hash).map((f) => Number(f.derecho)),
      ahora,
    );
  }

  /** Los packs, entre estos derechos y los que ya gastó `dueno`. */
  delGasto(dueno: string, derechos: readonly number[]): number[] {
    if (!this.hay) return [];
    const ya = this.filas("SELECT derecho FROM consumos WHERE hash = ? ORDER BY derecho", dueno).map((f) => Number(f.derecho));
    return [...new Set([...ya, ...derechos])].filter((d) => this.lugarDe(d) !== null);
  }

  /**
   * Si un evento del contrato v3 quedó atado a sus packs: lo abrieron solo packs. `abrio`: cuántos sorteos gastó al abrirse. Son los primeros que se
   * anotaron, y los que siguen solo lo agrandaron. `derechos`: los de ahora, si se está abriendo.
   */
  atado(evento: string, abrio: number, derechos: readonly number[]): boolean {
    let falta = abrio;
    const ya = this.filas("SELECT derecho, cuantos FROM consumos WHERE hash = ? ORDER BY rowid", evento).filter((f) => {
      const entra = falta > 0;
      falta -= Number(f.cuantos);
      return entra;
    });
    return (ya.length ? ya.map((f) => Number(f.derecho)) : derechos).every((d) => this.lugarDe(d) !== null);
  }

  /** Si a alguno de estos packs le queda un sorteo. */
  tieneLugar(packs: readonly number[]): boolean {
    return packs.some((d) => (this.lugarDe(d) ?? 0) > 0);
  }

  /** El sello ocupa un sorteo del primero de estos packs que tenga lugar. */
  ocupar(hash: string, packs: readonly number[], ahora: number): void {
    const donde = packs.find((d) => (this.lugarDe(d) ?? 0) > 0);
    if (donde !== undefined) this.sql.exec("INSERT OR REPLACE INTO packs_sorteos (hash, derecho, ms) VALUES (?, ?, ?)", hash, donde, ahora);
    this.ajustar(packs);
  }

  /** El sello no hizo ningún sorteo: su lugar vuelve. Devuelve de qué pack era, para `ajustar` cuando vuelva también lo que gastó. */
  soltar(hash: string): number[] {
    if (!this.hay) return [];
    const suyos = this.filas("SELECT derecho FROM packs_sorteos WHERE hash = ?", hash).map((f) => Number(f.derecho));
    if (suyos.length) this.sql.exec("DELETE FROM packs_sorteos WHERE hash = ?", hash);
    this.ajustar(suyos);
    return suyos;
  }

  /**
   * Deja en cada pack tantos eventos como sorteos le quedan, sumando a `usados` lo que no entra. Va después de cada cosa que cambia lo que
   * gastó o lo que ocupa. Los derechos que no son packs no cambian.
   */
  ajustar(derechos: readonly number[]): void {
    if (!this.hay) return;
    for (const d of new Set(derechos)) {
      const f = this.filas(`SELECT d.sorteos AS eventos, d.usados AS usados, p.retirados AS retirados, ${LUGAR} AS lugar FROM packs p JOIN derechos d ON d.id = p.derecho WHERE p.derecho = ?`, d)[0];
      if (!f) continue;
      const gastados = Math.max(0, Number(f.usados) - Number(f.retirados));
      const retirados = Math.max(0, Number(f.eventos) - gastados - Math.max(0, Number(f.lugar)));
      if (retirados === Number(f.retirados)) continue;
      this.sql.exec("UPDATE packs SET retirados = ? WHERE derecho = ?", retirados, d);
      this.sql.exec("UPDATE derechos SET usados = ? WHERE id = ?", gastados + retirados, d);
    }
  }

  /** El evento de un pack vencido volvió en un derecho nuevo: lleva los sorteos que le quedaban al suyo. */
  heredar(de: number, ref: string): void {
    const lugar = this.hay ? this.lugarDe(de) : null;
    if (lugar === null) return;
    const orden = String(this.filas("SELECT orden FROM packs WHERE derecho = ?", de)[0]?.orden);
    this.nacer(ref, orden, Math.max(1, lugar));
    this.ajustar(this.filas("SELECT id FROM derechos WHERE ref = ?", ref).map((f) => Number(f.id)));
  }

  // ---------- lo que se ve ----------

  /** Los packs con algo sin usar que cumplen ese filtro de `derechos`, el que vence antes primero. El filtro lo arma `cupos.ts`. */
  conAlgo(donde: string, enlaces: readonly unknown[], ahora: number): LoDelPack[] {
    if (!this.hay) return [];
    return this.filas(
      `SELECT d.sorteos - d.usados AS eventos, d.vence AS vence, ${LUGAR} AS lugar FROM packs p JOIN derechos d ON d.id = p.derecho WHERE d.id IN (SELECT id FROM derechos WHERE ${donde} AND vence > ? AND usados < sorteos) ORDER BY d.vence, d.id`,
      ...enlaces,
      ahora,
    ).map((f) => ({ eventos: Number(f.eventos), sorteos: Number(f.lugar), vence: venceDe(f) }));
  }

  /** Lo que le queda a cada pack sin usar: qué producto es y qué parte, de 0 a 1. Para saber cuánto falta cumplir de lo vendido. */
  sinUsar(): Array<{ producto: string; parte: number }> {
    if (!this.hay) return [];
    return this.filas(
      `SELECT COALESCE(o.producto, '') AS producto, p.sorteos AS sorteos, ${LUGAR} AS lugar FROM packs p JOIN derechos d ON d.id = p.derecho LEFT JOIN ordenes o ON o.id = p.orden WHERE p.quitado IS NULL AND d.usados < d.sorteos AND ${LUGAR} > 0`,
    ).map((f) => ({ producto: String(f.producto), parte: Number(f.lugar) / Math.max(1, Number(f.sorteos)) }));
  }

  /** Lo que queda del pack que dio una orden, o null si todavía no dio ninguno. */
  deLaOrden(orden: string): LoDelPack | null {
    if (!this.hay) return null;
    const f = this.filas(`SELECT d.sorteos - d.usados AS eventos, d.vence AS vence, ${LUGAR} AS lugar FROM packs p JOIN derechos d ON d.id = p.derecho WHERE p.orden = ? ORDER BY p.derecho LIMIT 1`, orden)[0];
    return f ? { eventos: Number(f.eventos), sorteos: Math.max(0, Number(f.lugar)), vence: venceDe(f) } : null;
  }

  /**
   * Quita el pack que dio una orden, para devolver lo pagado: queda en cero y vencido. Solo si nadie usó nada de él y no pasaron los 7 días
   * desde que se dio. Otra vez es `repetido`. `ref` es lo que lo explica, y queda guardado. Sin abrir transacción: quien llama ya está adentro.
   */
  quitar(orden: string, ref: string, ahora: number): Quitado {
    const f = this.hay
      ? this.filas("SELECT d.id AS id, d.sorteos AS eventos, d.usados AS usados, d.creado AS creado FROM packs p JOIN derechos d ON d.id = p.derecho WHERE p.orden = ? ORDER BY p.derecho LIMIT 1", orden)[0]
      : undefined;
    if (!f) return { ok: false, motivo: "sin-pack" };
    if (Number(f.eventos) === 0) return { ok: true, repetido: true };
    const id = Number(f.id);
    const ocupados = this.filas("SELECT 1 AS n FROM packs_sorteos WHERE derecho = ? LIMIT 1", id).length > 0;
    if (ocupados || Number(f.usados) > 0) return { ok: false, motivo: "usado" };
    if (ahora - Number(f.creado) > DEVOLVER_HASTA_MS) return { ok: false, motivo: "fuera-de-plazo" };
    this.sql.exec("UPDATE derechos SET sorteos = 0, vence = MIN(vence, ?) WHERE id = ? AND usados = 0", ahora, id);
    this.sql.exec("UPDATE packs SET quitado = ? WHERE derecho = ?", ref, id);
    return { ok: true, repetido: false };
  }

  /** Las tablas para el exporte, o nada si nunca se vendió un pack. */
  exportar(): Record<string, Array<Record<string, unknown>>> {
    if (!this.hay) return {};
    return {
      packs: this.filas("SELECT * FROM packs ORDER BY derecho"),
      packs_ordenes: this.filas("SELECT * FROM packs_ordenes ORDER BY orden"),
      packs_sorteos: this.filas("SELECT * FROM packs_sorteos ORDER BY ms, hash"),
    };
  }
}
