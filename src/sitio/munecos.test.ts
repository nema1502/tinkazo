// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../personajes/clave";
import type { OpcionesDeRetrato } from "../personajes/retrato";
import { SOMBRA } from "../personajes/sombra";
import { figuraSvg } from "../personajes/svg";

/** La gente de la página de comprobar con su muñeco: nadie sale primero dibujado de otra manera, y lo que se comprueba no espera a nadie. */
interface Pedido { readonly claves: readonly (Clave | null)[]; readonly op: OpcionesDeRetrato; readonly llega: (si: boolean) => void }
const banco = vi.hoisted(() => ({ webgl: true, pruebas: 0, pedidos: [] as unknown[], hechos: new Map<string, HTMLCanvasElement>(), alDejar: (): void => undefined }));
const pedidos = banco.pedidos as Pedido[];
vi.mock("../games/webgl", () => ({ hasWebGL: () => (banco.pruebas++, banco.webgl) }));
vi.mock("../personajes/retrato", async (de) => ({
  ...(await de<typeof import("../personajes/retrato")>()),
  cuandoSePuede: () => undefined,
  alDejarlos: (f: () => void) => void (banco.alDejar = f),
  retratoDeLaLista: (k: Clave | null) => (k !== null && banco.hechos.get(k)) || null,
  pedirRetratos: (claves: readonly (Clave | null)[], op: OpcionesDeRetrato = {}) =>
    new Promise((listo) => banco.pedidos.push({ claves, op, llega: (si: boolean) => listo(claves.map((k) => {
      if (!si || k === null) return null;
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      if (op.vista !== "entero") banco.hechos.set(k, c);
      return c;
    })) })),
}));

const comoEnLaPagina = (html: string): string => Object.assign(document.createElement("div"), { innerHTML: html }).innerHTML;
const sombra = comoEnLaPagina(SOMBRA);
const de = (n: string): Clave => clave(n) as Clave;
/** Una figura de persona dibujada, que no es la sombra: tiene más de un trazo. */
const planas = (): number => [...document.querySelectorAll("svg.fig")].filter((s) => s.querySelectorAll("path").length > 1).length;
const pasar = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const NOMBRES = ["Ana Vargas", "Beto Rojas", "Carla Paz"];
let m: typeof import("./munecos"), f: typeof import("./figuras");

/** Los ojos de la página, para acercar y alejar cada renglón. */
let mirones: { ve: (fila: Element, si: boolean) => void }[] = [];
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  Object.assign(banco, { webgl: true, pruebas: 0 });
  pedidos.length = 0;
  banco.hechos.clear();
  mirones = [];
  document.body.innerHTML = "";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as never);
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as never;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(hacer: (v: unknown[]) => void) {
      mirones.push({ ve: (target, isIntersecting) => hacer([{ target, isIntersecting }]) });
    }
    observe(): void {}
    disconnect(): void {}
  });
  m = await import("./munecos");
  f = await import("./figuras");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la lista", () => {
  const armar = (nombres: readonly string[]): Element[] => {
    document.body.innerHTML = `<div id="v-names">${nombres.map(() => '<i><span class="s-carita"></span></i>').join("")}</div>`;
    const lista = document.getElementById("v-names") as HTMLElement, filas = [...lista.children];
    m.vestirLaLista(lista, async (fila) => de(nombres[filas.indexOf(fila)] as string));
    return filas;
  };
  const cara = (fila: Element | undefined): string => fila?.querySelector(".s-carita")?.innerHTML ?? "";
  const conMuneco = (filas: readonly Element[]): number => filas.filter((x) => x.querySelector(".s-carita > canvas")).length;

  it("hasta que se ve el resultado va la sombra, y no se pide nada ni se le pregunta a la placa", async () => {
    const filas = armar(NOMBRES);
    for (const x of filas) mirones[0]?.ve(x, true);
    await pasar(20_000);
    expect(filas.map(cara)).toEqual(NOMBRES.map(() => sombra));
    expect([pedidos.length, banco.pruebas]).toEqual([0, 0]);
    m.yaSeVio();
    await pasar(1_000);
    expect(pedidos.map((p) => p.claves)).toEqual([NOMBRES.map(de)]);
    pedidos[0]?.llega(true);
    await pasar();
    expect([conMuneco(filas), planas()]).toEqual([3, 0]);
    // De cada quien queda su muñeco y nada más.
    expect(filas.map((x) => x.querySelector(".s-carita")?.childElementCount)).toEqual([1, 1, 1]);
  });

  it("con miles de nombres se piden solo los que se ven, de a ocho, y quien quedó atrás ya no se espera", async () => {
    m.yaSeVio();
    const muchos = Array.from({ length: 2_000 }, (_, i) => `Persona ${i}`), filas = armar(muchos);
    await pasar(1_000);
    expect(pedidos).toHaveLength(0);
    for (const x of filas.slice(0, 40)) mirones[0]?.ve(x, true);
    await pasar();
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.claves).toHaveLength(8);
    // Se recorre la lista rápido: los de arriba quedan lejos antes de llegar.
    for (const x of filas.slice(0, 40)) mirones[0]?.ve(x, false);
    for (const x of filas.slice(1_000, 1_010)) mirones[0]?.ve(x, true);
    await pasar();
    pedidos[0]?.llega(true);
    await pasar();
    expect(conMuneco(filas)).toBe(0);
    expect(pedidos.slice(1).flatMap((p) => p.claves)).toEqual(muchos.slice(1_000, 1_008).map(de));
    pedidos[1]?.llega(true);
    await pasar();
    pedidos[2]?.llega(true);
    await pasar();
    expect([conMuneco(filas), pedidos.length]).toEqual([10, 3]);
    // Al alejarse su lienzo se suelta y queda la sombra. Al volver está de una, sin pedirlo otra vez.
    mirones[0]?.ve(filas[1_000] as Element, false);
    expect(cara(filas[1_000])).toBe(sombra);
    mirones[0]?.ve(filas[1_000] as Element, true);
    await pasar();
    expect([conMuneco(filas), pedidos.length, planas()]).toEqual([10, 3, 0]);
  });

  it("si no llegan se insiste cada vez más espaciado con la sombra puesta, y si al final no llegó ninguno va la figura de cada quien", async () => {
    m.yaSeVio();
    const filas = armar(NOMBRES);
    for (const x of filas) mirones[0]?.ve(x, true);
    await pasar(400);
    for (let i = 0; i < 30; i++) {
      if (i === 23) expect(filas.map(cara)).toEqual(NOMBRES.map(() => sombra));
      pedidos.at(-1)?.llega(false);
      await pasar(5_000);
    }
    expect(pedidos).toHaveLength(24);
    // Hay placa y nunca dibujó: con la sombra para siempre no se sabía quién es quién.
    expect(filas.map(cara)).toEqual(NOMBRES.map((n) => comoEnLaPagina(figuraSvg(de(n), "chico"))));
  });

  it("si ya se dibujó a alguien y la placa falla un rato largo, nadie pierde su muñeco, los demás van con su figura, y se piden otra vez al seguir la lista", async () => {
    m.yaSeVio();
    const filas = armar(NOMBRES);
    mirones[0]?.ve(filas[0] as Element, true);
    await pasar(400);
    pedidos[0]?.llega(true);
    await pasar();
    mirones[0]?.ve(filas[1] as Element, true);
    await pasar();
    for (let i = 0; i < 30; i++) {
      pedidos.at(-1)?.llega(false);
      await pasar(5_000);
    }
    // En una lista corta no hay próximo renglón: quien falta no se queda en sombras.
    expect([pedidos.length, conMuneco(filas), planas(), cara(filas[1])]).toEqual([25, 1, 1, comoEnLaPagina(figuraSvg(de(NOMBRES[1]!), "chico"))]);
    mirones[0]?.ve(filas[2] as Element, true);
    await pasar();
    expect(pedidos[25]?.claves).toEqual([de(NOMBRES[1]!), de(NOMBRES[2]!)]);
    pedidos[25]?.llega(true);
    await pasar();
    expect([conMuneco(filas), planas()]).toEqual([3, 0]);
  });

  it("si la placa dice que no se le pregunta de nuevo, y recién ahí va la figura de cada quien", async () => {
    banco.webgl = false;
    m.yaSeVio();
    const filas = armar(NOMBRES);
    for (const x of filas) mirones[0]?.ve(x, true);
    await pasar(900);
    expect(planas()).toBe(0);
    await pasar(3_000);
    expect(filas.map(cara)).toEqual(NOMBRES.map((n) => comoEnLaPagina(figuraSvg(de(n), "chico"))));
    expect([banco.pruebas, pedidos.length]).toEqual([3, 0]);
  });

  it("si el aparato no llega, todos van con su figura: también quien ya tenía su muñeco, y los que se vean después", async () => {
    m.yaSeVio();
    const filas = armar(NOMBRES);
    mirones[0]?.ve(filas[0] as Element, true);
    await pasar(400);
    pedidos[0]?.llega(true);
    await pasar();
    expect(conMuneco(filas)).toBe(1);
    banco.hechos.clear();
    banco.alDejar();
    mirones[0]?.ve(filas[1] as Element, true);
    await pasar();
    expect([conMuneco(filas), planas()]).toEqual([0, 2]);
  });
});

it("en el buscador, sin nadie va la sombra, y si se escribe otro nombre el que venía ya no se cuelga ahí", async () => {
  document.body.innerHTML = "<span></span>";
  const caja = document.querySelector("span") as HTMLElement;
  m.yaSeVio();
  m.ponerCara(caja, null, 66);
  expect(caja.innerHTML).toBe(sombra);
  m.ponerCara(caja, de("Ana Vargas"), 66);
  await pasar(400);
  m.ponerCara(caja, de("Beto Rojas"), 66);
  pedidos[0]?.llega(true);
  await pasar();
  expect(caja.innerHTML).toBe(sombra);
  expect(pedidos[1]?.claves).toEqual([de("Beto Rojas")]);
  pedidos[1]?.llega(true);
  await pasar();
  expect(caja.querySelectorAll("canvas")).toHaveLength(1);
});

describe("quienes ganaron", () => {
  let lugar: HTMLElement, sigue: boolean;
  const poner = (oro: boolean, quien = de as (n: string) => Clave | null): Promise<void> => f.ponerGanadores(lugar, NOMBRES, ["termo", "bici", "polera"] as never, oro, quien, () => sigue);
  beforeEach(() => {
    document.body.innerHTML = '<div id="s-ganadores"></div>';
    lugar = document.getElementById("s-ganadores") as HTMLElement;
    sigue = true;
  });
  const munecos = (): number => lugar.querySelectorAll(".s-alza > canvas.fig").length;

  it("primero su premio solo, y después los tres juntos, en dorado recién cuando la página los festeja", async () => {
    void poner(false);
    await pasar(5_000);
    expect([lugar.querySelectorAll(".s-lleva").length, lugar.querySelectorAll(".fig").length, pedidos.length]).toEqual([3, 0, 0]);
    m.yaSeVio();
    await pasar(400);
    expect(pedidos.map((p) => [p.claves, p.op.oro, p.op.pose, p.op.vista])).toEqual([[NOMBRES.map(de), false, "gana", "entero"]]);
    expect(munecos()).toBe(0);
    pedidos[0]?.llega(true);
    await pasar();
    expect([munecos(), lugar.querySelectorAll(".s-oro").length]).toEqual([3, 0]);
    // Ahora se festejan: siguen a la vista hasta que llega su dorado.
    void poner(true);
    await pasar();
    expect([munecos(), lugar.querySelectorAll(".s-oro").length, pedidos[1]?.op.oro]).toEqual([3, 3, true]);
    const antes = lugar.querySelector("canvas");
    pedidos[1]?.llega(true);
    await pasar();
    expect([munecos(), lugar.querySelector("canvas") === antes, planas()]).toEqual([3, false, 0]);
    // Volver a escribirlos, por ejemplo al cambiar de idioma, no los pide otra vez.
    lugar.replaceChildren();
    void poner(true);
    await pasar();
    expect([munecos(), pedidos.length]).toEqual([3, 2]);
  });

  it("si no llegan se insiste y mientras tanto queda el premio. Si cambió lo que se mira, no se pide más", async () => {
    m.yaSeVio();
    void poner(true);
    await pasar(400);
    pedidos[0]?.llega(false);
    await pasar(1_000);
    expect(pedidos).toHaveLength(2);
    expect(lugar.querySelectorAll(".fig")).toHaveLength(0);
    pedidos[1]?.llega(false);
    sigue = false;
    await pasar(60_000);
    expect([pedidos.length, planas()]).toEqual([2, 0]);
  });

  it("si hay placa y al final no llegó ninguno, van con su figura", async () => {
    m.yaSeVio();
    void poner(true);
    await pasar(400);
    for (let i = 0; i < 30; i++) {
      if (i === 23) expect(planas()).toBe(0);
      pedidos.at(-1)?.llega(false);
      await pasar(5_000);
    }
    expect(pedidos).toHaveLength(24);
    expect(lugar.innerHTML).toBe(comoEnLaPagina(f.ganadores(NOMBRES, ["termo", "bici", "polera"] as never, true, de)));
  });

  it("si ya se los veía y lo que no llega es su dorado, se quedan con el muñeco que tienen", async () => {
    m.yaSeVio();
    void poner(false);
    await pasar(400);
    pedidos[0]?.llega(true);
    await pasar();
    const antes = [...lugar.querySelectorAll("canvas")];
    void poner(true);
    await pasar();
    for (let i = 0; i < 30; i++) {
      pedidos.at(-1)?.llega(false);
      await pasar(5_000);
    }
    expect([pedidos.length, munecos(), planas()]).toEqual([25, 3, 0]);
    expect([...lugar.querySelectorAll("canvas")]).toEqual(antes);
  });

  it("a quien no tiene nombre no se le inventa una cara: queda su premio", async () => {
    m.yaSeVio();
    void poner(true, (n) => (n === "Beto Rojas" ? null : de(n)));
    await pasar(400);
    pedidos[0]?.llega(true);
    await pasar();
    expect([...lugar.children].map((c) => c.querySelectorAll("canvas").length)).toEqual([1, 0, 1]);
  });

  it("donde no hay WebGL van con su figura, como siempre", async () => {
    banco.webgl = false;
    m.yaSeVio();
    void poner(true);
    await pasar(4_000);
    expect(lugar.innerHTML).toBe(comoEnLaPagina(f.ganadores(NOMBRES, ["termo", "bici", "polera"] as never, true, de)));
  });
});

it("la página no trae el 3D ni ninguna figura escrita: baja aparte, con el resultado a la vista", () => {
  const cara = readFileSync(resolve("src/sitio/comprobar.ts"), "utf8"), pagina = readFileSync(resolve("src/sitio/paginas/comprobar.ts"), "utf8");
  const lector = readFileSync(resolve("src/sitio/lector.ts"), "utf8");
  const entradas = (fuente: string) => [...fuente.matchAll(/^import .*"([^"]+)";/gm)].map((x) => x[1]);
  expect(entradas(cara)).toEqual(["../idioma", "./movimiento", "./lector", "./cuantos-se-ven", "./pegar-otro", "./textos", "../se-va"]);
  expect(entradas(lector)).toEqual(["../idioma"]);
  expect(cara).toContain('import("./figuras")');
  expect(pagina).not.toMatch(/figuraSvg|personajes\/svg/);
});
