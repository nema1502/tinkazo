/**
 * Un evento entero cuenta como un solo sorteo oficial (`EVENTO_CUENTA_UNO`): todo lo que una misma persona sella en las 12 horas
 * desde su primer sello, tenga nombre o no. Es la cuenta de la noche y nada más: no decide ningún resultado, y ningún sello lleva
 * el evento escrito.
 *
 * La regla:
 *  - El primer sello abre el evento y gasta uno (dos si sortea más de 50 premios). Los que siguen no gastan nada mientras entren:
 *    hasta 8 tandas con la llave de quien organiza, y 2 por el proveedor, que cuesta más (8 en el primer evento que gasta uno de los
 *    sorteos de una inscripción paga, sea o no el de esa campaña y aunque lo gaste al agrandarse: el sello no dice de qué campaña es). Hasta 50 premios en total, contando los suplentes. De 51 a 300, el evento cuenta 2: la tanda que lo pasa de
 *    50 gasta uno más si eso sale menos que abrir otro.
 *  - La tanda que no entra abre otro evento. Con la llave y sin ningún sorteo, una de hasta 50 premios pasa igual sin gastar, hasta 2
 *    por noche.
 *  - Un sello que no entró, o que entró tarde y se devuelve, suelta su lugar (`soltar`). El sorteo vuelve solo cuando el evento
 *    queda sin ningún sello: mientras quede uno, ese sorteo es el que lo paga.
 *  - Un sello que la red cobró y el contrato rechazó no hizo ningún sorteo: no ocupa tanda, ni premios, ni cortesía. Lo que gastó sigue
 *    pagando el evento, así el reintento entra sin gastar otro. Cuántas veces se puede fallar lo acota el tope de sellos de la persona.
 *  - El primer sello aparta en su bolsa del día lo de 1 tanda más, hasta que se usa, el evento se llena o termina (`apartado`). Eso
 *    frena solo a quien todavía no abrió su evento: al que está en el medio del suyo lo frena nada más que lo gastado, como sin la
 *    regla. Una persona aparta una sola vez: al abrir otro evento, el de antes le cede lo suyo, y lo recupera si ese otro sello no entró.
 *  - Quien solo tiene sorteos de regalo sella siempre 8 en 24 horas, los reparta como los reparta, sin contar los que no hicieron su
 *    sorteo. Llega a los 12 de cualquiera si lo que le falta para los 12 entra en la parte de la bolsa del día que dice
 *    `AJUSTE_PARTE_DEL_REGALO` (`Cupos.topeDe`). Se mira al sellar el que llega a 8, o el que abre un evento con el que podría pasarlos:
 *    si entra, lo tiene dado (`eventos_pases`) mientras ese evento dure, y el que abra mientras tanto también lo tiene. Hasta tenerlo dado
 *    se le dicen solo los que son seguros. Las de cortesía pasan de los 8 si queda lugar para que otra persona abra su evento. A quien
 *    pagó o recibió otra cosa no se le mira.
 *
 * Con la variable en "0" no se abre ningún evento y todo es como antes, con una sola excepción: el que ya estaba abierto sigue
 * hasta su hora 12, porque ya se pagó. Volver a la versión anterior del código deja las dos tablas sin leer, y nada más.
 *
 * Las tablas nacen con su propio try/catch, como las otras que se sumaron después: si no se pueden crear, vale la regla de antes y
 * el objeto sigue. Todo es síncrono, como `cupos.ts`, y corre en la misma transacción que reserva el sello.
 */
import { DIA_MS } from "./config";
import { type Sql, deLasCuentasDeAntes, sorteosDeUnSello } from "./cupos";
import type { Packs } from "./packs";

/** Cuánto dura un evento desde su primer sello. En la hora 12 justa ya terminó. */
export const EVENTO_MS = 12 * 3_600_000;
/** Cuántas tandas entran con la llave de quien organiza, y es también el tope de un evento por cualquier camino. */
export const TANDAS_CON_LLAVE = 8;
/** Cuántas entran por el proveedor, que cuesta más. */
export const TANDAS_SIN_LLAVE = 2;
/** Lo más que sortea un evento, contando los suplentes: el tope del contrato para un sello. */
export const PREMIOS_MAXIMO = 300;
/** Cuántas tandas de más, de hasta 50 premios cada una, pasan sin gastar con la llave cuando no queda ningún sorteo. */
export const TANDAS_DE_CORTESIA = 2;
/**
 * Cuántas tandas más aparta en la bolsa del día el primer sello de un evento. Con una entra el doble de gente que con tres, y alcanza
 * para lo que pasa de verdad: trece sellos en siete noches, menos de dos por noche.
 */
export const TANDAS_APARTADAS = 1;
/** Los topes de una persona: sellos cada 24 horas móviles, y por mes. */
export const SELLOS_POR_DIA = 12;
export const SELLOS_POR_MES = 60;
/** Los que tiene siempre en 24 horas quien solo tiene sorteos de regalo: lo de un evento entero. */
export const SELLOS_DE_REGALO = TANDAS_CON_LLAVE;

/**
 * Hasta qué parte de la bolsa del día, en por ciento, quien solo tiene sorteos de regalo puede pasar de `SELLOS_DE_REGALO`. Se mueve en
 * caliente con su ajuste, de 1 a su techo, y 0 lo saca. Lo que queda es para que los demás abran su evento (`eventos-regalo.test.ts`).
 */
export const AJUSTE_PARTE_DEL_REGALO = "regalo_parte_bolsa";
export const PARTE_DEL_REGALO = 60;
export const TECHO_PARTE_DEL_REGALO = 100;

/** Lo que vale con la variable prendida. `porDia` null: una cuenta verificada, que tiene sus propios topes. */
export interface ReglaDelEvento {
  porDia: number | null;
  /** Lo de `AJUSTE_PARTE_DEL_REGALO`, ya leído. Sin él, el tope es el mismo para todos. */
  parteDelRegalo?: number;
}

/** De quién es el evento: la persona de la llave (también la de una cuenta de antes unida), la cuenta G del proveedor, o las dos. */
export interface Dueno {
  persona: string | null;
  cuenta: string | null;
}

/** Un evento abierto, con lo que lleva. Los premios y las tandas no cuentan las de cortesía, y nada cuenta los sellos que fallaron. */
export interface Abierto {
  id: number;
  inicio: number;
  /** Cuántas tandas acepta por el proveedor. */
  maxSinLlave: number;
  tandas: number;
  sinLlave: number;
  premios: number;
  cortesias: number;
  /** Los sorteos que gastaron sus sellos, también los que fallaron. */
  pagado: number;
  /** Solo si lo pagó un pack (`packs.ts`): cuántos sorteos más le deja su tope. */
  quedanDelPack?: number;
}

/** Qué hace un sello con los eventos: entra en uno (gastando nada, o uno más si lo pasa de 50 premios), abre otro o va suelto. */
export type Plan =
  | { que: "entra"; evento: number; cuantos: number; cortesia: boolean }
  | { que: "abre"; cuantos: number }
  /** Sin la regla y sin ningún evento abierto donde entre: como siempre, sin anotar nada. */
  | { que: "suelto"; cuantos: number };

/** Lo que dice el portero del evento de hoy, para que la página lo diga antes del toque. Lo lee `src/evento-cuenta.ts`. */
export interface EventoParaElSitio {
  /** La regla está prendida. En falso, solo queda por terminar un evento de antes de apagarla: lo que se cuenta y se compra son sorteos. */
  prendida: boolean;
  /** La regla de un evento nuevo, por el camino de quien pregunta. */
  horas: number;
  tandas: number;
  premios: number;
  /** El próximo evento estrena lo de una inscripción paga: se dice antes del toque, así un ensayo no lo gasta sin que nadie lo sepa. */
  deCampana?: true;
  /** Lo mismo para el que abre uno con más de 50 premios, que gasta 2, y para el que agranda el de hoy y gasta 1 más. */
  deCampanaConDos?: true;
  deCampanaAlAgrandar?: true;
  /** El evento abierto: cuánto le falta para terminar, cuántas tandas lleva y cuántas más entran. */
  abierto: { faltaMs: number; lleva: number; quedan: number } | null;
  /** Cuánto gasta el sello que sigue según sus premios: vale la primera fila cuyo `hasta` alcanza. */
  usa: Array<{ hasta: number; usa: number }>;
  /** Cuántas tandas más, de las que gastarían uno solo, pasan sin gastar si no queda ningún sorteo. */
  cortesia: number;
  /** En falso, a la bolsa del día no le queda lugar para un sello más de esta persona: se dice antes del toque. */
  lugar: boolean;
  /**
   * Cuántos sellos más caben en la bolsa del día, solo si son menos que los de un evento: sin esto el sitio promete el evento entero y se
   * corta a la mitad. null: queda poco y depende de lo que hagan los demás, así que no se dice cuántos.
   */
  caben?: number | null;
  /**
   * Con lo apartado para quien pagó (`apartado.ts`), y solo si esta cuenta tiene un evento de empresa pagado, en curso o sin usar: cuántas
   * veces más se puede cerrar la lista en él, y qué le falta al servicio para esa noche, si falta algo. Se dice al abrir el panel.
   */
  empresa?: { cierres: number; falta?: "creditos" | "red" };
  /**
   * Cuántos sellos más deja el tope de la persona, su número y, sin ninguno, en cuánto vuelve. `deRegalo`: el de quien solo tiene sorteos
   * de regalo, cuando depende del lugar que dejen los demás: lleno, se puede levantar antes de esa hora, y con alguno, se lo puede llevar
   * otro. El sitio vuelve a preguntar cada tanto. `crece`: después de sellar pueden ser más de los que dice.
   */
  tope: { quedan: number; max: number; faltaMs: number | null; deRegalo?: true; crece?: true };
}

/** Cuántos sellos caben en la bolsa del día sin tocar lo que apartaron los demás, y cuántos si ellos no lo usan (`Cupos.cuantosCaben`). */
export interface LoQueCabe {
  seguros: number;
  todos: number;
}

/** Los estados de una fila de `uso` que cuentan. */
const CUENTAN = "('reservado','enviado','ok','fallo')";

/** Cuántos premios sortea un sello. Los que no se pueden leer cuentan como lo más caro, igual que `sorteosDeUnSello`. */
const premiosDe = (ganadores: number | null | undefined): number =>
  typeof ganadores === "number" && Number.isInteger(ganadores) && ganadores >= 1 ? ganadores : PREMIOS_MAXIMO;

/** Cuántas tandas más acepta ese evento por ese camino, sin mirar los premios. */
export const lugaresDe = (ev: Abierto, llave: boolean): number => Math.max(0, Math.min(TANDAS_CON_LLAVE - ev.tandas, llave ? TANDAS_CON_LLAVE : ev.maxSinLlave - ev.sinLlave, ev.quedanDelPack ?? TANDAS_CON_LLAVE));

/** Lo que gastaría esta tanda en ese evento, o null si no entra. */
function gastoEn(ev: Abierto, premios: number, llave: boolean): number | null {
  if (lugaresDe(ev, llave) === 0) return null;
  const total = ev.premios + premios;
  if (total > PREMIOS_MAXIMO) return null;
  return Math.max(0, sorteosDeUnSello(total) - ev.pagado);
}

/**
 * Qué hace un sello con estos eventos abiertos, sin mirar si alcanzan los sorteos. Primero, el evento donde entra sin gastar. Si no
 * hay, y solo con la regla prendida: el que con uno más lo recibe, si sale menos que abrir otro. Y si no, abre otro.
 */
export function planDe(abiertos: readonly Abierto[], ganadores: number | null | undefined, llave: boolean, prendida: boolean): Plan {
  const premios = premiosDe(ganadores);
  const nuevo = sorteosDeUnSello(ganadores);
  let agranda: Plan | null = null;
  for (const ev of abiertos) {
    const gasto = gastoEn(ev, premios, llave);
    if (gasto === 0) return { que: "entra", evento: ev.id, cuantos: 0, cortesia: false };
    if (gasto !== null && gasto < nuevo) agranda ??= { que: "entra", evento: ev.id, cuantos: gasto, cortesia: false };
  }
  if (!prendida) return { que: "suelto", cuantos: nuevo };
  return agranda ?? { que: "abre", cuantos: nuevo };
}

/** El último evento abierto, si todavía le quedan tandas de cortesía entre todos los de la noche. Solo con la llave. */
export function cortesiaDe(abiertos: readonly Abierto[], llave: boolean): { evento: number; quedan: number } | null {
  const ultimo = abiertos[abiertos.length - 1];
  if (!llave || !ultimo) return null;
  const quedan = Math.min(TANDAS_DE_CORTESIA - abiertos.reduce((n, ev) => n + ev.cortesias, 0), ultimo.quedanDelPack ?? TANDAS_DE_CORTESIA);
  return quedan > 0 ? { evento: ultimo.id, quedan } : null;
}

/** Cada cuánto se redondea lo que falta en la respuesta abierta. */
const REDONDEO_MS = 15 * 60_000;
const MINUTO_MS = 60_000;

/**
 * Lo del evento como sale en `/cupo`, que contesta sin sesión: sin la hora justa del primer sello. El final va al cuarto de hora del reloj
 * y no de lo que falta, así preguntar muchas veces no la acerca, y hacia abajo: un sitio que no vuelve a preguntar dice antes de tiempo
 * que el sorteo abre otro evento, y nunca que entra en uno que ya terminó. En la última media hora y en el tope del día va al minuto,
 * hacia arriba: el sitio deja 3 minutos de margen y vuelve a preguntar en el toque. La persona con su sesión
 * (`llave/rutas-identidad.ts`) lo ve entero.
 */
export function sinLaHoraJusta(e: EventoParaElSitio, ahora: number): EventoParaElSitio {
  const hasta = (faltaMs: number, paso: number, redondeo: (x: number) => number = Math.ceil): number => redondeo((ahora + faltaMs) / paso) * paso - ahora;
  const { abierto, tope } = e;
  return {
    ...e,
    abierto: abierto && { ...abierto, faltaMs: abierto.faltaMs > 2 * REDONDEO_MS ? hasta(abierto.faltaMs, REDONDEO_MS, Math.floor) : hasta(abierto.faltaMs, MINUTO_MS) },
    tope: { ...tope, faltaMs: tope.faltaMs === null ? null : hasta(tope.faltaMs, MINUTO_MS) },
  };
}

/** Las cuentas G de las cuentas de antes unidas a una persona (tres veces la persona). Las mismas reglas que `deLasCuentasDeAntes`. */
const CUENTAS_UNIDAS =
  "SELECT u.cuenta FROM uniones u WHERE u.persona = ? AND u.cuenta IS NOT NULL " +
  "UNION SELECT substr(u.usuario, 8) FROM uniones u WHERE u.persona = ? AND substr(u.usuario, 1, 7) = 'cuenta:' " +
  "UNION SELECT a.cuenta FROM altas a JOIN uniones u ON u.usuario = a.usuario WHERE u.persona = ? AND a.cuenta IS NOT NULL";

export class Eventos {
  /** Si alguna de las tablas no se pudo crear al arrancar: vale la regla de antes. */
  private sinTablas = false;

  /** `packs`: el tope de sorteos de los packs, para saber cuántos más entran en el evento que pagó uno. */
  constructor(
    private readonly sql: Sql,
    private readonly packs: Packs | null = null,
  ) {
    try {
      const sinPases = this.filas("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'eventos_pases'").length === 0;
      for (const q of [
        [
          "CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, cuenta TEXT, inicio INTEGER NOT NULL,",
          "llave INTEGER NOT NULL, max_sin_llave INTEGER NOT NULL, abrio TEXT NOT NULL, aparta INTEGER NOT NULL, reserva INTEGER NOT NULL,",
          // El evento más nuevo de la misma persona al que este le cedió lo que apartaba, o null si lo sigue apartando.
          "cedio INTEGER)",
        ].join(" "),
        "CREATE INDEX IF NOT EXISTS eventos_inicio ON eventos (inicio)",
        "CREATE TABLE IF NOT EXISTS eventos_tandas (hash TEXT PRIMARY KEY, evento INTEGER NOT NULL, llave INTEGER NOT NULL, premios INTEGER NOT NULL, cortesia INTEGER NOT NULL, ms INTEGER NOT NULL)",
        "CREATE INDEX IF NOT EXISTS eventos_tandas_evento ON eventos_tandas (evento, ms)",
        // En qué evento se le dio a quien solo tiene regalo pasar de `SELLOS_DE_REGALO`, y de qué bolsa (`llave`) se contó.
        "CREATE TABLE IF NOT EXISTS eventos_pases (evento INTEGER NOT NULL, llave INTEGER NOT NULL, PRIMARY KEY (evento, llave))",
        // A los que ya estaban abiertos cuando llegó esta regla se les había dicho que entraban los de cualquiera: lo tienen dado, en las dos
        // bolsas, porque su dueño puede seguir por el otro camino.
        ...(sinPases ? ["INSERT INTO eventos_pases (evento, llave) SELECT id, 0 FROM eventos UNION ALL SELECT id, 1 FROM eventos"] : []),
      ]) {
        this.sql.exec(q);
      }
    } catch {
      this.sinTablas = true;
    }
  }

  /** Si las tablas de los eventos están: sin ellas la variable no prende nada. */
  listos(): boolean {
    return !this.sinTablas;
  }

  /**
   * Los eventos abiertos de su dueño, del más viejo al más nuevo. Los de una persona de la llave incluyen los de sus cuentas de antes
   * unidas, también los que abrieron antes de unirse, y los de una cuenta unida, los de su persona: es la misma noche.
   */
  abiertos(d: Dueno, ahora: number): Abierto[] {
    if (this.sinTablas) return [];
    const filas = this.delDueno(d, (donde, enlaces) => this.filas(`SELECT id, inicio, max_sin_llave FROM eventos WHERE inicio > ? AND (${donde}) ORDER BY inicio, id`, ahora - EVENTO_MS, ...enlaces));
    return filas.map((f) => this.conSusTandas(f));
  }

  private conSusTandas(f: Record<string, unknown>, tandas = this.tandasVivas(Number(f.id))): Abierto {
    const id = Number(f.id);
    const ev: Abierto = { id, inicio: Number(f.inicio), maxSinLlave: Number(f.max_sin_llave), tandas: 0, sinLlave: 0, premios: 0, cortesias: 0, pagado: 0 };
    for (const t of tandas) {
      ev.pagado += Number(t.pagado);
      if (Number(t.fallo)) continue;
      if (Number(t.cortesia)) {
        ev.cortesias++;
        continue;
      }
      ev.tandas++;
      ev.premios += Number(t.premios);
      if (!Number(t.llave)) ev.sinLlave++;
    }
    const delPack = this.packs?.lugarEnElEvento(id) ?? null;
    if (delPack !== null) ev.quedanDelPack = delPack;
    return ev;
  }

  /** Los sellos de un evento que no se devolvieron, con lo que gastó cada uno y si falló, en orden. */
  private tandasVivas(evento: number): Array<Record<string, unknown>> {
    return this.filas(
      `SELECT t.hash AS hash, t.llave AS llave, t.premios AS premios, t.cortesia AS cortesia, u.estado = 'fallo' AS fallo, (SELECT COALESCE(SUM(c.cuantos), 0) FROM consumos c WHERE c.hash = t.hash) AS pagado FROM eventos_tandas t JOIN uso u ON u.hash = t.hash AND u.estado IN ${CUENTAN} WHERE t.evento = ? ORDER BY t.ms, t.hash`,
      evento,
    );
  }

  /**
   * Anota el sello en su evento, en la transacción que lo reserva. Uno suelto no se anota. `propios`: los eventos que su dueño ya tenía
   * abiertos. `cierres`: cuántas tandas por el proveedor da la inscripción de la campaña, si no son las de siempre. Si abre otro, esos le ceden lo que apartaban: lo apartado es para una noche, y no una vez por cada sorteo que tenga.
   * `pase`: con él, su dueño puede pasar de `SELLOS_DE_REGALO` mientras este evento dure.
   */
  anotar(
    plan: Plan,
    p: { hash: string; dueno: Dueno; llave: boolean; ganadores: number | null | undefined; deCampana: boolean; cierres?: number; aparta: number; reserva: number; propios?: readonly number[]; pase?: boolean },
    ahora: number,
  ): void {
    if (this.sinTablas || plan.que === "suelto") return;
    let evento: number;
    if (plan.que === "abre") {
      this.sql.exec(
        "INSERT INTO eventos (usuario, cuenta, inicio, llave, max_sin_llave, abrio, aparta, reserva) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        p.dueno.persona ?? `cuenta:${p.dueno.cuenta}`,
        p.dueno.cuenta,
        ahora,
        p.llave ? 1 : 0,
        p.deCampana ? (p.cierres ?? TANDAS_CON_LLAVE) : TANDAS_SIN_LLAVE,
        p.hash,
        p.aparta,
        p.reserva,
      );
      evento = Number(this.filas("SELECT MAX(id) AS id FROM eventos WHERE abrio = ?", p.hash)[0]?.id);
      for (const id of p.propios ?? []) this.sql.exec("UPDATE eventos SET cedio = ? WHERE id = ? AND cedio IS NULL", evento, id);
    } else {
      evento = plan.evento;
      // Al agrandarse gastó lo que trae la inscripción de una campaña: recibe sus tandas, como si lo hubiera abierto.
      if (p.deCampana) this.sql.exec("UPDATE eventos SET max_sin_llave = ? WHERE id = ?", p.cierres ?? TANDAS_CON_LLAVE, evento);
    }
    if (p.pase) this.sql.exec("INSERT OR IGNORE INTO eventos_pases (evento, llave) VALUES (?, ?)", evento, p.llave ? 1 : 0);
    this.sql.exec(
      "INSERT OR REPLACE INTO eventos_tandas (hash, evento, llave, premios, cortesia, ms) VALUES (?, ?, ?, ?, ?, ?)",
      p.hash,
      evento,
      p.llave ? 1 : 0,
      premiosDe(p.ganadores),
      plan.que === "entra" && plan.cortesia ? 1 : 0,
      ahora,
    );
  }

  /** Si este sello está anotado en un evento. */
  tieneTanda(hash: string): boolean {
    return !this.sinTablas && this.filas("SELECT 1 AS n FROM eventos_tandas WHERE hash = ? AND evento > 0", hash).length > 0;
  }

  /** Si este sello soltó su lugar sin nada que devolver (`soltar` con `sinDevolver`). */
  soltoSinDevolver(hash: string): boolean {
    return !this.sinTablas && this.filas("SELECT 1 AS n FROM eventos_tandas WHERE hash = ? AND evento = 0", hash).length > 0;
  }

  /**
   * Un sello se devuelve: suelta su lugar en el evento y deja en `consumos`, a su nombre, exactamente los sorteos que tienen que
   * volver. Quien llama los devuelve después como siempre, en la misma transacción.
   *
   * Sin otro sello en el evento, vuelve todo lo que gastó y el evento se borra. Si quedan otros, el evento sigue pagado: lo que haga
   * falta de lo que gastó este pasa a uno de los que quedan, y vuelve solo lo que sobra (el uno de más de un evento que ya no pasa de
   * 50 premios). El evento no cambia de hora: termina cuando iba a terminar.
   *
   * `sinDevolver`: no tenía nada que devolver (`loQueVolveria` en 0). Su fila queda sin evento (0), que es como se sabe que su
   * devolución no gasta el tope de nadie (`Cupos.topeDeDevoluciones`).
   */
  soltar(hash: string, sinDevolver = false): void {
    if (this.sinTablas) return;
    const t = this.filas("SELECT evento FROM eventos_tandas WHERE hash = ? AND evento > 0", hash)[0];
    if (!t) return;
    const evento = Number(t.evento);
    const { quedan, suyo, vuelve } = this.alSoltar(hash, evento);
    if (sinDevolver) this.sql.exec("UPDATE eventos_tandas SET evento = 0 WHERE hash = ?", hash);
    else this.sql.exec("DELETE FROM eventos_tandas WHERE hash = ?", hash);
    // El evento lo sigue uno que hizo su sorteo, si queda alguno.
    const heredera = quedan.find((f) => !Number(f.fallo)) ?? quedan[0];
    if (!heredera) {
      // Los que le habían cedido lo suyo lo recuperan, o se lo ceden al que este se lo había cedido.
      this.sql.exec("UPDATE eventos SET cedio = (SELECT b.cedio FROM eventos b WHERE b.id = ?) WHERE cedio = ?", evento, evento);
      this.sql.exec("DELETE FROM eventos_pases WHERE evento = ?", evento);
      this.sql.exec("DELETE FROM eventos WHERE id = ?", evento);
      return;
    }
    if (suyo > vuelve) this.pasar(hash, String(heredera.hash), suyo - vuelve);
    let falta = vuelve - suyo;
    for (const f of quedan) {
      if (falta <= 0) break;
      const toma = Math.min(falta, Number(f.pagado));
      if (toma > 0) this.pasar(String(f.hash), hash, toma);
      falta -= toma;
    }
    this.sql.exec("UPDATE eventos SET abrio = ? WHERE id = ? AND abrio = ?", String(heredera.hash), evento, hash);
    // Si lo que volvió es lo de la campaña, las 8 vuelven con él: el evento se queda con las de siempre.
    this.sql.exec(
      "UPDATE eventos SET max_sin_llave = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM eventos_tandas t JOIN consumos c ON c.hash = t.hash JOIN derechos d ON d.id = c.derecho WHERE t.evento = eventos.id AND d.origen = 'campana')",
      TANDAS_SIN_LLAVE,
      evento,
    );
  }

  /**
   * Cuántos sorteos volverían si este sello suelta su lugar, sin escribir nada, o null si no está anotado en ningún evento. Cero es lo
   * más común: la tanda entró sin gastar, o lo que gastó tiene que seguir pagando a las que quedan.
   */
  loQueVolveria(hash: string): number | null {
    if (this.sinTablas) return null;
    const t = this.filas("SELECT evento FROM eventos_tandas WHERE hash = ? AND evento > 0", hash)[0];
    return t ? this.alSoltar(hash, Number(t.evento)).vuelve : null;
  }

  /** Los sellos que quedarían en el evento sin este, lo que gastó este y cuánto de lo pagado sobra. */
  private alSoltar(hash: string, evento: number): { quedan: Array<Record<string, unknown>>; suyo: number; vuelve: number } {
    const suma = (filas: Array<Record<string, unknown>>, campo: string) => filas.reduce((n, f) => n + Number(f[campo]), 0);
    const quedan = this.tandasVivas(evento).filter((f) => String(f.hash) !== hash);
    const suyo = suma(this.filas("SELECT cuantos FROM consumos WHERE hash = ?", hash), "cuantos");
    if (!quedan.length) return { quedan, suyo, vuelve: suyo };
    const premios = suma(quedan.filter((f) => !Number(f.cortesia) && !Number(f.fallo)), "premios");
    // Con solo tandas de cortesía o que fallaron, el evento sigue siendo uno.
    const haceFalta = premios > 0 ? sorteosDeUnSello(premios) : 1;
    return { quedan, suyo, vuelve: Math.max(0, suyo + suma(quedan, "pagado") - haceFalta) };
  }

  /** Pasa `cuantos` sorteos gastados de un sello a otro, sin tocar los derechos de donde salieron. */
  private pasar(de: string, a: string, cuantos: number): void {
    let falta = cuantos;
    for (const c of this.filas("SELECT derecho, cuantos FROM consumos WHERE hash = ? ORDER BY derecho", de)) {
      if (falta <= 0) return;
      const toma = Math.min(falta, Number(c.cuantos));
      const derecho = Number(c.derecho);
      if (toma === Number(c.cuantos)) this.sql.exec("DELETE FROM consumos WHERE hash = ? AND derecho = ?", de, derecho);
      else this.sql.exec("UPDATE consumos SET cuantos = cuantos - ? WHERE hash = ? AND derecho = ?", toma, de, derecho);
      this.sql.exec("INSERT INTO consumos (hash, derecho, cuantos) VALUES (?, ?, ?) ON CONFLICT(hash, derecho) DO UPDATE SET cuantos = consumos.cuantos + excluded.cuantos", a, derecho, toma);
      falta -= toma;
    }
  }

  /**
   * Lo que tienen apartado los eventos abiertos de una bolsa del día (la de la llave o la de las cuentas G), en stroops. Sin los eventos
   * de `menos`: lo apartado para alguien no lo frena a él.
   */
  apartado(llave: boolean, ahora: number, menos: readonly number[] = []): number {
    return this.apartados(llave, ahora).reduce((n, a) => (menos.includes(a.evento) ? n : n + a.quedan * a.cadaUna), 0);
  }

  /** A cuánto se apartó cada tanda que esos eventos todavía no usaron (la más barata), o null si no les queda ninguna apartada. */
  costoApartado(llave: boolean, ahora: number, propios: readonly number[]): number | null {
    const suyas = propios.length ? this.apartados(llave, ahora).filter((a) => a.quedan > 0 && propios.includes(a.evento)) : [];
    return suyas.length ? Math.min(...suyas.map((a) => a.cadaUna)) : null;
  }

  /**
   * Las tandas que cada evento abierto todavía no usó de las que apartó en esa bolsa, y lo que se aparta por cada una: lo que se
   * reservó para la que lo abrió (o lo que costó, si fue más) y lo guardado para su sorteo. Va lo reservado y no solo lo que cobró la
   * red, que suele ser menos: la tanda que sigue se reserva igual, y con lo justo de menos no entraba en su propio lugar. Uno que ya no
   * recibe ni una tanda de un premio sin gastar (llegó a sus premios o a sus tandas) no aparta nada: lo que siga abre otro.
   */
  private apartados(llave: boolean, ahora: number): Array<{ evento: number; quedan: number; cadaUna: number }> {
    if (this.sinTablas) return [];
    const lista: Array<{ evento: number; quedan: number; cadaUna: number }> = [];
    for (const f of this.filas(
      [
        "SELECT e.id AS id, e.inicio AS inicio, e.max_sin_llave AS max_sin_llave, e.abrio AS abrio, e.aparta AS aparta, e.reserva AS reserva, MAX(COALESCE(u.real, 0), COALESCE(u.estimado, 0)) AS costo",
        "FROM eventos e LEFT JOIN uso u ON u.hash = e.abrio WHERE e.inicio > ? AND e.llave = ? AND e.aparta > 0 AND e.cedio IS NULL",
      ].join(" "),
      ahora - EVENTO_MS,
      llave ? 1 : 0,
    )) {
      const tandas = this.tandasVivas(Number(f.id));
      const ev = this.conSusTandas(f, tandas);
      if (gastoEn(ev, 1, llave) !== 0) continue;
      // Una que falló también gastó de la bolsa.
      const usadas = tandas.filter((t) => Boolean(Number(t.llave)) === llave && String(t.hash) !== String(f.abrio)).length;
      lista.push({ evento: ev.id, quedan: Math.min(lugaresDe(ev, llave), Math.max(0, Number(f.aparta) - usadas)), cadaUna: Number(f.costo) + Number(f.reserva) });
    }
    return lista;
  }

  /** Si con alguno de esos eventos se le dio a su dueño pasar de `SELLOS_DE_REGALO` en esa bolsa. */
  tienePase(propios: readonly Abierto[], llave: boolean): boolean {
    return propios.some((ev) => this.filas("SELECT 1 AS n FROM eventos_pases WHERE evento = ? AND llave = ?", ev.id, llave ? 1 : 0).length > 0);
  }

  /** De quién son los eventos abiertos con ese pase en esa bolsa, una vez cada persona, con sus eventos. */
  conPase(llave: boolean, ahora: number): Array<{ dueno: Dueno; eventos: number[] }> {
    if (this.sinTablas) return [];
    const suyos = new Map<string, { dueno: Dueno; eventos: number[] }>();
    for (const f of this.filas("SELECT e.id AS id, e.usuario AS usuario, e.cuenta AS cuenta FROM eventos_pases p JOIN eventos e ON e.id = p.evento WHERE e.inicio > ? AND p.llave = ? ORDER BY e.id", ahora - EVENTO_MS, llave ? 1 : 0)) {
      const usuario = String(f.usuario);
      const de = suyos.get(usuario) ?? { dueno: { persona: usuario.startsWith("cuenta:") ? null : usuario, cuenta: f.cuenta === null ? null : String(f.cuenta) }, eventos: [] };
      de.eventos.push(Number(f.id));
      suyos.set(usuario, de);
    }
    return [...suyos.values()];
  }

  /**
   * Cuántas tandas más puede apartar un evento que se abre, con `libre` stroops en su bolsa después de su primer sello: las de
   * `TANDAS_APARTADAS`, o las que quepan. Un evento de un solo premio no se queda sin sellar porque no quepa la que sigue.
   */
  cuantasAparta(libre: number, cadaUna: number, llave: boolean, deCampana: boolean): number {
    const quiere = Math.min(TANDAS_APARTADAS, (llave || deCampana ? TANDAS_CON_LLAVE : TANDAS_SIN_LLAVE) - 1);
    if (cadaUna <= 0) return quiere;
    return Math.max(0, Math.min(quiere, Math.floor(libre / cadaUna)));
  }

  /**
   * Los sellos de una persona en las últimas 24 horas, por todos sus caminos, y cuándo se libera el lugar del que llena el tope. Uno
   * que no entró no cuenta, y uno que entró tarde y devolvió lo que gastó, tampoco. El que entró tarde y no tenía nada que devolver sí
   * cuenta: su devolución no gasta el tope de devoluciones, y este es el que acota cuántas veces se paga uno así.
   *
   * `conSorteo`: solo los que ocupan lugar en un evento, para lo que se le promete a quien solo tiene regalo. Uno que falló en la red o que
   * entró tarde no hizo su sorteo, y el evento tampoco lo cuenta.
   */
  delDia(d: Dueno, ahora: number, max: number, conSorteo = false): { usados: number; liberaEn: number | null } {
    const filas = this.sellosDe(d, "creado > ?", ahora - DIA_MS, conSorteo ? "AND estado <> 'fallo' AND hash NOT IN (SELECT hash FROM eventos_tandas WHERE evento = 0)" : "");
    const llena = filas.length >= max ? filas[filas.length - max] : undefined;
    return { usados: filas.length, liberaEn: llena ? Number(llena.creado) + DIA_MS : null };
  }

  /** Los sellos de una persona en un mes (`AAAA-MM`), por todos sus caminos y con las mismas reglas que los del día. */
  delMes(d: Dueno, mes: string): number {
    return this.sellosDe(d, "mes = ?", mes).length;
  }

  /** Los sellos que cuentan para los topes de una persona: los de su llave, los de sus cuentas de antes unidas y los de su cuenta. */
  private sellosDe(d: Dueno, filtro: "creado > ?" | "mes = ?", desde: number | string, yAdemas = ""): Array<Record<string, unknown>> {
    const donde = [...(d.persona !== null ? ["titular = ?", `cuenta IN (${CUENTAS_UNIDAS})`] : []), ...(d.cuenta !== null ? ["cuenta = ?"] : [])];
    const enlaces = [...(d.persona !== null ? [d.persona, d.persona, d.persona, d.persona] : []), ...(d.cuenta !== null ? [d.cuenta] : [])];
    const leer = (cual: string, valores: unknown[]) =>
      this.filas(`SELECT creado FROM uso WHERE metodo = 'seal' AND ${filtro} AND estado IN ${CUENTAN} AND hash NOT IN (SELECT hash FROM devoluciones WHERE sorteos > 0) ${yAdemas} AND (${cual}) ORDER BY creado`, desde, ...valores);
    try {
      return leer(donde.join(" OR "), enlaces);
    } catch {
      // Sin la tabla de las uniones, lo de cada camino.
      return d.persona !== null ? leer("titular = ?", [d.persona]) : leer("cuenta = ?", [d.cuenta]);
    }
  }

  /** Lo que se le dice al sitio, con lo abierto y lo que gastaría cada tanda. */
  paraElSitio(abiertos: readonly Abierto[], p: { llave: boolean; prendida: boolean; campana: { uno: boolean; dos: boolean; alAgrandar: boolean; cierres?: number }; lugar: boolean; caben?: LoQueCabe | undefined; tope: EventoParaElSitio["tope"]; empresa?: EventoParaElSitio["empresa"] }, ahora: number): EventoParaElSitio {
    const usa: EventoParaElSitio["usa"] = [];
    for (let premios = 1; premios <= PREMIOS_MAXIMO; premios++) {
      const { cuantos } = planDe(abiertos, premios, p.llave, p.prendida);
      const ultima = usa[usa.length - 1];
      if (ultima?.usa === cuantos) ultima.hasta = premios;
      else usa.push({ hasta: premios, usa: cuantos });
    }
    // El de hoy: donde entra una tanda sin gastar o, si ya no entra ninguna, el último.
    const primera = planDe(abiertos, 1, p.llave, p.prendida);
    const hoy = (primera.que === "entra" ? abiertos.find((ev) => ev.id === primera.evento) : undefined) ?? abiertos[abiertos.length - 1];
    const tandas = p.llave ? TANDAS_CON_LLAVE : p.campana.uno ? (p.campana.cierres ?? TANDAS_CON_LLAVE) : TANDAS_SIN_LLAVE;
    const caben = Math.min(tandas, p.lugar && p.caben ? p.caben.todos : tandas);
    return {
      prendida: p.prendida,
      horas: EVENTO_MS / 3_600_000,
      tandas,
      premios: 50,
      ...(p.campana.uno && p.prendida ? { deCampana: true as const } : {}),
      ...(p.campana.dos && p.prendida ? { deCampanaConDos: true as const } : {}),
      ...(p.campana.alAgrandar && p.prendida ? { deCampanaAlAgrandar: true as const } : {}),
      abierto: hoy ? { faltaMs: hoy.inicio + EVENTO_MS - ahora, lleva: hoy.tandas + hoy.cortesias, quedan: lugaresDe(hoy, p.llave) } : null,
      usa,
      cortesia: p.prendida ? (cortesiaDe(abiertos, p.llave)?.quedan ?? 0) : 0,
      lugar: p.lugar,
      ...(p.lugar && p.caben && p.caben.seguros < caben ? { caben: null } : caben < tandas ? { caben } : {}),
      ...(p.empresa ? { empresa: p.empresa } : {}),
      tope: p.tope,
    };
  }

  /** Lo de los eventos para el estado de quien opera: cuántos hay abiertos y lo que tienen apartado en cada bolsa. Sin cuentas. */
  resumen(ahora: number): { abiertos: number; apartadoCuentas: number; apartadoLlave: number } {
    const n = this.sinTablas ? 0 : Number(this.filas("SELECT COUNT(*) AS n FROM eventos WHERE inicio > ?", ahora - EVENTO_MS)[0]?.n ?? 0);
    return { abiertos: n, apartadoCuentas: this.apartado(false, ahora), apartadoLlave: this.apartado(true, ahora) };
  }

  /** Borra los eventos de antes de `antes`, con sus sellos. */
  purgar(antes: number): void {
    if (this.sinTablas) return;
    this.sql.exec("DELETE FROM eventos_tandas WHERE evento IN (SELECT id FROM eventos WHERE inicio < ?)", antes);
    this.sql.exec("DELETE FROM eventos_tandas WHERE evento = 0 AND ms < ?", antes);
    this.sql.exec("DELETE FROM eventos_pases WHERE evento IN (SELECT id FROM eventos WHERE inicio < ?)", antes);
    this.sql.exec("DELETE FROM eventos WHERE inicio < ?", antes);
  }

  /** Las tablas para el exporte, o nada si nunca se abrió un evento: sin la regla, el exporte es el de siempre. Los pases, solo si hay alguno. */
  exportar(): Record<string, Array<Record<string, unknown>>> {
    if (this.sinTablas) return {};
    const eventos = this.filas("SELECT * FROM eventos ORDER BY id");
    const eventos_pases = this.filas("SELECT * FROM eventos_pases ORDER BY evento, llave");
    return eventos.length ? { eventos, eventos_tandas: this.filas("SELECT * FROM eventos_tandas ORDER BY ms, hash"), ...(eventos_pases.length ? { eventos_pases } : {}) } : {};
  }

  /**
   * Lee con el filtro de `eventos` de un dueño: los de la persona, los de sus cuentas de antes unidas y los de la cuenta. Si `uniones`
   * no se puede leer, los de cada camino, como hace la bolsa.
   */
  private delDueno(d: Dueno, leer: (donde: string, enlaces: unknown[]) => Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    const suyos: string[] = [];
    const enlaces: unknown[] = [];
    if (d.persona !== null) {
      suyos.push("usuario = ?");
      enlaces.push(d.persona);
    }
    if (d.cuenta !== null) {
      suyos.push("cuenta = ?");
      enlaces.push(d.cuenta);
    }
    if (!suyos.length) return [];
    if (d.persona !== null) {
      const p = d.persona;
      try {
        return leer([...suyos, deLasCuentasDeAntes("?")].join(" OR "), [...enlaces, p, p, p, p]);
      } catch {
        // Sin las uniones, solo lo suyo.
      }
    }
    return leer(suyos.join(" OR "), enlaces);
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }
}
