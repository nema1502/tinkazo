import { describe, expect, it } from "vitest";
import { TEXTOS_AL_SORTEO } from "./alta-textos-al-sorteo";
import { T } from "./i18n";

/**
 * Los textos del paso de la cuenta antes del primer sello oficial (`alta-textos-al-sorteo.ts`), con las reglas de
 * escritura de `cuenta-lista-textos.test.ts` y de `alta-textos.test.ts`, y palabra por palabra.
 */

const IDIOMAS = ["es", "en"] as const;
const CLAVES = Object.keys(TEXTOS_AL_SORTEO.es);

/** Una palabra entera, sin distinguir mayúsculas: «firma» no es «confirmar». */
const palabra = (p: string): RegExp => new RegExp(`(^|[^\\p{L}])${p}([^\\p{L}]|$)`, "iu");
const palabras = (s: string): number => s.split(/\s+/u).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
const huecos = (s: string): string[] => [...s.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1] as string).sort();

const PROHIBIDAS_ES = [
  "turnkey", "pollar", "firma", "firmar", "cofirma", "co-firma", "hash", "xlm", "stellar", "transacción", "transaccion",
  "billetera", "línea de confianza", "llave", "llaves", "passkey", "pin", "aparato", "aparatos", "red", "crédito", "créditos",
  "dispositivo", "mainnet", "testnet", "drand", "contrato", "token",
].map(palabra);
const PROHIBIDAS_EN = [
  "turnkey", "pollar", "signature", "sign-in key", "wallet", "transaction", "trustline", "passkey", "pin", "device", "xlm",
  "stellar", "hash", "network", "credit", "credits", "mainnet", "testnet", "drand", "contract", "token",
].map(palabra);
/** Lo que suena a apuesta o a trámite: el paso no lo dice. */
const APUESTA_ES = /gratis|bono|regal|dep[oó]sit|activ|proteg|verific|confirm|rifa|loter[ií]a|apuest|boleto|ticket/iu;
const APUESTA_EN = /free|bonus|gift|deposit|activat|protect|verif|confirm|raffle|lotter|ticket|\bbet(s|ting)?\b|gambl/iu;

const TITULOS = ["csTitulo", "csUltimo", "csListo", "csAquiCel", "csAquiCompu"];
const LINEAS = ["csLinea", "csTenes", "csTenes1", "csAquiLinea", "csSinForma"];

describe("los textos del paso antes del primer sello oficial", () => {
  it("son estas diecisiete claves, en los dos idiomas, y llegan al diccionario del sitio", () => {
    expect([...CLAVES].sort()).toEqual([
      "csAquiCel", "csAquiCompu", "csAquiLinea", "csBloqueoCel", "csBloqueoCompu", "csBoton", "csHaciendo", "csLinea",
      "csListo", "csMandameA", "csMandameElCodigo", "csQueEsBloqueo", "csSinForma", "csTenes", "csTenes1", "csTitulo", "csUltimo",
    ]);
    expect(Object.keys(TEXTOS_AL_SORTEO.en).sort()).toEqual([...CLAVES].sort());
    for (const k of CLAVES) {
      for (const l of IDIOMAS) {
        expect(TEXTOS_AL_SORTEO[l][k]?.trim(), `${l} ${k}`).toBeTruthy();
        expect(T[l][k], `${l} ${k}`).toBe(TEXTOS_AL_SORTEO[l][k]);
      }
    }
  });

  it("llevan los mismos datos entre llaves en los dos idiomas", () => {
    for (const k of CLAVES) expect(huecos(TEXTOS_AL_SORTEO.en[k] as string), k).toEqual(huecos(TEXTOS_AL_SORTEO.es[k] as string));
    for (const k of ["csMandameA", "csAquiLinea"]) for (const l of IDIOMAS) expect(TEXTOS_AL_SORTEO[l][k], `${l} ${k}`).toContain("{mail}");
    for (const l of IDIOMAS) expect(TEXTOS_AL_SORTEO[l].csTenes, l).toContain("{n}");
  });

  it("ninguno lleva el prefijo de las claves del paso que se cuentan aparte, y el prefijo cs es solo suyo", () => {
    for (const k of CLAVES) expect(k, k).toMatch(/^cs[A-Z]/);
    for (const l of IDIOMAS) expect(Object.keys(T[l]).filter((k) => /^cs[A-Z]/.test(k)).sort(), l).toEqual([...CLAVES].sort());
  });

  it("sin signos de exclamación, punto medio, rayas largas, flechas, punto y coma, comillas angulares ni comillas dobles", () => {
    for (const k of CLAVES) for (const l of IDIOMAS) expect(TEXTOS_AL_SORTEO[l][k], `${l} ${k}`).not.toMatch(/[·•—–―→←↑↓⇒⟶➜!¡;«»"“”]/u);
  });

  it("sin palabras técnicas: ni billetera, ni firma, ni red, ni créditos, ni el nombre del proveedor", () => {
    for (const k of CLAVES) {
      for (const r of PROHIBIDAS_ES) expect(TEXTOS_AL_SORTEO.es[k], `es ${k} ${r}`).not.toMatch(r);
      for (const r of PROHIBIDAS_EN) expect(TEXTOS_AL_SORTEO.en[k], `en ${k} ${r}`).not.toMatch(r);
    }
  });

  it("sin palabras de apuesta ni de trámite: ni gratis, ni regalo, ni activar, ni proteger, ni verificar, ni confirmar", () => {
    for (const k of CLAVES) {
      expect(TEXTOS_AL_SORTEO.es[k], `es ${k}`).not.toMatch(APUESTA_ES);
      expect(TEXTOS_AL_SORTEO.en[k], `en ${k}`).not.toMatch(APUESTA_EN);
    }
  });

  it("el modo se llama oficial en español y Live en inglés, y en inglés se dice draw", () => {
    for (const k of CLAVES) {
      expect(TEXTOS_AL_SORTEO.es[k], k).not.toMatch(/\bLive\b|\bTest\b|\bPrueba\b/);
      expect(TEXTOS_AL_SORTEO.en[k], k).not.toMatch(/\bOficial\b|\bofficial\b|\bPrueba\b/i);
      expect(TEXTOS_AL_SORTEO.es[k], k).not.toMatch(/modo Oficial|para sortear/i);
      expect(TEXTOS_AL_SORTEO.en[k], k).not.toMatch(/Live mode|to draw/i);
    }
    for (const k of ["csTitulo", "csTenes", "csTenes1", "csSinForma"]) expect(TEXTOS_AL_SORTEO.en[k], k).toMatch(/\bLive draws?\b/);
  });

  it("los títulos tienen cinco palabras o menos, con una excepción decidida: el título en español tiene seis", () => {
    // «Antes de tu primer sorteo oficial» es el título de la tabla propuesta y pasa el tope por una palabra: queda como
    // excepción decidida. La alternativa de cuatro palabras es «Tu primer sorteo oficial».
    for (const k of TITULOS) {
      for (const l of IDIOMAS) {
        const tope = k === "csTitulo" && l === "es" ? 6 : 5;
        expect(palabras(TEXTOS_AL_SORTEO[l][k] as string), `${l} ${k}`).toBeLessThanOrEqual(tope);
      }
    }
    expect(palabras(TEXTOS_AL_SORTEO.es.csTitulo as string)).toBe(6);
  });

  it("las líneas a la vista tienen nueve palabras o menos, y los botones seis o menos", () => {
    for (const k of LINEAS) for (const l of IDIOMAS) expect(palabras(TEXTOS_AL_SORTEO[l][k] as string), `${l} ${k}`).toBeLessThanOrEqual(9);
    const botones = CLAVES.filter((k) => !TITULOS.includes(k) && !LINEAS.includes(k));
    for (const k of botones) for (const l of IDIOMAS) expect(palabras(TEXTOS_AL_SORTEO[l][k] as string), `${l} ${k}`).toBeLessThanOrEqual(6);
  });

  it("cada texto, palabra por palabra", () => {
    expect(TEXTOS_AL_SORTEO).toEqual({
      es: {
        csTitulo: "Antes de tu primer sorteo oficial",
        csLinea: "Preparamos tu cuenta una sola vez. No pagás nada.",
        csBoton: "Preparar mi cuenta",
        csHaciendo: "Preparando tu cuenta…",
        csUltimo: "Último paso",
        csBloqueoCel: "Usar el bloqueo de mi celular",
        csBloqueoCompu: "Usar el bloqueo de mi compu",
        csQueEsBloqueo: "¿Qué es el bloqueo?",
        csMandameA: "Mandame un código a {mail}",
        csListo: "Listo. Ya podés sortear.",
        csTenes: "Tenés {n} sorteos oficiales.",
        csTenes1: "Tenés 1 sorteo oficial.",
        csAquiCel: "Entrá en este celular",
        csAquiCompu: "Entrá en esta compu",
        csAquiLinea: "Te vamos a mandar un código a {mail}.",
        csMandameElCodigo: "Mandame el código",
        csSinForma: "Ahí preparás tu cuenta con tu primer sorteo oficial.",
      },
      en: {
        csTitulo: "Before your first Live draw",
        csLinea: "We set up your account once. You pay nothing.",
        csBoton: "Set up my account",
        csHaciendo: "Setting up your account…",
        csUltimo: "Last step",
        csBloqueoCel: "Use my phone's screen lock",
        csBloqueoCompu: "Use my computer's screen lock",
        csQueEsBloqueo: "What is the screen lock?",
        csMandameA: "Send me a code at {mail}",
        csListo: "Done. You can draw now.",
        csTenes: "You have {n} Live draws.",
        csTenes1: "You have 1 Live draw.",
        csAquiCel: "Sign in on this phone",
        csAquiCompu: "Sign in on this computer",
        csAquiLinea: "We'll send a code to {mail}.",
        csMandameElCodigo: "Send me the code",
        csSinForma: "Your first Live draw there sets up your account.",
      },
    });
  });
});
