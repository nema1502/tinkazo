import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { Address, xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { auditBook, type BookReport } from "../../protocol/v3/auditoria-del-libro";
import { BookInMemory, NUMBER_AT, ORGANIZER, SIGNATURE_48, SERIES } from "../../protocol/v3/ayuda-del-libro";
import type { Published } from "../../protocol/v3/avisos";
import { crearRpcRed } from "../rpc-red";
import { escribir, escribirCampos } from "./codigo";
import type { RedV3 } from "./contrato";
import { AVISOS, CLAVES, EVENTO, TANDA, TEMAS, type Tipo, type Valores } from "./forma";
import { marcaDelNumero, mirarElLibro } from "./libro";

const CONTRATO = "CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW";
const red = (): RedV3 => ({ red: "testnet", contractId: CONTRATO, passphrase: "Test SDF Network ; September 2015", rpc: crearRpcRed("testnet", ["https://rpc.example.org/"]) });
const sinDormir = { dormir: async (): Promise<void> => undefined };
const BLOQUE = 6_400_000;

/* ------------------------------- el contrato en memoria, contado como lo cuenta la red */

const { temporary } = xdr.ContractDataDurability;
const contract = new Address(CONTRATO).toScAddress();
/** Una entrada del estado: su llave y lo que guarda. */
function entrada(nombre: string, resto: readonly xdr.ScVal[], val: xdr.ScVal): { key: string; xdr: string; liveUntilLedgerSeq: number } {
  const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(nombre), ...resto]);
  return {
    key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability: temporary })).toXDR("base64"),
    xdr: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract, key, durability: temporary, val })).toXDR("base64"),
    liveUntilLedgerSeq: BLOQUE + 1_000,
  };
}
function delEstado(book: BookInMemory, id: string): ReturnType<typeof entrada>[] {
  const e = book.contract.event(id);
  const abierto = e?.published[0];
  if (!e || abierto?.name !== "opened") return [];
  const d = abierto.data;
  const ultima = e.batches.at(-1);
  const evento = {
    devices: d.devices, flags: d.flags, maxBatches: d.max_batches, notBefore: d.not_before, endsAt: d.ends_at, tailDays: d.tail_days, listLock: d.list_lock, terms: d.terms, meta: d.meta,
    organizer: ORGANIZER, key: "00".repeat(32), openedAt: d.opened_at, room: abierto.topics.room, closed: e.isClosed, batches: e.batches.length, count: ultima?.count ?? 0,
    commitment: bytesToHex(ultima?.commitment ?? new Uint8Array(32)), won: [], retired: [],
  };
  const numero = escribir("huella", id);
  return [
    entrada(CLAVES.evento, [numero], escribirCampos(EVENTO, evento)),
    ...e.batches.map((b) => entrada(CLAVES.tanda, [numero, escribir("u32", b.batch)], escribirCampos(TANDA, { ...b, commitment: bytesToHex(b.commitment), randomness: b.selected ? bytesToHex(sha256(hexToBytes(SIGNATURE_48))) : null }))),
  ];
}
/** Los avisos de un evento, con el nombre y sus temas en orden y el resto en el dato. */
const losAvisos = (publicados: readonly Published[]): { value: string }[] =>
  publicados.map((p, i) => {
    const tabla: { readonly [campo: string]: Tipo } = AVISOS[p.name];
    const lugares: { readonly [campo: string]: number } = TEMAS[p.name];
    const temas = p.topics as { readonly [campo: string]: Valores[Tipo] };
    const enOrden = Object.keys(lugares).sort((x, y) => (lugares[x] ?? 0) - (lugares[y] ?? 0));
    const topic = [xdr.ScVal.scvSymbol(p.name), ...enOrden.map((c) => escribir(tabla[c] as Tipo, temas[c]))].map((v) => v.toXDR("base64"));
    const dato = Object.fromEntries(Object.entries(tabla).filter(([c]) => !(c in lugares)));
    return { id: `00${BigInt(BLOQUE) << 32n}-${String(i).padStart(10, "0")}`, txHash: "ab".repeat(32), ledger: BLOQUE, ledgerClosedAt: "2026-09-16T10:00:00Z", topic, value: escribirCampos(dato, p.data).toXDR("base64") };
  });

/** Qué le falta a la red: el estado de unos números, sus avisos, o un método que no contesta. */
interface Falta {
  readonly estado?: (id: string) => boolean;
  readonly tandas?: boolean;
  readonly avisos?: boolean;
  readonly metodo?: string;
  /** Un método que contesta desde un nodo que va cinco bloques atrás, sin lo último, y cuántas veces. */
  readonly atrasado?: { readonly metodo: string; readonly veces: number };
  /** El texto de cada apertura, con bytes que no son texto. */
  readonly textoRoto?: boolean;
}
/** Cambia un texto en los bytes de una respuesta, sin tocar su largo. */
const romper = (base64: string): string => {
  const bytes = Buffer.from(base64, "base64");
  for (let i = bytes.indexOf("Bonos 2027 #"); i >= 0; i = bytes.indexOf("Bonos 2027 #")) bytes[i] = 0xff;
  return bytes.toString("base64");
};
function conRed(book: BookInMemory, ids: readonly string[], falta: Falta = {}, desdeQueBloque: number[] = []): string[] {
  const pedidos: string[] = [];
  let atrasos = falta.atrasado?.veces ?? 0;
  const entradas = ids.filter((id) => !falta.estado?.(id)).flatMap((id) => delEstado(book, id).slice(0, falta.tandas ? 1 : undefined)).map((e) => (falta.textoRoto ? { ...e, xdr: romper(e.xdr) } : e));
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: { keys: string[]; transaction: string; startLedger?: number; filters: { topics: string[][] }[] } };
    pedidos.push(method);
    if (params?.startLedger !== undefined) desdeQueBloque.push(params.startLedger);
    if (method === falta.metodo) return new Response("no", { status: 503 });
    const contesta: { readonly [m: string]: () => unknown } = {
      getLatestLedger: () => ({ sequence: BLOQUE, closeTime: String(book.now) }),
      getLedgerEntries: () => ({ entries: entradas.filter((e) => params.keys.includes(e.key)), latestLedger: BLOQUE }),
      simulateTransaction: () => {
        const pedido = Buffer.from(params.transaction, "base64").toString("hex");
        const usado = ids.some((id) => pedido.includes(id) && book.contract.durableKeyUsed(id));
        return { latestLedger: BLOQUE, results: [{ xdr: escribir("siNo", usado).toXDR("base64") }] };
      },
      getHealth: () => ({ status: "healthy", latestLedger: BLOQUE, oldestLedger: BLOQUE - 100_000 }),
      getEvents: () => {
        const cual = ids.find((id) => params.filters[0]?.topics[0]?.includes(escribir("huella", id).toXDR("base64")));
        const events = falta.avisos || !cual ? [] : losAvisos(book.contract.event(cual)?.published ?? []).map((a) => (falta.textoRoto ? { ...a, value: romper(a.value) } : a));
        return { events, cursor: `00${((BigInt(BLOQUE) + 1n) << 32n) - 1n}-4294967295`, latestLedger: BLOQUE };
      },
    };
    const viejo = BLOQUE - 5;
    const atrasada: { readonly [m: string]: unknown } = {
      getLedgerEntries: { entries: [], latestLedger: viejo },
      simulateTransaction: { latestLedger: viejo, results: [{ xdr: escribir("siNo", false).toXDR("base64") }] },
      getEvents: { events: [], cursor: `00${((BigInt(viejo) + 1n) << 32n) - 1n}-4294967295`, latestLedger: viejo },
    };
    const tarde = method === falta.atrasado?.metodo && atrasos-- > 0;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: tarde ? atrasada[method] : contesta[method]?.() }));
  });
  return pedidos;
}
afterEach(() => vi.unstubAllGlobals());

/** El 1 libre, el 2 abierto sin sellar, el 3 sin grabar, el 4 sin cerrar, el 5 entero y el 6 con 64 tandas. */
function unoDeCada(): BookInMemory {
  const book = new BookInMemory();
  book.open(2, { change: { first: null } });
  for (const n of [3, 4, 5]) book.open(n);
  book.open(6, { change: { maxBatches: 64 } });
  book.now = NUMBER_AT + 5n;
  book.record(4);
  book.record(5);
  book.close(5);
  return book;
}
const ESTADOS = ["free", "opened-not-sealed", "sealed-not-recorded", "drawn-not-closed", "drawn-once", "could-draw-more"];
const TODOS = [1, 2, 3, 4, 5, 6];
const auditar = (book: BookInMemory): Promise<BookReport> => auditBook({ ...book.audit, upTo: 6, look: mirarElLibro(red(), sinDormir) });

describe("mirar un libro en la red", () => {
  it("con todo en el estado, da lo mismo que mirar el contrato", async () => {
    const book = unoDeCada();
    const pedidos = conRed(book, TODOS.map(book.id));
    const r = await auditar(book);
    expect(r.numbers.map((n) => n.state)).toEqual(ESTADOS);
    expect(r).toEqual(await auditBook({ ...book.audit, upTo: 6 }));
    // La marca solo se pregunta por el que no está, y los avisos, por el que cerró.
    expect(pedidos.filter((m) => m === "simulateTransaction")).toHaveLength(1);
    expect(pedidos.filter((m) => m === "getEvents")).toHaveLength(1);
    expect(r.numbers.map((n) => n.absences)).toEqual([null, null, null, null, "none", null]);
  });

  it("vencidos los eventos, los avisos cuentan lo mismo", async () => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { estado: () => true });
    expect(await auditar(book)).toEqual(await auditBook({ ...book.audit, upTo: 6 }));
  });

  it("vencida solo la tanda, también se busca en los avisos", async () => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { tandas: true });
    expect((await auditar(book)).numbers.map((n) => n.state)).toEqual(ESTADOS);
    conRed(book, TODOS.map(book.id), { tandas: true, avisos: true });
    const r = await auditar(book);
    expect(r.numbers.map((n) => n.state)).toEqual(["free", "opened-not-sealed", "unknown", "unknown", "unknown", "unknown"]);
  });

  it("sin el estado ni los avisos se sabe que se usó, y nada más", async () => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { estado: () => true, avisos: true });
    const r = await auditar(book);
    expect(r.numbers.map((n) => [n.state, n.used, n.why])).toEqual([["free", false, undefined], ...Array(5).fill(["unknown", true, "already-gone"])]);
    expect(r.holes).toEqual([1]);
  });

  it("con el evento vivo, las ausencias se buscan en el aviso del cierre, y si no se ven queda dicho", async () => {
    const book = unoDeCada();
    book.close(4, ORGANIZER, [0]);
    conRed(book, TODOS.map(book.id));
    expect((await auditar(book)).numbers[3]).toMatchObject({ state: "drawn-once", color: "yellow", recipe: ["absences"], absences: "declared" });
    for (const falta of [{ avisos: true }, { metodo: "getEvents" }, { metodo: "getHealth" }]) {
      conRed(book, TODOS.map(book.id), falta);
      expect((await auditar(book)).numbers[3], JSON.stringify(falta)).toMatchObject({ state: "drawn-once", absences: "not-seen" });
    }
  });

  it("el cierre se busca desde que se abrió: antes no pudo cerrar, y no hace falta recorrer los siete días", async () => {
    const book = unoDeCada();
    const desde: number[] = [];
    conRed(book, TODOS.map(book.id), {}, desde);
    expect((await auditar(book)).numbers[4]?.absences).toBe("none");
    // Entre la apertura y la hora con que se mira pasaron 65 segundos, y entre dos bloques pasa uno como poco.
    expect(desde).toEqual([BLOQUE - 65]);
    // Abierto hace mucho, desde lo más viejo que guarda la red.
    book.now += 200_000n;
    desde.length = 0;
    conRed(book, TODOS.map(book.id), {}, desde);
    expect((await auditar(book)).numbers[4]?.absences).toBe("none");
    expect(desde).toEqual([BLOQUE - 100_000 + 12]);
  });

  it.each([false, true])("un texto de la apertura que no es texto no traba la auditoría, queda dicho (vencido: %s)", async (vencido) => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { textoRoto: true, estado: () => vencido });
    expect((await auditar(book)).numbers[4]).toMatchObject({ state: "drawn-once", color: "yellow", recipe: ["not-its-announcement"] });
  });

  it("las ausencias que trae el aviso del cierre quedan a la vista", async () => {
    const book = unoDeCada();
    const id = book.id(4);
    const cerrado = book.contract.close(id, { by: ORGANIZER, openedAt: book.now - 65n, batches: 1, absent: [0], time: book.now });
    expect(cerrado).toEqual({ ok: true });
    conRed(book, TODOS.map(book.id), { estado: () => true });
    expect((await auditar(book)).numbers[3]).toMatchObject({ state: "drawn-once", color: "yellow", recipe: ["absences"] });
  });

  it.each(["getLatestLedger", "getLedgerEntries", "simulateTransaction", "getEvents"])("si %s no contesta, no se inventa un estado", async (metodo) => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { metodo, estado: () => true });
    const r = await auditBook({ organizer: ORGANIZER, series: SERIES, upTo: 5, look: mirarElLibro(red(), sinDormir), signatureOf: async () => null });
    // Sin los avisos ya se sabía que se usaron, y eso queda dicho.
    const used = metodo === "getEvents" ? true : null;
    for (const n of r.numbers.slice(1)) expect(n).toMatchObject({ state: "unknown", why: "could-not-look", used });
    expect(r).toMatchObject(used ? { holes: [1], maybeHoles: [] } : { holes: [] });
    // El 1 no necesita los avisos: la marca ya contestó que está libre.
    expect(r.numbers[0]?.state).toBe(metodo === "getEvents" ? "free" : "unknown");
  });

  it("con el evento a la vista y sin poder buscar su tanda, queda lo que se leyó", async () => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { tandas: true, metodo: "getEvents" });
    const r = await auditar(book);
    expect(r.numbers[4]).toMatchObject({ state: "unknown", why: "could-not-look", used: true, openedAt: NUMBER_AT - 60n, batches: 1, closed: true });
    expect(r.numbers[1]?.state).toBe("opened-not-sealed");
  });

  /** Dos lecturas seguidas pueden venir de dos nodos. Una más vieja que la hora daría por libre un número usado, o por sin grabar uno grabado. */
  it.each([
    ["getLedgerEntries", false],
    ["simulateTransaction", true],
    ["getEvents", true],
  ])("si %s contesta desde un nodo atrasado, pregunta de nuevo, y si sigue no inventa", async (metodo, vencido) => {
    const book = unoDeCada();
    const estado = (): boolean => vencido;
    conRed(book, [book.id(5)], { estado, atrasado: { metodo, veces: 1 } });
    const mirar = mirarElLibro(red(), sinDormir);
    expect(await mirar(book.id(5))).toEqual(await book.look(book.id(5)));
    conRed(book, [book.id(5)], { estado, atrasado: { metodo, veces: 1_000 } });
    if (metodo === "getEvents") expect(await mirar(book.id(5))).toEqual({ time: book.now, used: true, event: null, cutShort: true });
    else await expect(mirar(book.id(5))).rejects.toThrow(/rpc-sin-respuesta/);
  });

  it("la marca se le pregunta al contrato con ese número, y una respuesta rara no es un no", async () => {
    const id = "5e".repeat(32);
    let transaccion = "";
    const contesta = (result: unknown): void => {
      vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
        transaccion = (JSON.parse(init.body) as { params: { transaction: string } }).params.transaction;
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
      });
    };
    const si = [{ xdr: escribir("siNo", true).toXDR("base64") }];
    contesta({ latestLedger: BLOQUE, results: si });
    expect(await marcaDelNumero(red(), id)).toEqual({ bloque: BLOQUE, usado: true });
    const bytes = Buffer.from(transaccion, "base64").toString("hex");
    expect(bytes).toContain(Buffer.from("durable_key_used").toString("hex"));
    expect(bytes).toContain(id);
    for (const mal of [{}, { error: "HostError" }, { results: [] }, { latestLedger: BLOQUE, results: [{ xdr: xdr.ScVal.scvU32(0).toXDR("base64") }] }, { results: si }]) {
      contesta(mal);
      await expect(marcaDelNumero(red(), id)).rejects.toThrow(/rpc-sin-respuesta/);
    }
  });
});
