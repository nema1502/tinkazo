/**
 * El evento pagado que respalda cada cuenta de premio (`ALTAS_PREMIO_SOLO_EMPRESA`, apagada por defecto). Prendida, el alta de quien
 * ganó (`altas-premio.ts`) pide que detrás de ese sorteo haya un evento pagado de quien organiza: su fila `campana:<evento>` en
 * `derechos`. Cada evento da como mucho `ALTAS_POR_EVENTO` cuentas.
 *
 * Qué evento es el de un sorteo, en este orden:
 *  1. El que ya usó ese mismo sorteo con otra persona que ganó: un sorteo nunca se reparte entre dos eventos.
 *  2. El que pagó su sello: lo dice `consumos`, también si lo pagó otra tanda de la misma noche (`eventos_tandas`) o si el sorteo
 *     volvió en un derecho nuevo (`devuelto:<sello>:<derecho>`).
 *  3. Uno de esa cuenta que valía cuando se selló, sin contar los que se devolvieron. Hace falta porque el sello de una campaña puede
 *     entrar gratis en la noche que ya estaba abierta, y entonces no gasta lo suyo. Entre varios, el que menos cuentas dio.
 *
 * La vigencia se mira a la hora del sello y no a la del pedido: quien ganó en un evento pagado recibe su cuenta aunque el evento haya
 * vencido ayer, y un sorteo sellado después de que venció no recibe ninguna.
 *
 * Guarda una fila por cuenta dada en su propia tabla, que se crea solo con la llave prendida y con su propio try/catch, como las
 * otras que se sumaron después. Todo es síncrono y corre en la transacción de `AltasPorPremio.admitir`: dos pedidos a la vez no pasan
 * el tope.
 */
import { REF_CAMPANA } from "./altas";
import type { Sql } from "./cupos";

/** Las cuentas de premio que da un mismo evento pagado, como mucho: los premios en dólares que puede llevar. */
export const ALTAS_POR_EVENTO = 8;
/** Cuántas devoluciones seguidas de un mismo sorteo se siguen hasta su evento. */
const DEVOLUCIONES_SEGUIDAS = 10;

const CREACIONES = [
  "CREATE TABLE IF NOT EXISTS altas_premio_evento (contrato TEXT NOT NULL, sorteo TEXT NOT NULL, puesto INTEGER NOT NULL, evento TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (contrato, sorteo, puesto))",
  "CREATE INDEX IF NOT EXISTS altas_premio_evento_evento ON altas_premio_evento (evento)",
];

/** El sorteo de quien ganó, con el sello del portero que lo respalda. */
export interface SorteoConSello {
  contrato: string;
  sorteo: string;
  organizador: string;
  sello: string;
}

/** El evento que paga esta cuenta, o por qué no hay: ninguno (`sin-evento`) o el suyo ya dio todas las que podía (`evento-lleno`). */
export type EventoDelAlta = { ok: true; evento: string } | { ok: false; motivo: "sin-evento" | "evento-lleno" };

export class AltasPagadas {
  private creada = true;

  constructor(private readonly sql: Sql) {
    try {
      for (const consulta of CREACIONES) this.sql.exec(consulta);
    } catch {
      this.creada = false;
    }
  }

  /** Si la tabla está: sin ella no se puede contar, y con la llave prendida la ruta queda apagada. */
  disponible(): boolean {
    return this.creada;
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  /** Cuántas cuentas de premio dio ya ese evento. */
  dadas(evento: string): number {
    return Number(this.filas("SELECT COUNT(*) AS n FROM altas_premio_evento WHERE evento = ?", evento)[0]?.n ?? 0);
  }

  /** Qué evento paga la cuenta de quien ganó en ese sorteo. Solo lee. */
  eventoPara(p: SorteoConSello): EventoDelAlta {
    const suyo = this.delMismoSorteo(p) ?? this.elDeMenos(this.losQuePagaronElSello(p.sello)) ?? this.elDeMenos(this.losQueValian(p));
    if (suyo === null) return { ok: false, motivo: "sin-evento" };
    return this.dadas(suyo) < ALTAS_POR_EVENTO ? { ok: true, evento: suyo } : { ok: false, motivo: "evento-lleno" };
  }

  /** Anota la cuenta dada, en la misma transacción que la escribe. */
  anotar(p: { contrato: string; sorteo: string; puesto: number }, evento: string, ahora: number): void {
    this.sql.exec("INSERT INTO altas_premio_evento (contrato, sorteo, puesto, evento, ms) VALUES (?, ?, ?, ?, ?)", p.contrato, p.sorteo, p.puesto, evento, ahora);
  }

  exportar(): { altas_premio_evento: Array<Record<string, unknown>> } {
    return { altas_premio_evento: this.filas("SELECT * FROM altas_premio_evento ORDER BY ms, contrato, sorteo, puesto") };
  }

  private delMismoSorteo(p: SorteoConSello): string | null {
    const f = this.filas("SELECT evento FROM altas_premio_evento WHERE contrato = ? AND sorteo = ? LIMIT 1", p.contrato, p.sorteo)[0];
    return f ? String(f.evento) : null;
  }

  /** De estos eventos, el que menos cuentas dio. Con la misma cantidad, el primero. null si no hay ninguno. */
  private elDeMenos(eventos: readonly string[]): string | null {
    let mejor: { evento: string; dadas: number } | null = null;
    for (const evento of eventos) {
      const dadas = this.dadas(evento);
      if (mejor === null || dadas < mejor.dadas) mejor = { evento, dadas };
    }
    return mejor?.evento ?? null;
  }

  /** Los eventos de donde salió lo que gastó ese sello, o lo que gastaron las otras tandas de su misma noche. */
  private losQuePagaronElSello(sello: string): string[] {
    const suyos = this.eventosDe(this.filas("SELECT derecho FROM consumos WHERE hash = ? ORDER BY derecho", sello));
    if (suyos.length > 0) return suyos;
    try {
      return this.eventosDe(
        this.filas(
          "SELECT DISTINCT c.derecho AS derecho FROM eventos_tandas t JOIN eventos_tandas o ON o.evento = t.evento JOIN consumos c ON c.hash = o.hash WHERE t.hash = ? AND t.evento > 0 ORDER BY c.derecho",
          sello,
        ),
      );
    } catch {
      // Sin las tablas de los eventos cada sello gasta lo suyo: queda lo que valía al sellar.
      return [];
    }
  }

  private eventosDe(consumos: Array<Record<string, unknown>>): string[] {
    const eventos = consumos.map((c) => this.eventoDelDerecho(Number(c.derecho))).filter((e): e is string => e !== null);
    return [...new Set(eventos)];
  }

  /** El evento de un derecho de campaña, siguiendo el rastro si es el de un sorteo que volvió. null si no es de una campaña. */
  private eventoDelDerecho(id: number): string | null {
    let derecho = id;
    for (let vuelta = 0; vuelta <= DEVOLUCIONES_SEGUIDAS; vuelta++) {
      const f = this.filas("SELECT ref FROM derechos WHERE id = ? AND origen = 'campana'", derecho)[0];
      if (!f) return null;
      const ref = String(f.ref);
      if (ref.startsWith(REF_CAMPANA)) return ref.slice(REF_CAMPANA.length);
      const devuelto = /^devuelto:[^:]*:(\d+)$/.exec(ref);
      if (!devuelto) return null;
      derecho = Number(devuelto[1]);
    }
    return null;
  }

  /** Los eventos pagados de esa cuenta que valían a la hora del sello, sin los devueltos: primero el que vencía antes. */
  private losQueValian(p: SorteoConSello): string[] {
    return this.filas(
      "SELECT d.ref AS ref FROM derechos d JOIN sellos_portero s ON s.hash = ? WHERE d.cuenta = ? AND d.origen = 'campana' AND d.ref >= 'campana:' AND d.ref < 'campana;' AND d.creado <= s.ms AND d.vence > s.ms AND substr(d.ref, 9) NOT IN (SELECT evento FROM campanas_devueltas) ORDER BY d.vence, d.id",
      p.sello,
      p.organizador,
    ).map((f) => String(f.ref).slice(REF_CAMPANA.length));
  }
}
