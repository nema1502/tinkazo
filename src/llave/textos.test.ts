import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { textoDelIngreso } from "../ingreso/textos";
import { CON_HUELLA_LLAVE, PARA_ENTRAR_SIN_GOOGLE, TEXTOS_LLAVE, textoDeLaLlave, type ClaveDeLaLlave } from "./textos";

/**
 * Los textos de la llave: las reglas de escritura del sitio (docs/marca.md, Cómo se escribe), las palabras que la persona no
 * tiene que ver y las mismas listas que `pnpm check:glosario` y `pnpm check:escritura`.
 */

const ES = TEXTOS_LLAVE.es;
const EN = TEXTOS_LLAVE.en;
const CLAVES = Object.keys(ES) as ClaveDeLaLlave[];
const IDIOMAS = ["es", "en"] as const;
const huecos = (texto: string): string[] => [...texto.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();

describe("los textos de la llave cuando la huella también abre la puerta", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const claves = Object.keys(CON_HUELLA_LLAVE.es) as ClaveDeLaLlave[];

  it("las mismas claves y los mismos huecos en los dos idiomas, con las reglas de siempre", () => {
    expect(Object.keys(CON_HUELLA_LLAVE.en)).toEqual(claves);
    for (const k of claves) for (const l of IDIOMAS) {
      const t = CON_HUELLA_LLAVE[l][k] ?? "";
      expect(huecos(t), `${l} ${k}`).toEqual(huecos(TEXTOS_LLAVE[l][k]));
      expect(t, `${l} ${k}`).not.toMatch(/[;«»"“”—–·→←!¡]|passkey|firma|token|\bred\b|network/iu);
      if (l === "en") expect(t, k).toMatch(/^[\x20-\x7e]+$/u);
    }
  });

  it("no alargan la pantalla de preparar: ocupan lo mismo o menos que los de siempre", () => {
    for (const k of claves.filter((x) => x.startsWith("llP0"))) for (const l of IDIOMAS) expect((CON_HUELLA_LLAVE[l][k] ?? "").length, `${l} ${k}`).toBeLessThanOrEqual(TEXTOS_LLAVE[l][k].length + 4);
  });

  it("antes de pedir la huella se sigue diciendo que no sale de ahí y que no mueve el dinero, y qué hacer si el aparato es ajeno", () => {
    for (const k of ["llP0LineaCelular", "llP0LineaCompu"] as const) {
      expect(CON_HUELLA_LLAVE.es[k], k).toMatch(/No sale de acá ni mueve tu dinero.*tocá Ahora no/u);
      expect(CON_HUELLA_LLAVE.en[k], k).toMatch(/never leaves here or moves your money.*Tap Not now/u);
    }
    // En la compu, Google suele pedir un PIN en lugar de la huella.
    for (const l of IDIOMAS) expect(CON_HUELLA_LLAVE[l].llP0LineaCompu).toContain("PIN");
  });

  it("cómo entrar otra vez sin Google nombra los dos botones, Sacar y Preparar, en los dos idiomas y con las mismas reglas", () => {
    for (const a of ["celular", "compu"] as const) {
      expect(PARA_ENTRAR_SIN_GOOGLE.es[a]).toMatch(/sin Google, sacá .* y prepara/u);
      expect(PARA_ENTRAR_SIN_GOOGLE.en[a]).toMatch(/without Google, remove .* and set it up again/u);
      for (const l of IDIOMAS) expect(PARA_ENTRAR_SIN_GOOGLE[l][a]).not.toMatch(/[;«»"“”—–·→!¡]/u);
      expect(PARA_ENTRAR_SIN_GOOGLE.en[a]).toMatch(/^[\x20-\x7e]+$/u);
    }
    expect([ES.llYaNoUso, EN.llYaNoUso, ES.llP0BotonCelular, EN.llP0BotonCelular]).toEqual(["Sacar", "Remove", "Preparar este celular", "Set up this phone"]);
  });

  it("salen solo con la bandera, y en piloto solo en el navegador con su marca", () => {
    expect(textoDeLaLlave("llPanelCompu", "es")).toBe(ES.llPanelCompu);
    vi.stubEnv("VITE_HUELLA_ENTRA", "piloto");
    expect(textoDeLaLlave("llPanelCompu", "es")).toBe(ES.llPanelCompu);
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    // Que este aparato ya la reconoce para entrar, solo donde de verdad se la va a pedir.
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "tinkazo.ingreso.huella.mainnet" ? guardado : null) });
    let guardado: string | null = '{"llaves":[],"google":true}';
    for (const l of IDIOMAS) {
      for (const k of ["llPanelCelular", "llPanelCompu"] as const) expect(textoDeLaLlave(k, l)).toBe(TEXTOS_LLAVE[l][k]);
      expect(textoDelIngreso("inEstaCompuLista", l)).not.toBe(CON_HUELLA_LLAVE[l].llPanelCompu);
      expect(textoDeLaLlave("llP0LineaCompu", l)).toBe(CON_HUELLA_LLAVE[l].llP0LineaCompu);
    }
    guardado = '{"llaves":[{"id":"AA","no":0,"desde":0}]}';
    for (const k of claves) for (const l of IDIOMAS) expect(textoDeLaLlave(k, l)).toBe(CON_HUELLA_LLAVE[l][k]);
    expect(textoDeLaLlave("llAhoraNo", "es")).toBe(ES.llAhoraNo);
    // La línea de este aparato dice lo mismo en Tu cuenta.
    for (const l of IDIOMAS) {
      expect(textoDelIngreso("inEsteCelularListo", l)).toBe(CON_HUELLA_LLAVE[l].llPanelCelular);
      expect(textoDelIngreso("inEstaCompuLista", l)).toBe(CON_HUELLA_LLAVE[l].llPanelCompu);
    }
    vi.stubEnv("VITE_HUELLA_ENTRA", "");
    for (const l of IDIOMAS) expect(textoDelIngreso("inEsteCelularListo", l)).not.toBe(CON_HUELLA_LLAVE[l].llPanelCelular);
  });
});

describe("los textos de la llave", () => {
  it("las mismas claves en los dos idiomas y en el mismo orden, todas con ll", () => {
    expect(CLAVES.length).toBeGreaterThan(0);
    expect(Object.keys(EN)).toEqual(CLAVES);
    expect(CLAVES.every((k) => /^ll[A-Z]/u.test(k))).toBe(true);
  });

  it("cada texto lleva los mismos huecos en los dos idiomas, y ninguno está vacío", () => {
    for (const k of CLAVES) {
      expect(huecos(EN[k]), k).toEqual(huecos(ES[k]));
      for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l][k].trim().length, `${l} ${k}`).toBeGreaterThan(0);
    }
  });

  it("sin punto y coma, comillas angulares ni dobles, rayas, punto medio, flechas ni exclamaciones", () => {
    for (const k of CLAVES) for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l][k], `${l} ${k}`).not.toMatch(/[;«»"“”—–·→←↑↓⇒⇐!¡]/u);
  });

  it("el inglés va solo en ASCII: sin tildes, sin eñes y con tres puntos", () => {
    for (const k of CLAVES) expect(EN[k], k).toMatch(/^[\x20-\x7e]+$/u);
  });

  it("sin palabras técnicas a la vista, en los dos idiomas", () => {
    const tecnicas =
      /\b(passkeys?|firmas?|firmar|red|redes|llave de acceso|hash|hashes|blockchain|cadena de bloques|tokens?|nonce|desaf[ií]os?|signatures?|network|webauthn|stellar|soroban|contratos?|contracts?)\b/iu;
    for (const k of CLAVES) for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l][k], `${l} ${k}`).not.toMatch(tecnicas);
  });

  it("sin palabras de juegos de azar", () => {
    const azar = /\b(rifa|rifas|loter[ií]a|boletos?|tickets?|apuestas?|raffles?|lottery|bets?)\b/iu;
    for (const k of CLAVES) for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l][k], `${l} ${k}`).not.toMatch(azar);
  });

  it("en voseo: nada de las formas de tú en lo que se le pide a la persona", () => {
    // Las del tú que tendrían su forma de vos en estos textos.
    const tu = /\b(confirma|elige|prueba|espera|escribe|escríbenos|puedes|eres|tienes|intenta|vuelve)\b/iu;
    for (const k of CLAVES) expect(ES[k], k).not.toMatch(tu);
  });

  it("el correo de ayuda es el de Tinkazo y no hay otro", () => {
    for (const k of CLAVES) for (const l of IDIOMAS) {
      const correos = TEXTOS_LLAVE[l][k].match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu) ?? [];
      for (const c of correos) expect(c, `${l} ${k}`).toBe("hola@tinkazo.app");
    }
  });

  it("el español pasa el glosario de español neutral (la misma lista que pnpm check:glosario)", async () => {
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

  it("pasan la revisión de escritura como diccionario (la misma que pnpm check:escritura)", async () => {
    const ruta = "../../scripts/lib/escritura.mjs";
    const lib = (await import(/* @vite-ignore */ ruta)) as {
      hallazgosEnTexto: (t: string, o?: { diccionario?: boolean }) => unknown[];
      esArchivoDeTextos: (ruta: string) => boolean;
    };
    // La revisión del sitio lee este archivo como un diccionario: cualquier punto y coma cuenta.
    expect(lib.esArchivoDeTextos("src/llave/textos.ts")).toBe(true);
    for (const k of CLAVES) for (const l of IDIOMAS) expect(lib.hallazgosEnTexto(TEXTOS_LLAVE[l][k], { diccionario: true }), `${l} ${k}`).toEqual([]);
  });

  it("lo que pudo quedar sellado no promete un plazo: hay casos que se resuelven a mano, y dice cómo escribirnos", () => {
    for (const l of IDIOMAS) {
      expect(TEXTOS_LLAVE[l].llAjenoLinea, l).not.toMatch(/en 24 horas|within 24 hours/iu);
      expect(TEXTOS_LLAVE[l].llAjenoLinea, l).toContain("hola@tinkazo.app");
    }
  });

  it("textoDeLaLlave da el de cada idioma", () => {
    expect(textoDeLaLlave("llP0aTitulo", "es")).toBe("Confirmá que sos vos");
    expect(textoDeLaLlave("llP0aTitulo", "en")).toBe("Confirm it's you");
  });
});
