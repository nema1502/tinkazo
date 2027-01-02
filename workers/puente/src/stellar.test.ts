import { Asset, Keypair, SorobanDataBuilder, StrKey, type Transaction, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { FirmanteDeLlegada, TOPE_DE_LLEGADA, comisionDeLlegada } from "./llegada";
import { COBROS, PAGADORA } from "./mundo-falso";
import { SinRespuesta } from "./puertos";
import { LLEGADAS } from "./redes";
import { StellarPorRpc, montoQueLlego } from "./stellar";
import vectores from "./vectores-de-prueba.json";

const T = LLEGADAS.testnet;
const [aCuenta, aContrato] = vectores.pases as [(typeof vectores.pases)[number], (typeof vectores.pases)[number]];
const AHORA = Date.UTC(2027, 0, 1, 12, 0, 0);
const alDia = { status: "NOT_FOUND", latestLedgerCloseTime: String(AHORA / 1_000 - 4) };
const mensaje = (p: typeof aCuenta) => p.circle.messages[0] as (typeof aCuenta.circle.messages)[number];

function stellar(contesta: (metodo: string, p: Record<string, unknown>, host: string) => unknown, destino = vectores.cuentaStellar, hora?: (host: string) => unknown) {
  return new StellarPorRpc(T, PAGADORA.publicKey(), destino, async (u, init) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
    // La pregunta con la que se mira si el servidor está al día, salvo que la prueba la conteste.
    const mira = method === "getTransaction" && /^0{64}$/.test(String(params.hash));
    const r = mira ? (hora ? hora(new URL(u).host) : alDia) : contesta(method, params, new URL(u).host);
    if (r === undefined) throw new TypeError("fetch failed");
    return Response.json({ jsonrpc: "2.0", id: 1, result: r });
  }, () => AHORA);
}

describe("lo que llegó a Stellar, según los sucesos de verdad", () => {
  it("dice cuánto recibió la cuenta, exacto y con siete decimales", () => {
    expect(montoQueLlego({ contractEventsXdr: aCuenta.llegada.eventos }, T, vectores.cuentaStellar)).toBe(20_000_000n);
    expect(montoQueLlego({ contractEventsXdr: aContrato.llegada.eventos }, T, "CDPFKUV7R5SCZHZHYCQOCQOOBQ6XXIAUFU3QRNQNZ2DRJ7ROVXN3MTS7")).toBe(5_000_000n);
  });

  it("si no lo mandó el reenviador de Circle, o es otra moneda, no cuenta", () => {
    const eventos = { contractEventsXdr: aCuenta.llegada.eventos };
    expect(montoQueLlego(eventos, { ...T, reenviador: T.acunador }, vectores.cuentaStellar)).toBeNull();
    expect(montoQueLlego(eventos, { ...T, dolar: T.transmisor }, vectores.cuentaStellar)).toBeNull();
  });

  it("si fue a otra cuenta, o no hay con qué leerlo, no dice un monto", () => {
    expect(montoQueLlego({ contractEventsXdr: aCuenta.llegada.eventos }, T, COBROS)).toBeNull();
    for (const x of [undefined, null, {}, { contractEventsXdr: [] }, { contractEventsXdr: [["basura"]] }, { contractEventsXdr: [[5]] }]) expect(montoQueLlego(x, T, vectores.cuentaStellar)).toBeNull();
  });

  it("ve la transacción: entró con su costo, falló, o no está con la hora de la red", async () => {
    const h = aCuenta.llegada.hash;
    const entro = { status: "SUCCESS", txHash: h, resultXdr: aCuenta.llegada.resultado, events: { contractEventsXdr: aCuenta.llegada.eventos } };
    expect(await stellar(() => entro).ver(h)).toEqual(Array(2).fill({ como: "entro", monto: 20_000_000n, costo: Number(aCuenta.llegada.comision) }));
    expect((await stellar(() => ({ ...entro, status: "FAILED" })).ver(h)).map((v) => v.como)).toEqual(["fallo", "fallo"]);
    expect(await stellar(() => ({ status: "NOT_FOUND", txHash: h, latestLedgerCloseTime: "1798824748" })).ver(h)).toEqual(Array(2).fill({ como: "no-esta", hora: 1_798_824_748 }));
    // Cada servidor dice lo suyo, y lo que no se entiende no cuenta.
    const primero = new URL(T.rpc[0] as string).host;
    expect(await stellar((_, __, host) => (host === primero ? { ...entro, events: {} } : entro)).ver(h)).toMatchObject([{ monto: null }, { monto: 20_000_000n }]);
    expect(await stellar((_, __, host) => (host === primero ? { ...entro, txHash: aContrato.llegada.hash } : entro)).ver(h)).toMatchObject([{ monto: 20_000_000n }]);
    await expect(stellar(() => ({ ...entro, txHash: aContrato.llegada.hash })).ver(h)).rejects.toThrow(SinRespuesta);
    await expect(stellar(() => ({ status: "NOT_FOUND" })).ver(h)).rejects.toThrow(SinRespuesta);
  });
});

describe("la simulación", () => {
  it("pasa, ya se usó o no pasa", async () => {
    const datos = new SorobanDataBuilder().build().toXDR("base64");
    expect(await stellar(() => ({ transactionData: datos, minResourceFee: "90000" })).simular("x")).toEqual({ como: "pasa", datos, minimo: 90_000 });
    expect(await stellar(() => ({ error: "HostError: Error(Contract, #6908)\n\nEvent log" })).simular("x")).toEqual({ como: "usado" });
    expect(await stellar(() => ({ error: "HostError: Error(Contract, #13)" })).simular("x")).toEqual({ como: "no-pasa" });
    expect(await stellar(() => ({ transactionData: datos, minResourceFee: "9", restorePreamble: {} })).simular("x")).toEqual({ como: "no-pasa" });
    await expect(stellar(() => ({ transactionData: datos })).simular("x")).rejects.toThrow(SinRespuesta);
  });

  it("uno solo que dice que no pasa, o que es carísima, no alcanza: se le pregunta al otro", async () => {
    const datos = new SorobanDataBuilder().build().toXDR("base64");
    const primero = new URL(T.rpc[0] as string).host;
    const buena = { transactionData: datos, minResourceFee: "90000" };
    const cara = { transactionData: datos, minResourceFee: String(TOPE_DE_LLEGADA) };
    const no = { error: "HostError: Error(Contract, #13)" };
    for (const mala of [no, cara]) {
      for (const turno of [0, 1]) expect(await stellar((_, __, h) => (h === primero ? mala : buena)).simular("x", turno), JSON.stringify(mala)).toEqual({ como: "pasa", datos, minimo: 90_000 });
    }
    // Si lo dicen todos, es así.
    expect(await stellar(() => no).simular("x")).toEqual({ como: "no-pasa" });
    expect(await stellar(() => cara).simular("x")).toEqual({ como: "pasa", datos, minimo: TOPE_DE_LLEGADA });
    expect(await stellar((_, __, h) => (h === primero ? no : undefined)).simular("x")).toEqual({ como: "no-pasa" });
  });

  it("si un servidor se cae, contesta el otro, y con los dos caídos no se sabe", async () => {
    const primero = new URL(T.rpc[0] as string).host;
    expect(await stellar((_, __, h) => (h === primero ? undefined : { error: "HostError: Error(Contract, #6908)" })).simular("x")).toEqual({ como: "usado" });
    await expect(stellar(() => undefined).simular("x")).rejects.toThrow(SinRespuesta);
  });

  it("unos datos que no se pueden leer, o sin el costo, son lo mismo que no contestar: sigue con el otro", async () => {
    const datos = new SorobanDataBuilder().build().toXDR("base64");
    const primero = new URL(T.rpc[0] as string).host;
    for (const malo of [{ transactionData: "basura", minResourceFee: "90000" }, { transactionData: datos.slice(0, 20), minResourceFee: "90000" }, { transactionData: datos, minResourceFee: "0" }, null, 5]) {
      expect(await stellar((_, __, h) => (h === primero ? malo : { transactionData: datos, minResourceFee: "90000" })).simular("x"), JSON.stringify(malo)).toEqual({ como: "pasa", datos, minimo: 90_000 });
      await expect(stellar(() => malo).simular("x"), JSON.stringify(malo)).rejects.toThrow(SinRespuesta);
    }
  });

  it("cada turno empieza por otro servidor, y dice cuántos contestan", async () => {
    const [primero, segundo] = T.rpc.map((u) => new URL(u).host) as [string, string];
    const pedidos: string[] = [];
    const s = stellar((m, _p, h) => (pedidos.push(`${h} ${m}`), m === "simulateTransaction" ? { error: "HostError: Error(Contract, #6908)" } : { entries: [] }));
    for (const turno of [0, 1, 2]) await s.simular("x", turno);
    expect(pedidos.map((p) => p.split(" ")[0])).toEqual([primero, segundo, primero]);
    pedidos.length = 0;
    // Si el primero dice que no existe, le pregunta al otro antes de creerle.
    for (const turno of [0, 1]) expect(await s.pagadora(turno)).toBeNull();
    expect(pedidos.map((p) => p.split(" ")[0])).toEqual([primero, segundo, segundo, primero]);
    expect(await s.contestan()).toEqual({ contestan: 2, de: 2 });
    expect(await stellar(() => undefined, undefined, (h) => (h === primero ? alDia : undefined)).contestan()).toEqual({ contestan: 1, de: 2 });
    expect(await stellar(() => undefined, undefined, () => undefined).contestan()).toEqual({ contestan: 0, de: 2 });
  });

  it("pregunta si el número ya se usó en el transmisor de Circle", async () => {
    let op: unknown;
    const con = (v: unknown) =>
      stellar((_, p) => {
        op = (TransactionBuilder.fromXDR(String(p.transaction), T.frase) as Transaction).operations[0];
        return { results: [{ xdr: nativeToScVal(v).toXDR("base64") }] };
      }).usado(mensaje(aCuenta).eventNonce);
    expect(await con(true)).toBe(true);
    expect(await con(false)).toBe(false);
    await expect(con("si")).rejects.toThrow(SinRespuesta);
    expect(JSON.stringify(op, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v))).toContain("invokeHostFunction");
  });
});

describe("un servidor clavado", () => {
  const [primero, segundo] = T.rpc.map((u) => new URL(u).host) as [string, string];
  const hace = (segundos: number) => ({ latestLedgerCloseTime: String(AHORA / 1_000 - segundos) });

  it.each<[string, unknown]>([
    ["con su último bloque de hace más de tres minutos", hace(181)],
    ["con uno del futuro", hace(-181)],
    ["que no dice la hora", {}],
    ["caído", undefined],
  ])("%s no cuenta: contesta el otro", async (_, dice) => {
    const pedidos: string[] = [];
    const s = stellar((m, _p, h) => (pedidos.push(`${h} ${m}`), h === primero ? { status: "NOT_FOUND", latestLedgerCloseTime: "5" } : { status: "NOT_FOUND", latestLedgerCloseTime: "9" }), undefined, (h) => (h === primero ? dice : hace(4)));
    expect(await s.ver(aCuenta.llegada.hash)).toEqual([{ como: "no-esta", hora: 9 }]);
    await s.mandar("x");
    expect(pedidos).toEqual([`${segundo} getTransaction`, `${segundo} sendTransaction`]);
  });

  it("con todos clavados no se sabe nada", async () => {
    await expect(stellar(() => alDia, undefined, () => hace(900)).ver(aCuenta.llegada.hash)).rejects.toThrow(SinRespuesta);
  });

  it("la llegada se manda a los dos", async () => {
    const pedidos: string[] = [];
    await stellar((m, _p, h) => (pedidos.push(`${h} ${m}`), { status: "PENDING" })).mandar("x");
    expect(pedidos.sort()).toEqual([`${primero} sendTransaction`, `${segundo} sendTransaction`].sort());
  });
});

describe("lo que dice Circle en Stellar", () => {
  const primero = new URL(T.rpc[0] as string).host;
  const contesta = (v: unknown) => ({ results: [{ xdr: nativeToScVal(v).toXDR("base64") }] });

  it("para dar un comprobante por usado tienen que decirlo todos los que contestan", async () => {
    const n = mensaje(aCuenta).eventNonce;
    expect(await stellar((_, __, h) => contesta(h === primero)).usado(n)).toBe(false);
    expect(await stellar((_, __, h) => (h === primero ? undefined : contesta(true))).usado(n)).toBe(true);
  });

  it("que está en pausa lo tienen que decir todos los que contestan: uno solo no frena los pases", async () => {
    expect(await stellar((_, __, h) => contesta(h === primero)).enPausa()).toBe(false);
    expect(await stellar((_, __, h) => contesta(h !== primero)).enPausa()).toBe(false);
    expect(await stellar((_, __, h) => (h === primero ? contesta(true) : undefined)).enPausa()).toBe(true);
  });

  it("mira si está en pausa en los tres contratos, y alcanza con uno", async () => {
    const contrato = (p: Record<string, unknown>) => {
      const op = (TransactionBuilder.fromXDR(String(p.transaction), T.frase) as Transaction).operations[0] as unknown as { func: { value: { contractAddress: { value: { value: Uint8Array } }; functionName: unknown } } };
      return StrKey.encodeContract(op.func.value.contractAddress.value.value as never);
    };
    const vistos = new Set<string>();
    expect(await stellar((_, p) => (vistos.add(contrato(p)), contesta(false))).enPausa()).toBe(false);
    expect([...vistos].sort()).toEqual([T.reenviador, T.transmisor, T.acunador].sort());
    for (const c of vistos) expect(await stellar((_, p) => contesta(contrato(p) === c)).enPausa()).toBe(true);
    await expect(stellar(() => undefined).enPausa()).rejects.toThrow(SinRespuesta);
  });
});

describe("las cuentas", () => {
  const idDe = (g: string) => xdr.PublicKey.publicKeyTypeEd25519(new xdr.Uint256Bytes(StrKey.decodeEd25519PublicKey(g)));
  const cuentaDe = (g: string, balance: bigint, entradas = 0, seqNum = 77n) =>
    xdr.LedgerEntryData.account(
      new xdr.AccountEntry({ accountId: idDe(g), balance, seqNum, numSubEntries: entradas, inflationDest: null, flags: 0, homeDomain: "", thresholds: Uint8Array.of(1, 0, 0, 0) as never, signers: [], ext: xdr.AccountEntryExt.v0() } as never),
    );
  const comprometidos = (buying: bigint) => xdr.TrustLineEntryExt.v1(new xdr.TrustLineEntryV1({ liabilities: new xdr.Liabilities({ buying, selling: 0n } as never), ext: xdr.TrustLineEntryV1Ext.v0() } as never));
  const lineaDe = (g: string, o: { balance?: bigint; limit?: bigint; flags?: number; comprando?: bigint } = {}) =>
    xdr.LedgerEntryData.trustline(
      new xdr.TrustLineEntry({ accountId: idDe(g), asset: new Asset("USDC", T.emisorDolar).toTrustLineXDRObject(), balance: o.balance ?? 0n, limit: o.limit ?? 1_000n, flags: o.flags ?? 1, ext: o.comprando ? comprometidos(o.comprando) : xdr.TrustLineEntryExt.v0() } as never),
    );
  /** La red devuelve solo las que existen, cada una con su clave. */
  const conEntradas = (...es: Array<xdr.LedgerEntryData | null>) => stellar((_, p) => ({ entries: (p.keys as string[]).flatMap((key, i) => (es[i] ? [{ key, xdr: (es[i] as xdr.LedgerEntryData).toXDR("base64") }] : [])) }));

  it("la pagadora: lo que puede gastar es lo que tiene menos lo que la red le guarda", async () => {
    expect(await conEntradas(cuentaDe(PAGADORA.publicKey(), 30_000_000n, 1)).pagadora()).toEqual({ libre: 15_000_000n, secuencia: "77" });
    expect(await conEntradas(cuentaDe(PAGADORA.publicKey(), 5n)).pagadora()).toEqual({ libre: 0n, secuencia: "77" });
    expect(await conEntradas(null).pagadora()).toBeNull();
  });

  it("con poco saldo pero bastante para una llegada, cada turno usa la secuencia de otro servidor", async () => {
    const primero = new URL(T.rpc[0] as string).host;
    // El primero dice más saldo y se quedó con una secuencia vieja. Guardado: un XLM.
    const dice = (h: string) => (h === primero ? cuentaDe(PAGADORA.publicKey(), 14_900_000n, 0, 70n) : cuentaDe(PAGADORA.publicKey(), 13_000_000n));
    const s = stellar((_, p, h) => ({ entries: [{ key: (p.keys as string[])[0], xdr: dice(h).toXDR("base64") }] }));
    const hace = comisionDeLlegada(90_000);
    expect([await s.pagadora(0, hace), await s.pagadora(1, hace)]).toEqual([{ libre: 4_900_000n, secuencia: "70" }, { libre: 3_000_000n, secuencia: "77" }]);
    // Si a ninguno le alcanza, la que más tiene.
    for (const turno of [0, 1]) expect(await s.pagadora(turno, 4_950_000)).toMatchObject({ libre: 4_900_000n });
  });

  it("para avisar cuenta el que dice menos, y que no existe si lo dice uno", async () => {
    const primero = new URL(T.rpc[0] as string).host;
    const con = (uno: bigint | null, otro: bigint | null) =>
      stellar((_, p, h) => {
        const b = h === primero ? uno : otro;
        return { entries: b === null ? [] : [{ key: (p.keys as string[])[0], xdr: cuentaDe(PAGADORA.publicKey(), b).toXDR("base64") }] };
      }).libre();
    expect(await con(90_000_000n, 10_000_000n)).toBe(0n);
    expect(await con(12_000_000n, 90_000_000n)).toBe(2_000_000n);
    for (const [a, b] of [[null, 90_000_000n], [90_000_000n, null], [null, null]] as const) expect(await con(a, b)).toBeNull();
    await expect(stellar(() => undefined).libre()).rejects.toThrow(SinRespuesta);
  });

  it("uno solo que dice que la cuenta que paga o la que recibe no están no frena nada", async () => {
    const [g, primero] = [vectores.cuentaStellar, new URL(T.rpc[0] as string).host];
    const entradas = (p: Record<string, unknown>, es: xdr.LedgerEntryData[]) => ({ entries: (p.keys as string[]).flatMap((key, i) => (es[i] ? [{ key, xdr: es[i].toXDR("base64") }] : [])) });
    const paga = cuentaDe(PAGADORA.publicKey(), 30_000_000n);
    for (const mala of [[], [cuentaDe(PAGADORA.publicKey(), 5n)]]) {
      for (const turno of [0, 1]) expect(await stellar((_, p, h) => entradas(p, h === primero ? mala : [paga])).pagadora(turno)).toMatchObject({ libre: 20_000_000n });
    }
    const buenas = [cuentaDe(g, 10n), lineaDe(g)];
    for (const malas of [[], [cuentaDe(g, 10n)], [cuentaDe(g, 10n), lineaDe(g, { flags: 0 })]]) expect(await stellar((_, p, h) => entradas(p, h === primero ? malas : buenas)).destino(1n)).toBe("lista");
    // Con el otro caído, lo que hay es lo que dice ese.
    expect(await stellar((_, p, h) => (h === primero ? entradas(p, []) : undefined)).destino(1n)).toBe("sin-cuenta");
    await expect(stellar(() => undefined).destino(1n)).rejects.toThrow(SinRespuesta);
  });

  it("el destino: lista, sin cuenta, sin la línea del dólar, sin autorizar o sin lugar", async () => {
    const g = vectores.cuentaStellar;
    const c = cuentaDe(g, 10n);
    expect(await conEntradas(c, lineaDe(g)).destino(1_000n)).toBe("lista");
    expect(await conEntradas(null, null).destino(1n)).toBe("sin-cuenta");
    expect(await conEntradas(c, null).destino(1n)).toBe("sin-linea");
    expect(await conEntradas(c, lineaDe(g, { flags: 0 })).destino(1n)).toBe("sin-autorizar");
    expect(await conEntradas(c, lineaDe(g, { balance: 1n })).destino(1_000n)).toBe("sin-lugar");
    // Lo que prometió recibir en ofertas abiertas también ocupa lugar.
    expect(await conEntradas(c, lineaDe(g, { comprando: 400n })).destino(600n)).toBe("lista");
    expect(await conEntradas(c, lineaDe(g, { comprando: 400n })).destino(601n)).toBe("sin-lugar");
  });
});

describe("la firma de la llegada", () => {
  const f = new FirmanteDeLlegada(PAGADORA.secret(), T);
  const m = mensaje(aCuenta);
  const datos = new SorobanDataBuilder().build().toXDR("base64");
  const base = { mensaje: m.message, comprobante: m.attestation, secuencia: "50", vence: 1_800_000_000, simulada: { datos, minimo: 90_000 } };

  it("es la misma operación que aceptó la red, por el reenviador y sin nada más", () => {
    const x = f.firmar(base);
    const tx = TransactionBuilder.fromXDR(x.sobre, T.frase) as Transaction;
    const real = TransactionBuilder.fromXDR(aCuenta.llegada.sobre, T.frase) as Transaction;
    const operacion = (t: Transaction) => JSON.stringify((t.operations[0] as unknown as { func: { toXDR(f: string): string } }).func.toXDR("base64"));
    expect(operacion(tx)).toBe(operacion(real));
    expect(tx.operations.length).toBe(1);
    expect(tx.source).toBe(PAGADORA.publicKey());
    expect(tx.sequence).toBe("51");
    expect(tx.timeBounds?.maxTime).toBe("1800000000");
    expect(Number(tx.fee)).toBe(comisionDeLlegada(90_000));
    expect(comisionDeLlegada(90_000)).toBe(105_000 + 100_000);
    expect(Buffer.from(tx.hash()).toString("hex")).toBe(x.numero);
    expect(Keypair.fromPublicKey(f.cuenta).verify(tx.hash(), (tx.signatures[0] as { signature: { value: Uint8Array } }).signature.value ?? (tx.signatures[0] as unknown as { signature: Uint8Array }).signature)).toBe(true);
  });

  it("no firma por encima del tope ni sin vencimiento, y no nace con otra llave", () => {
    expect(() => f.firmar({ ...base, simulada: { datos, minimo: TOPE_DE_LLEGADA } })).toThrow("no-se-firma:comision");
    expect(() => f.firmar({ ...base, vence: 0 })).toThrow("no-se-firma:vence");
    expect(() => new FirmanteDeLlegada(PAGADORA.publicKey(), T)).toThrow("no-se-firma:llave");
  });
});
