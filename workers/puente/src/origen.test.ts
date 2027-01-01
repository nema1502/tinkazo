import { describe, expect, it } from "vitest";
import { OrigenPorRpc, leerRecibo, leerRechazo } from "./origen";
import { SinRespuesta } from "./puertos";
import { ORIGENES } from "./redes";
import vectores from "./vectores-de-prueba.json";

const ARC = ORIGENES["arc-de-prueba"];
const CUENTA = vectores.cuentaEvm;
const pase = vectores.pases[0] as (typeof vectores.pases)[number];
const hex = (n: bigint | number) => `0x${n.toString(16)}`;
const error = (message: string, code = -32000) => ({ error: { code, message } });
type Servidor = (metodo: string, parametros: unknown[]) => unknown;

/** Tres servidores. Cada uno contesta un resultado, un `error(...)`, o lanza, como si estuviera caído. */
function origen(...servidores: Servidor[]): { o: OrigenPorRpc; pedidos: string[] } {
  const pedidos: string[] = [];
  const pedir = async (url: string, init?: RequestInit) => {
    const i = ARC.rpc.findIndex((u) => new URL(u).host === new URL(url).host);
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    pedidos.push(`${i} ${method}`);
    const s = servidores[i];
    if (!s) throw new TypeError("fetch failed");
    const r = s(method, params);
    if (r instanceof Response) return r;
    if (method === "eth_chainId" && r === undefined) return Response.json({ jsonrpc: "2.0", id: 1, result: hex(ARC.cadena) });
    return Response.json(r && typeof r === "object" && "error" in r ? { jsonrpc: "2.0", id: 1, ...r } : { jsonrpc: "2.0", id: 1, result: r });
  };
  return { o: new OrigenPorRpc(ARC, CUENTA, pedir), pedidos };
}
const siempre = (r: unknown): Servidor => (m) => (m === "eth_chainId" ? undefined : r);

describe("la red de origen por sus servidores", () => {
  it("toma el saldo menor y el nonce mayor, y sigue si uno se cae", async () => {
    const { o } = origen(siempre(hex(70)), siempre(hex(50)));
    expect(await o.saldo()).toBe(50n);
    expect(await o.permitido()).toBe(50n);
    expect(await o.fondos()).toBe(50n);
    expect(await o.nonce()).toEqual({ usado: 70, pendiente: 70 });
  });

  it("pregunta lo justo: el saldo y el permiso de la cuenta, en el contrato del dólar", async () => {
    const vistos: unknown[] = [];
    const { o } = origen((m, p) => (m === "eth_chainId" ? undefined : (vistos.push(p), hex(1))));
    await o.saldo();
    await o.permitido();
    const c = CUENTA.slice(2).padStart(64, "0");
    expect(vistos).toEqual([[{ to: ARC.dolar, data: `0x70a08231${c}` }, "latest"], [{ to: ARC.dolar, data: `0xdd62ed3e${c}${ARC.mensajero.slice(2).padStart(64, "0")}` }, "latest"]]);
  });

  it("un servidor de otra cadena no cuenta, y con todos así no se sabe nada", async () => {
    const otra: Servidor = (m) => (m === "eth_chainId" ? hex(1) : hex(1));
    expect(await origen(otra, siempre(hex(9))).o.saldo()).toBe(9n);
    await expect(origen(otra, otra, otra).o.saldo()).rejects.toThrow(SinRespuesta);
  });

  it("lo que no es un número, un error, un 429 o una página no es un saldo", async () => {
    for (const malo of [null, "hola", "0x", 5, {}, error("x"), new Response("<html>", { status: 502 }), new Response("{}", { status: 429 })]) await expect(origen((m) => (m === "eth_chainId" ? undefined : malo instanceof Response ? malo.clone() : malo)).o.saldo(), String(malo)).rejects.toThrow(SinRespuesta);
  });

  it("la propina: la menor que sugieren, y nunca menos que la mínima de la red", async () => {
    const con = (propina: bigint): Servidor => (m) => (m === "eth_chainId" ? undefined : m === "eth_getBlockByNumber" ? { baseFeePerGas: hex(20n * 10n ** 9n) } : hex(propina));
    expect(await origen(con(283n * 10n ** 9n), con(5n * 10n ** 9n)).o.precio()).toEqual({ base: 20n * 10n ** 9n, propina: 5n * 10n ** 9n });
    expect((await origen(con(0n)).o.precio()).propina).toBe(ARC.propinaMinima);
  });

  it("simula: con que uno diga que fallaría no se firma, y que no contesten no es un no", async () => {
    const llamada = { a: ARC.mensajero, datos: "0x00" };
    expect(await origen(siempre(hex(100)), siempre(hex(120))).o.simular(llamada)).toBe(120n);
    expect(await origen(siempre(hex(100)), siempre(error("execution reverted: ERC20: transfer amount exceeds allowance", 3))).o.simular(llamada)).toBeNull();
    await expect(origen(siempre(error("internal error"))).o.simular(llamada)).rejects.toThrow(SinRespuesta);
  });

  it("manda a todos y alcanza con que uno la tome", async () => {
    const f = { numero: pase.tx.hash, cruda: "0x02" };
    expect(await origen(siempre(error("nonce too low")), siempre(f.numero)).o.mandar(f)).toBe("entro");
    expect(await origen(siempre(error("already known")), siempre(error("replacement transaction underpriced"))).o.mandar(f)).toBe("ya-estaba");
    // Contesta otro número: no tomó esta.
    expect(await origen(siempre(`0x${"1".repeat(64)}`)).o.mandar(f)).toBe("rechazada");
    await expect(origen().o.mandar(f)).rejects.toThrow(SinRespuesta);
  });

  it.each([
    ["already known", "ya-estaba"],
    ["Transaction already imported.", "ya-estaba"],
    ["nonce too low: next nonce 5, tx nonce 4", "nonce-usado"],
    ["replacement transaction underpriced", "barata"],
    ["transaction underpriced: gas tip cap 1, minimum needed 25000000000", "barata"],
    ["max fee per gas less than block base fee", "barata"],
    ["insufficient funds for gas * price + value", "sin-fondos"],
    ["cualquier otra cosa", "rechazada"],
  ])("%s", (texto, sale) => {
    expect(leerRechazo(texto)).toBe(sale);
  });

  it("los recibos: lee el de verdad, y distingue que no está de no saber", async () => {
    const n = pase.tx.hash;
    const r = (await origen(siempre(null), siempre(pase.recibo)).o.recibos(n))[0];
    expect(r).toMatchObject({ bueno: true, bloque: Number(pase.recibo.blockNumber), costo: BigInt(pase.recibo.gasUsed) * BigInt(pase.recibo.effectiveGasPrice) });
    expect(r?.registros).toEqual(pase.recibo.logs);
    expect(await origen(siempre(null)).o.recibos(n)).toEqual([]);
    // Un recibo de otra transacción no es un "no está".
    await expect(origen(siempre({ ...pase.recibo, transactionHash: vectores.permiso.tx.hash })).o.recibos(n)).rejects.toThrow(SinRespuesta);
    await expect(origen(siempre(error("x"))).o.recibos(n)).rejects.toThrow(SinRespuesta);
  });

  it("un recibo a medias no es un recibo", () => {
    const n = pase.tx.hash;
    for (const cambio of [{ status: "0x2" }, { status: null }, { blockNumber: null }, { logs: null }, { logs: [{}] }, { transactionHash: undefined }]) expect(leerRecibo({ ...pase.recibo, ...cambio }, n)).toBeNull();
    expect(leerRecibo({ ...pase.recibo, status: "0x0", logs: [] }, n)?.bueno).toBe(false);
  });

  it("el bloque terminado es el menor que dicen", async () => {
    expect(await origen(siempre({ number: hex(90) }), siempre({ number: hex(88) })).o.bloqueFinal()).toBe(88);
  });

  it("le pregunta la cadena una sola vez a cada uno", async () => {
    const { o, pedidos } = origen(siempre(hex(1)), siempre(hex(1)), siempre(hex(1)));
    await o.saldo();
    await o.saldo();
    expect(pedidos.filter((p) => p.endsWith("eth_chainId")).length).toBe(3);
  });
});
