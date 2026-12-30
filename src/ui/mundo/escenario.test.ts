// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SELECTOR } from "../recomendar";
import { FINA, GRANDE, mundo } from "../../sitio/piezas";
import type { Game } from "../../state";
import { CATALOGO } from "../../games/pixi/kit/catalogo";
import { ALTA, ANCHO, BAJA, CORTA, LUGAR } from "../vitrina/cuadro";
import { cascada } from "../ventanas/cascada-prueba";
import { montarEscenario, type Escenario } from "./escenario";

/** El 3D no hace falta: acá se mira desde dónde se abre el lugar. */
const pidio = vi.hoisted(() => ({ op: null as null | { figuras: (w: number, h: number) => { x0: number; y0: number; x1: number; y1: number } } }));
vi.mock("../vitrina/en-vivo", async (real) => ({ ...(await real<typeof import("../vitrina/en-vivo")>()), montarEnVivo: (_: unknown, op: never) => ((pidio.op = op), { mostrar: () => undefined, mirar: () => undefined, soltar: () => undefined })}));
const aparato = vi.hoisted(() => ({ ahorroDeDatos: false, conexion: null as string | null }));
vi.mock("../../games/engine", () => ({ entorno3D: () => aparato }));

/** Si esa consulta le va a una pantalla de `W` por `H`, como la contesta el navegador. `x`: lo que no sale de sus medidas. */
const leVa = (que: string, W: number, H: number, { dppx = 2, dedo = true }: { dppx?: number; dedo?: boolean } = {}): boolean => que.split(", ").some((una) => una.split(" and ").every((p) => {
  const [, cual = "", vale = ""] = /^\(([a-z-]+): ([^)]+)\)$/.exec(p) ?? [], [a = 0, b = 1] = vale.split("/").map(Number.parseFloat);
  return ({ orientation: vale === "portrait" ? H >= W : W > H, "prefers-color-scheme": vale === "dark", pointer: dedo === (vale === "coarse"), "min-resolution": dppx >= a, "max-width": W <= a, "min-width": W >= a, "max-height": H <= a, "min-aspect-ratio": W / H >= a / b, "max-aspect-ratio": W / H <= a / b } as Record<string, boolean>)[cual] ?? false;
}));

const caja = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => null });
let escenario: Escenario | null = null;
afterEach(() => {
  escenario?.soltar();
  escenario = null;
  document.body.replaceChildren();
});

describe("las imágenes de los otros juegos", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.assign(aparato, { ahorroDeDatos: false, conexion: null });
  });
  /** El lugar con la carrera a la vista. Lo que se pide de más queda en `pedidas`. */
  function abrir(): { pedidas: string[]; vista: HTMLImageElement; otra: HTMLImageElement } {
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class { set src(s: string) { pedidas.push(s); } });
    const fondo = document.createElement("div");
    document.body.append(fondo);
    escenario = montarEscenario(fondo, { seVe: () => true });
    escenario.mostrar("race", "ya");
    const [otra, vista] = ["osc", "cla"].map((t) => fondo.querySelector(`img.mu-${t}`) as HTMLImageElement) as [HTMLImageElement, HTMLImageElement];
    return { pedidas, vista, otra };
  }
  const dir = (g: string): string => `/mundos/${g}-ancho-light.webp`;
  const alLado = [SELECTOR[(SELECTOR.indexOf("race") + 1) % SELECTOR.length], SELECTOR.at(SELECTOR.indexOf("race") - 1)].map((g) => dir(g as string));

  it("la que se ve va primero y sin esperar a que se mida la página, y la del otro tema no se baja", () => {
    const { vista, otra } = abrir();
    expect([vista.fetchPriority, vista.getAttribute("loading") ?? vista.loading ?? ""]).toEqual(["high", ""]);
    expect(otra.fetchPriority).not.toBe("high");
    expect(otra.loading).toBe("lazy");
  });

  it.each([
    ["con 4G, las dos de al lado, y todas al acercarse a los botones", { conexion: "4g" }, alLado.length, SELECTOR.length],
    ["en un teléfono que no dice cómo es su conexión, solo las dos de al lado", { conexion: null }, alLado.length, alLado.length],
    ["con ahorro de datos, ninguna", { ahorroDeDatos: true, conexion: "4g" }, 0, 0],
    ["con una conexión lenta, ninguna", { conexion: "3g" }, 0, 0],
  ])("%s", (_, x, cerca, todas) => {
    Object.assign(aparato, x);
    const { pedidas, vista } = abrir();
    Object.defineProperty(vista, "complete", { value: false, configurable: true });
    escenario?.mostrar("race", "entra");
    const nueva = [...document.querySelectorAll<HTMLImageElement>("img.mu-cla")].at(-1) as HTMLImageElement;
    pedidas.length = 0;
    nueva.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(5000);
    expect([...pedidas].sort()).toEqual(alLado.slice(0, cerca).sort());
    escenario?.acercarse();
    escenario?.acercarse();
    expect(new Set(pedidas).size).toBe(todas);
    expect(pedidas).toHaveLength(todas);
  });

  it("mientras la que se ve no está puesta, no se pide ninguna otra", () => {
    Object.assign(aparato, { conexion: "4g" });
    const falta = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    const { pedidas, vista } = abrir();
    vi.advanceTimersByTime(60_000);
    expect(pedidas).toEqual([]);
    vista.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(5000);
    expect([...pedidas].sort()).toEqual([...alLado].sort());
    falta.mockRestore();
  });
});

describe("la imagen de cada juego", () => {
  const DE_ANTES: readonly Game[] = ["stellar", "wheel", "ledger", "rockets", "pasanaku", "teleferico", "tombola", "trompo", "totora", "pinata", "oruro", "luz", "sapo", "chovena", "trueque"];
  it.each([...new Set<Game>([...DE_ANTES, ...CATALOGO.map((j) => j.id)])])("%s: la que se pide existe en los dos temas, o no se pide ninguna", (juego) => {
    const fondo = document.createElement("div");
    document.body.append(fondo);
    escenario = montarEscenario(fondo, { seVe: () => true });
    escenario.mostrar(juego, "ya");
    const pide = [...fondo.querySelectorAll(`[data-juego="${juego}"] img`)].map((i) => i.getAttribute("src") ?? "");
    for (const src of pide) expect(existsSync(join(process.cwd(), src.startsWith("/mundos/") ? "src/sitio" : "public", src)), src).toBe(true);
    const nunca = !existsSync(join(process.cwd(), "public/juegos", `${juego}.webp`));
    expect(pide).toHaveLength(nunca ? 0 : 2);
  });
});

describe("la foto del fondo es la que le sirve a esta pantalla", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.assign(aparato, { ahorroDeDatos: false, conexion: null });
  });
  /** Ancho, alto y cuántos puntos por punto: una compu sin foto grande, un celular común parado y acostado, una tableta parada, un monitor y un televisor parado. */
  const FORMAS = { compu: [760, 600, 1], parado: [390, 844, 1], acostado: [740, 360, 1], fino: [700, 1000, 2], grande: [1920, 1080, 1], tele: [1080, 1920, 1] } as const;
  /** Las dos imágenes del fondo, la de noche y la de día, en una pantalla con esa forma. */
  function fotos(juego: Game, forma: keyof typeof FORMAS, x: Partial<typeof aparato> = { conexion: "4g" }): HTMLImageElement[] {
    Object.assign(aparato, x);
    const [W, H, dppx] = FORMAS[forma];
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: leVa(q, W, H, { dppx }) }));
    escenario?.soltar();
    const fondo = document.createElement("div");
    document.body.append(fondo);
    escenario = montarEscenario(fondo, { seVe: () => true });
    escenario.mostrar(juego, "ya");
    return [...fondo.querySelectorAll<HTMLImageElement>(`[data-juego="${juego}"] img`)];
  }
  const pide = (...a: Parameters<typeof fotos>): string[] => fotos(...a).map((i) => i.getAttribute("src") ?? "");

  it("la carrera y el Toborochi, ancha en la compu y alta en un celular parado. De las dos formas baja una sola", () => {
    for (const juego of ["race", "toborochi"] as const) {
      expect(pide(juego, "compu")).toEqual([`/mundos/${juego}-ancho.webp`, `/mundos/${juego}-ancho-light.webp`]);
      expect(pide(juego, "acostado")).toEqual([`/mundos/${juego}-ancho.webp`, `/mundos/${juego}-ancho-light.webp`]);
      expect(pide(juego, "parado")).toEqual([`/mundos/${juego}-alto.webp`, `/mundos/${juego}-alto-light.webp`]);
    }
  });

  it("en un monitor grande o una compu de pantalla fina, la carrera y el Toborochi en grande, y ninguna otra", () => {
    for (const juego of ["race", "toborochi"] as const) {
      const suyas = pide(juego, "grande");
      expect(suyas).toEqual([`/mundos/${juego}-grande.webp`, `/mundos/${juego}-grande-light.webp`]);
      for (const src of suyas) expect(existsSync(join(process.cwd(), "src/sitio", src)), src).toBe(true);
    }
    expect(pide("sapo", "grande")).toEqual(["/mundos/sapo-ancho.webp", "/mundos/sapo-ancho-light.webp"]);
  });

  it("los demás del selector, en la compu también la ancha: la casi cuadrada se estiraba al doble. Queda para un celular parado", () => {
    for (const juego of SELECTOR.filter((j) => j !== "race" && j !== "toborochi")) {
      expect(pide(juego, "parado")).toEqual([`/mundos/${juego}.webp`, `/mundos/${juego}-light.webp`]);
      for (const forma of ["compu", "acostado", "grande"] as const) {
        const ancha = pide(juego, forma);
        expect(ancha, forma).toEqual([`/mundos/${juego}-ancho.webp`, `/mundos/${juego}-ancho-light.webp`]);
        for (const src of ancha) expect(existsSync(join(process.cwd(), "src/sitio", src)), src).toBe(true);
      }
    }
  });

  it.each([["una tableta de pantalla fina", "fino"], ["un televisor o un monitor parado, aunque su pantalla no sea fina", "tele"]] as const)("en %s, la parada al doble en todos los juegos, y ninguna se estira", (_, forma) => {
    for (const juego of SELECTOR) {
      const suyas = pide(juego, forma);
      expect(suyas).toEqual([`/mundos/${juego}-nitida.webp`, `/mundos/${juego}-nitida-light.webp`]);
      for (const src of suyas) expect(existsSync(join(process.cwd(), "src/sitio", src)), src).toBe(true);
    }
  });

  it("la portada y la herramienta hacen la misma cuenta: la foto que bajó una le sirve a la otra", () => {
    const piezas = readFileSync("src/ui/mundo/piezas.ts", "utf8"), query = (de: string): string | undefined => new RegExp(`${de} = \\(\\): boolean => pide\\("([^"]+)"`).exec(piezas)?.[1];
    expect(FINA.split(", ").at(-1)).toBe(`(orientation: portrait) and ${query("pantallaFina")}`);
    expect(query("monitorGrande")).toBe(GRANDE);
  });

  it("con ahorro de datos o una conexión lenta, la chica de siempre", () => {
    for (const x of [{ ahorroDeDatos: true, conexion: "4g" }, { conexion: "3g" }, { conexion: "slow-2g" }]) for (const juego of SELECTOR)
      expect(pide(juego, "parado", { ahorroDeDatos: false, ...x })).toEqual([`/juegos/portada/${juego}.webp`, `/juegos/portada/${juego}-light.webp`]);
  });

  it.each(["", "?v=12345678"])("reutiliza una sola dirección de la tarjeta con dos tamaños %s", (marca) => {
    const portada = document.createElement("picture");
    const fuente = (tema: string) =>
      `<source srcset="/mundos/sapo${tema}.webp${marca} 800w, /mundos/sapo-chica${tema}.webp${marca} 400w">`;
    portada.innerHTML = `${fuente("-light")}${fuente("")}<img src="/mundos/sapo.webp${marca}" alt="">`;
    document.body.prepend(portada);
    expect(pide("sapo", "parado")).toEqual([`/mundos/sapo.webp${marca}`, `/mundos/sapo-light.webp${marca}`]);
    portada.remove();
  });

  it("si la portada ya la pidió, la misma dirección con su marca: no baja otra vez", () => {
    const portada = document.createElement("picture");
    portada.innerHTML = '<source srcset="/mundos/race-alto-light.webp?v=0a1b2c3d" media="(max-width: 760px)" /><source srcset="/mundos/race-alto.webp?v=4e5f6a7b" /><img src="/mundos/race-ancho.webp?v=8c9d0e1f" alt="" />';
    document.body.append(portada);
    expect(pide("race", "parado")).toEqual(["/mundos/race-alto.webp?v=4e5f6a7b", "/mundos/race-alto-light.webp?v=0a1b2c3d"]);
    expect(pide("race", "compu")).toEqual(["/mundos/race-ancho.webp?v=8c9d0e1f", "/mundos/race-ancho-light.webp"]);
  });

  it("si la nítida no llega, la chica, y una sola vez", () => {
    const [noche, dia] = fotos("sapo", "compu") as [HTMLImageElement, HTMLImageElement];
    for (let i = 0; i < 2; i++) for (const img of [noche, dia]) img.dispatchEvent(new Event("error"));
    expect([noche, dia].map((i) => i.getAttribute("src"))).toEqual(["/juegos/portada/sapo.webp", "/juegos/portada/sapo-light.webp"]);
  });
});

describe("el cuadro del juego en un celular parado", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Object.assign(aparato, { ahorroDeDatos: false, conexion: null });
  });
  const visible = { hoja: null as unknown as HTMLElement, abajo: null as unknown as HTMLElement };
  /** La herramienta en una pantalla parada de `W` por `H`, con los botones del juego hasta `botones`. */
  function abrir(W: number, H: number, botones: number, juego: Game = "sapo"): { capas: HTMLElement; caja: () => { x: number; y: number; w: number; h: number }; figuras: () => { x0: number; y0: number; x1: number; y1: number }; foto: string } {
    aparato.conexion = "4g";
    vi.stubGlobal("innerWidth", W);
    vi.stubGlobal("innerHeight", H);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: leVa(q, innerWidth, innerHeight) }));
    const hoja = document.createElement("div"), fondo = document.createElement("div"), abajo = document.createElement("div");
    hoja.className = "mu-hoja";
    abajo.className = "mu-abajo";
    hoja.append(fondo, abajo);
    escenario?.soltar();
    document.body.append(hoja);
    Object.assign(visible, { hoja, abajo });
    abajo.getBoundingClientRect = () => caja(0, botones - 44, W, 44);
    escenario = montarEscenario(fondo, { seVe: () => true });
    const capas = fondo.querySelector(".mu-capas") as HTMLElement;
    escenario.mostrar(juego, "ya");
    const px = (v: string): number => Number.parseFloat(v || "NaN");
    const suCaja = () => ({ x: px(capas.style.left), y: px(capas.style.top), w: px(capas.style.width), h: px(capas.style.height) });
    return {
      capas, caja: suCaja,
      figuras: () => pidio.op!.figuras(suCaja().w || W, suCaja().h || (W < 700 ? H * LUGAR : H)),
      foto: fondo.querySelector("img")?.getAttribute("src") ?? "",
    };
  }
  /** Ancho y alto, hasta dónde llegan los botones del juego y desde dónde van los premios, medidos en un navegador, y su foto. */
  const CELULARES = [
    [390, 844, 286, 543, ALTA], [430, 932, 286, 631, ALTA], [360, 800, 286, 499, ALTA], [412, 915, 286, 614, ALTA],
    [412, 785, 286, 484, BAJA], [360, 740, 286, 439, BAJA], [390, 664, 273, 431, BAJA], [393, 660, 273, 427, BAJA], [375, 667, 273, 434, BAJA], [375, 635, 273, 402, BAJA], [360, 640, 273, 407, BAJA],
    [360, 616, 273, 383, CORTA], [412, 640, 273, 407, CORTA], [320, 568, 273, 335, CORTA], [360, 560, 273, 327, CORTA], [375, 548, 273, 315, CORTA],
  ] as const;

  it.each(CELULARES)("%i por %i, con los botones hasta %i y los premios desde %i: la foto y el 3D llenan la misma caja, con las figuras enteras y a la vista", (W, H, botones, premios, forma) => {
    const { capas, caja: c, figuras, foto } = abrir(W, H, botones), { x, y, w, h } = c(), z = figuras();
    expect(foto).toBe(`/mundos/sapo-largada${forma.foto}.webp`);
    // La caja tiene la forma de la foto, así ella entra entera y sin estirarse, y cubre el lugar hasta donde se terminó de fundir.
    expect(w / h).toBeCloseTo(ANCHO / forma.h, 2);
    expect(w).toBeGreaterThanOrEqual(W - 1);
    expect(y).toBeLessThanOrEqual(0);
    // Se funde siempre a la misma altura de la pantalla, por más que la caja empiece más arriba.
    expect(Number.parseFloat(capas.style.getPropertyValue("--sube"))).toBeCloseTo(-y, 5);
    expect(y + h).toBeGreaterThanOrEqual(H * 0.71 - 1);
    expect(x + w / 2).toBeCloseTo(W / 2, -0.5);
    // Y las figuras van donde están en la foto, con el mismo tamaño.
    const { x0, y0, y1 } = forma, de = w / ANCHO;
    for (const [es, va] of [[z.x0, x0], [w - z.x1, x0], [z.y0, y0], [z.y1, y1]] as const) expect(es / de).toBeCloseTo(va, 5);
    expect(y + z.y0, "debajo de los botones").toBeGreaterThan(botones);
    expect(x + z.x0, "nadie cortado a la izquierda").toBeGreaterThanOrEqual(-9);
    // Los premios tapan los pies y nunca las caras, y abajo el lugar todavía no se fundió.
    expect(y + z.y1 - premios, "los premios").toBeLessThan(30);
    expect((premios - y - z.y0) / (z.y1 - z.y0), "lo que se ve de ellas").toBeGreaterThan(0.55);
    expect(y + z.y1, "el fundido").toBeLessThan(H * 0.67);
  });

  it.each([[390, 844, 326], [390, 664, 312], [390, 664, 326], [360, 640, 326], [430, 932, 360]] as const)("%i por %i, con un aviso que baja los botones hasta %i: las figuras quedan debajo, y ni se funden ni se salen por los costados", (W, H, botones) => {
    const { caja: c, figuras } = abrir(W, H, botones), { x, y } = c(), z = figuras();
    expect(y + z.y0).toBeGreaterThan(botones);
    expect(y + z.y1).toBeLessThan(H * 0.67);
    expect(z.y1 - z.y0).toBeGreaterThan(80);
    expect(x + z.x0).toBeGreaterThanOrEqual(-1);
    expect(x + z.x1).toBeLessThanOrEqual(W + 1);
  });

  it("donde se funde el lugar está dicho también para un navegador que no entiende dvh", () => {
    const css = readFileSync("src/ui/mundo/mundo.css", "utf8");
    expect(css).toMatch(/\n\.mu-capas \{[^}]* mask: linear-gradient\(#000 calc\(60vh \+ var\(--sube, 0px\)\), transparent calc\(71vh \+ var\(--sube, 0px\)\)\); \}/);
    expect(css).toMatch(/@supports \(height: 1dvh\) \{ \.mu-capas \{ mask: linear-gradient\(#000 calc\(60dvh \+ var\(--sube, 0px\)\), transparent calc\(71dvh \+ var\(--sube, 0px\)\)\); \} \}/);
  });

  it("en una tableta parada va la foto de siempre, el juego ocupa el lugar entero y tampoco queda debajo de los botones", () => {
    for (const [W, H] of [[600, 960], [768, 1024], [820, 1180]] as const) {
      const { capas, figuras, foto } = abrir(W, H, 300);
      expect(foto).toBe("/mundos/sapo-nitida.webp");
      expect(capas.style.width).toBe("");
      expect(figuras().y0).toBeGreaterThan(300);
      expect(figuras().y1 - figuras().y0).toBeGreaterThan(200);
    }
  });

  it("con los botones escondidos (Amigo invisible) o la hoja corrida, el juego sigue en su lugar", () => {
    const { caja: c } = abrir(390, 844, 326), antes = c();
    expect(antes.w).toBeGreaterThan(390);
    visible.abajo.getBoundingClientRect = () => caja(0, 0, 0, 0);
    escenario?.refrescar();
    expect(c()).toEqual(antes);
    // La hoja se corre por dentro y el fondo no: los botones suben en la pantalla.
    visible.hoja.scrollTop = 120;
    visible.abajo.getBoundingClientRect = () => caja(0, 326 - 44 - 120, 390, 44);
    escenario?.refrescar();
    expect(c()).toEqual(antes);
    // Y si se mueven de verdad, los sigue.
    visible.hoja.scrollTop = 0;
    visible.abajo.getBoundingClientRect = () => caja(0, 246, 390, 44);
    escenario?.refrescar();
    expect(c().w).toBe(390);
  });

  it("al 200 % de zoom la caja no crece hasta dejar el juego afuera", () => {
    expect(abrir(195, 422, 330).caja().w).toBeLessThan(195 * 1.4);
  });

  it("si cambia el alto de la pantalla, la foto pasa a ser la de su forma: entra cuando ya bajó, y la del otro tema la pide el navegador", () => {
    const bajan: HTMLImageElement[] = [];
    vi.stubGlobal("Image", class { constructor() { const i = document.createElement("img"); bajan.push(i); return i; } });
    const { capas } = abrir(360, 800, 286), fotos = (): string[] => [...capas.querySelectorAll("img")].map((i) => i.getAttribute("src") ?? "");
    const noche = "/mundos/sapo-largada.webp", dia = "/mundos/sapo-largada-light.webp";
    expect(fotos()).toEqual([noche, dia]);
    const alto = (H: number): void => {
      vi.stubGlobal("innerHeight", H);
      dispatchEvent(new Event("resize"));
    };
    // La barra del navegador, que se esconde y vuelve, no cambia la forma: no se pide nada.
    alto(810);
    expect([bajan.length, fotos()]).toEqual([0, [noche, dia]]);
    alto(740);
    alto(738);
    expect(bajan.map((i) => i.getAttribute("src"))).toEqual(["/mundos/sapo-largada-baja-light.webp"]);
    expect(fotos()).toEqual(["/mundos/sapo-largada-baja.webp", dia]);
    bajan[0]?.dispatchEvent(new Event("load"));
    expect(fotos()).toEqual(["/mundos/sapo-largada-baja.webp", "/mundos/sapo-largada-baja-light.webp"]);
    // Si vuelve antes de que llegue la otra, esa ya no entra.
    alto(560);
    alto(740);
    bajan[1]?.dispatchEvent(new Event("load"));
    expect(fotos()[1]).toBe("/mundos/sapo-largada-baja-light.webp");
  });

  it("mientras se escribe, el teclado achica la pantalla y el lugar queda como estaba: ni otra foto, ni las figuras en otro lado", () => {
    const bajan: HTMLImageElement[] = [];
    vi.stubGlobal("Image", class { constructor() { const i = document.createElement("img"); bajan.push(i); return i; } });
    const { capas, caja: c, figuras } = abrir(390, 844, 286), antes = [c(), figuras()], campo = document.createElement("textarea");
    visible.hoja.append(campo);
    campo.focus();
    const medir = (W: number, H: number): void => {
      vi.stubGlobal("innerWidth", W);
      vi.stubGlobal("innerHeight", H);
      dispatchEvent(new Event("resize"));
    };
    // Con el teclado, en uno grande y en uno chico, donde queda más ancha que alta.
    for (const H of [450, 340]) {
      medir(390, H);
      escenario?.refrescar();
      expect([bajan.length, c(), figuras(), visible.hoja.hasAttribute("data-corta")]).toEqual([0, ...antes, false]);
    }
    // Al girarlo sí se acomoda, aunque el campo siga elegido, y al volver también.
    medir(844, 390);
    expect(capas.style.width).toBe("");
    medir(390, 844);
    expect(c()).toEqual(antes[0]);
    // Sin nada que escribir, un alto nuevo cambia la forma.
    campo.blur();
    medir(390, 560);
    expect(visible.hoja.hasAttribute("data-corta")).toBe(true);
  });

  it("en un celular bajo los premios van a la derecha, para no tapar a quienes juegan. Cuando ya salieron, al medio como siempre", () => {
    const donde = (W: number, H: number, clase = ""): string | null => {
      abrir(W, H, 273);
      const lugar = document.createElement("div");
      lugar.className = "mu-escena";
      lugar.innerHTML = `<ul class="mu-repisa ${clase}"></ul>`;
      visible.hoja.append(lugar);
      return cascada(["src/ui/mundo/mundo.css"], { ancho: W, alto: H })(lugar.firstElementChild as Element, "justify-content");
    };
    for (const [W, H] of [[375, 548], [360, 560], [320, 568]] as const) expect(donde(W, H), `${W} por ${H}`).toBe("safe flex-end");
    expect(donde(375, 548, "mu-salieron")).toBe("safe center");
    expect(donde(390, 664)).toBe("safe center");
    expect(donde(390, 844)).toBe("safe center");
  });

  it.each(["2027-03-10T15:00:00Z", "2026-12-25T15:00:00Z"])("en un celular parado la portada baja la misma foto que después pide la herramienta, en cualquier tamaño, también en Navidad (%s)", (dia) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(dia));
    const portada = document.createElement("div");
    portada.innerHTML = mundo("race", { primero: true, enLaHerramienta: true });
    /** La primera que le va a esa pantalla, como elige el navegador. */
    const fuentes = [...portada.querySelectorAll("source")].map((s) => [s.media, s.getAttribute("srcset")] as const);
    const baja = (W: number, H: number): string => fuentes.find(([media]) => leVa(media, W, H))?.[1] ?? "";
    for (const W of [195, 206, 320, 360, 375, 390, 412, 430, 599, 600]) for (let H = Math.max(W, 390); H <= 960; H += 19)
      expect(abrir(W, H, 280, "race").foto, `${W} por ${H}`).toBe(baja(W, H));
  });

  it("en Navidad la foto de la ruleta tiene los mismos adornos que el 3D. La de la carrera es la de la portada, que ya bajó, y las demás son una sola", () => {
    vi.useFakeTimers();
    for (const [dia, sufijo] of [["2026-12-25T15:00:00Z", "-navidad"], ["2027-03-10T15:00:00Z", ""]] as const) {
      vi.setSystemTime(new Date(dia));
      for (const [H, forma] of [[844, ""], [664, "-baja"], [560, "-corta"]] as const) {
        const { foto } = abrir(390, H, 276, "wheel");
        expect(foto).toBe(`/mundos/wheel-largada${forma}${sufijo}.webp`);
        for (const de of [foto, foto.replace(".webp", "-light.webp")]) expect(existsSync(join(process.cwd(), "src/sitio", de)), de).toBe(true);
        for (const juego of ["race", "sapo"] as const) expect(abrir(390, H, 276, juego).foto).toBe(`/mundos/${juego}-largada${forma}.webp`);
      }
    }
  });
});

describe("el portal que abre un juego", () => {
  it.each([
    ["adentro", caja(100, 60, 44, 44), "122px", "82px"],
    ["en una carta que quedó más abajo del lugar", caja(20, 1000, 300, 200), "170px", "253px"],
    ["a un costado y arriba", caja(-400, -300, 100, 100), "0px", "0px"],
    ["pasado el borde derecho", caja(900, 60, 100, 100), "683px", "110px"],
  ])("se abre siempre desde un punto del lugar, así el círculo lo cubre entero: %s", (_, tocado, x, y) => {
    const fondo = document.createElement("div"), desde = document.createElement("button");
    document.body.append(fondo, desde);
    escenario = montarEscenario(fondo, { seVe: () => true });
    const capas = fondo.querySelector<HTMLElement>(".mu-capas") as HTMLElement;
    capas.getBoundingClientRect = () => caja(0, 0, 683, 253);
    desde.getBoundingClientRect = () => tocado;
    escenario.mostrar("toborochi", "entra", desde);
    const { style } = capas.lastElementChild as HTMLElement;
    expect([style.getPropertyValue("--px"), style.getPropertyValue("--py")]).toEqual([x, y]);
  });

  it("al terminar de abrirse no queda ningún recorte puesto", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/mundo/mundo.css"), "utf8");
    expect(/\.mu-entra \{ animation: mu-portal ([^;]+);/.exec(css)?.[1]).toMatch(/ backwards$/);
    // El 142 % de un círculo es la diagonal entera de su caja: desde cualquier punto de adentro la cubre.
    expect(css).toContain("clip-path: circle(142% at var(--px, 50%) var(--py, 45%))");
  });

  it("en un celular angosto la tecla achica su letra y puede bajar de renglón: comparte la fila con cuánta gente hay", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/mundo/mundo.css"), "utf8");
    const tecla = /\n\.mu-tecla, body\[data-mundo-vivo\] main #sec-participants #tecla #btn-freeze \{([^}]+)\}/.exec(css)?.[1];
    // Entrar para sellar, a 24 px y con su dibujo, recién entra desde unos 410 px de ancho.
    expect(tecla).toContain("font-size: clamp(18px, 5.6vw, 24px)");
    expect(tecla).toContain("white-space: normal");
  });
});
