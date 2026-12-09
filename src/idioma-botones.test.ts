// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El botón de idioma de la cabecera (issue 265): los dos botones, ES y EN, se
 * muestran en todas las páginas y en todos los anchos, y cada uno dice qué
 * hace para el lector de pantalla y en el título. El nombre va en el idioma
 * del botón y en el de la página: en español, EN dice "English (inglés)".
 *
 * La primera parte lee los HTML de la raíz, tal como quedan antes de que corra
 * el JavaScript. La segunda arma una cabecera como la de `src/pagina.ts` y
 * comprueba que el cambio de idioma repinte los nombres.
 */

/** El valor de un atributo de la etiqueta del botón con ese id. */
const atributo = (html: string, id: string, nombre: string): string => {
  const etiqueta = html.match(new RegExp(`<button\\b[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? "";
  return etiqueta.match(new RegExp(`\\s${nombre}="([^"]*)"`))?.[1] ?? "";
};

// Atemperar el movimiento reducido va fuera de los describe: vi.hoisted solo vive al nivel superior del módulo.
const h = vi.hoisted(() => ({ reduce: false }));


describe("el botón de idioma en las páginas de la raíz", () => {
  const paginas = readdirSync(".").filter((f) => f.endsWith(".html"));

  it("hay páginas con cabecera para revisar", () => {
    const conIdiomas = paginas.filter((p) => readFileSync(p, "utf8").includes('nav class="langs"'));
    expect(conIdiomas.length).toBeGreaterThan(10);
  });

  it("cada botón de idioma lleva aria-label y title con el nombre en español", () => {
    for (const pagina of paginas) {
      const html = readFileSync(pagina, "utf8");
      if (!html.includes('nav class="langs"')) continue;
      for (const [id, nombre] of [
        ["l-es", "Español (español)"],
        ["l-en", "English (inglés)"],
      ] as const) {
        expect(atributo(html, id, "aria-label"), `${pagina} #${id}: aria-label`).toBe(nombre);
        expect(atributo(html, id, "title"), `${pagina} #${id}: title`).toBe(nombre);
      }
    }
  });
});

describe("lo que arma src/pagina.ts", () => {
  beforeEach(() => {
    h.reduce = false;
    // jsdom no tiene matchMedia: la página consulta movimiento reducido y hover (estilos-atencion.ts).
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("prefers-reduced-motion") ? h.reduce : false,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    document.body.innerHTML =
      '<header><div class="bar"><nav class="langs" aria-label="idioma">' +
      '<button id="l-es" class="on" data-i-aria="langEs" data-i-title="langEs">es</button>' +
      '<button id="l-en" data-i-aria="langEn" data-i-title="langEn">en</button>' +
      "</nav></div></header>" +
      `<script type="application/json" id="textos">${JSON.stringify({
        es: { langEs: "Español (español)", langEn: "English (inglés)" },
        en: { langEs: "Español (Spanish)", langEn: "English (English)" },
      })}</script>`;
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
  });

  it("pinta el nombre accesible en los dos idiomas, como el diccionario de la cabecera", async () => {
    await import("./pagina");
    const { setLang } = await import("./idioma");
    const es = document.getElementById("l-es") as HTMLButtonElement;
    const en = document.getElementById("l-en") as HTMLButtonElement;
    // En español, el ejemplo del issue: EN dice English (inglés).
    setLang("es");
    expect(es.getAttribute("aria-label")).toBe("Español (español)");
    expect(es.getAttribute("title")).toBe("Español (español)");
    expect(en.getAttribute("aria-label")).toBe("English (inglés)");
    expect(en.getAttribute("title")).toBe("English (inglés)");
    // En inglés, el nombre del otro idioma pasa a estar en inglés.
    setLang("en");
    expect(es.getAttribute("aria-label")).toBe("Español (Spanish)");
    expect(es.getAttribute("title")).toBe("Español (Spanish)");
    expect(en.getAttribute("aria-label")).toBe("English (English)");
    expect(en.getAttribute("title")).toBe("English (English)");
  });
});
