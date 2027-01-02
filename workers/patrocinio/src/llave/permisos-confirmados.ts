/**
 * Cuándo se confirmó cada permiso por horas (issue 850), llave por llave. Con la passkey copiada en dos equipos, dos navegadores comparten
 * la cuenta y cada uno tiene su llave: cerrar las sesiones en todos los aparatos corta los dos, y confirmar otra vez en uno no puede
 * devolverle el suyo al otro. La fila de `uso` no dice de qué llave es, por eso va aparte, con el hash de la transacción que lo mandó: si
 * esa transacción no entró, no cuenta.
 *
 * Solo sirve mientras el permiso puede estar vivo: al anotar uno se borran los viejos de esa cuenta. Opcional: sin la tabla, un permiso de
 * antes de un corte no se puede distinguir, y se pide confirmar en cada sorteo.
 */
import { aBase64url } from "../../../../src/llave/contrato-portero";
import { DIA_MS } from "../config";
import type { Sql } from "../cupos";

export const TABLAS_DE_PERMISOS: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["permisos_llave", "CREATE TABLE IF NOT EXISTS permisos_llave (cuenta TEXT NOT NULL, llave TEXT NOT NULL, hash TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (cuenta, llave, hash))"],
];

/** Cuánto se recuerdan: de sobra para lo que dura uno. */
const SE_RECUERDAN_MS = 2 * DIA_MS;

/** `creado` es la hora en que se comprobó la sesión de ese pedido, no la del envío: un corte que llega en el medio lo deja de antes. */
export function anotarConfirmado(sql: Sql, p: { cuenta: string; llave: Uint8Array; hash: string; creado: number }): void {
  sql.exec("DELETE FROM permisos_llave WHERE cuenta = ? AND creado < ?", p.cuenta, p.creado - SE_RECUERDAN_MS);
  sql.exec("INSERT INTO permisos_llave (cuenta, llave, hash, creado) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", p.cuenta, aBase64url(p.llave), p.hash, p.creado);
}

/**
 * Si el permiso de esa llave se confirmó antes o después de que se cortaran las sesiones de la persona (`desde`, su `sesion_desde`). Uno de
 * antes se fue con ellas, también cuando vuelve a entrar con una sesión nueva, y uno que no está anotado cuenta como de antes. `sin-saber`:
 * no se pudo leer. Tampoco se sella, y no se pide confirmar otra vez, porque daría lo mismo.
 */
export function frenteAlCorte(sql: Sql, cuenta: string, llave: Uint8Array, desde: number): "antes" | "despues" | "sin-saber" {
  if (desde <= 0) return "despues";
  try {
    const ultimo = sql
      .exec("SELECT MAX(p.creado) AS creado FROM permisos_llave p JOIN uso u ON u.hash = p.hash WHERE p.cuenta = ? AND p.llave = ? AND u.estado NOT IN ('devuelto','fallo')", cuenta, aBase64url(llave))
      .toArray()[0];
    return Number(ultimo?.creado ?? 0) < desde ? "antes" : "despues";
  } catch {
    return "sin-saber";
  }
}
