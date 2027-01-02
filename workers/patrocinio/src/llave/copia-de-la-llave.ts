/**
 * Si la llave de un aparato se copia a los otros equipos de la persona, y qué administrador de contraseñas la guarda (issue 850). Las dos
 * cosas las dice el aparato en los datos del autenticador: dos banderas, que vienen al crear y en cada huella, y el número del
 * administrador, que viene solo al crear. Una llave sin copia se pierde con el aparato, y por eso se cuentan.
 *
 * Se guarda solo con el permiso por horas prendido, en dos columnas de `cuentas_llave`. Al estado sale cuántas hay de cada una, nunca de quién.
 */
import { BANDERA_PUEDE_RESPALDARSE, BANDERA_RESPALDADA } from "../../../../src/llave/firma";
import type { Sql } from "../cupos";
import { EVENTO_MS } from "../eventos";

/** Lo que se guarda en `cuentas_llave.copiada`. */
export const COPIA = { no: 0, puede: 1, si: 2 } as const;

/** Las banderas están después de los 32 bytes del hash del RP ID. */
const BANDERAS = 32;
/** El número del administrador: 16 bytes, después de las banderas y de los 4 del contador. */
const MODELO = 37;

/** Si la llave no se copia, se puede copiar y todavía no, o ya está copiada. */
export function copiaDe(authenticatorData: Uint8Array): number {
  const banderas = authenticatorData[BANDERAS] ?? 0;
  return (banderas & BANDERA_RESPALDADA) !== 0 ? COPIA.si : (banderas & BANDERA_PUEDE_RESPALDARSE) !== 0 ? COPIA.puede : COPIA.no;
}

/** El número del administrador de contraseñas, como se publica, o null si el aparato no lo dijo (todo en cero). Solo en los datos de crear. */
export function guardadaEn(authenticatorData: Uint8Array): string | null {
  const modelo = authenticatorData.subarray(MODELO, MODELO + 16);
  if (modelo.length !== 16 || modelo.every((b) => b === 0)) return null;
  return Array.from(modelo, (b) => b.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** Pone al día si se copia, con los datos de una huella ya comprobada de esa cuenta. */
export function anotarCopia(sql: Sql, cuenta: string, authenticatorData: Uint8Array): void {
  const copiada = copiaDe(authenticatorData);
  sql.exec("UPDATE cuentas_llave SET copiada = ? WHERE cuenta = ? AND copiada IS NOT ?", copiada, cuenta, copiada);
}

/**
 * Para el estado: cuántas llaves que llegaron a tener su cuenta no se copian, se pueden copiar, ya están copiadas o no se sabe (las de
 * antes de guardarlo), y cuántas guarda cada administrador.
 */
export function resumenDeCopias(sql: Sql): { no: number; puede: number; si: number; sinSaber: number; guardadas: Record<string, number> } {
  const r = { no: 0, puede: 0, si: 0, sinSaber: 0, guardadas: {} as Record<string, number> };
  const clave = ["no", "puede", "si"] as const;
  for (const f of sql.exec("SELECT copiada, guardada_en, COUNT(*) AS n FROM cuentas_llave WHERE estado NOT IN ('creando', 'rechazada') GROUP BY copiada, guardada_en").toArray()) {
    const n = Number(f.n);
    r[(f.copiada === null ? undefined : clave[Number(f.copiada)]) ?? "sinSaber"] += n;
    if (typeof f.guardada_en === "string") r.guardadas[f.guardada_en] = (r.guardadas[f.guardada_en] ?? 0) + n;
  }
  return r;
}

/** Para el estado: cuántas personas sellaron y volvieron a sellar con 12 horas o más en el medio, lo que dura un evento. Solo el número. */
export function cuantasVolvieron(sql: Sql): number {
  const f = sql.exec(
    "SELECT COUNT(*) AS n FROM (SELECT c.persona FROM sellos_portero s JOIN cuentas_llave c ON c.cuenta = s.organizador GROUP BY c.persona HAVING MAX(s.ms) - MIN(s.ms) >= ?)",
    EVENTO_MS,
  ).toArray()[0];
  return Number(f?.n ?? 0);
}
