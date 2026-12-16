/**
 * El sello con la llave por el Worker y el objeto enteros, sin Cloudflare y sin red: el RPC es un `fetch` de mentira que contesta
 * en JSON-RPC lo que contesta uno de verdad (el último ledger con su hora, la instancia de la cuenta, las lecturas simuladas del
 * control, la simulación del sello exigiendo la firma, la secuencia de la selladora, el envío y la consulta con la meta que trae
 * el número del sorteo). Mira el enganche de verdad: la red de la llave por JSON-RPC, las selladoras con `CLAVE_SELLADORAS`, el
 * sobre de la patrocinadora con la llave del Worker, la alarma que termina los sellos, y que con la llave apagada nada de esto
 * corre.
 */
import { Address, FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64url, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { rondaDelSello } from "../../../../src/llave/entrada";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { FILA, SITIO, cuentaEnLaRed, huellaDeUnSello, passkeyDePrueba, pedidoDeSello } from "./sellar-prueba";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const { default: trabajador, Patrocinio } = await import("../index");

const SELLADORA = Keypair.random();
const LLAVE_SELLADORAS = Keypair.random();
const PATROCINADORA = Keypair.random();
const LLAVE_DEL_WORKER = Keypair.random();
const DESPLEGADOR = Keypair.random();
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: SELLADORA.publicKey(),
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CLAVE_SELLADORAS: LLAVE_SELLADORAS.secret(),
  CUENTA_PATROCINADORA: PATROCINADORA.publicKey(),
  CLAVE_PATROCINADOR: LLAVE_DEL_WORKER.secret(),
};
const T = Date.UTC(2026, 11, 9, 12, 0, 0);
const ANA = `v1:${"a".repeat(64)}`;
const ANA_PASSKEY = passkeyDePrueba("objeto-ana");
const { cuenta: CUENTA, red: EN_LA_RED } = cuentaEnLaRed(ANA_PASSKEY);
const LEDGER = 2_000_000;
const SORTEO = 4242n;

const metodos: string[] = [];
const enviados: string[] = [];
/** Las internas que la red de mentira ya tiene: entran bien con el número del sorteo. */
const entradas = new Set<string>();
const respuesta = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
const hexDe = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** La meta v4 de una invocación que devolvió `valor`: lo que trae `resultMetaXdr`. */
function metaConRetorno(valor: xdr.ScVal): string {
  return xdr.TransactionMeta.v4(
    new xdr.TransactionMetaV4({
      ext: xdr.ExtensionPoint.v0(),
      txChangesBefore: [],
      operations: [],
      txChangesAfter: [],
      sorobanMeta: new xdr.SorobanTransactionMetaV2({ ext: xdr.SorobanTransactionMetaExt.v0(), returnValue: valor }),
      events: [],
      diagnosticEvents: [],
    }),
  ).toXdr("base64");
}

vi.stubGlobal("fetch", async (_url: string | URL | Request, init?: RequestInit) => {
  const cuerpo = JSON.parse(String(init?.body ?? "{}")) as { method?: string; params?: Record<string, unknown> };
  metodos.push(String(cuerpo.method));
  switch (cuerpo.method) {
    case "getLatestLedger":
      return respuesta({ sequence: LEDGER, closeTime: String(Math.floor(T / 1000)), protocolVersion: 30 });
    case "getLedgerEntries": {
      const claves = cuerpo.params?.keys as string[];
      const resultado = claves.flatMap((k) => {
        const clave = xdr.LedgerKey.fromXdr(k, "base64");
        if (clave.type === "account") {
          const cuenta = xdr.LedgerEntryData.account(
            new xdr.AccountEntry({
              accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(SELLADORA.publicKey()) as never),
              balance: 10_000_000n,
              seqNum: 700n,
              numSubEntries: 1,
              inflationDest: null,
              flags: 0,
              homeDomain: "",
              thresholds: new Uint8Array([0, 1, 1, 2]) as never,
              signers: [],
              ext: xdr.AccountEntryExt.v0(),
            }),
          ).toXdr("base64");
          return [{ key: k, xdr: cuenta, lastModifiedLedgerSeq: 5 }];
        }
        if (clave.type === "contractData" && clave.contractData.key.type === "scvLedgerKeyContractInstance" && Address.fromScAddress(clave.contractData.contract).toString() === CUENTA) {
          return [{ key: k, xdr: EN_LA_RED.instancia, lastModifiedLedgerSeq: 5, liveUntilLedgerSeq: LEDGER + 100_000 }];
        }
        return [];
      });
      return respuesta({ entries: resultado, latestLedger: LEDGER });
    }
    case "simulateTransaction": {
      const tx = TransactionBuilder.fromXDR(String(cuerpo.params?.transaction), FILA.passphrase) as Transaction;
      const op = tx.operations[0];
      if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("simulacion-rara");
      const nombre = String(op.func.invokeContract.functionName);
      if (nombre === "get_context_rules_count" || nombre === "get_context_rule") {
        const datos = new xdr.SorobanTransactionData({
          ext: xdr.SorobanTransactionDataExt.v0(),
          resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: [], readWrite: [] }), instructions: 1, diskReadBytes: 0, writeBytes: 0 }),
          resourceFee: 0n,
        }).toXdr("base64");
        return respuesta({ transactionData: datos, minResourceFee: "0", results: [{ xdr: nombre === "get_context_rules_count" ? EN_LA_RED.cantidad : EN_LA_RED.regla, auth: [] }], latestLedger: LEDGER });
      }
      // El sello se simula exigiendo la firma.
      expect(cuerpo.params?.authMode).toBe("enforce");
      const h = huellaDeUnSello(CUENTA, "42");
      const datos = new xdr.SorobanTransactionData({
        ext: xdr.SorobanTransactionDataExt.v0(),
        resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: h.lectura, readWrite: h.escritura }), instructions: 3_000_000, diskReadBytes: 0, writeBytes: 900 }),
        resourceFee: 300_000n,
      }).toXdr("base64");
      return respuesta({ transactionData: datos, minResourceFee: "300000", results: [{ xdr: xdr.ScVal.scvU64(SORTEO).toXdr("base64"), auth: [] }], latestLedger: LEDGER });
    }
    case "sendTransaction": {
      const sobre = String(cuerpo.params?.transaction);
      enviados.push(sobre);
      const t = TransactionBuilder.fromXDR(sobre, FILA.passphrase) as FeeBumpTransaction;
      entradas.add(hexDe(t.innerTransaction.hash()));
      return respuesta({ status: "PENDING", hash: hexDe(t.hash()) });
    }
    case "getTransaction": {
      const h = String(cuerpo.params?.hash);
      if (!entradas.has(h)) return respuesta({ status: "NOT_FOUND", latestLedger: LEDGER, latestLedgerCloseTime: String(Math.floor(T / 1000)) });
      const resultado = new xdr.TransactionResult({ feeCharged: 321_000n, result: xdr.TransactionResultResult.txSuccess([]), ext: xdr.TransactionResultExt.v0() }).toXdr("base64");
      return respuesta({ status: "SUCCESS", ledger: LEDGER + 1, envelopeXdr: enviados[0], resultXdr: resultado, resultMetaXdr: metaConRetorno(xdr.ScVal.scvU64(SORTEO)) });
    }
    default:
      throw new Error("sin-red-en-la-prueba");
  }
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  metodos.length = 0;
  enviados.length = 0;
  entradas.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(env: Record<string, unknown> = ENV, sql = sqlDePrueba()) {
  const alarmas: number[] = [];
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async (cuando: number) => {
        alarmas.push(cuando);
      },
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const pedir = async (camino: string, metodo: "GET" | "POST", cuerpo?: unknown) => {
    const req = new Request(`http://127.0.0.1:8793${camino}`, { method: metodo, headers: { Origin: SITIO, "Content-Type": "application/json", "CF-Connecting-IP": "10.0.0.1" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
    const r = await trabajador.fetch(req, e as never);
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
  };
  return { sql, objeto, pedir, alarmas, env: e };
}

/** La cuenta de Ana con sus sorteos del portero, como la dejan la creación y el regalo. */
function cuentaDeAna(m: ReturnType<typeof montar>) {
  m.sql.exec(
    "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', 'activa', 1, ?, ?)",
    aBase64url(ANA_PASSKEY.credencial),
    CUENTA,
    ANA,
    aBase64url(ANA_PASSKEY.llave),
    T,
    T,
  );
  m.sql.exec(
    "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, NULL, 'gratis', ?, 3, 0, ?, ?, 'portero')",
    ANA,
    `llave-gratis:${ANA}`,
    T,
    T + 30 * 86_400_000,
  );
}

const pedidoDeAna = () => {
  const p = pedidoDeSello(ANA_PASSKEY, CUENTA, { huella: hash(new TextEncoder().encode("lista")), cantidad: 10, ganadores: 2, ronda: rondaDelSello(T, 90), meta: "Sorteo" }, 42n, LEDGER + 60);
  return { cuenta: p.cuenta, func: p.func, auth: p.auth };
};

describe("sellar por el Worker y el objeto", () => {
  it("sella desde la selladora con la llave de las selladoras, envuelto por la patrocinadora, y la alarma lo deja ok con el número de la meta", async () => {
    const m = montar();
    expect((await m.pedir(`/v1/llave/sello?cuenta=${CUENTA}&nonce=42`, "GET")).cuerpo).toEqual({ estado: "no-recibido" });
    cuentaDeAna(m);
    const r = await m.pedir("/v1/llave/sellar", "POST", pedidoDeAna());
    expect(problemaDeRespuesta("sellar", r.estado, r.cuerpo)).toBeNull();
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "enviado", nonce: "42" } });
    expect(metodos).toContain("getLatestLedger");
    expect(enviados).toHaveLength(1);
    const sobre = TransactionBuilder.fromXDR(enviados[0] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(sobre.feeSource).toBe(PATROCINADORA.publicKey());
    expect(LLAVE_DEL_WORKER.verify(Buffer.from(sobre.hash()), sobre.signatures[0]?.signature as never)).toBe(true);
    const interna = sobre.innerTransaction;
    expect(interna.source).toBe(SELLADORA.publicKey());
    expect(interna.sequence).toBe("701");
    expect(LLAVE_SELLADORAS.verify(Buffer.from(interna.hash()), interna.signatures[0]?.signature as never)).toBe(true);
    expect(m.alarmas.length).toBeGreaterThan(0);
    // La alarma lo termina con el número que trae la meta.
    await m.objeto.alarm();
    expect(m.sql.exec("SELECT estado, sorteo FROM sellos_llave").toArray()).toEqual([{ estado: "ok", sorteo: String(SORTEO) }]);
    const consulta = await m.pedir(`/v1/llave/sello?cuenta=${CUENTA}&nonce=42`, "GET");
    expect(problemaDeRespuesta("sello", consulta.estado, consulta.cuerpo)).toBeNull();
    expect(consulta.cuerpo).toMatchObject({ estado: "ok", sorteo: String(SORTEO) });
    // La espera de fondo del pedido (con su pausa de verdad, de dos segundos) también lo ve cerrado y termina: que termine acá,
    // mientras el RPC de mentira sigue puesto.
    await new Promise((r) => setTimeout(r, 2_500));
  });

  it("si la columna contrato no se puede sumar a una tabla de antes, las rutas de la llave contestan apagado pero la alarma cierra lo que ya estaba en el aire", async () => {
    const sql = sqlQueFallaEn(/ALTER TABLE sellos_llave ADD COLUMN contrato/);
    // La tabla de antes de `contrato`, con un sello que la red ya tiene y que la alarma todavía no cerró.
    sql.exec(
      [
        "CREATE TABLE sellos_llave (cuenta TEXT NOT NULL, nonce TEXT NOT NULL, persona TEXT NOT NULL, raiz TEXT NOT NULL, intencion TEXT NOT NULL,",
        "ronda INTEGER NOT NULL, huella_lista TEXT NOT NULL, vence_ledger INTEGER NOT NULL, max_time INTEGER, selladora TEXT, secuencia TEXT,",
        "hash_interno TEXT, hash_externo TEXT, xdr_bump TEXT, estado TEXT NOT NULL, sorteo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL,",
        "entro INTEGER NOT NULL DEFAULT 0, revisado INTEGER, visto INTEGER, PRIMARY KEY (cuenta, nonce))",
      ].join(" "),
    );
    const enLaRed = "ab".repeat(32);
    sql.exec(
      "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno, estado, creado, actualizado) VALUES (?, '42', ?, 'r', 'i', 1, 'h', ?, ?, ?, '701', ?, 'enviado', ?, ?)",
      CUENTA,
      ANA,
      LEDGER + 60,
      Math.floor(T / 1000) + 60,
      SELLADORA.publicKey(),
      enLaRed,
      T,
      T,
    );
    entradas.add(enLaRed);
    const m = montar(ENV, sql);
    cuentaDeAna(m);
    expect(await m.pedir("/v1/llave/sellar", "POST", pedidoDeAna())).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
    expect(enviados).toHaveLength(0);
    await m.objeto.alarm();
    expect(sql.exec("SELECT estado, sorteo FROM sellos_llave").toArray()).toEqual([{ estado: "ok", sorteo: String(SORTEO) }]);
  });

  it("con la llave de las selladoras mal escrita la llave no prende: sellar no existe, como hoy, y no se manda nada", async () => {
    const m = montar({ ...ENV, CLAVE_SELLADORAS: "no-es-una-semilla" });
    expect(await m.pedir("/v1/llave/sellar", "POST", pedidoDeAna())).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    expect(enviados).toHaveLength(0);
  });

  it("con la llave apagada, sellar y la consulta del sello no existen y la alarma no mira ningún sello", async () => {
    const m = montar({ RED: "testnet", CUENTA_PATROCINADORA: PATROCINADORA.publicKey(), CLAVE_PATROCINADOR: LLAVE_DEL_WORKER.secret() });
    expect(await m.pedir("/v1/llave/sellar", "POST", pedidoDeAna())).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    expect(await m.pedir(`/v1/llave/sello?cuenta=${CUENTA}&nonce=42`, "GET")).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    await m.objeto.alarm();
    expect(metodos).toEqual([]);
  });
});
