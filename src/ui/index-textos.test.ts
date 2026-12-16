import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

describe("index.html, la herramienta", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

  it("cada texto marcado con data-i existe como cadena en español y en inglés", () => {
    // Una clave que falta no rompe nada a la vista en español: queda el texto
    // del markup. Pero al pasar a inglés se queda en español, o vacío, y en el
    // proyector se nota. Las claves con variantes no sirven en el markup.
    const claves = new Set([...html.matchAll(/\bdata-(?:i|i-html|i-ph|i-title|i-aria)="([^"]+)"/g)].map((m) => m[1] as string));
    const faltan = (["es", "en"] as const).flatMap((l) => [...claves].filter((k) => typeof T[l][k] !== "string").map((k) => `${l}.${k}`));
    expect(claves.size).toBeGreaterThan(50);
    expect(faltan).toEqual([]);
  });

  it("los ids de los que dependen los auditores y el sitio siguen en su lugar", () => {
    // `grep -rn "getElementById\|\$(\"" scripts/*.mjs src`: renombrar uno rompe un auditor o el sorteo.
    const ids = [
      "btn-freeze", "btn-draw", "btn-again-sin", "btn-again-nueva", "btn-proof", "btn-grande", "btn-espera", "btn-sample",
      "sec-frozen", "sec-draw", "sec-participants", "winner-box", "winner-cards", "again-row", "again-note", "wait-box", "wait-left",
      "st-skip", "stadium", "g-race", "g-sapo", "g-trompo", "g-chovena", "g-pinata", "g-wheel", "g-quien",
      "g-trueque", "g-teleferico", "g-oruro", "ta", "nw", "names", "pace",
      // Lo que sigue (siguiente.ts): el indicador de pasos y la barra.
      "pasos", "siguiente", "sig-paso", "sig-btn", "sig-aviso", "juego-actual", "btn-cambiar", "gamepick", "again-acciones",
      // El primer sorteo (22 de octubre de 2026): la cuenta, la oferta, el tutorial y el ensayo.
      "gate", "btn-pegar", "sellar-resumen", "ya-entraste", "btn-como", "como-panel",
      "btn-ensayo", "ensayo-banda", "ensayo-guia", "ensayo-fin", "ens-mio", "ens-otro", "ens-salir", "btn-otro-juego", "juego-nota",
      // La red antes de sellar (red.ts): la caja, "Revisar la red" y la nota de un sorteo sin sello.
      "red-estado", "red-fila", "btn-red", "btn-red-txt", "sin-sello-nota",
      // La ficha (ficha.ts): Más formas, Más opciones y lo que cuelga de ellos.
      "mas-formas", "btn-mas-formas", "csv", "csv-luma", "luma-q", "luma-ayuda", "btn-stand", "btn-interactivos", "mas-opciones", "btn-varias", "logo-poner",
      "btn-rules-pre", "sellar-oficial", "btn-sala", "btn-otro-nombre", "prize", "prize-chips", "prize-plata", "lista-cuenta", "turnos-opcion", "cupo-linea",
    ];
    const faltan = ids.filter((id) => !new RegExp(`\\bid="${id}"`).test(html));
    expect(faltan).toEqual([]);
  });

  it("ningún id se repite dentro de una misma página: getElementById toma el primero y lo otro queda muerto", () => {
    // Hasta el 26 de octubre de 2026 el pliegue de la lista y la lista del menú "Más" se llamaban los dos "mas-lista":
    // plegable.ts encontraba el menú, que no es un <details>, y no abría nada.
    const raiz = new URL("../../", import.meta.url);
    const paginas = readdirSync(raiz).filter((f) => f.endsWith(".html"));
    expect(paginas).toContain("index.html");
    for (const pagina of paginas) {
      const fuente = readFileSync(new URL(pagina, raiz), "utf8");
      const ids = [...fuente.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);
      const repetidos = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
      expect({ pagina, repetidos }).toEqual({ pagina, repetidos: [] });
    }
  });

  it("Más opciones es un <details>, con un solo nombre en todos los modos", () => {
    expect(html).toMatch(/<details[^>]*\bid="mas-opciones"[^>]*>\s*<summary[^>]*data-i="masOpciones">/);
  });

  it("el tutorial, la línea de la cuenta y los dos pliegues de la ficha no tienen ningún botón de color", () => {
    // La única acción principal de la pantalla es la del paso (docs/ux.md). "¿Cómo se usa?" es secundario.
    const bloque = (id: string): string => {
      const i = html.indexOf(`id="${id}"`);
      const etiqueta = html.lastIndexOf("<", i);
      const nombre = /^<(\w+)/.exec(html.slice(etiqueta))?.[1] ?? "";
      return html.slice(etiqueta, html.indexOf(`</${nombre}>`, i));
    };
    for (const id of ["como-panel", "gate", "mas-formas", "mas-opciones"]) expect(bloque(id), id).not.toMatch(/class="[^"]*\bprimary\b/);
    expect(bloque("btn-como")).not.toMatch(/\bprimary\b/);
  });

  it("\"Cargar ejemplo\" ya no está a la vista en el markup: en una red con contrato lo reemplaza el ensayo", () => {
    // participants.ts lo esconde en una red con contrato; queda en la página para los auditores (.click()).
    expect(html).toMatch(/id="btn-ensayo"[^>]*data-entrar-ensayo/);
  });

  it("lo que sigue después del ganador va pegado al ganador, antes de 'Mostrar en grande' y de la verificación", () => {
    const en = (id: string): number => html.indexOf(`id="${id}"`);
    expect(en("winner-cards")).toBeGreaterThan(0);
    expect(en("again-row")).toBeGreaterThan(en("winner-cards"));
    expect(en("btn-grande")).toBeGreaterThan(en("again-row"));
    expect(html.indexOf('class="verify"')).toBeGreaterThan(en("again-row"));
  });

  it("en la lista sellada el botón de sortear va antes del selector de juegos", () => {
    const en = (id: string): number => html.indexOf(`id="${id}"`);
    expect(en("btn-draw")).toBeGreaterThan(en("wait-box"));
    expect(en("btn-draw")).toBeLessThan(en("g-race"));
  });
});
