/**
 * El portero de los pagos de premios y retiros, entero y sin red: un SQLite de prueba, una red de mentira (cuentas, sorteos y
 * envíos), un Horizon de mentira, dos RPC sueltos y el reloj a mano. Ninguna prueba espera de verdad ni toca la red.
 */
import {
  Address,
  Keypair,
  Memo,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
  type FeeBumpTransaction,
} from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import deployments from "../../../src/stellar/deployments.json";
import { AHORA_DE_PRUEBA, armarPago, comoFeeBump, pagoUsdc, type VariantePago } from "./armar-pago";
import { EMISOR_USDC } from "./cobros";
import { DIA_MS, type Env, leerConfig } from "./config";
import { Cupos } from "./cupos";
import { Altas } from "./altas";
import { Ganadoras } from "./ganadoras";
import { verificarFirma } from "./lista-blanca";
import {
  PLAZO_PARA_RESERVAR_MS,
  PorteroDePagos,
  armarPorteroDePagos,
  pagosPrendidos,
  vueltaDeAlarma,
  vueltaDeRonda,
  type DependenciasDePagos,
} from "./pagos-servicio";
import { EN_EL_AIRE_POR_FORMA, type FilaDePago, PENDIENTES_POR_VUELTA, UsoDePagos, huellaDeDestino } from "./pagos-uso";
import { ErrorDeRed, type Consulta, type CuentaEnRed, type Envio, type Red, type Simulacion } from "./red";
import { type Modo, firmanteDe } from "./servicio";
import { haciaHorizon } from "./servidores";
import { sqlDePrueba } from "./sqlite-prueba";

const T0 = AHORA_DE_PRUEBA * 1000;
const VENCE = AHORA_DE_PRUEBA + 240;
const patrocinadora = Keypair.random();
const llave = Keypair.random();
const cobros = Keypair.random();
const COBROS = cobros.publicKey();
const CONTRATO = deployments.mainnet.contractId;
/** Distinto de cualquier número que aparezca por casualidad en una cifra: así se puede buscar en la bitácora. */
const SORTEO = "987654321";
const LISTA = new Uint8Array(32).fill(0xab);
const RONDA = 99;
const COSTO = 5_000_000;

const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

// ---------- la red de mentira ----------

interface SorteoFalso {
  organizador: string;
  ganadores: number;
  estado: "Sealed" | "Drawn";
}

/** El `Option<Raffle>` que devuelve `get_raffle`, con las claves en el orden del contrato. */
function raffleScVal(id: bigint, s: SorteoFalso | null): xdr.ScVal {
  if (!s) return xdr.ScVal.scvVoid();
  const e = (k: string, v: xdr.ScVal) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v });
  return xdr.ScVal.scvMap([
    e("count", nativeToScVal(10, { type: "u32" })),
    e("id", nativeToScVal(id, { type: "u64" })),
    e("list_hash", nativeToScVal(LISTA, { type: "bytes" })),
    e("meta", nativeToScVal("premio", { type: "string" })),
    e("num_winners", nativeToScVal(s.ganadores, { type: "u32" })),
    e("organizer", new Address(s.organizador).toScVal()),
    e("round", nativeToScVal(BigInt(RONDA), { type: "u64" })),
    e("sealed_at", nativeToScVal(1_700_000_000n, { type: "u64" })),
    e("sealed_ledger", nativeToScVal(100, { type: "u32" })),
    e("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(s.estado)])),
  ]);
}

/** El número de sorteo que lee una simulación de `get_raffle`. */
function sorteoDeLaLectura(x: string): bigint {
  const env = xdr.TransactionEnvelope.fromXDR(x, "base64") as unknown as {
    value: { tx: { operations: Array<{ body: { value: { hostFunction: { value: { args: xdr.ScVal[] } } } } }> } };
  };
  const arg = env.value.tx.operations[0]?.body.value.hostFunction.value.args[0];
  return BigInt(scValToNative(arg as xdr.ScVal) as bigint);
}

class RedFalsa implements Red {
  sorteos = new Map<bigint, SorteoFalso>();
  cuentas = new Map<string, CuentaEnRed | null>();
  envio: Envio | (() => Envio) = { status: "PENDING" };
  consultas = new Map<string, Consulta>();
  fallaEnviar = false;
  lecturaCaida = false;
  /** Lo que pasa cada vez que se lee una cuenta: sirve para adelantar el reloj, como una red lenta. */
  alLeerCuenta: () => void = () => {};
  enviados: string[] = [];

  async simular(x: string): Promise<Simulacion> {
    if (this.lecturaCaida) throw new ErrorDeRed("rpc-corte");
    const id = sorteoDeLaLectura(x);
    return { ok: true, minResourceFee: 1000, retorno: raffleScVal(id, this.sorteos.get(id) ?? null).toXDR("base64") };
  }
  async leerCuenta(g: string): Promise<CuentaEnRed | null> {
    this.alLeerCuenta();
    return this.cuentas.get(g) ?? null;
  }
  async enviar(x: string): Promise<Envio> {
    this.enviados.push(x);
    if (this.fallaEnviar) throw new ErrorDeRed("corte");
    return typeof this.envio === "function" ? this.envio() : this.envio;
  }
  async consultar(hash: string): Promise<Consulta> {
    return this.consultas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

/** Un RPC suelto: lo único que se le pregunta es por una transacción. */
class RpcSuelto {
  consultas = new Map<string, Consulta>();
  caido = false;
  /** Cuántas veces se le preguntó con un tiempo propio, como cuando la red acaba de rechazar un pago por su secuencia. */
  conTiempo = 0;
  async consultar(hash: string, senal?: AbortSignal): Promise<Consulta> {
    if (senal) this.conTiempo++;
    if (this.caido) throw new ErrorDeRed("rpc-corte");
    return this.consultas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

const respuesta = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const linea = {
  asset_type: "credit_alphanum4",
  asset_code: "USDC",
  asset_issuer: EMISOR_USDC,
  balance: "100.0000000",
  limit: "922337203685.4775807",
  buying_liabilities: "0.0000000",
  selling_liabilities: "0.0000000",
  is_authorized: true,
};
const nativo = { asset_type: "native", balance: "0.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" };
/** Una cuenta sana: con su línea del USDC de Circle, saldo y lugar. */
const sana = () => respuesta({ id: "G", balances: [nativo, linea], data: {} });

/** Un Horizon de mentira: toda cuenta es sana salvo la que se diga, y ninguna transacción existe salvo la que se diga. */
function horizonFalso() {
  const h = {
    pedidos: [] as string[],
    cuentas: new Map<string, () => Response>(),
    transacciones: new Map<string, () => Response>(),
    caido: false,
    fetch: async (url: string): Promise<Response> => {
      h.pedidos.push(url);
      if (h.caido) return respuesta({}, 503);
      const u = new URL(url);
      const cuenta = /^\/accounts\/([^/]+)$/.exec(u.pathname)?.[1];
      const tx = /^\/transactions\/([^/]+)$/.exec(u.pathname)?.[1];
      if (cuenta) return h.cuentas.get(cuenta)?.() ?? sana();
      if (tx) return h.transacciones.get(tx)?.() ?? respuesta({}, 404);
      return respuesta({}, 404);
    },
    pedir: undefined as unknown as ReturnType<typeof haciaHorizon>,
  };
  h.pedir = haciaHorizon(h.fetch);
  return h;
}

// ---------- el portero armado ----------

async function montar(env: Partial<Env> = {}) {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  const registros: Array<[string, Record<string, string | number> | undefined]> = [];
  const registrar = (evento: string, datos?: Record<string, string | number>) => void registros.push([evento, datos]);
  const uso = new UsoDePagos(sql, registrar);
  const cfg = leerConfig({
    RED: "mainnet",
    ALTAS: "1",
    POLLAR_APP_ID: "app_x",
    PAGOS_PREMIO: "1",
    RETIROS: "1",
    CUENTA_COBROS: COBROS,
    COSTO_RETIRO: "0.50",
    CUENTA_PATROCINADORA: patrocinadora.publicKey(),
    ...env,
  });
  const red = new RedFalsa();
  const rpc = [new RpcSuelto(), new RpcSuelto()];
  const horizon = horizonFalso();
  const estado = { ahora: T0, modo: "portero" as Modo, alAire: 0 };
  const dependencias: DependenciasDePagos = {
    cfg,
    uso,
    cupos,
    red,
    redesSueltas: rpc,
    pedirHorizon: horizon.pedir,
    firmante: await firmanteDe(llave.secret()),
    cuentaPatrocinadora: patrocinadora.publicKey(),
    modo: () => estado.modo,
    reloj: () => estado.ahora,
    alQuedarEnElAire: () => void estado.alAire++,
    registrar,
  };
  const p = new PorteroDePagos(dependencias);
  return { sql, cupos, uso, cfg, red, rpc, horizon, p, estado, registros, dependencias };
}
type Montaje = Awaited<ReturnType<typeof montar>>;

/** Una cuenta del libro. */
function delLibro(m: Montaje): Keypair {
  const k = Keypair.random();
  m.cupos.admitir(k.publicKey(), "admin", m.estado.ahora);
  return k;
}

/** El sorteo `id` en la red, de `organizador`, y su sello pagado por el portero (salvo que se diga que no). */
interface OpcionesDeSorteo {
  id?: string;
  ganadores?: number;
  estado?: "Sealed" | "Drawn";
  /** Si el portero pagó el sello. Por defecto sí. */
  sello?: boolean;
  /** Si el portero pagó el `draw` de este sorteo con ese sello, que lo ata a él. Por defecto sí: un sello de antes no lo tiene. */
  atado?: boolean;
  /** El organizador que dice la red, si no es el que paga. */
  en?: string;
}

function sorteoSellado(m: Montaje, organizador: string, o: OpcionesDeSorteo = {}) {
  const id = BigInt(o.id ?? SORTEO);
  m.red.sorteos.set(id, { organizador: o.en ?? organizador, ganadores: o.ganadores ?? 3, estado: o.estado ?? "Drawn" });
  if (o.sello !== false) {
    const insertar = "INSERT INTO sellos_portero (hash, organizador, huella_lista, ronda, ms) VALUES (?, ?, ?, ?, ?)";
    m.sql.exec(insertar, `sello-${id}`, o.en ?? organizador, hex(LISTA), RONDA, T0);
    if (o.atado !== false) {
      m.cupos.atarSorteo({ sello: `sello-${id}`, contrato: CONTRATO, sorteo: String(id), draw: `draw-${id}` }, T0);
    }
  }
}

const premio = (org: Keypair, o: Partial<VariantePago> = {}) =>
  armarPago({ firmante: org, forma: "premio", cobros: COBROS, sorteo: SORTEO, puesto: 0, ...o });
const retiro = (org: Keypair, o: Partial<VariantePago> = {}) => armarPago({ firmante: org, forma: "retiro", cobros: COBROS, ...o });
const aLaRed = (m: Montaje): FeeBumpTransaction => TransactionBuilder.fromXDR(m.red.enviados[0] as string, Networks.PUBLIC) as FeeBumpTransaction;

/** Lo que dice la red de una transacción que entró. */
const entro = (feeCharged = 200): Consulta => ({ status: "SUCCESS", feeCharged });
const fallo = (feeCharged = 200): Consulta => ({ status: "FAILED", feeCharged });

// ---------- un pago nuevo ----------

describe("un premio pagado", () => {
  it("lo envuelve en un fee-bump de la patrocinadora con 3 veces la inclusión, firmado solo con la llave del Worker, y queda enviado", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const ganadora = Keypair.random().publicKey();
    const t = premio(org, { persona: ganadora });
    expect(await m.p.procesar("premio", t.xdr)).toEqual({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "premio", vence: VENCE, status: "PENDING", estado: "en-camino" },
    });
    expect(m.red.enviados).toHaveLength(1);
    const bump = aLaRed(m);
    expect(bump.feeSource).toBe(patrocinadora.publicKey());
    expect(bump.fee).toBe(String(3 * 10_000));
    expect(hex(bump.innerTransaction.hash())).toBe(t.hash);
    expect(bump.signatures).toHaveLength(1);
    const firma = bump.signatures[0] as unknown as { signature: { value: Uint8Array } };
    expect(await verificarFirma(llave.rawPublicKey(), firma.signature.value, bump.hash())).toBe(true);
    expect(m.uso.buscar(t.hash)).toMatchObject({
      estado: "enviado",
      forma: "premio",
      cuenta: org.publicKey(),
      delLibro: true,
      contrato: CONTRATO,
      sorteo: SORTEO,
      puesto: 0,
      envuelta: hex(bump.hash()),
      estimado: 30_000,
      vence: VENCE,
    });
    expect(m.estado.alAire).toBeGreaterThan(0);
  });

  it("guarda el costo que se exigió, como el del retiro: así la cuenta de cobros lo reconoce por la transacción", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    expect(await m.p.procesar("premio", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    const bump = aLaRed(m);
    expect(m.sql.exec("SELECT * FROM retiros_cobrados").toArray()).toEqual([
      { hash: t.hash, envuelta: hex(bump.hash()), cuenta: org.publicKey(), costo: COSTO, ms: T0 },
    ]);
    expect(m.uso.costoDeRetiro([hex(bump.hash())], org.publicKey(), COSTO)).toBe(true);
  });
});

describe("el premio de una campaña, que viaja como un retiro", () => {
  it("suelta uno de los que se apartaron para ese evento, y un retiro común no suelta nada", async () => {
    const m = await montar();
    const org = delLibro(m);
    const cuenta = org.publicKey();
    expect(m.cupos.usarApartado({ evento: 60, premio: 50, gente: 24, firma: 10, cierres: 4, topeRed: 150_000_000 })).toBe(true);
    m.cupos.otorgar({ usuario: `cuenta:${cuenta}`, cuenta, origen: "campana", ref: "campana:evento-uno", sorteos: 1, dias: 10 }, m.estado.ahora);
    m.cupos.apartado?.anotar("evento-uno", 3, true, m.estado.ahora);
    const quedan = () => (m.cupos.apartado?.premiosDe(cuenta, m.estado.ahora) ?? 0) / 50;
    const mandar = async (monto: string, evento?: string) => {
      const t = retiro(org, { monto });
      expect(await m.p.procesar("retiro", t.xdr, evento === undefined ? null : { evento, puesto: null }), monto).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
      m.uso.cerrar(t.hash, "ok", 200);
      return t;
    };
    await mandar("3.0000000");
    expect(quedan()).toBe(3);
    const t = await mandar("4.0000000", "evento-uno");
    expect(quedan()).toBe(2);
    // El mismo pago otra vez es el mismo premio.
    await m.p.procesar("retiro", t.xdr, { evento: "evento-uno", puesto: null });
    expect(quedan()).toBe(2);
    await mandar("5.0000000", "evento-dos");
    expect(quedan()).toBe(2);
  });

  it("apagado, decir el evento no cambia nada del pago", async () => {
    const m = await montar();
    expect(await m.p.procesar("retiro", retiro(delLibro(m)).xdr, { evento: "evento-uno", puesto: 0 })).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(m.sql.exec("SELECT name FROM sqlite_master WHERE name = 'envios_empresa'").toArray()).toEqual([]);
  });
});

describe("el premio sin los 0,50 no sale", () => {
  it("(ataque) un premio con un solo pago, como el que armaba el sitio antes, se rechaza sin tocar la red ni reservar nada", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const soloElPremio = premio(org, { operaciones: [pagoUsdc(Keypair.random().publicKey(), "3.0000000")] });
    expect(await m.p.procesar("premio", soloElPremio.xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "sin-costo", detalle: "premio", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.horizon.pedidos).toHaveLength(0);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 0 }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM retiros_cobrados").toArray()).toEqual([{ n: 0 }]);
  });

  it("(ataque) un premio con otro costo que el del portero da costo-monto, sin tocar la red", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    expect(await m.p.procesar("premio", premio(org, { costo: "0.4000000" }).xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "costo-monto", detalle: "segunda", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("con los 0,50 pasa, y Horizon mira que la cuenta tenga el premio más el costo: con el premio justo, no se paga", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const conTres = { ...linea, balance: "3.0000000" };
    m.horizon.cuentas.set(org.publicKey(), () => respuesta({ id: "G", balances: [nativo, conTres], data: {} }));
    expect(await m.p.procesar("premio", premio(org).xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "fallaria", detalle: "origen-sin-saldo", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
    const conTresYMedio = { ...linea, balance: "3.5000000" };
    m.horizon.cuentas.set(org.publicKey(), () => respuesta({ id: "G", balances: [nativo, conTresYMedio], data: {} }));
    expect(await m.p.procesar("premio", premio(org, { secuencia: "101" }).xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it("Horizon mira también la cuenta de cobros: si no puede recibir el costo, no se paga", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    m.horizon.cuentas.set(COBROS, () => respuesta({ id: "G", balances: [nativo], data: {} }));
    expect(await m.p.procesar("premio", premio(org).xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "fallaria", detalle: "destino-sin-linea", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("sin COSTO_RETIRO o sin CUENTA_COBROS el premio no se atiende: no hay premio sin su costo", async () => {
    for (const env of [{ COSTO_RETIRO: "" }, { CUENTA_COBROS: "" }]) {
      const m = await montar(env);
      const org = delLibro(m);
      sorteoSellado(m, org.publicKey());
      expect(m.cfg.pagosPremio, JSON.stringify(env)).toBe(false);
      expect(await m.p.procesar("premio", premio(org).xdr)).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", forma: "premio" } });
      expect(m.red.enviados).toHaveLength(0);
    }
  });
});

describe("un retiro pagado", () => {
  it("lo envuelve con 3 veces la inclusión y guarda las dos filas: el pago y el costo que se exigió", async () => {
    const m = await montar();
    const org = delLibro(m);
    const t = retiro(org);
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "retiro", status: "PENDING", estado: "en-camino" },
    });
    const bump = aLaRed(m);
    expect(bump.fee).toBe(String(3 * 10_000));
    expect(m.uso.buscar(t.hash)).toMatchObject({
      estado: "enviado",
      forma: "retiro",
      delLibro: true,
      estimado: 30_000,
      contrato: null,
      sorteo: null,
    });
    expect(m.sql.exec("SELECT * FROM retiros_cobrados").toArray()).toEqual([
      { hash: t.hash, envuelta: hex(bump.hash()), cuenta: org.publicKey(), costo: COSTO, ms: T0 },
    ]);
  });

  it("de una cuenta que no está en el libro también se paga, y su firma no se explica", async () => {
    const m = await montar();
    const fuera = Keypair.random();
    const t = retiro(fuera);
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "enviado", delLibro: false });
    expect(m.uso.firmas(0)).toEqual({ premios: 0, retiros: 0 });
  });
});

describe("el mismo pago dos veces (el sitio reintenta)", () => {
  it("(ataque) da el mismo resultado, una sola reserva, y el reenvío es el mismo sobre envuelto", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    await m.p.procesar("premio", t.xdr);
    m.red.envio = { status: "DUPLICATE" };
    expect(await m.p.procesar("premio", t.xdr)).toEqual({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "premio", vence: VENCE, status: "DUPLICATE", estado: "en-camino" },
    });
    expect(m.red.enviados).toHaveLength(2);
    expect(m.red.enviados[1]).toBe(m.red.enviados[0]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 1 }]);
    expect(m.uso.resumen(T0).premio.enElAire).toBe(1);
  });

  it("después de vencida se contesta por su hash y no por la ventana: en camino sin mandar nada, o lo que dijo la red", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    await m.p.procesar("premio", t.xdr);
    m.estado.ahora = (AHORA_DE_PRUEBA + 400) * 1000;
    expect(await m.p.procesar("premio", t.xdr)).toEqual({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "premio", vence: VENCE, status: "DUPLICATE", estado: "en-camino" },
    });
    expect(m.red.enviados).toHaveLength(1);
    m.red.consultas.set(t.hash, entro(215));
    expect(await m.p.procesar("premio", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "ok" } });
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 215 });
    // Ya cerrado, también vencido: lo que dice su estado.
    expect(await m.p.procesar("premio", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "ok" } });
  });

  it("uno nuevo, vencido, sí se rechaza por su ventana", async () => {
    const m = await montar();
    const org = delLibro(m);
    m.estado.ahora = (AHORA_DE_PRUEBA + 400) * 1000;
    expect(await m.p.procesar("retiro", retiro(org).xdr)).toMatchObject({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "ventana", detalle: "vencida", pudoSalir: false },
    });
  });
});

// ---------- el premio y su sorteo ----------

describe("el premio mira el sorteo en la red", () => {
  it("(ataque) un sorteo de otro organizador da sorteo-ajeno, y uno que no existe también", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey(), { en: Keypair.random().publicKey() });
    expect(await m.p.procesar("premio", premio(org).xdr)).toEqual({
      estado: 403,
      cuerpo: { motivo: "sorteo-ajeno", detalle: "otro-organizador", pudoSalir: false },
    });
    expect(await m.p.procesar("premio", premio(org, { sorteo: "111" }).xdr)).toEqual({
      estado: 403,
      cuerpo: { motivo: "sorteo-ajeno", detalle: "no-existe", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("un sorteo sin sortear da sin-sortear", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey(), { estado: "Sealed" });
    expect(await m.p.procesar("premio", premio(org).xdr)).toEqual({ estado: 409, cuerpo: { motivo: "sin-sortear", pudoSalir: false } });
  });

  it("(ataque) un puesto igual a la cantidad de ganadores no existe: no-permitida puesto", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey(), { ganadores: 3 });
    expect(await m.p.procesar("premio", premio(org, { puesto: 3 }).xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "puesto", detalle: "no-existe", pudoSalir: false },
    });
    // El último puesto que existe sí se paga.
    expect(await m.p.procesar("premio", premio(org, { puesto: 2 }).xdr)).toMatchObject({ estado: 200 });
  });

  it("de una cuenta que no está en el libro da cuenta-ajena, sin mirar el sorteo", async () => {
    const m = await montar();
    const fuera = Keypair.random();
    sorteoSellado(m, fuera.publicKey());
    expect(await m.p.procesar("premio", premio(fuera).xdr)).toEqual({ estado: 403, cuerpo: { motivo: "cuenta-ajena", pudoSalir: false } });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("(ataque) de un sello que no pagó el portero da no-es-nuestro, también con SOLO_SELLOS_PORTERO en 0", async () => {
    for (const env of [{}, { SOLO_SELLOS_PORTERO: "0" }]) {
      const m = await montar(env);
      const org = delLibro(m);
      sorteoSellado(m, org.publicKey(), { sello: false });
      expect(await m.p.procesar("premio", premio(org).xdr), JSON.stringify(env)).toEqual({
        estado: 403,
        cuerpo: { motivo: "no-es-nuestro", pudoSalir: false },
      });
      expect(m.red.enviados).toHaveLength(0);
    }
  });

  it("(ataque) un sorteo gemelo, con la misma lista y ronda que el que selló el portero y sellado por fuera, da no-es-nuestro", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const gemelo = "987654322";
    m.red.sorteos.set(BigInt(gemelo), { organizador: org.publicKey(), ganadores: 3, estado: "Drawn" });
    const t = premio(org, { sorteo: gemelo });
    expect(await m.p.procesar("premio", t.xdr)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro", pudoSalir: false } });
    expect(m.uso.buscar(t.hash)).toBeNull();
    expect(m.red.enviados).toHaveLength(0);
  });

  it("el sorteo que el portero sí sorteó con su sello sigue pagando aunque exista un gemelo", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    m.red.sorteos.set(987654322n, { organizador: org.publicKey(), ganadores: 3, estado: "Drawn" });
    expect(await m.p.procesar("premio", premio(org).xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
  });

  it("(ataque) un sello de antes, sin el sorteo que respalda guardado, da no-es-nuestro: falla cerrado", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey(), { atado: false });
    expect(await m.p.procesar("premio", premio(org).xdr)).toEqual({ estado: 403, cuerpo: { motivo: "no-es-nuestro", pudoSalir: false } });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("si la red no deja leer el sorteo, 502 red y no se reserva nada ni se le pregunta a Horizon", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    m.red.lecturaCaida = true;
    const t = premio(org);
    expect(await m.p.procesar("premio", t.xdr)).toMatchObject({ estado: 502, cuerpo: { motivo: "red", pudoSalir: false } });
    expect(m.uso.buscar(t.hash)).toBeNull();
    expect(m.horizon.pedidos).toHaveLength(0);
  });

  it("dos premios del mismo puesto: el segundo da puesto-usado con el hash del primero", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const primero = premio(org);
    await m.p.procesar("premio", primero.xdr);
    const otro = premio(org, { secuencia: "101" });
    expect(await m.p.procesar("premio", otro.xdr)).toEqual({
      estado: 409,
      cuerpo: { motivo: "puesto-usado", hash: primero.hash, estado: "en-camino", pudoSalir: false },
    });
  });

  it("(ataque) dos premios del mismo puesto a la vez: se reserva uno solo y el otro da puesto-usado", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const a = premio(org);
    const b = premio(org, { secuencia: "101" });
    const [ra, rb] = await Promise.all([m.p.procesar("premio", a.xdr), m.p.procesar("premio", b.xdr)]);
    expect([ra.estado, rb.estado].sort()).toEqual([200, 409]);
    expect([ra, rb].find((r) => r.estado === 409)?.cuerpo).toMatchObject({ motivo: "puesto-usado" });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 1 }]);
    expect(m.red.enviados).toHaveLength(1);
  });

  it("(ataque) el mismo sobre dos veces a la vez: una sola reserva, y los dos contestan en camino", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    const [ra, rb] = await Promise.all([m.p.procesar("premio", t.xdr), m.p.procesar("premio", t.xdr)]);
    expect(ra).toMatchObject({ estado: 200, cuerpo: { hash: t.hash, estado: "en-camino" } });
    expect(rb).toMatchObject({ estado: 200, cuerpo: { hash: t.hash, estado: "en-camino" } });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 1 }]);
    expect(m.uso.resumen(T0).gasto24h).toBe(30_000);
  });

  it("(ataque) el mismo sobre dos veces a la vez, TRY_AGAIN_LATER para uno y PENDING para el otro: sigue en el aire y ocupa su puesto", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    const respuestas: Envio[] = [{ status: "TRY_AGAIN_LATER" }, { status: "PENDING" }];
    m.red.envio = () => respuestas.shift() ?? { status: "DUPLICATE" };
    const [ra, rb] = await Promise.all([m.p.procesar("premio", t.xdr), m.p.procesar("premio", t.xdr)]);
    expect(m.red.enviados).toHaveLength(2);
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    expect(rb).toMatchObject({ estado: 200, cuerpo: { hash: t.hash, estado: "en-camino" } });
    expect(ra).toMatchObject({ cuerpo: { pudoSalir: true } });
    const otro = premio(org, { secuencia: "101" });
    expect(await m.p.procesar("premio", otro.xdr)).toMatchObject({ estado: 409, cuerpo: { motivo: "puesto-usado", hash: t.hash } });
  });

  it("(ataque) el mismo sobre dos veces a la vez, txInsufficientFee para uno y PENDING para el otro: no queda devuelto", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    const respuestas: Envio[] = [{ status: "ERROR", codigo: "txInsufficientFee" }, { status: "PENDING" }];
    m.red.envio = () => respuestas.shift() ?? { status: "DUPLICATE" };
    await Promise.all([m.p.procesar("premio", t.xdr), m.p.procesar("premio", t.xdr)]);
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toEqual({ hash: t.hash, estado: "enviado" });
  });

  it("el mismo sobre dos veces a la vez, rechazado de verdad el primero y tomado el segundo: queda enviado una sola vez", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    const respuestas: Envio[] = [{ status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" }, { status: "PENDING" }];
    m.red.envio = () => respuestas.shift() ?? { status: "DUPLICATE" };
    const [ra, rb] = await Promise.all([m.p.procesar("premio", t.xdr), m.p.procesar("premio", t.xdr)]);
    expect(ra).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada" } });
    expect(rb).toMatchObject({ estado: 200, cuerpo: { status: "PENDING", estado: "en-camino" } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 1 }]);
  });
});

// ---------- lo que mira Horizon ----------

describe("la mirada previa en Horizon", () => {
  it("si Horizon no contesta, 502 red horizon, sin reservar nada", async () => {
    const m = await montar();
    const org = delLibro(m);
    m.horizon.caido = true;
    const t = retiro(org);
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "horizon", pudoSalir: false } });
    expect(m.uso.buscar(t.hash)).toBeNull();
    expect(m.red.enviados).toHaveLength(0);
  });

  it("lo que Horizon dice que fallaría es 400 fallaria con su razón, sin reservar nada", async () => {
    const m = await montar();
    const org = delLibro(m);
    m.horizon.cuentas.set(org.publicKey(), () => respuesta({ id: "G", balances: [nativo], data: {} }));
    const t = retiro(org);
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "fallaria", detalle: "origen-sin-linea", pudoSalir: false },
    });
    expect(m.uso.buscar(t.hash)).toBeNull();
  });

  it("(ataque) veinte fallaria de una cuenta en una hora: el siguiente da cupo-cuenta fallaria sin preguntarle a Horizon", async () => {
    const m = await montar();
    const org = delLibro(m);
    m.horizon.cuentas.set(org.publicKey(), () => respuesta({}, 404));
    const t = retiro(org);
    for (let i = 0; i < 20; i++) {
      expect(await m.p.procesar("retiro", t.xdr), `intento ${i + 1}`).toMatchObject({
        estado: 400,
        cuerpo: { motivo: "fallaria", detalle: "origen-sin-cuenta" },
      });
    }
    const pedidos = m.horizon.pedidos.length;
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 429,
      cuerpo: { motivo: "cupo-cuenta", que: "fallaria", liberaEn: T0 + 3_600_000, max: 20, pudoSalir: false },
    });
    expect(m.horizon.pedidos).toHaveLength(pedidos);
    // Otra cuenta no se ve afectada.
    expect(await m.p.procesar("retiro", retiro(delLibro(m)).xdr)).toMatchObject({ estado: 200 });
  });
});

// ---------- los interruptores ----------

describe("las variables, la pausa y el modo", () => {
  it("con PAGOS_PREMIO en 0 el premio da apagado variable y el retiro pasa, y al revés con RETIROS", async () => {
    const sinPremio = await montar({ PAGOS_PREMIO: "0" });
    const org = delLibro(sinPremio);
    sorteoSellado(sinPremio, org.publicKey());
    expect(await sinPremio.p.procesar("premio", premio(org).xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "apagado", forma: "premio", detalle: "variable", pudoSalir: false },
    });
    expect(await sinPremio.p.procesar("retiro", retiro(org).xdr)).toMatchObject({ estado: 200 });

    const sinRetiros = await montar({ RETIROS: "0" });
    const otra = delLibro(sinRetiros);
    sorteoSellado(sinRetiros, otra.publicKey());
    expect(await sinRetiros.p.procesar("retiro", retiro(otra).xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "apagado", forma: "retiro", detalle: "variable", pudoSalir: false },
    });
    expect(await sinRetiros.p.procesar("premio", premio(otra).xdr)).toMatchObject({ estado: 200 });
  });

  it("pausado por administración da apagado pausado a lo nuevo, y un reenvío de algo ya reservado se manda igual", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const primero = premio(org);
    await m.p.procesar("premio", primero.xdr);
    m.cupos.fijarAjuste("pagos_premio_pausado", "1", T0);
    expect(await m.p.procesar("premio", premio(org, { puesto: 1, secuencia: "101" }).xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "apagado", forma: "premio", detalle: "pausado", pudoSalir: false },
    });
    // El retiro no está pausado: los sellos y las otras formas siguen.
    expect(await m.p.procesar("retiro", retiro(delLibro(m)).xdr)).toMatchObject({ estado: 200 });
    // Lo ya reservado se vuelve a mandar.
    expect(await m.p.procesar("premio", primero.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: primero.hash } });
    expect(m.red.enviados.filter((x) => x === m.red.enviados[0])).toHaveLength(2);
  });

  it("con el portero apagado o devuelto a Pollar no paga ningún pago", async () => {
    for (const modo of ["apagado", "pollar"] as const) {
      const m = await montar();
      const org = delLibro(m);
      sorteoSellado(m, org.publicKey());
      m.estado.modo = modo;
      expect(await m.p.procesar("premio", premio(org).xdr), modo).toEqual({
        estado: 503,
        cuerpo: { motivo: "apagado", forma: "premio", detalle: "modo", pudoSalir: false },
      });
      expect(await m.p.procesar("retiro", retiro(org).xdr), modo).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", detalle: "modo" } });
      expect(m.red.enviados).toHaveLength(0);
    }
  });

  it("sin las tablas, sin llave o sin cuenta que paga da apagado config", async () => {
    const sinTablas = await montar();
    Object.defineProperty(sinTablas.uso, "disponible", { value: () => false });
    expect(await sinTablas.p.procesar("retiro", retiro(delLibro(sinTablas)).xdr)).toMatchObject({
      estado: 503,
      cuerpo: { motivo: "apagado", detalle: "config" },
    });
    const m = await montar();
    const sinLlave = new PorteroDePagos({ ...m.dependencias, firmante: null });
    expect(await sinLlave.procesar("retiro", retiro(delLibro(m)).xdr)).toMatchObject({
      estado: 503,
      cuerpo: { motivo: "apagado", detalle: "config" },
    });
    const sinCuenta = new PorteroDePagos({ ...m.dependencias, cuentaPatrocinadora: null });
    expect(await sinCuenta.procesar("retiro", retiro(delLibro(m)).xdr)).toMatchObject({
      estado: 503,
      cuerpo: { motivo: "apagado", detalle: "config" },
    });
  });

  it("con todo apagado ni se lee el sobre ni se le pregunta nada a la red ni a Horizon", async () => {
    const m = await montar({ PAGOS_PREMIO: "0", RETIROS: "0", ALTAS_PREMIO: "0" });
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    expect(await m.p.procesar("premio", premio(org).xdr)).toMatchObject({ estado: 503, cuerpo: { detalle: "variable" } });
    expect(await m.p.procesar("retiro", retiro(org).xdr)).toMatchObject({ estado: 503, cuerpo: { detalle: "variable" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.horizon.pedidos).toHaveLength(0);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM pagos_portero").toArray()).toEqual([{ n: 0 }]);
    expect(m.p.cupoDe(org.publicKey())).toBeNull();
    expect(m.p.resumenDeEstado(T0, () => ({ cuantos: 0, monto: 0 }))).toBeNull();
  });
});

// ---------- lo que no entra ----------

describe("lo que la red no toma", () => {
  it("(ataque) dos costos distintos: el portero con 0,50 y un sobre con 0,40 da costo-monto, sin tocar la red", async () => {
    const m = await montar();
    const org = delLibro(m);
    expect(await m.p.procesar("retiro", retiro(org, { costo: "0.4000000" }).xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "costo-monto", detalle: "segunda", pudoSalir: false },
    });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.horizon.pedidos).toHaveLength(0);
  });

  it("(ataque) una nueva que la red no toma (txBadSeq) da rechazada, queda devuelta y no suma una firma explicada fuera del libro", async () => {
    const m = await montar();
    const dentro = delLibro(m);
    const fuera = Keypair.random();
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
    const a = retiro(dentro);
    const b = retiro(fuera);
    expect(await m.p.procesar("retiro", a.xdr)).toEqual({
      estado: 400,
      cuerpo: { motivo: "rechazada", codigo: "txFeeBumpInnerFailed/txBadSeq", pudoSalir: false },
    });
    expect(await m.p.procesar("retiro", b.xdr)).toMatchObject({ estado: 400, cuerpo: { motivo: "rechazada", pudoSalir: false } });
    expect(m.uso.buscar(a.hash)?.estado).toBe("devuelto");
    expect(m.uso.buscar(b.hash)?.estado).toBe("devuelto");
    // Solo la del libro cuesta una firma de Pollar, que se explica: la de afuera no.
    expect(m.uso.firmas(0)).toEqual({ premios: 0, retiros: 1 });
  });

  it("TRY_AGAIN_LATER en una nueva es una duda: 502 red con pudoSalir verdadero y la fila sigue en el aire", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "TRY_AGAIN_LATER", pudoSalir: true } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
    expect(m.estado.alAire).toBeGreaterThan(0);
  });

  it("(ataque) txInsufficientFee en una nueva es una duda (la misma interna puede estar en la cola): 502 red ocupada, sin devolver", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "ERROR", codigo: "txInsufficientFee" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 502,
      cuerpo: { motivo: "red", detalle: "ocupada", codigo: "txInsufficientFee", pudoSalir: true },
    });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
  });

  it("un rechazo de la red sin código es una duda: 502 red sin-confirmar, sin devolver", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "ERROR" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 502,
      cuerpo: { motivo: "red", detalle: "sin-confirmar", codigo: "desconocido", pudoSalir: true },
    });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
  });

  it("después de una duda, el mismo sobre otra vez se reenvía: si la red lo toma, queda enviado", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    await m.p.procesar("retiro", t.xdr);
    m.red.envio = { status: "PENDING" };
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING", estado: "en-camino" } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
  });

  it("después de una duda, si el reenvío vuelve a dar TRY_AGAIN_LATER sigue siendo una duda: 502 y no en camino", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    await m.p.procesar("retiro", t.xdr);
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "TRY_AGAIN_LATER", pudoSalir: true } });
    expect(m.red.enviados).toHaveLength(2);
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
  });

  it("después de una duda, un reenvío con txInsufficientFee sigue siendo una duda: 502 red ocupada", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    await m.p.procesar("retiro", t.xdr);
    m.red.envio = { status: "ERROR", codigo: "txInsufficientFee" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 502,
      cuerpo: { motivo: "red", detalle: "ocupada", codigo: "txInsufficientFee", pudoSalir: true },
    });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
  });

  it("uno que la red ya tomó y en el reenvío da TRY_AGAIN_LATER sigue en camino, sin devolverse", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    await m.p.procesar("retiro", t.xdr);
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "en-camino" } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
  });

  it("(ataque) una duda queda anotada como en el aire: si vence sin entrar, cuenta para el tope por hora de la cuenta", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    await m.p.procesar("retiro", t.xdr);
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "reservado", tomado: T0 });
  });

  it("sin saldo en la cuenta que paga, 503 fondo saldo", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "ERROR", codigo: "txInsufficientBalance" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "fondo", detalle: "saldo", codigo: "txInsufficientBalance", pudoSalir: false },
    });
    expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
  });

  it("un devuelto se puede mandar otra vez: se reserva de nuevo", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
    await m.p.procesar("retiro", t.xdr);
    expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
    m.red.envio = { status: "PENDING" };
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
  });

  it("(ataque) una nueva que un RPC rechaza por su secuencia y otro ya tiene adentro no se devuelve: se cierra con lo que pasó", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = premio(org);
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
    m.rpc[1]?.consultas.set(t.hash, entro(210));
    expect(await m.p.procesar("premio", t.xdr)).toEqual({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "premio", vence: VENCE, status: "DUPLICATE", estado: "ok" },
    });
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 210 });
    expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toEqual({ hash: t.hash, estado: "ok" });
    // Se les preguntó a los dos, cada uno con su tiempo corto.
    expect(m.rpc.map((r) => r.conTiempo)).toEqual([1, 1]);
  });

  it("una devuelta que ya entró no se manda de nuevo: se cierra con lo que dice la red", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
    await m.p.procesar("retiro", t.xdr);
    expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
    m.red.consultas.set(t.hash, entro(230));
    m.red.envio = { status: "PENDING" };
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "DUPLICATE", estado: "ok" } });
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 230 });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("si limpiar las tablas falla, el pago se manda igual, la alarma queda pedida y se anota", async () => {
    const m = await montar();
    Object.defineProperty(m.uso, "purgar", {
      value: () => {
        throw new Error("SQLITE_FULL");
      },
    });
    const t = retiro(delLibro(m));
    expect(await m.p.procesar("retiro", t.xdr)).toMatchObject({ estado: 200, cuerpo: { status: "PENDING" } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    expect(m.estado.alAire).toBeGreaterThan(0);
    expect(m.registros.some(([e, d]) => e === "error-interno" && d?.donde === "purgar-pagos")).toBe(true);
  });

  it("corte al mandar: 502 red con pudoSalir verdadero, queda reservado y la alarma lo cierra", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.fallaEnviar = true;
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "corte", pudoSalir: true } });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
    m.red.consultas.set(t.hash, entro(215));
    m.estado.ahora += 20_000;
    expect(await m.p.reconciliar()).toBe(false);
    expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 215 });
  });

  it("(ataque) el reenvío de una fila reservada que la red rechaza con txBadSeq da DUPLICATE en camino y no se devuelve", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.fallaEnviar = true;
    await m.p.procesar("retiro", t.xdr);
    m.red.fallaEnviar = false;
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({
      estado: 200,
      cuerpo: { hash: t.hash, forma: "retiro", vence: VENCE, status: "DUPLICATE", estado: "en-camino" },
    });
    expect(m.uso.buscar(t.hash)?.estado).toBe("reservado");
  });

  it("el plazo: si leer la cuenta tardó más de 36 s, 502 red plazo, sin reservar nada", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.alLeerCuenta = () => void (m.estado.ahora += PLAZO_PARA_RESERVAR_MS + 4_000);
    expect(await m.p.procesar("retiro", t.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "plazo", pudoSalir: false } });
    expect(m.uso.buscar(t.hash)).toBeNull();
    expect(m.red.enviados).toHaveLength(0);
  });

  it("una firma que no alcanza el umbral de la cuenta se rechaza antes de pagar", async () => {
    const m = await montar();
    const org = delLibro(m);
    m.red.cuentas.set(org.publicKey(), { patrocinador: null, balance: 0n, firmantes: [{ clave: org.rawPublicKey(), peso: 1 }], umbralMedio: 2 });
    expect(await m.p.procesar("retiro", retiro(org).xdr)).toMatchObject({
      estado: 400,
      cuerpo: { motivo: "no-permitida", razon: "firma", detalle: "peso-insuficiente" },
    });
    expect(m.red.enviados).toHaveLength(0);
  });
});

describe("los topes de las tablas se traducen para el sitio", () => {
  it("sin presupuesto: 503 fondo presupuesto", async () => {
    const m = await montar({ TOPE_PAGOS_STROOPS: "10000" });
    expect(await m.p.procesar("retiro", retiro(delLibro(m)).xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "fondo", detalle: "presupuesto", pudoSalir: false },
    });
  });

  it("el tercer retiro de una cuenta que la red rechazó dos veces da 429 cupo-cuenta rechazos, con cuándo se libera", async () => {
    const m = await montar();
    const org = delLibro(m);
    for (const secuencia of ["100", "101"]) {
      const t = retiro(org, { secuencia });
      await m.p.procesar("retiro", t.xdr);
      m.red.consultas.set(t.hash, fallo());
      m.estado.ahora += 20_000;
      await m.p.reconciliar();
      expect(m.uso.buscar(t.hash)?.estado).toBe("fallo");
    }
    expect(m.uso.resumen(m.estado.ahora).retiro.fallo24h).toBe(2);
    expect(await m.p.procesar("retiro", retiro(org, { secuencia: "102" }).xdr)).toEqual({
      estado: 429,
      cuerpo: { motivo: "cupo-cuenta", que: "rechazos", liberaEn: T0 + DIA_MS, max: 2, pudoSalir: false },
    });
  });

  it("otro pago en el aire de la misma cuenta: se le pregunta a la red, y si ya entró, el nuevo pasa", async () => {
    const m = await montar();
    const org = delLibro(m);
    const a = retiro(org);
    await m.p.procesar("retiro", a.xdr);
    const b = retiro(org, { secuencia: "101", monto: "2.0000000" });
    expect(await m.p.procesar("retiro", b.xdr)).toEqual({
      estado: 409,
      cuerpo: { motivo: "otro-en-curso", hash: a.hash, vence: VENCE, pudoSalir: false },
    });
    m.red.consultas.set(a.hash, entro(300));
    expect(await m.p.procesar("retiro", b.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: b.hash, status: "PENDING" } });
    expect(m.uso.buscar(a.hash)).toMatchObject({ estado: "ok", real: 300 });
  });

  it("(ataque) veinte cuentas con un retiro en el aire cada una no traban los retiros: una persona nueva igual puede retirar", async () => {
    const m = await montar();
    for (let i = 0; i < 20; i++) {
      // Cada una manda un retiro válido que queda en el aire: después gasta su secuencia por fuera y el nuestro nunca entra.
      expect(await m.p.procesar("retiro", retiro(Keypair.random()).xdr)).toMatchObject({ estado: 200, cuerpo: { estado: "en-camino" } });
    }
    expect(m.uso.resumen(T0).retiro.enElAire).toBe(20);
    const nueva = retiro(Keypair.random());
    expect(await m.p.procesar("retiro", nueva.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: nueva.hash, status: "PENDING" } });
  });

  it("con lo del aire en su propio tope, 503 fondo ocupado con la hora hasta la que esperar", async () => {
    const m = await montar();
    for (let i = 0; i < EN_EL_AIRE_POR_FORMA; i++) {
      await m.p.procesar("retiro", retiro(Keypair.random()).xdr);
    }
    expect(await m.p.procesar("retiro", retiro(delLibro(m)).xdr)).toEqual({
      estado: 503,
      cuerpo: { motivo: "fondo", detalle: "ocupado", reintentarEn: T0 + 5_000, pudoSalir: false },
    });
  });
});

// ---------- lo que queda en el aire ----------

describe("la alarma", () => {
  it("SUCCESS pasa a ok con lo cobrado y FAILED a fallo, que cuenta como rechazo", async () => {
    const m = await montar();
    const a = retiro(delLibro(m));
    const b = retiro(delLibro(m));
    await m.p.procesar("retiro", a.xdr);
    await m.p.procesar("retiro", b.xdr);
    m.red.consultas.set(a.hash, entro(215));
    m.red.consultas.set(b.hash, fallo(230));
    m.estado.ahora += 20_000;
    expect(await m.p.reconciliar()).toBe(false);
    expect(m.uso.buscar(a.hash)).toMatchObject({ estado: "ok", real: 215 });
    expect(m.uso.buscar(b.hash)).toMatchObject({ estado: "fallo", real: 230 });
    expect(m.uso.resumen(m.estado.ahora).retiro).toEqual({ enElAire: 0, ok24h: 1, fallo24h: 1 });
  });

  it("lo que todavía no pasó el margen sigue en el aire, y lo recién mandado no se pregunta", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    await m.p.procesar("retiro", t.xdr);
    expect(await m.p.reconciliar()).toBe(true);
    m.estado.ahora += 20_000;
    expect(await m.p.reconciliar()).toBe(true);
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
  });

  it("sin nada en el aire la vuelta no deja rastro en la bitácora: con los pagos apagados es la de siempre", async () => {
    const m = await montar({ PAGOS_PREMIO: "0", RETIROS: "0" });
    expect(await m.p.reconciliar()).toBe(false);
    expect(m.registros).toEqual([]);
  });

  it("(ataque) con más pagos en el aire que los que mira una vuelta, la alarma rota: el último también se cierra", async () => {
    const m = await montar();
    const hashes: string[] = [];
    for (let i = 0; i <= PENDIENTES_POR_VUELTA; i++) {
      const t = retiro(Keypair.random());
      await m.p.procesar("retiro", t.xdr);
      hashes.push(t.hash);
      m.estado.ahora += 1;
    }
    const ultimo = hashes[hashes.length - 1] as string;
    m.red.consultas.set(ultimo, entro(240));
    m.estado.ahora += 20_000;
    await m.p.reconciliar();
    await m.p.reconciliar();
    expect(m.uso.buscar(ultimo)).toMatchObject({ estado: "ok", real: 240 });
  });

  describe("las devueltas recientes", () => {
    /** Un premio que la red rechazó al primer envío: queda devuelto y su puesto libre. */
    async function devuelto() {
      const m = await montar();
      const org = delLibro(m);
      sorteoSellado(m, org.publicKey());
      const t = premio(org);
      m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" };
      await m.p.procesar("premio", t.xdr);
      return { m, t, org };
    }

    it("(ataque) una devuelta que entró igual se cierra con lo que dice la red y vuelve a ocupar su puesto", async () => {
      const { m, t } = await devuelto();
      expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toBeNull();
      m.red.consultas.set(t.hash, entro(220));
      m.estado.ahora += 20_000;
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 220 });
      expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toEqual({ hash: t.hash, estado: "ok" });
    });

    it("mientras una devuelta todavía podría aparecer, la alarma se vuelve a pedir", async () => {
      const { m, t } = await devuelto();
      m.estado.ahora += 20_000;
      expect(await m.p.reconciliar()).toBe(true);
      expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
    });

    it("pasado vence + 600 una devuelta ya no se pregunta y la alarma no se vuelve a pedir por ella", async () => {
      const { m, t } = await devuelto();
      m.red.consultas.set(t.hash, entro(220));
      m.estado.ahora = (VENCE + 601) * 1000;
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
    });

    it("(ataque) otro pago del mismo puesto, antes de la alarma, pregunta por la devuelta: si entró, da puesto-usado y no se paga", async () => {
      const { m, t, org } = await devuelto();
      m.rpc[0]?.consultas.set(t.hash, entro(220));
      m.red.envio = { status: "PENDING" };
      const otro = premio(org, { secuencia: "101" });
      expect(await m.p.procesar("premio", otro.xdr)).toMatchObject({ estado: 409, cuerpo: { motivo: "puesto-usado", hash: t.hash } });
      expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 220 });
      expect(m.uso.buscar(otro.hash)).toBeNull();
    });

    it("(ataque) otro pago del mismo puesto con los dos RPC caídos no se paga: 502 red confirmar, sin reservar", async () => {
      const { m, org } = await devuelto();
      for (const r of m.rpc) r.caido = true;
      m.red.envio = { status: "PENDING" };
      const otro = premio(org, { secuencia: "101" });
      expect(await m.p.procesar("premio", otro.xdr)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "confirmar", pudoSalir: false } });
      expect(m.uso.buscar(otro.hash)).toBeNull();
    });

    it("otro pago del mismo puesto, con la devuelta que no entró, se paga como siempre", async () => {
      const { m, org } = await devuelto();
      m.red.envio = { status: "PENDING" };
      const otro = premio(org, { secuencia: "101" });
      expect(await m.p.procesar("premio", otro.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: otro.hash, estado: "en-camino" } });
    });
  });

  describe("(ataque) pasado vence + 600, antes de devolver se pregunta a cada RPC y a Horizon", () => {
    async function envejecido() {
      const m = await montar();
      const org = delLibro(m);
      sorteoSellado(m, org.publicKey());
      const t = premio(org);
      await m.p.procesar("premio", t.xdr);
      m.estado.ahora = (VENCE + 601) * 1000;
      return { m, t };
    }

    it("con el primer RPC en NOT_FOUND y el segundo en SUCCESS, el premio queda ok y el puesto ocupado", async () => {
      const { m, t } = await envejecido();
      m.rpc[1]?.consultas.set(t.hash, entro(210));
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 210 });
      expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toEqual({ hash: t.hash, estado: "ok" });
    });

    it("con los dos RPC en NOT_FOUND y Horizon con la transacción, se cierra por Horizon", async () => {
      const { m, t } = await envejecido();
      m.horizon.transacciones.set(t.hash, () => respuesta({ successful: true, fee_charged: "205" }));
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)).toMatchObject({ estado: "ok", real: 205 });
    });

    it("con los dos RPC y Horizon diciendo que no está, pasa a devuelto y el puesto queda libre", async () => {
      const { m, t } = await envejecido();
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
      expect(m.uso.puestoUsado(CONTRATO, SORTEO, 0)).toBeNull();
      expect(m.registros.some(([e, d]) => e === "pago-devuelto" && d?.motivo === "vencida-sin-aparecer")).toBe(true);
    });

    it("con un RPC sin contestar, o con Horizon sin contestar, queda en el aire hasta la vuelta siguiente", async () => {
      const { m, t } = await envejecido();
      (m.rpc[0] as RpcSuelto).caido = true;
      expect(await m.p.reconciliar()).toBe(true);
      expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
      (m.rpc[0] as RpcSuelto).caido = false;
      m.horizon.caido = true;
      expect(await m.p.reconciliar()).toBe(true);
      expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
      m.horizon.caido = false;
      expect(await m.p.reconciliar()).toBe(false);
      expect(m.uso.buscar(t.hash)?.estado).toBe("devuelto");
    });

    it("sin ningún RPC suelto no se devuelve nada: no hay a quién preguntarle", async () => {
      const { m, t } = await envejecido();
      const sinRpc = new PorteroDePagos({ ...m.dependencias, redesSueltas: [] });
      expect(await sinRpc.reconciliar()).toBe(true);
      expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    });
  });
});

describe("pudoSalir", () => {
  it("es verdadero solo con el hash reservado o enviado, también con el sobre envuelto, y falso con lo demás", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    expect(m.p.pudoSalir(t.xdr)).toBe(false);
    await m.p.procesar("retiro", t.xdr);
    expect(m.p.pudoSalir(t.xdr)).toBe(true);
    expect(m.p.pudoSalir(comoFeeBump(t.xdr, patrocinadora))).toBe(true);
    expect(m.p.pudoSalir("esto no es un sobre")).toBe(false);
    m.uso.cerrar(t.hash, "ok", 200);
    expect(m.p.pudoSalir(t.xdr)).toBe(false);
  });

  it("un error nuestro después de reservar escapa, y el hash sigue en el aire: el 500 dice que pudo salir", async () => {
    const m = await montar();
    const t = retiro(delLibro(m));
    m.red.enviar = async () => {
      throw new Error("algo nuestro");
    };
    await expect(m.p.procesar("retiro", t.xdr)).rejects.toThrow("algo nuestro");
    expect(m.p.pudoSalir(t.xdr)).toBe(true);
  });
});

describe("la bitácora", () => {
  it("nunca lleva la cuenta, el destino, la nota ni el sorteo", async () => {
    const m = await montar();
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const ganadora = Keypair.random().publicKey();
    const destino = Keypair.random().publicKey();
    const a = premio(org, { persona: ganadora });
    const b = retiro(org, { persona: destino, secuencia: "101" });
    await m.p.procesar("premio", a.xdr);
    m.red.consultas.set(a.hash, entro());
    m.estado.ahora += 20_000;
    await m.p.reconciliar();
    await m.p.procesar("retiro", b.xdr);
    m.red.consultas.set(b.hash, fallo());
    m.estado.ahora += 20_000;
    await m.p.reconciliar();
    m.horizon.caido = true;
    await m.p.procesar("retiro", retiro(org, { persona: destino, secuencia: "102" }).xdr);
    const toda = JSON.stringify(m.registros);
    expect(m.registros.length).toBeGreaterThan(3);
    for (const prohibido of [org.publicKey(), ganadora, destino, COBROS, SORTEO, "tk:premio", "tkz-retiro"]) {
      expect(toda, prohibido).not.toContain(prohibido);
    }
    expect(m.registros.map(([e]) => e)).toEqual(expect.arrayContaining(["pago-reservado", "pago-enviado", "pago-resultado", "alarma-pagos"]));
  });
});

// ---------- mandar un premio y retirar, cada uno con su costo ----------

describe("cada forma con su costo", () => {
  /** Dos costos de ejemplo y el de antes, que mientras dura el cambio vale en las dos formas. */
  const DOS = { COSTO_PREMIO: "1.20", COSTO_RETIRO: "0.30" };
  const CAMBIO = { ...DOS, COSTO_RETIRO_ANTES: "0.50" };
  type Forma = "premio" | "retiro";
  /** Manda un pago de esa forma con ese costo y dice cómo le fue: `ok` o la razón del rechazo. */
  async function mandar(env: Partial<Env>, forma: Forma, costo: string): Promise<string> {
    const m = await montar(env);
    const org = delLibro(m);
    sorteoSellado(m, org.publicKey());
    const t = forma === "premio" ? premio(org, { costo }) : retiro(org, { costo });
    const r = await m.p.procesar(forma, t.xdr);
    if (r.estado !== 200) {
      expect(m.red.enviados).toHaveLength(0);
      return `${String(r.cuerpo.razon)}/${String(r.cuerpo.detalle)}`;
    }
    // Lo guardado es lo que ese pago trajo: con eso la cuenta de cobros lo reconoce, y con otro monto no.
    const pagado = Math.round(Number(costo) * 1e7);
    expect(m.uso.costoDeRetiro([t.hash], org.publicKey(), pagado)).toBe(true);
    expect(m.uso.costoDeRetiro([t.hash], org.publicKey(), pagado + 1)).toBe(false);
    return "ok";
  }

  it.each<[string, Partial<Env>, Forma, string, string]>([
    ["el premio con el suyo", DOS, "premio", "1.2000000", "ok"],
    ["el retiro con el suyo", DOS, "retiro", "0.3000000", "ok"],
    ["(ataque) un premio con el costo del retiro", DOS, "premio", "0.3000000", "costo-monto/segunda"],
    ["el premio de una campaña, que sale como un retiro con el costo de un premio", DOS, "retiro", "1.2000000", "ok"],
    ["en el cambio, el premio de una campaña", CAMBIO, "retiro", "1.2000000", "ok"],
    ["(ataque) un retiro con el costo de un premio y un decimal de más", CAMBIO, "retiro", "1.2000001", "costo-monto/segunda"],
    ["(ataque) un retiro con el costo de un premio y un decimal de menos", CAMBIO, "retiro", "1.1999999", "costo-monto/segunda"],
    ["(ataque) un premio con el de antes, cuando ya se sacó", DOS, "premio", "0.5000000", "costo-monto/segunda"],
    ["(ataque) un retiro con el de antes, cuando ya se sacó", DOS, "retiro", "0.5000000", "costo-monto/segunda"],
    ["en el cambio, el premio con el suyo", CAMBIO, "premio", "1.2000000", "ok"],
    ["en el cambio, el premio con el de antes", CAMBIO, "premio", "0.5000000", "ok"],
    ["en el cambio, el retiro con el suyo", CAMBIO, "retiro", "0.3000000", "ok"],
    ["en el cambio, el retiro con el de antes", CAMBIO, "retiro", "0.5000000", "ok"],
    ["(ataque) en el cambio, un premio con el costo del retiro", CAMBIO, "premio", "0.3000000", "costo-monto/segunda"],
    ["(ataque) en el cambio, uno del medio en el retiro", CAMBIO, "retiro", "0.4000000", "costo-monto/segunda"],
    ["(ataque) en el cambio, uno del medio en el premio", CAMBIO, "premio", "0.8000000", "costo-monto/segunda"],
    ["(ataque) en el cambio, el de antes con un decimal de menos", CAMBIO, "retiro", "0.4999999", "costo-monto/segunda"],
    ["(ataque) en el cambio, el de ahora con un decimal de más", CAMBIO, "retiro", "0.3000001", "costo-monto/segunda"],
  ])("%s", async (_nombre, env, forma, costo, sale) => {
    expect(await mandar(env, forma, costo)).toBe(sale);
  });

  it("cada pago con el de antes se anota, para saber cuándo ya no lo usa nadie", async () => {
    const conAntes = await montar(CAMBIO);
    const org = delLibro(conAntes);
    await conAntes.p.procesar("retiro", retiro(org, { costo: "0.5000000" }).xdr);
    expect(conAntes.registros).toContainEqual(["pago-con-el-costo-de-antes", { forma: "retiro" }]);
    const conElNuevo = await montar(CAMBIO);
    await conElNuevo.p.procesar("retiro", retiro(delLibro(conElNuevo), { costo: "0.3000000" }).xdr);
    expect(conElNuevo.registros.map(([e]) => e)).not.toContain("pago-con-el-costo-de-antes");
  });

  it("en el cambio, los campos de siempre dicen el de antes y el campo nuevo dice los que se aceptan", async () => {
    const m = await montar(CAMBIO);
    const antes = { usdc: "0.50", monto: 5_000_000 };
    expect(m.p.cupoDe(Keypair.random().publicKey())).toEqual({
      premio: true,
      retiro: true,
      altaPremio: false,
      costoRetiro: antes,
      costoPremio: antes,
      costos: { premio: [{ usdc: "1.20", monto: 12_000_000 }, antes], retiro: [{ usdc: "0.30", monto: 3_000_000 }, antes] },
      enCurso: null,
    });
    const soloRetiro = await montar({ ...CAMBIO, PAGOS_PREMIO: "0" });
    // El premio de una campaña sale por el retiro: su costo se dice aunque el pago de premios de un sorteo esté apagado.
    expect(soloRetiro.p.cupoDe(Keypair.random().publicKey())).toMatchObject({ premio: false, costoPremio: antes, costos: { premio: [{ monto: 12_000_000 }, antes] } });
    const sinPremioPropio = await montar({ COSTO_RETIRO: "0.30", COSTO_RETIRO_ANTES: "0.50", PAGOS_PREMIO: "0" });
    expect(sinPremioPropio.p.cupoDe(Keypair.random().publicKey())).toMatchObject({ costoPremio: null, costos: { premio: [] } });
  });

  it("sin el de antes, cada campo dice lo suyo y no hay campo nuevo", async () => {
    const m = await montar(DOS);
    const bloque = m.p.cupoDe(Keypair.random().publicKey());
    expect(bloque).toMatchObject({ costoRetiro: { usdc: "0.30", monto: 3_000_000 }, costoPremio: { usdc: "1.20", monto: 12_000_000 } });
    expect(bloque).not.toHaveProperty("costos");
  });

  it("el estado dice el costo de cada forma, y el de antes solo mientras se acepta", async () => {
    const cero = () => ({ cuantos: 0, monto: 0 });
    const bloque = (await montar(CAMBIO)).p.resumenDeEstado(T0, cero);
    expect(bloque).toMatchObject({ premio: { costo: { usdc: "1.20" } }, retiro: { costo: { usdc: "0.30" } }, costoDeAntes: { usdc: "0.50", monto: 5_000_000 } });
    expect((await montar(DOS)).p.resumenDeEstado(T0, cero)).not.toHaveProperty("costoDeAntes");
  });

  it("con las dos nuevas sin definir, vacías o con un espacio, contesta y acepta lo mismo que siempre", async () => {
    const cuenta = Keypair.random().publicKey();
    const deSiempre = await montar();
    for (const v of ["", " "]) {
      const env = { COSTO_PREMIO: v, COSTO_RETIRO_ANTES: v };
      const m = await montar(env);
      expect(JSON.stringify(m.p.cupoDe(cuenta))).toBe(JSON.stringify(deSiempre.p.cupoDe(cuenta)));
      expect(JSON.stringify(m.p.resumenDeEstado(T0, () => ({ cuantos: 0, monto: 0 })))).toBe(JSON.stringify(deSiempre.p.resumenDeEstado(T0, () => ({ cuantos: 0, monto: 0 }))));
      for (const forma of ["premio", "retiro"] as const) {
        expect(await mandar(env, forma, "0.5000000")).toBe("ok");
        expect(await mandar(env, forma, "0.4900000")).toBe("costo-monto/segunda");
      }
    }
  });
});

// ---------- lo que se ve de afuera ----------

describe("el bloque pagos de /cupo", () => {
  it("dice las tres formas, el costo de cada una y lo que está en curso", async () => {
    const m = await montar();
    const org = delLibro(m);
    expect(m.p.cupoDe(org.publicKey())).toEqual({
      premio: true,
      retiro: true,
      altaPremio: false,
      costoRetiro: { usdc: "0.50", monto: COSTO },
      costoPremio: { usdc: "0.50", monto: COSTO },
      enCurso: null,
    });
    const t = retiro(org);
    await m.p.procesar("retiro", t.xdr);
    expect(m.p.cupoDe(org.publicKey())).toMatchObject({ enCurso: { hash: t.hash, forma: "retiro", vence: VENCE } });
    // Otra cuenta no ve el pago de esta.
    expect(m.p.cupoDe(Keypair.random().publicKey())).toMatchObject({ enCurso: null });
  });

  it("una forma pausada o con el portero apagado se dice apagada, y el costo sigue", async () => {
    const m = await montar();
    m.cupos.fijarAjuste("pagos_premio_pausado", "1", T0);
    expect(m.p.cupoDe(Keypair.random().publicKey())).toMatchObject({ premio: false, retiro: true });
    m.estado.modo = "pollar";
    expect(m.p.cupoDe(Keypair.random().publicKey())).toMatchObject({ premio: false, retiro: false, costoRetiro: { usdc: "0.50", monto: COSTO } });
  });

  it("no aparece con las tres variables apagadas, y con solo el alta prendida aparece con todo en falso", async () => {
    const apagado = await montar({ PAGOS_PREMIO: "0", RETIROS: "0" });
    expect(apagado.p.cupoDe(Keypair.random().publicKey())).toBeNull();
    const soloAlta = await montar({ PAGOS_PREMIO: "0", RETIROS: "0", ALTAS_PREMIO: "1" });
    expect(soloAlta.p.cupoDe(Keypair.random().publicKey())).toEqual({
      premio: false,
      retiro: false,
      altaPremio: false,
      costoRetiro: null,
      costoPremio: null,
      enCurso: null,
    });
  });

  it("pagosPrendidos mira las tres", async () => {
    expect(pagosPrendidos({ pagosPremio: false, retiros: false, altasPremio: false })).toBe(false);
    expect(pagosPrendidos({ pagosPremio: false, retiros: false, altasPremio: true })).toBe(true);
    expect(pagosPrendidos({ pagosPremio: true, retiros: false, altasPremio: false })).toBe(true);
  });
});

describe("el bloque pagos de /estado", () => {
  const sinCostos = () => ({ cuantos: 0, monto: 0 });

  it("con todo prendido dice cada forma, el gasto, los topes y los costos cobrados", async () => {
    const m = await montar();
    const org = delLibro(m);
    const t = retiro(org);
    await m.p.procesar("retiro", t.xdr);
    m.red.consultas.set(t.hash, entro(300));
    m.estado.ahora += 20_000;
    await m.p.reconciliar();
    expect(m.p.resumenDeEstado(m.estado.ahora, () => ({ cuantos: 2, monto: 10_000_000 }))).toEqual({
      premio: { prendido: true, pausado: false, enElAire: 0, ok24h: 0, fallo24h: 0, costo: { usdc: "0.50", monto: COSTO } },
      retiro: { prendido: true, pausado: false, enElAire: 0, ok24h: 1, fallo24h: 0, costo: { usdc: "0.50", monto: COSTO } },
      altaPremio: { prendido: false, pausado: false, hoy: 0 },
      gasto24h: 300,
      topeStroops: 20_000_000,
      rechazosPorDia: 20,
      altasPremioDia: 100,
      costosRetiro24h: 2,
      cobradoRetiros24h: "1",
    });
  });

  it("los topes que se movieron en caliente salen con su valor de ahora", async () => {
    const m = await montar();
    m.cupos.fijarAjuste("tope_pagos_stroops", "30000000", T0);
    m.cupos.fijarAjuste("pagos_rechazos_dia", "40", T0);
    m.cupos.fijarAjuste("altas_premio_dia", "200", T0);
    expect(m.p.resumenDeEstado(T0, sinCostos)).toMatchObject({ topeStroops: 30_000_000, rechazosPorDia: 40, altasPremioDia: 200 });
  });

  it("apagado y sin nada en el día no aparece, pero con una pausa puesta sí, y con un pago en el aire también", async () => {
    const m = await montar({ PAGOS_PREMIO: "0", RETIROS: "0" });
    expect(m.p.resumenDeEstado(T0, sinCostos)).toBeNull();
    m.cupos.fijarAjuste("retiros_pausado", "1", T0);
    expect(m.p.resumenDeEstado(T0, sinCostos)).toMatchObject({
      premio: { prendido: false, pausado: false },
      retiro: { prendido: false, pausado: true },
      altaPremio: { prendido: false, pausado: false, hoy: 0 },
    });
    const n = await montar({ PAGOS_PREMIO: "0", RETIROS: "0" });
    n.uso.reservar(
      {
        hash: "a".repeat(64),
        envuelta: null,
        forma: "retiro",
        cuenta: Keypair.random().publicKey(),
        delLibro: true,
        estimado: 30_000,
        vence: VENCE,
        premio: null,
        costo: COSTO,
      },
      T0,
      { topePagos: 20_000_000, rechazosPorDia: 20 },
    );
    expect(n.p.resumenDeEstado(T0, sinCostos)).toMatchObject({ gasto24h: 30_000, retiro: { enElAire: 1 } });
  });

  it("sin las tablas no hay bloque", async () => {
    const m = await montar();
    Object.defineProperty(m.uso, "disponible", { value: () => false });
    expect(m.p.resumenDeEstado(T0, sinCostos)).toBeNull();
  });
});

// ---------- fuera de la clase ----------

describe("vueltaDeRonda", () => {
  /** Una tabla de mentira con `n` filas en orden, leída como la lee `UsoDePagos`: después de un punto y a lo sumo `max`. */
  function tabla(n: number) {
    const filas = Array.from({ length: n }, (_, i) => ({ creado: i, hash: i.toString(16).padStart(64, "0") }) as FilaDePago);
    const leer = (desde: { creado: number; hash: string } | null, max: number) =>
      filas.filter((f) => desde === null || f.creado > desde.creado).slice(0, max);
    return { filas, leer };
  }

  it("con 120 filas y 50 por vuelta, tres vueltas miran todas, cada una una sola vez, y la cuarta vuelve a empezar", () => {
    const { leer } = tabla(120);
    const vistas: number[] = [];
    let desde: { creado: number; hash: string } | null = null;
    for (let i = 0; i < 3; i++) {
      const v = vueltaDeRonda(leer, desde, 50);
      vistas.push(...v.filas.map((f) => f.creado));
      desde = v.siguiente;
    }
    expect(new Set(vistas).size).toBe(120);
    expect(vueltaDeRonda(leer, desde, 50).filas[0]?.creado).toBe(30);
  });

  it("con menos filas que las de una vuelta, las mira todas y la siguiente empieza desde el principio", () => {
    const { leer } = tabla(7);
    const v = vueltaDeRonda(leer, null, 50);
    expect(v.filas).toHaveLength(7);
    expect(v.siguiente).toBeNull();
  });

  it("si después del punto quedan pocas, completa la vuelta desde el principio sin repetir ninguna", () => {
    const { leer } = tabla(60);
    const v = vueltaDeRonda(leer, { creado: 49, hash: "" }, 50);
    expect(v.filas.map((f) => f.creado)).toEqual([...Array.from({ length: 10 }, (_, i) => 50 + i), ...Array.from({ length: 40 }, (_, i) => i)]);
    expect(v.siguiente?.creado).toBe(39);
  });
});

describe("vueltaDeAlarma", () => {
  const sin = () => {
    const anotado: Array<[string, Record<string, string | number> | undefined]> = [];
    return { anotado, registrar: (e: string, d?: Record<string, string | number>) => void anotado.push([e, d]) };
  };

  it("si la parte de los sellos lanza, la de los pagos corre igual, se anota y se vuelve a pedir la alarma", async () => {
    const { anotado, registrar } = sin();
    let pagosCorrio = false;
    const otraVuelta = await vueltaDeAlarma(
      [
        { donde: "alarma-sellos", correr: () => Promise.reject(new TypeError("algo")) },
        { donde: "alarma-pagos", correr: async () => ((pagosCorrio = true), false) },
      ],
      registrar,
    );
    expect(pagosCorrio).toBe(true);
    expect(otraVuelta).toBe(true);
    expect(anotado).toEqual([["error-interno", { donde: "alarma-sellos", error: "TypeError" }]]);
  });

  it("si la de los pagos lanza, la de los sellos ya corrió, y también se vuelve a pedir", async () => {
    const { anotado, registrar } = sin();
    let sellosCorrio = false;
    const otraVuelta = await vueltaDeAlarma(
      [
        { donde: "alarma-sellos", correr: async () => ((sellosCorrio = true), false) },
        { donde: "alarma-pagos", correr: () => Promise.reject(new Error("otro")) },
      ],
      registrar,
    );
    expect(sellosCorrio).toBe(true);
    expect(otraVuelta).toBe(true);
    expect(anotado).toEqual([["error-interno", { donde: "alarma-pagos", error: "Error" }]]);
  });

  it("sin nada en el aire ni errores no se vuelve a pedir, y con algo en el aire de cualquiera de las dos, sí", async () => {
    const { anotado, registrar } = sin();
    const parte = (donde: "alarma-sellos" | "alarma-pagos", queda: boolean) => ({ donde, correr: async () => queda });
    expect(await vueltaDeAlarma([parte("alarma-sellos", false), parte("alarma-pagos", false)], registrar)).toBe(false);
    expect(await vueltaDeAlarma([parte("alarma-sellos", true), parte("alarma-pagos", false)], registrar)).toBe(true);
    expect(await vueltaDeAlarma([parte("alarma-sellos", false), parte("alarma-pagos", true)], registrar)).toBe(true);
    expect(anotado).toEqual([]);
  });
});

describe("armarPorteroDePagos", () => {
  it("con una dependencia que lanza devuelve null y anota error-config, sin lanzar", async () => {
    const m = await montar();
    const anotado: Array<[string, Record<string, string | number> | undefined]> = [];
    const armado = armarPorteroDePagos(
      () => {
        throw new Error("no se pudo armar");
      },
      (e, d) => void anotado.push([e, d]),
    );
    expect(armado).toBeNull();
    expect(anotado).toEqual([["error-config", { faltaAltas: "pagos" }]]);
    // Con una dependencia que lanza al leerse, también.
    const conGetter = { ...m.dependencias };
    Object.defineProperty(conGetter, "cfg", {
      get() {
        throw new Error("cfg roto");
      },
    });
    expect(armarPorteroDePagos(() => conGetter, (e, d) => void anotado.push([e, d]))).toBeNull();
    expect(anotado).toHaveLength(2);
  });

  it("con todo en orden devuelve el portero y no anota nada", async () => {
    const m = await montar();
    const anotado: unknown[] = [];
    const armado = armarPorteroDePagos(() => m.dependencias, (...a) => void anotado.push(a));
    expect(armado).toBeInstanceOf(PorteroDePagos);
    expect(anotado).toEqual([]);
  });
});

// ---------- el premio de una campaña, cuando el portero sabe quién ganó ----------

describe("el premio de un evento pagado se manda como premio", () => {
  const PRIMERO = { evento: "evt-1", puesto: 0 };
  const OTRO = { evento: "evt-2", puesto: 3 };
  /** Una empresa con dos eventos pagados y una persona que ganó 20 en cada uno, con la misma cuenta. */
  async function conEventos(env: Partial<Env> = {}) {
    const m = await montar({ COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", ...env });
    const [empresa, gana] = [Keypair.random(), Keypair.random().publicKey()];
    const ganadoras = new Ganadoras(m.sql);
    for (const p of [PRIMERO, OTRO]) {
      new Altas(m.sql, m.cupos).admitirOrganizadora({ cuenta: empresa.publicKey(), evento: p.evento, sorteos: 3, dias: 10, topeDia: 30, abierta: true }, T0);
      ganadoras.anotar({ ...p, organizadora: empresa.publicKey(), cuenta: gana, monto: 200_000_000n, hasta: T0 + 7 * DIA_MS, mandado: false }, T0);
    }
    m.dependencias.ganadoras = ganadoras;
    const sobre = (extra: Partial<VariantePago> = {}) => retiro(empresa, { persona: gana, monto: "20.0000000", costo: "1.2000000", ...extra });
    const mandados = () => m.sql.exec("SELECT evento FROM ganadoras WHERE mandada IS NOT NULL").toArray().map((f) => f.evento);
    return { m, empresa, gana, sobre, mandados };
  }
  const VA_COMO_PREMIO = { estado: 409, cuerpo: { motivo: "va-como-premio", pudoSalir: false } };
  const COMO_RETIRO = { estado: 200, cuerpo: { forma: "retiro", status: "PENDING" } };

  it("el retiro dice que va como premio, el mismo sobre sale por esa forma, y al entrar queda mandado ese y no el otro igual", async () => {
    const { m, sobre, empresa, mandados } = await conEventos();
    const t = sobre();
    expect(await m.p.procesar("retiro", t.xdr, OTRO)).toEqual(VA_COMO_PREMIO);
    expect(m.red.enviados).toHaveLength(0);
    expect(await m.p.procesar("premio", t.xdr, OTRO)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash, forma: "premio", status: "PENDING" } });
    expect(m.uso.buscar(t.hash)).toMatchObject({ forma: "premio", contrato: "campana", sorteo: "evt-2", puesto: 3, cuenta: empresa.publicKey() });
    expect(mandados()).toEqual([]);
    m.red.consultas.set(t.hash, entro());
    m.estado.ahora += 60_000;
    await m.p.reconciliar();
    expect(mandados()).toEqual(["evt-2"]);
    // El de ese evento ya se mandó: otro envío sale como siempre. El del otro evento sigue yendo como premio.
    const [mas, primero] = [sobre({ secuencia: "101" }), sobre({ secuencia: "102" })];
    expect(await m.p.procesar("premio", mas.xdr, OTRO)).toMatchObject({ estado: 403, cuerpo: { motivo: "sin-premio" } });
    expect(await m.p.procesar("retiro", mas.xdr, OTRO)).toMatchObject(COMO_RETIRO);
    m.red.consultas.set(mas.hash, entro());
    expect(await m.p.procesar("retiro", primero.xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    expect(mandados()).toEqual(["evt-2"]);
  });

  it("mandarlo suelta lo que se apartó para él una sola vez, lo pida como lo pida el sitio. Si falla vuelve a quedar apartado, y al entrar queda mandado", async () => {
    const { m, sobre, empresa, mandados } = await conEventos();
    expect(m.cupos.usarApartado({ evento: 60, premio: 50, gente: 24, firma: 10, cierres: 4, topeRed: 150_000_000 })).toBe(true);
    m.cupos.apartado?.anotar("evt-1", 3, true, T0);
    const quedan = () => (m.cupos.apartado?.premiosDe(empresa.publicKey(), m.estado.ahora) ?? 0) / 50;
    const uno = sobre();
    expect(await m.p.procesar("retiro", uno.xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    expect(quedan()).toBe(3);
    await m.p.procesar("premio", uno.xdr, PRIMERO);
    await m.p.procesar("premio", uno.xdr, PRIMERO);
    expect([quedan(), mandados()]).toEqual([2, []]);
    m.red.consultas.set(uno.hash, fallo());
    m.estado.ahora += 60_000;
    await m.p.reconciliar();
    expect([quedan(), mandados()]).toEqual([3, []]);
    const dos = sobre({ secuencia: "101" });
    await m.p.procesar("premio", dos.xdr, PRIMERO);
    m.red.consultas.set(dos.hash, entro());
    m.estado.ahora += 60_000;
    await m.p.reconciliar();
    expect([quedan(), mandados()]).toEqual([2, ["evt-1"]]);
  });

  it("si al darlo por mandado algo falla, el pago tampoco queda cerrado: la vuelta siguiente hace las dos cosas", async () => {
    const { m, sobre, mandados } = await conEventos();
    const t = sobre();
    await m.p.procesar("premio", t.xdr, PRIMERO);
    m.red.consultas.set(t.hash, entro());
    m.estado.ahora += 60_000;
    const sirve = m.dependencias.ganadoras;
    m.dependencias.ganadoras = { debe: () => true, mandada: () => { throw new Error("sin lugar"); } };
    await expect(m.p.reconciliar()).rejects.toThrow("sin lugar");
    expect(m.uso.buscar(t.hash)?.estado).toBe("enviado");
    m.dependencias.ganadoras = sirve ?? null;
    await m.p.reconciliar();
    expect([m.uso.buscar(t.hash)?.estado, mandados()]).toEqual(["ok", ["evt-1"]]);
  });

  it("una página de antes, que no dice el puesto, suelta lo apartado y el envío sale como siempre", async () => {
    const { m, sobre } = await conEventos();
    expect(await m.p.procesar("retiro", sobre().xdr, { evento: "evt-1", puesto: null })).toMatchObject(COMO_RETIRO);
    expect(await m.p.procesar("premio", sobre({ secuencia: "101" }).xdr, { evento: "evt-1", puesto: null })).toMatchObject({ estado: 400 });
  });

  it("uno que entró y falló no queda mandado y se puede mandar de nuevo. Con uno en el aire, el segundo dice cuál es", async () => {
    const { m, sobre, mandados } = await conEventos();
    const [uno, dos] = [sobre(), sobre({ secuencia: "101" })];
    await m.p.procesar("premio", uno.xdr, PRIMERO);
    expect(await m.p.procesar("premio", dos.xdr, PRIMERO)).toMatchObject({ estado: 409, cuerpo: { motivo: "puesto-usado", hash: uno.hash } });
    m.red.consultas.set(uno.hash, fallo());
    m.estado.ahora += 60_000;
    await m.p.reconciliar();
    expect(mandados()).toEqual([]);
    expect(await m.p.procesar("premio", dos.xdr, PRIMERO)).toMatchObject({ estado: 200 });
  });

  it("otro monto, otro costo, otro evento, otra persona u otra empresa salen como siempre, y nunca como premio", async () => {
    const casos: Array<[string, Partial<VariantePago>, typeof PRIMERO | null, number]> = [
      ["otro monto", { monto: "35.0000000" }, PRIMERO, 403],
      ["el costo de un retiro", { costo: "0.3000000" }, PRIMERO, 400],
      ["otro puesto", {}, { evento: "evt-1", puesto: 1 }, 403],
      ["otra persona", { persona: Keypair.random().publicKey() }, PRIMERO, 403],
      ["otra empresa", { firmante: Keypair.random() }, PRIMERO, 403],
      ["un retiro que no dice de qué premio es", {}, null, 400],
    ];
    for (const [caso, cambio, dice, estado] of casos) {
      const { m, sobre } = await conEventos();
      const t = sobre(cambio);
      expect((await m.p.procesar("premio", t.xdr, dice)).estado, caso).toBe(estado);
      expect(m.red.enviados, caso).toHaveLength(0);
      expect(await m.p.procesar("retiro", t.xdr, dice), caso).toMatchObject(COMO_RETIRO);
    }
  });

  it("(ataque) sin la firma de la empresa no se dice nada de si esa cuenta ganó", async () => {
    const { m, sobre } = await conEventos();
    expect(await m.p.procesar("retiro", sobre({ firmas: [Keypair.random()] }).xdr, PRIMERO)).toMatchObject({ estado: 400, cuerpo: { razon: "firma" } });
  });

  it("si la forma premio no lo atendería, sale como retiro: nadie se queda sin cobrar", async () => {
    const apagada = await conEventos({ PAGOS_PREMIO: "0" });
    expect(await apagada.m.p.procesar("retiro", apagada.sobre().xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
    const enPausa = await conEventos();
    enPausa.m.cupos.fijarAjuste("pagos_premio_pausado", "1", T0);
    expect(await enPausa.m.p.procesar("retiro", enPausa.sobre().xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
  });

  it.each([
    ["dos premios rechazados hacia esa cuenta, de otra empresa", 2, "fallo", false],
    ["cinco premios rechazados de la empresa", 5, "fallo", true],
    ["sesenta premios de la empresa en el día", 60, "ok", true],
  ] as const)("si lo frena un tope que tiene solo la forma premio, sale como retiro: %s", async (_, cuantos, estado, deLaEmpresa) => {
    const { m, sobre, empresa, gana } = await conEventos();
    const guardar = (n: number) =>
      m.sql.exec(
        "INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES (?, 'premio', ?, 1, 'C', ?, 0, ?, ?, ?, 600, 1)",
        n.toString(16).padStart(64, "0"),
        deLaEmpresa ? empresa.publicKey() : Keypair.random().publicKey(),
        String(n),
        huellaDeDestino(deLaEmpresa ? Keypair.random().publicKey() : gana),
        T0 - 1_000,
        estado,
      );
    for (let n = 1; n < cuantos; n++) guardar(n);
    expect(await m.p.procesar("retiro", sobre().xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    guardar(cuantos);
    const t = sobre();
    expect(await m.p.procesar("retiro", t.xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
    expect(m.uso.buscar(t.hash)).toMatchObject({ forma: "retiro", contrato: null });
  });

  it("frenado, y con un envío de ese premio devuelto hace tan poco que todavía puede entrar, no se pasa a retiro hasta que venza", async () => {
    const { m, sobre, gana } = await conEventos();
    const guardar = (n: number, estado: string, contrato: string, vence: number) =>
      m.sql.exec(
        "INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES (?, 'premio', 'G', 1, ?, 'evt-1', 0, ?, ?, ?, 600, ?)",
        String(n).repeat(64),
        contrato,
        huellaDeDestino(gana),
        T0 - 1_000,
        estado,
        vence,
      );
    guardar(1, "fallo", "C", 1);
    guardar(2, "fallo", "C", 1);
    guardar(3, "devuelto", "campana", T0 / 1000 - 599);
    expect(await m.p.procesar("retiro", sobre().xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    m.sql.exec("UPDATE pagos_portero SET vence = vence - 2 WHERE estado = 'devuelto'");
    expect(await m.p.procesar("retiro", sobre().xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
  });

  it("con otro envío en el aire no se pasa a retiro: ni del mismo premio, que se pagaría dos veces, ni del otro", async () => {
    const { m, sobre } = await conEventos();
    const uno = sobre();
    await m.p.procesar("premio", uno.xdr, PRIMERO);
    const dos = sobre({ secuencia: "101" });
    expect(await m.p.procesar("retiro", dos.xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    expect(await m.p.procesar("premio", dos.xdr, PRIMERO)).toMatchObject({ estado: 409, cuerpo: { motivo: "puesto-usado", hash: uno.hash } });
    expect(await m.p.procesar("retiro", dos.xdr, OTRO)).toEqual(VA_COMO_PREMIO);
    expect(m.red.enviados).toHaveLength(1);
  });

  it("con otro envío que la red ya cerró, mira el tope que sigue antes de decir que va como premio: si lo frenaría, sale como retiro", async () => {
    const { m, sobre, gana } = await conEventos();
    const guardar = (n: number) =>
      m.sql.exec(
        "INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES (?, 'premio', 'G', 1, 'C', ?, 0, ?, ?, 'fallo', 600, 1)",
        String(n).repeat(64),
        String(n),
        huellaDeDestino(gana),
        T0 - 1_000,
      );
    const otro = sobre();
    await m.p.procesar("premio", otro.xdr, OTRO);
    guardar(1);
    guardar(2);
    const t = sobre({ secuencia: "101" });
    // Sin saber qué fue del otro no se pasa a retiro: los dos podrían entrar.
    expect(await m.p.procesar("retiro", t.xdr, PRIMERO)).toEqual(VA_COMO_PREMIO);
    m.red.consultas.set(otro.hash, entro());
    expect(await m.p.procesar("retiro", t.xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
  });

  it("cuando se borra quién ganó, el pago queda sin evento, sin puesto y sin a quién. En el aire espera a cerrarse, y nada de eso va al exporte", async () => {
    const { m, sobre } = await conEventos();
    const [t, deSorteo] = [sobre(), "f".repeat(64)];
    await m.p.procesar("premio", t.xdr, PRIMERO);
    m.sql.exec("INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES (?, 'premio', 'G', 1, 'C', '7', 0, 'h', ?, 'ok', 600, 1)", deSorteo, T0);
    // El otro premio, que ya salió y todavía está en plazo.
    m.sql.exec("INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES ('e', 'premio', 'G', 1, 'campana', 'evt-2', 3, 'h', ?, 'ok', 600, 1)", T0);
    const suyo = () => m.uso.buscar(t.hash);
    const exportado = () => m.uso.exportar().pagos_portero.find((f) => f.hash === t.hash);
    const SIN_NADA = { contrato: "campana", sorteo: null, puesto: null };
    m.uso.olvidarCampanas();
    expect(suyo()).toMatchObject({ sorteo: "evt-1", puesto: 0 });
    expect(exportado()).toMatchObject({ ...SIN_NADA, destino_huella: null, estado: "enviado" });
    m.sql.exec("DELETE FROM ganadoras WHERE evento = 'evt-1'");
    m.uso.olvidarCampanas();
    expect(suyo()).toMatchObject({ sorteo: "evt-1", puesto: 0, estado: "enviado" });
    m.uso.cerrar(t.hash, "ok", 200);
    m.uso.olvidarCampanas();
    expect(suyo()).toMatchObject({ ...SIN_NADA, destinoHuella: null, estado: "ok", real: 200 });
    expect(m.uso.buscar("e")).toMatchObject({ sorteo: "evt-2", puesto: 3, destinoHuella: "h" });
    // El de un sorteo se queda entero, también en el exporte.
    expect(m.uso.buscar(deSorteo)).toMatchObject({ sorteo: "7", puesto: 0, destinoHuella: "h" });
    expect(m.uso.exportar().pagos_portero.find((f) => f.hash === deSorteo)).toMatchObject({ sorteo: "7", puesto: 0, destino_huella: "h" });
    // Y sin esos datos se borra igual a los 35 días.
    m.uso.purgar(T0 + 36 * DIA_MS);
    expect(suyo()).toBeNull();
  });

  it("a una cuenta que pide una nota le llega con ella, como cuando salía por el retiro", async () => {
    const { m, sobre, gana } = await conEventos();
    m.horizon.cuentas.set(gana, () => respuesta({ id: "G", balances: [nativo, linea], data: { "config.memo_required": "MQ==" } }));
    expect(await m.p.procesar("premio", sobre({ nota: Memo.id("12345") }).xdr, PRIMERO)).toMatchObject({ estado: 200, cuerpo: { forma: "premio" } });
  });

  it("los pagos de una campaña se borran con el resto. Los premios de un sorteo se quedan", async () => {
    const { m, sobre } = await conEventos();
    const t = sobre();
    await m.p.procesar("premio", t.xdr, PRIMERO);
    m.uso.cerrar(t.hash, "ok", 200);
    m.uso.purgar(T0 + 36 * DIA_MS);
    expect(m.uso.buscar(t.hash)).toBeNull();
  });

  it("(todo apagado) sin nadie anotado, decir de qué premio es no cambia nada", async () => {
    const { m, sobre } = await conEventos();
    m.sql.exec("DELETE FROM ganadoras");
    expect(await m.p.procesar("retiro", sobre().xdr, PRIMERO)).toMatchObject(COMO_RETIRO);
  });
});
