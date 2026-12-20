// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LecturaDeMomentos } from "./momentos";

/**
 * La herramienta por momentos no se queda muda (#626, parte 8): lo que se toca siempre dice algo o lleva a algún lado.
 *
 * - Pasar a Oficial desde Opciones, cuando no se puede, dice por qué a la vista, no en el cuadro de siempre escondido.
 * - La vuelta al registro de equipos también está en el menú para traer nombres de la lista, no solo en todo listo.
 * - El atrás del navegador con la lista ya sellada dice que lo armado no se cambia.
 * - Al llegar a los premios con algo que frena, el anuncio dice qué frena: Seguir apagado no se alcanza con Tab.
 * - Mover el primer premio para arriba, o el último para abajo, dice que ya está en el borde.
 *
 * Con la página de verdad (`index.html`). Lo que la página sabe del sorteo se le pasa armado, como en `momentos.test.ts`.
 */
const h = vi.hoisted(() => ({ tope: 300 }));
vi.mock("../../stellar/config", async (orig) => ({ ...(await orig<typeof import("../../stellar/config")>()), topeDeGanadores: () => h.tope }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const seVe = (id: string): boolean => $(id).closest("[hidden]") === null && $(id).closest("dialog:not([open])") === null;
const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

let estado: LecturaDeMomentos;
let modulo: typeof import("./momentos") | null = null;

async function preparar(): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
}

async function montar(): Promise<typeof import("./momentos")> {
  const m = await import("./momentos");
  m.montarMomentos({ leer: () => estado });
  return m;
}

const aTodoListo = (): void => {
  $("momento-lista-seguir").click();
  $("momento-premios-seguir").click();
};

beforeEach(() => {
  h.tope = 300;
  estado = { nombres: 10, premios: 3, sellada: false, revelado: false };
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
});
afterEach(() => {
  modulo?.desmontarMomentos();
  modulo = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("Pasar a Oficial desde Opciones", () => {
  it("si no se puede pasar, el motivo queda a la vista debajo de Opciones, no en el cuadro escondido", async () => {
    await preparar();
    const boton = $("sellar-oficial");
    boton.style.display = "";
    // Lo que hace `../freeze.ts` cuando la guarda frena el cambio: arma la línea del motivo pegada al botón, en el primer toque.
    boton.addEventListener("click", () => {
      const aviso = document.createElement("p");
      aviso.id = "sellar-oficial-aviso";
      aviso.setAttribute("role", "status");
      aviso.textContent = "No se puede cambiar ahora";
      boton.after(aviso);
    });
    modulo = await montar();
    aTodoListo();
    $("momento-opciones").click();
    expect(seVe("momento-op-oficial")).toBe(true);
    $("momento-op-oficial").click();
    expect($("momento-opciones-menu").hasAttribute("open")).toBe(false);
    const aviso = $("sellar-oficial-aviso");
    expect(aviso.closest("#mas-opciones")).toBeNull();
    expect($("momento-listo").contains(aviso)).toBe(true);
    expect(aviso.closest("[hidden]")).toBeNull();
    // Al desmontar, vuelve a su lugar de siempre, pegado al botón.
    modulo.desmontarMomentos();
    modulo = null;
    expect(boton.nextElementSibling).toBe(aviso);
  });
});

describe("la vuelta al registro de equipos desde la lista", () => {
  it("con un registro abierto, el menú para traer nombres ofrece Equipos, también con la lista vacía, y toca el de siempre", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    await preparar();
    const panel = document.createElement("section");
    panel.id = "equipos-panel";
    panel.hidden = true;
    const titulo = document.createElement("h3");
    titulo.textContent = "Equipos";
    panel.append(titulo);
    $("lista-cab").before(panel);
    $("btn-volver-equipos").addEventListener("click", () => {
      panel.hidden = false;
    });
    modulo = await montar();
    // Sin registro abierto, no está.
    $("momento-subir").click();
    expect(seVe("momento-agregar-equipos")).toBe(false);
    $("momento-agregar-cerrar").click();
    // Con el registro cerrado con su cruz, la vuelta se ve en la ficha de siempre: con los momentos, en el menú de la lista.
    $("btn-volver-equipos").hidden = false;
    $("momento-subir").click();
    expect(seVe("momento-agregar-equipos")).toBe(true);
    expect($("momento-agregar-equipos").querySelector("b")?.textContent).toBe("Equipos");
    expect($("momento-agregar-equipos").querySelector("small")?.textContent).toBe("Volver al registro de equipos");
    $("momento-agregar-equipos").click();
    await esperar();
    expect(panel.hidden).toBe(false);
    expect(document.querySelector("section.momento")).toBeNull();
    expect(document.activeElement).toBe(titulo);
  });
});

describe("el atrás del navegador con la lista sellada", () => {
  it("no queda mudo: dice que lo armado ya no se cambia, y se queda en todo listo", async () => {
    await preparar();
    modulo = await montar();
    aTodoListo();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    $("sig-aviso").textContent = "";
    history.replaceState({ momento: "premios", desde: "lista" }, "", "#premios");
    dispatchEvent(new PopStateEvent("popstate", { state: { momento: "premios", desde: "lista" } }));
    expect(modulo.momentoActual()).toBe("listo");
    expect($("sig-aviso").textContent).toBe("La lista ya está sellada y no se puede cambiar.");
    // Con el resultado a la vista, lo mismo.
    estado = { ...estado, sellada: false, revelado: true };
    modulo.refrescarMomentos();
    $("sig-aviso").textContent = "";
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect($("sig-aviso").textContent).toBe("La lista ya está sellada y no se puede cambiar.");
  });

  it("sin sello, el atrás sigue llevando al momento de esa entrada, sin ese aviso", async () => {
    await preparar();
    modulo = await montar();
    aTodoListo();
    history.replaceState({ momento: "premios", desde: "lista" }, "", "#premios");
    dispatchEvent(new PopStateEvent("popstate", { state: { momento: "premios", desde: "lista" } }));
    expect(modulo.momentoActual()).toBe("premios");
    expect($("sig-aviso").textContent).not.toContain("sellada");
  });
});

describe("al llegar a los premios con algo que frena", () => {
  it("el anuncio dice dónde está y qué frena, porque Seguir apagado no se alcanza con Tab", async () => {
    await preparar();
    modulo = await montar();
    $("momento-lista-seguir").click();
    const filas = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")];
    const escribir = (i: number, v: string): void => {
      const f = filas()[i] as HTMLInputElement;
      f.value = v;
      f.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir(0, "Bici");
    $("momento-otro-premio").click();
    escribir(1, "");
    expect($<HTMLButtonElement>("momento-premios-seguir").disabled).toBe(true);
    $("momento-premios-volver").click();
    expect(modulo.momentoActual()).toBe("lista");
    // Volver deshace la entrada de Seguir con el atrás del navegador, que llega un rato después: se espera a que llegue.
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
    $("sig-aviso").textContent = "";
    $("momento-lista-seguir").click();
    expect(modulo.momentoActual()).toBe("premios");
    expect($("sig-aviso").textContent).toContain("Falta escribir el premio 2");
  });
});

describe("mover un premio contra el borde", () => {
  it("con las flechas, el primero para arriba y el último para abajo dicen que ya están en el borde", async () => {
    await preparar();
    modulo = await montar();
    $("momento-lista-seguir").click();
    const filas = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")];
    const escribir = (i: number, v: string): void => {
      const f = filas()[i] as HTMLInputElement;
      f.value = v;
      f.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir(0, "Termo");
    $("momento-otro-premio").click();
    escribir(1, "Gorra");
    const tecla = (el: HTMLElement, key: string): void => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true, cancelable: true }));
    };
    $("sig-aviso").textContent = "";
    tecla($("momento-premio-1-cambiar"), "ArrowUp");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
    expect($("sig-aviso").textContent).toBe("Termo ya es el premio 1");
    tecla($("momento-premio-2-cambiar"), "ArrowDown");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
    expect($("sig-aviso").textContent).toBe("Gorra ya es el último premio");
  });
});

// Las sugerencias de premio en el celular se cortan en cinco en los propios renglones, no con la hoja de estilos, así el teclado
// y el lector oyen las mismas que se ven: lo prueba premios-filas.test.ts.
