import { StrKey } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `fundWithFriendbot` es lo único que de verdad regala XLM. Se prueba con el
 * módulo cargado como una página nueva: la dirección y la pestaña deciden si el
 * grifo está apagado (`?grifo=0`), y eso se lee una sola vez, al cargar.
 */
const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const CONTRATO = StrKey.encodeContract(new Uint8Array(32));
const FB = "https://friendbot.stellar.org";
const yaExiste = { ok: false, status: 400, json: async () => ({ detail: "createAccountAlreadyExist" }) };
/** La cuenta puente como la muestra Horizon: con su secuencia y la hora de la red en que se creó, con la que vence el pago. */
const puenteEnHorizon = { ok: true, status: 200, json: async () => ({ sequence: "100", last_modified_time: "2026-12-20T15:00:00Z" }) };

function pestana(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v), removeItem: (k: string) => void datos.delete(k) };
}

async function cargar(search: string, red: "testnet" | "mainnet" = "testnet", almacen = pestana()) {
  vi.resetModules();
  vi.stubGlobal("location", { search });
  vi.stubGlobal("sessionStorage", almacen);
  vi.doMock("./config", async (orig) => {
    const real = await orig<typeof import("./config")>();
    return { ...real, network: { ...real.network, name: red, friendbotUrl: red === "testnet" ? FB : null } };
  });
  return import("./wallet-lite");
}

let fetchFalso: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchFalso = vi.fn(async () => ({ ok: true, status: 200 }));
  vi.stubGlobal("fetch", fetchFalso);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("./config");
});

describe("fundWithFriendbot", () => {
  it("con el grifo prendido pide los fondos a la dirección del grifo", async () => {
    const w = await cargar("");
    await w.fundWithFriendbot(DIR);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(fetchFalso).toHaveBeenCalledWith(`${FB}/?addr=${DIR}`, expect.anything());
  });

  it("el primer pedido al grifo lleva tope: un grifo que no contesta no deja a nadie esperando para siempre", async () => {
    const w = await cargar("");
    await w.fundWithFriendbot(DIR);
    const init = fetchFalso.mock.calls[0]?.[1] as { signal?: unknown } | undefined;
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(w.TOPE_DEL_GRIFO_MS).toBeLessThanOrEqual(20_000);
  });

  it("en un navegador sin AbortSignal.timeout (Safari anterior al 16) el grifo igual se pide, con su tope", async () => {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    try {
      const w = await cargar("");
      await expect(w.fundWithFriendbot(DIR)).resolves.toBeUndefined();
      expect(fetchFalso).toHaveBeenCalledTimes(1);
      const init = fetchFalso.mock.calls[0]?.[1] as { signal?: unknown } | undefined;
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      fetchFalso.mockResolvedValueOnce({ ok: false, status: 404 });
      expect(await w.cuentaExiste(DIR)).toBe(false);
    } finally {
      if (original) Object.defineProperty(AbortSignal, "timeout", original);
    }
  });

  it("?grifo=0: no hace nada y no llama a la red", async () => {
    const w = await cargar("?grifo=0");
    await expect(w.fundWithFriendbot(DIR)).resolves.toBeUndefined();
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("?grifo=0 recordado en la pestaña (se navegó o se volvió de Google): sigue sin llamar a la red", async () => {
    const w = await cargar("", "testnet", pestana({ "tinkazo.grifo": "0" }));
    await w.fundWithFriendbot(DIR);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("?grifo=1 lo prende de nuevo", async () => {
    const w = await cargar("?grifo=1", "testnet", pestana({ "tinkazo.grifo": "0" }));
    await w.fundWithFriendbot(DIR);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("en mainnet no hay grifo, con o sin parámetro", async () => {
    for (const search of ["", "?grifo=0", "?grifo=1"]) {
      const w = await cargar(search, "mainnet");
      await w.fundWithFriendbot(DIR);
    }
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("un 400 es 'la cuenta ya existe': el grifo no le puso nada, y se la carga por una cuenta puente (#625)", async () => {
    // El grifo contesta 400 por la cuenta que existe y 200 por la puente; Horizon da la puente y toma el pago.
    fetchFalso.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === `${FB}/?addr=${DIR}`) return yaExiste;
      if (url.startsWith(`${FB}/?addr=`)) return { ok: true, status: 200 };
      if (url.includes("/accounts/")) return puenteEnHorizon;
      if (url.endsWith("/transactions") && init?.method === "POST") return { ok: true, status: 200, json: async () => ({}) };
      return { ok: false, status: 404 };
    });
    const w = await cargar("");
    await expect(w.fundWithFriendbot(DIR)).resolves.toBeUndefined();
    const urls = fetchFalso.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toBe(`${FB}/?addr=${DIR}`);
    // La puente es otra cuenta, y el pago sale a Horizon.
    // La segunda dirección es la del grifo para una cuenta puente nueva: se mira armada, sin usarla como expresión regular.
    const puente = new URL(urls[1] ?? "");
    expect(puente.origin).toBe(FB);
    expect(puente.searchParams.get("addr")).toMatch(/^G[A-Z2-7]{55}$/);
    expect(urls[1]).not.toContain(DIR);
    expect(urls.some((u) => u.endsWith("/transactions"))).toBe(true);
  });

  it("un 400 y la puente que no se puede crear: es un error, la cuenta no quedó cargada", async () => {
    fetchFalso.mockImplementation(async (url: string) => (url === `${FB}/?addr=${DIR}` ? yaExiste : { ok: false, status: 429 }));
    const w = await cargar("");
    await expect(w.fundWithFriendbot(DIR)).rejects.toThrow("friendbot-failed");
    expect(fetchFalso.mock.calls.some((c) => String(c[0]).endsWith("/transactions"))).toBe(false);
  });

  it("un 400 que no es 'la cuenta ya existe' (otro motivo del grifo) no carga por la puente: es un error", async () => {
    fetchFalso.mockImplementation(async (url: string) =>
      url === `${FB}/?addr=${DIR}` ? { ok: false, status: 400, json: async () => ({ detail: "invalid destination address" }) } : { ok: true, status: 200 },
    );
    const w = await cargar("");
    await expect(w.fundWithFriendbot(DIR)).rejects.toThrow("friendbot-failed");
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("un 400 que dice 'already' sin 'exist' (o trae op_already_exists) también carga por la puente", async () => {
    for (const cuerpo of [{ detail: "account already funded" }, { extras: { result_codes: { operations: ["op_already_exists"] } } }]) {
      fetchFalso.mockReset();
      fetchFalso.mockImplementation(async (url: string, init?: { method?: string }) => {
        if (url === `${FB}/?addr=${DIR}`) return { ok: false, status: 400, json: async () => cuerpo };
        if (url.startsWith(`${FB}/?addr=`)) return { ok: true, status: 200 };
        if (url.includes("/accounts/")) return puenteEnHorizon;
        if (url.endsWith("/transactions") && init?.method === "POST") return { ok: true, status: 200, json: async () => ({}) };
        return { ok: false, status: 404 };
      });
      const w = await cargar("");
      await expect(w.fundWithFriendbot(DIR), JSON.stringify(cuerpo)).resolves.toBeUndefined();
      expect(fetchFalso.mock.calls.some((c) => String(c[0]).endsWith("/transactions"))).toBe(true);
    }
  });

  it("una cuenta de contrato no se intenta cargar por la puente, aunque el grifo diga que ya existe", async () => {
    fetchFalso.mockImplementation(async () => yaExiste);
    const w = await cargar("");
    await expect(w.fundWithFriendbot(CONTRATO)).rejects.toThrow("friendbot-failed");
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("un grifo que se pasa del tope es un error, no una espera sin fin", async () => {
    fetchFalso.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const w = await cargar("");
    await expect(w.fundWithFriendbot(DIR)).rejects.toThrow("friendbot-failed");
  });

  it("si pasó el tope y la cuenta todavía no existe, el grifo la puede estar creando: no es un fallo, la carga está en camino", async () => {
    // Los Safari viejos cortan con un AbortError en vez de un TimeoutError.
    for (const nombre of ["TimeoutError", "AbortError"]) {
      fetchFalso.mockReset();
      fetchFalso.mockRejectedValueOnce(new DOMException("The operation timed out.", nombre));
      fetchFalso.mockResolvedValueOnce({ ok: false, status: 404 });
      const w = await cargar("");
      await expect(w.fundWithFriendbot(DIR), nombre).resolves.toBeUndefined();
      expect(fetchFalso).toHaveBeenCalledTimes(2);
    }
  });

  it("si pasó el tope y la cuenta ya existía, o no se sabe, sigue siendo un fallo: a una cuenta que existe el grifo no le manda nada", async () => {
    for (const cuenta of [{ ok: true, status: 200 }, { ok: false, status: 503 }]) {
      fetchFalso.mockReset();
      fetchFalso.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
      fetchFalso.mockResolvedValueOnce(cuenta);
      const w = await cargar("");
      await expect(w.fundWithFriendbot(DIR), String(cuenta.status)).rejects.toThrow("friendbot-failed");
    }
  });

  it("un 500 o un corte de red sí lo son", async () => {
    const w = await cargar("");
    fetchFalso.mockResolvedValueOnce({ ok: false, status: 500 });
    await expect(w.fundWithFriendbot(DIR)).rejects.toThrow("friendbot-failed");
    fetchFalso.mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(w.fundWithFriendbot(DIR)).rejects.toThrow("friendbot-failed");
  });
});

describe("cuentaExiste", () => {
  it("el 404 de Horizon es que todavía no existe, el 200 que sí, y lo demás no se sabe", async () => {
    const w = await cargar("");
    fetchFalso.mockResolvedValueOnce({ ok: false, status: 404 });
    expect(await w.cuentaExiste(DIR)).toBe(false);
    fetchFalso.mockResolvedValueOnce({ ok: true, status: 200 });
    expect(await w.cuentaExiste(DIR)).toBe(true);
    fetchFalso.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await w.cuentaExiste(DIR)).toBeNull();
    fetchFalso.mockRejectedValueOnce(new Error("Failed to fetch"));
    expect(await w.cuentaExiste(DIR)).toBeNull();
  });
});
