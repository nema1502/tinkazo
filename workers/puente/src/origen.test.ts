import { describe, expect, it } from "vitest";
import { OrigenPorRpc, leerRecibo, leerRechazo } from "./origen";
import { SinRespuesta } from "./puertos";
import { ORIGENES, type RedDeOrigen } from "./redes";
import vectores from "./vectores-de-prueba.json";

const ARC = ORIGENES["arc-de-prueba"];
const CUENTA = vectores.cuentaEvm;
const pase = vectores.pases[0] as (typeof vectores.pases)[number];
const AHORA = Date.UTC(2027, 0, 1, 12, 0, 0);
const hex = (n: bigint | number) => `0x${n.toString(16)}`;
/** Un bloque de hace `minutos`. */
const bloque = (minutos = 0, mas: object = {}) => ({ number: hex(90), timestamp: hex(AHORA / 1000 - minutos * 60), ...mas });
const error = (message: string, code = -32000) => ({ error: { code, message } });
type Servidor = (metodo: string, parametros: unknown[]) => unknown;

/**
 * Tres servidores. Cada uno contesta un resultado, un `error(...)`, o lanza, como si estuviera caído. Con `undefined` contesta
 * lo de uno sano a las dos preguntas con las que se lo reconoce: su cadena y su último bloque.
 */
function origen(...servidores: Servidor[]): { o: OrigenPorRpc; pedidos: string[] } {
  return origenDe(ARC, ...servidores);
}
function origenDe(red: RedDeOrigen, ...servidores: Servidor[]): { o: OrigenPorRpc; pedidos: string[] } {
  const pedidos: string[] = [];
  const pedir = async (url: string, init?: RequestInit) => {
    const i = red.rpc.findIndex((u) => new URL(u).host === new URL(url).host);
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    pedidos.push(`${i} ${method}`);
    const s = servidores[i];
    if (!s) throw new TypeError("fetch failed");
    const r = s(method, params);
    if (r instanceof Response) return r;
    if (method === "eth_chainId" && r === undefined) return Response.json({ jsonrpc: "2.0", id: 1, result: hex(red.cadena) });
    if (method === "eth_getBlockByNumber" && r === undefined) return Response.json({ jsonrpc: "2.0", id: 1, result: bloque() });
    return Response.json(r && typeof r === "object" && "error" in r ? { jsonrpc: "2.0", id: 1, ...r } : { jsonrpc: "2.0", id: 1, result: r });
  };
  return { o: new OrigenPorRpc(red, CUENTA, pedir, () => AHORA), pedidos };
}
const esParaReconocerlo = (m: string, p: unknown[]) => m === "eth_chainId" || (m === "eth_getBlockByNumber" && p[0] === "latest");
const siempre = (r: unknown): Servidor => (m, p) => (esParaReconocerlo(m, p) ? undefined : r);

describe("la red de origen por sus servidores", () => {
  it("toma el saldo menor, y el lugar que ve más de la mitad, y sigue si uno se cae", async () => {
    const { o } = origen(siempre(hex(70)), siempre(hex(50)));
    expect(await o.saldo()).toEqual({ menor: 50n, firme: 70n });
    // El permiso y la comisión van por mayoría. Con dos que no coinciden se prueba, y si no alcanza lo frena la red.
    expect(await o.permitido()).toBe(70n);
    expect(await o.fondos()).toBe(70n);
    expect(await o.nonce()).toEqual({ pendiente: 50, firme: 50 });
  });

  it("pregunta lo justo: el saldo y el permiso de la cuenta, en el contrato del dólar", async () => {
    const vistos: unknown[] = [];
    const { o } = origen((m, p) => (esParaReconocerlo(m, p) ? undefined : (vistos.push(p), hex(1))));
    await o.saldo();
    await o.permitido();
    const c = CUENTA.slice(2).padStart(64, "0");
    expect(vistos).toEqual([[{ to: ARC.dolar, data: `0x70a08231${c}` }, "latest"], [{ to: ARC.dolar, data: `0xdd62ed3e${c}${ARC.mensajero.slice(2).padStart(64, "0")}` }, "latest"]]);
  });

  it("un servidor de otra cadena no cuenta, y con todos así no se sabe nada", async () => {
    const otra: Servidor = (m) => (m === "eth_chainId" ? hex(1) : hex(1));
    expect(await origen(otra, siempre(hex(9))).o.saldo()).toEqual({ menor: 9n, firme: 9n });
    await expect(origen(otra, otra, otra).o.saldo()).rejects.toThrow(SinRespuesta);
  });

  it("lo que no es un número, un error, un 429 o una página no es un saldo", async () => {
    for (const malo of [null, "hola", "0x", 5, {}, error("x"), new Response("<html>", { status: 502 }), new Response("{}", { status: 429 })]) await expect(origen((m, p) => (esParaReconocerlo(m, p) ? undefined : malo instanceof Response ? malo.clone() : malo)).o.saldo(), String(malo)).rejects.toThrow(SinRespuesta);
  });

  it("la propina: la menor que sugieren, y nunca menos que la mínima de la red", async () => {
    const con = (propina: bigint): Servidor => (m) => (m === "eth_chainId" ? undefined : m === "eth_getBlockByNumber" ? bloque(0, { baseFeePerGas: hex(20n * 10n ** 9n) }) : hex(propina));
    expect(await origen(con(283n * 10n ** 9n), con(5n * 10n ** 9n)).o.precio()).toEqual({ base: 20n * 10n ** 9n, propina: 5n * 10n ** 9n });
    expect((await origen(con(0n)).o.precio()).propina).toBe(ARC.propinaMinima);
  });

  it("la base de la comisión es la que ve más de la mitad: uno solo no la infla ni la baja", async () => {
    const con = (base: number): Servidor => (m) => (m === "eth_chainId" ? undefined : m === "eth_getBlockByNumber" ? bloque(0, { baseFeePerGas: hex(base) }) : hex(1));
    for (const raro of [750, 1]) for (const lista of [[raro, 250, 250], [250, raro, 250], [250, 250, raro]]) expect((await origen(...lista.map(con)).o.precio()).base, lista.join()).toBe(250n);
    expect((await origen(con(250), con(750)).o.precio()).base).toBe(250n);
  });

  it("simula: con que uno diga que fallaría no se firma, y que no contesten no es un no", async () => {
    const llamada = { a: ARC.mensajero, datos: "0x00" };
    expect(await origen(siempre(hex(100)), siempre(hex(120))).o.simular(llamada)).toBe(120n);
    expect(await origen(siempre(hex(100)), siempre(hex(30_000_000)), siempre(hex(120))).o.simular(llamada)).toBe(120n);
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
    const [nada, r] = await origen(siempre(null), siempre(pase.recibo)).o.recibos(n);
    expect(nada).toBeNull();
    expect(r).toMatchObject({ bueno: true, bloque: Number(pase.recibo.blockNumber), costo: BigInt(pase.recibo.gasUsed) * BigInt(pase.recibo.effectiveGasPrice) });
    expect(r?.registros).toEqual(pase.recibo.logs);
    expect(await origen(siempre(null)).o.recibos(n)).toEqual([null]);
    // Un recibo de otra transacción no es un "no está".
    await expect(origen(siempre({ ...pase.recibo, transactionHash: vectores.permiso.tx.hash })).o.recibos(n)).rejects.toThrow(SinRespuesta);
    await expect(origen(siempre(error("x"))).o.recibos(n)).rejects.toThrow(SinRespuesta);
  });

  it("un recibo a medias no es un recibo", () => {
    const n = pase.tx.hash;
    for (const cambio of [{ status: "0x2" }, { status: null }, { blockNumber: null }, { logs: null }, { logs: [{}] }, { transactionHash: undefined }]) expect(leerRecibo({ ...pase.recibo, ...cambio }, n)).toBeNull();
    expect(leerRecibo({ ...pase.recibo, status: "0x0", logs: [] }, n)?.bueno).toBe(false);
  });

  it("el bloque terminado es hasta donde llegó más de la mitad: uno solo no lo atrasa ni lo adelanta", async () => {
    const con = (...ns: number[]) => origenDe(ORIGENES.polygon, ...ns.map((n) => siempre(bloque(0, { number: hex(n) })))).o.bloqueFinal();
    for (const raro of [1, 9_000_000]) {
      for (const ns of [[raro, 90, 90, 90], [90, raro, 90, 90], [90, 90, 90, raro], [raro, 90, 90]]) expect(await con(...ns), ns.join()).toBe(90);
    }
    // Con dos, o con la mitad justa, el menor.
    expect(await con(90, 88)).toBe(88);
    expect(await con(90, 90, 88, 88)).toBe(88);
  });

  it("el bloque terminado de un servidor clavado, o con la hora del futuro, no cuenta", async () => {
    const viejo = siempre(bloque(50, { number: hex(3) }));
    const futuro = siempre(bloque(-50, { number: hex(5) }));
    const sinHora = siempre({ number: hex(7) });
    for (const malo of [viejo, futuro]) expect(await origen(siempre(bloque()), malo, siempre(bloque())).o.bloqueFinal()).toBe(90);
    for (const malo of [viejo, futuro, sinHora]) await expect(origen(malo, malo).o.bloqueFinal()).rejects.toThrow(SinRespuesta);
    // Con él se cierra un movimiento para siempre: uno solo no alcanza.
    await expect(origen(siempre(bloque()), viejo).o.bloqueFinal()).rejects.toThrow(SinRespuesta);
  });

  it("a un servidor con su último bloque de hace más de diez minutos no se le cree nada", async () => {
    const atrasado: Servidor = (m) => (m === "eth_chainId" ? undefined : m === "eth_getBlockByNumber" ? bloque(11) : hex(0));
    expect(await origen(atrasado, siempre(hex(60))).o.saldo()).toEqual({ menor: 60n, firme: 60n });
    await expect(origen(atrasado, atrasado, atrasado).o.saldo()).rejects.toThrow(SinRespuesta);
  });

  it("le pregunta la cadena una sola vez a cada uno", async () => {
    const { o, pedidos } = origen(siempre(hex(1)), siempre(hex(1)), siempre(hex(1)));
    await o.saldo();
    await o.saldo();
    expect(pedidos.filter((p) => p.endsWith("eth_chainId")).length).toBe(3);
  });

  it("lo firme es lo que ve más de la mitad: uno solo no alcanza para decir que falta dinero ni que se usó un lugar", async () => {
    expect((await origen(siempre(hex(60)), siempre(hex(0)), siempre(hex(60))).o.saldo()).firme).toBe(60n);
    expect((await origen(siempre(hex(0)), siempre(hex(0)), siempre(hex(60))).o.saldo()).firme).toBe(0n);
    expect((await origen(siempre(hex(3)), siempre(hex(9)), siempre(hex(3))).o.nonce()).firme).toBe(3);
    expect((await origen(siempre(hex(9)), siempre(hex(9)), siempre(hex(3))).o.nonce()).firme).toBe(9);
  });

  it("lo que espera en la fila tampoco lo decide uno solo, y nunca es menos que lo que ya entró", async () => {
    const con = (entraron: number, esperan: number): Servidor => (m, p) => (esParaReconocerlo(m, p) ? undefined : hex(p[1] === "pending" ? esperan : entraron));
    expect(await origen(con(3, 3), con(3, 9), con(3, 3)).o.nonce()).toEqual({ firme: 3, pendiente: 3 });
    expect(await origen(con(3, 4), con(3, 4), con(3, 3)).o.nonce()).toEqual({ firme: 3, pendiente: 4 });
    expect(await origen(con(3, 2), con(3, 2), con(3, 2)).o.nonce()).toEqual({ firme: 3, pendiente: 3 });
  });

  it("dice cuántos servidores contestan y están al día, también cuando no contesta ninguno", async () => {
    const atrasado: Servidor = (m) => (m === "eth_chainId" ? undefined : bloque(11));
    expect(await origen(siempre(hex(1)), atrasado, siempre(hex(1))).o.contestan()).toEqual({ contestan: 2, de: 3 });
    expect(await origen(undefined as never, atrasado).o.contestan()).toEqual({ contestan: 0, de: 3 });
  });
});

const MOVIO = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const tema = (d: string) => `0x${d.slice(2).padStart(64, "0")}`;
const aviso = (n: number, mas: object = {}) => ({ address: ARC.dolar, topics: [MOVIO, tema(CUENTA), tema(ARC.acunador)], data: hex(2_000_000), transactionHash: `0x${String(n).repeat(64)}`, blockNumber: hex(80 + n), ...mas });
/** Un servidor que va por el bloque `punta` y contesta `avisos` dentro del tramo que le piden. */
const conAvisos =
  (punta: number, avisos: object[] | null, tramos: number[][] = []): Servidor =>
  (m, p) => {
    if (esParaReconocerlo(m, p)) return undefined;
    if (m === "eth_blockNumber") return hex(punta);
    const f = p[0] as { fromBlock: string; toBlock: string };
    tramos.push([Number(f.fromBlock), Number(f.toBlock)]);
    return avisos ? avisos.filter((a) => Number((a as { blockNumber: string }).blockNumber) >= Number(f.fromBlock) && Number((a as { blockNumber: string }).blockNumber) <= Number(f.toBlock)) : error("ranges over 100 blocks are not supported");
  };

describe("lo que salió de la cuenta", () => {
  it("el permiso, la comisión que hay y el último bloque no los decide uno solo", async () => {
    expect(await origen(siempre(hex(100)), siempre(hex(0)), siempre(hex(100))).o.permitido()).toBe(100n);
    expect(await origen(siempre(hex(0)), siempre(hex(0)), siempre(hex(100))).o.permitido()).toBe(0n);
    expect(await origen(siempre(hex(100)), siempre(hex(0)), siempre(hex(100))).o.fondos()).toBe(100n);
    for (const raro of [3, 9_000_000]) expect(await origen(siempre(hex(90)), siempre(hex(raro)), siempre(hex(90))).o.ultimoBloque()).toBe(90);
  });

  it("uno con el último bloque clavado no frena la lectura, y uno que inventa uno del futuro no la adelanta", async () => {
    const r = await origen(conAvisos(90, [aviso(7)]), conAvisos(40, []), conAvisos(91, [aviso(7)])).o.salidas(50);
    expect(r).toMatchObject({ hasta: 90, falta: false });
    expect(r.salidas.map((s) => [s.bloque, s.dicen])).toEqual([[87, 2]]);
    expect(await origen(conAvisos(90, []), conAvisos(2_000, []), conAvisos(90, [])).o.salidas(50)).toMatchObject({ hasta: 90, falta: false });
  });

  it("un aviso de cero no es una salida: lo puede dejar cualquiera", async () => {
    const cero = { data: `0x${"0".repeat(64)}` };
    expect((await origen(conAvisos(90, [aviso(1, cero), aviso(2)]), conAvisos(90, [])).o.salidas(50)).salidas.map((s) => s.bloque)).toEqual([82]);
  });

  it("junta lo que dicen todos y avanza solo hasta donde llegó más de la mitad", async () => {
    const r = await origen(conAvisos(90, [aviso(1), aviso(7)]), conAvisos(84, [aviso(1)]), conAvisos(95, null)).o.salidas(50);
    expect(r).toMatchObject({ hasta: 84, falta: false });
    expect(r.salidas.map((s) => [s.bloque, s.dicen])).toEqual([[81, 2], [87, 1]]);
    expect(r.salidas[0]).toEqual({ numero: `0x${"1".repeat(64)}`, bloque: 81, a: ARC.acunador, monto: 2_000_000n, dicen: 2 });
    // Uno solo que la repite sigue siendo uno.
    expect((await origen(conAvisos(90, [aviso(1), aviso(1), aviso(1)]), conAvisos(90, [])).o.salidas(50)).salidas.map((s) => s.dicen)).toEqual([1]);
  });

  it("pide de a cien bloques, y si falta mucho lo dice y sigue en la otra vuelta", async () => {
    const tramos: number[][] = [];
    expect(await origen(conAvisos(10_250, [], tramos), conAvisos(10_250, [])).o.salidas(10_001)).toEqual({ hasta: 10_250, falta: false, salidas: [] });
    expect(tramos).toEqual([[10_001, 10_100], [10_101, 10_200], [10_201, 10_250]]);
    expect(await origen(conAvisos(10_250, []), conAvisos(10_250, [])).o.salidas(1)).toMatchObject({ hasta: 3_000, falta: true });
  });

  it("si ninguno contesta no se sabe, y uno que todavía no llegó a ese bloque no avanza", async () => {
    await expect(origen(conAvisos(90, null), conAvisos(90, null)).o.salidas(50)).rejects.toThrow(SinRespuesta);
    expect(await origen(conAvisos(40, []), conAvisos(40, [])).o.salidas(50)).toEqual({ hasta: 49, falta: false, salidas: [] });
  });

  it("con uno solo que conteste no se da por mirado ningún bloque", async () => {
    await expect(origen(conAvisos(90, [])).o.salidas(50)).rejects.toThrow(SinRespuesta);
    await expect(origen(conAvisos(90, []), conAvisos(90, null)).o.salidas(50)).rejects.toThrow(SinRespuesta);
  });

  it("si los servidores limitan a mitad de la puesta al día vale lo leído, y de vuelta en vuelta se llega al final", async () => {
    // Cada uno contesta cuatro tramos por vuelta y después pide frenar.
    const limita = (): Servidor & { nueva(): void } => {
      let van = 0;
      const sano = conAvisos(3_000, [aviso(1, { blockNumber: hex(150) })]);
      return Object.assign(((m, p) => (m === "eth_getLogs" && ++van > 4 ? new Response("{}", { status: 429 }) : sano(m, p))) as Servidor, { nueva: () => void (van = 0) });
    };
    const todos = [limita(), limita(), limita()];
    const { o } = origen(...todos);
    const hasta: number[] = [];
    let desde = 1;
    for (let i = 0; i < 20 && desde <= 3_000; i++) {
      for (const s of todos) s.nueva();
      const r = await o.salidas(desde);
      // La salida de los primeros tramos no se pierde aunque el resto falle.
      if (i === 0) expect(r).toMatchObject({ hasta: 400, falta: true, salidas: [{ bloque: 150, dicen: 3 }] });
      hasta.push(r.hasta);
      desde = r.hasta + 1;
    }
    expect(hasta).toEqual([400, 800, 1_200, 1_600, 2_000, 2_400, 2_800, 3_000]);
  });

  it("no cuenta el otro aviso de la misma salida, lo de otra cuenta ni un permiso, y una lista rara no es una lista", async () => {
    const otros = [aviso(1, { address: `0x${"f".repeat(39)}e` }), aviso(2, { topics: [MOVIO, tema(ARC.acunador), tema(CUENTA)] }), ...vectores.permiso.recibo.logs.map((l) => ({ ...l, transactionHash: vectores.permiso.tx.hash, blockNumber: hex(83) }))];
    expect((await origen(conAvisos(90, otros), conAvisos(90, otros)).o.salidas(50)).salidas).toEqual([]);
    for (const raro of [aviso(1, { transactionHash: "0x1" }), aviso(1, { data: 5 })]) await expect(origen(conAvisos(90, [raro]), conAvisos(90, [raro])).o.salidas(50), JSON.stringify(raro)).rejects.toThrow(SinRespuesta);
  });
});

describe("si una transacción ya no va a entrar", () => {
  /** Se pregunta por el lugar de la cuenta de la que es el envío, que puede no ser la de ahora. */
  const DE_ANTES = `0x${"ab".repeat(20)}`;
  const con = (usado: number, recibo: unknown): Servidor => (m, p) => (esParaReconocerlo(m, p) ? undefined : m === "eth_getTransactionCount" ? (expect(p).toEqual([DE_ANTES, "finalized"]), hex(usado)) : recibo);
  const nunca = (...s: Servidor[]) => origen(...s).o.nuncaEntra([pase.tx.hash], 4, DE_ANTES);

  it("hace falta que más de la mitad de la tabla vea el lugar usado y que nadie tenga el recibo", async () => {
    expect(await nunca(con(5, null), con(5, null), con(5, null))).toBe(true);
    expect(await nunca(con(5, null), con(5, null))).toBe(true);
    expect(await nunca(con(5, null), con(5, null), con(5, pase.recibo))).toBe(false);
    expect(await nunca(con(5, null), con(4, null), con(4, null))).toBe(false);
    // Con uno solo que conteste no se sabe.
    expect(await nunca(con(5, null))).toBe(false);
  });

  it("con los cuatro de Polygon, dos son la mitad justa y no alcanzan: hacen falta tres", async () => {
    const nuncaEnPolygon = (...s: Servidor[]) => origenDe(ORIGENES.polygon, ...s).o.nuncaEntra([pase.tx.hash], 4, DE_ANTES);
    const callado: Servidor = () => {
      throw new TypeError("fetch failed");
    };
    const [usado, libre] = [con(5, null), con(4, null)];
    expect(ORIGENES.polygon.rpc.length).toBe(4);
    expect(await nuncaEnPolygon(usado, usado, libre, libre)).toBe(false);
    expect(await nuncaEnPolygon(usado, usado, callado, callado)).toBe(false);
    expect(await nuncaEnPolygon(usado, usado, usado, libre)).toBe(true);
    expect(await nuncaEnPolygon(usado, usado, usado, callado)).toBe(true);
    // Los tres ven el lugar usado y solo dos dicen que no tienen el recibo: falta uno.
    const sinRecibo: Servidor = (m, p) => (m === "eth_getTransactionReceipt" ? error("busy") : usado(m, p));
    expect(await nuncaEnPolygon(usado, usado, sinRecibo, callado)).toBe(false);
  });
});
