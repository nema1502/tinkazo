// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cómo entra el registro de equipos con la pantalla del mundo: siempre con su cara nueva, también si se abre después desde Con QR, y sin
 * que una bajada lenta deje a la herramienta esperando más que al mundo.
 */
const h = vi.hoisted(() => ({ registro: null as Promise<unknown> | null, monta: vi.fn(), cara: "llega" as "llega" | "falla" | "colgada", pedidas: 0 }));
vi.mock("./participants", () => ({ setList: () => undefined, listaBloqueada: () => false }));
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("../carga-opcional", async (orig) => ({
  ...(await orig<typeof import("../carga-opcional")>()),
  cargaOpcional: (carga: Promise<unknown>) => {
    h.pedidas++;
    if (h.cara === "falla") return Promise.resolve(undefined);
    return h.cara === "colgada" ? new Promise(() => undefined) : carga;
  },
}));

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const seVe = (e: Element): boolean => getComputedStyle(e).visibility !== "hidden";
async function pagina(vista: "app" | "portada"): Promise<{ arranque: typeof import("./equipos-arranque"); cara: typeof import("../equipos/cara-del-registro") }> {
  vi.resetModules();
  vi.stubEnv("VITE_SITIO_NUEVO", "1");
  document.head.innerHTML = "";
  document.body.innerHTML = '<main><section id="sec-participants"><button id="btn-volver-equipos" hidden></button><div id="lista-cab"></div></section></main>';
  document.body.dataset.mundo = "1";
  document.body.dataset.vista = vista;
  sessionStorage.clear();
  return { arranque: await import("./equipos-arranque"), cara: await import("../equipos/cara-del-registro") };
}

beforeEach(() => {
  h.cara = "llega";
  h.pedidas = 0;
  h.monta.mockReset();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.doUnmock("./equipos-sala");
  delete document.body.dataset.mundo;
  delete document.body.dataset.vista;
  delete document.body.dataset.eqvViene;
});

describe("el registro que se abre después", () => {
  it("desde Equipos o Con QR ya sale con su cara", async () => {
    const { arranque, cara } = await pagina("app");
    expect(arranque.arrancarEquipos(true)).toBeNull();
    await vi.waitFor(() => expect(document.getElementById("equipos-panel")).not.toBeNull(), 20_000);
    await vi.waitFor(() => expect(cara.caraDelRegistro()).not.toBeNull(), 20_000);
    expect($("equipos-panel").hidden).toBe(true);
    $("btn-volver-equipos").click();
    expect($("equipos-panel").hidden).toBe(false);
    expect($("equipos-panel").dataset.equipos).toBe("0");
    expect($("eq-abrir").hasAttribute("data-sigue")).toBe(true);
    expect(seVe($("equipos-panel"))).toBe(true);
  }, 30_000);

  it("quien lee la portada no la baja: se pide al abrirse la herramienta", async () => {
    vi.doMock("./equipos-sala", () => ({ initEquiposSala: h.monta }));
    const { arranque } = await pagina("portada");
    arranque.arrancarEquipos(true);
    await vi.waitFor(() => expect(h.monta).toHaveBeenCalled());
    expect(h.pedidas).toBe(0);
    document.body.dataset.vista = "app";
    await vi.waitFor(() => expect(h.pedidas).toBe(1));
  });

  it("si se toca antes de que llegue se espera, con un tope, y si no bajó el toque la vuelve a pedir", async () => {
    vi.doMock("./equipos-sala", () => ({ initEquiposSala: h.monta }));
    h.cara = "falla";
    const { arranque } = await pagina("app");
    vi.useFakeTimers();
    arranque.arrancarEquipos(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(h.pedidas).toBe(2);
    h.cara = "colgada";
    $("btn-volver-equipos").click();
    expect(h.pedidas).toBe(3);
    expect(seVe(document.querySelector("main") as Element)).toBe(false);
    await vi.advanceTimersByTimeAsync(arranque.TOPE_DE_LA_CARA_MS);
    expect(seVe(document.querySelector("main") as Element)).toBe(true);
  });

  it("sin el mundo no se pide nunca", async () => {
    vi.doMock("./equipos-sala", () => ({ initEquiposSala: h.monta }));
    const { arranque } = await pagina("app");
    expect(arranque.arrancarEquipos(false)).toBeNull();
    await vi.waitFor(() => expect(h.monta).toHaveBeenCalled());
    $("btn-volver-equipos").click();
    expect(h.pedidas).toBe(0);
  });
});

describe("el registro que se ve al abrir la página", () => {
  it("si tarda en bajar, la herramienta deja de esperarlo antes que al mundo, y se pone al llegar", async () => {
    let llega: () => void = () => undefined;
    const baja = new Promise<void>((r) => (llega = r));
    vi.doMock("./equipos-sala", async () => (await baja, { initEquiposSala: h.monta }));
    const { arranque } = await pagina("app");
    history.replaceState(null, "", "/?equipos#sortear");
    vi.useFakeTimers();
    const listo = vi.fn();
    void arranque.arrancarEquipos(true)?.then(listo);
    await vi.advanceTimersByTimeAsync(arranque.TOPE_DE_LA_CARA_MS - 10);
    expect(listo).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(listo).toHaveBeenCalled();
    expect(h.monta).not.toHaveBeenCalled();
    vi.useRealTimers();
    llega();
    await vi.waitFor(() => expect(h.monta).toHaveBeenCalledTimes(1));
  });
});
