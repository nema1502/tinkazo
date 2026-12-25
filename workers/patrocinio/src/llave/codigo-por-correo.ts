/**
 * El código de 6 números para entrar con el correo (issue 854): cuándo está prendido, los códigos que esperan, los correos del día y
 * lo que dice cada correo. Las rutas están en `rutas-correo.ts`.
 *
 * De un código se guarda solo un resumen, un HMAC con una clave derivada de `SESION_SECRETO`, atado al correo, a la ventana que lo
 * pidió y a para qué se pidió. Nunca el código, el correo ni el número de la ventana. Vive 10 minutos, sirve una vez y aguanta 5
 * intentos. La fila queda una hora, para contar cuántos se pidieron, y se borra al pedir el siguiente.
 *
 * Nadie comprobó todavía de quién es el correo que se escribe: cualquiera puede pedir a nombre de otra persona, o para averiguar si tiene
 * cuenta. Por eso ningún tope mira si hay una: todos cuentan pedidos, y uno a un correo sin cuenta gasta lo mismo que otro. Si uno solo
 * contara nada más que lo que sale, dejándolo justo en el borde se sabría si el último correo pedido tenía cuenta, por la respuesta o
 * porque a una cuenta propia le llega o no le llega el suyo. Que un código no salió por falta de cuenta lo sabe solo el registro.
 *
 * Los del día se reparten en tres partes que no se prestan nada:
 *
 *  - Un tercio sale para cualquiera, y ninguna conexión usa más de un cuarto de eso.
 *  - Otro sale solo para quien ya tiene cuenta (`soloCuentas`), y ninguna conexión usa más de un décimo.
 *  - El resto es de los aparatos donde esa persona ya entró, que traen su marca firmada (`marcaDelAparato`). Pasada la mitad, a cada buzón
 *    le tocan dos. Gastada, piden como cualquiera.
 *
 * Y a cada buzón le llegan pocos:
 *
 *  - Entre todas las conexiones, cinco por hora y diez por día. Después, de a uno por turno: cada 15 minutos para una red que casi no le
 *    pidió y cada tres horas para las demás, y nunca más de 24.
 *  - Los de un aparato con su marca van aparte de todo lo que pidan otros, y nunca esperan más de una hora. Reconocerlo por la conexión
 *    diría, desde la misma red, que ese correo tiene cuenta y entró ahí.
 *  - Los códigos equivocados también se cuentan por buzón y por día. Después de veinte, cada código aguanta un solo intento, salvo los que
 *    pidió un aparato con su marca: entre los dos topes, a una cuenta se le prueban unos cuarenta números por día y no más.
 *
 * Los del día son contados: desde muchas conexiones se pueden gastar igual, y ahí quien entra por primera vez en un aparato espera al otro
 * día. Quien ya entró en ese aparato no lo nota.
 */
import type { IdiomaDelCodigo, ParaQue, RazonDeCodigo } from "../../../../src/llave/contrato-correo";
import type { Cupos, Sql } from "../cupos";
import { type ContenidoDelCorreo, type Mensajero, PARRAFO, carta, esCorreo, escaparHtml, esEnlaceDeCorreo, mensajeroDeCloudflare, paginaHtml } from "../correo-bienvenida";
import { diaUtc } from "./freno-de-grupo";

export const CODIGO_VIVE_MS = 10 * 60_000;
export const ESPERA_ENTRE_CODIGOS_MS = 30_000;
/** A un mismo buzón: desde una conexión y para lo mismo (entrar o marcar un aparato perdido), y también entre todas y para todo. */
export const CODIGOS_POR_HORA = 5;
/** A un mismo buzón, desde una misma conexión y para lo mismo: después de estos en el día, uno por hora. */
export const CODIGOS_SEGUIDOS_POR_CONEXION = 6;
/** A un mismo buzón, entre todas las conexiones y para todo. Después de estos, por turnos. */
export const CODIGOS_POR_BUZON_Y_DIA = 10;
/** Y con turnos y todo, nunca más de estos en el día. Los de un aparato con su marca van aparte. */
export const TECHO_POR_BUZON_Y_DIA = 24;
/** Una red es nueva para un buzón hasta que le pidió estos en el día: dos, por si uno no llega o se vence. */
export const CODIGOS_DE_UNA_RED_NUEVA = 2;
/** Cada cuánto sale uno a un mismo buzón, gastados los de la hora o los del día: para una red nueva y, aparte, para las demás. */
export const TURNO_DE_UNA_NUEVA_MS = 15 * 60_000;
export const TURNO_DE_LAS_DEMAS_MS = 3 * 3_600_000;
export const INTENTOS_POR_CODIGO = 5;
/** Después de tantos códigos equivocados para un mismo buzón en el día, cada código aguanta un solo intento. */
export const FALLOS_POR_BUZON_Y_DIA = 20;
/** Lo que se espera el mismo pedido repetido de un código ya usado, por si se cortó la conexión antes de la respuesta. */
export const REPETIR_ENTRAR_MS = 60_000;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** Cuánto vale la marca de un aparato donde esa persona ya entró. Se renueva cada vez que entra con un código. */
export const MARCA_VIVE_MS = 90 * DIA_MS;

/**
 * Cuántos correos salen por día (UTC) desde acá si `CORREO_PROPIO_DIA` no dice otra cosa. Es una parte apartada: la cuota diaria del
 * envío es una sola para la cuenta, con el aviso a quien gana una campaña y con la bienvenida.
 */
export const CODIGOS_POR_DIA = 100;
const TECHO_POR_DIA = 1_000;
/** Las tres partes del día (arriba), y cuántos usa como mucho una misma conexión (`redDeFreno`) de cada una de las dos primeras. */
export const paraCualquiera = (porDia: number): number => Math.max(1, Math.floor(porDia / 3));
export const paraAparatos = (porDia: number): number => Math.floor(porDia / 3);
export const porConexion = (libres: number): number => Math.max(1, Math.floor(libres / 4));
export const porConexionDeCuentas = (deCuentas: number): number => Math.max(1, Math.floor(deCuentas / 10));
export function partesDelDia(porDia: number, modo: ModoDelCorreo): Record<ParteDelDia, number> {
  const [libres, aparatos] = [modo === "todos" ? paraCualquiera(porDia) : 0, paraAparatos(porDia)];
  return { libres, cuentas: porDia - libres - aparatos, aparatos };
}
/** De la parte de los aparatos, pasada la mitad: cuántos por buzón en el día. */
export const RESERVA_POR_BUZON = 2;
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
const ETIQUETA_DE_LA_MARCA = "tinkazo/llave/aparato-de-correo/v1";

/** Quien firma con una clave propia, derivada de `SESION_SECRETO` con su etiqueta. */
async function firmante(etiqueta: string, secreto: string): Promise<(partes: Array<string | number>) => Promise<string>> {
  const clave = async (bruta: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey("raw", bruta, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derivada = await clave(new Uint8Array(await crypto.subtle.sign("HMAC", await clave(texto.encode(secreto)), texto.encode(etiqueta))));
  return async (partes) => hex(await crypto.subtle.sign("HMAC", derivada, texto.encode(JSON.stringify(partes))));
}

/** De quién y de dónde es un código: la huella del correo, el resumen de la ventana y para qué se pidió. */
export interface LugarDelCodigo {
  huella: string;
  ventana: string;
  para: ParaQue;
}

/** El lugar de un código, con su resumen si el código ya se sabe. */
export async function resumir(p: { huella: string; ventana: string; para: ParaQue; codigo: string }, secreto: string): Promise<{ lugar: LugarDelCodigo; resumen: string }> {
  const firmar = await firmante(ETIQUETA, secreto);
  return { lugar: { huella: p.huella, ventana: await firmar(["ventana", p.ventana]), para: p.para }, resumen: await firmar(["codigo", p.huella, p.ventana, p.para, p.codigo]) };
}

/** Sin cortar en la primera diferencia. */
function iguales(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- la marca del aparato ----------

/**
 * La marca que se lleva un aparato al entrar con un código: hasta cuándo vale y su HMAC, atado a la cuenta y al correo con que entró. Acá no
 * se guarda nada. Solo sirve para pedir códigos sin esperar por los que pidan otros a su nombre: no abre ninguna cuenta. Si el buzón pasa a
 * otra persona (`formas-a-mano.ts`), ese correo abre otra cuenta y la marca de antes deja de valer.
 */
export async function marcaDelAparato(cuenta: string, huella: string, ahora: number, secreto: string): Promise<string> {
  const vence = ahora + MARCA_VIVE_MS;
  return `${vence}.${await (await firmante(ETIQUETA_DE_LA_MARCA, secreto))([cuenta, huella, vence])}`;
}

export async function marcaVale(marca: string, cuenta: string, huella: string, ahora: number, secreto: string): Promise<boolean> {
  const [vence = "", mac = ""] = marca.split(".");
  return iguales(mac, await (await firmante(ETIQUETA_DE_LA_MARCA, secreto))([cuenta, huella, Number(vence)])) && Number(vence) > ahora;
}

// ---------- los que esperan ----------

const TABLAS = [
  "CREATE TABLE IF NOT EXISTS codigos_de_correo (id INTEGER PRIMARY KEY AUTOINCREMENT, huella TEXT NOT NULL, ventana TEXT NOT NULL, para TEXT NOT NULL, resumen TEXT NOT NULL, buzon TEXT NOT NULL, grupo TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, usado INTEGER NOT NULL DEFAULT 0, no_salio INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_huella ON codigos_de_correo (huella, creado)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_buzon ON codigos_de_correo (buzon, creado)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_creado ON codigos_de_correo (creado)",
  // Cuántos van en el día (UTC) por cada clave. Solo resúmenes con clave.
  "CREATE TABLE IF NOT EXISTS frenos_de_correo (clave TEXT NOT NULL, dia TEXT NOT NULL, van INTEGER NOT NULL, PRIMARY KEY (clave, dia))",
];
export const crearTablaDeCodigos = (sql: Sql): void => TABLAS.forEach((t) => void sql.exec(t));

/** El `grupo` de un pedido que trae la marca de su aparato: todos los de una persona cuentan juntos. */
export const CON_MARCA = "aparato";
/** A qué buzón va (la huella de `buzonDeLosTopes`), desde qué conexión se pidió (o `CON_MARCA`) y de qué red es (`redDeFreno`). */
export interface QuienPide {
  buzon: string;
  grupo: string;
  red: string;
}
/** De qué parte del día sale: la de cualquiera, la de solo cuentas o la de los aparatos con su marca. */
export type ParteDelDia = "libres" | "cuentas" | "aparatos";
/** Uno anotado (`ultimo`: con él se acabó esa parte), desde cuándo se puede pedir otro, o qué se llenó por hoy. */
export type Anotado = { id: number; vence: number; parte: ParteDelDia; ultimo: boolean } | { espera: number } | { lleno: "buzon" | "conexion" | "dia" | "aparatos" };

/**
 * Lo que dice un código al mirarlo. `usado` es el bueno, que ya sirvió a esa hora: solo vale para repetir el mismo pedido. `conFallos`: ese
 * día ya se probaron muchos equivocados. `llegoAlTope`: con este se llegó a los del día.
 */
export type CodigoMirado = { tipo: "bien"; id: number; vence: number; conFallos: boolean } | { tipo: "usado"; id: number; vence: number; cuando: number } | { tipo: RazonDeCodigo; llegoAlTope?: boolean };

/** Todo síncrono: se llama adentro del tramo que escribe. */
export class Codigos {
  constructor(private readonly sql: Sql) {}

  private van(clave: string, dia: string): number {
    return Number(this.sql.exec("SELECT van FROM frenos_de_correo WHERE clave = ? AND dia = ?", clave, dia).toArray()[0]?.van ?? 0);
  }

  /** Cuántos se pidieron hoy de cada parte del día. */
  pedidosDeHoy(ahora: number): Record<ParteDelDia, number> {
    const dia = diaUtc(ahora);
    return { libres: this.van("dia:libres", dia), cuentas: this.van("dia:cuentas", dia), aparatos: this.van("dia:aparatos", dia) };
  }

  /** Anota uno nuevo, con todos los topes. No mira ninguna cuenta, y cuenta lo que se pide, salga o no salga el correo. */
  anotar(lugar: LugarDelCodigo, resumen: string, q: QuienPide, partes: Record<ParteDelDia, number>, ahora: number): Anotado {
    this.sql.exec("DELETE FROM codigos_de_correo WHERE creado <= ?", ahora - HORA_MS);
    const dia = diaUtc(ahora);
    this.sql.exec("DELETE FROM frenos_de_correo WHERE dia < ?", dia);
    const conMarca = q.grupo === CON_MARCA;
    const clave = {
      suyo: `suyo:${lugar.para}:${q.buzon}:${q.grupo}`,
      buzon: `buzon:${q.buzon}`,
      // Por la red entera: si no, cada bloque de una misma IPv6 sería una conexión nueva.
      red: `red:${q.buzon}:${q.red}`,
      conexion: `conexion:${q.red}`,
      conexionDeCuentas: `conexion-cuentas:${q.red}`,
      aparatos: `aparatos:${q.buzon}`,
    };
    const van = this.pedidosDeHoy(ahora);
    const vanDelBuzon = this.van(clave.buzon, dia);
    if (!conMarca && vanDelBuzon >= TECHO_POR_BUZON_Y_DIA) return { lleno: "buzon" };
    if (conMarca && (van.aparatos >= partes.aparatos || (van.aparatos * 2 >= partes.aparatos && this.van(clave.aparatos, dia) >= RESERVA_POR_BUZON))) return { lleno: "aparatos" };
    const nueva = !conMarca && this.van(clave.red, dia) < CODIGOS_DE_UNA_RED_NUEVA;

    // Los de un aparato con su marca y los demás no se cuentan entre sí: ni la frenan, ni se nota desde afuera que ella pidió.
    const delBuzon = this.sql.exec("SELECT creado, grupo, para FROM codigos_de_correo WHERE buzon = ? ORDER BY creado DESC", q.buzon).toArray().filter((f) => (f.grupo === CON_MARCA) === conMarca);
    const suyos = delBuzon.filter((f) => f.grupo === q.grupo && f.para === lugar.para);
    const desde = (filas: typeof delBuzon, cual: number, ms: number): number => Number(filas[cual]?.creado ?? -Infinity) + ms;
    const deLaHora = desde(delBuzon, CODIGOS_POR_HORA - 1, HORA_MS);
    const porTurno = !conMarca && (vanDelBuzon >= CODIGOS_POR_BUZON_Y_DIA || (nueva && deLaHora > ahora));
    // Los turnos van con el reloj, y cada uno da uno solo. Los de una red nueva no los gasta quien ya pidió.
    const cada = nueva ? TURNO_DE_UNA_NUEVA_MS : TURNO_DE_LAS_DEMAS_MS;
    const turno = Math.floor(ahora / cada);
    const claveDelTurno = `turno:${cada}:${turno}:${q.buzon}`;
    const espera = Math.max(
      desde(suyos, 0, ESPERA_ENTRE_CODIGOS_MS),
      desde(suyos, CODIGOS_POR_HORA - 1, HORA_MS),
      this.van(clave.suyo, dia) >= CODIGOS_SEGUIDOS_POR_CONEXION ? desde(suyos, 0, HORA_MS) : -Infinity,
      conMarca ? -Infinity : desde(delBuzon, 0, ESPERA_ENTRE_CODIGOS_MS),
      conMarca || porTurno ? -Infinity : deLaHora,
      porTurno && this.van(claveDelTurno, dia) > 0 ? (turno + 1) * cada : -Infinity,
    );
    if (espera > ahora) return { espera };

    const libre = van.libres < partes.libres && this.van(clave.conexion, dia) < porConexion(partes.libres);
    const parte: ParteDelDia = conMarca ? "aparatos" : libre ? "libres" : "cuentas";
    if (parte === "cuentas" && van.cuentas >= partes.cuentas) return { lleno: "dia" };
    if (parte === "cuentas" && this.van(clave.conexionDeCuentas, dia) >= porConexionDeCuentas(partes.cuentas)) return { lleno: "conexion" };
    const suyas = conMarca ? [clave.aparatos] : [clave.buzon, clave.red, libre ? clave.conexion : clave.conexionDeCuentas];
    for (const c of [`dia:${parte}`, clave.suyo, ...suyas, ...(porTurno ? [claveDelTurno] : [])]) this.sumar(c, dia);
    const vence = ahora + CODIGO_VIVE_MS;
    this.sql.exec("INSERT INTO codigos_de_correo (huella, ventana, para, resumen, buzon, grupo, creado, vence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", lugar.huella, lugar.ventana, lugar.para, resumen, q.buzon, q.grupo, ahora, vence);
    return { id: Number(this.sql.exec("SELECT MAX(id) AS id FROM codigos_de_correo").toArray()[0]?.id), vence, parte, ultimo: van[parte] + 1 === partes[parte] };
  }

  private sumar(clave: string, dia: string): void {
    this.sql.exec("INSERT INTO frenos_de_correo (clave, dia, van) VALUES (?, ?, 1) ON CONFLICT(clave, dia) DO UPDATE SET van = van + 1", clave, dia);
  }

  /**
   * Uno que no salió: el pedido cuenta igual (si no, un correo que siempre falla gastaría los de todos) y su código no sirve. El anterior,
   * que sí llegó, sigue sirviendo. A quien prueba números le contesta lo mismo que cualquier otro.
   */
  noSalio(id: number): void {
    this.sql.exec("UPDATE codigos_de_correo SET no_salio = 1 WHERE id = ?", id);
  }

  /**
   * Mira los de ese lugar: vale el último que salió. Uno equivocado gasta un intento del último que se pidió, haya salido o no, y uno de un
   * correo anterior, que llegó tarde, no gasta ninguno.
   */
  mirar(lugar: LugarDelCodigo, resumen: string, ahora: number): CodigoMirado {
    const filas = this.sql
      .exec("SELECT id, resumen, buzon, grupo, vence, intentos, usado, no_salio FROM codigos_de_correo WHERE huella = ? AND ventana = ? AND para = ? AND vence > ? ORDER BY id DESC", lugar.huella, lugar.ventana, lugar.para, ahora)
      .toArray();
    const ultima = filas[0];
    if (!ultima) return { tipo: "vencido" };
    const salieron = filas.filter((f) => Number(f.no_salio) === 0);
    const vale = salieron[0];
    const dia = diaUtc(ahora);
    const fallos = `fallos:${ultima.buzon}`;
    const seCuentan = ultima.grupo !== CON_MARCA;
    const conFallos = (): boolean => seCuentan && this.van(fallos, dia) >= FALLOS_POR_BUZON_Y_DIA;
    const aguanta = (): number => (conFallos() ? 1 : INTENTOS_POR_CODIGO);
    const intentos = Number(ultima.intentos);
    if (vale && iguales(String(vale.resumen), resumen)) {
      const cual = { id: Number(vale.id), vence: Number(vale.vence) };
      if (Number(vale.usado) !== 0) return { tipo: "usado", ...cual, cuando: Number(vale.usado) };
      return Math.max(intentos, Number(vale.intentos)) >= aguanta() ? { tipo: "muchos" } : { tipo: "bien", ...cual, conFallos: conFallos() };
    }
    if (Number(ultima.usado) !== 0) return { tipo: "vencido" };
    if (intentos >= aguanta()) return { tipo: "muchos" };
    if (salieron.some((f) => iguales(String(f.resumen), resumen))) return { tipo: "vencido" };
    this.sql.exec("UPDATE codigos_de_correo SET intentos = intentos + 1 WHERE id = ?", Number(ultima.id));
    if (seCuentan) this.sumar(fallos, dia);
    return { tipo: intentos + 1 >= aguanta() ? "muchos" : "equivocado", llegoAlTope: seCuentan && this.van(fallos, dia) === FALLOS_POR_BUZON_Y_DIA };
  }

  gastar(id: number, ahora: number): void {
    this.sql.exec("UPDATE codigos_de_correo SET usado = ? WHERE id = ?", ahora, id);
  }
}

// ---------- los correos del día ----------

const AJUSTE_HOY = "correo_codigos_hoy";
interface Hoy {
  dia: string;
  intentados: number;
  /** De esos, los que fueron a un correo sin cuenta. */
  nuevos: number;
  /** Se acabó la cuota de envío, y lo dijo uno que salía para cualquiera o desde un aparato con su marca. */
  cuota: boolean;
  /** Lo mismo, dicho por uno de solo cuentas: no se contesta, porque diría que ese correo tenía una. */
  cuotaCallada: boolean;
}

/** Los correos de hoy (UTC) que se mandaron de verdad y si se acabó la cuota de envío, para quien opera. Los topes no miran esto. */
export class CorreosDeHoy {
  constructor(private readonly cupos: Pick<Cupos, "ajuste" | "fijarAjuste">) {}

  leer(ahora: number): Hoy {
    const dia = diaUtc(ahora);
    const cifra = (x: unknown): number => (Number.isSafeInteger(x) ? (x as number) : 0);
    try {
      const o = JSON.parse(this.cupos.ajuste(AJUSTE_HOY) ?? "null") as Partial<Hoy> | null;
      if (o?.dia === dia) return { dia, intentados: cifra(o.intentados), nuevos: cifra(o.nuevos), cuota: o.cuota === true, cuotaCallada: o.cuotaCallada === true };
    } catch {
      // Lo que no se entiende es un día nuevo.
    }
    return { dia, intentados: 0, nuevos: 0, cuota: false, cuotaCallada: false };
  }

  contar(ahora: number, sinCuenta = false): void {
    const h = this.leer(ahora);
    this.cupos.fijarAjuste(AJUSTE_HOY, JSON.stringify({ ...h, intentados: h.intentados + 1, nuevos: h.nuevos + (sinCuenta ? 1 : 0) }), ahora);
  }

  seAcabo(ahora: number, callada: boolean): void {
    this.cupos.fijarAjuste(AJUSTE_HOY, JSON.stringify({ ...this.leer(ahora), ...(callada ? { cuotaCallada: true } : { cuota: true }) }), ahora);
  }
}

// ---------- lo que dicen los correos ----------

const PALABRAS = {
  es: { asunto: "Tu código", perdida: "Es para marcar un aparato como perdido.", vence: "Vence en 10 minutos.", nadie: "No se lo des a nadie, tampoco a alguien que diga ser de Tinkazo.", ajeno: "Si no lo pediste, no hagas nada." },
  en: { asunto: "Your code", perdida: "It is to mark a device as lost.", vence: "It expires in 10 minutes.", nadie: "Do not give it to anyone, not even someone who says they are from Tinkazo.", ajeno: "If you did not ask for it, do nothing." },
} as const;
const NUMERO = "font-size:44px;line-height:1.1;font-weight:900;letter-spacing:0.04em;white-space:nowrap;margin:4px 0 18px;";

/**
 * El correo del código, en un idioma: el número en grande, cuánto vale y nada que tocar. Lo puede haber pedido otra persona en su propia
 * ventana, y ahí ese código sirve: por eso dice que no se le da a nadie, y para qué es si no es para entrar.
 */
export function textoDelCodigo(idioma: IdiomaDelCodigo, codigo: string, para: ParaQue): ContenidoDelCorreo {
  const p = PALABRAS[idioma];
  const numero = `${codigo.slice(0, 3)} ${codigo.slice(3)}`;
  const asunto = `${p.asunto}: ${numero}`;
  const uso = para === "perdida" ? [p.perdida] : [];
  const lineas = [...uso, p.vence, p.nadie];
  const cuerpo = carta(idioma, [`<p style="${PARRAFO}">${p.asunto}</p>`, `<p style="${NUMERO}">${numero}</p>`, ...lineas.map((l) => `<p style="${PARRAFO}">${l}</p>`), `<p class="k" style="font-size:15px;line-height:1.5;margin:0 0 14px;color:#4b4437;">${p.ajeno}</p>`]);
  return { asunto, texto: [asunto, ...lineas, p.ajeno].join("\n\n"), html: paginaHtml(idioma, asunto, [cuerpo]) };
}

const UNION = {
  es: { asunto: "Tu cuenta tiene otra forma de entrar", lineas: ["Hola.", "Desde ahora entrás a tu cuenta de Tinkazo con este correo de dos formas: con Google o con un código.", "Si fuiste vos, no tenés que hacer nada.", "Si no fuiste vos, respondé este correo y te ayudamos."] },
  en: { asunto: "Your account has another way to sign in", lineas: ["Hi.", "From now on you can sign in to your Tinkazo account with this email in two ways: with Google or with a code.", "If this was you, there is nothing else to do.", "If this wasn't you, reply to this email and we will help you."] },
} as const;

/** Ese día ya se probaron muchos códigos equivocados con ese correo: al llegar al tope, y si después alguien entra con uno. */
const PRUEBAN = {
  es: { asunto: "Están probando códigos con tu correo", lineas: ["Hola.", "Hoy alguien probó muchos códigos equivocados para entrar a tu cuenta de Tinkazo.", "No tenés que hacer nada. No le des tus códigos a nadie."] },
  en: { asunto: "Someone is trying codes with your email", lineas: ["Hi.", "Today someone tried many wrong codes to sign in to your Tinkazo account.", "There is nothing you need to do. Do not give your codes to anyone."] },
} as const;
const ENTRARON = {
  es: { asunto: "Entraron a tu cuenta con un código", lineas: ["Hola.", "Recién entraron a tu cuenta de Tinkazo con un código, un día en que se probaron muchos equivocados.", "Si fuiste vos, no tenés que hacer nada.", "Si no fuiste vos, respondé este correo y te ayudamos."] },
  en: { asunto: "Someone signed in to your account with a code", lineas: ["Hi.", "Someone just signed in to your Tinkazo account with a code, on a day when many wrong ones were tried.", "If this was you, there is nothing else to do.", "If this wasn't you, reply to this email and we will help you."] },
} as const;

type Aviso = Record<IdiomaDelCodigo, { asunto: string; lineas: readonly string[] }>;
/** Un aviso, en los dos idiomas. */
function textoDelAviso(a: Aviso): ContenidoDelCorreo {
  const asunto = `${a.es.asunto} / ${a.en.asunto}`;
  const una = (i: IdiomaDelCodigo) => carta(i, a[i].lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`), i === "en");
  return { asunto, texto: [...a.es.lineas, "", "------", "", ...a.en.lineas].join("\n"), html: paginaHtml("es", asunto, [una("es"), una("en")]) };
}
/** Los avisos que salen de acá: se sumó otra forma de entrar, se prueban códigos con ese correo, o alguien entró un día así. */
export const AVISOS = { union: textoDelAviso(UNION), prueban: textoDelAviso(PRUEBAN), entraron: textoDelAviso(ENTRARON) } as const;
