/**
 * Quién ganó en un evento pagado de una empresa (issue 848). La lista de una campaña de personas no lleva cuentas, así que el portero no
 * puede saberlo mirando la red: se lo dice la sala, con el secreto que comparten (`acceso-ganadora.ts`), cuando quien ganó deja la cuenta
 * donde recibe su premio. El portero comprueba en su propia base que esa empresa pagó ese evento y que no se le devolvió.
 *
 * Sirve para dos cosas:
 *
 * 1. **Su cuenta se abre siempre.** `PuertaAltas.gratis` pregunta `gano`: con un sí, ni el tope del día de la puerta general ni el piso de
 *    créditos la frenan, y su alta no cuenta para ese tope (`ALTA_DE_QUIEN_GANO`). Nadie espera a otra persona.
 * 2. **Su premio se manda como premio.** `pagos-servicio.ts` pregunta `debe`: si ese premio, de ese evento y ese puesto, todavía no se mandó.
 *
 * Los topes no hacen esperar a nadie: los puestos que admite un evento (`ALTAS_POR_EVENTO`) y `CUENTAS_POR_PUESTO`. Una cuenta que Tinkazo
 * no abrió (de un celular prestado, o de afuera) deja su lugar a la que viene después. Con las dos abiertas no se anota otra, y esa entra por
 * la puerta general con las reglas de siempre. Un evento devuelto después del aviso deja de contar (`SIN_DEVOLVER`).
 *
 * Una fila por evento, puesto y cuenta, y se borra un día después de que vence el premio (`purgar`). No va al exporte: una copia la guardaría
 * más de lo que dicen los Términos, y sin ella nadie pierde nada. Es código síncrono, como `cupos.ts`:
 * mirar y escribir es una sola jugada. La tabla nace aparte, con su propio try/catch: si falla, esto queda apagado y los sellos siguen.
 */
import { ALTA_DE_QUIEN_GANO, REF_CAMPANA } from "./altas";
import { ALTAS_POR_EVENTO } from "./altas-pagadas";
import { Apartado } from "./apartado";
import { DIA_MS } from "./config";
import type { Sql } from "./cupos";

/** Cuántas cuentas se anotan por puesto, y las más que se abren así: la que dejó quien ganó, y una más si la cambia. */
export const CUENTAS_POR_PUESTO = 2;
/** Cuánto se guarda una fila después del plazo de su premio. */
export const MARGEN_DESPUES_DEL_PLAZO_MS = DIA_MS;
/** Lo más lejos que puede estar el plazo de un premio: la sala dice 7 días. */
const PLAZO_MAXIMO_MS = 30 * DIA_MS;

/** Un premio de una campaña: de qué evento y de qué puesto. */
export interface PremioDeCampana {
  evento: string;
  puesto: number;
}

/** Lo que dice el sitio de un pago: de qué premio de una campaña es. Una página de antes no dice el puesto. */
export interface PremioDicho {
  evento: string;
  puesto: number | null;
}

/** Lo que dice la sala, ya leído. */
export interface AvisoDeGanadora extends PremioDeCampana {
  /** La cuenta G de la empresa, la que pagó el evento. */
  organizadora: string;
  /** La cuenta G donde recibe quien ganó. */
  cuenta: string;
  /** El premio, en diezmillonésimas de dólar digital. */
  monto: bigint;
  /** Hasta cuándo espera ese premio (ms). */
  hasta: number;
  /** La red ya muestra que ese premio le llegó a esa cuenta. */
  mandado: boolean;
}

/** `ok`, o por qué no se anotó: el puesto no existe, ese puesto ya anotó sus cuentas, el plazo no sirve o el evento no figura como pagado. */
export type Anotada = "ok" | "puesto" | "cuentas" | "plazo" | "evento-sin-pagar";

/** Que Tinkazo no devolvió la inscripción de ese evento, también si la devolvió después de que se anotó a quien ganó. */
const SIN_DEVOLVER = "evento NOT IN (SELECT evento FROM campanas_devueltas)";

const CREACIONES = [
  "CREATE TABLE IF NOT EXISTS ganadoras (evento TEXT NOT NULL, puesto INTEGER NOT NULL, cuenta TEXT NOT NULL, organizadora TEXT NOT NULL, " +
    "monto TEXT NOT NULL, hasta INTEGER NOT NULL, mandada INTEGER, PRIMARY KEY (evento, puesto, cuenta))",
  "CREATE INDEX IF NOT EXISTS ganadoras_cuenta ON ganadoras (cuenta)",
];

export class Ganadoras {
  private creada = true;

  constructor(private readonly sql: Sql) {
    try {
      for (const consulta of CREACIONES) this.sql.exec(consulta);
    } catch {
      this.creada = false;
    }
  }

  /** Si la tabla está. Sin ella no se atiende ningún aviso, y todo sigue como sin este registro. */
  disponible(): boolean {
    return this.creada;
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.creada ? this.sql.exec(consulta, ...enlaces).toArray() : [];
  }

  /** Anota que esa cuenta ganó. Repetirlo no escribe nada. */
  anotar(a: AvisoDeGanadora, ahora: number): Anotada {
    if (a.puesto >= ALTAS_POR_EVENTO) return "puesto";
    if (a.hasta <= ahora || a.hasta > ahora + PLAZO_MAXIMO_MS) return "plazo";
    const pagado = this.filas(
      "SELECT 1 AS n FROM derechos WHERE ref = ? AND cuenta = ? AND origen = 'campana' AND NOT EXISTS (SELECT 1 FROM campanas_devueltas WHERE evento = ?)",
      `${REF_CAMPANA}${a.evento}`,
      a.organizadora,
      a.evento,
    );
    if (pagado.length === 0) return "evento-sin-pagar";
    const suyas = this.filas("SELECT cuenta, mandada FROM ganadoras WHERE evento = ? AND puesto = ?", a.evento, a.puesto);
    if (suyas.some((f) => f.cuenta === a.cuenta)) return "ok";
    if (suyas.length >= CUENTAS_POR_PUESTO) {
      // La que tiene un alta ya se abrió, o se está por abrir. Se mira cualquier alta: pasado un día ya no dice que nació por ganar.
      const sinAbrir = this.filas(
        "SELECT cuenta FROM ganadoras WHERE evento = ? AND puesto = ? AND cuenta NOT IN (SELECT cuenta FROM altas WHERE cuenta IS NOT NULL) ORDER BY rowid LIMIT 1",
        a.evento,
        a.puesto,
      )[0];
      if (!sinAbrir) return "cuentas";
      this.sql.exec("DELETE FROM ganadoras WHERE evento = ? AND puesto = ? AND cuenta = ?", a.evento, a.puesto, sinAbrir.cuenta);
    }
    this.sql.exec(
      "INSERT INTO ganadoras (evento, puesto, cuenta, organizadora, monto, hasta, mandada) VALUES (?, ?, ?, ?, ?, ?, ?)",
      a.evento,
      a.puesto,
      a.cuenta,
      a.organizadora,
      a.monto.toString(),
      a.hasta,
      suyas[0]?.mandada ?? null,
    );
    return "ok";
  }

  /** El premio de ese puesto salió: lo vio el portero en su propio pago, o la sala en la red. Repetirlo no hace nada. */
  mandada(p: PremioDeCampana, ahora: number): void {
    if (this.creada) this.sql.exec("UPDATE ganadoras SET mandada = ? WHERE evento = ? AND puesto = ? AND mandada IS NULL", ahora, p.evento, p.puesto);
  }

  /** Si esa cuenta ganó en un evento pagado y su premio todavía está en plazo. */
  gano(cuenta: string, ahora: number): boolean {
    return this.filas(`SELECT 1 AS n FROM ganadoras WHERE cuenta = ? AND hasta > ? AND ${SIN_DEVOLVER} LIMIT 1`, cuenta, ahora).length > 0;
  }

  /** Si `organizadora` todavía le debe a `cuenta` ese premio, con ese monto exacto. */
  debe(p: PremioDeCampana, organizadora: string, cuenta: string, monto: bigint): boolean {
    const consulta = `SELECT 1 AS n FROM ganadoras WHERE evento = ? AND puesto = ? AND cuenta = ? AND organizadora = ? AND monto = ? AND mandada IS NULL AND ${SIN_DEVOLVER}`;
    return this.filas(consulta, p.evento, p.puesto, cuenta, organizadora, monto.toString()).length > 0;
  }

  /**
   * Borra las filas que pasaron su plazo y el margen, y contesta cuándo hay que volver a limpiar (ms), o null si no queda ninguna. El alta que
   * nació así queda como cualquier otra de la puerta general: pasado un día ya no cuenta para su tope, y no hace falta saber que ganó. Con
   * ellas se olvida también qué pagos fueron sus premios (`apartado.ts`).
   */
  purgar(ahora: number): number | null {
    if (!this.creada) return null;
    Apartado.olvidarEnvios(this.sql, ahora - MARGEN_DESPUES_DEL_PLAZO_MS);
    this.sql.exec("DELETE FROM ganadoras WHERE hasta <= ?", ahora - MARGEN_DESPUES_DEL_PLAZO_MS);
    this.sql.exec(`UPDATE altas SET ref = 'gratis:' || usuario WHERE substr(ref, 1, ${ALTA_DE_QUIEN_GANO.length}) = '${ALTA_DE_QUIEN_GANO}' AND creada <= ?`, ahora - DIA_MS);
    const primera = this.filas("SELECT MIN(hasta) AS hasta FROM ganadoras")[0]?.hasta;
    return typeof primera === "number" ? primera + MARGEN_DESPUES_DEL_PLAZO_MS : null;
  }
}
