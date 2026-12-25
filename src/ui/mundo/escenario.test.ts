// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SELECTOR } from "../recomendar";
import { FINA, GRANDE } from "../../sitio/piezas";
import type { Game } from "../../state";
import { CATALOGO } from "../../games/pixi/kit/catalogo";
import { montarEscenario, type Escenario } from "./escenario";

/** El 3D no hace falta: acá se mira desde dónde se abre el lugar. */
const pidio = vi.hoisted(() => ({ op: null as null | { figuras: (w: number, h: number) => { x0: number; y0: number; x1: number; y1: number } } }));
vi.mock("../vitrina/en-vivo", () => ({ montarEnVivo: (_: unknown, op: never) => ((pidio.op = op), { mostrar: () => undefined, mirar: () => undefined, soltar: () => undefined })}));
const aparato = vi.hoisted(() => ({ ahorroDeDatos: false, conexion: null as string | null }));
vi.mock("../../games/engine", () => ({ entorno3D: () => aparato }));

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
  const dir = (g: string): string => `/mundos/${g}${g === "race" || g === "toborochi" ? "-ancho" : ""}-light.webp`;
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
  const FORMAS = { compu: "", parado: "orientation: portrait", acostado: "min-aspect-ratio", fino: "min-resolution: 1.5dppx", grande: "min-width: 761px" } as const;
  /** Las dos imágenes del fondo, la de noche y la de día, en una pantalla con esa forma. */
  function fotos(juego: Game, forma: keyof typeof FORMAS, x: Partial<typeof aparato> = { conexion: "4g" }): HTMLImageElement[] {
    Object.assign(aparato, x);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: FORMAS[forma] !== "" && (q.includes(FORMAS[forma]) || (forma === "fino" && q.includes(FORMAS.parado))) }));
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
    expect(pide("sapo", "grande")).toEqual(["/mundos/sapo.webp", "/mundos/sapo-light.webp"]);
  });

  it("los demás del selector, la casi cuadrada, y la acostada donde el lugar es muy ancho", () => {
    for (const juego of SELECTOR.filter((j) => j !== "race" && j !== "toborochi")) {
      for (const forma of ["compu", "parado"] as const) expect(pide(juego, forma), forma).toEqual([`/mundos/${juego}.webp`, `/mundos/${juego}-light.webp`]);
      const acostada = pide(juego, "acostado");
      expect(acostada).toEqual([`/juegos/${juego}.webp`, `/juegos/${juego}-light.webp`]);
      for (const src of acostada) expect(existsSync(join(process.cwd(), "public", src)), src).toBe(true);
    }
  });

  it("en un celular de pantalla fina, la del mismo cuadro que después arma el 3D, en todos los juegos", () => {
    for (const juego of SELECTOR) {
      const suyas = pide(juego, "fino");
      expect(suyas).toEqual([`/mundos/${juego}-largada.webp`, `/mundos/${juego}-largada-light.webp`]);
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

describe("dónde van las figuras del juego", () => {
  it.each([["común", 390, 557, 254], ["con la barra del navegador", 390, 438, 254], ["con el aviso de la versión nueva arriba", 390, 518, 290]])("en un celular %s, debajo de Cambiar juego y Sorprendeme: les tapaban la cara", (_, w, h, botones) => {
    const fondo = document.createElement("div"), abajo = document.createElement("div");
    document.body.append(fondo, abajo);
    abajo.className = "mu-abajo";
    abajo.getBoundingClientRect = () => caja(0, botones - 44, w, 44);
    escenario = montarEscenario(fondo, { seVe: () => true });
    const z = pidio.op?.figuras(w, h);
    expect(z?.y0).toBeGreaterThan(botones);
    expect(z?.y0).toBeLessThan(botones + 12);
    // Y les queda alto: más de cien píxeles.
    expect((z?.y1 ?? 0) - (z?.y0 ?? 0)).toBeGreaterThan(100);
  });

  it("en uno muy bajito se queda con algo más de un quinto del lugar, aunque los botones lleguen más abajo", () => {
    const fondo = document.createElement("div"), abajo = document.createElement("div");
    document.body.append(fondo, abajo);
    abajo.className = "mu-abajo";
    abajo.getBoundingClientRect = () => caja(0, 210, 195, 44);
    escenario = montarEscenario(fondo, { seVe: () => true });
    expect(pidio.op?.figuras(195, 278)).toEqual({ x0: 10, y0: 278 * 0.64, x1: 185, y1: 278 * 0.85 });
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
