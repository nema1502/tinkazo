// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LecturaDeMomentos } from "./momentos";

/**
 * La herramienta por momentos no se queda muda (#626, parte 8): lo que se toca siempre dice algo o lleva a algún lado.
 *
 * - La vuelta al registro de equipos también está en el menú para traer nombres de la lista, no solo en la mesa.
 * - El atrás del navegador con la lista ya sellada dice que lo armado no se cambia.
 * - Con algo que frena en los premios, la línea junto a la tecla lo dice antes del toque, y la tecla no sella.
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

/** Con diez nombres, en el celular, la mesa ya es lo que se ve: se pide igual, como al llegar desde la hoja. */
const aLaMesa = (): void => {
  modulo?.irAlMomento("mesa");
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

describe("la vuelta al registro de equipos desde la lista", () => {
  it("Con QR ofrece Equipos con cupón, con la lista vacía también, dice si hay un registro abierto y toca el de siempre", async () => {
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
    // Sin registro abierto también se ofrece: es la puerta para abrir uno.
    $("momento-qr").click();
    expect(seVe("momento-qr-menu-equipos")).toBe(true);
    expect($("momento-qr-menu-equipos").querySelector(".momento-op-dato")?.textContent).toBe("");
    $("momento-qr-menu-cerrar").click();
    // Con uno abierto y su panel cerrado con la cruz, lo dice.
    $("btn-volver-equipos").hidden = false;
    $("momento-qr").click();
    expect($("momento-qr-menu-equipos").querySelector("b")?.textContent).toBe("Equipos con cupón");
    expect($("momento-qr-menu-equipos").querySelector(".momento-op-dato")?.textContent).toBe("Abierto");
    $("momento-qr-menu-equipos").click();
    await esperar();
    expect(panel.hidden).toBe(false);
    expect(document.querySelector("section.momento")).toBeNull();
    expect(document.activeElement).toBe(titulo);
  });
});

describe("el atrás del navegador con la lista sellada", () => {
  it("no queda mudo: dice que lo armado ya no se cambia, y se queda en la mesa", async () => {
    await preparar();
    modulo = await montar();
    aLaMesa();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    $("sig-aviso").textContent = "";
    history.replaceState({ momento: "lista", desde: null }, "", "#lista");
    dispatchEvent(new PopStateEvent("popstate", { state: { momento: "lista", desde: null } }));
    expect(modulo.momentoActual()).toBe("mesa");
    expect($("sig-aviso").textContent).toBe("La lista ya está sellada y no se puede cambiar.");
    // Con el resultado a la vista, lo mismo.
    estado = { ...estado, sellada: false, revelado: true };
    modulo.refrescarMomentos();
    $("sig-aviso").textContent = "";
    history.replaceState(null, "", "#ta");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect($("sig-aviso").textContent).toBe("La lista ya está sellada y no se puede cambiar.");
  });

  it("sin sello, el atrás sigue llevando al momento de esa entrada, sin ese aviso", async () => {
    await preparar();
    modulo = await montar();
    aLaMesa();
    history.replaceState({ momento: "lista", desde: null }, "", "#lista");
    dispatchEvent(new PopStateEvent("popstate", { state: { momento: "lista", desde: null } }));
    expect(modulo.momentoActual()).toBe("lista");
    expect($("sig-aviso").textContent).not.toContain("sellada");
  });
});

describe("la barra de lo que sigue con algo que frena (#646)", () => {
  it("dice qué falta, y no solo en qué paso se está; sin nada que frene, vuelve al paso", async () => {
    await preparar();
    modulo = await montar();
    aLaMesa();
    expect(modulo.loQueFaltaEnLaMesa()).toBeNull();
    const escribir = (id: string, v: string): void => {
      const f = $<HTMLInputElement>(id);
      f.value = v;
      f.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir("momento-premio-1", "Bici");
    $("momento-otro-premio").click();
    escribir("momento-premio-2", "");
    expect(modulo.loQueFaltaEnLaMesa()).toEqual({ texto: "Falta escribir el premio 2.", frena: true });
    escribir("momento-premio-2", "Gorra");
    expect(modulo.loQueFaltaEnLaMesa()).toBeNull();
    expect(readFileSync(join(process.cwd(), "src/ui/siguiente.ts"), "utf8")).toContain("if (falta !== null) return falta.texto;");
  });
});

describe("con algo que frena en los premios", () => {
  it("la línea junto a la tecla lo dice antes del toque, la tecla queda apagada y un toque lleva al renglón que frena", async () => {
    await preparar();
    const sellar = vi.fn();
    $("btn-freeze").addEventListener("click", sellar);
    modulo = await montar();
    aLaMesa();
    const filas = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#momento-premios-filas input")];
    const escribir = (i: number, v: string): void => {
      const f = filas()[i] as HTMLInputElement;
      f.value = v;
      f.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir(0, "Bici");
    $("momento-otro-premio").click();
    escribir(1, "");
    expect($("momento-premios-freno").textContent).toBe("Falta escribir el premio 2.");
    expect($("btn-freeze").getAttribute("aria-disabled")).toBe("true");
    expect($("btn-freeze").getAttribute("aria-describedby")).toContain("momento-premios-freno");
    $("btn-freeze").click();
    expect(sellar).not.toHaveBeenCalled();
    expect(document.activeElement).toBe($("momento-premio-2"));
    escribir(1, "Gorra");
    expect($("momento-premios-freno").textContent).toBe("");
    expect($("btn-freeze").hasAttribute("aria-disabled")).toBe(false);
    $("btn-freeze").click();
    expect(sellar).toHaveBeenCalledTimes(1);
  });

  it("con la cuenta de quien ya salió, la tecla guarda el sorteo anterior aunque falte un premio: el freno no la apaga ni se come el toque (#718)", async () => {
    await preparar();
    const { taparLaCuenta } = await import("../cuenta-tapada");
    const guardar = vi.fn();
    $("btn-freeze").addEventListener("click", guardar);
    modulo = await montar();
    aLaMesa();
    const escribir = (id: string, v: string): void => {
      const f = $<HTMLInputElement>(id);
      f.value = v;
      f.dispatchEvent(new Event("input", { bubbles: true }));
    };
    escribir("momento-premio-1", "Bici");
    $("momento-otro-premio").click();
    escribir("momento-premio-2", "");
    expect($("btn-freeze").getAttribute("aria-disabled")).toBe("true");
    // La tecla pasa a decir Guardar el sorteo anterior: su toque llega aunque la mesa todavía no se haya vuelto a pintar.
    $("btn-freeze").dataset.momento = "cerrada";
    $("btn-freeze").click();
    expect(guardar).toHaveBeenCalledTimes(1);
    // Y apenas se tapa la cuenta, sin que nadie toque nada, deja de leerse apagada.
    taparLaCuenta(true);
    await esperar();
    expect($("btn-freeze").hasAttribute("aria-disabled")).toBe(false);
    // Cuando la cuenta sale, el freno vuelve.
    delete $("btn-freeze").dataset.momento;
    taparLaCuenta(false);
    await esperar();
    expect($("btn-freeze").getAttribute("aria-disabled")).toBe("true");
    $("btn-freeze").click();
    expect(guardar).toHaveBeenCalledTimes(1);
  });
});

describe("mover un premio contra el borde", () => {
  it("con las flechas, el primero para arriba y el último para abajo dicen que ya están en el borde", async () => {
    await preparar();
    modulo = await montar();
    aLaMesa();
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
    tecla($("momento-premio-1"), "ArrowUp");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
    expect($("sig-aviso").textContent).toBe("Termo ya es el premio 1");
    tecla($("momento-premio-2"), "ArrowDown");
    expect(filas().map((f) => f.value)).toEqual(["Termo", "Gorra"]);
    expect($("sig-aviso").textContent).toBe("Gorra ya es el último premio");
  });
});

// Las sugerencias de premio en el celular se cortan en cinco en los propios renglones, no con la hoja de estilos, así el teclado
// y el lector oyen las mismas que se ven: lo prueba premios-filas.test.ts.
