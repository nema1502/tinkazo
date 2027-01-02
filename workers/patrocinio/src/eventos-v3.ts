/**
 * Los eventos del contrato v3 que paga el servicio (`CONTRATO_V3`): un evento entero cuenta como un solo sorteo oficial. El evento
 * existe en la red: tiene su número, su hora de término y las cuentas que pueden sellar, así que no hay que adivinar qué tandas son
 * de la misma noche. Cada apertura es un evento.
 *
 * La regla:
 *  - Abrir gasta uno, que cubre hasta 50 premios contando los suplentes. De 51 a 300 gasta dos: se declaran al abrir o se suman
 *    después (`Cupos.ampliarV3`), y si nadie lo dijo, los toma el sello que pasa de 50.
 *  - Sellar, grabar y cerrar no gastan nada. Se pagan solo en un evento que abrió el servicio, y solo a quien lo abrió o a un aparato
 *    anotado en esa apertura.
 *  - Lo que se gasta en un evento tiene tope: tandas, premios, transacciones (también las que fallan, que la red cobra igual) y XLM. El
 *    de XLM es lo máximo que podían costar sueltos los sorteos que gastó, un sello y un grabado cada uno.
 *  - Una apertura que no entró nunca devuelve lo que gastó, y un sello que no entró, el segundo sorteo si lo tomó él. Una que entró y
 *    falló no: el evento queda pagado y se vuelve a abrir con la misma clave, sin gastar otro.
 *  - De cada paso (abrir o sellar una tanda, grabarla, cerrar) hay una sola transacción en camino: la segunda fallaría, y la red la
 *    cobra igual.
 *
 * Dos tablas propias, que no se crean hasta que hacen falta: con la variable en "0" el servicio no las toca. Cada transacción tiene
 * además su fila en `uso`, con los métodos `v3-…`: de ahí salen el tope del día y lo que mira la alarma. No guardan nombres ni
 * listas. Todo es síncrono, como `cupos.ts`, que es quien reserva y escribe.
 */
import type { Sql } from "./cupos";
import { RESERVA_SORTEO_MS } from "./config";
import { DIAS_DE_VIDA, HORAS_DE_UN_EVENTO, type LlamadaV3, type MetodoV3 } from "./lista-blanca-v3";

/** Cuántas tandas paga el servicio en un evento. */
export const TANDAS_DE_UN_EVENTO = 20;
/** Cuántas transacciones, con las que fallan: abrir, 19 sellos, 20 grabados, cerrar, y siete de más. */
export const TRANSACCIONES_DE_UN_EVENTO = 48;
/** Hasta cuántos premios cubre un sorteo oficial, contando los suplentes. */
export const PREMIOS_DE_UN_SORTEO = 50;
/** Lo más que se sortea en un evento, contando los suplentes: el tope de un sello suelto. */
export const PREMIOS_DE_UN_EVENTO = 300;

/**
 * Cuánto cuenta en el tope del día lo guardado para grabar una tanda que nadie grabó: lo que puede durar el evento y las horas de
 * siempre. Después deja de contar, para que un evento abandonado no le quite lugar a nadie durante días, pero sigue guardado: la
 * tanda se graba con eso mientras el evento viva.
 */
export const RESERVA_DE_EVENTO_MS = HORAS_DE_UN_EVENTO * 3_600_000 + RESERVA_SORTEO_MS;
/** Cuánto se espera a una transacción que ya salió antes de pagar otra del mismo paso: unos tres ledgers, lo mismo que un `draw` de la v2. */
export const ESPERA_DEL_MISMO_PASO_MS = 15_000;

/** Cuántos sorteos oficiales gasta un evento con esos premios. */
export const sorteosPorPremios = (premios: number): number => (premios <= PREMIOS_DE_UN_SORTEO ? 1 : 2);
/** Lo más que se gasta en un evento, en stroops: dos transacciones en su tope por cada sorteo, como un sello y un grabado sueltos. */
export const topeDelEvento = (sorteos: number, topeTx: number): number => sorteos * 2 * topeTx;

/** Las transacciones de un evento en `uso.metodo`. */
export type MetodoDeEvento = `v3-${MetodoV3}`;
export const esMetodoDeEvento = (metodo: string): metodo is MetodoDeEvento => metodo.startsWith("v3-");
/** A nombre de quién va en `reserva` lo guardado para grabar una tanda: nunca a nombre de la cuenta, para que un sorteo de la v2 no lo use. */
export const cuentaDeReserva = (evento: string): string => `v3:${evento}`;

/** El número de un evento, y también la huella de un pase: 32 bytes en hexadecimal, en minúsculas. */
export const NUMERO_DE_EVENTO = /^[0-9a-f]{64}$/;

/** Lo que la aplicación dice de un evento al abrirlo: cuántos premios va a sortear en toda la noche y la huella de su pase. */
export interface DeclaracionDeEvento {
  premios: number;
  pase: string | null;
}
const sonPremios = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= PREMIOS_DE_UN_EVENTO;

/** Lee esa declaración, o null si tiene otra forma. */
export function leerDeclaracion(v: unknown): DeclaracionDeEvento | null {
  if (typeof v !== "object" || v === null) return null;
  const { premios, pase = null } = v as { premios?: unknown; pase?: unknown };
  if (!sonPremios(premios) || (pase !== null && !(typeof pase === "string" && NUMERO_DE_EVENTO.test(pase)))) return null;
  return { premios, pase };
}

/** Lee un pedido de sumar premios (`POST /v1/patrocinio/evento`), o null. El pase va entero, no su huella. */
export function leerAmpliacion(texto: string | null): { evento: string; premios: number; pase: string } | null {
  let v: { evento?: unknown; premios?: unknown; pase?: unknown } | null;
  try {
    v = JSON.parse(texto ?? "null") as typeof v;
  } catch {
    return null;
  }
  const { evento, premios, pase } = v ?? {};
  const bien = typeof evento === "string" && NUMERO_DE_EVENTO.test(evento) && sonPremios(premios) && typeof pase === "string" && pase.length >= 32 && pase.length <= 128;
  return bien ? { evento, premios, pase } : null;
}

/** Los topes de un evento, para que el sitio los diga antes del toque. */
export const reglaDeEventos = () => ({
  horas: HORAS_DE_UN_EVENTO,
  dias: DIAS_DE_VIDA,
  tandas: TANDAS_DE_UN_EVENTO,
  premios: { porSorteo: PREMIOS_DE_UN_SORTEO, max: PREMIOS_DE_UN_EVENTO },
});

export interface EventoGuardado {
  evento: string;
  /** La cuenta que lo abrió, que es la que gastó sus sorteos. */
  cuenta: string;
  /** En qué mes contaron. */
  mes: string;
  sorteos: number;
  /** La huella del pase con que se le pueden sumar premios, o null. */
  pase: string | null;
  /** Los sorteos que se pidieron al sumar premios, o 0. */
  ampliado: number;
  /** El tope de una transacción cuando se abrió, en stroops. */
  topeTx: number;
  /** Si una apertura suya ya entró en la red. Queda anotado aparte de sus transacciones: un evento se abre una sola vez. */
  entro: boolean;
}

interface Transaccion {
  hash: string;
  ms: number;
  /** Los premios que dijo la aplicación para toda la noche, o 0. */
  declarados: number;
  /** Cuántos sorteos necesitaba el evento con esta transacción adentro. 0: ninguno, no sella nada. */
  pide: number;
  que: MetodoV3;
  tanda: number;
  premios: number;
  aparatos: string[];
  termina: number;
  estado: "reservado" | "enviado" | "ok" | "fallo";
  gasto: number;
}

export type TopeDeEvento = "tandas" | "premios" | "transacciones" | "xlm";
/** Por qué no se paga: el evento no lo abrió el servicio, la cuenta no está anotada en él, o llegó a uno de sus topes. */
export type NoDelEvento =
  | { motivo: "evento-ajeno" | "cuenta-sin-anotar" | "evento-abierto" | "fuera-de-plazo" }
  | { motivo: "tope-evento"; que: TopeDeEvento; max: number }
  /** Otra transacción de este mismo paso ya salió: cuál es, en qué está y desde cuándo se paga otra. */
  | { motivo: "en-camino"; hash: string; estado: "reservado" | "enviado"; reintentarEn: number };

/** Lo que lleva un evento del contrato v3, para el sitio. Solo cifras. */
export interface EventoV3ParaElSitio {
  tandas: { usadas: number; max: number };
  premios: { usados: number; max: number };
  transacciones: { usadas: number; max: number };
  /** En stroops, con lo que se guarda para grabar lo sellado. */
  xlm: { usado: number; max: number };
  sorteos: number;
  /** Hasta cuándo se sella, en ms. */
  termina: number;
}

/** Un evento guardado y todo lo que se pagó en él, sin lo que nunca entró. */
export class CuentaDelEvento {
  constructor(
    readonly guardado: EventoGuardado,
    private readonly txs: readonly Transaccion[],
  ) {}

  private vivas(...que: MetodoV3[]): Transaccion[] {
    return this.txs.filter((t) => t.estado !== "fallo" && que.includes(t.que));
  }
  /** La apertura que vale: la que entró o, mientras no se sabe, la última que salió. */
  private get apertura(): Transaccion | undefined {
    const abren = this.vivas("open");
    return abren.find((t) => t.estado === "ok") ?? abren[abren.length - 1];
  }
  /** Si está abierto, o por abrirse: su apertura salió y no se sabe que haya fallado. */
  get abierto(): boolean {
    return this.apertura !== undefined;
  }
  /** Si su apertura ya entró en la red. */
  get entro(): boolean {
    return this.guardado.entro || this.apertura?.estado === "ok";
  }
  get termina(): number {
    return this.apertura?.termina ?? 0;
  }
  puedeSellar(cuenta: string): boolean {
    return cuenta === this.guardado.cuenta || (this.apertura?.aparatos.includes(cuenta) ?? false);
  }
  /** Los premios de cada tanda sellada. Si salieron dos sellos de la misma, entra uno solo: cuenta el más grande. */
  private get tandas(): Map<number, number> {
    const m = new Map<number, number>();
    for (const t of this.vivas("open", "seal")) m.set(t.tanda, Math.max(m.get(t.tanda) ?? 0, t.premios));
    return m;
  }
  sello(tanda: number): boolean {
    return this.tandas.has(tanda);
  }
  /** Los premios del evento, con los de esta tanda si se da. */
  premios(tanda?: { tanda: number; premios: number }): number {
    const m = this.tandas;
    if (tanda) m.set(tanda.tanda, Math.max(m.get(tanda.tanda) ?? 0, tanda.premios));
    return [...m.values()].reduce((a, b) => a + b, 0);
  }
  /** Los sorteos que el evento necesita con lo que tiene: ni los de un sello que nunca entró, ni menos de los que ya usó. */
  get necesita(): number {
    const { ampliado, sorteos, topeTx } = this.guardado;
    // Lo que entró y falló queda pagado, con lo que pedía: la red lo cobró.
    const pedidos = this.txs.map((t) => (t.estado === "fallo" ? t.pide : sorteosPorPremios(t.declarados)));
    const n = Math.max(ampliado, sorteosPorPremios(this.premios()), ...pedidos);
    return this.gastado > topeDelEvento(n, topeTx) ? sorteos : n;
  }
  private get gastado(): number {
    return this.txs.reduce((n, t) => n + t.gasto, 0);
  }
  /** Otra transacción del mismo paso que salió hace un momento y puede entrar, o null. El mismo hash no cuenta: es el reintento de siempre. */
  enCamino(l: LlamadaV3, hash: string, ahora: number): NoDelEvento | null {
    const paso = (que: MetodoV3) => (que === "open" ? "seal" : que);
    const tanda = "tanda" in l ? l.tanda : 0;
    for (const t of this.txs) {
      const reintentarEn = t.ms + ESPERA_DEL_MISMO_PASO_MS;
      const viva = t.estado === "reservado" || t.estado === "enviado" ? t.estado : null;
      if (viva && t.hash !== hash && paso(t.que) === paso(l.metodo) && t.tanda === tanda && ahora < reintentarEn) return { motivo: "en-camino", hash: t.hash, estado: viva, reintentarEn };
    }
    return null;
  }
  /** Las tandas selladas que todavía pueden pedir que se las grabe: el sello de una prueba que las de antes ya lo están. */
  private sinGrabar(): number[] {
    const selladas = [...this.tandas.keys()];
    const entraron = this.txs.filter((t) => t.estado === "ok" && t.que === "seal").map((t) => t.tanda);
    const grabadas = new Set(this.vivas("draw").map((t) => t.tanda));
    return selladas.filter((t) => !grabadas.has(t) && t >= Math.max(0, ...entraron));
  }

  /**
   * Si una llamada más entra en los topes del evento, con `sorteos` gastados. `grabar` es lo que se guarda para grabar cada tanda: un
   * sello pasa solo si queda lugar para grabarlo, y nada más usa ese lugar, así lo sellado siempre se puede grabar. En XLM lo usa el
   * primer grabado de la tanda. En transacciones, cualquiera de los suyos: el que se repite porque el anterior falló también.
   */
  entra(l: LlamadaV3, sorteos: number, o: { estimado: number; grabar: number; topeTx: number }): NoDelEvento | null {
    const tope = (que: TopeDeEvento, max: number): NoDelEvento => ({ motivo: "tope-evento", que, max });
    const sella = l.metodo === "open" || l.metodo === "seal";
    if (sella) {
      if (l.tanda > TANDAS_DE_UN_EVENTO || new Set([...this.tandas.keys(), l.tanda]).size > TANDAS_DE_UN_EVENTO) return tope("tandas", TANDAS_DE_UN_EVENTO);
      if (this.premios(l) > PREMIOS_DE_UN_EVENTO) return tope("premios", PREMIOS_DE_UN_EVENTO);
    }
    const pendientes = this.sinGrabar();
    // Un sello guarda un solo lugar: el contrato no lo toma con la tanda anterior sin grabar, así que en la red falta una como mucho.
    const lugares = sella ? 1 : pendientes.filter((t) => !(l.metodo === "draw" && t === l.tanda)).length;
    if (this.txs.length + 1 + lugares > TRANSACCIONES_DE_UN_EVENTO) return tope("transacciones", TRANSACCIONES_DE_UN_EVENTO);
    const suLugar = l.metodo === "draw" && pendientes.includes(l.tanda) && !this.txs.some((t) => t.que === "draw" && t.tanda === l.tanda);
    const guardar = pendientes.length - (suLugar ? 1 : 0) + (sella && !this.sello(l.tanda) ? 1 : 0);
    const max = topeDelEvento(sorteos, o.topeTx);
    if (this.gastado + o.estimado + guardar * o.grabar > max && !(suLugar && o.estimado <= o.grabar)) return tope("xlm", max);
    return null;
  }

  /** Lo que lleva, con lo mismo que mira `entra`: lo que se guarda para grabar cada tanda y el tope de una transacción. */
  paraElSitio(o: { grabar: number; topeTx: number }): EventoV3ParaElSitio {
    return {
      tandas: { usadas: this.tandas.size, max: TANDAS_DE_UN_EVENTO },
      premios: { usados: this.premios(), max: this.guardado.sorteos === 1 ? PREMIOS_DE_UN_SORTEO : PREMIOS_DE_UN_EVENTO },
      transacciones: { usadas: this.txs.length, max: TRANSACCIONES_DE_UN_EVENTO },
      xlm: { usado: this.gastado + this.sinGrabar().length * o.grabar, max: topeDelEvento(this.guardado.sorteos, o.topeTx) },
      sorteos: this.guardado.sorteos,
      termina: this.termina * 1_000,
    };
  }
}

const TABLAS = [
  [
    "CREATE TABLE IF NOT EXISTS eventos_v3 (evento TEXT PRIMARY KEY, cuenta TEXT NOT NULL, inicio INTEGER NOT NULL, mes TEXT NOT NULL, sorteos INTEGER NOT NULL,",
    "pase TEXT, ampliado INTEGER NOT NULL, tope_tx INTEGER NOT NULL, entro INTEGER NOT NULL DEFAULT 0)",
  ].join(" "),
  "CREATE INDEX IF NOT EXISTS eventos_v3_inicio ON eventos_v3 (inicio)",
  [
    "CREATE TABLE IF NOT EXISTS eventos_v3_tandas (hash TEXT PRIMARY KEY, evento TEXT NOT NULL, que TEXT NOT NULL, tanda INTEGER NOT NULL,",
    "premios INTEGER NOT NULL, declarados INTEGER NOT NULL, pide INTEGER NOT NULL, aparatos TEXT, termina INTEGER, ms INTEGER NOT NULL)",
  ].join(" "),
  "CREATE INDEX IF NOT EXISTS eventos_v3_tandas_evento ON eventos_v3_tandas (evento, ms)",
];

export class EventosV3 {
  constructor(private readonly sql: Sql) {}

  /**
   * Si las tablas están. Falso también si nunca se abrió un evento: nadie las crea antes. Se mira cada vez y no se recuerda: nacen
   * adentro de una reserva, y si esa reserva se deshace, las tablas también.
   */
  private get hay(): boolean {
    try {
      return this.filas("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'eventos_v3_tandas'").length > 0;
    } catch {
      return false;
    }
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  /** Lo que se sabe de un evento, o null si el servicio no lo abrió. */
  leer(evento: string): CuentaDelEvento | null {
    const e = this.hay ? this.filas("SELECT * FROM eventos_v3 WHERE evento = ?", evento)[0] : undefined;
    if (!e) return null;
    const txs = this.filas(
      [
        "SELECT t.hash AS hash, t.que AS que, t.tanda AS tanda, t.premios AS premios, t.declarados AS declarados, t.pide AS pide, t.ms AS ms,",
        "t.aparatos AS aparatos, t.termina AS termina, u.estado AS estado,",
        "COALESCE(u.real, u.estimado) AS gasto FROM eventos_v3_tandas t JOIN uso u ON u.hash = t.hash AND u.estado <> 'devuelto' WHERE t.evento = ? ORDER BY t.ms, t.hash",
      ].join(" "),
      evento,
    );
    return new CuentaDelEvento(
      {
        evento,
        cuenta: String(e.cuenta),
        mes: String(e.mes),
        sorteos: Number(e.sorteos),
        pase: e.pase === null ? null : String(e.pase),
        ampliado: Number(e.ampliado),
        topeTx: Number(e.tope_tx),
        entro: Number(e.entro) === 1,
      },
      txs.map((t) => ({ ...(t as unknown as Transaccion), aparatos: t.aparatos ? (JSON.parse(String(t.aparatos)) as string[]) : [] })),
    );
  }

  /** Cuántos sorteos oficiales gastó ese evento al abrirse, o 0 si todavía no se abrió. */
  gastoAlAbrir(evento: string): number {
    return this.hay ? Number(this.sql.exec("SELECT pide AS n FROM eventos_v3_tandas WHERE evento = ? AND que = 'open' ORDER BY ms LIMIT 1", evento).toArray()[0]?.n ?? 0) : 0;
  }

  /**
   * Anota una llamada con su transacción. La apertura crea el evento, o lo sigue si es otro intento de abrir el mismo: vale el pase de
   * ese intento, que es el que tiene quien lo abre ahora.
   */
  anotar(p: { hash: string; llamada: LlamadaV3; guardado: EventoGuardado; declarados: number; pide: number }, ahora: number): void {
    const { llamada: l, guardado: g } = p;
    if (!this.hay) for (const q of TABLAS) this.sql.exec(q);
    if (l.metodo === "open") {
      this.sql.exec(
        "INSERT INTO eventos_v3 (evento, cuenta, inicio, mes, sorteos, pase, ampliado, tope_tx) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(evento) DO UPDATE SET pase = excluded.pase",
        l.evento,
        g.cuenta,
        ahora,
        g.mes,
        g.sorteos,
        g.pase,
        g.ampliado,
        g.topeTx,
      );
    }
    this.fijarSorteos(l.evento, g.sorteos);
    this.sql.exec(
      "INSERT OR REPLACE INTO eventos_v3_tandas (hash, evento, que, tanda, premios, declarados, pide, aparatos, termina, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      p.hash,
      l.evento,
      l.metodo,
      "tanda" in l ? l.tanda : 0,
      "premios" in l ? l.premios : 0,
      p.declarados,
      p.pide,
      l.metodo === "open" ? JSON.stringify(l.aparatos) : null,
      l.metodo === "open" ? l.termina : null,
      ahora,
    );
  }

  private fijarSorteos(evento: string, sorteos: number): void {
    this.sql.exec("UPDATE eventos_v3 SET sorteos = ? WHERE evento = ?", sorteos, evento);
  }

  /** Se sumaron premios: el evento pasa a tener esos sorteos, y ya no vuelven porque un sello no entre. */
  ampliar(evento: string, sorteos: number): void {
    this.sql.exec("UPDATE eventos_v3 SET sorteos = ?, ampliado = ? WHERE evento = ?", sorteos, sorteos, evento);
  }

  /** El hash del sello de una tanda que tiene guardado lo de grabarla, si nadie lo usó. Sin vencimiento: vale mientras el evento viva. */
  guardadoPara(evento: string, tanda: number): string | null {
    const f = this.filas(
      "SELECT r.hash AS hash FROM reserva r JOIN eventos_v3_tandas t ON t.hash = r.hash WHERE t.evento = ? AND t.tanda = ? AND t.que IN ('open','seal') AND r.usada IS NULL ORDER BY r.creado LIMIT 1",
      evento,
      tanda,
    )[0];
    return f ? String(f.hash) : null;
  }

  /** La red cerró una transacción: lo guardado para grabar una tanda que no se selló, o que ya está grabada, se suelta. */
  alCerrar(hash: string, estado: "ok" | "fallo"): void {
    const t = this.hay ? this.filas("SELECT evento, que, tanda FROM eventos_v3_tandas WHERE hash = ?", hash)[0] : undefined;
    if (!t || (t.que !== "open" && t.que !== "seal")) return;
    if (estado === "fallo") {
      this.sql.exec("DELETE FROM reserva WHERE hash = ? AND usada IS NULL", hash);
      return;
    }
    if (t.que === "open") this.sql.exec("UPDATE eventos_v3 SET entro = 1 WHERE evento = ?", t.evento);
    // El contrato no sella una tanda con la anterior sin grabar: si esta entró, las de antes ya no piden nada.
    this.sql.exec(
      "UPDATE reserva SET usada = ? WHERE usada IS NULL AND hash IN (SELECT hash FROM eventos_v3_tandas WHERE evento = ? AND tanda < ? AND que IN ('open','seal'))",
      hash,
      t.evento,
      t.tanda,
    );
  }

  /**
   * Una transacción que nunca entró: sale del evento y suelta lo que guardaba. Dice cuántos sorteos sobran, para que quien llama los
   * devuelva: todos si el evento se queda sin ninguna transacción, que se borra, o el segundo si ya nadie lo necesita.
   */
  soltar(hash: string): { evento: EventoGuardado; sobran: number } | null {
    const t = this.hay ? this.filas("SELECT evento FROM eventos_v3_tandas WHERE hash = ?", hash)[0] : undefined;
    if (!t) return null;
    const evento = String(t.evento);
    this.sql.exec("DELETE FROM eventos_v3_tandas WHERE hash = ?", hash);
    this.sql.exec("DELETE FROM reserva WHERE hash = ?", hash);
    this.sql.exec("UPDATE reserva SET usada = NULL WHERE usada = ?", hash);
    const ev = this.leer(evento);
    if (!ev) return null;
    if (this.filas("SELECT 1 AS n FROM eventos_v3_tandas WHERE evento = ? LIMIT 1", evento).length === 0) {
      this.sql.exec("DELETE FROM eventos_v3 WHERE evento = ?", evento);
      return { evento: ev.guardado, sobran: ev.guardado.sorteos };
    }
    const sobran = ev.guardado.sorteos - ev.necesita;
    if (sobran <= 0) return null;
    this.fijarSorteos(evento, ev.necesita);
    return { evento: ev.guardado, sobran };
  }

  /** Para quien opera, solo cifras: los eventos que se abrieron desde `desde`, y sus transacciones con las que fallaron. */
  resumen(desde: number): { eventos24h: number; transacciones24h: number; fallidas24h: number } {
    const n = (consulta: string) => (this.hay ? Number(this.filas(consulta, desde)[0]?.n ?? 0) : 0);
    const suyas = "SELECT COUNT(*) AS n FROM uso WHERE creado > ? AND substr(metodo, 1, 3) = 'v3-' AND estado";
    return {
      eventos24h: n("SELECT COUNT(*) AS n FROM eventos_v3 WHERE inicio > ?"),
      transacciones24h: n(`${suyas} <> 'devuelto'`),
      fallidas24h: n(`${suyas} = 'fallo'`),
    };
  }

  /** Borra los eventos sin nada desde `antes`. No alcanza con cuándo empezó: el que falló al abrir se puede abrir semanas después. */
  purgar(antes: number): void {
    if (!this.hay) return;
    const viejos = "inicio < ? AND NOT EXISTS (SELECT 1 FROM eventos_v3_tandas t WHERE t.evento = eventos_v3.evento AND t.ms >= ?)";
    // Las dos o ninguna: un evento sin sus transacciones parecería recién pagado y sin usar.
    this.sql.transaccion(() => {
      this.sql.exec(`DELETE FROM eventos_v3_tandas WHERE evento IN (SELECT evento FROM eventos_v3 WHERE ${viejos})`, antes, antes);
      this.sql.exec(`DELETE FROM eventos_v3 WHERE ${viejos}`, antes, antes);
    });
  }

  /**
   * Lo que se le suma a la limpieza de `uso` para que no toque las transacciones de un evento que sigue guardado, o nada si nunca se
   * abrió uno. Sin ellas el evento perdería su apertura y lo que ya gastó, y se podría usar otra vez con el mismo sorteo.
   */
  get menosLasSuyas(): string {
    return this.hay ? " AND NOT EXISTS (SELECT 1 FROM eventos_v3_tandas t WHERE t.hash = uso.hash)" : "";
  }

  /** Las dos tablas para el exporte, o nada si nunca se abrió un evento: así el exporte es el de siempre. */
  exportar(): Record<string, Array<Record<string, unknown>>> {
    const eventos = this.hay ? this.filas("SELECT * FROM eventos_v3 ORDER BY inicio, evento") : [];
    return eventos.length ? { eventos_v3: eventos, eventos_v3_tandas: this.filas("SELECT * FROM eventos_v3_tandas ORDER BY ms, hash") } : {};
  }
}
