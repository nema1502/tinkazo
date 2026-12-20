// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel de ganadores en el resultado con la sesión del ingreso propio (#557): esa sesión no tiene una cuenta que pague, así que no
 * ofrece Pagar premio como si la tuviera (caería a firmar afuera, sin cuenta). Dice cómo seguir, con un botón que abre la cuenta del
 * proveedor, y reconoce como suyos los pagos de sus cuentas de antes. Sin la sesión propia, como siempre.
 */

const TK = `tk:${"a".repeat(64)}`;
const G_DE_ANTES = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const GANADORA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

const h = vi.hoisted(() => ({
  sesion: null as null | { address: string; label: string },
  montado: null as null | { pagadoras: Set<string>; pagar?: unknown },
  pagarPremioEn: vi.fn(() => () => undefined),
}));

vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./pagar-premio", () => ({ pagarPremioEn: h.pagarPremioEn }));
vi.mock("./panel-ganadores", () => ({
  hayCuentas: () => true,
  montarGanadores: (caja: HTMLElement, o: { pagadoras: Set<string>; pagar?: unknown }) => {
    h.montado = o;
    caja.replaceChildren(document.createElement("ul"));
  },
}));

const rondaDeAhora = (): number => Math.floor((Date.now() / 1000 - 1_692_803_367) / 3) + 1;

/** El estado de la página del módulo de esta prueba (se reinician los módulos en cada una). */
let app: typeof import("../state").app;

beforeEach(async () => {
  vi.resetModules();
  app = (await import("../state")).app;
  (await import("../i18n")).setLang("es");
  document.body.innerHTML = '<div id="winner-box"><section class="pagos" id="pagos-box" style="display:none"></section></div>';
  vi.stubEnv("VITE_PAGOS", "1");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  h.sesion = { address: TK, label: "Tinkazo" };
  h.montado = null;
  h.pagarPremioEn.mockReset();
  h.pagarPremioEn.mockImplementation(() => () => undefined);
  app.frozen = { names: [GANADORA], listHash: "ab".repeat(32), ts: 1_793_000_000, at: "", prize: "50 USDC", round: 100, raffleId: 777n } as NonNullable<typeof app.frozen>;
  app.drawn = { beacon: { round: rondaDeAhora(), randomness: "cd".repeat(32), signature: "ef".repeat(48) }, winners: [0] };
  (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G_DE_ANTES], marcas: [] });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  app.frozen = null;
  app.drawn = null;
  (await import("../ingreso/las-de-antes")).olvidarLoDeAntes();
});

describe("pagar un premio con la sesión del ingreso propio", () => {
  it("no ofrece Pagar premio sin una cuenta que pague: dice cómo seguir, con un botón", async () => {
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    tecla.ponerAcciones({ "abrir-proveedor": abrir });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado).not.toBeNull();
    expect(h.montado?.pagar).toBeUndefined();
    expect(h.pagarPremioEn).not.toHaveBeenCalled();
    const aviso = document.querySelector('[data-pagos="sesion-propia"]');
    expect(aviso?.textContent).toContain("El premio se paga desde tu cuenta de Google.");
    const boton = aviso?.querySelector("button");
    expect(boton?.textContent).toBe("Elegir mi cuenta de Google");
    boton?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("los pagos hechos con su cuenta de antes cuentan como suyos", async () => {
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect([...(h.montado?.pagadoras ?? [])]).toContain(G_DE_ANTES);
    expect([...(h.montado?.pagadoras ?? [])]).not.toContain(TK);
  });

  it("cuando entra la cuenta que paga, el panel se vuelve a pintar con Pagar premio, sin recargar", async () => {
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeUndefined();
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
    expect(h.montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
  });

  it("con la cuenta del proveedor, Pagar premio como siempre", async () => {
    h.sesion = { address: G_DE_ANTES, label: "Google" };
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
  });
});

describe("con la cuenta de Google del proveedor guardada en el navegador, Pagar premio sin otra vuelta", () => {
  /** La fila de la ganadora, como la arma el panel. */
  const fila = { puesto: 0, cuenta: GANADORA, nombre: "GAAZ…CWN7", nota: "tinkazo 777" };
  type Manejador = (f: typeof fila, caja: HTMLElement, alTerminar: () => void, alCambiar: () => void) => void;

  it("cada fila trae Pagar premio: el toque retoma la cuenta sin ventana y abre el pago ahí mismo", async () => {
    const real = vi.fn();
    h.pagarPremioEn.mockImplementation(() => real);
    const retomar = vi.fn(async (esSuya: (g: string) => boolean) => {
      // Al retomarla, la página avisa que cambió la sesión: el panel no se vuelve a armar encima del pago que se abre.
      h.sesion = { address: G_DE_ANTES, label: "Google" };
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: G_DE_ANTES }));
      return esSuya(G_DE_ANTES) ? G_DE_ANTES : null;
    });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const montado = h.montado;
    expect(montado?.pagar).toBeTypeOf("function");
    expect(document.querySelector('[data-pagos="sesion-propia"]')).toBeNull();
    const caja = document.createElement("div");
    (montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(real).toHaveBeenCalledTimes(1));
    expect(retomar).toHaveBeenCalledTimes(1);
    expect(real.mock.calls[0]?.[0]).toBe(fila);
    expect(real.mock.calls[0]?.[1]).toBe(caja);
    expect(h.montado).toBe(montado);
    expect([...(montado?.pagadoras ?? [])]).toContain(G_DE_ANTES);
    // El toque siguiente ya va directo al pago, sin retomar otra vez.
    (montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(real).toHaveBeenCalledTimes(2);
    expect(retomar).toHaveBeenCalledTimes(1);
  });

  it("solo se retoma una cuenta de antes de quien está adentro: con otra, la fila dice cómo seguir, con su botón", async () => {
    const otra = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
    const retomar = vi.fn(async (esSuya: (g: string) => boolean) => (esSuya(otra) ? otra : null));
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    tecla.ponerAcciones({ "abrir-proveedor": abrir });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(caja.querySelector("button")).not.toBeNull());
    expect(h.pagarPremioEn).not.toHaveBeenCalled();
    expect(caja.textContent).toContain("El premio se paga desde tu cuenta de Google.");
    caja.querySelector("button")?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("mientras se retoma, la fila lo dice y otro toque no retoma dos veces", async () => {
    let soltar: (g: string | null) => void = () => undefined;
    const retomar = vi.fn(() => new Promise<string | null>((r) => (soltar = r)));
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    const caja = document.createElement("div");
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(caja.textContent).toContain("Un momento");
    expect(caja.querySelector('[role="status"]')).not.toBeNull();
    (h.montado?.pagar as Manejador)(fila, caja, () => undefined, () => undefined);
    expect(retomar).toHaveBeenCalledTimes(1);
    soltar(null);
    await vi.waitFor(() => expect(caja.querySelector("button")).not.toBeNull());
  });

  it("sin cuentas de antes no hay cuenta guardada que sea suya: el panel sin Pagar premio, con su línea", async () => {
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [], marcas: [] });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => true, retomar: async () => G_DE_ANTES });
    (await import("./pagos-resultado")).mostrarPagosDelResultado();
    expect(h.montado?.pagar).toBeUndefined();
    expect(document.querySelector('[data-pagos="sesion-propia"]')).not.toBeNull();
  });
});
