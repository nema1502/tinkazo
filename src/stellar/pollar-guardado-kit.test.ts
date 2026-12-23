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
const sesionValida = (id: string, renovacion = "r"): string =>
  JSON.stringify({
    clientSessionId: id,
    userId: null,
    status: "AUTHENTICATED",
    token: { accessToken: "a", refreshToken: renovacion, expiresAt: Math.floor(Date.now() / 1000) + 3_600 },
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

describe("un cliente del kit apartado de lo guardado (#718)", () => {
  type PorDentro = Cliente & { apiKeyHash: string; _session: unknown; _sessionGeneration: number; _persistSession(gen: number, s: unknown): Promise<boolean> };

  /** El kit de una pestaña con la cuenta de Ana abierta, con el almacén del navegador, como en el sitio. */
  async function conLaCuentaDeAna(): Promise<{ kit: PorDentro; fila: string; id: () => string | undefined; enOtraPestana: (valor: string | null) => Promise<void> }> {
    const { PollarClient } = (await import("@pollar/core")) as unknown as { PollarClient: Clase };
    const config = { apiKey: "pub_de_prueba", baseUrl: "http://127.0.0.1:9", logLevel: "silent" };
    const primero = new PollarClient(config) as PorDentro;
    await primero.ready();
    const fila = `pollar:${primero.apiKeyHash}:session`;
    primero.destroy();
    localStorage.setItem(fila, sesionValida("de-ana"));
    const kit = new PollarClient(config) as PorDentro;
    await kit.ready();
    return {
      kit,
      fila,
      id: () => kit.getAuthState().session?.clientSessionId,
      enOtraPestana: async (valor) => {
        if (valor === null) localStorage.removeItem(fila);
        else localStorage.setItem(fila, valor);
        window.dispatchEvent(new StorageEvent("storage", { key: fila, newValue: valor }));
        await new Promise((r) => setTimeout(r, 20));
      },
    };
  }

  it("sin apartar, toma la cuenta de quien entra en otra pestaña: por eso hace falta", async () => {
    const { kit, id, enOtraPestana } = await conLaCuentaDeAna();
    try {
      expect(id()).toBe("de-ana");
      await enOtraPestana(sesionValida("de-beto"));
      expect(id()).toBe("de-beto");
    } finally {
      kit.destroy();
    }
  });

  it("apartado, sigue con la suya, y al guardar una renovación no pisa la de quien entró", async () => {
    const { apartarElCliente, cerrarLoApartado } = await import("./pollar-guardado");
    const { kit, fila, id, enOtraPestana } = await conLaCuentaDeAna();
    try {
      apartarElCliente(kit);
      await enOtraPestana(null);
      expect(id()).toBe("de-ana");
      const deBeto = sesionValida("de-beto");
      await enOtraPestana(deBeto);
      expect(id()).toBe("de-ana");
      await kit._persistSession(kit._sessionGeneration, kit._session);
      expect(localStorage.getItem(fila)).toBe(deBeto);
    } finally {
      cerrarLoApartado(kit);
      kit.destroy();
    }
  });

  /** Con qué renueva su sesión el kit: cada renovación deja sin valor la anterior. */
  const conQueRenueva = (kit: PorDentro): string | undefined => (kit._session as { token?: { refreshToken?: string } } | null)?.token?.refreshToken;

  it("dos pestañas apartadas con la misma sesión se pasan la renovada sin guardarla, y ninguna queda con una sin valor", async () => {
    const { apartarElCliente, cerrarLoApartado } = await import("./pollar-guardado");
    const { kit: una, fila } = await conLaCuentaDeAna();
    const { kit: dos } = await conLaCuentaDeAna();
    try {
      apartarElCliente(una);
      apartarElCliente(dos);
      localStorage.removeItem(fila);
      await una._persistSession(una._sessionGeneration, JSON.parse(sesionValida("de-ana", "r2")));
      await vi.waitFor(() => expect(conQueRenueva(dos)).toBe("r2"));
      expect(localStorage.getItem(fila)).toBeNull();
      // La de otra persona no la toma.
      const canal = new BroadcastChannel("tinkazo.pollar.aparte");
      canal.postMessage({ clave: fila, fila: sesionValida("de-beto") });
      canal.postMessage({ clave: fila, fila: sesionValida("de-ana", "r3") });
      canal.close();
      await vi.waitFor(() => expect(conQueRenueva(dos)).toBe("r3"));
      expect(dos.getAuthState().session?.clientSessionId).toBe("de-ana");
    } finally {
      for (const kit of [una, dos]) {
        cerrarLoApartado(kit);
        kit.destroy();
      }
    }
  });

  it("mientras la otra pestaña todavía no se apartó, la renovada pasa por lo guardado, en los dos sentidos", async () => {
    const { apartarElCliente, cerrarLoApartado } = await import("./pollar-guardado");
    const { kit, fila, enOtraPestana } = await conLaCuentaDeAna();
    try {
      apartarElCliente(kit);
      await enOtraPestana(sesionValida("de-ana", "r2"));
      expect(conQueRenueva(kit)).toBe("r2");
      await kit._persistSession(kit._sessionGeneration, JSON.parse(sesionValida("de-ana", "r3")));
      expect(JSON.parse(localStorage.getItem(fila) ?? "{}").token.refreshToken).toBe("r3");
    } finally {
      cerrarLoApartado(kit);
      kit.destroy();
    }
  });
});
