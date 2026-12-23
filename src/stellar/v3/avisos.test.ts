import { hexToBytes } from "@noble/hashes/utils.js";
import { xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors-v3.json";
import type { Published } from "../../protocol/v3/avisos";
import { EventV3, type FirstSeal } from "../../protocol/v3/evento";
import { roundTimeOf } from "../../protocol/v3/ronda";
import { crearRpcRed } from "../rpc-red";
import { deUnEvento, filtroDe, leerAviso, leerAvisos, type AvisoCrudo } from "./avisos";
import { escribir, escribirCampos } from "./codigo";
import type { RedV3 } from "./contrato";
import ensayo from "./fixtures/ensayo.json";
import { AVISOS, TEMAS, type Tipo, type Valores } from "./forma";

type Crudo = (typeof ensayo.getEvents.events)[number];
const CRUDOS: readonly Crudo[] = ensayo.getEvents.events;
const [PRIMERO, SEGUNDO] = CRUDOS as [Crudo, Crudo];
const ULTIMO = ensayo.getEvents.latestLedger;
const VIEJO = ensayo.getEvents.oldestLedger;
const ORGANIZADORA = "GDR6XOP6EGZSVRVE6O7OHZSPYPCWRMDECMGPVFXCXW3CGJ5FERYP5DFP";

const redNueva = (): RedV3 => ({ red: "testnet", contractId: ensayo.contrato, passphrase: "x", rpc: crearRpcRed("testnet", ["https://rpc.example.org/"]) });

interface Pedido {
  startLedger?: number;
  filters: { contractIds: string[]; topics: string[][] }[];
  pagination: { limit: number; cursor?: string };
}

const finDe = (bloque: number): string => `00${((BigInt(bloque) + 1n) << 32n) - 1n}-4294967295`;
const bloqueDe = (cursor: string): number => Number(BigInt(cursor.split("-")[0] ?? "") >> 32n);
const rechazo = (message: string, code = -32600): Response => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code, message } }));

/**
 * ¿Un aviso con esos temas pasa ese filtro? Como dice la documentación de Stellar (`getEvents`): `*` vale por un tema, `**` va al
 * final y vale por los que haya, sin `**` la cantidad tiene que ser la misma, y los segmentos van de uno a cuatro sin contar `**`.
 */
function pasa(filtro: readonly string[], temas: readonly string[]): boolean {
  const abierto = filtro.at(-1) === "**";
  const segmentos = abierto ? filtro.slice(0, -1) : filtro;
  if (segmentos.length < 1 || segmentos.length > 4 || segmentos.includes("**")) throw new Error("la red no acepta ese filtro");
  return (abierto ? temas.length >= segmentos.length : temas.length === segmentos.length) && segmentos.every((s, i) => s === "*" || s === temas[i]);
}

/** Un RPC que busca de a 10.000 bloques por pedido, filtra y corta las páginas, como el de verdad. `antes` puede contestar otra cosa. */
function rpcConAvisos(avisos: readonly Crudo[], antes?: (n: number) => Response | null): Pedido[] {
  const pedidos: Pedido[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: Pedido };
    const bien = (result: unknown): Response => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    if (method === "getHealth") return bien({ status: "healthy", latestLedger: ULTIMO, oldestLedger: VIEJO });
    pedidos.push(params);
    const otra = antes?.(pedidos.length);
    if (otra) return otra;
    const { cursor, limit } = params.pagination;
    const desde = cursor === undefined ? (params.startLedger ?? 0) : bloqueDe(cursor);
    const hasta = Math.min(desde + 10_000, ULTIMO);
    const filtros = params.filters.flatMap((f) => f.topics);
    const pagina = avisos
      .filter((a) => a.ledger >= desde && a.ledger <= hasta && (cursor === undefined || a.id > cursor) && filtros.some((f) => pasa(f, a.topic)))
      .slice(0, limit);
    return bien({ events: pagina, cursor: pagina.length === limit ? pagina.at(-1)?.id : finDe(hasta), latestLedger: ULTIMO, oldestLedger: VIEJO });
  });
  return pedidos;
}

afterEach(() => vi.unstubAllGlobals());

/** Los campos de un aviso que no vinieron. */
const sinSaber = (aviso: object): string[] => Object.entries(aviso).flatMap(([campo, valor]) => (valor === undefined ? [campo] : []));

/** Un evento corto del contrato final, en la referencia: abre con la tanda 1, la graba, sella otra con quien no estaba y cierra. */
function publicadosPorElFinal(): readonly Published[] {
  const evento = new EventV3();
  const T0 = 1_789_568_265n;
  const [{ round, signature_uncompressed: firma }] = vectores.beacons as [(typeof vectores.beacons)[number]];
  const nace = roundTimeOf(BigInt(round));
  const by = ORGANIZADORA;
  const tanda: FirstSeal = {
    addCount: 9,
    addHash: "a1".repeat(32),
    retire: [],
    absent: [],
    prizes: 1,
    alternates: 1,
    pool: "remaining",
    when: { now: 30 },
    program: "07".repeat(32),
    meta: "Taza",
  };
  const apertura = { devices: [], flags: 0, maxBatches: 0, notBefore: 0n, endsAt: T0 + 43_200n, tailDays: 7, listLock: null, terms: "00".repeat(32), meta: "" };
  const otra = { ...tanda, addCount: 1, retire: [9], absent: [0], when: { at: BigInt(round) + 100n } };
  const pasos = [
    evento.open({ ...apertura, organizer: by, key: "0c".repeat(32), time: T0, validUntil: T0 + 240n, first: tanda, room: 100_171n }),
    evento.draw({ batch: 1, time: nace, signature: hexToBytes(firma) }),
    evento.seal({ ...otra, batch: 2, by, time: nace + 60n, validUntil: nace + 300n }),
    evento.close({ by, time: nace + 90n, openedAt: T0, batches: 2, absent: [] }),
  ];
  expect(pasos.map((p) => p.ok)).toEqual([true, true, true, true]);
  return evento.published;
}

/** Un aviso de la referencia como lo da la red: el nombre y sus temas en orden, y el resto en el dato. */
function comoLaRed(p: Published, i: number): Crudo {
  const tabla: { readonly [campo: string]: Tipo } = AVISOS[p.name];
  const lugares: { readonly [campo: string]: number } = TEMAS[p.name];
  const temas = p.topics as { readonly [campo: string]: Valores[Tipo] };
  const enOrden = Object.keys(lugares).sort((x, y) => (lugares[x] ?? 0) - (lugares[y] ?? 0));
  const topic = [xdr.ScVal.scvSymbol(p.name), ...enOrden.map((campo) => escribir(tabla[campo] as Tipo, temas[campo]))].map((v) => v.toXDR("base64"));
  const delDato = Object.fromEntries(Object.entries(tabla).filter(([campo]) => !(campo in lugares)));
  const id = `00${BigInt(ULTIMO) << 32n}-${String(i).padStart(10, "0")}`;
  return { ...PRIMERO, id, ledger: ULTIMO, topic, value: escribirCampos(delDato, p.data).toXDR("base64") };
}

describe("los avisos del contrato v3", () => {
  it("los ocho del evento de ensayo, en orden y con sus campos", async () => {
    rpcConAvisos(CRUDOS);
    const { avisos, recortado } = await leerAvisos(redNueva(), deUnEvento(ensayo.evento), { desde: PRIMERO.ledger });
    expect(recortado).toBe(false);
    expect(avisos.map((a) => a.name)).toEqual(["opened", "sealed", "drawn", "sealed", "drawn", "sealed", "drawn", "closed"]);
    expect(avisos.every((a) => a.id === ensayo.evento && Object.keys(a.otros).length === 0)).toBe(true);
    // Ese contrato es anterior al final. Lo que no publicaba es desconocido, y todo lo demás que el protocolo nombra vino.
    const NO_VIENE = { opened: ["opened_at"], sealed: ["opened_at", "when"], drawn: ["signature"], closed: ["opened_at"] };
    for (const a of avisos) expect(sinSaber(a), a.name).toEqual(NO_VIENE[a.name]);
    const [apertura, sello, grabada, segundo] = avisos;
    expect(apertura).toMatchObject({ organizer: ORGANIZADORA, room: 1000001n, list_lock: null, tx: PRIMERO.txHash, bloque: PRIMERO.ledger, hora: 1797899077n });
    expect(sello).toMatchObject({ batch: 1, prizes: 3, alternates: 2, everyone: false, round: 35031915n, valid_until: 1797899312n });
    expect(grabada).toMatchObject({ batch: 1, selected: [8, 11, 0, 10, 1] });
    expect(segundo).toMatchObject({ batch: 2, absent: [0], retire: [2], add_count: 2 });
    expect(avisos.at(-1)).toMatchObject({ batches: 3, absent: [] });
  });

  it("varios filtros van en un solo pedido, y vienen los que cumplen con alguno", async () => {
    const pedidos = rpcConAvisos(CRUDOS);
    const { avisos } = await leerAvisos(redNueva(), [filtroDe({ name: "opened", id: ensayo.evento }), filtroDe({ name: "sealed", batch: 2 })], { desde: PRIMERO.ledger });
    expect(avisos.map((x) => x.name)).toEqual(["opened", "sealed"]);
    expect(pedidos.every((p) => p.filters.length === 1 && p.filters[0]?.topics.length === 2)).toBe(true);
  });

  it("los del contrato final, enteros y con sus temas nuevos", async () => {
    const publicados = publicadosPorElFinal();
    expect(publicados.map((p) => p.name)).toEqual(["opened", "sealed", "drawn", "sealed", "closed"]);
    rpcConAvisos(publicados.map(comoLaRed));
    const { avisos } = await leerAvisos(redNueva(), deUnEvento(publicados[0]?.topics.id ?? ""), { desde: ULTIMO });
    expect(avisos).toHaveLength(publicados.length);
    avisos.forEach((a, i) => {
      const { name, topics, data } = publicados[i] as Published;
      expect(a, name).toMatchObject({ name, ...topics, ...data, otros: {} });
      expect(sinSaber(a), name).toEqual([]);
    });
    // Los campos que sumó el contrato final, uno por uno.
    const [apertura, sello, grabada, segundo, cierre] = avisos;
    expect(apertura).toMatchObject({ room: 100_171n, opened_at: 1_789_568_265n });
    expect(sello).toMatchObject({ commitment: "a1".repeat(32), opened_at: 1_789_568_265n, when: { now: 30 } });
    expect(grabada).toMatchObject({ signature: vectores.beacons[0]?.signature });
    expect(segundo).toMatchObject({ when: { at: 32_255_077n }, absent: [0], retire: [9] });
    expect(cierre).toMatchObject({ opened_at: 1_789_568_265n });
  });

  it("una búsqueda encuentra los de los dos contratos, y por un tema nuevo, los del final", async () => {
    const publicados = publicadosPorElFinal();
    const [apertura, sello] = publicados as readonly [Extract<Published, { name: "opened" }>, Extract<Published, { name: "sealed" }>];
    rpcConAvisos([...CRUDOS, ...publicados.map(comoLaRed)]);
    const cuantos = async (que: Parameters<typeof leerAvisos>[1]): Promise<number> => (await leerAvisos(redNueva(), que, { desde: PRIMERO.ledger })).avisos.length;
    // El de ensayo tiene un tema menos: pedir los que faltan con `*` lo dejaría afuera sin avisar.
    expect(await cuantos({ name: "opened" })).toBe(2);
    expect(await cuantos({ name: "sealed" })).toBe(5);
    expect(await cuantos({ name: "drawn" })).toBe(4);
    expect(await cuantos({ name: "closed" })).toBe(2);
    expect(await cuantos({ name: "opened", organizer: ORGANIZADORA })).toBe(2);
    for (const id of [ensayo.evento, apertura.topics.id]) expect(await cuantos({ name: "sealed", id, batch: 2 })).toBe(1);
    // Con un solo filtro: el Sorteo #N, y la misma lista sellada otra vez.
    expect(await cuantos({ name: "opened", room: apertura.topics.room })).toBe(1);
    expect(await cuantos({ name: "opened", room: 1n })).toBe(0);
    expect(await cuantos({ name: "sealed", commitment: sello.topics.commitment })).toBe(1);
  });

  it("sigue el cursor: una ventana vacía no es el final", async () => {
    // El evento está más de 30.000 bloques después de donde se empieza a buscar.
    const desde = PRIMERO.ledger - 35_000;
    const pedidos = rpcConAvisos(CRUDOS);
    const leido = await leerAvisos(redNueva(), deUnEvento(ensayo.evento), { desde });
    expect(leido.avisos).toHaveLength(8);
    expect([leido.desde, leido.hasta]).toEqual([desde, ULTIMO]);
    expect(pedidos).toHaveLength(4);
    // El primero dice desde dónde y los demás llevan solo el cursor: con los dos, la red los rechaza.
    expect(pedidos.map((p) => p.startLedger)).toEqual([desde, undefined, undefined, undefined]);
    expect(pedidos.map((p) => p.pagination.cursor && bloqueDe(p.pagination.cursor))).toEqual([undefined, desde + 10_000, desde + 20_000, desde + 30_000]);
  });

  it("una página llena sigue en la próxima, sin perder ni repetir ninguno", async () => {
    // 2.400 avisos en dos bloques seguidos: la página se corta a mitad de un bloque, también en el último.
    const muchos = Array.from({ length: 2_400 }, (_, i): Crudo => {
      const ledger = i < 1_200 ? ULTIMO - 1 : ULTIMO;
      return { ...SEGUNDO, ledger, id: `00${BigInt(ledger) << 32n}-${String(i).padStart(10, "0")}` };
    });
    const pedidos = rpcConAvisos(muchos);
    const { avisos } = await leerAvisos(redNueva(), { name: "sealed" }, { desde: ULTIMO - 5 });
    expect(avisos.map((a) => a.numero)).toEqual(muchos.map((m) => m.id));
    expect(pedidos).toHaveLength(3);
  });

  it("pide solo lo que busca, y los temas que se sumen después no lo dejan sin nada", async () => {
    const pedidos = rpcConAvisos([]);
    const red = redNueva();
    const opciones = { desde: ULTIMO };
    await leerAvisos(red, { name: "opened", organizer: ORGANIZADORA }, opciones);
    await leerAvisos(red, { name: "sealed", id: ensayo.evento, batch: 1 }, opciones);
    await leerAvisos(red, { name: "closed" }, opciones);
    await leerAvisos(red, deUnEvento(ensayo.evento), opciones);
    await leerAvisos(red, { name: "opened", room: 100_171n }, opciones);
    // Los mismos bytes que la red puso en los temas de los dos primeros avisos.
    const [apertura, id, cuenta] = PRIMERO.topic;
    const [sello, , tanda] = SEGUNDO.topic;
    expect(pedidos.map((p) => p.filters[0]?.topics)).toEqual([
      [[apertura, "*", cuenta, "**"]],
      [[sello, id, tanda, "**"]],
      [[xdr.ScVal.scvSymbol("closed").toXDR("base64"), "**"]],
      [["*", id, "**"]],
      [[apertura, "*", "*", escribir("u64", 100_171n).toXDR("base64"), "**"]],
    ]);
    expect(pedidos.every((p) => p.filters[0]?.contractIds[0] === ensayo.contrato)).toBe(true);
  });

  it("si la red está llena o el nodo va atrasado, repite el mismo pedido con el mismo cursor", async () => {
    const esperas: number[] = [];
    const pedidos = rpcConAvisos(CRUDOS, (n) =>
      n === 2 ? new Response("", { status: 429 }) : n === 3 ? rechazo(`startLedger must be within the ledger range: ${VIEJO} - 1`) : null,
    );
    const { avisos } = await leerAvisos(redNueva(), deUnEvento(ensayo.evento), { desde: PRIMERO.ledger - 15_000, dormir: async (ms) => void esperas.push(ms) });
    expect(avisos).toHaveLength(8);
    expect(esperas).toEqual([1_000, 2_000]);
    expect(new Set(pedidos.slice(1, 4).map((p) => p.pagination.cursor)).size).toBe(1);
  });

  it("si no pudo mirar todo, lanza: nunca devuelve una lista a medias", async () => {
    const leer = (desde: number): Promise<unknown> => leerAvisos(redNueva(), deUnEvento(ensayo.evento), { desde, dormir: async () => {} });
    rpcConAvisos(CRUDOS, (n) => (n > 1 ? new Response("", { status: 503 }) : null));
    await expect(leer(PRIMERO.ledger - 15_000)).rejects.toThrow("HTTP 503");
    // Un rechazo con sentido no se repite.
    const pedidos = rpcConAvisos(CRUDOS, () => rechazo("invalid parameters", -32602));
    await expect(leer(PRIMERO.ledger)).rejects.toThrow("invalid parameters");
    expect(pedidos).toHaveLength(1);
    const quieto = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { events: [], cursor: finDe(VIEJO + 50), latestLedger: ULTIMO } });
    rpcConAvisos(CRUDOS, () => new Response(quieto));
    await expect(leer(VIEJO + 20)).rejects.toThrow(/no avanza/);
  });

  it("dice si quedó algo más viejo sin mirar, y no pasa del bloque pedido", async () => {
    const pedidos = rpcConAvisos(CRUDOS);
    const leer = (opciones?: { desde?: number; hasta?: number }): ReturnType<typeof leerAvisos> => leerAvisos(redNueva(), deUnEvento(ensayo.evento), opciones);
    const todo = await leer();
    expect(todo).toMatchObject({ recortado: true, hasta: ULTIMO });
    expect(todo.avisos).toHaveLength(8);
    // Un poco después del más viejo, que la red puede borrar mientras se lee.
    expect(todo.desde).toBeGreaterThan(VIEJO);
    expect(pedidos[0]?.startLedger).toBe(todo.desde);
    expect((await leer({ desde: 1 })).recortado).toBe(true);
    expect((await leer({ desde: VIEJO })).recortado).toBe(false);
    const parte = await leer({ desde: PRIMERO.ledger, hasta: PRIMERO.ledger });
    expect(parte.avisos.map((a) => a.name)).toEqual(["opened", "sealed"]);
    expect(parte.hasta).toBe(PRIMERO.ledger);
    pedidos.length = 0;
    const futuro = await leer({ desde: ULTIMO + 5 });
    expect([futuro.avisos.length, futuro.hasta, pedidos.length]).toEqual([0, ULTIMO, 0]);
  });
});

describe("un aviso suelto", () => {
  /** El mismo aviso con un campo pasado del dato a los temas, y otros sumados al dato. */
  function delFuturo(crudo: Crudo, aLosTemas: string, sumados: Record<string, xdr.ScVal> = {}): AvisoCrudo & { topic: string[] } {
    const valor = xdr.ScVal.fromXDR(crudo.value, "base64");
    const filas = valor.type === "scvMap" ? (valor.map ?? []) : [];
    const movida = filas.find((f) => f.key.type === "scvSymbol" && f.key.sym.toString() === aLosTemas);
    if (!movida) throw new Error(`falta ${aLosTemas}`);
    const nuevas = Object.entries(sumados).map(([n, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(n), val }));
    const value = xdr.ScVal.scvMap([...filas.filter((f) => f !== movida), ...nuevas]).toXDR("base64");
    return { ...crudo, topic: [...crudo.topic, movida.val.toXDR("base64")], value };
  }

  it("se lee igual si un campo pasa del dato a los temas, sin importar en qué lugar quede", () => {
    const apertura = delFuturo(PRIMERO, "room");
    expect(leerAviso(PRIMERO)).not.toBeNull();
    expect(leerAviso(apertura)).toEqual(leerAviso(PRIMERO));
    expect(leerAviso(delFuturo(SEGUNDO, "add_hash"))).toEqual(leerAviso(SEGUNDO));
    const [nombre = "", id = "", cuenta = "", sala = ""] = apertura.topic;
    expect(leerAviso({ ...apertura, topic: [nombre, id, sala, cuenta] })).toEqual(leerAviso(PRIMERO));
  });

  it("lo que el contrato sume y no se conozca queda aparte", () => {
    const aviso = leerAviso(delFuturo(SEGUNDO, "add_hash", { campo_nuevo: escribir("cuando", { now: 30 }) }));
    expect(aviso?.otros).toEqual({ campo_nuevo: ["Now", 30] });
  });

  it("un campo que no vino es desconocido, y un aviso de otro nombre o sin su evento no se toma", () => {
    const sinDato = leerAviso({ ...SEGUNDO, value: xdr.ScVal.scvMap([]).toXDR("base64") });
    expect(sinDato).toMatchObject({ name: "sealed", id: ensayo.evento, batch: 1, round: undefined, absent: undefined });
    for (const nombre of ["otro", "constructor", "toString"]) {
      expect(leerAviso({ ...PRIMERO, topic: [xdr.ScVal.scvSymbol(nombre).toXDR("base64"), ...PRIMERO.topic.slice(1)] }), nombre).toBeNull();
    }
    expect(leerAviso({ ...PRIMERO, topic: PRIMERO.topic.slice(0, 1) })).toBeNull();
    expect(leerAviso({ ...PRIMERO, txHash: undefined })).toBeNull();
    expect(leerAviso({ ...PRIMERO, ledgerClosedAt: undefined })?.hora).toBeUndefined();
  });
});
