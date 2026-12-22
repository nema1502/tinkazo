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

describe("el código que corre el contrato", () => {
  it("sale de la transacción que lo creó, si la red confirma que entró", async () => {
    expect(codigoDeLaCreacion(v3.creation, red())).toBe(v3.wasmSha256);
    conRespuestas(() => ({ hash: v3.creation.tx, successful: true, ledger: v3.creation.ledger, created_at: "2026-12-22T10:00:00Z" }), () => ({ entries: [] }));
    expect(await codigoDelContrato(red(), v3.creation)).toBe(v3.wasmSha256);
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
  const pagina = (...filas: object[]): object => ({ _embedded: { records: filas } });

  it("se encuentra entre las transacciones de quien organizó, después de la última del recibo", async () => {
    const pedidos = conRespuestas(() => pagina(enHorizon(recibo.open), enHorizon(recibo.close, { successful: false }), enHorizon(recibo.close)));
    expect(await buscarElCierre(red(), recibo.organizer, noche.evento, desde)).toBe(recibo.close.hash);
    expect(pedidos).toEqual([`/accounts/${recibo.organizer}/transactions?order=asc&limit=50&cursor=${BigInt(desde) << 32n}`]);
  });

  it("no se toma el de otro evento, y sin respuesta no se inventa", async () => {
    conRespuestas(() => pagina(enHorizon(recibo.close)));
    expect(await buscarElCierre(red(), recibo.organizer, "77".repeat(32), desde)).toBeNull();
    conRespuestas(() => null);
    expect(await buscarElCierre(red(), recibo.organizer, noche.evento, desde)).toBeNull();
    conRespuestas(() => ({ _embedded: { records: "no" } }));
    expect(await buscarElCierre(red(), recibo.organizer, noche.evento, desde)).toBeNull();
  });
});
