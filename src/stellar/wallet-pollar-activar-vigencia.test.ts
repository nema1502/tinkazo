import { Account, Keypair, Networks, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { CosignRequest } from "@pollar/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { almacenEnMemoria, reiniciar } from "./pollar-falso";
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
const T0 = Date.parse("2026-12-08T12:00:00.000Z");
const CANDADO = "tinkazo-activar";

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

/**
 * Un candado de prueba fiel al del navegador en lo que usa la activación: exclusivo, una fila por nombre, `request(nombre,
 * f)` o `request(nombre, { signal }, f)`. Un pedido que espera se saca de la fila si su señal se corta, y rechaza con un
 * `AbortError`. Con otra opción (modo compartido, `ifAvailable` o `steal`) falla a la vista. `deOtraPestana` lo toma
 * hasta que la prueba lo suelte.
 */
function candadoDePrueba() {
  const filas = new Map<string, Array<() => void>>();
  const tomados = new Set<string>();
  const soltar = (nombre: string): void => {
    tomados.delete(nombre);
    filas.get(nombre)?.shift()?.();
  };
  const request = (nombre: string, ...resto: unknown[]): Promise<unknown> => {
    const f = resto.length === 1 ? resto[0] : resto[1];
    const o = (resto.length === 1 ? {} : resto[0]) as { signal?: AbortSignal; mode?: string; ifAvailable?: boolean; steal?: boolean };
    if (typeof f !== "function" || (o.mode !== undefined && o.mode !== "exclusive") || o.ifAvailable || o.steal) {
      return Promise.reject(new TypeError("el candado de prueba solo conoce request(nombre, f) y request(nombre, { signal }, f)"));
    }
    return new Promise((resolver, rechazar) => {
      const correr = (): void => {
        o.signal?.removeEventListener("abort", alCortar);
        tomados.add(nombre);
        Promise.resolve()
          .then(() => (f as (c: { name: string; mode: string }) => unknown)({ name: nombre, mode: "exclusive" }))
          .then(
            (v) => {
              soltar(nombre);
              resolver(v);
            },
            (e: unknown) => {
              soltar(nombre);
              rechazar(e);
            },
          );
      };
      const alCortar = (): void => {
        const fila = filas.get(nombre) ?? [];
        const i = fila.indexOf(correr);
        if (i < 0) return;
        fila.splice(i, 1);
        rechazar(new DOMException("The request was aborted.", "AbortError"));
      };
      if (o.signal?.aborted) {
        rechazar(new DOMException("The request was aborted.", "AbortError"));
        return;
      }
      if (!tomados.has(nombre)) {
        correr();
        return;
      }
      filas.set(nombre, [...(filas.get(nombre) ?? []), correr]);
      o.signal?.addEventListener("abort", alCortar, { once: true });
    });
  };
  return {
    locks: { request } as unknown as LockManager,
    deOtraPestana(): () => void {
      let suelta!: () => void;
      const hastaSoltar = new Promise<void>((r) => (suelta = r));
      void request(CANDADO, () => hastaSoltar);
      return suelta;
    },
    tomado: (): boolean => tomados.has(CANDADO),
    enFila: (): number => filas.get(CANDADO)?.length ?? 0,
  };
}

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
  for (let i = 0; i < 3_000 && !cond(); i++) await new Promise<void>((r) => inmediato(() => r()));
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

  it("el cuerpo trabado al leer los pendientes (medio JSON que no cierra): tarda a los 20 s, también el toque siguiente", async () => {
    const trabado = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode('{"content":{"requests":[{"id":"pedido-1",'));
          },
        }),
      );
    h.impl.pending = async () => JSON.parse(await trabado().text()) as unknown;
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("pending") === 1, "lee los pendientes");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(errorDe(r)).toBe(ACTIVACION_TARDA);
    expect(consola()).toContain("[tinkazo] activación: tardó en pendientes, sin votar");
    const r2 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("pending") === 2, "lee los pendientes otra vez");
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
    expect(errorDe(r2)).toBe(ACTIVACION_TARDA);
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

  it("un voto que no contesta nunca: pendiente a los 20 s, y ni el toque siguiente ni uno después lo vuelven a votar", async () => {
    h.impl.relay = () => nunca();
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => veces("relay") === 1, "vota");
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS);
    expect(r.valor).toBe("pendiente");
    // Con el voto en vuelo el candado sigue tomado: el toque siguiente espera 8 s y mira la cuenta, sin llamar al kit.
    expect(candado.tomado()).toBe(true);
    h.llamadas = [];
    const r2 = seguir(pollarWallet.activarCuenta());
    await vi.advanceTimersByTimeAsync(ESPERA_DEL_CANDADO_MS);
    expect(r2.valor).toBe("pendiente");
    expect(llamadasAlKit()).toEqual([]);
    // A los 65 s del voto se suelta, y el pedido que esta página ya votó se mira: no se pide de nuevo ni se vota.
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS);
    expect(candado.tomado()).toBe(false);
    const r3 = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r3.listo, "termina");
    expect(r3.valor).toBe("activada");
    expect(veces("refresh")).toBe(0);
    expect(veces("relay")).toBe(0);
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

  it("el pedido con un voto viejo cuya lectura falla: pendiente, nunca activada, y sin votar", async () => {
    pedido = { ...pedido, activityId: "actividad-0" };
    h.impl.get = async () => {
      throw new kit.PollarApiError("SDK_COSIGN_UPSTREAM_ERROR", {});
    };
    const r = seguir(pollarWallet.activarCuenta());
    await hastaQue(() => r.listo, "termina");
    expect(r.valor).toBe("pendiente");
    expect(veces("relay")).toBe(0);
    expect(votos()).toBeNull();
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
      /^\[tinkazo\] activación: tardó en (?:cliente|billetera|pendientes|pedido|transaccion|kit|verificacion|empezar), sin votar$/,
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
