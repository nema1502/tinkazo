// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { almacenEnMemoria } from "./pollar-falso";

/**
 * Salir (#655, `pollar-guardado.ts`) busca la sesión del kit del proveedor en el almacén del navegador por su forma: la fila
 * `pollar:<huella>:session` con `clientSessionId` adentro, y su `pollar:<huella>:walletType`. Las demás pruebas usan filas armadas a
 * mano y un kit simulado. Esta arma el kit instalado de verdad, sin red, y mira qué claves lee y qué sesión retoma: si una versión nueva
 * cambia esa forma, falla acá, y no en una compu compartida donde Salir diría que cerró una cuenta que sigue abierta.
 */

const CUENTA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

/** Una sesión que el kit acepta, con una billetera externa, así también lee la fila de su tipo. */
const sesionValida = (id: string): string =>
  JSON.stringify({
    clientSessionId: id,
    userId: null,
    status: "AUTHENTICATED",
    token: { accessToken: "a", refreshToken: "r", expiresAt: Math.floor(Date.now() / 1000) + 3_600 },
    user: { ready: true },
    wallet: { type: "external", address: CUENTA },
  });

/** Un almacén para el kit que anota qué claves lee. */
function almacenQueAnota(): { leidas: string[]; filas: Map<string, string>; get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; remove(k: string): Promise<void> } {
  const filas = new Map<string, string>();
  const leidas: string[] = [];
  return {
    leidas,
    filas,
    get: async (k) => {
      leidas.push(k);
      return filas.get(k) ?? null;
    },
    set: async (k, v) => void filas.set(k, v),
    remove: async (k) => void filas.delete(k),
  };
}

type Cliente = { ready(): Promise<void>; destroy(): void; getAuthState(): { session?: { clientSessionId?: string } | null } };
type Clase = new (config: Record<string, unknown>) => Cliente;

beforeEach(() => {
  vi.stubGlobal("localStorage", almacenEnMemoria());
  // Nada sale a la red: el kit, al retomar, pregunta al proveedor, y acá nunca contesta.
  vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("la forma en que el kit instalado guarda su sesión", () => {
  it("es la que busca Salir: la fila de la sesión con su número, y la de su tipo", async () => {
    const { PollarClient } = (await import("@pollar/core")) as unknown as { PollarClient: Clase };
    const config = { apiKey: "pub_de_prueba", baseUrl: "http://127.0.0.1:9", logLevel: "silent" };
    const almacen = almacenQueAnota();
    const primero = new PollarClient({ ...config, storage: almacen });
    await primero.ready();
    primero.destroy();
    const fila = almacen.leidas.find((k) => k.endsWith(":session"));
    expect(fila).toMatch(/^pollar:[^:]+:session$/);
    const g = await import("./pollar-guardado");
    // Con una sesión guardada en esa fila, el kit la retoma y su número es el `clientSessionId` que lee Salir.
    almacen.filas.set(fila!, sesionValida("de-ana"));
    const segundo = new PollarClient({ ...config, storage: almacen });
    try {
      await segundo.ready();
      expect(segundo.getAuthState().session?.clientSessionId).toBe("de-ana");
    } finally {
      segundo.destroy();
    }
    const tipo = almacen.leidas.find((k) => k.endsWith(":walletType"));
    expect(tipo).toBe(`${fila!.slice(0, -":session".length)}:walletType`);
    // Lo que guardó el kit, en el almacén del navegador: Salir lo encuentra, dice qué sesión era y lo borra entero.
    localStorage.setItem(fila!, sesionValida("de-ana"));
    localStorage.setItem(tipo!, "freighter");
    expect(g.anotarSalirPendiente()).toEqual(["de-ana"]);
    expect(g.borrarLoDelProveedorGuardado().map((b) => b.id)).toEqual(["de-ana"]);
    expect(localStorage.getItem(fila!)).toBeNull();
    expect(localStorage.getItem(tipo!)).toBeNull();
  });
});
