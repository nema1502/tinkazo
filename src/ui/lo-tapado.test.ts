/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { showVersionNotice } from "../version-nueva";
import { cuidarLoTapado } from "./lo-tapado";

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const inertes = (): string[] => [...document.body.children].filter((e) => (e as HTMLElement).inert || e.hasAttribute("inert")).map((e) => e.id);
const capa = (clase: string): HTMLElement => {
  const e = document.createElement("div");
  e.className = clase;
  e.id = clase.split(" ")[0] as string;
  document.body.append(e);
  return e;
};

let soltar = (): void => undefined;
beforeEach(() => {
  document.body.innerHTML =
    `<header id="cabecera"><button>Detalles</button></header><main id="pagina"><button id="mundo-sigue">Ver el juego</button></main><footer id="pie" inert></footer>` +
    `<div id="siguiente"></div><p id="sig-aviso" role="status"></p><div id="stadium" style="display:none"><button>Saltar</button></div><div class="modal-back" id="encima"></div>`;
  soltar = cuidarLoTapado();
});
afterEach(() => soltar());

describe("lo que el juego y el resultado tapan no existe para el teclado ni para el lector", () => {
  it("con el juego a la vista la página queda quieta, y al cerrarse vuelve como estaba", async () => {
    $("stadium").style.display = "block";
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
    $("stadium").style.display = "none";
    await vuelta();
    expect(inertes(), "lo que ya estaba quieto por otro motivo sigue así").toEqual(["pie"]);
  });

  it.each(["game-card", "sala pantalla sg", "sala", "cortina", "espera"])("también con %s", async (clase) => {
    const c = capa(clase);
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
    c.remove();
    await vuelta();
    expect(inertes()).toEqual(["pie"]);
  });

  it("de la tarjeta al juego y del juego al resultado no se suelta en el medio", async () => {
    const tarjeta = capa("game-card");
    await vuelta();
    $("stadium").style.display = "block";
    tarjeta.remove();
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
    const sala = capa("sala pantalla");
    $("stadium").style.display = "none";
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
    sala.remove();
    await vuelta();
    expect(inertes()).toEqual(["pie"]);
  });

  it("la cinta de versión nueva y un aviso con botones tampoco reciben el teclado durante el juego", async () => {
    const cinta = showVersionNotice(), aviso = capa("wallet-notice bad");
    aviso.setAttribute("role", "alert");
    aviso.innerHTML = "<p>No pudimos entrar.</p><button>Recargar</button>";
    expect(cinta.parentElement, "sin cabecera fija cuelga del cuerpo").toBe(document.body);
    $("stadium").style.display = "block";
    await vuelta();
    expect(inertes()).toEqual([cinta.id, "cabecera", "pagina", "pie", "wallet-notice"]);
    $("stadium").style.display = "none";
    await vuelta();
    expect(inertes(), "al cerrar se pueden tocar otra vez").toEqual(["pie"]);
  });

  it("lo que solo avisa sigue sonando", async () => {
    const aviso = capa("wallet-notice");
    aviso.setAttribute("role", "status");
    aviso.textContent = "Cuenta de prueba lista";
    $("stadium").style.display = "block";
    await vuelta();
    expect(aviso.hasAttribute("inert")).toBe(false);
    expect($("sig-aviso").hasAttribute("inert")).toBe(false);
  });

  it("lo que se abre encima del resultado se puede usar", async () => {
    capa("sala pantalla");
    await vuelta();
    capa("modal-back nueva");
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
  });

  it("quien cierra el resultado puede devolver el foco a la página en el acto", async () => {
    const sala = capa("sala pantalla");
    await vuelta();
    sala.remove();
    document.dispatchEvent(new Event("tinkazo:destapar"));
    expect(inertes()).toEqual(["pie"]);
  });

  it("la tarjeta que ya se está yendo no tapa: el foco puede volver sin esperar a que se funda", async () => {
    const tarjeta = capa("game-card");
    await vuelta();
    tarjeta.classList.add("gc-fuera");
    document.dispatchEvent(new Event("tinkazo:destapar"));
    expect(inertes()).toEqual(["pie"]);
  });

  it("la burbuja del video queda encima de todo: se puede tocar", async () => {
    capa("vd-burbuja");
    capa("sala pantalla");
    await vuelta();
    expect(inertes()).toEqual(["cabecera", "pagina", "pie"]);
  });
});
