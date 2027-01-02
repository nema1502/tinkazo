// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** El enlace de sumar eventos con los packs a la venta: lo que mira el enlace llega hasta justo antes de abrir, y nadie pregunta dos veces. */
const h = vi.hoisted(() => ({ contesta: null as boolean | null, vale: [] as boolean[], alPreguntar: (): void => undefined, deLargo: 0, teclas: [] as string[], propia: true }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet" } };
});
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => ({ label: "Tinkazo", address: "tk:a" }), estadoDeLaCuenta: () => ({ estado: "adentro" }), pedirEntrar: vi.fn(), trasLaRetoma: async () => undefined }));
vi.mock("../ui/ya-se-ofrecio", () => ({ yaSeOfrecio: () => true }));
vi.mock("../ingreso/tecla", async (orig) => ({ ...(await orig<typeof import("../ingreso/tecla")>()), esSesionPropia: () => true, hacerDeLaTecla: (que: string) => void h.teclas.push(que) }));
vi.mock("../ui/llave-sello", () => ({}));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({}) }));
vi.mock("./arranque", () => ({
  comprarUnPack: async (_elegido: unknown, vale: () => boolean) => {
    h.alPreguntar();
    h.vale.push(vale());
    return vale() ? h.contesta : false;
  },
  yaSePregunto: () => void h.deLargo++,
}));

const { sumarDesdeUnEnlace } = await import("../ui/sumar-desde-un-enlace");

beforeEach(() => {
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_PACKS_QR", "1");
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  Object.assign(h, { contesta: null, vale: [], alPreguntar: () => undefined, deLargo: 0, teclas: [] });
  history.replaceState(null, "", "/?sumar=1#sortear");
});
afterEach(() => vi.unstubAllEnvs());

it("si se abrió el pack, no se abre nada más", async () => {
  h.contesta = true;
  expect(await sumarDesdeUnEnlace(() => false)).toBe(true);
  expect([h.vale, h.teclas, h.deLargo]).toEqual([[true], [], 0]);
});

it("si no corresponde, lo de siempre, sin preguntar otra vez", async () => {
  expect(await sumarDesdeUnEnlace(() => false)).toBe(true);
  expect([h.teclas, h.deLargo]).toEqual([["abrir-sumar"], 1]);
});

it("si mientras se preguntaba empezó a escribir su lista, no se abre ni el pack ni lo de siempre", async () => {
  h.alPreguntar = () => void ((document.querySelector("#ta") as HTMLTextAreaElement).value = "Ana, Beto");
  expect(await sumarDesdeUnEnlace(() => false)).toBe(false);
  expect([h.vale, h.teclas]).toEqual([[false], []]);
});
