/**
 * La vuelta de quitar a alguien de una campaña: a quiénes se quitó, y dejar que una vuelva a entrar. Dejarla volver no la anota:
 * borra su marca de quitada y ella se anota otra vez desde su celular, con los mismos pasos, topes y permisos que cualquiera.
 *
 * Las dos tablas se suman a las que ya había y no cambian ninguna (`campana_quitadas` queda como estaba). Una sala creada antes
 * no las tiene, porque las tablas se crean al crear la sala, así que cada función las asegura al usarlas.
 */
import type { Ejecutar } from "./registro";

/** Una persona quitada, tal como la ve quien organiza. Sin número ni nombre si se la quitó antes de que se guardaran. */
export interface PersonaQuitada {
  cuenta: string;
  motivo: string;
  n?: number;
  /** Su nombre cifrado: la clave sigue solo en la compu de quien organiza. */
  d?: string;
}

/** Se llama al crear la sala y en cada uso. */
export function crearTablasDeVuelta(sql: Ejecutar): void {
  // El nombre cifrado de quien se quitó, para poder decir a quién se deja volver. Se borra al dejarla volver y al sellar.
  sql("CREATE TABLE IF NOT EXISTS campana_quitadas_nombres (cuenta TEXT PRIMARY KEY, n INTEGER NOT NULL, d TEXT NOT NULL)");
  // La huella de quien ya había entrado y se dejó volver: su alta nueva no se cuenta como la de otra persona.
  sql("CREATE TABLE IF NOT EXISTS campana_vueltas (persona TEXT PRIMARY KEY)");
}

/** Guarda el número y el nombre cifrado de quien se está quitando. */
export function recordarQuitada(sql: Ejecutar, q: { cuenta: string; n: number; d: string }): void {
  crearTablasDeVuelta(sql);
  sql(
    "INSERT INTO campana_quitadas_nombres (cuenta, n, d) VALUES (?, ?, ?) ON CONFLICT(cuenta) DO UPDATE SET n = excluded.n, d = excluded.d",
    q.cuenta,
    q.n,
    q.d,
  );
}

/** A quiénes se quitó, la última arriba. Nunca la huella de la persona ni la de su celular. */
export function personasQuitadas(sql: Ejecutar): PersonaQuitada[] {
  crearTablasDeVuelta(sql);
  return sql<{ cuenta: string; motivo: string; n: number | null; d: string | null }>(
    "SELECT q.cuenta AS cuenta, q.motivo AS motivo, x.n AS n, x.d AS d FROM campana_quitadas q " +
      "LEFT JOIN campana_quitadas_nombres x ON x.cuenta = q.cuenta ORDER BY q.rowid DESC",
  ).map((f) => ({ cuenta: f.cuenta, motivo: f.motivo, ...(f.n !== null && f.d !== null ? { n: f.n, d: f.d } : {}) }));
}

/**
 * Borra la marca de quitada de esa cuenta. `abierta` dice si la lista todavía recibe gente (la fase y la hora de cierre, que mira la
 * sala en el mismo bloque sin esperas): cerrada la lista no entra ni sale nadie.
 */
export function dejarVolver(sql: Ejecutar, cuenta: string, abierta: boolean): { ok: true } | { ok: false; motivo: "cerrada" | "no-esta" } {
  if (!abierta) return { ok: false, motivo: "cerrada" };
  const persona = sql<{ persona: string }>("SELECT persona FROM campana_quitadas WHERE cuenta = ?", cuenta)[0]?.persona;
  if (persona === undefined) return { ok: false, motivo: "no-esta" };
  crearTablasDeVuelta(sql);
  sql("INSERT INTO campana_vueltas (persona) VALUES (?) ON CONFLICT(persona) DO NOTHING", persona);
  sql("DELETE FROM campana_quitadas WHERE cuenta = ?", cuenta);
  sql("DELETE FROM campana_quitadas_nombres WHERE cuenta = ?", cuenta);
  return { ok: true };
}

/** Si esta persona ya había entrado, se la quitó y se la dejó volver. */
export function esVuelta(sql: Ejecutar, persona: string): boolean {
  crearTablasDeVuelta(sql);
  return sql("SELECT persona FROM campana_vueltas WHERE persona = ?", persona).length > 0;
}

/** Con la lista sellada ya no vuelve nadie: los nombres cifrados de quienes salieron no hacen falta. */
export function olvidarNombresQuitados(sql: Ejecutar): void {
  crearTablasDeVuelta(sql);
  sql("DELETE FROM campana_quitadas_nombres");
}
