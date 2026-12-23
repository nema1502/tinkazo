// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** Los retratos llegan cuando la prueba dice. */
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), esperan: new Map<string, (() => void)[]>(), pedidos: [] as string[], van: true, puede: (): boolean => true, corre: (): boolean => false, seDejan: (): void => undefined }));
vi.mock("../../personajes/retrato", () => ({
  retratoListo: (k: string | null) => (k === null ? null : (banco.hechos.get(k) ?? null)),
  hayRetratos: () => banco.van,
  pedirRetratos: (ks: (string | null)[]) => Promise.all(ks.map((k) => (k ? (banco.pedidos.push(k), new Promise((listo) => banco.esperan.set(k, [...(banco.esperan.get(k) ?? []), () => listo(banco.hechos.get(k))]))) : null))),
  cuandoSePuede: (f: () => boolean, _: unknown, corre: () => boolean) => void Object.assign(banco, { puede: f, corre }),
  alDejarlos: (f: () => void) => void (banco.seDejan = f),
}));
const { aSuFigura, mudar, ponerEntero, ponerFigura, ponerPersona, prepararRetratos } = await import("./retratos");
const { contarPremiosPorVer } = await import("../show/en-pleno-sorteo");

const ana = clave("Ana Quispe"), beto = clave("Beto Rojas");
const llega = async (k: string | null): Promise<void> => {
  if (!k) return;
  banco.hechos.set(k, Object.assign(document.createElement("canvas"), { width: 128, height: 128 }));
  for (const f of banco.esperan.get(k) ?? []) f();
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
HTMLCanvasElement.prototype.getContext = (() => null) as never;
let caja: HTMLElement;

beforeEach(() => {
  banco.hechos.clear();
  banco.esperan.clear();
  banco.pedidos = [];
  banco.van = true;
  document.documentElement.dataset.mov = "apagado";
  document.body.replaceChildren((caja = document.createElement("span")));
});
afterEach(() => {
  document.documentElement.removeAttribute("data-mov");
  for (const a of ["data-show", "data-mundo-sella"]) document.body.removeAttribute(a);
});

describe("cada quien en su lugar", () => {
  it("nadie espera: primero su figura en color, y el retrato la cambia cuando llega", async () => {
    ponerPersona(caja, ana, { lado: 46 });
    expect(caja.querySelector("svg.fig")).not.toBeNull();
    await llega(ana);
    expect(caja.children).toHaveLength(1);
    expect(caja.querySelector("canvas.fig")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("si ya está hecho sale de entrada, sin pasar por la figura", async () => {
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
    banco.van = false;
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
    expect(caja.querySelector("svg.fig")).not.toBeNull();
    await llega(beto);
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    // La próxima vez sale de entrada, y nadie lo vuelve a pedir.
    poner();
    expect([...caja.children].map((x) => x.localName)).toEqual(["canvas", "i"]);
    expect(banco.pedidos).toHaveLength(1);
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

  it("si el aparato va lento y se dejan, quien ya tenía el suyo vuelve a su figura", async () => {
    prepararRetratos();
    await llega(ana);
    ponerPersona(caja, ana, { lado: 46 });
    expect(caja.querySelector("canvas")).not.toBeNull();
    banco.seDejan();
    expect(caja.querySelector("canvas")).toBeNull();
    expect(caja.querySelector("svg.fig")).not.toBeNull();
    // Un lugar que nadie ocupó no se toca.
    const vacio = document.createElement("span");
    aSuFigura(vacio);
    expect(vacio.childElementCount).toBe(0);
  });
});
