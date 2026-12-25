/**
 * Las cuentas de una sala de 300 que toca Comprobar yo en el mismo instante, por el mismo internet que la compu de quien organiza
 * (#291). Corre la lectura de verdad (`leerRepartido`) con un servicio de mentira que anota cada pedido (a cuál y cuándo) y con
 * relojes falsos: no sale nada a la red. Al lado, lo que hoy ya le piden al servicio de quien organiza 300 celulares que miran el
 * sorteo en vivo (`esperarElGrabado`), para poder decir con números que quien organiza no queda peor. Los números van en
 * `docs/ux.md`, en Comprobar yo.
 *
 * Las 300 lecturas comparten el módulo, que recuerda lo leído y la última falla. No cambia nada: cada una mira eso al arrancar,
 * y arrancan todas juntas, antes de que ninguna termine. Es lo mismo que 300 páginas, cada una con lo suyo.
 */
import { xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Registro } from "../protocol/verificacion";
import { RPC_LISTAS } from "../stellar/config";
import { contratoOficial, type ContratoOficial } from "../stellar/oficiales";
import { DESFASE_MAX_MS, esperarElGrabado, type SorteoDelEnlace } from "../ui/espectador-cadena";
import { RESPUESTA_MS } from "./comprobar-panel";
import { leerRepartido, olvidarLoLeido, PAUSA_MS, repartoMs, SERVICIO_MS } from "./comprobar-registro";

/** El sorteo 165 de la red de prueba, las mismas respuestas que `comprobar-registro.test.ts`. */
const XDR_165 = [
  "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAUAAAAAQAAABMAAAAAyfMif/uS7wStYpEca0eI8imZJC3a+A8OY4uk3ZfmDR4AAAABAAAAAQAAABAAAAABAAAAAQAAAA8AAAAGTmV4dElkAAAAAAAFAAAAAAAAAzI=",
  "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAQAAAAAQAAAAIAAAAPAAAABlJhZmZsZQAAAAAABQAAAAAAAAClAAAAAQAAABEAAAABAAAACgAAAA8AAAAFY291bnQAAAAAAAADAAAAEgAAAA8AAAACaWQAAAAAAAUAAAAAAAAApQAAAA8AAAAJbGlzdF9oYXNoAAAAAAAADQAAACAy4gmceo3ee2iSUj3H0+NKwGqXL9Z/FCGGxY3O1Roh7wAAAA8AAAAEbWV0YQAAAA4AAAAwU29ydGVvIGRlIGRlbW9zdHJhY2nDs24sIGNvbiBsYSBsaXN0YSBkZSBlamVtcGxvAAAADwAAAAtudW1fd2lubmVycwAAAAADAAAAAQAAAA8AAAAJb3JnYW5pemVyAAAAAAAAEgAAAAAAAAAANzJwHj+G7vsG02U47eKXyOLW8mRA15LOl1O3tBT6Sg4AAAAPAAAABXJvdW5kAAAAAAAABQAAAAAB9AbrAAAADwAAAAlzZWFsZWRfYXQAAAAAAAAFAAAAAGrCNb0AAAAPAAAADXNlYWxlZF9sZWRnZXIAAAAAAAADAEyQ0gAAAA8AAAAGc3RhdHVzAAAAAAAQAAAAAQAAAAEAAAAPAAAABURyYXduAAAA",
  "AAAABgAAAAAAAAAB9SkcNN/DJ4ltDq7HGivYl0BSKEgTI2hZqXMRzpGSBggAAAAQAAAAAQAAAAIAAAAPAAAABERyYXcAAAAFAAAAAAAAAKUAAAABAAAAEQAAAAEAAAAHAAAADwAAAAhkcmF3bl9hdAAAAAUAAAAAasI19AAAAA8AAAAMZHJhd25fbGVkZ2VyAAAAAwBMkN0AAAAPAAAACXJhZmZsZV9pZAAAAAAAAAUAAAAAAAAApQAAAA8AAAAKcmFuZG9tbmVzcwAAAAAADQAAACBFaeYnNiOEMM0na5LNNOh3VDDzv5V7xuujU5aqi/nBDwAAAA8AAAAFcm91bmQAAAAAAAAFAAAAAAH0BusAAAAPAAAACXNpZ25hdHVyZQAAAAAAAA0AAAAwpXgADKQv+zZ6If9E/d5eIysWOv4GQBMkLaIjgRDlUPu5DLWOt0fQ2wCiv+oycvIcAAAADwAAAAd3aW5uZXJzAAAAABAAAAABAAAAAQAAAAMAAAAE",
];
const CONTRATO = contratoOficial("testnet", "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH") as ContratoOficial;
/** El servicio con el que la compu de quien organiza sella y sortea, y el de reserva. */
const [DE_LA_SALA, EL_OTRO = ""] = RPC_LISTAS.testnet;
const SALA = 300;
/** Lo que se reparte una lista de 300 (`repartoMs`). Va escrito: si el reparto se achica, las cuentas de abajo lo notan. */
const REPARTO_MS = 5_000;

function claveDe(entrada: string): string {
  const d = xdr.LedgerEntryData.fromXdr(entrada, "base64");
  if (d.type !== "contractData") throw new Error("otra entrada");
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: d.contractData.contract, key: d.contractData.key, durability: d.contractData.durability })).toXdr("base64");
}
const TODAS = XDR_165.map((x) => ({ key: claveDe(x), xdr: x }));

/** El azar de cada celular, distinto y siempre el mismo: la prueba da lo mismo cada vez. */
function azarDe(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Pedido = { url: string; t: number };
/** Lo más que cae en cualquier tramo de `ms`, contado desde cada pedido. */
function pico(pedidos: readonly Pedido[], ms: number): number {
  const t = pedidos.map((p) => p.t).sort((a, b) => a - b);
  let max = 0;
  for (let i = 0, j = 0; i < t.length; i++) {
    while ((t[j] ?? Infinity) < (t[i] ?? 0) - ms + 1) j++;
    max = Math.max(max, i - j + 1);
  }
  return max;
}
const cuentas = (pedidos: readonly Pedido[]) => {
  const sala = pedidos.filter((p) => p.url === DE_LA_SALA);
  const ts = sala.map((p) => p.t);
  return {
    total: pedidos.length,
    alDeLaSala: sala.length,
    picoPorSegundo: pico(pedidos, 1_000),
    picoPor100ms: pico(pedidos, 100),
    deLaSalaPorSegundo: pico(sala, 1_000),
    deLaSalaPor100ms: pico(sala, 100),
    deLaSalaDesde: ts.length ? Math.min(...ts) : null,
    deLaSalaHasta: ts.length ? Math.max(...ts) : null,
  };
};

type Contesta = "bien" | "429" | "mudo";
/** Un servicio de mentira por URL. Anota cada pedido con la hora del reloj falso. */
function red(como: Record<string, Contesta>) {
  const pedidos: Pedido[] = [];
  const pedir = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url, t: Date.now() - inicio });
    const forma = como[url] ?? "bien";
    if (forma === "429") return new Response("", { status: 429 });
    if (forma === "mudo") return new Promise<Response>((_, no) => init?.signal?.addEventListener("abort", () => no(new Error("cortada"))));
    const { params } = JSON.parse(String(init?.body)) as { params: { keys: string[] } };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries: TODAS.filter((e) => params.keys.includes(e.key)), latestLedger: 5_331_113 } }));
  }) as typeof fetch;
  return { pedidos, pedir };
}
let inicio = 0;

/** Los celulares tocan todos en el mismo milisegundo. Devuelve los pedidos y cuántos leyeron. */
async function tocan(celulares: number, personas: number, como: Record<string, Contesta>) {
  const r = red(como);
  const lecturas = Array.from({ length: celulares }, (_, i) =>
    leerRepartido(CONTRATO, "165", { personas, azar: azarDe(i + 1), fetch: r.pedir }).then(() => true, () => false));
  await vi.advanceTimersByTimeAsync(30_000);
  const leyeron = (await Promise.all(lecturas)).filter(Boolean).length;
  return { ...cuentas(r.pedidos), leyeron, pedidos: r.pedidos };
}

describe("300 celulares tocan Comprobar yo a la vez", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    olvidarLoLeido();
    inicio = Date.now();
  });
  afterEach(() => vi.useRealTimers());

  it("con los dos servicios bien: un pedido por celular, repartidos en cinco segundos, y ninguno al de la sala", async () => {
    expect(repartoMs(SALA)).toBe(REPARTO_MS);
    const c = await tocan(SALA, SALA, {});
    expect(c.leyeron).toBe(SALA);
    expect([c.total, c.alDeLaSala]).toEqual([SALA, 0]);
    // Repartidos parejo en cinco segundos serían 60 por segundo y 6 cada 100 ms. El azar junta algunos, y en 300 no llegan al doble.
    expect(c.picoPorSegundo).toBeLessThanOrEqual(2 * (SALA / (REPARTO_MS / 1_000)));
    expect(c.picoPor100ms).toBeLessThanOrEqual(3 * (SALA / (REPARTO_MS / 100)));
    expect(Math.max(...c.pedidos.map((p) => p.t))).toBeLessThan(REPARTO_MS);
    // Los números de docs/ux.md. Con el mismo azar dan siempre esto.
    expect({ porSegundo: c.picoPorSegundo, por100ms: c.picoPor100ms }).toEqual({ porSegundo: 72, por100ms: 13 });
  });

  it.each([
    ["contesta que son demasiados pedidos", "429" as const, PAUSA_MS[0], REPARTO_MS + PAUSA_MS[1], { porSegundo: 76, por100ms: 13, todos: 133 }],
    ["no contesta", "mudo" as const, SERVICIO_MS + PAUSA_MS[0], REPARTO_MS + SERVICIO_MS + PAUSA_MS[1], { porSegundo: 76, por100ms: 13, todos: 76 }],
  ])("si el de reserva %s: al de la sala le llega uno por celular, nunca antes del segundo y repartidos", async (_, forma, desde, hasta, medido) => {
    const c = await tocan(SALA, SALA, { [EL_OTRO]: forma });
    expect(c.leyeron).toBe(SALA);
    expect([c.total, c.alDeLaSala]).toEqual([2 * SALA, SALA]);
    // Al de la sala le llegan en un tramo de seis segundos (cinco de reparto y uno de pausa al azar): 50 por segundo parejo.
    expect(c.deLaSalaPorSegundo).toBeLessThanOrEqual(2 * (SALA / 6));
    expect(c.deLaSalaDesde).toBeGreaterThanOrEqual(desde);
    expect(c.deLaSalaHasta).toBeLessThan(hasta);
    expect([c.deLaSalaDesde, c.deLaSalaHasta]).toEqual(forma === "429" ? [1_119, 6_926] : [5_119, 10_926]);
    expect({ porSegundo: c.deLaSalaPorSegundo, por100ms: c.deLaSalaPor100ms, todos: c.picoPorSegundo }).toEqual(medido);
  });

  it("con los dos caídos: dos pedidos por celular y ninguno más hasta que la persona toque de nuevo", async () => {
    const c = await tocan(SALA, SALA, { [EL_OTRO]: "429", [DE_LA_SALA]: "429" });
    expect(c.leyeron).toBe(0);
    expect([c.total, c.alDeLaSala]).toEqual([2 * SALA, SALA]);
    expect([c.deLaSalaDesde, c.deLaSalaHasta, c.deLaSalaPorSegundo, c.deLaSalaPor100ms]).toEqual([1_119, 6_926, 76, 13]);
  });

  it("un celular solo: un pedido, que sale según el tamaño de la lista y no según cuántos tocan", async () => {
    for (const [personas, tope] of [[SALA, 5_000], [12, 240]] as const) {
      olvidarLoLeido();
      inicio = Date.now();
      const c = await tocan(1, personas, {});
      expect([c.total, c.alDeLaSala, c.leyeron]).toEqual([1, 0, 1]);
      expect(c.pedidos[0]?.t).toBeLessThan(tope);
    }
  });

  it("aun con el reparto, la pausa y los dos servicios al tope, la respuesta llega antes de que la ventana se rinda", () => {
    expect(REPARTO_MS + SERVICIO_MS + PAUSA_MS[1] + SERVICIO_MS).toBeLessThanOrEqual(RESPUESTA_MS);
  });
});

describe("lo que hoy le piden al de la sala 300 celulares que miran el sorteo en vivo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    inicio = Date.now();
  });
  afterEach(() => vi.useRealTimers());

  it("en el primer minuto, mientras esperan el resultado grabado", async () => {
    const s: SorteoDelEnlace = { contrato: CONTRATO, id: "165", listHash: "ab".repeat(32), count: SALA, numWinners: 1, round: 1_000 };
    const sellado: Registro = {
      wasm: CONTRATO.wasmSha256, siguiente: 166, resultado: null,
      sello: { id: "165", organizer: "", listHash: s.listHash, count: SALA, numWinners: 1, round: 1_000, sealedAt: 0, meta: "Sorteo", drawn: false },
    };
    const pedidos: Pedido[] = [];
    const corte = new AbortController();
    const miran = Array.from({ length: SALA }, (_, i) => esperarElGrabado(s, { randomness: "", winners: [] }, {
      azar: azarDe(i + 1),
      signal: corte.signal,
      leer: async (contrato) => {
        pedidos.push({ url: contrato.rpcUrl, t: Date.now() - inicio });
        return sellado;
      },
    }));
    await vi.advanceTimersByTimeAsync(60_000);
    corte.abort();
    await vi.advanceTimersByTimeAsync(20_000);
    await Promise.all(miran);
    const c = cuentas(pedidos.filter((p) => p.t < 60_000));
    expect(c.deLaSalaDesde).toBeLessThan(DESFASE_MAX_MS);
    // Cada uno mira cada 3 a 5 segundos, empezando por el de la sala y alternando: unos 15 por celular en el minuto, la mitad a la sala.
    expect(c.total).toBeGreaterThan(SALA * 12);
    expect(c.alDeLaSala).toBeGreaterThan(SALA * 6);
    expect({ total: c.total, alDeLaSala: c.alDeLaSala, porSegundo: c.deLaSalaPorSegundo, por100ms: c.deLaSalaPor100ms }).toEqual({ total: 4_548, alDeLaSala: 2_356, porSegundo: 109, por100ms: 21 });
  });
});
