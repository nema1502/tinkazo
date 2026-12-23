/**
 * El aviso por correo a quien gana, sin Cloudflare y sin red propia: lo usan `index.ts` y las pruebas en Node.
 *
 * Qué hace: para cada cuenta ganadora que la sala reservó, busca su correo en el proveedor de cuentas, arma un correo corto
 * y lo manda con el enlace de envío del Worker. Qué no hace: no guarda el correo ni el nombre en ningún lado, no los
 * escribe en el registro ni en un error y no los devuelve en ninguna respuesta. Lo único que la sala guarda es la marca de
 * que a esa cuenta ya se le intentó avisar (`reservarAvisosPorCorreo`, en `campana.ts`).
 *
 * Todo lo que falla (la búsqueda, el envío) se traga y deja solo un código fijo en el registro: quien gana se entera igual
 * por su celular, por la pantalla y por el aviso del stand.
 */
import { POLLAR_SERVIDOR, haciaServidorFijo } from "../../patrocinio/src/servidores";
import type { Fetch } from "../../patrocinio/src/servidores";
import { SITIO, esCuentaValida } from "./logica";

export type IdiomaDelCorreo = "es" | "en";
export type Registrar = (evento: string, datos?: Record<string, string | number>) => void;
/** Un pedido al proveedor de cuentas, con la llave ya puesta. Devuelve la respuesta tal cual, o lanza. */
export type Llamar = (ruta: string) => Promise<Response>;

/** Lo que se manda: el asunto, el texto plano y la misma carta en HTML. */
export interface ContenidoDelCorreo {
  asunto: string;
  texto: string;
  html: string;
}

/** Lo que hace falta para mandar un correo. La implementación real habla con el enlace de envío del Worker. */
export interface Mensajero {
  mandar: (para: string, contenido: ContenidoDelCorreo) => Promise<boolean>;
}

/** El enlace de envío de Cloudflare (`[[send_email]]`), con la forma que usa este Worker. */
export interface EnlaceDeCorreo {
  send(mensaje: {
    to: string;
    from: { email: string; name: string };
    subject: string;
    text: string;
    html: string;
    replyTo?: string;
  }): Promise<unknown>;
}

/** Las variables del Worker que deciden si el correo está prendido. */
export interface VariablesDeCorreo {
  CORREO?: EnlaceDeCorreo;
  CORREO_DE?: string;
  CORREO_GANADORAS?: string;
  POLLAR_SECRETO?: string;
  /** Qué versión del correo a quien gana se manda a todas. Solo "2" elige la B (ver `versionDelCorreo`). */
  CORREO_VERSION?: string;
  /** Con "1" la sala acepta la marca de correo confirmado del celular (ver `marcaDeCorreoPrendida`). Nace apagada. */
  CORREO_MARCA?: string;
}

/** Lo que se sabe de una cuenta ganadora para escribirle: solo para armar el correo, nunca se guarda. */
export interface DatosDeLaPersona {
  correo: string;
  nombre: string | null;
  idioma: IdiomaDelCorreo;
}

/** Una cuenta que la sala reservó para avisar, con su puesto (el premio que le toca si los montos son distintos). */
export interface CuentaParaAvisar {
  cuenta: string;
  puesto: number;
  /** Su correo salió con la versión B: la cuenta quedó protegida y el correo es el de la sesión. Sin esto, la versión A. */
  confirmo?: boolean;
}

/** Lo que la sala le da al Worker para avisar: las cuentas reservadas y lo que dice la campaña firmada. */
export interface AvisoDeLaSala {
  cuentas: CuentaParaAvisar[];
  empresa: string;
  /** Los montos de los premios en unidades de siete decimales, como los firmó la empresa. */
  premios: string[];
}

/** Quién manda y a quién se le contesta. El remitente es una dirección del dominio habilitado para el envío. */
const NOMBRE_DEL_REMITENTE = "Tinkazo";
const RESPONDER_A = "hola@tinkazo.app";
/** Cuánto se espera al proveedor de cuentas, y cuánto de su respuesta se acepta. */
export const ESPERA_BUSQUEDA_MS = 6_000;
/**
 * Los topes del aviso entero. Cloudflare corta lo que sigue a la respuesta unos 30 segundos después de cerrarla: ninguna
 * cuenta nueva empieza pasado el presupuesto, y cada cuenta tiene su propio tope para que una sola lenta no frene a todas.
 */
export const PRESUPUESTO_DEL_AVISO_MS = 10_000;
export const TOPE_POR_CUENTA_MS = 10_000;
export const CUENTAS_A_LA_VEZ = 5;
const MAX_RESPUESTA = 400_000;
const MAX_EMPRESA = 60;
const MAX_NOMBRE = 40;
/** El campo de la fila del proveedor que trae la billetera principal de la persona. */
const CAMPO_DE_BILLETERA = "wallet_public_key";
/** El campo con todas las billeteras de la persona, y las cadenas que nombra el proveedor (una de otra cadena no cuenta). */
const CAMPO_DE_BILLETERAS = "wallets";
const OTRAS_CADENAS = ["SOLANA", "POLYGON", "ETHEREUM", "BASE", "ARBITRUM"];

/** Una dirección con forma de correo, sin espacios, comas, comillas ni signos que armen otro destinatario o una cabecera. */
const ES_CORREO =
  /^[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/u;

export function esCorreo(x: unknown): x is string {
  if (typeof x !== "string" || x.length > 254 || !ES_CORREO.test(x)) return false;
  // Sin punto al principio ni al final de la parte local, y sin dos puntos seguidos: no son direcciones que se entreguen.
  const local = x.slice(0, x.indexOf("@"));
  return !local.startsWith(".") && !local.endsWith(".") && !x.includes("..");
}

/** El correo está prendido solo con el interruptor en "1", el enlace de envío, un remitente válido y la llave del proveedor. */
export function correoPrendido(env: VariablesDeCorreo): boolean {
  if (env.CORREO_GANADORAS !== "1") return false;
  if (!env.CORREO || typeof env.CORREO.send !== "function") return false;
  if (!esCorreo(env.CORREO_DE)) return false;
  return typeof env.POLLAR_SECRETO === "string" && env.POLLAR_SECRETO.trim().length >= 16;
}

/**
 * Deja un texto de una sola línea y sin nada que no se vea: los controles y los separadores de línea pasan a espacio, los
 * invisibles y los que cambian el sentido de lectura se quitan, y los espacios se juntan. Con tope de largo.
 */
export function limpiarTexto(x: unknown, maximo: number): string {
  if (typeof x !== "string") return "";
  const limpio = x
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\p{Cf}\p{Co}\p{Cs}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return Array.from(limpio).slice(0, maximo).join("").trim();
}

/** El texto listo para ir dentro de HTML. */
export function escaparHtml(x: string): string {
  return x
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

/** La entrada de quien ganó, la misma de Recibir mi premio del celular. No lleva sala, pase ni clave, y no depende de la sala. */
export function enlaceDeRecibir(red: "mainnet" | "testnet"): string {
  return `${SITIO}/?red=${red === "mainnet" ? "oficial" : "prueba"}&premio=1`;
}

/** Un `fetch` que solo llega al proveedor de cuentas, con la llave en la cabecera, con tope de tiempo y de tamaño. */
export function llamarAlProveedor(secreto: string, f: Fetch, esperaMs: number = ESPERA_BUSQUEDA_MS): Llamar {
  const haciaElServidor = haciaServidorFijo(POLLAR_SERVIDOR, f);
  return async (ruta) => {
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), esperaMs);
    try {
      const cabeceras = new Headers({ Accept: "application/json" });
      cabeceras.set("x-pollar-api-key", secreto.trim());
      const res = await haciaElServidor(ruta, { method: "GET", headers: cabeceras, signal: control.signal });
      const texto = await res.text();
      if (texto.length > MAX_RESPUESTA) throw new Error("largo");
      return new Response(texto, { status: res.status });
    } finally {
      clearTimeout(temporizador);
    }
  };
}

/** El idioma de una fila: español salvo que diga inglés de forma clara en alguno de los campos de idioma que conoce. */
function idiomaDe(fila: Record<string, unknown>): IdiomaDelCorreo {
  for (const campo of ["language", "locale", "lang"]) {
    const valor = fila[campo];
    if (typeof valor === "string" && /^en(?:[-_][A-Za-z]{2,4})?$/iu.test(valor.trim())) return "en";
  }
  return "es";
}

/** Si una billetera de la lista de la fila (texto u objeto) es, entera, esta cuenta de Stellar. */
function esBilleteraDeLaCuenta(billetera: unknown, cuenta: string): boolean {
  if (typeof billetera === "string") return billetera === cuenta;
  if (typeof billetera !== "object" || billetera === null) return false;
  const o = billetera as Record<string, unknown>;
  if (o.chain !== undefined && String(o.chain).toUpperCase() !== "STELLAR") return false;
  if (o.network !== undefined && OTRAS_CADENAS.includes(String(o.network).trim().toUpperCase())) return false;
  return [o.publicKey, o.public_key, o.address].includes(cuenta);
}

/**
 * Si la fila es de esta cuenta: su billetera principal es exactamente la cuenta, o una de sus billeteras de Stellar lo es.
 * La principal puede ser de otra cadena, o no estar, mientras la de Stellar sí está en la lista.
 */
function esFilaDeLaCuenta(fila: Record<string, unknown>, cuenta: string): boolean {
  if (fila[CAMPO_DE_BILLETERA] === cuenta) return true;
  const billeteras = fila[CAMPO_DE_BILLETERAS];
  return Array.isArray(billeteras) && billeteras.slice(0, 20).some((b) => esBilleteraDeLaCuenta(b, cuenta));
}

/**
 * El correo de una cuenta ganadora, buscado por su cuenta en el proveedor. Se queda solo con la fila cuya billetera es
 * exactamente esa cuenta: la búsqueda también encuentra por un pedazo. Con cero filas exactas, con más de una, o sin un
 * correo con forma de correo, es `null`. Nunca lanza y nunca escribe lo que leyó: el registro lleva solo un código.
 */
export async function correoDeLaCuenta(
  cuenta: string,
  llamar: Llamar,
  registrar: Registrar = () => {},
): Promise<DatosDeLaPersona | null> {
  const sin = (codigo: string): null => {
    registrar("correo-busqueda", { codigo });
    return null;
  };
  if (!esCuentaValida(cuenta)) return sin("cuenta");
  let res: Response;
  let texto: string;
  try {
    res = await llamar(`/v3/users?q=${encodeURIComponent(cuenta)}&limit=200`);
    texto = await res.text();
  } catch {
    return sin("red");
  }
  if (res.status !== 200) return sin("estado");
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return sin("forma");
  }
  const raiz = cuerpo as { success?: unknown; code?: unknown; content?: { items?: unknown } } | null;
  const items = raiz?.content?.items;
  if (raiz?.success !== true || raiz.code !== "SERVER_SDK_USERS_LIST" || !Array.isArray(items)) return sin("forma");
  const filas = items.filter(
    (x): x is Record<string, unknown> => typeof x === "object" && x !== null && esFilaDeLaCuenta(x as Record<string, unknown>, cuenta),
  );
  if (filas.length === 0) return sin("sin-fila");
  const fila = filas[0];
  if (filas.length > 1 || !fila) return sin("filas-repetidas");
  const correo = fila.email;
  if (!esCorreo(correo)) return sin("sin-correo");
  const nombre = limpiarTexto(fila.first_name, MAX_NOMBRE);
  return { correo, nombre: nombre === "" ? null : nombre, idioma: idiomaDe(fila) };
}

/** Las palabras del correo, en los dos idiomas. Sin punto y coma, sin exclamaciones y sin palabras técnicas. */
const PALABRAS = {
  es: {
    asunto: "Ganaste el sorteo de {empresa}",
    saludo: "Hola {nombre}.",
    saludoSinNombre: "Hola.",
    ganaste: "Ganaste {premio} en el sorteo de {empresa}.",
    // Versión A, la que es cierta siempre: la cuenta reconoce el navegador y no el aparato, así que abrirlo desde otra
    // aplicación (la del correo, por ejemplo) no alcanza.
    pedido:
      "Para recibirlo, abrí este enlace en el mismo celular o compu, y en el mismo navegador, donde te anotaste. " +
      "Entrá con la misma cuenta de Google:",
    ayuda: "Si no podés abrirlo ahí, respondé este correo.",
    // Versión B, cierta solo si la cuenta quedó protegida y el correo es el de la sesión: otro aparato pide un código.
    pedidoConfirmado:
      "Para recibirlo, abrí este enlace desde cualquier celular o compu y entrá con la misma cuenta de Google con la que te anotaste:",
    ayudaConfirmado: "Si entrás desde otro lado, te llega un código a este correo para confirmar que sos vos.",
    boton: "Recibir tu premio",
    cierre: "Recibir tu premio es gratis. Tinkazo nunca te pide una contraseña ni un pago.",
    dinero: "{monto} dólares digitales",
    asuntoToma: "Tu campaña de {empresa} se abrió en otra compu",
    toma: "Tu campaña de {empresa} se abrió con tu cuenta en otra compu a las {hora}.",
    tomaSiNo: "Si fuiste vos, no hace falta hacer nada. Si no fuiste vos, respondé este correo.",
    cierreToma: "Tinkazo nunca te pide una contraseña ni un pago.",
  },
  en: {
    asunto: "You won the {empresa} draw",
    saludo: "Hi {nombre}.",
    saludoSinNombre: "Hi.",
    ganaste: "You won {premio} in the {empresa} draw.",
    pedido:
      "To receive it, open this link on the same phone or computer, and in the same browser, where you signed up. " +
      "Sign in with the same Google account:",
    ayuda: "If you can't open it there, reply to this email.",
    pedidoConfirmado:
      "To receive it, open this link on any phone or computer and sign in with the same Google account you signed up with:",
    ayudaConfirmado: "If it's a different one, a code will come to this email to confirm it's you.",
    boton: "Get your prize",
    cierre: "Receiving your prize is free. Tinkazo never asks you for a password or a payment.",
    dinero: "{monto} digital dollars",
    asuntoToma: "Your {empresa} campaign was opened on another computer",
    toma: "Your {empresa} campaign was opened with your account on another computer at {hora}.",
    tomaSiNo: "If it was you, there's nothing to do. If it wasn't you, reply to this email.",
    cierreToma: "Tinkazo never asks you for a password or a payment.",
  },
} as const;

/** Reemplaza cada `{clave}` por su valor. Con función, para que un `$` en el valor no se interprete. */
function llenar(plantilla: string, valores: Record<string, string>): string {
  return plantilla.replace(/\{(\w+)\}/gu, (marca, clave: string) => valores[clave] ?? marca);
}

/** Un monto en unidades de siete decimales, truncado a centavos, como lo escribe la pantalla de la campaña. */
function montoTexto(unidades: bigint, idioma: IdiomaDelCorreo): string {
  const entero = unidades / 10000000n;
  const centavos = (unidades % 10000000n) / 100000n;
  const numero = Number(entero) + Number(centavos) / 100;
  return new Intl.NumberFormat(idioma === "es" ? "es-BO" : "en-US", {
    minimumFractionDigits: centavos > 0n ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(numero);
}

/**
 * El premio que le toca a quien ganó, como texto: si todos los premios valen lo mismo, ese monto; si no, el de su puesto
 * (los premios van en el orden de los puestos). Sin un monto legible, un texto general que no promete una cifra.
 */
export function premioDelPuesto(premios: readonly string[], puesto: number, idioma: IdiomaDelCorreo): string {
  const montos: bigint[] = [];
  for (const premio of premios) {
    if (!/^\d{1,16}$/u.test(premio)) return idioma === "es" ? "tu premio" : "your prize";
    montos.push(BigInt(premio));
  }
  const primero = montos[0];
  if (primero === undefined) return idioma === "es" ? "tu premio" : "your prize";
  const igual = montos.every((monto) => monto === primero);
  const suyo = igual ? primero : (montos[puesto] ?? primero);
  return llenar(PALABRAS[idioma].dinero, { monto: montoTexto(suyo, idioma) });
}

/** Los datos que cambian de un correo a otro. El nombre y el premio son opcionales. */
export interface DatosDelTexto {
  nombre: string | null;
  premio: string;
  empresa: string;
  enlace: string;
  /**
   * La versión B del pedido y la ayuda: solo si se sabe que la cuenta quedó protegida y que el correo es el de la sesión. Sin
   * esto, o en falso, sale la versión A, que es cierta siempre.
   */
  confirmo?: boolean;
}

/** La versión del correo a quien gana que se manda a todas: solo el valor exacto "2" elige la B. Cualquier otro es la A. */
export function versionDelCorreo(env: { CORREO_VERSION?: string }): "1" | "2" {
  return env.CORREO_VERSION === "2" ? "2" : "1";
}

/**
 * Si el Worker acepta la marca de correo confirmado que manda el celular. Nace apagada: con "0" o sin la variable, la marca
 * se ignora y a cada cuenta le sale la versión que dice `CORREO_VERSION`. Además de "1" pide todo lo que pide el correo.
 */
export function marcaDeCorreoPrendida(env: VariablesDeCorreo): boolean {
  return env.CORREO_MARCA === "1" && correoPrendido(env);
}

/**
 * Cómo se ven los correos, igual que los del otro servicio (`workers/patrocinio/src/correo-bienvenida.ts`), que no comparte su código con
 * este. Todo va en cada etiqueta, porque muchos lectores borran la hoja de estilos: sin ella queda la carta clara, que se lee entera. La
 * hoja suma una sola cosa, los colores de la noche. No hay ninguna imagen: la marca es de letras y la tecla es un enlace con fondo.
 */
const NOCHE_DEL_CORREO =
  "@media (prefers-color-scheme: dark) { .t, .c, .e { color: #fff6e9 !important } .t { background: #171126 !important } " +
  ".c { background: #221a33 !important } .c { border-color: #0f0a1c !important } .m { background: #32264a !important } " +
  ".k { color: #d8cfe6 !important } .e { background: #322843 !important } }";
const PARRAFO = "font-size:17px;line-height:1.5;margin:0 0 16px;";
/** La única acción de la carta. */
const TECLA =
  "display:inline-block;padding:16px 20px 14px;background:#ff5cb3;color:#191919;border-bottom:6px solid #9c1f63;border-radius:16px;" +
  "font-size:18px;line-height:1.2;font-weight:900;text-align:center;text-decoration:none;";
/** La dirección escrita, para quien no puede tocar la tecla: se toca igual, y no va azul ni subrayada. */
const DIRECCION =
  "display:inline-block;padding:10px 14px;background:#f4ead9;color:#191919;border-radius:12px;font-weight:bold;text-decoration:none;word-break:break-all;";
const CHICO = "font-size:14px;line-height:1.5;margin:0 0 16px;";

/** La página entera de un correo: la marca arriba y lo que dice abajo. Lo que va adentro ya viene escapado. */
function paginaHtml(idioma: IdiomaDelCorreo, asunto: string, adentro: readonly string[]): string {
  return [
    "<!doctype html>",
    `<html lang="${idioma}">`,
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">',
    `<title>${escaparHtml(asunto)}</title>`,
    `<style>${NOCHE_DEL_CORREO}</style></head>`,
    '<body class="t" style="margin:0;padding:24px 14px;background:#fff6e9;font-family:Arial,Helvetica,sans-serif;color:#191919;">',
    '<div class="c" style="max-width:480px;margin:0 auto;background:#ffffff;color:#191919;border-bottom:8px solid #dccfb8;border-radius:24px;overflow:hidden;">',
    '<p class="m" style="margin:0;padding:15px 24px 14px;background:#171126;color:#fff6e9;font-size:26px;line-height:1.2;font-weight:900;letter-spacing:0.02em;">TINKA<span style="color:#ff5cb3;">ZO</span></p>',
    '<div style="padding:24px 24px 10px;">',
    ...adentro,
    "</div>",
    "</div>",
    "</body>",
    "</html>",
  ].join("\n");
}

/** El asunto, el texto plano y el HTML. El HTML lleva todo escapado, sin imágenes de afuera y sin nada que rastree. */
export function textoDelCorreo(idioma: IdiomaDelCorreo, datos: DatosDelTexto): ContenidoDelCorreo {
  const p = PALABRAS[idioma];
  const pedido = datos.confirmo === true ? p.pedidoConfirmado : p.pedido;
  const ayuda = datos.confirmo === true ? p.ayudaConfirmado : p.ayuda;
  const empresa = limpiarTexto(datos.empresa, MAX_EMPRESA) || NOMBRE_DEL_REMITENTE;
  const nombre = limpiarTexto(datos.nombre, MAX_NOMBRE);
  const premio = limpiarTexto(datos.premio, MAX_EMPRESA);
  const asunto = llenar(p.asunto, { empresa });
  const saludo = nombre === "" ? p.saludoSinNombre : llenar(p.saludo, { nombre });
  const ganaste = llenar(p.ganaste, { premio, empresa });
  const texto = [saludo, "", ganaste, "", pedido, datos.enlace, "", ayuda, "", p.cierre].join("\n");
  const enlace = escaparHtml(datos.enlace);
  const html = paginaHtml(idioma, asunto, [
    `<p style="${PARRAFO}">${escaparHtml(saludo)}</p>`,
    `<p style="${PARRAFO}">${escaparHtml(ganaste)}</p>`,
    `<p style="${PARRAFO}">${escaparHtml(pedido)}</p>`,
    `<p style="margin:24px 0;"><a href="${enlace}" style="${TECLA}">${escaparHtml(p.boton)}</a></p>`,
    `<p style="${CHICO}"><a href="${enlace}" class="e" style="${DIRECCION}">${enlace}</a></p>`,
    `<p style="${CHICO}">${escaparHtml(ayuda)}</p>`,
    `<p class="k" style="${CHICO}color:#4b4437;">${escaparHtml(p.cierre)}</p>`,
  ]);
  return { asunto, texto, html };
}

/** Los datos del aviso de que la campaña se abrió en otra compu. La hora ya viene escrita, en la zona de la campaña. */
export interface DatosDelAvisoDeToma {
  nombre: string | null;
  empresa: string;
  hora: string;
}

/** La hora de un instante en la zona de la campaña, de 00:00 a 23:59, como la escribe la pantalla de la campaña. */
export function horaDeLaToma(ms: number, zona: string, idioma: IdiomaDelCorreo): string {
  try {
    return new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", {
      timeZone: zona,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(ms);
  } catch {
    // Una zona que el motor no acepta no tiene que perder el aviso: la hora queda en la del servidor.
    return new Intl.DateTimeFormat(idioma === "es" ? "es-BO" : "en-US", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(ms);
  }
}

/**
 * El correo corto a quien organiza cuando su campaña se abre en otra compu: es la defensa de quien perdió su
 * sesión. Sin enlaces ni botones, y sin dirección escrita: "respondé este correo" llega a la casilla de contacto.
 */
export function textoDelCorreoDeToma(idioma: IdiomaDelCorreo, datos: DatosDelAvisoDeToma): ContenidoDelCorreo {
  const p = PALABRAS[idioma];
  const empresa = limpiarTexto(datos.empresa, MAX_EMPRESA) || NOMBRE_DEL_REMITENTE;
  const nombre = limpiarTexto(datos.nombre, MAX_NOMBRE);
  const hora = limpiarTexto(datos.hora, 20);
  const asunto = llenar(p.asuntoToma, { empresa });
  const saludo = nombre === "" ? p.saludoSinNombre : llenar(p.saludo, { nombre });
  const toma = llenar(p.toma, { empresa, hora });
  const texto = [saludo, "", toma, "", p.tomaSiNo, "", p.cierreToma].join("\n");
  const html = paginaHtml(idioma, asunto, [
    `<p style="${PARRAFO}">${escaparHtml(saludo)}</p>`,
    `<p style="${PARRAFO}">${escaparHtml(toma)}</p>`,
    `<p style="${PARRAFO}">${escaparHtml(p.tomaSiNo)}</p>`,
    `<p class="k" style="${CHICO}color:#4b4437;">${escaparHtml(p.cierreToma)}</p>`,
  ]);
  return { asunto, texto, html };
}

/** El interruptor del aviso de toma: nace apagado, y además de "1" pide todo lo que pide el correo a quien gana. */
export function correoDeTomaPrendido(env: VariablesDeCorreo & { CORREO_TOMA?: string }): boolean {
  return env.CORREO_TOMA === "1" && correoPrendido(env);
}

/**
 * El código de un error de envío, solo si tiene la forma de un código fijo (`E_DAILY_LIMIT_EXCEEDED`). El mensaje del
 * error puede traer la dirección: nunca se mira ni se escribe.
 */
function codigoDelError(e: unknown): string {
  const codigo = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  return typeof codigo === "string" && /^E_[A-Z0-9_]{1,60}$/u.test(codigo) ? codigo : "error";
}

/** El mensajero real: manda con el enlace de envío del Worker. `de` es una dirección del dominio habilitado. */
export function mensajeroDeCloudflare(enlace: EnlaceDeCorreo, de: string, registrar: Registrar = () => {}): Mensajero {
  return {
    async mandar(para, contenido) {
      try {
        await enlace.send({
          to: para,
          from: { email: de, name: NOMBRE_DEL_REMITENTE },
          subject: contenido.asunto,
          text: contenido.texto,
          html: contenido.html,
          replyTo: RESPONDER_A,
        });
        return true;
      } catch (e) {
        registrar("correo-envio", { codigo: codigoDelError(e) });
        return false;
      }
    },
  };
}

/** Lo que lee la campaña firmada para el correo: el nombre de la empresa y los montos. Sin lo uno o lo otro, vacío. */
export function datosDeLaCampana(texto: string | null): { empresa: string; premios: string[] } {
  if (texto === null) return { empresa: "", premios: [] };
  try {
    const datos = JSON.parse(texto) as { empresa?: { nombre?: unknown }; premios?: unknown };
    const premios = Array.isArray(datos.premios) ? datos.premios.filter((p): p is string => typeof p === "string") : [];
    return { empresa: limpiarTexto(datos.empresa?.nombre, MAX_EMPRESA), premios };
  } catch {
    return { empresa: "", premios: [] };
  }
}

/** Lo que hace falta para avisar a las cuentas que la sala reservó. */
export interface PedidoDeAviso {
  aviso: AvisoDeLaSala;
  enlace: string;
  llamar: Llamar;
  mensajero: Mensajero;
  registrar?: Registrar;
  /** Se llama con cada cuenta cuyo aviso ya se intentó, salga bien o mal, para que la sala deje su marca en "hecha". */
  terminada?: (cuenta: string) => Promise<void>;
  /** La hora actual, en milisegundos. Las pruebas la reemplazan. */
  ahora?: () => number;
  presupuestoMs?: number;
  topeCuentaMs?: number;
  cuentasALaVez?: number;
}

const TOPE_VENCIDO = Symbol("tope");

/** Espera una promesa, pero no más de `ms`: pasado ese tiempo devuelve `TOPE_VENCIDO` y la promesa sigue por su cuenta. */
async function conTope<T>(promesa: Promise<T>, ms: number): Promise<T | typeof TOPE_VENCIDO> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<typeof TOPE_VENCIDO>((resolver) => {
    temporizador = setTimeout(() => resolver(TOPE_VENCIDO), ms);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Avisa por correo a una cuenta reservada: busca su correo, arma el texto y lo manda. Devuelve si salió un correo.
 * Nunca lanza: lo que falla deja solo un código fijo en el registro.
 */
async function avisarACuenta(pedido: PedidoDeAviso, { cuenta, puesto, confirmo }: CuentaParaAvisar): Promise<boolean> {
  const registrar = pedido.registrar ?? (() => {});
  try {
    const persona = await correoDeLaCuenta(cuenta, pedido.llamar, registrar);
    if (!persona) return false;
    const contenido = textoDelCorreo(persona.idioma, {
      nombre: persona.nombre,
      premio: premioDelPuesto(pedido.aviso.premios, puesto, persona.idioma),
      empresa: pedido.aviso.empresa,
      enlace: pedido.enlace,
      confirmo: confirmo === true,
    });
    return await pedido.mensajero.mandar(persona.correo, contenido);
  } catch {
    registrar("correo-envio", { codigo: "inesperado" });
    return false;
  }
}

/**
 * Avisa por correo a las cuentas reservadas, unas cuantas a la vez y dentro de un presupuesto de tiempo, porque el trabajo
 * en segundo plano se corta poco después de la respuesta. Una cuenta sin correo, o cuyo envío falla o tarda de más, no frena
 * a las demás y queda como intentada (\`terminada\`). Una cuenta que no alcanzó a empezar queda reservada, sin intentar, y se
 * reintenta la próxima vez que la sala reciba el resultado. Devuelve cuántos correos salieron. Nunca lanza.
 */
export async function avisarPorCorreo(pedido: PedidoDeAviso): Promise<number> {
  const registrar = pedido.registrar ?? (() => {});
  const ahora = pedido.ahora ?? Date.now;
  const limite = ahora() + (pedido.presupuestoMs ?? PRESUPUESTO_DEL_AVISO_MS);
  const topeCuenta = pedido.topeCuentaMs ?? TOPE_POR_CUENTA_MS;
  const cuentas = pedido.aviso.cuentas;
  let siguiente = 0;
  let enviados = 0;
  let intentadas = 0;
  const trabajador = async (): Promise<void> => {
    while (siguiente < cuentas.length && ahora() < limite) {
      const cuenta = cuentas[siguiente];
      siguiente += 1;
      if (!cuenta) continue;
      const salio = await conTope(avisarACuenta(pedido, cuenta), topeCuenta);
      if (salio === TOPE_VENCIDO) registrar("correo-envio", { codigo: "tiempo" });
      if (salio === true) enviados += 1;
      intentadas += 1;
      try {
        await pedido.terminada?.(cuenta.cuenta);
      } catch {
        registrar("correo-envio", { codigo: "marca" });
      }
    }
  };
  const cuantos = Math.max(1, Math.min(pedido.cuentasALaVez ?? CUENTAS_A_LA_VEZ, cuentas.length));
  await Promise.all(Array.from({ length: cuantos }, trabajador));
  registrar("correo-fin", { cuentas: cuentas.length, enviados, intentadas });
  return enviados;
}
