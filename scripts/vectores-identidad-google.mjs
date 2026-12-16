#!/usr/bin/env node
/**
 * Arma los vectores de la verificación del token de identidad de Google que comparten los dos Workers: la sala
 * (`workers/sala/src/identidad-google.ts`) y el portero (`workers/patrocinio/src/llave/identidad-google.ts`), que es una copia.
 * Los dos corren el mismo archivo (`workers/patrocinio/src/llave/identidad-google-vectores.json`): si una copia cambia y la otra
 * no, alguna de las dos pruebas se cae.
 *
 *   node scripts/vectores-identidad-google.mjs        escribe el archivo de nuevo
 *
 * Cada vez crea dos llaves RSA nuevas en memoria (la que publica la Google de mentira y la de un intruso con el mismo `kid`), firma
 * los tokens y guarda solo la llave pública y los tokens: ninguna llave privada queda escrita en ningún lado. Sin red. Los
 * correos y los identificadores son inventados (example.org).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const DESTINO = join(raiz, "workers", "patrocinio", "src", "llave", "identidad-google-vectores.json");

const CLIENTE = "cliente-de-prueba.apps.example.org";
const AHORA = 1_800_000_000_000;
const SUB = "100000000000000000001";
const CORREO = "ana@example.org";
const NONCE = "q1bGJ2m0J4m2x9VJ0s8l1wKx0dE3c0P1cJ4qL8vZq2A";
const KID = "llave-de-prueba-1";

const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
const aTexto = (o) => b64(new TextEncoder().encode(typeof o === "string" ? o : JSON.stringify(o)));

async function nuevoPar() {
  const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  return { privada: par.privateKey, jwk: await crypto.subtle.exportKey("jwk", par.publicKey) };
}

const google = await nuevoPar();
const intruso = await nuevoPar();

const cuerpoBueno = (extra = {}) => ({
  iss: "https://accounts.google.com",
  aud: CLIENTE,
  sub: SUB,
  email: CORREO,
  email_verified: true,
  iat: AHORA / 1000 - 10,
  exp: AHORA / 1000 + 3000,
  nonce: NONCE,
  ...extra,
});

async function firmar({ cabecera = {}, cuerpo = cuerpoBueno(), par = google } = {}) {
  const entrada = `${aTexto({ alg: "RS256", typ: "JWT", kid: KID, ...cabecera })}.${aTexto(cuerpo)}`;
  const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privada, new TextEncoder().encode(entrada)));
  return `${entrada}.${b64(firma)}`;
}

const sin = (o, ...claves) => Object.fromEntries(Object.entries(o).filter(([k]) => !claves.includes(k)));
const bueno = (extra = {}) => ({ ok: true, usuario: `google:${SUB}`, correo: CORREO, iat: AHORA / 1000 - 10, nonce: NONCE, ...extra });
const malo = (motivo) => ({ ok: false, motivo });

const tokenBueno = await firmar();
const [h, c, f] = tokenBueno.split(".");
// La firma con un último carácter distinto que decodifica a los mismos bytes (los bits que sobran): no es la forma canónica.
const ultimo = f.at(-1);
const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const gemelo = alfabeto[(alfabeto.indexOf(ultimo) & ~0b11) + (alfabeto.indexOf(ultimo) & 0b11 ? 0 : 1)];

const vectores = [
  { nombre: "bueno, con iat y nonce", token: tokenBueno, esperado: bueno() },
  { nombre: "bueno sin nonce", token: await firmar({ cuerpo: sin(cuerpoBueno(), "nonce") }), esperado: bueno({ nonce: null }) },
  { nombre: "bueno sin iat", token: await firmar({ cuerpo: sin(cuerpoBueno(), "iat") }), esperado: bueno({ iat: null }) },
  { nombre: "nonce que no es texto", token: await firmar({ cuerpo: cuerpoBueno({ nonce: 7 }) }), esperado: bueno({ nonce: null }) },
  { nombre: "correo con espacios alrededor: se recorta", token: await firmar({ cuerpo: cuerpoBueno({ email: `  ${CORREO} ` }) }), esperado: bueno() },
  { nombre: "email_verified como texto", token: await firmar({ cuerpo: cuerpoBueno({ email_verified: "true" }) }), esperado: bueno() },
  { nombre: "emisor sin https", token: await firmar({ cuerpo: cuerpoBueno({ iss: "accounts.google.com" }) }), esperado: bueno() },
  { nombre: "firma de otra llave con el mismo kid", token: await firmar({ par: intruso }), esperado: malo("firma") },
  { nombre: "kid que Google no publica", token: await firmar({ cabecera: { kid: "otra-llave" } }), esperado: malo("firma") },
  { nombre: "alg none", token: `${aTexto({ alg: "none", typ: "JWT", kid: KID })}.${c}.`, esperado: malo("firma") },
  { nombre: "alg HS256", token: await firmar({ cabecera: { alg: "HS256" } }), esperado: malo("firma") },
  { nombre: "sin firma", token: `${h}.${c}.`, esperado: malo("firma") },
  { nombre: "firma de otro cuerpo", token: `${h}.${aTexto(cuerpoBueno({ sub: "100000000000000000002" }))}.${f}`, esperado: malo("firma") },
  { nombre: "firma escrita de otra forma", token: `${h}.${c}.${f.slice(0, -1)}${gemelo}`, esperado: malo("mal-formado") },
  { nombre: "dos partes", token: `${h}.${c}`, esperado: malo("mal-formado") },
  { nombre: "cabecera que no es JSON", token: `${aTexto("no es json")}.${c}.${f}`, esperado: malo("mal-formado") },
  { nombre: "sin kid", token: await firmar({ cabecera: { kid: undefined } }), esperado: malo("mal-formado") },
  { nombre: "emisor de otro lado", token: await firmar({ cuerpo: cuerpoBueno({ iss: "https://accounts.example.org" }) }), esperado: malo("emisor") },
  { nombre: "audiencia de otro cliente", token: await firmar({ cuerpo: cuerpoBueno({ aud: "otro-cliente.apps.example.org" }) }), esperado: malo("audiencia") },
  { nombre: "vencido", token: await firmar({ cuerpo: cuerpoBueno({ exp: AHORA / 1000 }) }), esperado: malo("vencido") },
  { nombre: "exp que no es número", token: await firmar({ cuerpo: cuerpoBueno({ exp: "mañana" }) }), esperado: malo("mal-formado") },
  { nombre: "correo sin verificar", token: await firmar({ cuerpo: cuerpoBueno({ email_verified: false }) }), esperado: malo("correo-sin-verificar") },
  { nombre: "sin correo", token: await firmar({ cuerpo: sin(cuerpoBueno(), "email") }), esperado: malo("correo-sin-verificar") },
  { nombre: "cuenta de servicio", token: await firmar({ cuerpo: cuerpoBueno({ email: ["robot", "proyecto.iam.gserviceaccount.com"].join("@") }) }), esperado: malo("correo-sin-verificar") },
  { nombre: "identificador con dos puntos", token: await firmar({ cuerpo: cuerpoBueno({ sub: "100:200" }) }), esperado: malo("mal-formado") },
];

const archivo = {
  como: "Generado por scripts/vectores-identidad-google.mjs con llaves RSA nuevas en memoria: solo la pública queda acá. Lo corren la sala y el portero.",
  clienteId: CLIENTE,
  ahora: AHORA,
  // Como las publica Google: sin los campos de la exportación (`ext`, `key_ops`).
  llaves: { keys: [{ kty: google.jwk.kty, n: google.jwk.n, e: google.jwk.e, kid: KID, alg: "RS256", use: "sig" }] },
  vectores,
};
writeFileSync(DESTINO, `${JSON.stringify(archivo, null, 2)}\n`);
console.log(`Escribí ${vectores.length} vectores en ${DESTINO}.`);
