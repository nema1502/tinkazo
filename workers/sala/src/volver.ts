/**
 * La vuelta de quitar a alguien de una campaña: a quiénes se quitó, y dejar que una vuelva a entrar. Dejarla volver no la anota:
 * borra su marca de quitada y ella se anota otra vez desde su celular, con los mismos pasos, topes y permisos que cualquiera.
 *
 * La tabla de los nombres se suma a las que ya había y no cambia ninguna (`campana_quitadas` queda como estaba). Una sala creada
 * antes no la tiene, porque las tablas se crean al crear la sala, así que cada función que la usa la asegura. Son todas de quien
 * organiza: el alta de una persona solo mira una clave de la tabla `sala`, que está siempre.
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
export function crearTablaDeNombresQuitados(sql: Ejecutar): void {
  // El nombre cifrado de quien se quitó, para poder decir a quién se deja volver. Se borra al dejarla volver y al sellar.
  sql("CREATE TABLE IF NOT EXISTS campana_quitadas_nombres (cuenta TEXT PRIMARY KEY, n INTEGER NOT NULL, d TEXT NOT NULL)");
}

/** La clave que recuerda, con la huella de la persona, que ya había entrado y se la dejó volver. */
const claveDeVuelta = (persona: string): string => `vuelta:${persona}`;

/** Guarda el número y el nombre cifrado de quien se está quitando. */
export function recordarQuitada(sql: Ejecutar, q: { cuenta: string; n: number; d: string }): void {
  crearTablaDeNombresQuitados(sql);
  sql(
    "INSERT INTO campana_quitadas_nombres (cuenta, n, d) VALUES (?, ?, ?) ON CONFLICT(cuenta) DO UPDATE SET n = excluded.n, d = excluded.d",
    q.cuenta,
    q.n,
    q.d,
  );
}

/** A quiénes se quitó, la última arriba. Nunca la huella de la persona ni la de su celular. */
export function personasQuitadas(sql: Ejecutar): PersonaQuitada[] {
  crearTablaDeNombresQuitados(sql);
  return sql<{ cuenta: string; motivo: string; n: number | null; d: string | null }>(
    "SELECT q.cuenta AS cuenta, q.motivo AS motivo, x.n AS n, x.d AS d FROM campana_quitadas q " +
      "LEFT JOIN campana_quitadas_nombres x ON x.cuenta = q.cuenta ORDER BY q.rowid DESC",
  ).map((f) => ({ cuenta: f.cuenta, motivo: f.motivo, ...(f.n !== null && f.d !== null ? { n: f.n, d: f.d } : {}) }));
}

/**
 * Borra la marca de quitada de esa cuenta. `lista` dice cómo está la lista, que mira la sala en el mismo bloque sin esperas: si
 * todavía recibe gente (la fase y la hora de cierre) y si le queda lugar. Cerrada la lista no entra ni sale nadie. Llena, la persona
 * no podría anotarse: sigue quitada y quien organiza se entera, en lugar de prometerle un lugar que no hay.
 */
export function dejarVolver(
  sql: Ejecutar,
  cuenta: string,
  lista: { abierta: boolean; llena: boolean },
): { ok: true } | { ok: false; motivo: "cerrada" | "no-esta" | "llena" } {
  // Antes que `no-esta`, también al repetir un pedido que ya se hizo: con la lista cerrada ella tampoco se puede anotar, y el panel
  // toma `no-esta` por hecho y le pediría que escanee el QR.
  if (!lista.abierta) return { ok: false, motivo: "cerrada" };
  const persona = sql<{ persona: string }>("SELECT persona FROM campana_quitadas WHERE cuenta = ?", cuenta)[0]?.persona;
  if (persona === undefined) return { ok: false, motivo: "no-esta" };
  if (lista.llena) return { ok: false, motivo: "llena" };
  crearTablaDeNombresQuitados(sql);
  // Su alta nueva no se cuenta como la de otra persona.
  sql("INSERT INTO sala (k, v) VALUES (?, '1') ON CONFLICT(k) DO NOTHING", claveDeVuelta(persona));
  sql("DELETE FROM campana_quitadas WHERE cuenta = ?", cuenta);
  sql("DELETE FROM campana_quitadas_nombres WHERE cuenta = ?", cuenta);
  return { ok: true };
}

/** Si esta persona ya había entrado, se la quitó y se la dejó volver. Va en cada alta: es una sola lectura, por clave. */
export function esVuelta(sql: Ejecutar, persona: string): boolean {
  return sql("SELECT k FROM sala WHERE k = ?", claveDeVuelta(persona)).length > 0;
}

/** Con la lista sellada ya no vuelve nadie: los nombres cifrados de quienes salieron no hacen falta. */
export function olvidarNombresQuitados(sql: Ejecutar): void {
  crearTablaDeNombresQuitados(sql);
  sql("DELETE FROM campana_quitadas_nombres");
}
