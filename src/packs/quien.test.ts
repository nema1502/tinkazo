import { beforeEach, describe, expect, it, vi } from "vitest";

/** Quién puede comprar un pack y con qué sesión se pregunta. Leerla no abre nada: la ventana de Google sale solo de un toque. */
const h = vi.hoisted(() => ({
  red: "mainnet",
  sesion: null as null | { address: string; mail?: string; propia?: boolean },
  demo: false,
  guardada: null as string | null,
  ventanas: 0,
  billetera: null as unknown,
}));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => h.demo }));
vi.mock("../ingreso/tecla", () => ({ esSesionPropia: (s: { propia?: boolean }) => s.propia === true }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ sesionGuardada: () => (h.guardada ? { sesion: h.guardada } : null), olvidarSesion: () => void (h.guardada = null) }) }));
vi.mock("../llave/estado", () => ({ cuentasDe: (_red: string, persona: string) => (persona === "tk:ana" ? [{ credentialId: "cred" }] : []) }));
vi.mock("../stellar/config", () => ({ network: { get name() { return h.red; } } }));
vi.mock("../ui/llave-sello", () => ({ accionesSinLista: () => ({}), laLlave: () => ({ contexto: { rp: { rpId: "tinkazo.app" } }, sesionConGoogle: async () => (h.ventanas++, "nueva") }) }));
vi.mock("../stellar/wallet", () => ({ activeWallet: () => h.billetera }));
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => h.sesion }));
const { quienCompra } = await import("./quien");

beforeEach(() => {
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("HTMLElement", class {});
  Object.assign(h, { red: "mainnet", sesion: { address: "tk:ana", mail: "ana@example.org", propia: true }, demo: false, guardada: "t", ventanas: 0, billetera: null });
});

describe("quién compra", () => {
  it("nadie en Prueba, en la demo, sin entrar o con una billetera propia", () => {
    expect(quienCompra()?.persona).toBe("tk:ana");
    h.red = "testnet";
    expect(quienCompra()).toBeNull();
    Object.assign(h, { red: "mainnet", demo: true });
    expect(quienCompra()).toBeNull();
    Object.assign(h, { demo: false, sesion: null });
    expect(quienCompra()).toBeNull();
    Object.assign(h, { sesion: { address: "G" }, billetera: {} });
    expect(quienCompra()).toBeNull();
  });

  it("la sesión se lee sin abrir nada, y la ventana sale solo si se pide", async () => {
    const q = quienCompra();
    expect(await q?.token()).toBe("t");
    await q?.olvidar("otra");
    expect(h.guardada).toBe("t");
    await q?.olvidar("t");
    expect([await q?.token(), h.ventanas]).toEqual([null, 0]);
    expect([await q?.token(true), h.ventanas]).toEqual(["nueva", 1]);
    await q?.olvidar("nueva");
  });

  it("si el navegador no deja guardar la sesión, la que dio recién sirve hasta que el servicio no la quiera", async () => {
    h.guardada = null;
    expect(await quienCompra()?.token(true)).toBe("nueva");
    // Cada ventana pregunta de nuevo quién es.
    const q = quienCompra();
    expect([await q?.token(), h.ventanas]).toEqual(["nueva", 1]);
    h.sesion = { address: "tk:nora", propia: true };
    expect(await quienCompra()?.token()).toBeNull();
    h.sesion = { address: "tk:ana", propia: true };
    await q?.olvidar("nueva");
    expect(await q?.token()).toBeNull();
  });

  it("si entró otra persona, no se pregunta con su sesión", async () => {
    const q = quienCompra();
    h.sesion = { address: "tk:nora", propia: true };
    expect([q?.sigue(), await q?.token(true), h.ventanas]).toEqual([false, null, 0]);
  });

  it("con la cuenta de siempre, la sesión la da esa cuenta", async () => {
    Object.assign(h, { sesion: { address: "G", mail: "ana@example.org" }, billetera: { tokenDeSesion: async () => "jwt" } });
    expect(await quienCompra()?.token()).toBe("jwt");
  });

  it("dice qué huellas suyas hay en este aparato. Con la cuenta de siempre, ninguna", async () => {
    vi.stubGlobal("location", { hostname: "localhost" });
    expect(await quienCompra()?.huellas()).toEqual({ rpId: "tinkazo.app", mias: ["cred"] });
    Object.assign(h, { sesion: { address: "G", mail: "ana@example.org" }, billetera: { tokenDeSesion: async () => "jwt" } });
    expect((await quienCompra()?.huellas())?.mias).toEqual([]);
  });
});
