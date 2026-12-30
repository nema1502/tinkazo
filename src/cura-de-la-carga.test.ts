// @vitest-environment jsdom
/** Un corte mientras baja la herramienta: las hojas se vuelven a pedir en su lugar, y la página se vuelve a cargar una sola vez. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ recargar: vi.fn() }));
vi.mock("./se-va", () => ({ recargarPagina: h.recargar }));

type Pedido = [ruta: string, opciones: RequestInit];
let pedidos: Pedido[] = [];
/** Lo que contesta la red a cada pedido, en orden. El último vale para los que siguen. */
let red: (() => Promise<Response>)[] = [];
const corte = () => Promise.reject(new TypeError("Failed to fetch"));
/** La red que no contesta ni falla. */
const colgada = () => new Promise<Response>(() => {});
const contesta = (status = 200) => () => Promise.resolve(new Response(status === 200 ? "x" : null, { status }));

const escuchas: [string, EventListener, unknown][] = [];
const poner = window.addEventListener.bind(window);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  h.recargar.mockReset();
  sessionStorage.clear();
  pedidos = [];
  red = [contesta()];
  vi.stubGlobal("fetch", (ruta: string, opciones: RequestInit = {}) => {
    const { signal, ...suyas } = opciones;
    pedidos.push([ruta, suyas]);
    const contesto = (red.length > 1 ? red.shift()! : red[0]!)();
    // Como el navegador: con el pedido cortado, falla.
    return Promise.race([contesto, new Promise<never>((_, falla) => {
      if (signal?.aborted) falla(signal.reason);
      signal?.addEventListener("abort", () => falla(signal.reason));
    })]);
  });
  // Cada prueba carga el módulo de nuevo: sus escuchas se sacan al terminar.
  vi.spyOn(window, "addEventListener").mockImplementation((que: string, f: unknown, como?: unknown) => {
    escuchas.push([que, f as EventListener, como]);
    poner(que, f as EventListener, como as AddEventListenerOptions);
  });
  document.head.innerHTML = '<script data-herramienta="main-1.js main-2.css" data-despues="mundo-3.css"></script><link rel="stylesheet" href="/assets/pagina-9.css">';
  document.body.innerHTML = "";
  document.body.dataset.vista = "portada";
  history.replaceState(null, "", "/#espectador=clave-secreta");
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const [que, f, como] of escuchas.splice(0)) window.removeEventListener(que, f, como as EventListenerOptions);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("la recarga que hace sola", () => {
  const recargarUnaVez = async (antes = () => {}) => {
    const p = (await import("./cura-de-la-carga")).recargarUnaVez(antes);
    await vi.advanceTimersByTimeAsync(10_000);
    return p;
  };

  it("recarga una vez y deja la marca. Con la marca puesta no recarga más, tampoco al volver con Atrás o en una pestaña duplicada", async () => {
    const antes = vi.fn(() => expect(h.recargar).not.toHaveBeenCalled());
    expect(await recargarUnaVez(antes)).toBe(true);
    expect([antes.mock.calls.length, h.recargar.mock.calls.length]).toEqual([1, 1]);
    // Otra carga de la misma pestaña: el módulo es nuevo y el almacén, el mismo.
    vi.resetModules();
    pedidos = [];
    expect(await recargarUnaVez(antes)).toBe(false);
    expect([antes.mock.calls.length, h.recargar.mock.calls.length, pedidos.length]).toEqual([1, 1, 0]);
  });

  it("espera a que el sitio conteste, y si no vuelve la señal no recarga: quedaría la página de error del navegador", async () => {
    red = [corte, corte, contesta()];
    expect(await recargarUnaVez()).toBe(true);
    expect(pedidos).toEqual(Array(3).fill(["/", { method: "HEAD", cache: "no-store" }]));
    vi.resetModules();
    sessionStorage.clear();
    h.recargar.mockClear();
    pedidos = [];
    red = [corte];
    expect(await recargarUnaVez()).toBe(false);
    expect([pedidos.length, h.recargar.mock.calls.length, sessionStorage.length]).toEqual([4, 0, 0]);
    red = [contesta(503)];
    expect(await recargarUnaVez()).toBe(false);
    expect(h.recargar).not.toHaveBeenCalled();
  });

  it("sin dónde dejar la marca no recarga: podría dar vueltas", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno");
    });
    expect(await recargarUnaVez()).toBe(false);
    expect(h.recargar).not.toHaveBeenCalled();
  });

  it("con un sorteo en marcha no recarga nunca", async () => {
    document.body.setAttribute("data-sorteando", "");
    try {
      expect(await recargarUnaVez()).toBe(false);
      expect([h.recargar.mock.calls.length, sessionStorage.length]).toEqual([0, 0]);
    } finally {
      document.body.removeAttribute("data-sorteando");
    }
    expect(await recargarUnaVez()).toBe(true);
  });

  it("con el aviso a la vista, o si la persona ya se va a otra página, no se le adelanta", async () => {
    document.body.innerHTML = '<div id="aviso-carga"></div>';
    expect(await recargarUnaVez()).toBe(false);
    document.body.innerHTML = "";
    for (const que of ["beforeunload", "pagehide"]) {
      vi.resetModules();
      red = [corte, contesta()];
      const { recargarUnaVez: una } = await import("./cura-de-la-carga");
      const p = una(() => {});
      window.dispatchEvent(new Event(que));
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await p, que).toBe(false);
    }
    expect([h.recargar.mock.calls.length, sessionStorage.length]).toEqual([0, 0]);
  });

  it("tampoco si se empezó a ir antes de que fallara el archivo. Volver con Atrás lo olvida", async () => {
    await import("./cura-de-la-carga");
    window.dispatchEvent(new Event("beforeunload"));
    expect(await recargarUnaVez()).toBe(false);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    expect(await recargarUnaVez()).toBe(false);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(await recargarUnaVez()).toBe(true);
  });

  it.each([
    ["otra página", '<a href="/juegos.html"><b>Juegos</b></a>', {}, false],
    ["la misma con otra búsqueda", '<a href="/?lang=en#sortear"><b>English</b></a>', {}, false],
    ["un lugar de esta página", '<a href="/#confiar"><b>Justo</b></a>', {}, true],
    ["otra pestaña", '<a href="/juegos.html" target="_blank"><b>Juegos</b></a>', {}, true],
    ["otra pestaña, con el teclado", '<a href="/juegos.html"><b>Juegos</b></a>', { ctrlKey: true }, true],
    ["el correo", '<a href="mailto:ana@example.org"><b>Escribir</b></a>', {}, true],
    ["un botón", "<button><b>Entrar</b></button>", {}, true],
  ])("en el iPhone nadie avisa que la página se va, y cuenta el toque en el enlace: %s", async (_, html, teclas, recarga) => {
    document.body.innerHTML = html;
    await import("./cura-de-la-carga");
    // jsdom no sabe ir a otra página: se lo frena recién cuando el módulo ya miró el toque.
    window.addEventListener("click", (e) => e.preventDefault(), { once: true });
    document.querySelector("b")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...teclas }));
    expect(await recargarUnaVez()).toBe(recarga);
  });

  it("un enlace que atiende la página no es irse", async () => {
    document.body.innerHTML = '<a href="/juegos.html">Juegos</a>';
    await import("./cura-de-la-carga");
    document.querySelector("a")!.addEventListener("click", (e) => e.preventDefault());
    document.querySelector("a")!.click();
    expect(await recargarUnaVez()).toBe(true);
  });

  it("si el sitio no contesta ni falla no se espera para siempre: queda el aviso", async () => {
    red = [colgada];
    expect(await recargarUnaVez()).toBe(false);
    expect([pedidos.length, h.recargar.mock.calls.length, sessionStorage.length]).toEqual([1, 0, 0]);
  });

  it("la dirección queda entera, y la clave de su ancla no pasa a la red ni al almacén", async () => {
    await recargarUnaVez();
    expect(location.hash).toBe("#espectador=clave-secreta");
    expect(JSON.stringify([pedidos, { ...sessionStorage }, { ...localStorage }, window.name])).not.toContain("secreta");
  });
});

describe("lo que muestra un enlace en vivo", () => {
  const cortado = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/espectador-1.js"));
  const bajas: Promise<unknown>[] = [];
  /** Como el vigía, que atiende el fallo. */
  const anotar = (e: Event): void => {
    const { detail } = e as CustomEvent<Promise<unknown>>;
    bajas.push(detail);
    detail.catch(() => undefined);
  };
  beforeEach(() => {
    bajas.length = 0;
    document.addEventListener("tinkazo:baja", anotar);
  });
  afterEach(() => document.removeEventListener("tinkazo:baja", anotar));
  const traer = async (pedir: () => Promise<unknown>) => {
    const { traerLoDelEnlace } = await import("./cura-de-la-carga");
    const llego = vi.fn(), fallo = vi.fn();
    void traerLoDelEnlace(pedir).then(llego, fallo);
    await vi.advanceTimersByTimeAsync(10_000);
    return { llego, fallo };
  };

  it("el de quien mira y el de la noche en vivo bajan por acá", () => {
    const main = readFileSync("src/main.ts", "utf8");
    const abren = main.split(/\r?\n/).filter((l) => /import\("\.\/(?:ui\/espectador|juntos\/celular)"\)\)?\.then/.test(l));
    expect(abren).toHaveLength(2);
    for (const l of abren) expect(l).toContain("void traerLoDelEnlace(() => ");
  });

  it("si no llega se pide una vez más, y llega sin recargar", async () => {
    const pedir = vi.fn<() => Promise<unknown>>().mockImplementationOnce(cortado).mockResolvedValue("vista");
    const { llego } = await traer(pedir);
    expect(llego.mock.calls).toEqual([["vista"]]);
    expect([pedir.mock.calls.length, h.recargar.mock.calls.length, bajas.length]).toEqual([2, 0, 0]);
  });

  it("si el navegador recuerda el fallo vuelve a cargar una vez, y después le pide el aviso al vigía", async () => {
    const { llego, fallo } = await traer(cortado);
    expect([h.recargar.mock.calls.length, bajas.length, llego.mock.calls.length, fallo.mock.calls.length]).toEqual([1, 0, 0, 0]);
    vi.resetModules();
    await traer(cortado);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([1, 1]);
    await expect(bajas[0]).rejects.toThrow("dynamically imported");
  });

  it("si no pudo curarse sale un solo aviso: la cinta de versión nueva, que dice lo mismo, se va", async () => {
    sessionStorage.setItem("tinkazo.se-curo", "1");
    (await import("./version-nueva")).showVersionNotice();
    expect(document.getElementById("version-nueva")).not.toBeNull();
    await traer(cortado);
    expect([bajas.length, h.recargar.mock.calls.length, document.getElementById("version-nueva")]).toEqual([1, 0, null]);
  });

  it("con un sorteo en marcha ni recarga ni avisa: espera a que termine", async () => {
    document.body.setAttribute("data-sorteando", "");
    await traer(cortado);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([0, 0]);
    document.body.removeAttribute("data-sorteando");
    await vi.advanceTimersByTimeAsync(2_000);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([1, 0]);
  });

  it("a quien ya se fue a otra cosa no se le recarga ni se le avisa nada", async () => {
    const pedir = vi.fn(cortado);
    // Tocó Sortear antes del segundo pedido, y después de él.
    for (const antes of [500, 1_500]) {
      history.replaceState(null, "", "/#espectador=clave-secreta");
      pedir.mockClear();
      red = [corte, contesta()];
      const { traerLoDelEnlace } = await import("./cura-de-la-carga");
      void traerLoDelEnlace(pedir);
      await vi.advanceTimersByTimeAsync(antes);
      history.replaceState(null, "", "/#sortear");
      await vi.advanceTimersByTimeAsync(10_000);
      expect([pedir.mock.calls.length, h.recargar.mock.calls.length, bajas.length], String(antes)).toEqual([antes < 1_000 ? 1 : 2, 0, 0]);
    }
  });

  it.each(['<div class="ent-velo"></div>', '<div class="modal-back"></div>', "<dialog open></dialog>"])("con algo abierto encima (%s) espera a que se cierre", async (html) => {
    document.body.innerHTML = html;
    await traer(cortado);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([0, 0]);
    document.body.innerHTML = "";
    await vi.advanceTimersByTimeAsync(2_000);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([1, 0]);
  });

  it("si lo abrió mientras se esperaba al sitio no recarga encima, y el aviso sale cuando lo cierra", async () => {
    red = [corte, contesta()];
    const { traerLoDelEnlace } = await import("./cura-de-la-carga");
    void traerLoDelEnlace(cortado);
    await vi.advanceTimersByTimeAsync(1_500);
    document.body.innerHTML = '<div class="ent-velo"></div>';
    await vi.advanceTimersByTimeAsync(5_000);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([0, 0]);
    document.body.innerHTML = "";
    await vi.advanceTimersByTimeAsync(2_000);
    expect([h.recargar.mock.calls.length, bajas.length]).toEqual([0, 1]);
  });

  it("un error del código sigue su camino, sin repetirse ni recargar", async () => {
    const roto = new TypeError("Cannot read properties of null");
    const pedir = vi.fn(() => Promise.reject(roto));
    const { fallo } = await traer(pedir);
    expect([fallo.mock.calls, pedir.mock.calls.length, h.recargar.mock.calls.length]).toEqual([[[roto]], 1, 0]);
  });
});

describe("una hoja de estilos que baja después", () => {
  /** La hoja como la pone el ayudante de Vite, con quien la espera escuchando en ella. */
  const pedir = async (href: string) => {
    await import("./cura-de-la-carga");
    const hoja = document.createElement("link");
    hoja.rel = "stylesheet";
    hoja.href = href;
    const oye = vi.fn((e: Event) => e.type);
    hoja.addEventListener("load", oye);
    hoja.addEventListener("error", oye);
    document.head.append(hoja);
    // La dirección como quedó puesta, y si antes se había sacado la que falló.
    const puesta = vi.fn();
    const mirar = new MutationObserver((l) => l.forEach((m) => puesta(m.oldValue, hoja.getAttribute("href"))));
    mirar.observe(hoja, { attributeFilter: ["href"], attributeOldValue: true });
    return { hoja, oye, puesta, falla: () => hoja.dispatchEvent(new Event("error")), llega: () => hoja.dispatchEvent(new Event("load")) };
  };
  const pasan = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("se vuelve a pedir en su misma etiqueta, y quien la espera no oye el corte", async () => {
    const alguienMas = vi.fn();
    document.addEventListener("error", alguienMas, true);
    const { oye, puesta, falla } = await pedir("/assets/main-2.css");
    falla();
    await pasan(0);
    expect(pedidos).toEqual([["/assets/main-2.css", { cache: "reload" }]]);
    // Se saca y se vuelve a poner: Firefox no pide otra vez la misma dirección, y quien la espera no oiría nada.
    expect(puesta.mock.calls).toEqual([["/assets/main-2.css", "/assets/main-2.css"], [null, "/assets/main-2.css"]]);
    expect([oye.mock.calls.length, alguienMas.mock.calls.length]).toEqual([0, 0]);
    // Si aun así vuelve a fallar, el fallo sigue su camino: no se pide otra vez.
    falla();
    expect([oye.mock.calls.length, alguienMas.mock.calls.length, pedidos.length]).toEqual([1, 1, 1]);
    document.removeEventListener("error", alguienMas, true);
  });

  it("insiste mientras no hay señal, y si no vuelve lo dice una sola vez", async () => {
    red = [corte];
    const { oye, falla } = await pedir("/assets/main-2.css");
    falla();
    await pasan(2_500);
    expect([pedidos.length, oye.mock.calls.length]).toEqual([3, 0]);
    await pasan(5_000);
    expect([pedidos.length, oye.mock.calls.length]).toEqual([4, 1]);
  });

  it("un archivo que ya no está (se publicó otra versión) sigue en el acto al aviso de siempre", async () => {
    red = [contesta(404)];
    const { oye, falla } = await pedir("/assets/main-2.css");
    falla();
    await pasan(0);
    expect([pedidos.length, oye.mock.calls.length]).toEqual([1, 1]);
  });

  it("con la herramienta abierta insiste solo con las suyas: a otra la puede estar esperando un show", async () => {
    document.body.dataset.vista = "app";
    red = [corte];
    const show = await pedir("/assets/show-7.css");
    show.falla();
    await pasan(5_000);
    expect([pedidos.length, show.oye.mock.calls.length]).toEqual([1, 1]);
    const mundo = await pedir("/assets/mundo-3.css");
    mundo.falla();
    await pasan(5_000);
    expect(pedidos.length).toBe(5);
  });

  it.each([["con la herramienta abierta, enseguida: la puede estar esperando un show", "app", "show-7.css", 4_000], ["antes de abrir, con tiempo para una red lenta", "portada", "main-2.css", 20_000]])("si la red se queda colgada, quien la espera oye un final (%s)", async (_, vista, nombre, tope) => {
    document.body.dataset.vista = vista;
    for (const como of [colgada, contesta()]) {
      // Colgada en el segundo pedido, o en la etiqueta, que no avisa si llegó.
      red = [como];
      const { oye, falla } = await pedir(`/assets/${nombre}`);
      falla();
      await pasan(tope - 100);
      expect(oye).not.toHaveBeenCalled();
      await pasan(200);
      expect(oye.mock.results.map((r) => r.value)).toEqual(["error"]);
      await pasan(30_000);
      expect(oye).toHaveBeenCalledTimes(1);
    }
  });

  it("si llega, no oye nada más", async () => {
    const { oye, falla, llega } = await pedir("/assets/main-2.css");
    falla();
    await pasan(0);
    llega();
    await pasan(30_000);
    expect(oye.mock.results.map((r) => r.value)).toEqual(["load"]);
  });

  it("no toca las de la página, que las cuida el vigía, ni las de otro sitio", async () => {
    const { falla, oye } = await pedir("https://example.org/assets/main-2.css");
    falla();
    document.querySelector('link[href="/assets/pagina-9.css"]')!.dispatchEvent(new Event("error"));
    await pasan(0);
    expect([pedidos.length, oye.mock.calls.length]).toEqual([0, 1]);
  });
});
