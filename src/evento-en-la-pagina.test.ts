// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { cargaElEvento } from "./evento-en-la-pagina";

/**
 * La inscripción en tu evento se baja con `import()` y solo en las páginas que traen su bloque: la página del celular de quien se
 * anota importa `pagina.ts` y no puede cargar nada del cobro del evento (`campana/evento-paridad.test.ts`). Las páginas se
 * cargan tal como están escritas.
 */

const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
const cuerpo = (f: string): string => /<body[^>]*>([\s\S]*)<\/body>/.exec(leer(f))?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("cargaElEvento", () => {
  it.each(["precios.html", "terminos.html"])("%s trae su bloque en un molde: baja el texto del evento", (pagina) => {
    document.body.innerHTML = cuerpo(pagina);
    expect(cargaElEvento(document)).toBe(true);
  });

  it.each(["participar.html", "juegos.html", "historia.html", "seguridad.html"])("%s no trae nada del evento: no baja nada", (pagina) => {
    document.body.innerHTML = cuerpo(pagina);
    expect(cargaElEvento(document)).toBe(false);
  });

  it("con el bloque ya en la página o un texto con la otra clave, también baja", () => {
    document.body.innerHTML = '<section data-evento><p data-i="prEvento"></p></section>';
    expect(cargaElEvento(document)).toBe(true);
    document.body.innerHTML = '<p data-i="prComision" data-i-con-evento="prComisionEvento"></p>';
    expect(cargaElEvento(document)).toBe(true);
  });
});

describe("pagina.ts", () => {
  const fuente = leer("src/pagina.ts");

  it("no importa evento-texto de entrada: lo baja con import(), después de mirar la página", () => {
    expect(fuente).not.toMatch(/^\s*import\b[^;]*["']\.\/evento-texto["']/mu);
    expect(fuente).toContain('import("./evento-texto")');
    expect(fuente).toContain("if (cargaElEvento(document))");
  });

  it("pinta el evento en cada cambio de idioma, después de la comisión y antes del primer setLang", () => {
    const comision = fuente.indexOf("onLangChange(() => pintarLaComision(document))");
    const evento = fuente.indexOf("m?.pintarElEvento(document)");
    const primero = fuente.indexOf("setLang(initialLang())");
    expect(comision).toBeGreaterThan(-1);
    expect(evento).toBeGreaterThan(comision);
    expect(primero).toBeGreaterThan(evento);
  });
});
