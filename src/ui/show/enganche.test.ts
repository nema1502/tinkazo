// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pantalla nueva del show baja con la página quieta. Si el wifi va lento y el sorteo ya empezó, ese show termina con la cara con
 * que empezó: nada cambia desde el toque de Sortear, y la pantalla nueva queda para el que sigue.
 */
const h = vi.hoisted(() => ({ montar: vi.fn(), falla: 0 }));
vi.mock("./show", () => ({
  montarElShow: () => {
    if (h.falla-- > 0) throw new Error("no bajó");
    h.montar();
  },
}));

type Enganche = typeof import("./enganche");
let contarPremiosPorVer: typeof import("./en-pleno-sorteo").contarPremiosPorVer, e: Enganche, marcha: typeof import("../sorteo-en-marcha");
/** Deja correr lo que espera, con el reloj de mentira. */
const pasan = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.resetModules();
  h.montar.mockReset();
  h.falla = 0;
  document.body.innerHTML = "";
  document.body.removeAttribute("data-show");
  document.body.dataset.mundo = "1";
  e = await import("./enganche");
  contarPremiosPorVer = (await import("./en-pleno-sorteo")).contarPremiosPorVer;
  marcha = await import("../sorteo-en-marcha");
  // Ya bajada una vez, los imports que siguen no dependen de cuánto tarda la máquina.
  await import("./show");
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("la pantalla nueva del show, a su hora", () => {
  it("con la página quieta se anota una sola vez, y sin el mundo no se pide", async () => {
    await Promise.all([e.precargarElShow(), e.precargarElShow()]);
    expect(h.montar).toHaveBeenCalledTimes(1);
    vi.resetModules();
    delete document.body.dataset.mundo;
    await (await import("./enganche")).precargarElShow();
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("del toque de Sortear al final del show no se anota: ese show termina con la cara con que empezó", async () => {
    const sello = {};
    marcha.marcarEnMarcha(sello);
    void e.precargarElShow();
    await pasan(5_000);
    expect(h.montar).not.toHaveBeenCalled();
    // La tarjeta de cómo se juega, y después el juego.
    document.body.innerHTML = '<div class="game-card"></div>';
    marcha.soltarLaMarcha(sello);
    await pasan(5_000);
    expect(h.montar).not.toHaveBeenCalled();
    document.body.setAttribute("data-show", "");
    document.body.innerHTML = "";
    await pasan(60_000);
    expect(h.montar).not.toHaveBeenCalled();
    document.body.removeAttribute("data-show");
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("en el celular de quien mira se anota entre un premio y otro, y con un juego a la vista nunca", async () => {
    contarPremiosPorVer(() => true);
    void e.precargarElShow();
    await pasan(5_000);
    expect(h.montar).not.toHaveBeenCalled();
    document.body.setAttribute("data-show", "");
    (await import("./en-pleno-sorteo")).anotarEntrePremios();
    await pasan(5_000);
    expect(h.montar).not.toHaveBeenCalled();
    document.body.removeAttribute("data-show");
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("si su hoja de estilos no bajó no se anota así: se vuelve a pedir, y se anota cuando llegó", async () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/show.css">';
    document.querySelector("link")?.dispatchEvent(new Event("error"));
    void e.precargarElShow();
    await pasan(0);
    document.querySelector("link")?.dispatchEvent(new Event("error"));
    await pasan(1_000);
    expect(h.montar).not.toHaveBeenCalled();
    await pasan(3_500);
    document.querySelector("link")?.dispatchEvent(new Event("load"));
    await pasan(500);
    expect(h.montar).toHaveBeenCalledTimes(1);
    document.head.innerHTML = "";
  });

  it("si no bajó ninguna de las veces, quien la vuelve a pedir empieza de cero", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    h.falla = 3;
    void e.precargarElShow();
    await pasan(40_000);
    expect(h.montar).not.toHaveBeenCalled();
    void e.precargarElShow();
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("se pide apenas está el mundo, sin esperar a que la página no haga nada: así no queda bajando cuando alguien toca Sortear", () => {
    const main = readFileSync("src/main.ts", "utf8");
    // En el mismo paso que arma el mundo: uno que llegó tarde se arma cuando la persona sale de la mesa, y ahí también se pide.
    expect(main).toMatch(/cuandoVaElMundo\(\(\) => \{\s*m\.montarMundo\([^\n]+\n(?:\s*\/\/[^\n]*\n)*\s*void precargarElShow\(\);\s*\}\);\s*\}\)/);
  });

  it("con premios del mismo sorteo por mostrar tampoco: la cara no cambia de un premio al otro", async () => {
    let faltan = true;
    contarPremiosPorVer(() => faltan);
    void e.precargarElShow();
    await pasan(60_000);
    expect(h.montar).not.toHaveBeenCalled();
    faltan = false;
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("con el estadio abierto no cambia de cara, aunque no haya un sorteo (la escena fija)", async () => {
    document.body.innerHTML = '<div id="stadium" style="display: block"></div>';
    void e.precargarElShow();
    await pasan(5_000);
    expect(h.montar).not.toHaveBeenCalled();
    (document.getElementById("stadium") as HTMLElement).style.display = "none";
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("si la descarga se traba, la demo arranca igual al rato, y si llega enseguida no espera de más", async () => {
    const sello = {};
    marcha.marcarEnMarcha(sello);
    let sigue = false;
    void e.esperarElShow().then(() => (sigue = true));
    await pasan(e.ESPERA_DE_LA_DEMO_MS - 100);
    expect(sigue).toBe(false);
    await pasan(200);
    expect(sigue).toBe(true);
    expect(h.montar).not.toHaveBeenCalled();
    marcha.soltarLaMarcha(sello);
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
    // Ya está: ni un milisegundo.
    await e.esperarElShow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si no bajó, quien la espera sigue ya con la de siempre, y se vuelve a probar sola", async () => {
    h.falla = 1;
    await e.precargarElShow();
    expect(h.montar).not.toHaveBeenCalled();
    await pasan(30_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("después de probar tres veces no insiste más y lo deja dicho", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    h.falla = 99;
    await e.precargarElShow();
    await pasan(120_000);
    expect(h.falla).toBe(96);
    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it("anotada, no va si el mundo se fue: sus estilos cuelgan de él", () => {
    const p = {} as Parameters<Enganche["ponerPantallaDelShow"]>[0];
    e.ponerPantallaDelShow(p);
    expect(e.pantallaDelShow()).toBe(p);
    delete document.body.dataset.mundo;
    expect(e.pantallaDelShow()).toBeNull();
  });

  it("quienes van a estar en el juego se avisan una vez: si la pantalla todavía no bajó, le llegan cuando se anota", async () => {
    const gente = vi.fn(() => () => true), p = { gente } as unknown as NonNullable<Parameters<Enganche["ponerPantallaDelShow"]>[0]>;
    e.vieneUnShow(["Ana", "Beto"]);
    e.ponerPantallaDelShow(p);
    expect(gente.mock.calls).toEqual([[["Ana", "Beto"]]]);
    e.vieneUnShow(["Nora", "Luz"]);
    expect(gente.mock.calls.at(-1)).toEqual([["Nora", "Luz"]]);
    // En el celular de quien mira la herramienta no se arma: la pantalla del show se pide acá.
    e.ponerPantallaDelShow(null);
    await e.precargarElShow();
    expect(h.montar).toHaveBeenCalledTimes(1);
    vi.resetModules();
    delete document.body.dataset.mundo;
    (await import("./enganche")).vieneUnShow(["Ana", "Beto"]);
    await pasan(1_000);
    expect(h.montar).toHaveBeenCalledTimes(1);
  });

  it("el ejemplo espera a los muñecos de su gente, sin pasarse, y si la pantalla no bajó no espera nada", async () => {
    await e.esperarALaGente(["Ana", "Beto"]);
    let estan = false, sigue = 0;
    e.ponerPantallaDelShow({ gente: () => () => estan } as unknown as Parameters<Enganche["ponerPantallaDelShow"]>[0]);
    void e.esperarALaGente(["Ana", "Beto"]).then(() => sigue++);
    await pasan(1_000);
    expect(sigue).toBe(0);
    estan = true;
    await pasan(100);
    expect(sigue).toBe(1);
    estan = false;
    void e.esperarALaGente(["Ana", "Beto"]).then(() => sigue++);
    await pasan(e.ESPERA_DE_LA_GENTE_MS - 100);
    expect(sigue).toBe(1);
    await pasan(200);
    expect(sigue).toBe(2);
    // El ejemplo además tiene su tope de reloj: con la página trabada, contar vueltas tarda mucho más que lo que dicen.
    void e.aLoSumo(new Promise(() => undefined), e.ESPERA_DE_LA_GENTE_MS).then(() => sigue++);
    await pasan(e.ESPERA_DE_LA_GENTE_MS - 100);
    expect(sigue).toBe(2);
    await pasan(200);
    expect(sigue).toBe(3);
  });
});
