/**
 * Las selladoras (decisiones 3 y 12 del diseño): las cuentas G que mandan los sellos con la llave. Arrancan dos. Cada una tiene
 * solo su reserva: toda comisión la paga la patrocinadora con su aumento de comisión, así que lo que se podría sacar con la
 * llave del Worker es casi nada. Una sola llave del Worker (`CLAVE_SELLADORAS`) está agregada como firmante de peso 1 en todas;
 * la maestra de cada una queda fuera del Worker.
 *
 * Una selladora es una secuencia, y la red guarda una sola transacción pendiente por cuenta de origen: cada una pasa por su
 * cerrojo (`Cerrojo`, el mismo del desplegador), tomado desde que se arma un sello hasta que la red dice SUCCESS o FAILED, o
 * hasta que pasan `max_time` más 60 s. El cerrojo de la memoria se suelta al reiniciarse el objeto; el de la base no
 * (`selladoraOcupadaEnLaBase`): la tabla `selladoras` guarda el hash pendiente de cada una y hasta cuándo puede entrar. Si esa
 * lectura falla, cuenta como ocupada: ante la duda no se arma otro sello con la misma secuencia.
 *
 * `GrupoDeSelladoras.tomar` prueba una por una y corre el trabajo con la primera libre. Con todas tomadas, null en el acto: la
 * ruta contesta 503 `ocupado` con `reintentarEn` y el sitio repite el mismo pedido con la misma firma.
 *
 * El grupo guarda además los turnos de los sobres (`TurnosDeSobres`): en la memoria del objeto, la ruta que decide si deshace un
 * rechazo limpio y el reenvío de la alarma nunca se pisan.
 */
import type { Sql } from "../cupos";
import type { Firmante } from "../servicio";
import { Cerrojo } from "./desplegador";

/** Pasado el `max_time` del sello más este margen, ya no puede estar en la cola de la red: la selladora queda libre. */
export const MARGEN_SELLADORA_S = 60;

/**
 * Si la selladora tiene en la base un sello que todavía puede entrar: un hash pendiente cuyo `max_time` más el margen no pasó.
 * Sin fila, libre. Lanza si la lectura falla (y el cerrojo la cuenta como ocupada).
 */
export function selladoraOcupadaEnLaBase(sql: Sql, cuenta: string, ahora: number): boolean {
  const f = sql.exec("SELECT hash_pendiente, max_time FROM selladoras WHERE cuenta = ?", cuenta).toArray()[0];
  if (!f || f.hash_pendiente === null || f.hash_pendiente === undefined) return false;
  const hasta = Number(f.max_time);
  if (!Number.isSafeInteger(hasta)) return true;
  return Math.floor(ahora / 1000) <= hasta + MARGEN_SELLADORA_S;
}

/** Las filas de las selladoras de la configuración, sin pisar las que ya están. Solo con la llave prendida. */
export function asegurarSelladoras(sql: Sql, cuentas: readonly string[], ahora: number): void {
  for (const c of cuentas) sql.exec("INSERT OR IGNORE INTO selladoras (cuenta, hash_pendiente, max_time, actualizada) VALUES (?, NULL, NULL, ?)", c, ahora);
}

/** Anota el sello pendiente de una selladora (en el tramo que reserva). */
export function anotarPendiente(sql: Sql, cuenta: string, hash: string, maxTime: number, ahora: number): void {
  sql.exec(
    "INSERT INTO selladoras (cuenta, hash_pendiente, max_time, actualizada) VALUES (?, ?, ?, ?) ON CONFLICT(cuenta) DO UPDATE SET hash_pendiente = excluded.hash_pendiente, max_time = excluded.max_time, actualizada = excluded.actualizada",
    cuenta,
    hash,
    maxTime,
    ahora,
  );
}

/** Suelta la selladora que tenía pendiente `hash` (si todavía es ese): el sello entró, falló o ya no puede entrar. */
export function soltarPendiente(sql: Sql, hash: string, ahora: number): void {
  sql.exec("UPDATE selladoras SET hash_pendiente = NULL, max_time = NULL, actualizada = ? WHERE hash_pendiente = ?", ahora, hash);
}

/** Cuántas selladoras tienen un sello que todavía puede entrar, según la base. Para el estado. */
export function selladorasTomadas(sql: Sql, ahora: number): number {
  return Number(
    sql.exec("SELECT COUNT(*) AS n FROM selladoras WHERE hash_pendiente IS NOT NULL AND max_time IS NOT NULL AND max_time + ? >= ?", MARGEN_SELLADORA_S, Math.floor(ahora / 1000)).toArray()[0]?.n ?? 0,
  );
}

/** Una selladora: su cuenta y su cerrojo, que firma con la llave del Worker agregada a la cuenta. */
export class Selladora extends Cerrojo {}

/**
 * Los turnos de un mismo sobre entre la ruta y la alarma, en la memoria del objeto (se pierden al reiniciarse, con la ruta que
 * los tenía). Mientras la ruta decide si deshace un rechazo limpio, la alarma no reenvía ese sobre. Y la ruta, antes de decidir,
 * espera el reenvío que ya estaba en vuelo: si la red lo tomó, la fila ya está `enviado` y no se deshace. Mirar y anotar van sin
 * esperas en el medio: el objeto corre de a un evento por vez, así que nadie se mete entre las dos cosas.
 */
export class TurnosDeSobres {
  private readonly decidiendo = new Set<string>();
  private readonly enVuelo = new Map<string, Promise<void>>();

  /** La ruta decide sobre el sobre `hash`: primero espera el reenvío en vuelo, y hasta que termine nadie lo reenvía. */
  async decidir<T>(hash: string, decision: () => Promise<T>): Promise<T> {
    this.decidiendo.add(hash);
    try {
      await this.enVuelo.get(hash);
      return await decision();
    } finally {
      this.decidiendo.delete(hash);
    }
  }

  /**
   * La alarma reenvía el sobre `hash` con `envio`, salvo que la ruta lo esté decidiendo, que ya haya otro reenvío en vuelo o que
   * `sigue` diga que ya no corresponde (la fila releída ya no está reservada con ese sobre): entonces no hace nada y devuelve
   * falso. Mirar, releer y empezar el envío van en el mismo tramo, sin esperas en el medio. Lo que lance `envio` se lanza igual.
   */
  async reenviar(hash: string, sigue: () => boolean, envio: () => Promise<void>): Promise<boolean> {
    if (this.decidiendo.has(hash) || this.enVuelo.has(hash) || !sigue()) return false;
    const vuelo = envio();
    // Lo que espera la ruta nunca falla: solo dice cuándo terminó.
    const fin = vuelo.then(
      () => undefined,
      () => undefined,
    );
    this.enVuelo.set(hash, fin);
    try {
      await vuelo;
      return true;
    } finally {
      if (this.enVuelo.get(hash) === fin) this.enVuelo.delete(hash);
    }
  }
}

export interface OpcionesDelGrupo {
  /** Las cuentas G de la configuración (`CUENTAS_SELLADORAS`), en orden. */
  cuentas: readonly string[];
  /** La llave del Worker (`CLAVE_SELLADORAS`): firmante de peso 1 en todas. */
  firmante: Firmante;
  sql: Sql;
  reloj: () => number;
}

export class GrupoDeSelladoras {
  readonly selladoras: readonly Selladora[];
  /** Los turnos de los sobres entre la ruta y la alarma (ver `TurnosDeSobres`). */
  readonly turnos = new TurnosDeSobres();
  /**
   * La secuencia del último permiso por horas que entró desde cada selladora, en la memoria del objeto. Los sellos dejan la suya en
   * `sellos_llave`, y un permiso no tiene fila ahí: sin esto, un RPC atrasado haría salir el sello siguiente con una secuencia usada.
   */
  private readonly usadas = new Map<string, bigint>();

  anotarUsada(cuenta: string, secuencia: bigint): void {
    if (secuencia > (this.usadas.get(cuenta) ?? 0n)) this.usadas.set(cuenta, secuencia);
  }

  /** La secuencia que dijo la red, o la del último permiso que entró si es mayor. */
  alDia(cuenta: string, leida: bigint): bigint {
    const usada = this.usadas.get(cuenta) ?? 0n;
    return usada > leida ? usada : leida;
  }

  constructor(o: OpcionesDelGrupo) {
    if (o.cuentas.length < 1 || new Set(o.cuentas).size !== o.cuentas.length) throw new Error("selladoras-cuentas");
    this.selladoras = o.cuentas.map((cuenta) => new Selladora({ cuenta, firmante: o.firmante, ocupadoEnLaBase: () => selladoraOcupadaEnLaBase(o.sql, cuenta, o.reloj()) }));
  }

  /** Las cuentas del grupo, en orden. */
  get cuentas(): string[] {
    return this.selladoras.map((s) => s.cuenta);
  }

  /**
   * Corre `fn` con la primera selladora libre, o null en el acto si están todas tomadas. Mirar y tomar es una sola jugada por
   * selladora, sin await en el medio: dos pedidos a la vez nunca toman la misma.
   */
  tomar<T>(desde: number, fn: (s: Selladora, retener: (p: Promise<unknown>) => void) => Promise<T>): Promise<T> | null {
    for (const s of this.selladoras) {
      const trabajo = s.tomar(desde, (retener) => fn(s, retener));
      if (trabajo) return trabajo;
    }
    return null;
  }

  /** Cuántas están libres ahora (en la memoria y en la base). */
  libres(): number {
    return this.selladoras.filter((s) => !s.ocupado()).length;
  }
}
