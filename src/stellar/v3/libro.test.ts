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
/** Lo que guarda la red de mentira, y cuántas páginas lleva leerlo aunque no haya ningún aviso. */
const GUARDA = 120_000;
const PAGINAS = 12;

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
const losAvisos = (publicados: readonly Published[], bloque = BLOQUE): { value: string; ledger: number; topic: string[] }[] =>
  publicados.map((p, i) => {
    const tabla: { readonly [campo: string]: Tipo } = AVISOS[p.name];
    const lugares: { readonly [campo: string]: number } = TEMAS[p.name];
    const temas = p.topics as { readonly [campo: string]: Valores[Tipo] };
    const enOrden = Object.keys(lugares).sort((x, y) => (lugares[x] ?? 0) - (lugares[y] ?? 0));
    const topic = [xdr.ScVal.scvSymbol(p.name), ...enOrden.map((c) => escribir(tabla[c] as Tipo, temas[c]))].map((v) => v.toXDR("base64"));
    const dato = Object.fromEntries(Object.entries(tabla).filter(([c]) => !(c in lugares)));
    return { id: `00${BigInt(bloque) << 32n}-${String(i).padStart(10, "0")}`, txHash: "ab".repeat(32), ledger: bloque, ledgerClosedAt: "2026-09-16T10:00:00Z", topic, value: escribirCampos(dato, p.data).toXDR("base64") };
  });

/** Qué le falta a la red: el estado de unos números, sus avisos, o un método que no contesta. */
interface Falta {
  /** El último bloque, si no es siempre el mismo. */
  readonly reloj?: { bloque: number };
  /** En qué bloque se publicaron los avisos de un número, si no fue en el de siempre. */
  readonly bloqueDe?: (id: string) => number;
  /** Cuántas veces no contesta `metodo`. Sin esto, nunca. */
  readonly veces?: number;
  /** Todo se abrió en el bloque siguiente, entre la primera lectura del evento y la de la marca. Los avisos llegan un poco después. */
  readonly recienAbierto?: boolean;
  readonly estado?: (id: string) => boolean;
  readonly tandas?: boolean;
  readonly avisos?: boolean;
  readonly metodo?: string;
  /** Un método que contesta desde un nodo que va atrás, sin lo último, cuántas veces y cuántos bloques: cinco, si no se dice. */
  readonly atrasado?: { readonly metodo: string; readonly veces: number; readonly bloques?: number };
  /** Desde qué bloque los avisos no contestan. Los de antes, sí. */
  readonly cortaEn?: number;
  /** Mientras dé sí, el servidor está lleno y contesta 429 a todo. */
  readonly lleno?: () => boolean;
  /** El texto de cada apertura, con bytes que no son texto. */
  readonly textoRoto?: boolean;
}
/** Cambia un texto en los bytes de una respuesta, sin tocar su largo. */
const romper = (base64: string): string => {
  const bytes = Buffer.from(base64, "base64");
  for (let i = bytes.indexOf("Bonos 2027 #"); i >= 0; i = bytes.indexOf("Bonos 2027 #")) bytes[i] = 0xff;
  return bytes.toString("base64");
};
/** La red mira esta cantidad de bloques por pedido, haya avisos o no, y contesta por dónde iba. */
const POR_BUSQUEDA = 10_000;
const cursorEn = (bloque: number, i: number | null): string => (i === null ? `${((BigInt(bloque) + 1n) << 32n) - 1n}-4294967295` : `${BigInt(bloque) << 32n}-${String(i).padStart(10, "0")}`);
function conRed(book: BookInMemory, ids: readonly string[], falta: Falta = {}, desdeDonde: (number | string)[] = []): string[] {
  const pedidos: string[] = [];
  let atrasos = falta.atrasado?.veces ?? 0;
  let cortes = falta.veces ?? Infinity;
  let ultimo = falta.reloj?.bloque ?? BLOQUE;
  const entradas = ids.filter((id) => !falta.estado?.(id)).flatMap((id) => delEstado(book, id).slice(0, falta.tandas ? 1 : undefined)).map((e) => (falta.textoRoto ? { ...e, xdr: romper(e.xdr) } : e));
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: { keys: string[]; transaction: string; startLedger?: number; filters: { topics: string[][] }[]; pagination: { limit: number; cursor?: string } } };
    pedidos.push(method);
    if (method === "getEvents") desdeDonde.push(params.startLedger ?? params.pagination.cursor ?? "nada");
    // El bloque nuevo cierra cuando ya se leyó el evento.
    const antes = falta.recienAbierto === true && !pedidos.includes("simulateTransaction");
    ultimo = falta.recienAbierto && !antes ? BLOQUE + 1 : (falta.reloj?.bloque ?? BLOQUE);
    if (method === falta.metodo && cortes-- > 0) return new Response("no", { status: 503 });
    if (falta.lleno?.()) return new Response("espera", { status: 429 });
    /** Desde dónde se busca: el bloque, y desde cuál de sus avisos. */
    const [alto = "0", bajo = "0"] = params?.pagination?.cursor?.split("-") ?? [];
    const [primero, yaVistos] = params?.startLedger === undefined ? [Number(BigInt(alto) >> 32n) + (bajo === "4294967295" ? 1 : 0), bajo === "4294967295" ? 0 : Number(bajo) + 1] : [params.startLedger, 0];
    if (method === "getEvents" && falta.cortaEn !== undefined && primero >= falta.cortaEn) return new Response("no", { status: 503 });
    const contesta: { readonly [m: string]: () => unknown } = {
      getLatestLedger: () => ({ sequence: ultimo, closeTime: String(book.now) }),
      getLedgerEntries: () => ({ entries: antes ? [] : entradas.filter((e) => params.keys.includes(e.key)), latestLedger: ultimo }),
      simulateTransaction: () => {
        const pedido = Buffer.from(params.transaction, "base64").toString("hex");
        const usado = ids.some((id) => pedido.includes(id) && book.contract.durableKeyUsed(id));
        return { latestLedger: ultimo, results: [{ xdr: escribir("siNo", usado).toXDR("base64") }] };
      },
      getHealth: () => ({ status: "healthy", latestLedger: ultimo, oldestLedger: BLOQUE - GUARDA }),
      getEvents: () => {
        const ultimoMirado = Math.min(primero + POR_BUSQUEDA - 1, ultimo);
        const porBloque = new Map<number, ReturnType<typeof losAvisos>>();
        for (const x of falta.avisos ? [] : ids) {
          for (const a of losAvisos(book.contract.event(x)?.published ?? [], falta.recienAbierto ? BLOQUE + 1 : falta.bloqueDe?.(x))) porBloque.set(a.ledger, [...(porBloque.get(a.ledger) ?? []), a]);
        }
        const todos = [...porBloque]
          .sort(([x], [y]) => x - y)
          .flatMap(([bloque, suyos]) => suyos.map((a, i) => ({ ...a, id: cursorEn(bloque, i), i })))
          .filter(({ ledger, i }) => ledger >= primero && ledger <= ultimoMirado && (ledger > primero || i >= yaVistos))
          .filter(({ topic }) => params.filters.some((f) => f.topics.some((temas) => temas.every((tema, i) => tema === "**" || tema === "*" || tema === topic[i]))));
        const limite = params.pagination.limit;
        const events = todos.slice(0, limite).map((a) => (falta.textoRoto ? { ...a, value: romper(a.value) } : a));
        return { events, cursor: events.length === limite ? events.at(-1)?.id : cursorEn(ultimoMirado, null), latestLedger: ultimo };
      },
    };
    const viejo = ultimo - (falta.atrasado?.bloques ?? 5);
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
    // La marca solo se pregunta por el que no está, y los avisos, una vez para todos.
    expect(pedidos.filter((m) => m === "simulateTransaction")).toHaveLength(1);
    expect(pedidos.filter((m) => m === "getEvents")).toHaveLength(PAGINAS);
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
    conRed(book, TODOS.map(book.id), { avisos: true });
    expect((await auditar(book)).numbers[3]).toMatchObject({ state: "drawn-once", absences: "not-seen" });
    // Que no se pudo buscar no es que ya no está: con la red caída no da verde.
    for (const metodo of ["getEvents", "getHealth"]) {
      conRed(book, TODOS.map(book.id), { metodo });
      expect((await auditar(book)).numbers[3], metodo).toMatchObject({ state: "drawn-once", color: "yellow", absences: "could-not-look" });
    }
  });

  /** Un libro de muchos números, todos sorteados y cerrados. */
  function cerrados(cuantos: number): BookInMemory {
    const book = new BookInMemory();
    for (let n = 1; n <= cuantos; n++) book.open(n);
    book.now = NUMBER_AT + 5n;
    for (let n = 1; n <= cuantos; n++) {
      book.record(n);
      book.close(n);
    }
    return book;
  }
  const hasta = (book: BookInMemory, upTo: number): Promise<BookReport> => auditBook({ ...book.audit, upTo, look: mirarElLibro(red(), sinDormir) });
  const cuantas = (pedidos: readonly string[], metodo: string): number => pedidos.filter((m) => m === metodo).length;

  it("los avisos se leen una vez para toda la recorrida, no una por número", async () => {
    const book = cerrados(30);
    const ids = Array.from({ length: 31 }, (_, i) => book.id(i + 1));
    const pedidos = conRed(book, ids);
    const r = await hasta(book, 31);
    expect(r.numbers.slice(0, 30).every((n) => n.absences === "none" && n.color === "green")).toBe(true);
    expect(cuantas(pedidos, "getEvents")).toBe(PAGINAS);
  });

  it.each([false, true])("de los números que la red ya borró también, estén o no sus avisos (sin avisos: %s)", async (avisos) => {
    const book = cerrados(30);
    const ids = Array.from({ length: 31 }, (_, i) => book.id(i + 1));
    const pedidos = conRed(book, ids, { estado: () => true, avisos });
    const r = await hasta(book, 31);
    expect(r.numbers.slice(0, 30).every((n) => (avisos ? n.why === "already-gone" : n.state === "drawn-once"))).toBe(true);
    expect(cuantas(pedidos, "getEvents")).toBe(PAGINAS);
  });

  it("lo que cierra después de esa lectura se busca desde donde quedó", async () => {
    const book = cerrados(2);
    const reloj = { bloque: BLOQUE };
    const desde: (number | string)[] = [];
    const segundo = book.id(2);
    conRed(book, [book.id(1), segundo], { reloj, bloqueDe: (id) => (id === segundo ? BLOQUE + 7 : BLOQUE) }, desde);
    const mirar = mirarElLibro(red(), sinDormir);
    expect((await mirar(book.id(1))).event?.absent).toEqual([]);
    reloj.bloque = BLOQUE + 7;
    expect((await mirar(segundo)).event?.absent).toEqual([]);
    expect(desde).toHaveLength(PAGINAS + 1);
    expect([desde[0], desde.at(-1)]).toEqual([BLOQUE - GUARDA + 12, cursorEn(BLOQUE, null)]);
    // Y de lo que ya leyó no se olvida.
    expect((await mirar(book.id(1))).event?.absent).toEqual([]);
    expect(desde).toHaveLength(PAGINAS + 1);
  });

  it("si los avisos fallan un momento, se vuelve a mirar, y el informe queda como si no hubiera pasado", async () => {
    for (const estado of [false, true]) {
      const book = cerrados(3);
      conRed(book, [1, 2, 3, 4].map(book.id), { metodo: "getEvents", veces: 5, estado: () => estado });
      expect(await hasta(book, 4), String(estado)).toEqual(await auditBook({ ...book.audit, upTo: 4 }));
    }
  });

  it("si no contestan nunca, solo la primera vez se espera: con las demás no se insiste", async () => {
    const book = cerrados(30);
    const pausas: number[] = [];
    const pedidos = conRed(book, Array.from({ length: 31 }, (_, i) => book.id(i + 1)), { metodo: "getEvents" });
    const r = await auditBook({ ...book.audit, upTo: 31, look: mirarElLibro(red(), { dormir: async (ms) => void pausas.push(ms) }) });
    expect(r.numbers.slice(0, 30).every((n) => n.absences === "could-not-look" && n.color === "yellow")).toBe(true);
    expect(pausas).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 32_000]);
    expect(cuantas(pedidos, "getEvents")).toBeLessThan(40);
    expect(cuantas(pedidos, "getHealth")).toBe(1);
  });

  /** Lo que anunció una apertura que ya se leyó vale igual, aunque el resto de los avisos no llegue: puede traer una anulación. */
  it("la apertura ya leída no se pierde si lo demás falla", async () => {
    const book = new BookInMemory();
    book.open(1);
    book.open(2, { bases: { notes: [{ kind: "void", number: 1, reason: "Faltaba gente", replacedBy: null }] } });
    book.now = NUMBER_AT + 5n;
    book.record(1);
    book.close(1);
    const [uno, dos] = [book.id(1), book.id(2)];
    // El 1 se cerró después de que los avisos dejaron de contestar, y el 2 está justo antes.
    const temprano = BLOQUE - 50_000;
    conRed(book, [uno, dos, book.id(3)], { estado: (id) => id === dos, bloqueDe: (id) => (id === dos ? temprano : BLOQUE), cortaEn: temprano + 5_000 });
    const r = await hasta(book, 3);
    // De ese evento se leyó la apertura y nada más: no dice que no selló.
    expect(r.numbers[1]).toMatchObject({ state: "unknown", why: "could-not-look", used: true, openedAt: book.now - 65n, batches: null, closed: null });
    expect(r.numbers[0]).toMatchObject({ state: "drawn-once", color: "yellow", void: { by: 2 }, absences: "could-not-look" });
  });

  it("un cierre que ya se leyó dice sus ausencias, aunque los avisos se corten después", async () => {
    const book = cerrados(1);
    conRed(book, [book.id(1)], { bloqueDe: () => BLOQUE - 50_000, cortaEn: BLOQUE - 20_000 });
    expect((await hasta(book, 2)).numbers[0]).toMatchObject({ state: "drawn-once", color: "green", absences: "none" });
  });

  /** Lo que ya llegó no se pide otra vez: ni al esperar, ni cuando pregunta el número que sigue. */
  it("si una página no llega se repite esa, y nunca se vuelve a la primera", async () => {
    const book = cerrados(30);
    const ids = Array.from({ length: 31 }, (_, i) => book.id(i + 1));
    const pausas: number[] = [];
    const desde: (number | string)[] = [];
    const look = mirarElLibro(red(), { dormir: async (ms) => void pausas.push(ms) });
    const pedidos = conRed(book, ids, { estado: () => true, cortaEn: BLOQUE - 50_000 }, desde);
    const cortado = await auditBook({ ...book.audit, upTo: 31, look });
    expect(cortado.numbers.slice(0, 30).every((n) => n.why === "could-not-look" && n.used)).toBe(true);
    expect(pausas).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 32_000]);
    expect(cuantas(pedidos, "getHealth")).toBe(1);
    expect(desde.filter((d) => typeof d === "number")).toHaveLength(1);
    // Vuelve a andar: sigue desde la que faltaba.
    const siguen: (number | string)[] = [];
    conRed(book, ids, { estado: () => true }, siguen);
    expect(await auditBook({ ...book.audit, upTo: 31, look })).toEqual(await auditBook({ ...book.audit, upTo: 31 }));
    expect(siguen[0]).toBe(desde.at(-1));
    expect(siguen.length).toBeLessThan(PAGINAS);
  });

  it("una página que se corta a mitad de un bloque no da ese bloque por leído, y nada se cuenta dos veces", async () => {
    // Cuatro avisos por número, todos en el mismo bloque: las páginas llenas quedan en el medio.
    vi.doMock("./avisos", async (original) => ({ ...(await original<typeof import("./avisos")>()), POR_PEDIDO: 3 }));
    vi.resetModules();
    const { mirarElLibro: deATres } = await import("./libro");
    vi.doUnmock("./avisos");
    const book = cerrados(5);
    const pedidos = conRed(book, [1, 2, 3, 4, 5, 6].map(book.id), { estado: () => true });
    const r = await auditBook({ ...book.audit, upTo: 6, look: deATres(red(), sinDormir) });
    expect(r).toEqual(await auditBook({ ...book.audit, upTo: 6 }));
    expect(cuantas(pedidos, "getEvents")).toBeGreaterThan(PAGINAS + 5);
  });

  /** Contar dos veces un sello diría que ese número sacó dos resultados. */
  it("si la red repite un aviso en la página que sigue, cuenta uno", async () => {
    const book = cerrados(3);
    conRed(book, [1, 2, 3, 4].map(book.id), { estado: () => true, bloqueDe: () => BLOQUE - 50_000 });
    const contestar = globalThis.fetch;
    let antes: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      const r = await contestar(url, init as RequestInit);
      if (!init.body.includes('"getEvents"')) return r;
      const cuerpo = (await r.json()) as { result: { events: unknown[] } };
      const { events } = cuerpo.result;
      cuerpo.result.events = [...antes, ...events];
      antes = events;
      return new Response(JSON.stringify(cuerpo));
    });
    expect(await hasta(book, 4)).toEqual(await auditBook({ ...book.audit, upTo: 4 }));
  });

  /** Mientras se espera, la red borra bloques: el primero de la búsqueda puede ya no estar. */
  it("si el bloque del principio se borró mientras se esperaba, se pregunta de nuevo cuál es", async () => {
    const book = cerrados(1);
    const pedidos = conRed(book, [book.id(1), book.id(2)], { estado: () => true });
    const contestar = globalThis.fetch;
    let fuera = 2;
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      if (!init.body.includes('"getEvents"') || fuera-- <= 0) return contestar(url, init as RequestInit);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32600, message: "startLedger must be within the ledger range: 2 - 3" } }));
    });
    expect(await hasta(book, 2)).toEqual(await auditBook({ ...book.audit, upTo: 2 }));
    expect(cuantas(pedidos, "getHealth")).toBe(3);
  });

  /** El servidor se llena unos segundos y contesta 429 a todo. Sin esperar, la serie entera se recorre mientras dura. */
  it("si el servidor se llena un rato, espera, y el informe queda como si no hubiera pasado", async () => {
    const book = cerrados(40);
    let dormido = 0;
    conRed(book, Array.from({ length: 41 }, (_, i) => book.id(i + 1)), { lleno: () => dormido < 12_000 });
    const look = mirarElLibro(red(), { dormir: async (ms) => void (dormido += ms) });
    expect(await auditBook({ ...book.audit, upTo: 41, look })).toEqual(await auditBook({ ...book.audit, upTo: 41 }));
  });
  it("si no contesta más, espera una vez y no una por número", async () => {
    const book = cerrados(40);
    let pausas = 0;
    const pedidos = conRed(book, [], { lleno: () => true });
    const r = await auditBook({ ...book.audit, upTo: 41, look: mirarElLibro(red(), { dormir: async () => void pausas++ }) });
    expect(r.numbers.every((n) => n.state === "unknown")).toBe(true);
    // Cuatro a la vez, con seis pausas cada uno. Después, un pedido por número y las tres segundas miradas.
    expect(pausas).toBeLessThanOrEqual(24);
    expect(pedidos.length).toBeLessThanOrEqual(24 + 41 + 3);
  });

  /** Un servidor público atiende tantos pedidos por minuto y al resto le contesta 429 hasta que empieza el minuto que sigue. */
  describe("con un tope de pedidos", () => {
    afterEach(() => vi.useRealTimers());
    const conTope = async (book: BookInMemory, upTo: number, tope: number, cada: number, falta: Falta = {}, demora = 50): Promise<{ r: BookReport; rechazados: number; minutos: number }> => {
      vi.useFakeTimers();
      let van = 0;
      let ventana = -1;
      let rechazados = 0;
      const lleno = (): boolean => {
        const esta = Math.floor(Date.now() / cada);
        if (esta !== ventana) [ventana, van] = [esta, 0];
        const no = ++van > tope;
        if (no) rechazados++;
        return no;
      };
      conRed(book, Array.from({ length: upTo }, (_, i) => book.id(i + 1)), { ...falta, lleno });
      // Cada respuesta tarda algo, como en la red: sin eso todo pasaría en el mismo instante.
      const contestar = globalThis.fetch;
      vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
        await new Promise((listo) => setTimeout(listo, demora));
        return contestar(...args);
      });
      let r: BookReport | undefined;
      const recorrida = auditBook({ ...book.audit, upTo, look: mirarElLibro(red()) }).then((x) => (r = x));
      const empezo = Date.now();
      for (let i = 0; !r && i < 3_600; i++) await vi.advanceTimersByTimeAsync(1_000);
      expect(r, "no terminó en una hora de la red de mentira").toBeDefined();
      return { r: await recorrida, rechazados, minutos: (Date.now() - empezo) / 60_000 };
    };

    it.each([
      [300, 60_000, 1_000, 12],
      [60, 60_000, 200, 12],
      [10, 1_000, 200, 3],
    ])("%i cada %i ms: ningún número queda sin mirar", async (tope, cada, upTo, enMinutos) => {
      const { r, rechazados, minutos } = await conTope(new BookInMemory(), upTo, tope, cada);
      expect(rechazados).toBeGreaterThan(0);
      expect(minutos).toBeLessThanOrEqual(enMinutos);
      expect(r.numbers.filter((n) => n.state !== "free").map((n) => n.number)).toEqual([]);
    });

    /** Los avisos llevan más páginas que pedidos admite el servidor de una vez. */
    it.each([
      [10, 1_000, 5, false],
      [10, 1_000, 5, true],
      [10, 60_000, 5, false],
      [10, 60_000, 50, true],
      [20, 60_000, 50, true],
      [2, 1_000, 5, true],
    ])("%i cada %i ms, con respuestas de %i ms: los avisos se leen enteros (borrados: %s)", async (tope, cada, demora, borrados) => {
      const book = cerrados(12);
      const { r, rechazados } = await conTope(book, 13, tope, cada, { estado: () => borrados }, demora);
      expect(rechazados).toBeGreaterThan(0);
      expect(r).toEqual(await auditBook({ ...book.audit, upTo: 13 }));
    });
  });

  it("después de rendirse, apenas contesta vuelve a tener paciencia", async () => {
    const book = cerrados(1);
    let hasta = Infinity;
    let dormido = 0;
    conRed(book, [book.id(1)], { lleno: () => dormido < hasta });
    const mirar = mirarElLibro(red(), { dormir: async (ms) => void (dormido += ms) });
    await expect(mirar(book.id(1))).rejects.toThrow(/429/);
    hasta = 0;
    const bien = await book.look(book.id(1));
    expect(await mirar(book.id(1))).toEqual(bien);
    hasta = dormido + 3_000;
    expect(await mirar(book.id(1))).toEqual(bien);
  });

  /** La marca puede venir de un bloque posterior al de la lectura del evento. Si en el medio se abrió, no está borrado: es nuevo. */
  it("un número que se abrió mientras se lo miraba no se da por borrado", async () => {
    const book = new BookInMemory();
    book.open(1);
    conRed(book, [book.id(1)], { recienAbierto: true });
    expect(await mirarElLibro(red(), sinDormir)(book.id(1))).toEqual(await book.look(book.id(1)));
    // Sin el estado, los avisos tienen que llegar hasta ese bloque: con los de antes no figura abierto.
    const pedidos = conRed(book, [book.id(1)], { recienAbierto: true, estado: () => true, atrasado: { metodo: "getEvents", veces: 1, bloques: 1 } });
    expect(await mirarElLibro(red(), sinDormir)(book.id(1))).toEqual(await book.look(book.id(1)));
    expect(cuantas(pedidos, "getLedgerEntries")).toBe(2);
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
    // Sin los avisos ya se sabía que se usaron, y eso queda dicho. No a qué hora: el 1 es un hueco posible.
    const used = metodo === "getEvents" ? true : null;
    for (const n of r.numbers.slice(1)) expect(n).toMatchObject({ state: "unknown", why: "could-not-look", used });
    expect(r).toMatchObject(used ? { holes: [], maybeHoles: [1] } : { holes: [] });
    // El 1 no necesita los avisos: la marca ya contestó que está libre.
    expect(r.numbers[0]?.state).toBe(metodo === "getEvents" ? "free" : "unknown");
  });

  it("con el evento a la vista y sin poder buscar su tanda, queda lo que se leyó", async () => {
    const book = unoDeCada();
    conRed(book, TODOS.map(book.id), { tandas: true, metodo: "getEvents" });
    const r = await auditar(book);
    expect(r.numbers[4]).toMatchObject({ state: "unknown", why: "could-not-look", used: true, openedAt: NUMBER_AT - 60n, bases: "ok", list: "ok" });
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
    expect(await mirarElLibro(red(), sinDormir)(book.id(5))).toEqual(await book.look(book.id(5)));
    conRed(book, [book.id(5)], { estado, atrasado: { metodo, veces: 1_000 } });
    const mirar = mirarElLibro(red(), sinDormir);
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
