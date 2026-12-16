/**
 * La renta por el objeto entero, sin Cloudflare y sin red: el RPC es un `fetch` de mentira que contesta con la red de mentira de
 * `renta-prueba.ts`. Mira el enganche de verdad: que el objeto pida su alarma al arrancar con cuentas que mantener, que la alarma
 * corra la renta con su propia cuenta (nunca el desplegador) y el sobre de la patrocinadora, que una creación reciente la haga
 * esperar, que `/estado` traiga el bloque `passkey` con lo gastado y, si la renta no puede pagar, su motivo (sin la cuenta en la
 * red, sin las columnas de la llave, sin la llave del Worker), y que con la llave apagada nada de esto corra.
 */
import { FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64url } from "../../../../src/llave/contrato-portero";
import { cuentaNacida } from "../../../../src/llave/ayuda-de-pruebas";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { claveDeInstancia } from "./crear";
import { UMBRALES_DE_RENTA } from "./renta";
import { RedDeRentaFalsa, T, clavesDeDatos } from "./renta-prueba";
import { redDelPortero } from "./redes";
import { passkeyDePrueba } from "./sellar-prueba";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const { Patrocinio } = await import("../index");

const FILA = redDelPortero("testnet");
const DESPLEGADOR = Keypair.random();
/** La cuenta propia de la renta, con su semilla: nunca el desplegador. */
const RENTA = Keypair.random();
const PATROCINADORA = Keypair.random();
const LLAVE_DEL_WORKER = Keypair.random();
const SORTEADORA = Keypair.random();
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: "http://localhost:4173",
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CUENTA_RENTA: RENTA.publicKey(),
  CLAVE_RENTA: RENTA.secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
  CUENTA_PATROCINADORA: PATROCINADORA.publicKey(),
  CLAVE_PATROCINADOR: LLAVE_DEL_WORKER.secret(),
  ADMIN_TOKEN: "a".repeat(40),
};
const ANA = `v1:${"a".repeat(64)}`;

let red = new RedDeRentaFalsa(Math.floor(T / 1000));
const metodos: string[] = [];
/** Que la cuenta de la renta no esté en la red (bien configurada, pero sin crear): el RPC no la da. */
let rentaSinCrear = false;
const CLAVE_DE_LA_RENTA = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(RENTA.publicKey()) as never) })).toXdr("base64");
const respuesta = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
/** Lo que cobró la red, como lo lee el portero del resultado de la transacción. */
const resultado = (cobrado: number) => new xdr.TransactionResult({ feeCharged: BigInt(cobrado), result: xdr.TransactionResultResult.txSuccess([]), ext: xdr.TransactionResultExt.v0() }).toXdr("base64");

vi.stubGlobal("fetch", async (_url: string | URL | Request, init?: RequestInit) => {
  const cuerpo = JSON.parse(String(init?.body ?? "{}")) as { method?: string; params?: Record<string, unknown> };
  metodos.push(String(cuerpo.method));
  switch (cuerpo.method) {
    case "getLedgerEntries": {
      const claves = cuerpo.params?.keys as string[];
      const k = xdr.LedgerKey.fromXdr(claves[0] as string, "base64");
      if (k.type === "account") {
        if (rentaSinCrear && claves[0] === CLAVE_DE_LA_RENTA) return respuesta({ latestLedger: red.ledger, entries: [] });
        // Una cuenta G (el desplegador para su secuencia, la patrocinadora para el estado): con lo mínimo que lee el portero.
        const cuenta = xdr.LedgerEntryData.account(
          new xdr.AccountEntry({ accountId: k.account.accountId, balance: 50_000_000n, seqNum: 500n, numSubEntries: 1, inflationDest: null, flags: 0, homeDomain: "", thresholds: new Uint8Array([1, 1, 1, 2]) as never, signers: [], ext: xdr.AccountEntryExt.v0() }),
        ).toXdr("base64");
        return respuesta({ latestLedger: red.ledger, entries: [{ key: claves[0], xdr: cuenta, lastModifiedLedgerSeq: 5 }] });
      }
      const l = await red.leerEntradas(claves);
      return respuesta({ latestLedger: l.ledger, entries: [...l.entradas.values()].map((e) => ({ key: e.clave, xdr: e.datos, lastModifiedLedgerSeq: e.ultimaModificacion, liveUntilLedgerSeq: e.vivaHasta ?? 0 })) });
    }
    case "simulateTransaction": {
      const modo = (cuerpo.params?.authMode as "record" | "enforce" | undefined) ?? null;
      const s = await red.simular(String(cuerpo.params?.transaction), modo);
      if (!s.ok) return respuesta(s.motivo === "restaurar" ? { restorePreamble: { transactionData: "", minResourceFee: "1" }, transactionData: "", minResourceFee: "1", latestLedger: red.ledger } : { error: s.detalle, latestLedger: red.ledger });
      return respuesta({ transactionData: s.datos, minResourceFee: String(s.minResourceFee), ...(s.retorno ? { results: [{ auth: [], xdr: s.retorno }] } : {}), latestLedger: red.ledger });
    }
    case "sendTransaction": {
      const e = await red.enviar(String(cuerpo.params?.transaction));
      return respuesta({ status: e.status, hash: "00".repeat(32) });
    }
    case "getTransaction": {
      const q = await red.consultar(String(cuerpo.params?.hash));
      return respuesta(q.status === "NOT_FOUND" ? { status: "NOT_FOUND", latestLedger: red.ledger } : { status: q.status, ledger: q.ledger, envelopeXdr: q.sobre, resultXdr: resultado(q.feeCharged ?? 0) });
    }
    case "getLatestLedger":
      return respuesta({ sequence: red.ledger, closeTime: String(red.cierreS), protocolVersion: 30 });
    default:
      throw new Error(`sin-red-en-la-prueba: ${cuerpo.method}`);
  }
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  red = new RedDeRentaFalsa(Math.floor(T / 1000));
  metodos.length = 0;
  rentaSinCrear = false;
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(env: Record<string, unknown> = ENV, sql = sqlDePrueba()) {
  const alarmas: number[] = [];
  let alarma: number | null = null;
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (cuando: number) => {
        alarmas.push(cuando);
        alarma = cuando;
      },
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  /** Una cuenta de sellar de Ana, con su fila y sus cuatro claves en la red de mentira, viva hasta `hasta`. */
  const cuentaDe = (semilla: string, hasta: number, x: { estado?: string; creando?: boolean } = {}) => {
    const p = passkeyDePrueba(semilla);
    const n = cuentaNacida(FILA, p.llave, p.credencial);
    red.cuentas.set(n.cuenta, { instancia: n.instancia, cantidad: n.cantidad, regla: n.regla });
    const claves = [claveDeInstancia(n.cuenta), ...clavesDeDatos(n.cuenta)];
    for (const k of claves) red.vidas.set(k, hasta);
    sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", ANA, T - 86_400_000, T - 86_400_000);
    sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, claves, ultimo_sello, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, 1, ?, ?, ?, ?)",
      aBase64url(p.credencial),
      n.cuenta,
      ANA,
      aBase64url(p.llave),
      x.estado ?? "activa",
      JSON.stringify(claves),
      T - 3_600_000,
      T - 86_400_000,
      T - 86_400_000,
    );
    return { cuenta: n.cuenta, claves };
  };
  const estado = async () => (await objeto.administrar("estado")).cuerpo as Record<string, unknown>;
  /** La alarma que vence: como en Cloudflare, mientras corre ya no está pedida. */
  const disparar = async () => {
    alarma = null;
    await objeto.alarm();
  };
  return { sql, objeto, alarmas, cuentaDe, estado, disparar, env: e };
}

describe("la renta en la alarma del objeto", () => {
  it("al arrancar con una cuenta que mantener, el objeto pide su alarma; la alarma la extiende desde la cuenta de la renta y la patrocinadora paga", async () => {
    const m = montar();
    const a = m.cuentaDe("una", red.ledger + 2 * 17_280);
    const e = await m.estado();
    // El arranque pidió la alarma por la renta (a los 20 s).
    expect(m.alarmas).toContain(T + 20_000);
    expect(e.passkey).toMatchObject({ renta: { mantenidas: 1, gasto24h: 0, extendidas24h: 0 } });
    // Las dos selladoras de la configuración, libres, aunque todavía no hubo ningún sello que llenara su tabla.
    expect(e.passkey).toMatchObject({ selladoras: { libres: 2, tomadas: 0 }, bolsas: { renta: 20_000_000 }, gasto24h: { crear: 0, sello: 0, renta: 0 } });
    await m.disparar();
    expect(red.enviados).toHaveLength(1);
    const sobre = TransactionBuilder.fromXDR(red.enviados[0] as string, FILA.passphrase) as FeeBumpTransaction;
    expect(sobre.feeSource).toBe(PATROCINADORA.publicKey());
    expect(LLAVE_DEL_WORKER.verify(Buffer.from(sobre.hash()), sobre.signatures[0]?.signature as never)).toBe(true);
    expect(sobre.innerTransaction.source).toBe(RENTA.publicKey());
    expect(RENTA.verify(Buffer.from(sobre.innerTransaction.hash()), sobre.innerTransaction.signatures[0]?.signature as never)).toBe(true);
    expect(sobre.innerTransaction.operations[0]).toEqual({ type: "extendFootprintTtl", extendTo: UMBRALES_DE_RENTA.testnet.extenderA });
    for (const k of a.claves) expect(red.vidas.get(k)).toBe(red.ledger + 1 + UMBRALES_DE_RENTA.testnet.extenderA);
    // La simulación de la renta sale sin modo de autorización.
    expect(red.simulaciones.map((s) => s.modo)).toEqual([null]);
    // Y la alarma queda pedida para la mirada de mañana.
    expect(m.alarmas.at(-1)).toBe(T + 86_400_000);
    const despues = await m.estado();
    const gasto = (despues.passkey as { gasto24h: { renta: number } }).gasto24h.renta;
    expect(gasto).toBeGreaterThan(0);
    expect(despues.passkey).toMatchObject({ renta: { extendidas24h: 1, enElAire: 0, gasto24h: gasto }, alteradas: 0, archivado: { cuentas: 0 } });
    // Ni cuentas ni personas en el bloque.
    expect(JSON.stringify(despues.passkey)).not.toMatch(/[GC][A-Z2-7]{55}|v1:/);
  });

  it("una creación reciente es un evento: la renta no manda nada mientras alguien crea su cuenta", async () => {
    const m = montar();
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    // Una creación mandada que todavía puede entrar (su interna vence en un minuto).
    const otra = passkeyDePrueba("otra");
    const n = cuentaNacida(FILA, otra.llave, otra.credencial);
    m.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, hash_interno, sobre, creada, actualizada) VALUES ('cr', ?, ?, 'pb', 'localhost', 'creando', 0, ?, NULL, ?, ?)",
      n.cuenta,
      ANA,
      "cd".repeat(32),
      T,
      T,
    );
    await m.disparar();
    expect(red.enviados).toHaveLength(0);
    expect(metodos).not.toContain("simulateTransaction");
  });

  it("sin la cuenta de la renta, la renta no corre y el estado lo dice; la llave sigue prendida", async () => {
    const m = montar({ ...ENV, CUENTA_RENTA: undefined, CLAVE_RENTA: undefined });
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    const e = await m.estado();
    expect(e.passkey).toMatchObject({ renta: { apagada: "sin-cuenta", mantenidas: 1 } });
    await m.disparar();
    expect(red.enviados).toHaveLength(0);
    expect(metodos).not.toContain("simulateTransaction");
  });

  it("sin la cuenta de la renta en la red (bien configurada pero sin crear), la renta no lee ni paga y el estado dice apagada: cuenta-inexistente", async () => {
    const m = montar();
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    rentaSinCrear = true;
    await m.disparar();
    expect(red.enviados).toHaveLength(0);
    // Lo miró antes de leer las cuentas: ninguna lectura de sus claves.
    expect(red.lecturas).toHaveLength(0);
    const e = await m.estado();
    expect(e.passkey).toMatchObject({ renta: { apagada: "cuenta-inexistente", sinCuentaEnLaRed: 1, miradas24h: 0, mantenidas: 1 } });
    // Creada la cuenta, la vuelta de la hora siguiente paga y la renta ya no está apagada.
    rentaSinCrear = false;
    vi.setSystemTime(T + 3_600_000);
    await m.disparar();
    expect(red.enviados).toHaveLength(1);
    expect(((await m.estado()).passkey as { renta: Record<string, unknown> }).renta).not.toHaveProperty("apagada");
  });

  it("con la llave prendida pero sin las columnas de la llave, el bloque passkey sale igual y dice apagada: tablas (la renta no corre)", async () => {
    const m = montar(ENV, sqlQueFallaEn(/^ALTER TABLE uso ADD COLUMN titular/));
    const e = await m.estado();
    expect(e.passkey).toEqual({ renta: { apagada: "tablas" } });
    await m.disparar();
    expect(metodos).not.toContain("simulateTransaction");
  });

  it("sin la llave del Worker, la renta no puede mandar nada y el estado lo dice", async () => {
    const m = montar();
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    await m.estado();
    (m.objeto as unknown as { firmante: unknown }).firmante = null;
    expect(((await m.estado()).passkey as { renta: Record<string, unknown> }).renta).toMatchObject({ apagada: "sin-firmante" });
  });

  it("con la llave apagada no se pide la alarma por la renta, ni la alarma la corre, ni /estado trae el bloque", async () => {
    const m = montar({ ...ENV, LLAVE: "0" });
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    const e = await m.estado();
    expect(e).not.toHaveProperty("passkey");
    expect(m.alarmas).toEqual([]);
    await m.disparar();
    expect(metodos.filter((x) => x === "simulateTransaction" || x === "sendTransaction")).toEqual([]);
    expect(red.enviados).toHaveLength(0);
  });

  it("sacar la pausa en caliente vuelve a pedir la alarma de la renta", async () => {
    const m = montar();
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    await m.estado();
    expect((await m.objeto.administrar("ajustes", { clave: "llave_pausa", valor: 1 })).estado).toBe(200);
    await m.disparar();
    expect(red.enviados).toHaveLength(0);
    const antes = m.alarmas.length;
    expect((await m.objeto.administrar("ajustes", { clave: "llave_pausa", valor: 0 })).estado).toBe(200);
    expect(m.alarmas.length).toBeGreaterThan(antes);
    await m.disparar();
    expect(red.enviados).toHaveLength(1);
  });

  it("el evento manda: con un sello de hace minutos la alarma no corre la renta, y la corre pasado el evento", async () => {
    const m = montar();
    m.cuentaDe("una", red.ledger + 2 * 17_280);
    await m.estado();
    m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, 'seal', '2026-12', ?, 'ok', 1000, 900, 0)", "ab".repeat(32), Keypair.random().publicKey(), T - 5 * 60_000);
    await m.disparar();
    expect(metodos).not.toContain("simulateTransaction");
    expect(red.enviados).toHaveLength(0);
    // La renta pidió volver a probar en cinco minutos.
    expect(m.alarmas.at(-1)).toBe(T + 5 * 60_000);
    vi.setSystemTime(T + 15 * 60_000);
    await m.disparar();
    expect(red.enviados).toHaveLength(1);
  });

  it("con la llave apagada, lo que la renta dejó en el aire se mira a su ritmo: el arranque no pide la alarma a los 20 segundos", async () => {
    const m = montar({ ...ENV, LLAVE: "0" });
    const hash = "cd".repeat(32);
    // La parte de los sellos de siempre ya cerró la fila de `uso`; la renta todavía no puso al día su cuenta, y preguntó hace un minuto.
    m.sql.exec(
      "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence, titular) VALUES (?, ?, 'extender', '2026-12', ?, 'ok', 1000, 900, ?, NULL)",
      hash,
      RENTA.publicKey(),
      T - 20 * 60_000,
      Math.floor(T / 1000) - 20 * 60 + 60,
    );
    m.sql.exec("INSERT INTO renta_llave (cuenta, mirada, nota, hash, actualizada, consultada) VALUES (?, ?, 'extendiendo', ?, ?, ?)", "C".padEnd(56, "A"), T - 20 * 60_000, hash, T - 20 * 60_000, T - 60_000);
    await m.estado();
    expect(m.alarmas).toEqual([T + 4 * 60_000]);
    // La alarma la cierra con lo que ya está en `uso`.
    await m.disparar();
    expect(m.sql.exec("SELECT nota FROM renta_llave WHERE hash = ?", hash).toArray()).toEqual([{ nota: "extendida" }]);
  });

  it("una cuenta archivada con el contenido bien se restaura por la alarma y sigue activa", async () => {
    const m = montar();
    const a = m.cuentaDe("una", red.ledger + 30 * 17_280);
    red.vidas.set(a.claves[0] as string, 0);
    await m.disparar();
    expect(red.enviados).toHaveLength(1);
    expect(TransactionBuilder.fromXDR(red.enviados[0] as string, FILA.passphrase) instanceof FeeBumpTransaction).toBe(true);
    expect((TransactionBuilder.fromXDR(red.enviados[0] as string, FILA.passphrase) as FeeBumpTransaction).innerTransaction.operations[0]?.type).toBe("restoreFootprint");
    expect(m.sql.exec("SELECT estado FROM cuentas_llave WHERE cuenta = ?", a.cuenta).toArray()).toEqual([{ estado: "activa" }]);
    expect(red.vidas.get(a.claves[0] as string)).toBeGreaterThan(red.ledger);
  });
});
