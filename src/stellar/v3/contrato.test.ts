import { afterEach, describe, expect, it, vi } from "vitest";
import deployments from "../deployments.json";
import { crearRpcRed } from "../rpc-red";
import { noSirveElRpc, pedirRpc, redDeRepuesto, redParaSellarV3, redV3, type RedV3 } from "./contrato";

const CONTRATO = deployments.testnet.v3.contractId;
const OTRO = deployments.testnet.contractId;
const enHost = (hostname: string): void => void vi.stubGlobal("location", { hostname, search: "" });
/** El módulo con otra fila `v3` en la red de prueba. */
async function conLaFila(v3: object): Promise<typeof import("./contrato")> {
  vi.resetModules();
  vi.doMock("../deployments.json", () => ({ default: { ...deployments, testnet: { ...deployments.testnet, v3 } } }));
  return import("./contrato");
}
const OFICIAL = { contractId: OTRO, wasmSha256: "ab".repeat(32), firstRoom: 100_001 };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock("../deployments.json");
  vi.resetModules();
});

describe("con qué contrato v3 se habla", () => {
  it("en la red de prueba, el de la lista, y no es el vigente ni uno anterior", () => {
    enHost("localhost");
    expect(redV3("testnet")).toMatchObject({ red: "testnet", contractId: CONTRATO, passphrase: deployments.testnet.networkPassphrase });
    expect([OTRO, ...deployments.testnet.anteriores.map((a) => a.contractId)]).not.toContain(CONTRATO);
    expect(deployments.testnet.v3.wasmSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(redParaSellarV3("testnet")?.contractId).toBe(CONTRATO);
  });

  it("el de ensayo vale solo en localhost: en el sitio, y sin página, es como no tener ninguno", async () => {
    const { redV3: leer, redParaSellarV3: sellar } = await conLaFila({ ...OFICIAL, ensayo: true });
    for (const host of ["tinkazo.app", "tinkazo-git-una-rama.example.org", "localhost.example.org"]) {
      enHost(host);
      expect([leer("testnet"), sellar("testnet")], host).toEqual([null, null]);
    }
    vi.unstubAllGlobals();
    expect(leer("testnet")).toBeNull();
    for (const host of ["localhost", "127.0.0.1"]) {
      enHost(host);
      expect(sellar("testnet")?.contractId, host).toBe(OTRO);
    }
  });

  it("uno que no es de ensayo vale en cualquier lado", async () => {
    const { redV3: leer } = await conLaFila(OFICIAL);
    enHost("tinkazo.app");
    expect(leer("testnet")?.contractId).toBe(OTRO);
  });

  it("en la principal no hay, y aunque la lista tuviera uno no se sella con él", async () => {
    expect(redV3("mainnet")).toBeNull();
    expect(redParaSellarV3("mainnet")).toBeNull();
    vi.resetModules();
    vi.doMock("../deployments.json", () => ({ default: { ...deployments, mainnet: { ...deployments.mainnet, v3: deployments.testnet.v3 } } }));
    const conFila = await import("./contrato");
    enHost("localhost");
    expect(conFila.redV3("mainnet")?.contractId).toBe(CONTRATO);
    expect(conFila.redParaSellarV3("mainnet")).toBeNull();
  });

  it("una dirección mal escrita en la lista es como no tener", async () => {
    expect((await conLaFila({ contractId: "CMAL" })).redV3("testnet")).toBeNull();
  });
});

describe("la red de repuesto", () => {
  const RPC = "http://localhost:8000/soroban/rpc";

  it("con las dos variables y todo en localhost, reemplaza a la de prueba", () => {
    vi.stubEnv("VITE_V3_RPC", RPC);
    vi.stubEnv("VITE_V3_CONTRATO", OTRO);
    vi.stubGlobal("location", { hostname: "localhost", search: "" });
    const red = redV3("testnet");
    expect(red?.contractId).toBe(OTRO);
    expect(red?.rpc.lista()).toEqual([RPC]);
    // El mismo objeto cada vez: quien fija el RPC fija el que usan todos.
    expect(redV3("testnet")).toBe(red);
    expect(redV3("mainnet")).toBeNull();
  });

  it("fuera de localhost no se mira", () => {
    for (const host of ["tinkazo.app", "localhost.example.org", null]) expect(redDeRepuesto(RPC, OTRO, host), String(host)).toBeNull();
    expect(redDeRepuesto("", "", "localhost")).toBeNull();
  });

  it("a medias o apuntando afuera es un error: nunca cae callada en la de prueba", () => {
    for (const [rpc, contrato] of [[RPC, ""], ["", OTRO], [RPC, "CMAL"], ["https://rpc.example.org", OTRO], ["localhost", OTRO]]) {
      expect(() => redDeRepuesto(rpc, contrato, "localhost"), `${rpc} ${contrato}`).toThrow(/repuesto/);
    }
  });
});

describe("las lecturas al RPC", () => {
  const A = "https://a.example.org/";
  const B = "https://b.example.org/";
  const red = (): RedV3 => ({ red: "testnet", contractId: CONTRATO, passphrase: "x", rpc: crearRpcRed("testnet", [A, B]) });
  const json = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status });
  const bien = (): Response => json({ jsonrpc: "2.0", id: 1, result: { ok: 1 } });
  /** Un `fetch` que contesta distinto en cada RPC, y anota a cuál se le preguntó. */
  const contestan = (a: () => Response, b: () => Response): string[] => {
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      pedidos.push(url);
      return url === A ? a() : b();
    });
    return pedidos;
  };

  it.each<[string, () => Response]>([
    ["lleno", () => json({}, 429)],
    ["caído", () => json({}, 503)],
    ["contesta una página", () => new Response("<html>")],
    ["contesta vacío", () => json({})],
    ["falla por dentro", () => json({ error: { code: -32603, message: "internal" } })],
    [
      "sin conexión",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("si el vigente no sirve (%s) se lee del otro, y lo que sigue sale por ese", async (_nombre, malo) => {
    const r = red();
    const pedidos = contestan(malo, bien);
    expect(await pedirRpc(r, "getHealth")).toEqual({ ok: 1 });
    expect(pedidos).toEqual([A, B]);
    expect(r.rpc.actual()).toBe(B);
  });

  it("con el RPC fijado por un envío también se lee del otro, y el fijado no cambia", async () => {
    const r = red();
    const soltar = r.rpc.fijar();
    contestan(() => json({}, 503), bien);
    expect(await pedirRpc(r, "getHealth")).toEqual({ ok: 1 });
    expect(r.rpc.actual()).toBe(A);
    soltar();
    expect(r.rpc.actual()).toBe(B);
  });

  it("varios pedidos que fallan a la vez cambian una sola vez: un número par no vuelve al que no sirve", async () => {
    for (const cuantos of [2, 3, 4]) {
      const r = red();
      contestan(() => json({}, 503), bien);
      await Promise.all(Array.from({ length: cuantos }, () => pedirRpc(r, "getHealth")));
      expect(r.rpc.actual(), String(cuantos)).toBe(B);
    }
  });

  it("lo que la red contesta con sentido no cambia de RPC", async () => {
    const pedidos = contestan(() => json({ error: { code: -32600, message: "startLedger must be within the ledger range: 1 - 2" } }), bien);
    const e: unknown = await pedirRpc(red(), "getEvents", {}).catch((x: unknown) => x);
    expect(e).toMatchObject({ name: "ErrorDeRpc", code: -32600 });
    expect(noSirveElRpc(e)).toBe(false);
    expect(pedidos).toEqual([A]);
  });
});
