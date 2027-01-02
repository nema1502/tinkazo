/**
 * Los topes de la activación de campañas y la lista de Tus campañas, en SQL sobre el objeto `Cupos` (que es donde los topes son
 * exactos). No dependen de Cloudflare: se prueban en Node con un SQLite en memoria.
 *
 * Qué se guarda de quien organiza: la sesión y la dirección nunca van en claro (los topes guardan una huella con sal de la hora).
 * Los topes diarios de la activación guardan la cuenta como huella con sal del día. Pero la lista de Tus campañas
 * (`campanas_de_cuenta`) guarda la cuenta en claro junto con el texto firmado de su campaña, hasta 30 días después del sorteo:
 * el texto ya trae la cuenta escrita y una huella no escondería nada. Los topes por cuenta de Tus campañas también la guardan en
 * claro, solo una ventana de 10 minutos.
 *
 * - Por conexión y por ventana de 10 minutos: los pedidos que cuestan una mirada a la red, y las sesiones que el proveedor
 *   rechazó (con los mismos números que el alta de quien participa).
 * - Por sesión: cuántas veces se rechazó la misma ficha. Repetir una ficha mala no llama a nadie.
 * - Por cuenta y por día: las campañas distintas que se activaron. Repetir el mismo evento no suma, así que reintentar un
 *   pedido que falló (la red, el portero) no gasta lugar.
 */
import { ACTIVACIONES_POR_DIA, ACTIVAR_POR_CONEXION, CUENTA_POR_CONEXION, LISTADOS_POR_CUENTA, TOMAS_POR_CUENTA } from "./activar";
import {
  DIAS_DE_LA_LISTA,
  RECHAZOS_POR_CONEXION,
  RECHAZOS_POR_FICHA,
  VENTANA_CAMPANA_MS,
  crearTablaDeEventos,
  eventoYSorteoDelTexto,
  leerDatosDeLista,
  organizadoraDelTexto,
} from "./campana";
import { crearTablaDeLugares, limpiarLugares } from "./lugares-sql";
import { esPersona } from "./quien-organiza";
import type { Ejecutar } from "./registro";

/** El día del cambio de las campañas de cuentas: un corte anterior no puede ser (sería un número en segundos, o un error). */
export const PRIMER_CORTE_POSIBLE_MS = Date.UTC(2026, 10, 30);

/**
 * El dato histórico del cambio de las campañas de cuentas que se pasó al desplegar (`CORTE_CUENTAS_MS`), o undefined si no está
 * o no tiene forma: milisegundos Unix enteros, desde el día del cambio y no en el futuro. Se guarda, pero no decide activaciones.
 */
export function leerCorteDeCuentas(valor: string | undefined, ahora: number): number | undefined {
  if (valor === undefined || !/^\d{13}$/.test(valor)) return undefined;
  const ms = Number(valor);
  return Number.isSafeInteger(ms) && ms >= PRIMER_CORTE_POSIBLE_MS && ms <= ahora ? ms : undefined;
}

/** Por qué `leerCorteDeCuentas` descartó un valor mal escrito. */
export type MotivoDeCorteDescartado = "mal-formado" | "anterior" | "futuro";

/**
 * Dice por qué `leerCorteDeCuentas` descartó el valor, para avisarlo en la bitácora. Null si no se pasó la variable (lo normal
 * en todos los despliegues menos uno) o si vale. Las dos funciones coinciden: una devuelve undefined solo cuando la otra devuelve
 * un motivo, salvo cuando no se pasó la variable.
 */
export function motivoDeCorteDescartado(valor: string | undefined, ahora: number): MotivoDeCorteDescartado | null {
  if (valor === undefined) return null;
  if (!/^\d{13}$/.test(valor)) return "mal-formado";
  const ms = Number(valor);
  if (ms < PRIMER_CORTE_POSIBLE_MS) return "anterior";
  if (ms > ahora) return "futuro";
  return null;
}

/**
 * Las tablas de los topes y de la lista de Tus campañas. Se crean junto con las demás del objeto. `ahora` es el instante en que
 * el objeto las crea: la primera vez que corre la sala que ya no activa sola las campañas de cuentas queda escrito como el corte.
 * `corteFijo` es la hora del despliegue, si se pasó (`leerCorteDeCuentas`): se escribe en lugar de `ahora`, y si el corte guardado
 * es posterior lo adelanta. Nunca lo atrasa. Es solo un dato histórico del cambio: la activación no lo lee para decidir, y no
 * habilita una campaña de cuentas cuya nota no figura ya como de cuentas.
 */
export function crearTablasDeActivar(sql: Ejecutar, ahora: number = Date.now(), corteFijo?: number): void {
  // La tabla de eventos, con sus columnas nuevas, antes que nada: el listado y la activación nunca tocan una que no existe.
  crearTablaDeEventos(sql);
  // Tus campañas: una fila por cuenta y evento, y un evento tiene una sola cuenta (el índice único lo hace imposible de otra forma).
  sql(
    "CREATE TABLE IF NOT EXISTS campanas_de_cuenta (cuenta TEXT NOT NULL, evento TEXT NOT NULL, texto TEXT NOT NULL, firma TEXT NOT NULL, " +
      "empresa TEXT NOT NULL, zona TEXT NOT NULL, abre_ms INTEGER NOT NULL, cierra_ms INTEGER NOT NULL, sorteo_ms INTEGER NOT NULL, " +
      "en_ms INTEGER NOT NULL, hasta_ms INTEGER NOT NULL, PRIMARY KEY (cuenta, evento))",
  );
  // El correo que una empresa con su cuenta de Tinkazo comprobó al activar: ahí llega el aviso de la toma. Null en todas las demás.
  const deLaLista = sql<{ name: string }>("PRAGMA table_info(campanas_de_cuenta)").map((columna) => columna.name);
  if (!deLaLista.includes("correo")) sql("ALTER TABLE campanas_de_cuenta ADD COLUMN correo TEXT");
  // En qué idioma usa el sitio esa empresa: el aviso va en ese.
  if (!deLaLista.includes("idioma")) sql("ALTER TABLE campanas_de_cuenta ADD COLUMN idioma TEXT");
  sql("CREATE UNIQUE INDEX IF NOT EXISTS campanas_de_cuenta_evento ON campanas_de_cuenta (evento)");
  sql("CREATE INDEX IF NOT EXISTS campanas_de_cuenta_hasta ON campanas_de_cuenta (hasta_ms)");
  sql("CREATE TABLE IF NOT EXISTS sellos_de_empresa (red TEXT NOT NULL, sorteo TEXT NOT NULL, empresa TEXT NOT NULL, hasta_ms INTEGER NOT NULL, PRIMARY KEY (red, sorteo))");
  // Los lugares apartados antes de cobrar (`lugares-sql.ts`). Queda vacía con `PRECIO_EMPRESA` apagado.
  crearTablaDeLugares(sql);
  // Las tomas de cada evento: la generación ordena dos tomas a la vez y la hora de la última da la pausa entre una y otra.
  sql(
    "CREATE TABLE IF NOT EXISTS tomas (evento TEXT PRIMARY KEY, gen INTEGER NOT NULL, huella_gen TEXT NOT NULL, " +
      "ultima_ms INTEGER NOT NULL, correo_ms INTEGER NOT NULL DEFAULT 0)",
  );
  const porVentana = "(grupo TEXT NOT NULL, ventana INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (grupo, ventana))";
  sql(`CREATE TABLE IF NOT EXISTS activar_ritmo ${porVentana}`);
  sql(`CREATE TABLE IF NOT EXISTS activar_rechazos ${porVentana}`);
  sql("CREATE TABLE IF NOT EXISTS activar_ficha (ficha TEXT NOT NULL, ventana INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (ficha, ventana))");
  sql("CREATE TABLE IF NOT EXISTS activar_cuenta (cuenta TEXT NOT NULL, dia TEXT NOT NULL, evento TEXT NOT NULL, PRIMARY KEY (cuenta, dia, evento))");
  sql("CREATE TABLE IF NOT EXISTS activar_nota (nota TEXT PRIMARY KEY, evento TEXT NOT NULL, hasta INTEGER NOT NULL, cuentas INTEGER)");
  // Con qué forma se tomó la nota: 1 una campaña de cuentas, 0 una de personas. Las filas de antes del cambio quedan sin decirlo
  // (null), y la columna se les suma una vez sin tocarlas.
  const deLaNota = sql<{ name: string }>("PRAGMA table_info(activar_nota)").map((columna) => columna.name);
  if (!deLaNota.includes("cuentas")) sql("ALTER TABLE activar_nota ADD COLUMN cuentas INTEGER");
  // Con qué hora de abrir y de sorteo se firmó el evento (`horarioDelEvento`). Null en lo firmado antes de que se guardara.
  for (const hora of ["abre_ms", "sorteo_ms"]) if (!deLaNota.includes(hora)) sql(`ALTER TABLE activar_nota ADD COLUMN ${hora} INTEGER`);
  // Dato histórico del cambio, guardado al desplegar. La activación no lo lee: no habilita una campaña de cuentas sin su nota.
  sql("CREATE TABLE IF NOT EXISTS activar_corte (clave TEXT PRIMARY KEY, ms INTEGER NOT NULL)");
  sql("INSERT OR IGNORE INTO activar_corte (clave, ms) VALUES ('cuentas', ?)", corteFijo ?? ahora);
  if (corteFijo !== undefined) sql("UPDATE activar_corte SET ms = ? WHERE clave = 'cuentas' AND ms > ?", corteFijo, corteFijo);
  // Los listados y las tomas de cada cuenta por ventana de 10 minutos, para las rutas de Tus campañas.
  sql(`CREATE TABLE IF NOT EXISTS cuenta_ritmo ${porVentana}`);
}

/** Cuánto queda tomada la nota de un evento: más que los 30 días en que cuenta un pago, así un pago viejo nunca sirve a otro. */
export const DIAS_DE_LA_NOTA = 31;

/**
 * Toma la nota de la comisión para este evento. La nota sale de una huella del evento con unas 50 cifras binarias: con
 * millones de nombres se pueden encontrar dos eventos con la misma nota, y un solo pago activaría los dos. La primera
 * activación pagada se queda con la nota por 31 días; otro evento con la misma nota no se activa con ese pago. El mismo
 * evento siempre la vuelve a tomar. No guarda nada personal: la nota y el evento ya son públicos en la red y en la sala.
 *
 * Guarda también la forma de la campaña que la tomó (`cuentas`), y no la cambia después: así una campaña de cuentas sigue
 * activándose solo si su evento ya se activó de cuentas (ver `formaDeLaNota`). Una fila de antes del cambio, que no la dice, la
 * toma de una campaña de cuentas que se vuelve a activar. Sin `cuentas` (un Worker de antes del cambio, durante el despliegue)
 * la fila queda sin decirlo, como las de antes: nunca se escribe que es de personas si no se sabe.
 */
export function tomarNota(sql: Ejecutar, a: { nota: string; evento: string; ahora: number; cuentas?: boolean }): boolean {
  sql("DELETE FROM activar_nota WHERE hasta < ?", a.ahora);
  const duena = sql<{ evento: string }>("SELECT evento FROM activar_nota WHERE nota = ?", a.nota)[0];
  if (duena !== undefined) {
    if (duena.evento !== a.evento) return false;
    if (a.cuentas === true) sql("UPDATE activar_nota SET cuentas = 1 WHERE nota = ? AND cuentas IS NULL", a.nota);
    return true;
  }
  sql(
    "INSERT INTO activar_nota (nota, evento, hasta, cuentas) VALUES (?, ?, ?, ?)",
    a.nota,
    a.evento,
    a.ahora + DIAS_DE_LA_NOTA * 86_400_000,
    a.cuentas === undefined ? null : a.cuentas ? 1 : 0,
  );
  return true;
}

/** Si el texto firmado de una campaña es de personas. Un texto que no se entiende no lo es. */
export function textoDePersonas(texto: string): boolean {
  try {
    const x = JSON.parse(texto) as unknown;
    return typeof x === "object" && x !== null && (x as { identidad?: unknown }).identidad === "persona";
  } catch {
    return false;
  }
}

/**
 * Con qué forma ya se activó este evento con su pago, sin tomar la nota ni borrar nada: `cuentas` si la nota la tomó una campaña
 * de cuentas, `otra` si la tomó una de personas, y null si la nota no es de este evento (nadie la tomó, venció a los 31 días o es
 * de otro evento). Una fila de antes del cambio no dice su forma: la dice el texto que quedó guardado en Tus campañas, y sin
 * texto es null.
 */
export function formaDeLaNota(sql: Ejecutar, a: { nota: string; evento: string; ahora: number }): "cuentas" | "otra" | null {
  const fila = sql<{ evento: string; cuentas: number | null }>(
    "SELECT evento, cuentas FROM activar_nota WHERE nota = ? AND hasta >= ?",
    a.nota,
    a.ahora,
  )[0];
  if (fila === undefined || fila.evento !== a.evento) return null;
  if (fila.cuentas === 1) return "cuentas";
  if (fila.cuentas === 0) return "otra";
  const texto = sql<{ texto: string }>("SELECT texto FROM campanas_de_cuenta WHERE evento = ?", a.evento)[0]?.texto;
  if (texto === undefined) return null;
  return textoDePersonas(texto) ? "otra" : "cuentas";
}

/** Cuántos segundos faltan para que termine la ventana. */
function esperaDeVentana(ahora: number, ventana: number): number {
  return Math.max(1, Math.ceil(((ventana + 1) * VENTANA_CAMPANA_MS - ahora) / 1000));
}

export type AntesDeActivar = { ok: true } | { ok: false; motivo: "rechazos" | "cupo-conexion"; esperaS: number };

/**
 * Lo que se mira antes de llamar al proveedor de cuentas: la ficha repetida, los rechazos de la conexión y su ritmo. Si todo
 * está en orden, este pedido queda contado en el ritmo de la conexión.
 */
export function antesDeActivar(sql: Ejecutar, a: { grupo: string; ficha: string; ahora: number }): AntesDeActivar {
  return mirarAntes(sql, { ...a, grupoDeRitmo: a.grupo, grupoDeRechazos: a.grupo, tope: ACTIVAR_POR_CONEXION, conocida: false });
}

/** El grupo de la conexión al activar, y al apartar el lugar antes de pagar (`deLugar`): cada uno lleva sus pedidos y sus rechazos. */
export const grupoDeActivar = (grupo: string, deLugar: boolean): string => (deLugar ? `lugar|${grupo}` : grupo);

/** El grupo de la conexión en las rutas de Tus campañas: su ritmo y sus rechazos van aparte de los de activar. */
const grupoDeCuenta = (grupo: string): string => `cuenta|${grupo}`;

/**
 * Lo mismo para las rutas de Tus campañas, con su grupo propio (`cuenta|` y la conexión) para el ritmo, con su tope de 300 por
 * ventana, y para los rechazos, con el mismo tope que activar pero contados aparte: lo que se rechaza en una de las dos no frena a
 * la otra. La ficha es la misma. Una sesión que el proveedor ya dio por buena (`conocida`) no se frena por la conexión, ni por su
 * ritmo ni por sus rechazos: la ficha sí se mira.
 */
export function antesDeCuenta(sql: Ejecutar, a: { grupo: string; ficha: string; conocida: boolean; ahora: number }): AntesDeActivar {
  return mirarAntes(sql, { ...a, grupoDeRitmo: grupoDeCuenta(a.grupo), grupoDeRechazos: grupoDeCuenta(a.grupo), tope: CUENTA_POR_CONEXION });
}

function mirarAntes(
  sql: Ejecutar,
  a: { grupo: string; grupoDeRitmo: string; grupoDeRechazos: string; tope: number; ficha: string; conocida: boolean; ahora: number },
): AntesDeActivar {
  const ventana = Math.floor(a.ahora / VENTANA_CAMPANA_MS);
  sql("DELETE FROM activar_ritmo WHERE ventana < ?", ventana);
  sql("DELETE FROM activar_rechazos WHERE ventana < ?", ventana);
  sql("DELETE FROM activar_ficha WHERE ventana < ?", ventana);
  const deFicha = sql<{ n: number }>("SELECT n FROM activar_ficha WHERE ficha = ? AND ventana = ?", a.ficha, ventana)[0]?.n ?? 0;
  if (deFicha >= RECHAZOS_POR_FICHA) return { ok: false, motivo: "rechazos", esperaS: esperaDeVentana(a.ahora, ventana) };
  if (a.conocida) return { ok: true };
  const rechazos = sql<{ n: number }>("SELECT n FROM activar_rechazos WHERE grupo = ? AND ventana = ?", a.grupoDeRechazos, ventana)[0]?.n ?? 0;
  if (rechazos >= RECHAZOS_POR_CONEXION) return { ok: false, motivo: "rechazos", esperaS: esperaDeVentana(a.ahora, ventana) };
  const pedidos = sql<{ n: number }>("SELECT n FROM activar_ritmo WHERE grupo = ? AND ventana = ?", a.grupoDeRitmo, ventana)[0]?.n ?? 0;
  if (pedidos >= a.tope) return { ok: false, motivo: "cupo-conexion", esperaS: esperaDeVentana(a.ahora, ventana) };
  sql(
    "INSERT INTO activar_ritmo (grupo, ventana, n) VALUES (?, ?, 1) ON CONFLICT(grupo, ventana) DO UPDATE SET n = n + 1",
    a.grupoDeRitmo,
    ventana,
  );
  return { ok: true };
}

export type TipoDeTope = "listado" | "toma";

/**
 * El tope por cuenta de las rutas de Tus campañas: 30 listados y 10 tomas por ventana de 10 minutos. Va después de verificar la
 * sesión, así que la cuenta es la de verdad. Cada pedido que entra cuenta; el que pasa del tope no suma. La cuenta va en claro:
 * es la misma que el texto firmado de la campaña ya trae escrita, y estas filas viven una ventana.
 */
export function topeDeCuenta(
  sql: Ejecutar,
  a: { tipo: TipoDeTope; cuenta: string; ahora: number },
): { ok: true } | { ok: false; esperaS: number } {
  const ventana = Math.floor(a.ahora / VENTANA_CAMPANA_MS);
  sql("DELETE FROM cuenta_ritmo WHERE ventana < ?", ventana);
  const grupo = `${a.tipo}|${a.cuenta}`;
  const hechos = sql<{ n: number }>("SELECT n FROM cuenta_ritmo WHERE grupo = ? AND ventana = ?", grupo, ventana)[0]?.n ?? 0;
  if (hechos >= (a.tipo === "listado" ? LISTADOS_POR_CUENTA : TOMAS_POR_CUENTA)) return { ok: false, esperaS: esperaDeVentana(a.ahora, ventana) };
  sql("INSERT INTO cuenta_ritmo (grupo, ventana, n) VALUES (?, ?, 1) ON CONFLICT(grupo, ventana) DO UPDATE SET n = n + 1", grupo, ventana);
  return { ok: true };
}

/**
 * Anota una sesión que el proveedor rechazó. La ficha siempre suma. La conexión suma solo la primera vez que se ve esa ficha:
 * repetirla no cuesta otra llamada al proveedor, y una sola sesión mala no deja sin tope a las demás.
 */
export function contarRechazoDeActivar(sql: Ejecutar, a: { grupo: string; ficha: string; ahora: number }): void {
  contarRechazoEn(sql, a.grupo, a);
}

/** Lo mismo en las rutas de Tus campañas: la ficha es la misma, y la conexión suma en su grupo propio, aparte del de activar. */
export function contarRechazoDeCuenta(sql: Ejecutar, a: { grupo: string; ficha: string; ahora: number }): void {
  contarRechazoEn(sql, grupoDeCuenta(a.grupo), a);
}

function contarRechazoEn(sql: Ejecutar, grupoDeRechazos: string, a: { ficha: string; ahora: number }): void {
  const ventana = Math.floor(a.ahora / VENTANA_CAMPANA_MS);
  const vista = sql<{ n: number }>("SELECT n FROM activar_ficha WHERE ficha = ? AND ventana = ?", a.ficha, ventana)[0];
  sql(
    "INSERT INTO activar_ficha (ficha, ventana, n) VALUES (?, ?, 1) ON CONFLICT(ficha, ventana) DO UPDATE SET n = n + 1",
    a.ficha,
    ventana,
  );
  if (vista !== undefined) return;
  sql(
    "INSERT INTO activar_rechazos (grupo, ventana, n) VALUES (?, ?, 1) ON CONFLICT(grupo, ventana) DO UPDATE SET n = n + 1",
    grupoDeRechazos,
    ventana,
  );
}

/** Si a esta cuenta todavía le cabe activar este evento hoy. Un evento que ya activó hoy siempre cabe (es repetir el pedido). */
export function cupoDeCuenta(
  sql: Ejecutar,
  a: { cuenta: string; evento: string; dia: string; ahora: number },
): { ok: true } | { ok: false; esperaS: number } {
  sql("DELETE FROM activar_cuenta WHERE dia < ?", a.dia);
  const ya = sql<{ n: number }>(
    "SELECT COUNT(*) AS n FROM activar_cuenta WHERE cuenta = ? AND dia = ? AND evento = ?",
    a.cuenta,
    a.dia,
    a.evento,
  )[0]?.n ?? 0;
  if (ya > 0) return { ok: true };
  const hoy = sql<{ n: number }>("SELECT COUNT(*) AS n FROM activar_cuenta WHERE cuenta = ? AND dia = ?", a.cuenta, a.dia)[0]?.n ?? 0;
  if (hoy < ACTIVACIONES_POR_DIA) return { ok: true };
  const finDelDia = (Math.floor(a.ahora / 86_400_000) + 1) * 86_400_000;
  return { ok: false, esperaS: Math.max(1, Math.ceil((finDelDia - a.ahora) / 1000)) };
}

/** Anota que esta cuenta activó este evento hoy. Anotarlo dos veces es lo mismo que una. */
export function anotarActivacion(sql: Ejecutar, a: { cuenta: string; evento: string; dia: string }): void {
  sql("INSERT OR IGNORE INTO activar_cuenta (cuenta, dia, evento) VALUES (?, ?, ?)", a.cuenta, a.dia, a.evento);
}

/* ------------------------------------------------------------------------ Tus campañas */

/** Campañas que se guardan por cuenta: al guardar la 51 se borra la de sorteo más cercano. */
export const MAX_CAMPANAS_POR_CUENTA = 50;
/** Salas con dueña por averiguar que se revisan en cada pedido. */
export const MAX_BARRIDO = 10;
const DIA_MS = 86_400_000;

/** Borra lo vencido: las campañas de la lista y los eventos sellados pasados los 30 días, y las tomas de las que se fueron. */
export function limpiarVencido(sql: Ejecutar, ahora: number): void {
  sql("DELETE FROM tomas WHERE evento IN (SELECT evento FROM campanas_de_cuenta WHERE hasta_ms < ?)", ahora);
  sql("DELETE FROM campanas_de_cuenta WHERE hasta_ms < ?", ahora);
  sql("DELETE FROM eventos_sellados WHERE hasta_ms < ?", ahora);
  sql("DELETE FROM sellos_de_empresa WHERE hasta_ms < ?", ahora);
  limpiarLugares(sql, ahora);
}

/**
 * La cuenta dueña de un evento: la que nombra el texto firmado de su sala (`eventos_campana.duena`) y, si todavía no hay sala,
 * la que activó primero (`campanas_de_cuenta`). Null si nadie lo tiene.
 */
export function duenaDelEvento(sql: Ejecutar, evento: string): string | null {
  const deLaSala = sql<{ duena: string | null }>("SELECT duena FROM eventos_campana WHERE evento = ?", evento)[0]?.duena ?? null;
  if (deLaSala !== null) return deLaSala;
  return sql<{ cuenta: string }>("SELECT cuenta FROM campanas_de_cuenta WHERE evento = ?", evento)[0]?.cuenta ?? null;
}

/**
 * Si esta cuenta puede activar este evento: sí si no tiene dueña o la dueña es ella. Una sala que ya existe y todavía no
 * se revisó (campañas de antes de que hubiera dueña) cuenta como ajena hasta que el barrido mire de quién es: mejor frenar
 * una vez de más que dejar que otra cuenta se quede con la de una empresa.
 */
export function eventoLibre(sql: Ejecutar, a: { cuenta: string; evento: string; ahora: number }): boolean {
  limpiarVencido(sql, a.ahora);
  const duena = duenaDelEvento(sql, a.evento);
  if (duena !== null) return duena === a.cuenta;
  const fila = sql<{ sala: string | null; revisada: number }>("SELECT sala, revisada FROM eventos_campana WHERE evento = ?", a.evento)[0];
  return !(fila !== undefined && fila.sala !== null && fila.revisada === 0);
}

/**
 * Si este evento de la cuenta ya se usó: se selló, o tuvo una sala y con estas horas no se puede activar (`horarioDelEvento`). Con las
 * suyas no: el panel vuelve a activar el mismo texto cuando se le perdió una respuesta. Sin `horario` se pregunta por un borrador con el
 * día ya pasado: ahí alcanza con que haya tenido sala. De un evento ajeno no dice nada.
 */
export function eventoUsado(sql: Ejecutar, a: { cuenta: string; evento: string; horario: HorarioParaActivar | null; ahora: number }): boolean {
  limpiarVencido(sql, a.ahora);
  if (duenaDelEvento(sql, a.evento) !== a.cuenta) return false;
  if (sql("SELECT 1 FROM eventos_sellados WHERE evento = ?", a.evento).length > 0) return true;
  if (sql("SELECT 1 FROM eventos_campana WHERE evento = ? AND sala IS NOT NULL", a.evento).length === 0) return false;
  return a.horario === null || !horarioDelEvento(sql, { ...a.horario, ahora: a.ahora });
}

export interface CampanaParaGuardar {
  cuenta: string;
  evento: string;
  texto: string;
  firma: string;
  empresa: string;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  ahora: number;
  /** Solo el correo ya comprobado de una empresa con su cuenta de Tinkazo. Sin decirlo queda el que había. */
  correo?: string;
  /** El idioma de ese correo. */
  idioma?: "es" | "en";
}

/**
 * Guarda la campaña de una cuenta: una fila por cuenta y evento, que se reescribe al repetir. Si el evento ya es de otra cuenta
 * no escribe nada y dice `ajeno`. Vive hasta 30 días después de la hora del sorteo, y una cuenta tiene hasta 50: al pasar, se
 * borra la de sorteo más cercano entre las otras (nunca la que se acaba de guardar).
 */
export function guardarCampanaDeCuenta(sql: Ejecutar, a: CampanaParaGuardar): { ok: true } | { ok: false; motivo: "ajeno" } {
  limpiarVencido(sql, a.ahora);
  const duena = duenaDelEvento(sql, a.evento);
  if (duena !== null && duena !== a.cuenta) return { ok: false, motivo: "ajeno" };
  sql(
    "INSERT INTO campanas_de_cuenta (cuenta, evento, texto, firma, empresa, zona, abre_ms, cierra_ms, sorteo_ms, en_ms, hasta_ms) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(cuenta, evento) DO UPDATE SET texto = excluded.texto, firma = excluded.firma, " +
      "empresa = excluded.empresa, zona = excluded.zona, abre_ms = excluded.abre_ms, cierra_ms = excluded.cierra_ms, " +
      "sorteo_ms = excluded.sorteo_ms, en_ms = excluded.en_ms, hasta_ms = excluded.hasta_ms",
    a.cuenta,
    a.evento,
    a.texto,
    a.firma,
    a.empresa,
    a.zona,
    a.abreMs,
    a.cierraMs,
    a.sorteoMs,
    a.ahora,
    a.sorteoMs + DIAS_DE_LA_LISTA * DIA_MS,
  );
  if (a.correo !== undefined) sql("UPDATE campanas_de_cuenta SET correo = ?, idioma = ? WHERE cuenta = ? AND evento = ?", a.correo, a.idioma ?? "es", a.cuenta, a.evento);
  const cuantas = sql<{ n: number }>("SELECT COUNT(*) AS n FROM campanas_de_cuenta WHERE cuenta = ?", a.cuenta)[0]?.n ?? 0;
  if (cuantas > MAX_CAMPANAS_POR_CUENTA) {
    const vieja = sql<{ evento: string }>(
      "SELECT evento FROM campanas_de_cuenta WHERE cuenta = ? AND evento <> ? ORDER BY hasta_ms ASC LIMIT 1",
      a.cuenta,
      a.evento,
    )[0]?.evento;
    if (vieja !== undefined) {
      sql("DELETE FROM tomas WHERE evento = ?", vieja);
      sql("DELETE FROM campanas_de_cuenta WHERE cuenta = ? AND evento = ?", a.cuenta, vieja);
    }
  }
  return { ok: true };
}

/** El evento que se quiere activar con sus horas. `abreMs` es null si el texto no la dice de una forma que se entienda. */
export interface HorarioParaActivar {
  nota: string;
  evento: string;
  abreMs: number | null;
  sorteoMs: number;
}

/** Hasta cuánto después de abrir se puede correr el sorteo de un evento ya activado: lo mismo que deja el panel al armarlo. */
export const SORTEO_DESPUES_DE_ABRIR_MS = 12 * 3_600_000;

/**
 * Si este evento se puede activar con esta hora de abrir y de sorteo. Un pago sirve a un solo evento, y un evento abre una sola vez:
 * con otra hora de abrir es otra campaña, con su propio pago. El sorteo sí se corre, porque un acto se atrasa: hasta
 * `SORTEO_DESPUES_DE_ABRIR_MS` después de abrir y mientras el evento no esté sellado. Si la hora de abrir no se sabe de los dos lados,
 * no se puede decir que sea el mismo rato y el sorteo tiene que ser el mismo. Las horas de antes las dice la campaña guardada en Tus
 * campañas y, si no está, lo anotado junto con su nota (un texto puede firmarse sin entrar en la lista). Acá solo se mira.
 */
export function horarioDelEvento(sql: Ejecutar, a: HorarioParaActivar & { ahora: number }): boolean {
  type Horas = { abre_ms: number | null; sorteo_ms: number | null };
  const guardada =
    sql<Horas>("SELECT abre_ms, sorteo_ms FROM campanas_de_cuenta WHERE evento = ? AND hasta_ms >= ?", a.evento, a.ahora)[0] ??
    sql<Horas>("SELECT abre_ms, sorteo_ms FROM activar_nota WHERE nota = ? AND evento = ? AND hasta >= ?", a.nota, a.evento, a.ahora)[0];
  const abria = guardada?.abre_ms ?? null;
  if (abria !== null && a.abreMs !== null && abria !== a.abreMs) return false;
  const sorteaba = guardada?.sorteo_ms ?? null;
  if (sorteaba !== null && sorteaba !== a.sorteoMs) {
    const mismoRato = abria !== null && a.abreMs !== null && a.sorteoMs <= abria + SORTEO_DESPUES_DE_ABRIR_MS;
    if (!mismoRato || sql("SELECT 1 FROM eventos_sellados WHERE evento = ? AND hasta_ms >= ?", a.evento, a.ahora).length > 0) return false;
  }
  return true;
}

/**
 * Lo último antes de entregar la firma: guarda la campaña en Tus campañas y, con ella ya guardada, deja sus horas fijas. Va todo junto y
 * sin esperas, y el objeto atiende de a uno: de dos pedidos a la vez con horas de abrir distintas pasa uno solo, y si guardar falla las
 * horas no quedan fijas. `campana` es null si el texto no entra en la lista: igual se entrega firmado, así que sus horas también se fijan.
 * `otroDia`: una empresa con su cuenta de Tinkazo puede cambiarlas, y quien llama ya miró que el evento no se usó.
 */
export function guardarConSuHorario(
  sql: Ejecutar,
  h: HorarioParaActivar,
  campana: Omit<CampanaParaGuardar, "ahora"> | null,
  ahora: number,
  otroDia = false,
): { ok: true } | { ok: false; motivo: "ajeno" | "otra-hora" } {
  if (!otroDia && !horarioDelEvento(sql, { ...h, ahora })) return { ok: false, motivo: "otra-hora" };
  if (campana !== null) {
    const guardada = guardarCampanaDeCuenta(sql, { ...campana, ahora });
    if (!guardada.ok) return guardada;
  }
  sql("UPDATE activar_nota SET abre_ms = COALESCE(?, abre_ms), sorteo_ms = ? WHERE nota = ? AND evento = ?", h.abreMs, h.sorteoMs, h.nota, h.evento);
  return { ok: true };
}

/** La persona que activó ese mismo texto con su cuenta de Tinkazo, o null: de acá sale de quién es la sala, que el texto no dice. */
export function personaQueActivo(sql: Ejecutar, a: { evento: string; texto: string; firma: string }): string | null {
  const consulta = "SELECT cuenta FROM campanas_de_cuenta WHERE evento = ? AND texto = ? AND firma = ?";
  const cuenta = sql<{ cuenta: string }>(consulta, a.evento, a.texto, a.firma)[0]?.cuenta ?? null;
  return esPersona(cuenta) ? cuenta : null;
}

/** El correo comprobado de quien activó ese evento, con su idioma, o null (`campanas_de_cuenta.correo`). */
export function correoDeLaCampana(sql: Ejecutar, a: { cuenta: string; evento: string }): { correo: string; idioma: "es" | "en" } | null {
  const f = sql<{ correo: string | null; idioma: string | null }>("SELECT correo, idioma FROM campanas_de_cuenta WHERE cuenta = ? AND evento = ?", a.cuenta, a.evento)[0];
  return f?.correo ? { correo: f.correo, idioma: f.idioma === "en" ? "en" : "es" } : null;
}

/** La última sala de un evento y si quedó sellado: lo que le contesta al portero (`como-quedo.ts`). */
export function salaDelEvento(sql: Ejecutar, a: { evento: string; ahora: number }): { sala: string | null; sellado: boolean } {
  const sellado = sql("SELECT 1 FROM eventos_sellados WHERE evento = ? AND hasta_ms >= ?", a.evento, a.ahora).length > 0;
  return { sala: sql<{ sala: string | null }>("SELECT sala FROM eventos_campana WHERE evento = ?", a.evento)[0]?.sala ?? null, sellado };
}

/** La firma guardada en Tus campañas para este mismo texto, de esta cuenta y este evento, o null. */
export function firmaGuardada(sql: Ejecutar, a: { cuenta: string; evento: string; texto: string }): string | null {
  const consulta = "SELECT firma FROM campanas_de_cuenta WHERE cuenta = ? AND evento = ? AND texto = ?";
  return sql<{ firma: string }>(consulta, a.cuenta, a.evento, a.texto)[0]?.firma ?? null;
}

/**
 * Anota que el evento ya se selló. La hora que vale es la del sorteo del texto firmado, no la clave `sorteo` de la sala (que
 * después de sellar guarda el número del sorteo).
 */
export function marcarEventoSellado(sql: Ejecutar, a: { evento: string; sorteoMs: number; ahora: number; sello?: { red: string; sorteo: string } }): void {
  limpiarVencido(sql, a.ahora);
  if (a.sello) anotarQuienCerro(sql, { ...a, sello: a.sello });
  sql(
    "INSERT INTO eventos_sellados (evento, en_ms, hasta_ms) VALUES (?, ?, ?) ON CONFLICT(evento) DO UPDATE SET " +
      "en_ms = excluded.en_ms, hasta_ms = excluded.hasta_ms",
    a.evento,
    a.ahora,
    a.sorteoMs + DIAS_DE_LA_LISTA * DIA_MS,
  );
}

/**
 * De qué empresa es ese sorteo de la red, para el comprobante: solo si la cerró con su cuenta de Tinkazo. El nombre ya es público en su
 * campaña. Dura lo mismo que la lista de la cuenta.
 */
function anotarQuienCerro(sql: Ejecutar, a: { evento: string; sorteoMs: number; sello: { red: string; sorteo: string } }): void {
  const de = sql<{ cuenta: string; empresa: string }>("SELECT cuenta, empresa FROM campanas_de_cuenta WHERE evento = ?", a.evento)[0];
  if (!de?.cuenta.startsWith("v1:")) return;
  sql(
    "INSERT OR REPLACE INTO sellos_de_empresa (red, sorteo, empresa, hasta_ms) VALUES (?, ?, ?, ?)",
    a.sello.red,
    a.sello.sorteo,
    de.empresa,
    a.sorteoMs + DIAS_DE_LA_LISTA * DIA_MS,
  );
}

/** El nombre de la empresa que cerró ese sorteo con su cuenta de Tinkazo, o null. */
export const empresaDelSello = (sql: Ejecutar, a: { red: string; sorteo: string; ahora: number }): string | null =>
  sql<{ empresa: string }>("SELECT empresa FROM sellos_de_empresa WHERE red = ? AND sorteo = ? AND hasta_ms >= ?", a.red, a.sorteo, a.ahora)[0]?.empresa ?? null;

/** Las salas anteriores a la dueña que todavía no se miraron, hasta `MAX_BARRIDO` por pedido. */
export function pendientesDeBarrido(sql: Ejecutar): { evento: string; sala: string }[] {
  return sql<{ evento: string; sala: string }>(
    "SELECT evento, sala FROM eventos_campana WHERE sala IS NOT NULL AND duena IS NULL AND revisada = 0 ORDER BY en_ms DESC LIMIT ?",
    MAX_BARRIDO,
  );
}

/**
 * Lo que se vio al mirar una sala vieja. Si vive y su texto firmado nombra una cuenta, esa cuenta es la dueña del evento y su
 * campaña entra a la lista. Viva o muerta, la sala queda revisada: una sala muerta sin dueña conocida sigue como estaba y
 * nadie la recupera.
 */
export function anotarBarrido(
  sql: Ejecutar,
  a: { evento: string; sala: string; ahora: number; campana: { texto: string; firma: string; sellada?: boolean } | null },
): void {
  if (a.campana !== null) {
    const organizadora = organizadoraDelTexto(a.campana.texto);
    const datos = leerDatosDeLista(a.campana.texto);
    const delTexto = eventoYSorteoDelTexto(a.campana.texto);
    // Una sala que ya estaba sellada antes de que existiera esta lista deja su evento anotado como sellado: así no se reabre
    // aunque la sala se cierre después. Sin esto, ese evento solo quedaría marcado si el sello se hacía de nuevo.
    if (a.campana.sellada === true && delTexto?.evento === a.evento) {
      marcarEventoSellado(sql, { evento: a.evento, sorteoMs: delTexto.sorteoMs, ahora: a.ahora });
    }
    // El texto de la sala tiene que ser el de este evento: si no, no se le cree.
    if (organizadora !== null && delTexto?.evento === a.evento) {
      sql("UPDATE eventos_campana SET duena = ? WHERE evento = ? AND sala = ? AND duena IS NULL", organizadora, a.evento, a.sala);
      if (datos.ok) {
        guardarCampanaDeCuenta(sql, {
          cuenta: organizadora,
          evento: a.evento,
          texto: a.campana.texto,
          firma: a.campana.firma,
          empresa: datos.empresa,
          zona: datos.zona,
          abreMs: datos.abreMs,
          cierraMs: datos.cierraMs,
          sorteoMs: datos.sorteoMs,
          ahora: a.ahora,
        });
      }
    }
  }
  sql("UPDATE eventos_campana SET revisada = 1 WHERE evento = ? AND sala = ?", a.evento, a.sala);
}

/* --------------------------------------------------------------------------- la toma */

/** Cuánto tiene que pasar entre dos tomas de la misma campaña: así nadie la quita una y otra vez a su dueña. */
export const PAUSA_ENTRE_TOMAS_MS = 60_000;

export type PreparacionDeToma =
  | { ok: true; gen: number }
  | { ok: false; motivo: "no-existe" }
  | { ok: false; motivo: "pausa"; esperaS: number };

/**
 * El primer paso de pasar la campaña a otra compu, todo en un solo bloque sin esperas: comprueba otra vez que el evento es de
 * esta cuenta, mira la pausa de 60 segundos desde la última toma, y anota la generación nueva con la huella del token nuevo.
 * La generación ordena dos tomas que llegan casi juntas: la sala se queda con la de número mayor. La toma no cambia nada más
 * hasta que la sala confirma (`confirmarToma`). La pausa cuenta desde el pedido anterior aunque no haya llegado a buen puerto:
 * quien reintenta espera un minuto.
 */
export function prepararToma(
  sql: Ejecutar,
  a: { cuenta: string; evento: string; huellaNueva: string; ahora: number },
): PreparacionDeToma {
  limpiarVencido(sql, a.ahora);
  if (duenaDelEvento(sql, a.evento) !== a.cuenta) return { ok: false, motivo: "no-existe" };
  const antes = sql<{ gen: number; ultima_ms: number }>("SELECT gen, ultima_ms FROM tomas WHERE evento = ?", a.evento)[0];
  if (antes !== undefined && a.ahora - antes.ultima_ms < PAUSA_ENTRE_TOMAS_MS) {
    return { ok: false, motivo: "pausa", esperaS: Math.max(1, Math.ceil((antes.ultima_ms + PAUSA_ENTRE_TOMAS_MS - a.ahora) / 1000)) };
  }
  const gen = (antes?.gen ?? 0) + 1;
  sql(
    "INSERT INTO tomas (evento, gen, huella_gen, ultima_ms) VALUES (?, ?, ?, ?) ON CONFLICT(evento) DO UPDATE SET " +
      "gen = excluded.gen, huella_gen = excluded.huella_gen, ultima_ms = excluded.ultima_ms",
    a.evento,
    gen,
    a.huellaNueva,
    a.ahora,
  );
  return { ok: true, gen };
}

/**
 * El último paso: cuando la sala ya cambió su token, el evento guarda la huella del token nuevo, pero solo si esta generación
 * sigue siendo la última. Con dos tomas a la vez, la sala y el evento terminan con la misma huella: la de la generación mayor.
 */
export function confirmarToma(sql: Ejecutar, a: { evento: string; gen: number }): boolean {
  const toma = sql<{ gen: number; huella_gen: string }>("SELECT gen, huella_gen FROM tomas WHERE evento = ?", a.evento)[0];
  if (toma === undefined || toma.gen !== a.gen) return false;
  sql("UPDATE eventos_campana SET huella = ? WHERE evento = ? AND sala IS NOT NULL", toma.huella_gen, a.evento);
  return true;
}

/** Lo que el barrido le pide al resto del Worker: las salas por mirar, el texto de una sala viva y dónde anotar lo visto. */
export interface PuertoDeBarrido {
  pendientes(): Promise<{ evento: string; sala: string }[]>;
  /** El texto firmado público de la sala y si ya está sellada, o null si ya no existe. Lanza si no se pudo preguntar. */
  campana(sala: string): Promise<{ texto: string; firma: string; sellada: boolean } | null>;
  anotar(evento: string, sala: string, campana: { texto: string; firma: string; sellada: boolean } | null): Promise<void>;
}

/**
 * Mira, en paralelo, hasta 10 salas anteriores a la dueña. Lo que falla queda pendiente y se vuelve a mirar en el pedido
 * siguiente. Devuelve cuántas se anotaron.
 */
export async function barrerSalasViejas(puerto: PuertoDeBarrido): Promise<number> {
  const filas = await puerto.pendientes();
  let anotadas = 0;
  await Promise.all(
    filas.slice(0, MAX_BARRIDO).map(async (fila) => {
      try {
        await puerto.anotar(fila.evento, fila.sala, await puerto.campana(fila.sala));
        anotadas++;
      } catch {
        /* queda sin revisar: un pedido con la sala caída no la da por muerta */
      }
    }),
  );
  return anotadas;
}

/* ------------------------------------------------------------------ lo que leen las rutas */

/** Una campaña de la lista de una cuenta, con lo que hace falta para decir en qué está (ver `tus-campanas.ts`). */
export interface FilaDeLaLista {
  evento: string;
  empresa: string;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  /** El id de la sala confirmada del evento, o null si no tiene. Nunca sale del servidor. */
  sala: string | null;
  /** Cuándo se creó esa sala, para mirar primero las más nuevas. */
  salaEnMs: number | null;
  /** El evento ya se selló. */
  sellado: boolean;
  /** Tinkazo devolvió este evento (`marcarDevuelto`). */
  devuelto: boolean;
  /** Si su texto es de una campaña de personas. Una de cuentas con dólares no se cambia de día. */
  dePersonas: boolean;
}

/**
 * Las campañas de una cuenta. Una fila cuyo evento tiene otra dueña (la de su sala) no es de esta cuenta y no sale: la lista
 * nunca muestra nada de una campaña ajena, aunque haya quedado una fila vieja o escrita a mano.
 */
export function campanasDeLaCuenta(sql: Ejecutar, a: { cuenta: string; ahora: number }): FilaDeLaLista[] {
  limpiarVencido(sql, a.ahora);
  const filas = sql<{
    evento: string;
    empresa: string;
    zona: string;
    abre_ms: number;
    cierra_ms: number;
    sorteo_ms: number;
    sala: string | null;
    sala_en_ms: number | null;
    sellado: number | null;
    devuelto: number | null;
    texto: string;
  }>(
    "SELECT c.evento AS evento, c.empresa AS empresa, c.zona AS zona, c.abre_ms AS abre_ms, c.cierra_ms AS cierra_ms, " +
      "c.sorteo_ms AS sorteo_ms, c.texto AS texto, e.sala AS sala, e.en_ms AS sala_en_ms, " +
      "(SELECT 1 FROM eventos_sellados s WHERE s.evento = c.evento AND s.hasta_ms >= ?) AS sellado, " +
      "(SELECT 1 FROM eventos_devueltos d WHERE d.evento = c.evento) AS devuelto " +
      "FROM campanas_de_cuenta c LEFT JOIN eventos_campana e ON e.evento = c.evento " +
      "WHERE c.cuenta = ? AND (e.duena IS NULL OR e.duena = c.cuenta)",
    a.ahora,
    a.cuenta,
  );
  return filas.map((f) => ({
    evento: f.evento,
    empresa: f.empresa,
    zona: f.zona,
    abreMs: f.abre_ms,
    cierraMs: f.cierra_ms,
    sorteoMs: f.sorteo_ms,
    sala: f.sala,
    salaEnMs: f.sala === null ? null : f.sala_en_ms,
    sellado: f.sellado !== null,
    devuelto: f.devuelto !== null,
    dePersonas: textoDePersonas(f.texto),
  }));
}

/** Lo que se sabe de una campaña de la cuenta para usarla en otra compu: su texto firmado y en qué está su evento. */
export interface FichaDeCampana {
  texto: string;
  firma: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  empresa: string;
  zona: string;
  /** Si el evento tiene fila en `eventos_campana` (una reserva o una sala). */
  hayFila: boolean;
  /** El id de la sala confirmada, o null si la fila es una reserva sin sala (o no hay fila). */
  sala: string | null;
  /** Cuándo se reservó el evento o se creó su sala. */
  enMs: number | null;
  /** La cuenta que nombra el texto firmado de la sala, o null si no la nombra o no hay sala. */
  duena: string | null;
  sellado: boolean;
}

/**
 * La campaña de esta cuenta con este evento, o null si no hay fila o si la dueña del evento es otra cuenta. La misma respuesta
 * para un evento ajeno, uno que no existe y uno que ya venció: quien llama contesta lo mismo en los tres casos.
 */
export function campanaDeLaCuenta(sql: Ejecutar, a: { cuenta: string; evento: string; ahora: number }): FichaDeCampana | null {
  limpiarVencido(sql, a.ahora);
  const f = sql<{
    texto: string;
    firma: string;
    abre_ms: number;
    cierra_ms: number;
    sorteo_ms: number;
    empresa: string;
    zona: string;
    hay: string | null;
    sala: string | null;
    en_ms: number | null;
    duena: string | null;
    sellado: number | null;
  }>(
    "SELECT c.texto AS texto, c.firma AS firma, c.abre_ms AS abre_ms, c.cierra_ms AS cierra_ms, c.sorteo_ms AS sorteo_ms, c.empresa AS empresa, " +
      "c.zona AS zona, e.evento AS hay, e.sala AS sala, e.en_ms AS en_ms, e.duena AS duena, " +
      "(SELECT 1 FROM eventos_sellados s WHERE s.evento = c.evento AND s.hasta_ms >= ?) AS sellado " +
      "FROM campanas_de_cuenta c LEFT JOIN eventos_campana e ON e.evento = c.evento WHERE c.cuenta = ? AND c.evento = ?",
    a.ahora,
    a.cuenta,
    a.evento,
  )[0];
  if (f === undefined || duenaDelEvento(sql, a.evento) !== a.cuenta) return null;
  return {
    texto: f.texto,
    firma: f.firma,
    abreMs: f.abre_ms,
    cierraMs: f.cierra_ms,
    sorteoMs: f.sorteo_ms,
    empresa: f.empresa,
    zona: f.zona,
    hayFila: f.hay !== null,
    sala: f.sala,
    enMs: f.en_ms,
    duena: f.duena,
    sellado: f.sellado !== null,
  };
}

/**
 * Cambia la huella del token de la sala muerta de un evento por la de un token nuevo, para que quien lo trae pueda reemplazar
 * esa sala con el mismo archivo firmado. Solo si el evento sigue teniendo esa misma sala. Dice si cambió.
 */
export function reescribirHuellaDeEvento(sql: Ejecutar, a: { evento: string; sala: string; huella: string }): boolean {
  sql("UPDATE eventos_campana SET huella = ? WHERE evento = ? AND sala = ?", a.huella, a.evento, a.sala);
  return sql<{ huella: string | null }>("SELECT huella FROM eventos_campana WHERE evento = ? AND sala = ?", a.evento, a.sala)[0]?.huella === a.huella;
}

/** Entre un correo de aviso de toma y el siguiente de la misma campaña: 10 minutos. */
export const ESPERA_ENTRE_CORREOS_DE_TOMA_MS = 600_000;

/**
 * Si toca mandar el correo de aviso de una toma: como mucho uno cada 10 minutos por campaña. Si toca, deja anotada la hora. No
 * guarda nada de la persona: solo cuándo se mandó el último.
 */
export function reservarCorreoDeToma(sql: Ejecutar, a: { evento: string; ahora: number }): boolean {
  const toma = sql<{ correo_ms: number }>("SELECT correo_ms FROM tomas WHERE evento = ?", a.evento)[0];
  if (toma === undefined) return false;
  if (toma.correo_ms !== 0 && a.ahora - toma.correo_ms < ESPERA_ENTRE_CORREOS_DE_TOMA_MS) return false;
  sql("UPDATE tomas SET correo_ms = ? WHERE evento = ?", a.ahora, a.evento);
  return true;
}
