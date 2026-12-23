// @vitest-environment jsdom
// El nombre en las pantallas que se proyectan: se ofrece antes de sellar, y durante el sorteo solo se ve el que ya había.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../state";

const h = vi.hoisted(() => ({ hoja: { id: "Abcd1234", clave: "B".repeat(22), permiso: "C".repeat(22) } }));
vi.mock("../juntos/sala", () => ({ hojaDelEnlace: () => h.hoja, pizarraDeAhora: () => null }));

import { OTRA_VEZ_MS } from "./mio";
import { direccionDeLaNoche, ponerEnInvitar, ponerEnLaLista, seguirElEnlace } from "./en-la-noche";

const conNombre = (enlace = h.hoja.id): void => localStorage.setItem("tinkazo.nombres", JSON.stringify({ noche: { dir: "devfest", permiso: "P".repeat(22), enlace, t: Date.now() } }));
const invitar = (): HTMLElement => {
  document.body.insertAdjacentHTML("beforeend", `<div class="caja"><div class="lugar"></div></div>`);
  return document.querySelector(".lugar") as HTMLElement;
};
let quitar: () => void = () => undefined;

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  Object.assign(app, { frozen: null, drawn: null });
});
afterEach(() => {
  quitar();
  Object.assign(app, { frozen: null, drawn: null });
});

describe("el nombre en la invitación", () => {
  it("antes de sellar se ofrece, con el nombre del último evento ya escrito", () => {
    localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "1", nombre: "DevFest La Paz", organizer: "G", sorteos: [] }]));
    const p = ponerEnInvitar(invitar());
    quitar = p.quitar;
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    expect(document.querySelector<HTMLInputElement>(".nom input")?.value).toBe("DevFest La Paz");
    expect(p.controles().length).toBeGreaterThan(1);
    expect(document.querySelector(".lugar .nom-cuantos")).toBeTruthy();
  });

  it.each([
    ["con la lista sellada", () => Object.assign(app, { frozen: {}, drawn: null })],
    ["en la espera en grande", () => document.body.insertAdjacentHTML("beforeend", `<div class="espera"></div>`)],
    ["con el resultado en grande a la vista", () => (Object.assign(app, { frozen: {}, drawn: {} }), document.body.insertAdjacentHTML("beforeend", `<div class="pantalla"></div>`))],
  ])("%s no se ofrece nada: solo la dirección que ya había", (_, llegar) => {
    llegar();
    let p = ponerEnInvitar(invitar());
    expect(document.querySelectorAll(".caja button, .caja input, .nom-placa, .nom-cuantos")).toHaveLength(0);
    expect([p.url(), p.controles()]).toEqual([null, []]);
    p.quitar();
    conNombre();
    p = ponerEnInvitar(invitar());
    quitar = p.quitar;
    expect(document.querySelector(".nom-placa")?.textContent).toBe(`Entrá en${location.host}/devfest`);
    expect(document.querySelectorAll(".caja button, .caja input, .nom-cuantos")).toHaveLength(0);
    expect(p.url()).toBe(`${location.origin}/devfest`);
  });

  it("con otro enlace el nombre de antes no se muestra: todavía no lleva a este", () => {
    conNombre("Otro5678");
    expect(direccionDeLaNoche()).toBeNull();
  });

  it("la noche siguiente se ofrece el de antes, a un toque, y si había quedado sin llegar se prueba al abrir", async () => {
    conNombre("Otro5678");
    quitar = ponerEnInvitar(invitar()).quitar;
    expect(document.querySelector("[data-nom-otra-vez]")?.textContent).toBe("Usar devfest otra vez");
    quitar();
    document.body.replaceChildren();
    // Se cerró la página antes de que el servicio contestara.
    const guardado = JSON.parse(localStorage.getItem("tinkazo.nombres") ?? "{}");
    localStorage.setItem("tinkazo.nombres", JSON.stringify({ noche: { ...guardado.noche, falta: h.hoja.id } }));
    vi.stubGlobal("fetch", vi.fn(async (_: string, i: RequestInit = {}) => (i.method === "PUT" ? new Response(null, { status: 204 }) : Promise.reject(new Error("sin red")))));
    quitar = ponerEnInvitar(invitar()).quitar;
    await vi.waitFor(() => expect(direccionDeLaNoche()).toBe(`${location.origin}/devfest`));
    vi.unstubAllGlobals();
    expect(document.querySelector(".nom-placa")?.textContent).toContain("/devfest");
  });
});

describe("el nombre en la lista en grande", () => {
  const abrir = (alCambiar = vi.fn()) => {
    let abierta = true;
    quitar = () => void (abierta = false);
    ponerEnLaLista(invitar().parentElement as Element, () => abierta, alCambiar);
    return alCambiar;
  };

  it("se puede poner también ahí, que es adonde lleva la pantalla del mundo, y dice qué hay que mandar", () => {
    expect(abrir().mock.calls).toEqual([[null]]);
    expect(document.querySelector("[data-nom-poner]")).toBeTruthy();
    document.body.replaceChildren();
    conNombre();
    const avisa = abrir();
    expect(avisa).toHaveBeenLastCalledWith(`${location.origin}/devfest`);
    expect(document.querySelector(".nom-placa")?.textContent).toContain("/devfest");
    localStorage.clear();
    document.dispatchEvent(new CustomEvent("tinkazo:nombre"));
    expect(avisa).toHaveBeenLastCalledWith(null);
  });

  it("si el enlace de la noche cambia con la lista abierta, no se pone dos veces, y el nombre va con el enlace nuevo", async () => {
    conNombre();
    const avisa = abrir();
    const caja = document.querySelector(".caja") as Element;
    h.hoja = { ...h.hoja, id: "Nueva123" };
    ponerEnLaLista(caja, () => true, avisa);
    expect(document.querySelectorAll(".nom, .nom-cuantos")).toHaveLength(2);
    // El servicio no contesta: la dirección que lleva al de antes deja de mostrarse y de mandarse.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let anda = false;
      const pedidos = vi.fn(async (_: string, i: RequestInit = {}) => (anda && i.method === "PUT" ? new Response(null, { status: 204 }) : Promise.reject(new Error("sin red"))));
      vi.stubGlobal("fetch", pedidos);
      const siguio = seguirElEnlace();
      expect(document.querySelector(".nom-placa")).toBeNull();
      expect(avisa).toHaveBeenLastCalledWith(null);
      const puts = (): number => pedidos.mock.calls.filter(([, i]) => i?.method === "PUT").length;
      await vi.waitFor(() => expect(puts()).toBe(1));
      // Vuelve el wifi: sale solo, sin que nadie toque nada.
      anda = true;
      await vi.advanceTimersByTimeAsync(OTRA_VEZ_MS[0] + 10);
      await siguio;
      expect(puts()).toBe(2);
      expect(avisa).toHaveBeenLastCalledWith(`${location.origin}/devfest`);
      expect(document.querySelector(".nom-placa")?.textContent).toContain("/devfest");
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
    h.hoja = { ...h.hoja, id: "Abcd1234" };
  });

  it("con la lista sellada, solo la dirección que ya había", () => {
    Object.assign(app, { frozen: {}, drawn: null });
    conNombre();
    expect(abrir()).toHaveBeenLastCalledWith(`${location.origin}/devfest`);
    expect(document.querySelectorAll(".caja button, .nom-cuantos")).toHaveLength(0);
    // Si el enlace de la noche cambia con la lista abierta, tampoco se pone dos veces.
    ponerEnLaLista(document.querySelector(".caja") as Element, () => true, vi.fn());
    expect(document.querySelectorAll(".nom-placa")).toHaveLength(1);
    expect(document.querySelector(".nom-placa")?.textContent).toContain("/devfest");
  });
});
