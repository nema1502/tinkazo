// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RPC_LISTAS } from "../stellar/config";
import { type RpcDeMentira, redFalsa } from "../stellar/rpc-falso";
import { abrirGuardia } from "./ayuda-de-pruebas-momento";

/**
 * La guardia del momento con la revisión de la red de verdad (`red.ts`), sin reemplazarla (#634): el toque de Sellar con
 * una cuenta de Google en Prueba a la que la red no le contestó el saldo. El aviso amarillo con "Cargar saldo de prueba"
 * ya está a la vista antes del toque; después del toque no aparece nada nuevo, ni una carga ni otro botón.
 *
 * La red de mentira y el chequeo son los de verdad (`redFalsa` y `chequeo-red.ts`). El sello de muestra que arma el SDK
 * para simular, la billetera, el portero y la sesión son de mentira, como en `red-oficial.test.ts`: sin ellos, en jsdom
 * se bajaba el SDK entero y el aviso no llegaba a salir.
 */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const SDF = RPC_LISTAS.testnet[0] as string;
const ANKR = RPC_LISTAS.testnet[1] as string;

const h = vi.hoisted(() => ({
  wallet: null as null | Record<string, unknown>,
  xlmBalance: vi.fn(),
  fund: vi.fn(),
  existe: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return { ...real, network: { ...real.network, name: "testnet", friendbotUrl: "https://friendbot.stellar.org" } };
});
vi.mock("./wallet-ui", () => ({ canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: DIR, label: "Google" }) }));
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ verError: () => undefined }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => true, grifoApagado: false, hayAyudaDeFondos: () => true }));
// El sello de muestra del chequeo no hace falta: la simulación es de mentira.
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => DIR, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: (w: { submitsItself?: unknown } | null) => !!w && w.submitsItself === true }));
// Sin portero configurado: rige Pollar, como en Prueba.
vi.mock("../stellar/patrocinador", async (orig) => {
  const real = await orig<typeof import("../stellar/patrocinador")>();
  return { ...real, estadoDelPatrocinio: async () => ({ rige: "pollar", configurado: false }) };
});
vi.mock("../stellar/wallet-lite", () => ({
  activeWallet: () => h.wallet,
  xlmBalance: h.xlmBalance,
  fundWithFriendbot: h.fund,
  cuentaExiste: h.existe,
}));

let falsa: ReturnType<typeof redFalsa>;

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML =
    '<button id="btn-freeze" data-i="freeze">Sellar la lista</button><aside id="red-estado" style="display:none"></aside>' +
    '<div id="red-fila"></div><button id="btn-red"><span id="btn-red-txt"></span></button>' +
    '<div id="names"><li>Ana</li><li>Beto</li></div>';
  Element.prototype.scrollIntoView = () => undefined;
  localStorage.clear();
  sessionStorage.clear();
  h.wallet = { address: DIR, kind: "pollar", submitsItself: true };
  h.xlmBalance.mockReset().mockResolvedValue(-1);
  h.fund.mockReset().mockResolvedValue(undefined);
  h.existe.mockReset().mockResolvedValue(true);
  falsa = redFalsa({ [SDF]: {}, [ANKR]: {} } as Record<string, RpcDeMentira>, Date.now);
  vi.stubGlobal("fetch", falsa.fetch);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la guardia del momento recorre la revisión de la red de verdad", () => {
  it("con el aviso de saldo ya a la vista, el toque no pinta nada nuevo ni carga saldo", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const i18n = await import("../i18n");
    i18n.setLang("es");
    const r = await import("./red");
    const sellar = vi.fn(async () => undefined);
    r.iniciarRed({ sellar });
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: DIR }));
    await vi.advanceTimersByTimeAsync(900);
    const caja = document.getElementById("red-estado");
    await vi.waitFor(() => {
      const botones = [...(caja?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
      expect(botones).toContain("Cargar saldo de prueba");
      // Es la primera prueba del archivo: la revisión baja sus módulos en frío, y con la máquina lenta pasa el segundo de siempre.
    }, { timeout: 20_000 });
    const boton = [...(caja?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Cargar saldo de prueba");
    expect(boton).toBeDefined();
    expect(h.fund).not.toHaveBeenCalled();
    const textoDeLaCaja = caja?.textContent;
    const guardia = abrirGuardia({ teclas: true });
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    try {
      expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(true);
    } finally {
      marcarTocoSellar(false);
    }
    const apariciones = guardia.soltar();
    expect(apariciones.filter((a) => a.que === "dialogo" || a.que === "oferta" || a.que === "pregunta")).toEqual([]);
    expect(h.fund).not.toHaveBeenCalled();
    expect(caja?.textContent).toBe(textoDeLaCaja);
    // El panel y su botón son los mismos nodos: no se volvió a pintar.
    expect(boton?.isConnected).toBe(true);
    expect([...(caja?.querySelectorAll("button") ?? [])]).toContain(boton);
  });

  it("con la caja vacía antes del toque, un aviso de saldo que no se veía no se pinta y deja seguir, y sin el toque sí se pinta", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const i18n = await import("../i18n");
    i18n.setLang("es");
    const r = await import("./red");
    r.iniciarRed({ sellar: vi.fn(async () => undefined) });
    // La revisión de antes del toque ya no supo el saldo, pero la caja todavía no se pintó.
    const { recargasDePrueba, recargaDeLaCuenta } = await import("./saldo-de-prueba");
    await recargasDePrueba.pedir(DIR, 3, recargaDeLaCuenta(DIR, false));
    const caja = document.getElementById("red-estado");
    expect(caja?.style.display).toBe("none");
    const guardia = abrirGuardia({ teclas: true });
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    try {
      expect(await r.chequearAntesDeSellar()).toBe(true);
    } finally {
      marcarTocoSellar(false);
    }
    const apariciones = guardia.soltar();
    expect(apariciones.filter((a) => a.que === "dialogo" || a.que === "oferta")).toEqual([]);
    expect(caja?.style.display).toBe("none");
    expect(caja?.querySelectorAll("button").length).toBe(0);
    expect(h.fund).not.toHaveBeenCalled();
    // Con lo mismo que se sabía, fuera del toque el aviso sí sale: lo que lo calló fue el momento, no que no hubiera aviso.
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: DIR }));
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(() => expect([...(caja?.querySelectorAll("button") ?? [])].map((b) => b.textContent)).toContain("Cargar saldo de prueba"));
  });
});
