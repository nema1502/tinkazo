// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { network } from "../stellar/config";
import type { LecturaDePago } from "../stellar/pagos";
import type { Preparacion } from "../stellar/pagos-envio";
import { type CuentaMirada, type LecturaDeCuenta, usdcDeLaRed } from "../stellar/usdc-cuenta";
import { type Dependencias, type PedidoDePago, billeteraActiva, pagarUnPremio, saldoDeLaCuenta } from "./pagar-premio";

/** La billetera activa de la página, que cada prueba reemplaza. */
const { activa } = vi.hoisted(() => ({ activa: { w: null as unknown } }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => activa.w }));
/** La marca de un pago con la cuenta, como la deja la billetera: hasta cuándo (segundos Unix) puede entrar. */
const { marcas } = vi.hoisted(() => ({ marcas: new Map<string, number>() }));
vi.mock("../stellar/wallet-pollar", () => ({
  submitsItself: (w: unknown) => !!w && (w as { submitsItself?: boolean }).submitsItself === true,
  MARCA_DEL_PREMIO: "tinkazo.pago-premio.",
  leerMarcaDeLaCuenta: (clave: string) => marcas.get(clave) ?? null,
}));

/**
 * Qué billetera arma `billeteraActiva`: la cuenta de Google de la red principal paga sola solo con pagar con Google
 * prendido y con una billetera lista para pagar premios. En cualquier otro caso queda como siempre. Con billeteras de
 * mentira: nada se firma ni se manda.
 */

const ORG = Keypair.random().publicKey();
const GANA = Keypair.random().publicKey();
const ACTIVO = { code: "USDC", issuer: usdcDeLaRed("mainnet").issuer };
const HASH = "ab".repeat(32);
const XDR = "AAAAAgAAAAArmado";
const NOTA = "tk:premio:777:2";
const PEDIDO: PedidoDePago = { red: "mainnet", raffleId: "777", puesto: 2, destino: GANA, activo: ACTIVO, monto: "50", desde: 1_800_000_000 };

interface BilleteraDeMentira {
  address: string;
  submitsItself?: true;
  networkPassphrase: ReturnType<typeof vi.fn>;
  signTransaction: ReturnType<typeof vi.fn>;
  pagarPremio?: ReturnType<typeof vi.fn>;
}

function deGoogle(o: { sinPagarPremio?: boolean } = {}): BilleteraDeMentira {
  return {
    address: ORG,
    submitsItself: true,
    networkPassphrase: vi.fn(async () => null),
    signTransaction: vi.fn(async () => ({ signedTxXdr: "firmado" })),
    ...(o.sinPagarPremio ? {} : { pagarPremio: vi.fn(async () => ({ estado: "salio" as const, hash: HASH })) }),
  };
}
const propia = (): BilleteraDeMentira => ({
  address: ORG,
  networkPassphrase: vi.fn(async () => "pass"),
  signTransaction: vi.fn(async () => ({ signedTxXdr: "firmado" })),
});

const prendida = (): boolean => true;
const apagada = (): boolean => false;
/** El costo de cada envío de la configuración del build: 0,50 a la cuenta de cobros. */
const COBROS = Keypair.random().publicKey();
const COSTO_ENVIO = { stroops: 5_000_000n, destino: COBROS };
const conCosto = (): typeof COSTO_ENVIO => COSTO_ENVIO;
const saldo100 = vi.fn(async (): Promise<bigint | null> => 1_000_000_000n);

beforeEach(() => {
  activa.w = null;
  marcas.clear();
  saldo100.mockClear();
});

describe("la billetera de la cuenta de Google", () => {
  it("con pagar con Google y en la red principal, paga sola: lee su saldo y pasa el pago a su billetera", async () => {
    const w = deGoogle();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.direccion).toBe(ORG);
    expect(b?.firmaAdentro).toBe(true);
    expect(b?.mandaSola).toBeDefined();
    expect(await b?.mandaSola?.saldo()).toBe(1_000_000_000n);
    expect(saldo100).toHaveBeenCalledWith("mainnet", ORG);
    const pedido = { cuenta: ORG, destino: GANA, monto: "50.0000000", nota: NOTA };
    expect(await b?.mandaSola?.pagar(XDR, pedido)).toEqual({ estado: "salio", hash: HASH });
    expect(w.pagarPremio).toHaveBeenCalledWith(XDR, pedido);
  });

  it("lo que contesta la billetera llega tal cual: incierto, y no salió con su motivo", async () => {
    const w = deGoogle();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    const pedido = { cuenta: ORG, destino: GANA, monto: "50.0000000", nota: NOTA };
    w.pagarPremio?.mockResolvedValueOnce({ estado: "incierto" });
    expect(await b?.mandaSola?.pagar(XDR, pedido)).toEqual({ estado: "incierto" });
    w.pagarPremio?.mockResolvedValueOnce({ estado: "no-salio", motivo: "no-coincide" });
    expect(await b?.mandaSola?.pagar(XDR, pedido)).toEqual({ estado: "no-salio", motivo: "no-coincide" });
  });

  it("nunca firma un pago desde el formulario por otro camino: firmar lanza y no toca su billetera", async () => {
    const w = deGoogle();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    await expect(b?.firmar(XDR, "pass", ORG)).rejects.toThrow();
    expect(w.signTransaction).not.toHaveBeenCalled();
  });

  it("dice que un pago de ese premio está en camino solo mientras su marca sigue viva", async () => {
    activa.w = deGoogle();
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    const ahora = Math.floor(Date.now() / 1000);
    expect(b?.mandaSola?.enCamino?.(NOTA)).toBe(false);
    marcas.set(`tinkazo.pago-premio.${NOTA}`, ahora + 600);
    expect(b?.mandaSola?.enCamino?.(NOTA)).toBe(true);
    expect(b?.mandaSola?.enCamino?.("tk:premio:777:3")).toBe(false);
    marcas.set(`tinkazo.pago-premio.${NOTA}`, ahora - 600);
    expect(b?.mandaSola?.enCamino?.(NOTA)).toBe(false);
  });

  it("sin pagar con Google queda como siempre: no firma adentro, no paga sola y no pregunta por el saldo", async () => {
    const w = deGoogle();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: apagada, saldo: saldo100, costo: conCosto });
    expect(b?.firmaAdentro).toBe(false);
    expect(b?.mandaSola).toBeUndefined();
    expect(saldo100).not.toHaveBeenCalled();
    expect(w.pagarPremio).not.toHaveBeenCalled();
  });

  it("fuera de la red principal no paga sola, aunque la bandera esté prendida", async () => {
    activa.w = deGoogle();
    const b = await billeteraActiva({ red: "testnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.firmaAdentro).toBe(false);
    expect(b?.mandaSola).toBeUndefined();
  });

  it("si la billetera no sabe pagar premios, no paga sola", async () => {
    activa.w = deGoogle({ sinPagarPremio: true });
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.firmaAdentro).toBe(false);
    expect(b?.mandaSola).toBeUndefined();
  });

  it("sin cuenta abierta no hay billetera", async () => {
    activa.w = null;
    expect(await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto })).toBeNull();
    activa.w = { ...deGoogle(), address: "" };
    expect(await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto })).toBeNull();
  });
});

describe("el costo del envío", () => {
  it("la cuenta de Google que paga sola lleva el costo de la configuración del build", async () => {
    activa.w = deGoogle();
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.mandaSola?.costo).toEqual(COSTO_ENVIO);
  });

  it("sin el costo configurado no paga sola: el servicio no paga un premio sin su costo, y queda como siempre, para aprobarlo afuera", async () => {
    const w = deGoogle();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: () => null });
    expect(b?.mandaSola).toBeUndefined();
    expect(b?.firmaAdentro).toBe(false);
    expect(saldo100).not.toHaveBeenCalled();
  });

  it("una billetera propia no lleva costo: firma adentro y paga sin pasar por Tinkazo", async () => {
    activa.w = propia();
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.mandaSola).toBeUndefined();
    expect(b?.firmaAdentro).toBe(true);
  });
});

describe("una billetera propia", () => {
  it("firma adentro con su billetera, nunca paga sola, aunque la bandera esté prendida", async () => {
    const w = propia();
    activa.w = w;
    const b = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    expect(b?.firmaAdentro).toBe(true);
    expect(b?.mandaSola).toBeUndefined();
    expect(await b?.firmar(XDR, "pass", ORG)).toBe("firmado");
    expect(w.signTransaction).toHaveBeenCalledWith(XDR, { networkPassphrase: "pass", address: ORG });
    expect(await b?.red()).toBe("pass");
  });
});

describe("pagar un premio con la billetera de la cuenta de Google", () => {
  it("arma el pago, se lo pasa a la billetera con lo que se vio y no firma ni manda por otro lado", async () => {
    const w = deGoogle();
    activa.w = w;
    const billetera = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    const preparar = vi.fn(async (): Promise<Preparacion> => ({ ok: true, xdr: XDR, nota: NOTA, monto: "50.0000000" }));
    const mandar = vi.fn();
    const deps: Dependencias = { buscar: async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }), preparar, mandar, billetera };
    const r = await pagarUnPremio(deps, { ...PEDIDO, desde: 1_800_000_000 });
    expect(r).toEqual({ tipo: "listo", hash: HASH, origen: ORG });
    // Lo que se arma lleva el costo del envío; lo que se le pasa a la billetera es lo que se vio, y ella pone el costo.
    expect(preparar).toHaveBeenCalledWith(expect.objectContaining({ origen: ORG, destino: GANA, monto: "50.0000000", costo: COSTO_ENVIO }));
    expect(w.pagarPremio).toHaveBeenCalledWith(XDR, { cuenta: ORG, destino: GANA, monto: "50.0000000", nota: NOTA });
    expect(mandar).not.toHaveBeenCalled();
    expect(w.signTransaction).not.toHaveBeenCalled();
  });

  it("Pagar desde otra billetera arma el pago para aprobarlo afuera y no usa la billetera de Google", async () => {
    const w = deGoogle();
    activa.w = w;
    const billetera = await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100, costo: conCosto });
    const otra = Keypair.random().publicKey();
    const preparar = vi.fn(async (): Promise<Preparacion> => ({ ok: true, xdr: XDR, nota: NOTA, monto: "50.0000000" }));
    const deps: Dependencias = { buscar: async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }), preparar, mandar: vi.fn(), billetera };
    const r = await pagarUnPremio(deps, { ...PEDIDO, desde: 1, afuera: true, cuentaQuePaga: otra });
    expect(r).toEqual({ tipo: "afuera", xdr: XDR, nota: NOTA, origen: otra });
    expect(w.pagarPremio).not.toHaveBeenCalled();
  });
});

describe("el saldo de la cuenta que paga", () => {
  const conLinea = (saldo: string, o: Partial<CuentaMirada> = {}): CuentaMirada => ({
    secuencia: "1",
    saldos: [{ code: ACTIVO.code, issuer: ACTIVO.issuer, saldo, limite: "922337203685.4775807", autorizada: true, patrocinador: null }],
    xlm: "10.0000000",
    xlmComprometido: "0.0000000",
    subentradas: 0,
    patrocinando: 0,
    patrocinadas: 0,
    ...o,
  });
  const lee = (l: LecturaDeCuenta): typeof import("../stellar/usdc-cuenta").mirarCuenta => async () => l;

  it("lo que tiene la línea del dólar digital, en stroops", async () => {
    expect(await saldoDeLaCuenta("mainnet", ORG, lee(conLinea("12.5000000")))).toBe(125_000_000n);
  });

  it("sin la línea o con la cuenta sin crear, cero", async () => {
    expect(await saldoDeLaCuenta("mainnet", ORG, lee({ ...conLinea("1.0000000"), saldos: [] }))).toBe(0n);
    expect(await saldoDeLaCuenta("mainnet", ORG, lee("no-existe"))).toBe(0n);
  });

  it("si no se pudo saber, nulo: sin red, saldo que no se lee o una lectura que lanza", async () => {
    expect(await saldoDeLaCuenta("mainnet", ORG, lee("sin-red"))).toBeNull();
    expect(await saldoDeLaCuenta("mainnet", ORG, lee(conLinea("no-es-un-numero")))).toBeNull();
    const lanza = (async () => {
      throw new Error("cortado");
    }) as unknown as typeof import("../stellar/usdc-cuenta").mirarCuenta;
    expect(await saldoDeLaCuenta("mainnet", ORG, lanza)).toBeNull();
  });

  it("no cuenta el dólar digital de otro emisor", async () => {
    const ajeno = { code: "USDC", issuer: Keypair.random().publicKey(), saldo: "99.0000000", limite: "1", autorizada: true, patrocinador: null };
    const otro: CuentaMirada = { ...conLinea("99.0000000"), saldos: [ajeno] };
    expect(await saldoDeLaCuenta("mainnet", ORG, lee(otro))).toBe(0n);
  });
});

describe("mientras cambian los costos", () => {
  const antes = { monto: 5_000_000 };
  const CUPO = { red: "mainnet", pagos: { premio: true, retiro: true, costoRetiro: antes, costoPremio: antes, enCurso: null } };
  const pedir = vi.fn(async (_url: unknown) => new Response(JSON.stringify(CUPO), { status: 200 }));
  const redDeSiempre = network.name;
  beforeEach(() => {
    (network as { name: string }).name = "mainnet";
    pedir.mockClear();
    vi.stubGlobal("fetch", pedir);
    vi.stubEnv("VITE_RETIRO_CUENTA", COBROS);
    vi.stubEnv("VITE_RETIRO_COSTO", "0.30");
    vi.stubEnv("VITE_PREMIO_COSTO", "1.20");
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "https://portero.example.org");
    activa.w = deGoogle();
  });
  afterEach(() => {
    (network as { name: string }).name = redDeSiempre;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const armar = () => billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: saldo100 });

  it("armar la billetera no le pregunta nada al servicio: mirar si hay un pago en camino sale al instante", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    marcas.set(`tinkazo.pago-premio.${NOTA}`, Math.floor(Date.now() / 1000) + 60);
    const b = await armar();
    expect(b?.mandaSola?.enCamino?.(NOTA)).toBe(true);
    expect(pedir).not.toHaveBeenCalled();
    // El costo que vale se pregunta aparte, cuando el formulario lo pide.
    expect(b?.mandaSola?.costo).toEqual({ stroops: 12_000_000n, destino: COBROS });
    expect(await b?.mandaSola?.confirmarCosto?.()).toEqual({ stroops: 5_000_000n, destino: COBROS });
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("si el servicio no contesta, contesta mal o no toma ninguno de los dos, no lo da por confirmado", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    const b = await armar();
    pedir.mockRejectedValueOnce(new Error("corte"));
    expect(await b?.mandaSola?.confirmarCosto?.()).toBeNull();
    pedir.mockResolvedValueOnce(new Response("no", { status: 502 }));
    expect(await b?.mandaSola?.confirmarCosto?.()).toBeNull();
    const otro = { monto: 7_000_000 };
    pedir.mockResolvedValueOnce(new Response(JSON.stringify({ ...CUPO, pagos: { ...CUPO.pagos, costoRetiro: otro, costoPremio: otro } }), { status: 200 }));
    expect(await b?.mandaSola?.confirmarCosto?.()).toBeNull();
    expect(await b?.mandaSola?.confirmarCosto?.()).toEqual({ stroops: 5_000_000n, destino: COBROS });
  });

  it("quien cargó sus premios con el costo de antes los manda con ese, y con saldo para el de ahora va el de ahora", async () => {
    vi.stubEnv("VITE_RETIRO_COSTO_ANTES", "0.50");
    const D = 10_000_000n;
    const ANTES = { stroops: 5_000_000n, destino: COBROS };
    const AHORA = { stroops: 12_000_000n, destino: COBROS };
    pedir.mockImplementation(async () => new Response(JSON.stringify({ ...CUPO, pagos: { ...CUPO.pagos, costos: { premio: [{ monto: 12_000_000 }, antes], retiro: [{ monto: 3_000_000 }, antes] } } }), { status: 200 }));
    const conSaldo = async (tiene: bigint | null, quedan?: { total: bigint; cuantos: number }) =>
      (await billeteraActiva({ red: "mainnet", pagarConGoogle: prendida, saldo: async () => tiene }))?.mandaSola?.confirmarCosto?.(quedan);
    const uno = { total: 50n * D, cuantos: 1 };
    expect(await conSaldo(50n * D + ANTES.stroops, uno)).toEqual(ANTES);
    expect(await conSaldo(50n * D + AHORA.stroops, uno)).toEqual(AHORA);
    // Con tres premios por pagar cuenta los tres: el primero con el de ahora dejaría sin salir al último.
    const tres = { total: 150n * D, cuantos: 3 };
    expect(await conSaldo(150n * D + 3n * ANTES.stroops, tres)).toEqual(ANTES);
    expect(await conSaldo(150n * D + 3n * AHORA.stroops, tres)).toEqual(AHORA);
    // Sin el saldo, o sin saber cuánto suman los premios, no se cobra de más.
    expect(await conSaldo(null, uno)).toEqual(ANTES);
    expect(await conSaldo(900n * D)).toEqual(ANTES);
  });

  it("sin un costo de antes no hay nada que preguntar", async () => {
    const b = await armar();
    expect(b?.mandaSola?.costo.stroops).toBe(12_000_000n);
    expect(b?.mandaSola).not.toHaveProperty("confirmarCosto");
  });
});
