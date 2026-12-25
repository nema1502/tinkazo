import { Account, Asset, Keypair, Memo, Networks, Operation, StrKey, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { CosignRequest } from "@pollar/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USDC_MAINNET } from "./pagos";
import { almacenEnMemoria, reiniciar } from "./pollar-falso";

/**
 * Comprar eventos con Mis dólares (`comprar` de `wallet-pollar.ts`): lo que armó la página pasa la regla de la compra, se firma con el
 * voto por contenido sin el patrocinio del proveedor y lo firmado va al servicio de comisiones. Nunca vuelve al envío del proveedor, nunca
 * usa pagar con saldo, y con un pago en el aire no se arma otro. Con el cliente, el servicio y la red de mentira.
 */

const h = await vi.hoisted(async () => (await import("./pollar-falso")).estadoPollarFalso());

vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: h.red }));
vi.mock("@pollar/core", async (orig) => {
  const real = await orig<typeof import("@pollar/core")>();
  const { clienteFalso } = await import("./pollar-falso");
  return { ...real, PollarClient: clienteFalso(h) };
});

const { pollarWallet, leerMarcaDeLaCuenta } = await import("./wallet-pollar");
const { marcaDeLaCompra } = await import("./compra-en-camino");
const kit = await vi.importActual<typeof import("@pollar/core")>("@pollar/core");
const kitReal = new kit.CosignManager({
  api: {} as never,
  keyManager: {} as never,
  logger: { debug() {}, info() {}, warn() {}, error() {} } as never,
  networkPassphrase: () => Networks.PUBLIC,
  onRequest: () => undefined,
});

const persona = Keypair.random();
const P = persona.publicKey();
const COBROS = Keypair.random().publicKey();
const SUB = "sub-org-de-la-cuenta";
const CONTRATO = StrKey.encodeContract(new Uint8Array(32).fill(7));
const ID = "pedido-1";
const PORTERO = "https://portero.prueba";
/** La hora fija de las pruebas, en segundos: lo armado vence a los 240 segundos de esta hora. */
const AHORA = 1_800_000_000;
const usdc = new Asset(USDC_MAINNET.code, USDC_MAINNET.issuer);

/** La compra como la arma la página: un pago de 2,45 a la cuenta de cobros, con la nota de la orden. */
const NOTA = "tk:o:7KQ2M9XA";
function armarCompra(o: { monto?: string; a?: string; nota?: string; secuencia?: string } = {}): Transaction {
  return new TransactionBuilder(new Account(P, o.secuencia ?? "10"), { fee: "1000", networkPassphrase: Networks.PUBLIC })
    .addOperation(Operation.payment({ destination: o.a ?? COBROS, asset: usdc, amount: o.monto ?? "2.4500000" }))
    .addMemo(Memo.text(o.nota ?? NOTA))
    .setTimeout(240)
    .build();
}
const PEDIDO = { cuenta: P, destino: COBROS, monto: "2.45", nota: NOTA };

const hashDe = (t: { hash(): Uint8Array }): string => Buffer.from(t.hash()).toString("hex");
const firmada = (t: Transaction): string => {
  const copia = TransactionBuilder.fromXDR(t.toXDR(), Networks.PUBLIC) as Transaction;
  copia.sign(persona);
  return copia.toXDR();
};

type Pedido = Record<string, unknown> & { id: string };
function pedidoDe(t: Transaction, cambios: Partial<Pedido> = {}): Pedido {
  return {
    id: ID,
    kind: "TX",
    network: "STELLAR",
    status: "PENDING",
    intent: "sign",
    account: P,
    signWith: P,
    refreshable: false,
    unsignedPayload: t.toXDR(),
    payloadHash: hashDe(t),
    activityId: null,
    subOrgId: SUB,
    ...cambios,
  };
}
const aprobado = (p: Pedido, extra: Partial<Pedido> = {}): Pedido => ({ ...p, status: "APPROVED", activityId: "actividad-1", ...extra });
function elKitDevuelve(pedido: Pedido): void {
  h.impl.signTx = async () => ({ status: "cosign_pending", request: structuredClone(pedido) });
}
/** La firma sale bien: el kit devuelve el pedido, el voto sale y lo firmado es la transacción `t`. */
function laFirmaSale(t: Transaction): void {
  const pedido = pedidoDe(t);
  elKitDevuelve(pedido);
  h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(pedido, { signedXdr: firmada(t) }) });
}

/* --------------------------------------------------------- el servicio de comisiones y la red, de mentira */

interface Respuesta {
  estado: number;
  cuerpo: unknown;
}
const servicio = {
  pagos: null as Record<string, unknown> | null,
  /** Lo que contesta cada pedido del pago, en orden. Sin respuesta en la fila, un corte. */
  respuestas: [] as Respuesta[],
  /** Lo que dice la red de cada hash. */
  enLaRed: new Map<string, Respuesta>(),
};
const pedidosAlPago: Array<{ forma: unknown; xdr: unknown }> = [];
const consultasAlCupo: string[] = [];
const consultasALaRed: string[] = [];
const pagosDeSiempre = (): Record<string, unknown> => ({
  premio: true,
  retiro: true,
  compra: true,
  altaPremio: false,
  costoRetiro: { usdc: "0.50", monto: 5_000_000 },
  enCurso: null,
});
const tomado = (t: Transaction, estado = "ok"): Respuesta => ({
  estado: 200,
  cuerpo: { hash: hashDe(t), forma: "compra", vence: AHORA + 240, status: "PENDING", estado },
});

const marcaViva = (nota = NOTA): boolean => (leerMarcaDeLaCuenta(marcaDeLaCompra(nota)) ?? 0) > AHORA;
const veces = (nombre: string): number => h.llamadas.filter((n) => n === nombre).length;
const avisos = (): string => vi.mocked(console.warn).mock.calls.flat().map(String).join("\n");
/**
 * Espera a `p` con el reloj de mentira: lo adelanta de a medio segundo, dejando correr lo pendiente en cada paso, hasta
 * que termina. Así una espera de la billetera vence sin reloj de verdad, aunque se pida después de empezar.
 */
async function conElReloj<T>(p: Promise<T>): Promise<T> {
  let listo = false;
  void p.then(
    () => {
      listo = true;
    },
    () => {
      listo = true;
    },
  );
  for (let i = 0; i < 400 && !listo; i++) await vi.advanceTimersByTimeAsync(500);
  return p;
}
beforeEach(() => {
  reiniciar(h);
  h.red.contractId = CONTRATO;
  servicio.pagos = pagosDeSiempre();
  servicio.respuestas = [];
  servicio.enLaRed = new Map();
  pedidosAlPago.length = 0;
  consultasAlCupo.length = 0;
  consultasALaRed.length = 0;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(AHORA * 1000));
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
  vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  vi.stubEnv("VITE_RETIRO_COSTO", "0.50");
  vi.stubEnv("VITE_RETIRO_CUENTA", COBROS);
  vi.stubGlobal("sessionStorage", almacenEnMemoria());
  vi.stubGlobal("localStorage", almacenEnMemoria());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const json = (r: Respuesta): Response => new Response(JSON.stringify(r.cuerpo), { status: r.estado });
      if (u.startsWith(`${PORTERO}/v1/patrocinio/cupo?`)) {
        consultasAlCupo.push(u);
        return json({ estado: 200, cuerpo: { red: "mainnet", rige: "portero", ...(servicio.pagos ? { pagos: servicio.pagos } : {}) } });
      }
      if (u === `${PORTERO}/v1/patrocinio/pago`) {
        pedidosAlPago.push(JSON.parse(String(init?.body)) as { forma: unknown; xdr: unknown });
        const r = servicio.respuestas.shift();
        if (!r) throw new TypeError("el servicio no contesta");
        return json(r);
      }
      const enLaRed = /\/transactions\/([0-9a-f]{64})$/.exec(u);
      if (enLaRed) {
        consultasALaRed.push(enLaRed[1] as string);
        return json(servicio.enLaRed.get(enLaRed[1] as string) ?? { estado: 404, cuerpo: { status: 404 } });
      }
      throw new TypeError("la prueba no conoce ese pedido");
    }),
  );
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  h.billetera = { address: P, provisioning: "READY", existsOnStellar: true };
  pollarWallet.address = P;
  const recuperacion = { required: true, configured: true, subOrgId: SUB, email: { address: null, verified: false }, passkeys: [], devices: [] };
  h.impl["recovery.status"] = async () => recuperacion;
  h.impl.verify = (r: CosignRequest) => kitReal.verify(r);
});

afterEach(async () => {
  expect(h.llamadas).not.toContain("approve");
  expect(h.llamadas).not.toContain("cancel");
  expect(h.llamadas).not.toContain("signAndSubmitTx");
  expect(h.llamadas).not.toContain("submitTx");
  expect(h.llamadas).not.toContain("reject");
  await pollarWallet.disconnect();
  h.red.contractId = null;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const no = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo: { ...cuerpo, pudoSalir: false } });

describe("cuándo no se arma nada", () => {
  it("con la bandera apagada, sin el voto por contenido o fuera de la red principal, no arma el cliente ni pregunta nada", async () => {
    const AHORA_NO = { estado: "no-salio", motivo: "ahora-no" };
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "");
    expect(await pollarWallet.comprar(armarCompra().toXDR(), PEDIDO)).toEqual(AHORA_NO);
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "");
    expect(await pollarWallet.comprar(armarCompra().toXDR(), PEDIDO)).toEqual(AHORA_NO);
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    h.red.name = "testnet";
    expect(await pollarWallet.comprar(armarCompra().toXDR(), PEDIDO)).toEqual(AHORA_NO);
    expect(h.construidos).toBe(0);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("pagar con el saldo, el camino de antes, sigue apagado con la compra prendida", async () => {
    vi.stubEnv("VITE_RAMPA", "premios");
    expect(await pollarWallet.pagarOrden({ destino: COBROS, monto: "2.45", nota: NOTA })).toEqual({ estado: "no-salio", motivo: "sin-cuenta" });
    expect(veces("buildTx")).toBe(0);
    expect(veces("signTx")).toBe(0);
  });
});

describe("la regla, antes de pedir nada", () => {
  it("otro destino, otro monto, otra nota u otra cuenta no se firman ni se preguntan", async () => {
    const otra = Keypair.random().publicKey();
    const casos: [Transaction, typeof PEDIDO][] = [
      [armarCompra({ a: otra }), PEDIDO],
      [armarCompra({ a: otra }), { ...PEDIDO, destino: otra }],
      [armarCompra({ monto: "2.4600000" }), PEDIDO],
      [armarCompra({ nota: "tk:o:7KQ2M9XB" }), PEDIDO],
      [armarCompra(), { ...PEDIDO, cuenta: otra }],
    ];
    for (const [t, pedido] of casos) expect(await pollarWallet.comprar(t.toXDR(), pedido)).toEqual({ estado: "no-salio", motivo: "regla" });
    expect(veces("signTx")).toBe(0);
    expect(consultasAlCupo).toEqual([]);
  });
});

describe("lo que se pregunta antes de firmar", () => {
  it("con el servicio en pausa, o sin la compra, no se pide la firma y dice que está en pausa", async () => {
    for (const compra of [false, undefined]) {
      servicio.pagos = { ...pagosDeSiempre(), compra };
      expect(await pollarWallet.comprar(armarCompra().toXDR(), PEDIDO)).toEqual({ estado: "no-salio", motivo: "pausa" });
    }
    expect(veces("signTx")).toBe(0);
    expect(marcaViva()).toBe(false);
  });

  it("con otro pago de la cuenta en el aire no se pide la firma", async () => {
    servicio.pagos = { ...pagosDeSiempre(), enCurso: { hash: "a".repeat(64), forma: "compra", vence: AHORA + 200 } };
    expect(await pollarWallet.comprar(armarCompra().toXDR(), PEDIDO)).toEqual({ estado: "no-salio", motivo: "otro-en-curso" });
    expect(veces("signTx")).toBe(0);
  });
});

describe("la compra", () => {
  it("sale: se firma lo armado y va al servicio como compra. La marca queda hasta que alguien la vea pagada", async () => {
    const t = armarCompra();
    laFirmaSale(t);
    servicio.respuestas = [tomado(t)];
    expect(await pollarWallet.comprar(t.toXDR(), PEDIDO)).toEqual({ estado: "salio", hash: hashDe(t) });
    expect(pedidosAlPago).toEqual([{ forma: "compra", xdr: firmada(t) }]);
    expect(marcaViva()).toBe(true);
  });

  it("dos toques son un solo pago", async () => {
    const t = armarCompra();
    laFirmaSale(t);
    servicio.respuestas = [tomado(t)];
    const [a, b] = await Promise.all([pollarWallet.comprar(t.toXDR(), PEDIDO), pollarWallet.comprar(t.toXDR(), PEDIDO)]);
    expect(a).toEqual(b);
    expect(veces("signTx")).toBe(1);
    expect(pedidosAlPago).toHaveLength(1);
  });

  it("otra orden mientras la primera sigue no recibe su respuesta: dice que hay otro pago en camino, y no se anota nada suyo", async () => {
    const t = armarCompra();
    laFirmaSale(t);
    servicio.respuestas = [tomado(t)];
    const deOtra = { ...PEDIDO, nota: "tk:o:7KQ2M9XB" };
    const [a, b] = await Promise.all([pollarWallet.comprar(t.toXDR(), PEDIDO), pollarWallet.comprar(armarCompra({ nota: deOtra.nota }).toXDR(), deOtra)]);
    expect(a).toEqual({ estado: "salio", hash: hashDe(t) });
    expect(b).toEqual({ estado: "no-salio", motivo: "otro-en-curso" });
    expect(marcaViva(deOtra.nota)).toBe(false);
    expect(veces("signTx")).toBe(1);
  });

  it("lo que contesta el servicio se dice con su motivo, y no queda nada en el aire", async () => {
    const casos: [Respuesta, string][] = [
      [no(503, { motivo: "apagado", detalle: "pausado" }), "pausa"],
      [no(503, { motivo: "fondo", detalle: "presupuesto" }), "pausa"],
      [no(400, { motivo: "no-permitida", razon: "orden", detalle: "vencida" }), "vencio"],
      [no(400, { motivo: "no-permitida", razon: "orden", detalle: "cerrada" }), "vencio"],
      [no(400, { motivo: "no-permitida", razon: "orden", detalle: "pagada" }), "pagada"],
      // A la orden le falta otro monto que hace un momento: probar de nuevo la vuelve a pedir y dice cuánto.
      [no(400, { motivo: "no-permitida", razon: "monto", detalle: "orden" }), "vencio"],
      [no(400, { motivo: "fallaria", detalle: "op_underfunded" }), "sin-saldo"],
      [no(409, { motivo: "orden-usada", estado: "en-camino" }), "otro-en-curso"],
      [no(429, { motivo: "cupo-orden" }), "ahora-no"],
    ];
    for (const [respuesta, motivo] of casos) {
      const t = armarCompra();
      laFirmaSale(t);
      servicio.respuestas = [respuesta];
      expect(await pollarWallet.comprar(t.toXDR(), PEDIDO), motivo).toEqual({ estado: "no-salio", motivo });
      expect(marcaViva(), motivo).toBe(false);
    }
  });
});

describe("con un pago en el aire", () => {
  /** El servicio no contesta nunca y la red no lo tiene: queda en duda. */
  async function dejarEnDuda(t: Transaction): Promise<void> {
    laFirmaSale(t);
    expect(await conElReloj(pollarWallet.comprar(t.toXDR(), PEDIDO))).toEqual({ estado: "incierto" });
    expect(marcaViva()).toBe(true);
  }

  it("de la misma orden no se arma otro: se vuelve a mirar, y se dice cómo quedó", async () => {
    const t = armarCompra();
    await dejarEnDuda(t);
    expect(await pollarWallet.comprar(armarCompra({ secuencia: "11" }).toXDR(), PEDIDO)).toEqual({ estado: "incierto" });
    servicio.enLaRed.set(hashDe(t), { estado: 200, cuerpo: { hash: hashDe(t), successful: true } });
    expect(await pollarWallet.comprar(armarCompra({ secuencia: "11" }).toXDR(), PEDIDO)).toEqual({ estado: "salio", hash: hashDe(t) });
    expect(veces("signTx")).toBe(1);
  });

  it("de otra orden tampoco mientras el servicio lo tenga en camino, sin tocar la marca del primero", async () => {
    const t = armarCompra();
    await dejarEnDuda(t);
    servicio.pagos = { ...pagosDeSiempre(), enCurso: { hash: hashDe(t), forma: "compra", vence: AHORA + 240 } };
    const deOtra = { ...PEDIDO, nota: "tk:o:7KQ2M9XB" };
    const otra = armarCompra({ nota: deOtra.nota, secuencia: "11" });
    expect(await pollarWallet.comprar(otra.toXDR(), deOtra)).toEqual({ estado: "no-salio", motivo: "otro-en-curso" });
    expect(veces("signTx")).toBe(1);
    expect([marcaViva(), marcaViva(deOtra.nota)]).toEqual([true, false]);
    servicio.enLaRed.set(hashDe(t), { estado: 200, cuerpo: { hash: hashDe(t), successful: true } });
    laFirmaSale(otra);
    servicio.respuestas = [tomado(otra)];
    expect(await pollarWallet.comprar(otra.toXDR(), deOtra)).toEqual({ estado: "salio", hash: hashDe(otra) });
  });
});
