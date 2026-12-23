import { inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import noche from "../../../scripts/lib/noche-v3/recibo-de-una-noche.json";
import deployments from "../deployments.json";
import { HORIZON_URLS } from "../config";
import { crearRpcRed } from "../rpc-red";
import type { RedV3 } from "./contrato";
import { buscarElCierre, codigoDeLaCreacion, codigoDelContrato, leerDeHorizon, leerDelNodo, verTransaccion, verTransacciones } from "./historial";

/** Lo que contestan el historial y los nodos, con las transacciones de la noche jugada en la red de prueba. */

const { v3 } = deployments.testnet;
const RPC = "https://rpc.example.org/";
const red = (): RedV3 => ({ red: "testnet", contractId: v3.contractId, passphrase: noche.frase, rpc: crearRpcRed("testnet", [RPC]) });
interface Tx {
  hash: string;
  ledger: number;
  time: number;
  envelope: string;
}
const recibo = JSON.parse(inflateRawSync(Buffer.from(noche.enlace.slice(1), "base64url")).toString()) as { organizer: string; open: Tx; close: Tx; batches: { seal?: Tx }[] };

const enHorizon = (t: Tx, cambios: object = {}): object => ({
  hash: t.hash,
  successful: true,
  ledger: t.ledger,
  created_at: new Date(t.time * 1000).toISOString().replace(".000", ""),
  envelope_xdr: t.envelope,
  ...cambios,
});

/** Contesta por dirección, y anota lo que se pidió. Lo que no está contesta 404. */
function conRespuestas(horizon: (camino: string, vez: number) => Response | object | null, nodo: (metodo: string) => object | null = () => null): string[] {
  const pedidos: string[] = [];
  vi.stubGlobal("fetch", async (donde: string, init?: { body?: string }) => {
    const u = new URL(donde);
    if (u.origin === new URL(HORIZON_URLS.testnet).origin) {
      pedidos.push(u.pathname + u.search);
      const r = horizon(u.pathname, pedidos.length);
      return r instanceof Response ? r : r === null ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(r));
    }
    const { method } = JSON.parse(init?.body ?? "{}") as { method: string };
    pedidos.push(method);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: nodo(method) ?? { status: "NOT_FOUND" } }));
  });
  return pedidos;
}
afterEach(() => vi.unstubAllGlobals());

describe("una transacción", () => {
  const t = recibo.open;

  it("sale del historial, con su bloque, su hora en segundos y su sobre", async () => {
    const pedidos = conRespuestas(() => enHorizon(t));
    expect(await verTransaccion(red(), t.hash)).toEqual({ salioBien: true, bloque: t.ledger, hora: BigInt(t.time), sobre: t.envelope, hashDelResultado: null });
    expect(pedidos).toEqual([`/transactions/${t.hash}`]);
  });

  it("si el historial no la tiene, se le pregunta a un nodo. Si nadie la tiene, no se inventa", async () => {
    conRespuestas(() => null, () => ({ status: "SUCCESS", ledger: t.ledger, createdAt: String(t.time), envelopeXdr: t.envelope }));
    expect(await verTransaccion(red(), t.hash)).toMatchObject({ salioBien: true, bloque: t.ledger, hora: BigInt(t.time) });
    conRespuestas(() => null);
    expect(await verTransaccion(red(), t.hash)).toBeNull();
  });

  it("una falla del servidor se vuelve a pedir", async () => {
    const pedidos = conRespuestas((_c, vez) => (vez === 1 ? new Response("", { status: 503 }) : enHorizon(t)));
    expect(await verTransaccion(red(), t.hash)).not.toBeNull();
    expect(pedidos).toHaveLength(2);
  });

  it("con el historial colgado no se espera: se le pregunta a un nodo, y si el nodo no la tiene vale lo que llegue después", async () => {
    vi.useFakeTimers();
    try {
      let contestar = (_: Response): void => undefined;
      const colgado = (delNodo: object): void =>
        void vi.stubGlobal("fetch", (donde: string) =>
          new URL(donde).origin === new URL(HORIZON_URLS.testnet).origin
            ? new Promise<Response>((r) => (contestar = r))
            : Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: delNodo }))),
        );
      colgado({ status: "SUCCESS", ledger: t.ledger, createdAt: String(t.time), envelopeXdr: t.envelope });
      const delNodo = verTransaccion(red(), t.hash);
      await vi.advanceTimersByTimeAsync(3_100);
      expect(await delNodo).toMatchObject({ bloque: t.ledger, hora: BigInt(t.time) });

      colgado({ status: "NOT_FOUND" });
      const lenta = verTransaccion(red(), t.hash);
      await vi.advanceTimersByTimeAsync(3_100);
      contestar(new Response(JSON.stringify(enHorizon(t))));
      expect(await lenta).toMatchObject({ bloque: t.ledger, sobre: t.envelope });
    } finally {
      vi.useRealTimers();
    }
  });

  it("no vale la que habla de otra, ni la que viene sin su hora o sin su bloque", () => {
    const leer = (cambios: object): unknown => leerDeHorizon(enHorizon(t, cambios) as Record<string, unknown>, t.hash);
    expect(leer({})).not.toBeNull();
    for (const malo of [{ hash: recibo.close.hash }, { created_at: "ayer" }, { created_at: undefined }, { ledger: 0 }, { ledger: "5" }, { successful: "true" }]) expect(leer(malo)).toBeNull();
    // Si otra cuenta pagó la comisión, el hash del recibo puede ser el de adentro.
    expect(leer({ hash: "ab".repeat(32), inner_transaction: { hash: t.hash } })).not.toBeNull();
    expect(leer({ successful: false })).toMatchObject({ salioBien: false });
    expect(leerDelNodo({ status: "NOT_FOUND" })).toBeNull();
    expect(leerDelNodo({ status: "FAILED", ledger: 5, createdAt: "10" })).toMatchObject({ salioBien: false, hora: 10n });
    expect(leerDelNodo({ status: "SUCCESS", ledger: 5, createdAt: "diez" })).toBeNull();
  });

  it("varias a la vez: cada una se pide una vez, y la que falta no frena a las demás", async () => {
    const todas = [recibo.open, recibo.close, ...recibo.batches.flatMap((b) => (b.seal ? [b.seal] : []))];
    const falta = recibo.close.hash;
    const pedidos = conRespuestas((camino) => {
      const tx = todas.find((x) => camino.endsWith(x.hash));
      return tx && tx.hash !== falta ? enHorizon(tx) : null;
    });
    const vistas = await verTransacciones(red(), [...todas, ...todas].map((x) => x.hash));
    expect([...vistas.keys()].sort()).toEqual(todas.map((x) => x.hash).filter((h) => h !== falta).sort());
    expect(pedidos.filter((p) => p.startsWith("/transactions/"))).toHaveLength(todas.length);
  });
});

it("si se acaba el tiempo, quedan las transacciones que ya habían llegado", async () => {
  let cortar = (): void => undefined;
  const corte = new Promise<void>((r) => (cortar = r));
  vi.stubGlobal("fetch", async (donde: string) => {
    if (!new URL(donde).pathname.endsWith(recibo.open.hash)) return new Promise(() => undefined);
    // La primera llega, y la otra no contesta nunca.
    setTimeout(cortar, 0);
    return new Response(JSON.stringify(enHorizon(recibo.open)));
  });
  const vistas = await verTransacciones(red(), [recibo.open.hash, recibo.close.hash], corte);
  expect([...vistas.keys()]).toEqual([recibo.open.hash]);
});

describe("el código que corre el contrato", () => {
  it("sale de la transacción que lo creó, si la red confirma que entró. Su sobre lo trae la red, y no el sitio", async () => {
    expect(codigoDeLaCreacion(v3.creation, red())).toBe(v3.wasmSha256);
    const { envelope, ...creacion } = v3.creation;
    const laDeLaRed = { hash: creacion.tx, successful: true, ledger: creacion.ledger, created_at: "2026-12-22T10:00:00Z", envelope_xdr: envelope };
    conRespuestas(() => laDeLaRed, () => ({ entries: [] }));
    expect(await codigoDelContrato(red(), creacion)).toBe(v3.wasmSha256);
    // El sobre que contesta la red se comprueba con su hash: uno ajeno no vale, y sin él no se sabe.
    conRespuestas(() => ({ ...laDeLaRed, envelope_xdr: recibo.open.envelope }), () => ({ entries: [] }));
    expect(await codigoDelContrato(red(), creacion)).toBeNull();
    conRespuestas(() => ({ ...laDeLaRed, envelope_xdr: undefined }), () => ({ entries: [] }));
    expect(await codigoDelContrato(red(), creacion)).toBeNull();
    conRespuestas(() => null, () => ({ entries: [] }));
    expect(await codigoDelContrato(red(), v3.creation)).toBeNull();
    expect(await codigoDelContrato(red())).toBeNull();
  });

  it("no vale la creación de otro contrato, de otra red, ni un sobre que no da su hash", () => {
    const r = red();
    expect(codigoDeLaCreacion(v3.creation, { ...r, contractId: deployments.testnet.contractId })).toBeNull();
    expect(codigoDeLaCreacion(v3.creation, { ...r, passphrase: "otra red" })).toBeNull();
    expect(codigoDeLaCreacion({ ...v3.creation, tx: "ab".repeat(32) }, r)).toBeNull();
    expect(codigoDeLaCreacion({ tx: recibo.open.hash, envelope: recibo.open.envelope }, r)).toBeNull();
    expect(codigoDeLaCreacion({ ...v3.creation, envelope: "nada" }, r)).toBeNull();
  });
});

describe("el cierre que el recibo no trae", () => {
  const desde = recibo.close.ledger - 10;
  const este = { numero: noche.evento, esSuya: (abierto: bigint) => abierto === BigInt(recibo.open.time) };
  const pagina = (...filas: object[]): object => ({ _embedded: { records: filas } });

  it("se encuentra entre las transacciones de quien organizó, después de la última del recibo", async () => {
    const pedidos = conRespuestas(() => pagina(enHorizon(recibo.open), enHorizon(recibo.close, { successful: false }), enHorizon(recibo.close)));
    expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBe(recibo.close.hash);
    expect(pedidos).toEqual([`/accounts/${recibo.organizer}/transactions?order=asc&limit=50&cursor=${BigInt(desde) << 32n}`]);
  });

  it("si quien organizó mandó muchas después, se sigue página por página, con un tope", async () => {
    const llena = (vez: number, marca = (i: number): string => String(vez * 1_000 + i)): object => pagina(...Array.from({ length: 50 }, (_, i) => enHorizon(recibo.open, { paging_token: marca(i) })));
    const cursores = (pedidos: readonly string[]): (string | null)[] => pedidos.map((p) => new URL(p, "https://example.org").searchParams.get("cursor"));
    const primero = String(BigInt(desde) << 32n);
    const pedidos = conRespuestas((_, vez) => (vez < 3 ? llena(vez) : pagina(enHorizon(recibo.close))));
    expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBe(recibo.close.hash);
    expect(cursores(pedidos)).toEqual([primero, "1049", "2049"]);
    // No sigue para siempre, ni si la página no dice cómo seguir o repite la misma.
    const sinFin = conRespuestas((_, vez) => llena(vez));
    expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBeNull();
    expect(sinFin).toHaveLength(10);
    for (const marca of ["otra cosa", primero]) {
      const trabada = conRespuestas((_, vez) => llena(vez, () => marca));
      expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBeNull();
      expect(trabada).toHaveLength(1);
    }
  });

  it("si no se sabe en qué bloque fue nada del recibo, se busca de lo último para atrás", async () => {
    const llena = Array.from({ length: 50 }, (_, i) => enHorizon(recibo.open, { paging_token: String(900 - i) }));
    const pedidos = conRespuestas((_, vez) => (vez === 1 ? pagina(...llena) : pagina(enHorizon(recibo.close))));
    const horas: unknown[] = [];
    expect(await buscarElCierre(red(), recibo.organizer, { ...este, esSuya: (abierto, hora) => (horas.push(hora), este.esSuya(abierto)) }, undefined)).toBe(recibo.close.hash);
    const base = `/accounts/${recibo.organizer}/transactions?order=desc&limit=50`;
    expect([pedidos, horas]).toEqual([[base, `${base}&cursor=851`], [BigInt(recibo.close.time)]]);
  });

  it("no se toma el de otro evento, y sin respuesta no se inventa", async () => {
    conRespuestas(() => pagina(enHorizon(recibo.close)));
    expect(await buscarElCierre(red(), recibo.organizer, { ...este, numero: "77".repeat(32) }, desde)).toBeNull();
    // Ni el de otra apertura del mismo número: pegado a este recibo, lo pondría en rojo sin que nadie haya mentido.
    expect(await buscarElCierre(red(), recibo.organizer, { ...este, esSuya: () => false }, desde)).toBeNull();
    conRespuestas(() => null);
    expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBeNull();
    conRespuestas(() => ({ _embedded: { records: "no" } }));
    expect(await buscarElCierre(red(), recibo.organizer, este, desde)).toBeNull();
  });
});
