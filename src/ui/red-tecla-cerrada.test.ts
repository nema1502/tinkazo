// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";

/**
 * La tecla de sellar con la cuenta del proveedor de quien ya salió en otra pestaña (#718), y la red que se mira sola un momento después de
 * tocar la lista: si la red anda bien, la tecla no vuelve a decir Sellar. Su toque guarda el sorteo anterior, y una tecla que dice una cosa
 * y hace otra engaña. La red y la cuenta son de mentira, como en `red-tecla-vuelve.test.ts`.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

const h = vi.hoisted(() => ({ medidas: 0 }));

vi.mock("./wallet-ui", () => ({ canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" }) }));
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ verError: () => undefined }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => false }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => false, redPrincipalConPollar: () => false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null, xlmBalance: async () => 0 }));
vi.mock("../stellar/chequeo-red", async (orig) => {
  const real = await orig<typeof import("../stellar/chequeo-red")>();
  const verde: Diagnostico = {
    nivel: "verde",
    caso: null,
    casos: [],
    red: "testnet",
    rpc: null,
    pagador: "propio",
    costoXlm: 0.2,
    rojoXlm: 1,
    ms: 300,
    ledger: 1,
    protocolo: 29,
    inclusionP90: 100,
    saldoXlm: 100,
    restaurar: false,
    sinInternet: false,
    sinChequeo: false,
    motivo: "x",
    hora: 0,
  };
  return { ...real, chequearRed: async () => {
      h.medidas++;
      return { ...verde, hora: Date.now() };
    },
  };
});
// El sello de muestra del chequeo: no hace falta, la red es de mentira.
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => CUENTA, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("../stellar/rpc-red", () => ({ rpcRed: () => ({ actual: () => "https://rpc", lista: () => ["https://rpc"], cambiar: () => undefined }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));

const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

let r: typeof import("./red");
const sellar = vi.fn(async () => undefined);

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML =
    '<button id="btn-freeze">Sellar la lista</button><aside id="red-estado" style="display:none"></aside><div id="red-fila"></div><button id="btn-red"><span id="btn-red-txt"></span></button><div id="names"></div><aside id="grab-anterior"><button>Guardarlo ahora</button></aside>';
  h.medidas = 0;
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  Element.prototype.scrollIntoView = () => undefined;
  r = await import("./red");
  sellar.mockClear();
  r.iniciarRed({ sellar });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("la red en verde no la devuelve a Sellar: sigue diciendo lo que hace su toque", async () => {
  const { taparLaCuenta } = await import("./cuenta-tapada");
  const { esperaGuardarse, ponerBotonQueGuarda, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
  const { textoDelIngreso } = await import("../ingreso/textos");
  const { pintarLaTeclaCerrada } = await import("./tecla-cerrada");
  const guardarlo = vi.fn();
  document.querySelector("#grab-anterior button")?.addEventListener("click", guardarlo);
  ponerBotonQueGuarda(() => document.querySelector<HTMLElement>("#grab-anterior button"));
  esperaGuardarse(7n, CUENTA);
  taparLaCuenta(true);
  pintarLaTeclaCerrada(boton(), CUENTA, "es");
  const pintada = vi.fn();
  new MutationObserver(pintada).observe(boton(), { childList: true });
  document.getElementById("names")?.replaceChildren(document.createElement("span"), document.createElement("span"));
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
  // La red se miró y ya pintó lo suyo.
  await vi.waitFor(() => expect(h.medidas).toBeGreaterThan(0), { timeout: 8000, interval: 20 });
  await vi.waitFor(() => expect(pintada).toHaveBeenCalled(), { timeout: 8000, interval: 20 });
  expect(document.getElementById("red-estado")?.style.display).toBe("none");
  expect(boton().textContent).toBe(textoDelIngreso("inTeclaGuardarAnterior", "es"));
  expect(document.getElementById("cuenta-cerrada-linea")?.textContent).toBe(textoDelIngreso("inCerradaGuardar", "es"));
  boton().click();
  expect(guardarlo).toHaveBeenCalledTimes(1);
  // Sin la cuenta tapada, la red pinta la tecla de siempre.
  yaNoEsperaGuardarse(7n);
  taparLaCuenta(false);
  r.limpiarRed();
  expect(boton().textContent).not.toBe(textoDelIngreso("inTeclaGuardarAnterior", "es"));
  expect(document.getElementById("cuenta-cerrada-linea")).toBeNull();
});
