import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEXTOS_DE_LA_CUENTA, type ClaveDeLaCuenta } from "./textos-cuenta";
import { TEXTOS_DE_LA_LLAVE_CUENTA, type ClaveDeLaLlaveCuenta } from "../llave/textos-cuenta";

/**
 * Los textos del piloto de entrar y Tu cuenta (#662), en los dos archivos: el del ingreso (la ventana de entrar, la tecla y Tu cuenta)
 * y el de la llave (las pantallas de la llave de acceso). Las reglas de escritura del sitio, y sin las palabras que la propuesta saca.
 */

const DICCIONARIOS = [
  ["ingreso", TEXTOS_DE_LA_CUENTA, /^cu[A-Z]/u],
  ["llave", TEXTOS_DE_LA_LLAVE_CUENTA, /^lc[A-Z]/u],
] as const;
const IDIOMAS = ["es", "en"] as const;
const huecos = (texto: string): string[] => [...texto.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
type Dic = { es: Readonly<Record<string, string>>; en: Readonly<Record<string, string>> };
const todas = (d: Dic): string[] => Object.keys(d.es);

describe.each(DICCIONARIOS)("los textos del piloto: %s", (_nombre, dic, prefijo) => {
  const d = dic as unknown as Dic;
  const CLAVES = todas(d);

  it("las mismas claves en los dos idiomas, en el mismo orden y con su prefijo", () => {
    expect(CLAVES.length).toBeGreaterThan(5);
    expect(Object.keys(d.en)).toEqual(CLAVES);
    expect(CLAVES.every((k) => prefijo.test(k))).toBe(true);
  });

  it("los mismos huecos en los dos idiomas, y ninguno vacío", () => {
    for (const k of CLAVES) {
      expect(huecos(d.en[k] ?? ""), k).toEqual(huecos(d.es[k] ?? ""));
      for (const l of IDIOMAS) expect((d[l][k] ?? "").trim().length, `${l} ${k}`).toBeGreaterThan(0);
    }
  });

  it("sin punto y coma, comillas, rayas, punto medio, flechas ni exclamaciones", () => {
    for (const k of CLAVES) for (const l of IDIOMAS) expect(d[l][k], `${l} ${k}`).not.toMatch(/[;«»"“”—–·→←↑↓⇒⇐!¡<>]/u);
  });

  it("el inglés va solo en ASCII, con tres puntos en vez del carácter de los puntos suspensivos", () => {
    for (const k of CLAVES) expect(d.en[k], k).toMatch(/^[\x20-\x7e]+$/u);
  });

  it("sin palabras técnicas ni de juegos de azar (en inglés, passkey es la palabra de Chrome y de Apple, y se queda)", () => {
    const tecnicas = /\b(firmas?|firmar|red|redes|hash|blockchain|tokens?|nonce|desaf[ií]os?|signatures?|network|stellar|soroban|contratos?|contracts?|wallet|billetera|sesi[oó]n)\b/iu;
    // Billetera, solo en la salida de quien ya tiene una billetera de Stellar (Tengo una billetera): para esa persona es su palabra.
    const sinSuPalabra = (k: string, texto: string): string => (k === "cuTengoBilletera" ? texto.replace(/\b(wallet|billetera)\b/giu, "") : texto);
    const azar = /\b(rifa|rifas|loter[ií]a|boletos?|tickets?|apuestas?|raffles?|lottery|bets?)\b/iu;
    for (const k of CLAVES)
      for (const l of IDIOMAS) {
        expect(sinSuPalabra(k, d[l][k] ?? ""), `${l} ${k}`).not.toMatch(tecnicas);
        expect(d[l][k], `${l} ${k}`).not.toMatch(azar);
      }
    for (const k of CLAVES) expect(d.es[k], k).not.toMatch(/passkey/iu);
  });

  it("sin las palabras que la propuesta saca: aparato, preparar, cuenta de siempre, Más formas, Retomando, Entrar con Pollar", () => {
    const fuera = /\b(aparatos?|prepar\w*|devices?|set up this)\b|cuenta de siempre|usual account|otra cuenta|M[aá]s formas|More ways|Retomando|Pas[oó] mucho tiempo|La lista no se sell[oó]|No tengo Google|Cerrar sesi[oó]n|Elegir mi cuenta de Google|Entrar con Pollar|sellar as[ií]|Sell[aá]s con esta/iu;
    for (const k of CLAVES) for (const l of IDIOMAS) expect(d[l][k], `${l} ${k}`).not.toMatch(fuera);
  });

  it("en voseo", () => {
    // Prueba con mayúscula es el modo: no cuenta.
    const tu = /\b(confirma|elige|prueba|espera|escribe|puedes|eres|tienes|intenta|vuelve|copia|abre|entra|sella|crea)\b/u;
    for (const k of CLAVES) expect(d.es[k], k).not.toMatch(tu);
  });

  it("el español pasa el glosario de español neutral", async () => {
    const ruta = "../../scripts/lib/glosario.mjs";
    const lib = (await import(/* @vite-ignore */ ruta)) as {
      compilar: (g: unknown) => unknown[];
      buscarFaltas: (t: { texto: string; linea: number }[], e: unknown[], n?: string[]) => { estado: string; encontrada: string }[];
    };
    const glosario = JSON.parse(readFileSync("scripts/lib/glosario-neutral.json", "utf8")) as { nombresDeJuegos?: string[] };
    const entradas = lib.compilar(glosario);
    const faltas = CLAVES.flatMap((k, i) =>
      lib
        .buscarFaltas([{ texto: d.es[k] ?? "", linea: i + 1 }], entradas, glosario.nombresDeJuegos ?? [])
        .filter((f) => f.estado !== "avisar")
        .map((f) => `${k}: ${f.encontrada}`),
    );
    expect(faltas).toEqual([]);
  });

  it("pasan la revisión de escritura como diccionario", async () => {
    const ruta = "../../scripts/lib/escritura.mjs";
    const lib = (await import(/* @vite-ignore */ ruta)) as { hallazgosEnTexto: (t: string, o?: { diccionario?: boolean }) => unknown[] };
    for (const k of CLAVES) for (const l of IDIOMAS) expect(lib.hallazgosEnTexto(d[l][k] ?? "", { diccionario: true }), `${l} ${k}`).toEqual([]);
  });
});

describe("las palabras de la propuesta, tal cual", () => {
  const cu = (k: ClaveDeLaCuenta) => [TEXTOS_DE_LA_CUENTA.es[k], TEXTOS_DE_LA_CUENTA.en[k]];
  const lc = (k: ClaveDeLaLlaveCuenta) => [TEXTOS_DE_LA_LLAVE_CUENTA.es[k], TEXTOS_DE_LA_LLAVE_CUENTA.en[k]];

  it("la llave se llama llave de acceso, como en Chrome, y el botón dice lo que hace", () => {
    expect(lc("lcCrear")).toEqual(["Crear llave de acceso", "Create a passkey"]);
    expect(cu("cuTeclaCrear")).toEqual(lc("lcCrear"));
    expect(lc("lcTituloCelular")).toEqual(["Usá tu huella o tu PIN", "Use your fingerprint or PIN"]);
    expect(lc("lcLineaCelular")).toEqual(["Es tu llave de acceso. Tinkazo nunca la ve.", "It's your passkey. Tinkazo never sees it."]);
    expect(lc("lcAhoraNo")).toEqual(["Ahora no", "Not now"]);
  });

  it("el premio y su pago dicen con su nombre en qué cuenta está la plata, y no la confunden con la cuenta de Google de entrar (#694)", () => {
    for (const k of ["cuPremioEnTusDolares", "cuPagarDesdeTusDolares"] as const) {
      for (const texto of cu(k)) {
        expect(texto, k).toContain("Pollar");
        expect(texto, k).not.toMatch(/cuenta de Google|Google account/u);
      }
    }
  });

  it("entrar dice Google y el otro camino dice lo que quiere la persona: Entrar con mi correo", () => {
    expect(cu("cuTitulo")).toEqual(["Entrá con Google", "Sign in with Google"]);
    expect(cu("cuConCorreo")).toEqual(["Entrar con mi correo", "Use my email"]);
    expect(cu("cuSeguirEnPrueba")).toEqual(["Seguir en Prueba, gratis", "Continue in Test, free"]);
  });
});
