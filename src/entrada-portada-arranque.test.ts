// @vitest-environment jsdom
/** La entrada de la portada entera, con la herramienta de mentira: qué dice la cabecera, y a dónde va un error al arrancar. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pollarIntentKey } from "./stellar/pollar-config";

const h = vi.hoisted(() => ({ vigilar: vi.fn(), avisarError: vi.fn(), arrancar: vi.fn<(pedir: (l: "es" | "en") => Promise<unknown>) => Promise<void>>(), pintar: [] as (() => void)[] }));
vi.mock("./main", () => ({}));
// Los textos de la portada no llegan ni fallan: la red quedó colgada.
vi.mock("virtual:portada-es", () => new Promise(() => {}));
vi.mock("virtual:portada-en", () => new Promise(() => {}));
vi.mock("./errores/aviso", () => ({ avisarError: h.avisarError }));
vi.mock("./entrar-con-la-huella/pedir", () => ({ vigilar: h.vigilar, pedirEnLaPortada: () => undefined }));
vi.mock("./ingreso/tecla", () => ({ ingresoPropioEn: () => true }));
vi.mock("./idiomas/portada", () => ({ elegirIdioma: vi.fn(), deEncima: () => null, alPintarLaPortada: (f: () => void) => void h.pintar.push(f), arrancarIdioma: h.arrancar }));

const encargos: unknown[] = [];
const anotar = (e: Event): void => void encargos.push((e as CustomEvent).detail);

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  h.pintar.length = encargos.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/?lang=es");
  document.body.innerHTML = '<span id="toque-aviso"></span><div id="wallet-box"></div><a data-cta-entrar href="#sortear"><span class="cta-t" data-i="ctaHero"></span></a>';
  document.addEventListener("tinkazo:baja", anotar);
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
});
afterEach(() => {
  document.removeEventListener("tinkazo:baja", anotar);
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("con solo el Google del proveedor guardado dice Entrar y no pide la herramienta", async () => {
  h.arrancar.mockReturnValue(new Promise(() => {}));
  localStorage.setItem(pollarIntentKey("testnet"), "google");
  localStorage.setItem("tinkazo.session.kind.testnet", "google");
  await import("./entrada-portada");
  await vi.waitFor(() => expect(h.pintar).toHaveLength(1));
  h.pintar[0]!();
  expect(document.querySelector("#wallet-box .cuenta-chip")?.classList.contains("fuera")).toBe(true);
  expect(document.querySelector("[data-cta-entrar]")!.hasAttribute("aria-busy")).toBe(false);
  expect(encargos).toHaveLength(0);
});

it("un error al armar la portada se avisa, y la herramienta baja igual para hacerse cargo", async () => {
  const roto = new TypeError("roto");
  h.arrancar.mockRejectedValue(roto);
  await import("./entrada-portada");
  await vi.waitFor(() => expect(encargos).toHaveLength(1));
  expect(h.avisarError.mock.calls).toEqual([["SITIO-01", "", roto]]);
});

it.each(["es", "en"] as const)("si los textos quedan colgados (%s), a los ocho segundos baja la herramienta, que los trae todos, y la portada sigue con lo suyo", async (idioma) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let pedidos!: Promise<unknown>;
  const pidio = new Promise<void>((listo) => {
    h.arrancar.mockImplementation(async (pedir) => {
      pedidos = pedir(idioma);
      listo();
      await pedidos;
    });
  });
  await import("./entrada-portada");
  await pidio;
  vi.advanceTimersByTime(7_999);
  expect(encargos).toHaveLength(0);
  vi.advanceTimersByTime(1);
  expect(encargos).toHaveLength(1);
  // Con la herramienta adentro nadie queda esperando a esos textos.
  await expect(pedidos).resolves.toBeUndefined();
});

it("la pieza que pide la huella baja solo con una llave anotada en este navegador: a quien entra por primera vez no le suma nada (#557)", async () => {
  vi.stubEnv("VITE_HUELLA_ENTRA", "1");
  vi.stubEnv("VITE_LLAVE", "prueba");
  vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f, 0));
  try {
    h.arrancar.mockReturnValue(new Promise(() => {}));
    await import("./entrada-portada");
    await new Promise((r) => setTimeout(r, 100));
    expect(h.vigilar).not.toHaveBeenCalled();
    vi.resetModules();
    localStorage.setItem("tinkazo.ingreso.huella.testnet", JSON.stringify({ llaves: [{ id: "AA", no: 0, desde: 0 }] }));
    await import("./entrada-portada");
    await vi.waitFor(() => expect(h.vigilar).toHaveBeenCalledTimes(1));
  } finally {
    vi.unstubAllGlobals();
  }
});
