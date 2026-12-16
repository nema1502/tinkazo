import { Address, Keypair, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { ErrorDeRed } from "../red";
import { DatosIlegibles, MAX_CLAVES, RpcRedLlave, archivadasDe, retornoDeLaMeta } from "./red-llave";
import { numeroDelSorteo } from "./sellar";

/** La red de la llave: simular con el modo de autorización, el último ledger, leer entradas y lo que se restaura solo. */

const C = StrKey.encodeContract(hash(new TextEncoder().encode("red-llave")));
const clave = (n: number) =>
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(C).toScAddress(), key: xdr.ScVal.scvU32(n), durability: xdr.ContractDataDurability.persistent }));

function datos(escritura: number[], archivadas: number[] | null): string {
  return new xdr.SorobanTransactionData({
    ext: archivadas === null ? xdr.SorobanTransactionDataExt.v0() : xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: archivadas })),
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: [clave(99)], readWrite: escritura.map(clave) }), instructions: 1000, diskReadBytes: 0, writeBytes: 0 }),
    resourceFee: 100n,
  }).toXdr("base64");
}

describe("archivadasDe: lo que restaura sola la invocación (protocolo 23)", () => {
  it("sin la extensión, nada", () => {
    expect(archivadasDe(datos([1, 2], null))).toEqual([]);
    expect(archivadasDe(datos([1, 2], []))).toEqual([]);
  });

  it("los índices son sobre la huella de escritura, en el orden en que vienen", () => {
    expect(archivadasDe(datos([10, 11, 12], [2, 0]))).toEqual([clave(12).toXdr("base64"), clave(10).toXdr("base64")]);
  });

  it("un índice fuera de la huella, uno repetido o datos que no se leen lanzan: nunca se arma a medias", () => {
    expect(() => archivadasDe(datos([10], [1]))).toThrow(DatosIlegibles);
    expect(() => archivadasDe(datos([10, 11], [0, 0]))).toThrow(DatosIlegibles);
    for (const malo of ["", "AAAA", "no es base64", datos([1], null).slice(0, 20)]) expect(() => archivadasDe(malo), malo).toThrow(DatosIlegibles);
  });

  it("la red de la llave la ofrece con el mismo resultado", () => {
    expect(new RpcRedLlave([]).archivadasDe(datos([10, 11], [1]))).toEqual([clave(11).toXdr("base64")]);
  });
});

/** Un RPC de mentira: anota cada pedido y contesta por URL. */
function rpcs(respuestas: Record<string, (cuerpo: { method: string; params?: unknown }) => Response | Promise<Response>>) {
  const pedidos: Array<{ url: string; cuerpo: { method: string; params?: unknown } }> = [];
  const pedir = (async (url: string | URL | Request, init?: RequestInit) => {
    const cuerpo = JSON.parse(String(init?.body)) as { method: string; params?: unknown };
    pedidos.push({ url: String(url), cuerpo });
    const r = respuestas[String(url)];
    if (!r) throw new Error("sin-red");
    return r(cuerpo);
  }) as typeof fetch;
  return { pedir, pedidos };
}
const resultado = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });

describe("RpcRedLlave", () => {
  it("simular manda el modo de autorización y devuelve los datos, las entradas, el retorno y el ledger", async () => {
    const d = datos([1], [0]);
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ minResourceFee: "58181", transactionData: d, results: [{ xdr: "AAAAAQ==", auth: ["e1"] }], latestLedger: 777 }) });
    const r = await new RpcRedLlave(["https://a"], pedir).simular("TX", "enforce");
    expect(pedidos[0]?.cuerpo).toEqual({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: { transaction: "TX", authMode: "enforce" } });
    expect(r).toEqual({ ok: true, minResourceFee: 58181, datos: d, auth: ["e1"], retorno: "AAAAAQ==", ledger: 777 });
    const rec = await new RpcRedLlave(["https://a"], pedir).simular("TX", "record");
    expect(pedidos[1]?.cuerpo.params).toEqual({ transaction: "TX", authMode: "record" });
    expect(rec.ok).toBe(true);
  });

  it("un error del contrato sale con su número; restorePreamble no se arma; sin datos o sin mínimo es un error de red", async () => {
    const con = (result: unknown) => new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado(result) }).pedir);
    expect(await con({ error: "HostError: Error(Contract, #5)\n..." }).simular("TX", "enforce")).toEqual({ ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #5)\n...", codigoContrato: 5 });
    expect(await con({ error: "otra cosa" }).simular("TX", "enforce")).toEqual({ ok: false, motivo: "fallaria", detalle: "otra cosa" });
    expect(await con({ minResourceFee: "1", transactionData: "AAAA", restorePreamble: { minResourceFee: "1" } }).simular("TX", "enforce")).toMatchObject({ ok: false, motivo: "restaurar" });
    await expect(con({ minResourceFee: "1" }).simular("TX", "enforce")).rejects.toThrow(/rpc-sin-datos/);
    await expect(con({ minResourceFee: "-1", transactionData: "AAAA" }).simular("TX", "enforce")).rejects.toThrow(/rpc-sin-minimo/);
    await expect(con({ minResourceFee: "1", transactionData: "AAAA", results: [{ auth: [7] }] }).simular("TX", "enforce")).rejects.toBeInstanceOf(ErrorDeRed);
    expect(await con({ minResourceFee: "0", transactionData: "AAAA" }).simular("TX", "enforce")).toMatchObject({ ok: true, minResourceFee: 0, auth: [], retorno: null, ledger: null });
  });

  it("si un RPC se corta, tarda, contesta 5xx o da su propio error, pregunta al siguiente", async () => {
    for (const malo of [() => new Response("", { status: 503 }), () => new Response("", { status: 429 }), () => resultado(undefined), () => new Response(JSON.stringify({ error: { message: "x" } }))]) {
      const { pedir, pedidos } = rpcs({ "https://a": malo, "https://b": () => resultado({ sequence: 9, closeTime: "1800000000", protocolVersion: 30 }) });
      expect(await new RpcRedLlave(["https://a", "https://b"], pedir).ultimoLedger()).toEqual({ secuencia: 9, cierreS: 1_800_000_000, protocolo: 30 });
      expect(pedidos.map((p) => p.url)).toEqual(["https://a", "https://b"]);
    }
    await expect(new RpcRedLlave(["https://x"], rpcs({}).pedir).ultimoLedger()).rejects.toThrow(/rpc-corte/);
    await expect(new RpcRedLlave([], rpcs({}).pedir).ultimoLedger()).rejects.toThrow(/sin-rpc/);
  });

  it("el último ledger: sin parámetros, la hora de cierre si viene, y sin secuencia es un error", async () => {
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ sequence: 12, protocolVersion: 30 }) });
    expect(await new RpcRedLlave(["https://a"], pedir).ultimoLedger()).toEqual({ secuencia: 12, cierreS: null, protocolo: 30 });
    expect(pedidos[0]?.cuerpo).toEqual({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" });
    await expect(new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ closeTime: "1" }) }).pedir).ultimoLedger()).rejects.toThrow(/rpc-sin-ledger/);
  });

  it("leer entradas: por clave, con su vida, y una respuesta rota no se toma a medias", async () => {
    const k1 = clave(1).toXdr("base64");
    const k2 = clave(2).toXdr("base64");
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ latestLedger: 50, entries: [{ key: k2, xdr: "AAAA", lastModifiedLedgerSeq: 40, liveUntilLedgerSeq: 90 }] }) });
    const r = await new RpcRedLlave(["https://a"], pedir).leerEntradas([k1, k2]);
    expect(pedidos[0]?.cuerpo.params).toEqual({ keys: [k1, k2] });
    expect(r.ledger).toBe(50);
    expect([...r.entradas.keys()]).toEqual([k2]);
    expect(r.entradas.get(k2)).toEqual({ clave: k2, datos: "AAAA", ultimaModificacion: 40, vivaHasta: 90 });
    const ninguna = await new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ latestLedger: 50, entries: null }) }).pedir).leerEntradas([k1]);
    expect(ninguna.entradas.size).toBe(0);
    const rota = (entries: unknown) => new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ latestLedger: 50, entries }) }).pedir).leerEntradas([k1]);
    await expect(rota([{ key: k2, xdr: "AAAA", lastModifiedLedgerSeq: 1 }])).rejects.toThrow(/rpc-respuesta/);
    await expect(rota([{ key: k1, lastModifiedLedgerSeq: 1 }])).rejects.toThrow(/rpc-respuesta/);
    await expect(rota("x")).rejects.toThrow(/rpc-respuesta/);
  });

  it("una clave que viene dos veces es una respuesta rota: lanza en vez de quedarse con una de las dos", async () => {
    const k1 = clave(1).toXdr("base64");
    const dos = [
      { key: k1, xdr: "AAAA", lastModifiedLedgerSeq: 40, liveUntilLedgerSeq: 90 },
      { key: k1, xdr: "AAAB", lastModifiedLedgerSeq: 41, liveUntilLedgerSeq: 99 },
    ];
    const red = new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ latestLedger: 50, entries: dos }) }).pedir);
    const e = await red.leerEntradas([k1]).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorDeRed);
    expect((e as Error).message).toBe("rpc-respuesta");
    // La misma clave una sola vez, con los mismos datos, se lee bien: lo que se rechaza es la repetición.
    const una = new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ latestLedger: 50, entries: dos.slice(0, 1) }) }).pedir);
    expect((await una.leerEntradas([k1])).entradas.get(k1)).toEqual({ clave: k1, datos: "AAAA", ultimaModificacion: 40, vivaHasta: 90 });
  });

  it("leer en todos: le pregunta a cada RPC, la entrada está si cualquiera la tiene, y el ledger es el más alto de los que contestan", async () => {
    const k1 = clave(1).toXdr("base64");
    const conLaEntrada = () => resultado({ latestLedger: 50, entries: [{ key: k1, xdr: "AAAA", lastModifiedLedgerSeq: 40, liveUntilLedgerSeq: 90 }] });
    // El primero va atrasado y no la tiene, el segundo sí: está, y vale el ledger más alto.
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ latestLedger: 45, entries: [] }), "https://b": conLaEntrada });
    const r = await new RpcRedLlave(["https://a", "https://b"], pedir).leerEnTodos([k1]);
    expect(pedidos.map((p) => p.url).sort()).toEqual(["https://a", "https://b"]);
    expect(r.ledger).toBe(50);
    expect([...r.entradas.keys()]).toEqual([k1]);
    // Ninguno la tiene: no está, con el ledger más alto.
    const nadie = await new RpcRedLlave(["https://a", "https://b"], rpcs({ "https://a": () => resultado({ latestLedger: 45, entries: [] }), "https://b": () => resultado({ latestLedger: 60, entries: null }) }).pedir).leerEnTodos([k1]);
    expect({ ledger: nadie.ledger, entradas: nadie.entradas.size }).toEqual({ ledger: 60, entradas: 0 });
    // Uno cortado o con una respuesta rota no cuenta: vale lo que contestan los demás.
    const roto = await new RpcRedLlave(["https://a", "https://b", "https://c"], rpcs({ "https://a": () => resultado({ latestLedger: 70, entries: "x" }), "https://b": conLaEntrada }).pedir).leerEnTodos([k1]);
    expect({ ledger: roto.ledger, esta: roto.entradas.has(k1) }).toEqual({ ledger: 50, esta: true });
    // Si ninguno contesta con sentido, lanza un error de red: quien lee no decide nada.
    const e = await new RpcRedLlave(["https://a", "https://b"], rpcs({ "https://a": () => new Response("no", { status: 503 }) }).pedir)
      .leerEnTodos([k1])
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorDeRed);
    await expect(new RpcRedLlave(["https://a"], rpcs({}).pedir).leerEnTodos([])).rejects.toThrow(RangeError);
  });

  it("leer en todos con una prueba: la primera lectura que alcanza gana en el acto, sin esperar al RPC que no contesta", async () => {
    const k1 = clave(1).toXdr("base64");
    const colgado = () => new Promise<Response>(() => undefined);
    const conLaEntrada = () => resultado({ latestLedger: 50, entries: [{ key: k1, xdr: "AAAA", lastModifiedLedgerSeq: 40, liveUntilLedgerSeq: 90 }] });
    const red = new RpcRedLlave(["https://a", "https://b"], rpcs({ "https://a": colgado, "https://b": conLaEntrada }).pedir);
    const l = await red.leerEnTodos([k1], undefined, { basta: (x) => x.entradas.has(k1) });
    expect({ ledger: l.ledger, esta: l.entradas.has(k1) }).toEqual({ ledger: 50, esta: true });
  });

  it("leer en todos deja de lado las lecturas que no sirven (un RPC atrasado): sin ninguna que sirva, lanza", async () => {
    const k1 = clave(1).toXdr("base64");
    const atrasado = () => resultado({ latestLedger: 40, entries: [] });
    const alDia = () => resultado({ latestLedger: 60, entries: null });
    const sirve = (x: { ledger: number }) => x.ledger > 45;
    const ambos = await new RpcRedLlave(["https://a", "https://b"], rpcs({ "https://a": atrasado, "https://b": alDia }).pedir).leerEnTodos([k1], undefined, { sirve });
    expect(ambos.ledger).toBe(60);
    const solo = await new RpcRedLlave(["https://a"], rpcs({ "https://a": atrasado }).pedir)
      .leerEnTodos([k1], undefined, { sirve })
      .catch((x: unknown) => x);
    expect(solo).toBeInstanceOf(ErrorDeRed);
  });

  it("no pide de a cero ni de más de 200 claves, ni claves repetidas", async () => {
    const red = new RpcRedLlave(["https://a"], rpcs({}).pedir);
    await expect(red.leerEntradas([])).rejects.toThrow(RangeError);
    await expect(red.leerEntradas(Array.from({ length: MAX_CLAVES + 1 }, (_, i) => String(i)))).rejects.toThrow(RangeError);
    await expect(red.leerEntradas(["a", "a"])).rejects.toThrow(RangeError);
  });
});

describe("RpcRedLlave para crear: secuencia, envío y consulta", () => {
  const g = "GAJPBPEMR55FNOJLBAVCAXCN6HMKHKN3QPIL3YPJ3MQ2YR2266O4MUGX";
  const claveDeCuenta = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(g) as never) })).toXdr("base64");
  const cuentaConSecuencia = (seq: bigint) =>
    xdr.LedgerEntryData.account(
      new xdr.AccountEntry({
        accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(g) as never),
        balance: 10_000_000n,
        seqNum: seq,
        numSubEntries: 0,
        inflationDest: null,
        flags: 0,
        homeDomain: "",
        thresholds: new Uint8Array([1, 0, 0, 0]) as never,
        signers: [],
        ext: xdr.AccountEntryExt.v0(),
      }),
    ).toXdr("base64");

  it("la secuencia se lee de la cuenta en la red, cada vez; sin la cuenta, null", async () => {
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ latestLedger: 9, entries: [{ key: claveDeCuenta, xdr: cuentaConSecuencia(4_294_967_301n), lastModifiedLedgerSeq: 8 }] }) });
    const red = new RpcRedLlave(["https://a"], pedir);
    expect(await red.secuencia(g)).toBe(4_294_967_301n);
    expect(await red.secuencia(g)).toBe(4_294_967_301n);
    expect(pedidos.map((p) => p.cuerpo.method)).toEqual(["getLedgerEntries", "getLedgerEntries"]);
    expect(await new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ latestLedger: 9, entries: [] }) }).pedir).secuencia(g)).toBeNull();
    await expect(red.secuencia("no-es-g")).rejects.toThrow(RangeError);
  });

  it("el envío no se repite en otro nodo ante un error del propio RPC", async () => {
    const { pedir, pedidos } = rpcs({ "https://a": () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -1 } })), "https://b": () => resultado({ status: "PENDING" }) });
    await expect(new RpcRedLlave(["https://a", "https://b"], pedir).enviar("SOBRE")).rejects.toThrow(/rpc-error/);
    expect(pedidos.map((p) => p.url)).toEqual(["https://a"]);
    const bien = rpcs({ "https://a": () => resultado({ status: "PENDING" }) });
    expect(await new RpcRedLlave(["https://a"], bien.pedir).enviar("SOBRE")).toEqual({ status: "PENDING" });
    expect(bien.pedidos[0]?.cuerpo).toEqual({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: { transaction: "SOBRE" } });
  });

  it("la consulta devuelve el ledger, el sobre que entró y lo que cobró; lo que no entró es NOT_FOUND", async () => {
    const cobro = new xdr.TransactionResult({ feeCharged: 270_651n, result: xdr.TransactionResultResult.txSuccess([]), ext: xdr.TransactionResultExt.v0() }).toXdr("base64");
    const h = "ab".repeat(32);
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ status: "SUCCESS", ledger: 6161700, envelopeXdr: "SOBRE", resultXdr: cobro }) });
    expect(await new RpcRedLlave(["https://a"], pedir).consultar(h)).toEqual({ status: "SUCCESS", ledger: 6161700, sobre: "SOBRE", feeCharged: 270_651 });
    expect(pedidos[0]?.cuerpo.params).toEqual({ hash: h });
    expect(await new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ status: "FAILED", ledger: 7 }) }).pedir).consultar(h)).toEqual({ status: "FAILED", ledger: 7 });
    expect(await new RpcRedLlave(["https://a"], rpcs({ "https://a": () => resultado({ status: "NOT_FOUND", latestLedger: 7 }) }).pedir).consultar(h)).toEqual({ status: "NOT_FOUND", completa: true });
    await expect(new RpcRedLlave(["https://a"], pedir).consultar("XYZ")).rejects.toThrow(RangeError);
  });
});

describe("RpcRedLlave: un envío incierto y una consulta que no se queda con el primer NOT_FOUND", () => {
  const badSeq = new xdr.TransactionResult({ feeCharged: 0n, result: xdr.TransactionResultResult.txBadSeq(), ext: xdr.TransactionResultExt.v0() }).toXdr("base64");
  const h = "cd".repeat(32);

  it("un corte, un 5xx o una respuesta ilegible de un nodo anterior dejan el rechazo del siguiente como incierto; un 429 no", async () => {
    const corte = rpcs({
      "https://a": () => {
        throw new Error("corte");
      },
      "https://b": () => resultado({ status: "ERROR", errorResultXdr: badSeq }),
    });
    expect(await new RpcRedLlave(["https://a", "https://b"], corte.pedir).enviar("SOBRE")).toEqual({ status: "ERROR", codigo: "txBadSeq", incierto: true });
    const quinientos = rpcs({ "https://a": () => new Response("", { status: 503 }), "https://b": () => resultado({ status: "TRY_AGAIN_LATER" }) });
    expect(await new RpcRedLlave(["https://a", "https://b"], quinientos.pedir).enviar("SOBRE")).toEqual({ status: "TRY_AGAIN_LATER", incierto: true });
    const ilegible = rpcs({ "https://a": () => new Response("no es json", { status: 200 }), "https://b": () => resultado({ status: "PENDING" }) });
    expect(await new RpcRedLlave(["https://a", "https://b"], ilegible.pedir).enviar("SOBRE")).toEqual({ status: "PENDING", incierto: true });
    const frenado = rpcs({ "https://a": () => new Response("", { status: 429 }), "https://b": () => resultado({ status: "ERROR", errorResultXdr: badSeq }) });
    expect(await new RpcRedLlave(["https://a", "https://b"], frenado.pedir).enviar("SOBRE")).toEqual({ status: "ERROR", codigo: "txBadSeq" });
    // Todos cortados: lanza, y quien manda lo trata como sin saber.
    await expect(new RpcRedLlave(["https://x"], rpcs({}).pedir).enviar("SOBRE")).rejects.toThrow(/rpc-corte/);
  });

  it("ante NOT_FOUND pregunta a los demás: el que la tiene decide; si nadie, la hora de cierre más nueva", async () => {
    const rezagado = rpcs({
      "https://a": () => resultado({ status: "NOT_FOUND", latestLedger: 10, latestLedgerCloseTime: "1800000100" }),
      "https://b": () => resultado({ status: "SUCCESS", ledger: 12, envelopeXdr: "SOBRE" }),
    });
    expect(await new RpcRedLlave(["https://a", "https://b"], rezagado.pedir).consultar(h)).toEqual({ status: "SUCCESS", ledger: 12, sobre: "SOBRE" });
    expect(rezagado.pedidos.map((p) => p.url)).toEqual(["https://a", "https://b"]);
    const ninguno = rpcs({
      "https://a": () => resultado({ status: "NOT_FOUND", latestLedgerCloseTime: "1800000100" }),
      "https://b": () => resultado({ status: "NOT_FOUND", latestLedgerCloseTime: 1_800_000_400 }),
      "https://c": () => new Response("", { status: 500 }),
    });
    // Uno no contestó: NOT_FOUND, pero no completa.
    expect(await new RpcRedLlave(["https://a", "https://b", "https://c"], ninguno.pedir).consultar(h)).toEqual({ status: "NOT_FOUND", cierreS: 1_800_000_400, completa: false });
    const todos = rpcs({ "https://a": () => resultado({ status: "NOT_FOUND" }), "https://b": () => resultado({ status: "NOT_FOUND", latestLedgerCloseTime: 5 }) });
    expect(await new RpcRedLlave(["https://a", "https://b"], todos.pedir).consultar(h)).toEqual({ status: "NOT_FOUND", cierreS: 5, completa: true });
    // Uno que falla y otro que no la tiene: NOT_FOUND. Ninguno que conteste: lanza.
    const uno = rpcs({ "https://a": () => new Response("", { status: 502 }), "https://b": () => resultado({ status: "NOT_FOUND" }) });
    expect(await new RpcRedLlave(["https://a", "https://b"], uno.pedir).consultar(h)).toEqual({ status: "NOT_FOUND", completa: false });
    await expect(new RpcRedLlave(["https://a"], rpcs({ "https://a": () => new Response("", { status: 502 }) }).pedir).consultar(h)).rejects.toThrow(/rpc-502/);
  });
});

describe("RpcRedLlave: consulta en paralelo, con señal, y un envío sin código", () => {
  const h = "ef".repeat(32);

  it("consultar les pregunta a todos a la vez: uno colgado no demora al otro", async () => {
    let soltarA!: () => void;
    const a = new Promise<void>((r) => {
      soltarA = r;
    });
    const { pedir, pedidos } = rpcs({
      "https://a": async () => {
        await a;
        return resultado({ status: "NOT_FOUND", latestLedgerCloseTime: "100" });
      },
      "https://b": () => {
        // Si la consulta fuera de a uno, b no se pediría hasta que a contestara.
        soltarA();
        return resultado({ status: "SUCCESS", ledger: 3 });
      },
    });
    expect(await new RpcRedLlave(["https://a", "https://b"], pedir).consultar(h)).toEqual({ status: "SUCCESS", ledger: 3 });
    expect(pedidos.map((p) => p.url)).toEqual(["https://a", "https://b"]);
  });

  it("con la señal ya cortada no pregunta nada y lanza; leerEntradas también la respeta", async () => {
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ status: "NOT_FOUND" }) });
    await expect(new RpcRedLlave(["https://a"], pedir).consultar(h, AbortSignal.abort())).rejects.toThrow(/rpc-cortado/);
    await expect(new RpcRedLlave(["https://a"], pedir).leerEntradas(["k"], AbortSignal.abort())).rejects.toThrow(/rpc-cortado/);
    expect(pedidos).toHaveLength(0);
  });

  it("simular, la secuencia y el envío también llevan la señal de quien llama (los topes de la renta)", async () => {
    const { pedir, pedidos } = rpcs({ "https://a": () => resultado({ status: "PENDING" }) });
    const red = new RpcRedLlave(["https://a"], pedir);
    await expect(red.simular("TX", null, AbortSignal.abort())).rejects.toThrow(/rpc-cortado/);
    await expect(red.secuencia(Keypair.random().publicKey(), AbortSignal.abort())).rejects.toThrow(/rpc-cortado/);
    await expect(red.enviar("SOBRE", AbortSignal.abort())).rejects.toThrow(/rpc-cortado/);
    expect(pedidos).toHaveLength(0);
    // Con una señal viva, sale igual que sin ella.
    expect(await red.enviar("SOBRE", new AbortController().signal)).toEqual({ status: "PENDING" });
  });

  it("un NOT_FOUND trae lo que cubrió cada RPC que lo dijo: la hora de cierre de su ledger más viejo y la de su último", async () => {
    const { pedir } = rpcs({
      "https://a": () => resultado({ status: "NOT_FOUND", oldestLedgerCloseTime: "1799000000", latestLedgerCloseTime: "1800000100" }),
      "https://b": () => new Response("", { status: 502 }),
      "https://c": () => resultado({ status: "NOT_FOUND", latestLedgerCloseTime: 1_800_000_200 }),
      "https://d": () => resultado({ status: "NOT_FOUND", oldestLedgerCloseTime: 1_800_000_300, latestLedgerCloseTime: 1_800_000_000 }),
    });
    // El que no dio su ledger más viejo no figura, y tampoco uno cuyas horas no tienen sentido.
    expect(await new RpcRedLlave(["https://a", "https://b", "https://c", "https://d"], pedir).consultar(h)).toEqual({
      status: "NOT_FOUND",
      cierreS: 1_800_000_200,
      completa: false,
      ventanas: [{ desdeS: 1_799_000_000, hastaS: 1_800_000_100 }],
    });
  });

  it("un status que no se conoce, o un ERROR sin resultado que se lea, sale como ERROR sin código", async () => {
    for (const result of [{ status: "RARO" }, {}, { status: "ERROR" }, { status: "ERROR", errorResultXdr: "no es xdr" }]) {
      const { pedir } = rpcs({ "https://a": () => resultado(result) });
      expect(await new RpcRedLlave(["https://a"], pedir).enviar("SOBRE"), JSON.stringify(result)).toEqual({ status: "ERROR" });
    }
  });
});

describe("retornoDeLaMeta: el número del sorteo sale de la meta v3 o v4, y lo demás es null", () => {
  const cinco = xdr.ScVal.scvU64(5n);
  const v3 = (sorobanMeta: xdr.SorobanTransactionMeta | null) =>
    xdr.TransactionMeta.v3(new xdr.TransactionMetaV3({ ext: xdr.ExtensionPoint.v0(), txChangesBefore: [], operations: [], txChangesAfter: [], sorobanMeta })).toXdr("base64");
  const v4 = (sorobanMeta: xdr.SorobanTransactionMetaV2 | null) =>
    xdr.TransactionMeta.v4(new xdr.TransactionMetaV4({ ext: xdr.ExtensionPoint.v0(), txChangesBefore: [], operations: [], txChangesAfter: [], sorobanMeta, events: [], diagnosticEvents: [] })).toXdr("base64");
  const deV3 = new xdr.SorobanTransactionMeta({ ext: xdr.SorobanTransactionMetaExt.v0(), events: [], returnValue: cinco, diagnosticEvents: [] });
  const deV4 = (returnValue: xdr.ScVal | null) => new xdr.SorobanTransactionMetaV2({ ext: xdr.SorobanTransactionMetaExt.v0(), returnValue });

  it("v3 y v4 con lo que devolvió la invocación: su valor, que se lee como el número del sorteo", () => {
    for (const meta of [v3(deV3), v4(deV4(cinco))]) {
      expect(retornoDeLaMeta(meta)).toBe(cinco.toXdr("base64"));
      expect(numeroDelSorteo(retornoDeLaMeta(meta) ?? undefined)).toBe("5");
    }
  });

  it("sin la parte de Soroban, sin valor, de otra versión, ilegible o sin meta: null, sin lanzar", () => {
    const v2 = xdr.TransactionMeta.v2(new xdr.TransactionMetaV2({ txChangesBefore: [], operations: [], txChangesAfter: [] })).toXdr("base64");
    for (const meta of [v3(null), v4(null), v4(deV4(null)), v2, "AAAA", "no es base64", "", null, undefined, 7, {}]) expect(retornoDeLaMeta(meta), String(meta)).toBeNull();
    // Con más bytes detrás, la meta no se lee: nunca se toma a medias.
    expect(retornoDeLaMeta(Buffer.concat([Buffer.from(v4(deV4(cinco)), "base64"), Buffer.from([0, 0, 0, 0])]).toString("base64"))).toBeNull();
  });

  it("la consulta lo trae como retorno solo de un SUCCESS: un FAILED no tiene número", async () => {
    const rpc = (status: string) => async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { status, ledger: 9, resultMetaXdr: v4(deV4(cinco)) } }), { status: 200 });
    expect(await new RpcRedLlave(["https://a"], rpc("SUCCESS") as never).consultar("ab".repeat(32))).toEqual({ status: "SUCCESS", ledger: 9, retorno: cinco.toXdr("base64") });
    expect(await new RpcRedLlave(["https://a"], rpc("FAILED") as never).consultar("ab".repeat(32))).toEqual({ status: "FAILED", ledger: 9 });
  });
});
