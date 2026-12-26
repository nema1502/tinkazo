// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { iconoSvg } from "../iconos-vivos/svg";
import { premioSvg } from "./svg";

/** Lo que se espera entre un pedido y el que sigue, sin el azar. */
const PRONTO = 3_000, DESPUES = 15_000, TARDE = 60_000;

/** Con mala señal, el premio que no bajó vuelve solo a su lugar. Mientras tanto queda su silueta, y nunca el ícono de imagen rota. */
let vivos: typeof import("./vivos"), lugar: HTMLElement;
const imagenes = (de: ParentNode = lugar): Element[] => [...de.querySelectorAll("image")];
const falla = (cuales = imagenes()): void => cuales.forEach((i) => void i.dispatchEvent(new Event("error")));
/** Lo que hay adentro del dibujo, en orden: si algo volvió en otro lado, acá se nota. */
const adentro = (): string[] => [...(lugar.querySelector(".pv")?.children ?? [])].map((x) => x.getAttribute("class") ?? x.tagName);
const ENTERO = ["pv-silueta", "image", "pv-parpados"];

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.resetModules();
  vivos = await import("./vivos");
  lugar = document.createElement("div");
  lugar.innerHTML = premioSvg("taza");
  document.body.append(lugar);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("el premio que no bajó", () => {
  it("se pide otra vez a los pocos segundos y entra en su mismo lugar, con sus ojos", () => {
    vivos.fundirPremios(lugar);
    const antes = imagenes(), direccion = antes[0]?.getAttribute("href"), copias = antes.map((i) => vi.spyOn(i, "cloneNode"));
    falla();
    expect(adentro()).toEqual(["pv-silueta", "pv-parpados"]);
    vi.advanceTimersByTime(PRONTO - 1);
    // Una copia pide su imagen apenas nace: hecha antes de tiempo, fallaba con la primera.
    for (const c of copias) expect(c).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(adentro()).toEqual(ENTERO);
    const otras = imagenes();
    expect(otras.map((i) => [antes.includes(i), i.getAttribute("href"), i.getAttribute("opacity")])).toEqual(Array(2).fill([false, direccion, "0"]));
    expect(otras[1]?.parentElement?.getAttribute("class")).toBe("pv-parpados");
    // El mismo lugar que la escuchaba la sigue escuchando: entra con su fundido, y recién ahí se ve.
    const fundido = vi.fn();
    Object.assign(otras[0] as object, { animate: fundido });
    for (const i of otras) i.dispatchEvent(new Event("load"));
    expect(fundido).toHaveBeenCalledTimes(1);
    expect(otras.map((i) => i.hasAttribute("opacity"))).toEqual([false, false]);
  });

  it("un ícono también vuelve, y la imagen de otro ni se toca", () => {
    lugar.innerHTML = `${iconoSvg("llave", "x")}<svg><image href="otra.png"/></svg>`;
    vivos.fundirPremios(lugar);
    falla();
    expect(imagenes().map((i) => i.getAttribute("href"))).toEqual(["otra.png"]);
    vi.advanceTimersByTime(PRONTO);
    expect(adentro()).toEqual(ENTERO);
    expect(imagenes()).toHaveLength(3);
  });

  it("sin conexión no se pide nada hasta que vuelve", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vivos.fundirPremios(lugar);
    falla();
    vi.advanceTimersByTime(PRONTO * 10);
    expect(imagenes()).toHaveLength(0);
    window.dispatchEvent(new Event("online"));
    expect(adentro()).toEqual(ENTERO);
    window.dispatchEvent(new Event("online"));
    expect(imagenes()).toHaveLength(2);
  });

  it("con señal floja y el aparato en línea se insiste cada vez más espaciado, y gastadas las diez queda para cuando vuelva la conexión", () => {
    vivos.fundirPremios(lugar);
    for (const espera of [PRONTO, DESPUES, ...Array<number>(8).fill(TARDE)]) {
      falla();
      vi.advanceTimersByTime(espera - 1);
      expect(adentro()).toEqual(["pv-silueta", "pv-parpados"]);
      vi.advanceTimersByTime(1);
      expect(adentro()).toEqual(ENTERO);
    }
    falla();
    vi.advanceTimersByTime(TARDE * 10);
    expect(adentro()).toEqual(["pv-silueta", "pv-parpados"]);
    window.dispatchEvent(new Event("online"));
    expect(adentro()).toEqual(ENTERO);
  });

  it("con varios que miran la misma página se pide una sola vez por lugar", async () => {
    vivos.fundirPremios(document);
    vivos.fundirPremios(document);
    vivos.fundirPremios(lugar);
    await import("../ui/imagen-caida");
    falla();
    vi.advanceTimersByTime(PRONTO);
    expect(adentro()).toEqual(ENTERO);
    expect(imagenes()).toHaveLength(2);
  });

  it("la que ya había fallado antes de que la página mirara también vuelve", async () => {
    for (const i of imagenes()) Object.assign(i, { decode: () => Promise.reject(new Error("no bajó")) });
    vivos.fundirPremios(lugar);
    await vi.advanceTimersByTimeAsync(0);
    expect(imagenes()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(PRONTO);
    expect(adentro()).toEqual(ENTERO);
  });
});
