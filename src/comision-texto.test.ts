// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { totalConEnvios } from "./campana/comision";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { MAXIMO_HASTA_EL_SORTEO_MS } from "./campana/crear/horas";
import { TEXTOS_CREAR_CAMPANA } from "./campana/textos-crear";
import { comisionTexto, conLaComision, premiosDelEjemplo } from "./comision-texto";
import { pintarLaComision } from "./plata-de-la-pagina";
import { T, onLangChange, setLang } from "./i18n";

/**
 * Lo que paga una empresa, dicho en las páginas públicas: los números salen de la configuración del build, y sin ella las páginas traen su
 * bloque en un molde cerrado y no dicen nada. Las páginas se cargan tal como están escritas, sin red. Que el ejemplo sea lo que exige la sala
 * lo mira `sala/activar-ejemplo-de-precios.test.ts`.
 */

const CONFIGURADA = {
  VITE_EVENTO_EMPRESA_PRECIO: "6.99",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_EVENTO_EMPRESA_BS: "80",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_PREMIO_COSTO: "1.99",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const DURO = String.fromCharCode(0xa0);

const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
const cuerpo = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(leer(f))?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
const dicho = (el: Element | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const MARCADOR = /\{[a-z]+\}/;

let prendida = false;
beforeAll(() => {
  onLangChange((l) => pintarLaComision(document, prendida ? comisionTexto(l, CONFIGURADA) : null));
});
beforeEach(() => {
  prendida = false;
  // Sin el cobro configurado, aunque la máquina que corre las pruebas tenga las variables en su `.env.local`.
  for (const k of Object.keys(CONFIGURADA)) vi.stubEnv(k, "");
  setLang("es");
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("los números", () => {
  it("sin configuración, o con una variable de menos, no se dice nada", () => {
    for (const env of [{}, { ...CONFIGURADA, VITE_COMISION_CUENTA: "" }, { ...CONFIGURADA, VITE_EVENTO_EMPRESA_PRECIO: "" }]) for (const l of ["es", "en"] as const) expect(comisionTexto(l, env)).toBeNull();
    expect(comisionTexto("es")).toBeNull();
  });

  it("salen de la configuración, con coma en español y punto en inglés", () => {
    expect(comisionTexto("es", CONFIGURADA)).toEqual({ p: "6,99", b: ` o Bs${DURO}80`, bs: `O Bs${DURO}80 si nos escribís. `, x: " Por ahora se paga en dólares digitales. Para pagar en bolivianos, escribinos.", q: "250", t: "10", d: "8", c: "1,99", n: "3", u: "20", e: "72,96", h: "7", o: "12", v: "7" });
    expect(comisionTexto("en", CONFIGURADA)).toMatchObject({ p: "6.99", b: ` or Bs${DURO}80`, bs: `Or Bs${DURO}80 if you write to us. `, x: " For now you pay in digital dollars. To pay in bolivianos, write to us.", c: "1.99", e: "72.96" });
  });

  it("con otros números dicen otros, y sin los bolivianos no queda nada en su lugar", () => {
    const c = comisionTexto("es", { ...CONFIGURADA, VITE_EVENTO_EMPRESA_PRECIO: "8.50", VITE_EVENTO_EMPRESA_PERSONAS: "100", VITE_EVENTO_EMPRESA_BS: "", VITE_PREMIO_COSTO: "" });
    expect(c).toMatchObject({ p: "8,50", q: "100", b: "", bs: "", x: "", c: "0,50", e: "70,00" });
    expect(totalConEnvios(premiosDelEjemplo(), 85_000_000n, 5_000_000n)).toBe(700_000_000n);
  });

  it("las horas en que se anota la gente son las que deja el armador", () => {
    expect(comisionTexto("es", CONFIGURADA)?.o).toBe(String(MAXIMO_HASTA_EL_SORTEO_MS / 3_600_000));
  });
});

describe("los moldes de una página", () => {
  const NUMEROS = comisionTexto("es", CONFIGURADA);
  const molde = (): string =>
    `<template data-con-comision><section data-comision><h2 data-i="x">Cuánto</h2><p data-i="y">Organizar cuesta {p}{b}, y da {e}.</p></section></template>` +
    `<p data-i="z">Afuera {p} queda como está.</p>`;

  it("con el cobro abre el molde y cambia los marcadores en cada texto del bloque, y solo ahí, las veces que se llame", () => {
    document.body.innerHTML = molde();
    pintarLaComision(document, NUMEROS);
    const una = document.body.innerHTML;
    pintarLaComision(document, NUMEROS);
    expect(document.body.innerHTML).toBe(una);
    expect(document.querySelector("template")).toBeNull();
    expect(document.querySelector('[data-i="y"]')?.textContent).toBe(`Organizar cuesta 6,99 o Bs${DURO}80, y da 72,96.`);
    expect(document.querySelector('[data-i="z"]')?.textContent).toBe("Afuera {p} queda como está.");
  });

  it("sin el cobro deja el molde cerrado y la página como estaba", () => {
    for (const nada of [null, undefined]) {
      document.body.innerHTML = molde();
      const antes = document.body.innerHTML;
      pintarLaComision(document, nada);
      expect(document.body.innerHTML).toBe(antes);
    }
  });

  it("un texto con un enlace lleva sus números y el enlace", () => {
    document.body.innerHTML = `<template data-con-comision><section data-comision><p data-i-html="tmComisionDevuelve">x</p></section></template>`;
    pintarLaComision(document, NUMEROS);
    expect(document.querySelector("p a")?.getAttribute("href")).toBe("mailto:hola@tinkazo.app");
    expect(dicho(document.querySelector("p"))).toContain("dentro de los 7 días de pagar");
  });

  it("un elemento con otra clave para cuando hay cobro pasa a usarla, con el precio", () => {
    document.body.innerHTML = `<p data-i="prNote" data-i-con-comision="prNoteComision">hoy</p>`;
    pintarLaComision(document, null);
    expect(document.querySelector("p")?.textContent).toBe("hoy");
    pintarLaComision(document, NUMEROS);
    expect(document.querySelector("p")?.dataset.i).toBe("prNoteComision");
    expect(document.querySelector("p")?.textContent).toContain("Si tu gente se anota sola, con un QR y tu marca, pagás US$ 6,99.");
  });
});

describe.each([
  { pagina: "terminos.html", texto: "tmComisionB", moldes: [["tmComisionT", "tmComisionB", "tmComisionDevuelve"]] },
  {
    pagina: "precios.html",
    texto: "prComision",
    moldes: [
      ["prCardCompany", "prCardCompanyPrice", "prCardCompanyLine", "prComisionLink"],
      ["prComisionT", "prComision", "prComisionAntes", "prComisionEscribir"],
    ],
  },
])("$pagina", ({ pagina, texto, moldes }) => {
  const montar = (): void => void (document.body.innerHTML = cuerpo(pagina));
  const claves = (m: HTMLTemplateElement): (string | undefined)[] => [...m.content.querySelectorAll<HTMLElement>("[data-i], [data-i-html]")].map((el) => el.dataset.i ?? el.dataset.iHtml);

  it("trae sus moldes, con el texto en español del diccionario y ningún número escrito", () => {
    montar();
    const encontrados = [...document.querySelectorAll<HTMLTemplateElement>("template[data-con-comision]")];
    expect(encontrados.map(claves)).toEqual(moldes);
    for (const m of encontrados) {
      for (const el of m.content.querySelectorAll<HTMLElement>("[data-i], [data-i-html]")) {
        const clave = el.dataset.i ?? el.dataset.iHtml ?? "";
        const suelto = document.createElement("p");
        suelto.innerHTML = String(T.es[clave]);
        expect(dicho(el), clave).toBe(dicho(suelto));
        expect(dicho(el), clave).not.toMatch(/\d/);
      }
    }
  });

  it("sin el cobro configurado la página no dice nada de él", () => {
    montar();
    setLang("es");
    expect(document.querySelector("[data-comision]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/6,99|\{[pqbe]\}/);
  });

  it("con el cobro dice los números en cada idioma, ida y vuelta, y no deja marcadores", () => {
    montar();
    prendida = true;
    for (const l of ["es", "en", "es"] as const) {
      setLang(l);
      const todo = [...document.querySelectorAll("[data-comision]")].map(dicho).join(" ");
      for (const n of l === "es" ? ["6,99", "o Bs 80", "250", "1,99"] : ["6.99", "or Bs 80", "250", "1.99"]) expect(todo, `${l} ${n}`).toContain(n);
      expect(todo).not.toMatch(MARCADOR);
      expect(dicho(document.querySelector(`[data-i="${texto}"]`))).toMatch(l === "es" ? /^Organizar un sorteo con tu marca cuesta/ : /^Organizing a draw with your brand costs/);
    }
  });
});

describe("los textos", () => {
  const CLAVES = ["prCardCompany", "prCardCompanyPrice", "prCardCompanyLine", "prComisionT", "prComision", "prComisionAntes", "prComisionEscribir", "prNoteComision", "tmComisionT", "tmComisionB", "tmComisionDevuelve"];

  it("están en los dos idiomas, con los mismos marcadores", () => {
    const marcadores = (t: unknown): string[] => [...String(t).matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(marcadores(T.en[k]), k).toEqual(marcadores(T.es[k]));
    }
  });

  /** El texto sin sus enlaces: lo que va entre un menor y un mayor no se lee. */
  const sinEtiquetas = (html: string): string => html.split("<").map((parte, i) => (i ? parte.slice(parte.indexOf(">") + 1) : parte)).join("");

  it("se escriben como el resto: sin signos que no van, sin palabras de azar y el inglés en ASCII", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of CLAVES) {
        const t = conLaComision(sinEtiquetas(String(T[l][k])), comisionTexto(l, CONFIGURADA)!);
        expect(t, `${l}.${k}`).not.toMatch(/[;«»"“”—–·¡!]/u);
        expect(t, `${l}.${k}`).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|fees?)\b/iu);
        if (l === "en") expect(t.replaceAll(DURO, " "), k).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });

  it("el precio es de quien organiza, y dice que participar y comprobar es gratis", () => {
    for (const k of ["prComision", "tmComisionB"]) {
      expect(T.es[k], k).toMatch(/Organizar un sorteo con tu marca cuesta/);
      expect(T.en[k], k).toMatch(/Organizing a draw with your brand costs/);
    }
    // Donde no está el detalle al lado se dice qué se cobra: que la gente se anote sola. Girar la ruleta con tu logo y tu lista no paga.
    expect(T.es.prNoteComision).toMatch(/Si tu gente se anota sola, con un QR y tu marca, pagás US\$ \{p\}\./);
    expect(T.en.prNoteComision).toMatch(/If people sign up on their own, with a QR code and your brand, you pay US\$ \{p\}\./);
    expect(T.es.prNoteComision).toMatch(/Participar y comprobar es gratis, siempre/);
  });

  it("los Términos dicen qué incluye el pago con palabras simples, también en el HTML", () => {
    expect(T.es.tmComisionB).toContain("Incluye el evento en la red de verdad para ese sorteo. Los premios van aparte.");
    expect(T.en.tmComisionB).toContain("It includes the event on the real network for that draw. The prizes are separate.");
    expect(readFileSync("terminos.html", "utf8")).toContain("Incluye el evento en la red de verdad para ese sorteo. Los premios van aparte.");
  });

  it("cada lugar que dice el precio en bolivianos dice también cómo se paga así, y sin ese precio no dice nada", () => {
    const dicho = (l: "es" | "en", k: string, bolivianos: string): string => conLaComision(String(T[l][k]), comisionTexto(l, { ...CONFIGURADA, VITE_EVENTO_EMPRESA_BS: bolivianos })!).replaceAll(DURO, " ");
    expect(dicho("es", "prCardCompanyLine", "80")).toBe("O Bs 80 si nos escribís. Hasta 250 personas, más enviar premios.");
    expect(dicho("en", "prCardCompanyLine", "80")).toBe("Or Bs 80 if you write to us. Up to 250 people. Sending is extra.");
    expect(dicho("es", "tmComisionB", "80")).toMatch(/o Bs 80.*se paga en dólares digitales\. Para pagar en bolivianos, escribinos\. Incluye/);
    expect(dicho("en", "tmComisionB", "80")).toMatch(/or Bs 80.*you pay in digital dollars\. To pay in bolivianos, write to us\. It includes/);
    for (const l of ["es", "en"] as const) for (const k of ["prCardCompanyLine", "tmComisionB"]) expect(dicho(l, k, ""), k).not.toMatch(/Bs|bolivianos| {2}/);
  });

  it("donde se dice que se devuelve, se dice el plazo, los Términos dicen a quién pedirlo, y cambiar el día no tiene plazo", () => {
    for (const l of ["es", "en"] as const) {
      for (const t of [T[l].prComision, T[l].tmComisionDevuelve, TEXTOS_CREAR_CAMPANA[l].ccAntesDePagar]) expect(String(t)).toMatch(/\{(?:v|dias)\} (?:días|days)/);
      expect(String(T[l].tmComisionDevuelve)).toContain("hola@tinkazo.app");
    }
    // El plazo cuenta desde el pago en los tres, y antes de pagar se devuelve lo que se le paga a Tinkazo, no el total con los premios.
    for (const t of [T.es.prComision, T.es.tmComisionDevuelve, TEXTOS_CREAR_CAMPANA.es.ccAntesDePagar]) expect(String(t)).toMatch(/días (?:desde que pagás|de pagar|desde el pago)/);
    for (const t of [T.en.prComision, T.en.tmComisionDevuelve, TEXTOS_CREAR_CAMPANA.en.ccAntesDePagar]) expect(String(t)).toMatch(/days of paying/);
    for (const l of ["es", "en"] as const) {
      expect(String(TEXTOS_CREAR_CAMPANA[l].ccAntesDePagar)).toContain("{precio}");
      for (const t of [T[l].prComision, TEXTOS_CREAR_CAMPANA[l].ccAntesDePagar]) expect(String(t)).not.toMatch(/\btodo\b|everything/);
    }
    expect(T.es.tmComisionDevuelve).toMatch(/te devolvemos entero el anterior, sin plazo, si no sellaste su lista/);
    expect(T.en.tmComisionDevuelve).toMatch(/refund the earlier one in full, with no deadline, if you did not seal its list/);
  });

  it("el detalle dice qué se paga, que una lista propia con el logo no lo paga, y no repite la tarjeta", () => {
    expect(T.es.prComision).toMatch(/tu gente se anota sola/);
    expect(T.en.prComision).toMatch(/people sign up on their own/);
    expect(T.es.prComisionAntes).toMatch(/^Sortear tu propia lista con tu logo no paga este precio\./);
    expect(T.en.prComisionAntes).toMatch(/^Drawing from your own list with your logo does not carry this price\./);
    for (const l of ["es", "en"] as const) expect(`${T[l].prComision} ${T[l].prComisionAntes}`).not.toMatch(/siempre lo mismo|always the same|es gratis|are free/);
  });

  it("lo que conviene saber antes de pagar va corto en Precios, y las condiciones en los Términos", () => {
    expect(T.es.prComision).toMatch(/en una pantalla.*te devolvemos los US\$ \{p\}\.$/);
    expect(T.en.prComision).toMatch(/on a screen.*get your \{p\} back\.$/);
    expect(T.es.tmComisionB).toMatch(/\{o\} horas antes del sorteo.*impreso o en Instagram todavía no sirve.*factura/);
    expect(T.en.tmComisionB).toMatch(/\{o\} hours before the draw.*printed or on Instagram yet.*invoices/);
    for (const l of ["es", "en"] as const) {
      const C = comisionTexto(l, CONFIGURADA);
      if (C === null) throw new Error("falta el cobro");
      // En un celular entra de un vistazo: el detalle entero, con sus números, es corto, y el botón es una palabra o dos.
      expect(conLaComision(`${T[l].prComision} ${T[l].prComisionAntes}`, C).length, l).toBeLessThan(500);
      expect(String(T[l].prComisionEscribir).length, l).toBeLessThan(15);
      expect(String(TEXTOS_CREAR_CAMPANA[l].ccAntesDePagar).length, l).toBeLessThan(80);
    }
  });
});
