// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

/** El enlace de sumar eventos con la compra con Mis dólares prendida (#725): cuando la tecla abre la hoja, ya está todo bajado. */
const h = vi.hoisted(() => ({ bajo: false, alAbrir: [] as [string, boolean][] }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet" } };
});
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ label: "Tinkazo", address: "tk:a" }), estadoDeLaCuenta: () => ({ estado: "adentro" }), pedirEntrar: vi.fn(), trasLaRetoma: async () => undefined }));
vi.mock("./ya-se-ofrecio", () => ({ yaSeOfrecio: () => true }));
vi.mock("../ingreso/tecla", async (orig) => ({
  ...(await orig<typeof import("../ingreso/tecla")>()),
  esSesionPropia: () => true,
  hacerDeLaTecla: (que: string) => void h.alAbrir.push([que, h.bajo]),
}));
vi.mock("./llave-sello", () => ({}));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({}) }));
vi.mock("./comprar-flujo", async () => {
  await new Promise((r) => setTimeout(r, 20));
  h.bajo = true;
  return {};
});

const { sumarDesdeUnEnlace } = await import("./sumar-desde-un-enlace");

afterEach(() => vi.unstubAllEnvs());

it("la compra se baja antes de mirar por última vez que no haya otra ventana, y no después del toque", async () => {
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
  history.replaceState(null, "", "/?sumar=1#sortear");
  expect(await sumarDesdeUnEnlace(() => false)).toBe(true);
  expect(h.alAbrir).toEqual([["abrir-sumar", true]]);
});
