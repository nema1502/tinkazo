/**
 * De un nombre salen dos cosas distintas (#535): con qué pedirlo y con qué abrirlo.
 *
 * El servicio recibe y guarda la primera. La segunda no sale del navegador, y con ella va cifrado adónde lleva el nombre. De una no se
 * llega a la otra ni al nombre: hay que probar nombres, y cada prueba cuesta 600.000 vueltas. Eso demora a quien se lleve la base, y no
 * lo frena: la sal es la misma para todos, así que una lista de palabras probada una vez sirve para todos los nombres. Y a quien ya sabe el
 * nombre no lo demora nada: un nombre fácil se adivina, y quien lo sabe entra. Está dicho en `workers/enlaces/README.md`.
 *
 * Sin imports a propósito: lo usa también `workers/enlaces/nombre.mjs`, sin navegador.
 */

/** Lo que cuesta cada nombre: cerca de dos décimas de segundo en una compu, y más en un celular viejo. */
export const VUELTAS = 600_000;

export interface Llaves {
  /** 32 bytes en base64url: lo que ve el servicio. */
  pedir: string;
  /** 16 bytes: la clave con que se cifra adónde lleva. */
  abrir: Uint8Array<ArrayBuffer>;
}

const b = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);
const enTexto = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Las llaves de un nombre, en la forma con que se busca (`paraBuscar`). */
export async function llavesDe(nombre: string, vueltas = VUELTAS): Promise<Llaves> {
  const material = await crypto.subtle.importKey("raw", b(nombre), "PBKDF2", false, ["deriveBits"]);
  const raiz = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: b("tinkazo.app/nombre/1"), iterations: vueltas }, material, 256);
  const hk = await crypto.subtle.importKey("raw", raiz, "HKDF", false, ["deriveBits"]);
  const sacar = async (para: string, bits: number): Promise<Uint8Array<ArrayBuffer>> =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: b(para) }, hk, bits));
  return { pedir: enTexto(await sacar("pedir", 256)), abrir: await sacar("abrir", 128) };
}
