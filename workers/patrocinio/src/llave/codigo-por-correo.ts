/**
 * El código de 6 números para entrar con el correo (issue 854): cuándo está prendido, los códigos que esperan, los correos del día y
 * lo que dice cada correo. Las rutas están en `rutas-correo.ts`.
 *
 * De un código se guarda solo un resumen, un HMAC con una clave derivada de `SESION_SECRETO`, atado al correo, a la ventana que lo
 * pidió y a para qué se pidió. Nunca el código, el correo ni el número de la ventana. Vive 10 minutos, sirve una vez y aguanta 5
 * intentos. La fila queda una hora, para contar cuántos se pidieron, y se borra al pedir el siguiente.
 */
import type { IdiomaDelCodigo, ParaQue, RazonDeCodigo } from "../../../../src/llave/contrato-correo";
import type { Cupos, Sql } from "../cupos";
import { type ContenidoDelCorreo, type Mensajero, PARRAFO, carta, esCorreo, escaparHtml, esEnlaceDeCorreo, mensajeroDeCloudflare, paginaHtml } from "../correo-bienvenida";
import { diaUtc } from "./freno-de-grupo";

export const CODIGO_VIVE_MS = 10 * 60_000;
export const ESPERA_ENTRE_CODIGOS_MS = 30_000;
export const CODIGOS_POR_HORA = 5;
export const INTENTOS_POR_CODIGO = 5;
const HORA_MS = 3_600_000;

/**
 * Cuántos correos salen por día (UTC) desde acá si `CORREO_PROPIO_DIA` no dice otra cosa. Es una parte apartada: la cuota diaria del
 * envío es una sola para la cuenta, con el aviso a quien gana una campaña y con la bienvenida.
 */
export const CODIGOS_POR_DIA = 100;
const TECHO_POR_DIA = 1_000;

export interface EnvCorreoPropio {
  /** Solo el `1` exacto lo prende, y con la llave prendida, el enlace de envío y el remitente. */
  CORREO_PROPIO?: string;
  /** Los correos por día, de 1 a 1.000. */
  CORREO_PROPIO_DIA?: string;
  CORREO?: unknown;
  CORREO_DE?: string;
}

/** Quien manda los códigos, o null con el correo propio apagado o sin lo que necesita para salir. */
export function mensajeroDelCodigo(env: EnvCorreoPropio): Mensajero | null {
  const de = (env.CORREO_DE ?? "").trim();
  return env.CORREO_PROPIO === "1" && esEnlaceDeCorreo(env.CORREO) && esCorreo(de) ? mensajeroDeCloudflare(env.CORREO, de) : null;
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

const TABLA = [
  "CREATE TABLE IF NOT EXISTS codigos_de_correo (id INTEGER PRIMARY KEY AUTOINCREMENT, huella TEXT NOT NULL, ventana TEXT NOT NULL, para TEXT NOT NULL, resumen TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, usado INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_huella ON codigos_de_correo (huella, creado)",
  "CREATE INDEX IF NOT EXISTS codigos_de_correo_creado ON codigos_de_correo (creado)",
];
export const crearTablaDeCodigos = (sql: Sql): void => TABLA.forEach((t) => void sql.exec(t));

/** Lo que dice un código al mirarlo. `usado` es el bueno, que ya sirvió: solo vale para repetir el mismo pedido de perdida. */
export type CodigoMirado = { tipo: "bien" | "usado"; id: number; vence: number } | { tipo: RazonDeCodigo };

/** Todo síncrono: se llama adentro del tramo que escribe. */
export class Codigos {
  constructor(private readonly sql: Sql) {}

  /** Anota uno nuevo, o dice desde cuándo se puede pedir otro para ese correo. */
  anotar(lugar: LugarDelCodigo, resumen: string, ahora: number): { id: number; vence: number } | { espera: number } {
    this.sql.exec("DELETE FROM codigos_de_correo WHERE creado <= ?", ahora - HORA_MS);
    const creados = this.sql.exec("SELECT creado FROM codigos_de_correo WHERE huella = ? ORDER BY creado DESC", lugar.huella).toArray().map((f) => Number(f.creado));
    const seguido = (creados[0] ?? -Infinity) + ESPERA_ENTRE_CODIGOS_MS;
    const porHora = (creados[CODIGOS_POR_HORA - 1] ?? -Infinity) + HORA_MS;
    const espera = Math.max(seguido, porHora);
    if (espera > ahora) return { espera };
    const vence = ahora + CODIGO_VIVE_MS;
    this.sql.exec("INSERT INTO codigos_de_correo (huella, ventana, para, resumen, creado, vence) VALUES (?, ?, ?, ?, ?, ?)", lugar.huella, lugar.ventana, lugar.para, resumen, ahora, vence);
    return { id: Number(this.sql.exec("SELECT MAX(id) AS id FROM codigos_de_correo").toArray()[0]?.id), vence };
  }

  /** Uno que no llegó a salir: no cuenta, y se puede pedir otro enseguida. */
  olvidar(id: number): void {
    this.sql.exec("DELETE FROM codigos_de_correo WHERE id = ?", id);
  }

  /** Mira el último de ese lugar. Uno equivocado gasta un intento. */
  mirar(lugar: LugarDelCodigo, resumen: string, ahora: number): CodigoMirado {
    const f = this.sql.exec("SELECT id, resumen, vence, intentos, usado FROM codigos_de_correo WHERE huella = ? AND ventana = ? AND para = ? ORDER BY id DESC LIMIT 1", lugar.huella, lugar.ventana, lugar.para).toArray()[0];
    if (!f || Number(f.vence) <= ahora) return { tipo: "vencido" };
    const id = Number(f.id);
    const vence = Number(f.vence);
    const bueno = iguales(String(f.resumen), resumen);
    if (Number(f.usado) !== 0) return bueno ? { tipo: "usado", id, vence } : { tipo: "vencido" };
    const intentos = Number(f.intentos);
    if (intentos >= INTENTOS_POR_CODIGO) return { tipo: "muchos" };
    if (bueno) return { tipo: "bien", id, vence };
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
  cuota: boolean;
}

/** Los correos de hoy (UTC): cuántos se intentaron y si se acabó la cuota de envío. Solo cifras. */
export class CorreosDeHoy {
  constructor(private readonly cupos: Pick<Cupos, "ajuste" | "fijarAjuste">) {}

  leer(ahora: number): Hoy {
    const dia = diaUtc(ahora);
    try {
      const o = JSON.parse(this.cupos.ajuste(AJUSTE_HOY) ?? "null") as Partial<Hoy> | null;
      if (o?.dia === dia && Number.isSafeInteger(o.intentados)) return { dia, intentados: o.intentados as number, cuota: o.cuota === true };
    } catch {
      // Lo que no se entiende es un día nuevo.
    }
    return { dia, intentados: 0, cuota: false };
  }

  contar(ahora: number): void {
    const h = this.leer(ahora);
    this.cupos.fijarAjuste(AJUSTE_HOY, JSON.stringify({ ...h, intentados: h.intentados + 1 }), ahora);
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
