/**
 * La creación por el Worker y el objeto enteros, sin Cloudflare y sin red: Google y el RPC son un `fetch` de mentira (el RPC
 * contesta con la red de mentira de `crear-prueba.ts`). Mira el enganche de verdad: la red de la llave por JSON-RPC, el cerrojo
 * del desplegador con `CLAVE_DESPLEGADOR`, el sobre de la patrocinadora con la llave del Worker, la alarma que termina las
 * `creando`, y que con la llave apagada nada de esto corre.
 */
import { FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { type Config, leerConfig } from "../config";
import { sqlDePrueba } from "../sqlite-prueba";
import { RedDeCrearFalsa, registroDePrueba } from "./crear-prueba";
import type { Cerrojo } from "./desplegador";
import { emitirDesafio } from "./desafio";
import { URL_DE_LLAVES_DE_GOOGLE } from "./identidad-google";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const { default: trabajador, Patrocinio } = await import("../index");

const SITIO = "http://localhost:4173";
const CLIENTE = "prueba.tinkazo.invalid";
const DESPLEGADOR = Keypair.random();
const PATROCINADORA = Keypair.random();
const LLAVE_DEL_WORKER = Keypair.random();
const PASSPHRASE = "Test SDF Network ; September 2015";
const VERIFICADOR = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
  CUENTA_PATROCINADORA: PATROCINADORA.publicKey(),
  CLAVE_PATROCINADOR: LLAVE_DEL_WORKER.secret(),
};
const T = Date.UTC(2026, 11, 9, 12, 0, 0);

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" };
const b64 = (bytes: Uint8Array | ArrayBuffer) => Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes).toString("base64url");
const texto = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

/** La red de mentira de esta prueba, servida como un RPC por el `fetch` del Worker. */
let red = new RedDeCrearFalsa(PASSPHRASE, VERIFICADOR);
const metodos: string[] = [];
/** El primer RPC de la red de prueba toma el sobre y se corta antes de contestar; el segundo contesta con un `txBadSeq`. */
let primeroSeCorta = false;
const PRIMER_RPC = "https://soroban-testnet.stellar.org";
const BAD_SEQ = new xdr.TransactionResult({ feeCharged: 0n, result: xdr.TransactionResultResult.txBadSeq(), ext: xdr.TransactionResultExt.v0() }).toXdr("base64");
const respuesta = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url instanceof Request ? url.url : url);
  if (u === URL_DE_LLAVES_DE_GOOGLE) return new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
  const cuerpo = JSON.parse(String(init?.body ?? "{}")) as { method?: string; params?: Record<string, unknown> };
  metodos.push(String(cuerpo.method));
  switch (cuerpo.method) {
    case "getLedgerEntries": {
      const claves = cuerpo.params?.keys as string[];
      const cuenta = xdr.LedgerEntryData.account(
        new xdr.AccountEntry({
          accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(DESPLEGADOR.publicKey()) as never),
          balance: 10_000_000n,
          seqNum: (await red.secuencia()) ?? 0n,
          numSubEntries: 1,
          inflationDest: null,
          flags: 0,
          homeDomain: "",
          thresholds: new Uint8Array([1, 1, 1, 2]) as never,
          signers: [],
          ext: xdr.AccountEntryExt.v0(),
        }),
      ).toXdr("base64");
      return respuesta({ latestLedger: red.ledger, entries: [{ key: claves[0], xdr: cuenta, lastModifiedLedgerSeq: 5 }] });
    }
    case "simulateTransaction": {
      const s = await red.simular(String(cuerpo.params?.transaction), cuerpo.params?.authMode as "record");
      if (!s.ok) return respuesta({ error: s.detalle, latestLedger: red.ledger });
      return respuesta({ transactionData: s.datos, minResourceFee: String(s.minResourceFee), results: [{ auth: s.auth, xdr: "AAAAAQ==" }], latestLedger: red.ledger });
    }
    case "sendTransaction": {
      if (primeroSeCorta && u !== PRIMER_RPC) return respuesta({ status: "ERROR", hash: "00".repeat(32), errorResultXdr: BAD_SEQ });
      const e = await red.enviar(String(cuerpo.params?.transaction));
      if (primeroSeCorta) throw new Error("se cortó después de tomarlo");
      return respuesta({ status: e.status, hash: "00".repeat(32) });
    }
    case "getTransaction": {
      const q = await red.consultar(String(cuerpo.params?.hash));
      return respuesta(q.status === "NOT_FOUND" ? { status: "NOT_FOUND", latestLedger: red.ledger } : { status: q.status, ledger: q.ledger, envelopeXdr: q.sobre });
    }
    default:
      throw new Error("sin-red-en-la-prueba");
  }
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  red = new RedDeCrearFalsa(PASSPHRASE, VERIFICADOR);
  metodos.length = 0;
  primeroSeCorta = false;
});
afterEach(() => {
  vi.useRealTimers();
});

async function token(nonce: string, sub = "100000000000000000001"): Promise<string> {
  const ahoraS = Math.floor(Date.now() / 1000);
  const cuerpo = { iss: "https://accounts.google.com", aud: CLIENTE, sub, email: "ana@example.org", email_verified: true, iat: ahoraS - 5, exp: ahoraS + 3000, nonce };
  const entrada = `${texto({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${texto(cuerpo)}`;
  return `${entrada}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada)))}`;
}

function montar(env: Record<string, unknown> = ENV) {
  const sql = sqlDePrueba();
  const alarmas: number[] = [];
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async (cuando: number) => {
        alarmas.push(cuando);
      },
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const crear = async (cuerpo: unknown) => {
    const req = new Request("http://127.0.0.1:8793/v1/llave/crear", { method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json", "CF-Connecting-IP": "10.0.0.1" }, body: JSON.stringify(cuerpo) });
    const r = await trabajador.fetch(req, e as never);
    const c = (await r.json()) as Record<string, unknown>;
    expect(problemaDeRespuesta("crear", r.status, c), `${r.status} ${JSON.stringify(c)}`).toBeNull();
    return { estado: r.status, cuerpo: c };
  };
  return { sql, objeto, crear, alarmas, env: e };
}

describe("crear por el Worker y el objeto", () => {
  it("crea con el desplegador de la variable, el sobre de la patrocinadora y la llave del Worker, y pide la alarma", async () => {
    const m = montar();
    const reg = await registroDePrueba();
    const r = await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "compu" });
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    // La consulta les pregunta a los dos RPC de la red de prueba a la vez.
    expect(metodos).toEqual(["getLedgerEntries", "simulateTransaction", "sendTransaction", "getTransaction", "getTransaction"]);
    const sobre = TransactionBuilder.fromXDR(red.enviados[0] as string, PASSPHRASE) as FeeBumpTransaction;
    expect(sobre).toBeInstanceOf(FeeBumpTransaction);
    expect(sobre.feeSource).toBe(PATROCINADORA.publicKey());
    expect(sobre.signatures).toHaveLength(1);
    expect(LLAVE_DEL_WORKER.verify(Buffer.from(sobre.hash()), sobre.signatures[0]?.signature as never)).toBe(true);
    const interna = sobre.innerTransaction;
    expect(interna.source).toBe(DESPLEGADOR.publicKey());
    expect(interna.sequence).toBe("101");
    expect(DESPLEGADOR.verify(Buffer.from(interna.hash()), interna.signatures[0]?.signature as never)).toBe(true);
    expect(m.alarmas.length).toBeGreaterThan(0);
    expect(m.sql.exec("SELECT estado, etiqueta FROM cuentas_llave").toArray()).toEqual([{ estado: "activa", etiqueta: "compu" }]);
  });

  it("con una renta de la llave en el aire, crear una cuenta entra igual: la renta tiene su propia cuenta y su propio cerrojo", async () => {
    const RENTA = Keypair.random();
    const m = montar({ ...ENV, CUENTA_RENTA: RENTA.publicKey(), CLAVE_RENTA: RENTA.secret() });
    // La renta toma su cerrojo en la memoria (y lo retiene mientras espera que su extensión entre)…
    const deps = await (m.objeto as unknown as { rentaYSobre(cfg: Config): Promise<{ cerrojo: Cerrojo } | null> }).rentaYSobre(leerConfig(m.env as never));
    let soltar!: () => void;
    const espera = new Promise<void>((r) => {
      soltar = r;
    });
    expect(deps?.cerrojo.tomar(T, async (retener) => retener(espera))).not.toBeNull();
    // …y manda una extensión desde su cuenta, que todavía puede entrar (vence en un minuto): en la base también está en el aire.
    const hash = "ef".repeat(32);
    m.sql.exec(
      "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence, titular) VALUES (?, ?, 'extender', '2026-12', ?, 'enviado', 250000, NULL, ?, NULL)",
      hash,
      RENTA.publicKey(),
      T,
      Math.floor(T / 1000) + 60,
    );
    m.sql.exec("INSERT INTO renta_llave (cuenta, mirada, nota, hash, actualizada) VALUES (?, ?, 'extendiendo', ?, ?)", "C".padEnd(56, "A"), T, hash, T);
    expect(deps?.cerrojo.ocupado()).toBe(true);
    const reg = await registroDePrueba();
    const r = await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "compu" });
    // Antes, el cerrojo del desplegador contaba la renta en el aire (y la renta tomaba ese mismo cerrojo): 503 ocupado.
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave WHERE estado = 'activa'").toArray()).toHaveLength(1);
    // La creación salió del desplegador, con su secuencia, y la renta sigue con lo suyo.
    expect((TransactionBuilder.fromXDR(red.enviados[0] as string, PASSPHRASE) as FeeBumpTransaction).innerTransaction.source).toBe(DESPLEGADOR.publicKey());
    expect(deps?.cerrojo.ocupado()).toBe(true);
    soltar();
    await deps?.cerrojo.libre();
  });

  it("una creación que quedó en el aire la termina la alarma", async () => {
    const m = montar();
    red.envio = "corte";
    red.desenlace = "nada";
    const reg = await registroDePrueba();
    const r = await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "celular" });
    expect(r).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
    const hash = red.internaDe(red.enviados[0] as string);
    red.fijar(hash, { status: "SUCCESS", ledger: 321, sobre: red.enviados[0] as string });
    metodos.length = 0;
    await m.objeto.alarm();
    expect(metodos).toContain("getTransaction");
    expect(m.sql.exec("SELECT estado, ledger_nacimiento FROM cuentas_llave").toArray()).toEqual([{ estado: "activa", ledger_nacimiento: 321 }]);
  });

  it("dos primeros pedidos a la vez, recién arrancado el objeto, comparten un solo cerrojo: una sola creación sale a la vez", async () => {
    const m = montar();
    const a = await registroDePrueba();
    const b = await registroDePrueba();
    const [ra, rb] = await Promise.all([
      m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio, "1001"), ...a.pedido, etiqueta: "celular" }),
      m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio, "1002"), ...b.pedido, etiqueta: "celular" }),
    ]);
    expect([ra.estado, rb.estado].sort()).toEqual([200, 503]);
    expect(metodos.filter((x) => x === "sendTransaction")).toHaveLength(1);
  }, 30_000);

  it("el primer RPC toma el sobre y se corta, y el segundo dice txBadSeq: sin saber, nada se deshace, y la alarma la deja activa", async () => {
    const m = montar();
    primeroSeCorta = true;
    red.desenlace = "bien";
    const reg = await registroDePrueba();
    const r = await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "celular" });
    expect(r).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "creando" }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM desafios WHERE proposito = 'crear'").toArray()).toEqual([{ n: 1 }]);
    await m.objeto.alarm();
    expect(m.sql.exec("SELECT estado, gastada FROM cuentas_llave").toArray()).toEqual([{ estado: "activa", gastada: 1 }]);
  });

  it("con la llave apagada, la alarma no mira las creaciones ni le pregunta nada a la red por ellas", async () => {
    const m = montar({ RED: "testnet", CUENTA_PATROCINADORA: PATROCINADORA.publicKey(), CLAVE_PATROCINADOR: LLAVE_DEL_WORKER.secret() });
    // Una fila que quedó de antes (la llave se apagó con una creación en el aire).
    m.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, hash_interno, creada, actualizada) VALUES ('c', ?, ?, 'p', 'localhost', 'creando', 0, ?, ?, ?)",
      StrKey.encodeContract(Buffer.alloc(32, 9)),
      `v1:${"a".repeat(64)}`,
      "ab".repeat(32),
      T - 3 * 3_600_000,
      T - 3 * 3_600_000,
    );
    await m.objeto.alarm();
    expect(metodos).not.toContain("getTransaction");
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "creando" }]);
    // Y la ruta no existe, como hoy.
    const req = new Request("http://127.0.0.1:8793/v1/llave/crear", { method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json" }, body: "{}" });
    const r = await trabajador.fetch(req, { ...ENV, LLAVE: "0", PATROCINIO: { idFromName: (n: string) => n, get: () => m.objeto } } as never);
    expect(r.status).toBe(404);
  });

  it("si la llave del desplegador no es la de su cuenta, crear contesta 500 interno sin mandar nada; arreglada, el próximo pedido vuelve a armarlo", async () => {
    const m = montar({ ...ENV, CLAVE_DESPLEGADOR: Keypair.random().secret() });
    const reg = await registroDePrueba();
    expect(await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "celular" })).toEqual({ estado: 500, cuerpo: { motivo: "interno" } });
    expect(metodos).not.toContain("sendTransaction");
    // La promesa que falló no queda guardada: con la llave buena, el pedido siguiente crea.
    m.env.CLAVE_DESPLEGADOR = ENV.CLAVE_DESPLEGADOR;
    expect(await m.crear({ token: await token((await emitirDesafio("crear", T, ENV.SESION_SECRETO)).desafio), ...reg.pedido, etiqueta: "celular" })).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
  });
});
