// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Sin la bandera de la mesa por momentos (#626), la herramienta queda exactamente como hoy: la lista de siempre, sin el dibujo de
 * cada persona ni la tapa de los renglones, Pegar lista sin color con un nombre, nada que se hunda con el atributo del toque y
 * la ficha igual antes y después de montar los momentos y el movimiento. Con la lista, el premio y el contador de verdad.
 */
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => 300 }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

afterEach(() => {
  delete document.body.dataset.ficha;
  delete document.documentElement.dataset.mov;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** La herramienta como la arma `main.ts`, con o sin la bandera, y la lista escrita en el cuadro. */
async function armar(bandera: boolean, lista: string): Promise<typeof import("../movimiento")> {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/?instant=1#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (bandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  const mov = await import("../movimiento");
  mov.iniciarMovimiento();
  const p = await import("../participants");
  const pr = await import("../premios");
  const g = await import("../ganadores");
  p.bindParticipants();
  pr.montarPremios();
  g.montarGanadores();
  p.renderNames();
  const ta = $<HTMLTextAreaElement>("ta");
  ta.value = lista;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  (await import("./momentos")).montarMomentos();
  return mov;
}

describe("sin la bandera, nada cambia", () => {
  it("la ficha es la misma que arma la herramienta de siempre, con la lista, el premio y el contador", async () => {
    const mov = await armar(false, "Ana Rojas\nBeto Mamani\nCarla Suarez");
    expect(document.querySelector("section.momento")).toBeNull();
    // Los renglones de siempre: el nombre y nada más, sin dibujo ni tapa.
    const renglones = [...$("ta-columnas").querySelectorAll("li")];
    expect(renglones.map((li) => li.innerHTML)).toEqual(["Ana Rojas", "Beto Mamani", "Carla Suarez"]);
    expect($("ta-columnas").querySelector(".mov-escribe, svg")).toBeNull();
    // El toque no pone su atributo, y la página no lleva la marca del movimiento.
    const pegar = $("btn-pegar");
    pegar.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(pegar.hasAttribute("data-toca")).toBe(false);
    expect(document.documentElement.dataset.mov).toBeUndefined();
    // Los íconos de siempre de la ficha.
    expect($("btn-turnos").dataset.ico).toBe("turnos");
    mov.reiniciarMovimiento();
  });

  it("con un nombre, Pegar lista vuelve a ser un origen más, sin color, como siempre", async () => {
    const mov = await armar(false, "Ana Rojas");
    expect($("btn-pegar").classList.contains("primary")).toBe(false);
    mov.reiniciarMovimiento();
  });

  it("y con la bandera, el mismo armado sí trae la hoja con su dibujo y Pegar lista de color con un nombre", async () => {
    const mov = await armar(true, "Ana Rojas");
    expect($("btn-pegar").classList.contains("primary")).toBe(true);
    expect(document.documentElement.dataset.mov).toBe("apagado");
    mov.reiniciarMovimiento();
    const mov2 = await armar(true, "Ana Rojas\nBeto Mamani");
    expect($("ta-columnas").querySelectorAll("li svg.avatar-tinta").length).toBe(2);
    mov2.reiniciarMovimiento();
  });
});
