import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmarNacimiento } from "./nacimiento";
import { plazoDe } from "./plazo";
import { crearClientePortero } from "./portero-llave";
import { SinRespuestaDelRpc, crearLlamadorRpc } from "./rpc-llave";

/**
 * El plazo de los pedidos de la llave sin `AbortSignal.timeout`, que Safari anterior a 16 y Chrome anterior a 103 no traen: ahí
 * cada llamada parecía un corte. Se prueba con el método borrado, como en esos navegadores.
 */

const SESION = `tk1.${"e".repeat(8)}.${"m".repeat(43)}`;
const json = (cuerpo: unknown, estado = 200): Response => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });
const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");

describe("sin AbortSignal.timeout, como en Safari viejo", () => {
  beforeEach(() => {
    Reflect.deleteProperty(AbortSignal, "timeout");
    expect((AbortSignal as { timeout?: unknown }).timeout).toBeUndefined();
  });
  afterEach(() => {
    if (original) Object.defineProperty(AbortSignal, "timeout", original);
    vi.useRealTimers();
  });

  it("el portero contesta, no parece un corte", async () => {
    const estado = { llaves: [], sorteos: { quedan: 3, venceProximo: null }, cupoMes: { sellos: 0, max: 20, liberaEn: 1 }, regalo: { estado: "dado" }, topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null } };
    const cliente = crearClientePortero({ base: "http://127.0.0.1:8793", fetch: (async () => json(estado)) as typeof fetch });
    expect(await cliente.estado(SESION)).toMatchObject({ tipo: "ok", estado: 200 });
  });

  it("el RPC contesta, no parece un corte", async () => {
    const rpc = crearLlamadorRpc(["https://rpc.example"], { fetch: (async () => json({ jsonrpc: "2.0", id: 1, result: { sequence: 9 } })) as typeof fetch });
    expect(await rpc.llamar("getLatestLedger", {})).toEqual({ sequence: 9 });
  });

  it("la confirmación del nacimiento oye al RPC y a Horizon (reducida), no un silencio", async () => {
    const fuentes = (f: typeof fetch) => ({ rpc: ["https://rpc.example"], horizon: "https://horizon.example", fetch: f, topeMs: 1000 });
    const deHorizon = (u: RequestInfo | URL): boolean => new URL(String(u)).origin === new URL(fuentes(fetch).horizon).origin;
    // Solo el RPC contesta (Horizon se corta): su NOT_FOUND alcanza para reducida.
    const soloRpc = (async (u: RequestInfo | URL) => {
      if (deHorizon(u)) throw new TypeError("fetch failed");
      return json({ jsonrpc: "2.0", id: 1, result: { status: "NOT_FOUND" } });
    }) as typeof fetch;
    expect(await confirmarNacimiento("a".repeat(64), "AAAA", fuentes(soloRpc))).toBe("reducida");
    // Solo Horizon contesta (el RPC se corta): su 404 también.
    const soloHorizon = (async (u: RequestInfo | URL) => {
      if (!deHorizon(u)) throw new TypeError("fetch failed");
      return json({ status: 404 }, 404);
    }) as typeof fetch;
    expect(await confirmarNacimiento("a".repeat(64), "AAAA", fuentes(soloHorizon))).toBe("reducida");
  });

  it("un pedido colgado se corta al plazo y pasa al siguiente nodo", async () => {
    const colgado = ((_u: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, rechazar) => init?.signal?.addEventListener("abort", () => rechazar(new Error("cortado")), { once: true }))) as typeof fetch;
    const pedidos: string[] = [];
    const f = (async (u: RequestInfo | URL, init?: RequestInit) => {
      pedidos.push(String(u));
      return String(u) === "https://uno.example" ? colgado(u, init) : json({ jsonrpc: "2.0", id: 1, result: { sequence: 11 } });
    }) as typeof fetch;
    const rpc = crearLlamadorRpc(["https://uno.example", "https://dos.example"], { fetch: f, topeMs: 30 });
    expect(await rpc.llamar("getLatestLedger", {})).toEqual({ sequence: 11 });
    expect(pedidos).toEqual(["https://uno.example", "https://dos.example"]);
    await expect(crearLlamadorRpc(["https://uno.example"], { fetch: colgado, topeMs: 30 }).llamar("getLatestLedger", {})).rejects.toBeInstanceOf(SinRespuestaDelRpc);
  });

  it("el reloj del plazo se suelta al terminar: no queda ninguno corriendo", async () => {
    vi.useFakeTimers();
    const rpc = crearLlamadorRpc(["https://rpc.example"], { fetch: (async () => json({ jsonrpc: "2.0", id: 1, result: { sequence: 9 } })) as typeof fetch });
    await rpc.llamar("getLatestLedger", {});
    const cliente = crearClientePortero({ base: "http://127.0.0.1:8793", fetch: (async () => json({ desafio: "a".repeat(43), vence: 5 })) as typeof fetch });
    await cliente.desafio("crear");
    await confirmarNacimiento("a".repeat(64), "AAAA", { rpc: ["https://rpc.example"], horizon: "https://horizon.example", fetch: (async () => json({ status: 404 }, 404)) as typeof fetch });
    expect(vi.getTimerCount()).toBe(0);
    const p = plazoDe(1000);
    expect(vi.getTimerCount()).toBe(1);
    p.soltar();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("ningún archivo de la llave usa AbortSignal.timeout en el código", () => {
  const carpeta = dirname(fileURLToPath(import.meta.url));
  const conTimeout = readdirSync(carpeta)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .filter((f) => /AbortSignal\s*\.\s*timeout\s*\(/.test(readFileSync(join(carpeta, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1")));
  expect(conTimeout).toEqual([]);
});
