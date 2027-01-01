/**
 * La vuelta de quitar a alguien de una campaña: a quiénes se quitó, y dejar que una vuelva a entrar. Dejarla volver no la anota:
 * borra su marca de quitada y ella se anota otra vez desde su celular, con los mismos pasos, topes y permisos que cualquiera.
 *
 * La tabla de los nombres se suma a las que ya había y no cambia ninguna (`campana_quitadas` queda como estaba). Una sala creada
 * antes no la tiene, porque las tablas se crean al crear la sala, así que cada función que la usa la asegura. Son todas de quien
 * organiza: el alta de una persona solo mira una clave de la tabla `sala`, que está siempre.
 *
 * Sus celulares se tienen que enterar: cada uno recuerda que ella está en la lista, y sin un aviso lo seguiría diciendo. Hasta que se anote
 * de nuevo, la sala le contesta `volvio` a cada celular donde se había anotado, y la página olvida ese recuerdo y le ofrece anotarse. Una
 * página que ya estaba abierta al publicar esto no conoce `volvio`: lo entiende en dos consultas seguidas, primero que salió y después que
 * no está (`conVuelta`). Si la lista cierra antes de que se anote, la sala le dice a cada uno que no está en ella.
 */
import type { MotivoDeSalida } from "./campana";
import { dejarCelular, personaDelCelular, quienDejoElCelular, soltarCelularesDe } from "./premio-siete-dias";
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

const CLAVE_VUELTAS = "vueltas";
/** Si alguien volvió alguna vez a esta sala: sin eso la tabla de sus celulares no existe, y mirarlo es una lectura por clave. */
const huboVueltas = (sql: Ejecutar): boolean => sql("SELECT k FROM sala WHERE k = ?", CLAVE_VUELTAS).length > 0;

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
  lista: { abierta: boolean; llena: boolean; dePersonas: boolean },
): { ok: true } | { ok: false; motivo: "cerrada" | "no-esta" | "llena" } {
  // Antes que `no-esta`, también al repetir un pedido que ya se hizo: con la lista cerrada ella tampoco se puede anotar, y el panel
  // toma `no-esta` por hecho y le pediría que escanee el QR.
  if (!lista.abierta) return { ok: false, motivo: "cerrada" };
  const salida = sql<{ persona: string; llave: string; motivo: string }>("SELECT persona, llave, motivo FROM campana_quitadas WHERE cuenta = ?", cuenta)[0];
  if (salida === undefined) return { ok: false, motivo: "no-esta" };
  if (lista.llena) return { ok: false, motivo: "llena" };
  crearTablaDeNombresQuitados(sql);
  // Su alta nueva no se cuenta como la de otra persona.
  sql("INSERT INTO sala (k, v) VALUES (?, '1') ON CONFLICT(k) DO NOTHING", claveDeVuelta(salida.persona));
  recordarSusCelulares(sql, cuenta, salida, lista.dePersonas);
  sql("DELETE FROM campana_quitadas WHERE cuenta = ?", cuenta);
  sql("DELETE FROM campana_quitadas_nombres WHERE cuenta = ?", cuenta);
  return { ok: true };
}

/** Si esta persona ya había entrado, se la quitó y se la dejó volver. Va en cada alta: es una sola lectura, por clave. */
export function esVuelta(sql: Ejecutar, persona: string): boolean {
  return sql("SELECT k FROM sala WHERE k = ?", claveDeVuelta(persona)).length > 0;
}

/**
 * Los celulares donde se había anotado quien vuelve: el de su fila y los que dejó atrás. En una campaña de personas la llave sola dice de
 * quién es el celular, así que el que después usó otra persona no se recuerda: es de ella, siga en la lista o haya salido.
 */
function recordarSusCelulares(sql: Ejecutar, cuenta: string, salida: { persona: string; llave: string; motivo: string }, dePersonas: boolean): void {
  // `dicho`: cuándo se le contestó a una página de antes que salió, o en negativo que no está. Cero, nada todavía.
  sql(
    "CREATE TABLE IF NOT EXISTS campana_vueltas " +
      "(llave TEXT NOT NULL, cuenta TEXT NOT NULL, persona TEXT NOT NULL, motivo TEXT NOT NULL, dicho INTEGER NOT NULL, PRIMARY KEY (llave, cuenta))",
  );
  sql("INSERT INTO sala (k, v) VALUES (?, '1') ON CONFLICT(k) DO NOTHING", CLAVE_VUELTAS);
  for (const llave of new Set([salida.llave, ...soltarCelularesDe(sql, cuenta)])) {
    if (dePersonas && laUsaOtra(sql, llave, cuenta)) continue;
    sql(
      "INSERT INTO campana_vueltas (llave, cuenta, persona, motivo, dicho) VALUES (?, ?, ?, ?, 0) ON CONFLICT(llave, cuenta) DO UPDATE SET motivo = excluded.motivo, dicho = 0",
      llave,
      cuenta,
      salida.persona,
      salida.motivo,
    );
  }
}

/** Si en ese celular está anotada otra persona, o salió de la lista otra que se había anotado después que esa cuenta. */
function laUsaOtra(sql: Ejecutar, llave: string, cuenta: string): boolean {
  if (sql("SELECT 1 FROM equipos WHERE llave = ? AND cuenta <> ? LIMIT 1", llave, cuenta).length > 0) return true;
  return (
    sql(
      "SELECT 1 FROM campana_quitadas q JOIN campana_quitadas_nombres x ON x.cuenta = q.cuenta WHERE q.llave = ? AND q.cuenta <> ? " +
        "AND x.n > COALESCE((SELECT n FROM campana_quitadas_nombres WHERE cuenta = ?), 0) LIMIT 1",
      llave,
      cuenta,
      cuenta,
    ).length > 0
  );
}

/** Alguien entró en ese celular: lo que se recordaba de quien lo tenía ya no vale. */
export function olvidarVuelta(sql: Ejecutar, llave: string): void {
  if (huboVueltas(sql)) sql("DELETE FROM campana_vueltas WHERE llave = ?", llave);
}

/**
 * Una persona acaba de anotarse con ese celular. Lo que se recordaba de él se suelta: si era de otra, ya no lo es. Si es quien volvía, sus
 * demás celulares también dicen que está (`dejarCelular`), salvo el que mientras tanto usó otra persona. En una campaña de cuentas cada
 * celular se reconoce por su fila, y no se ata ninguno.
 */
export function alAnotarse(sql: Ejecutar, a: { persona: string; cuenta: string; llave: string }, dePersonas: () => boolean): void {
  if (!huboVueltas(sql)) return;
  olvidarVuelta(sql, a.llave);
  for (const { llave } of sql<{ llave: string }>("DELETE FROM campana_vueltas WHERE persona = ? RETURNING llave", a.persona)) {
    const deOtra = personaDelCelular(sql, llave) !== null || quienDejoElCelular(sql, llave) !== null || laUsaOtra(sql, llave, a.cuenta);
    if (!deOtra && dePersonas()) dejarCelular(sql, llave, a.cuenta);
  }
}

/** Dentro de este rato de contestar que no está se contesta lo mismo: la página de antes pregunta otra vez al empezar de nuevo. */
const MISMA_RESPUESTA_MS = 10_000;

/**
 * La respuesta a un celular que no está en la lista, con `volvio` si a su dueña la dejaron volver y todavía no se anotó de nuevo. En una
 * campaña de cuentas `cuenta` es la que nombró ese celular.
 *
 * Con la lista cerrada, o pasada su hora, ya no se puede anotar. Sin decírselo, su celular seguiría diciendo que está en la lista: la sala
 * le contesta siempre que salió (`quitada`), que lo entienden todas las páginas. En una campaña de personas suma `volvio`, y con los dos la
 * página dice que la lista cerró antes de que se anotara de nuevo (`conectar-persona.ts`).
 */
export function conVuelta<E extends { fase: string; cierraMs: number; anotada: boolean; quitada?: MotivoDeSalida }>(
  sql: Ejecutar,
  estado: E,
  celular: { llave: string; cuenta?: string },
  ahora: number,
): E & { volvio?: true } {
  if (estado.anotada || !huboVueltas(sql)) return estado;
  const hay = sql<{ cuenta: string; motivo: MotivoDeSalida; dicho: number }>("SELECT cuenta, motivo, dicho FROM campana_vueltas WHERE llave = ? ORDER BY rowid DESC", celular.llave);
  const suya = celular.cuenta === undefined ? hay[0] : hay.find((f) => f.cuenta === celular.cuenta);
  if (suya === undefined) return estado;
  if (estado.fase !== "abierta" || (estado.cierraMs > 0 && ahora >= estado.cierraMs)) {
    return { ...estado, quitada: suya.motivo, ...(celular.cuenta === undefined ? { volvio: true as const } : {}) };
  }
  const { quitada: _, ...sinSalida } = estado;
  const dice = { ...(sinSalida as E), volvio: true as const };
  // La página de antes: primero que salió, en la consulta siguiente que no está, y si más tarde vuelve a preguntar (la respuesta se perdió, o
  // es otra pestaña del mismo celular), de nuevo.
  const salio = suya.dicho <= 0 && ahora + suya.dicho >= MISMA_RESPUESTA_MS;
  if (salio || suya.dicho > 0) sql("UPDATE campana_vueltas SET dicho = ? WHERE llave = ? AND cuenta = ?", salio ? ahora : -ahora, celular.llave, suya.cuenta);
  return salio ? { ...dice, quitada: suya.motivo } : dice;
}

/** Con la lista sellada ya no vuelve nadie: los nombres cifrados de quienes salieron no hacen falta. */
export function olvidarNombresQuitados(sql: Ejecutar): void {
  crearTablaDeNombresQuitados(sql);
  sql("DELETE FROM campana_quitadas_nombres");
}
