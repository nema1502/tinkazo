import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

/**
 * El cuadro donde se ponen los nombres, mirado sin navegador: el texto gris del cuadro vacío, lo que mide y cómo se pinta.
 * Lo que pasa al tocar Otro nombre está en `otro-nombre.test.ts`, con el markup de verdad.
 */

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

/** La apertura del cuadro de la lista en `index.html`. */
const cuadro = (): string => /<textarea id="ta"[^>]*>/.exec(html)?.[0] ?? "";

describe("el texto gris del cuadro vacío", () => {
  it("es una sola pista en el primer renglón, sin nombres de gente: con tres nombres el cuadro vacío parecía lleno", () => {
    expect(T.es.placeholder).toBe("Un nombre");
    expect(T.en.placeholder).toBe("One name");
    for (const l of ["es", "en"] as const) expect(String(T[l].placeholder), l).not.toContain("\n");
  });

  it("el markup trae la misma pista que el diccionario en español", () => {
    const ph = /\splaceholder="([^"]*)"/.exec(cuadro())?.[1] ?? "";
    expect(ph.replace(/&#10;/g, "\n")).toBe(T.es.placeholder);
  });

  it("los ejemplos se pintan en gris, más claros que un nombre escrito", () => {
    expect(css).toContain("#ta::placeholder { color: var(--muted); opacity: 1; }");
  });
});

describe("la lista vacía no se explica", () => {
  it("la pista está en el propio cuadro, en su primer renglón, y no hay una frase que diga cómo se hace", () => {
    expect(T.es.placeholder).toBe("Un nombre");
    expect(html).not.toContain("pegar-ayuda");
    expect(T.es.pegarAyuda).toBeUndefined();
  });

  it("el cuadro se ve como una hoja rayada, un renglón por nombre", () => {
    const ficha = readFileSync(new URL("../ficha.css", import.meta.url), "utf8");
    expect(ficha).toMatch(/#ta \{[^}]*line-height: 36px;[^}]*repeating-linear-gradient\(transparent 0 35px, var\(--f-linea\) 35px 36px\) local/);
  });
});

describe("las líneas de alrededor de la lista, cortas", () => {
  it("el cuadro del stand dice que son rondas, y el del celular que se juega: no se confunden entre sí", () => {
    expect(T.es.standLink).toBe("Rondas de stand");
    expect(T.en.standLink).toBe("Booth rounds");
    expect(html).toContain('<span data-i="standLink">Rondas de stand</span></button>');
    expect(html).not.toContain('class="etq"');
  });

  it("el juego desde el celular no se llama como un modo: En vivo y Live ya nombran otras cosas", () => {
    expect(T.es.jiLink).toBe("Jugar en celulares");
    expect(T.en.jiLink).toBe("Play on phones");
    for (const l of ["es", "en"] as const) {
      for (const k of ["modeOfficial", "modeTest", "espQrBoton"]) expect(String(T[l].jiLink), `${l}.${k}`).not.toBe(String(T[l][k as keyof typeof T.es]));
      expect(String(T[l].jiLink)).not.toMatch(/^(En vivo|Live)$/);
    }
  });

  it("el pie de la lista en grande pregunta y avisa en dos frases cortas", () => {
    expect(T.es.salaPie).toBe("¿Falta alguien o se repite? Después de sellar no cambia.");
    expect(T.en.salaPie).toBe("Someone missing or repeated? After sealing, nothing changes.");
  });

  it("ninguna lleva punto y coma, comillas angulares, raya larga, punto medio ni signos de exclamación", () => {
    const claves = ["placeholder", "otroNombre", "standLink", "salaPie"];
    for (const l of ["es", "en"] as const) {
      for (const k of claves) expect(String(T[l][k]), `${l}.${k}`).not.toMatch(/[;«»—·!¡]/u);
    }
  });
});

describe("el teclado del celular", () => {
  it("pone mayúscula en cada palabra", () => {
    expect(cuadro()).toContain('autocapitalize="words"');
  });

  it("no corrige los apellidos", () => {
    expect(cuadro()).toContain('autocorrect="off"');
    expect(cuadro()).toContain('spellcheck="false"');
  });

  it("muestra la tecla de bajar de renglón", () => {
    expect(cuadro()).toContain('enterkeyhint="enter"');
  });
});

describe("lo que mide el cuadro", () => {
  it("entran por lo menos cuatro renglones de 16 px con interlineado de 1,5", () => {
    const alto = /#ta \{ min-height: calc\((\d+(?:\.\d+)?)em \+ 28px\); \}/.exec(css)?.[1];
    expect(alto).toBeDefined();
    // El relleno (12 px) y el borde (2 px) de cada lado ya van en los 28 px: lo que queda es para el texto.
    const renglones = (Number(alto) * 16) / (16 * 1.5);
    expect(renglones).toBeGreaterThanOrEqual(4);
  });

  it("el tamaño de letra del cuadro sigue en 16 px, que es lo que da la cuenta de arriba", () => {
    expect(css).toMatch(/textarea, input, select,[^{]*\{ font-size: 16px; \}/);
    expect(css).toContain("textarea { line-height: 1.5; }");
  });
});
