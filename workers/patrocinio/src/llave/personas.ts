/**
 * Las personas de la llave de quien organiza y lo que el portero guarda de ellas, con su SQL (las tablas son las de
 * `tablas-llave.ts`).
 *
 * Una persona es `v1:` y el HMAC-SHA256 con `PERSONA_SECRETO_V1` de `google:` seguido del identificador de su cuenta de Google
 * (`personaDe`). Su correo se guarda solo como huella, `c1:` y el HMAC con OTRO secreto, `CORREO_SECRETO_V1`, del correo
 * normalizado (`huellaDeCorreo`). Nunca se guarda el identificador de Google, el correo, el nombre ni el token. Los dos
 * secretos no se rotan: cambiarlos cambia todas las personas y todas las huellas.
 *
 * Lo demás:
 *  - Los desafíos usados (`gastarDesafio`): el desafío se emite sin escribir nada (`desafio.ts`) y se guarda recién al gastarlo,
 *    en el mismo tramo sin esperas en que se acepta el token que lo trae. Así sirve una sola vez. Uno de perdida que marcó una
 *    cuenta deja además su marca (`anotarPerdidaHecha`), para contestar igual al mismo pedido repetido (`perdidaRepetida`).
 *  - El regalo de la persona (`darRegalo`): sus sorteos oficiales con `ref` `llave-gratis:{persona}` y `pagador` igual a
 *    `portero`, uno por persona y uno por correo entre los dos caminos (`regalos_unicos`), con frenos por día y por hora. Con el
 *    gratis por mes, quien empezó con la llave los renueva con la llave cada mes (`mes:<AAAA-MM>:{persona}`), nunca por los dos.
 *  - Las cuentas de la persona (`cuentas_llave`): leerlas para el estado y marcar una como perdida, ella o quien opera con el correo
 *    desde el que escribió.
 *  - Los topes de crear de una persona (`topesDeCrear`), que mira el estado y que la creación usa para frenar.
 *
 * Todo lo que escribe es síncrono y sin esperas: los HMAC se calculan antes y entran ya hechos.
 */
import { Altas, refDeBienvenida, refDelMes } from "../altas";
import { DIA_MS, inicioDelMesQueVieneBolivia, instanteDelGratisMes, mesBolivia } from "../config";
import type { Cupos, Sql } from "../cupos";
import { CAMINO_DEL_CORREO, CAMINO_DE_LA_LLAVE, esDeLaLlave, ponerAlDia, repetidasDelCorreo } from "./conciliacion";
import { anotarRegaloDelCorreo, buzonDeLaCuenta, frenoDelCorreo, parteDelMesDelCorreo, renovaronConCorreo } from "./cuentas-de-correo";
import type { PropositoDelDesafio } from "./desafio";
import { diaUtc } from "./freno-de-grupo";
import {
  ESTADOS_LLAVE,
  ETIQUETAS,
  type EstadoLlave,
  type EstadoRegalo,
  type Etiqueta,
  type LlaveDeEstado,
  type Nacimiento,
  esCuentaC,
} from "../../../../src/llave/contrato-portero";

/** Las personas de la llave empiezan así (la versión del HMAC). Un usuario del proveedor nunca empieza así. */
export const PREFIJO_PERSONA = "v1:";
export const ES_PERSONA = /^v1:[0-9a-f]{64}$/;
/** Las huellas de correo empiezan así. */
export const PREFIJO_HUELLA = "c1:";
const ES_HUELLA = /^c1:[0-9a-f]{64}$/;
/** El `ref` del regalo de una persona de la llave: otro prefijo que el de la bienvenida del proveedor (`gratis:`), así ninguna consulta de hoy lo ve. */
export const REF_REGALO_LLAVE = "llave-gratis:";
const HORA_MS = 3_600_000;
/** Cuántas referencias se buscan por consulta, por debajo del tope de 100 valores del SQLite de los objetos durables. */
const REFS_POR_CONSULTA = 90;
/** El rango de `ref` de las renovaciones de un mes que son de personas de la llave (`mes:<AAAA-MM>:v1:…`), para leer solo esas. */
const rangoDelMes = (mes: string): [string, string] => [refDelMes(PREFIJO_PERSONA, mes), refDelMes("v1;", mes)];
/** El propósito de la fila de marca de una perdida hecha, en `desafios` (`Personas.anotarPerdidaHecha`). */
export const PERDIDA_HECHA = "perdida-hecha";
/** La clave de esa marca: el desafío y la cuenta que marcó. */
const marcaDePerdida = (desafio: string, cuenta: string): string => `${desafio}|${cuenta}`;

/** Una cuenta de la llave: una cuenta de contrato (C…). La usan solo las rutas de la llave: las de hoy siguen pidiendo una G. */
export const esLlave = (c: unknown): c is string => esCuentaC(c);

const texto = new TextEncoder();

export async function hmacHex(secreto: string, mensaje: string): Promise<string> {
  const llave = await crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", llave, texto.encode(mensaje)));
  return Array.from(firma, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * La persona de un usuario de Google verificado (`google:` y su identificador, como lo da `identidad-google.ts`): `v1:` y el
 * HMAC-SHA256 con `PERSONA_SECRETO_V1` de ese texto, en hex.
 */
export async function personaDe(usuarioDeGoogle: string, secreto: string): Promise<string> {
  if (!/^google:[0-9A-Za-z_.-]{1,255}$/.test(usuarioDeGoogle)) throw new Error("persona-forma");
  return `${PREFIJO_PERSONA}${await hmacHex(secreto, usuarioDeGoogle)}`;
}

/** Los dominios del correo de Google donde los puntos no cuentan y lo que va después de un `+` es una etiqueta. */
const DOMINIOS_DE_GMAIL: ReadonlySet<string> = new Set(["gmail.com", "googlemail.com"]);

/**
 * El correo como se compara entre los dos caminos: sin espacios alrededor y en minúsculas y, en gmail.com y googlemail.com,
 * sin los puntos ni la etiqueta con signo más de la parte de antes de la arroba, y con googlemail.com como gmail.com, que es el
 * mismo buzón (`Ana.Perez+sorteos` en GoogleMail es `anaperez` en Gmail). null si no tiene forma de correo. Cambiarlo cambia
 * las huellas: se hace antes de cualquier relleno en la red principal.
 */
export function normalizarCorreo(correo: string): string | null {
  const c = correo.trim().toLowerCase();
  const arroba = c.lastIndexOf("@");
  if (arroba <= 0 || arroba === c.length - 1) return null;
  let dominio = c.slice(arroba + 1);
  let local = c.slice(0, arroba);
  if (DOMINIOS_DE_GMAIL.has(dominio)) {
    local = (local.split("+")[0] ?? "").replace(/\./g, "");
    dominio = "gmail.com";
  }
  return local ? `${local}@${dominio}` : null;
}

/** La huella de un correo: `c1:` y el HMAC-SHA256 con `CORREO_SECRETO_V1` del correo normalizado. null si no tiene forma de correo. */
export async function huellaDeCorreo(correo: string, secreto: string): Promise<string | null> {
  const n = normalizarCorreo(correo);
  return n === null ? null : `${PREFIJO_HUELLA}${await hmacHex(secreto, n)}`;
}

/** Una fila de `personas`. */
export interface FilaPersona {
  persona: string;
  huella_correo: string | null;
  creada: number;
  ultimo: number;
  sesion_desde: number;
  bloqueada: number;
}

/** Cómo terminó pedir el regalo de la persona. `renovado`: son los de un mes siguiente al primero (el gratis por mes). */
export type RegaloDeLlave = { dado: true; sorteos: number; vence: number; renovado?: true } | { dado: false; motivo: "ya" | "otro-camino" | "cerrado" } | { freno: FrenoDelRegalo };

/**
 * Qué freno del regalo está lleno: el de todas las personas en el día o en la hora, el de su conexión en el día o, en una
 * renovación, el tope del gratis por mes entre los dos caminos.
 */
export type FrenoDelRegalo = "dia" | "hora" | "conexion" | "mes";

/**
 * La conexión de quien pide el regalo: su grupo de dirección (el HMAC de `grupoDeFreno`, nunca la dirección) y cuántos regalos se
 * le dan por día UTC.
 */
export interface ConexionDelRegalo {
  grupo: string;
  max: number;
}

/** Las reglas que valen ahora para dar el regalo (`reglasDelRegalo`, de `regalo-del-mes.ts`). */
export interface ReglasDelRegalo {
  frenos: { dia: number; hora: number };
  cerrado: boolean;
  conexion?: ConexionDelRegalo;
  /** El tope del gratis por mes, entre los dos caminos. Sin él (o null, con `GRATIS_MES` apagado), el regalo es uno solo. */
  topeDelMes?: number | null;
}

/** Quién pide el regalo: la persona, con la huella de su correo de ahora. */
export interface PedidoDeRegalo extends ReglasDelRegalo {
  persona: string;
  huella: string | null;
}

/** Lo que mira `topesDeCrear` de cada cuenta de la persona. */
export interface FilaParaTopes {
  estado: string;
  /** 1 si la creación llegó a un ledger y cobró. */
  gastada: number;
  creada: number;
  /** Cuándo cambió por última vez: en una perdida, cuándo se marcó. */
  actualizada: number;
}

/** Hasta cuántas cuentas entre `creando` y `activa` tiene una persona. Una `alterada` no cuenta. */
export const MAX_ACTIVAS = 4;
/** Creaciones cobradas (o en curso) por persona: 2 cada 24 horas (el celular y la compu el mismo día, 18-dic) y 3 cada 30 días. */
export const CREAR_POR_DIA = 2;
export const CREAR_POR_30_DIAS = 3;
/** Una creación dentro de las 72 horas de marcar una perdida no cuenta en el tope de 30 días, hasta 2 por ventana. */
export const EXENCION_PERDIDA_MS = 72 * HORA_MS;
export const EXENCIONES_POR_30_DIAS = 2;

export interface TopesDeCrear {
  activas: number;
  maxActivas: number;
  puedeCrear: boolean;
  /** Cuándo se podrá crear si hoy no se puede por tiempo; null si se puede ya o si hace falta marcar una cuenta perdida. */
  proximaEn: number | null;
  /** El tope que frena, o null. */
  que: "activas" | "dia" | "30d" | null;
}

/**
 * Los topes de crear de una persona, con sus cuentas (decisión 7 del diseño). Cuentan las creaciones que cobraron y las que
 * están en curso (una `creando` puede cobrar). Dos por cada 24 horas; tres cada 30 días, sin contar a lo sumo dos que se
 * hicieron dentro de las 72 horas de marcar una perdida (cada perdida que cobró libera una: una con `gastada` en 0 no); y hasta
 * 4 entre `creando` y `activa`. Puro.
 */
export function topesDeCrear(filas: readonly FilaParaTopes[], ahora: number): TopesDeCrear {
  const activas = filas.filter((f) => f.estado === "creando" || f.estado === "activa").length;
  const cuentan = filas
    .filter((f) => Number(f.gastada) === 1 || f.estado === "creando")
    .map((f) => Number(f.creada))
    .sort((a, b) => a - b);
  // Solo libera una perdida que cobró: una que nunca cobró (gastada en 0) no costó nada que haya que reponer.
  const perdidas = filas
    .filter((f) => f.estado === "perdida" && Number(f.gastada) === 1)
    .map((f) => Number(f.actualizada))
    .sort((a, b) => a - b);
  // Una ventana con `max` lugares: si está llena, se libera cuando sale la que deja un lugar.
  const liberaEn = (dentro: number[], max: number, ventana: number): number | null => (dentro.length >= max ? (dentro[dentro.length - max] as number) + ventana : null);
  const delDia = cuentan.filter((t) => t > ahora - DIA_MS);
  const finDia = liberaEn(delDia, CREAR_POR_DIA, DIA_MS);
  const usadas = new Set<number>();
  const contadas: number[] = [];
  for (const t of cuentan.filter((x) => x > ahora - 30 * DIA_MS)) {
    const i = usadas.size < EXENCIONES_POR_30_DIAS ? perdidas.findIndex((p, j) => !usadas.has(j) && p <= t && t < p + EXENCION_PERDIDA_MS) : -1;
    if (i >= 0) usadas.add(i);
    else contadas.push(t);
  }
  const fin30 = liberaEn(contadas, CREAR_POR_30_DIAS, 30 * DIA_MS);
  const que = activas >= MAX_ACTIVAS ? "activas" : finDia !== null ? "dia" : fin30 !== null ? "30d" : null;
  const proximaEn = que === null || que === "activas" ? null : Math.max(finDia ?? 0, fin30 ?? 0);
  return { activas, maxActivas: MAX_ACTIVAS, puedeCrear: que === null, proximaEn, que };
}

export class Personas {
  /** El libro de las altas del proveedor: el tope del mes entre los dos caminos y lo que recibió por el suyo. Solo se lee. */
  private readonly altas: Altas;

  constructor(
    private readonly sql: Sql,
    private readonly cupos: Cupos,
  ) {
    this.altas = new Altas(sql, cupos);
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  private numero(consulta: string, ...enlaces: unknown[]): number {
    return Number(this.filas(consulta, ...enlaces)[0]?.n ?? 0);
  }

  // ---------- los desafíos ----------

  /**
   * Gasta un desafío que ya pasó `leerDesafio` (su firma y su propósito) con su vencimiento: verdadero si todavía vive y nadie lo
   * usó, y desde ahí queda usado. Si no, falso. La tabla guarda solo los desafíos usados: emitirlos no escribe nada. Antes de
   * mirar se borran los vencidos, por el índice de su vencimiento (un vencido no puede volver a pasar, esté o no en la tabla).
   * Síncrono: se llama en el mismo tramo sin esperas en que se acepta el token, así dos pedidos con el mismo no pasan los dos.
   */
  gastarDesafio(d: { desafio: string; proposito: PropositoDelDesafio; vence: number }, ahora: number): boolean {
    if (d.vence <= ahora) return false;
    this.sql.exec("DELETE FROM desafios WHERE vence <= ?", ahora);
    if (this.filas("SELECT 1 AS n FROM desafios WHERE desafio = ?", d.desafio).length > 0) return false;
    this.sql.exec("INSERT INTO desafios (desafio, proposito, vence, usado) VALUES (?, ?, ?, 1)", d.desafio, d.proposito, d.vence);
    return true;
  }

  /** Si un desafío todavía vive y nadie lo usó, sin gastarlo. Lo que decide es `gastarDesafio`, en el tramo que escribe. */
  desafioSinUsar(d: { desafio: string; vence: number }, ahora: number): boolean {
    return d.vence > ahora && this.filas("SELECT 1 AS n FROM desafios WHERE desafio = ?", d.desafio).length === 0;
  }

  /**
   * Anota que el desafío `d` marcó perdida `cuenta` y cortó las sesiones de `persona`: una fila de marca en `desafios`
   * (`<desafío>|<cuenta>`, con el propósito `perdida-hecha` y el mismo vencimiento, así se purga con él), con el `sesion_desde`
   * que dejó ese corte en la columna `usado`. Un desafío es base64url, sin `|`: la marca nunca choca con uno de verdad. Es lo que
   * deja contestar igual al mismo pedido repetido (`perdidaRepetida`). Síncrono, en el mismo tramo que gasta el desafío, marca la
   * cuenta y corta las sesiones (después del corte).
   */
  anotarPerdidaHecha(d: { desafio: string; vence: number }, cuenta: string, persona: string): void {
    const corte = this.leer(persona)?.sesion_desde ?? 0;
    this.sql.exec("INSERT OR IGNORE INTO desafios (desafio, proposito, vence, usado) VALUES (?, ?, ?, ?)", marcaDePerdida(d.desafio, cuenta), PERDIDA_HECHA, d.vence, corte);
  }

  /**
   * La mirada idempotente de la perdida, como la de crear: con un token entero válido (ya mirado) cuyo desafío ya se usó, es el
   * mismo pedido otra vez si ese mismo desafío marcó perdida esta misma cuenta (su marca, todavía viva), la cuenta es de esta
   * persona y sigue perdida, la persona no está bloqueada y nada cortó sus sesiones después (su `sesion_desde` es exactamente el
   * que dejó aquel pedido, guardado en la marca): ni cerrar todas las sesiones ni marcar otra cuenta perdida. Entonces se le
   * contesta igual, con una sesión nueva. Si no, falso (y la ruta contesta 401 nonce). Solo lee: no gasta nada ni corta sesiones.
   */
  perdidaRepetida(p: { persona: string; cuenta: string; desafio: { desafio: string; vence: number } }, ahora: number): boolean {
    if (p.desafio.vence <= ahora) return false;
    const marca = this.filas("SELECT usado FROM desafios WHERE desafio = ? AND proposito = ? AND vence > ?", marcaDePerdida(p.desafio.desafio, p.cuenta), PERDIDA_HECHA, ahora)[0];
    if (!marca) return false;
    const quien = this.leer(p.persona);
    if (!quien || quien.bloqueada !== 0 || quien.sesion_desde !== Number(marca.usado)) return false;
    return this.filas("SELECT 1 AS n FROM cuentas_llave WHERE cuenta = ? AND persona = ? AND estado = 'perdida'", p.cuenta, p.persona).length > 0;
  }

  // ---------- las personas ----------

  leer(persona: string): FilaPersona | null {
    const f = this.filas("SELECT persona, huella_correo, creada, ultimo, sesion_desde, bloqueada FROM personas WHERE persona = ?", persona)[0];
    if (!f) return null;
    return {
      persona: String(f.persona),
      huella_correo: f.huella_correo === null || f.huella_correo === undefined ? null : String(f.huella_correo),
      creada: Number(f.creada),
      ultimo: Number(f.ultimo),
      sesion_desde: Number(f.sesion_desde),
      bloqueada: Number(f.bloqueada),
    };
  }

  /**
   * Anota que la persona entró: la crea o le cambia la última vez y la huella de su correo (sin una huella nueva queda la de
   * antes). Una persona bloqueada no se toca: `bloqueada`.
   */
  entrar(p: { persona: string; huella: string | null }, ahora: number): "ok" | "bloqueada" {
    if (!ES_PERSONA.test(p.persona) || (p.huella !== null && !ES_HUELLA.test(p.huella))) throw new Error("persona-forma");
    const f = this.leer(p.persona);
    if (f && f.bloqueada !== 0) return "bloqueada";
    this.asegurar(p, ahora);
    return "ok";
  }

  /** Crea la fila de la persona si no está, o le cambia la última vez y la huella. No mira si está bloqueada. */
  private asegurar(p: { persona: string; huella: string | null }, ahora: number): void {
    this.sql.exec(
      "INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, ?, ?, ?, 0, 0) ON CONFLICT(persona) DO UPDATE SET huella_correo = COALESCE(excluded.huella_correo, personas.huella_correo), ultimo = excluded.ultimo",
      p.persona,
      p.huella,
      ahora,
      ahora,
    );
  }

  /** Corta todas las sesiones de la persona emitidas antes de `desde` (ms). La hora nunca baja. */
  cortarSesiones(persona: string, desde: number): void {
    this.sql.exec("UPDATE personas SET sesion_desde = MAX(sesion_desde, ?) WHERE persona = ?", desde, persona);
  }

  /** Las personas que tienen este correo (su huella). */
  conLaHuella(huella: string): string[] {
    return this.filas("SELECT persona FROM personas WHERE huella_correo = ?", huella).map((f) => String(f.persona));
  }

  /**
   * Ese correo ya no es de quienes lo tenían (`formas-a-mano.ts`). En su lugar queda la huella que se diga para cada cuenta, que no es la de
   * ningún correo: sin ninguna, una cuenta que nació con un código perdería para siempre sus gratis de cada mes, porque sus Google son
   * uniones y no le ponen la suya. Una con Google propio la cambia por la de su correo la próxima vez que entra.
   */
  cambiarHuella(huella: string, por: ReadonlyMap<string, string>): void {
    for (const p of this.conLaHuella(huella)) this.sql.exec("UPDATE personas SET huella_correo = ? WHERE persona = ?", por.get(p) ?? null, p);
  }

  // ---------- sus cuentas ----------

  /** Las cuentas de la persona, como las muestra el estado, de la más vieja a la más nueva. */
  llavesDe(persona: string): LlaveDeEstado[] {
    const filas = this.filas(
      "SELECT credencial, cuenta, pub, rp_id, estado, etiqueta, creada, hash_externo, hash_interno, ledger_nacimiento, sobre FROM cuentas_llave WHERE persona = ? ORDER BY creada, cuenta",
      persona,
    );
    return filas.map((f) => {
      const hash = f.hash_externo;
      const nacimiento: Nacimiento | null =
        typeof hash === "string" && typeof f.hash_interno === "string" && f.ledger_nacimiento !== null && f.ledger_nacimiento !== undefined && typeof f.sobre === "string"
          ? { hash, hashInterno: f.hash_interno, ledger: Number(f.ledger_nacimiento), sobre: f.sobre }
          : null;
      const estado = String(f.estado);
      const etiqueta = f.etiqueta === null || f.etiqueta === undefined ? null : String(f.etiqueta);
      return {
        credentialId: String(f.credencial),
        cuenta: String(f.cuenta),
        publicKey: String(f.pub),
        rpId: String(f.rp_id),
        estado: (ESTADOS_LLAVE as readonly string[]).includes(estado) ? (estado as EstadoLlave) : "rechazada",
        etiqueta: etiqueta !== null && (ETIQUETAS as readonly string[]).includes(etiqueta) ? (etiqueta as Etiqueta) : null,
        creada: Number(f.creada),
        nacimiento,
      };
    });
  }

  /** Lo que mira `topesDeCrear` de las cuentas de la persona. */
  filasParaTopes(persona: string): FilaParaTopes[] {
    return this.filas("SELECT estado, gastada, creada, actualizada FROM cuentas_llave WHERE persona = ?", persona).map((f) => ({
      estado: String(f.estado),
      gastada: Number(f.gastada),
      creada: Number(f.creada),
      actualizada: Number(f.actualizada),
    }));
  }

  /**
   * Marca una cuenta como perdida, solo desde `activa` o `alterada`: `bloqueada` si la persona está bloqueada (antes de mirar
   * nada más, como en `entrar`: no se marca nada ni se toca su fila), `sin-llave` si no hay fila para esa cuenta o es una
   * `rechazada` (nunca llegó a existir), `ajena` si es de otra persona, y `creando` si todavía se está creando: su fila queda
   * como está, porque esa creación todavía puede cobrar y terminar (marcarla movería los topes de crear). Idempotente: una que
   * ya estaba perdida queda igual (y su hora de perdida no cambia). Deja la fila de la persona para que la sesión nueva tenga
   * dónde mirarse. No corta las sesiones: lo hace quien llama, en el mismo tramo.
   */
  marcarPerdida(p: { persona: string; huella: string | null; cuenta: string }, ahora: number): "ok" | "sin-llave" | "ajena" | "bloqueada" | "creando" {
    const quien = this.leer(p.persona);
    if (quien && quien.bloqueada !== 0) return "bloqueada";
    const f = this.filas("SELECT persona, estado FROM cuentas_llave WHERE cuenta = ?", p.cuenta)[0];
    if (!f) return "sin-llave";
    if (f.persona !== p.persona) return "ajena";
    if (f.estado === "creando") return "creando";
    if (f.estado === "activa" || f.estado === "alterada") {
      this.sql.exec("UPDATE cuentas_llave SET estado = 'perdida', actualizada = ? WHERE cuenta = ? AND persona = ?", ahora, p.cuenta, p.persona);
    } else if (f.estado !== "perdida") return "sin-llave";
    this.asegurar({ persona: p.persona, huella: p.huella }, ahora);
    return "ok";
  }

  /**
   * Las cuentas de sellar de quien tiene ese correo (su huella), de la más vieja a la más nueva, con su estado y sus fechas: para que
   * quien opera encuentre la de un aparato perdido (`perdida-a-mano.ts`). Las que nunca llegaron a existir (`rechazada`) no van.
   */
  cuentasDeLaHuella(huella: string): Array<{ cuenta: string; estado: string; creada: number; ultimoSello: number | null; perdida: number | null }> {
    return this.filas(
      "SELECT c.cuenta, c.estado, c.creada, c.ultimo_sello, c.actualizada FROM personas p JOIN cuentas_llave c ON c.persona = p.persona WHERE p.huella_correo = ? AND c.estado <> 'rechazada' ORDER BY c.creada, c.cuenta",
      huella,
    ).map((f) => ({
      cuenta: String(f.cuenta),
      estado: String(f.estado),
      creada: Number(f.creada),
      ultimoSello: f.ultimo_sello === null || f.ultimo_sello === undefined ? null : Number(f.ultimo_sello),
      perdida: f.estado === "perdida" ? Number(f.actualizada) : null,
    }));
  }

  /**
   * Marca perdida una cuenta a mano, solo si su dueña es la de ese correo (su huella), y le corta las sesiones en la misma jugada:
   * `cuenta` si no existe o nunca llegó a existir, `otro-correo` si su dueña tiene otro (o no se sabe cuál), `creando` si todavía se
   * está creando, como en `marcarPerdida`, y `repetida` si ya estaba, sin tocar nada. Anota la hora en `perdida_a_mano`. No mira si
   * la persona está bloqueada (marcarla solo le saca, y así el aparato sigue frenado si después se la desbloquea) ni toca lo demás de
   * su fila: no es ella quien entró.
   */
  marcarPerdidaAMano(p: { huella: string; cuenta: string }, ahora: number): "ok" | "repetida" | "cuenta" | "otro-correo" | "creando" {
    const f = this.filas("SELECT c.persona, c.estado, p.huella_correo FROM cuentas_llave c LEFT JOIN personas p ON p.persona = c.persona WHERE c.cuenta = ?", p.cuenta)[0];
    if (!f || f.estado === "rechazada") return "cuenta";
    if (f.huella_correo !== p.huella) return "otro-correo";
    if (f.estado === "creando") return "creando";
    if (f.estado === "perdida") return "repetida";
    this.sql.exec("UPDATE cuentas_llave SET estado = 'perdida', actualizada = ?, perdida_a_mano = ? WHERE cuenta = ?", ahora, ahora, p.cuenta);
    this.cortarSesiones(String(f.persona), ahora + 1);
    return "ok";
  }

  // ---------- el regalo ----------

  /**
   * Cuántos primeros regalos de personas de la llave se dieron después de `desde` (ms): su fila de `regalos_unicos` (una por
   * regalo, con el camino `llave` y la misma hora), por el índice de camino y hora. Recorre solo los del día o la hora que mira el
   * freno. Las renovaciones no cuentan (su fila, si la dejan, es la del camino del correo): como en el proveedor, los frenos son
   * de las personas nuevas.
   */
  private regalosDesde(desde: number): number {
    return this.numero("SELECT COUNT(*) AS n FROM regalos_unicos WHERE camino = ? AND creado > ?", CAMINO_DE_LA_LLAVE, desde);
  }

  /**
   * Qué freno del primer regalo está lleno ahora, o null. El de la conexión va al final: los de todos son el último techo. Una
   * renovación no lo mira: a ella la frena el tope del mes.
   */
  private frenoDelRegalo(frenos: { dia: number; hora: number }, ahora: number, conexion?: ConexionDelRegalo): FrenoDelRegalo | null {
    if (this.regalosDesde(ahora - DIA_MS) >= frenos.dia) return "dia";
    if (this.regalosDesde(ahora - HORA_MS) >= frenos.hora) return "hora";
    if (conexion && this.numero("SELECT COALESCE(SUM(regalos), 0) AS n FROM frenos_ip WHERE grupo = ? AND dia = ?", conexion.grupo, diaUtc(ahora)) >= conexion.max) return "conexion";
    return null;
  }

  /**
   * Cuándo recibió la persona su primer regalo (ms), o null si todavía no: el de la llave o, si tiene cuentas de antes unidas
   * (#570), el regalo de bienvenida del proveedor de cualquiera de ellas (`gratis:<usuario>`), el más viejo. El gratis es de la
   * persona: el regalo de su cuenta de antes cuenta como su primero, y desde ahí renueva con la llave.
   */
  private primerRegalo(persona: string): number | null {
    const refs = [`${REF_REGALO_LLAVE}${persona}`, ...this.cupos.usuariosDeAntes(persona).map(refDeBienvenida)];
    let primero: number | null = null;
    // Por partes: el SQLite de los objetos durables acepta como mucho 100 valores por consulta, y las uniones no tienen tope.
    for (let i = 0; i < refs.length; i += REFS_POR_CONSULTA) {
      const parte = refs.slice(i, i + REFS_POR_CONSULTA);
      const d = this.filas(`SELECT MIN(creado) AS creado FROM derechos WHERE ref IN (${parte.map(() => "?").join(", ")})`, ...parte)[0];
      if (d && d.creado !== null && d.creado !== undefined) primero = primero === null ? Number(d.creado) : Math.min(primero, Number(d.creado));
    }
    // Y los regalos del proveedor que caen en su bolsa por la cuenta G, aunque su usuario no figure en `uniones`.
    for (const r of this.cupos.regalosDeAntes(persona)) primero = primero === null ? r.creado : Math.min(primero, r.creado);
    return primero;
  }

  /** Si la persona ya recibió alguna vez su regalo de la llave: lo que le toca después es una renovación. Solo lee. */
  tieneRegalo(persona: string): boolean {
    return this.primerRegalo(persona) !== null;
  }

  /**
   * Lo que dice la huella de un correo: si ya tuvo su regalo por algún camino, y si fue el de esta persona. El regalo del proveedor
   * de una cuenta de antes unida a ella (#570) también es suyo, con la misma regla que su bolsa: por el usuario unido o por la
   * cuenta G.
   */
  private huellaUsada(huella: string, persona: string): "suya" | "otra" | null {
    const u = this.filas("SELECT camino, quien, ref FROM regalos_unicos WHERE huella = ?", huella)[0];
    if (!u) return null;
    if (esDeLaLlave(u.camino)) return u.quien === persona ? "suya" : "otra";
    if (u.camino !== "proveedor") return "otra";
    if (this.cupos.usuariosDeAntes(persona).includes(String(u.quien))) return "suya";
    // El mismo conjunto que su primer regalo (`primerRegalo`): también el de quien llega a la persona solo por su cuenta G.
    const refs = new Set([String(u.ref), refDeBienvenida(String(u.quien))]);
    return this.cupos.regalosDeAntes(persona).some((r) => refs.has(r.ref)) ? "suya" : "otra";
  }

  /**
   * Si la persona ya recibió lo de este mes, con el mismo mes que el proveedor (`instanteDelGratisMes`): su primer regalo (dado en
   * `primero`), su renovación o, si el proveedor le dio uno de más a alguno de sus correos, lo que recibió por ahí este mes. Así
   * nunca son los dos caminos en el mismo mes.
   */
  private recibioEsteMes(persona: string, huella: string | null, primero: number, ahora: number): boolean {
    const mes = mesBolivia(instanteDelGratisMes(ahora));
    if (mesBolivia(instanteDelGratisMes(primero)) === mes) return true;
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", refDelMes(persona, mes)).length > 0) return true;
    // Lo de este mes de sus cuentas de antes (#570), con la misma regla que el proveedor (`laPersonaYaRecibio`): las unidas y los
    // regalos del proveedor que caen en su bolsa, también los de quien llega a la persona solo por su cuenta G.
    if (this.altas.laPersonaYaRecibio(persona, true, ahora)) return true;
    const correos = new Set(this.filas("SELECT huella FROM regalos_unicos WHERE ref = ?", `${REF_REGALO_LLAVE}${persona}`).map((f) => String(f.huella)));
    if (huella !== null) correos.add(huella);
    return [...correos].some((h) => repetidasDelCorreo(this.sql, h).some((quien) => this.altas.recibioEsteMes(quien, ahora)));
  }

  /**
   * Si el regalo sale ahora, y por qué no, en orden: ya lo tiene (con el gratis por mes, ya recibió lo de este mes); su correo lo
   * tuvo por otro camino o con otra persona, o no se sabe su correo; cerrado (también mientras quede un regalo del proveedor sin
   * conciliar, `hayRegalosSinConciliar`); el tope del mes, solo para una renovación y entre los dos caminos juntos; y los frenos
   * por día, hora y conexión, solo para el primero. Como en el proveedor, las renovaciones ni gastan ni miran esos frenos: así un
   * pico de renovaciones a principio de mes no deja sin su primer regalo a nadie nuevo. Es la única mirada: la usan el que lo da y
   * el estado, así nunca dicen cosas distintas.
   *
   * A una cuenta que nació con un código por correo se le mira además su buzón sin la etiqueta (uno por buzón, aunque tenga muchas
   * direcciones) y su parte de los frenos y del mes (`cuentas-de-correo.ts`). A las demás, nada nuevo.
   */
  private mirarRegalo(p: PedidoDeRegalo, ahora: number): { sale: true; renovado: boolean } | { sale: false; motivo: "ya" | "otro-camino" | "cerrado" } | { sale: false; freno: FrenoDelRegalo } {
    const primero = this.primerRegalo(p.persona);
    const topeDelMes = p.topeDelMes ?? null;
    if (primero !== null && (topeDelMes === null || this.recibioEsteMes(p.persona, p.huella, primero, ahora))) return { sale: false, motivo: "ya" };
    if (p.huella === null) return { sale: false, motivo: "otro-camino" };
    const usada = this.huellaUsada(p.huella, p.persona);
    const correo = buzonDeLaCuenta(this.sql, p.persona);
    if (usada === "otra" || (correo && this.huellaUsada(correo.buzon, p.persona) === "otra")) return { sale: false, motivo: "otro-camino" };
    // Su correo dice que ya lo recibió y su derecho no está: no se le da otro primero.
    if (usada === "suya" && primero === null) return { sale: false, motivo: "ya" };
    if (p.cerrado || this.hayRegalosSinConciliar()) return { sale: false, motivo: "cerrado" };
    if (primero !== null) {
      const { mes, dados } = this.altas.gratisDelMes(ahora);
      const lleno = topeDelMes !== null && (dados >= topeDelMes || (correo !== null && renovaronConCorreo(this.sql, rangoDelMes(mes)) >= parteDelMesDelCorreo(topeDelMes)));
      return lleno ? { sale: false, freno: "mes" } : { sale: true, renovado: true };
    }
    const freno = this.frenoDelRegalo(p.frenos, ahora, p.conexion) ?? (correo && frenoDelCorreo(this.sql, correo, p.frenos, ahora));
    return freno ? { sale: false, freno } : { sale: true, renovado: false };
  }

  /**
   * El regalo de la persona, en un solo tramo sin esperas: `ya` si ya lo tiene; `otro-camino` si su correo ya tuvo el regalo
   * (por el proveedor o con otra persona) o si no se sabe su correo; `cerrado` si el regalo está cerrado (`cerrado`, de
   * `regaloDeLlaveCerrado`, sus sorteos o sus días por debajo de 1, que nunca son un error, o mientras quede un regalo del
   * proveedor sin conciliar, `hayRegalosSinConciliar`); el freno del día, de la hora o de su conexión
   * (`conexion`) si está lleno; y si no, sus sorteos (`ref` `llave-gratis:{persona}`, `pagador` igual a `portero`, sin cuenta), la
   * huella de su correo en `regalos_unicos` y uno más en la cuenta de su conexión (`frenos_ip.regalos`). Lo mismo dos veces da
   * `ya`. Como en el del proveedor, `ya` y `otro-camino` van antes que el cierre.
   *
   * Con `topeDelMes` (el gratis por mes), `ya` es haberlo recibido este mes, y desde el mes siguiente al primero se renueva: los
   * mismos sorteos, con `ref` `mes:<AAAA-MM>:{persona}` (la misma forma que las del proveedor: el tope cuenta las dos juntas y un
   * sorteo devuelto tarde vuelve igual), que valen hasta el último instante de su mes de Bolivia. El mes es el del proveedor
   * (`instanteDelGratisMes`): en las últimas 24 horas ya es el que empieza. Es de la persona, no del aparato: sus cuentas no se
   * miran. Al renovar, un correo nuevo de su cuenta de Google queda tomado (`CAMINO_DEL_CORREO`). Una renovación no mira ni gasta
   * los frenos por día, hora y conexión, que son del primer regalo: la frena el tope del mes.
   */
  darRegalo(p: PedidoDeRegalo & { sorteos: number; dias: number }, ahora: number): RegaloDeLlave {
    if (!ES_PERSONA.test(p.persona)) throw new Error("regalo-persona");
    return this.cupos.transaccion((): RegaloDeLlave => {
      const r = this.mirarRegalo({ ...p, cerrado: p.cerrado || p.sorteos < 1 || p.dias < 1 }, ahora);
      if (!r.sale) return "freno" in r ? { freno: r.freno } : { dado: false, motivo: r.motivo };
      const refPrimero = `${REF_REGALO_LLAVE}${p.persona}`;
      const derecho = { usuario: p.persona, cuenta: null, origen: "gratis" as const, sorteos: p.sorteos, dias: p.dias, pagador: "portero" as const };
      const delMes = instanteDelGratisMes(ahora);
      const vence = r.renovado ? inicioDelMesQueVieneBolivia(delMes) - 1 : ahora + p.dias * DIA_MS;
      if (r.renovado) {
        this.cupos.otorgar({ ...derecho, ref: refDelMes(p.persona, mesBolivia(delMes)), vence }, ahora);
        this.sql.exec("INSERT OR IGNORE INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, ?, ?, ?, ?)", p.huella, CAMINO_DEL_CORREO, p.persona, refPrimero, ahora);
      } else {
        this.cupos.otorgar({ ...derecho, ref: refPrimero }, ahora);
        this.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, ?, ?, ?, ?)", p.huella, CAMINO_DE_LA_LLAVE, p.persona, refPrimero, ahora);
      }
      // De una cuenta nacida con un código, también queda tomado su buzón sin la etiqueta.
      const correo = buzonDeLaCuenta(this.sql, p.persona);
      if (correo) {
        if (!r.renovado) anotarRegaloDelCorreo(this.sql, p.persona, ahora);
        this.sql.exec("INSERT OR IGNORE INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, ?, ?, ?, ?)", correo.buzon, CAMINO_DEL_CORREO, p.persona, refPrimero, ahora);
      }
      // La cuenta de la conexión es la del primer regalo: una renovación no la gasta.
      if (p.conexion && !r.renovado) {
        this.sql.exec("DELETE FROM frenos_ip WHERE dia < ?", diaUtc(ahora - 2 * DIA_MS));
        this.sql.exec("INSERT INTO frenos_ip (grupo, dia, regalos) VALUES (?, ?, 1) ON CONFLICT(grupo, dia) DO UPDATE SET regalos = regalos + 1", p.conexion.grupo, diaUtc(ahora));
      }
      return { dado: true, sorteos: p.sorteos, vence, ...(r.renovado ? { renovado: true as const } : {}) };
    });
  }

  /**
   * Lo que el estado dice del regalo, con la misma mirada que `darRegalo`: `dado` (con el gratis por mes, lo de este mes),
   * `otro-camino`, `cerrado`, `freno` o `disponible`. No da ni cambia nada: lo único que puede escribir es la lista interna de
   * pendientes al ponerla al día, y si eso falla da `cerrado` sin lanzar.
   */
  estadoDelRegalo(p: PedidoDeRegalo, ahora: number): EstadoRegalo {
    const r = this.mirarRegalo(p, ahora);
    if (r.sale) return "disponible";
    if ("freno" in r) return "freno";
    return r.motivo === "ya" ? "dado" : r.motivo;
  }

  /**
   * Las renovaciones de este mes con la llave, para el estado del portero: cuántas y cuántos de esos sorteos se usaron, cuántas
   * entre los dos caminos juntos (lo que cuenta el tope) y el tope de ahora.
   */
  resumenDelMes(tope: number, ahora: number): { mes: string; dados: number; usados: number; entreLosDos: number; tope: number } {
    const todos = this.altas.gratisDelMes(ahora);
    const f = this.filas("SELECT COUNT(*) AS n, COALESCE(SUM(usados), 0) AS u FROM derechos WHERE ref >= ? AND ref < ?", ...rangoDelMes(todos.mes))[0];
    return { mes: todos.mes, dados: Number(f?.n ?? 0), usados: Number(f?.u ?? 0), entreLosDos: todos.dados, tope };
  }

  // ---------- para el estado del portero ----------

  /**
   * Las cifras de la llave para el estado del portero, sin ninguna persona ni cuenta: cuántas personas hay, las cuentas por
   * estado, los sorteos prometidos del portero (sin usar y sin vencer), los regalos dados por cada camino y los regalos del
   * proveedor que todavía no tienen la huella de su correo (los que rellena `POST /v1/admin/regalos/huellas`). Van al bloque
   * `passkey` de `/v1/patrocinio/estado` (`estado-llave.ts`): el nombre `llave` ya es el de la llave que firma del portero.
   */
  resumen(ahora: number): Record<string, unknown> {
    const porEstado: Record<string, number> = {};
    for (const f of this.filas("SELECT estado, COUNT(*) AS n FROM cuentas_llave GROUP BY estado")) porEstado[String(f.estado)] = Number(f.n);
    const regalos: Record<string, number> = {};
    for (const f of this.filas("SELECT camino, COUNT(*) AS n FROM regalos_unicos GROUP BY camino")) regalos[String(f.camino)] = Number(f.n);
    return {
      personas: this.numero("SELECT COUNT(*) AS n FROM personas"),
      llaves: porEstado,
      prometidosPortero: this.cupos.hayPagador
        ? this.numero("SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE pagador = 'portero' AND vence > ? AND usados < sorteos", ahora)
        : 0,
      regalosUnicos: regalos,
      regalosSinHuella: this.regalosSinHuella(),
    };
  }

  /**
   * Los regalos de bienvenida del proveedor (`gratis:<persona>`) sin su fila en `regalos_unicos`: los que se dieron con la llave
   * apagada o pendientes, y que el relleno o el conciliador todavía no concilió. Los que no tienen correo ya tienen su fila de
   * marca y no cuentan. Es la cuenta guardada (`conciliacion.ts`), puesta al día con lo que se dio desde la última vez: no
   * recorre ninguna tabla entera.
   */
  regalosSinHuella(): number {
    return ponerAlDia(this.sql);
  }

  /**
   * Si queda algún regalo del proveedor sin conciliar (`regalosSinHuella` mayor que 0). Mientras quede uno, el regalo de la llave
   * está cerrado: el correo de ese regalo podría ser el de quien pide, y sin su huella no se vería. Así la llave nunca da uno de
   * más. Si la cuenta no se puede leer, falla cerrado: cuenta como que queda alguno.
   */
  hayRegalosSinConciliar(): boolean {
    try {
      return ponerAlDia(this.sql) > 0;
    } catch {
      return true;
    }
  }
}

/**
 * Los regalos del proveedor sin su fila en `regalos_unicos`, contados de una vez: recorre todo el rango de `gratis:`. El portero
 * ya no lo usa para mirar la cuenta (es la de `conciliacion.ts`, guardada): queda para comprobarla en las pruebas.
 */
export const SIN_CONCILIAR = "FROM derechos d WHERE d.ref >= 'gratis:' AND d.ref < 'gratis;' AND d.origen = 'gratis' AND NOT EXISTS (SELECT 1 FROM regalos_unicos r WHERE r.ref = d.ref)";
