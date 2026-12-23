// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const mandado = vi.hoisted(() => vi.fn((_texto: string): string => "whatsapp"));
vi.mock("../../ui/mandar", () => ({ mandarTexto: async (x: string) => mandado(x) }));

import { clave } from "../../personajes/clave";
import { cuandoSePuede } from "../../personajes/retrato";
import { recordado } from "../soy";
import { premiosALaVista } from "./premios";
import { crearSoy, type SoyDelMundo } from "./soy";
import { TEXTOS_VIVO } from "./textos";
import { abrirVestibulo, type Vestibulo } from "./vestibulo";

/**
 * La entrada del celular con la cara del mundo: el campo de `vivo.html` anda antes de que baje lo demás, y después el mismo campo
 * sabe quién está en la lista. La lista entera no se le muestra a nadie.
 */
const PAGINA = readFileSync("vivo.html", "utf8");
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Vargas", "Noralí Vargas"];
const deLaPagina = (): HTMLElement => document.importNode(new DOMParser().parseFromString(PAGINA, "text/html").getElementById("vivo") as HTMLElement, true);

let v: Vestibulo, soy: SoyDelMundo;
const elegido = vi.fn();
const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel) as T;
const escribir = (q: string): void => {
  v.campo.value = q;
  v.campo.dispatchEvent(new Event("input"));
};
const seOfrecen = (): string[] => [...document.querySelectorAll(".jv-soy-op b")].map((b) => b.textContent ?? "");
const armar = (arreglar = true): void => {
  soy = crearSoy(v, "noche1", { alElegir: elegido, sePuedeArreglar: () => arreglar, alCambiar: () => undefined, claves: () => (n) => clave(n) });
};

beforeEach(() => {
  localStorage.clear();
  elegido.mockReset();
  mandado.mockClear();
  document.body.replaceChildren(deLaPagina());
  v = abrirVestibulo();
});

describe("¿Quién sos?, con la cara del mundo", () => {
  it("mientras escribe se ve la sombra de alguien, y su personaje apenas se sabe quién es: nadie sale primero dibujado de otra manera", () => {
    const figura = $(".vv-campo .vv-fig"), sombra = figura.innerHTML;
    expect(figura.classList.contains("vv-nadie")).toBe(true);
    expect(figura.querySelectorAll("path")).toHaveLength(1);
    escribir("Beto");
    expect(figura.classList.contains("vv-nadie")).toBe(false);
    expect(figura.innerHTML).toBe(sombra);
    // Donde los muñecos no van sale su figura, y así se ve cuál es.
    cuandoSePuede(() => true, () => false);
    onTestFinished(() => cuandoSePuede(() => true, () => true));
    armar();
    soy.hayLista(true);
    soy.poner(NOMBRES);
    const suya = figura.innerHTML;
    expect(suya).not.toBe(sombra);
    // Con dos que coinciden todavía no se sabe, y con nadie tampoco.
    for (const q of ["Nora", "Zoe", ""]) {
      escribir(q);
      expect(figura.innerHTML, q).toBe(sombra);
    }
    escribir("Beto Rojas");
    expect(figura.innerHTML).toBe(suya);
  });

  it("lo que ya escribió sigue ahí cuando llega la lista, y aparece solo quien coincide", () => {
    escribir("nor");
    armar();
    soy.hayLista(false);
    expect($(".jv-soy-linea").textContent).toBe("Entrando al sorteo");
    expect(seOfrecen()).toEqual([]);
    soy.hayLista(true);
    soy.poner(NOMBRES);
    expect(v.campo.value).toBe("nor");
    expect(seOfrecen()).toEqual(["Nora Vargas", "Noralí Vargas"]);
    expect(document.body.textContent).not.toContain("Quispe");
  });

  it("al tocarse queda elegida, solo en este celular, y puede volver a buscarse", () => {
    armar();
    soy.hayLista(true);
    soy.poner(NOMBRES);
    escribir("ana");
    $(".jv-soy-op").click();
    expect(elegido).toHaveBeenCalledWith("Ana Quispe");
    expect(recordado("noche1")?.nombre).toBe("Ana Quispe");
    expect([soy.estado(), soy.yo()]).toEqual(["hola", "Ana Quispe"]);
    $("[data-otro]").click();
    expect(soy.estado()).toBe("pregunta");
  });

  it("Solo quiero mirar vale también si se tocó antes de que bajara lo demás", async () => {
    $("[data-mirar]").click();
    armar();
    await Promise.resolve();
    expect(soy.estado()).toBe("mira");
    expect(elegido).toHaveBeenCalledWith(null);
  });

  it("lo que se toca o se escribe antes de que baje lo demás se contesta en el acto", async () => {
    const linea = (): string => $(".jv-soy-linea").textContent ?? "", mirar = $("[data-mirar]");
    expect(linea()).toBe("");
    escribir("no");
    expect(linea()).toBe("Entrando al sorteo");
    escribir("");
    expect(linea()).toBe("");
    mirar.click();
    expect(linea()).toBe("Entrando al sorteo");
    expect(mirar.getAttribute("aria-pressed")).toBe("true");
    armar();
    await Promise.resolve();
    // Ya está quien contesta: si vuelve a buscarse, el botón está como nuevo.
    expect(linea()).toBe("");
    expect(mirar.hasAttribute("aria-pressed")).toBe(false);
    $("[data-buscar]").click();
    mirar.click();
    expect(mirar.hasAttribute("aria-pressed")).toBe(false);
  });

  it("quien no está en la lista lo sabe, y le avisa a quien organiza en un toque", async () => {
    armar();
    soy.hayLista(true);
    soy.poner(NOMBRES);
    escribir("Zulma Paco");
    expect($(".jv-soy-linea").textContent).not.toBe("");
    $("[data-avisar]").click();
    await vi.waitFor(() => expect(mandado).toHaveBeenCalledTimes(1));
    expect(mandado.mock.calls[0]?.[0]).toContain("Zulma Paco");
  });
});

describe("lo que se sortea y cómo se dice", () => {
  it("junta los premios iguales, con cuántos son, y sin premio no hay ninguno", () => {
    expect(premiosALaVista("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Termo", 3, "es").map((p) => [p.nombre, p.cuantos])).toEqual([["Termo", 2], ["Bici", 1]]);
    // En el orden en que salen, como los cuenta la espera: lo que no entra a la vista es lo último, no lo primero.
    expect(premiosALaVista("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera, 4.º premio: Libro, 5.º premio: Gorra", 5, "es").map((p) => p.nombre)).toEqual(["Gorra", "Libro", "Polera", "Termo", "Bici"]);
    expect(premiosALaVista("Un libro", 2, "es").map((p) => [p.nombre, p.cuantos])).toEqual([["Un libro", 2]]);
    expect(premiosALaVista("", 2, "es")).toEqual([]);
  });

  it("los dos idiomas dicen lo mismo, y el inglés va en letras simples", () => {
    expect(Object.keys(TEXTOS_VIVO.en)).toEqual(Object.keys(TEXTOS_VIVO.es));
    for (const x of Object.values(TEXTOS_VIVO.en)) expect(x).toMatch(/^[\x20-\x7e]+$/);
  });

  it("lo que trae escrito la página es lo mismo que dice el diccionario", () => {
    for (const e of document.querySelectorAll<HTMLElement>("[data-i^='vv']")) expect(e.textContent).toBe(TEXTOS_VIVO.es[e.dataset.i ?? ""]);
  });
});
