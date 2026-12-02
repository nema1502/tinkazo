// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { comisionTexto, pintarLaComision } from "./comision-texto";
import { conElEvento, eventoTexto, faqConElEvento, pintarElEvento } from "./evento-texto";
import { T, onLangChange, setLang } from "./i18n";

/**
 * La inscripción en tu evento, dicha en las páginas públicas: los precios salen de la configuración del build y, sin el cobro
 * del evento prendido, las páginas traen su bloque en un molde cerrado y la respuesta de la portada queda como está. Con el cobro
 * apagado, que es como corre producción, todo se ve exactamente como antes. Las páginas se cargan tal como están escritas, sin
 * red. Los precios de estas pruebas (3 y 5) son los de la configuración de ejemplo.
 */

const COMISION = {
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
const PRECIOS = { VITE_EVENTO_PRECIO_CHICO: "3", VITE_EVENTO_PRECIO_GRANDE: "5" };
const AMBOS = { ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_CON_DOLARES: "1" };
const SOLO_EN_MANO = { ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1" };
const SOLO_CON_DOLARES = { ...COMISION, ...PRECIOS, VITE_EVENTO_CON_DOLARES: "1" };

const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
const cuerpo = (f: string): string => /<body>([\s\S]*)<\/body>/.exec(leer(f))?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
const dicho = (el: Element | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** El entorno con el que se pinta la página: cada prueba lo elige, y `null` es producción de hoy (todo apagado). */
let entorno: Record<string, unknown> | null = null;
beforeAll(() => {
  // El mismo orden que `src/pagina.ts`: primero la comisión y después el evento, en cada cambio de idioma.
  onLangChange((l) => {
    pintarLaComision(document, entorno === null ? null : comisionTexto(l, entorno));
    pintarElEvento(document, entorno === null ? null : eventoTexto(l, entorno), entorno === null ? null : comisionTexto(l, entorno));
  });
});
beforeEach(() => {
  entorno = null;
  // Sin el cobro configurado, aunque la máquina que corre las pruebas tenga las variables en su `.env.local`.
  for (const k of ["VITE_EVENTO_AL_PAGAR", "VITE_EVENTO_CON_DOLARES", "VITE_EVENTO_PRECIO_CHICO", "VITE_EVENTO_PRECIO_GRANDE", "VITE_COMISION_PB", "VITE_COMISION_MINIMO", "VITE_COMISION_CUENTA"]) {
    vi.stubEnv(k, "");
  }
  setLang("es");
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("los números", () => {
  it("sin configuración no se dice nada, en los dos idiomas, y tampoco sin pasarle el entorno", () => {
    expect(eventoTexto("es", {})).toBeNull();
    expect(eventoTexto("en", {})).toBeNull();
    expect(eventoTexto("es")).toBeNull();
    expect(faqConElEvento({})).toBeNull();
    expect(faqConElEvento()).toBeNull();
  });

  it("con los dos cobros y los precios 3 y 5, en español: 3, 5 y 126,90", () => {
    expect(eventoTexto("es", AMBOS)).toEqual({ chico: "3", grande: "5", x: "126,90" });
  });

  it("en inglés: 3, 5 y 126.90", () => {
    expect(eventoTexto("en", AMBOS)).toEqual({ chico: "3", grande: "5", x: "126.90" });
  });

  it("el ejemplo de 120 en 3 premios de 40 es la inscripción, la comisión de 2,40 y tres envíos de 0,50", () => {
    // 120 de premios, 2,40 de comisión, 3 de inscripción y 1,50 de envíos.
    expect(eventoTexto("es", AMBOS)?.x).toBe("126,90");
    // Con otra inscripción, el ejemplo la sigue: nada está escrito aparte.
    expect(eventoTexto("es", { ...AMBOS, VITE_EVENTO_PRECIO_CHICO: "4" })?.x).toBe("127,90");
  });

  it("un precio con centavos se escribe con dos decimales y uno redondo sin ellos", () => {
    expect(eventoTexto("es", { ...AMBOS, VITE_EVENTO_PRECIO_CHICO: "2.5" })).toMatchObject({ chico: "2,50", grande: "5" });
    expect(eventoTexto("en", { ...AMBOS, VITE_EVENTO_PRECIO_CHICO: "2.5" })).toMatchObject({ chico: "2.50", grande: "5" });
  });

  it("solo con el premio en mano no hay ejemplo de la campaña con dólares", () => {
    expect(eventoTexto("es", SOLO_EN_MANO)).toEqual({ chico: "3", grande: "5", x: null });
  });

  it("solo con los premios en dólares sí hay ejemplo", () => {
    expect(eventoTexto("es", SOLO_CON_DOLARES)).toEqual({ chico: "3", grande: "5", x: "126,90" });
  });

  it("con el cobro apagado, con un precio vacío, malo o por debajo de lo que se puede pagar, no se dice nada", () => {
    const malos: Record<string, unknown>[] = [
      { ...COMISION, ...PRECIOS },
      { ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "0", VITE_EVENTO_CON_DOLARES: "0" },
      { ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1\n" },
      { ...COMISION, VITE_EVENTO_AL_PAGAR: "1" },
      { ...COMISION, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_PRECIO_CHICO: "3" },
      { ...AMBOS, VITE_EVENTO_PRECIO_GRANDE: "tres" },
      { ...AMBOS, VITE_EVENTO_PRECIO_CHICO: "1" },
      { ...AMBOS, VITE_EVENTO_PRECIO_CHICO: "6", VITE_EVENTO_PRECIO_GRANDE: "5" },
      { ...PRECIOS, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_CON_DOLARES: "1" },
    ];
    for (const env of malos) {
      expect(eventoTexto("es", env), JSON.stringify(Object.keys(env))).toBeNull();
      expect(faqConElEvento(env), JSON.stringify(Object.keys(env))).toBeNull();
    }
  });

  it("cambia cada marcador del texto por su precio, y {x} solo si hay ejemplo", () => {
    expect(conElEvento("{chico} y {grande}, {chico}", { chico: "3", grande: "5", x: null })).toBe("3 y 5, 3");
    expect(conElEvento("hasta {chico}: {x}", { chico: "3", grande: "5", x: "126,90" })).toBe("hasta 3: 126,90");
    expect(conElEvento("sin ejemplo {x}", { chico: "3", grande: "5", x: null })).toBe("sin ejemplo {x}");
  });
});

describe("los moldes de una página", () => {
  const molde = (): string =>
    `<template data-con-evento><section data-evento><h2 data-i="x">Evento</h2><p data-i="y">Hasta 150, {chico}. Hasta 300, {grande}.</p></section></template>` +
    `<p data-i="z">Afuera {chico} queda como está.</p>` +
    `<p data-i="w" data-i-con-evento="v">hoy {x}</p>`;
  const NUMEROS = { chico: "3", grande: "5", x: "126,90" };

  it("con el cobro abre el molde y cambia los marcadores en cada texto del bloque", () => {
    document.body.innerHTML = molde();
    pintarElEvento(document, NUMEROS, null);
    expect(document.querySelector("template")).toBeNull();
    expect(document.querySelector('[data-i="y"]')?.textContent).toBe("Hasta 150, 3. Hasta 300, 5.");
  });

  it("no toca los textos de afuera del bloque", () => {
    document.body.innerHTML = molde();
    pintarElEvento(document, NUMEROS, null);
    expect(document.querySelector('[data-i="z"]')?.textContent).toBe("Afuera {chico} queda como está.");
  });

  it("sin el cobro deja el molde cerrado y la página como estaba", () => {
    document.body.innerHTML = molde();
    const antes = document.body.innerHTML;
    pintarElEvento(document, null, null);
    expect(document.body.innerHTML).toBe(antes);
    expect(document.querySelector("[data-evento]")).toBeNull();
  });

  it("sin pasarle los precios usa los de la configuración, que está vacía, y no abre nada", () => {
    document.body.innerHTML = molde();
    pintarElEvento(document);
    expect(document.querySelector("template[data-con-evento]")).not.toBeNull();
  });

  it("llamarla dos veces deja lo mismo", () => {
    document.body.innerHTML = molde();
    pintarElEvento(document, NUMEROS, null);
    const una = document.body.innerHTML;
    pintarElEvento(document, NUMEROS, null);
    expect(document.body.innerHTML).toBe(una);
  });

  it("un elemento con otra clave para cuando hay ejemplo pasa a usarla, y sin ejemplo queda como estaba", () => {
    const claves = T.es as Record<string, unknown>;
    claves.v = "ahora {chico} y {x}";
    try {
      document.body.innerHTML = molde();
      pintarElEvento(document, { ...NUMEROS, x: null }, null);
      const el = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-i-con-evento]");
      expect(el()?.textContent).toBe("hoy {x}");
      expect(el()?.dataset.i).toBe("w");
      pintarElEvento(document, NUMEROS, null);
      expect(el()?.textContent).toBe("ahora 3 y 126,90");
      expect(el()?.dataset.i).toBe("v");
    } finally {
      delete claves.v;
    }
  });
});

describe("la regla que manda: con el cobro apagado, las páginas son las de siempre", () => {
  it.each(["precios.html", "terminos.html"])("%s deja su molde cerrado, sin precios ni marcadores a la vista", (pagina) => {
    document.body.innerHTML = cuerpo(pagina);
    const molde = document.querySelector("template[data-con-evento]")?.innerHTML;
    expect(molde).toBeTruthy();
    entorno = null;
    setLang("en");
    setLang("es");
    expect(document.querySelector("[data-evento]")).toBeNull();
    expect(document.querySelector("template[data-con-evento]")?.innerHTML).toBe(molde);
    expect(document.body.textContent).not.toMatch(/\{(?:chico|grande|x)\}/);
    expect(document.body.textContent).not.toContain("por todo el evento");
    expect(document.body.textContent).not.toContain("126,90");
    expect(document.querySelector('[data-i-con-evento]')?.getAttribute("data-i") ?? "").not.toMatch(/Evento$/);
  });

  it("la respuesta de la portada del diccionario no dice nada del evento", () => {
    expect(String(T.es.faq3a)).not.toContain("por todo el evento");
    expect(String(T.en.faq3a)).not.toContain("for the whole event");
  });

  it("el diccionario del sitio no agrega nada a la portada con cada combinación apagada o mal escrita", async () => {
    const apagadas: Record<string, string>[] = [
      {},
      { ...COMISION, ...PRECIOS },
      { ...COMISION, VITE_EVENTO_AL_PAGAR: "1", VITE_EVENTO_CON_DOLARES: "1" },
      { ...COMISION, ...PRECIOS, VITE_EVENTO_AL_PAGAR: "0", VITE_EVENTO_CON_DOLARES: "0" },
    ];
    for (const env of apagadas) {
      vi.resetModules();
      vi.unstubAllEnvs();
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      const { T: dic } = await import("./i18n");
      expect(String(dic.es.faq3a), JSON.stringify(Object.keys(env))).not.toContain("por todo el evento");
      expect(String(dic.en.faq3a), JSON.stringify(Object.keys(env))).not.toContain("for the whole event");
    }
  });
});

describe("el diccionario del sitio con el cobro prendido", () => {
  async function faq(env: Record<string, string>): Promise<{ es: string; en: string }> {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const { T: dic } = await import("./i18n");
    return { es: String(dic.es.faq3a), en: String(dic.en.faq3a) };
  }

  it("la respuesta de cuánto cuesta suma lo que paga quien organiza por todo el evento y que anotarse es gratis", async () => {
    const hoy = await faq(COMISION);
    const con = await faq(AMBOS);
    expect(con.es.startsWith(hoy.es)).toBe(true);
    expect(con.en.startsWith(hoy.en)).toBe(true);
    expect(con.es.slice(hoy.es.length).trim()).toBe(
      "Si organizás un evento y querés que la gente se anote sola, pagás 3 dólares digitales por todo el evento hasta 150 personas y 5 hasta 300. Anotarse es gratis.",
    );
    expect(con.en.slice(hoy.en.length).trim()).toBe(
      "If you run an event and want people to sign up on their own, you pay 3 digital dollars for the whole event for up to 150 people and 5 for up to 300. Signing up is free.",
    );
  });

  it("con solo uno de los dos cobros también", async () => {
    expect((await faq(SOLO_EN_MANO)).es).toContain("pagás 3 dólares digitales por todo el evento");
    expect((await faq(SOLO_CON_DOLARES)).en).toContain("you pay 3 digital dollars for the whole event");
  });

  it("la portada y su respuesta salen de los mismos números que el resto", () => {
    expect(faqConElEvento(AMBOS)).toEqual({
      es: expect.stringContaining("3 dólares digitales por todo el evento hasta 150 personas y 5 hasta 300"),
      en: expect.stringContaining("3 digital dollars for the whole event for up to 150 people and 5 for up to 300"),
    });
  });
});

describe.each([
  { pagina: "precios.html", bloque: "prEvento", titulo: "prEventoT" },
  { pagina: "terminos.html", bloque: "tmEventoB", titulo: "tmEventoT" },
])("$pagina", ({ pagina, bloque, titulo }) => {
  const montar = (): void => {
    document.body.innerHTML = cuerpo(pagina);
  };
  const prender = (env: Record<string, unknown>, idioma: "es" | "en" = "es"): void => {
    entorno = env;
    setLang(idioma === "es" ? "en" : "es");
    setLang(idioma);
  };

  it("trae su bloque dentro de un molde del evento, con el título y el texto del diccionario en español y con marcadores", () => {
    montar();
    const moldes = [...document.querySelectorAll<HTMLTemplateElement>("template[data-con-evento]")];
    expect(moldes).toHaveLength(1);
    const claves = [...(moldes[0]?.content.querySelectorAll<HTMLElement>("[data-i]") ?? [])].map((el) => el.dataset.i);
    expect(claves).toEqual(expect.arrayContaining([titulo, bloque]));
    expect(dicho(moldes[0]?.content.querySelector(`[data-i="${bloque}"]`) ?? null)).toBe(T.es[bloque]);
    expect(T.es[bloque]).toContain("{chico}");
    expect(T.es[bloque]).toContain("{grande}");
    expect(String(T.es[bloque]).replace(/\b(?:150|300)\b/g, "")).not.toMatch(/\d/);
  });

  it("con el cobro, en español, dice 3 y 5 dólares digitales por todo el evento y que anotarse es gratis", () => {
    montar();
    prender(AMBOS);
    const bloqueDelEvento = document.querySelector("[data-evento]");
    expect(bloqueDelEvento).not.toBeNull();
    const t = dicho(bloqueDelEvento);
    expect(t).toMatch(/3 dólares digitales/);
    expect(t).toMatch(/hasta 150 personas/);
    expect(t).toMatch(/5 hasta 300/);
    expect(t).toMatch(/quien organiza/);
    expect(t).toMatch(/gratis/);
    expect(t).not.toMatch(/\{[a-z]+\}/);
  });

  it("con el cobro, en inglés, dice 3 and 5 digital dollars for the whole event y que anotarse es gratis", () => {
    montar();
    prender(AMBOS, "en");
    const t = dicho(document.querySelector("[data-evento]"));
    expect(t).toMatch(/3 digital dollars/);
    expect(t).toMatch(/whole event/);
    expect(t).toMatch(/up to 150 people/);
    expect(t).toMatch(/organizer/);
    expect(t).toMatch(/free/);
    expect(t).not.toMatch(/\{[a-z]+\}/);
  });

  it("con solo el premio en mano también, y vuelve a pintar tras cambiar de idioma", () => {
    montar();
    prender(SOLO_EN_MANO);
    expect(dicho(document.querySelector(`[data-i="${bloque}"]`))).toContain("3 dólares digitales");
    setLang("en");
    expect(dicho(document.querySelector(`[data-i="${bloque}"]`))).toContain("3 digital dollars");
    setLang("es");
    expect(dicho(document.querySelector(`[data-i="${bloque}"]`))).toContain("3 dólares digitales");
  });
});

describe("Términos y la devolución si cambia el día", () => {
  it("dice qué pasa si se cambia el día o la hora, con la devolución menos lo usado y que lo no usado se quita", () => {
    document.body.innerHTML = cuerpo("terminos.html");
    entorno = AMBOS;
    setLang("en");
    setLang("es");
    const t = dicho(document.querySelector("#inscripcion"));
    expect(t).toContain("Si cambiás el día o la hora de abrir después de pagar, es otro evento y se paga de nuevo");
    expect(t).toContain("te devolvemos el pago anterior");
    expect(t).toContain("menos la parte de los sorteos oficiales que esa inscripción te dio y ya usaste");
    expect(t).toContain("Los que no usaste se quitan");
    expect(t).toContain("nunca paga quien participa");
    setLang("en");
    const e = dicho(document.querySelector("#inscripcion"));
    expect(e).toContain("it is a different event and you pay again");
    expect(e).toContain("we refund the earlier payment");
    expect(e).toContain("people taking part never pay");
  });
});

describe("la tarjeta y el detalle de la campaña de empresa", () => {
  const abrir = (env: Record<string, unknown>, idioma: "es" | "en" = "es"): void => {
    document.body.innerHTML = cuerpo("precios.html");
    entorno = env;
    setLang(idioma === "es" ? "en" : "es");
    setLang(idioma);
  };

  it("con los dos cobros, la tarjeta dice que para repartir 120 en 3 premios de 40 se ponen 126,90", () => {
    abrir(AMBOS);
    const linea = dicho(document.querySelector('[data-i="prCardCompanyLineEvento"]'));
    expect(linea).toContain("al menos 1,50 dólares digitales");
    expect(linea).toContain("la inscripción de tu evento y el envío de cada premio");
    expect(linea).toContain("Para repartir 120 en 3 premios de 40, con la inscripción de hasta 150 personas, ponés 126,90");
    expect(linea).not.toMatch(/\{[a-z]+\}/);
  });

  it("en inglés, 126.90", () => {
    abrir(AMBOS, "en");
    const linea = dicho(document.querySelector('[data-i="prCardCompanyLineEvento"]'));
    expect(linea).toContain("at least 1.50 digital dollars");
    expect(linea).toContain("you put in 126.90");
  });

  it("el detalle de más abajo no repite el ejemplo de antes (122,40) junto al nuevo, ni deja marcadores", () => {
    abrir(AMBOS);
    const detalle = dicho(document.querySelector('[data-i="prComisionEvento"]'));
    expect(detalle).toContain("2 % del total de los premios, con un mínimo de 1,50, y el precio del evento según cuánta gente se anota");
    expect(document.body.textContent).not.toContain("122,40");
    expect(detalle).not.toMatch(/\{[a-z]+\}/);
  });

  it("con solo el premio en mano, la tarjeta y el detalle quedan como están (no hay campaña con dólares que cobrar)", () => {
    abrir(SOLO_EN_MANO);
    expect(document.querySelector('[data-i="prCardCompanyLineEvento"]')).toBeNull();
    expect(dicho(document.querySelector('[data-i="prCardCompanyLine"]'))).toBe("Del total de los premios, y al menos 1,50 dólares digitales.");
    expect(dicho(document.querySelector('[data-i="prComision"]'))).toContain("para repartir 120, carga 122,40");
    expect(document.querySelector("[data-evento]")).not.toBeNull();
  });

  it("con el cobro apagado, la tarjeta es la de siempre aunque haya comisión", () => {
    abrir({ ...COMISION });
    expect(document.querySelector('[data-i="prCardCompanyLineEvento"]')).toBeNull();
    expect(dicho(document.querySelector('[data-i="prCardCompanyLine"]'))).toBe("Del total de los premios, y al menos 1,50 dólares digitales.");
    expect(document.querySelector("[data-evento]")).toBeNull();
    expect(document.body.textContent).not.toContain("126,90");
  });
});

describe("los textos nuevos", () => {
  const CLAVES = ["prEventoT", "prEvento", "prCardCompanyLineEvento", "prComisionEvento", "tmEventoT", "tmEventoB", "tmEventoDia"];

  it("están en los dos idiomas", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
    }
  });

  it("llevan los mismos marcadores en los dos idiomas", () => {
    const marcadores = (t: unknown): string[] => [...String(t).matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const k of CLAVES) expect(marcadores(T.en[k]), k).toEqual(marcadores(T.es[k]));
  });

  it("sin punto y coma, comillas, rayas largas, punto medio ni exclamaciones, y sin palabras de azar", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const k of CLAVES) {
        const t = String(T[idioma][k]);
        expect(t, `${idioma}.${k}`).not.toMatch(/[;«»"“”—–·¡!]/u);
        expect(t, `${idioma}.${k}`).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|fee)\b/iu);
      }
    }
  });

  it("los que dicen el precio dicen quién paga y que anotarse es gratis, y ninguno escribe un precio", () => {
    for (const k of ["prEvento", "tmEventoB"]) {
      expect(String(T.es[k]), `es.${k}`).toMatch(/quien organiza/);
      expect(String(T.es[k]), `es.${k}`).toMatch(/gratis/);
      expect(String(T.en[k]), `en.${k}`).toMatch(/organizer/);
      expect(String(T.en[k]), `en.${k}`).toMatch(/free/);
    }
    // Los únicos números escritos son los topes de personas: los precios salen de la configuración.
    for (const k of ["prEvento", "tmEventoB"]) {
      for (const idioma of ["es", "en"] as const) {
        expect(String(T[idioma][k]).replace(/\b(?:150|300)\b/g, ""), `${idioma}.${k}`).not.toMatch(/\d/);
      }
    }
  });

  it("voseo, sin tuteo", () => {
    for (const k of CLAVES) {
      expect(String(T.es[k]), k).not.toMatch(/\b(?:tienes|quieres|organizas|pagas|escríbenos|cambias)\b/i);
    }
  });
});
