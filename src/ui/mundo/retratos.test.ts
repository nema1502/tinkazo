// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** Los retratos llegan cuando la prueba dice. */
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), esperan: new Map<string, (() => void)[]>(), pedidos: [] as string[], van: true, placa: true, dejados: false, minimo: false, puede: (): boolean => true, corre: (): boolean => false, seDejan: (): void => undefined }));
vi.mock("../../personajes/retrato", () => ({
  retratoDeLaLista: (k: string | null) => (k === null ? null : (banco.hechos.get(k) ?? null)),
  hayRetratos: () => banco.van,
  seDejaron: () => banco.dejados,
  pedirRetratos: (ks: (string | null)[]) => Promise.all(ks.map((k) => (k ? (banco.pedidos.push(k), new Promise((listo) => banco.esperan.set(k, [...(banco.esperan.get(k) ?? []), () => listo(banco.hechos.get(k))]))) : null))),
  cuandoSePuede: (f: () => boolean, _: unknown, corre: () => boolean) => void Object.assign(banco, { puede: f, corre }),
  alDejarlos: (f: () => void) => void (banco.seDejan = f),
}));
vi.mock("../../games/tres/gente/aparato", () => ({ enLoMinimo: () => banco.minimo, vanLosRetratos: () => banco.placa }));
const { aSuFigura, mudar, ponerEntero, ponerFigura, ponerPersona, prepararRetratos } = await import("./retratos");
const { contarPremiosPorVer } = await import("../show/en-pleno-sorteo");

const ana = clave("Ana Quispe"), beto = clave("Beto Rojas");
const llega = async (k: string | null): Promise<void> => {
  if (!k) return;
  banco.hechos.set(k, Object.assign(document.createElement("canvas"), { width: 128, height: 128 }));
  await contesta(k);
};
/** Contesta lo que se pidió de alguien: con su retrato si está hecho, y si no con nada. */
const contesta = async (k: string | null): Promise<void> => {
  for (const f of banco.esperan.get(String(k)) ?? []) f();
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
/** La sombra lisa: un solo trazo, y ningún color de nadie. */
const esSombra = (e: Element): boolean => e.querySelectorAll("svg.fig path").length === 1;
HTMLCanvasElement.prototype.getContext = (() => null) as never;
let caja: HTMLElement;

beforeEach(() => {
  banco.hechos.clear();
  banco.esperan.clear();
  banco.pedidos = [];
  banco.van = banco.placa = true;
  banco.dejados = false;
  banco.minimo = false;
  document.documentElement.dataset.mov = "apagado";
  document.body.replaceChildren((caja = document.createElement("span")));
});
afterEach(() => {
  document.documentElement.removeAttribute("data-mov");
  for (const a of ["data-show", "data-mundo-sella"]) document.body.removeAttribute(a);
});

describe("cada quien en su lugar", () => {
  it("nadie sale primero dibujado de otra manera: se ve su sombra, y su muñeco entra cuando llega", async () => {
    for (const pide of [false, true]) {
      ponerPersona(caja, ana, { lado: 46 }, pide);
      expect(esSombra(caja)).toBe(true);
    }
    expect(banco.pedidos).toEqual([ana]);
    await llega(ana);
    expect(caja.children).toHaveLength(1);
    expect(caja.querySelector("canvas.fig")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("si el aparato no puede con su muñeco, va su figura en color", async () => {
    ponerPersona(caja, ana, { lado: 46 });
    Object.assign(banco, { van: false, dejados: true });
    await contesta(ana);
    expect(caja.children).toHaveLength(1);
    expect(caja.querySelectorAll("svg.fig path").length).toBeGreaterThan(4);
  });

  it("si su muñeco falla por un momento sigue su sombra y se lo pide de nuevo, y recién cuando no hay caso va su figura", async () => {
    vi.useFakeTimers();
    try {
      ponerPersona(caja, ana, { lado: 46 });
      // La placa falló y por un rato no van para nadie.
      banco.van = false;
      await contesta(ana);
      expect(esSombra(caja)).toBe(true);
      const otra = document.createElement("span");
      ponerPersona(otra, beto, { lado: 46 });
      expect(esSombra(otra)).toBe(true);
      banco.esperan.clear();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(banco.pedidos).toEqual([ana, beto, ana]);
      banco.van = true;
      await llega(ana);
      expect(caja.querySelectorAll("canvas")).toHaveLength(1);
      // Al que pasó a ser de otra persona no se le pide más nada.
      await contesta(beto);
      for (let i = 0; i < 30; i++) {
        banco.esperan.get(beto as string)?.forEach((f) => f());
        await vi.advanceTimersByTimeAsync(5_000);
      }
      expect(banco.pedidos).toEqual([ana, beto, ana]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si ya está hecho sale de entrada, sin pasar por la sombra", async () => {
    await llega(ana);
    ponerPersona(caja, ana, { lado: 46 });
    expect(caja.querySelector("canvas.fig")).not.toBeNull();
    expect(banco.pedidos).toEqual([]);
  });

  it("si de alguien hay solo el chico, que es para los juegos, se ve ese y el nítido lo cambia", async () => {
    banco.hechos.set(ana as string, Object.assign(document.createElement("canvas"), { width: 64, height: 64 }));
    ponerPersona(caja, ana, { lado: 100 });
    expect(caja.querySelector("canvas")?.width).toBe(64);
    expect(banco.pedidos).toEqual([ana]);
    await llega(ana);
    expect(caja.querySelectorAll("canvas")).toHaveLength(1);
    expect(caja.querySelector("canvas")?.width).toBe(100);
  });

  it("si el lugar pasó a ser de otra persona, el retrato que llega tarde no la pisa", async () => {
    ponerPersona(caja, ana, { lado: 46 });
    ponerPersona(caja, beto, { lado: 46 });
    await llega(ana);
    expect(caja.querySelector("canvas")).toBeNull();
    await llega(beto);
    expect(caja.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("donde no entran los de todos va la figura, aunque el retrato esté hecho o en camino", async () => {
    ponerPersona(caja, ana, { lado: 46 });
    ponerFigura(caja, ana);
    await llega(ana);
    expect(caja.querySelector("canvas")).toBeNull();
    ponerFigura(caja, ana);
    expect(caja.querySelector("svg.fig")).not.toBeNull();
    expect(caja.children).toHaveLength(1);
  });

  it("donde no hay 3D queda la figura, y a quien no tiene nombre no se le inventa un retrato", () => {
    ponerPersona(caja, null, { lado: 46 });
    banco.van = banco.placa = false;
    ponerPersona(document.createElement("span"), ana, { lado: 46 });
    expect(banco.pedidos).toEqual([]);
    expect(caja.querySelector("svg.fig")).not.toBeNull();
    // Todavía no es nadie: una sombra lisa, de un solo trazo, y no una figura de cuadritos.
    expect(caja.querySelectorAll("path")).toHaveLength(1);
    expect(caja.querySelector("[shape-rendering]")).toBeNull();
  });

  it("de cuerpo entero, el muñeco cambia la figura y no toca el premio que sostiene", async () => {
    const poner = (): void => {
      caja.innerHTML = '<svg class="fig"></svg><i class="premio"></i>';
      ponerEntero(caja, beto, { pose: "gana", lado: 168, oro: true });
    };
    poner();
    // Mientras viene, de la figura se ve la sombra.
    expect(caja.querySelector<SVGElement>("svg.fig")?.style.filter).toContain("brightness(0)");
    await llega(beto);
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    // La próxima vez sale de entrada, y nadie lo vuelve a pedir.
    poner();
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    expect(banco.pedidos).toHaveLength(1);
  });

  it("de cuerpo entero, si falló un momento se lo vuelve a pedir, y su figura vuelve recién donde ya no se pueden hacer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const carla = clave("Carla Paz"), sombra = (): string | undefined => caja.querySelector<SVGElement>("svg.fig")?.style.filter;
    caja.innerHTML = '<svg class="fig"></svg><i class="premio"></i>';
    ponerEntero(caja, ana, { pose: "saluda", lado: 200 });
    await contesta(ana);
    expect(sombra()).toContain("brightness(0)");
    vi.advanceTimersByTime(5000);
    expect(banco.pedidos).toEqual([ana, ana]);
    await llega(ana);
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    caja.innerHTML = '<svg class="fig"></svg>';
    ponerEntero(caja, carla, { pose: "saluda", lado: 200 });
    banco.van = false;
    banco.dejados = true;
    await contesta(carla);
    expect(sombra()).toBe("");
    vi.advanceTimersByTime(60_000);
    expect(banco.pedidos).toEqual([ana, ana, carla]);
    vi.useRealTimers();
  });

  it("quien acaba de ganar se hace con la fiesta ya andada, o apenas se cierra el anuncio, y nunca en el golpe", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const anuncio = Object.assign(document.createElement("div"), { className: "sg" }), carla = clave("Carla Paz"), dani = clave("Dani Soto"), eva = clave("Eva Luna");
    const gana = (k: typeof ana): void => ponerEntero(caja, k, { pose: "gana", lado: 168, oro: true, recien: true });
    document.body.append(anuncio);
    gana(carla);
    vi.advanceTimersByTime(4500);
    expect(banco.pedidos).toEqual([]);
    vi.advanceTimersByTime(900);
    expect(banco.pedidos).toEqual([carla]);
    // Sin ninguna figura dibujada en el lugar: entra adelante de su premio.
    caja.innerHTML = '<i class="premio"></i>';
    await llega(carla);
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    // En lo más justo se espera a que se cierre.
    banco.minimo = true;
    gana(dani);
    vi.advanceTimersByTime(30_000);
    expect(banco.pedidos).toEqual([carla]);
    anuncio.remove();
    vi.advanceTimersByTime(300);
    expect(banco.pedidos).toEqual([carla, dani]);
    // Si justo empezó otro juego contesta que no: queda para su turno.
    caja.replaceChildren();
    gana(eva);
    await contesta(eva);
    expect(banco.pedidos).toEqual([carla, dani, eva, eva]);
    expect(caja.childElementCount).toBe(0);
    await llega(eva);
    expect(caja.querySelectorAll("canvas")).toHaveLength(1);
    vi.useRealTimers();
  });

  it("los cuadros son del juego: desde el toque de Sortear y con el show abierto no se dibuja ninguno", () => {
    prepararRetratos();
    expect(banco.puede()).toBe(true);
    for (const marca of ["data-mundo-sella", "data-show"]) {
      document.body.setAttribute(marca, "");
      expect(banco.puede(), marca).toBe(false);
      document.body.removeAttribute(marca);
    }
    const estadio = Object.assign(document.createElement("div"), { id: "stadium" });
    estadio.style.display = "block";
    document.body.append(estadio);
    expect(banco.puede()).toBe(false);
  });

  it("con quien ganó en la pantalla, y con premios por mostrar, tampoco se prepara nada", () => {
    prepararRetratos();
    for (const clase of ["sg", "pantalla"]) {
      const anuncio = Object.assign(document.createElement("div"), { className: clase });
      document.body.append(anuncio);
      expect(banco.puede(), clase).toBe(false);
      anuncio.remove();
    }
    contarPremiosPorVer(() => true);
    expect(banco.puede()).toBe(false);
    contarPremiosPorVer(() => false);
    expect(banco.puede()).toBe(true);
  });

  it("en el celular de quien mira, entre un premio y otro sí: quien se busca ve su muñeco y no una sombra. Con un juego a la vista, no", async () => {
    vi.resetModules();
    const suyo = await import("../show/en-pleno-sorteo");
    (await import("./retratos")).prepararRetratos();
    suyo.contarPremiosPorVer(() => true);
    expect(banco.puede()).toBe(false);
    suyo.anotarEntrePremios();
    expect(banco.puede()).toBe(true);
    document.body.setAttribute("data-show", "");
    expect(banco.puede()).toBe(false);
  });

  it("lo que alguien espera se dibuja con quien ganó a la vista, y nunca antes", () => {
    prepararRetratos();
    expect(banco.corre()).toBe(false);
    document.body.setAttribute("data-show", "");
    expect(banco.corre()).toBe(true);
    const anuncio = Object.assign(document.createElement("div"), { className: "sg" });
    document.body.append(anuncio);
    expect(banco.corre()).toBe(false);
    document.body.setAttribute("data-mundo-sella", "");
    expect(banco.corre()).toBe(true);
  });

  it("si el lugar se corrió mientras se dibujaba, el retrato sale a la medida de ahora", async () => {
    ponerPersona(caja, ana, { lado: 46 });
    mudar(caja, { lado: 92 });
    await llega(ana);
    expect(caja.querySelector("canvas")?.width).toBe(92);
  });

  it("si el aparato va lento y se dejan, quien ya tenía el suyo vuelve a su figura. Lejos de la vista queda la sombra", async () => {
    prepararRetratos();
    await llega(ana);
    ponerPersona(caja, ana, { lado: 46 });
    expect(caja.querySelector("canvas")).not.toBeNull();
    aSuFigura(caja);
    expect(esSombra(caja)).toBe(true);
    ponerPersona(caja, ana, { lado: 46 });
    banco.van = false;
    banco.dejados = true;
    banco.seDejan();
    expect(caja.querySelector("canvas")).toBeNull();
    expect(caja.querySelectorAll("svg.fig path").length).toBeGreaterThan(4);
    // Un lugar que nadie ocupó no se toca.
    const vacio = document.createElement("span");
    aSuFigura(vacio);
    expect(vacio.childElementCount).toBe(0);
  });
});
