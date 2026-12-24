/**
 * El código de 6 números para entrar con el correo (issue 854): cuándo está prendido, los códigos que esperan, los correos del día y
 * lo que dice cada correo. Las rutas están en `rutas-correo.ts`.
 *
 * De un código se guarda solo un resumen, un HMAC con una clave derivada de `SESION_SECRETO`, atado al correo, a la ventana que lo
 * pidió y a para qué se pidió. Nunca el código, el correo ni el número de la ventana. Vive 10 minutos, sirve una vez y aguanta 5
 * intentos. La fila queda una hora, para contar cuántos se pidieron, y se borra al pedir el siguiente.
 *
 * Nadie comprobó todavía de quién es el correo que se escribe: cualquiera puede pedir a nombre de otra persona. Los topes (`anotar`)
 * reparten para que eso ni la llene de correos ni la deje afuera:
 *
 *  - Lo de cada conexión con cada buzón se cuenta aparte, y a un buzón le llegan pocos entre todas.
 *  - Una conexión desde la que esa persona ya entró no mira lo que pidieron otras. Una nueva pasa siempre una vez, hasta el techo.
 *  - Ninguna conexión usa más que su parte del día, y una parte del día queda guardada para las conocidas (`reservaDelDia`).
 *
 * Lo que frena hasta mañana es siempre `tope`, que en la ventana lleva al código del proveedor: nunca un no sin salida.
 */
import type { IdiomaDelCodigo, ParaQue, RazonDeCodigo } from "../../../../src/llave/contrato-correo";
import type { Cupos, Sql } from "../cupos";
import { type ContenidoDelCorreo, type Mensajero, PARRAFO, carta, esCorreo, escaparHtml, esEnlaceDeCorreo, mensajeroDeCloudflare, paginaHtml } from "../correo-bienvenida";
import { diaUtc } from "./freno-de-grupo";

export const CODIGO_VIVE_MS = 10 * 60_000;
export const ESPERA_ENTRE_CODIGOS_MS = 30_000;
/** A un mismo buzón: desde una conexión y para lo mismo (entrar o marcar un aparato perdido), y también entre todas y para todo. */
export const CODIGOS_POR_HORA = 5;
/** A un mismo buzón, desde una misma conexión y para lo mismo. */
export const CODIGOS_POR_DIA_Y_CONEXION = 6;
/** A un mismo buzón, entre todas las conexiones y para todo. */
export const CODIGOS_POR_BUZON_Y_DIA = 10;
/** El techo de un buzón: hasta acá, la primera vez en el día desde una conexión nueva pasa igual. */
export const TECHO_POR_BUZON_Y_DIA = 20;
export const INTENTOS_POR_CODIGO = 5;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** Cuánto se recuerda desde qué conexiones entró una persona. */
const CONEXION_CONOCIDA_DIAS = 90;

/**
 * Cuántos correos salen por día (UTC) desde acá si `CORREO_PROPIO_DIA` no dice otra cosa. Es una parte apartada: la cuota diaria del
 * envío es una sola para la cuenta, con el aviso a quien gana una campaña y con la bienvenida.
 */
export const CODIGOS_POR_DIA = 100;
const TECHO_POR_DIA = 1_000;
/**
 * De los del día, los primeros salen para cualquiera: la mitad. Después, solo para quien ya tiene cuenta. Se cuentan todos los que
 * salen, a correos con cuenta y sin ella: si no, el momento del cambio diría cuál de las dos cosas era el último correo pedido.
 */
export const paraCualquiera = (porDia: number): number => Math.max(1, Math.floor(porDia / 2));
/** De los del día, cuántos se pueden pedir desde una misma conexión (`redDeFreno`): la cuarta parte. */
export const porConexion = (porDia: number): number => Math.max(1, Math.floor(porDia / 4));
/**
 * De los del día, los guardados para quien pide desde una conexión donde ya entró con su correo: la cuarta parte. Se usan recién cuando
 * a esa persona no le queda lugar entre los de todos, y de a pocos: así nadie los vacía con unas cuentas propias.
 */
export const reservaDelDia = (porDia: number): number => Math.floor(porDia / 4);
export const RESERVA_POR_BUZON = 2;
export const RESERVA_POR_CONEXION = 5;
/** Cuándo vuelven los topes del día: la próxima medianoche UTC. */
export const finDelDia = (ahora: number): number => (Math.floor(ahora / DIA_MS) + 1) * DIA_MS;

export interface EnvCorreoPropio {
  /** `1` o `cuentas` (`modoDelCorreo`), y con la llave prendida, el enlace de envío y el remitente. */
  CORREO_PROPIO?: string;
  /** Los correos por día, de 1 a 1.000. */
  CORREO_PROPIO_DIA?: string;
  CORREO?: unknown;
  CORREO_DE?: string;
}

/**
 * `todos` con el `1` exacto. `cuentas`: quien ya tiene cuenta sigue entrando y no nace ninguna nueva. Es la forma de apagarlo después de
 * haberlo prendido: a una cuenta que nació con un código no se entra de otra manera. Cualquier otro valor, null: apagado.
 */
export type ModoDelCorreo = "todos" | "cuentas";
export const modoDelCorreo = (env: EnvCorreoPropio): ModoDelCorreo | null => (env.CORREO_PROPIO === "1" ? "todos" : env.CORREO_PROPIO === "cuentas" ? "cuentas" : null);

/** Quien manda los códigos, o null con el correo propio apagado o sin lo que necesita para salir. */
export function mensajeroDelCodigo(env: EnvCorreoPropio): Mensajero | null {
  const de = (env.CORREO_DE ?? "").trim();
  return modoDelCorreo(env) !== null && esEnlaceDeCorreo(env.CORREO) && esCorreo(de) ? mensajeroDeCloudflare(env.CORREO, de) : null;
}

export function codigosPorDia(env: EnvCorreoPropio): number {
  const n = /^\d{1,4}$/.test(env.CORREO_PROPIO_DIA ?? "") ? Number(env.CORREO_PROPIO_DIA) : 0;
  return n >= 1 && n <= TECHO_POR_DIA ? n : CODIGOS_POR_DIA;
}

// ---------- el código y su resumen ----------

/** Seis números al azar, todos con la misma chance: cada uno sale de cuatro bits, y del 10 al 15 se vuelve a tirar. */
export function codigoAlAzar(): string {
  let codigo = "";
  while (codigo.length < 6) for (const b of crypto.getRandomValues(new Uint8Array(16))) if ((b & 15) < 10 && codigo.length < 6) codigo += b & 15;
  return codigo;
}

const texto = new TextEncoder();
const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
const ETIQUETA = "tinkazo/llave/codigo-de-correo/v1";

/** De quién y de dónde es un código: la huella del correo, el resumen de la ventana y para qué se pidió. */
export interface LugarDelCodigo {
  huella: string;
  ventana: string;
  para: ParaQue;
}

/** El lugar de un código, con su resumen si el código ya se sabe. */
export async function resumir(p: { huella: string; ventana: string; para: ParaQue; codigo: string }, secreto: string): Promise<{ lugar: LugarDelCodigo; resumen: string }> {
  const clave = async (bruta: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey("raw", bruta, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derivada = await clave(new Uint8Array(await crypto.subtle.sign("HMAC", await clave(texto.encode(secreto)), texto.encode(ETIQUETA))));
  const firmar = async (partes: string[]) => hex(await crypto.subtle.sign("HMAC", derivada, texto.encode(JSON.stringify(partes))));
  return { lugar: { huella: p.huella, ventana: await firmar(["ventana", p.ventana]), para: p.para }, resumen: await firmar(["codigo", p.huella, p.ventana, p.para, p.codigo]) };
}

/** Sin cortar en la primera diferencia. */
function iguales(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- los que esperan ----------

const TABLAS = [
  "CREATE TABLE IF NOT EXISTS codigos_de_correo (id INTEGER PRIMARY KEY AUTOINCREMENT, huella TEXT NOT NULL, ventana TEXT NOT NULL, para TEXT NOT NULL, resumen TEXT NOT NULL, buzon TEXT NOT NULL, grupo TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, usado INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_huella ON codigos_de_correo (huella, creado)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_buzon ON codigos_de_correo (buzon, creado)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_creado ON codigos_de_correo (creado)",
  // Cuántos van en el día (UTC) por cada clave de `anotar`, y desde qué conexiones ya entró cada buzón. Solo resúmenes con clave.
  "CREATE TABLE IF NOT EXISTS frenos_de_correo (clave TEXT NOT NULL, dia TEXT NOT NULL, van INTEGER NOT NULL, PRIMARY KEY (clave, dia))",
  "CREATE TABLE IF NOT EXISTS conexiones_de_correo (buzon TEXT NOT NULL, grupo TEXT NOT NULL, dia TEXT NOT NULL, PRIMARY KEY (buzon, grupo))",
];
export const crearTablaDeCodigos = (sql: Sql): void => TABLAS.forEach((t) => void sql.exec(t));

/** A qué buzón va (la huella del correo sin su etiqueta), desde qué conexión se pidió y de qué red es (`redDeFreno`). */
export interface QuienPide {
  buzon: string;
  grupo: string;
  red: string;
}
/** Lo que queda del día al pedir: si hay entre los de todos, si hay en la reserva y cuántos usa una conexión como mucho. */
export interface LugarDelDia {
  libre: boolean;
  reserva: boolean;
  porConexion: number;
}
/** Uno anotado (`reserva`: sale de los guardados), desde cuándo se puede pedir otro, o qué se llenó por hoy. */
export type Anotado = { id: number; vence: number; reserva: boolean } | { espera: number } | { lleno: "persona" | "buzon" | "conexion" | "dia" };

/** Lo que dice un código al mirarlo. `usado` es el bueno, que ya sirvió: solo vale para repetir el mismo pedido de perdida. */
export type CodigoMirado = { tipo: "bien" | "usado"; id: number; vence: number } | { tipo: RazonDeCodigo };

/** Todo síncrono: se llama adentro del tramo que escribe. */
export class Codigos {
  constructor(private readonly sql: Sql) {}

  private van(clave: string, dia: string): number {
    return Number(this.sql.exec("SELECT van FROM frenos_de_correo WHERE clave = ? AND dia = ?", clave, dia).toArray()[0]?.van ?? 0);
  }

  private conocida(q: QuienPide): boolean {
    return this.sql.exec("SELECT 1 AS n FROM conexiones_de_correo WHERE buzon = ? AND grupo = ?", q.buzon, q.grupo).toArray().length > 0;
  }

  /** Esa persona entró desde esta conexión: que otros pidan códigos a su nombre ya no la deja afuera acá. */
  conocer(q: QuienPide, ahora: number): void {
    this.sql.exec("DELETE FROM conexiones_de_correo WHERE dia < ?", diaUtc(ahora - CONEXION_CONOCIDA_DIAS * DIA_MS));
    this.sql.exec("INSERT INTO conexiones_de_correo (buzon, grupo, dia) VALUES (?, ?, ?) ON CONFLICT(buzon, grupo) DO UPDATE SET dia = excluded.dia", q.buzon, q.grupo, diaUtc(ahora));
  }

  /**
   * Anota uno nuevo, con todos los topes. No mira ninguna cuenta: contesta lo mismo exista o no. Cuenta lo que se pide, salga o no
   * salga el correo.
   */
  anotar(lugar: LugarDelCodigo, resumen: string, q: QuienPide, hoy: LugarDelDia, ahora: number): Anotado {
    this.sql.exec("DELETE FROM codigos_de_correo WHERE creado <= ?", ahora - HORA_MS);
    const dia = diaUtc(ahora);
    this.sql.exec("DELETE FROM frenos_de_correo WHERE dia < ?", dia);
    const conocida = this.conocida(q);
    const clave = {
      suyo: `suyo:${lugar.para}:${q.buzon}:${q.grupo}`,
      buzon: `buzon:${q.buzon}`,
      // Por la red entera: si no, cada bloque de una misma IPv6 sería una conexión nueva.
      red: `red:${q.buzon}:${q.red}`,
      conexion: `conexion:${q.red}`,
      reservaDelBuzon: `reserva-buzon:${q.buzon}`,
      reservaDeLaConexion: `reserva-conexion:${q.red}`,
    };
    const primera = this.van(clave.red, dia) === 0;

    const delBuzon = this.sql.exec("SELECT creado, grupo, para FROM codigos_de_correo WHERE buzon = ? ORDER BY creado DESC", q.buzon).toArray();
    const suyos = delBuzon.filter((f) => f.grupo === q.grupo && f.para === lugar.para);
    const desde = (filas: typeof delBuzon, cual: number, ms: number): number => Number(filas[cual]?.creado ?? -Infinity) + ms;
    const espera = Math.max(
      desde(suyos, 0, ESPERA_ENTRE_CODIGOS_MS),
      desde(suyos, CODIGOS_POR_HORA - 1, HORA_MS),
      conocida ? -Infinity : desde(delBuzon, 0, ESPERA_ENTRE_CODIGOS_MS),
      conocida || primera ? -Infinity : desde(delBuzon, CODIGOS_POR_HORA - 1, HORA_MS),
    );
    if (espera > ahora) return { espera };

    if (this.van(clave.suyo, dia) >= CODIGOS_POR_DIA_Y_CONEXION) return { lleno: "persona" };
    if (!conocida && this.van(clave.buzon, dia) >= (primera ? TECHO_POR_BUZON_Y_DIA : CODIGOS_POR_BUZON_Y_DIA)) return { lleno: "buzon" };
    const entraEnLaConexion = this.van(clave.conexion, dia) < hoy.porConexion;
    const reserva = !(hoy.libre && entraEnLaConexion);
    if (reserva && !(conocida && hoy.reserva && this.van(clave.reservaDelBuzon, dia) < RESERVA_POR_BUZON && this.van(clave.reservaDeLaConexion, dia) < RESERVA_POR_CONEXION)) return { lleno: hoy.libre ? "conexion" : "dia" };

    for (const c of [clave.suyo, clave.buzon, clave.red, ...(reserva ? [clave.reservaDelBuzon, clave.reservaDeLaConexion] : [clave.conexion])]) this.sql.exec("INSERT INTO frenos_de_correo (clave, dia, van) VALUES (?, ?, 1) ON CONFLICT(clave, dia) DO UPDATE SET van = van + 1", c, dia);
    const vence = ahora + CODIGO_VIVE_MS;
    this.sql.exec("INSERT INTO codigos_de_correo (huella, ventana, para, resumen, buzon, grupo, creado, vence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", lugar.huella, lugar.ventana, lugar.para, resumen, q.buzon, q.grupo, ahora, vence);
    return { id: Number(this.sql.exec("SELECT MAX(id) AS id FROM codigos_de_correo").toArray()[0]?.id), vence, reserva };
  }

  /** Uno que no llegó a salir: su código no sirve, y el pedido cuenta igual. Si no contara, un correo que siempre falla gastaría los de todos. */
  noSalio(id: number): void {
    this.sql.exec("UPDATE codigos_de_correo SET resumen = '' WHERE id = ?", id);
  }

  /** Mira el último de ese lugar. Uno equivocado gasta un intento, y uno de un correo anterior, que llegó tarde, no. */
  mirar(lugar: LugarDelCodigo, resumen: string, ahora: number): CodigoMirado {
    const [f, ...anteriores] = this.sql
      .exec("SELECT id, resumen, vence, intentos, usado FROM codigos_de_correo WHERE huella = ? AND ventana = ? AND para = ? AND resumen <> '' AND vence > ? ORDER BY id DESC", lugar.huella, lugar.ventana, lugar.para, ahora)
      .toArray();
    if (!f) return { tipo: "vencido" };
    const id = Number(f.id);
    const vence = Number(f.vence);
    const bueno = iguales(String(f.resumen), resumen);
    if (Number(f.usado) !== 0) return bueno ? { tipo: "usado", id, vence } : { tipo: "vencido" };
    const intentos = Number(f.intentos);
    if (intentos >= INTENTOS_POR_CODIGO) return { tipo: "muchos" };
    if (bueno) return { tipo: "bien", id, vence };
    if (anteriores.some((a) => iguales(String(a.resumen), resumen))) return { tipo: "vencido" };
    this.sql.exec("UPDATE codigos_de_correo SET intentos = intentos + 1 WHERE id = ?", id);
    return { tipo: intentos + 1 >= INTENTOS_POR_CODIGO ? "muchos" : "equivocado" };
  }

  gastar(id: number): void {
    this.sql.exec("UPDATE codigos_de_correo SET usado = 1 WHERE id = ?", id);
  }
}

// ---------- los correos del día ----------

const AJUSTE_HOY = "correo_codigos_hoy";
interface Hoy {
  dia: string;
  intentados: number;
  /** De esos, los que salieron de la reserva (`reservaDelDia`). */
  reservados: number;
  /** De esos, los que fueron a un correo sin cuenta. Solo para mirar: no decide nada. */
  nuevos: number;
  cuota: boolean;
}

/** Los correos de hoy (UTC): cuántos se intentaron, de dónde salieron y si se acabó la cuota de envío. Solo cifras. */
export class CorreosDeHoy {
  constructor(private readonly cupos: Pick<Cupos, "ajuste" | "fijarAjuste">) {}

  leer(ahora: number): Hoy {
    const dia = diaUtc(ahora);
    const cifra = (x: unknown): number => (Number.isSafeInteger(x) ? (x as number) : 0);
    try {
      const o = JSON.parse(this.cupos.ajuste(AJUSTE_HOY) ?? "null") as Partial<Hoy> | null;
      if (o?.dia === dia) return { dia, intentados: cifra(o.intentados), reservados: cifra(o.reservados), nuevos: cifra(o.nuevos), cuota: o.cuota === true };
    } catch {
      // Lo que no se entiende es un día nuevo.
    }
    return { dia, intentados: 0, reservados: 0, nuevos: 0, cuota: false };
  }

  contar(ahora: number, que: { sinCuenta?: boolean; reserva?: boolean } = {}): void {
    const h = this.leer(ahora);
    this.cupos.fijarAjuste(AJUSTE_HOY, JSON.stringify({ ...h, intentados: h.intentados + 1, reservados: h.reservados + (que.reserva ? 1 : 0), nuevos: h.nuevos + (que.sinCuenta ? 1 : 0) }), ahora);
  }

  seAcabo(ahora: number): void {
    this.cupos.fijarAjuste(AJUSTE_HOY, JSON.stringify({ ...this.leer(ahora), cuota: true }), ahora);
  }
}

// ---------- lo que dicen los correos ----------

const PALABRAS = {
  es: { asunto: "Tu código", vence: "Vence en 10 minutos.", ajeno: "Si no lo pediste, no hagas nada." },
  en: { asunto: "Your code", vence: "It expires in 10 minutes.", ajeno: "If you did not ask for it, do nothing." },
} as const;
const NUMERO = "font-size:44px;line-height:1.1;font-weight:900;letter-spacing:0.04em;white-space:nowrap;margin:4px 0 18px;";

/** El correo del código, en un idioma: el número en grande, cuánto vale y nada que tocar. */
export function textoDelCodigo(idioma: IdiomaDelCodigo, codigo: string): ContenidoDelCorreo {
  const p = PALABRAS[idioma];
  const numero = `${codigo.slice(0, 3)} ${codigo.slice(3)}`;
  const asunto = `${p.asunto}: ${numero}`;
  const cuerpo = carta(idioma, [`<p style="${PARRAFO}">${p.asunto}</p>`, `<p style="${NUMERO}">${numero}</p>`, `<p style="${PARRAFO}">${p.vence}</p>`, `<p class="k" style="font-size:15px;line-height:1.5;margin:0 0 14px;color:#4b4437;">${p.ajeno}</p>`]);
  return { asunto, texto: [asunto, "", p.vence, "", p.ajeno].join("\n"), html: paginaHtml(idioma, asunto, [cuerpo]) };
}

const UNION = {
  es: { asunto: "Tu cuenta tiene otra forma de entrar", lineas: ["Hola.", "Desde ahora entrás a tu cuenta de Tinkazo con este correo de dos formas: con Google o con un código.", "Si fuiste vos, no tenés que hacer nada.", "Si no fuiste vos, respondé este correo y te ayudamos."] },
  en: { asunto: "Your account has another way to sign in", lineas: ["Hi.", "From now on you can sign in to your Tinkazo account with this email in two ways: with Google or with a code.", "If this was you, there is nothing else to do.", "If this wasn't you, reply to this email and we will help you."] },
} as const;

/** El aviso de que a la cuenta se le sumó otra forma de entrar, en los dos idiomas. */
export function textoDeLaUnion(): ContenidoDelCorreo {
  const asunto = `${UNION.es.asunto} / ${UNION.en.asunto}`;
  const una = (i: IdiomaDelCodigo) => carta(i, UNION[i].lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`), i === "en");
  return { asunto, texto: [...UNION.es.lineas, "", "------", "", ...UNION.en.lineas].join("\n"), html: paginaHtml("es", asunto, [una("es"), una("en")]) };
}
