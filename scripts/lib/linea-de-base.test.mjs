import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Account, Address, Keypair, Operation, StrKey, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { argumentos } from "../metricas-cadena.mjs";
import { GENESIS_QUICKNET, PERIODO_QUICKNET, mediana } from "./costos-cadena.mjs";
import { CUENTAS_DE_LA_LINEA_DE_BASE, LO_FIJO_DE_LA_LINEA_DE_BASE, comprobarLineaDeBase, generarLineaDeBase } from "./linea-de-base.mjs";

const ARCHIVO = fileURLToPath(new URL("../../docs/metricas/linea-de-base-mainnet.json", import.meta.url));

/** La huella del contenido, sin los espacios ni los finales de línea: da igual en cualquier sistema. */
const huella = (texto) => createHash("sha256").update(JSON.stringify(JSON.parse(texto))).digest("hex");
const HUELLA_DE_LA_LINEA_DE_BASE = "819df36d9035559637a399bd54cbaa703333ffb9bcc8e8f4f32c2efbb91d7103";

describe("docs/metricas/linea-de-base-mainnet.json, la foto que no se toca", () => {
  const texto = readFileSync(ARCHIVO, "utf8");
  const foto = JSON.parse(texto);

  it("es la misma que se cortó el 22 de diciembre de 2026 a las 23:22 en Bolivia", () => {
    expect(
      huella(texto),
      "docs/metricas/linea-de-base-mainnet.json cambió y no se toca: es la foto de lo que costaba un sorteo antes del primer sello con la llave, y con otra cifra, otro hash u otro corte la comparación deja de valer. Se vuelve a como estaba en main. Para medir lo de hoy está docs/metricas/costos-mainnet.json. Para rehacer la foto desde la red: node scripts/metricas-cadena.mjs --comprobar-linea-de-base",
    ).toBe(HUELLA_DE_LA_LINEA_DE_BASE);
  });

  it("es anterior a todo sello con la llave, y sus medianas salen de su propia lista", () => {
    const entran = foto.sorteos.filter((s) => s.entraEnLasMedianas);
    expect(foto.sellosConLaLlave).toBe(0);
    expect(foto.medianas.sorteos).toBe(entran.length);
    expect(foto.medianas.comisionSelloStroops).toBe(mediana(entran.map((s) => s.comisionSelloStroops)));
    expect(foto.medianas.comisionSorteoStroops).toBe(mediana(entran.map((s) => s.comisionSorteoStroops)));
    expect(foto.medianas.comisionTotalStroops).toBe(mediana(entran.map((s) => s.comisionTotalStroops)));
    expect(foto.medianas.creditos).toBe(mediana(entran.map((s) => s.creditos.total)));
    for (const s of foto.sorteos) expect(s.entraEnLasMedianas, `el sorteo ${s.id}`).toBe(s.porQueNoEntra === null);
  });

  it("tiene el contrato, el corte, la cantidad de sellos y la regla que la comprobación lleva fijos", () => {
    expect(foto).toMatchObject(LO_FIJO_DE_LA_LINEA_DE_BASE);
  });

  it("no lleva ninguna cuenta", () => {
    expect(texto).not.toMatch(/\bG[A-Z2-7]{55}\b/);
    expect(new Set(texto.match(/\bC[A-Z2-7]{55}\b/g))).toEqual(new Set([foto.contrato]));
  });
});

/* ------------------------------------------------ una red de mentira, con sobres de verdad */

const RED = "Public Global Stellar Network ; September 2015";
const G = (n) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey();
const C = (n) => StrKey.encodeContract(Buffer.alloc(32, n));
const CONTRATO = C(1);
const ORG = G(20);
const { cuentaDeComisiones: COMISIONES, sorteadoras: [SORTEADORA], selladoras: [SELLADORA] } = CUENTAS_DE_LA_LINEA_DE_BASE;
const REGLA = { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 };
const RED_FALSA = { nombre: "mainnet", passphrase: RED, horizon: "https://h.test", rpc: "https://rpc.test" };
const seg = (iso) => Math.floor(Date.parse(iso) / 1000);
const respuesta = (cuerpo, estado = 200) => ({ ok: estado < 400, status: estado, headers: { get: () => null }, json: async () => cuerpo });

/** Una transacción como la da Horizon. El ledger sale de la hora: uno por segundo desde el 1 de noviembre. */
const ledgerDe = (iso) => seg(iso) - seg("2026-11-01T00:00:00Z");
function tx({ funcion, args, fuente, cuando, comision, exitosa = true }) {
  const interna = new TransactionBuilder(new Account(fuente, "1"), { fee: "100", networkPassphrase: RED })
    .addOperation(Operation.invokeContractFunction({ contract: CONTRATO, function: funcion, args }))
    .setTimeout(0)
    .build();
  const ledger = ledgerDe(cuando);
  return {
    hash: createHash("sha256").update(`${funcion} ${cuando} ${fuente}`).digest("hex"),
    paging_token: String(BigInt(ledger) << 32n),
    ledger,
    created_at: cuando,
    successful: exitosa,
    fee_charged: String(comision),
    source_account: fuente,
    fee_account: COMISIONES,
    envelope_xdr: TransactionBuilder.buildFeeBumpTransaction(COMISIONES, "100", interna, RED).toXDR(),
  };
}
const sello = (cuando, comision, { organizadora = ORG, fuente = organizadora, exitosa = true } = {}) =>
  tx({
    funcion: "seal",
    cuando,
    comision,
    fuente,
    exitosa,
    args: [
      new Address(organizadora).toScVal(),
      nativeToScVal(Buffer.alloc(32, 9), { type: "bytes" }),
      nativeToScVal(10, { type: "u32" }),
      nativeToScVal(1, { type: "u32" }),
      nativeToScVal(BigInt(Math.floor((seg(cuando) - GENESIS_QUICKNET) / PERIODO_QUICKNET) + 1), { type: "u64" }),
      nativeToScVal("", { type: "string" }),
    ],
  });
const sorteo = (id, cuando, comision, { fuente = SORTEADORA, exitosa = true } = {}) =>
  tx({ funcion: "draw", cuando, comision, fuente, exitosa, args: [nativeToScVal(BigInt(id), { type: "u64" }), nativeToScVal(Buffer.alloc(96, 1), { type: "bytes" })] });

const CORTE = "2026-12-10T00:00:00Z";
/** Uno antes de la ventana (mandado por quien organiza), tres sorteados por el servicio, uno sin sortear y un sello que falló. */
const historia = () => [
  sello("2026-11-14T10:00:00Z", 5_000, { exitosa: false }),
  sello("2026-11-20T10:00:00Z", 900_000),
  sorteo(1, "2026-11-20T10:05:00Z", 700_000, { fuente: ORG }),
  sello("2026-12-01T10:00:00Z", 800_000),
  sorteo(2, "2026-12-01T10:05:00Z", 650_000),
  sello("2026-12-02T10:00:00Z", 820_000),
  sorteo(3, "2026-12-02T10:05:00Z", 660_000),
  sello("2026-12-03T10:00:00Z", 999_999),
  sello("2026-12-04T10:00:00Z", 5_478, { exitosa: false }),
  sello("2026-12-05T10:00:00Z", 830_000),
  sorteo(5, "2026-12-05T10:05:00Z", 670_000),
];

/** Horizon y el RPC sobre una lista de transacciones. Las fallidas salen solo si se piden, como en la red de verdad. */
function redFalsa(txs, { primerLedgerGuardado = 1, corte = CORTE } = {}) {
  const pedidos = [];
  const entrada = (clave, valor) => {
    const base = { contract: new Address(CONTRATO).toScAddress(), key: clave, durability: xdr.ContractDataDurability.persistent };
    return {
      key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData(base)).toXDR("base64"),
      xdr: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), ...base, val: valor })).toXDR("base64"),
    };
  };
  const sellados = txs.filter((t) => t.successful && t.source_account !== SORTEADORA && !t.esSorteo).length;
  const f = async (url, init) => {
    const u = String(url);
    pedidos.push(u);
    if (u === RED_FALSA.horizon) return respuesta({ history_latest_ledger: ledgerDe(corte), history_elder_ledger: primerLedgerGuardado });
    const ledger = /\/ledgers\/(\d+)$/.exec(u)?.[1];
    if (ledger) return Number(ledger) < primerLedgerGuardado ? respuesta({}, 404) : respuesta({ closed_at: new Date((Number(ledger) + seg("2026-11-01T00:00:00Z")) * 1000).toISOString() });
    const cuenta = /\/accounts\/(G[A-Z2-7]+)\/transactions/.exec(u)?.[1];
    if (cuenta) {
      const conFallidas = new URL(u).searchParams.get("include_failed") === "true";
      const suyas = txs.filter((t) => (t.source_account === cuenta || t.fee_account === cuenta) && (t.successful || conFallidas) && t.ledger >= primerLedgerGuardado);
      return respuesta({ _embedded: { records: suyas } });
    }
    if (u === RED_FALSA.rpc) {
      const entradas = JSON.parse(init.body).params.keys.map((k) => {
        const { key: clave } = xdr.LedgerKey.fromXDR(k, "base64").contractData;
        if (clave.type === "scvLedgerKeyContractInstance") {
          const storage = [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: nativeToScVal(BigInt(sellados + 1), { type: "u64" }) })];
          return entrada(clave, xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.alloc(32, 7)), storage })));
        }
        return entrada(clave, xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("status"), val: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Sealed")]) })]));
      });
      return respuesta({ result: { entries: entradas } });
    }
    throw new Error(`pedido inesperado: ${u}`);
  };
  return { f, pedidos };
}
// El sorteo que mandó quien organizaba no se cuenta como sello en el next_id de mentira.
const conMarcas = (txs) => txs.map((t) => ({ ...t, esSorteo: t.hash === sorteo(1, "2026-11-20T10:05:00Z", 700_000, { fuente: ORG }).hash }));

let carpeta;
let ruta;
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "linea-de-base-"));
  ruta = join(carpeta, "linea-de-base.json");
});
afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

const generar = (txs = historia(), opciones) => generarLineaDeBase({ ruta, contrato: CONTRATO, regla: REGLA, red: RED_FALSA, fetch: redFalsa(conMarcas(txs), opciones).f });
/** Lo que la comprobación lleva fijo, para la historia de mentira. */
const FIJO = {
  contrato: CONTRATO,
  ventana: { desde: "2026-11-30T00:00:00Z", hastaLedger: ledgerDe(CORTE) },
  regla: REGLA,
  numeracion: { sellosHastaElCorte: 5, ledgerDelPrimerSello: ledgerDe("2026-11-20T10:00:00Z") },
  sellosConLaLlave: 0,
};
const comprobar = (archivo, txs, opciones) => {
  const red = redFalsa(conMarcas(txs), opciones);
  return comprobarLineaDeBase({ archivo, red: RED_FALSA, fijo: FIJO, fetch: red.f }).then((r) => ({ ...r, pedidos: red.pedidos }));
};

describe("--linea-de-base", () => {
  it("guarda los sorteos de la ventana, deja afuera de las medianas el que no se sorteó y cuenta aparte el sello que falló", async () => {
    const foto = await generar();
    expect(JSON.parse(readFileSync(ruta, "utf8"))).toEqual(foto);
    expect(foto).toMatchObject({
      red: "mainnet",
      contrato: CONTRATO,
      ventana: { desde: "2026-11-30T00:00:00Z", hastaLedger: ledgerDe(CORTE), hasta: CORTE },
      numeracion: { sellosHastaElCorte: 5, ledgerDelPrimerSello: ledgerDe("2026-11-20T10:00:00Z") },
      sellosConLaLlave: 0,
      sellosPorOtroCamino: 0,
      medianas: { sorteos: 3, comisionSelloStroops: 820_000, comisionSorteoStroops: 660_000, comisionTotalStroops: 1_480_000, creditos: 20 },
    });
    expect(foto.sorteos.map((s) => [s.id, s.entraEnLasMedianas])).toEqual([[2, true], [3, true], [4, false], [5, true]]);
    expect(foto.sorteos[2]).toMatchObject({ sorteoTx: null, comisionTotalStroops: null, porQueNoEntra: expect.stringMatching(/sin sortear/) });
    expect(foto.intentosFallidos).toMatchObject({ cuantos: 1, comisionStroops: 5_478, lista: [{ funcion: "seal", comisionStroops: 5_478, tx: expect.stringMatching(/^[0-9a-f]{64}$/) }] });
  });

  it("si el archivo ya existe sale con error, no lo toca y ni siquiera lee la red", async () => {
    writeFileSync(ruta, "lo que ya estaba");
    const { f, pedidos } = redFalsa([]);
    await expect(generarLineaDeBase({ ruta, contrato: CONTRATO, regla: REGLA, red: RED_FALSA, fetch: f })).rejects.toThrow(/la línea de base no se cambia/);
    expect(readFileSync(ruta, "utf8")).toBe("lo que ya estaba");
    expect(pedidos).toEqual([]);
  });

  it.each([
    ["que salió bien", true],
    ["que falló", false],
  ])("con un sello con la llave %s antes del corte no guarda nada y lo dice", async (_como, exitosa) => {
    const conLlave = sello("2026-12-09T10:00:00Z", 820_000, { organizadora: C(30), fuente: SELLADORA, exitosa });
    await expect(generar([...historia(), conLlave])).rejects.toThrow(new RegExp(`con la llave.*${conLlave.hash}`));
    expect(existsSync(ruta)).toBe(false);
  });

  it("si faltan sellos para llegar a los que tiene el contrato, no guarda nada", async () => {
    const { f } = redFalsa(conMarcas(historia()));
    // Horizon pierde el primer sello, pero el contrato lo sigue contando.
    const incompleta = async (url, init) => {
      const r = await f(url, init);
      const cuerpo = await r.json();
      const regs = cuerpo?._embedded?.records;
      return respuesta(regs ? { _embedded: { records: regs.filter((t) => t.created_at !== "2026-11-20T10:00:00Z") } } : cuerpo);
    };
    await expect(generarLineaDeBase({ ruta, contrato: CONTRATO, regla: REGLA, red: RED_FALSA, fetch: incompleta })).rejects.toThrow(/4 sellos leídos contra 5/);
    expect(existsSync(ruta)).toBe(false);
  });
});

describe("--comprobar-linea-de-base", () => {
  it("con la misma historia da bien, sorteo por sorteo, y solo lee Horizon", async () => {
    const r = await comprobar(await generar(), historia());
    expect(r.ok).toBe(true);
    for (const id of [2, 3, 4, 5]) expect(r.lineas.some((l) => l.startsWith(`ok sorteo ${id}:`))).toBe(true);
    expect(r.pedidos.every((p) => new URL(p).origin === RED_FALSA.horizon)).toBe(true);
  });

  it("sigue dando bien con sellos nuevos después del corte, también con la llave, y aunque se sortee después el que faltaba", async () => {
    const foto = await generar();
    const despues = [
      sorteo(4, "2026-12-11T09:00:00Z", 640_000),
      sello("2026-12-11T10:00:00Z", 1_000),
      sorteo(6, "2026-12-11T10:05:00Z", 2_000),
      sello("2026-12-12T10:00:00Z", 3_000, { organizadora: C(30), fuente: SELLADORA }),
      sello("2026-12-13T10:00:00Z", 4_000, { exitosa: false }),
    ];
    const r = await comprobar(foto, [...historia(), ...despues], { corte: "2026-12-20T00:00:00Z" });
    expect(r.lineas.filter((l) => l.startsWith("MAL"))).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it.each([
    ["una comisión", (f) => (f.sorteos[0].comisionSelloStroops += 1), /^MAL sorteo 2: comisionSelloStroops: el archivo dice 800001 y la red dice 800000/],
    ["un hash", (f) => (f.sorteos[1].sorteoTx = "0".repeat(64)), /^MAL sorteo 3: sorteoTx/],
    ["una mediana", (f) => (f.medianas.comisionTotalStroops = 1), /^MAL medianas: comisionTotalStroops/],
    ["un sorteo de menos", (f) => f.sorteos.pop(), /^MAL sorteo 5: está en la red y no en el archivo/],
    ["un sorteo de más", (f) => f.sorteos.push({ ...f.sorteos[0], id: 77 }), /^MAL sorteo 77: está en el archivo y no en la red/],
    ["una fila repetida con otra comisión", (f) => f.sorteos.push({ ...f.sorteos[0], comisionSelloStroops: 1 }), /^MAL sorteos: el archivo tiene los números 2, 3, 4, 5, 2 y la red 2, 3, 4, 5$/],
    ["el orden de la lista", (f) => f.sorteos.reverse(), /^MAL sorteos: el archivo tiene los números 5, 4, 3, 2 y la red 2, 3, 4, 5$/],
    ["un crédito", (f) => (f.sorteos[0].creditos.total = 1), /^MAL sorteo 2: creditos.total/],
    ["un intento fallido escondido", (f) => (f.intentosFallidos = { ...f.intentosFallidos, cuantos: 0, comisionStroops: 0, lista: [] }), /^MAL intentosFallidos: cuantos/],
    ["la hora del corte", (f) => (f.ventana.hasta = "2026-12-10T00:00:01Z"), /^MAL ventana: hasta/],
  ])("si en el archivo se cambió %s, dice dónde", async (_que, cambiar, esperado) => {
    const foto = structuredClone(await generar());
    cambiar(foto);
    const r = await comprobar(foto, historia());
    expect(r.ok).toBe(false);
    expect(r.lineas.filter((l) => l.startsWith("MAL")).some((l) => esperado.test(l)), r.lineas.join("\n")).toBe(true);
  });

  it.each([
    ["la regla y todos sus créditos", (f) => {
      f.regla.creditosPorConfirmacionConCofirma = 40;
      for (const s of f.sorteos) s.creditos = { sello: 40, sorteo: s.creditos.sorteo, total: s.creditos.total && 40 };
      f.medianas.creditos = 40;
      f.medianas.dolaresDeCreditos = 0.4;
    }, "MAL regla.creditosPorConfirmacionConCofirma: el archivo dice 40 y la foto es con 20"],
    ["el corte", (f) => (f.ventana.hastaLedger -= 1), `MAL ventana.hastaLedger: el archivo dice ${ledgerDe(CORTE) - 1} y la foto es con ${ledgerDe(CORTE)}`],
    ["la cantidad de sellos", (f) => (f.numeracion.sellosHastaElCorte = 4), "MAL numeracion.sellosHastaElCorte: el archivo dice 4 y la foto es con 5"],
    ["el ledger del primer sello", (f) => (f.numeracion.ledgerDelPrimerSello = 0), `MAL numeracion.ledgerDelPrimerSello: el archivo dice 0 y la foto es con ${ledgerDe("2026-11-20T10:00:00Z")}`],
    ["los sellos con la llave", (f) => (f.sellosConLaLlave = 1), "MAL sellosConLaLlave: el archivo dice 1 y la foto es con 0"],
    ["el contrato, que se borró", (f) => delete f.contrato, `MAL contrato: el archivo dice undefined y la foto es con "${CONTRATO}"`],
    ["la numeración, que se borró", (f) => delete f.numeracion, "MAL numeracion.sellosHastaElCorte: el archivo dice undefined y la foto es con 5"],
    ["la lista, que se borró", (f) => delete f.sorteos, "MAL sorteos: no es una lista de sorteos con su número"],
    ["una fila, que quedó vacía", (f) => (f.sorteos[1] = null), "MAL sorteos: no es una lista de sorteos con su número"],
  ])("si se cambió %s, lo dice sin preguntarle nada a la red", async (_que, cambiar, esperado) => {
    const foto = structuredClone(await generar());
    cambiar(foto);
    const r = await comprobar(foto, historia(), { primerLedgerGuardado: 10 });
    expect(r.ok).toBe(false);
    expect(r.lineas).toContain(esperado);
    expect(r.pedidos).toEqual([]);
  });

  it("una foto recortada que cierra por dentro tampoco pasa: el corte es el que se publicó", async () => {
    const corte = "2026-12-02T12:00:00Z";
    const recortada = await generar(historia().filter((t) => t.created_at < corte), { corte });
    const r = await comprobar(recortada, historia());
    expect(r.ok).toBe(false);
    expect(r.lineas.some((l) => l.startsWith("MAL ventana.hastaLedger"))).toBe(true);
  });

  it("si a la red le faltan sellos, dice cuántos leyó y no compara uno por uno", async () => {
    const r = await comprobar(await generar(), historia().filter((t) => t.created_at !== "2026-12-03T10:00:00Z"));
    expect(r.ok).toBe(false);
    expect(r.lineas.join("\n")).toMatch(/^MAL .*4 sellos leídos contra 5/);
  });

  it("si Horizon ya no guarda esos días, dice que no se pudo comprobar y no que la foto cambió", async () => {
    await expect(comprobar(await generar(), historia(), { primerLedgerGuardado: ledgerDe("2026-11-25T00:00:00Z") })).rejects.toThrow(/ya no guarda/);
  });
});

describe("los argumentos de la línea de base", () => {
  it("cada opción va sola: la red es siempre la principal y no hay forma de forzarla", () => {
    expect(argumentos(["--linea-de-base"])).toMatchObject({ red: "mainnet", lineaDeBase: true });
    expect(argumentos(["--comprobar-linea-de-base"])).toMatchObject({ red: "mainnet", comprobarLineaDeBase: true });
    for (const sobra of [["--red", "testnet"], ["--hasta-ledger", "5"], ["--costos"], ["--comprobar-linea-de-base"]]) {
      expect(() => argumentos(["--linea-de-base", ...sobra])).toThrow(/va sola/);
    }
    expect(() => argumentos(["--linea-de-base", "--forzar"])).toThrow();
  });
});
