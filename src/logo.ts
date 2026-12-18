import { sha256 } from "@noble/hashes/sha2.js";

/**
 * El logo de la comunidad: lo que viaja y cómo se revisa.
 *
 * Quien organiza trae una imagen y la ventana Tu logo la acomoda y la aplana
 * (`logo-motor.ts`, `ui/logo-ventana.ts`). Queda en ese navegador: no hay
 * servidor ni cuenta, y la imagen viaja cifrada dentro del enlace corto
 * (`enlace-corto.ts`). No es parte del sorteo: no entra en la huella de la
 * lista, ni en la cadena, ni en el comprobante, y no decide quién gana.
 *
 * Este archivo no importa `i18n` ni toca la página: lo usa también la página de
 * comprobar, y sus pruebas corren en Node. Dibujar un logo ya validado (que
 * necesita el navegador) está al final; lo de arriba es puro.
 *
 * Lo que llega de un enlace no es de fiar (lo armó cualquiera): `validarLogo`
 * es la única barrera, porque el sitio no tiene una política de contenido. Se
 * corre sin red y antes de decodificar nada.
 */

/** Lo que viaja y se guarda: el tipo y los bytes en base64 común. */
export interface Logo {
  t: "image/webp" | "image/png";
  b: string;
}

/** Un logo ya validado, con el tamaño que dice su cabecera. */
export interface LogoLeido {
  logo: Logo;
  w: number;
  h: number;
}

/** Lo más que pesa la imagen, en bytes. Con esto, a la ruta le quedan unos 196 KB de los 256 KB del enlace corto. */
export const LOGO_MAX_BYTES = 48 * 1024;
/** El lado más largo del archivo, en píxeles: alcanza para la pantalla grande de una sala. */
export const LOGO_LADO = 512;
/** La proporción más estirada: la placa de la ventana va de 1 a 3 a 3 a 1. */
export const LOGO_PROPORCION = 3;

/* ------------------------------------------------------------- base64 y huella */

/** Bytes a base64 común (con relleno). */
export function aBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Base64 común a bytes, o null si no es base64 válido. */
export function deBase64(b: string): Uint8Array<ArrayBuffer> | null {
  if (b.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b)) return null;
  try {
    return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const b64url = (bytes: Uint8Array): string => aBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * La huella del logo: 16 bytes del `sha256` de los bytes finales, en base64url
 * (22 letras). No entra en nada que se selle: solo nombra al logo en este
 * navegador (`Frozen.logo`, `Entry.logo`) y en la llave del enlace corto.
 */
export function huellaLogo(logo: Logo): string {
  const bytes = deBase64(logo.b) ?? new TextEncoder().encode(logo.b);
  return b64url(sha256(bytes).subarray(0, 16));
}

/* ------------------------------------------------------------- validar */

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ascii = (b: Uint8Array, desde: number, n: number): string => String.fromCharCode(...b.subarray(desde, desde + n));
const u32be = (b: Uint8Array, i: number): number => ((b[i] ?? 0) * 0x1000000) + (((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
const u24le = (b: Uint8Array, i: number): number => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);

/**
 * El ancho y el alto que dice la cabecera, sin decodificar: `IHDR` en un PNG;
 * `VP8 `, `VP8L` o `VP8X` en un WebP. Null si no se pueden leer. Esto corta una
 * bomba de descompresión antes de que el navegador la abra.
 */
export function medidasDeCabecera(bytes: Uint8Array, tipo: Logo["t"]): { w: number; h: number } | null {
  if (tipo === "image/png") {
    if (bytes.length < 33 || !PNG.every((v, i) => bytes[i] === v)) return null;
    if (u32be(bytes, 8) !== 13 || ascii(bytes, 12, 4) !== "IHDR") return null;
    return { w: u32be(bytes, 16), h: u32be(bytes, 20) };
  }
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return null;
  const trozo = ascii(bytes, 12, 4);
  if (trozo === "VP8X") return { w: u24le(bytes, 24) + 1, h: u24le(bytes, 27) + 1 };
  if (trozo === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = ((bytes[21] ?? 0) | ((bytes[22] ?? 0) << 8) | ((bytes[23] ?? 0) << 16) | ((bytes[24] ?? 0) << 24)) >>> 0;
    return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (trozo === "VP8 ") {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return { w: ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff, h: ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff };
  }
  return null;
}

/**
 * Revisa un logo que llegó de afuera, sin red y antes de dibujar:
 * 1. el tipo es `image/webp` o `image/png`, y la base64 es válida;
 * 2. pesa hasta 48 KB;
 * 3. los primeros bytes coinciden con el tipo;
 * 4. el ancho y el alto de la cabecera existen, llegan a 512 píxeles y no pasan de 3 a 1.
 * Devuelve el logo limpio (solo `t` y `b`, nada más de lo que traía) y sus
 * medidas, o null.
 */
export function validarLogo(x: unknown): LogoLeido | null {
  if (!x || typeof x !== "object") return null;
  const { t, b } = x as { t?: unknown; b?: unknown };
  if (t !== "image/webp" && t !== "image/png") return null;
  if (typeof b !== "string" || b.length === 0 || b.length > Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 4) return null;
  const bytes = deBase64(b);
  if (!bytes || bytes.length === 0 || bytes.length > LOGO_MAX_BYTES) return null;
  const m = medidasDeCabecera(bytes, t);
  if (!m || m.w < 1 || m.h < 1 || m.w > LOGO_LADO || m.h > LOGO_LADO) return null;
  // La placa que arma la ventana va de 1 a 3 a 3 a 1 (con 1 px de redondeo). Una tira de 512 x 1 es un logo armado a mano: estira la foto y tapa la marca.
  if (m.w > LOGO_PROPORCION * m.h + 1 || m.h > LOGO_PROPORCION * m.w + 1) return null;
  return { logo: { t, b }, w: m.w, h: m.h };
}

function lienzo(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/* ------------------------------------------------------------- dibujar uno ya validado */

const decodificados = new Map<string, Promise<HTMLCanvasElement | null>>();

/**
 * El logo en un lienzo, para mostrarlo o pegarlo en la foto. Se valida antes
 * (`validarLogo`) y se dibuja en un `<canvas>`: queda el primer cuadro, así que
 * un PNG animado o un WebP animado no parpadean, y nunca va a un `innerHTML`.
 * Null si no es un logo o el navegador no lo abre.
 */
export function logoALienzo(logo: Logo): Promise<HTMLCanvasElement | null> {
  const clave = huellaLogo(logo);
  const ya = decodificados.get(clave);
  if (ya) return ya;
  const p = (async (): Promise<HTMLCanvasElement | null> => {
    const ok = validarLogo(logo);
    const bytes = ok ? deBase64(ok.logo.b) : null;
    if (!ok || !bytes) return null;
    try {
      const mapa = await createImageBitmap(new Blob([bytes], { type: ok.logo.t }));
      try {
        const c = lienzo(ok.w, ok.h);
        c.getContext("2d")?.drawImage(mapa, 0, 0, ok.w, ok.h);
        return c;
      } finally {
        mapa.close();
      }
    } catch {
      return null;
    }
  })();
  decodificados.set(clave, p);
  // Lo que no se pudo abrir no se recuerda: otra vez puede salir (un fallo del navegador no es del logo).
  void p.then((c) => {
    if (!c) decodificados.delete(clave);
  });
  return p;
}
