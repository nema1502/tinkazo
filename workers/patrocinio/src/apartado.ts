/**
 * Lo que se aparta para quien pagó su evento (`APARTAR_PAGADO`, apagada por defecto): créditos del proveedor y una bolsa de red propia.
 * Con ella, lo gratis usa solo lo que sobra y lo pagado puede usar lo apartado.
 *
 * Los créditos no se guardan en ningún contador: se calculan cada vez de los derechos vivos, de sus sellos y de los pagos de premios.
 * Por eso no se aparta nada dos veces, y nada queda apartado para siempre aunque el servicio se corte a la mitad:
 *  - Un evento pagado sin usar aparta lo suyo entero, hasta que se usa, se devuelve o vence.
 *  - Usado, aparta la parte de los cierres de lista que le quedan por el proveedor, mientras dura (12 horas). Y nunca menos que una firma
 *    hasta que se graba el sorteo de su última lista.
 *  - Cada premio en dólares anunciado aparta lo suyo desde el pago hasta que se manda, o hasta que pasan `DIAS_DEL_PREMIO` del sorteo.
 *
 * De qué son: `campana` es el evento de una empresa, y `paquete` y `alta`, los que alguien compró para su gente. Todo lo demás es gratis.
 *
 * Tiene tres tablas propias, que se crean solo con la llave prendida y con su propio try/catch: `apartados`, los premios y los cierres de
 * cada evento de empresa, `sellos_empresa`, qué transacciones salen de la bolsa de red de los eventos pagados, y `envios_empresa`, de qué
 * evento es cada premio que mandó su panel. Lo pagado antes de prenderla no tiene fila en `apartados` y conserva sus cierres de siempre.
 *
 * Es síncrono, como `cupos.ts`: mirar y escribir son una sola jugada, y dos pedidos a la vez no usan lo mismo apartado.
 */
import umbralesDeRed from "../../../src/stellar/red-umbrales.json";
import { INCLUSION_BUMP_STROOPS, MARGEN_RECURSOS_STROOPS, type ReglaDeApartar, TECHO_ORGANIZADORA_DIAS } from "./config";
import type { Sql } from "./cupos";
import { EVENTO_MS, TANDAS_CON_LLAVE } from "./eventos";

/** Lo que el piso guarda siempre, en créditos del proveedor, encima de lo prometido y de lo apartado. */
export const PISO_BASE = 300;
/** Los días que tiene quien ganó para abrir su premio, desde el sorteo. */
export const DIAS_DEL_PREMIO = 7;
/** El ajuste en caliente de la bolsa de red de los eventos pagados, en stroops. */
export const AJUSTE_TOPE_EMPRESA = "tope_empresa_stroops";

/**
 * Lo que reserva un cierre de lista de un evento de empresa con la red en lo más caro que se paga (`topeEventoPagadoXlm`), en stroops: el
 * sello con sus márgenes (los de `Portero.techoDeRecursos`) y otro tanto para su sorteo.
 */
export const CIERRE_CARO = 2 * (Math.ceil(1.5 * umbralesDeRed.mainnet.topeEventoPagadoXlm * 10_000_000) + MARGEN_RECURSOS_STROOPS + 2 * INCLUSION_BUMP_STROOPS);

const DIA_MS = 86_400_000;
/** Lo más lejos que puede quedar el sorteo de un evento recién pagado: los días que como mucho vale su acceso (`TECHO_ORGANIZADORA_DIAS`). */
const SORTEO_MAS_LEJOS_MS = TECHO_ORGANIZADORA_DIAS * DIA_MS;
/** El prefijo del `ref` de un evento de empresa: el mismo `REF_CAMPANA` de `altas.ts`, que no se importa para no dar la vuelta. */
const REF_CAMPANA = "campana:";
const VIVOS = "('reservado','enviado','ok')";
/** Cuántas devoluciones seguidas de un mismo evento se siguen hasta su pago. */
const DEVOLUCIONES_SEGUIDAS = 10;

/** De qué origen puede salir un sello: lo pagado, o solo lo de una empresa. */
export type SoloDe = "pagado" | "empresa";
/** Quién pagó lo que usa un sello por el proveedor: una empresa, alguien para su gente o nadie. */
export type QuienPaga = "empresa" | "gente" | "nadie";
const DE_LA_GENTE = "('paquete','alta')";
/** Los orígenes que alguien pagó, como lista de SQL. */
export const DE_PAGO = "('campana','paquete','alta')";
const ORIGENES: Readonly<Record<SoloDe, string>> = { pagado: DE_PAGO, empresa: "('campana')" };
/** El filtro de `derechos` de un sello que solo puede salir de lo pagado, o nada. */
export const soloDe = (solo: SoloDe | undefined, d = ""): string => (solo ? ` AND ${d}origen IN ${ORIGENES[solo]}` : "");

/** Los créditos apartados ahora: los de los eventos de empresa, los de sus premios y los de los eventos que compró la gente. */
export interface CreditosApartados {
  eventos: number;
  premios: number;
  gente: number;
  total: number;
}

/** El saldo del proveedor, como lo da `Pollar.creditos`. */
export type SaldoDeCreditos =
  /** `viejo`: el proveedor no contesta hace rato y es el último que se supo. */
  { ok: true; disponibles: number; leido: number; viejo?: boolean } | { ok: false };

/**
 * Los sellos de los eventos que pagó un derecho, como subconsulta: los que lo gastaron y los demás de esos mismos eventos. `derecho` es una
 * columna, o `?`, que aparece dos veces.
 */
const sellosDe = (derecho: string): string =>
  [
    `(SELECT c.hash FROM consumos c WHERE c.derecho = ${derecho} UNION SELECT o.hash FROM consumos c`,
    `JOIN eventos_tandas t ON t.hash = c.hash AND t.evento > 0 JOIN eventos_tandas o ON o.evento = t.evento WHERE c.derecho = ${derecho})`,
  ].join(" ");

export class Apartado {
  private creadas = true;
  /** El filtro de los derechos que paga el proveedor. Los de una persona de la llave los paga la cuenta de Tinkazo y no le cuestan créditos. */
  private readonly delProveedor: string;

  constructor(
    private readonly sql: Sql,
    readonly regla: ReglaDeApartar,
  ) {
    this.delProveedor = this.filas("PRAGMA table_info(derechos)").some((f) => f.name === "pagador") ? " AND COALESCE(pagador, 'proveedor') = 'proveedor'" : "";
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS apartados (evento TEXT PRIMARY KEY, premios INTEGER, cierres INTEGER NOT NULL, sorteo INTEGER, ms INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS sellos_empresa (hash TEXT PRIMARY KEY, ms INTEGER NOT NULL)");
      this.sql.exec("CREATE TABLE IF NOT EXISTS envios_empresa (hash TEXT PRIMARY KEY, evento TEXT NOT NULL, ms INTEGER NOT NULL)");
      this.sql.exec("CREATE INDEX IF NOT EXISTS envios_empresa_evento ON envios_empresa (evento)");
      // Lo apartado busca los sellos de cada derecho en cada pregunta: sin este índice recorrería todos los que hubo.
      this.sql.exec("CREATE INDEX IF NOT EXISTS consumos_derecho ON consumos (derecho)");
    } catch {
      this.creadas = false;
    }
  }

  /** Si las tablas están: sin ellas no se puede apartar bien, y el servicio sigue como con la llave apagada. */
  listo(): boolean {
    return this.creadas;
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  /**
   * Anota un evento de empresa recién pagado, con sus premios en dólares (null si quien avisa no los dijo). Otra vez el mismo evento no
   * suma otro: quedan los premios de la vez que anunció más, porque se puede volver a activar con más, o pasar de un premio en mano a
   * dólares. `nuevo`: su acceso se dio ahora. Uno de antes conserva lo suyo y no se anota. `sorteo`: cuándo se sortea, si la sala lo dijo. Si
   * quien organiza lo corre, queda la hora más tarde: los días para abrir el premio cuentan desde ahí. Una fecha más lejos que lo que vale el
   * acceso se toma como mal escrita.
   */
  anotar(evento: string, premios: number | null, nuevo: boolean, ahora: number, sorteo?: number): void {
    const fecha = sorteo !== undefined && sorteo <= ahora + SORTEO_MAS_LEJOS_MS ? sorteo : null;
    if (nuevo) this.sql.exec("INSERT OR IGNORE INTO apartados (evento, premios, cierres, sorteo, ms) VALUES (?, ?, ?, ?, ?)", evento, premios, this.regla.cierres, fecha, ahora);
    else if (premios !== null) this.sql.exec("UPDATE apartados SET premios = MAX(COALESCE(premios, 0), ?) WHERE evento = ?", premios, evento);
    if (!nuevo && fecha !== null) this.sql.exec("UPDATE apartados SET sorteo = MAX(COALESCE(sorteo, 0), ?) WHERE evento = ?", fecha, evento);
  }

  /**
   * Anota que ese pago es un premio de ese evento, como lo dijo el panel que lo mandó. Nunca lanza: el pago ya está reservado, y sin esto
   * solo se suelta más tarde, al pasar los días.
   */
  anotarEnvio(hash: string, evento: string, ahora: number): void {
    try {
      this.sql.exec("INSERT OR IGNORE INTO envios_empresa (hash, evento, ms) VALUES (?, ?, ?)", hash, evento, ahora);
    } catch {
      // Lo apartado vence solo.
    }
  }

  /** Cuántos cierres de lista por el proveedor da el derecho de una empresa: los de su pago, también si volvió en uno nuevo. */
  cierresDe(derecho: number): number {
    let id = derecho;
    for (let vuelta = 0; vuelta <= DEVOLUCIONES_SEGUIDAS; vuelta++) {
      const ref = String(this.filas("SELECT ref FROM derechos WHERE id = ?", id)[0]?.ref ?? "");
      if (ref.startsWith(REF_CAMPANA)) return Number(this.filas("SELECT cierres FROM apartados WHERE evento = ?", ref.slice(REF_CAMPANA.length))[0]?.cierres ?? TANDAS_CON_LLAVE);
      const antes = /^devuelto:[^:]*:(\d+)$/.exec(ref);
      if (!antes) break;
      id = Number(antes[1]);
    }
    return TANDAS_CON_LLAVE;
  }

  // ---------- los créditos del proveedor ----------

  creditos(ahora: number): CreditosApartados {
    const eventos = this.deLosEventos("empresa", this.regla.evento, ahora);
    const gente = this.deLosEventos("gente", this.regla.gente, ahora);
    const premios = this.premiosSinMandar(ahora).reduce((n, p) => n + p.quedan, 0) * this.regla.premio;
    return { eventos, premios, gente, total: eventos + premios + gente };
  }

  /** Lo apartado para los premios sin mandar de una cuenta: es lo que puede usar la cuenta nueva de quien ganó en su evento. */
  premiosDe(cuenta: string, ahora: number): number {
    return this.premiosSinMandar(ahora, cuenta).reduce((n, p) => n + p.quedan, 0) * this.regla.premio;
  }

  /**
   * Lo que apartan los eventos de una empresa o los de la gente: enteros los que no se usaron, y de los abiertos, los cierres que les quedan.
   * Con su última lista sin sortear, al menos la firma que graba ese sorteo.
   */
  private deLosEventos(de: "empresa" | "gente", cadaUno: number, ahora: number): number {
    return this.sinUsar(ahora, de) * cadaUno + this.abiertos(de, ahora).reduce((n, a) => n + Math.max(a.porSortear ? this.regla.firma : 0, Math.ceil((cadaUno * a.quedan) / a.max)), 0);
  }

  /**
   * Los créditos de lo que todavía entra en los eventos gratis que ya empezaron. No es de quien pagó y no va en `creditos`: se guarda antes
   * de dejar abrir otro gratis, porque al que ya empezó no se lo corta en medio de su noche.
   */
  private gratisEnCurso(ahora: number): number {
    return this.abiertos("gratis", ahora).reduce((n, a) => n + a.quedan, 0) * this.regla.firma;
  }

  /** Cuántos eventos de empresa no cerraron todavía ninguna lista: los que no se usaron, y los que solo tienen sellos que fallaron en la red. */
  sinCerrar(ahora: number): number {
    return this.sinUsar(ahora) + this.abiertos("empresa", ahora).filter((a) => !a.cerro).length;
  }

  /** Si ese evento ya cerró alguna lista, o la está cerrando. Un sello que falló en la red no cuenta. */
  cerro(evento: number): boolean {
    return this.filas(`SELECT 1 AS n FROM eventos_tandas t JOIN uso u ON u.hash = t.hash WHERE t.evento = ? AND u.estado IN ${VIVOS} LIMIT 1`, evento).length > 0;
  }

  /** Los cierres de lista que pueden pedir los eventos de empresa vendidos: el primero de cada uno sin usar, y los que les quedan a los que ya empezaron. */
  cierresVendidos(ahora: number): number {
    return this.sinUsar(ahora) + this.abiertos("empresa", ahora).reduce((n, a) => n + a.quedan, 0);
  }

  /** Cuántos eventos pagados no se usaron todavía. */
  sinUsar(ahora: number, de: "empresa" | "gente" = "empresa"): number {
    const origenes = de === "empresa" ? ORIGENES.empresa : DE_LA_GENTE;
    return Number(this.filas(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE origen IN ${origenes} AND vence > ? AND usados < sorteos${this.delProveedor}`, ahora)[0]?.n ?? 0);
  }

  /**
   * Los eventos en curso que pagó una empresa, o la gente, con los cierres por el proveedor que les quedan. Uno con más de 50 premios puede
   * gastar de los dos: es de la empresa, y se cuenta una sola vez. `gratis`: los que no pagó nadie y se abrieron por el proveedor. `cerro`: si
   * alguna lista suya quedó sellada o está por entrar, también con la llave. `porSortear`: si la última que cerró por el proveedor todavía
   * no tiene su sorteo.
   */
  private abiertos(de: "empresa" | "gente" | "gratis", ahora: number): Array<{ quedan: number; max: number; cerro: boolean; porSortear: boolean }> {
    const pagadosPor = (origenes: string): string =>
      [
        "(SELECT t.evento FROM eventos_tandas t JOIN consumos c ON c.hash = t.hash JOIN derechos d ON d.id = c.derecho",
        `WHERE d.origen IN ${origenes}${this.delProveedor} AND NOT (substr(d.ref, 1, 8) = 'campana:' AND substr(d.ref, 9) IN (SELECT evento FROM campanas_devueltas)))`,
      ].join(" ");
    try {
      return this.filas(
        [
          "SELECT e.max_sin_llave AS max, (SELECT COUNT(*) FROM eventos_tandas t JOIN uso u ON u.hash = t.hash WHERE t.evento = e.id AND t.llave = 0 AND t.cortesia = 0",
          `AND u.estado IN ${VIVOS}) AS usados, EXISTS (SELECT 1 FROM eventos_tandas t JOIN uso u ON u.hash = t.hash WHERE t.evento = e.id AND u.estado IN ${VIVOS}) AS cerro,`,
          "COALESCE((SELECT r.usada IS NULL FROM eventos_tandas t JOIN uso u ON u.hash = t.hash JOIN reserva r ON r.hash = t.hash WHERE t.evento = e.id AND t.llave = 0",
          `AND u.estado IN ${VIVOS} ORDER BY t.ms DESC, t.rowid DESC LIMIT 1), 0) AS por_sortear`,
          "FROM eventos e WHERE e.inicio > ?",
          de === "empresa"
            ? `AND e.id IN ${pagadosPor(ORIGENES.empresa)}`
            : de === "gente"
              ? `AND e.id IN ${pagadosPor(DE_LA_GENTE)} AND e.id NOT IN ${pagadosPor(ORIGENES.empresa)}`
              : `AND e.llave = 0 AND e.id NOT IN ${pagadosPor(DE_PAGO)}`,
        ].join(" "),
        ahora - EVENTO_MS,
      ).map((f) => ({ quedan: Math.max(0, Number(f.max) - Number(f.usados)), max: Math.max(1, Number(f.max)), cerro: Number(f.cerro) > 0, porSortear: Number(f.por_sortear) > 0 }));
    } catch {
      // Sin las tablas de los eventos, cada sello gasta lo suyo: no queda ninguno a medias.
      return [];
    }
  }

  /**
   * Los premios en dólares anunciados que todavía no se mandaron, evento por evento. Un evento sin sellar vale hasta que vence, y uno que sí
   * se selló antes de vencer dura como mucho lo de su noche: lo de más atrás no cuenta.
   *
   * Los días corren desde el último sello de las campañas de esa cuenta, o desde la fecha del sorteo si es después: el evento se pudo gastar
   * antes en una prueba. No empiezan mientras le quede una sin usar: el servicio no sabe de
   * qué campaña es cada sello, y con dos pagadas la que se hace primero puede gastar el evento de la otra. Un sorteo que volvió en otro
   * derecho (`devuelto:`) sigue siendo de la misma campaña.
   */
  private premiosSinMandar(ahora: number, cuenta: string | null = null): Array<{ quedan: number }> {
    const plazo = DIAS_DEL_PREMIO * DIA_MS;
    const volvieron = this.devueltos();
    const eventos = this.filas(
      [
        "SELECT d.id AS id, d.cuenta AS cuenta, d.vence AS vence, a.evento AS evento, a.premios AS premios, COALESCE(a.sorteo, 0) AS sorteo,",
        `(SELECT MAX(u.creado) FROM uso u WHERE u.estado IN ${VIVOS} AND u.hash IN ${sellosDe("d.id")}) AS ultimo`,
        "FROM apartados a JOIN derechos d ON d.ref = 'campana:' || a.evento",
        "WHERE d.vence > ? AND a.evento NOT IN (SELECT evento FROM campanas_devueltas)",
        cuenta === null ? "" : "AND d.cuenta = ?",
      ].join(" "),
      // Cada vuelta en otro derecho lo estira hasta un día.
      ahora - plazo - EVENTO_MS - (volvieron.size ? DEVOLUCIONES_SEGUIDAS * DIA_MS : 0),
      ...(cuenta === null ? [] : [cuenta]),
    )
      .map((f) => this.conLoQueVolvio({ id: Number(f.id), evento: String(f.evento), cuenta: String(f.cuenta), ultimo: f.ultimo === null ? null : Number(f.ultimo), sorteo: Number(f.sorteo), vence: Number(f.vence), premios: Number(f.premios ?? 0) }, volvieron))
      .filter((e) => (e.ultimo === null ? e.vence > ahora : e.vence + EVENTO_MS + plazo > ahora));
    const deLaCuenta = new Map<string, { sinUsar: boolean; ultimo: number }>();
    for (const e of eventos) {
      const suyo = deLaCuenta.get(e.cuenta) ?? { sinUsar: false, ultimo: 0 };
      deLaCuenta.set(e.cuenta, { sinUsar: suyo.sinUsar || e.ultimo === null, ultimo: Math.max(suyo.ultimo, e.ultimo ?? 0) });
    }
    return eventos
      .filter((e) => {
        const suyo = deLaCuenta.get(e.cuenta);
        return e.premios > 0 && (e.ultimo === null || suyo?.sinUsar === true || Math.max(suyo?.ultimo ?? 0, e.sorteo) + plazo > ahora);
      })
      .map((e) => ({ quedan: Math.max(0, e.premios - this.enviosDe(e)) }));
  }

  /** Los derechos de una empresa que volvieron en otro (`Cupos.derechoDevuelto`), por el que los tenía antes. */
  private devueltos(): Map<number, Array<{ id: number; vence: number }>> {
    const porElDeAntes = new Map<number, Array<{ id: number; vence: number }>>();
    for (const f of this.filas("SELECT id, ref, vence FROM derechos WHERE ref > 'devuelto:' AND ref < 'devuelto;' AND origen = 'campana'")) {
      const antes = Number(/:(\d+)$/.exec(String(f.ref))?.[1] ?? Number.NaN);
      if (Number.isInteger(antes)) porElDeAntes.set(antes, [...(porElDeAntes.get(antes) ?? []), { id: Number(f.id), vence: Number(f.vence) }]);
    }
    return porElDeAntes;
  }

  /** Ese evento con los derechos en que volvió su sorteo: el último sello de todos, y lo que vence más tarde. */
  private conLoQueVolvio<E extends { id: number; ultimo: number | null; vence: number }>(e: E, volvieron: ReadonlyMap<number, ReadonlyArray<{ id: number; vence: number }>>): E {
    let { ultimo, vence } = e;
    let miran = volvieron.get(e.id) ?? [];
    for (let vuelta = 0; miran.length > 0 && vuelta < DEVOLUCIONES_SEGUIDAS; vuelta++) {
      for (const d of miran) {
        const sello = this.filas(`SELECT MAX(u.creado) AS n FROM uso u WHERE u.estado IN ${VIVOS} AND u.hash IN ${sellosDe("?")}`, d.id, d.id)[0]?.n;
        if (sello !== null && sello !== undefined) ultimo = Math.max(ultimo ?? 0, Number(sello));
        vence = Math.max(vence, d.vence);
      }
      miran = miran.flatMap((d) => volvieron.get(d.id) ?? []);
    }
    return { ...e, ultimo, vence };
  }

  /**
   * Cuántos premios de ese evento ya mandó su cuenta: solo los que su panel mandó diciendo de qué evento eran (`anotarEnvio`). El premio de
   * otro sorteo, aunque se haya sellado con lo que pagó la campaña, o un retiro que no dice de qué es, no suelta nada: lo que se soltara
   * de más podría faltarle a quien gane en un evento que todavía no se hizo, y lo que no se suelta vence solo. Sin la tabla de los pagos,
   * ninguno.
   */
  private enviosDe(e: { evento: string; cuenta: string }): number {
    try {
      return Number(
        this.filas(`SELECT COUNT(*) AS n FROM envios_empresa x JOIN pagos_portero p ON p.hash = x.hash WHERE x.evento = ? AND p.cuenta = ? AND p.estado IN ${VIVOS}`, e.evento, e.cuenta)[0]?.n ?? 0,
      );
    } catch {
      return 0;
    }
  }

  /** El saldo sin lo que gastaron las firmas de después de leerlo. null si no se sabe. */
  private saldo(creditos: SaldoDeCreditos): number | null {
    if (!creditos.ok || !Number.isFinite(creditos.disponibles)) return null;
    // Los sellos con la llave no pasan por el proveedor: sus cuentas son contratos (C…).
    const firmas = Number(this.filas("SELECT COUNT(*) AS n FROM uso WHERE metodo = 'seal' AND substr(cuenta, 1, 1) = 'G' AND creado > ?", creditos.leido)[0]?.n ?? 0);
    return creditos.disponibles - firmas * this.regla.firma;
  }

  /** Si hay algo apartado: sin nada, no hace falta ni leer el saldo. */
  hayAlgo(ahora: number): boolean {
    return this.creditos(ahora).total > 0;
  }

  /**
   * Si un evento gratis nuevo por el proveedor tiene que esperar: usaría lo apartado, o lo que le falta a uno gratis que ya empezó. El que
   * ya empezó sigue (`Cupos.planDelSello`). `colchon` son los créditos que además tienen que quedar:
   * antes del toque se pide el piso entero, y al sellar solo lo apartado, así a quien se le dijo que sí no se le dice que no después de
   * firmar. Con el proveedor sin contestar vale el último saldo que se supo, por viejo que sea, con `PISO_BASE` más de margen: un corte de
   * esa lectura no frena lo gratis si sobraban créditos. Sin haberlo sabido nunca, y con algo apartado, espera.
   */
  frenaLoGratis(creditos: SaldoDeCreditos, ahora: number, colchon: number): boolean {
    const { total } = this.creditos(ahora);
    if (total === 0) return false;
    const saldo = this.saldo(creditos);
    return saldo === null || saldo - this.regla.firma < total + this.gratisEnCurso(ahora) + colchon + (creditos.ok && creditos.viejo ? PISO_BASE : 0);
  }

  /**
   * Si el saldo no alcanza para todo lo pagado. `ademas`: lo otro que mira el piso, sin su base (`PuertaAltas.prometidoAparte`). El saldo es
   * uno solo para todos los que pagaron, y no se sabe a quién le va a faltar: se le dice a todos. Avisa antes de que haga falta: la cuenta
   * nueva de quien ganó puede usar además los premios de su propio evento, y todavía entra con algo menos que esto. Sin saldo reciente no
   * se sabe, y no se dice nada.
   */
  faltanCreditos(creditos: SaldoDeCreditos, ahora: number, ademas = 0): boolean {
    const saldo = creditos.ok && creditos.viejo ? null : this.saldo(creditos);
    return saldo !== null && saldo < this.creditos(ahora).total + ademas;
  }

  // ---------- la bolsa de red ----------

  /** Deja anotado que esta transacción sale de la bolsa de los eventos pagados, o que no. */
  anotarSello(hash: string, deEmpresa: boolean, ahora: number): void {
    if (deEmpresa) this.sql.exec("INSERT OR REPLACE INTO sellos_empresa (hash, ms) VALUES (?, ?)", hash, ahora);
    else this.sql.exec("DELETE FROM sellos_empresa WHERE hash = ?", hash);
  }

  esDeEmpresa(hash: string | null): boolean {
    return hash !== null && this.filas("SELECT 1 AS n FROM sellos_empresa WHERE hash = ?", hash).length > 0;
  }

  /** Quién pagó la lista de ese sello. La que una empresa cerró en un evento gratis suyo con su bolsa es de quien pagó. */
  quienPagoLaLista(sello: string | null): QuienPaga {
    if (sello === null) return "nadie";
    const la = (solo: SoloDe): boolean =>
      this.filas(
        [
          "SELECT 1 AS n FROM consumos c JOIN derechos d ON d.id = c.derecho",
          `WHERE (c.hash = ? OR c.hash IN (SELECT o.hash FROM eventos_tandas t JOIN eventos_tandas o ON o.evento = t.evento WHERE t.hash = ? AND t.evento > 0))${soloDe(solo, "d.")} LIMIT 1`,
        ].join(" "),
        sello,
        sello,
      ).length > 0;
    return this.esDeEmpresa(sello) || la("empresa") ? "empresa" : la("pagado") ? "gente" : "nadie";
  }

  /** Si ese evento en curso lo pagó un derecho de lo que se pide. */
  eventoDe(solo: SoloDe, evento: number): boolean {
    return this.filas(`SELECT 1 AS n FROM eventos_tandas t JOIN consumos c ON c.hash = t.hash JOIN derechos d ON d.id = c.derecho WHERE t.evento = ?${soloDe(solo, "d.")} LIMIT 1`, evento).length > 0;
  }

  purgar(antes: number): void {
    this.sql.exec("DELETE FROM sellos_empresa WHERE ms < ?", antes);
    this.sql.exec("DELETE FROM envios_empresa WHERE ms < ?", antes);
  }

  /**
   * Olvida qué pagos fueron los premios de los eventos cuyo plazo venció (`hasta`, el de `ganadoras`): los Términos dicen que eso se borra. Los
   * que ya salieron quedan restados de los anunciados, así no se vuelve a apartar nada para ellos. Sin esas tablas no hay nada que olvidar.
   */
  static olvidarEnvios(sql: Sql, hasta: number): void {
    const vencidos = "evento IN (SELECT evento FROM ganadoras WHERE hasta <= ?)";
    const salieron =
      "SELECT COUNT(*) FROM envios_empresa x JOIN pagos_portero p ON p.hash = x.hash JOIN derechos d ON d.cuenta = p.cuenta " +
      `WHERE x.evento = apartados.evento AND d.ref = 'campana:' || x.evento AND p.estado IN ${VIVOS}`;
    try {
      sql.transaccion(() => {
        sql.exec(`UPDATE apartados SET premios = MAX(0, premios - (${salieron})) WHERE premios IS NOT NULL AND ${vencidos}`, hasta);
        sql.exec(`DELETE FROM envios_empresa WHERE ${vencidos}`, hasta);
      });
    } catch {
      // Lo que quede se va con lo demás a su hora (`purgar`).
    }
  }

  /**
   * Sus tablas para el exporte, también con la llave apagada. Si nunca se crearon, nada, y no las crea. De los premios va de qué evento salió
   * cada uno y no con qué pago: una copia lo guardaría más de lo que dicen los Términos.
   */
  static guardadas(sql: Sql): Record<string, Array<Record<string, unknown>>> {
    const hay = new Set(sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('apartados','sellos_empresa','envios_empresa')").toArray().map((f) => String(f.name)));
    return Object.fromEntries((["apartados", "sellos_empresa", "envios_empresa"] as const).filter((t) => hay.has(t)).map((t) => [t, sql.exec(`SELECT ${t === "envios_empresa" ? "evento, ms" : "*"} FROM ${t} ORDER BY ms`).toArray()]));
  }
}
