import { Keypair, xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_BATCHES } from "../../protocol/v3/constantes";
import { crearRpcRed } from "../rpc-red";
import { escribir } from "./codigo";
import type { RedV3 } from "./contrato";
import ensayo from "./fixtures/ensayo.json";
import { leerAperturaHecha, leerEvento, leerEventos, leerTanda, mirarEvento } from "./lecturas";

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
/** Las mismas filas, con otro valor en una. */
const cambiando = (nombre: string, val: xdr.ScVal) => (filas: xdr.ScMapEntry[]): xdr.ScMapEntry[] => filas.map((f) => (nombreDe(f) === nombre ? fila(nombre, val) : f));

describe("lo que el contrato v3 guarda de un evento", () => {
  it("varios eventos en un solo pedido, sin sus tandas. El que ya no está no viene", async () => {
    const pedidos = conEntradas(ensayo.getLedgerEntries.entries);
    const eventos = await leerEventos(red, [ensayo.evento, "77".repeat(32)]);
    expect(pedidos.map((k) => k.length)).toEqual([2]);
    expect([...eventos.keys()]).toEqual([ensayo.evento]);
    expect(eventos.get(ensayo.evento)).toEqual((await leerEvento(red, ensayo.evento)).evento);
  });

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
    // El de ensayo es anterior al final y no guarda la hora de la apertura: es desconocida, y todo lo demás vino.
    const sinSaber = [evento, ...tandas].map((leido) => Object.entries(leido ?? {}).flatMap(([campo, valor]) => (valor === undefined ? [campo] : [])));
    expect(sinSaber).toEqual([["openedAt"], [], [], []]);
  });

  it("una tanda sola, y una sin grabar tiene sus elegidos en null", async () => {
    const pedidos = conEntradas(ensayo.getLedgerEntries.entries);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda?.selected).toEqual([8, 11, 0, 10, 1]);
    expect(await leerTanda(red, ensayo.evento, 4)).toEqual({ bloque: BLOQUE, tanda: null });
    // Con su evento, en el mismo pedido.
    expect(pedidos.map((k) => k.length)).toEqual([2, 2]);
    const vacia = xdr.ScVal.scvVoid();
    conEntradas([delEvento, conFilas(conFilas(primera, cambiando("selected", vacia)), cambiando("randomness", vacia))]);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda).toMatchObject({ selected: null, randomness: null, prizes: 3 });
  });

  it("una tanda vieja de otra apertura de la misma clave no es de este evento, como en `get_batch`", async () => {
    // El evento de ahora selló una sola, y de la apertura anterior siguen vivas la 2 y la 3.
    conEntradas([conFilas(delEvento, cambiando("batches", escribir("u32", 1))), ...deTandas]);
    expect((await leerEvento(red, ensayo.evento)).tandas.map((t) => t.batch)).toEqual([1]);
    expect((await leerTanda(red, ensayo.evento, 1)).tanda).not.toBeNull();
    expect((await leerTanda(red, ensayo.evento, 2)).tanda).toBeNull();
    // Si el evento ya no está, tampoco hay tandas.
    conEntradas(deTandas);
    expect(await leerEvento(red, ensayo.evento)).toEqual({ bloque: BLOQUE, evento: null, tandas: [] });
    expect(await leerTanda(red, ensayo.evento, 1)).toEqual({ bloque: BLOQUE, tanda: null });
  });

  it("con el contrato final viene la hora de la apertura, y lo que sume otro más nuevo queda aparte", async () => {
    conEntradas([conFilas(delEvento, (filas) => [...filas, fila("opened_at", escribir("u64", 1797899077n)), fila("campo_nuevo", escribir("u64", 7n))])]);
    expect((await leerEvento(red, ensayo.evento)).evento).toMatchObject({ openedAt: 1797899077n, otros: { campo_nuevo: 7n }, count: 14 });
  });

  it("un campo que falta o vino con otra forma es desconocido, y no un error", async () => {
    const sinGanadores = conFilas(delEvento, (filas) => filas.filter((f) => nombreDe(f) !== "won"));
    conEntradas([conFilas(sinGanadores, cambiando("batches", escribir("texto", "3"))), ...deTandas]);
    const { evento, tandas } = await leerEvento(red, ensayo.evento);
    expect(evento).toMatchObject({ won: undefined, batches: undefined, count: 14 });
    // No saber cuántas selló no quiere decir que no haya ninguna.
    expect(tandas.map((t) => t.batch)).toEqual([1, 2, 3]);
    // Un vacío donde el contrato no lo deja tampoco es "nada": es que no se sabe.
    const vacio = xdr.ScVal.scvVoid();
    conEntradas([conFilas(delEvento, cambiando("batches", vacio)), conFilas(conFilas(primera, cambiando("count", vacio)), cambiando("selected", vacio))]);
    const leido = await leerEvento(red, ensayo.evento);
    expect(leido.evento?.batches).toBeUndefined();
    expect(leido.tandas).toMatchObject([{ batch: 1, count: undefined, selected: null }]);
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

describe("lo que contestó la apertura", () => {
  const id = ensayo.evento;
  const recibo = (campos: Record<string, xdr.ScVal>): xdr.ScVal => xdr.ScVal.scvMap(Object.entries(campos).map(([nombre, val]) => fila(nombre, val)));
  const delFinal = { id: escribir("huella", id), opened_at: escribir("u64", 1797899077n), room: escribir("u64", 100001n), round: escribir("u64", 35031915n) };

  it("trae el número del evento, la hora de su bloque, la sala y la ronda de la tanda 1 si vino", () => {
    expect(leerAperturaHecha(recibo(delFinal))).toEqual({ id, openedAt: 1797899077n, room: 100001n, round: 35031915n, otros: {} });
    expect(leerAperturaHecha(recibo({ ...delFinal, round: xdr.ScVal.scvVoid() }))).toMatchObject({ round: null });
  });

  it("sin la hora, como la del contrato de ensayo, es desconocida y no se inventa", () => {
    const { opened_at: _hora, ...deEnsayo } = delFinal;
    expect(leerAperturaHecha(recibo(deEnsayo))).toEqual({ id, openedAt: undefined, room: 100001n, round: 35031915n, otros: {} });
    expect(leerAperturaHecha(xdr.ScVal.scvVoid())).toBeNull();
  });
});

describe("la mirada para decidir sobre un pedido", () => {
  const CUENTA = "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP";
  const llave = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(CUENTA).xdrPublicKey() })).toXDR("base64");
  const cuenta = (seqNum: bigint): Entrada => {
    const entrada = new xdr.AccountEntry({
      accountId: Keypair.fromPublicKey(CUENTA).xdrPublicKey(),
      balance: 1n,
      seqNum,
      numSubEntries: 0,
      inflationDest: null,
      flags: 0,
      homeDomain: "",
      thresholds: new Uint8Array([1, 0, 0, 0]),
      signers: [],
      ext: xdr.AccountEntryExt.v0(),
    });
    // Una cuenta no vence, y la red lo dice con un cero.
    return { ...delEvento, key: llave, xdr: xdr.LedgerEntryData.account(entrada).toXDR("base64"), liveUntilLedgerSeq: 0 };
  };

  it("trae el evento, la tanda y la secuencia de la cuenta en un solo pedido", async () => {
    const pedidos = conEntradas([...ensayo.getLedgerEntries.entries, cuenta(9_007_199_254_740_993n)]);
    const m = await mirarEvento(red, ensayo.evento, [2], CUENTA);
    expect(pedidos.map((k) => k.length)).toEqual([3]);
    expect(m).toMatchObject({ bloque: BLOQUE, secuencia: 9_007_199_254_740_993n, evento: { batches: 3 } });
    expect(m.tandas.map((t) => t.batch)).toEqual([2]);
  });

  it("la secuencia viene aunque el evento no esté, y es null si la cuenta no existe", async () => {
    conEntradas([cuenta(5n)]);
    expect(await mirarEvento(red, ensayo.evento, [1], CUENTA)).toEqual({ bloque: BLOQUE, evento: null, tandas: [], secuencia: 5n });
    conEntradas(ensayo.getLedgerEntries.entries);
    expect((await mirarEvento(red, ensayo.evento, [1], CUENTA)).secuencia).toBeNull();
  });
});
