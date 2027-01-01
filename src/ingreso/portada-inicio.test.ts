// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";

// main arma las vistas antes de arrancar la billetera. Cortamos ahí y simulamos sus avisos.
const vistasListas = new Error("vistas listas");
vi.mock("../ui/wallet-ui", () => ({
  MARCA_INGRESAR: "ingresar",
  billeteraEnOtraRed: () => false,
  enNavegadorDeApp: () => false,
  currentSession: () => null,
  estadoDeLaCuenta: () => ({ estado: "fuera" }),
  initWalletUI: () => { throw vistasListas; },
}));
vi.mock("../herramienta-carga", () => ({ adelantarLaCarga: vi.fn(), cargarEstilosDeLaHerramienta: vi.fn() }));

const pagina = readFileSync("index.html", "utf8");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  localStorage.clear();
});

it.each([
  ["1", "prueba", true],
  ["piloto", "prueba&piloto=ingreso", true],
  ["0", "prueba", false],
  ["1", "oficial", false],
] as const)("ingreso %s con red=%s: términos ocultos=%s y al entrar queda #sortear", async (ingreso, red, ocultos) => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sin red")));
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn() }));
  vi.stubGlobal("document", new DOMParser().parseFromString(pagina, "text/html"));
  vi.stubEnv("VITE_LLAVE", "prueba");
  vi.stubEnv("VITE_INGRESO_PROPIO", ingreso);
  history.replaceState(null, "", `/?red=${red}`);
  await expect(import("../main")).rejects.toBe(vistasListas);

  const lineas = document.querySelectorAll<HTMLElement>(".hero-terminos");
  expect(lineas.length).toBeGreaterThan(0);
  for (const linea of lineas) expect(linea.hidden).toBe(ocultos);
  const portada = location.href;
  const sesion = () => document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GAAA" }));
  sesion();
  expect(document.body.dataset.vista).toBe("portada");
  expect(location.href).toBe(portada);
  sessionStorage.setItem("tinkazo.abrir", "app");
  // Lo que se pidió espera a que haya cuenta: con la sesión vacía no se abre nada.
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
  expect(location.href).toBe(portada);
  // Cambia la dirección sin sumar una entrada: Atrás no pasa dos veces por la portada.
  const entradas = history.length;
  sesion();
  expect(history.length).toBe(entradas);
  expect(document.body.dataset.vista).toBe("app");
  expect(location.href).toBe(`${portada}#sortear`);
  expect(sessionStorage.getItem("tinkazo.abrir")).toBeNull();

  history.replaceState(null, "", "#mis-sorteos");
  sessionStorage.setItem("tinkazo.abrir", "app");
  sesion();
  expect(location.hash).toBe("#mis-sorteos");
});
