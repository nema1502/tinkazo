/**
 * El sorteo por el servidor (`/v1/sorteo`): el portero de mainnet manda el `draw` desde su cuenta sorteadora, con la
 * firma de la ronda que ya calculó el navegador, y solo para los sellos que pagó él. Y el `draw` que manda la persona,
 * con la misma regla. Todo con una red de mentira y el reloj a mano: ninguna prueba toca la red.
 */
import { Address, Keypair, Networks, SorobanDataBuilder, TransactionBuilder, nativeToScVal, scValToNative, xdr, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk/base";
import { beforeEach, describe, expect, it, vi } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { armar, conRecursos } from "./armar";
import { registrador } from "./registrador";
import { leerConfig } from "./config";
import { Cupos } from "./cupos";
import { cuerpoQueCuenta } from "./cuerpo-prueba";
import { verificarFirma } from "./lista-blanca";
import { PorIp } from "./por-ip";
import { ErrorDeRed, type Consulta, type CuentaEnRed, type Envio, type Red, type Simulacion } from "./red";
import { ESPERA_DEL_MISMO_SORTEO_MS, Portero, firmanteDe, type Firmante, type Respuesta } from "./servicio";
import { CODIGO_YA_SORTEADO, Sorteadora, atenderSorteo, leerRetornoDelSorteo } from "./sorteadora";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

const CONTRATO = deployments.testnet.contractId;
const patrocinadora = Keypair.random();
const llave = Keypair.random();
const sorteadora = Keypair.random();
const FIRMA = "ab03".repeat(48);
const FIRMA_MALA = "00".repeat(96);
const LISTA = new Uint8Array(32).fill(0xab);
const RONDA = 99;

interface SorteoFalso {
  organizador: string;
  lista: Uint8Array;
  ronda: number;
  ganadores?: number;
  estado?: "Sealed" | "Drawn";
}

/** El `Option<Raffle>` que devuelve `get_raffle`, con las claves en el orden del contrato. */
function raffleScVal(id: bigint, s: SorteoFalso | null): xdr.ScVal {
  if (!s) return xdr.ScVal.scvVoid();
  const e = (k: string, v: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v });
  return xdr.ScVal.scvMap([
    e("count", nativeToScVal(10, { type: "u32" })),
    e("id", nativeToScVal(id, { type: "u64" })),
    e("list_hash", nativeToScVal(s.lista, { type: "bytes" })),
    e("meta", nativeToScVal("premio", { type: "string" })),
    e("num_winners", nativeToScVal(s.ganadores ?? 1, { type: "u32" })),
    e("organizer", new Address(s.organizador).toScVal()),
    e("round", nativeToScVal(BigInt(s.ronda), { type: "u64" })),
    e("sealed_at", nativeToScVal(1_700_000_000n, { type: "u64" })),
    e("sealed_ledger", nativeToScVal(100, { type: "u32" })),
    e("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(s.estado ?? "Sealed")])),
  ]);
}

/** El método y los argumentos de la invocación de una transacción (o de la interna de un fee-bump). */
function invocacion(x: string): { metodo: string; id: bigint; firma: Uint8Array | null; tx: Transaction } {
  const t = TransactionBuilder.fromXDR(x, Networks.TESTNET);
  const interna = ("innerTransaction" in t ? t.innerTransaction : t) as Transaction;
  const env = xdr.TransactionEnvelope.fromXDR(interna.toXDR(), "base64") as unknown as { value: { tx: { operations: Array<{ body: { value: { hostFunction: { value: { functionName: unknown; args: xdr.ScVal[] } } } } }> } } };
  const llamada = env.value.tx.operations[0]?.body.value.hostFunction.value;
  const metodo = String(llamada?.functionName);
  const args = llamada?.args ?? [];
  const id = metodo === "seal" || !args[0] ? 0n : BigInt(scValToNative(args[0]) as bigint);
  const firma = metodo === "draw" && args[1] ? (scValToNative(args[1]) as Uint8Array) : null;
  return { metodo, id, firma, tx: interna };
}

/** Una red de mentira que entiende `get_raffle` y `draw`, y anota qué le mandaron. */
class RedSorteo implements Red {
  sorteos = new Map<bigint, SorteoFalso>();
  cuentas = new Map<string, CuentaEnRed>();
  /** Lo que contesta cada envío, en orden; después del último, PENDING. */
  envios: Array<Envio | "corte"> = [];
  enviados: string[] = [];
  simulados: string[] = [];
  lecturas = 0;
  retraso = 0;
  /** Si leer un sorteo falla por la red. */
  lecturaCaida = false;
  /**
   * Como Stellar Core desde el protocolo 19: una sola transacción pendiente por cuenta de origen (la interna) hasta que
   * cierra el ledger. Otra con otra secuencia vuelve con TRY_AGAIN_LATER; una con la misma secuencia es un intento de
   * reemplazarla por comisión y vuelve con txInsufficientFee. Apagado por defecto: las demás pruebas mandan sin ledger.
   */
  unaPorCuenta = false;
  pendientes = new Map<string, { secuencia: string; hash: string }>();
  entraron = new Set<string>();
  /** Los rechazos por la regla de una pendiente por cuenta, en orden. */
  rechazos: string[] = [];
  /** Se llama en cada espera de la sorteadora (el reloj de la prueba); por defecto, nada. */
  alEsperar: () => void | Promise<void> = () => {};
  /** Cuántas veces se le preguntó a la red en qué quedó una transacción. */
  consultas = 0;

  /** Cierra el ledger a mano: lo pendiente entra y la secuencia de cada cuenta pasa a la de su transacción. */
  cerrarLedger(): void {
    for (const [cuenta, p] of this.pendientes) {
      this.entraron.add(p.hash);
      const c = this.cuentas.get(cuenta);
      if (c) this.cuentas.set(cuenta, { ...c, secuencia: p.secuencia });
    }
    this.pendientes.clear();
  }

  private async espera() {
    if (this.retraso) await new Promise((r) => setTimeout(r, this.retraso));
  }
  async simular(x: string): Promise<Simulacion> {
    await this.espera();
    const { metodo, id, firma } = invocacion(x);
    this.simulados.push(metodo);
    if (metodo === "get_raffle") {
      if (this.lecturaCaida) throw new ErrorDeRed("rpc-corte");
      return { ok: true, minResourceFee: 1000, retorno: raffleScVal(id, this.sorteos.get(id) ?? null).toXDR("base64") };
    }
    if (metodo === "draw") {
      const s = this.sorteos.get(id);
      if (!s) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #1)", codigoContrato: 1 };
      if (s.estado === "Drawn") return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #2)", codigoContrato: CODIGO_YA_SORTEADO };
      if (firma && firma.every((b) => b === 0)) return { ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #8)", codigoContrato: 8 };
      return { ok: true, minResourceFee: 60_000, datos: new SorobanDataBuilder().setResourceFee(60_000).build().toXDR("base64") };
    }
    return conRecursos({ ok: true, minResourceFee: 40_000 }, x);
  }
  async leerCuenta(g: string): Promise<CuentaEnRed | null> {
    this.lecturas++;
    await this.espera();
    return this.cuentas.get(g) ?? null;
  }
  async enviar(x: string): Promise<Envio> {
    await this.espera();
    this.enviados.push(x);
    const e = this.envios.shift() ?? { status: "PENDING" };
    if (e === "corte") throw new ErrorDeRed("corte");
    if (this.unaPorCuenta && e.status === "PENDING") {
      const { tx } = invocacion(x);
      const hash = Buffer.from(tx.hash()).toString("hex");
      const previa = this.pendientes.get(tx.source);
      if (previa && previa.hash !== hash) {
        const rechazo: Envio = previa.secuencia === tx.sequence ? { status: "ERROR", codigo: "txInsufficientFee" } : { status: "TRY_AGAIN_LATER" };
        this.rechazos.push(rechazo.codigo ?? rechazo.status);
        return rechazo;
      }
      this.pendientes.set(tx.source, { secuencia: tx.sequence, hash });
    }
    return e;
  }
  async consultar(hash: string): Promise<Consulta> {
    this.consultas++;
    return this.entraron.has(hash) ? { status: "SUCCESS", feeCharged: 50_000 } : { status: "NOT_FOUND" };
  }
}

let ahora = Date.now();
let red: RedSorteo;
let cupos: Cupos;
let p: Portero;
let lineas: string[];
/** La sorteadora del portero de la prueba, para mirar si está ocupada. Null si el sorteo del servidor está apagado. */
let sor: Sorteadora | null = null;
/** Cuántas veces firmó la sorteadora. */
let firmasSorteadora = 0;
/** Lo que hace falta para armar otro objeto sobre los mismos cupos y la misma red (un reinicio). */
let cfgActual: ReturnType<typeof leerConfig>;
let registrarActual: ReturnType<typeof registrador>;
/** El SQLite de la prueba, para armar otros cupos sobre la misma base: lo que queda de un objeto que se reinicia. */
let sqlActual: ReturnType<typeof sqlDePrueba>;

/** Si la llave del portero (la que firma el sobre) falla: para probar un error antes de mandar. */
let romperSobre = false;

/** La llave del portero, que puede fallar a pedido de la prueba. */
async function firmanteDelPortero(): Promise<Firmante> {
  const f = await firmanteDe(llave.secret());
  return {
    clavePublica: f.clavePublica,
    firmar: async (m) => {
      if (romperSobre) throw new Error("llave");
      return f.firmar(m);
    },
  };
}

/** La llave de la sorteadora, y cuántas veces se la usó. */
async function firmanteContado(): Promise<Firmante> {
  const f = await firmanteDe(sorteadora.secret());
  return {
    clavePublica: f.clavePublica,
    firmar: async (m) => {
      firmasSorteadora++;
      return f.firmar(m);
    },
  };
}

async function montar(env: Parameters<typeof leerConfig>[0] = {}) {
  red = new RedSorteo();
  sqlActual = sqlDePrueba();
  cupos = new Cupos(sqlActual);
  // Cada prueba anota en su propia lista: la sorteadora de una prueba anterior puede seguir esperando y anotar tarde.
  const propias: string[] = [];
  lineas = propias;
  const registrar = registrador({ log: (l) => propias.push(l), error: (l) => propias.push(l) });
  const cfg = { ...leerConfig({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: sorteadora.publicKey(), MAX_SELLOS_MES: "100", ...env }), contractId: CONTRATO, passphrase: Networks.TESTNET };
  cfgActual = cfg;
  registrarActual = registrar;
  firmasSorteadora = 0;
  romperSobre = false;
  // La espera de la sorteadora no usa el reloj de verdad: cada vuelta le avisa a esta red, que decide si cierra el ledger.
  const deEstaRed = red;
  const esperar = async () => {
    await deEstaRed.alEsperar();
  };
  const s = cfg.sorteoServidor ? new Sorteadora({ passphrase: cfg.passphrase, contractId: CONTRATO, cuenta: sorteadora.publicKey(), red, firmante: await firmanteContado(), esperar }) : null;
  sor = s;
  p = new Portero(cfg, cupos, red, await firmanteDelPortero(), patrocinadora.publicKey(), () => ahora, () => {}, registrar, null, s);
  red.cuentas.set(sorteadora.publicKey(), { patrocinador: null, balance: 20_000_000n, secuencia: "500" });
}

/** Otro objeto sobre los mismos cupos y la misma red, con su propia sorteadora: lo que pasa cuando el objeto se reinicia. */
async function otroObjeto(): Promise<{ p: Portero; sor: Sorteadora }> {
  const esperar = async () => {
    await red.alEsperar();
  };
  const s = new Sorteadora({ passphrase: cfgActual.passphrase, contractId: CONTRATO, cuenta: sorteadora.publicKey(), red, firmante: await firmanteContado(), esperar });
  const o = new Portero(cfgActual, cupos, red, await firmanteDelPortero(), patrocinadora.publicKey(), () => ahora, () => {}, registrarActual, null, s);
  return { p: o, sor: s };
}

/** Traba la espera de la sorteadora hasta que la prueba la abra: el ledger no cierra y la sorteadora sigue ocupada. */
function trabarLaEspera(): () => void {
  let abrir: () => void = () => {};
  const puerta = new Promise<void>((res) => (abrir = res));
  red.alEsperar = () => puerta;
  return abrir;
}

/** Los registros de un evento de la bitácora, ya leídos. */
const registros = (evento: string) => lineas.map((l) => JSON.parse(l) as Record<string, unknown>).filter((x) => x.evento === evento);

/** Una cuenta del libro con sorteos oficiales. */
function admitida(sorteos = 3): Keypair {
  const k = Keypair.random();
  red.cuentas.set(k.publicKey(), { patrocinador: null, balance: 100_000_000n });
  cupos.admitir(k.publicKey(), "cupon", ahora);
  cupos.otorgar({ usuario: `u-${k.publicKey()}`, cuenta: k.publicKey(), origen: "cupon", ref: `cupon:h:${k.publicKey()}`, sorteos, dias: 60 }, ahora);
  return k;
}

/** Un sello que pagó el portero (queda en `sellos_portero`), y el sorteo `id` en la red con esa lista y esa ronda. */
async function selloDelPortero(org: Keypair, id: bigint, lista = LISTA): Promise<string> {
  const t = armar({ contrato: CONTRATO, firmante: org, hashLista: lista });
  const r = await p.procesar(t.xdr);
  expect(r.estado).toBe(200);
  red.sorteos.set(id, { organizador: org.publicKey(), lista, ronda: RONDA });
  return t.hash;
}

const usados = (g: string) => cupos.consultar(g, ahora, { maxSellos: 100, maxSorteos: 100 });
/** Lo que se mandó a la red sin contar los sellos de la preparación. */
const draws = () => red.enviados.filter((x) => invocacion(x).metodo === "draw");
/** La secuencia de la transacción interna de cada `draw` que se mandó. */
const secuenciasDeLosDraw = () => draws().map((x) => (TransactionBuilder.fromXDR(x, Networks.TESTNET) as FeeBumpTransaction).innerTransaction.sequence);

beforeEach(async () => {
  ahora = Date.now();
  await montar();
});

describe("la espera a que entre un envío", () => {
  it("corta por reloj, pasa el plazo que queda a cada consulta y olvida la secuencia", async () => {
    let t = 1_000_000;
    let consultas = 0;
    let lecturas = 0;
    const senales: AbortSignal[] = [];
    const redFalsa = {
      consultar: async (_hash: string, senal?: AbortSignal): Promise<Consulta> => {
        consultas++;
        if (senal) senales.push(senal);
        return { status: "NOT_FOUND" };
      },
      leerCuenta: async (): Promise<CuentaEnRed> => {
        lecturas++;
        return { patrocinador: null, balance: 1n, secuencia: "700" };
      },
    };
    const esperar = async () => {
      t += 10_000;
    };
    const reloj = () => t;
    const s = new Sorteadora({
      passphrase: cfgActual.passphrase,
      contractId: CONTRATO,
      cuenta: sorteadora.publicKey(),
      red: redFalsa as unknown as Red,
      firmante: await firmanteContado(),
      esperar,
      reloj,
    });
    s.usada(5n);

    expect(await s.esperarQueEntre("ab".repeat(32))).toBe("NOT_FOUND");
    expect(consultas).toBe(2);
    expect(senales).toHaveLength(2);
    for (const senal of senales) {
      expect(senal).toBeInstanceOf(AbortSignal);
      expect(senal.aborted).toBe(false);
    }
    expect(await s.secuencia()).toBe(700n);
    expect(lecturas).toBe(1);
  });

  it("con red sana confirma como siempre y conserva la secuencia", async () => {
    const t = 1_000_000;
    let consultas = 0;
    let lecturas = 0;
    const redFalsa = {
      consultar: async (_hash: string, _senal?: AbortSignal): Promise<Consulta> => {
        consultas++;
        return { status: consultas < 3 ? "NOT_FOUND" : "SUCCESS" };
      },
      leerCuenta: async (): Promise<CuentaEnRed> => {
        lecturas++;
        return { patrocinador: null, balance: 1n, secuencia: "700" };
      },
    };
    const esperar = async () => {};
    const reloj = () => t;
    const s = new Sorteadora({
      passphrase: cfgActual.passphrase,
      contractId: CONTRATO,
      cuenta: sorteadora.publicKey(),
      red: redFalsa as unknown as Red,
      firmante: await firmanteContado(),
      esperar,
      reloj,
    });
    s.usada(5n);

    expect(await s.esperarQueEntre("ab".repeat(32))).toBe("SUCCESS");
    expect(consultas).toBe(3);
    expect(await s.secuencia()).toBe(6n);
    expect(lecturas).toBe(0);
  });

  it("una consulta que falla no corta antes de tiempo", async () => {
    const t = 1_000_000;
    let consultas = 0;
    const redFalsa = {
      consultar: async (_hash: string, _senal?: AbortSignal): Promise<Consulta> => {
        consultas++;
        if (consultas < 3) throw new ErrorDeRed("rpc-corte");
        return { status: "SUCCESS" };
      },
      leerCuenta: async (): Promise<CuentaEnRed> => ({ patrocinador: null, balance: 1n, secuencia: "700" }),
    };
    const esperar = async () => {};
    const reloj = () => t;
    const s = new Sorteadora({
      passphrase: cfgActual.passphrase,
      contractId: CONTRATO,
      cuenta: sorteadora.publicKey(),
      red: redFalsa as unknown as Red,
      firmante: await firmanteContado(),
      esperar,
      reloj,
    });

    expect(await s.esperarQueEntre("ab".repeat(32))).toBe("SUCCESS");
    expect(consultas).toBe(3);
  });
});

describe("leer el sorteo de la red", () => {
  it("get_raffle trae el organizador, la huella, la ronda, los ganadores y si ya se sorteó; sin sorteo, null", () => {
    const org = Keypair.random().publicKey();
    expect(leerRetornoDelSorteo(raffleScVal(7n, { organizador: org, lista: LISTA, ronda: 1234, ganadores: 3, estado: "Drawn" }).toXDR("base64"))).toEqual({
      id: 7n,
      organizador: org,
      huellaLista: "ab".repeat(32),
      ronda: 1234,
      ganadores: 3,
      sorteado: true,
    });
    expect(leerRetornoDelSorteo(xdr.ScVal.scvVoid().toXDR("base64"))).toBeNull();
  });

  it("lo que no tiene la forma del contrato no se adivina: falla", () => {
    expect(() => leerRetornoDelSorteo(nativeToScVal(7n, { type: "u64" }).toXDR("base64"))).toThrow();
    expect(() => leerRetornoDelSorteo("no-es-xdr")).toThrow();
  });
});

describe("POST /v1/sorteo: el camino entero", () => {
  it("manda el draw desde la sorteadora, con la secuencia de la red, envuelto en el fee-bump de la patrocinadora", async () => {
    const org = admitida();
    const sello = await selloDelPortero(org, 1n);
    const r = await p.sortear("1", FIRMA);
    expect(r).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(1);
    const bump = TransactionBuilder.fromXDR(draws()[0] as string, Networks.TESTNET) as FeeBumpTransaction;
    expect(bump.feeSource).toBe(patrocinadora.publicKey());
    const interna = bump.innerTransaction;
    expect(interna.source).toBe(sorteadora.publicKey());
    expect(interna.sequence).toBe("501");
    expect((r.cuerpo as { hash: string }).hash).toBe(Buffer.from(interna.hash()).toString("hex"));
    // La interna la firma la llave de la sorteadora; el sobre, la del Worker.
    const firmaInterna = (interna.signatures[0] as unknown as { signature: { value: Uint8Array } }).signature.value;
    expect(await verificarFirma(sorteadora.rawPublicKey(), firmaInterna, interna.hash())).toBe(true);
    // Los recursos son los de la simulación, y la inclusión, la de la red.
    expect(Number(interna.fee)).toBe(60_000 + 100);
    // Cuenta contra el organizador, no contra la sorteadora, y usa lo guardado para su sello.
    expect(usados(org.publicKey()).sorteos).toBe(1);
    expect(usados(sorteadora.publicKey()).sorteos).toBe(0);
    const reserva = cupos.exportar(true).reserva?.find((f) => f.hash === sello);
    expect(reserva?.usada).toBe((r.cuerpo as { hash: string }).hash);
    // Un sorteo nunca gasta sorteos oficiales: el sello gastó uno de tres.
    expect(cupos.quedan({ cuenta: org.publicKey() }, ahora).quedan).toBe(2);
  });

  it("la persona nunca firma: no se le pide nada a su cuenta", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const antes = red.lecturas;
    await p.sortear("1", FIRMA);
    // Se leyó solo la sorteadora (su secuencia).
    expect(red.lecturas - antes).toBe(1);
  });

  it("ata el sello a ese sorteo: respalda sus premios, y un gemelo con la misma lista y ronda sorteado después no queda atado", async () => {
    const org = admitida();
    const sello = await selloDelPortero(org, 1n);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200 });
    const enRed = { organizador: org.publicKey(), huellaLista: "ab".repeat(32), ronda: RONDA };
    expect(cupos.selloDelSorteo(CONTRATO, "1", enRed)).toBe(sello);
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    await p.sortear("2", FIRMA);
    expect(cupos.selloDelSorteo(CONTRATO, "2", enRed)).toBeNull();
  });

  it("cada sello del portero paga un solo sorteo: otro igual sellado por fuera da 403 no-es-nuestro por los dos caminos", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    const primero = await p.sortear("1", FIRMA);
    expect(primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    // Ya entró: el sello no tiene nada en el aire, y sigue siendo del 1.
    cupos.cerrar((primero.cuerpo as { hash: string }).hash, "ok", 50_000);
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    const firmado = armar({ contrato: CONTRATO, firmante: org, metodo: "draw", resourceFee: 60_000, raffleId: 2n });
    expect(await p.procesar(firmado.xdr)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(draws()).toHaveLength(1);
    expect(usados(org.publicKey()).sorteos).toBe(1);
  });

  it("la misma lista sellada dos veces por el portero para la misma ronda se sortea las dos veces, cada una con su sello", async () => {
    const org = admitida();
    const uno = await selloDelPortero(org, 1n);
    ahora += 1_000;
    const otra = armar({ contrato: CONTRATO, firmante: org, hashLista: LISTA, secuencia: "77" });
    expect((await p.procesar(otra.xdr)).estado).toBe(200);
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    red.alEsperar = () => red.cerrarLedger();
    for (const id of ["2", "1"]) {
      expect(await p.sortear(id, FIRMA), id).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
      await sor!.libre();
    }
    const enRed = { organizador: org.publicKey(), huellaLista: "ab".repeat(32), ronda: RONDA };
    expect(new Set([cupos.selloDelSorteo(CONTRATO, "1", enRed), cupos.selloDelSorteo(CONTRATO, "2", enRed)])).toEqual(new Set([uno, otra.hash]));
    expect(draws()).toHaveLength(2);
  });

  it("si su draw entró y falló, el mismo sorteo se puede volver a pedir: el sello sigue siendo suyo", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const primero = await p.sortear("1", FIRMA);
    await sor!.libre();
    cupos.cerrar((primero.cuerpo as { hash: string }).hash, "fallo", 50_000);
    red.cerrarLedger();
    ahora += 5_000;
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(2);
  });

  it("sin la tabla que ata los sellos, un sorteo sellado por el portero se sortea como siempre", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    sqlQueFallaEn(/sorteos_de_sellos/, sqlActual);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(1);
  });
});

describe("el draw que firma quien organiza, con otro del mismo sello en camino", () => {
  const firmado = (org: Keypair, secuencia: string) => armar({ contrato: CONTRATO, firmante: org, metodo: "draw", resourceFee: 60_000, raffleId: 1n, secuencia });

  it("recién mandado el primero, el segundo recibe ese mismo envío y no se paga otro", async () => {
    const org = admitida();
    const otra = admitida();
    await selloDelPortero(org, 1n);
    const a = firmado(org, "5");
    expect(await p.procesar(a.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: a.hash, status: "PENDING" } });
    // Otra firma de la misma cuenta, y la de otra cuenta del libro: el sello ya tiene su draw.
    for (const quien of [org, otra]) {
      expect(await p.procesar(firmado(quien, "6").xdr)).toMatchObject({ estado: 200, cuerpo: { hash: a.hash, status: "DUPLICATE", estado: "enviado" } });
    }
    expect(draws()).toHaveLength(1);
    expect(usados(otra.publicKey()).sorteos).toBe(0);
  });

  it("varias cuentas a la vez, que simulan bien todas: se paga uno solo", async () => {
    const otras = [admitida(), admitida(), admitida()];
    await selloDelPortero(admitida(), 1n);
    red.retraso = 5;
    const rs = await Promise.all(otras.map((k) => p.procesar(firmado(k, "5").xdr)));
    expect(rs.map((x) => x.estado)).toEqual([200, 200, 200]);
    expect(new Set(rs.map((x) => x.cuerpo.hash)).size).toBe(1);
    expect(draws()).toHaveLength(1);
  });

  it("quien organiza no espera de más: pasados unos segundos sin que entre el del servidor, se paga el que firmó ella", async () => {
    const org = admitida();
    const otra = admitida();
    await selloDelPortero(org, 1n);
    const delServidor = await p.sortear("1", FIRMA);
    await sor!.libre();
    const hash = (delServidor.cuerpo as { hash: string }).hash;
    const suyo = firmado(org, "6");
    ahora = Number(cupos.buscar(hash)?.creado) + ESPERA_DEL_MISMO_SORTEO_MS - 1;
    expect(await p.procesar(suyo.xdr)).toMatchObject({ estado: 200, cuerpo: { hash, status: "DUPLICATE" } });
    ahora += 1;
    // A otra cuenta la sigue frenando, porque el primero todavía puede entrar.
    expect(await p.procesar(firmado(otra, "6").xdr)).toMatchObject({ estado: 200, cuerpo: { hash, status: "DUPLICATE" } });
    expect(await p.procesar(suyo.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: suyo.hash, status: "PENDING" } });
    expect(draws()).toHaveLength(2);
  });

  it("el draw que mandó otra cuenta no frena a quien organiza", async () => {
    const org = admitida();
    const otra = admitida();
    await selloDelPortero(org, 1n);
    expect((await p.procesar(firmado(otra, "5").xdr)).estado).toBe(200);
    const suyo = firmado(org, "6");
    expect(await p.procesar(suyo.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: suyo.hash, status: "PENDING" } });
  });

  it("si el primero de otra cuenta venció sin entrar, el siguiente se paga: nadie espera a que la alarma lo cierre", async () => {
    const otra = admitida();
    await selloDelPortero(admitida(), 1n);
    const a = firmado(otra, "5");
    expect((await p.procesar(a.xdr)).estado).toBe(200);
    ahora = (Number(cupos.buscar(a.hash)?.vence) + 1) * 1000;
    const b = armar({ contrato: CONTRATO, firmante: otra, metodo: "draw", resourceFee: 60_000, raffleId: 1n, secuencia: "6", ventanaS: 440 });
    expect(await p.procesar(b.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: b.hash, status: "PENDING" } });
    expect(draws()).toHaveLength(2);
  });
});

describe("qué draw se anota para un sello", () => {
  const LIM = { maxSellos: 100, maxSorteos: 100, topeGeneral: 1_500_000_000, reservaSorteo: 82_000 };
  const draw = (sello: string, hash: string) => ({ hash, cuenta: "GX", metodo: "draw" as const, estimado: 1000, vence: Math.floor(ahora / 1000) + 240, selloHash: sello });

  it("un segundo draw no le quita el lugar al que ya entró, y al devolverse el sello sigue sabiendo cuál se pagó", async () => {
    const sello = await selloDelPortero(admitida(), 1n);
    const [d1, d2] = ["1".repeat(64), "2".repeat(64)];
    expect(cupos.reservar(draw(sello, d1), ahora, LIM).ok).toBe(true);
    for (const estado of ["en el aire", "ok"]) {
      if (estado === "ok") cupos.cerrar(d1, "ok", 1000);
      expect(cupos.reservar(draw(sello, d2), ahora, LIM).ok).toBe(true);
      cupos.devolver(d2, ahora);
      expect(cupos.sorteoDelSello(sello), estado).toMatchObject({ hash: d1 });
    }
  });

  it("uno devuelto o que falló sí le deja el lugar al siguiente", async () => {
    const sello = await selloDelPortero(admitida(), 1n);
    const [d1, d2, d3] = ["1".repeat(64), "2".repeat(64), "3".repeat(64)];
    cupos.reservar(draw(sello, d1), ahora, LIM);
    cupos.devolver(d1, ahora);
    cupos.reservar(draw(sello, d2), ahora, LIM);
    expect(cupos.sorteoDelSello(sello)).toMatchObject({ hash: d2 });
    cupos.cerrar(d2, "fallo", 1000);
    cupos.reservar(draw(sello, d3), ahora, LIM);
    expect(cupos.sorteoDelSello(sello)).toMatchObject({ hash: d3 });
  });
});

describe("POST /v1/sorteo: lo que no se paga", () => {
  it("con el organizador fuera del libro, 403 no-es-nuestro, sin simular el draw ni reservar", async () => {
    const ajena = Keypair.random();
    red.sorteos.set(3n, { organizador: ajena.publicKey(), lista: LISTA, ronda: RONDA });
    expect(await p.sortear("3", FIRMA)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(red.simulados).not.toContain("draw");
    expect(red.enviados).toHaveLength(0);
    expect(usados(ajena.publicKey()).sorteos).toBe(0);
  });

  it("del libro pero sellado por fuera (Freighter): sin fila en sellos_portero, 403", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    // Otro sorteo del mismo organizador, con otra lista, que el portero no pagó.
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: new Uint8Array(32).fill(1), ronda: RONDA });
    expect(await p.sortear("2", FIRMA)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    // Con la misma lista y otra ronda, tampoco.
    red.sorteos.set(4n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA + 1 });
    expect(await p.sortear("4", FIRMA)).toMatchObject({ estado: 403 });
    expect(draws()).toHaveLength(0);
  });

  it("un sorteo que no existe es 403 y no se reserva nada", async () => {
    expect(await p.sortear("77", FIRMA)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(red.enviados).toHaveLength(0);
  });

  it("una firma que no pasa la simulación da 400 fallaria y nada reservado", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    expect(await p.sortear("1", FIRMA_MALA)).toMatchObject({ estado: 400, cuerpo: { motivo: "fallaria" } });
    expect(draws()).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw")).toHaveLength(0);
  });

  it("la ronda que la red todavía no alcanzó (RoundNotReady) da 409 ronda-no-lista para reintentar, no 400 fallaria", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const simular = red.simular.bind(red);
    red.simular = async (x) => (invocacion(x).metodo === "draw" ? { ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #7)", codigoContrato: 7 } : simular(x));
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 409, cuerpo: { motivo: "ronda-no-lista", reintentarEn: ahora + 5000 } });
    expect(draws()).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
  });

  it("el cuerpo mal escrito da 400 cuerpo, sin leer la red", async () => {
    for (const [s, f] of [
      ["", FIRMA],
      ["-1", FIRMA],
      ["1.5", FIRMA],
      ["18446744073709551616", FIRMA],
      ["1", "03".repeat(48)],
      ["1", "zz".repeat(96)],
    ] as const) {
      expect(await p.sortear(s, f), `${s} ${f.length}`).toMatchObject({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    }
    expect(red.simulados).toHaveLength(0);
  });

  it("sin la red para leer el sorteo, 502 y nada reservado", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.lecturaCaida = true;
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(draws()).toHaveLength(0);
  });
});

describe("POST /v1/sorteo: ya sorteado y repetido", () => {
  it("AlreadyDrawn da {ya:true}: leído de get_raffle o de la simulación, sin mandar nada", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.sorteos.set(1n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA, estado: "Drawn" });
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { ya: true } });
    expect(red.simulados).not.toContain("draw");
    // Se sorteó entre leer y simular: la simulación dice AlreadyDrawn.
    red.sorteos.set(1n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    const simular = red.simular.bind(red);
    red.simular = async (x) => (invocacion(x).metodo === "draw" ? { ok: false, motivo: "fallaria", detalle: "HostError: Error(Contract, #2)", codigoContrato: CODIGO_YA_SORTEADO } : simular(x));
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { ya: true } });
    expect(draws()).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
  });

  it("pedido otra vez mientras va en camino: el mismo hash, sin mandar otro ni contar otro", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const a = await p.sortear("1", FIRMA);
    await sor!.libre();
    const b = await p.sortear("1", FIRMA);
    expect(b).toEqual({ estado: 200, cuerpo: { hash: (a.cuerpo as { hash: string }).hash, status: "DUPLICATE", estado: "enviado" } });
    expect(draws()).toHaveLength(1);
    expect(usados(org.publicKey()).sorteos).toBe(1);
  });

  it("un error interno antes de mandar lo dice y devuelve lo reservado", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    romperSobre = true;
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 500, cuerpo: { motivo: "interno", detalle: "sin-mandar" } });
    expect(draws()).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw").map((f) => f.estado)).toEqual(["devuelto"]);
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    // Con la llave de vuelta el mismo sorteo sale: no quedó nada reservado ni atado.
    romperSobre = false;
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it("el envío propio que la red ya tenía se contesta pendiente: es de este pedido y la red lo tiene", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = [{ status: "DUPLICATE" }];
    const abrir = trabarLaEspera();
    const r = await p.sortear("1", FIRMA);
    expect(r).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(r.cuerpo.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw").map((f) => f.estado)).toEqual(["enviado"]);
    expect(sor!.ocupada()?.sorteo).toBe("1");
    // El registro sigue con lo que contestó la red.
    expect(registros("enviado").some((x) => x.red === "DUPLICATE")).toBe(true);
    abrir();
  });

  it("el repetido de un envío que se cortó dice reservado: no se sabe si la red lo tiene", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = ["corte"];
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    const b = await p.sortear("1", FIRMA);
    expect(b).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "reservado" } });
    expect(b.cuerpo.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(draws()).toHaveLength(1);
  });

  it("dos pedidos del mismo sorteo a la vez comparten el trabajo y reciben la misma respuesta", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.retraso = 5;
    red.simulados = [];
    const [a, b] = await Promise.all([p.sortear("1", FIRMA), p.sortear("1", FIRMA.toUpperCase())]);
    expect(a).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(b).toEqual(a);
    expect(red.simulados.filter((m) => m === "get_raffle")).toHaveLength(1);
    expect(red.simulados.filter((m) => m === "draw")).toHaveLength(1);
    expect(draws()).toHaveLength(1);
    expect(usados(org.publicKey()).sorteos).toBe(1);
  });

  it("con otra firma no se suma al trabajo de la buena: la que no pasa da 400 y la buena sale", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.retraso = 5;
    const [buena, mala] = await Promise.all([p.sortear("1", FIRMA), p.sortear("1", FIRMA_MALA)]);
    expect(buena).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(mala).toMatchObject({ estado: 400, cuerpo: { motivo: "fallaria" } });
    expect(draws()).toHaveLength(1);
  });

  it("un trabajo que contesta sin mandar no queda guardado: el pedido siguiente vuelve a mirar", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.simulados = [];
    expect(await p.sortear("1", FIRMA_MALA)).toMatchObject({ estado: 400 });
    expect(await p.sortear("1", FIRMA_MALA)).toMatchObject({ estado: 400 });
    expect(red.simulados.filter((m) => m === "draw")).toHaveLength(2);
  });

  it("si la red lo rechazó, se puede volver a pedir; cuando entró, la red dice que ya está", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = [{ status: "ERROR", codigo: "txFeeBumpInnerFailed/txInsufficientBalance" }];
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(usados(org.publicKey()).sorteos).toBe(0);
    await sor!.libre();
    const ok = await p.sortear("1", FIRMA);
    expect(ok).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    cupos.cerrar((ok.cuerpo as { hash: string }).hash, "ok", 54_000);
    red.sorteos.set(1n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA, estado: "Drawn" });
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { ya: true } });
    expect(draws()).toHaveLength(2);
  });

  it("lo guardado del sello que tomó otro sorteo ya cerrado (antes de prender la bandera) no frena el suyo: manda la red", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    // Un draw de la misma cuenta, mandado sin la regla, se quedó con lo guardado de este sello y entró.
    cupos.reservar({ hash: "e".repeat(64), cuenta: org.publicKey(), metodo: "draw", estimado: 1000, vence: Math.floor(ahora / 1000) + 240 }, ahora, { maxSellos: 100, maxSorteos: 100, topeGeneral: 150_000_000, reservaSorteo: 82_000 });
    cupos.cerrar("e".repeat(64), "ok", 1000);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(1);
  });
});

describe("POST /v1/sorteo: las secuencias de la sorteadora", () => {
  it("dos sorteos a la vez: uno sale y el otro recibe ocupado sin mandar nada. Al soltarse, el otro sale con la secuencia que sigue", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    // Desde acá, la red acepta una sola pendiente por cuenta, y el ledger no cierra hasta que la prueba lo diga.
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    const antes = red.lecturas;
    red.retraso = 5;
    const rs = await Promise.all([p.sortear("1", FIRMA), p.sortear("2", FIRMA)]);
    const salio = rs.findIndex((x) => x.estado === 200);
    const otro = salio === 0 ? 1 : 0;
    expect(rs[salio]).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(rs[otro]).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(draws()).toHaveLength(1);
    expect(red.rechazos).toEqual([]);
    red.retraso = 0;
    abrir();
    red.cerrarLedger();
    await sor!.libre();
    expect(await p.sortear(String(otro + 1), FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(red.rechazos).toEqual([]);
    expect(secuenciasDeLosDraw()).toEqual(["501", "502"]);
    expect(red.lecturas - antes).toBe(1);
  });

  it("la respuesta sale con el hash sin esperar a que entre: lo que se retiene es la cola", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.unaPorCuenta = true;
    // El ledger no cierra hasta que la prueba lo diga: igual el pedido contesta.
    let soltar: () => void = () => {};
    const trabada = new Promise<void>((res) => (soltar = res));
    red.alEsperar = () => trabada;
    const r = await p.sortear("1", FIRMA);
    expect(r).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    soltar();
  });

  it("si el primero no entra en el plazo, el siguiente relee la cuenta; con la misma secuencia la red dice txInsufficientFee y llega como red ocupada, no como fondo", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    red.consultas = 0;
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    // El ledger no cerró en las diez esperas: la sorteadora se suelta, olvida la secuencia y la relee (la red todavía dice 500).
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    expect(red.consultas).toBe(10);
    expect(registros("sorteo-sin-confirmar")).toHaveLength(1);
    const antes = red.lecturas;
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(red.lecturas - antes).toBe(1);
    expect(red.rechazos).toEqual(["txInsufficientFee"]);
    // No se pagó nada: el sorteo del mes vuelve.
    expect(usados(b.publicKey()).sorteos).toBe(0);
    // Cierra el ledger: el reintento sale con la secuencia que sigue.
    red.cerrarLedger();
    await sor!.libre();
    const ok = await p.sortear("2", FIRMA);
    expect(ok).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect((TransactionBuilder.fromXDR(draws().at(-1) as string, Networks.TESTNET) as FeeBumpTransaction).innerTransaction.sequence).toBe("502");
  });

  it("TRY_AGAIN_LATER y txInsufficientFee de la sorteadora son red ocupada (502), que el sitio reintenta; solo la falta de saldo es fondo", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = [{ status: "TRY_AGAIN_LATER" }];
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    await sor!.libre();
    red.envios = [{ status: "ERROR", codigo: "txInsufficientFee" }];
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    await sor!.libre();
    red.envios = [{ status: "ERROR", codigo: "txFeeBumpInnerFailed/txInsufficientFee" }];
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    await sor!.libre();
    red.envios = [{ status: "ERROR", codigo: "txInsufficientBalance" }];
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(usados(org.publicKey()).sorteos).toBe(0);
  });

  it("con una secuencia vieja relee la cuenta y reintenta una vez; lo del primer intento vuelve", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = [{ status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" }];
    // Alguien usó la sorteadora por fuera: la red ya va en 700.
    const leer = red.leerCuenta.bind(red);
    let vuelta = 0;
    red.leerCuenta = async (g) => {
      const c = await leer(g);
      return g === sorteadora.publicKey() && c ? { ...c, secuencia: vuelta++ === 0 ? "500" : "700" } : c;
    };
    const r = await p.sortear("1", FIRMA);
    expect(r).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const secuencias = draws().map((x) => (TransactionBuilder.fromXDR(x, Networks.TESTNET) as FeeBumpTransaction).innerTransaction.sequence);
    expect(secuencias).toEqual(["501", "701"]);
    expect(usados(org.publicKey()).sorteos).toBe(1);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw").map((f) => f.estado)).toEqual(expect.arrayContaining(["devuelto", "enviado"]));
  });

  it("si la secuencia sigue vieja después de releer, 502 y no cuenta nada", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.envios = [
      { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" },
      { status: "ERROR", codigo: "txBadSeq" },
    ];
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(draws()).toHaveLength(2);
    expect(usados(org.publicKey()).sorteos).toBe(0);
  });

  it("después de un corte al mandar, la próxima vez vuelve a leer la secuencia", async () => {
    const a = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(a, 2n, new Uint8Array(32).fill(2));
    red.envios = ["corte"];
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 502 });
    await sor!.libre();
    const antes = red.lecturas;
    await p.sortear("2", FIRMA);
    expect(red.lecturas - antes).toBe(1);
  });

  it("sin la cuenta sorteadora en la red, 503 fondo", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.cuentas.delete(sorteadora.publicKey());
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(draws()).toHaveLength(0);
  });
});

describe("POST /v1/sorteo: un sorteo a la vez", () => {
  it("otro sorteo recibe ocupado en cuanto llega, sin leer ni simular", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(sor!.ocupada()?.sorteo).toBe("1");
    red.simulados = [];
    const lecturas = red.lecturas;
    // El sorteo 2 no existe: sin el corte inicial este pedido lee la red y recibe no-es-nuestro.
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados).toEqual([]);
    expect(red.lecturas).toBe(lecturas);
    expect(draws()).toHaveLength(1);
    const ocupados = registros("sorteo-ocupado");
    expect(ocupados).toHaveLength(1);
    expect(typeof ocupados[0]?.desdeMs).toBe("number");
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  it("ocupado de otro sorteo gana a tarde, antes de leer y simular", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const simular = red.simular.bind(red);
    red.simular = async (x) => {
      const sim = await simular(x);
      if (invocacion(x).metodo === "draw") ahora += 10_000;
      return sim;
    };
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(registros("sorteo-tarde")).toHaveLength(0);
    expect(registros("sorteo-ocupado")).toHaveLength(1);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  it("el mismo sorteo no se corta: con otra firma recibe el repetido", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    const primero = await p.sortear("1", FIRMA);
    expect(primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const repetido = await p.sortear("1", FIRMA_MALA);
    expect(repetido.estado).toBe(200);
    expect(repetido.cuerpo.status).toBe("DUPLICATE");
    expect(repetido.cuerpo.hash).toBe(primero.cuerpo.hash);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  /**
   * El sorteo `id` toma la sorteadora y se queda mandando: su envío no contesta hasta que la prueba lo suelte. Devuelve su
   * respuesta, todavía sin cumplirse, y cómo soltar el envío.
   */
  async function quedaMandando(id: string): Promise<{ respuesta: Promise<Respuesta>; soltar: () => void }> {
    const enviar = red.enviar.bind(red);
    let soltar: () => void = () => {};
    const freno = new Promise<void>((res) => (soltar = res));
    let llamadas = 0;
    red.enviar = async (x) => {
      llamadas++;
      await freno;
      return enviar(x);
    };
    const respuesta = p.sortear(id, FIRMA);
    await vi.waitFor(() => expect(llamadas).toBe(1));
    expect(sor!.ocupada()?.sorteo).toBe(id);
    return { respuesta, soltar };
  }

  it("un sorteo que el servicio ya mandó no recibe ocupado con la sorteadora en otro: recibe su repetido y no se manda nada", async () => {
    const a = admitida();
    const b = admitida();
    const c = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    await selloDelPortero(c, 3n, new Uint8Array(32).fill(3));
    red.unaPorCuenta = true;
    // El 1 sale y la espera termina sin que entre: la sorteadora queda libre con su envío todavía pendiente en la red.
    const primero = await p.sortear("1", FIRMA);
    expect(primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    expect(registros("sorteo-sin-confirmar")).toHaveLength(1);
    const segundo = await quedaMandando("2");
    const simulados = red.simulados.length;
    const lecturas = red.lecturas;
    // Pedido otra vez con la sorteadora en el 2, el 1 recibe lo de siempre: el mismo envío, del libro.
    const hash = (primero.cuerpo as { hash: string }).hash;
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { hash, status: "DUPLICATE", estado: "enviado" } });
    expect(red.simulados.slice(simulados)).toEqual(["get_raffle"]);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    // Un sorteo que el servicio nunca pidió sigue recibiendo ocupado en el acto, sin leer ni simular.
    expect(await p.sortear("3", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados.slice(simulados)).toEqual(["get_raffle"]);
    expect(red.lecturas).toBe(lecturas);
    expect(registros("sorteo-ocupado")).toHaveLength(1);
    segundo.soltar();
    // El 2 salió con la misma secuencia que el envío pendiente del 1: la red no lo toma y no se paga nada.
    expect(await segundo.respuesta).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(usados(b.publicKey()).sorteos).toBe(0);
    expect(usados(c.publicKey()).sorteos).toBe(0);
    expect(draws()).toHaveLength(2);
    await sor!.libre();
  });

  it("un sorteo que el servicio ya mandó y entró recibe ya con la sorteadora en otro", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    red.alEsperar = () => red.cerrarLedger();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    red.sorteos.set(1n, { organizador: a.publicKey(), lista: LISTA, ronda: RONDA, estado: "Drawn" });
    red.alEsperar = () => {};
    const segundo = await quedaMandando("2");
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { ya: true } });
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    expect(draws()).toHaveLength(1);
    segundo.soltar();
    expect(await segundo.respuesta).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
  });

  it("sin la tabla que ata los sorteos a sus sellos no se sabe qué pidió: sin ocupado temprano, decide la segunda mirada", async () => {
    cupos = new Cupos(sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sorteos_de_sellos/));
    p = new Portero(cfgActual, cupos, red, await firmanteDelPortero(), patrocinadora.publicKey(), () => ahora, () => {}, registrarActual, null, sor);
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    red.simulados = [];
    // Lee y simula como antes del ocupado temprano, y la segunda mirada contesta ocupado sin reservar, firmar ni mandar nada.
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados).toEqual(["get_raffle", "draw"]);
    expect(draws()).toHaveLength(1);
    expect(usados(b.publicKey()).sorteos).toBe(0);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  /**
   * El servicio manda el sorteo 2 y al atarlo a su sello la base falla: queda conocido y sin atar en `sorteos_de_sellos`. Su envío
   * no entra: queda pendiente en la red y la sorteadora, libre. Devuelve el hash del envío del 2.
   */
  async function sinAtarEnCamino(): Promise<string> {
    const org = admitida();
    await selloDelPortero(org, 2n);
    red.unaPorCuenta = true;
    red.alEsperar = () => {};
    const exec = sqlActual.exec;
    sqlActual.exec = (consulta, ...enlaces) => {
      if (/INTO sorteos_de_sellos/.test(consulta)) throw new Error("SQLITE_FULL");
      return exec(consulta, ...enlaces);
    };
    const envio = await p.sortear("2", FIRMA);
    sqlActual.exec = exec;
    expect(envio).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    expect(cupos.selloDelSorteo(CONTRATO, "2", { organizador: org.publicKey(), huellaLista: "ab".repeat(32), ronda: RONDA })).toBeNull();
    expect(draws()).toHaveLength(1);
    return (envio.cuerpo as { hash: string }).hash;
  }

  it("el sorteo que el servicio mandó y no pudo atar a su sello no recibe ocupado con la sorteadora en otro: recibe su mismo envío", async () => {
    const hash = await sinAtarEnCamino();
    await selloDelPortero(admitida(), 3n, new Uint8Array(32).fill(3));
    const tercero = await quedaMandando("3");
    const simulados = red.simulados.length;
    const lecturas = red.lecturas;
    // Pedido otra vez con la sorteadora en el 3, el 2 recibe lo de siempre: el mismo envío, del libro, sin mandar nada.
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 200, cuerpo: { hash, status: "DUPLICATE", estado: "enviado" } });
    expect(red.simulados.slice(simulados)).toEqual(["get_raffle"]);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    // Un sorteo que el servicio nunca vio sigue recibiendo ocupado en el acto: cero lecturas y cero simulaciones.
    expect(await p.sortear("9", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados.slice(simulados)).toEqual(["get_raffle"]);
    expect(red.lecturas).toBe(lecturas);
    expect(registros("sorteo-ocupado")).toHaveLength(1);
    tercero.soltar();
    // El 3 salió con la secuencia del envío pendiente del 2: la red no lo toma y no se paga nada.
    expect(await tercero.respuesta).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(draws()).toHaveLength(2);
    await sor!.libre();
  });

  it("uno sin atar que ya entró recibe ya con la sorteadora en otro, sin mandar nada", async () => {
    await sinAtarEnCamino();
    red.cerrarLedger();
    const org = red.sorteos.get(2n)!.organizador;
    red.sorteos.set(2n, { organizador: org, lista: LISTA, ronda: RONDA, estado: "Drawn" });
    await selloDelPortero(admitida(), 3n, new Uint8Array(32).fill(3));
    const tercero = await quedaMandando("3");
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 200, cuerpo: { ya: true } });
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    tercero.soltar();
    expect(await tercero.respuesta).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(2);
    await sor!.libre();
  });

  it("después de reiniciar el objeto, uno sin atar sigue siendo conocido: está en la base", async () => {
    const hash = await sinAtarEnCamino();
    await selloDelPortero(admitida(), 3n, new Uint8Array(32).fill(3));
    // Otro objeto sobre la misma base, con cupos y sorteadora nuevos: lo que vivía en la memoria no sigue.
    cupos = new Cupos(sqlActual);
    const o = await otroObjeto();
    p = o.p;
    sor = o.sor;
    const tercero = await quedaMandando("3");
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 200, cuerpo: { hash, status: "DUPLICATE", estado: "enviado" } });
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    tercero.soltar();
    expect(await tercero.respuesta).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    await sor!.libre();
  });

  it("con SOLO_SELLOS_PORTERO prendida, el draw que manda quien organiza se conoce: con la sorteadora en otro recibe su repetido y ningún ocupado", async () => {
    // Prendida es como corre la red principal: el draw de quien organiza entra por el camino de siempre y el servicio lo anota.
    expect(cfgActual.soloSellosDelPortero).toBe(true);
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    const t = armar({ contrato: CONTRATO, firmante: a, metodo: "draw", resourceFee: 60_000, raffleId: 1n });
    expect(await p.procesar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash } });
    expect(cupos.sorteoConocido(CONTRATO, "1")).toBe(true);
    const segundo = await quedaMandando("2");
    const simulados = red.simulados.length;
    // El 1 lo mandó quien organiza, no la sorteadora: igual recibe lo de siempre, el mismo envío del libro, y no ocupado.
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { hash: t.hash, status: "DUPLICATE", estado: "enviado" } });
    expect(red.simulados.slice(simulados)).toEqual(["get_raffle"]);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    segundo.soltar();
    expect(await segundo.respuesta).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
  });

  it("con SOLO_SELLOS_PORTERO en 0 el draw de quien organiza no se anota: con la sorteadora en otro, ese sorteo recibe ocupado", async () => {
    // Es el caso aceptado: sin la regla no se lee de qué sorteo es el draw, así que el servicio no lo conoce. El sitio sigue
    // entonces por el camino de siempre, que simula antes de firmar.
    await montar({ SOLO_SELLOS_PORTERO: "0" });
    expect(cfgActual.soloSellosDelPortero).toBe(false);
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    const t = armar({ contrato: CONTRATO, firmante: a, metodo: "draw", resourceFee: 60_000, raffleId: 1n });
    expect(await p.procesar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash } });
    expect(cupos.sorteoConocido(CONTRATO, "1")).toBe(false);
    const segundo = await quedaMandando("2");
    const simulados = red.simulados.length;
    const lecturas = red.lecturas;
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados.slice(simulados)).toEqual([]);
    expect(red.lecturas).toBe(lecturas);
    expect(registros("sorteo-ocupado")).toHaveLength(1);
    segundo.soltar();
    expect(await segundo.respuesta).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
  });

  it("sin la tabla de los sorteos conocidos no se sabe qué reservó: sin ocupado temprano, decide la segunda mirada", async () => {
    cupos = new Cupos(sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sorteos_conocidos/));
    p = new Portero(cfgActual, cupos, red, await firmanteDelPortero(), patrocinadora.publicKey(), () => ahora, () => {}, registrarActual, null, sor);
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    // El sorteo sale igual: anotarlo no lo hace fallar, y queda en el registro sin el número del sorteo.
    const primero = await p.sortear("1", FIRMA);
    expect(primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(registros("error-interno")).toEqual([{ evento: "error-interno", donde: "anotar-sorteo", hash: (primero.cuerpo as { hash: string }).hash.slice(0, 8) }]);
    red.simulados = [];
    // Lee y simula como antes del ocupado temprano, y la segunda mirada contesta ocupado sin reservar, firmar ni mandar nada.
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados).toEqual(["get_raffle", "draw"]);
    expect(draws()).toHaveLength(1);
    expect(usados(b.publicKey()).sorteos).toBe(0);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  it("si anotar un sorteo falla, desde ahí uno que no se encuentra no recibe el ocupado temprano: decide la segunda mirada", async () => {
    cupos = new Cupos(sqlQueFallaEn(/INSERT OR IGNORE INTO sorteos_conocidos/));
    p = new Portero(cfgActual, cupos, red, await firmanteDelPortero(), patrocinadora.publicKey(), () => ahora, () => {}, registrarActual, null, sor);
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(registros("error-interno").map((x) => x.donde)).toEqual(["anotar-sorteo"]);
    red.simulados = [];
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(red.simulados).toEqual(["get_raffle", "draw"]);
    expect(draws()).toHaveLength(1);
    expect(usados(b.publicKey()).sorteos).toBe(0);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
  });

  it("cinco sorteos distintos a la vez: uno sale y cuatro reciben ocupado, sin reservar, firmar ni mandar nada", async () => {
    const cuentas = [admitida(), admitida(), admitida(), admitida(), admitida()];
    for (const [i, c] of cuentas.entries()) await selloDelPortero(c, BigInt(i + 1), new Uint8Array(32).fill(i + 10));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    red.retraso = 5;
    red.simulados = [];
    firmasSorteadora = 0;
    const antes = red.lecturas;
    const rs = await Promise.all(cuentas.map((_, i) => p.sortear(String(i + 1), FIRMA)));
    const salieron = rs.filter((x) => x.estado === 200);
    expect(salieron).toHaveLength(1);
    expect(salieron[0]).toMatchObject({ cuerpo: { status: "PENDING" } });
    expect(rs.filter((x) => x.estado !== 200)).toEqual(Array.from({ length: 4 }, () => ({ estado: 503, cuerpo: { motivo: "ocupado" } })));
    expect(draws()).toHaveLength(1);
    expect(firmasSorteadora).toBe(1);
    expect(red.lecturas - antes).toBe(1);
    expect(red.simulados.filter((m) => m === "draw")).toHaveLength(5);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw")).toHaveLength(1);
    expect(cuentas.reduce((suma, c) => suma + usados(c.publicKey()).sorteos, 0)).toBe(1);
    const ocupados = registros("sorteo-ocupado");
    expect(ocupados).toHaveLength(4);
    for (const o of ocupados) expect(typeof o.desdeMs).toBe("number");
    for (const l of lineas) expect(l).not.toMatch(/\b[GC][A-Z2-7]{55}\b/);
    // Cuando entra el envío, uno de los rechazados vuelve a pedir y sale con la secuencia que sigue, sin rechazos de la red.
    red.retraso = 0;
    abrir();
    red.cerrarLedger();
    await sor!.libre();
    const otro = rs.findIndex((x) => x.estado !== 200);
    expect(await p.sortear(String(otro + 1), FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(secuenciasDeLosDraw().at(-1)).toBe("502");
    expect(red.rechazos).toEqual([]);
  });

  it("un pedido igual mientras la sorteadora espera que entre recibe el mismo envío, sin tocar la red", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    const a = await p.sortear("1", FIRMA);
    expect(a).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const simulados = red.simulados.length;
    const lecturas = red.lecturas;
    const b = await p.sortear("1", FIRMA);
    expect(b).toEqual(a);
    expect(red.simulados).toHaveLength(simulados);
    expect(red.lecturas).toBe(lecturas);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
    // Ya cerrado el trabajo, el pedido mira el libro: es un draw de ese sello que dejó otro pedido.
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { hash: (a.cuerpo as { hash: string }).hash, status: "DUPLICATE", estado: "enviado" } });
    expect(draws()).toHaveLength(1);
  });

  it("la ocupación termina cuando el envío entra, y el sorteo siguiente sale con la secuencia que sigue", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    red.consultas = 0;
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(sor!.ocupada()).toEqual({ sorteo: "1", desde: ahora });
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    expect(draws()).toHaveLength(1);
    abrir();
    red.cerrarLedger();
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    expect(red.consultas).toBe(1);
    expect(await p.sortear("2", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(secuenciasDeLosDraw()).toEqual(["501", "502"]);
    expect(red.rechazos).toEqual([]);
  });

  it("un trabajo que lanza después de reservar no deja ocupada la sorteadora ni trabado el sorteo", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    const enviar = red.enviar.bind(red);
    let vez = 0;
    red.enviar = async (x) => {
      if (vez++ === 0) throw new TypeError("roto");
      return enviar(x);
    };
    const rs = await Promise.allSettled([p.sortear("1", FIRMA), p.sortear("1", FIRMA)]);
    for (const x of rs) {
      expect(x.status).toBe("rejected");
      expect((x as PromiseRejectedResult).reason).toBeInstanceOf(TypeError);
    }
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    expect(await p.sortear("2", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    // Lo reservado del primero sigue ahí para la alarma: un pedido igual recibe ese repetido.
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "reservado" } });
    expect(usados(a.publicKey()).sorteos).toBe(1);
  });

  it("un trabajo que lanza antes de reservar tampoco deja nada", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const firmar = sor!.firmar.bind(sor!);
    let vez = 0;
    sor!.firmar = async (tx) => {
      if (vez++ === 0) throw new Error("llave");
      return firmar(tx);
    };
    await expect(p.sortear("1", FIRMA)).rejects.toThrow("llave");
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    expect(usados(org.publicKey()).sorteos).toBe(0);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(usados(org.publicKey()).sorteos).toBe(1);
  });

  it("el objeto que se reinicia en plena espera degrada seguro: la red rechaza la secuencia repetida y nada se manda dos veces", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    const primero = await p.sortear("1", FIRMA);
    expect(primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const o = await otroObjeto();
    // El objeto nuevo no sabe que hay una pendiente: lee la secuencia de la red (500), arma la 501 y la red la rechaza.
    expect(await o.p.sortear("2", FIRMA)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(red.rechazos).toEqual(["txInsufficientFee"]);
    expect(usados(b.publicKey()).sorteos).toBe(0);
    // Y el mismo sorteo, pedido al objeto nuevo, recibe el repetido del libro, aunque el rechazo todavía no haya soltado la
    // sorteadora: el servicio ya pidió ese sorteo, así que no le toca el ocupado temprano.
    const repetido = { estado: 200, cuerpo: { hash: (primero.cuerpo as { hash: string }).hash, status: "DUPLICATE", estado: "enviado" } };
    expect(o.sor.ocupada()?.sorteo).toBe("2");
    expect(await o.p.sortear("1", FIRMA)).toEqual(repetido);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    await o.sor.libre();
    // Ya libre, lo mismo.
    expect(await o.p.sortear("1", FIRMA)).toEqual(repetido);
    abrir();
  });

  it("después de un corte al mandar, la sorteadora espera ese envío: el siguiente sorteo recibe ocupado y no manda con la misma secuencia", async () => {
    const a = admitida();
    const b = admitida();
    await selloDelPortero(a, 1n);
    await selloDelPortero(b, 2n, new Uint8Array(32).fill(2));
    red.envios = ["corte"];
    const abrir = trabarLaEspera();
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(sor!.ocupada()).toEqual({ sorteo: "1", desde: ahora });
    expect(draws()).toHaveLength(1);
    expect(await p.sortear("2", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "ocupado" } });
    // El mismo sorteo no recibe ocupado: el libro tiene su fila reservada y ahí no hay nada que mandar otra vez.
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "reservado" } });
    expect(draws()).toHaveLength(1);
    abrir();
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    // Pasado el plazo sin que el envío aparezca, la secuencia se relee de la red.
    const antes = red.lecturas;
    expect(await p.sortear("2", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(red.lecturas - antes).toBe(1);
  });

  it("un pedido que llega tarde a la admisión no toma la sorteadora: tarde, sin reservar ni mandar nada", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const simular = red.simular.bind(red);
    red.simular = async (x) => {
      const sim = await simular(x);
      if (invocacion(x).metodo === "draw") ahora += 10_000;
      return sim;
    };
    const lecturasAntes = red.lecturas;
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "tarde" } });
    expect(draws()).toHaveLength(0);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw")).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
    // La mirada de la admisión corta antes de tomar la sorteadora: no se lee su secuencia ni se la firma. La de adentro, que
    // llega después de firmar, no alcanza para estas dos afirmaciones.
    expect(red.lecturas).toBe(lecturasAntes);
    expect(firmasSorteadora).toBe(0);
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    const tardes = registros("sorteo-tarde");
    expect(tardes).toHaveLength(1);
    expect(typeof tardes[0]?.edadMs).toBe("number");
    expect(tardes[0]?.edadMs as number).toBeGreaterThan(9_000);
    for (const l of lineas) expect(l).not.toMatch(/\b[GC][A-Z2-7]{55}\b/);
  });

  it("un pedido que se pone viejo adentro, mientras lee la secuencia, tampoco se manda", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const leer = red.leerCuenta.bind(red);
    red.leerCuenta = async (g) => {
      if (g === sorteadora.publicKey()) ahora += 10_000;
      return leer(g);
    };
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 503, cuerpo: { motivo: "tarde" } });
    expect(draws()).toHaveLength(0);
    expect(cupos.exportar(true).uso?.filter((f) => f.metodo === "draw")).toHaveLength(0);
    expect(usados(org.publicKey()).sorteos).toBe(0);
    await sor!.libre();
    expect(sor!.ocupada()).toBeNull();
    expect(registros("sorteo-tarde")).toHaveLength(1);
  });

  it("un pedido de 8 segundos todavía sale", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const simular = red.simular.bind(red);
    red.simular = async (x) => {
      const sim = await simular(x);
      if (invocacion(x).metodo === "draw") ahora += 8_000;
      return sim;
    };
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(draws()).toHaveLength(1);
    expect(registros("sorteo-tarde")).toHaveLength(0);
  });

  it("dos sorteos gemelos a la vez (misma lista y ronda): el servicio manda uno solo", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    red.unaPorCuenta = true;
    const abrir = trabarLaEspera();
    red.retraso = 5;
    const rs = await Promise.all([p.sortear("1", FIRMA), p.sortear("2", FIRMA)]);
    const salieron = rs.filter((x) => x.cuerpo.status === "PENDING");
    expect(salieron).toHaveLength(1);
    const otro = rs.find((x) => x.cuerpo.status !== "PENDING");
    const esOcupado = otro?.estado === 503 && otro.cuerpo.motivo === "ocupado";
    const noEsNuestro = otro?.estado === 403 && otro.cuerpo.motivo === "no-es-nuestro";
    expect(esOcupado || noEsNuestro).toBe(true);
    expect(draws()).toHaveLength(1);
    abrir();
  });

  it("dos objetos que arrancan juntos (cada uno con su sorteadora) y piden el mismo sorteo: sale uno y el otro recibe el repetido", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    const o = await otroObjeto();
    // Cada objeto tiene su propio mapa de pedidos y su propia sorteadora: solo el libro compartido los frena. Es el repetido de
    // adentro, el que se mira otra vez justo antes de reservar.
    const [uno, dos] = await Promise.all([p.sortear("1", FIRMA), o.p.sortear("1", FIRMA)]);
    const salio = [uno, dos].filter((x) => x.estado === 200 && x.cuerpo.status === "PENDING");
    const repetido = [uno, dos].filter((x) => x.estado === 200 && x.cuerpo.status === "DUPLICATE");
    expect(salio).toHaveLength(1);
    expect(repetido).toHaveLength(1);
    expect(repetido[0]?.cuerpo.hash).toBe(salio[0]?.cuerpo.hash);
    expect(draws()).toHaveLength(1);
    expect(usados(org.publicKey()).sorteos).toBe(1);
  });

  it("un gemelo cuya simulación tarda más que la ocupación del primero: ya no hay sello para él, y nunca sale un segundo envío", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.sorteos.set(2n, { organizador: org.publicKey(), lista: LISTA, ronda: RONDA });
    // La simulación del gemelo es lenta: cuando termina, el primero ya mandó, entró en su espera y soltó la sorteadora. La
    // admisión lo deja pasar (menos de 9 segundos) y solo la mirada de adentro, que vuelve a leer el libro, lo frena.
    const simular = red.simular.bind(red);
    let primero: ReturnType<typeof p.sortear> | null = null;
    red.simular = async (x) => {
      const sim = await simular(x);
      const i = invocacion(x);
      if (i.metodo === "draw" && i.id === 2n) {
        // El primero va entero mientras tanto, y sale con el gemelo ya admitido: lanzados juntos, a veces el gemelo la encontraba ocupada.
        await (primero = p.sortear("1", FIRMA));
        await sor!.libre();
        ahora += 5_000;
      }
      return sim;
    };
    const dos = await p.sortear("2", FIRMA);
    expect(await primero).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(dos).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(draws()).toHaveLength(1);
    expect(usados(org.publicKey()).sorteos).toBe(1);
    expect(registros("sorteo-ocupado")).toHaveLength(0);
    expect(registros("sorteo-tarde")).toHaveLength(0);
  });
});

describe("POST /v1/sorteo: los topes del organizador", () => {
  it("cuenta contra el tope de sorteos del mes del organizador", async () => {
    await montar({ MAX_SELLOS_MES: "1" });
    const org = admitida();
    await selloDelPortero(org, 1n);
    // Ya usó su único sorteo del mes, mandado por él.
    cupos.reservar({ hash: "f".repeat(64), cuenta: org.publicKey(), metodo: "draw", estimado: 1000, vence: Math.floor(ahora / 1000) + 240 }, ahora, { maxSellos: 1, maxSorteos: 1, topeGeneral: 150_000_000, reservaSorteo: 82_000 });
    cupos.cerrar("f".repeat(64), "ok", 1000);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-cuenta", que: "sorteos" } });
    expect(draws()).toHaveLength(0);
  });

  it("con el tope lleno por el propio sorteo en camino, pedirlo otra vez da el repetido y no el tope", async () => {
    await montar({ MAX_SELLOS_MES: "1" });
    const org = admitida();
    await selloDelPortero(org, 1n);
    const a = await p.sortear("1", FIRMA);
    expect(a).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    await sor!.libre();
    // Su reserva ya ocupa el único lugar del mes. El sitio cuenta con esto: un tope después de un pedido que se cortó no es por él.
    expect(usados(org.publicKey()).sorteos).toBe(1);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { hash: (a.cuerpo as { hash: string }).hash, status: "DUPLICATE" } });
    expect(draws()).toHaveLength(1);
  });

  it("apagado, devuelto a Pollar o sin la bandera: 503 apagado", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    p.poner("apagado");
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado" } });
    expect(sor?.ocupada() ?? null).toBeNull();
    p.poner("pollar");
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado" } });
    expect(sor?.ocupada() ?? null).toBeNull();
    await montar({ SORTEO_SERVIDOR: "0" });
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado" } });
    expect(sor?.ocupada() ?? null).toBeNull();
    await montar({ CUENTA_SORTEADORA: "" });
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado" } });
    expect(sor?.ocupada() ?? null).toBeNull();
    expect(red.simulados).toHaveLength(0);
  });

  it("la bitácora anota el sorteo del servidor sin ninguna cuenta", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    await p.sortear("1", FIRMA);
    expect(lineas.some((l) => JSON.parse(l).evento === "sorteo-servidor")).toBe(true);
    for (const l of lineas) expect(l).not.toMatch(/\b[GC][A-Z2-7]{55}\b/);
  });
});

describe("el draw que manda la persona, con ALTAS=1 (con o sin el sorteo del servidor)", () => {
  const drawDe = (org: Keypair, id: bigint) => armar({ contrato: CONTRATO, firmante: org, metodo: "draw", resourceFee: 60_000, raffleId: id });

  it("de un sello del portero se paga, cuenta contra quien lo manda y usa lo guardado de ese sello", async () => {
    const org = admitida();
    const sello = await selloDelPortero(org, 1n);
    const t = drawDe(org, 1n);
    expect(await p.procesar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash } });
    expect(cupos.exportar(true).reserva?.find((f) => f.hash === sello)?.usada).toBe(t.hash);
    // Y el servidor ya no lo vuelve a mandar.
    expect(await p.sortear("1", FIRMA)).toEqual({ estado: 200, cuerpo: { hash: t.hash, status: "DUPLICATE", estado: "enviado" } });
  });

  it("el draw de un sello del portero ata el sello a ese sorteo", async () => {
    const org = admitida();
    const sello = await selloDelPortero(org, 1n);
    expect(await p.procesar(drawDe(org, 1n).xdr)).toMatchObject({ estado: 200 });
    const enRed = { organizador: org.publicKey(), huellaLista: "ab".repeat(32), ronda: RONDA };
    expect(cupos.selloDelSorteo(CONTRATO, "1", enRed)).toBe(sello);
  });

  it("con SOLO_SELLOS_PORTERO=0 el draw no mira el sello y no ata nada", async () => {
    await montar({ SOLO_SELLOS_PORTERO: "0" });
    const org = admitida();
    await selloDelPortero(org, 1n);
    expect(await p.procesar(drawDe(org, 1n).xdr)).toMatchObject({ estado: 200 });
    const enRed = { organizador: org.publicKey(), huellaLista: "ab".repeat(32), ronda: RONDA };
    expect(cupos.selloDelSorteo(CONTRATO, "1", enRed)).toBeNull();
  });

  /** Los `draw` de ese sorteo que entraron y fallaron, uno por cada cuenta de la lista. */
  const tresFallos = async (id: bigint, quienes: readonly Keypair[]) => {
    for (const [i, k] of quienes.entries()) {
      const t = armar({ contrato: CONTRATO, firmante: k, metodo: "draw", resourceFee: 60_000, raffleId: id, secuencia: String(700 + i) });
      expect(await p.procesar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash } });
      cupos.cerrar(t.hash, "fallo", 30_000);
    }
  };

  it("tres que le fallaron a la misma cuenta, y el cuarto no se paga. Ese sorteo lo hace el servicio", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    await tresFallos(1n, [org, org, org]);
    const van = draws().length;
    expect(await p.procesar(drawDe(org, 1n).xdr)).toEqual({ estado: 429, cuerpo: { motivo: "muchos-fallos" } });
    expect(draws().length).toBe(van);
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it.each(["1", "0"])("los fallos de otras cuentas no frenan a quien organiza, con SORTEO_SERVIDOR=%s", async (servidor) => {
    await montar({ SORTEO_SERVIDOR: servidor });
    const [org, otra] = [admitida(), admitida()];
    await selloDelPortero(org, 1n);
    await tresFallos(1n, [otra, otra, otra]);
    expect(await p.procesar(drawDe(otra, 1n).xdr)).toEqual({ estado: 429, cuerpo: { motivo: "muchos-fallos" } });
    expect(await p.procesar(drawDe(org, 1n).xdr)).toMatchObject({ estado: 200 });
  });

  it("de un sello que no pagó el portero, 403 no-es-nuestro, sin simular ni reservar", async () => {
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.sorteos.set(9n, { organizador: org.publicKey(), lista: new Uint8Array(32).fill(5), ronda: RONDA });
    red.simulados = [];
    expect(await p.procesar(drawDe(org, 9n).xdr)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(red.simulados).toEqual(["get_raffle"]);
    expect(usados(org.publicKey()).sorteos).toBe(0);
  });

  it("lo manda otra cuenta del libro: se paga si el sello es del portero, y no si el sorteo es de alguien de afuera", async () => {
    const org = admitida();
    const otra = admitida();
    await selloDelPortero(org, 1n);
    expect(await p.procesar(drawDe(otra, 1n).xdr)).toMatchObject({ estado: 200 });
    // El sello es del portero aunque lo mande otra cuenta del libro: el sorteo da lo mismo y cuenta contra quien manda.
    expect(usados(otra.publicKey()).sorteos).toBe(1);
    red.sorteos.set(5n, { organizador: Keypair.random().publicKey(), lista: LISTA, ronda: RONDA });
    expect(await p.procesar(drawDe(org, 5n).xdr)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
  });

  it("con SORTEO_SERVIDOR=0 la regla vale igual: el draw de un sorteo que no selló el portero da 403 no-es-nuestro", async () => {
    await montar({ SORTEO_SERVIDOR: "0" });
    const org = admitida();
    red.sorteos.set(9n, { organizador: org.publicKey(), lista: new Uint8Array(32).fill(5), ronda: RONDA });
    red.simulados = [];
    expect(await p.procesar(drawDe(org, 9n).xdr)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(red.simulados).toEqual(["get_raffle"]);
    expect(usados(org.publicKey()).sorteos).toBe(0);
    // Uno sellado por fuera con 300 ganadores, tampoco.
    red.sorteos.set(10n, { organizador: org.publicKey(), lista: new Uint8Array(32).fill(6), ronda: RONDA, ganadores: 300 });
    expect(await p.procesar(drawDe(org, 10n).xdr)).toMatchObject({ estado: 403, cuerpo: { motivo: "no-es-nuestro" } });
    expect(draws()).toHaveLength(0);
  });

  it("con SORTEO_SERVIDOR=0, el draw de un sello del portero se paga como siempre y usa lo guardado de ese sello", async () => {
    await montar({ SORTEO_SERVIDOR: "0" });
    const org = admitida();
    const sello = await selloDelPortero(org, 1n);
    const t = drawDe(org, 1n);
    expect(await p.procesar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash } });
    expect(cupos.exportar(true).reserva?.find((f) => f.hash === sello)?.usada).toBe(t.hash);
    // Y el sorteo del servidor sigue apagado.
    expect(await p.sortear("1", FIRMA)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado" } });
  });

  it("si la red no deja leer el sorteo, 502 red y no se paga: el sitio reintenta", async () => {
    await montar({ SORTEO_SERVIDOR: "0" });
    const org = admitida();
    await selloDelPortero(org, 1n);
    red.lecturaCaida = true;
    expect(await p.procesar(drawDe(org, 1n).xdr)).toMatchObject({ estado: 502, cuerpo: { motivo: "red" } });
    expect(draws()).toHaveLength(0);
  });

  it("SOLO_SELLOS_PORTERO=0 vuelve a lo de antes, para el plan B: el draw de cualquier sorteo pasa con la cuenta en el libro", async () => {
    await montar({ SORTEO_SERVIDOR: "0", SOLO_SELLOS_PORTERO: "0" });
    const org = admitida();
    red.sorteos.set(9n, { organizador: org.publicKey(), lista: new Uint8Array(32).fill(5), ronda: RONDA });
    expect(await p.procesar(drawDe(org, 9n).xdr)).toMatchObject({ estado: 200 });
    expect(red.simulados).not.toContain("get_raffle");
  });
});

describe("la configuración", () => {
  it("el draw solo de sellos del portero vale en mainnet con ALTAS, con o sin el sorteo del servidor; SOLO_SELLOS_PORTERO=0 lo apaga", () => {
    expect(leerConfig({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1" }).soloSellosDelPortero).toBe(true);
    expect(leerConfig({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "0" }).soloSellosDelPortero).toBe(true);
    expect(leerConfig({ RED: "mainnet", ALTAS: "1" }).soloSellosDelPortero).toBe(true);
    expect(leerConfig({ RED: "mainnet", ALTAS: "1", SOLO_SELLOS_PORTERO: "0" }).soloSellosDelPortero).toBe(false);
    // Solo un "0" lo apaga: lo mal escrito no afloja la regla.
    expect(leerConfig({ RED: "mainnet", ALTAS: "1", SOLO_SELLOS_PORTERO: "no" }).soloSellosDelPortero).toBe(true);
    expect(leerConfig({ RED: "mainnet", ALTAS: "0", SORTEO_SERVIDOR: "1" }).soloSellosDelPortero).toBe(false);
    expect(leerConfig({ RED: "testnet", ALTAS: "1", SORTEO_SERVIDOR: "1" }).soloSellosDelPortero).toBe(false);
    expect(leerConfig({}).soloSellosDelPortero).toBe(false);
  });
});

describe("la ruta", () => {
  const cfgMainnet = () => leerConfig({ RED: "mainnet", ALTAS: "1", SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: sorteadora.publicKey() });
  const pedido = (cuerpo: unknown, init: { origen?: string | null; metodo?: string; ip?: string } = {}) =>
    new Request("https://pm.tinkazo.app/v1/sorteo", {
      method: init.metodo ?? "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": init.ip ?? "203.0.113.7", ...(init.origen === null ? {} : { Origin: init.origen ?? "https://tinkazo.app" }) },
      ...((init.metodo ?? "POST") === "POST" ? { body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) } : {}),
    });
  const llamadas: Array<[string, string]> = [];
  const llamar = async (s: string, f: string): Promise<Respuesta> => {
    llamadas.push([s, f]);
    return { estado: 200, cuerpo: { ya: true } };
  };

  it("en testnet no existe", async () => {
    expect(await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }), leerConfig({}), new PorIp(), llamar)).toBeNull();
  });

  it("pasa el sorteo y la firma al objeto, con CORS para el sitio", async () => {
    llamadas.length = 0;
    const r = (await atenderSorteo(pedido({ sorteo: "12", firma: FIRMA.toUpperCase() }), cfgMainnet(), new PorIp(), llamar)) as Response;
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ya: true });
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://tinkazo.app");
    expect(llamadas).toEqual([["12", FIRMA]]);
    // El número también vale como número.
    await atenderSorteo(pedido({ sorteo: 13, firma: FIRMA }), cfgMainnet(), new PorIp(), llamar);
    expect(llamadas[1]).toEqual(["13", FIRMA]);
  });

  it("lo que no es del sitio, no es POST, no es JSON o pasa del tope por dirección, sin llamar al objeto", async () => {
    llamadas.length = 0;
    const cfg = cfgMainnet();
    expect((await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }, { origen: "https://otro.example" }), cfg, new PorIp(), llamar))?.status).toBe(403);
    expect((await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }, { origen: null }), cfg, new PorIp(), llamar))?.status).toBe(403);
    expect((await atenderSorteo(pedido(null, { metodo: "GET" }), cfg, new PorIp(), llamar))?.status).toBe(405);
    expect((await atenderSorteo(pedido(null, { metodo: "OPTIONS" }), cfg, new PorIp(), llamar))?.status).toBe(204);
    for (const malo of ["{", "[]", { sorteo: "1" }, { firma: FIRMA }, { sorteo: "x", firma: FIRMA }, { sorteo: "1", firma: "03" }, { sorteo: 1.5, firma: FIRMA }]) {
      const r = (await atenderSorteo(pedido(malo), cfg, new PorIp(), llamar)) as Response;
      expect(r.status, JSON.stringify(malo)).toBe(400);
      expect(await r.json()).toEqual({ motivo: "cuerpo" });
    }
    const porIp = new PorIp();
    let ultimo = 0;
    for (let i = 0; i <= cfg.porIpPorHora; i++) ultimo = ((await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }), cfg, porIp, llamar)) as Response).status;
    expect(ultimo).toBe(429);
    expect(llamadas).toHaveLength(cfg.porIpPorHora);
  });

  it("un cuerpo sin Content-Length que pasa el tope de 1 KB da 400 cuerpo, sin llamar al objeto", async () => {
    const llamadas: Array<[string, string]> = [];
    const gordo = JSON.stringify({ sorteo: "1", firma: FIRMA, relleno: "x".repeat(2 * 1024) });
    const req = pedido(gordo);
    expect(req.headers.get("Content-Length")).toBeNull();
    const r = (await atenderSorteo(req, cfgMainnet(), new PorIp(), async (s, f) => (llamadas.push([s, f]), { estado: 200, cuerpo: { ya: true } }))) as Response;
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ motivo: "cuerpo" });
    expect(llamadas).toHaveLength(0);
  });

  it("un cuerpo largo sin Content-Length se deja de leer apenas pasa el tope de 1 KB y da 400 cuerpo", async () => {
    llamadas.length = 0;
    const c = cuerpoQueCuenta("https://pm.tinkazo.app/v1/sorteo", { Origin: "https://tinkazo.app", "CF-Connecting-IP": "203.0.113.8" });
    const r = (await atenderSorteo(c.request, cfgMainnet(), new PorIp(), llamar)) as Response;
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ motivo: "cuerpo" });
    expect(c.cancelado()).toBe(true);
    expect(c.entregados()).toBeLessThan(8 * 1024);
    expect(llamadas).toHaveLength(0);
  });

  it("pasa ocupado y tarde tal cual, con CORS para el sitio", async () => {
    for (const motivo of ["ocupado", "tarde"]) {
      const r = (await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }), cfgMainnet(), new PorIp(), async () => ({ estado: 503, cuerpo: { motivo } }))) as Response;
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ motivo });
      expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://tinkazo.app");
    }
  });

  it("con la bandera apagada, 503 apagado sin llamar al objeto", async () => {
    llamadas.length = 0;
    const r = (await atenderSorteo(pedido({ sorteo: "1", firma: FIRMA }), leerConfig({ RED: "mainnet", ALTAS: "1" }), new PorIp(), llamar)) as Response;
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ motivo: "apagado" });
    expect(llamadas).toHaveLength(0);
  });
});
