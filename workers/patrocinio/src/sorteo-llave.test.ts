/**
 * El sorteo de un sello con la llave (paquete D, decisión 20 del diseño): sale siempre por el servicio (`/v1/sorteo`), con los
 * topes y la reserva de la persona dueña de la cuenta de contrato. `/v1/patrocinio` no paga el `draw` de una organizadora que no
 * es G (403 `solo-por-servicio`). En testnet, `/v1/sorteo` existe solo con la llave prendida. Todo con una red de mentira y el
 * reloj a mano: ninguna prueba toca la red.
 */
import { Address, Keypair, Networks, SorobanDataBuilder, StrKey, TransactionBuilder, hash, nativeToScVal, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { armar, conRecursos } from "./armar";
import { diagnosticoDeError, selloQueEntro } from "./cadena-prueba";
import { leerConfig } from "./config";
import { Cupos } from "./cupos";
import { claveDeDato } from "./llave/crear-prueba";
import { duenoDeLaCuenta, terminarSellos } from "./llave/sellar";
import { crearTablasDeLlave } from "./llave/tablas-llave";
import { limitesDeTitular } from "./llave/topes-llave";
import { PorIp } from "./por-ip";
import type { Consulta, CuentaEnRed, Envio, Red, Simulacion } from "./red";
import { ESPERA_ENTRE_PRUEBAS_MS, INTENTOS_DE_PRUEBA, Portero, firmanteDe } from "./servicio";
import { Sorteadora, atenderSorteo } from "./sorteadora";
import { sqlDePrueba } from "./sqlite-prueba";

const CONTRATO = deployments.testnet.contractId;
const PATROCINADORA = Keypair.random();
const LLAVE = Keypair.random();
const SORTEADORA = Keypair.random();
const FIRMA = "ab03".repeat(48);
const LISTA = new Uint8Array(32).fill(0xab);
const RONDA = 99;
// La hora de verdad: las transacciones de prueba (`armar`) toman su ventana del reloj de la máquina.
const T = Date.now();
const ANA = `v1:${"a".repeat(64)}`;
const CUENTA_C = StrKey.encodeContract(hash(new TextEncoder().encode("cuenta-de-ana")));
const SITIO = "http://localhost:4173";

interface SorteoFalso {
  organizador: string;
  lista: Uint8Array;
  ronda: number;
}

function raffleScVal(id: bigint, s: SorteoFalso | null): xdr.ScVal {
  if (!s) return xdr.ScVal.scvVoid();
  const e = (k: string, v: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v });
  return xdr.ScVal.scvMap([
    e("count", nativeToScVal(10, { type: "u32" })),
    e("id", nativeToScVal(id, { type: "u64" })),
    e("list_hash", nativeToScVal(s.lista, { type: "bytes" })),
    e("meta", nativeToScVal("premio", { type: "string" })),
    e("num_winners", nativeToScVal(1, { type: "u32" })),
    e("organizer", new Address(s.organizador).toScVal()),
    e("round", nativeToScVal(BigInt(s.ronda), { type: "u64" })),
    e("sealed_at", nativeToScVal(1_700_000_000n, { type: "u64" })),
    e("sealed_ledger", nativeToScVal(100, { type: "u32" })),
    e("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Sealed")])),
  ]);
}

function invocacion(x: string): { metodo: string; id: bigint } {
  const t = TransactionBuilder.fromXDR(x, Networks.TESTNET);
  const interna = ("innerTransaction" in t ? t.innerTransaction : t) as Transaction;
  const op = interna.operations[0];
  if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") return { metodo: "", id: 0n };
  const llamada = op.func.invokeContract;
  const metodo = String(llamada.functionName);
  const a0 = llamada.args[0];
  return { metodo, id: metodo !== "seal" && a0 ? BigInt(scValToNative(a0) as bigint) : 0n };
}

/** Una red de mentira que entiende `get_raffle` y `draw`. */
class RedSorteo implements Red {
  sorteos = new Map<bigint, SorteoFalso>();
  cuentas = new Map<string, CuentaEnRed>();
  enviados: string[] = [];
  /** Lo que la simulación del `draw` marca como archivado (índices de la parte de escritura). */
  archivadas: number[] = [];
  /** Lo que dice la red de una transacción, por su hash (lo demás, NOT_FOUND). */
  consultas = new Map<string, Consulta>();
  async simular(x: string): Promise<Simulacion> {
    const { metodo, id } = invocacion(x);
    if (metodo === "get_raffle") return { ok: true, minResourceFee: 1000, retorno: raffleScVal(id, this.sorteos.get(id) ?? null).toXDR("base64") };
    if (metodo === "draw") {
      const datos = new SorobanDataBuilder().setResourceFee(60_000).setReadWrite([claveDeDato(CONTRATO)]).build();
      const conArchivadas = this.archivadas.length
        ? new xdr.SorobanTransactionData({ ext: xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: this.archivadas })), resources: datos.resources, resourceFee: datos.resourceFee })
        : datos;
      return { ok: true, minResourceFee: 60_000, datos: conArchivadas.toXdr("base64") };
    }
    return conRecursos({ ok: true, minResourceFee: 40_000 }, x);
  }
  async leerCuenta(g: string): Promise<CuentaEnRed | null> {
    return this.cuentas.get(g) ?? null;
  }
  async enviar(x: string): Promise<Envio> {
    this.enviados.push(x);
    return { status: "PENDING" };
  }
  async consultar(hash: string): Promise<Consulta> {
    return this.consultas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

const ENV_LLAVE_PRUEBA = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
};

async function montar(
  env: Record<string, string> = { RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: SORTEADORA.publicKey() },
  o: { conLaFila?: boolean; reloj?: () => number; redesSueltas?: Array<Pick<Red, "consultar">> } = {},
) {
  const sql = sqlDePrueba();
  crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  const red = new RedSorteo();
  const cfg = { ...leerConfig(env as never), contractId: CONTRATO, passphrase: Networks.TESTNET };
  const eventos: string[] = [];
  const s = cfg.sorteoServidor ? new Sorteadora({ passphrase: cfg.passphrase, contractId: CONTRATO, cuenta: SORTEADORA.publicKey(), red, firmante: await firmanteDe(SORTEADORA.secret()), esperar: async () => undefined }) : null;
  const reloj = o.reloj ?? (() => T);
  const p = new Portero(cfg, cupos, red, await firmanteDe(LLAVE.secret()), PATROCINADORA.publicKey(), reloj, () => {}, (e) => eventos.push(e), null, s, (c) => duenoDeLaCuenta(sql, c), o.redesSueltas ?? []);
  red.cuentas.set(SORTEADORA.publicKey(), { patrocinador: null, balance: 20_000_000n, secuencia: "500" });
  if (o.conLaFila !== false) {
    sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES ('c', ?, ?, 'p', 'localhost', 'activa', 1, ?, ?)", CUENTA_C, ANA, T, T);
  }
  cupos.otorgar({ usuario: ANA, cuenta: null, origen: "gratis", ref: `llave-gratis:${ANA}`, sorteos: 3, dias: 30, pagador: "portero" }, T);
  return { sql, cupos, red, cfg, p, eventos };
}

/** Un sello con la llave reservado como lo deja la ruta 8 (con la persona como titular), y su sorteo en la red. */
function selloConLaLlave(m: Awaited<ReturnType<typeof montar>>, id: bigint, hashDelSello = "5e".repeat(32)): string {
  const lim = limitesDeTitular(m.cfg, (k) => m.cupos.ajuste(k));
  const r = m.cupos.reservar({ hash: hashDelSello, cuenta: CUENTA_C, metodo: "seal", estimado: 300_000, vence: 1, ganadores: 1, sello: { huellaLista: Buffer.from(LISTA).toString("hex"), ronda: RONDA }, titular: ANA }, T, lim);
  expect(r.ok).toBe(true);
  m.cupos.cerrar(hashDelSello, "ok", 200_000);
  m.red.sorteos.set(id, { organizador: CUENTA_C, lista: LISTA, ronda: RONDA });
  return hashDelSello;
}

describe("el sorteo de un sello con la llave, por el servicio", () => {
  it("una organizadora de la llave: 200, la reserva del draw es de la persona y usa lo guardado para su sello", async () => {
    const m = await montar();
    const sello = selloConLaLlave(m, 5n);
    const r = await m.p.sortear("5", FIRMA);
    expect(r).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const draw = m.sql.exec("SELECT hash, cuenta, titular, metodo FROM uso WHERE metodo = 'draw'").toArray();
    expect(draw).toEqual([{ hash: r.cuerpo.hash, cuenta: CUENTA_C, titular: ANA, metodo: "draw" }]);
    expect(m.sql.exec("SELECT usada FROM reserva WHERE hash = ?", sello).toArray()).toEqual([{ usada: r.cuerpo.hash }]);
    expect(m.cupos.consultar(ANA, T, { maxSellos: 20, maxSorteos: 20 }).sorteos).toBe(1);
    // El draw lo manda la sorteadora: la persona no firma nada.
    expect(invocacion(m.red.enviados[0] as string).metodo).toBe("draw");
  });

  it("una cuenta de la llave que se marcó perdida después de sellar: lo ya sellado se sortea igual", async () => {
    const m = await montar();
    selloConLaLlave(m, 5n);
    m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida' WHERE cuenta = ?", CUENTA_C);
    expect(await m.p.sortear("5", FIRMA)).toMatchObject({ estado: 200 });
  });

  it("una cuenta de contrato sin fila en la llave, o sin el sello del portero: 403 no-es-nuestro, como hoy", async () => {
    const sinFila = await montar(undefined, { conLaFila: false });
    sinFila.red.sorteos.set(5n, { organizador: CUENTA_C, lista: LISTA, ronda: RONDA });
    expect(await sinFila.p.sortear("5", FIRMA)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    const sinSello = await montar();
    sinSello.red.sorteos.set(5n, { organizador: CUENTA_C, lista: LISTA, ronda: RONDA });
    expect(await sinSello.p.sortear("5", FIRMA)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
  });

  it("algo archivado en el draw de un sello con la llave: 503 archivado, sin reservar ni mandar nada", async () => {
    const m = await montar();
    selloConLaLlave(m, 5n);
    m.red.archivadas = [0];
    expect(await m.p.sortear("5", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "archivado" } });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM uso WHERE metodo = 'draw'").toArray()).toEqual([{ n: 0 }]);
    expect(m.red.enviados).toHaveLength(0);
    expect(m.eventos).toContain("error-archivado");
  });

  it("en la red de prueba, con la llave prendida y la sorteadora de la corrida, el sorteo por el servicio existe", async () => {
    const cfg = leerConfig(ENV_LLAVE_PRUEBA as never);
    expect(cfg.llave.activa).toBe(true);
    expect(cfg.sorteoServidor).toBe(true);
    expect(cfg.cuentaSorteadora).toBe(SORTEADORA.publicKey());
    const m = await montar(ENV_LLAVE_PRUEBA);
    selloConLaLlave(m, 5n);
    expect(await m.p.sortear("5", FIRMA)).toMatchObject({ estado: 200 });
  });

  it("sin la llave, en la red de prueba no hay sorteadora ni sorteo por el servicio, como siempre", () => {
    const { LLAVE: _l, ...sinLlave } = ENV_LLAVE_PRUEBA;
    const cfg = leerConfig(sinLlave as never);
    expect(cfg.llave.activa).toBe(false);
    expect(cfg.sorteoServidor).toBe(false);
    expect(cfg.cuentaSorteadora).toBeNull();
  });
});

describe("la ruta /v1/sorteo en la red de prueba", () => {
  const pedido = (anfitrion: string) => new Request(`http://${anfitrion}/v1/sorteo`, { method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json" }, body: JSON.stringify({ sorteo: "5", firma: FIRMA }) });
  const llamar = async () => ({ estado: 200, cuerpo: { ya: true } });

  it("sin la llave no existe (null, y sigue de largo al 404 de siempre)", async () => {
    const { LLAVE: _l, ...sinLlave } = ENV_LLAVE_PRUEBA;
    expect(await atenderSorteo(pedido("127.0.0.1"), leerConfig(sinLlave as never), new PorIp(), llamar)).toBeNull();
  });

  it("con la llave, solo en un anfitrión local", async () => {
    const cfg = leerConfig(ENV_LLAVE_PRUEBA as never);
    const r = await atenderSorteo(pedido("127.0.0.1"), cfg, new PorIp(), llamar);
    expect(r?.status).toBe(200);
    expect(await atenderSorteo(pedido("patrocinio.tinkazo.workers.dev"), cfg, new PorIp(), llamar)).toBeNull();
  });
});

describe("/v1/patrocinio no paga el draw de una organizadora que no es G", () => {
  async function conDraw(env: Record<string, string>, o: { conLaFila?: boolean; conSello?: boolean } = {}) {
    const m = await montar(env, o);
    if (o.conSello !== false) selloConLaLlave(m, 5n);
    else m.red.sorteos.set(5n, { organizador: CUENTA_C, lista: LISTA, ronda: RONDA });
    const g = Keypair.random();
    m.red.cuentas.set(g.publicKey(), { patrocinador: null, balance: 100_000_000n });
    m.cupos.admitir(g.publicKey(), "cupon", T);
    const t = armar({ contrato: CONTRATO, firmante: g, metodo: "draw", resourceFee: 60_000, raffleId: 5n });
    return { m, r: await m.p.procesar(t.xdr) };
  }

  it("con la llave prendida: 403 solo-por-servicio, sin simular ni reservar", async () => {
    const { m, r } = await conDraw({ ...ENV_LLAVE_PRUEBA, CUENTAS_PRUEBA: "" });
    expect(r).toEqual({ estado: 403, cuerpo: { motivo: "solo-por-servicio" } });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM uso WHERE metodo = 'draw'").toArray()).toEqual([{ n: 0 }]);
  });

  it("con la llave apagada y una cuenta de la llave que quedó de antes (mainnet con altas): 403 solo-por-servicio", async () => {
    const { r } = await conDraw({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: SORTEADORA.publicKey() });
    expect(r).toEqual({ estado: 403, cuerpo: { motivo: "solo-por-servicio" } });
  });

  it("con la llave apagada y sin ninguna cuenta de la llave: lo de siempre (403 no-es-nuestro, sin el sello del portero)", async () => {
    const { r } = await conDraw({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: SORTEADORA.publicKey() }, { conLaFila: false, conSello: false });
    expect(r).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
  });
});

describe("nunca el sorteo de otro: un sello tardío con la llave vuelve a quien lo gastó", () => {
  const BETO = `v1:${"b".repeat(64)}`;
  const RONDA_TARDE = 33_939_006;

  /**
   * Un sello con la llave de Ana que entró a un ledger y falló, como lo deja la parte de los sellos de la llave. `porRpc`: lo que
   * trae cada RPC de la lista leído solo (sus diagnósticos), y `preguntados` a cuál se le preguntó, en orden.
   */
  async function selloFallido(diagnosticos: string[] | undefined, o: { porRpc?: Array<string[] | undefined> } = {}) {
    let ahora = T;
    const preguntados: number[] = [];
    let leida: (d: string[] | undefined) => Consulta = () => ({ status: "NOT_FOUND" });
    const redesSueltas = (o.porRpc ?? []).map((d, i) => ({
      consultar: async (): Promise<Consulta> => {
        preguntados.push(i);
        return leida(d);
      },
    }));
    const m = await montar(undefined, { reloj: () => ahora, redesSueltas });
    m.cupos.otorgar({ usuario: BETO, cuenta: null, origen: "gratis", ref: `llave-gratis:${BETO}`, sorteos: 3, dias: 30, pagador: "portero" }, T);
    const t = armar({ contrato: CONTRATO, firmante: Keypair.random(), ronda: BigInt(RONDA_TARDE) });
    const lim = limitesDeTitular(m.cfg, (k) => m.cupos.ajuste(k));
    expect(m.cupos.reservar({ hash: t.hash, cuenta: CUENTA_C, metodo: "seal", estimado: 1, vence: 1, ganadores: 1, sello: { huellaLista: "07".repeat(32), ronda: RONDA_TARDE }, titular: ANA }, T - 120_000, lim)).toMatchObject({ ok: true });
    m.cupos.cerrar(t.hash, "fallo", 5_000);
    m.cupos.anotarSinProbar(t.hash, CUENTA_C, T - 61_000, INTENTOS_DE_PRUEBA);
    leida = (d) => selloQueEntro({ xdr: t.xdr, ronda: RONDA_TARDE, faltaban: 25, ...(d ? { diagnosticos: d } : {}) });
    m.red.consultas.set(t.hash, leida(diagnosticos));
    const antesDeBeto = m.sql.exec("SELECT * FROM derechos WHERE usuario = ?", BETO).toArray();
    const correr = (ms: number) => {
      ahora += ms;
    };
    return { m, hash: t.hash, antesDeBeto, preguntados, correr };
  }
  const quedan = (m: Awaited<ReturnType<typeof montar>>, persona: string) => m.cupos.quedan({ usuario: persona }, T, "portero").quedan;

  it("con los diagnósticos que nombran el error 5: el derecho vuelve a la persona que sello, y los de otra no se tocan", async () => {
    const { m, antesDeBeto } = await selloFallido([diagnosticoDeError(5)]);
    expect(quedan(m, ANA)).toBe(2);
    await m.p.reconciliar();
    expect(quedan(m, ANA)).toBe(3);
    expect(m.sql.exec("SELECT cuenta FROM devoluciones").toArray()).toEqual([{ cuenta: ANA }]);
    expect(m.sql.exec("SELECT * FROM derechos WHERE usuario = ?", BETO).toArray()).toEqual(antesDeBeto);
  });

  it("sin diagnósticos en un RPC, se vuelve a leer con otro de la lista: con los que nombran el error 5, el derecho vuelve solo", async () => {
    const { m, preguntados } = await selloFallido(undefined, { porRpc: [undefined, [diagnosticoDeError(5)]] });
    await m.p.reconciliar();
    expect(preguntados).toEqual([1]);
    expect(quedan(m, ANA)).toBe(3);
    expect(m.sql.exec("SELECT cuenta FROM devoluciones").toArray()).toEqual([{ cuenta: ANA }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones_pendientes").toArray()).toEqual([{ n: 0 }]);
  });

  it("sin diagnósticos en ningún RPC de la lista: se prueba con cada uno y, agotados los intentos, queda para mirarlo a mano", async () => {
    const { m, hash: h, preguntados, correr } = await selloFallido(undefined, { porRpc: [undefined, undefined] });
    for (let i = 0; i < INTENTOS_DE_PRUEBA; i++) {
      await m.p.reconciliar();
      correr(ESPERA_ENTRE_PRUEBAS_MS);
    }
    expect(preguntados).toEqual([1, 0, 1, 0, 1]);
    expect(quedan(m, ANA)).toBe(2);
    expect(m.sql.exec("SELECT hash, motivo FROM devoluciones_pendientes").toArray()).toEqual([{ hash: h, motivo: "sin-diagnosticos" }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones").toArray()).toEqual([{ n: 0 }]);
  });

  it("sin diagnósticos y con un solo RPC: se reintenta con el mismo y, agotados los intentos, queda para mirarlo a mano", async () => {
    const { m, hash: h, correr } = await selloFallido(undefined);
    await m.p.reconciliar();
    expect(m.sql.exec("SELECT motivo, intentos FROM devoluciones_pendientes").toArray()).toEqual([{ motivo: "sin-datos", intentos: 2 }]);
    for (let i = 1; i < INTENTOS_DE_PRUEBA; i++) {
      correr(ESPERA_ENTRE_PRUEBAS_MS);
      await m.p.reconciliar();
    }
    expect(quedan(m, ANA)).toBe(2);
    expect(m.sql.exec("SELECT hash, motivo FROM devoluciones_pendientes").toArray()).toEqual([{ hash: h, motivo: "sin-diagnosticos" }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones").toArray()).toEqual([{ n: 0 }]);
  });

  it("con otro error en los diagnósticos (la autorización de la cuenta): no se devuelve", async () => {
    const { m } = await selloFallido([diagnosticoDeError(3000)]);
    await m.p.reconciliar();
    expect(quedan(m, ANA)).toBe(2);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones_pendientes").toArray()).toEqual([{ n: 0 }]);
  });
});

describe("el sello que entró por fuera y su sorteo por el servicio", () => {
  it("ajeno-por-ver guarda el derecho y la fila de sellos_portero; el servicio sortea esa lista y la alarma lo deja ajeno", async () => {
    const m = await montar();
    const sintetico = "a1".repeat(32);
    selloConLaLlave(m, 5n, sintetico);
    // Como lo deja la ruta 8 cuando la entrada ya entró por fuera: su `uso` cerrado sin costo y la fila del sello esperando.
    m.sql.exec("UPDATE uso SET real = 0 WHERE hash = ?", sintetico);
    m.sql.exec(
      "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, max_time, selladora, secuencia, hash_interno, hash_externo, xdr_bump, estado, sorteo, creado, actualizado) VALUES (?, '42', ?, 'r', 'i', ?, ?, 10, NULL, NULL, NULL, ?, NULL, NULL, 'ajeno-por-ver', NULL, ?, ?)",
      CUENTA_C,
      ANA,
      RONDA,
      Buffer.from(LISTA).toString("hex"),
      sintetico,
      T,
      T,
    );
    expect(await m.p.sortear("5", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const sinRed = {
      consultar: async () => {
        throw new Error("sin-red-en-la-prueba");
      },
      leerEntradas: async () => {
        throw new Error("sin-red-en-la-prueba");
      },
      leerEnTodos: async () => {
        throw new Error("sin-red-en-la-prueba");
      },
      enviar: async () => {
        throw new Error("sin-red-en-la-prueba");
      },
    };
    expect(await terminarSellos({ sql: m.sql, cupos: m.cupos, red: sinRed, reloj: () => T })).toBeNull();
    expect(m.sql.exec("SELECT estado FROM sellos_llave").toArray()).toEqual([{ estado: "ajeno" }]);
    expect(m.cupos.quedan({ usuario: ANA }, T, "portero").quedan).toBe(2);
  });
});
