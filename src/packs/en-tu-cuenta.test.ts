// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Los packs en Tu cuenta: nunca le sacan a nadie lo gratis, y en el momento del sorteo no ofrecen nada. */

const ANA = `tk:${"a".repeat(64)}`;
const h = vi.hoisted(() => ({ boton: null as string | null, linea: null as HTMLElement | null, momento: false, quedan: 0, soltar: (): void => undefined, espera: null as Promise<void> | null, contesto: 0 }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ sesionGuardada: () => null }) }));
vi.mock("../ui/llave-sello", () => ({ accionesSinLista: () => ({}), laLlave: () => ({ loDeTuCuenta: async () => ({ tipo: "sabido", quedan: h.quedan, sigueAbierto: false, regalo: null, aparatos: 1, cuentas: [] }), pintarAparatos: () => undefined }) }));
vi.mock("../stellar/usdc-cuenta", () => ({ mirarCuenta: async () => "no-existe", usdcDeLaRed: () => ({ code: "USDC", issuer: "GEMISOR" }) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("./arranque", () => ({
  botonDeTuCuenta: async () => h.boton,
  loQueQuedoEnTuCuenta: async () => {
    await h.espera;
    h.contesto++;
    return h.linea;
  },
}));

const abrir = async (): Promise<void> => {
  const { abrirTuCuenta } = await import("../ingreso/cuenta");
  abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet" });
  await vi.waitFor(() => expect(document.querySelector(".in-eventos")?.hasAttribute("data-espera")).toBe(false));
  await quieta();
};
const quieta = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};
const botones = (): string[] => [...document.querySelectorAll(".in-eventos-boton button")].map((b) => b.textContent ?? "");
const linea = (): Element | null => document.querySelector(".packs-quedaron");

beforeEach(() => {
  vi.resetModules();
  for (const [k, v] of [["VITE_LLAVE", "1"], ["VITE_INGRESO_PROPIO", "1"], ["VITE_PACKS_QR", "1"], ["VITE_COMPRA_CON_DOLARES", "0"]] as const) vi.stubEnv(k, v);
  localStorage.clear();
  document.body.innerHTML = "";
  const l = document.createElement("section");
  l.className = "packs-quedaron";
  Object.assign(h, { boton: "Sumar eventos", linea: l, momento: false, quedan: 0, espera: null, contesto: 0 });
});
afterEach(() => vi.unstubAllEnvs());

describe("sin ningún evento", () => {
  it("si puede pedirlos gratis, eso queda a la vista con su línea, y el pack va al lado", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    await abrir();
    expect(botones()).toEqual(["Quiero más eventos", "Sumar eventos"]);
    expect(document.querySelector(".in-cuando")?.textContent).not.toBe("");
  });

  it("si no, el pack. Y sin packs a la venta, lo de siempre", async () => {
    await abrir();
    expect(botones()).toEqual(["Sumar eventos"]);
    document.body.innerHTML = "";
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    h.boton = null;
    await abrir();
    expect(botones()).toEqual(["Quiero más eventos", "Usar un cupón"]);
  });

  it("con eventos, el pack solo", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    h.quedan = 3;
    await abrir();
    expect(botones()).toEqual(["Sumar eventos"]);
  });
});

describe("lo que le quedó en su cuenta", () => {
  it("en el momento del sorteo no aparece, tampoco si la respuesta llega recién ahí. Y si empieza con Tu cuenta abierta, se va", async () => {
    h.espera = new Promise((r) => (h.soltar = r));
    await abrir();
    h.momento = true;
    h.soltar();
    await vi.waitFor(() => expect(h.contesto).toBe(1));
    await quieta();
    expect(linea()).toBeNull();
    const { AVISO_LEIDO } = await import("../ingreso/tecla");
    h.momento = false;
    document.dispatchEvent(new Event(AVISO_LEIDO));
    await quieta();
    expect(linea()).not.toBeNull();
    h.momento = true;
    document.dispatchEvent(new Event(AVISO_LEIDO));
    await quieta();
    expect([linea(), botones()]).toEqual([null, []]);
  });
});
