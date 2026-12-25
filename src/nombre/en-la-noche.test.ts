// @vitest-environment jsdom
// El nombre en las pantallas que se proyectan: se ofrece antes de sellar, y durante el sorteo solo se ve el que ya había.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conQuienOrganiza } from "../evento-ahora/cual";
import { app } from "../state";

const h = vi.hoisted(() => ({ hoja: { id: "Abcd1234", clave: "B".repeat(22), permiso: "C".repeat(22) } }));
vi.mock("../juntos/sala", () => ({ hojaDelEnlace: () => h.hoja, pizarraDeAhora: () => null }));

import { OTRA_VEZ_MS, anotado, ponerNombre, seguir } from "./mio";
import { encodeProof } from "../protocol/proof";
import { AFIRMAR_CADA_MS, direccionDeLaNoche, ponerEnInvitar, ponerEnLaLista, seguirElEnlace } from "./en-la-noche";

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
  it("la que ya no abre se dice, y elegir otra no tira el permiso de la primera", async () => {
    localStorage.setItem("tinkazo.nombres", JSON.stringify({ noche: { dir: "banco-tal", permiso: "P".repeat(22), enlace: h.hoja.id, t: Date.now() }, "evento:Feria": { dir: "precios", permiso: "Q".repeat(22), enlace: "Abcd5678", t: Date.now() } }));
    const lugar = invitar();
    ({ quitar } = ponerEnInvitar(lugar));
    expect(lugar.querySelector(".nom-estado")?.textContent).toBe(`${location.host}/banco-tal ya no abre. Podés elegir otra.`);
    const red = { fetch: (async () => new Response(JSON.stringify({ permiso: "N".repeat(22) }), { status: 201 })) as typeof fetch };
    expect(await ponerNombre("noche", "feria-de-barrio", { ...h.hoja }, red)).toBe("listo");
    expect(lugar.querySelector(".nom-estado")).toBeNull();
    // Si la palabra se había sumado de más, su dueño todavía las tiene.
    expect(localStorage.getItem("tinkazo.nombres")).toContain("Q".repeat(22));
    expect(localStorage.getItem("tinkazo.nombres.de-antes")).toContain("P".repeat(22));
  });

  it.each([
    ["una que pasó a ser una página del sitio", "precios", {}, false],
    ["una que pasó a ser de una marca", "banco-tal", {}, false],
    ["la de una marca que Tinkazo le dio", "banco-tal", { marca: true }, true],
  ])("%s: se muestra solo si todavía abre", (_, dir, mas, sigue) => {
    localStorage.setItem("tinkazo.nombres", JSON.stringify({ noche: { dir, permiso: "P".repeat(22), enlace: h.hoja.id, t: Date.now(), ...mas } }));
    expect([direccionDeLaNoche() !== null, anotado("noche") !== null]).toEqual([sigue, sigue]);
  });

  it("antes de sellar se ofrece, con el nombre del último evento ya escrito", async () => {
    localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "1", nombre: "DevFest La Paz", organizer: "G", sorteos: [] }]));
    const p = ponerEnInvitar(invitar());
    quitar = p.quitar;
    await Promise.resolve();
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    expect(document.querySelector<HTMLInputElement>(".nom input")?.value).toBe("DevFest La Paz");
    expect(p.controles().length).toBeGreaterThan(1);
    expect(document.querySelector(".lugar .nom-cuantos")).toBeTruthy();
  });

  it("el que se empezó en la herramienta otro día y quedó vacío no se propone, y el que se está usando sí", async () => {
    const evento = (id: string, nombre: string) => ({ id, nombre, organizer: "", sorteos: [] }), propuesto = (): string | undefined => {
      quitar = ponerEnInvitar(invitar()).quitar;
      document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
      return document.querySelector<HTMLInputElement>(".nom input")?.value;
    };
    localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([evento("1", "Sorteo del jueves")]));
    localStorage.setItem("tinkazo.evento-de-ahora.testnet", JSON.stringify({ ahora: { id: "1", nombre: "Sorteo del jueves", cuenta: "", t: Date.now() - 7 * 86_400_000 } }));
    expect(propuesto()).toBe("");
    quitar();
    document.body.replaceChildren();
    localStorage.setItem("tinkazo.evento-de-ahora.testnet", JSON.stringify({ ahora: { id: "1", nombre: "Sorteo del jueves", cuenta: "", t: Date.now() } }));
    conQuienOrganiza(() => "");
    expect(propuesto()).toBe("Sorteo del jueves");
  });

  it.each([
    ["el de hoy, con un sorteo de hace dos horas, sí", 2, "DevFest La Paz"],
    ["el de la semana pasada no: esta es otra noche", 7 * 24, ""],
  ])("de los eventos guardados, %s", async (_, horas, sugiere) => {
    // El Blob de jsdom no se puede comprimir: sin comprimir también vale.
    vi.stubGlobal("CompressionStream", undefined);
    const enlace = `https://tinkazo.example.org/verificar.html#${await encodeProof({ v: 1, names: ["Ana", "Beto"], round: 7, sealedAt: Math.floor(Date.now() / 1000) - horas * 3_600 })}`;
    localStorage.setItem("tinkazo.eventos.testnet", JSON.stringify([{ id: "1", nombre: "DevFest La Paz", organizer: "G", sorteos: [{ enlace, premio: "Un termo", ganadores: ["Ana"] }] }]));
    quitar = ponerEnInvitar(invitar()).quitar;
    await new Promise((r) => setTimeout(r, 30));
    document.querySelector<HTMLButtonElement>("[data-nom-poner]")?.click();
    expect(document.querySelector<HTMLInputElement>(".nom input")?.value).toBe(sugiere);
    vi.unstubAllGlobals();
  });

  it("con la pantalla abierta el nombre se le confirma al servicio, al abrirla y cada tanto, y al cerrarla no", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const pedidos = vi.fn(async (_: string, i: RequestInit = {}) => (i.method === "PUT" ? new Response(null, { status: 204 }) : Promise.reject(new Error("sin red"))));
      vi.stubGlobal("fetch", pedidos);
      const puts = (): number => pedidos.mock.calls.filter(([, i]) => i?.method === "PUT").length;
      conNombre();
      quitar = ponerEnInvitar(invitar()).quitar;
      const placa = document.querySelector(".nom-placa");
      await vi.waitFor(() => expect(puts()).toBe(1));
      await vi.advanceTimersByTimeAsync(AFIRMAR_CADA_MS);
      await vi.waitFor(() => expect(puts()).toBe(2));
      // En la pantalla no se mueve nada.
      expect(document.querySelector(".nom-placa")).toBe(placa);
      quitar();
      await vi.advanceTimersByTimeAsync(3 * AFIRMAR_CADA_MS);
      expect(puts()).toBe(2);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("dos pedidos por el mismo nombre van de a uno: el del enlace de antes no llega después ni pisa lo que quedó anotado", async () => {
    conNombre();
    const llegan: string[] = [];
    let contesta: () => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(async (_: string, i: RequestInit = {}) => {
      const { e } = JSON.parse(String(i.body)) as { e: string };
      llegan.push(e);
      if (e === "Abcd1234") {
        await new Promise<void>((r) => (contesta = r));
        throw new TypeError("Failed to fetch");
      }
      return new Response(null, { status: 204 });
    }));
    try {
      const antes = seguir("noche", h.hoja);
      const nuevo = seguir("noche", { ...h.hoja, id: "Nueva123" });
      await vi.waitFor(() => expect(llegan).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 30));
      expect(llegan).toEqual(["Abcd1234"]);
      contesta();
      expect([await antes, await nuevo]).toEqual(["red", "listo"]);
      expect(llegan).toEqual(["Abcd1234", "Nueva123"]);
      expect(anotado("noche")).toMatchObject({ enlace: "Nueva123" });
      expect(anotado("noche")?.falta).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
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
      // Al enlace nuevo: la lista, al abrirse, también confirmó el de antes.
      const puts = (): number => pedidos.mock.calls.filter(([, i]) => i?.method === "PUT" && String(i.body).includes("Nueva123")).length;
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
