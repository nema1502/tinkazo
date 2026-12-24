// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { comisionTexto, conLaComision } from "./comision-texto";
import { pintarLaComision } from "./plata-de-la-pagina";
import { T, onLangChange, setLang } from "./i18n";

/**
 * Lo que cobra Tinkazo a una campaña de empresa, dicho en las páginas públicas: los números salen de la configuración del
 * build, y sin ella las páginas traen su bloque en un molde cerrado y no dicen nada. Las páginas se cargan tal como están
 * escritas, sin red.
 */

const CONFIGURADA = {
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};

const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
const cuerpo = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(leer(f))?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
const dicho = (el: Element | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Los números de la configuración de siempre, a mano, para las pruebas de los moldes. */
const NUMEROS = { p: "2 %", m: "1,50", c: "0,50", r: "120", n: "3", u: "40", e: "123,90" };

let prendida = false;
beforeAll(() => {
  onLangChange((l) => pintarLaComision(document, prendida ? comisionTexto(l, CONFIGURADA) : null));
});
beforeEach(() => {
  prendida = false;
  // Sin la comisión configurada, aunque la máquina que corre las pruebas tenga las variables en su `.env.local`.
  vi.stubEnv("VITE_COMISION_PB", "");
  vi.stubEnv("VITE_COMISION_MINIMO", "");
  vi.stubEnv("VITE_COMISION_CUENTA", "");
  setLang("es");
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("los números", () => {
  it("sin configuración no se dice nada, en los dos idiomas", () => {
    expect(comisionTexto("es", {})).toBeNull();
    expect(comisionTexto("en", {})).toBeNull();
  });

  it("con la configuración, en español: 2 %, 1,50, 0,50 de envío y 123,90 para repartir 120 en 3 premios de 40", () => {
    expect(comisionTexto("es", CONFIGURADA)).toEqual({ p: "2\u00a0%", m: "1,50", c: "0,50", r: "120", n: "3", u: "40", e: "123,90" });
  });

  it("en español el número y el signo van con un espacio que no se parte, para que el signo no quede solo en otro renglón", () => {
    const p = comisionTexto("es", CONFIGURADA)?.p ?? "";
    expect(p).toBe("2\u00a0%");
    expect(p).not.toMatch(/ /);
    expect(comisionTexto("es", { ...CONFIGURADA, VITE_COMISION_PB: "250" })?.p).toBe("2,5\u00a0%");
    // Y al pintarla queda igual en el texto, también el del número grande.
    document.body.innerHTML = `<template data-con-comision><div data-comision><p data-i="prCardPercentage">{p}</p><p data-i="prComision">x</p></div></template>`;
    pintarLaComision(document, comisionTexto("es", CONFIGURADA));
    expect(document.querySelector('[data-i="prCardPercentage"]')?.textContent).toBe("2\u00a0%");
    expect(document.querySelector('[data-i="prComision"]')?.textContent).toContain("paga a Tinkazo 2\u00a0% del total");
  });

  it("con la configuración, en inglés: 2%, 1.50, 0.50 de envío y 123.90", () => {
    expect(comisionTexto("en", CONFIGURADA)).toEqual({ p: "2%", m: "1.50", c: "0.50", r: "120", n: "3", u: "40", e: "123.90" });
  });

  it("con otro porcentaje y otro mínimo, otros números", () => {
    const c = comisionTexto("es", { ...CONFIGURADA, VITE_COMISION_PB: "250", VITE_COMISION_MINIMO: "2" });
    expect(c).toEqual({ p: "2,5\u00a0%", m: "2,00", c: "0,50", r: "120", n: "3", u: "40", e: "124,50" });
  });

  it("con una variable de menos no se dice nada", () => {
    expect(comisionTexto("es", { ...CONFIGURADA, VITE_COMISION_CUENTA: "" })).toBeNull();
  });

  it("sin pasarle el entorno, lee el del sitio, que está vacío", () => {
    expect(comisionTexto("es")).toBeNull();
  });

  it("cambia cada marcador del texto por su número", () => {
    expect(conLaComision("{p} de todo, mínimo {m}, envío {c}, {r} en {n} de {u}, ejemplo {e}, otra vez {p}", NUMEROS)).toBe(
      "2 % de todo, mínimo 1,50, envío 0,50, 120 en 3 de 40, ejemplo 123,90, otra vez 2 %",
    );
  });
});

describe("los moldes de una página", () => {
  const molde = (): string =>
    `<template data-con-comision><section data-comision><h2 data-i="x">Cuánto</h2><p data-i="y">Paga {p}, mínimo {m}, carga {e}.</p></section></template>` +
    `<p data-i="z">Afuera {p} queda como está.</p>`;

  it("con la comisión abre el molde y cambia los marcadores en cada texto del bloque", () => {
    document.body.innerHTML = molde();
    pintarLaComision(document, NUMEROS);
    expect(document.querySelector("template")).toBeNull();
    expect(document.querySelector('[data-i="y"]')?.textContent).toBe("Paga 2 %, mínimo 1,50, carga 123,90.");
  });

  it("no toca los textos de afuera del bloque", () => {
    document.body.innerHTML = molde();
    pintarLaComision(document, NUMEROS);
    expect(document.querySelector('[data-i="z"]')?.textContent).toBe("Afuera {p} queda como está.");
  });

  it("sin la comisión deja el molde cerrado y la página como estaba", () => {
    document.body.innerHTML = molde();
    const antes = document.body.innerHTML;
    pintarLaComision(document, null);
    expect(document.body.innerHTML).toBe(antes);
    expect(document.querySelector("[data-comision]")).toBeNull();
  });

  it("sin pasarle los números usa los de la configuración, que está vacía, y no abre nada", () => {
    document.body.innerHTML = molde();
    pintarLaComision(document);
    expect(document.querySelector("template[data-con-comision]")).not.toBeNull();
  });

  it("llamarla dos veces deja lo mismo", () => {
    document.body.innerHTML = molde();
    pintarLaComision(document, NUMEROS);
    const una = document.body.innerHTML;
    pintarLaComision(document, NUMEROS);
    expect(document.body.innerHTML).toBe(una);
  });

  it("un elemento con otra clave para cuando hay comisión pasa a usarla", () => {
    document.body.innerHTML = `<p data-i="prNote" data-i-con-comision="prNoteComision">hoy</p>`;
    pintarLaComision(document, NUMEROS);
    const p = document.querySelector("p");
    expect(p?.dataset.i).toBe("prNoteComision");
    expect(p?.textContent).toBe(T.es.prNoteComision);
  });

  it("sin la comisión ese elemento queda como estaba", () => {
    document.body.innerHTML = `<p data-i="prNote" data-i-con-comision="prNoteComision">hoy</p>`;
    pintarLaComision(document, null);
    expect(document.querySelector("p")?.dataset.i).toBe("prNote");
    expect(document.querySelector("p")?.textContent).toBe("hoy");
  });
});

describe.each([
  { pagina: "terminos.html", texto: "tmComisionB", moldes: [["tmComisionT", "tmComisionB"]] },
  // En precios, la tarjeta de la campaña (el porcentaje, una línea y el enlace a armarla) y, debajo, el detalle con su título.
  {
    pagina: "precios.html",
    texto: "prComision",
    moldes: [
      ["prCardCompany", "prCardPercentage", "prCardCompanyLine", "prComisionLink"],
      ["prComisionT", "prComision"],
    ],
  },
])("$pagina", ({ pagina, texto, moldes }) => {
  const montar = (): void => {
    document.body.innerHTML = cuerpo(pagina);
  };

  it("trae sus moldes de la comisión, cada uno con sus claves en orden", () => {
    montar();
    const encontrados = [...document.querySelectorAll<HTMLTemplateElement>("template[data-con-comision]")];
    expect(encontrados.map((m) => [...m.content.querySelectorAll<HTMLElement>("[data-i]")].map((el) => el.dataset.i))).toEqual(moldes);
  });

  it("el molde trae el texto en español del diccionario, con marcadores y sin el porcentaje ni el mínimo escritos", () => {
    montar();
    const moldes = [...document.querySelectorAll<HTMLTemplateElement>("template[data-con-comision]")];
    const el = moldes.map((m) => m.content.querySelector(`[data-i="${texto}"]`)).find((e) => e !== null) ?? null;
    expect(dicho(el)).toBe(T.es[texto]);
    expect(T.es[texto]).toContain("{p}");
    expect(T.es[texto]).toContain("{m}");
    expect(String(T.es[texto])).not.toMatch(/%|\d[,.]\d/);
  });

  it("sin la comisión configurada la página no dice nada de ella", () => {
    montar();
    setLang("es");
    expect(document.querySelector("[data-comision]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\{[pmcrnue]\}/);
  });

  it("con la comisión, en español, dice 2 %, 1,50 y no deja marcadores", () => {
    montar();
    prendida = true;
    setLang("en");
    setLang("es");
    const bloque = document.querySelector("[data-comision]");
    expect(bloque).not.toBeNull();
    expect(dicho(bloque)).toContain("2 %");
    expect(dicho(bloque)).toContain("1,50");
    expect(dicho(bloque)).not.toMatch(/\{[pmcrnue]\}/);
  });

  it("con la comisión, en inglés, dice 2%, 1.50 y no deja marcadores", () => {
    montar();
    prendida = true;
    setLang("en");
    const bloque = document.querySelector("[data-comision]");
    expect(dicho(bloque)).toContain("2%");
    expect(dicho(bloque)).toContain("1.50");
    expect(dicho(bloque)).not.toMatch(/\{[pmcrnue]\}/);
  });

  it("vuelve a pintar tras cambiar de idioma", () => {
    montar();
    prendida = true;
    setLang("es");
    expect(dicho(document.querySelector(`[data-i="${texto}"]`))).toContain("2 %");
    setLang("en");
    expect(dicho(document.querySelector(`[data-i="${texto}"]`))).toContain("2%");
    setLang("es");
    expect(dicho(document.querySelector(`[data-i="${texto}"]`))).toContain("2 %");
  });
});

describe("la página de precios y la respuesta de hoy", () => {
  it("la nota de arriba pasa al texto con la comisión y dice que las campañas pagan un porcentaje", () => {
    document.body.innerHTML = cuerpo("precios.html");
    prendida = true;
    setLang("en");
    setLang("es");
    const nota = document.querySelector<HTMLElement>(".lead");
    expect(nota?.dataset.i).toBe("prNoteComision");
    expect(dicho(nota)).toBe(T.es.prNoteComision);
  });

  it("sin la comisión la nota de arriba queda como está", () => {
    document.body.innerHTML = cuerpo("precios.html");
    setLang("es");
    expect(document.querySelector<HTMLElement>(".lead")?.dataset.i).toBe("prNote");
  });
});

describe("los textos nuevos", () => {
  const CLAVES = ["prComisionT", "prComision", "prNoteComision", "prCardCompanyLine", "tmComisionT", "tmComisionB"];

  it("están en los dos idiomas", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
    }
  });

  it("llevan los mismos marcadores en los dos idiomas", () => {
    const marcadores = (t: unknown): string[] => [...String(t).matchAll(/\{[a-z]\}/g)].map((m) => m[0]).sort();
    for (const k of CLAVES) expect(marcadores(T.en[k]), k).toEqual(marcadores(T.es[k]));
  });

  it("sin punto y coma, comillas, raya larga, punto medio ni exclamaciones, y sin palabras de azar", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const k of CLAVES) {
        const t = String(T[idioma][k]);
        expect(t, `${idioma}.${k}`).not.toMatch(/[;«»"“”—–·¡!]/u);
        expect(t, `${idioma}.${k}`).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|fee)\b/iu);
      }
    }
  });

  it("el inglés no usa la palabra fee, que es la de la comisión de la red", () => {
    for (const k of CLAVES) expect(String(T.en[k])).not.toMatch(/\bfees?\b/i);
  });
});
