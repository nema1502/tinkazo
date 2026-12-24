// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResultadoDeRecarga } from "./saldo-de-prueba";

/**
 * La caja de fondos de `wallet-ui.ts`, con la página de verdad y la carga de mentira (#703): qué contesta el botón Cargar saldo
 * en cada final, también con la lista sellada, y que la caja entera se vuelve a pintar recién cuando termina el momento del
 * sorteo (docs/ux.md, principio 9). La red y la billetera son de mentira.
 */

const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";

const h = vi.hoisted(() => ({
  saldo: 0,
  activa: null as unknown,
  cargar: vi.fn(),
  final: vi.fn(),
  enCamino: false,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, anchoringAvailable: true, network: { ...o.network, name: "testnet", contractId: "CREAL", networkPassphrase: "Test SDF Network ; September 2015" } };
});
vi.mock("../stellar/pollar-config", async (orig) => ({ ...(await orig<typeof import("../stellar/pollar-config")>()), hasPollarKey: () => false }));
vi.mock("../stellar/wallet-lite", () => ({
  freighterWallet: { kind: "external", label: "Varial", restore: async () => DIR, networkPassphrase: async () => "Test SDF Network ; September 2015", disconnect: async () => undefined },
  freighterAllowed: async () => true,
  freighterInstalled: async () => true,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: (w: unknown) => void (h.activa = w),
  activeWallet: () => h.activa,
  xlmBalance: async () => h.saldo,
}));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarConfigured: () => false,
  submitsItself: () => false,
  precargarSdk: () => undefined,
  pollarWallet: { hayMarca: () => false, restore: async () => null },
}));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", tomarEntrada: () => undefined }));
vi.mock("./saldo-de-prueba", () => ({
  TOPE_DE_LA_RECARGA_MS: 45_000,
  recargasDePrueba: { cargar: (...a: unknown[]) => h.cargar(...a), final: (...a: unknown[]) => h.final(...a), enCamino: () => h.enCamino },
  recargaDeLaCuenta: () => ({}),
}));

let ui: typeof import("./wallet-ui");
let t: (k: string) => string;
let app: typeof import("../state")["app"];
const caja = (): HTMLElement => document.getElementById("fund-box") as HTMLElement;
const boton = (): HTMLButtonElement => caja().querySelector("button.solid") as HTMLButtonElement;
const visible = (): boolean => caja().style.display === "block";
/** Con el reloj de mentira, cada vuelta de la espera lo mueve un milisegundo. */
const pronto = (f: () => void) => vi.waitFor(f, { timeout: 5_000, interval: 1 });

/** Lo que cada página de prueba deja oyendo en el documento: se saca al terminar, así una página vieja no pinta la caja de la siguiente. */
const oyentes: Array<[string, EventListenerOrEventListenerObject]> = [];

beforeEach(async () => {
  vi.resetModules();
  const agregar = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation(((tipo: string, oyente: EventListenerOrEventListenerObject, opciones?: boolean | AddEventListenerOptions) => {
    oyentes.push([tipo, oyente]);
    agregar(tipo, oyente, opciones);
  }) as typeof document.addEventListener);
  h.saldo = 0;
  h.activa = null;
  h.enCamino = false;
  h.cargar.mockReset();
  h.final.mockReset().mockReturnValue(null);
  localStorage.clear();
  localStorage.setItem("tinkazo.session.kind.testnet", "freighter");
  // Lo que la página prepara con el "load" no es de estas pruebas.
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  document.body.innerHTML = `<div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box" style="display:none"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>`;
  ui = await import("./wallet-ui");
  ({ t } = await import("../i18n"));
  ({ app } = await import("../state"));
  ui.initWalletUI();
  await vi.waitFor(() => expect(visible()).toBe(true), { timeout: 20_000 });
  // Al retomar la sesión la página se pinta más de una vez, y cada una lee el saldo y arma la caja de nuevo. Se espera a la última:
  // si llegara después del toque, el botón que mira la prueba sería otro.
  await vi.waitFor(() => expect(ui.estadoDeLaCuenta().estado).not.toBe("retomando"), { timeout: 20_000 });
  let antes: Element | null;
  do {
    antes = boton();
    await vi.dynamicImportSettled();
    await new Promise((listo) => setTimeout(listo, 20));
  } while (boton() !== antes);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  app.frozen = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const [tipo, oyente] of oyentes.splice(0)) document.removeEventListener(tipo, oyente);
});

/** Toca Cargar saldo y espera la respuesta en el mismo botón. */
async function tocar(resultado: ResultadoDeRecarga, dice: string): Promise<HTMLButtonElement> {
  h.cargar.mockResolvedValue(resultado);
  const b = boton();
  expect(b.textContent).toBe(t("fundGet"));
  b.click();
  expect(b.textContent).toBe(t("fundWorking"));
  expect(b.disabled).toBe(true);
  await pronto(() => expect(b.textContent).toBe(t(dice)));
  return b;
}

describe("la respuesta de la caja de fondos", () => {
  it("cargó: lo dice, y a los segundos la caja se va porque la cuenta ya tiene saldo", async () => {
    const b = await tocar("recargada", "fundDone");
    expect(b.disabled).toBe(true);
    expect(h.cargar).toHaveBeenCalledTimes(1);
    expect(h.cargar.mock.calls[0]?.[0]).toBe(DIR);
    h.saldo = 5_000;
    await vi.advanceTimersByTimeAsync(2_500);
    await pronto(() => expect(visible()).toBe(false));
  });

  it("no se pudo: lo dice y el botón queda para probar de nuevo, sin volver a pintar nada", async () => {
    const b = await tocar("no-se-pudo", "fundFailed");
    expect(b.disabled).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(boton()).toBe(b);
    // El segundo toque vuelve a pedir la carga.
    b.click();
    await pronto(() => expect(h.cargar).toHaveBeenCalledTimes(2));
  });

  it("en camino: lo dice, el botón queda prendido, y a los diez segundos la caja se vuelve a mirar", async () => {
    const b = await tocar("en-camino", "fundStill");
    expect(b.disabled).toBe(false);
    h.enCamino = true;
    await vi.advanceTimersByTimeAsync(9_000);
    expect(boton()).toBe(b);
    await vi.advanceTimersByTimeAsync(1_500);
    await pronto(() => expect(b.isConnected).toBe(false));
    // La caja nueva dice que la carga sigue en camino, y su botón sirve para ver si llegó (#703).
    await pronto(() => expect(boton().textContent).toBe(t("fundStill")));
    expect(boton().disabled).toBe(false);
    boton().click();
    await pronto(() => expect(h.cargar).toHaveBeenCalledTimes(2));
  });

  it("si para cuando se vuelve a mirar la carga ya no puede llegar, el botón ofrece pedirla de nuevo", async () => {
    const b = await tocar("en-camino", "fundStill");
    await vi.advanceTimersByTimeAsync(10_500);
    await pronto(() => expect(b.isConnected).toBe(false));
    await vi.advanceTimersByTimeAsync(50);
    expect(boton().textContent).toBe(t("fundGet"));
  });

  it("un segundo toque mientras carga no pide otra", async () => {
    h.cargar.mockImplementation(() => new Promise(() => undefined));
    const b = boton();
    b.click();
    b.disabled = false;
    b.click();
    await pronto(() => expect(h.cargar).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(100);
    expect(h.cargar).toHaveBeenCalledTimes(1);
  });
});

describe("con la lista sellada", () => {
  it.each([
    ["recargada", "fundDone"],
    ["en-camino", "fundStill"],
    ["no-se-pudo", "fundFailed"],
  ] as const)("contesta en el mismo botón (%s) y no vuelve a pintar la caja hasta que termina el momento", async (resultado, dice) => {
    app.frozen = {} as NonNullable<typeof app.frozen>;
    const b = await tocar(resultado, dice);
    h.saldo = 5_000;
    await vi.advanceTimersByTimeAsync(120_000);
    // La misma caja con el mismo botón: nada nuevo a la vista.
    expect(boton()).toBe(b);
    expect(b.textContent).toBe(t(dice));
    app.frozen = null;
    await vi.advanceTimersByTimeAsync(6_000);
    if (resultado === "no-se-pudo") {
      // No había nada que volver a mirar: el fallo ya está dicho, con su botón.
      expect(boton()).toBe(b);
      return;
    }
    await pronto(() => expect(visible()).toBe(false));
  });

  it("si la caja se cierra antes, no queda nada esperando para volver a pintarla", async () => {
    app.frozen = {} as NonNullable<typeof app.frozen>;
    await tocar("en-camino", "fundStill");
    // Pasada la espera, queda mirando cada tanto si terminó el momento.
    await vi.advanceTimersByTimeAsync(11_000);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    h.saldo = 5_000;
    const { onLangChange: _, setLang } = await import("../i18n");
    // Cualquier otra pintada de la página ve el saldo y cierra la caja.
    setLang("en");
    await pronto(() => expect(visible()).toBe(false));
    const quedan = vi.getTimerCount();
    h.saldo = 0;
    app.frozen = null;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(visible()).toBe(false);
    expect(quedan).toBe(0);
    setLang("es");
  });
});

describe("en la pantalla del mundo", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView ??= () => undefined;
    // El mundo se arma después de que la sesión volvió: la caja ya estaba pintada.
    document.body.setAttribute("data-mundo-vivo", "");
  });
  afterEach(() => document.body.removeAttribute("data-mundo-vivo"));

  it("la que sale sola no se ve: la tecla carga la cuenta de Prueba antes del toque", async () => {
    expect(caja().classList.contains("sola")).toBe(true);
    expect(readFileSync(join(process.cwd(), "src/ui/mundo/mundo.css"), "utf8")).toMatch(/body\[data-mundo-vivo\] [^{]*#fund-box\.sola \{ display: none !important; \}/);
    // Volver a pintar la página no la muestra.
    const { setLang } = await import("../i18n");
    setLang("en");
    setLang("es");
    await vi.advanceTimersByTimeAsync(50);
    expect(caja().classList.contains("sola")).toBe(true);
  });

  it("si la carga falló al sortear, dice qué pasa y deja pedirla de nuevo, sin la dirección ni otros sitios", async () => {
    document.dispatchEvent(new Event("tinkazo:sin-fondos"));
    await pronto(() => expect(caja().classList.contains("sola")).toBe(false));
    expect(visible()).toBe(true);
    expect([...caja().children].map((e) => e.textContent)).toEqual([t("fundTitle"), t("fundBodyCorta"), t("fundGet")]);
    expect(caja().querySelector("a, code")).toBeNull();
    const b = await tocar("no-se-pudo", "fundFailed");
    expect(b.disabled).toBe(false);
    // Sigue a la vista aunque la página se vuelva a pintar, y se va cuando la cuenta ya tiene saldo.
    const { setLang } = await import("../i18n");
    setLang("en");
    await pronto(() => expect(caja().querySelector("h3")?.textContent).toBe(t("fundTitle")));
    expect([visible(), caja().classList.contains("sola")]).toEqual([true, false]);
    h.saldo = 5_000;
    setLang("es");
    await pronto(() => expect(visible()).toBe(false));
  });
});

it("si quien está en la página ya salió en otra pestaña, la caja con su dirección se va al taparse la cuenta, y no vuelve", async () => {
  const { taparLaCuenta } = await import("./cuenta-tapada");
  expect(caja().textContent).toContain(DIR);
  taparLaCuenta(true);
  expect(visible()).toBe(false);
  document.dispatchEvent(new Event("tinkazo:sin-fondos"));
  await vi.advanceTimersByTimeAsync(50);
  expect(visible()).toBe(false);
  // Tampoco si la página se vuelve a pintar.
  const { setLang } = await import("../i18n");
  setLang("en");
  setLang("es");
  await vi.advanceTimersByTimeAsync(50);
  expect(visible()).toBe(false);
});
