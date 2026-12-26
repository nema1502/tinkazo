// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormasDeEntrar } from "../ingreso/escena/ventana";

/**
 * Entrar con el código del correo guarda quién es (#861): `wallet-ui.ts` de verdad, con un proveedor de cuentas que acepta el código y la
 * ventana de mentira, que solo entrega las formas de entrar. Los reemplazos valen para todo el archivo: puestos y sacados en cada prueba, un
 * `import()` que quedaba en camino traía el módulo de verdad a la prueba siguiente.
 */

const CUENTA = `G${"A".repeat(55)}`;
const h = vi.hoisted(() => ({ red: "mainnet" as "testnet" | "mainnet", formas: null as unknown, opciones: null as { guarda?: boolean } | null, guardar: vi.fn(), seguir: vi.fn(), vuelve: null as string | null, token: vi.fn(async () => "tok") }));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, anchoringAvailable: true, get network() { return { ...o.network, name: h.red, contractId: "CREAL", networkPassphrase: h.red }; } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  freighterInstalled: async () => false,
  freighterAllowed: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: () => undefined,
  activeWallet: () => null,
  xlmBalance: async () => 10,
}));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarConfigured: () => true,
  submitsItself: () => true,
  pollarWallet: { kind: "external", label: "Email", networkPassphrase: async () => h.red, restore: async () => h.vuelve, hayMarca: () => h.vuelve !== null, profile: () => ({ name: "Ana", mail: "ana@example.org" }), verifyEmailCode: async () => CUENTA, connect: async () => CUENTA, disconnect: async () => undefined, tokenDeSesion: h.token },
}));
vi.mock("../ingreso/escena/ventana", () => ({ abrirEntrada: (o: { formas: unknown; guarda?: boolean }) => ((h.opciones = o), (h.formas = o.formas), { cerrar: () => undefined }) }));
vi.mock("../ingreso/contacto", () => ({ loLeido: (v: unknown) => v && { version: "1", v }, guardarAlEntrar: h.guardar, seguirGuardando: h.seguir }));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", marcarEntrada: () => undefined, tomarEntrada: () => undefined }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "prueba.apps.example.org");
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  localStorage.clear();
  sessionStorage.clear();
  h.formas = h.opciones = null;
  h.token.mockClear();
  h.vuelve = null;
  h.seguir.mockReset().mockResolvedValue(null);
  h.guardar.mockReset().mockImplementation(async (_cuenta: string, _leido: unknown, token: () => Promise<string | null>) => void (await token()));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
    '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Entra con un código bueno, o con el Google del proveedor. `leido`: lo que se vio en la ventana. */
async function entrar(red: "testnet" | "mainnet", leido: { novedades: boolean } | null, conGoogle = false): Promise<unknown> {
  h.red = red;
  const ui = await import("./wallet-ui");
  await ui.openPicker({ cuenta: "proveedor" });
  const formas = h.formas as FormasDeEntrar | null, m = { cerrar: () => undefined, sigue: () => true, sePuedeCancelar: () => undefined, leido: () => leido };
  return conGoogle ? formas?.google?.(m) : formas?.correo?.verificar("123456", m);
}

describe("al entrar con el código del correo", () => {
  it("ya adentro, manda lo que leyó con el token de su sesión", async () => {
    expect(await entrar("mainnet", { novedades: true })).toBe("entro");
    await vi.waitFor(() => expect(h.token).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(h.guardar.mock.calls.map(([cuenta, leido]) => [cuenta, leido])).toEqual([[CUENTA, { version: "1", v: { novedades: true } }]]);
  });

  it.each([["mainnet", null], ["testnet", { novedades: true }]] as const)("si no lo leyó, o en Prueba, no se guarda nada (%s)", async (red, leido) => {
    expect(await entrar(red, leido)).toBe("entro");
    // El mismo `import()` que haría para guardar: si lo hubiera pedido, ya habría llegado.
    await import("../ingreso/contacto");
    await new Promise((listo) => setTimeout(listo, 0));
    expect(h.guardar).not.toHaveBeenCalled();
  });
});

describe("la ventana que abre la cuenta del proveedor", () => {
  it("dice que se guarda y ofrece las novedades, y con su Google también se guarda", async () => {
    expect(await entrar("mainnet", { novedades: true }, true)).toBe("entro");
    expect(h.opciones?.guarda).toBe(true);
    await vi.waitFor(() => expect(h.guardar.mock.calls.map(([cuenta, leido]) => [cuenta, leido])).toEqual([[CUENTA, { version: "1", v: { novedades: true } }]]), { timeout: 5000 });
  });

  it("no lo dice en Prueba, ni a quien viene por su premio, que no organiza nada", async () => {
    await entrar("testnet", null);
    expect(h.opciones?.guarda).toBe(false);
    vi.resetModules();
    const { marcarPremio } = await import("../campana/invitada");
    marcarPremio(sessionStorage, Date.now());
    await entrar("mainnet", null);
    expect(h.opciones?.guarda).toBe(false);
  });
});

it("al salir no queda en el navegador nada de lo suyo, y al entrar con otra cuenta sí sigue pendiente", async () => {
  await entrar("mainnet", null);
  const ui = await import("./wallet-ui"), claves = ["tinkazo.por-guardar", "tinkazo.novedades"], quedan = () => claves.map((k) => localStorage.getItem(k));
  for (const k of claves) localStorage.setItem(k, "1");
  await ui.cerrarSesion({ paraCambiar: true });
  expect(quedan()).toEqual(["1", "1"]);
  await ui.cerrarSesion();
  expect(quedan()).toEqual([null, null]);
});

describe("al volver con la sesión", () => {
  /** Abre la página con la sesión del código guardada. */
  async function volver(cuenta: string): Promise<void> {
    h.red = "mainnet";
    h.vuelve = CUENTA;
    localStorage.setItem("tinkazo.session.mainnet", "google");
    const { dejarPorGuardar } = await import("../ingreso/por-guardar");
    dejarPorGuardar(cuenta, { version: "1", idioma: "es", aparato: "compu", novedades: true });
    const ui = await import("./wallet-ui");
    ui.initWalletUI();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(CUENTA), { timeout: 5000 });
  }

  it("si la página se cerró antes de que el servicio contestara, se manda con su sesión", async () => {
    await volver(CUENTA);
    await vi.waitFor(() => expect(h.seguir).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(h.seguir.mock.calls[0]?.[0]).toBe(CUENTA);
    await expect((h.seguir.mock.calls[0]?.[1] as () => Promise<string | null>)()).resolves.toBe("tok");
  });

  it("lo que dejó otra cuenta no se manda con esta", async () => {
    await volver(`G${"B".repeat(55)}`);
    await import("../ingreso/contacto");
    await new Promise((listo) => setTimeout(listo, 0));
    expect(h.seguir).not.toHaveBeenCalled();
  });
});
