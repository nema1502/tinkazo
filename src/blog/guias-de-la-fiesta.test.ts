// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { leerElBlog, paginaDelBlog, type Entrada, type Idioma } from "./en-el-build";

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

  it.each(["tombola-con-nombres", "premios-para-sorteos"])("en %s la foto de Bolillas tiene los nombres junto a la gente, y quien no la ve también lo sabe", (ruta) => {
    const foto = guia(ruta, i).querySelector('img[src="/blog/juegos/bolillas.webp"]');
    expect(foto?.getAttribute("alt")).toMatch(es ? /tira su bolilla .*cada una con su nombre/ : /flicks a glass marble .*each with their name/);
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

  it("WhatsApp promete el aviso por el título solo con la lista numerada, y pide borrarlo siempre", () => {
    const titulo = [...guia("whatsapp", i).querySelectorAll("#prueba li")].map(texto).find((t) => t.includes(es ? "Un título arriba" : "A title on top"));
    expect(titulo).toContain(es ? "Borralo antes de sortear. Si la lista tiene números, Tinkazo también te avisa." : "Delete it before you draw. If the list has numbers, Tinkazo also tells you.");
  });
});

it("los archivos de varias hojas le piden a la impresora una sola cara", () => {
  const carpeta = resolve(RAIZ, "public/descargas");
  const varias = readdirSync(carpeta).map((a) => ({ a, pdf: readFileSync(resolve(carpeta, a), "latin1") })).filter(({ pdf }) => Number(/\/Count (\d+)/.exec(pdf)?.[1]) > 1);
  expect(varias.map(({ a }) => a).sort()).toEqual(["papelitos-amigo-secreto.pdf", "secret-santa-paper-slips.pdf"]);
  expect(varias.filter(({ pdf }) => !/\/ViewerPreferences\s*<<\s*\/Duplex\s*\/Simplex\s*>>/.test(pdf)).map(({ a }) => a)).toEqual([]);
});
