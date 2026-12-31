// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { leerElBlog, paginaDelBlog, type Entrada, type Idioma } from "./en-el-build";
import { leerLista } from "../ui/lista-pegada";

/** Las guías de la fiesta, de los premios y de la carrera dicen lo que la herramienta hace de verdad, y en el momento en que sirve. */
const RAIZ = process.cwd();
const ENTRADAS = leerElBlog(RAIZ);
const guia = (ruta: string, i: Idioma): Document => {
  const e = ENTRADAS.find((x) => x.ruta === ruta) as Entrada;
  return new DOMParser().parseFromString(paginaDelBlog(RAIZ, resolve(RAIZ, i === "en" ? "en" : "", "blog", `${e.rutas[i]}.html`), T), "text/html");
};
const texto = (n: Element | null | undefined): string => (n?.textContent ?? "").replace(/\s+/g, " ");

describe.each(["es", "en"] as const)("las guías de la fiesta (%s)", (i) => {
  const es = i === "es";
  const fiesta = guia("sorteo-en-una-fiesta", i);

  it("los premios se muestran en el orden en que se cargaron: no promete que salgan juntos ni que se ordenen solos", () => {
    const dudas = texto(fiesta.querySelector("#preguntas"));
    expect(dudas).toContain(es ? "se muestran en el orden en que cargaste los premios" : "shown in the order you added the prizes");
    expect(dudas).not.toMatch(/salen juntos|del premio más chico|come out at once|from the smallest prize/);
  });

  it("si quien ganó no está, dice que se marca en el momento y que al final se sortea de nuevo, con los botones de la herramienta", () => {
    const paso = fiesta.querySelector("#no-esta");
    expect([...(paso?.querySelectorAll("p b") ?? [])].map(texto)).toEqual([T[i].ausenteBtnCorto, es ? "Sortear de nuevo" : "Draw again", es ? "Sortear" : "Draw"]);
    expect(texto(paso)).toContain(es ? "seguí con los otros premios" : "go on with the other prizes");
  });

  it("los botones a las otras guías llevan al lugar que nombran", () => {
    const donde = [...fiesta.querySelectorAll("#plan a.bl-boton, #papelitos a.bl-boton")].map((a) => a.getAttribute("href"));
    expect(donde).toEqual(es ? ["/blog/carrera-con-nombres#relato", "/blog/tombola-con-nombres#papelitos"] : ["/en/blog/llama-race-name-picker#relato", "/en/blog/printable-name-slips#papelitos"]);
  });

  it.each([["carrera-con-nombres", "#paso-1"], ["premios-para-sorteos", "#cargar"]])("en %s se entra con Google antes de que llegue la gente, y no al sortear", (ruta, lugar) => {
    const doc = guia(ruta, i), todo = texto(doc.querySelector("main")), antes = es ? /Antes de que llegue la gente, entrá con (tu cuenta de )?Google/ : /Before people arrive, sign in with Google/;
    expect(texto(doc.querySelector(lugar))).toMatch(antes);
    expect(todo.match(/Google/g)).toHaveLength(1);
    // Antes de la tecla de sortear, no después.
    expect(todo.search(antes)).toBeLessThan(todo.search(es ? /Tocá Sortear/ : /Tap Draw/));
  });

  it.each(["tombola-con-nombres", "premios-para-sorteos"])("en %s la foto de Bolillas tiene los nombres junto a las canicas, y quien no la ve también lo sabe", (ruta) => {
    const foto = guia(ruta, i).querySelector('img[src="/blog/juegos/bolillas.webp"]');
    expect(foto?.getAttribute("alt")).toMatch(es ? /cada una con el nombre de una persona/ : /each with a person's name/);
  });

  it("la carrera dice qué cuenta la tira, que empieza en la largada, y su total es el de la tabla", () => {
    const dura = guia("carrera-con-nombres", i).querySelector(".bl-tira")?.closest("section");
    const total = texto([...(dura?.querySelectorAll(".bl-tabla tbody tr") ?? [])].find((f) => texto(f.querySelector("td")) === "12")?.querySelector("td:last-child"));
    expect(total).toMatch(/^\d+ (segundos|seconds)$/);
    const antes = [...(dura?.querySelectorAll(":scope > p") ?? [])].map(texto).join(" ");
    expect(antes).toMatch(es ? /desde que salen/ : /from the start line/);
    expect(antes).toContain(total);
  });

  it("Amigo secreto dice lo que muestra el comprobante: el orden que salió y a quién le toca a cada quien, no una lista de parejas", () => {
    const dudas = texto(guia("amigo-secreto", i).querySelector("#dudas"));
    expect(dudas).toContain(es ? "Muestra el orden en que salieron: cada quien le regala al siguiente, y el último, al primero." : "It shows the order people came out in: each one gives to the next, and the last gives to the first.");
    expect(dudas).not.toMatch(/quién le regaló a quién|who gave to whom/);
  });

  it.each([["amigo-secreto", "#papelitos"], ["tombola-con-nombres", "#papelitos"]])("en %s, junto a la hoja dice que se imprime a una sola cara: a doble cara, cada papelito sale con otro en el dorso", (ruta, lugar) => {
    expect(texto(guia(ruta, i).querySelector(lugar))).toContain(es ? "a una sola cara" : "on one side only");
  });

  it("lo que se le manda a quien anima no lleva la nota de otras páginas, que en un chat no se entiende", () => {
    const relato = guia("carrera-con-nombres", i).querySelector("#relato"), otra = es ? "¿Usás otra página" : "Using another page";
    expect(texto(relato)).toContain(otra);
    expect(texto(relato?.querySelector("[data-copiar]"))).not.toContain(otra);
  });

  it("WhatsApp dice qué pasa con el título y con los mensajes copiados juntos, y es lo que pasa", () => {
    const tarjeta = (h3: string): string | undefined => [...guia("whatsapp", i).querySelectorAll("#prueba li")].map(texto).find((t) => t.includes(h3));
    expect(tarjeta(es ? "Un título arriba" : "A title on top")).toContain(es ? "Tinkazo aparta los que reconoce. Mirá que no haya quedado en Tu gente antes de sortear." : "Tinkazo sets aside the ones it recognizes. Check that it is not among Your people before you draw.");
    expect(tarjeta(es ? "Muchos mensajes" : "Many messages")).toContain(es ? "Tinkazo busca los nombres y te los muestra antes de sumarlos." : "Tinkazo looks for the names and shows them to you before adding them.");
    const marcados = (pegado: string): (string | undefined)[] | undefined => ((t) => t?.rows.filter((_, n) => !t.aparte?.has(n)).map((r) => r[0]))(leerLista(pegado).tabla);
    expect(marcados("Lista para el sorteo\nAna Paz\nHugo Luna\nInés Roca")).toEqual(["Ana Paz", "Hugo Luna", "Inés Roca"]);
    expect(marcados("[10:21, 24/12/2026] Ana: Sorteo\n1. Ana\n2. Hugo\n[10:25, 24/12/2026] Inés: Sorteo\n1. Ana\n2. Hugo\n3. Inés")).toEqual(["Ana", "Hugo", "Inés"]);
  });
});

it("los archivos de varias hojas le piden a la impresora una sola cara", () => {
  const carpeta = resolve(RAIZ, "public/descargas");
  const varias = readdirSync(carpeta).map((a) => ({ a, pdf: readFileSync(resolve(carpeta, a), "latin1") })).filter(({ pdf }) => Number(/\/Count (\d+)/.exec(pdf)?.[1]) > 1);
  expect(varias.map(({ a }) => a).sort()).toEqual(["papelitos-amigo-secreto.pdf", "secret-santa-paper-slips.pdf"]);
  expect(varias.filter(({ pdf }) => !/\/ViewerPreferences\s*<<\s*\/Duplex\s*\/Simplex\s*>>/.test(pdf)).map(({ a }) => a)).toEqual([]);
});
