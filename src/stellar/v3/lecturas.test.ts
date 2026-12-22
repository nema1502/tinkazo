import { xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_BATCHES } from "../../protocol/v3/constantes";
import { crearRpcRed } from "../rpc-red";
import { escribir } from "./codigo";
import type { RedV3 } from "./contrato";
import ensayo from "./fixtures/ensayo.json";
import { leerEvento, leerTanda } from "./lecturas";

const red: RedV3 = { red: "testnet", contractId: ensayo.contrato, passphrase: "x", rpc: crearRpcRed("testnet", ["https://rpc.example.org/"]) };

type Entrada = (typeof ensayo.getLedgerEntries.entries)[number];
const BLOQUE = ensayo.getLedgerEntries.latestLedger;
const [delEvento, ...deTandas] = ensayo.getLedgerEntries.entries as [Entrada, ...Entrada[]];
const [primera] = deTandas as [Entrada];

/** Un RPC que tiene guardadas esas entradas y devuelve solo las que se le piden, en otro orden. */
function conEntradas(entradas: readonly Entrada[], resto: object = { latestLedger: BLOQUE }): string[][] {
  const pedidos: string[][] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: { keys: string[] } };
    expect(method).toBe("getLedgerEntries");
    pedidos.push(params.keys);
    const entries = entradas.filter((e) => params.keys.includes(e.key)).reverse();
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries, ...resto } }));
  });
  return pedidos;
}
afterEach(() => vi.unstubAllGlobals());

/** La misma entrada con otro valor adentro. */
function conValor(e: Entrada, valor: (de: xdr.ScVal) => xdr.ScVal): Entrada {
  const dato = xdr.LedgerEntryData.fromXDR(e.xdr, "base64");
  if (dato.type !== "contractData") throw new Error("otra entrada");
  const { ext, contract, key, durability, val } = dato.contractData;
  return { ...e, xdr: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext, contract, key, durability, val: valor(val) })).toXDR("base64") };
}
const conFilas = (e: Entrada, cambiar: (filas: xdr.ScMapEntry[]) => xdr.ScMapEntry[]): Entrada =>
  conValor(e, (val) => xdr.ScVal.scvMap(cambiar(val.type === "scvMap" ? [...(val.map ?? [])] : [])));
const fila = (nombre: string, val: xdr.ScVal): xdr.ScMapEntry => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(nombre), val });
const nombreDe = (f: xdr.ScMapEntry): string => (f.key.type === "scvSymbol" ? f.key.sym.toString() : "");

describe("lo que el contrato v3 guarda de un evento", () => {
  it("el evento de ensayo con sus tres tandas, en un solo pedido y con el bloque del que salió", async () => {
    const pedidos = conEntradas(ensayo.getLedgerEntries.entries);
    const { bloque, evento, tandas } = await leerEvento(red, ensayo.evento);
    expect(pedidos.map((k) => k.length)).toEqual([MAX_BATCHES + 1]);
    expect(bloque).toBe(BLOQUE);
    expect(evento).toMatchObject({
      organizer: "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP",
      devices: ["GDUXEMNAXLLULEMF3KVW6N7IHNMQMVDVQZUU5SZW554IXNWGWR53DQP6"],
      room: 1000001n,
      maxBatches: MAX_BATCHES,
      endsAt: 1797902672n,
      listLock: null,
      meta: "Ensayo del contrato v3",
      closed: true,
      batches: 3,
      count: 14,
      // Los premios de la tanda 1 y el suplente que se llamó, y el de la 2. La última no está: se suma al sellar otra.
      won: [0, 8, 10, 11, 13],
      retired: [2],
      otros: {},
      viveHasta: delEvento.liveUntilLedgerSeq,
    });
    expect(tandas.map((t) => [t.batch, t.round, t.count, t.prizes, t.alternates, t.pool, t.selected])).toEqual([
      [1, 35031915n, 12, 3, 2, "remaining", [8, 11, 0, 10, 1]],
      [2, 35031931n, 14, 1, 0, "remaining", [13]],
      [3, 35031945n, 14, 1, 0, "remaining", [7]],
    ]);
    expect(tandas[0]?.randomness).toBe("75e52be74d52d2af42451c0464ab37f553ca4f4eaf3fe096933253082fe7a1a8");
    // Este contrato no guarda las ausencias en la tanda: es desconocido, no que no hubo.
    expect(tandas.map((t) => "absent" in t && t.absent)).toEqual([undefined, undefined, undefined]);
  });

  it("una tanda sola, y una sin grabar tiene sus elegidos en null", async () => {
    conEntradas(deTandas);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda?.selected).toEqual([8, 11, 0, 10, 1]);
    expect(await leerTanda(red, ensayo.evento, 4)).toEqual({ bloque: BLOQUE, tanda: null });
    conEntradas([conFilas(primera, (filas) => filas.map((f) => (["selected", "randomness"].includes(nombreDe(f)) ? fila(nombreDe(f), xdr.ScVal.scvVoid()) : f)))]);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda).toMatchObject({ selected: null, randomness: null, prizes: 3 });
  });

  it("un contrato más nuevo: lo que sume se lee si el protocolo lo nombra, y si no queda aparte", async () => {
    conEntradas([conFilas(primera, (filas) => [...filas, fila("absent", escribir("lineas", [0])), fila("campo_nuevo", escribir("u64", 7n))])]);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda).toMatchObject({ absent: [0], otros: { campo_nuevo: 7n }, count: 12 });
  });

  it("un campo que falta o vino con otra forma es desconocido, y no un error", async () => {
    conEntradas([conFilas(delEvento, (filas) => filas.filter((f) => nombreDe(f) !== "won").map((f) => (nombreDe(f) === "batches" ? fila("batches", escribir("texto", "3")) : f)))]);
    const { evento } = await leerEvento(red, ensayo.evento);
    expect(evento).toMatchObject({ won: undefined, batches: undefined, count: 14 });
  });

  it("lo que no está, o ya venció en ese bloque, es null con su bloque", async () => {
    conEntradas([]);
    expect(await leerEvento(red, ensayo.evento)).toEqual({ bloque: BLOQUE, evento: null, tandas: [] });
    conEntradas([{ ...delEvento, liveUntilLedgerSeq: BLOQUE - 1 }]);
    expect((await leerEvento(red, ensayo.evento)).evento).toBeNull();
    conEntradas([{ ...delEvento, liveUntilLedgerSeq: BLOQUE }]);
    expect((await leerEvento(red, ensayo.evento)).evento).not.toBeNull();
  });

  it("sin el número de bloque no se contesta nada, y una entrada de otra forma no se inventa", async () => {
    conEntradas(ensayo.getLedgerEntries.entries, {});
    await expect(leerEvento(red, ensayo.evento)).rejects.toThrow(/rpc-sin-respuesta/);
    conEntradas([conValor(delEvento, () => xdr.ScVal.scvU32(1))]);
    await expect(leerEvento(red, ensayo.evento)).rejects.toThrow(/v3-ilegible/);
  });
});
