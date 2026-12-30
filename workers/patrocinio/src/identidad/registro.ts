/**
 * Lo que Tinkazo guarda de quien mostró que es quien dice, y nada más. Cinco tablas aparte de las del servicio:
 *
 *  - `identidad_personas`: que salió bien y el día; el nombre que escribió y coincidió; cómo quiere mostrarlo (null hasta que lo elige); y qué
 *    texto aceptó y cuándo. Borrar el nombre deja solo que salió bien y el día.
 *  - `identidad_cuentas`: la cuenta de Stellar de quien entra con el proveedor de cuentas, dicha por él, mientras tiene un nombre. A quien le dieron el
 *    alta por su cuenta antes de entrar, el libro no la nombra, y sin esto su nombre no saldría en lo que sella. Se va con el nombre.
 *  - `identidad_intentos`: cada revisión abierta. Mientras está abierta lleva el nombre escrito, el enlace y el número de Didit; al terminar
 *    se vacían los tres y queda el resultado para contar los lugares del mes. Una que salió bien guarda el nombre un día más como mucho
 *    (`volver`), hasta que la persona vuelve de Didit con su sesión desde donde la hizo: recién ahí pasa a `identidad_personas`. Hasta
 *    entonces lleva también la huella de las conexiones (las de la persona con su sesión y las que vio Didit), para compararlas. Uno que salió mal
 *    recuerda de quién fue 30 días, para decirle el motivo, y después queda sin persona. Los demás se sueltan de la persona en el momento.
 *    La huella de la entrada con la que se abrió, que cuenta los intentos del mes de la persona también si borra todo, se vacía al cambiar el mes.
 *  - `identidad_borrados`: lo que falta que Didit confirme borrado. Sin la persona.
 *  - `identidad_frenos`: cuántas por día abrió una persona o una conexión, con una huella que no se puede volver atrás. Se vacía cada día.
 *
 * Nunca entran acá una foto, un número de documento, una fecha de nacimiento, una dirección ni datos de la cara. No van al exporte semanal:
 * una copia guardada afuera seguiría teniendo el nombre después de que la persona lo borre.
 *
 * Todo es síncrono: lo que espera (Didit, las huellas) pasa antes.
 */
import { DESFASE_BOLIVIA_MS, DIA_MS, inicioDelMesQueVieneBolivia, mesBolivia } from "../config";
import type { Sql } from "../cupos";
import { TOPES } from "./config-identidad";
import type { Manera } from "./nombre";
import type { Motivo } from "./motivos";

const TABLAS = [
  "CREATE TABLE IF NOT EXISTS identidad_personas (persona TEXT PRIMARY KEY, dia TEXT NOT NULL, nombre TEXT, apellido TEXT, mostrar TEXT, texto TEXT, aceptado INTEGER, creado INTEGER NOT NULL, revision TEXT, antes TEXT)",
  [
    "CREATE TABLE IF NOT EXISTS identidad_intentos (id TEXT PRIMARY KEY, persona TEXT NOT NULL, estado TEXT NOT NULL, motivo TEXT, sesion TEXT UNIQUE, enlace TEXT,",
    "flujo TEXT NOT NULL, nombre TEXT, apellido TEXT, texto TEXT, aceptado INTEGER, creado INTEGER NOT NULL, vence INTEGER NOT NULL, proxima INTEGER NOT NULL,",
    "terminado INTEGER, mes TEXT, ocupa INTEGER NOT NULL DEFAULT 1, huella TEXT, volvio INTEGER NOT NULL DEFAULT 0, revision TEXT,",
    "propias TEXT, redes TEXT)",
  ].join(" "),
  "CREATE TABLE IF NOT EXISTS identidad_cuentas (persona TEXT NOT NULL, cuenta TEXT NOT NULL, PRIMARY KEY (persona, cuenta))",
  // Una abierta y una naciendo por persona, también si dos pedidos llegaran a la vez por un camino que nadie vio.
  "CREATE UNIQUE INDEX IF NOT EXISTS identidad_una_abierta ON identidad_intentos (persona) WHERE estado = 'abierta'",
  "CREATE UNIQUE INDEX IF NOT EXISTS identidad_una_naciendo ON identidad_intentos (persona) WHERE estado = 'creando'",
  "CREATE INDEX IF NOT EXISTS identidad_intentos_mes ON identidad_intentos (mes, ocupa)",
  "CREATE TABLE IF NOT EXISTS identidad_borrados (id TEXT PRIMARY KEY, sesion TEXT, mirar INTEGER NOT NULL DEFAULT 0, intentos INTEGER NOT NULL DEFAULT 0, proximo INTEGER NOT NULL, creado INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS identidad_frenos (clave TEXT NOT NULL, dia TEXT NOT NULL, cuantos INTEGER NOT NULL, PRIMARY KEY (clave, dia))",
];

/** Cuánto recuerda un intento que salió mal de quién fue. */
export const RECORDAR_MOTIVO_MS = 30 * DIA_MS;
/** Cuánto espera el nombre de una revisión que salió bien a que la persona vuelva de Didit. */
export const ESPERAR_LA_VUELTA_MS = DIA_MS;
/** Un alta que no contestó puede terminar de nacer allá un rato después: hasta entonces, que Didit no la encuentre no quiere decir nada. */
export const NACE_TARDE_MS = 10 * 60_000;
/** Lo que puede quedar un nombre en una revisión vencida que nadie pudo cerrar preguntándole a Didit: un día más de lo que se insiste. */
export const OLVIDAR_ABIERTA_MS = 4 * DIA_MS;

export interface Intento {
  id: string;
  persona: string;
  estado: "creando" | "abierta" | "volver" | "bien" | "no" | "cancelada" | "reemplazada" | "fallo";
  motivo: Motivo | null;
  sesion: string | null;
  enlace: string | null;
  flujo: string;
  nombre: string | null;
  apellido: string | null;
  texto: string | null;
  aceptado: number | null;
  creado: number;
  vence: number;
  proxima: number;
  terminado: number | null;
  /** Si la persona ya llegó al sitio con su sesión después de abrirla. */
  volvio: number;
  /** La huella de la entrada con la que se abrió. Las de una persona en el mes se cuentan por las de todas sus entradas. */
  huella: string | null;
  /** Las huellas de las conexiones donde estuvo la persona con su sesión, y las de las que vio Didit (separadas por comas). */
  propias: string | null;
  redes: string | null;
}

/** La huella de una conexión que no se supo cuál es: no coincide con ninguna. */
export const SIN_RED = "0";

const enLista = (x: string | null): string[] => (x ? x.split(",") : []);
/** Las conexiones que se conocen, una vez cada una. */
export const juntar = (redes: readonly string[]): string => [...new Set(redes)].filter((x) => x !== SIN_RED).join(",");

/** Por qué no se puede decir que la hizo la persona de la cuenta. Las dos últimas no son algo que ella pueda arreglar volviendo. */
export type PorQueNo = "otra-conexion" | "otra-clase" | "sin-conexion";

/**
 * Si quien hizo la revisión estuvo donde está la persona de la cuenta: todas las conexiones que vio Didit son de las suyas. Null si es así. Una
 * sola de otro lado, o una que no se sabe, y no se sabe quién mostró el documento.
 */
export function porQueNoCoincide(i: Pick<Intento, "propias" | "redes">): PorQueNo | null {
  const vistas = enLista(i.redes);
  if (vistas.length === 0 || vistas.includes(SIN_RED)) return "sin-conexion";
  const propias = enLista(i.propias);
  const ajenas = vistas.filter((x) => !propias.includes(x));
  if (ajenas.length === 0) return null;
  // La clase va adelante de cada huella. Si no coincide ninguna y de esa clase no se conoce ninguna de la persona, no hay con qué comparar.
  const clases = new Set(propias.map((x) => x[0]));
  return ajenas.length < vistas.length || ajenas.some((x) => clases.has(x[0])) ? "otra-conexion" : "otra-clase";
}

/** El motivo de una que salió bien y se cierra sin confirmar a nadie. A quien sí entró no se le dice que faltó entrar. */
const sinTerminar = (i: Intento): Motivo => (!i.volvio ? "no-volviste" : porQueNoCoincide(i) === "otra-conexion" ? "otra-conexion" : "sin-comparar");

export interface Confirmada {
  persona: string;
  dia: string;
  nombre: string | null;
  apellido: string | null;
  mostrar: Manera | null;
  creado: number;
}

export interface Borrado {
  id: string;
  sesion: string | null;
  mirar: number;
  intentos: number;
  proximo: number;
}

/** `revision` es la huella del número de Didit (`huellaDeRevision`): con ella se reconoce a quien vuelve. */
export type Cierre = { estado: "bien"; revision: string; redes: readonly string[] } | { estado: "no"; motivo: Motivo; ocupa: boolean } | { estado: "cancelada" | "reemplazada" | "fallo"; ocupa: boolean; mirar?: boolean };

/** El número de una revisión sale al azar y no se adivina: con su huella alcanza para reconocerlo, sin guardarlo. */
export async function huellaDeRevision(sesion: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sesion.toLowerCase()));
  return Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
}

export const diaDeBolivia = (ms: number): string => new Date(ms - DESFASE_BOLIVIA_MS).toISOString().slice(0, 10);
/** El primer instante del día de Bolivia que sigue a `dia` (`AAAA-MM-DD`). */
const finDelDia = (dia: string): number => Date.parse(`${dia}T00:00:00Z`) + DESFASE_BOLIVIA_MS + DIA_MS;
export const inicioDelDia = (dia: string): number => finDelDia(dia) - DIA_MS;
const SIN_CERRAR = "estado IN ('creando', 'abierta', 'volver')";
/** Los motivos de una que salió bien y no confirmó a nadie (`sinTerminar`). */
const SIN_TERMINAR = "('no-volviste', 'otra-conexion', 'sin-comparar')";
/** Los motivos que cuentan los frenos: son los únicos que quedan junto a la huella cuando la persona borra todo. */
const LOS_CUENTAN = "('abandono', 'no-volviste', 'otra-conexion', 'sin-comparar')";

const huecos = (xs: readonly unknown[]): string => xs.map(() => "?").join(", ");

export class Registro {
  private listas = false;

  constructor(private readonly sql: Sql) {}

  /** Crea las tablas la primera vez que hacen falta: con todo apagado desde siempre, no existen. */
  preparar(): void {
    if (this.listas) return;
    for (const t of TABLAS) this.sql.exec(t);
    this.listas = true;
  }

  /** Si las tablas ya están (alguna vez se prendió), sin crearlas. */
  hayTablas(): boolean {
    if (this.listas) return true;
    try {
      this.sql.exec("SELECT 1 AS n FROM identidad_borrados LIMIT 1").toArray();
      this.sql.exec("SELECT 1 AS n FROM identidad_intentos LIMIT 1").toArray();
      return true;
    } catch {
      return false;
    }
  }

  transaccion<T>(fn: () => T): T {
    return this.sql.transaccion(fn);
  }

  private filas<T>(consulta: string, ...enlaces: unknown[]): T[] {
    return this.sql.exec(consulta, ...enlaces).toArray() as unknown as T[];
  }

  private numero(consulta: string, ...enlaces: unknown[]): number | null {
    const n = this.filas<{ n: number | null }>(consulta, ...enlaces)[0]?.n;
    return n === null || n === undefined ? null : Number(n);
  }

  // ---------- la persona ----------

  /** Lo confirmado de la persona: con nombre antes que sin nombre, y lo último antes que lo de antes. */
  confirmada(entradas: readonly string[]): Confirmada | null {
    if (entradas.length === 0) return null;
    return this.filas<Confirmada>(`SELECT persona, dia, nombre, apellido, mostrar, creado FROM identidad_personas WHERE persona IN (${huecos(entradas)}) ORDER BY nombre IS NULL, creado DESC LIMIT 1`, ...entradas)[0] ?? null;
  }

  mostrar(entradas: readonly string[], manera: Manera): void {
    this.sql.exec(`UPDATE identidad_personas SET mostrar = ? WHERE nombre IS NOT NULL AND persona IN (${huecos(entradas)})`, manera, ...entradas);
  }

  /** De qué cuenta es, según el proveedor con su sesión comprobada. */
  atar(persona: string, cuenta: string): void {
    this.sql.exec("INSERT OR IGNORE INTO identidad_cuentas (persona, cuenta) VALUES (?, ?)", persona, cuenta);
  }

  /** Saca el nombre y lo que lo acompaña. Con `todo`, no queda ni que salió bien. */
  olvidar(entradas: readonly string[], todo: boolean): void {
    const de = `persona IN (${huecos(entradas)})`;
    this.sql.exec(`DELETE FROM identidad_cuentas WHERE ${de}`, ...entradas);
    if (!todo) {
      this.sql.exec(`UPDATE identidad_personas SET nombre = NULL, apellido = NULL, mostrar = NULL, texto = NULL, aceptado = NULL, revision = NULL, antes = NULL WHERE ${de}`, ...entradas);
      return;
    }
    this.sql.exec(`DELETE FROM identidad_personas WHERE ${de}`, ...entradas);
    // El motivo se va con la persona: la huella que queda hasta fin de mes cuenta intentos, y no dice por qué no salieron.
    this.sql.exec(`UPDATE identidad_intentos SET persona = '', motivo = CASE WHEN motivo IN ${LOS_CUENTAN} THEN motivo END WHERE NOT ${SIN_CERRAR} AND ${de}`, ...entradas);
  }

  // ---------- los intentos ----------

  /** El último intento de la persona en ese estado: naciendo, abierto, o que salió bien y espera que ella vuelva. */
  enCurso(entradas: readonly string[], estado: "creando" | "abierta" | "volver"): Intento | null {
    if (entradas.length === 0) return null;
    return this.filas<Intento>(`SELECT * FROM identidad_intentos WHERE estado = ? AND persona IN (${huecos(entradas)}) ORDER BY creado DESC LIMIT 1`, estado, ...entradas)[0] ?? null;
  }

  sinCerrar(entradas: readonly string[]): Intento[] {
    return this.filas<Intento>(`SELECT * FROM identidad_intentos WHERE ${SIN_CERRAR} AND persona IN (${huecos(entradas)})`, ...entradas);
  }

  intento(id: string): Intento | null {
    return this.filas<Intento>("SELECT * FROM identidad_intentos WHERE id = ?", id)[0] ?? null;
  }

  deLaRevision(sesion: string): Intento | null {
    return this.filas<Intento>("SELECT * FROM identidad_intentos WHERE sesion = ? AND estado = 'abierta'", sesion)[0] ?? null;
  }

  /** El último intento que salió mal y todavía recuerda de quién fue. */
  ultimoQueNo(entradas: readonly string[]): Intento | null {
    return this.filas<Intento>(`SELECT * FROM identidad_intentos WHERE estado = 'no' AND persona IN (${huecos(entradas)}) ORDER BY terminado DESC LIMIT 1`, ...entradas)[0] ?? null;
  }

  /** La que salió bien, por la huella de su número: el intento que espera la vuelta, o la persona ya confirmada con ella. */
  porVolver(revision: string): Intento | null {
    return this.filas<Intento>("SELECT * FROM identidad_intentos WHERE estado = 'volver' AND revision = ?", revision)[0] ?? null;
  }

  confirmadaCon(revision: string): string | null {
    return this.filas<{ persona: string }>("SELECT persona FROM identidad_personas WHERE revision = ?", revision)[0]?.persona ?? null;
  }

  /** Aparta un lugar antes de pedirle nada a Didit. */
  apartar(p: { id: string; persona: string; huella: string; propias: string; flujo: string; nombre: string; apellido: string; texto: string; ahora: number; vence: number; proxima: number }): void {
    this.sql.exec(
      "INSERT INTO identidad_intentos (id, persona, huella, propias, estado, flujo, nombre, apellido, texto, aceptado, creado, vence, proxima) VALUES (?, ?, ?, ?, 'creando', ?, ?, ?, ?, ?, ?, ?, ?)",
      p.id, p.persona, p.huella, p.propias, p.flujo, p.nombre, p.apellido, p.texto, p.ahora, p.ahora, p.vence, p.proxima,
    );
  }

  /**
   * La revisión nació, y recién ahora se cierra la que reemplaza. Falso si mientras tanto el intento se cerró. La reemplazada se mira de nuevo
   * antes de borrarla: su lugar vuelve solo si nadie había hecho ningún paso.
   */
  nacio(id: string, p: { sesion: string; enlace: string; vence: number; proxima: number }, anterior: string | null, ahora: number): boolean {
    return this.sql.transaccion(() => {
      if (this.intento(id)?.estado !== "creando") return false;
      if (anterior !== null) this.cerrar(anterior, { estado: "reemplazada", ocupa: true, mirar: true }, ahora);
      this.sql.exec("UPDATE identidad_intentos SET estado = 'abierta', sesion = ?, enlace = ?, vence = ?, proxima = ? WHERE id = ?", p.sesion.toLowerCase(), p.enlace, p.vence, p.proxima, id);
      return true;
    });
  }

  /**
   * La persona llegó al sitio con su sesión, y desde qué conexiones. Se suman a las que ya tenía, porque puede ir y venir entre dos aparatos.
   * Si todavía no se sabe cómo salió, cuando se sepa no hace falta que vuelva de nuevo. Verdadero si dice algo nuevo.
   */
  anotarLlegada(id: string, redes: readonly string[]): boolean {
    const i = this.intento(id);
    if (i?.estado !== "abierta" && i?.estado !== "volver") return false;
    const propias = juntar([...enLista(i.propias), ...redes]).split(",").slice(0, TOPES.conexiones).join(",");
    if (i.volvio && propias === (i.propias ?? "")) return false;
    this.sql.exec("UPDATE identidad_intentos SET volvio = 1, propias = ? WHERE id = ?", propias, id);
    return true;
  }

  proximaLectura(id: string, proxima: number): void {
    this.sql.exec("UPDATE identidad_intentos SET proxima = ? WHERE id = ? AND estado IN ('creando', 'abierta')", proxima, id);
  }

  /**
   * Cierra un intento abierto y deja anotado qué tiene que borrar Didit, en el mismo tramo. Falso si ya estaba cerrado: así un aviso
   * repetido, una segunda pestaña o la alarma no hacen nada dos veces. Uno que salió bien confirma a la persona solo si ella ya volvió al
   * sitio con su sesión y las conexiones coinciden. Si no, queda en `volver`: el enlace lo pudo abrir otra persona, y ese nombre no es de
   * quien lo mandó.
   */
  cerrar(id: string, c: Cierre, ahora: number): boolean {
    return this.sql.transaccion(() => {
      const i = this.intento(id);
      if (!i || (i.estado !== "creando" && i.estado !== "abierta" && i.estado !== "volver")) return false;
      if (c.estado === "bien") {
        if (i.estado !== "abierta") return false;
        this.sql.exec(
          "UPDATE identidad_intentos SET estado = 'volver', sesion = NULL, enlace = NULL, revision = ?, redes = ?, terminado = ?, mes = ?, proxima = ?, ocupa = 1 WHERE id = ?",
          c.revision, c.redes.join(","), ahora, mesBolivia(ahora), ahora + ESPERAR_LA_VUELTA_MS, id,
        );
        if (i.volvio) this.confirmar(id, ahora);
      } else {
        // Lo que ya había terminado conserva su mes: el lugar es de cuando se gastó. Y si había salido bien, no fue que la persona lo dejó.
        const motivo = c.estado === "no" ? c.motivo : c.estado === "reemplazada" && i.estado === "volver" ? sinTerminar(i) : null;
        this.sql.exec(
          "UPDATE identidad_intentos SET estado = ?, motivo = ?, persona = ?, sesion = NULL, enlace = NULL, nombre = NULL, apellido = NULL, texto = NULL, aceptado = NULL, revision = NULL, propias = NULL, redes = NULL, terminado = COALESCE(terminado, ?), mes = COALESCE(mes, ?), ocupa = ? WHERE id = ?",
          c.estado, motivo, c.estado === "no" ? i.persona : "", ahora, mesBolivia(ahora), c.ocupa ? 1 : 0, id,
        );
      }
      if (i.estado === "volver") return true;
      const mirar = c.estado !== "bien" && c.estado !== "no" && c.mirar && i.sesion ? 1 : 0;
      // Sin su número, la revisión puede estar naciendo todavía: se borra después.
      this.sql.exec("INSERT OR IGNORE INTO identidad_borrados (id, sesion, mirar, proximo, creado) VALUES (?, ?, ?, ?, ?)", id, i.sesion, mirar, i.sesion ? ahora : ahora + NACE_TARDE_MS, ahora);
      return true;
    });
  }

  /**
   * La persona llegó con su sesión: su nombre queda confirmado si las conexiones coinciden. Si no, sigue esperando. Falso si no se confirmó.
   * Si ya había salido bien antes y borró su nombre, ese día se guarda (`antes`): es suyo aunque esta se anule.
   */
  confirmar(id: string, ahora: number): boolean {
    return this.sql.transaccion(() => {
      const i = this.intento(id);
      if (i?.estado !== "volver" || porQueNoCoincide(i) !== null) return false;
      this.sql.exec(
        "INSERT INTO identidad_personas (persona, dia, nombre, apellido, mostrar, texto, aceptado, creado, revision) SELECT persona, ?, nombre, apellido, NULL, texto, aceptado, ?, revision FROM identidad_intentos WHERE id = ? ON CONFLICT(persona) DO UPDATE SET dia = excluded.dia, nombre = excluded.nombre, apellido = excluded.apellido, mostrar = NULL, texto = excluded.texto, aceptado = excluded.aceptado, creado = excluded.creado, revision = excluded.revision, antes = identidad_personas.dia",
        diaDeBolivia(Number(i.terminado)), ahora, id,
      );
      this.sql.exec("UPDATE identidad_intentos SET estado = 'bien', persona = '', nombre = NULL, apellido = NULL, texto = NULL, aceptado = NULL, revision = NULL, propias = NULL, redes = NULL WHERE id = ?", id);
      return true;
    });
  }

  /** Quien hizo la revisión dice que no era para esa cuenta: la persona confirmada con ella deja de estarlo. Lo que ya tenía de antes, queda. */
  anular(revision: string): boolean {
    return this.sql.transaccion(() => {
      if (this.confirmadaCon(revision) === null) return false;
      this.sql.exec("UPDATE identidad_personas SET dia = antes, antes = NULL, nombre = NULL, apellido = NULL, mostrar = NULL, texto = NULL, aceptado = NULL, revision = NULL WHERE revision = ? AND antes IS NOT NULL", revision);
      this.sql.exec("DELETE FROM identidad_personas WHERE revision = ?", revision);
      return true;
    });
  }

  /** El lugar vuelve: la revisión cerrada nunca había empezado. */
  liberar(id: string): void {
    this.sql.exec("UPDATE identidad_intentos SET ocupa = 0 WHERE id = ? AND estado IN ('cancelada', 'reemplazada')", id);
  }

  /** Los lugares tomados este mes: las terminadas en él y todas las abiertas, que todavía pueden terminar. */
  ocupados(ahora: number): number {
    return this.numero("SELECT COUNT(*) AS n FROM identidad_intentos WHERE ocupa = 1 AND (estado IN ('creando', 'abierta') OR mes = ?)", mesBolivia(ahora)) ?? 0;
  }

  /**
   * Los lugares del mes que gastó una persona, cuántas veces quedó confirmada y cuántas salieron bien sin confirmarla (también la que todavía
   * espera, que si empieza otra se cierra así). Por las huellas de sus entradas: ni borrar todo ni unir dos entradas los devuelve.
   */
  delMes(huellas: readonly string[], ahora: number): { ocupan: number; bien: number; sinVolver: number } {
    const f = this.filas<{ o: number | null; b: number | null; s: number | null }>(`SELECT SUM(ocupa) AS o, SUM(estado = 'volver' OR COALESCE(motivo, '') IN ${SIN_TERMINAR}) AS s, SUM(estado = 'bien') AS b FROM identidad_intentos WHERE huella IN (${huecos(huellas)}) AND (estado IN ('creando', 'abierta') OR mes = ?)`, ...huellas, mesBolivia(ahora))[0];
    return { ocupan: Number(f?.o ?? 0), bien: Number(f?.b ?? 0), sinVolver: Number(f?.s ?? 0) };
  }

  /** Las que una persona dejó vencer en ese día sin hacer nada. */
  sinEmpezarHoy(huellas: readonly string[], dia: string): number {
    return this.numero(`SELECT COUNT(*) AS n FROM identidad_intentos WHERE huella IN (${huecos(huellas)}) AND motivo = 'abandono' AND ocupa = 0 AND terminado >= ?`, ...huellas, inicioDelDia(dia)) ?? 0;
  }

  /** Las que a una persona le salieron bien este mes y no se confirmaron aunque entró: la conexión no coincidió o no se pudo comparar. */
  noCoincidieron(huellas: readonly string[]): number {
    return this.numero(`SELECT COUNT(*) AS n FROM identidad_intentos WHERE huella IN (${huecos(huellas)}) AND motivo IN ('otra-conexion', 'sin-comparar')`, ...huellas) ?? 0;
  }

  /** Las que otras personas tienen en curso desde alguna de esas conexiones, y cuándo vence la primera. */
  enCursoDesde(redes: readonly string[], sin: readonly string[]): { cuantas: number; vence: number | null } {
    const alguna = redes.map(() => "instr(',' || propias || ',', ?) > 0").join(" OR ") || "0";
    const f = this.filas<{ n: number; v: number | null }>(`SELECT COUNT(*) AS n, MIN(vence) AS v FROM identidad_intentos WHERE estado IN ('creando', 'abierta') AND (${alguna}) AND persona NOT IN (${huecos(sin)})`, ...redes.map((x) => `,${x},`), ...sin)[0];
    return { cuantas: Number(f?.n ?? 0), vence: f?.v ?? null };
  }

  /** Las que abrieron entre todos. No cuenta una que se cerró sin haber empezado: abrir y borrar, o abrir y dejarla vencer, no les saca el turno a los demás. */
  abiertasDesde(desde: number): { cuantas: number; primera: number | null } {
    const f = this.filas<{ n: number; p: number | null }>("SELECT COUNT(*) AS n, MIN(creado) AS p FROM identidad_intentos WHERE creado > ? AND estado <> 'fallo' AND NOT (estado IN ('cancelada', 'reemplazada', 'no') AND ocupa = 0)", desde)[0];
    return { cuantas: Number(f?.n ?? 0), primera: f?.p ?? null };
  }

  // ---------- los frenos del día ----------

  /** Entre todas esas claves. */
  cuantosHoy(claves: readonly string[], dia: string): number {
    return this.numero(`SELECT SUM(cuantos) AS n FROM identidad_frenos WHERE clave IN (${huecos(claves)}) AND dia = ?`, ...claves, dia) ?? 0;
  }

  contarHoy(claves: readonly string[], dia: string): void {
    for (const c of claves) this.sql.exec("INSERT INTO identidad_frenos (clave, dia, cuantos) VALUES (?, ?, 1) ON CONFLICT(clave, dia) DO UPDATE SET cuantos = cuantos + 1", c, dia);
  }

  /** Lo que no llegó a abrirse no le gasta un intento a nadie. */
  descontarHoy(claves: readonly string[], dia: string): void {
    for (const c of claves) this.sql.exec("UPDATE identidad_frenos SET cuantos = cuantos - 1 WHERE clave = ? AND dia = ? AND cuantos > 0", c, dia);
  }

  // ---------- los borrados en Didit ----------

  borrado(id: string): Borrado | null {
    return this.filas<Borrado>("SELECT id, sesion, mirar, intentos, proximo FROM identidad_borrados WHERE id = ?", id)[0] ?? null;
  }

  /** Una revisión que nació cuando su intento ya estaba cerrado: también hay que borrarla. */
  sumarBorrado(id: string, sesion: string | null, ahora: number): void {
    this.sql.exec("INSERT INTO identidad_borrados (id, sesion, proximo, creado) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sesion = COALESCE(excluded.sesion, sesion), proximo = excluded.proximo", id, sesion, ahora, ahora);
  }

  yaMirado(id: string): void {
    this.sql.exec("UPDATE identidad_borrados SET mirar = 0 WHERE id = ?", id);
  }

  revisionBorrada(id: string, sesion: string): void {
    this.sql.exec("UPDATE identidad_borrados SET sesion = NULL WHERE id = ? AND sesion = ?", id, sesion);
  }

  borradoListo(id: string): void {
    this.sql.exec("DELETE FROM identidad_borrados WHERE id = ? AND sesion IS NULL", id);
  }

  posponerBorrado(id: string, proximo: number): void {
    this.sql.exec("UPDATE identidad_borrados SET intentos = intentos + 1, proximo = ? WHERE id = ?", proximo, id);
  }

  // ---------- la alarma y las cuentas ----------

  porLeer(ahora: number, cuantas: number): Intento[] {
    return this.filas<Intento>("SELECT * FROM identidad_intentos WHERE estado IN ('creando', 'abierta') AND proxima <= ? ORDER BY proxima LIMIT ?", ahora, cuantas);
  }

  porBorrar(ahora: number, cuantos: number): Borrado[] {
    return this.filas<Borrado>("SELECT id, sesion, mirar, intentos, proximo FROM identidad_borrados WHERE proximo <= ? ORDER BY proximo LIMIT ?", ahora, cuantos);
  }

  /**
   * Lo que se olvida solo, sin preguntarle nada a Didit: de quién fue un intento que salió mal hace más de 30 días, las huellas de los días y
   * los meses que pasaron, el nombre de quien nunca volvió, y el de una revisión vencida que no se pudo cerrar en días (sin la clave no hay con
   * qué preguntar, y con las rutas apagadas la persona tampoco puede borrarlo).
   */
  olvidarLoViejo(ahora: number): void {
    this.sql.exec("UPDATE identidad_intentos SET persona = '' WHERE estado = 'no' AND persona <> '' AND terminado <= ?", ahora - RECORDAR_MOTIVO_MS);
    this.sql.exec("UPDATE identidad_intentos SET huella = NULL WHERE huella IS NOT NULL AND mes < ?", mesBolivia(ahora));
    this.sql.exec("DELETE FROM identidad_frenos WHERE dia < ?", diaDeBolivia(ahora));
    for (const i of this.filas<Intento>("SELECT * FROM identidad_intentos WHERE estado = 'volver' AND proxima <= ?", ahora)) this.cerrar(i.id, { estado: "no", motivo: sinTerminar(i), ocupa: true }, ahora);
    for (const i of this.filas<{ id: string }>("SELECT id FROM identidad_intentos WHERE estado IN ('creando', 'abierta') AND vence <= ?", ahora - OLVIDAR_ABIERTA_MS)) this.cerrar(i.id, { estado: "no", motivo: "abandono", ocupa: true }, ahora);
  }

  /** Cuándo hay algo que hacer (ms), o null. Sin `conDidit` (no hay clave con que preguntarle), solo lo que se olvida solo. */
  proximaHora(conDidit = true): number | null {
    const dia = this.filas<{ d: string | null }>("SELECT MIN(dia) AS d FROM identidad_frenos")[0]?.d;
    const mes = this.filas<{ m: string | null }>("SELECT MIN(mes) AS m FROM identidad_intentos WHERE huella IS NOT NULL")[0]?.m;
    const horas = [
      conDidit ? this.numero("SELECT MIN(proxima) AS n FROM identidad_intentos WHERE estado IN ('creando', 'abierta')") : null,
      conDidit ? this.numero("SELECT MIN(proximo) AS n FROM identidad_borrados") : null,
      this.numero("SELECT MIN(proxima) AS n FROM identidad_intentos WHERE estado = 'volver'"),
      this.numero("SELECT MIN(vence) + ? AS n FROM identidad_intentos WHERE estado IN ('creando', 'abierta')", OLVIDAR_ABIERTA_MS),
      this.numero("SELECT MIN(terminado) + ? AS n FROM identidad_intentos WHERE estado = 'no' AND persona <> ''", RECORDAR_MOTIVO_MS),
      dia ? finDelDia(dia) : null,
      mes ? inicioDelMesQueVieneBolivia(Date.parse(`${mes}-15T12:00:00Z`)) : null,
    ].filter((n): n is number => n !== null);
    return horas.length ? Math.min(...horas) : null;
  }

  /** Solo cantidades, para quien opera. */
  cantidades(ahora: number): { abiertas: number; porVolver: number; bien: number; no: Record<string, number>; borradosPendientes: number; borradoMasViejo: number | null } {
    const mes = mesBolivia(ahora);
    const no: Record<string, number> = {};
    for (const f of this.filas<{ motivo: string; n: number }>("SELECT COALESCE(motivo, 'borrado') AS motivo, COUNT(*) AS n FROM identidad_intentos WHERE estado = 'no' AND mes = ? GROUP BY 1 ORDER BY 1", mes)) no[f.motivo] = Number(f.n);
    return {
      abiertas: this.numero("SELECT COUNT(*) AS n FROM identidad_intentos WHERE estado IN ('creando', 'abierta')") ?? 0,
      porVolver: this.numero("SELECT COUNT(*) AS n FROM identidad_intentos WHERE estado = 'volver'") ?? 0,
      bien: this.numero("SELECT COUNT(*) AS n FROM identidad_intentos WHERE estado = 'bien' AND mes = ?", mes) ?? 0,
      no,
      borradosPendientes: this.numero("SELECT COUNT(*) AS n FROM identidad_borrados") ?? 0,
      borradoMasViejo: this.numero("SELECT MIN(creado) AS n FROM identidad_borrados"),
    };
  }
}
