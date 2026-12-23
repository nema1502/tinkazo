import { Address, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RPC_LISTAS } from "../stellar/config";
import { contratoOficial, type ContratoOficial } from "../stellar/oficiales";
import { leerRegistro } from "../stellar/registro";
import { leerRegistroLigero, leerRepartido, olvidarLoLeido, PAUSA_MS, repartoMs } from "./comprobar-registro";

/** El sorteo 165 de la red de prueba, como lo contestó el servicio público (las mismas respuestas que `stellar/registro.test.ts`). */
const XDR_165 = {
  instancia:
    "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAUAAAAAQAAABMAAAAAyfMif/uS7wStYpEca0eI8imZJC3a+A8OY4uk3ZfmDR4AAAABAAAAAQAAABAAAAABAAAAAQAAAA8AAAAGTmV4dElkAAAAAAAFAAAAAAAAAzI=",
  sello:
    "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAQAAAAAQAAAAIAAAAPAAAABlJhZmZsZQAAAAAABQAAAAAAAAClAAAAAQAAABEAAAABAAAACgAAAA8AAAAFY291bnQAAAAAAAADAAAAEgAAAA8AAAACaWQAAAAAAAUAAAAAAAAApQAAAA8AAAAJbGlzdF9oYXNoAAAAAAAADQAAACAy4gmceo3ee2iSUj3H0+NKwGqXL9Z/FCGGxY3O1Roh7wAAAA8AAAAEbWV0YQAAAA4AAAAwU29ydGVvIGRlIGRlbW9zdHJhY2nDs24sIGNvbiBsYSBsaXN0YSBkZSBlamVtcGxvAAAADwAAAAtudW1fd2lubmVycwAAAAADAAAAAQAAAA8AAAAJb3JnYW5pemVyAAAAAAAAEgAAAAAAAAAANzJwHj+G7vsG02U47eKXyOLW8mRA15LOl1O3tBT6Sg4AAAAPAAAABXJvdW5kAAAAAAAABQAAAAAB9AbrAAAADwAAAAlzZWFsZWRfYXQAAAAAAAAFAAAAAGrCNb0AAAAPAAAADXNlYWxlZF9sZWRnZXIAAAAAAAADAEyQ0gAAAA8AAAAGc3RhdHVzAAAAAAAQAAAAAQAAAAEAAAAPAAAABURyYXduAAAA",
  resultado:
    "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAQAAAAAQAAAAIAAAAPAAAABERyYXcAAAAFAAAAAAAAAKUAAAABAAAAEQAAAAEAAAAHAAAADwAAAAhkcmF3bl9hdAAAAAUAAAAAasI19AAAAA8AAAAMZHJhd25fbGVkZ2VyAAAAAwBMkN0AAAAPAAAACXJhZmZsZV9pZAAAAAAAAAUAAAAAAAAApQAAAA8AAAAKcmFuZG9tbmVzcwAAAAAADQAAACBFaeYnNiOEMM0na5LNNOh3VDDzv5V7xuujU5aqi/nBDwAAAA8AAAAFcm91bmQAAAAAAAAFAAAAAAH0BusAAAAPAAAACXNpZ25hdHVyZQAAAAAAAA0AAAAwpXgADKQv+zZ6If9E/d5eIysWOv4GQBMkLaIjgRDlUPu5DLWOt0fQ2wCiv+oycvIcAAAADwAAAAd3aW5uZXJzAAAAABAAAAABAAAAAQAAAAMAAAAE",
};
const CONTRATO = contratoOficial("testnet", "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH") as ContratoOficial;
const RPC = "https://rpc.example.org/";

function claveDe(entrada: string): string {
  const d = xdr.LedgerEntryData.fromXdr(entrada, "base64");
  if (d.type !== "contractData") throw new Error("otra entrada");
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: d.contractData.contract, key: d.contractData.key, durability: d.contractData.durability })).toXdr("base64");
}
const TODAS = Object.values(XDR_165).map((x) => ({ key: claveDe(x), xdr: x }));
/** Un servicio que tiene esas entradas y devuelve solo las que se le piden. Anota lo que le piden. */
function servicio(entradas: readonly { key: string; xdr: string }[] = TODAS) {
  const pedidos: { url: string; claves: string[] }[] = [];
  const pedir = vi.fn(async (url: string, init?: RequestInit) => {
    const { params } = JSON.parse(String(init?.body)) as { params: { keys: string[] } };
    pedidos.push({ url, claves: params.keys });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries: entradas.filter((e) => params.keys.includes(e.key)), latestLedger: 5_331_113 } }));
  });
  return { pedidos, fetch: pedir as unknown as typeof fetch, pedir };
}

describe("el registro leído sin la librería de Stellar", () => {
  it("pide las mismas tres claves y entiende lo mismo que la lectura de siempre", async () => {
    const de = servicio();
    const suyo = servicio();
    const esperado = await leerRegistro({ ...CONTRATO, rpcUrl: RPC }, "165", suyo.fetch, 0, 1);
    expect(await leerRegistroLigero(CONTRATO, "165", { rpcUrl: RPC, fetch: de.fetch })).toEqual(esperado);
    expect(de.pedidos).toHaveLength(1);
    expect([...(de.pedidos[0]?.claves ?? [])].sort()).toEqual([...(suyo.pedidos[0]?.claves ?? [])].sort());
  });

  it("también con un sorteo sellado y sin resultado, uno que no está y un contrato sin instancia", async () => {
    for (const quedan of [TODAS.slice(0, 2), TODAS.slice(0, 1), TODAS.slice(1)]) {
      const esperado = await leerRegistro(CONTRATO, "165", servicio(quedan).fetch, 0, 1);
      expect(await leerRegistroLigero(CONTRATO, "165", { rpcUrl: RPC, fetch: servicio(quedan).fetch })).toEqual(esperado);
    }
  });

  it("no lee lo que guarda un contrato con otro programa", async () => {
    const r = await leerRegistroLigero({ ...CONTRATO, wasmSha256: "ab".repeat(32) }, "165", { rpcUrl: RPC, fetch: servicio().fetch });
    expect(r).toEqual({ wasm: CONTRATO.wasmSha256, siguiente: null, sello: null, resultado: null });
  });

  it("rechaza la entrada de otro contrato, una cortada, una repetida y una respuesta que no es del servicio", async () => {
    const [instancia, sello] = TODAS as [(typeof TODAS)[number], (typeof TODAS)[number]];
    const d = xdr.LedgerEntryData.fromXdr(sello.xdr, "base64");
    if (d.type !== "contractData") throw new Error("otra entrada");
    const { ext, key, durability, val } = d.contractData;
    const otro = new Address("CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB");
    const ajena = xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext, contract: otro.toScAddress(), key, durability, val })).toXdr("base64");
    const leer = (fetch: typeof globalThis.fetch) => leerRegistroLigero(CONTRATO, "165", { rpcUrl: RPC, fetch });
    await expect(leer(servicio([instancia, { key: sello.key, xdr: ajena }]).fetch)).rejects.toThrow("registro-deforme");
    await expect(leer(servicio([instancia, { key: sello.key, xdr: sello.xdr.slice(0, 400) }]).fetch)).rejects.toThrow();
    await expect(leer(servicio([instancia, sello, sello]).fetch)).rejects.toThrow("registro-deforme");
    await expect(leer((async () => new Response("<html>El wifi del local</html>")) as typeof fetch)).rejects.toThrow();
    await expect(leer((async () => new Response("{}", { status: 200 })) as typeof fetch)).rejects.toThrow("rpc-sin-respuesta");
    await expect(leer((async () => new Response("", { status: 429 })) as typeof fetch)).rejects.toThrow("rpc 429");
  });
});

describe("la lectura repartida de una sala", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    olvidarLoLeido();
  });
  afterEach(() => vi.useRealTimers());
  const [deLaSala, elOtro] = RPC_LISTAS.testnet;

  it("reparte a trescientas personas en cinco segundos, y a una sala chica en un momento", () => {
    expect([repartoMs(12), repartoMs(100), repartoMs(300), repartoMs(2_000)]).toEqual([240, 2_000, 5_000, 5_000]);
  });

  it("espera su momento, empieza por el servicio que no usa la pantalla de la sala y no vuelve a pedir lo leído", async () => {
    const s = servicio();
    const leer = () => leerRepartido(CONTRATO, "165", { personas: 300, azar: () => 0.5, fetch: s.fetch });
    const r = leer();
    await vi.advanceTimersByTimeAsync(2_499);
    expect(s.pedidos).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect((await r).resultado?.winners).toEqual([4]);
    expect(s.pedidos.map((p) => p.url)).toEqual([elOtro]);
    expect((await leer()).sello?.id).toBe("165");
    expect(s.pedidos).toHaveLength(1);
  });

  it("si falla prueba una sola vez más, con el otro servicio y después de una pausa", async () => {
    const s = servicio();
    s.pedir.mockImplementationOnce(async () => new Response("", { status: 429 }));
    const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: s.fetch });
    await vi.advanceTimersByTimeAsync(999);
    expect(s.pedir).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await r).sello?.count).toBe(18);
    expect(s.pedir.mock.calls.map(([url]) => url)).toEqual([elOtro, deLaSala]);
  });

  it("con todo caído falla después de dos pedidos, y no guarda la falla", async () => {
    const caido = vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")));
    const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: caido as unknown as typeof fetch });
    const falla = expect(r).rejects.toThrow("Failed to fetch");
    await vi.advanceTimersByTimeAsync(5_000);
    await falla;
    expect(caido).toHaveBeenCalledTimes(2);
    const s = servicio();
    const otra = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: s.fetch });
    await vi.advanceTimersByTimeAsync(0);
    expect((await otra).sello?.id).toBe("165");
  });

  it("un servicio que no contesta se corta a los 4 segundos y pasa al otro", async () => {
    const s = servicio();
    s.pedir.mockImplementationOnce((_url, init) => new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new Error("cortada")))));
    const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: s.fetch });
    await vi.advanceTimersByTimeAsync(3_999);
    expect(s.pedir).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_001);
    expect((await r).resultado?.winners).toEqual([4]);
  });

  it("si los dos fallaron, al probar de nuevo empieza por el otro y no por el que se colgó", async () => {
    // El primero no anda en toda la prueba. El de la sala contesta, y el sorteo todavía no tiene resultado.
    const s = servicio(TODAS.slice(0, 2));
    const pedir = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === elOtro) throw new TypeError("Failed to fetch");
      return s.pedir(url, init);
    });
    for (const urls of [[elOtro, deLaSala], [deLaSala, elOtro]]) {
      pedir.mockClear();
      const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: pedir as unknown as typeof fetch });
      await vi.advanceTimersByTimeAsync(1_000);
      expect((await r).sello?.id).toBe("165");
      expect(pedir.mock.calls.map(([url]) => url)).toEqual(urls);
    }
  });

  it("una falla suelta vale para ese sorteo: el que sigue vuelve a empezar por el servicio que la sala no usa", async () => {
    const s = servicio();
    s.pedir.mockImplementationOnce(async () => new Response("", { status: 429 }));
    const leer = async (id: string) => {
      const r = leerRepartido(CONTRATO, id, { personas: 0, azar: () => 0, fetch: s.fetch }).catch(() => null);
      await vi.advanceTimersByTimeAsync(PAUSA_MS[0]);
      return r;
    };
    expect((await leer("165"))?.sello?.id).toBe("165");
    expect(s.pedir.mock.calls.map(([url]) => url)).toEqual([elOtro, deLaSala]);
    s.pedir.mockClear();
    await leer("166");
    expect(s.pedir.mock.calls[0]?.[0]).toBe(elOtro);
  });

  it("si la persona cierra mientras espera su momento, no sale ningún pedido", async () => {
    const s = servicio();
    const corte = new AbortController();
    const r = expect(leerRepartido(CONTRATO, "165", { personas: 300, azar: () => 1, signal: corte.signal, fetch: s.fetch })).rejects.toThrow("cortado");
    await vi.advanceTimersByTimeAsync(1_000);
    corte.abort();
    await r;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.pedidos).toHaveLength(0);
  });

  it("sellado y sin resultado en los dos no se guarda: la próxima vez se vuelve a leer", async () => {
    const s = servicio(TODAS.slice(0, 2));
    for (let i = 0; i < 2; i++) {
      const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: s.fetch });
      await vi.advanceTimersByTimeAsync(PAUSA_MS[0]);
      const { sello, resultado } = await r;
      expect([sello?.id, resultado]).toEqual(["165", null]);
    }
    expect(s.pedidos).toHaveLength(4);
  });

  it("si el primero va atrasado y no muestra el resultado, se lo pregunta al otro", async () => {
    const atrasado = servicio(TODAS.slice(0, 2));
    const alDia = servicio();
    const pedir = vi.fn(async (url: string, init?: RequestInit) => (url === elOtro ? atrasado : alDia).pedir(url, init));
    const leer = () => leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: pedir as unknown as typeof fetch });
    const r = leer();
    await vi.advanceTimersByTimeAsync(PAUSA_MS[0]);
    expect((await r).resultado?.winners).toEqual([4]);
    expect(pedir.mock.calls.map(([url]) => url)).toEqual([elOtro, deLaSala]);
    // Ya con el resultado, no se vuelve a pedir.
    await leer();
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["no anda", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["ya borró el sorteo", (url: string, init?: RequestInit) => servicio(TODAS.slice(0, 1)).pedir(url, init)],
  ])("si el segundo %s, queda lo que contestó el primero", async (_, segundo) => {
    const s = servicio(TODAS.slice(0, 2));
    const pedir = vi.fn(async (url: string, init?: RequestInit) => (url === elOtro ? s.pedir(url, init) : segundo(url, init)));
    const r = leerRepartido(CONTRATO, "165", { personas: 0, azar: () => 0, fetch: pedir as unknown as typeof fetch });
    await vi.advanceTimersByTimeAsync(PAUSA_MS[0]);
    expect((await r).sello?.id).toBe("165");
    expect(pedir).toHaveBeenCalledTimes(2);
  });
});
