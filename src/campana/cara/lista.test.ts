// @vitest-environment jsdom
/** La lista para buscarse con su gente: el dibujo sigue a lo que la página encuentra, y no cambia lo que dice. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { usarTextos } from "../../idioma";
import { paginaConLaCara } from "./en-el-build";
import { SIN_REPETIR } from "../../quien-es-quien";
import { clavesDeLosRenglones, vestirLaLista } from "./lista";
import { clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";

/** Lo que la lista le pide a quien hace los muñecos. */
const munecos = { acercar: vi.fn(), alejar: vi.fn(), traerEntero: vi.fn(async (quien: string, gesto: string): Promise<string | null> => `data:image/webp;base64,${gesto}${quien.length}`) };
vi.mock("./bajar", () => ({ losMunecos: async () => munecos }));

const NOMBRES = ["Ana Vargas", "Beto Rojas", "Nora <b>Paz</b>"];
const lista = (): HTMLElement => document.getElementById("l-lista") as HTMLElement;
const campo = (): HTMLInputElement => document.getElementById("l-buscar") as HTMLInputElement;
const yo = (): HTMLElement | null => document.querySelector(".lst-yo > .cara-p");

function llenar(): void {
  lista().replaceChildren(...NOMBRES.map((n, i) => {
    const li = document.createElement("li");
    li.dataset.p = String(i + 1);
    li.append(n);
    return li;
  }));
}

/** Escribe como la persona. La página marca a quien encuentra antes de que mire la cara. */
function escribir(texto: string, ...encontrados: number[]): void {
  [...lista().children].forEach((li, i) => li.classList.toggle("match", encontrados.includes(i)));
  campo().value = texto;
  campo().dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  usarTextos({ es: {}, en: {} });
  const pagina = new DOMParser().parseFromString(paginaConLaCara(readFileSync("lista.html", "utf8"), "lista.html"), "text/html");
  document.body.replaceChildren(...pagina.querySelectorAll("main"));
  (document.getElementById("l-premio") as HTMLElement).textContent = "Bici";
});

describe("la lista para buscarse con la cara nueva", () => {
  it("cada nombre lleva su figura, el nombre sigue siendo lo primero y el premio está dibujado", () => {
    llenar();
    vestirLaLista(lista());
    expect(lista().querySelectorAll(".lst-cara")).toHaveLength(3);
    expect([...lista().children].map((li) => li.textContent)).toEqual(NOMBRES);
    expect(lista().querySelector("b")).toBeNull();
    expect(document.querySelectorAll("#l-premio-row .cara-premio > svg")).toHaveLength(1);
  });

  it("la persona se dibuja mientras escribe, y saluda cuando se encuentra", () => {
    llenar();
    vestirLaLista(lista());
    const hueco = yo();
    expect(hueco?.className).toContain("lst-nace");
    escribir("Be");
    const naciendo = yo();
    expect(naciendo).not.toBe(hueco);
    escribir("Beto Rojas", 1);
    expect(yo()?.className).toContain("cara-yo");
    // Escribir de nuevo lo mismo no la hace nacer otra vez.
    const quieta = yo();
    escribir("beto rojas", 1);
    expect(yo()).toBe(quieta);
    escribir("");
    expect(yo()?.className).toContain("lst-nace");
  });

  it("con varias coincidencias no saluda a la primera: espera a que quede una sola", () => {
    llenar();
    vestirLaLista(lista());
    escribir("a", 0, 1, 2);
    expect(yo()?.className).toContain("lst-nace");
    expect(yo()?.className).not.toContain("cara-yo");
    escribir("ana", 0);
    expect(yo()?.className).toContain("cara-yo");
    escribir("an", 0, 1);
    expect(yo()?.className).not.toContain("cara-yo");
  });

  it("si la lista llega después, o se escribe de nuevo al cambiar el idioma, las figuras vuelven", async () => {
    vestirLaLista(lista());
    llenar();
    await Promise.resolve();
    expect(lista().querySelectorAll(".lst-cara")).toHaveLength(3);
    llenar();
    await Promise.resolve();
    expect(lista().querySelectorAll(".lst-cara")).toHaveLength(3);
    expect(document.querySelectorAll(".lst-yo")).toHaveLength(1);
  });

  it("cada quien empieza con su silueta, y pide su muñeco solo quien está por verse", async () => {
    let mira: (vistos: { target: Element; isIntersecting: boolean }[]) => void = () => undefined;
    const observados: Element[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(f: typeof mira) { mira = f; }
      observe(x: Element): void { observados.push(x); }
      disconnect(): void { observados.length = 0; }
    });
    llenar();
    vestirLaLista(lista());
    expect(observados).toHaveLength(3);
    expect(lista().querySelector(".lst-cara")).toBeNull();
    const [ana, beto] = [...lista().children] as [Element, Element];
    mira([{ target: ana, isIntersecting: true }, { target: beto, isIntersecting: false }]);
    await vi.waitFor(() => expect(munecos.acercar).toHaveBeenCalledTimes(1));
    expect(munecos.acercar).toHaveBeenCalledWith(ana.querySelector(".lst-cara"), clavesDeLista(NOMBRES)[0]);
    expect(ana.querySelectorAll(".lst-cara svg path")).toHaveLength(1);
    expect(beto.querySelector(".lst-cara")).toBeNull();
    // Al alejarse suelta el suyo.
    mira([{ target: ana, isIntersecting: false }]);
    await vi.waitFor(() => expect(munecos.alejar).toHaveBeenCalledWith(ana.querySelector(".lst-cara")));
  });

  it("mientras la persona escribe se ve la silueta, y su muñeco se pide recién cuando deja de escribir", async () => {
    llenar();
    vestirLaLista(lista());
    for (const x of ["B", "Be", "Bet"]) escribir(x);
    expect(yo()?.querySelectorAll("svg path")).toHaveLength(1);
    expect(munecos.traerEntero).not.toHaveBeenCalled();
    escribir("Beto Rojas", 1);
    await vi.waitFor(() => expect(munecos.traerEntero).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(munecos.traerEntero.mock.calls[0]?.slice(0, 2)).toEqual([clavesDeLista(NOMBRES)[1], "saluda"]);
    await vi.waitFor(() => expect(yo()?.querySelector("img")?.src).toContain("saluda"));
  });

  it("sin nombres que buscar no se dibuja a nadie", () => {
    llenar();
    campo().hidden = true;
    vestirLaLista(lista());
    expect(document.querySelector(".cara-p")).toBeNull();
  });

  it("quien está dos veces se ve igual, y los demás salen como en la pantalla grande", () => {
    const [ana, beto, otraVez] = clavesDeLosRenglones(["Ana Vargas", "Beto Rojas", "Ana Vargas"]);
    expect(otraVez).toBe(ana);
    expect([ana, beto]).toEqual(clavesDeLista(["Ana Vargas", "Beto Rojas"]));
  });

  it("con una lista muy larga cada figura sale de su nombre, sin trabar el celular", () => {
    const muchos = Array.from({ length: SIN_REPETIR + 1 }, (_, i) => `Ana ${i}`);
    expect(clavesDeLosRenglones(muchos)).toEqual(muchos.map((n) => clave(n)));
  });
});
