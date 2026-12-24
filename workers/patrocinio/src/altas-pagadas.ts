/**
 * El evento pagado que respalda cada cuenta de premio (`ALTAS_PREMIO_SOLO_EMPRESA`, apagada por defecto). Prendida, el alta de quien
 * ganó (`altas-premio.ts`) pide que detrás de ese sorteo haya un evento pagado de quien organiza: su fila `campana:<evento>` en
 * `derechos`. Cada evento da como mucho `ALTAS_POR_EVENTO` cuentas.
 *
 * Qué eventos pueden pagar las cuentas de un sorteo, todos los que haya y no solo el primero:
 *  1. El que ya usó ese mismo sorteo con otra persona que ganó.
 *  2. El que pagó su sello: lo dice `consumos`, también si lo pagó otra tanda de la misma noche (`eventos_tandas`) o si el sorteo
 *     volvió en un derecho nuevo (`devuelto:<sello>:<derecho>`).
 *  3. Los de esa cuenta que valían cuando se selló, sin contar los que se devolvieron. Hace falta porque el sello de una campaña puede
 *     entrar gratis en la noche que ya estaba abierta, o gastar un sorteo que sobró de otra, y entonces no gasta lo suyo.
 *
 * Entre varios va primero el que ya usó ese sorteo, después el que todavía no es de otro sorteo y después el que menos cuentas dio. Si
 * todos los suyos están llenos pero otro sorteo ocupa un lugar que podría salir de otro evento con lugar, esa cuenta se pasa: solo se
 * rechaza cuando de verdad no queda lugar en ninguno. Un mismo sorteo nunca da más de `ALTAS_POR_EVENTO`, aunque haya varios eventos: el
 * lugar de los otros queda para sus propios sorteos.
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

/** Una cuenta ya dada, con el sorteo que la respalda. */
interface CuentaDada extends SorteoConSello {
  puesto: number;
}

/** El evento que paga una cuenta y, si hizo falta hacerle lugar, las cuentas de otros sorteos que pasan antes a otro evento. */
export interface LugarEnUnEvento {
  evento: string;
  pasan: Array<{ cuenta: CuentaDada; a: string }>;
}

/** El evento que paga esta cuenta, o por qué no hay: ninguno (`sin-evento`) o ya no queda lugar en los suyos (`evento-lleno`). */
export type EventoDelAlta = ({ ok: true } & LugarEnUnEvento) | { ok: false; motivo: "sin-evento" | "evento-lleno" };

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

  /** Qué evento paga la cuenta de quien ganó en ese sorteo. Solo lee: lo que haya que pasar de evento lo escribe `anotar`. */
  eventoPara(p: SorteoConSello): EventoDelAlta {
    const suyos = this.losDelSorteo(p);
    if (suyos.length === 0) return { ok: false, motivo: "sin-evento" };
    const delSorteo = Number(this.filas("SELECT COUNT(*) AS n FROM altas_premio_evento WHERE contrato = ? AND sorteo = ?", p.contrato, p.sorteo)[0]?.n ?? 0);
    const lugar = delSorteo < ALTAS_POR_EVENTO ? this.lugarEn(this.enOrden(p, suyos)) : null;
    return lugar ? { ok: true, ...lugar } : { ok: false, motivo: "evento-lleno" };
  }

  /** Anota la cuenta dada, y antes pasa las que le hicieron lugar, en la misma transacción que la escribe. */
  anotar(p: { contrato: string; sorteo: string; puesto: number }, lugar: LugarEnUnEvento, ahora: number): void {
    for (const { cuenta, a } of lugar.pasan) {
      this.sql.exec("UPDATE altas_premio_evento SET evento = ? WHERE contrato = ? AND sorteo = ? AND puesto = ?", a, cuenta.contrato, cuenta.sorteo, cuenta.puesto);
    }
    this.sql.exec("INSERT INTO altas_premio_evento (contrato, sorteo, puesto, evento, ms) VALUES (?, ?, ?, ?, ?)", p.contrato, p.sorteo, p.puesto, lugar.evento, ahora);
  }

  /** Las filas guardadas, para el exporte. También con la llave apagada: si la tabla nunca se creó, ninguna, y no la crea. */
  static guardadas(sql: Sql): Array<Record<string, unknown>> {
    if (sql.exec("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'altas_premio_evento'").toArray().length === 0) return [];
    return sql.exec("SELECT * FROM altas_premio_evento ORDER BY ms, contrato, sorteo, puesto").toArray();
  }

  /** Todos los eventos que pueden pagar una cuenta de ese sorteo, sin repetir. */
  private losDelSorteo(p: SorteoConSello): string[] {
    const usados = this.filas("SELECT DISTINCT evento FROM altas_premio_evento WHERE contrato = ? AND sorteo = ? ORDER BY evento", p.contrato, p.sorteo).map((f) => String(f.evento));
    return [...new Set([...usados, ...this.losQuePagaronElSello(p.sello), ...this.losQueValian(p)])];
  }

  /** Primero el que ya usó ese sorteo, después el que no es de otro, después el que menos cuentas dio. Lo demás queda como estaba. */
  private enOrden(p: SorteoConSello, eventos: readonly string[]): string[] {
    const usado = (evento: string) => this.filas("SELECT 1 AS n FROM altas_premio_evento WHERE evento = ? AND contrato = ? AND sorteo = ? LIMIT 1", evento, p.contrato, p.sorteo).length > 0;
    return eventos
      .map((evento) => ({ evento, usado: usado(evento) ? 0 : 1, deOtro: this.esDeOtroSorteo(evento, p) ? 1 : 0, dadas: this.dadas(evento) }))
      .sort((a, b) => a.usado - b.usado || a.deOtro - b.deOtro || a.dadas - b.dadas)
      .map((x) => x.evento);
  }

  /** Si ese evento ya es de otro sorteo: el primero que gastó de él, o uno que ya le sacó una cuenta. */
  private esDeOtroSorteo(evento: string, p: SorteoConSello): boolean {
    const primero = this.filas("SELECT c.hash AS hash FROM derechos d JOIN consumos c ON c.derecho = d.id WHERE d.ref = ? ORDER BY c.rowid LIMIT 1", `${REF_CAMPANA}${evento}`)[0];
    if (primero && primero.hash !== p.sello) return true;
    return this.filas("SELECT 1 AS n FROM altas_premio_evento WHERE evento = ? AND NOT (contrato = ? AND sorteo = ?) LIMIT 1", evento, p.contrato, p.sorteo).length > 0;
  }

  /**
   * El primer evento de la lista con lugar. Si todos están llenos, busca a quién pasar: una cuenta de otro sorteo que también podría
   * salir de un evento con lugar, y así hasta encontrar uno. null si no hay lugar de ninguna forma. Cada evento se mira una sola vez.
   */
  private lugarEn(eventos: readonly string[]): LugarEnUnEvento | null {
    interface Paso {
      evento: string;
      desde: { paso: Paso; cuenta: CuentaDada } | null;
    }
    const vistos = new Set(eventos);
    const cola: Paso[] = eventos.map((evento) => ({ evento, desde: null }));
    for (let i = 0; i < cola.length; i++) {
      const paso = cola[i] as Paso;
      if (this.dadas(paso.evento) < ALTAS_POR_EVENTO) {
        const pasan: LugarEnUnEvento["pasan"] = [];
        let actual = paso;
        for (; actual.desde; actual = actual.desde.paso) pasan.push({ cuenta: actual.desde.cuenta, a: actual.evento });
        return { evento: actual.evento, pasan };
      }
      for (const cuenta of this.unaPorSorteo(paso.evento)) {
        for (const otro of this.losDelSorteo(cuenta)) {
          if (vistos.has(otro)) continue;
          vistos.add(otro);
          cola.push({ evento: otro, desde: { paso, cuenta } });
        }
      }
    }
    return null;
  }

  /** Una de las cuentas que dio ese evento por cada sorteo, con lo que hace falta para saber qué otros eventos la pueden pagar. */
  private unaPorSorteo(evento: string): CuentaDada[] {
    return this.filas(
      "SELECT a.contrato AS contrato, a.sorteo AS sorteo, a.organizador AS organizador, a.sello AS sello, MIN(a.puesto) AS puesto FROM altas_premio_evento e JOIN altas_premio a ON a.contrato = e.contrato AND a.sorteo = e.sorteo AND a.puesto = e.puesto WHERE e.evento = ? GROUP BY a.contrato, a.sorteo, a.organizador, a.sello ORDER BY a.contrato, a.sorteo",
      evento,
    ).map((f) => ({ contrato: String(f.contrato), sorteo: String(f.sorteo), organizador: String(f.organizador), sello: String(f.sello), puesto: Number(f.puesto) }));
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
