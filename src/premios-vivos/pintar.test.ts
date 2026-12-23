// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIBUJOS, type Dibujo } from "./dibujos";
import { CUADRO, imagenDe, LADO, OJOS } from "./imagen";
import { dibujoSvg, premioSvg } from "./svg";
import { fundirPremios } from "./vivos";

const PREMIOS = Object.keys(DIBUJOS) as Dibujo[];

describe("lo que se sabe de cada imagen", () => {
  it.each([...PREMIOS, "reverso"] as const)("%s tiene su color, sus ojos adentro del cuadro y una silueta que no se sale", (cual) => {
    const { src, color, silueta, x, y, ancho, alto } = imagenDe(cual);
    expect(src).toBe(`/premios/${cual}.webp`);
    expect(color).toMatch(/^#[\da-f]{6}$/);
    expect(ancho).toBeGreaterThan(40);
    expect(alto).toBeGreaterThan(20);
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(Math.max(x + ancho, y + alto)).toBeLessThanOrEqual(LADO);
    expect(silueta).toMatch(/^(?:M\d+ \d+l[-\d ]+z)+$/);
    for (const ronda of silueta.split("z").filter(Boolean)) {
      const [desde = "", pasos = ""] = ronda.slice(1).split("l"), [cx = 0, cy = 0] = desde.split(" ").map(Number), p = [cx, cy];
      (pasos.match(/-?\d+/g) ?? []).map(Number).forEach((d, i) => {
        p[i % 2] = (p[i % 2] ?? 0) + d;
        expect(p[i % 2]).toBeGreaterThanOrEqual(0);
        expect(p[i % 2]).toBeLessThanOrEqual(CUADRO);
      });
    }
  });
});

describe("el premio en la página", () => {
  it.each(PREMIOS)("%s es un SVG bien escrito, con su silueta debajo y los ojos cerrados escondidos", (cual) => {
    const doc = new DOMParser().parseFromString(dibujoSvg(cual), "image/svg+xml"), svg = doc.documentElement, { src, alto } = imagenDe(cual);
    expect(doc.querySelector("parsererror")).toBeNull();
    // Es cuadrado desde antes de que llegue la imagen: nada salta.
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${LADO} ${LADO}`);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.firstElementChild?.getAttribute("class")).toBe("pv-silueta");
    const imagenes = [...svg.querySelectorAll("image")];
    // Es la misma imagen las dos veces: se baja una sola.
    expect(imagenes.map((i) => [i.getAttribute("href"), i.getAttribute("height")])).toEqual(Array(2).fill([src, String(OJOS + alto)]));
    const parpados = svg.querySelector(".pv-parpados");
    expect(parpados?.getAttribute("opacity")).toBe("0");
    expect(parpados?.contains(imagenes[1] as Node)).toBe(true);
    expect(svg.querySelectorAll("text, script, use, foreignObject")).toHaveLength(0);
  });

  it("solo el USDC es una moneda de dos caras, con tres estrellas alrededor", () => {
    const caja = new DOMParser().parseFromString(premioSvg("usdc"), "text/html").body;
    expect(caja.children).toHaveLength(1);
    const moneda = caja.firstElementChild;
    expect(moneda?.className).toBe("pv pv-moneda");
    expect(moneda?.getAttribute("aria-hidden")).toBe("true");
    expect([...(moneda?.children ?? [])].map((h) => h.getAttribute("class"))).toEqual(["pv-frente", "pv-reverso", "pv-estrella", "pv-estrella", "pv-estrella"]);
    for (const cual of PREMIOS) if (cual !== "usdc") expect(premioSvg(cual)).toBe(dibujoSvg(cual));
  });

  it("entra con un fundido la primera vez que llega su imagen, y nada más que él", () => {
    const lugar = document.createElement("div");
    lugar.innerHTML = `${premioSvg("taza")}${premioSvg("taza")}<img src="otra.png" alt="">`;
    const animados: Element[] = [];
    for (const el of lugar.querySelectorAll("image, img")) el.animate = (() => void animados.push(el)) as never;
    fundirPremios(lugar);
    for (const el of lugar.querySelectorAll("image, img")) el.dispatchEvent(new Event("load"));
    expect(animados).toEqual([lugar.querySelector("image")]);
  });

  it("si su imagen no baja queda la silueta sola, sin el ícono de imagen rota", async () => {
    const lugar = document.createElement("div");
    lugar.innerHTML = `${premioSvg("taza")}${premioSvg("bici")}${premioSvg("torta")}<img src="otra.png" alt="">`;
    const [taza, bici, torta] = [...lugar.querySelectorAll(".pv")];
    // La taza ya había fallado antes de que la página mirara, y la torta ya estaba.
    const decodifica = (el: Element | undefined, fin: () => Promise<void>): void => el?.querySelectorAll("image").forEach((i) => Object.assign(i, { decode: fin }));
    decodifica(taza, () => Promise.reject(new Error("no bajó")));
    decodifica(torta, () => Promise.resolve());
    fundirPremios(lugar);
    for (const el of lugar.querySelectorAll("img, .pv:nth-of-type(2) image")) el.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(taza?.querySelectorAll("image")).toHaveLength(0));
    expect(bici?.querySelectorAll("image")).toHaveLength(0);
    expect(torta?.querySelectorAll("image")).toHaveLength(2);
    expect(lugar.querySelectorAll("img, .pv-silueta")).toHaveLength(4);
  });
});

describe("el premio en un lienzo", () => {
  /** Un pincel que anota lo que copia y lo que rellena. */
  const pincel = (): { c: never; copias: number[][]; rellenos: string[]; suave: () => boolean } => {
    const copias: number[][] = [], rellenos: string[] = [];
    const c = { fillStyle: "", imageSmoothingEnabled: false, save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill: () => void rellenos.push(c.fillStyle), drawImage: (_i: unknown, ...a: number[]) => void copias.push(a) };
    return { c: c as never, copias, rellenos, suave: () => c.imageSmoothingEnabled };
  };
  /** Las imágenes de mentira: qué se pidió, y cómo termina cada una. */
  let pedidas: string[], termina: (src: string) => Promise<void>, lienzo: typeof import("./lienzo");
  beforeEach(async () => {
    pedidas = [];
    termina = () => Promise.resolve();
    vi.stubGlobal("Image", class { src = ""; decode(): Promise<void> { pedidas.push(this.src); return termina(this.src); } });
    vi.resetModules();
    lienzo = await import("./lienzo");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("con la imagen lista la copia suave, y con los ojos cerrados suma solo ese pedacito en su lugar", async () => {
    await lienzo.cargarPremios(["taza", "taza"]);
    expect(pedidas).toEqual(["/premios/taza.webp"]);
    expect(lienzo.premioListo("taza")).toBe(true);
    const abierto = pincel(), cerrado = pincel(), { x, y, ancho, alto } = imagenDe("taza");
    expect(lienzo.pintarPremio(abierto.c, "taza", 10, 20, 128)).toBe(true);
    expect(abierto.copias).toEqual([[0, 0, LADO, LADO, 10, 20, 128, 128]]);
    expect(abierto.suave()).toBe(true);
    lienzo.pintarPremio(cerrado.c, "taza", 10, 20, 128, "cerrados");
    expect(cerrado.copias[1]).toEqual([0, OJOS, ancho, alto, 10 + x / 2, 20 + y / 2, ancho / 2, alto / 2]);
  });

  it("si la imagen no baja no queda un hueco: va la silueta de su color, y la próxima vez se vuelve a pedir", async () => {
    termina = () => Promise.reject(new Error("sin red"));
    await lienzo.cargarPremios(["bici"]);
    const p = pincel();
    expect(lienzo.pintarPremio(p.c, "bici", 0, 0, 100)).toBe(false);
    expect(p.copias).toEqual([]);
    expect(p.rellenos).toEqual([imagenDe("bici").color]);
    termina = () => Promise.resolve();
    await lienzo.cargarPremios(["bici"]);
    expect(pedidas).toHaveLength(2);
    expect(lienzo.pintarPremio(pincel().c, "bici", 0, 0, 100)).toBe(true);
  });

  it("no espera más que su plazo", async () => {
    let llega = (): void => undefined;
    termina = () => new Promise((r) => { llega = r; });
    await lienzo.cargarPremios(["torta"], 1);
    expect(lienzo.premioListo("torta")).toBe(false);
    // La que venía en camino llega igual, y no se pide dos veces.
    const otra = lienzo.cargarPremios(["torta"]);
    llega();
    await otra;
    expect(pedidas).toHaveLength(1);
    expect(lienzo.premioListo("torta")).toBe(true);
  });
});
