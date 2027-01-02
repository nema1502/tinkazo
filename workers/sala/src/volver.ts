/**
 * La vuelta de quitar a alguien de una campaña: a quiénes se quitó, y dejar que una vuelva a entrar. Dejarla volver no la anota:
 * borra su marca de quitada y ella se anota otra vez desde su celular, con los mismos pasos, topes y permisos que cualquiera.
 *
 * La tabla de los nombres se suma a las que ya había y no cambia ninguna (`campana_quitadas` queda como estaba). Una sala creada
 * antes no la tiene, porque las tablas se crean al crear la sala, así que cada función que la usa la asegura. Son todas de quien
 * organiza: el alta de una persona solo mira una clave de la tabla `sala`, que está siempre.
 *
 * Sus celulares se tienen que enterar: cada uno recuerda que ella está en la lista, y sin un aviso lo seguiría diciendo. Hasta que se anote
 * de nuevo, la sala le contesta `volvio` a cada uno, y la página olvida ese recuerdo y le ofrece anotarse (`conVuelta`).
 *
 * La tabla `campana_celulares` dice de quién es un celular que no está en la fila de nadie: el que alguien dejó por otro con la lista abierta,
 * y el de la fila de quien salió (`suyo`). El que dejó pudo ser prestado: la respuesta lo dice (`mira`), sin el motivo de la salida ni el
 * código. Apenas alguien se anota o entra en ese celular, o lo suelta, su renglón se borra.
 */
import type { MotivoDeSalida } from "./campana";
import { personaDelCelular, tieneLaRegla } from "./premio-siete-dias";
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
  lista: { abierta: boolean; llena: boolean; dePersonas: boolean },
): { ok: true } | { ok: false; motivo: "cerrada" | "no-esta" | "llena" } {
  // Antes que `no-esta`, también al repetir un pedido que ya se hizo: con la lista cerrada ella tampoco se puede anotar, y el panel
  // toma `no-esta` por hecho y le pediría que escanee el QR.
  if (!lista.abierta) return { ok: false, motivo: "cerrada" };
  const salida = sql<{ persona: string; llave: string }>("SELECT persona, llave FROM campana_quitadas WHERE cuenta = ?", cuenta)[0];
  if (salida === undefined) return { ok: false, motivo: "no-esta" };
  if (lista.llena) return { ok: false, motivo: "llena" };
  crearTablaDeNombresQuitados(sql);
  // Su alta nueva no se cuenta como la de otra persona.
  sql("INSERT INTO sala (k, v) VALUES (?, '1') ON CONFLICT(k) DO NOTHING", claveDeVuelta(salida.persona));
  // En una campaña de personas ya se recordó al salir, salvo que haya salido antes de que esta sala lo hiciera.
  recordarSuCelular(sql, { llave: salida.llave, linea: cuenta, v: 0 }, lista.dePersonas);
  sql("DELETE FROM campana_quitadas WHERE cuenta = ?", cuenta);
  sql("DELETE FROM campana_quitadas_nombres WHERE cuenta = ?", cuenta);
  return { ok: true };
}

/** Si esta persona ya había entrado, se la quitó y se la dejó volver. Va en cada alta: es una sola lectura, por clave. */
export function esVuelta(sql: Ejecutar, persona: string): boolean {
  return sql("SELECT k FROM sala WHERE k = ?", claveDeVuelta(persona)).length > 0;
}

/** La tabla nace cuando hay algo que recordar, así también anda en una sala creada antes. */
export function crearTablaDeCelulares(sql: Ejecutar): void {
  // `dicho`: cuándo se le contestó a una página de antes que salió, o en negativo que no está. Cero, nada todavía.
  sql(
    "CREATE TABLE IF NOT EXISTS campana_celulares " +
      "(llave TEXT NOT NULL, linea TEXT NOT NULL, suyo INTEGER NOT NULL, dicho INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (llave, linea))",
  );
}

/** Sin la tabla no hay nada recordado. El alta y las consultas de los celulares lo miran, y ninguna la arma. */
const hayCelulares = (sql: Ejecutar): boolean => sql("SELECT 1 FROM sqlite_master WHERE name = 'campana_celulares'").length > 0;

/** De quién es ese celular, si no está en la fila de nadie. En una campaña de personas hay una sola por celular. */
export const quienDejoElCelular = (sql: Ejecutar, llave: string): string | null =>
  hayCelulares(sql) ? (sql<{ linea: string }>("SELECT linea FROM campana_celulares WHERE llave = ?", llave)[0]?.linea ?? null) : null;

/** Si alguien que sigue en la lista figura con esa llave. Para el celular que dejó otra, o de donde salió otra: lo usaron dos personas. */
export const otraEnLaLista = (sql: Ejecutar, llave: string): boolean => sql("SELECT 1 FROM equipos WHERE llave = ? LIMIT 1", llave).length > 0;

/** Esa persona estaba en el celular de esa llave y entró en otro, con la lista abierta. */
export function dejarCelular(sql: Ejecutar, llave: string, linea: string): void {
  crearTablaDeCelulares(sql);
  sql("INSERT INTO campana_celulares (llave, linea, suyo) VALUES (?, ?, 0)", llave, linea);
}

/** Alguien se anotó o entró en ese celular, o lo soltó: ya no es de quien estaba antes. */
export function soltarCelular(sql: Ejecutar, llave: string): void {
  if (tieneLaRegla(sql)) sql("DELETE FROM campana_llaves WHERE llave = ?", llave);
  if (hayCelulares(sql)) sql("DELETE FROM campana_celulares WHERE llave = ?", llave);
}

/**
 * Quien sale de la lista figuraba con esa llave: el celular sigue siendo suyo. En una campaña de personas la llave sola dice de quién es, así
 * que no lo es si después lo usó otra: `v` es la versión de su fila, que sube cada vez que alguien se anota o vuelve a entrar.
 */
export function recordarSuCelular(sql: Ejecutar, x: { llave: string; linea: string; v: number }, dePersonas: boolean): void {
  crearTablaDeCelulares(sql);
  const deOtra =
    "SELECT 1 FROM campana_celulares WHERE llave = ? AND linea <> ? UNION ALL SELECT 1 FROM equipos WHERE llave = ? AND cuenta <> ? AND v > ? LIMIT 1";
  if (!dePersonas || sql(deOtra, x.llave, x.linea, x.llave, x.linea, x.v).length === 0) {
    sql("INSERT INTO campana_celulares (llave, linea, suyo) VALUES (?, ?, 1) ON CONFLICT(llave, linea) DO NOTHING", x.llave, x.linea);
  }
  // El suyo es ese, y los demás pudieron ser prestados.
  sql("UPDATE campana_celulares SET suyo = (llave = ?), dicho = 0 WHERE linea = ?", x.llave, x.linea);
}

/** Lo que se dice en lugar del motivo a un celular que pudo ser prestado: el motivo es de la persona, y lo lee en el suyo. */
export const SIN_MOTIVO: MotivoDeSalida = "otro";

/** Dentro de este rato de contestar que no está se contesta lo mismo: la página de antes pregunta otra vez al empezar de nuevo. */
const MISMA_RESPUESTA_MS = 10_000;

/**
 * La respuesta a un celular que no está en la lista ni salió de ella, con `volvio` si a su dueña la dejaron volver y todavía no se anotó de
 * nuevo. En una campaña de cuentas `cuenta` es la que nombró ese celular.
 *
 * Con la lista cerrada, o pasada su hora, ya no se puede anotar. Sin decírselo, su celular seguiría diciendo que está en la lista: la sala le
 * contesta que salió (`quitada`), que lo entienden todas las páginas, y sin el motivo de antes, que ya no vale. En una campaña de personas
 * suma `tarde`, y la página dice que la lista cerró antes de que se anotara (`conectar-persona.ts`). Lo decide el reloj de la sala: el del
 * celular puede estar mal. Si en ese celular se anotó también otra que sigue en la lista, le habla a cualquiera de las dos (`mira`).
 */
export function conVuelta<E extends { fase: string; cierraMs: number; anotada: boolean; quitada?: MotivoDeSalida }>(
  sql: Ejecutar,
  estado: E,
  celular: { llave: string; cuenta?: string },
  ahora: number,
): E & { volvio?: true; tarde?: true; mira?: true } {
  if (estado.anotada || estado.quitada || !hayCelulares(sql)) return estado;
  const { llave, cuenta } = celular;
  const entro = cuenta === undefined ? personaDelCelular(sql, llave) : null;
  const linea = cuenta ?? entro ?? quienDejoElCelular(sql, llave);
  if (linea === null) return estado;
  const suya = sql<{ suyo: number; dicho: number }>("SELECT suyo, dicho FROM campana_celulares WHERE llave = ? AND linea = ?", llave, linea)[0];
  if (!suya && entro === null) return estado;
  // Se anotó de nuevo, o salió otra vez, desde otro celular.
  if (sql("SELECT 1 FROM equipos WHERE cuenta = ? UNION ALL SELECT 1 FROM campana_quitadas WHERE cuenta = ?", linea, linea).length > 0) return estado;
  const prestado = suya?.suyo === 1 ? {} : { mira: true as const };
  if (estado.fase !== "abierta" || (estado.cierraMs > 0 && ahora >= estado.cierraMs)) {
    const compartido = cuenta === undefined && otraEnLaLista(sql, llave);
    return { ...estado, quitada: SIN_MOTIVO, ...(cuenta === undefined ? { tarde: true as const } : {}), ...(compartido ? { mira: true as const } : prestado) };
  }
  // La página de antes no conoce `volvio` y lo entiende en dos consultas: primero que salió, en la siguiente que no está, y si más tarde
  // vuelve a preguntar (la respuesta se perdió, o es otra pestaña del mismo celular), de nuevo.
  const dicho = suya?.dicho ?? 0;
  const salio = dicho <= 0 && ahora + dicho >= MISMA_RESPUESTA_MS;
  if (salio || dicho > 0) {
    // Donde volvió a entrar con la lista cerrada no tiene renglón: nace acá, sin decir que sea suyo.
    const anotar = "INSERT INTO campana_celulares (llave, linea, suyo, dicho) VALUES (?, ?, 0, ?) ON CONFLICT(llave, linea) DO UPDATE SET dicho = excluded.dicho";
    sql(anotar, llave, linea, salio ? ahora : -ahora);
  }
  return { ...estado, volvio: true, ...prestado, ...(salio ? { quitada: SIN_MOTIVO } : {}) };
}

/** Con la lista sellada ya no vuelve nadie: los nombres cifrados de quienes salieron no hacen falta. */
export function olvidarNombresQuitados(sql: Ejecutar): void {
  crearTablaDeNombresQuitados(sql);
  sql("DELETE FROM campana_quitadas_nombres");
}
