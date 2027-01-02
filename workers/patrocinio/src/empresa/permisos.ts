/**
 * El permiso de una persona para cerrar la lista de un evento de empresa con su huella (`empresa_permisos`). Uno por evento, y un evento
 * es de una sola persona. Con él, el sello de ese evento no gasta nada de lo suyo.
 *
 * Vale mientras el sorteo esté sin hacer: con un sello que entró o que está en camino no hay otro, y los que no entraron se reintentan
 * hasta `INTENTOS_POR_EVENTO`. La hora del sorteo que guarda no lo vence: se usa solo cuando la sala no contesta. Cambiar el día la
 * escribe de nuevo.
 *
 * También acá se anota el sello que entró y si la sala ya lo sabe: el portero se lo lleva él mismo (`a-la-sala.ts`), avise o no la
 * página. El sello lo dice la red (`sellos_llave`), nunca el pedido. Nada se borra: un evento que ya se usó no se vuelve a abrir.
 *
 * Todo es síncrono: se llama adentro del tramo que escribe.
 */
import { DIA_MS } from "../config";
import type { Sql } from "../cupos";
import { EVENTOS_DEL_PILOTO_POR_DIA } from "./config-empresa";

export const TABLAS_DE_EMPRESA: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  [
    "empresa_permisos",
    [
      "CREATE TABLE IF NOT EXISTS empresa_permisos (evento TEXT PRIMARY KEY, persona TEXT NOT NULL, sorteo INTEGER NOT NULL, premios INTEGER NOT NULL,",
      "intentos INTEGER NOT NULL DEFAULT 0, sello TEXT, creado INTEGER NOT NULL, numero TEXT, dicho TEXT, vueltas INTEGER NOT NULL DEFAULT 0, proximo INTEGER)",
    ].join(" "),
  ],
  ["empresa_permisos_persona", "CREATE INDEX IF NOT EXISTS empresa_permisos_persona ON empresa_permisos (persona, creado)"],
  ["empresa_permisos_proximo", "CREATE INDEX IF NOT EXISTS empresa_permisos_proximo ON empresa_permisos (proximo)"],
];

/** Cuántos sellos que no entraron se pagan por evento, como mucho. */
export const INTENTOS_POR_EVENTO = 4;
/** Cuánto antes y cuánto después de la hora guardada se cierra sin poder preguntarle a la sala. */
export const SIN_SALA_ANTES_MS = 12 * 3_600_000;
export const SIN_SALA_DESPUES_MS = 24 * 3_600_000;
/** Cada cuánto se le vuelve a llevar un sello a la sala que no contestó, y después cada cuánto. */
const ESPERAS_MS = [5_000, 15_000, 30_000, 60_000];
const ESPERA_LARGA_MS = 5 * 60_000;
/** Hasta cuándo se insiste. La sala ya no existe: vive un día. */
const INSISTIR_MS = 2 * DIA_MS;

/** Los estados de un sello con el que no hay otro: entró, o todavía puede entrar. */
const CON_SELLO = "('reservado','enviado','ok','ajeno-por-ver','ajeno')";

export interface PermisoPedido {
  persona: string;
  evento: string;
  /** Cuándo se sortea, en ms. */
  sorteo: number;
  premios: number;
}

export interface FilaDePermiso extends PermisoPedido {
  intentos: number;
  /** El hash del sello que entró, o null. */
  sello: string | null;
  /** El número de su sorteo en la red, o null si no se pudo leer. */
  numero: string | null;
  /** Lo último que dijo la sala de ese sello, cuando ya no hay nada que llevarle, o `sin-numero`: entró y todavía no se sabe cuál es. */
  dicho: string | null;
}

export type PermisoDado = "ok" | "ya" | "sin-derecho" | "evento-usado" | "apagada";
/** Por qué no se paga el sello de un evento. */
export type SinPermiso = "sin-permiso" | "premios" | "usado" | "intentos";

export class Permisos {
  constructor(private readonly sql: Sql) {}

  leer(evento: string): FilaDePermiso | null {
    const f = this.sql.exec("SELECT * FROM empresa_permisos WHERE evento = ?", evento).toArray()[0];
    if (!f) return null;
    const texto = (x: unknown): string | null => (typeof x === "string" ? x : null);
    return {
      evento: String(f.evento),
      persona: String(f.persona),
      sorteo: Number(f.sorteo),
      premios: Number(f.premios),
      intentos: Number(f.intentos),
      sello: texto(f.sello),
      numero: texto(f.numero),
      dicho: texto(f.dicho),
    };
  }

  /** Si este evento ya tiene su sello, o uno en camino. */
  conSello(evento: string): boolean {
    return (
      this.sql.exec("SELECT 1 AS n FROM empresa_permisos WHERE evento = ? AND sello IS NOT NULL", evento).toArray().length > 0 ||
      this.sql.exec(`SELECT 1 AS n FROM sellos_llave WHERE evento = ? AND estado IN ${CON_SELLO} LIMIT 1`, evento).toArray().length > 0
    );
  }

  /**
   * Da el permiso de un evento. El que ya lo tiene y todavía no selló lo recibe otra vez, con la hora y los premios de ahora: es lo que
   * pasa al cambiar el día, y vale también en pausa. `puede`: si esa persona puede abrir uno nuevo sin pagarlo.
   */
  dar(p: PermisoPedido, ahora: number, o: { puede: boolean; pausa: boolean }): PermisoDado {
    return this.sql.transaccion(() => {
      const de = this.leer(p.evento);
      if (de && (de.persona !== p.persona || this.conSello(p.evento))) return "evento-usado";
      if (de) {
        this.sql.exec("UPDATE empresa_permisos SET sorteo = ?, premios = ? WHERE evento = ?", p.sorteo, p.premios, p.evento);
        return "ya";
      }
      if (o.pausa) return "apagada";
      const hoy = Number(this.sql.exec("SELECT COUNT(*) AS n FROM empresa_permisos WHERE persona = ? AND creado > ?", p.persona, ahora - DIA_MS).toArray()[0]?.n ?? 0);
      if (!o.puede || hoy >= EVENTOS_DEL_PILOTO_POR_DIA) return "sin-derecho";
      this.sql.exec("INSERT INTO empresa_permisos (evento, persona, sorteo, premios, creado) VALUES (?, ?, ?, ?, ?)", p.evento, p.persona, p.sorteo, p.premios, ahora);
      return "ok";
    });
  }

  /** Si esa persona puede pagar ahora un sello de ese evento con esa cantidad de ganadores. Solo mira. */
  paraSellar(p: { persona: string; evento: string; ganadores: number }): { ok: true; sorteo: number } | { ok: false; razon: SinPermiso } {
    const f = this.leer(p.evento);
    if (!f || f.persona !== p.persona) return { ok: false, razon: "sin-permiso" };
    if (this.conSello(p.evento)) return { ok: false, razon: "usado" };
    if (f.premios !== p.ganadores) return { ok: false, razon: "premios" };
    if (f.intentos >= INTENTOS_POR_EVENTO) return { ok: false, razon: "intentos" };
    return { ok: true, sorteo: f.sorteo };
  }

  sumarIntento(evento: string): void {
    this.sql.exec("UPDATE empresa_permisos SET intentos = intentos + 1 WHERE evento = ?", evento);
  }

  /**
   * Los sellos que entraron desde la última vez quedan anotados en su permiso, con su número, para llevárselos a la sala. Uno sin número
   * (la red lo confirmó y no dijo cuál es) queda a la espera: si se sabe después, se le lleva. Devuelve los eventos de los que recién se
   * ven así, para avisarle una vez a quien opera.
   */
  anotarLosQueEntraron(ahora: number): string[] {
    return this.sql.transaccion(() => {
      const nuevos = this.sql
        .exec("SELECT s.evento AS evento, s.hash_interno AS hash, s.sorteo AS numero, p.dicho AS dicho FROM sellos_llave s JOIN empresa_permisos p ON p.evento = s.evento WHERE p.sello IS NULL AND s.estado IN ('ok','ajeno') AND s.hash_interno IS NOT NULL")
        .toArray();
      const sinNumero: string[] = [];
      for (const s of nuevos) {
        const evento = String(s.evento);
        if (typeof s.numero === "string") this.sql.exec("UPDATE empresa_permisos SET sello = ?, numero = ?, proximo = ?, dicho = NULL WHERE evento = ? AND sello IS NULL", String(s.hash), s.numero, ahora, evento);
        else if (s.dicho !== "sin-numero") {
          this.sql.exec("UPDATE empresa_permisos SET dicho = 'sin-numero' WHERE evento = ?", evento);
          sinNumero.push(evento);
        }
      }
      return sinNumero;
    });
  }

  /** Los sellos que hay que llevarle a la sala ahora. */
  porLlevar(ahora: number): Array<{ evento: string; numero: string; vueltas: number }> {
    return this.sql
      .exec("SELECT evento, numero, vueltas FROM empresa_permisos WHERE numero IS NOT NULL AND proximo IS NOT NULL AND proximo <= ? ORDER BY proximo LIMIT 10", ahora)
      .toArray()
      .map((f) => ({ evento: String(f.evento), numero: String(f.numero), vueltas: Number(f.vueltas) }));
  }

  /**
   * Lo que dijo la sala de un sello que se le llevó. Con null (no contestó) o `abierta` (su lista está abierta otra vez, y se puede volver a
   * cerrar) se vuelve a llevar más tarde, hasta `INSISTIR_MS`.
   */
  anotarLoQueDijo(evento: string, dijo: string | null, ahora: number): void {
    if (dijo !== null && dijo !== "abierta") {
      this.sql.exec("UPDATE empresa_permisos SET dicho = ?, proximo = NULL WHERE evento = ?", dijo, evento);
      return;
    }
    const vueltas = Number(this.sql.exec("SELECT vueltas FROM empresa_permisos WHERE evento = ?", evento).toArray()[0]?.vueltas ?? 0);
    const espera = ESPERAS_MS[vueltas] ?? ESPERA_LARGA_MS;
    if (vueltas * ESPERA_LARGA_MS > INSISTIR_MS) this.sql.exec("UPDATE empresa_permisos SET dicho = 'sin-respuesta', proximo = NULL WHERE evento = ?", evento);
    else this.sql.exec("UPDATE empresa_permisos SET vueltas = vueltas + 1, proximo = ? WHERE evento = ?", ahora + espera, evento);
  }

  /** Cuándo hay que volver a llevar algo (ms), o null si no queda nada. */
  proximo(): number | null {
    const n = this.sql.exec("SELECT MIN(proximo) AS n FROM empresa_permisos WHERE proximo IS NOT NULL").toArray()[0]?.n;
    return n === null || n === undefined ? null : Number(n);
  }

  /** Para el estado del portero, sin personas ni eventos: cuántos se dieron en 24 horas y cuántos sellos la sala todavía no sabe. */
  resumen(ahora: number): { permisos24h: number; sinLlevar: number } {
    const n = (consulta: string, ...x: unknown[]): number => Number(this.sql.exec(consulta, ...x).toArray()[0]?.n ?? 0);
    return {
      permisos24h: n("SELECT COUNT(*) AS n FROM empresa_permisos WHERE creado > ?", ahora - DIA_MS),
      sinLlevar: n("SELECT COUNT(*) AS n FROM empresa_permisos WHERE proximo IS NOT NULL OR dicho IN ('no-coincide','sin-respuesta','sin-numero')"),
    };
  }
}

/** Si a esta hora se cierra igual cuando la sala no contesta. */
export const seCierraSinLaSala = (sorteo: number, ahora: number): boolean => ahora >= sorteo - SIN_SALA_ANTES_MS && ahora <= sorteo + SIN_SALA_DESPUES_MS;
