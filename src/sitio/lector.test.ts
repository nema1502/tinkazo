// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { T } from "../i18n";
import { setLang, texto, usarTextos } from "../idioma";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

const es = { ...T.es, ...TEXTOS_SITIO.es };
const estados = ["ok", "bad", "pending", "working"];
const palabras = { es: ["Bien", "Mal", "Falta", "Revisando"], en: ["Passed", "Failed", "Pending", "Checking"] };
const leer = (selector: string): string[] => [...document.querySelectorAll(`${selector} .sr-only`)].map((n) => n.textContent?.trim() ?? "");
const repintar = (): Promise<void> => new Promise((fin) => setTimeout(fin, 0));
const $ = (id: string): HTMLElement => document.getElementById(id)!;

describe.each(["verificar.html", "evento.html"])("lector en %s", (archivo) => {
  const evento = archivo === "evento.html";
  beforeAll(async () => {
    usarTextos({ es, en: { ...T.en, ...TEXTOS_SITIO.en } });
    const html = paginaNueva(archivo, readFileSync(archivo, "utf8"), {}, es)!;
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    if (evento) await import("./evento");
    else await import("./comprobar");
  });

  it("anuncia una vez el título y el detalle finales, también si después cambian", async () => {
    const zona = document.querySelector('.sr-only[role="status"][aria-atomic="true"]');
    expect(zona?.textContent).toBe("");
    const dichos: string[] = [];
    const lector = new MutationObserver((cambios) => cambios.forEach(() => dichos.push(zona!.textContent ?? "")));
    lector.observe(zona!, { childList: true, subtree: true, characterData: true });
    const escribir = (estado: string, titulo: string, detalle: string): Promise<void> => {
      $(evento ? "ev-veredicto" : "verdict").className = `verdict ${estado}`;
      $(evento ? "ev-veredicto-t" : "verdict-title").textContent = titulo;
      $(evento ? "ev-detalle" : "verdict-detail").textContent = detalle;
      return repintar();
    };
    await escribir("working", "Revisando", "1 de 2");
    await escribir("working", "Revisando", "2 de 2");
    if (!evento) {
      await escribir("ok", "Todo cuadra", "Listo");
      $("sec-seals").style.display = "block";
    }
    expect(dichos).toEqual([]);
    await escribir("ok", "Todo cuadra", "Listo");
    await escribir("ok", "Todo cuadra", "Listo");
    const titulo = texto("vNoProof"), detalle = texto("vNoProofDetail");
    await escribir("partial", titulo, detalle);
    expect(dichos).toEqual(["Todo cuadra. Listo", `${titulo}. ${detalle}`]);
    if (evento) {
      document.querySelector(".ev-acciones")!.innerHTML = '<button id="ev-mirar"></button>';
      await escribir("working", "Todavía no hay sorteos", "Volvé a mirar");
      expect(dichos[2]).toBe("Todavía no hay sorteos. Volvé a mirar");
    }
    lector.disconnect();
  });

  it("cada comprobación y cada premio dicen su estado en los dos idiomas", async () => {
    const fila = (e: string): string => `<li class="check ${e}"><b>Lista</b><span>Detalle</span></li>`;
    $(evento ? "ev-lista" : "checks").innerHTML = estados.map((e) => evento
      ? `<section class="ev-sorteo"><div class="head"><h2>Termo</h2></div><div class="body"><ul class="checks">${fila(e)}${fila("ok").repeat(3)}</ul></div></section>`
      : fila(e)).join("");
    await repintar();
    for (const idioma of ["es", "en", "es"] as const) {
      setLang(idioma);
      if (evento) expect(leer(".ev-sorteo h2")).toEqual(palabras[idioma]);
      expect(leer(evento ? ".ev-sorteo .check:first-child" : "#checks .check")).toEqual(palabras[idioma]);
      expect(document.querySelector(".check b")?.textContent).toBe("Lista");
    }
  });
});
