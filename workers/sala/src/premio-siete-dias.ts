/**
 * El premio espera 7 días (issue 848). Una sala de campaña vive 24 horas y después se borra entera. En una campaña de personas que nació
 * con esta regla, si al cumplirse esas horas queda un premio en dólares sin mandar, la sala borra lo mismo que siempre menos lo justo de
 * ese premio, y espera 7 días contados desde el sorteo. Apenas el premio está mandado y la red lo muestra, o a los 7 días, se borra eso
 * también.
 *
 * Qué queda después de las 24 horas (`dejarLoJusto`):
 *
 * | Qué                                                        | Para qué                                                           |
 * |------------------------------------------------------------|--------------------------------------------------------------------|
 * | El texto firmado de la campaña, su fase y su sorteo         | Decir de quién es el premio, cuánto es y en qué red va              |
 * | La sal de la campaña y las líneas de las que ganaron        | Calcular su código. Una línea es un texto al azar, no un nombre     |
 * | De cada persona con su premio pendiente: su fila, con el nombre cifrado, y la huella de sus celulares | Que vea Ganaste, y que la marca vea su nombre |
 * | De cada premio: cómo va y con qué pago. De los pendientes, la cuenta donde se recibe y el pago armado | Mandarlo una sola vez                         |
 * | La huella del token de quien organiza y su cuenta           | Que siga abriendo el panel desde su navegador, o con su cuenta      |
 *
 * Se borra por lista de lo que queda y no de lo que se va: una tabla o un dato que se sume mañana a la sala se borra solo.
 *
 * Un celular que usaron varias personas queda sin dueña en ese momento: con las filas de las demás borradas, su llave sola parecería la de
 * quien ganó. Esa persona vuelve a lo suyo entrando con su Google.
 *
 * Nada de esto vale hasta que el resultado llega a la sala: con la lista sellada y sin resultado, a las 24 horas se borra entera.
 *
 * La regla se decide al crear la sala y no cambia más: una de antes no tiene la clave y se borra entera a las 24 horas. Con la variable
 * apagada no nace ninguna así, y las que todavía no cumplieron sus 24 horas se borran enteras al cumplirlas. La que ya se quedó con lo justo
 * sigue hasta su plazo: apagar la variable no borra un premio que alguien está esperando.
 */
import { roundTime } from "../../../src/protocol/quicknet-hora";
import type { Ejecutar } from "./registro";
import { crearTabla as crearTablaDePremios } from "./premios";

export interface VariablesDelPremioDeLaPersona {
  /**
   * El premio es de la persona (`premio-siete-dias.ts` y `premios-de-personas.ts`): se anota de quién es cada premio, se recibe entrando
   * con el mismo Google desde cualquier aparato y espera 7 días. Solo con "1", y solo donde el código abre el premio (`CODIGO_ABRE`).
   */
  PREMIO_DE_LA_PERSONA?: string;
}
export const premioDeLaPersonaPrendido = (env: VariablesDelPremioDeLaPersona): boolean => env.PREMIO_DE_LA_PERSONA === "1";

/** Cuántas vidas de la sala espera un premio, contadas desde el sorteo: siete días con las 24 horas de siempre. */
export const VIDAS_DE_ESPERA = 7;
/** Cada cuánto se fija la sala, mientras espera, si un pago mandado ya se ve en la red: cuatro veces por vida. */
const MIRADAS_POR_VIDA = 4;

const CLAVE_REGLA = "premio_de_la_persona";

const dato = (sql: Ejecutar, k: string): string | null => sql<{ v: string }>("SELECT v FROM sala WHERE k = ?", k)[0]?.v ?? null;
const guardar = (sql: Ejecutar, k: string, v: string): void => void sql("INSERT INTO sala (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);

/** La sala nace con la regla. `vida` es lo que vive una sala de campaña: los 7 días se cuentan con ella. */
export function nacerConLaRegla(sql: Ejecutar, vida: number): void {
  guardar(sql, CLAVE_REGLA, "1");
  guardar(sql, "vida", String(vida));
  // Los celulares donde alguien volvió a entrar con su Google después del cierre, por la huella de su llave.
  sql("CREATE TABLE IF NOT EXISTS campana_llaves (llave TEXT PRIMARY KEY, linea TEXT NOT NULL)");
}

/** Si esta sala nació con la regla. */
export const tieneLaRegla = (sql: Ejecutar): boolean => dato(sql, CLAVE_REGLA) === "1";

/**
 * El resultado se acaba de guardar. Los días se cuentan desde el sorteo, que es la hora de su ronda, y no desde que la compu de quien organiza
 * lo mandó: puede tardar horas. `id` es el de la sala, para poder nombrarla en el objeto de cupos.
 */
export function empezarAEsperar(sql: Ejecutar, id: string, ahora: number): void {
  const ronda = Number(dato(sql, "ronda_sello") ?? NaN);
  const sorteo = Number.isSafeInteger(ronda) && ronda > 0 ? Math.min(ahora, roundTime(ronda) * 1000) : ahora;
  if (dato(sql, "sorteada_ms") === null) guardar(sql, "sorteada_ms", String(sorteo));
  guardar(sql, "id", id);
}

/** Hasta cuándo esperan los premios de esta sala (Unix, milisegundos), o `null` si no nació con la regla o todavía no se sorteó. */
export function hastaCuando(sql: Ejecutar): number | null {
  if (!tieneLaRegla(sql)) return null;
  const desde = Number(dato(sql, "sorteada_ms") ?? NaN);
  const vida = Number(dato(sql, "vida") ?? NaN);
  return Number.isFinite(desde) && Number.isFinite(vida) ? desde + VIDAS_DE_ESPERA * vida : null;
}

/** Cuándo vuelve a mirar una sala que está esperando: varias veces por vida, y nunca después de su último día. */
export const proximaMirada = (sql: Ejecutar, ahora: number, hasta: number): number => Math.min(hasta, ahora + Number(dato(sql, "vida")) / MIRADAS_POR_VIDA);

/** Los puestos que ya tienen su perfil anotado, o `null` si todavía no se buscó. */
export function puestosConDueno(sql: Ejecutar): number[] | null {
  const crudo = dato(sql, "duenos");
  return crudo === null ? null : (JSON.parse(crudo) as number[]);
}
export const guardarPuestosConDueno = (sql: Ejecutar, puestos: readonly number[]): void => guardar(sql, "duenos", JSON.stringify(puestos));

/** Si a alguna le falta que le manden su premio. Uno mandado que la red todavía no muestra ya no espera nada de quien organiza. */
export function faltaMandarAlguno(sql: Ejecutar, ganadoras: readonly string[]): boolean {
  crearTablaDePremios(sql);
  const mandados = new Set(sql<{ linea: string }>("SELECT linea FROM campana_premios WHERE estado = 'mandado'").map((f) => f.linea));
  return ganadoras.some((linea) => !mandados.has(linea));
}

/** Las que ganaron y todavía no tienen su premio mandado y comprobado. */
export function pendientes(sql: Ejecutar, ganadoras: readonly string[]): string[] {
  crearTablaDePremios(sql);
  const listas = new Set(sql<{ linea: string }>("SELECT linea FROM campana_premios WHERE estado = 'mandado' AND comprobado = 1").map((f) => f.linea));
  return ganadoras.filter((linea) => !listas.has(linea));
}

/** El celular de esa llave quedó a nombre de esa persona: acaba de entrar ahí con su Google. La última que entra es la que vale. */
export function atarCelular(sql: Ejecutar, llave: string, linea: string): void {
  soltarCelular(sql, llave);
  sql("INSERT INTO campana_llaves (llave, linea) VALUES (?, ?)", llave, linea);
}

/** De quién es el celular de esa llave según la última persona que entró ahí con su Google, o `null` si nadie volvió a entrar. */
export const personaDelCelular = (sql: Ejecutar, llave: string): string | null =>
  tieneLaRegla(sql) ? (sql<{ linea: string }>("SELECT linea FROM campana_llaves WHERE llave = ?", llave)[0]?.linea ?? null) : null;

const CLAVE_DEJADOS = "dejados";
/** Está desde que a alguien se la dejó volver a la lista (`volver.ts`): desde ahí existe la tabla de sus celulares, `campana_vueltas`. */
export const CLAVE_VUELTAS = "vueltas";
/** Si en esta sala alguien pasó a otro celular. La tabla nace con el primero, así también anda en una sala creada antes. */
const hayDejados = (sql: Ejecutar): boolean => dato(sql, CLAVE_DEJADOS) !== null;

/**
 * Esa persona estaba en el celular de esa llave y entró en otro. El de antes sigue diciendo si está en la lista y cómo le fue, pero pudo ser
 * prestado o haberse perdido: no muestra su código ni sirve para dejar la cuenta de su premio. Para eso hay que entrar ahí con su Google.
 */
export function dejarCelular(sql: Ejecutar, llave: string, linea: string): void {
  if (!hayDejados(sql)) {
    sql("CREATE TABLE IF NOT EXISTS campana_dejados (llave TEXT PRIMARY KEY, linea TEXT NOT NULL)");
    guardar(sql, CLAVE_DEJADOS, "1");
  }
  sql("INSERT INTO campana_dejados (llave, linea) VALUES (?, ?) ON CONFLICT(llave) DO UPDATE SET linea = excluded.linea", llave, linea);
}

/** Quién pasó a otro celular y antes estaba en el de esa llave, o `null`. */
export const quienDejoElCelular = (sql: Ejecutar, llave: string): string | null =>
  hayDejados(sql) ? (sql<{ linea: string }>("SELECT linea FROM campana_dejados WHERE llave = ?", llave)[0]?.linea ?? null) : null;

/** Alguien se anotó o entró en ese celular: ya no es de quien estaba antes. */
export function soltarCelular(sql: Ejecutar, llave: string): void {
  if (tieneLaRegla(sql)) sql("DELETE FROM campana_llaves WHERE llave = ?", llave);
  if (hayDejados(sql)) sql("DELETE FROM campana_dejados WHERE llave = ?", llave);
}

/** Esa persona acaba de entrar en el celular de esa llave: los otros donde había entrado con su Google quedan como uno que se deja. */
export function dejarLosOtros(sql: Ejecutar, llave: string, linea: string): void {
  if (!tieneLaRegla(sql)) return;
  for (const otro of sql<{ llave: string }>("DELETE FROM campana_llaves WHERE linea = ? AND llave <> ? RETURNING llave", linea, llave)) dejarCelular(sql, otro.llave, linea);
}

/** Suelta todos los celulares de esa persona y devuelve cuáles eran. */
export function soltarCelularesDe(sql: Ejecutar, linea: string): string[] {
  const suelta = (tabla: "campana_llaves" | "campana_dejados"): string[] =>
    sql<{ llave: string }>(`DELETE FROM ${tabla} WHERE linea = ? RETURNING llave`, linea).map((f) => f.llave);
  return [...(tieneLaRegla(sql) ? suelta("campana_llaves") : []), ...(hayDejados(sql) ? suelta("campana_dejados") : [])];
}

/** Si la sala ya se borró y quedó solo lo de los premios que faltan. */
export const quedoLoJusto = (sql: Ejecutar): boolean => dato(sql, "total") !== null;

/** Cuántas personas se anotaron: la cuenta de la lista, o el número que quedó cuando la lista se borró. */
export const cuantasSeAnotaron = (sql: Ejecutar): number => Number(dato(sql, "total") ?? sql<{ c: number }>("SELECT COUNT(*) AS c FROM equipos")[0]?.c ?? 0);

/** Los datos sueltos de la sala que quedan. */
const DATOS_QUE_QUEDAN = [
  "huella", "gen", "creada", "forma", "campana", "firma", "evento", "fase", "identidad", "premios", "cierra", "organizadora", "aforo",
  "pase", "sal-campana", "ganadoras", "sorteo", "ronda_sello", "codigo_abre", "codigo_fallos", "codigo_frena",
  CLAVE_REGLA, "vida", "sorteada_ms", "id", "duenos", "total", "comprobante", "dejados",
];
/** De qué tablas quedan filas, y por qué columna se sabe de quién es cada una. */
const FILAS_QUE_QUEDAN: Record<string, string> = { equipos: "cuenta", personas: "cuenta", campana_llaves: "linea", campana_dejados: "linea" };

/** Lo que se borra de la fila de un premio que ya salió: las cuentas de los dos lados y todo lo del pago armado menos su huella. */
const DEL_QUE_YA_SALIO_SE_VA = ["cuenta", "dejada", "letras", "quien", "destino", "origen", "secuencia", "vence", "limite_tx", "dicho"];

/**
 * La llave que figura en más de una persona, anotada, quitada o que podía volver, no dice de quién es el celular (`estadoDeCelularPorLlave`): se le saca a sus
 * filas antes de borrar las demás. Si no, al quedar una sola, ese celular pasaría a ser el de quien ganó. Lo mismo si después del cierre
 * entró ahí otra persona. Quien volvió a entrar con su Google sigue atada a su celular por `campana_llaves`.
 */
function soltarLosCompartidos(sql: Ejecutar): void {
  const vueltas = dato(sql, CLAVE_VUELTAS) === null ? "" : " UNION ALL SELECT llave FROM campana_vueltas";
  sql(
    `UPDATE equipos SET llave = '' WHERE llave IN (SELECT llave FROM (SELECT llave FROM equipos UNION ALL SELECT llave FROM campana_quitadas${vueltas}) GROUP BY llave HAVING COUNT(*) > 1) ` +
      "OR EXISTS (SELECT 1 FROM campana_llaves c WHERE c.llave = equipos.llave AND c.linea <> equipos.cuenta)",
  );
}

/**
 * Borra todo menos lo justo de los premios de `faltan`. No espera nada en el medio. El comprobante lleva la lista entera adentro, así que se
 * vacía: quien lo quiera lo tiene en el enlace que ya circuló y en la red.
 */
export function dejarLoJusto(sql: Ejecutar, faltan: readonly string[]): void {
  guardar(sql, "total", String(cuantasSeAnotaron(sql)));
  guardar(sql, "comprobante", "");
  soltarLosCompartidos(sql);
  const marcas = (n: number): string => Array.from({ length: n }, () => "?").join(", ");
  const tablas = sql<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name);
  for (const tabla of tablas) {
    // Las de la base misma no se tocan.
    if (tabla.startsWith("sqlite_") || tabla.startsWith("_cf_")) continue;
    if (tabla === "sala") sql(`DELETE FROM sala WHERE k NOT IN (${marcas(DATOS_QUE_QUEDAN.length)})`, ...DATOS_QUE_QUEDAN);
    else if (tabla === "campana_premios") {
      // El premio que ya salió deja solo que salió y con qué pago, sin ninguna cuenta: sin eso se podría mandar dos veces.
      sql(`UPDATE campana_premios SET ${DEL_QUE_YA_SALIO_SE_VA.map((c) => `${c} = NULL`).join(", ")} WHERE linea NOT IN (${marcas(faltan.length)})`, ...faltan);
    } else {
      const columna = FILAS_QUE_QUEDAN[tabla];
      if (columna === undefined) sql(`DELETE FROM "${tabla}"`);
      else sql(`DELETE FROM "${tabla}" WHERE ${columna} NOT IN (${marcas(faltan.length)})`, ...faltan);
    }
  }
}

/**
 * Los pagos mandados que todavía nadie vio en la red. `a` es a qué cuenta tiene que haber ido uno que la sala no leyó antes de que saliera:
 * la que dejó quien ganó o, si no dejó ninguna, la que dijo quien organiza. De uno que se apartó con el pago entero ya se comprobó todo.
 */
export function pagosSinComprobar(sql: Ejecutar): { linea: string; tx: string; a: string | null; leido: boolean }[] {
  crearTablaDePremios(sql);
  return sql<{ linea: string; tx: string; a: string | null; limite_tx: string | null }>(
    "SELECT linea, tx, COALESCE(cuenta, destino) AS a, limite_tx FROM campana_premios WHERE estado = 'mandado' AND comprobado IS NULL AND tx IS NOT NULL",
  ).map(({ linea, tx, a, limite_tx }) => ({ linea, tx, a, leido: limite_tx === tx }));
}

/** La red muestra que ese pago entró. */
export const pagoComprobado = (sql: Ejecutar, linea: string, tx: string): void =>
  void sql("UPDATE campana_premios SET comprobado = 1 WHERE linea = ? AND tx = ? AND estado = 'mandado'", linea, tx);
