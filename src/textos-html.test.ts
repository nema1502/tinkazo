// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_COBRO, TEXTOS_GRATIS_MES } from "./alta-textos-con-cobro";
import { TEXTOS_COSTOS } from "./costos-textos";
import { TEXTOS_DE_LOS_TERMINOS } from "./confirmado/textos-terminos";
import { pintarElEvento } from "./plata-de-la-pagina";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { type Lang, setLang, textos, textosDeLaPagina, usarTextos } from "./idioma";
import { montarCobro } from "./paginas-cobro";
import { ENLACES, ponerHtml } from "./textos-html";

/**
 * Los textos con marcas (`data-i-html`) se ponen en la página armados con nodos, no con `innerHTML`: los de las páginas de
 * lectura se leen del HTML de la página, y lo que traigan de más no puede correr nada. Los textos de verdad se ven igual
 * que antes, con sus negritas y sus enlaces.
 */

const MALO = '<img src="x" onerror="window.__pego = 1">Hola <a href="javascript:window.__pego = 2">acá</a><script>window.__pego = 3</script> <strong onclick="x()">fin</strong>';

/** Adónde lleva un enlace que puede quedar. Se mira lo que sí vale: así no hace falta la lista de lo que corre código. */
const PROTOCOLOS = ["https:", "mailto:"];

/** Lo que no debe quedar: una imagen, un script, un atributo `on...` o un enlace a otra cosa que una página o un correo. */
function peligros(raiz: ParentNode): string[] {
  const p: string[] = [];
  for (const el of raiz.querySelectorAll("*")) {
    if (el.tagName === "IMG" || el.tagName === "SCRIPT") p.push(el.tagName);
    for (const a of el.attributes) if (a.name.startsWith("on")) p.push(`${el.tagName} ${a.name}`);
    const href = el.getAttribute("href");
    if (href !== null && !PROTOCOLOS.includes(new URL(href, "https://tinkazo.app/").protocol)) p.push(`${el.tagName} href`);
  }
  return p;
}

const dicts = textos;
const antes = { es: dicts("es"), en: dicts("en") };
afterEach(() => {
  usarTextos(antes);
  document.body.replaceChildren();
});

describe("ponerHtml", () => {
  it("una imagen, un script, un on... y un enlace que corre código quedan escritos como texto, sin ningún elemento", () => {
    const p = document.createElement("p");
    ponerHtml(p, MALO);
    expect(peligros(p)).toEqual([]);
    expect(p.children).toHaveLength(0);
    expect(p.textContent).toBe(MALO);
  });

  it("los enlaces de la lista quedan, con su pestaña nueva, y una marca que no está en la lista queda como texto", () => {
    const p = document.createElement("p");
    ponerHtml(p, `Ver <a href="${ENLACES[3]}" target="_blank" rel="noopener">esto</a> y <u>lo <em>otro</em></u>.`);
    expect(p.innerHTML).toBe(`Ver <a href="${ENLACES[3]}" target="_blank" rel="noopener">esto</a> y &lt;u&gt;lo <em>otro</em>&lt;/u&gt;.`);
  });

  it("lo que se dice solo al lector de pantalla va adentro del enlace, en su propia marca", () => {
    const p = document.createElement("p");
    const texto = `Los <a href="${ENLACES[0]}" target="_blank" rel="noopener">términos<span class="sr-only"> (en otra pestaña)</span></a>.`;
    ponerHtml(p, texto);
    expect(p.innerHTML).toBe(texto);
    expect(p.querySelector("a > span.sr-only")?.textContent).toBe(" (en otra pestaña)");
  });

  it("una marca de la lista con algo de más, en mayúsculas o con otro destino no es de la lista", () => {
    for (const malo of [
      `<a href="${ENLACES[0]}" onclick="x()">`,
      `<a href="${ENLACES[0]}x">`,
      `<a href="data:text/html,hola">`,
      `<a href='${ENLACES[0]}'>`,
      `<A HREF="${ENLACES[0]}">`,
      "<b onmouseover=x()>",
      "<b/>",
      "<b >",
    ]) {
      const p = document.createElement("p");
      ponerHtml(p, `${malo}acá`);
      expect(p.children, malo).toHaveLength(0);
      expect(p.textContent).toBe(`${malo}acá`);
    }
  });

  it("marcas adentro de otras, sin cerrar o cerradas de más: ningún texto se pierde", () => {
    const casos: Array<[string, string]> = [
      ["<b>uno <em>dos</em> tres</b> cuatro", "<b>uno <em>dos</em> tres</b> cuatro"],
      ["<b>uno", "<b>uno</b>"],
      ["uno</b> dos", "uno&lt;/b&gt; dos"],
      ["<b>uno</em></b>", "<b>uno&lt;/em&gt;</b>"],
      ["2 < 3 y 5 > 4", "2 &lt; 3 y 5 &gt; 4"],
      ["Ana & Beto <3 😀", "Ana &amp; Beto &lt;3 😀"],
      ["", ""],
    ];
    for (const [texto, esperado] of casos) {
      const p = document.createElement("p");
      ponerHtml(p, texto);
      expect(p.innerHTML, texto).toBe(esperado);
    }
  });

  it("cambia lo que había y no deja nada de antes", () => {
    const p = document.createElement("p");
    p.append(document.createElement("b"), "viejo");
    ponerHtml(p, "nuevo");
    expect(p.innerHTML).toBe("nuevo");
  });
});

/** Las claves que las páginas pintan con marcas, en el HTML de cada una (también adentro de sus moldes). */
function clavesConMarcas(): Set<string> {
  const claves = new Set<string>();
  for (const f of readdirSync(process.cwd()).filter((x) => x.endsWith(".html"))) {
    for (const m of readFileSync(resolve(process.cwd(), f), "utf8").matchAll(/data-i-html="([^"]+)"/g)) claves.add(m[1] as string);
  }
  return claves;
}

describe("los textos de verdad se ven como antes", () => {
  it("cada texto con marcas de las páginas, en los dos idiomas y en cada diccionario, queda igual armado con nodos", () => {
    const fuentes = [T, TEXTOS_MODO_OFICIAL, TEXTOS_COBRO, TEXTOS_GRATIS_MES, TEXTOS_COSTOS, TEXTOS_DE_LOS_TERMINOS] as Array<Record<Lang, Record<string, unknown>>>;
    const claves = clavesConMarcas();
    expect(claves.size).toBeGreaterThan(10);
    let vistos = 0;
    for (const k of claves) {
      for (const l of ["es", "en"] as const) {
        for (const f of fuentes) {
          const v = f[l][k];
          if (typeof v !== "string") continue;
          const esperado = document.createElement("template");
          esperado.innerHTML = v;
          const armado = document.createElement("div");
          ponerHtml(armado, v);
          expect(armado.innerHTML, `${k} (${l})`).toBe(esperado.innerHTML);
          vistos++;
        }
      }
    }
    expect(vistos).toBeGreaterThan(2 * claves.size - 1);
  });
});

describe("lo que entra a la página desde sus textos", () => {
  it("setLang pinta un texto con marcas sin dejar pasar nada que corra", () => {
    const datos = document.createElement("script");
    datos.type = "application/json";
    datos.id = "textos";
    datos.textContent = JSON.stringify({ es: { malo: MALO }, en: { malo: MALO } });
    const p = document.createElement("p");
    p.dataset.iHtml = "malo";
    document.body.append(datos, p);
    textosDeLaPagina();
    setLang("es");
    expect(peligros(p)).toEqual([]);
    expect(p.textContent).toBe(MALO);
  });

  it("los textos se leen solo del bloque de datos de la página: un elemento cualquiera con ese id no cuenta", () => {
    usarTextos({ es: { hola: "Hola" }, en: { hola: "Hi" } });
    const falso = document.createElement("div");
    falso.id = "textos";
    falso.textContent = JSON.stringify({ es: { hola: "<b>otro</b>" }, en: { hola: "<b>other</b>" } });
    document.body.append(falso);
    textosDeLaPagina();
    expect(textos("es").hola).toBe("Hola");
  });

  it("la inscripción del evento pinta su texto con marcas sin dejar pasar nada que corra", () => {
    usarTextos({ es: { malo: `${MALO} {chico}` }, en: { malo: MALO } });
    setLang("es");
    const caja = document.createElement("div");
    caja.dataset.evento = "";
    const p = document.createElement("p");
    p.dataset.iHtml = "malo";
    caja.append(p);
    document.body.append(caja);
    pintarElEvento(document, { chico: "3", grande: "5", x: null }, null);
    expect(peligros(document.body)).toEqual([]);
    expect(p.textContent).toBe(`${MALO} 3`);
  });

  it("la compra en las páginas pinta lo que sale de su molde sin dejar pasar nada que corra", async () => {
    usarTextos({ es: { malo: MALO }, en: { malo: MALO } });
    setLang("es");
    const molde = document.createElement("template");
    molde.dataset.conCobro = "";
    const p = document.createElement("p");
    p.dataset.iHtml = "malo";
    molde.content.append(p);
    document.body.append(molde);
    const f = vi.fn();
    expect(await montarCobro({ pago: true, fetch: f as unknown as typeof fetch, url: "https://pm.example.org" })).toBeNull();
    expect(peligros(document.body)).toEqual([]);
    expect(document.body.textContent).toBe(MALO);
  });
});
