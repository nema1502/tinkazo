// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QUIETA_MS, alCerrarElAnuncio, enElAnuncio } from "./al-cerrar-el-anuncio";
import { capaEnCamino } from "./tapa-la-sala";

/**
 * Lo que la grabación tiene para decir espera a que la sala deje de mirar (issue 573). No se suelta en el hueco entre una
 * capa y la que sigue (el estadio se esconde y el resultado en grande se abre un momento después), y reconoce las capas con
 * la misma lista que el resto del sitio (`tapa-la-sala.ts`).
 */

const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const capa = (clase: string): HTMLElement => {
  const el = document.createElement("div");
  el.className = clase;
  document.body.appendChild(el);
  return el;
};

beforeEach(() => {
  document.body.innerHTML = `<div id="stadium" style="display:none"></div>`;
});

describe("al cerrar el anuncio", () => {
  it("no se suelta en el hueco entre el estadio y el resultado en grande que se abre un momento después", async () => {
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    const fn = vi.fn();
    alCerrarElAnuncio(fn);
    // Termina el show: el estadio se esconde y el resultado en grande llega unos cuadros después.
    estadio.style.display = "none";
    await dormir(60);
    const grande = capa("sala pantalla");
    await dormir(QUIETA_MS + 300);
    expect(fn).not.toHaveBeenCalled();
    // Quien organiza la cierra: con la página quieta, recién ahí.
    grande.remove();
    await dormir(40);
    expect(fn).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    await dormir(QUIETA_MS + 100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("si la sala no mira nada, se llama una sola vez, con la página quieta", async () => {
    const fn = vi.fn();
    alCerrarElAnuncio(fn);
    expect(fn).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
  });

  it("reconoce las capas del resto del sitio: la lista en grande y la pantalla del stand también tapan la página", async () => {
    for (const clase of ["sala", "vp", "stand-sala grande", "espera", "cortina", "game-card"]) {
      const el = capa(clase);
      expect(enElAnuncio()).toBe(true);
      const fn = vi.fn();
      alCerrarElAnuncio(fn);
      await dormir(QUIETA_MS + 200);
      expect(fn).not.toHaveBeenCalled();
      el.remove();
      await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    }
    expect(enElAnuncio()).toBe(false);
  });

  it("con la pantalla grande en camino (su módulo todavía baja), no se suelta en el hueco aunque tarde más que la espera", async () => {
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    const fn = vi.fn();
    alCerrarElAnuncio(fn);
    estadio.style.display = "none";
    const llega = capaEnCamino();
    expect(enElAnuncio()).toBe(true);
    await dormir(QUIETA_MS * 3);
    expect(fn).not.toHaveBeenCalled();
    // Llega y se abre: la capa toma el lugar de la marca.
    const grande = capa("sala pantalla");
    llega();
    await dormir(QUIETA_MS + 200);
    expect(fn).not.toHaveBeenCalled();
    grande.remove();
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    expect(document.body.hasAttribute("data-sala-en-camino")).toBe(false);
  });

  it("si la pantalla grande no llega a bajar, al soltar la marca se sigue", async () => {
    const fn = vi.fn();
    const llega = capaEnCamino();
    alCerrarElAnuncio(fn);
    await dormir(QUIETA_MS + 200);
    expect(fn).not.toHaveBeenCalled();
    llega();
    llega();
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    expect(enElAnuncio()).toBe(false);
  });

  it("dejar de esperar lo suelta", async () => {
    const el = capa("sala pantalla");
    const fn = vi.fn();
    const soltar = alCerrarElAnuncio(fn);
    soltar();
    el.remove();
    await dormir(QUIETA_MS + 200);
    expect(fn).not.toHaveBeenCalled();
  });

  it("una sola lista de lo que tapa la página para la sala, la misma en los que la miran", () => {
    for (const ruta of ["src/ui/al-cerrar-el-anuncio.ts", "src/ui/cuenta-lista-flujo.ts", "src/ui/logo-ventana.ts"]) {
      const fuente = leer(ruta);
      expect(fuente).toContain('from "./tapa-la-sala"');
      expect(fuente).not.toContain(".stand-sala.grande");
    }
  });
});
