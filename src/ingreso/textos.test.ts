import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEXTOS_DEL_INGRESO, textoDelIngreso, type ClaveDelIngreso } from "./textos";

/** Los textos del ingreso propio, con las mismas reglas que los de la llave (`src/llave/textos.test.ts`). */

const ES = TEXTOS_DEL_INGRESO.es;
const EN = TEXTOS_DEL_INGRESO.en;
const CLAVES = Object.keys(ES) as ClaveDelIngreso[];
const IDIOMAS = ["es", "en"] as const;
/** El proveedor se nombra solo en la ventana de la otra forma de sellar (#694). Tu cuenta no lo nombra (#854): dice qué va a pasar y por qué. */
const CON_EL_NOMBRE: readonly ClaveDelIngreso[] = ["inProveedorSeguir", "inProveedorOCelular", "inProveedorOCompu"];
const huecos = (texto: string): string[] => [...texto.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();

describe("los textos del ingreso propio", () => {
  it("las mismas claves en los dos idiomas y en el mismo orden, todas con in", () => {
    expect(CLAVES.length).toBeGreaterThan(0);
    expect(Object.keys(EN)).toEqual(CLAVES);
    expect(CLAVES.every((k) => /^in[A-Z]/u.test(k))).toBe(true);
  });

  it("los mismos huecos en los dos idiomas, y ninguno vacío", () => {
    for (const k of CLAVES) {
      expect(huecos(EN[k]), k).toEqual(huecos(ES[k]));
      for (const l of IDIOMAS) expect(TEXTOS_DEL_INGRESO[l][k].trim().length, `${l} ${k}`).toBeGreaterThan(0);
    }
  });

  it("sin punto y coma, comillas, rayas, punto medio, flechas ni exclamaciones", () => {
    for (const k of CLAVES) for (const l of IDIOMAS) expect(TEXTOS_DEL_INGRESO[l][k], `${l} ${k}`).not.toMatch(/[;«»"“”—–·→←↑↓⇒⇐!¡<>]/u);
  });

  it("el inglés va solo en ASCII", () => {
    for (const k of CLAVES) expect(EN[k], k).toMatch(/^[\x20-\x7e]+$/u);
  });

  it("sin palabras técnicas ni de juegos de azar", () => {
    const tecnicas = /\b(passkeys?|firmas?|firmar|red|redes|hash|blockchain|tokens?|nonce|desaf[ií]os?|signatures?|network|stellar|soroban|contratos?|contracts?|sesi[oó]n del portero)\b/iu;
    const azar = /\b(rifa|rifas|loter[ií]a|boletos?|tickets?|apuestas?|raffles?|lottery|bets?)\b/iu;
    for (const k of CLAVES)
      for (const l of IDIOMAS) {
        expect(TEXTOS_DEL_INGRESO[l][k], `${l} ${k}`).not.toMatch(tecnicas);
        expect(TEXTOS_DEL_INGRESO[l][k], `${l} ${k}`).not.toMatch(azar);
        if (!CON_EL_NOMBRE.includes(k)) expect(TEXTOS_DEL_INGRESO[l][k], `${l} ${k}`).not.toMatch(/pollar/iu);
      }
  });

  it("en voseo", () => {
    const tu = /\b(confirma|elige|prueba|espera|escribe|puedes|eres|tienes|intenta|vuelve|copia|abre|entra)\b/iu;
    // En Prueba es el nombre del modo, no una orden.
    for (const k of CLAVES) expect(ES[k].replace(/\ben Prueba\b/g, ""), k).not.toMatch(tu);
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
        .buscarFaltas([{ texto: ES[k], linea: i + 1 }], entradas, glosario.nombresDeJuegos ?? [])
        .filter((f) => f.estado !== "avisar")
        .map((f) => `${k}: ${f.encontrada}`),
    );
    expect(faltas).toEqual([]);
  });

  it("pasan la revisión de escritura como diccionario", async () => {
    const ruta = "../../scripts/lib/escritura.mjs";
    const lib = (await import(/* @vite-ignore */ ruta)) as { hallazgosEnTexto: (t: string, o?: { diccionario?: boolean }) => unknown[] };
    for (const k of CLAVES) for (const l of IDIOMAS) expect(lib.hallazgosEnTexto(TEXTOS_DEL_INGRESO[l][k], { diccionario: true }), `${l} ${k}`).toEqual([]);
  });

  it("textoDelIngreso da el de cada idioma", () => {
    expect(textoDelIngreso("inAhoraNo", "es")).toBe("Ahora no");
    expect(textoDelIngreso("inAhoraNo", "en")).toBe("Not now");
  });
});

describe("cada botón dice lo que hace su toque", () => {
  it("la tecla que abre la cuenta del proveedor dice que es para sellar, y no se parece a Preparar este celular", () => {
    expect(ES.inTeclaPreparar).toBe("Elegir tu cuenta para sellar");
    expect(EN.inTeclaPreparar).toBe("Choose your account to seal");
    expect(ES.inTeclaPreparar).not.toMatch(/lista|[Pp]reparar/u);
  });

  it("el premio y el pago abren la cuenta de la plata con su propio botón, distinto del de la tecla, y Mis dólares no afirma que haya dólares y dice cómo se vuelve", () => {
    expect(ES.inPlataLinea).toBe("Los dólares se abren aparte, con Google. Elegí esta misma cuenta.");
    expect(EN.inPlataLinea).toBe("Dollars open separately, with Google. Choose this same account.");
    expect(ES.inPlataVolver).toBe("Tus sorteos siguen guardados. Para volver a ellos, salí y entrá de nuevo.");
    expect(EN.inPlataVolver).toBe("Your draws stay saved. To go back to them, sign out and sign in again.");
    expect(ES.inAbrirTuCuenta).toBe("Elegir mi cuenta de Google");
    expect(EN.inAbrirTuCuenta).toBe("Choose my Google account");
    expect(ES.inAbrirTuCuenta).not.toBe(ES.inTeclaPreparar);
    expect(ES.inAbrirTuCuenta).not.toBe(ES.inProveedorSeguir);
  });

  it("lo que lee quien entró por primera vez no le promete una cuenta de antes: la misma cuenta se nombra igual en el premio y el pago", () => {
    for (const k of ["inPremioConTuCuenta", "inPagarConTuCuenta", "inCampanaCuenta"] as const) {
      expect(ES[k], k).not.toMatch(/de siempre|siguen/u);
      expect(EN[k], k).not.toMatch(/usual|still/u);
      expect(ES[k], k).toContain("tu cuenta de Google");
      expect(EN[k], k).toContain("your Google account");
    }
  });

  it("la de una lista de campaña dice que se elige la cuenta para sellar esa lista (quien la ve ya está adentro), y la línea de junto a ella no manda a tocar nada", () => {
    expect(ES.inTeclaCampana).toBe("Elegir tu cuenta para sellar esta lista");
    expect(EN.inTeclaCampana).toBe("Choose your account to seal this list");
    expect(ES.inTeclaCampana).not.toMatch(/Entrar/u);
    expect(ES.inCampanaCuenta).not.toMatch(/Tocá|Dejá/u);
    expect(EN.inCampanaCuenta).not.toMatch(/Tap|Get your/u);
  });

  it("el botón de Mis sorteos que abre la cuenta de siempre dice que se elige, porque abre la ventana con todas sus formas", () => {
    expect(ES.inAbrirLaDeAntes).toBe("Elegir mi cuenta de siempre");
    expect(EN.inAbrirLaDeAntes).toBe("Choose my usual account");
  });

  it("lo que abre la cuenta del proveedor la nombra antes, sin prometer una sola vez", () => {
    for (const k of CON_EL_NOMBRE) {
      expect(ES[k], k).toContain("Pollar");
      expect(EN[k], k).toContain("Pollar");
      expect(ES[k], k).not.toMatch(/una sola vez|que usa tu Google/u);
      expect(EN[k], k).not.toMatch(/only once|that uses your Google/u);
    }
  });

  it("ninguna frase se usa con dos sentidos: Dejá tu cuenta lista no queda en el ingreso propio", () => {
    for (const k of CLAVES) {
      expect(ES[k], k).not.toMatch(/[Dd]ejá tu cuenta lista|dejá tu cuenta lista/u);
      expect(EN[k], k).not.toMatch(/[Gg]et your account ready/u);
    }
  });
});

describe("los textos del ingreso propio que dicen que algo no salió", () => {
  it("cada clave del ingreso clasificada sin código existe: ninguna entrada de más que parezca cubrir algo", async () => {
    const { SIN_CODIGO } = await import("../errores/sin-codigo");
    const propias = Object.keys(SIN_CODIGO).filter((k) => /^in[A-Z]/u.test(k));
    expect(propias.length).toBeGreaterThan(0);
    expect(propias.filter((k) => !(k in ES))).toEqual([]);
  });
});
