import { Account, Keypair, Networks, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { CosignRequest } from "@pollar/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { almacenEnMemoria, reiniciar } from "./pollar-falso";
import { candadoDePrueba } from "./candado-de-prueba";
import { ESPERA_DEL_CANDADO_MS, SIN_AVANCE_MS, TRAS_EL_VOTO_MS, VOTO_EN_VUELO_MS } from "./activacion-intento";

/**
 * La activación con vigencia (issue 295): `activarCuenta` contra el cliente de mentira (`pollar-falso.ts`), con el reloj
 * de mentira de Vitest, sin red, y con un candado de prueba que entiende `signal` (se pone siempre: Node 22, el de la
 * integración continua, no trae `navigator.locks`, y el de Node 24 no deja simular otra pestaña). Lo que se mira son las
 * tres reglas del voto: sale solo de un toque (lo que vuelve tarde no vota), nunca dos veces sobre el mismo pedido (ni en
 * esta pestaña ni entre pestañas), y nunca se dice activada si la cuenta no quedó creada.
 *
 * `advanceTimersByTimeAsync` corre el reloj con los temporizadores, `setSystemTime` sin avanzarlos imita la pestaña que el
 * celular congeló, y `hastaQue` deja correr de verdad lo que no es del reloj (cargar módulos, el cifrado de `verify`).
 */

const h = await vi.hoisted(async () => (await import("./pollar-falso")).estadoPollarFalso());

vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: h.red }));
vi.mock("@pollar/core", async (orig) => {
  const real = await orig<typeof import("@pollar/core")>();
  const { clienteFalso } = await import("./pollar-falso");
  return { ...real, PollarClient: clienteFalso(h) };
});

const { pollarWallet, MARCAS_DE_LA_CUENTA, ACTIVACION_TARDA } = await import("./wallet-pollar");
const kit = await vi.importActual<typeof import("@pollar/core")>("@pollar/core");
const kitReal = new kit.CosignManager({
  api: {} as never,
  keyManager: {} as never,
  logger: { debug() {}, info() {}, warn() {}, error() {} } as never,
  networkPassphrase: () => Networks.PUBLIC,
  onRequest: () => undefined,
});

/** El `setImmediate` de verdad, tomado antes de que cada prueba ponga el reloj de mentira. */
const inmediato = globalThis.setImmediate;
const ahoraDeVerdad = performance.now.bind(performance);
const T0 = Date.parse("2026-12-08T12:00:00.000Z");

const patrocinador = Keypair.random();
const persona = Keypair.random();
const P = persona.publicKey();
const SUB = "sub-org-de-ana";

function buena(): Transaction {
  const b = new TransactionBuilder(new Account(patrocinador.publicKey(), "1"), { fee: "300", networkPassphrase: Networks.PUBLIC });
  b.addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: P }));
  b.addOperation(Operation.createAccount({ destination: P, startingBalance: "0" }));
  b.addOperation(Operation.endSponsoringFutureReserves({ source: P }));
  const tx = b.setTimeout(300).build();
  tx.sign(patrocinador);
  return tx;
}

type Pedido = Record<string, unknown> & { id: string };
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
const errorDe = (s: Seguida<unknown>): string | undefined => (s.error instanceof Error ? s.error.message : undefined);
function diferida<T>() {
  let resolver!: (v: T) => void;
  const promesa = new Promise<T>((si) => (resolver = si));
  return { promesa, resolver };
}
const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);
const espera = (ms: number): Promise<void> => new Promise<void>((r) => setTimeout(r, ms));
/** Deja correr de verdad lo que no es del reloj de mentira, sin moverlo. */
async function dejarCorrer(vueltas = 40): Promise<void> {
  for (let i = 0; i < vueltas; i++) await new Promise<void>((r) => inmediato(() => r()));
}
async function hastaQue(cond: () => boolean, que: string): Promise<void> {
  // Por el reloj de verdad y no por vueltas: la primera vez baja el cliente del proveedor, y cien mil vueltas pasan antes de que llegue.
  for (const desde = ahoraDeVerdad(); !cond() && ahoraDeVerdad() - desde < 10_000; ) await new Promise<void>((r) => inmediato(() => r()));
  expect(cond(), que).toBe(true);
}

let pedido: Pedido;
let refrescado: Pedido | null;
let candado: ReturnType<typeof candadoDePrueba>;

const votos = (): string | null => sessionStorage.getItem(MARCAS_DE_LA_CUENTA.votos);
const veces = (nombre: string): number => h.llamadas.filter((n) => n === nombre).length;
const llamadasAlKit = (): string[] => h.llamadas.filter((n) => !["getCosignState", "logout"].includes(n));
const consola = (): string[] => vi.mocked(console.warn).mock.calls.map((c) => c.map(String).join(" "));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  reiniciar(h);
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  vi.stubGlobal("sessionStorage", almacenEnMemoria());
  vi.stubGlobal("localStorage", almacenEnMemoria());
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  candado = candadoDePrueba();
  Object.defineProperty(navigator, "locks", { value: candado.locks, configurable: true, writable: true });
  h.billetera = { address: P, provisioning: "CREATING", existsOnStellar: false };
  pollarWallet.address = P;
  pedido = pedidoDe(buena());
  refrescado = null;
  h.impl.pending = async () => [structuredClone(pedido)];
  h.impl.refresh = async (id: string) => {
    refrescado = { ...structuredClone(pedido), id };
    return refrescado;
  };
  h.impl["recovery.status"] = async () => ({ required: true, configured: false, subOrgId: SUB, email: { address: null, verified: false }, passkeys: [], devices: [] });
  h.impl.verify = (r: CosignRequest) => kitReal.verify(r);
  h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(refrescado ?? pedido) });
  h.impl.get = async (id: string) => aprobado({ ...pedido, id });
});

afterEach(async () => {
  // Nunca se vota con approve, ni se rechaza o se cancela.
  expect(h.llamadas).not.toContain("approve");
  expect(h.llamadas).not.toContain("reject");
  expect(h.llamadas).not.toContain("cancel");
  // La consola nunca lleva la cuenta, la organización ni la transacción.
  const todo = vi.mocked(console.warn).mock.calls.flat().map(String).join("\n");
  expect(todo).not.toContain(P);
  expect(todo).not.toContain(SUB);
  expect(todo).not.toContain(String(pedido.unsignedPayload));
  await pollarWallet.disconnect();
  Reflect.deleteProperty(navigator, "locks");
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("antes del voto, nada espera para siempre", () => {
  it("el kit que no contesta (la billetera no vuelve): tarda a los 20 s, sin votar ni contar", async () => {
    h.impl.refreshWalletState = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refreshWalletState") === 1, "lee la billetera");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(veces("pending")).toBe(0);
    expect(veces("relay")).toBe(0);
    expect(votos()).toBeNull();
    expect(consola()).toContain("[tinkazo] activación: tardó en billetera, sin votar");
  });

  it("el kit lento que avanza (cada paso 15 s): se corta a los 40 s, y lo que vuelve después no vota", async () => {
    h.impl.refreshWalletState = async () => {
      await espera(15_000);
      return h.billetera?.provisioning ?? null;
    };
    h.impl.pending = async () => {
      await espera(15_000);
      return [structuredClone(pedido)];
    };
    h.impl.refresh = async (id: string) => {
      await espera(15_000);
      refrescado = { ...structuredClone(pedido), id };
      return refrescado;
    };
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refreshWalletState") === 1, "lee la billetera");
    await vi.advanceTimersByTimeAsync(40_000 - 1);
    expect(r.listo).toBe(false);
    expect(veces("refresh")).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: tardó en pedido, sin votar");
    // El pedido vuelve en el segundo 45: lo que sigue no corre.
    await vi.advanceTimersByTimeAsync(10_000);
    await dejarCorrer();
    expect(veces("verify")).toBe(0);
    expect(veces("relay")).toBe(0);
  });

  /** Billetera 10 s, pendientes 10 s y el pedido de nuevo en 5 s: vuelve en el segundo 25. */
  function pasosQueVuelvenEn25(): void {
    h.impl.refreshWalletState = async () => {
      await espera(10_000);
      return h.billetera?.provisioning ?? null;
    };
    h.impl.pending = async () => {
      await espera(10_000);
      return [structuredClone(pedido)];
    };
    h.impl.refresh = async (id: string) => {
      await espera(5_000);
      refrescado = { ...structuredClone(pedido), id };
      return refrescado;
    };
  }

  it("con la hora del toque en 44 s, un pedido que vuelve en el 25 ya no vota: el voto no sale pasado el 24", async () => {
    pasosQueVuelvenEn25();
    const r = seguir(pollarWallet.activarCuenta({ hasta: Date.now() + 44_000 }));
    await hastaQue(() => veces("refreshWalletState") === 1, "lee la billetera");
    await vi.advanceTimersByTimeAsync(24_000 - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    await vi.advanceTimersByTimeAsync(5_000);
    await dejarCorrer();
    expect(veces("relay")).toBe(0);
  });

  it("los mismos pasos sin la hora del toque sí llegan a votar, una vez", async () => {
    pasosQueVuelvenEn25();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refreshWalletState") === 1, "lee la billetera");
    await vi.advanceTimersByTimeAsync(25_000);
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
  });

  it("sin margen para votar desde el toque: tarda en el acto, sin el candado ni el kit", async () => {
    const r = seguir(pollarWallet.activarCuenta({ hasta: Date.now() + TRAS_EL_VOTO_MS }));
    await dejarCorrer();
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(llamadasAlKit()).toEqual([]);
    expect(candado.tomado()).toBe(false);
  });

  it("el cuerpo trabado al leer los pendientes (medio JSON que no cierra): tarda a los 20 s, y el toque siguiente recibe la misma lectura colgada y tarda igual", async () => {
    const trabado = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode('{"content":{"requests":[{"id":"pedido-1",'));
          },
        }),
      );
    // Como el kit (`_pendingRead`): con una lectura de los pendientes en vuelo, cada pedido recibe esa misma, y esta no
    // termina nunca. Se cuentan las lecturas de verdad, no los pedidos.
    let lecturas = 0;
    let enVuelo: Promise<unknown> | null = null;
    h.impl.pending = () =>
      (enVuelo ??= (async (): Promise<unknown> => {
        lecturas++;
        return JSON.parse(await trabado().text()) as unknown;
      })().finally(() => {
        enVuelo = null;
      }));
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("pending") === 1, "lee los pendientes");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: tardó en pendientes, sin votar");
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("pending") === 2, "lee los pendientes otra vez");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(errorDe(r2)).toBe(ACTIVACION_TARDA);
    expect(lecturas).toBe(1);
    expect(veces("relay")).toBe(0);
  });
});

describe("después del voto, se mira un rato y no se vota otra vez", () => {
  it("settle que no contesta: pendiente a los 20 s del voto, con un solo voto y nunca activada", async () => {
    h.impl.relay = async () => ({ status: 200, body: {}, request: { ...refrescado, activityId: "actividad-1" } });
    h.impl.settle = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("settle") === 1, "espera el pedido");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBeNull();
    expect(consola()).toContain("[tinkazo] activación: el voto salió y no se cerró a tiempo");
  });

  it("un voto que no contesta nunca: pendiente a los 20 s, esta pestaña mira sin esperar el candado, otra lo espera hasta los 65 s del voto, y después, sin actividad, se vota otra vez contando uno", async () => {
    h.impl.relay = () => nunca();
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(r.valor).toBe("pendiente");
    expect(votos()).toBeNull();
    // Con el voto sin respuesta el candado sigue tomado, y otra pestaña lo espera.
    expect(candado.tomado()).toBe(true);
    const otra = seguir(navigator.locks.request("tinkazo-activar", async () => "otra"));
    await dejarCorrer();
    expect(candado.enFila()).toBe(1);
    // El toque siguiente de esta pestaña no espera su propio candado: mira el pedido, sin pedirlo de nuevo ni votar.
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo sin esperar el candado");
    expect(r2.valor).toBe("pendiente");
    expect(veces("refresh")).toBe(1);
    expect(veces("relay")).toBe(1);
    // A los 65 s del voto se suelta, y la otra pestaña lo toma.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - TRAS_EL_VOTO_MS - 1);
    expect(otra.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await dejarCorrer();
    expect(otra.valor).toBe("otra");
    expect(candado.tomado()).toBe(false);
    // Pasado ese tiempo, con el pedido pendiente y sin actividad, ese voto no entró: cuenta uno y se vota otra vez.
    h.impl.relay = async () => ({ status: 200, body: {}, request: aprobado(refrescado ?? pedido) });
    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina el tercero");
    expect(r3.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("1");
  });

  it("el voto cuya respuesta se pierde y el pedido quedó aprobado: activada sin contar, y el toque siguiente no vota", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("activada");
    expect(votos()).toBeNull();
    expect(consola()).toContain("[tinkazo] activación: el voto no contestó, se mira el pedido");
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina otra vez");
    expect(veces("relay")).toBe(1);
    expect(veces("refresh")).toBe(1);
  });

  it("el voto cuya respuesta se pierde y el pedido sigue pendiente sin actividad: pendiente, cuenta uno, y no se repite", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("pendiente");
    expect(votos()).toBe("1");
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina otra vez");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBe("1");
  });

  it("el voto cuya respuesta se pierde, aprobado pero con la cuenta sin crear: pendiente, nunca activada", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id, status: "APPROVED", activityId: "actividad-1" });
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
  });

  it("dos votos cortados seguidos con el pedido aprobado y la cuenta sin crear no agotan el tope", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id, status: "APPROVED", activityId: "actividad-1" });
    for (let n = 1; n <= 2; n++) {
      const r = seguir(pollarWallet.activarCuenta());
      await hastaQue(() => r.listo, `termina el corte ${n}`);
      expect(r.valor).toBe("pendiente");
      expect(veces("relay")).toBe(n);
      expect(votos()).toBeNull();
      await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    }
    const siguiente = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => siguiente.listo, "termina el toque siguiente");
    expect(siguiente.valor).toBe("pendiente");
    expect(veces("relay")).toBe(3);
    expect(votos()).toBeNull();
  });

  it("dos votos cortados seguidos con el pedido aprobado pero con la falla del envío suman al tope de votos fallados", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id, status: "APPROVED", submit: { status: "FAILED" } });
    for (let n = 1; n <= 2; n++) {
      const r = seguir(pollarWallet.activarCuenta());
      await hastaQue(() => r.listo, `termina el corte ${n}`);
      expect(errorDe(r)).toBe("pollar-activacion-fallo");
      expect(veces("relay")).toBe(n);
      expect(votos()).toBe(String(n));
      // El pedido que cerró con falla ya no está entre los pendientes: el que sigue es otro.
      pedido = { ...pedido, id: `pedido-${n + 1}` };
    }
    const siguiente = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => siguiente.listo, "termina el toque siguiente");
    expect(errorDe(siguiente)).toBe("pollar-activacion-tope");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("2");
  });

  it("el pedido que ya trae un voto viejo, con settle colgado: pendiente a los 20 s, sin pedirlo de nuevo ni votar", async () => {
    pedido = { ...pedido, activityId: "actividad-0" };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("settle") === 1, "espera el pedido");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.valor).toBe("pendiente");
    expect(veces("refresh")).toBe(0);
    expect(veces("relay")).toBe(0);
  });

  it.each([
    ["un error del kit con código: sube con su código, sin votar", () => new kit.PollarApiError("SDK_COSIGN_UPSTREAM_ERROR", {}), "pollar-activacion-fallo"],
    ["sin créditos: sube con su código, sin votar", () => new kit.PollarApiError("SDK_CREDITS_INSUFFICIENT", { code: "SDK_CREDITS_INSUFFICIENT" }), "SDK_CREDITS_INSUFFICIENT"],
    ["un corte: pendiente, nunca activada, y sin votar", () => new kit.PollarNetworkError("Request timed out after 10000ms"), "pendiente"],
  ] as const)("el pedido con un voto viejo cuya lectura falla con %s", async (_que, error, como) => {
    pedido = { ...pedido, activityId: "actividad-0" };
    h.impl.get = async () => {
      throw error();
    };
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor ?? errorDe(r)).toBe(como);
    expect(veces("relay")).toBe(0);
    expect(votos()).toBeNull();
  });
});

/** Un error del kit con el código que trajo la respuesta del proveedor, que el cuerpo repite. */
const delProveedor = (code: string) => (): never => {
  throw new kit.PollarApiError(code, { code });
};
/** Los rechazos que el proveedor da antes de mandar el voto: el voto no salió. */
const RECHAZOS_ANTES_DEL_VOTO = ["SDK_COSIGN_REQUEST_NOT_FOUND", "SDK_COSIGN_DEVICE_NOT_ENROLLED", "SDK_COSIGN_VERIFICATION_FAILED", "SDK_WALLET_RECOVERY_REQUIRED"];

describe("un voto sin respuesta no deja la página sin votar para siempre", () => {
  /** El voto falla como diga `primero` y los siguientes salen bien. El pedido sigue pendiente y sin actividad. */
  function votoQueFallaUnaVez(primero: () => never): void {
    let vez = 0;
    h.impl.relay = async () => {
      if (++vez === 1) primero();
      return { status: 200, body: {}, request: aprobado(refrescado ?? pedido) };
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
  }

  it.each([
    [
      "un corte",
      () => {
        throw new kit.PollarNetworkError("Request timed out after 60000ms");
      },
      "pendiente",
    ],
    [
      "un error que no es del kit después de la firma previa (la segunda firma, adentro del voto)",
      () => {
        throw new DOMException("la llave no firmó", "OperationError");
      },
      "pollar-activacion-fallo",
    ],
    // Con su código en la respuesta, pero de los que pueden llegar con el voto ya adentro: voto sin respuesta.
    ["la falla del servicio de firma", delProveedor("SDK_COSIGN_UPSTREAM_ERROR"), "pollar-activacion-fallo"],
    ["el rechazo de Turnkey", delProveedor("SDK_COSIGN_TURNKEY_REJECTED"), "pollar-activacion-fallo"],
    ["la falta de créditos", delProveedor("SDK_CREDITS_INSUFFICIENT"), "SDK_CREDITS_INSUFFICIENT"],
    ["una deuda con el proveedor", delProveedor("SDK_BILLING_OVERDUE"), "SDK_CREDITS_INSUFFICIENT"],
    ["un código que no se conoce", delProveedor("SDK_COSIGN_ALGO_NUEVO"), "pollar-activacion-fallo"],
    [
      "un código de los de antes del voto sin la respuesta del proveedor en el cuerpo",
      () => {
        throw new kit.PollarApiError("SDK_COSIGN_DEVICE_NOT_ENROLLED", {});
      },
      "pollar-activacion-fallo",
    ],
  ] as const)("con %s: a los 10 s el toque siguiente solo mira, y pasados los 65 s, sin actividad, vota otra vez", async (_que, primero, como) => {
    votoQueFallaUnaVez(primero);
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(r1.valor ?? errorDe(r1)).toBe(como);
    expect(votos()).toBe("1");
    // Sin respuesta del proveedor, el candado queda tomado por el voto.
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBe("1");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 10_000);
    expect(candado.tomado()).toBe(false);
    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina el tercero");
    expect(r3.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    // Ese voto ya había contado: no cuenta dos veces.
    expect(votos()).toBe("1");
  });

  it("pasados los 65 s, si el pedido muestra actividad, se mira y no se vota nunca", async () => {
    votoQueFallaUnaVez(() => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    });
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS + 1_000);
    h.impl.pending = async () => [{ ...structuredClone(pedido), activityId: "actividad-1" }];
    h.impl.get = async (id: string) => ({ ...pedido, id, activityId: "actividad-1" });
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(veces("refresh")).toBe(1);
    expect(votos()).toBe("1");
  });

  it("la firma previa falla: no sale el voto, el pedido no queda anotado ni el candado tomado, cuenta una vez, y el toque siguiente vota en el acto", async () => {
    let vez = 0;
    h.impl.stamp = async () => {
      if (++vez === 1) throw new DOMException("la llave no firmó", "OperationError");
      return "sello-de-este-navegador";
    };
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(errorDe(r1)).toBe("pollar-activacion-fallo");
    expect(veces("relay")).toBe(0);
    expect(votos()).toBe("1");
    await dejarCorrer();
    expect(candado.tomado()).toBe(false);
    // Sin cuarentena: el toque siguiente pide el pedido otra vez y vota, sin esperar nada.
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("activada");
    expect(veces("refresh")).toBe(2);
    expect(veces("relay")).toBe(1);
    expect(votos()).toBe("1");
  });

  it("la firma previa se cuelga: tarda en el tope del intento, sin voto, sin contar y con el candado suelto", async () => {
    h.impl.stamp = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("stamp") === 1, "firma");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: tardó en firma, sin votar");
    expect(veces("relay")).toBe(0);
    expect(votos()).toBeNull();
    await dejarCorrer();
    expect(candado.tomado()).toBe(false);
  });

  it("con un voto sin respuesta, un pedido nuevo pendiente y sin voto no se vota sin el candado: el toque siguiente da pendiente", async () => {
    h.impl.relay = () => nunca();
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(r1.valor).toBe("pendiente");
    // Aparece otro pedido, más nuevo, pendiente y sin voto: no está en la lista de esta página.
    const nuevo: Pedido = { ...structuredClone(pedido), id: "pedido-2", createdAt: "2026-11-11T00:00:00.000Z" };
    h.impl.pending = async () => [structuredClone(pedido), structuredClone(nuevo)];
    h.impl.refresh = async (id: string) => {
      refrescado = { ...structuredClone(nuevo), id };
      return refrescado;
    };
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(h.argumentos.refresh?.at(-1)).toEqual(["pedido-2"]);
    expect(veces("relay")).toBe(1);
    expect(veces("stamp")).toBe(1);
  });

  it("el voto que el kit corta a los 60 s, y un toque a los 65 que lo suelta antes de que termine su continuación: el voto viejo cuenta una sola vez", async () => {
    let vez = 0;
    h.impl.relay = async () => {
      if (++vez === 1) {
        await espera(60_000);
        throw new kit.PollarNetworkError("Request timed out after 60000ms");
      }
      return { status: 200, body: {}, request: aprobado(refrescado ?? pedido) };
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    let asentado = 0;
    h.impl.settle = async (x: Pedido) => {
      // La continuación del voto viejo mira el pedido hasta el segundo 66.
      if (++asentado === 1) await espera(6_000);
      return x;
    };
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    expect(r1.valor).toBe("pendiente");
    expect(votos()).toBeNull();
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("1");
    // La continuación vieja termina y no cuenta el voto nuevo.
    await vi.advanceTimersByTimeAsync(2_000);
    await dejarCorrer();
    expect(votos()).toBe("1");
  });

  it("el tope que alcanza la cuarentena: un voto fallado ya contado y un voto colgado que se suelta a los 65 s, y el toque siguiente da el tope sin votar", async () => {
    let vez = 0;
    h.impl.relay = async () => {
      if (++vez === 1) throw new kit.PollarApiError("SDK_COSIGN_DEVICE_NOT_ENROLLED", { code: "SDK_COSIGN_DEVICE_NOT_ENROLLED" });
      return nunca();
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(errorDe(r1)).toBe("pollar-activacion-fallo");
    expect(votos()).toBe("1");
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 2, "vota otra vez");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(r2.valor).toBe("pendiente");
    expect(votos()).toBe("1");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - TRAS_EL_VOTO_MS);
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina el tercero");
    expect(errorDe(r3)).toBe("pollar-activacion-tope");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("2");
  });

  it("nuestro voto cortado y una lectura que falla con código: pendiente con el candado tomado, y el toque siguiente, con el pedido anotado, tampoco falla ni vota", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async () => {
      throw new kit.PollarApiError("SDK_COSIGN_UPSTREAM_ERROR", { code: "SDK_COSIGN_UPSTREAM_ERROR" });
    };
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(r1.valor).toBe("pendiente");
    expect(votos()).toBe("1");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(candado.tomado()).toBe(true);
    // El pedido sigue en la lista de esta página, con su voto sin respuesta: un error de lectura no es una falla.
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBe("1");
  });

  it("nuestro voto cortado, cerrar sesión con su lectura todavía en camino y que esa lectura falle con código: pendiente, sin dar el voto por contestado, y el candado sigue hasta los 65 s del voto", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    let fallarLaLectura!: (e: unknown) => void;
    h.impl.get = () => new Promise<never>((_si, no) => (fallarLaLectura = no));
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("get") === 1, "mira el pedido");
    expect(candado.tomado()).toBe(true);
    // Cerrar sesión deja el intento y borra la lista de los votados: la lectura del voto cortado sigue en camino.
    await pollarWallet.disconnect();
    await dejarCorrer();
    expect(r1.valor).toBe("pendiente");
    fallarLaLectura(new kit.PollarApiError("SDK_COSIGN_UPSTREAM_ERROR", { code: "SDK_COSIGN_UPSTREAM_ERROR" }));
    await dejarCorrer();
    // El voto pudo salir: un error de lectura no es una respuesta, y el candado no se suelta antes de tiempo.
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 1);
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(candado.tomado()).toBe(false);
  });

  it("un voto nuestro que ya tuvo respuesta y una lectura que falla con código: sube con su motivo", async () => {
    // El proveedor contesta el voto y el pedido sigue pendiente: queda en la lista, pero ya no está en camino.
    h.impl.relay = async () => ({ status: 200, body: {}, request: structuredClone(refrescado ?? pedido) });
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(r1.valor).toBe("pendiente");
    h.impl.get = async () => {
      throw new kit.PollarApiError("SDK_CREDITS_INSUFFICIENT", { code: "SDK_CREDITS_INSUFFICIENT" });
    };
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(errorDe(r2)).toBe("SDK_CREDITS_INSUFFICIENT");
    expect(veces("relay")).toBe(1);
  });

  it("un voto nuestro fuera de su ventana que sigue en la lista porque el pedido tiene actividad, y una lectura que falla con código: sube con su motivo", async () => {
    const conActividad: Pedido = { ...pedido, activityId: "actividad-1" };
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...conActividad, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(r1.valor).toBe("pendiente");
    // Pasados los 65 s, el pedido muestra la actividad del voto: sigue en la lista y se mira, sin votar.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    h.impl.pending = async () => [structuredClone(conActividad)];
    h.impl.get = async () => {
      throw new kit.PollarApiError("SDK_CREDITS_INSUFFICIENT", { code: "SDK_CREDITS_INSUFFICIENT" });
    };
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(errorDe(r2)).toBe("SDK_CREDITS_INSUFFICIENT");
    expect(veces("relay")).toBe(1);
  });

  it("la hora de pared que salta adelante y el voto que el kit corta a los 60 s: un relay y un voto contado hasta los 65 s del reloj que solo avanza, y dos después", async () => {
    h.impl.relay = () =>
      espera(60_000).then(() => {
        throw new kit.PollarNetworkError("Request timed out after 60000ms");
      });
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // A los 10 s del voto el celular corrige su hora dos minutos hacia adelante: el toque siguiente mira y no vota.
    await vi.advanceTimersByTimeAsync(10_000);
    vi.setSystemTime(Date.now() + 120_000);
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    // A los 60 s el kit corta el voto: se mira el pedido, que sigue pendiente, y cuenta un voto fallado.
    await vi.advanceTimersByTimeAsync(50_000);
    await hastaQue(() => votos() === "1", "cuenta el voto cortado");
    expect(r1.valor).toBe("pendiente");
    await vi.advanceTimersByTimeAsync(5_000 - 1);
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina el tercero");
    expect(r3.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBe("1");
    // A los 65 s del reloj que solo avanza, el voto que no entró sale de la lista y un toque vota otra vez.
    await vi.advanceTimersByTimeAsync(1);
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 2, "vota otra vez");
    expect(votos()).toBe("1");
    await vi.advanceTimersByTimeAsync(60_000);
    await hastaQue(() => votos() === "2", "cuenta el segundo voto cortado");
  });

  it("la firma previa que rechaza con el intento ya vencido: tarda, sin contar un voto fallado y sin voto", async () => {
    let rechazar!: (e: unknown) => void;
    h.impl.stamp = () => new Promise<string>((_si, no) => (rechazar = no));
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("stamp") === 1, "firma");
    // El celular congeló la pestaña: la hora pasó y ningún temporizador disparó. Recién ahí la firma falla.
    vi.setSystemTime(Date.now() + 30_000);
    rechazar(new DOMException("la llave no firmó", "OperationError"));
    await dejarCorrer();
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(votos()).toBeNull();
    expect(veces("relay")).toBe(0);
  });

  it("un reloj que retrocede después de un voto sin respuesta no traba más de 65 s: el candado se suelta y el toque siguiente vota", async () => {
    let vez = 0;
    h.impl.relay = async () => {
      if (++vez === 1) throw new kit.PollarNetworkError("Request timed out after 60000ms");
      return { status: 200, body: {}, request: aprobado(refrescado ?? pedido) };
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(r1.valor).toBe("pendiente");
    // A los 10 s el celular corrige su hora diez minutos hacia atrás.
    await vi.advanceTimersByTimeAsync(10_000);
    vi.setSystemTime(Date.now() - 600_000);
    expect(candado.tomado()).toBe(true);
    // A los 65 s de verdad desde el voto, el candado se suelta y el voto que no entró sale de la lista.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 10_000 - 1);
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(candado.tomado()).toBe(false);
    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("1");
  });

  it("la hora de pared que salta 2 minutos adelante a los 10 s de un voto sin respuesta no vence nada antes: el toque siguiente mira sin votar y el candado sigue hasta los 65 s del reloj que solo avanza", async () => {
    h.impl.relay = () => nunca();
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // A los 10 s del voto el celular corrige su hora dos minutos hacia adelante.
    await vi.advanceTimersByTimeAsync(10_000);
    vi.setSystemTime(Date.now() + 120_000);
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    expect(votos()).toBeNull();
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 10_000 - 1);
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(candado.tomado()).toBe(false);
  });

  it("sin reloj que solo avanza vale la hora de pared, como antes: con la hora 2 minutos adelante el voto sin respuesta ya venció, y el toque siguiente lo cuenta y vota", async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, "performance");
    Object.defineProperty(globalThis, "performance", { value: undefined, configurable: true, writable: true });
    try {
      h.impl.relay = () => nunca();
      h.impl.get = async (id: string) => ({ ...pedido, id });
      h.impl.settle = async (x: Pedido) => x;
      seguir(pollarWallet.activarCuenta());
      await hastaQue(() => veces("relay") === 1, "vota");
      await vi.advanceTimersByTimeAsync(10_000);
      vi.setSystemTime(Date.now() + 120_000);
      seguir(pollarWallet.activarCuenta());
      await hastaQue(() => veces("relay") === 2, "vota otra vez");
      expect(votos()).toBe("1");
    } finally {
      if (real) Object.defineProperty(globalThis, "performance", real);
    }
  });

  it("el rechazo tardío de un voto viejo no borra el voto nuevo sobre el mismo pedido: sin Web Locks, el toque siguiente mira y no vota", async () => {
    // Sin Web Locks, lo único que frena un segundo voto en esta página es la lista de los votados.
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true, writable: true });
    let rechazarElPrimero!: (e: unknown) => void;
    let vez = 0;
    h.impl.relay = () => (++vez === 1 ? new Promise<never>((_si, no) => (rechazarElPrimero = no)) : nunca());
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    // A los 65 s el primer voto sigue sin respuesta: un toque lo suelta, lo cuenta y vota otra vez el mismo pedido.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 2, "vota otra vez");
    expect(votos()).toBe("1");
    // Pasado el tope de ese toque, llega tarde el rechazo del primer voto, con la respuesta del proveedor.
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    rechazarElPrimero(new kit.PollarApiError("SDK_COSIGN_DEVICE_NOT_ENROLLED", { code: "SDK_COSIGN_DEVICE_NOT_ENROLLED" }));
    await dejarCorrer();
    // El segundo voto puede seguir en camino: el toque siguiente mira y no vota.
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo || veces("relay") > 2, "termina el tercero");
    expect(veces("relay")).toBe(2);
    expect(r3.valor).toBe("pendiente");
    expect(votos()).toBe("1");
  });

  it("dos votos sin respuesta seguidos llegan al tope de votos fallados, y sale el aviso de siempre", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = async (x: Pedido) => x;
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(votos()).toBe("1");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("2");
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina el tercero");
    expect(errorDe(r3)).toBe("pollar-activacion-tope");
    expect(veces("relay")).toBe(2);
  });

  it.each(RECHAZOS_ANTES_DEL_VOTO)("un rechazo del proveedor antes del voto (%s) suelta el candado en el acto, y el toque siguiente vota otra vez", async (code) => {
    votoQueFallaUnaVez(delProveedor(code));
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r1.listo, "termina el primero");
    expect(errorDe(r1)).toBe("pollar-activacion-fallo");
    await dejarCorrer();
    expect(candado.tomado()).toBe(false);
    h.impl.get = async (id: string) => aprobado({ ...pedido, id });
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("activada");
    expect(veces("relay")).toBe(2);
    expect(votos()).toBe("1");
  });

  it("después de que el pedido ya no estaba pendiente, una lectura que vence: pendiente, sin contar un voto fallado", async () => {
    h.impl.relay = async () => {
      throw new kit.PollarApiError("SDK_COSIGN_REQUEST_NOT_PENDING", { code: "SDK_COSIGN_REQUEST_NOT_PENDING", status: "APPROVED" });
    };
    h.impl.get = async () => {
      throw new kit.PollarNetworkError("Request timed out after 10000ms");
    };
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("pendiente");
    expect(votos()).toBeNull();
    expect(veces("relay")).toBe(1);
    await dejarCorrer();
    expect(candado.tomado()).toBe(false);
  });
});

describe("el candado entre pestañas", () => {
  it("tomado por otra pestaña: a los 8 s, pendiente, sin ninguna llamada al kit, y no corre cuando lo sueltan", async () => {
    const soltar = candado.deOtraPestana();
    const r = seguir(pollarWallet.activarCuenta());
    await vi.advanceTimersByTimeAsync(ESPERA_DEL_CANDADO_MS - 1);
    expect(r.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.valor).toBe("pendiente");
    expect(llamadasAlKit()).toEqual([]);
    expect(h.construidos).toBe(0);
    expect(candado.enFila()).toBe(0);
    expect(consola()).toContain("[tinkazo] activación: otra pestaña tiene la activación");
    soltar();
    await dejarCorrer();
    expect(llamadasAlKit()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("un candado que llega con el intento ya vencido (la hora corrió con la pestaña congelada): no corre nada y tarda", async () => {
    const conceder = candado.concederTarde();
    const r = seguir(pollarWallet.activarCuenta());
    await dejarCorrer();
    expect(r.listo).toBe(false);
    // El celular congeló la pestaña: la hora pasó y ningún temporizador disparó. Recién ahí llega el candado.
    vi.setSystemTime(Date.now() + 30_000);
    conceder();
    await dejarCorrer();
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(llamadasAlKit()).toEqual([]);
    expect(h.construidos).toBe(0);
    expect(veces("relay")).toBe(0);
  });

  it("cerrar sesión con el voto en vuelo, entrar de nuevo y tocar: espera el candado 8 s y mira la cuenta sin llamar al kit, y el candado sigue hasta los 65 s del voto", async () => {
    h.impl.relay = () => nunca();
    seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    await pollarWallet.disconnect();
    pollarWallet.address = P;
    await dejarCorrer();
    expect(candado.tomado()).toBe(true);
    h.llamadas = [];
    const r2 = seguir(pollarWallet.activarCuenta());
    await vi.advanceTimersByTimeAsync(ESPERA_DEL_CANDADO_MS - 1);
    expect(r2.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(r2.valor).toBe("pendiente");
    expect(llamadasAlKit()).toEqual([]);
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - ESPERA_DEL_CANDADO_MS - 1);
    expect(candado.tomado()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(candado.tomado()).toBe(false);
  });

  it.each([
    ["rechaza el pedido", () => Promise.reject(new DOMException("bloqueado", "SecurityError"))],
    [
      "lanza al pedirlo",
      () => {
        throw new DOMException("bloqueado", "SecurityError");
      },
    ],
  ] as const)("un candado que el navegador tiene bloqueado (%s): corre sin candado en el acto, como sin Web Locks, sin girar hasta que tarda", async (_que, pedir) => {
    Object.defineProperty(navigator, "locks", { value: { request: pedir }, configurable: true, writable: true });
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina sin esperar");
    expect(r.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
  });

  it("si la otra pestaña lo suelta a los 5 s: sigue y vota una vez", async () => {
    const soltar = candado.deOtraPestana();
    const r = seguir(pollarWallet.activarCuenta());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(llamadasAlKit()).toEqual([]);
    soltar();
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
  });
});

describe("lo que vuelve tarde no vota", () => {
  it("la pestaña que vuelve con la hora pasada: tarda en el acto, y al destrabarse no vota", async () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", doc);
    const d = diferida<Pedido>();
    h.impl.refresh = () => d.promesa;
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refresh") === 1, "pide el pedido de nuevo");
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.setSystemTime(Date.now() + 60_000);
    await dejarCorrer();
    expect(r.listo).toBe(false);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    await dejarCorrer();
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    d.resolver({ ...structuredClone(pedido), id: "pedido-1" });
    await dejarCorrer();
    await vi.advanceTimersByTimeAsync(60_000);
    await dejarCorrer();
    expect(veces("verify")).toBe(0);
    expect(veces("relay")).toBe(0);
  });

  it("Probar de nuevo con el intento anterior vencido por la hora pero sin terminar: lo deja, y vota una sola vez", async () => {
    const d = diferida<Pedido>();
    const refrescar = h.impl.refresh as (id: string) => Promise<Pedido>;
    let primera = true;
    h.impl.refresh = (id: string) => {
      if (!primera) return refrescar(id);
      primera = false;
      return d.promesa;
    };
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refresh") === 1, "pide el pedido de nuevo");
    // El celular congeló la pestaña: la hora siguió y el temporizador no disparó.
    vi.setSystemTime(Date.now() + 25_000);
    const r2 = seguir(pollarWallet.activarCuenta());
    await dejarCorrer();
    expect(errorDe(r1)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: un intento nuevo deja el anterior");
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(r2.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
    // La espera del primero vuelve: no vota.
    d.resolver({ ...structuredClone(pedido), id: "pedido-1" });
    await dejarCorrer();
    expect(veces("relay")).toBe(1);
  });

  it("una cadena vieja destrabada no vota, y el intento vencido ya soltó el candado: el toque siguiente no espera", async () => {
    const d = diferida<unknown>();
    let primera = true;
    h.impl.verify = (r: CosignRequest) => {
      if (!primera) return kitReal.verify(r);
      primera = false;
      return d.promesa;
    };
    const r1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("verify") === 1, "verifica");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(errorDe(r1)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: tardó en verificacion, sin votar");
    // El verify del primero vuelve bien, con la propuesta de verdad: no vota.
    d.resolver(await kitReal.verify(refrescado as unknown as CosignRequest));
    await dejarCorrer();
    expect(veces("relay")).toBe(0);
    expect(candado.tomado()).toBe(false);
    const antes = Date.now();
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r2.listo, "termina el segundo");
    expect(Date.now()).toBe(antes);
    expect(r2.valor).toBe("activada");
    expect(veces("relay")).toBe(1);
  });

  it("dos toques dentro de la vigencia comparten un intento y votan una sola vez", async () => {
    h.impl.relay = async () => {
      await espera(3_000);
      return { status: 200, body: {}, request: aprobado(refrescado ?? pedido) };
    };
    const p1 = pollarWallet.activarCuenta();
    const ambos = seguir(Promise.all([p1]));
    await hastaQue(() => veces("relay") === 1, "vota");
    await vi.advanceTimersByTimeAsync(1_000);
    const p2 = pollarWallet.activarCuenta();
    expect(p2).toBe(p1);
    await vi.advanceTimersByTimeAsync(2_000);
    await hastaQue(() => ambos.listo, "termina");
    await expect(p2).resolves.toBe("activada");
    expect(veces("relay")).toBe(1);
  });
});

describe("cerrar sesión", () => {
  it("deja el intento y suelta el candado", async () => {
    h.impl.pending = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("pending") === 1, "lee los pendientes");
    expect(candado.tomado()).toBe(true);
    await pollarWallet.disconnect();
    await dejarCorrer();
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(candado.tomado()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("olvida los pedidos votados en la página, como la marca de los votos fallados", async () => {
    // El voto sale y el pedido sigue pendiente: queda anotado en la página.
    h.impl.relay = async () => ({ status: 200, body: {}, request: { ...refrescado, activityId: "actividad-1" } });
    h.impl.settle = async (x: Pedido) => x;
    h.impl.get = async (id: string) => ({ ...pedido, id, activityId: "actividad-1" });
    const v1 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => v1.listo, "termina");
    expect(v1.valor).toBe("pendiente");
    // En la misma sesión, el mismo pedido se mira sin votar.
    const v2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => v2.listo, "termina otra vez");
    expect(v2.valor).toBe("pendiente");
    expect(veces("relay")).toBe(1);
    // Cerrar sesión lo olvida (lo que queda del lado del kit es la actividad del pedido).
    await pollarWallet.disconnect();
    pollarWallet.address = P;
    const v3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => v3.listo, "termina después de entrar");
    expect(veces("relay")).toBe(2);
  });
});

describe("la consola", () => {
  it("cada línea de la activación es una de las fijas, sin datos de nadie", async () => {
    // Uno que tarda, uno con otra pestaña, uno con el voto cortado y uno que no se cierra a tiempo.
    h.impl.refreshWalletState = () => nunca();
    const a = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("refreshWalletState") === 1, "lee la billetera");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(a.listo).toBe(true);
    delete h.impl.refreshWalletState;
    const soltar = candado.deOtraPestana();
    const b = seguir(pollarWallet.activarCuenta());
    await vi.advanceTimersByTimeAsync(ESPERA_DEL_CANDADO_MS);
    expect(b.listo).toBe(true);
    soltar();
    h.impl.relay = async () => {
      throw new kit.PollarNetworkError("Request timed out after 60000ms");
    };
    h.impl.get = async (id: string) => ({ ...pedido, id });
    h.impl.settle = () => nunca();
    const c = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("settle") === 1, "mira el pedido");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(c.listo).toBe(true);
    const fijas = [
      /^\[tinkazo\] activación: tardó en (?:cliente|billetera|pendientes|pedido|transaccion|kit|verificacion|firma|empezar), sin votar$/,
      /^\[tinkazo\] activación: el voto salió y no se cerró a tiempo$/,
      /^\[tinkazo\] activación: otra pestaña tiene la activación$/,
      /^\[tinkazo\] activación: el voto no contestó, se mira el pedido$/,
      /^\[tinkazo\] activación: un intento nuevo deja el anterior$/,
    ];
    const lineas = consola().filter((l) => l.startsWith("[tinkazo] activación:"));
    expect(lineas.length).toBeGreaterThanOrEqual(4);
    for (const l of lineas) expect(fijas.some((f) => f.test(l)), l).toBe(true);
  });
});
