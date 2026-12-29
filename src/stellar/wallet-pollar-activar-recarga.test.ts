import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Account, Keypair, Networks, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { CosignRequest } from "@pollar/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { almacenEnMemoria, reiniciar } from "./pollar-falso";
import { candadoDePrueba } from "./candado-de-prueba";
import { TRAS_EL_VOTO_MS, VOTO_EN_VUELO_MS } from "./activacion-intento";

/** Lo que un voto recuperado sigue en vuelo después de recargar, como mínimo (`VOTO_RECUPERADO_MIN_MS` de wallet-pollar). */
const VOTO_RECUPERADO_MIN_MS = 20_000;
/** Las marcas de más de esto se descartan al recuperarlas (`MARCA_VIEJA_MS` de wallet-pollar). */
const MARCA_VIEJA_MS = 5 * 60_000;

/**
 * La marca de un voto de activación sobrevive a la recarga de esta pestaña, sin guardar la cuenta. Una billetera nueva
 * sobre el mismo `sessionStorage` representa esa recarga. El reloj y el kit son los de mentira de las pruebas vecinas,
 * sin red. La regla comprobada es que el pedido solo se mira durante la ventana del voto, y que después puede votarse
 * una vez más con el contador y el tope de siempre.
 */

const h = await vi.hoisted(async () => (await import("./pollar-falso")).estadoPollarFalso());

vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: h.red }));
vi.mock("@pollar/core", async (orig) => {
  const real = await orig<typeof import("@pollar/core")>();
  const { clienteFalso } = await import("./pollar-falso");
  return { ...real, PollarClient: clienteFalso(h) };
});

const { pollarWallet, MARCAS_DE_LA_CUENTA, resumenDeLaCuenta } = await import("./wallet-pollar");
const kit = await vi.importActual<typeof import("@pollar/core")>("@pollar/core");
const kitReal = new kit.CosignManager({
  api: {} as never,
  keyManager: {} as never,
  logger: { debug() {}, info() {}, warn() {}, error() {} } as never,
  networkPassphrase: () => Networks.PUBLIC,
  onRequest: () => undefined,
});

const inmediato = globalThis.setImmediate;
const ahoraDeVerdad = performance.now.bind(performance);
const T0 = Date.parse("2026-12-08T12:00:00.000Z");
const patrocinador = Keypair.random();
const persona = Keypair.random();
const P = persona.publicKey();
const SUB = "sub-org-de-ana";

type Pedido = Record<string, unknown> & { id: string };
type Billetera = typeof pollarWallet;

function buena(): Transaction {
  const b = new TransactionBuilder(new Account(patrocinador.publicKey(), "1"), { fee: "300", networkPassphrase: Networks.PUBLIC });
  b.addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: P }));
  b.addOperation(Operation.createAccount({ destination: P, startingBalance: "0" }));
  b.addOperation(Operation.endSponsoringFutureReserves({ source: P }));
  const tx = b.setTimeout(300).build();
  tx.sign(patrocinador);
  return tx;
}

function pedidoDe(tx: Transaction): Pedido {
  return {
    id: "pedido-1",
    kind: "TX",
    network: "STELLAR",
    status: "PENDING",
    intent: "account_create",
    operation: "create_account",
    account: P,
    signWith: P,
    appPaysFee: true,
    refreshable: true,
    unsignedPayload: tx.toXDR(),
    payloadHash: Buffer.from(tx.hash()).toString("hex"),
    activityId: null,
    subOrgId: SUB,
    createdAt: "2026-11-10T23:30:00.000Z",
    expiresAt: "2026-11-11T23:30:00.000Z",
  };
}

const aprobado = (p: Pedido): Pedido => ({ ...p, status: "APPROVED", activityId: "actividad-1", submit: { hash: "abc", status: "SUCCESS" } });
const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);

interface Seguida<T> {
  listo: boolean;
  valor?: T;
  error?: unknown;
}
function seguir<T>(p: Promise<T>): Seguida<T> {
  const estado: Seguida<T> = { listo: false };
  p.then(
    (v) => Object.assign(estado, { listo: true, valor: v }),
    (e: unknown) => Object.assign(estado, { listo: true, error: e }),
  );
  return estado;
}
async function hastaQue(cond: () => boolean, que: string): Promise<void> {
  // Por el reloj de verdad y no por vueltas: la primera vez baja el cliente del proveedor, y cien mil vueltas pasan antes de que llegue.
  for (const desde = ahoraDeVerdad(); !cond() && ahoraDeVerdad() - desde < 10_000; ) await new Promise<void>((r) => inmediato(() => r()));
  expect(cond(), que).toBe(true);
}

let pedido: Pedido;
let refrescado: Pedido | null;
let nuevas: Billetera[];

const veces = (nombre: string): number => h.llamadas.filter((n) => n === nombre).length;
const votosFallados = (): string | null => sessionStorage.getItem(MARCAS_DE_LA_CUENTA.votos);
const votosGuardados = (): string | null => sessionStorage.getItem(MARCAS_DE_LA_CUENTA.votados);
/** La marca sin el resumen de la cuenta (`c`), que es lo que no depende de la dirección de prueba. */
const sinResumen = (texto: string | null): string | null => {
  if (texto === null) return null;
  const m = JSON.parse(texto) as Record<string, Record<string, unknown>>;
  for (const v of Object.values(m)) delete v.c;
  return JSON.stringify(m);
};
const marca = (en: unknown, contado = false): string => JSON.stringify({ "pedido-1": { en, contado } });

function billeteraRecargada(): Billetera {
  // La clase no se exporta: su constructor público basta para armar otra billetera sin cambiar la API del sitio.
  const nueva = Reflect.construct(pollarWallet.constructor, []) as Billetera;
  nueva.address = P;
  nuevas.push(nueva);
  return nueva;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  reiniciar(h);
  nuevas = [];
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  vi.stubGlobal("sessionStorage", almacenEnMemoria());
  vi.stubGlobal("localStorage", almacenEnMemoria());
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  Object.defineProperty(navigator, "locks", { value: candadoDePrueba().locks, configurable: true, writable: true });
  h.billetera = { address: P, provisioning: "CREATING", existsOnStellar: false };
  pollarWallet.address = P;
  pedido = pedidoDe(buena());
  refrescado = null;
  h.impl.pending = async () => [structuredClone(pedido)];
  h.impl.refresh = async (id: string) => {
    refrescado = { ...structuredClone(pedido), id };
    return refrescado;
  };
  h.impl["recovery.status"] = async () => ({
    required: true,
    configured: false,
    subOrgId: SUB,
    email: { address: null, verified: false },
    passkeys: [],
    devices: [],
  });
  h.impl.verify = (r: CosignRequest) => kitReal.verify(r);
  h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(refrescado ?? pedido) });
  h.impl.get = async (id: string) => aprobado({ ...pedido, id });
});

afterEach(async () => {
  expect(h.llamadas).not.toContain("approve");
  expect(h.llamadas).not.toContain("reject");
  expect(h.llamadas).not.toContain("cancel");
  await pollarWallet.disconnect();
  for (const billetera of nuevas.splice(0)) await billetera.disconnect();
  Reflect.deleteProperty(navigator, "locks");
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("el voto anotado sobrevive a la recarga", () => {
  it("la respuesta se pierde y la billetera nueva solo mira el pedido, sin votar otra vez", async () => {
    h.impl.relay = () => nunca();
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // La marca ya está cuando sale el voto, no cuando llega una respuesta que puede perderse.
    expect(sinResumen(votosGuardados())).toBe(marca(T0));
    expect(votosGuardados()).not.toContain(P);
    expect(votosGuardados()).not.toContain(SUB);
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(primera.valor).toBe("pendiente");

    const recargada = billeteraRecargada();
    const segunda = seguir(recargada.activarCuenta());
    await hastaQue(() => segunda.listo, "termina después de recargar");
    expect(segunda.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(veces("refresh")).toBe(1);
    expect(veces("get")).toBe(1);
    expect(votosFallados()).toBeNull();

    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - TRAS_EL_VOTO_MS);
    h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(refrescado ?? pedido) });
    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const despues = seguir(recargada.activarCuenta());
    await hastaQue(() => despues.listo, "vota después de la ventana");
    expect(despues.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    expect(votosFallados()).toBe("1");
    expect(votosGuardados()).toBeNull();
  });

  it("pasados los 65 segundos vota otra vez y el corte ya contado no suma dos veces", async () => {
    let vez = 0;
    h.impl.relay = async () => {
      if (++vez === 1) throw new kit.PollarNetworkError("Request timed out after 60000ms");
      return { status: 200, body: {}, request: aprobado(refrescado ?? pedido) };
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => primera.listo, "termina el voto cortado");
    expect(primera.valor).toBe("pendiente");
    expect(votosFallados()).toBe("1");
    expect(sinResumen(votosGuardados())).toBe(marca(T0, true));

    const recargada = billeteraRecargada();
    const dentro = seguir(recargada.activarCuenta());
    await hastaQue(() => dentro.listo, "mira dentro de la ventana");
    expect(veces("relay")).toBe(1);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);

    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const despues = seguir(recargada.activarCuenta());
    await hastaQue(() => despues.listo, "vota después de la ventana");
    expect(despues.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    // El primer corte ya había contado antes de recargar: soltar su marca no lo cuenta otra vez.
    expect(votosFallados()).toBe("1");
    expect(votosGuardados()).toBeNull();
  });

  it("una marca vencida que todavía no contó llega al tope sin votar otra vez, 20 segundos después de recargar", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votos, "1");
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - VOTO_EN_VUELO_MS));
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    // Recién recargada, un voto que por su hora ya venció cuenta como en vuelo: se mira y no se vota.
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => primera.listo, "mira recién recargada");
    expect(primera.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    expect(votosFallados()).toBe("1");
    await vi.advanceTimersByTimeAsync(VOTO_RECUPERADO_MIN_MS);
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina en el tope");
    expect(r.error).toBeInstanceOf(Error);
    expect((r.error as Error).message).toBe("pollar-activacion-tope");
    expect(votosFallados()).toBe("2");
    expect(votosGuardados()).toBeNull();
    expect(veces("relay")).toBe(0);
  });

  it.each([T0 + 120_000, "ilegible"])("con la hora guardada %s no vota", async (en) => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(en));
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina mirando");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    expect(veces("refresh")).toBe(0);
    expect(votosFallados()).toBeNull();
    expect(pollarWallet.hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    // La primera recuperación fija la hora inválida o futura: no empieza una ventana nueva en cada lectura.
    expect(pollarWallet.hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("activar y el rechazo del proveedor antes de mandar borran la marca", async () => {
    await expect(pollarWallet.activarCuenta()).resolves.toBe("activada");
    expect(votosGuardados()).toBeNull();

    h.billetera = { address: P, provisioning: "CREATING", existsOnStellar: false };
    h.impl.relay = async () => {
      throw new kit.PollarApiError("SDK_COSIGN_DEVICE_NOT_ENROLLED", { code: "SDK_COSIGN_DEVICE_NOT_ENROLLED" });
    };
    const recargada = billeteraRecargada();
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "termina el rechazo");
    expect(r.error).toBeInstanceOf(Error);
    expect(votosGuardados()).toBeNull();
  });

  it("cerrar sesión borra la marca", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    expect(sinResumen(votosGuardados())).toBe(marca(T0));
    await pollarWallet.disconnect();
    expect(votosGuardados()).toBeNull();
  });

  it("con sessionStorage y localStorage que lanzan, la activación sigue en memoria y no se bloquea", async () => {
    const roto: Storage = {
      get length(): number {
        throw new Error("sin almacenamiento");
      },
      clear(): never {
        throw new Error("sin almacenamiento");
      },
      getItem(): never {
        throw new Error("sin almacenamiento");
      },
      key(): never {
        throw new Error("sin almacenamiento");
      },
      removeItem(): never {
        throw new Error("sin almacenamiento");
      },
      setItem(): never {
        throw new Error("sin almacenamiento");
      },
    };
    vi.stubGlobal("sessionStorage", roto);
    vi.stubGlobal("localStorage", roto);
    await expect(pollarWallet.activarCuenta()).resolves.toBe("activada");
    expect(veces("relay")).toBe(1);
  });
});

describe("los bordes de la marca", () => {
  it("sin Object.hasOwn (iOS anterior a 15.4) la activación anda y borra la marca", async () => {
    // Quitarlo del todo rompe al propio Vitest, que lo usa por dentro: para el código de `src/` (menos las pruebas) no
    // existe y lanza lo que lanzaría un iOS viejo; para el resto sigue andando. Cuenta las llamadas que vienen de `src/`.
    const original = Object.hasOwn;
    let desdeSrc = 0;
    const senuelo = (o: object, k: PropertyKey): boolean => {
      const pila = (new Error().stack ?? "").split(String.fromCharCode(10));
      if (pila.some((l) => /[\\/]src[\\/]/.test(l) && !/\.test\./.test(l) && !/node_modules/.test(l))) {
        desdeSrc++;
        throw new TypeError("Object.hasOwn is not a function");
      }
      return original(o, k);
    };
    Object.defineProperty(Object, "hasOwn", { value: senuelo, configurable: true, writable: true });
    try {
      const r = seguir(pollarWallet.activarCuenta());
      await hastaQue(() => r.listo, "termina sin Object.hasOwn");
      expect(r.error).toBeUndefined();
      expect(r.valor).toBe("activada");
      expect(veces("relay")).toBe(1);
      expect(votosGuardados()).toBeNull();
      // Recuperar una marca y soltarla por un voto que no entró tampoco lo necesita.
      sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 10_000, true));
      expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(true);
      // El señuelo siguió puesto durante toda la activación, y ningún código de `src/` lo llamó.
      expect(Object.hasOwn).toBe(senuelo);
      expect(desdeSrc).toBe(0);
    } finally {
      Object.defineProperty(Object, "hasOwn", { value: original, configurable: true, writable: true });
    }
  });

  it("un salto de la hora hacia adelante entre el voto y la recarga no permite un segundo voto", async () => {
    // El voto salió hace instantes, pero la hora de pared de la recarga ya corrió 100 s.
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 100_000));
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const recargada = billeteraRecargada();
    const mirando = seguir(recargada.activarCuenta());
    await hastaQue(() => mirando.listo, "termina mirando");
    expect(mirando.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    // Sigue en vuelo hasta 20 s después de la recarga, y la marca quedó con esa edad: otra recarga no la alarga.
    await vi.advanceTimersByTimeAsync(VOTO_RECUPERADO_MIN_MS - 1);
    const otraRecarga = billeteraRecargada();
    expect(otraRecarga.hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("una hora ilegible se reescribe con la de ahora y vence aunque se recargue", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca("ilegible"));
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(true);
    expect(JSON.parse(votosGuardados() ?? "{}")).toMatchObject({ "pedido-1": { en: T0, contado: false, recuperado: true } });

    await vi.advanceTimersByTimeAsync(50_000);
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("una lista que omite el pedido votado y trae otro viejo todavía pendiente no suelta el voto ni deja votar", async () => {
    // El voto guardado es de «pedido-votado»; la lista solo trae «pedido-1», un pedido viejo y pendiente de la misma cuenta.
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-votado": { en: T0 - 5_000, contado: false } }));
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    expect(votosGuardados()).not.toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "mira sin votar");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    // Pasada su ventana, y solo entonces, sale y el pedido que trae la lista vuelve a poder votarse.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    expect((await recargada.estadoOficial()).activacion).toBe("falta");
    expect(votosGuardados()).toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("una lista que trae el pedido votado ya sin estar pendiente (FAILED) sí suelta el voto", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    const recargada = billeteraRecargada();
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: "FAILED" }];
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await recargada.estadoOficial();
    expect(votosGuardados()).toBeNull();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("con la lista sin pedidos de crear de esta cuenta, el voto guardado sigue frenando hasta que pasa su ventana", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-viejo": { en: T0 - 5_000, contado: false } }));
    const recargada = billeteraRecargada();
    h.impl.pending = async () => [];
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    expect(votosGuardados()).not.toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    expect(votosGuardados()).toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("una lista de pendientes que omite el pedido una vez no suelta el voto ni deja votar otra vez", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const recargada = billeteraRecargada();
    h.impl.pending = async () => [];
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    h.impl.pending = async () => [structuredClone(pedido)];
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "mira sin votar");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    expect(votosGuardados()).not.toBeNull();
  });

  it("otra pestaña, con otro sessionStorage y el mismo localStorage, no vota mientras el voto está en vuelo", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota la primera pestaña");
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBe(votosGuardados());
    expect(sinResumen(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados))).toBe(marca(T0));

    // La recarga de la primera pestaña pierde su candado: la otra pestaña tiene su propio almacén de pestaña.
    Object.defineProperty(navigator, "locks", { value: candadoDePrueba().locks, configurable: true, writable: true });
    vi.stubGlobal("sessionStorage", almacenEnMemoria());
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const otra = billeteraRecargada();
    const r = seguir(otra.activarCuenta());
    await hastaQue(() => r.listo, "la otra pestaña solo mira");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(otra.hayVotoDeActivacionEnCurso()).toBe(true);
  });

  it("cerrar sesión borra la marca compartida", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).not.toBeNull();
    await pollarWallet.disconnect();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    expect(votosGuardados()).toBeNull();
  });

  it("la marca compartida más reciente gana y un voto que ya contó en una de las dos cuenta como contado", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 40_000, false));
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 10_000, true));
    const recargada = billeteraRecargada();
    expect(recargada.votoDeActivacionFalta()).toBe(VOTO_EN_VUELO_MS - 10_000);
    const guardado = JSON.parse(votosGuardados() ?? "{}") as Record<string, { contado: boolean }>;
    expect(guardado["pedido-1"]?.contado).toBe(true);
  });

  it("una marca de más de cinco minutos que no contó suma su voto fallado y frena en el tope", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votos, "1");
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - MARCA_VIEJA_MS - 1));
    // Sin acotar: vuelve vencida, no en vuelo.
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(false);
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina en el tope");
    expect((r.error as Error).message).toBe("pollar-activacion-tope");
    expect(votosFallados()).toBe("2");
    expect(votosGuardados()).toBeNull();
    expect(veces("relay")).toBe(0);
  });

  it("una marca de más de cinco minutos que ya contó no suma otra vez y deja votar", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votos, "1");
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - MARCA_VIEJA_MS - 1, true));
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "vota otra vez");
    expect(r.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
    expect(votosFallados()).toBe("1");
  });

  /** Un almacén que se lee pero no se puede escribir ni borrar, con una marca de «pedido-viejo». */
  function almacenQueNoSeBorra(marcas: unknown): Storage {
    const base = almacenEnMemoria();
    base.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    return Object.assign(base, {
      removeItem: (): never => {
        throw new Error("sin almacenamiento");
      },
      setItem: (): never => {
        throw new Error("sin almacenamiento");
      },
    });
  }

  it("un voto soltado porque su pedido ya falló no vuelve aunque la marca no se pueda borrar", async () => {
    const roto = almacenQueNoSeBorra({ "pedido-1": { en: T0 - 5_000, contado: false } });
    vi.stubGlobal("sessionStorage", roto);
    vi.stubGlobal("localStorage", roto);
    const recargada = billeteraRecargada();
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: "FAILED" }];
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await recargada.estadoOficial();
    expect(roto.getItem(MARCAS_DE_LA_CUENTA.votados)).not.toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(recargada.votoDeActivacionFalta()).toBe(0);
  });

  it("un voto soltado por ausencia, pasada su ventana, no se recuerda: si la marca queda y reaparece, frena otra vez", async () => {
    const roto = almacenQueNoSeBorra({ "pedido-1": { en: T0 - 5_000, contado: false } });
    vi.stubGlobal("sessionStorage", roto);
    vi.stubGlobal("localStorage", roto);
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    // La lista ya no trae el pedido: el voto vencido sale de la memoria, pero la marca no se pudo borrar.
    h.impl.pending = async () => [];
    await recargada.estadoOficial();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
  });

  it("un voto soltado por ausencia no cuenta: si su marca compartida no se pudo borrar, vuelve y la lista lo trae fallado, cuenta una sola vez", async () => {
    vi.stubGlobal("localStorage", almacenQueNoSeBorra({ "pedido-1": { en: T0 - 5_000, contado: false } }));
    h.impl.pending = async () => [];
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    await recargada.estadoOficial();
    // Pasada su ventana sale por ausencia, sin contar: no se sabe si se aprobó o si falló.
    expect(votosFallados()).toBeNull();
    // La marca de la memoria compartida quedó: vuelve y frena otra vez. Ahora la lista lo trae fallado, y cuenta una vez.
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: "FAILED", activityId: "actividad-1" }];
    await recargada.estadoOficial();
    expect(votosFallados()).toBe("1");
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    await recargada.estadoOficial();
    expect(votosFallados()).toBe("1");
  });

  it("votoDeActivacionFalta dice cuánto falta para que venza el voto recuperado", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 100_000));
    const recargada = billeteraRecargada();
    expect(recargada.votoDeActivacionFalta()).toBe(VOTO_RECUPERADO_MIN_MS);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(recargada.votoDeActivacionFalta()).toBe(VOTO_RECUPERADO_MIN_MS - 5_000);
    await vi.advanceTimersByTimeAsync(VOTO_RECUPERADO_MIN_MS);
    expect(recargada.votoDeActivacionFalta()).toBe(0);
  });

  it("wallet-pollar.ts no llama a Object.hasOwn: no existe en iOS anterior a 15.4", () => {
    const fuente = readFileSync(resolve(__dirname, "wallet-pollar.ts"), "utf8");
    const sinComentarios = fuente
      .split(String.fromCharCode(10))
      .filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))
      .join(String.fromCharCode(10));
    expect(sinComentarios).not.toMatch(/Object\.hasOwn\s*\(/);
  });

  it("cerrar sesión borra también la marca recuperada tras una recarga", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await recargada.disconnect();
    expect(votosGuardados()).toBeNull();
  });
});

describe("varias pestañas sobre la misma memoria compartida", () => {
  it("una pestaña no vuelve a poner en la compartida el voto que otra ya soltó, y su copia guarda solo sus votos", () => {
    const c = resumenDeLaCuenta(P);
    // La copia de esta pestaña todavía tiene «pedido-1», que otra pestaña ya soltó de la compartida. La compartida trae otro
    // voto de la misma cuenta, «pedido-2», que esta pestaña recupera y reescribe.
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-2": { en: T0 - 3_000, contado: false, c } }));
    const pestana = billeteraRecargada();
    expect(pestana.hayVotoDeActivacionEnCurso()).toBe(true);
    expect(Object.keys(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "{}"))).toEqual(["pedido-2"]);
    expect(Object.keys(JSON.parse(votosGuardados() ?? "{}"))).toEqual(["pedido-1"]);
    // Las dos quedaron con la hora de la recuperación, cada una en su memoria.
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "{}")["pedido-2"]).toMatchObject({ recuperado: true });
    expect(JSON.parse(votosGuardados() ?? "{}")["pedido-1"]).toMatchObject({ recuperado: true });
  });

  it("al arrancar no reescribe la compartida si queda un voto vigente: el que otra pestaña anota en ese momento no se pierde", () => {
    const c = resumenDeLaCuenta(P);
    const clave = MARCAS_DE_LA_CUENTA.votados;
    const compartida = almacenEnMemoria();
    compartida.setItem(clave, JSON.stringify({ "pedido-viejo": { en: T0 - MARCA_VIEJA_MS - 1, contado: false, c }, "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const leer = compartida.getItem.bind(compartida);
    let otraPestanaVoto = false;
    // Justo después de que esta carga lee la compartida, otra pestaña anota su voto en ella: no hay candado entre pestañas.
    vi.stubGlobal(
      "localStorage",
      Object.assign(compartida, {
        getItem: (k: string): string | null => {
          const valor = leer(k);
          if (k === clave && !otraPestanaVoto) {
            otraPestanaVoto = true;
            const marcas = JSON.parse(valor ?? "{}") as Record<string, unknown>;
            compartida.setItem(k, JSON.stringify({ ...marcas, "pedido-otra-pestana": { en: T0, contado: false, c } }));
          }
          return valor;
        },
      }),
    );
    billeteraRecargada();
    expect(otraPestanaVoto).toBe(true);
    const quedan = Object.keys(JSON.parse(leer(clave) ?? "{}"));
    expect(quedan).toContain("pedido-otra-pestana");
    // La marca vieja la descarta la lectura de los votos guardados, no la carga.
    expect(quedan).toContain("pedido-viejo");
  });

  it("al arrancar, si todo lo que guarda la compartida ya venció, la carga borra la clave entera", () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(
      MARCAS_DE_LA_CUENTA.votados,
      JSON.stringify({ "pedido-viejo": { en: T0 - MARCA_VIEJA_MS - 1, contado: false, c }, "pedido-otro": { en: T0 - MARCA_VIEJA_MS - 60_000, contado: true } }),
    );
    billeteraRecargada();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
  });
});

describe("la pantalla y las marcas de otra cuenta o de otra sesión", () => {
  const OTRA = Keypair.random().publicKey();

  it("recargada con un voto vigente, lee sin votar y ve la cuenta apenas aparece, antes de que venza el voto", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    const recargada = billeteraRecargada();
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    expect(recargada.votoDeActivacionFalta()).toBeGreaterThan(0);
    // A los 10 s la cuenta aparece, con el voto todavía en su ventana.
    await vi.advanceTimersByTimeAsync(5_000);
    h.billetera = { address: P, provisioning: "READY", existsOnStellar: true };
    expect((await recargada.estadoOficial()).activacion).toBe("lista");
    expect(veces("relay")).toBe(0);
    expect(veces("refresh")).toBe(0);
    expect(votosGuardados()).toBeNull();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
  });

  it("la marca lleva un resumen de la cuenta y no la dirección", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    const crudo = localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "";
    expect(crudo).not.toContain(P);
    expect(JSON.parse(crudo)["pedido-1"].c).toMatch(/^[0-9a-f]{8}$/);
  });

  it("el voto de otra cuenta del mismo navegador no deja esta en preparando ni se recupera", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota la primera cuenta");
    const guardada = localStorage.getItem(MARCAS_DE_LA_CUENTA.votados);
    vi.stubGlobal("sessionStorage", almacenEnMemoria());
    const deOtra = billeteraRecargada();
    deOtra.address = OTRA;
    expect(deOtra.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(deOtra.votoDeActivacionFalta()).toBe(0);
    // Su marca sigue donde estaba para la otra cuenta.
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBe(guardada);
    // La primera cuenta, desde otra pestaña, sí la ve.
    const lamisma = billeteraRecargada();
    expect(lamisma.hayVotoDeActivacionEnCurso()).toBe(true);
  });

  it("sin dirección no recupera los votos guardados de ninguna cuenta", () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const sinSesion = billeteraRecargada();
    sinSesion.address = null;
    expect(sinSesion.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(sinSesion.votoDeActivacionFalta()).toBe(0);
    // Con la sesión de esa cuenta, sí.
    sinSesion.address = P;
    expect(sinSesion.hayVotoDeActivacionEnCurso()).toBe(true);
  });

  it("si la sesión pasa a otra cuenta sin cerrar, los votos que la página recordaba no quedan para ella ni cuentan en su tope", async () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const billetera = billeteraRecargada();
    expect(billetera.hayVotoDeActivacionEnCurso()).toBe(true);
    // Entra otra cuenta sin cerrar la sesión de la primera, y su lista no trae pedidos de crear.
    h.billetera = { address: OTRA, provisioning: "CREATING", existsOnStellar: false };
    billetera.address = OTRA;
    h.impl.pending = async () => [];
    expect(billetera.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(billetera.votoDeActivacionFalta()).toBe(0);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    expect((await billetera.estadoOficial()).activacion).toBe("preparando");
    expect(votosFallados()).toBeNull();
    // La marca de la primera cuenta sigue donde estaba, para ella.
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "{}")).toHaveProperty("pedido-1");
  });

  it("una marca de la memoria compartida de más de cinco minutos se descarta sin contar un voto fallado", async () => {
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - MARCA_VIEJA_MS - 1));
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "vota");
    expect(r.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
    expect(votosFallados()).toBeNull();
  });

  it("una pestaña con la sesión ya cerrada no vuelve a escribir su marca en la compartida", async () => {
    // La primera pestaña cierra sesión: borra la compartida y deja la hora del cierre de esa cuenta. La otra conserva su marca.
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(`tinkazo.cl.votados-cierre.${c}`, String(T0));
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const otra = billeteraRecargada();
    expect(otra.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(otra.votoDeActivacionFalta()).toBe(0);
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    // Un voto de después del cierre sí se anota y se comparte.
    h.impl.relay = () => nunca();
    seguir(otra.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota tras el cierre");
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).not.toBeNull();
  });

  it("la hora de cierre en el futuro (reloj corrido) no sirve: se borra y los votos nuevos valen", async () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(`tinkazo.cl.votados-cierre.${c}`, String(T0 + 3_600_000));
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).toBeNull();
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "mira sin votar");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
  });

  it("cerrar sesión deja la hora del cierre de esa cuenta y borra solo las marcas de esa cuenta", async () => {
    const c = resumenDeLaCuenta(P);
    const deOtra = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // Una marca de otra cuenta del mismo navegador, en las dos memorias.
    const ajena = { "pedido-ajeno": { en: T0 - 1_000, contado: false, c: deOtra } };
    const mia = JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ ...mia, ...ajena }));
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ ...mia, ...ajena }));
    await pollarWallet.disconnect();
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "null")).toEqual(ajena);
    expect(JSON.parse(votosGuardados() ?? "null")).toEqual(ajena);
    expect(Number(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`))).toBeGreaterThan(0);
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${deOtra}`)).toBeNull();
  });

  it("ver la cuenta lista borra solo las marcas de esa cuenta", async () => {
    const c = resumenDeLaCuenta(P);
    const deOtra = resumenDeLaCuenta(Keypair.random().publicKey());
    const mixta = {
      "pedido-1": { en: T0 - 5_000, contado: false, c },
      "pedido-ajeno": { en: T0 - 1_000, contado: false, c: deOtra },
    };
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(mixta));
    const recargada = billeteraRecargada();
    h.billetera = { address: P, provisioning: "READY", existsOnStellar: true };
    expect((await recargada.estadoOficial()).activacion).toBe("lista");
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "null")).toEqual({ "pedido-ajeno": mixta["pedido-ajeno"] });
  });
});

describe("el cierre de sesión y la hora de cierre", () => {
  it("sin dirección, con marcas de una sola cuenta en esta pestaña, cerrar sesión las borra de las dos memorias y deja su hora de cierre", async () => {
    const c = resumenDeLaCuenta(P) as string;
    const marcas = { "pedido-1": { en: T0 - 5_000, contado: false, c } };
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    // La retoma no encontró la sesión al recargar, y la salida cierra igual.
    pollarWallet.address = null;
    await pollarWallet.disconnect();
    expect(votosGuardados()).toBeNull();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    expect(Number(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`))).toBeGreaterThan(0);
    // Otra pestaña con esa marca de antes del cierre no la recupera, y la misma cuenta que entra de nuevo tampoco.
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("sin dirección, cerrar sesión usa la última cuenta que la página conoció por sus votos", async () => {
    const c = resumenDeLaCuenta(P) as string;
    // El voto de esta cuenta vino de otra pestaña: está solo en la memoria compartida.
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    const billetera = billeteraRecargada();
    expect(billetera.hayVotoDeActivacionEnCurso()).toBe(true);
    // La sesión se pierde y la salida cierra sin dirección.
    billetera.address = null;
    await billetera.disconnect();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    expect(Number(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`))).toBeGreaterThan(0);
  });

  it("sin dirección y con marcas de varias cuentas en esta pestaña, cerrar sesión borra entera esa copia y de la compartida solo las marcas sin resumen", async () => {
    const c = resumenDeLaCuenta(P) as string;
    const deOtra = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    const marcas = {
      "pedido-1": { en: T0 - 1_000, contado: false, c },
      "pedido-ajeno": { en: T0 - 1_000, contado: false, c: deOtra },
      "pedido-sin-resumen": { en: T0 - 1_000, contado: false },
    };
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(marcas));
    pollarWallet.address = null;
    await pollarWallet.disconnect();
    // La copia de esta pestaña, que ninguna otra lee, se va entera: también la marca con el resumen de la cuenta de la sesión.
    expect(votosGuardados()).toBeNull();
    // Con marcas de dos cuentas en esta pestaña no se sabe de cuál era la sesión: en la compartida quedan las que tienen
    // resumen y se va la que no lo tiene.
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "null")).toEqual({ "pedido-1": marcas["pedido-1"], "pedido-ajeno": marcas["pedido-ajeno"] });
    // Y no se adivina una cuenta para dejarle la hora de cierre.
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).toBeNull();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${deOtra}`)).toBeNull();
  });

  it("cerrar sesión sin ninguna marca de voto de esa cuenta no deja la hora de cierre", async () => {
    const c = resumenDeLaCuenta(P) as string;
    const deOtra = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    // Solo hay una marca de otra cuenta del navegador: la cuenta que sale nunca votó.
    const ajena = { "pedido-ajeno": { en: T0 - 1_000, contado: false, c: deOtra } };
    localStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify(ajena));
    await pollarWallet.disconnect();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).toBeNull();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${deOtra}`)).toBeNull();
    expect(JSON.parse(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados) ?? "null")).toEqual(ajena);
  });

  it("al arrancar la billetera se barren las horas de cierre que ya no sirven, de cualquier cuenta y aunque no tenga marcas", async () => {
    const vieja = resumenDeLaCuenta(P) as string;
    const ilegible = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    const futura = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    const reciente = resumenDeLaCuenta(Keypair.random().publicKey()) as string;
    localStorage.setItem(`tinkazo.cl.votados-cierre.${vieja}`, String(T0 - MARCA_VIEJA_MS - 1));
    localStorage.setItem(`tinkazo.cl.votados-cierre.${ilegible}`, "ilegible");
    localStorage.setItem(`tinkazo.cl.votados-cierre.${futura}`, String(T0 + 3_600_000));
    localStorage.setItem(`tinkazo.cl.votados-cierre.${reciente}`, String(T0 - 1_000));
    localStorage.setItem("otra-clave-del-sitio", "queda");
    billeteraRecargada();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${vieja}`)).toBeNull();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${ilegible}`)).toBeNull();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${futura}`)).toBeNull();
    // Una hora de cierre reciente todavía filtra marcas anteriores: queda, como lo que no es una hora de cierre.
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${reciente}`)).toBe(String(T0 - 1_000));
    expect(localStorage.getItem("otra-clave-del-sitio")).toBe("queda");
  });

  it("la hora de cierre se barre al leer los votos guardados pasados cinco minutos, aunque esa cuenta ya no tenga marcas", async () => {
    const c = resumenDeLaCuenta(P) as string;
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // Había una marca de esta cuenta: el cierre deja su hora.
    await pollarWallet.disconnect();
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).not.toBeNull();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();
    await vi.advanceTimersByTimeAsync(MARCA_VIEJA_MS + 1);
    pollarWallet.address = P;
    expect(pollarWallet.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).toBeNull();
  });

  it("la hora de cierre de más de cinco minutos se borra al leerla", async () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(`tinkazo.cl.votados-cierre.${c}`, String(T0 - MARCA_VIEJA_MS - 1));
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(true);
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).toBeNull();
  });

  it("una hora de cierre reciente sigue valiendo", async () => {
    const c = resumenDeLaCuenta(P);
    localStorage.setItem(`tinkazo.cl.votados-cierre.${c}`, String(T0 - 1_000));
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-1": { en: T0 - 5_000, contado: false, c } }));
    expect(billeteraRecargada().hayVotoDeActivacionEnCurso()).toBe(false);
    expect(localStorage.getItem(`tinkazo.cl.votados-cierre.${c}`)).not.toBeNull();
  });
});

describe("un voto que el proveedor ya contestó con falla", () => {
  const falla = (): Pedido => ({ ...aprobado(refrescado ?? pedido), submit: { hash: "abc", status: "FAILED" } });

  it("suelta su marca en las dos memorias, cuenta en el tope, y el mismo pedido no se vota otra vez ni se recupera", async () => {
    h.impl.relay = async () => ({ status: 200, body: {}, request: falla() });
    h.impl.get = async (id: string) => ({ ...falla(), id });
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => primera.listo, "termina con la falla");
    expect((primera.error as Error).message).toBe("pollar-activacion-fallo");
    expect(votosFallados()).toBe("1");
    expect(votosGuardados()).toBeNull();
    expect(localStorage.getItem(MARCAS_DE_LA_CUENTA.votados)).toBeNull();

    // El toque siguiente, sobre el mismo pedido que la lista sigue trayendo, mira y no vota ni suma otro voto fallado.
    const segunda = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => segunda.listo, "mira el mismo pedido");
    expect((segunda.error as Error).message).toBe("pollar-activacion-fallo");
    expect(veces("relay")).toBe(1);
    expect(votosFallados()).toBe("1");

    // Aunque la marca volviera a aparecer (un borrado que no se pudo hacer), esta página no la recupera como un voto en camino.
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0));
    expect(pollarWallet.hayVotoDeActivacionEnCurso()).toBe(false);
  });

  it("el voto propio que falla queda contado en su marca: si no se puede borrar, la recarga no lo suma otra vez", async () => {
    // Las dos memorias se leen y se escriben, pero no dejan borrar.
    const sinBorrar = (): Storage =>
      Object.assign(almacenEnMemoria(), {
        removeItem: (): never => {
          throw new Error("sin almacenamiento");
        },
      });
    vi.stubGlobal("sessionStorage", sinBorrar());
    vi.stubGlobal("localStorage", sinBorrar());
    h.impl.relay = async () => ({ status: 200, body: {}, request: falla() });
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => primera.listo, "termina con la falla");
    expect((primera.error as Error).message).toBe("pollar-activacion-fallo");
    expect(votosFallados()).toBe("1");
    // La marca no se pudo borrar, pero quedó como contada.
    expect(JSON.parse(votosGuardados() ?? "{}")["pedido-1"]).toMatchObject({ contado: true });
    // Recargada, la lista trae ese pedido cerrado con falla: sale sin sumar otro voto fallado.
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: "FAILED", activityId: "actividad-1" }];
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await recargada.estadoOficial();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(votosFallados()).toBe("1");
  });

  it("tras recargar no hay voto que esperar, y un reintento con otro pedido vota enseguida", async () => {
    h.impl.relay = async () => ({ status: 200, body: {}, request: falla() });
    const primera = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => primera.listo, "termina con la falla");
    expect(votosGuardados()).toBeNull();
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    pedido.id = "pedido-2";
    h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(refrescado ?? pedido) });
    const segunda = seguir(recargada.activarCuenta());
    await hastaQue(() => segunda.listo, "vota enseguida");
    expect(segunda.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
  });
});

describe("lo que suelta un voto recuperado y cómo cuenta en el tope", () => {
  it.each(["APPROVED", "ALGO_NUEVO"])(
    "la lista trae el voto recuperado %s y otro pedido viejo pendiente: frena en su ventana y no vota el viejo",
    async (estado) => {
      sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, JSON.stringify({ "pedido-votado": { en: T0 - 5_000, contado: false } }));
      const votado = { ...structuredClone(pedido), id: "pedido-votado", status: estado, activityId: "actividad-1", submit: { hash: "abc", status: "PENDING" } };
      // El voto ya lo aceptó el proveedor (o está en un estado que no se conoce), y «pedido-1» es un pedido viejo, todavía pendiente.
      h.impl.pending = async () => [structuredClone(votado), structuredClone(pedido)];
      h.impl.get = async (id: string) => ({ ...pedido, id });
      h.impl.settle = async (x: Pedido) => x;
      const recargada = billeteraRecargada();
      expect((await recargada.estadoOficial()).activacion).toBe("preparando");
      expect(votosGuardados()).not.toBeNull();
      expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
      const r = seguir(recargada.activarCuenta());
      await hastaQue(() => r.listo, "mira sin votar");
      expect(r.valor).toBe("pendiente");
      expect(veces("relay")).toBe(0);
      // Pasada su ventana sale, y no cuenta en el tope: ni aprobado ni un estado que no se conoce confirman una falla.
      await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
      expect((await recargada.estadoOficial()).activacion).toBe("falta");
      expect(votosGuardados()).toBeNull();
      expect(votosFallados()).toBeNull();
    },
  );

  it.each(["FAILED", "REJECTED", "EXPIRED"])("la lista trae el voto recuperado %s en su ventana: sale y suma un voto fallado una sola vez", async (estado) => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votos, "1");
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: estado, activityId: "actividad-1" }];
    const recargada = billeteraRecargada();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(true);
    await recargada.estadoOficial();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(votosGuardados()).toBeNull();
    expect(votosFallados()).toBe("2");
    await recargada.estadoOficial();
    expect(votosFallados()).toBe("2");
    // Con el tope alcanzado, el pedido nuevo que abra el proveedor no se vota.
    h.impl.pending = async () => [{ ...structuredClone(pedido), id: "pedido-2" }];
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "termina en el tope");
    expect((r.error as Error).message).toBe("pollar-activacion-tope");
    expect(veces("relay")).toBe(0);
  });

  it.each([false, true])("pasada su ventana, un voto recuperado que la lista ya no trae sale sin contar en el tope (contado: %s)", async (contado) => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000, contado));
    h.impl.pending = async () => [];
    const recargada = billeteraRecargada();
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    // Dentro de la ventana, que no aparezca no lo suelta ni lo cuenta.
    expect(votosFallados()).toBeNull();
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    // Pasada la ventana sale, pero la lista trae solo pendientes: que no aparezca no dice si se aprobó (con la cuenta todavía
    // en camino) o si falló, y no gasta uno de los votos fallados del tope.
    await recargada.estadoOficial();
    expect(votosGuardados()).toBeNull();
    expect(recargada.hayVotoDeActivacionEnCurso()).toBe(false);
    expect(votosFallados()).toBeNull();
    await recargada.estadoOficial();
    expect(votosFallados()).toBeNull();
  });

  it.each([
    ["FAILED", null],
    ["APPROVED", "FAILED"],
  ] as const)("pasada su ventana, la lista que trae el voto recuperado %s (envío: %s) confirma la falla: cuenta una sola vez", async (estado, envio) => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    h.impl.pending = async () => [];
    const recargada = billeteraRecargada();
    expect((await recargada.estadoOficial()).activacion).toBe("preparando");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    h.impl.pending = async () => [{ ...structuredClone(pedido), status: estado, activityId: "actividad-1", ...(envio ? { submit: { hash: "abc", status: envio } } : {}) }];
    await recargada.estadoOficial();
    expect(votosGuardados()).toBeNull();
    expect(votosFallados()).toBe("1");
    await recargada.estadoOficial();
    expect(votosFallados()).toBe("1");
  });

  it("un voto recuperado que al mirarlo ya falló suma un voto fallado una sola vez y no se vota otra vez", async () => {
    sessionStorage.setItem(MARCAS_DE_LA_CUENTA.votados, marca(T0 - 5_000));
    // La lista todavía lo trae pendiente, pero al mirarlo ya falló.
    h.impl.get = async (id: string) => ({ ...pedido, id, status: "FAILED", activityId: "actividad-1" });
    const recargada = billeteraRecargada();
    const r = seguir(recargada.activarCuenta());
    await hastaQue(() => r.listo, "mira el pedido");
    expect((r.error as Error).message).toBe("pollar-activacion-fallo");
    expect(votosFallados()).toBe("1");
    expect(votosGuardados()).toBeNull();
    const otra = seguir(recargada.activarCuenta());
    await hastaQue(() => otra.listo, "lo mira otra vez");
    expect((otra.error as Error).message).toBe("pollar-activacion-fallo");
    expect(votosFallados()).toBe("1");
    expect(veces("relay")).toBe(0);
  });
});
