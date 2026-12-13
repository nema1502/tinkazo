import { Account, Address, Operation, TransactionBuilder, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { roundTime } from "../../src/protocol/quicknet-hora.ts";
import {
  MINIMO_DEL_CONTRATO,
  acortar,
  caminoDe,
  claveDelSorteo,
  conSuTransaccion,
  esElSello,
  leerSorteos,
  margenDe,
  margenesPorCamino,
  resumir,
  sorteoDeLaEntrada,
  tablaMarkdown,
  transaccionDelSello,
} from "./margen-sellos.mjs";

/** Cuentas y contratos de mentira: ninguna prueba toca la red. */
const RED = "Test SDF Network ; September 2015";
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const PREMIOS = "CD5UZXNVKZILVXEF2AGZSJUUVUN74AACXZPAZFY7HOPKOHFK6F6Y3PPE";
const ORGANIZA = "GBVGOF7TTAYFZQ4576VVA6EZADYEN7IHRDHPJD3CBRXRLTPQNXDSF254";
const PORTERO = "GAB2C66DMMHZBOGXMMX5N3I4KP6JLNMHGZMBMDP3YX4JQZQJYYFP7VQF";
const INTERNA = "GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU";
const LISTA = "ab".repeat(32);
const EJEMPLO = "e".repeat(64);
const RONDA = 33_872_082;

/** Un sello que entró con `margen` segundos: la hora del ledger es el nacimiento de la ronda menos el margen. */
const sello = (margen, cambios = {}) => ({
  contrato: CONTRATO,
  id: 1,
  organizador: ORGANIZA,
  listHash: LISTA,
  count: 5,
  round: RONDA,
  selladoEn: roundTime(RONDA) - margen,
  selladoEnLedger: 65_426_702,
  selloViaContrato: null,
  selloPatrocinado: false,
  selloPagadoPor: ORGANIZA,
  ...cambios,
});

describe("el margen de un sello", () => {
  it("es el nacimiento de la ronda menos la hora del ledger del sello", () => {
    // El primer sello de la red principal: ronda 33872082 y ledger de las 1794419552.
    expect(margenDe({ round: 33_872_082, selladoEn: 1_794_419_552 })).toBe(58);
    expect(margenDe(sello(65))).toBe(65);
  });

  it("sin la ronda o sin la hora no se inventa", () => {
    expect(margenDe({ round: Number.NaN, selladoEn: 1 })).toBeNull();
    expect(margenDe({ round: 0, selladoEn: 1 })).toBeNull();
    expect(margenDe({ round: RONDA })).toBeNull();
  });
});

describe("el camino de un sello", () => {
  it("desde otro contrato, pagado por otra cuenta o por quien firma", () => {
    expect(caminoDe(sello(60, { selloViaContrato: PREMIOS, selloPatrocinado: true }))).toBe("contrato");
    expect(caminoDe(sello(60, { selloPatrocinado: true }))).toBe("otra");
    expect(caminoDe(sello(60))).toBe("propia");
  });

  it("la comisión la pagó otra cuenta cuando quien pagó no es quien organiza", () => {
    expect(conSuTransaccion(sello(60), { cuentaQuePaga: PORTERO })).toMatchObject({ selloPatrocinado: true, selloPagadoPor: PORTERO, sinTransaccion: false });
    expect(conSuTransaccion(sello(60), { cuentaQuePaga: ORGANIZA })).toMatchObject({ selloPatrocinado: false, sinTransaccion: false });
  });

  it("un organizador que es un contrato es un sello desde otro contrato, sin buscar su transacción", () => {
    expect(conSuTransaccion(sello(60, { organizador: PREMIOS }), null)).toMatchObject({ selloViaContrato: PREMIOS, sinTransaccion: false });
  });

  it("sin transacción se cuenta como pagado por quien firma, y queda anotado", () => {
    expect(conSuTransaccion(sello(60), null)).toMatchObject({ selloPatrocinado: false, selloPagadoPor: null, sinTransaccion: true });
  });
});

describe("el resumen de los márgenes", () => {
  it("cuenta el menor, el 10 % más justo, la mediana, el mayor y los justos, con valores que ocurrieron", () => {
    expect(resumir([59, 41, 30, 63, 55, 39, 58, 60, 62, 61, 57])).toEqual({ sellos: 11, minimo: 30, p10: 39, mediana: 58, maximo: 63, bajoElMinimo: 0, justos: 2 });
  });

  it("un margen bajo el mínimo del contrato se cuenta aparte", () => {
    expect(resumir([MINIMO_DEL_CONTRATO - 1, 50]).bajoElMinimo).toBe(1);
  });

  it("sin márgenes dice cero y nada más", () => {
    expect(resumir([])).toEqual({ sellos: 0 });
  });
});

describe("los márgenes por camino", () => {
  const sorteos = [
    sello(58, { id: 1, selloPatrocinado: true, selloPagadoPor: PORTERO }),
    sello(62, { id: 2, selloPatrocinado: true, selloPagadoPor: PORTERO }),
    sello(294, { id: 3, selloPatrocinado: true, selloPagadoPor: "GDQVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALEBW" }),
    sello(41, { id: 4 }),
    sello(44, { id: 5, listHash: EJEMPLO }),
    sello(55, { id: 6, organizador: INTERNA, selloPatrocinado: true, selloPagadoPor: PORTERO }),
    sello(118, { id: 7, organizador: PREMIOS, selloViaContrato: PREMIOS }),
    sello(50, { id: 8, round: Number.NaN }),
  ];
  const opciones = { ejemplos: new Set([EJEMPLO]), internas: new Set([INTERNA]), nombres: new Map([[PORTERO, "portero"]]) };

  it("separa el uso real de las cuentas internas y de la lista de ejemplo, y nombra al portero", () => {
    const { filas, sinDatos } = margenesPorCamino(sorteos, opciones);
    expect(sinDatos).toBe(1);
    expect(filas.map((f) => [f.uso, f.camino, f.pagador, f.sellos, f.minimo, f.maximo])).toEqual([
      ["uso", "contrato", null, 1, 118, 118],
      ["uso", "otra", "portero", 2, 58, 62],
      ["uso", "otra", "GDQV…LEBW", 1, 294, 294],
      ["uso", "propia", null, 1, 41, 41],
      ["interna", "otra", "portero", 1, 55, 55],
      ["ejemplo", "propia", null, 1, 44, 44],
    ]);
  });

  it("recorta por la hora del sello", () => {
    const desde = roundTime(RONDA) - 60;
    const { filas } = margenesPorCamino(sorteos, { ...opciones, desde });
    expect(filas.reduce((n, f) => n + f.sellos, 0)).toBe(4);
  });

  it("la tabla lleva una fila por grupo, sin cuentas de quien organiza, y avisa lo que no cuadra", () => {
    const tabla = tablaMarkdown(margenesPorCamino([...sorteos, sello(20, { id: 9 })], opciones));
    expect(tabla).toContain("| uso real | la paga otra cuenta (portero) | 2 | 58 s | 58 s | 58 s | 62 s | 0 |");
    expect(tabla).toContain("1 sellos sin la ronda o la hora");
    expect(tabla).toContain("MAL 1 sellos figuran con menos de 30 s");
    expect(tabla).not.toContain(ORGANIZA);
    expect(tabla).not.toContain(INTERNA);
  });

  it("una cuenta que no se conoce sale acortada", () => {
    expect(acortar(PORTERO)).toBe("GAB2…7VQF");
    expect(acortar(null)).toBe("?");
  });
});

/* ------------------------------------------------------------- de la cadena */

/** La entrada de un `Raffle` como la guarda el contrato: un mapa con las claves ordenadas. */
function entradaDelSorteo({ id, organizador = ORGANIZA, round = RONDA, selladoEn = 1_794_419_552, ledger = 65_426_702 }) {
  const campo = (nombre, val) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(nombre), val });
  const val = xdr.ScVal.scvMap([
    campo("count", nativeToScVal(5, { type: "u32" })),
    campo("id", nativeToScVal(BigInt(id), { type: "u64" })),
    campo("list_hash", nativeToScVal(Buffer.from(LISTA, "hex"), { type: "bytes" })),
    campo("meta", nativeToScVal("Termo", { type: "string" })),
    campo("num_winners", nativeToScVal(1, { type: "u32" })),
    campo("organizer", new Address(organizador).toScVal()),
    campo("round", nativeToScVal(BigInt(round), { type: "u64" })),
    campo("sealed_at", nativeToScVal(BigInt(selladoEn), { type: "u64" })),
    campo("sealed_ledger", nativeToScVal(ledger, { type: "u32" })),
    campo("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Drawn")])),
  ]);
  const clave = xdr.LedgerKey.fromXdr(claveDelSorteo(CONTRATO, id), "base64").contractData;
  return xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: clave.contract, key: clave.key, durability: clave.durability, val }),
  ).toXdr("base64");
}

describe("los sorteos, del almacenamiento del contrato", () => {
  it("la clave es DataKey::Raffle(id), persistente", () => {
    const clave = xdr.LedgerKey.fromXdr(claveDelSorteo(CONTRATO, 7), "base64").contractData;
    expect(scValToNative(clave.key)).toEqual(["Raffle", 7n]);
    expect(clave.durability).toEqual(xdr.ContractDataDurability.persistent);
  });

  it("lee el sorteo con su ronda, su hora y su ledger", () => {
    expect(sorteoDeLaEntrada(entradaDelSorteo({ id: 1 }), CONTRATO)).toEqual({
      contrato: CONTRATO,
      id: 1,
      organizador: ORGANIZA,
      listHash: LISTA,
      count: 5,
      round: RONDA,
      selladoEn: 1_794_419_552,
      selladoEnLedger: 65_426_702,
    });
  });

  it("pide de a lotes y cuenta los que ya vencieron", async () => {
    const pedidos = [];
    const rpcFalso = async (_url, init) => {
      const { params } = JSON.parse(init.body);
      pedidos.push(params.keys.length);
      // El sorteo 3 venció: el RPC no lo devuelve.
      const entries = params.keys
        .map((k) => Number(scValToNative(xdr.LedgerKey.fromXdr(k, "base64").contractData.key)[1]))
        .filter((id) => id !== 3)
        .map((id) => ({ xdr: entradaDelSorteo({ id }) }));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { entries, latestLedger: 65_982_512 } }));
    };
    const ids = Array.from({ length: 150 }, (_, i) => i + 1);
    const r = await leerSorteos("https://rpc.falso", CONTRATO, ids, { fetch: rpcFalso });
    expect(pedidos).toEqual([100, 50]);
    expect(r.vencidos).toBe(1);
    expect(r.latestLedger).toBe(65_982_512);
    expect(r.sorteos.map((s) => s.id)).toEqual(ids.filter((id) => id !== 3));
  });

  it("un error del RPC no se toma como que no hay sorteos", async () => {
    const rpcFalso = async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32600, message: "malo" } }));
    await expect(leerSorteos("https://rpc.falso", CONTRATO, [1], { fetch: rpcFalso })).rejects.toThrow("malo");
  });
});

describe("la transacción del sello, en Horizon", () => {
  /** El sobre de verdad de un `seal`, como lo baja Horizon. */
  const sobreDelSeal = (listHash = LISTA, count = 5, contrato = CONTRATO) =>
    new TransactionBuilder(new Account(PORTERO, "1"), { fee: "100", networkPassphrase: RED })
      .addOperation(
        Operation.invokeContractFunction({
          contract: contrato,
          function: "seal",
          args: [
            new Address(ORGANIZA).toScVal(),
            nativeToScVal(Buffer.from(listHash, "hex"), { type: "bytes" }),
            nativeToScVal(count, { type: "u32" }),
            nativeToScVal(1, { type: "u32" }),
            nativeToScVal(BigInt(RONDA), { type: "u64" }),
            nativeToScVal("Termo", { type: "string" }),
          ],
        }),
      )
      .setTimeout(0)
      .build()
      .toXDR();
  const registro = (envelope, extra = {}) => ({ hash: "h", successful: true, source_account: PORTERO, fee_account: PORTERO, envelope_xdr: envelope, ...extra });

  it("reconoce el seal de este sorteo por contrato, lista y cantidad, no por quien lo manda", () => {
    const s = sello(60);
    expect(esElSello(registro(sobreDelSeal()), s, RED)).toBe(true);
    expect(esElSello(registro(sobreDelSeal("cd".repeat(32))), s, RED)).toBe(false);
    expect(esElSello(registro(sobreDelSeal(LISTA, 6)), s, RED)).toBe(false);
    expect(esElSello(registro(sobreDelSeal(LISTA, 5, PREMIOS)), s, RED)).toBe(false);
    expect(esElSello(registro(sobreDelSeal(), { successful: false }), s, RED)).toBe(false);
  });

  it("busca entre las transacciones del ledger, página por página, y dice quién pagó", async () => {
    const pagina1 = Array.from({ length: 200 }, () => registro(sobreDelSeal("cd".repeat(32))));
    const pagina2 = [registro(sobreDelSeal(), { hash: "el-sello", fee_account: PORTERO })];
    const urls = [];
    const horizonFalso = async (url) => {
      urls.push(url);
      const segunda = url.includes("cursor=2");
      return new Response(JSON.stringify({ _embedded: { records: segunda ? pagina2 : pagina1 }, _links: { next: { href: "https://horizon.falso/ledgers/65426702/transactions?cursor=2" } } }));
    };
    const tx = await transaccionDelSello("https://horizon.falso", sello(60), RED, { fetch: horizonFalso });
    expect(tx).toEqual({ hash: "el-sello", cuentaQuePaga: PORTERO });
    expect(urls[0]).toBe("https://horizon.falso/ledgers/65426702/transactions?limit=200&include_failed=false");
    expect(urls).toHaveLength(2);
  });

  it("si no aparece devuelve null", async () => {
    const horizonFalso = async () => new Response(JSON.stringify({ _embedded: { records: [] } }));
    expect(await transaccionDelSello("https://horizon.falso", sello(60), RED, { fetch: horizonFalso })).toBeNull();
  });
});
