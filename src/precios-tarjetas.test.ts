// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { conCobroEnLaPagina, problemasDeLasPaginasConCobro, textosConCobro } from "./alta-textos-con-cobro";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { comisionTexto, conLaComision } from "./comision-texto";
import { pintarLaComision } from "./plata-de-la-pagina";
import { conElCostoDelRetiro, costoDelRetiroTexto, pintarElCostoDelRetiro } from "./costo-del-retiro";
import { T, setLang } from "./i18n";

const html = readFileSync(resolve("precios.html"), "utf8");
const css = readFileSync(resolve("src/styles.css"), "utf8");
// Son números de prueba y no los de producción, que cubre src/comision-texto.test.ts.
const configured = {
  VITE_COMISION_PB: "250", VITE_COMISION_MINIMO: "2",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
  VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: cuentaDePrueba(1),
};
/** El espacio que no se parte, entre el número y el signo del porcentaje. */
const DURO = String.fromCharCode(0xa0);
// Junta los espacios del HTML pero no el espacio duro, que es parte del texto (2 %).
const text = (selector: string): string => document.querySelector(selector)?.textContent?.replace(/[ \t\r\n]+/g, " ").trim() ?? "";
const rule = (selector: string): string => css.split(`${selector} {`)[1]?.split("}")[0] ?? "";
/** Las reglas del CSS, sin comentarios: cada lista de selectores con sus declaraciones, dentro o fuera de un @media. */
const reglas = (): { selectores: string[]; declaraciones: string }[] =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, s, d]) => ({
    selectores: (s ?? "").split(",").map((x) => x.trim()),
    declaraciones: d ?? "",
  }));
/** Los tamaños de letra que declaran las reglas de un selector, tal como están escritos. */
const tamanos = (selector: string): string[] =>
  reglas()
    .filter(({ selectores }) => selectores.includes(selector))
    .flatMap(({ declaraciones }) => [...declaraciones.matchAll(/font-size:\s*([^;]+)/g)].map((m) => (m[1] ?? "").trim()));
/** Las variables de letra de :root (--letra-sec y --letra-prin), en px. */
const variables = new Map([...css.matchAll(/(--letra-[a-z-]+):\s*(\d+)px/g)].map((m) => [m[1] ?? "", Number(m[2])]));
/** Un tamaño de letra en px: el escrito, el de una variable de letra o el mínimo de un clamp. */
const letra = (valor: string): number => {
  const variable = /^var\((--[a-z-]+)\)$/.exec(valor)?.[1];
  return variable !== undefined ? (variables.get(variable) ?? Number.NaN) : Number(/(\d+(?:\.\d+)?)px/.exec(valor)?.[1]);
};

beforeEach(() => {
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
});
afterEach(() => { document.body.innerHTML = ""; });

describe("las tarjetas de precios", () => {
  it("conserva el idioma inicial y no recupera las claves de la tabla de planes retirada", () => {
    expect(html).toMatch(/<html lang="es"/);
    expect(html).not.toMatch(/data-i="prP\d|data-i="prCol|<table/);
  });

  // El HTML es lo que se ve antes de que cargue el código y lo que leen quienes no corren JavaScript ni los buscadores.
  // Las demás pruebas llaman a setLang, que reescribe cada texto con el diccionario antes de comparar, así que no pueden
  // ver una diferencia. Esta prueba mira el HTML tal como está, sin llamar a setLang ni a pintarLaComision.
  it("el texto en español que trae el HTML de las tarjetas es el del diccionario, con {p} y {m} sin reemplazar", () => {
    const elementos = [...document.querySelectorAll(".precios-tarjetas [data-i]")];
    for (const tpl of document.querySelectorAll<HTMLTemplateElement>(".precios-tarjetas > template")) {
      elementos.push(...tpl.content.querySelectorAll("[data-i]"));
    }
    expect(elementos.length).toBeGreaterThanOrEqual(11);
    const diferentes: string[] = [];
    for (const el of elementos) {
      const clave = (el as HTMLElement).dataset.i ?? "";
      if (el.textContent?.trim() !== String(T.es[clave])) diferentes.push(clave);
    }
    expect(diferentes).toEqual([]);
  });

  // Que no haya hueco depende de grid-auto-flow: column en el CSS, que se mira en la prueba de la regla de la fila, y el ancho real se mira con un navegador en la revisión.
  it("sin comisión quedan dos tarjetas dentro de la fila, el molde cerrado a su lado y ningún número de campaña", () => {
    const before = document.body.innerHTML;
    pintarLaComision(document, comisionTexto("es", {}));
    expect(document.body.innerHTML).toBe(before);
    expect(document.querySelectorAll(".precios-tarjetas > .precios-tarjeta")).toHaveLength(2);
    expect(document.querySelector(".precios-tarjetas > template[data-con-comision]")).not.toBeNull();
    expect(document.querySelector("[data-comision]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\{[pme]\}|\d[,.]\d|%/);
  });

  it.each(["es", "en"] as const)("con la comisión configurada, cada una de las tres tarjetas dice lo suyo en %s, también al volver de otro idioma", (lang) => {
    for (const idioma of [lang, lang === "es" ? "en" : "es", lang] as const) {
      setLang(idioma);
      const commission = comisionTexto(idioma, configured)!;
      pintarLaComision(document, commission);
      const d = T[idioma];
      const tarjeta = (card: Element): Record<string, unknown> => {
        const a = card.querySelector("a");
        return {
          titulo: card.querySelector("h2")?.textContent,
          numero: card.querySelector(".precios-numero")?.textContent,
          linea: card.querySelector(".precios-texto")?.textContent,
          enlace: a ? [a.textContent, a.getAttribute("href")] : null,
        };
      };
      expect([...document.querySelectorAll(".precios-tarjetas > .precios-tarjeta")].map(tarjeta)).toEqual([
        { titulo: d.prCardOrganize, numero: d.prCardOrganizeFree, linea: d.prCardOrganizeLine, enlace: [d.ctaGo, "/#sortear"] },
        { titulo: d.prCardParticipate, numero: d.prCardFree, linea: d.prCardParticipateLine, enlace: null },
        {
          titulo: d.prCardCompany,
          numero: commission.p,
          linea: conLaComision(String(d.prCardCompanyLine), commission),
          enlace: [d.prComisionLink, "/crear-campana.html"],
        },
      ]);
      // Los números de la configuración, ya puestos: 2,5 % con su espacio que no se parte, y el mínimo de 2.
      expect(commission.p).toBe(idioma === "es" ? `2,5${DURO}%` : "2.5%");
      expect(text('.precios-tarjeta [data-i="prCardCompanyLine"]')).toBe(
        idioma === "es" ? "Del total de los premios, y al menos 2,00 dólares digitales." : "Of the prize total, and at least 2.00 digital dollars.",
      );
      expect(text(".lead")).toBe(d.prNoteComision);
      // El detalle de la campaña va debajo de las tarjetas, con sus números.
      expect(text('section[data-comision] [data-i="prComisionT"]')).toBe(d.prComisionT);
      expect(document.querySelector('section[data-comision] [data-i="prComision"]')?.textContent).toBe(conLaComision(String(d.prComision), commission));
      expect(document.querySelector("template[data-con-comision]")).toBeNull();
      expect(document.body.textContent).not.toMatch(/\{[pme]\}/);
    }
  });

  it.each(["es", "en"] as const)("organizar y participar conservan sus textos y Gratis en %s", (lang) => {
    setLang(lang);
    const cards = document.querySelectorAll(".precios-tarjeta");
    expect(cards).toHaveLength(2);
    expect(cards[0]?.querySelector('[data-i="prCardOrganizeFree"]')?.textContent).toBe(T[lang].prCardOrganizeFree);
    expect(cards[0]?.querySelector('[data-i="prCardFree"]')).toBeNull();
    expect(cards[0]?.querySelector('[data-i="prCardOrganizeLine"]')?.textContent).toBe(T[lang].prCardOrganizeLine);
    // Dice lo que hace, empezar a sortear, y no Volver a sortear, que es el enlace del final de la página.
    expect(cards[0]?.querySelector('a[data-i="ctaGo"]')?.textContent).toBe(T[lang].ctaGo);
    expect(cards[0]?.querySelector('a[data-i="ctaGo"]')?.getAttribute("href")).toBe("/#sortear");
    expect(cards[0]?.querySelector('a[data-i="backHome"]')).toBeNull();
    expect(cards[1]?.querySelector('[data-i="prCardFree"]')?.textContent).toBe(T[lang].prCardFree);
    expect(cards[1]?.querySelector('[data-i="prCardParticipateLine"]')?.textContent).toBe(T[lang].prCardParticipateLine);
    expect(text(".lead")).toBe(T[lang].prNote);
  });

  it("cada tarjeta lleva un título, su número, una sola línea y como mucho un enlace, sin subtítulo", () => {
    setLang("es");
    pintarLaComision(document, comisionTexto("es", configured));
    for (const card of document.querySelectorAll(".precios-tarjetas > .precios-tarjeta")) {
      expect([...card.children].map((el) => `${el.tagName.toLowerCase()}.${el.className}`)).toEqual(
        [
          "h2.",
          "p.precios-numero",
          "p.precios-texto",
          ...(card.querySelector("a") ? ["a.sec-link"] : []),
        ],
      );
    }
    // El detalle largo de la campaña va debajo de las tarjetas, con el resto del detalle.
    const detalle = document.querySelector('section[data-comision] [data-i="prComision"]');
    expect(detalle).not.toBeNull();
    expect(document.querySelector(".precios-tarjetas")!.compareDocumentPosition(detalle!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('.precios-tarjetas [data-i="prComision"], .precios-tarjetas [data-i="prComisionT"], .precios-tarjetas h3')).toBeNull();
  });

  it.each(["es", "en"] as const)("fuera del plegado ninguna frase se repite, con comisión y sin ella, en %s", (lang) => {
    for (const env of [{}, configured]) {
      document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*?<\/script>/g, "") ?? "";
      setLang(lang);
      pintarLaComision(document, comisionTexto(lang, env));
      const frases = [...document.querySelectorAll("main [data-i]")]
        .filter((el) => !el.closest("details"))
        .flatMap((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim().split(/(?<=\.) /))
        .filter(Boolean);
      expect(frases.length).toBeGreaterThan(12);
      expect(frases.filter((f, i) => frases.indexOf(f) !== i), JSON.stringify(env)).toEqual([]);
    }
  });

  it.each([false, true])("el retiro sigue independiente de la tarjeta de campaña (comisión: %s)", (commission) => {
    setLang("es");
    pintarLaComision(document, comisionTexto("es", commission ? configured : {}));
    const before = document.body.innerHTML;
    pintarElCostoDelRetiro(document, costoDelRetiroTexto("es", {}));
    expect(document.body.innerHTML).toBe(before);
    expect(document.querySelector("[data-retiro]")).toBeNull();
    expect(document.querySelector("template[data-con-retiro]")).not.toBeNull();
    pintarElCostoDelRetiro(document, costoDelRetiroTexto("es", configured));
    expect(document.querySelector("template[data-con-retiro]")).toBeNull();
    expect(text('[data-i="prRetiro"]')).toBe(conElCostoDelRetiro(String(T.es.prRetiro), "0,50"));
    expect(text('[data-i="prEnvio"]')).toBe(conElCostoDelRetiro(String(T.es.prEnvio), "0,50"));
    expect(document.querySelectorAll(".precios-tarjetas > .precios-tarjeta")).toHaveLength(commission ? 3 : 2);
    expect(document.querySelector(".precios-tarjetas [data-retiro]")).toBeNull();
  });

  it("la lista y las notas siguen debajo de las tarjetas con sus claves y textos", () => {
    setLang("es");
    const cards = document.querySelector(".precios-tarjetas");
    expect(cards).not.toBeNull();
    for (const key of ["prNeverTitle", "prNever1", "prNever2", "prNever3", "prNever4", "prSponsorNota", "nextBody", "prLogoNota"]) {
      const el = document.querySelector(`.precios-notas [data-i="${key}"]`);
      expect(el?.textContent, key).toBe(T.es[key]);
      expect(cards!.compareDocumentPosition(el!) & Node.DOCUMENT_POSITION_FOLLOWING, key).toBeTruthy();
    }
  });

  it("las etiquetas nuevas son bilingües y el número grande es solo un marcador", () => {
    for (const [lang, labels] of [
      ["es", ["Organizar", "Participar y comprobar", "Campaña de empresa"]],
      ["en", ["Organize", "Take part and check", "Company campaign"]],
    ] as const) {
      expect([T[lang].prCardOrganize, T[lang].prCardParticipate, T[lang].prCardCompany]).toEqual(labels);
      expect(T[lang].prCardPercentage).toBe("{p}");
    }
  });

  it("el número grande de organizar dice lo mismo que la nota de arriba: los primeros 3 sorteos oficiales, no gratis a secas", () => {
    expect(T.es.prCardOrganizeFree).toBe("3 gratis");
    expect(T.en.prCardOrganizeFree).toBe("3 free");
    expect(T.es.prNote).toContain("primeros 3 sorteos oficiales gratis");
    expect(T.en.prNote).toContain("first 3 Live draws for free");
    // Gratis a secas queda para participar y comprobar, que sí es gratis siempre.
    expect(html.match(/data-i="prCardFree"/g)).toHaveLength(1);
  });

  // Miden el texto de las reglas, el mismo alto real de las tarjetas se mira con un navegador.
  it("la regla de la fila declara columnas iguales, estiramiento y una sola columna en celular, y la tarjeta no fija su altura", () => {
    expect(rule(".precios-tarjetas")).toContain("display: grid");
    expect(rule(".precios-tarjetas")).toContain("grid-auto-columns: minmax(0, 1fr)");
    expect(rule(".precios-tarjetas")).toContain("grid-auto-flow: column");
    expect(rule(".precios-tarjetas")).toContain("align-items: stretch");
    expect(rule(".precios-tarjeta")).toContain("border: var(--bw) solid var(--ink)");
    expect(rule(".precios-tarjeta")).toContain("box-shadow: var(--sh)");
    expect(rule(".precios-tarjeta")).toContain("min-width: 0");
    expect(rule(".precios-tarjeta")).not.toMatch(/(?:^|;)\s*(?:min-|max-)?height:/);
    expect(css).toMatch(/@media \(max-width: 760px\)\s*\{\s*\.precios-tarjetas \{[^}]*grid-auto-flow: row;[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("por encima de 760 y hasta 1000 px van dos tarjetas por fila y la de la campaña debajo, a lo ancho", () => {
    const tramo = /@media \(min-width: 760\.02px\) and \(max-width: 1000px\)\s*\{\s*(\.precios-tarjetas \{[^}]*\})\s*(\.precios-tarjeta\[data-comision\] \{[^}]*\})\s*\}/.exec(css);
    expect(tramo?.[1]).toContain("grid-auto-flow: row");
    expect(tramo?.[1]).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(tramo?.[2]).toContain("grid-column: 1 / -1");
  });

  it("los dos cortes de las tarjetas dejan solo un hueco de dos centésimas de píxel, entre 760 y 760.02 px", () => {
    // Un ancho fraccionario entre 760 y 761 px no entraba en ninguno de los dos cortes viejos. La sintaxis de rango lo cerraba del
    // todo, pero los navegadores viejos la descartan: el piso 760.02px deja un hueco de dos centésimas, que es la convención.
    expect(css.match(/@media \(max-width: 760px\)\s*\{\s*\.precios-tarjetas \{[^}]*grid-auto-flow: row;[^}]*grid-template-columns: minmax\(0, 1fr\)/g)).toHaveLength(1);
    expect(css.match(/@media \(min-width: 760\.02px\) and \(max-width: 1000px\)/g)).toHaveLength(1);
    expect(css.match(/@media \(min-width: 761px\) and \(max-width: 1000px\)/g)).toBeNull();
  });

  it("la hoja no usa la sintaxis de rango en ninguna consulta de ancho: los navegadores viejos la descartan entera", () => {
    const consultas = css.match(/@media[^{]*\{/g) ?? [];
    expect(consultas.length).toBeGreaterThan(0);
    // En una consulta escrita con min-width y max-width no hay ningún signo de mayor ni de menor: cualquiera delata la sintaxis de rango.
    expect(consultas.filter((c) => /[<>]/.test(c))).toEqual([]);
  });

  it("el título de cada tarjeta lleva el peso de los títulos de la marca y la letra principal", () => {
    expect(tamanos(".precios-tarjeta > h2")).toEqual(["var(--letra-prin)"]);
    expect(rule(".precios-tarjeta > h2")).toContain("font-weight: 900");
  });

  it("los enlaces de las tarjetas llevan el mismo subrayado que los enlaces de texto de la página", () => {
    const enlaces = reglas().find(({ selectores }) => selectores.includes(".precios-tarjeta > a.sec-link"));
    expect(enlaces?.selectores).toContain("main > section > a.sec-link");
    expect(enlaces?.declaraciones).toContain("text-decoration-thickness: 2px");
    expect(enlaces?.declaraciones).toContain("text-underline-offset: 2px");
  });

  it("Volver a sortear mide el blanco de toque de 44 px y conserva la letra de la nota", () => {
    // Sale del enlace del final de la página: era el único que se quedaba con el alto de su renglón.
    expect(document.querySelectorAll(".precios-volver a")).toHaveLength(1);
    expect(document.querySelector(".precios-volver a")?.getAttribute("data-i")).toBe("backHome");
    // El alto se resuelve como en .sec-link y en los enlaces del pie, sin declarar tamaño ni familia de letra.
    const enlace = rule(".precios-volver a");
    expect(enlace).toContain("display: inline-flex");
    expect(enlace).toContain("align-items: center");
    expect(enlace).toContain("min-height: 44px");
    expect(enlace).not.toMatch(/(?:^|;)\s*(?:font|font-size|font-family|line-height):/);
  });

  it("el piso de 16 px alcanza la página y el pie, sin el chip de la cuenta ni los botones de idioma, y sale de la variable de letra", () => {
    expect(letra("var(--letra-sec)")).toBe(16);
    const piso = [
      ".precios-pagina .kicker", ".precios-pagina details.tecnico summary",
      ".precios-pagina footer .bar", ".precios-pagina .pies a",
      ".precios-texto", ".precios-notas", ".precios-nunca",
    ];
    for (const selector of piso) expect(tamanos(selector), selector).toEqual(["var(--letra-sec)"]);
    // El chip de la cuenta y los botones de idioma miden lo mismo que en las demás páginas: ninguna regla propia de
    // Precios los toca, para que la cabecera no cambie de ancho al pasar de una página a otra.
    for (const { selectores } of reglas().filter(({ selectores }) => selectores.some((s) => s.includes(".precios-")))) {
      for (const s of selectores) expect(s).not.toMatch(/\.cc-|\.langs/);
    }
    // La regla común de los botones de idioma sigue en 14 px. Otra página puede subirlos con una regla propia: acá
    // importa que la común esté y que Precios no tenga la suya.
    expect(tamanos(".langs button")).toContain("14px");
    // Lo demás de la cabecera ya está en 16 px o más en sus reglas comunes: los enlaces, Más, el botón del chip y su inicial.
    for (const selector of [".topnav a", ".topnav .mas-btn", ".cuenta-chip", ".cuenta-chip .hello-face.cc-letra"]) {
      expect(tamanos(selector).length, selector).toBeGreaterThan(0);
      for (const t of tamanos(selector)) expect(letra(t), selector).toBeGreaterThanOrEqual(16);
    }
  });

  it("ninguna regla de precios baja de 16 px ni escribe a mano los tamaños que ya son variables", () => {
    const dePrecios = reglas().filter(({ selectores }) => selectores.some((s) => s.includes(".precios-")));
    expect(dePrecios.length).toBeGreaterThan(5);
    for (const { selectores, declaraciones } of dePrecios) {
      // La abreviatura font: también fija el tamaño y el bucle de abajo no la ve: ninguna regla de Precios la usa.
      expect(declaraciones, selectores.join(", ")).not.toMatch(/(?:^|[;\s])font:/);
      for (const [, valor] of declaraciones.matchAll(/font-size:\s*([^;]+)/g)) {
        const v = (valor ?? "").trim();
        expect(letra(v), selectores.join(", ")).toBeGreaterThanOrEqual(16);
        expect(v, selectores.join(", ")).not.toMatch(/^(16|22)px$/);
      }
    }
  });

  it("no quedan estilos en línea en el contenido de precios, tampoco adentro de las plantillas", () => {
    expect(html).toContain('class="precios-pagina"');
    expect(document.querySelector("main [style]")).toBeNull();
    // querySelector no entra en el contenido de un <template>: se mira cada molde, y el HTML crudo de main entero.
    const moldes = [...document.querySelectorAll("main template")];
    expect(moldes.map((m) => [...m.attributes].map((a) => a.name).join(" "))).toEqual([
      "data-con-comision",
      "data-con-evento",
      "data-con-cobro",
      "data-con-retiro",
      "data-con-comision",
      "data-con-retiro",
    ]);
    for (const m of moldes) expect((m as HTMLTemplateElement).content.querySelector("[style]")).toBeNull();
    const main = /<main>([\s\S]*)<\/main>/.exec(html)?.[1] ?? "";
    expect(main).toContain("<template data-con-cobro>");
    expect(main).not.toMatch(/\sstyle\s*=/i);
  });
});

describe("con la compra a la vista", () => {
  // La venta abierta para todos en la publicación de producción: es cuando el freno mira las páginas.
  const PRODUCCION = { VERCEL_ENV: "production", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: "https://portero.example" };

  it.each(["es", "en"] as const)("la nota de arriba, con comisión o sin ella, y la tarjeta Organizar dicen lo mismo en %s", (lang) => {
    const conCompra = { ...T[lang], ...textosConCobro()[lang] };
    for (const d of [T[lang], conCompra]) {
      // El regalo de los primeros 3 sorteos oficiales lo dicen las dos notas y el número grande, o ninguno de los tres.
      const conRegalo = [d.prNote, d.prNoteComision, d.prCardOrganizeFree].map((t) => /\b3\b/.test(String(t)));
      expect(new Set(conRegalo).size, JSON.stringify(conRegalo)).toBe(1);
    }
    // Con la compra: los primeros 3 sorteos oficiales gratis y, para más, se paga cada sorteo que se organiza.
    const conCobro = lang === "es" ? /^Organizá tus primeros 3 sorteos oficiales gratis\. Para más, pagás cada sorteo que organizás\./ : /^Run your first 3 Live draws for free\. For more, you pay for each draw you run\./;
    for (const k of ["prNote", "prNoteComision"]) expect(conCompra[k], k).toMatch(conCobro);
    expect(conCompra.prNoteComision).toContain(String(T[lang].prNoteComision).match(lang === "es" ? /Las campañas de empresa[^.]*\./ : /Company campaigns[^.]*\./)?.[0]);
    // El número grande no cambia (3 gratis), y su línea dice que después se paga cada uno.
    expect(conCompra.prCardOrganizeFree).toBe(T[lang].prCardOrganizeFree);
    expect(conCompra.prCardOrganizeLine).toBe(lang === "es" ? "Tus primeros sorteos oficiales. Después, pagás cada uno." : "Your first Live draws. After that, you pay for each one.");
    // Participar y comprobar no cambia: es gratis siempre, con la compra o sin ella.
    for (const k of ["prCardFree", "prCardParticipateLine"]) expect(conCompra[k], k).toBe(T[lang][k]);
  });

  it("el freno de la compra vigila también los textos de las tarjetas, y cada clave suya está escrita una sola vez", () => {
    const problemas = problemasDeLasPaginasConCobro(PRODUCCION, { "precios.html": html }, "2026-11-18").join("\n");
    for (const k of ["prNote", "prCardOrganizeLine"]) expect(problemas, k).toContain(`data-i="${k}"`);
    // Construida con la venta abierta (`conCobroEnLaPagina`), sale.
    expect(problemasDeLasPaginasConCobro(PRODUCCION, { "precios.html": conCobroEnLaPagina(html, { fecha: "2026-11-18" }) }, "2026-11-18")).toEqual([]);
    // Con la misma clave en dos lugares, el freno pasaría con uno solo de los dos al día.
    for (const k of Object.keys(textosConCobro().es)) expect(html.split(`data-i="${k}"`).length - 1, k).toBeLessThanOrEqual(1);
  });
});
