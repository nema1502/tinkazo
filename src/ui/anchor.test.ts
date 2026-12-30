import { nativeToScVal } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime, targetRound } from "../protocol/quicknet";
import { type SelloIncierto, esSelloIncierto } from "../stellar/envio";
import { selloSinGrabar, type AnchorStep, type DrawResult, type SealResult } from "./anchor";
import { MARGEN_CON_PORTERO_S, MAS_LEJOS_POR_INTENTO_S } from "./sello-seguro";

// La primera prueba paga la carga en frío del SDK de Stellar (cada una vuelve a cargar
// `anchor` con `vi.resetModules()`). Con la máquina ocupada, 5 s no alcanzaban (20 de
// octubre de 2026: 60 s de transformación entre todos los archivos, y esa prueba se cayó).
vi.setConfig({ testTimeout: 30_000 });

/**
 * `sealOnChain` con las piezas de afuera reemplazadas: el cliente del contrato, la
 * wallet activa, el grifo y el saldo. Lo que se mira es la conexión de la ayuda de
 * fondos: qué ve la pantalla (los pasos), qué se le pide al grifo y cuándo, y que
 * una wallet que no es de Pollar siga como estaba.
 */
const h = vi.hoisted(() => ({
  red: { name: "testnet" as "testnet" | "mainnet", friendbotUrl: "https://friendbot.stellar.org" as string | null },
  wallet: null as null | Record<string, unknown>,
  seal: vi.fn(),
  draw: vi.fn(),
  /** `server.sendTransaction`: lo que contesta la red al mandar. */
  send: vi.fn(),
  /** `server.getTransaction`: lo que contesta la red al preguntar por el hash. */
  getTx: vi.fn(),
  accountOnRpc: vi.fn(),
  fundWithFriendbot: vi.fn(),
  xlmBalance: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get network() {
      return { ...real.network, name: h.red.name, friendbotUrl: h.red.friendbotUrl };
    },
  };
});
vi.mock("../stellar/contract", async (orig) => {
  const real = await orig<typeof import("../stellar/contract")>();
  return {
    ...real,
    getClient: async () => ({ seal: h.seal, draw: h.draw }),
    server: { sendTransaction: (...a: unknown[]) => h.send(...a), getTransaction: (...a: unknown[]) => h.getTx(...a) },
    accountOnRpc: h.accountOnRpc,
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => {
  const real = await orig<typeof import("../stellar/wallet-lite")>();
  return {
    ...real,
    activeWallet: () => h.wallet,
    fundWithFriendbot: h.fundWithFriendbot,
    xlmBalance: h.xlmBalance,
  };
});

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
/** Los argumentos del sello, con la ronda que elegiría `freeze.ts` ahora mismo: 45 s de margen. */
const argsDeAhora = () => ({ organizer: DIR, listHash: new Uint8Array(32), count: 5, numWinners: 1, round: targetRound(Date.now() / 1000, 45), meta: "premio" });
/** Los mismos cuando paga el portero: `freeze.ts` le da a la ronda `MARGEN_CON_PORTERO_S` (65 s) y no 45. */
const argsConPortero = () => ({ ...argsDeAhora(), round: targetRound(Date.now() / 1000, MARGEN_CON_PORTERO_S) });

/** El hash (en hex) de la transacción que se arma (`built`) y de la que se firma acá (`signed`), en las de mentira. */
const HASH_ARMADA = "01".repeat(32);
const HASH_FIRMADA = "02".repeat(32);
/** La hora de la red de mentira: la del reloj, en segundos. */
const cierre = () => Math.floor(Date.now() / 1000);

/**
 * La transacción ya simulada: con su tope de comisión (0,75 XLM en testnet, 0,082 en mainnet: lo que
 * cuesta un sello en cada red cuando el estado está en el piso), su hash y su vencimiento, lista para
 * entregar (Pollar) o para firmar acá (`sign` deja la firmada en `signed`, como el SDK). `fee` en
 * stroops pisa el costo: así se prueba el sello caro (ver "el costo del sello de verdad").
 */
const txSimulada = (fee?: string) => {
  const tx = {
    built: { fee: fee ?? (h.red.name === "mainnet" ? "820000" : "7500000"), hash: () => new Uint8Array(32).fill(1), timeBounds: { maxTime: String(cierre() + 60) } },
    simulationData: {},
    toXDR: () => "AAAA",
    signed: undefined as undefined | { hash: () => Uint8Array; timeBounds: { maxTime: string } },
    sign: vi.fn(async () => {
      tx.signed = { hash: () => new Uint8Array(32).fill(2), timeBounds: { maxTime: String(cierre() + 60) } };
    }),
  };
  return tx;
};
/** Lo que contesta `getTransaction` cuando entró: con el valor que devolvió el contrato. */
const entro = (valor: unknown) => ({ status: "SUCCESS", latestLedgerCloseTime: cierre(), returnValue: valor });
/**
 * La de una simulación que falló: `client.seal()` no lanza, devuelve la transacción sin armar, y el SDK
 * recién se queja al leer `simulationData` (que es lo que hace su `signAndSend`).
 */
const txConSimulacionFallida = (error: string, lecturas = { n: 0 }) => ({
  built: { fee: "100" },
  get simulationData(): never {
    lecturas.n++;
    throw new Error(`Transaction simulation failed: "${error}"`);
  },
  toXDR: () => "SIN-ARMAR",
  signed: undefined,
  // Como el SDK: firmar lee la simulación, y si falló, lanza.
  sign: vi.fn(async function (this: { simulationData: unknown }) {
    void this.simulationData;
  }),
});
const sinSaldo = () => new Error("txInsufficientBalance");

const pollar = (signAndSubmit = vi.fn(async () => "deadbeef")) => ({ kind: "external", address: DIR, submitsItself: true, signAndSubmit });

/** El portero de la red principal de mentira, en su dirección de prueba. */
const PORTERO = "https://portero.prueba";
/**
 * Una respuesta del portero hecha a mano, con lo único que lee el sitio (`status` y `json`): sin la de verdad, que lee el
 * cuerpo con vueltas del reloj real y, con el reloj de mentira avanzando, se comería el margen de la ronda.
 */
const responder = (estado: number, cuerpo: unknown): Response => ({ status: estado, ok: estado >= 200 && estado < 300, json: async () => cuerpo }) as unknown as Response;

/**
 * En la red principal, una cuenta de Pollar sin portero no firma nada (`elegirPatrocinador` lanza «cerrado»), así que
 * las pruebas de esa red ponen un portero de mentira, como `envio-portero.test.ts`: `/cupo` dice quién rige y el pago
 * contesta lo que se le pide.
 *
 * - `"pollar"`: el portero está y le devolvió el pago a Pollar (el modo `pollar` del servidor). Pollar firma y manda, y
 *   lo que contesta llega como siempre: es la forma de probar en la red principal lo que hace el sitio con las
 *   respuestas de Pollar.
 * - `"portero"`: paga el portero. Pollar solo firma (`signUnsponsored`) y la transacción firmada va al portero.
 *
 * Como el de verdad (con las altas), `/cupo` trae lo oficial de la cuenta: tiene acceso y le quedan sorteos. Sin eso, el
 * candado de `submitElsewhere` no deja firmar nada en la red principal.
 */
function porteroDeMentira(rige: "pollar" | "portero", pago: () => Response = () => responder(200, { hash: HASH_FIRMADA, status: "PENDING", quedan: 19, quedanSorteos: 39 })) {
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  const oficial = { acceso: true, sorteos: { quedan: 19, proximoVence: null } };
  const cupo =
    rige === "pollar"
      ? { red: "mainnet", rige: "pollar", prendido: false, motivo: "pollar", oficial }
      : { red: "mainnet", rige: "portero", prendido: true, sellos: { usados: 1, max: 20, quedan: 19 }, sorteos: { usados: 1, max: 40, quedan: 39 }, liberaEn: Date.UTC(2026, 11, 1), oficial };
  const f = vi.fn(async (u: string) => (String(u).includes("/cupo") ? responder(200, cupo) : pago()));
  vi.stubGlobal("fetch", f);
  return f;
}

/** Los pagos que se le pidieron al portero (todo lo que no es `/cupo`). */
const pagosAlPortero = (f: { mock: { calls: unknown[][] } }): unknown[][] => f.mock.calls.filter((c) => !String(c[0]).includes("/cupo"));

/**
 * Una cuenta de Pollar que sabe firmar sin patrocinio, y `TransactionBuilder.fromXDR` de mentira para leer lo que firmó:
 * lo que hace falta para que pague el portero. Devuelve cómo deshacerlo.
 */
function pollarParaElPortero(firmar = vi.fn(async (_xdr: string) => "FIRMADA")) {
  vi.doMock("@stellar/stellar-sdk", async (orig) => {
    const real = await orig<typeof import("@stellar/stellar-sdk")>();
    const firmada = { hash: () => new Uint8Array(32).fill(2), toXDR: () => "FIRMADA", timeBounds: { maxTime: String(cierre() + 60) } };
    return { ...real, TransactionBuilder: { ...real.TransactionBuilder, fromXDR: () => firmada } };
  });
  return { wallet: { ...pollar(vi.fn(async () => "no-se-usa")), signUnsponsored: firmar }, firmar, deshacer: () => vi.doUnmock("@stellar/stellar-sdk") };
}

/** Corre el sellado y devuelve lo que vio la pantalla, en orden, y cómo terminó. */
async function sellar(args = argsDeAhora()): Promise<{ pasos: [AnchorStep, string | undefined][]; r?: SealResult; error?: unknown }> {
  const { sealOnChain } = await import("./anchor");
  const pasos: [AnchorStep, string | undefined][] = [];
  try {
    const r = await sealOnChain(args, (paso, detalle) => void pasos.push([paso, detalle]));
    return { pasos, r };
  } catch (error) {
    return { pasos, error };
  }
}

/** Lo que devuelve el contrato al sortear: los números que ganaron y la semilla. */
const resultadoDelSorteo = () => entro(nativeToScVal({ winners: [1, 2], randomness: new Uint8Array(32) }));

/** Corre el sorteo en la cadena y devuelve lo que vio la pantalla, en orden, y cómo terminó. */
async function sortear(): Promise<{ pasos: [AnchorStep, string | undefined][]; r?: DrawResult; error?: unknown }> {
  const { drawOnChain } = await import("./anchor");
  const pasos: [AnchorStep, string | undefined][] = [];
  try {
    const r = await drawOnChain(5n, new Uint8Array(96), (paso, detalle) => void pasos.push([paso, detalle]));
    return { pasos, r };
  } catch (error) {
    return { pasos, error };
  }
}

let eventos: string[];
/**
 * Los avisos de la página, sin el de lo que queda del portero (`tinkazo:patrocinio`, que sale cada vez que se le
 * pregunta): lo que se mira es que no salga la caja de fondos ni ningún otro.
 */
const avisos = (): string[] => eventos.filter((e) => e !== "tinkazo:patrocinio");
beforeEach(() => {
  vi.resetModules();
  h.red.name = "testnet";
  h.red.friendbotUrl = "https://friendbot.stellar.org";
  h.wallet = null;
  h.seal.mockReset().mockImplementation(async () => txSimulada());
  h.draw.mockReset().mockImplementation(async () => txSimulada());
  // Lo que la red devuelve al confirmar: el número del sorteo, que es lo que lee `seal`.
  h.getTx.mockReset().mockImplementation(async () => entro(nativeToScVal(7n, { type: "u64" })));
  h.send.mockReset().mockImplementation(async () => ({ status: "PENDING", hash: HASH_FIRMADA, latestLedgerCloseTime: cierre() }));
  h.accountOnRpc.mockReset().mockResolvedValue(true);
  // Una cuenta de Pollar nace en cero, y al cargarla el saldo aparece.
  h.xlmBalance.mockReset().mockResolvedValue(0);
  h.fundWithFriendbot.mockReset().mockImplementation(async () => void h.xlmBalance.mockResolvedValue(10_000));
  eventos = [];
  vi.stubGlobal("document", { dispatchEvent: (e: Event) => void eventos.push(e.type) });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Mueve el reloj de mentira, pero solo cuando las cargas pendientes ya terminaron.
 *
 * `anchor` carga sus piezas con `import()` y cada prueba las vuelve a cargar en frío (`vi.resetModules()`): tarda tiempo de
 * verdad, y mucho más en una máquina lenta o recién encendida. Si el reloj de mentira corre mientras tanto, se come el margen
 * de la ronda (`MARGEN_DE_RONDA_S`) o los 20 s del grifo antes de que el código llegue a mirarlos, y la prueba pasa o no según
 * la velocidad de la máquina. `vi.dynamicImportSettled()` espera a que no quede ninguna carga pendiente, también las que se
 * encadenan; recién ahí se mueve el reloj.
 */
async function avanzar(ms: number): Promise<void> {
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(ms);
}

/** Mueve el reloj de mentira, de a `pasoMs`, hasta que `listo()` o hasta que pasaron `hastaMs` de reloj de mentira: no cuenta vueltas. */
async function correrElReloj(listo: () => boolean, hastaMs: number, pasoMs = 250): Promise<void> {
  for (let t = 0; t < hastaMs && !listo(); t += pasoMs) await avanzar(pasoMs);
}

describe("con una cuenta de Pollar", () => {
  it("no muestra la comisión al firmar: quizá la paga la app", async () => {
    h.wallet = pollar();
    const { pasos, r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(pasos).toContainEqual(["signing", undefined]);
    expect(pasos.some(([, detalle]) => detalle?.includes("XLM"))).toBe(false);
  });

  it("si Pollar paga la comisión, el sellado entra a la primera: ni grifo, ni 'preparando', ni caja de fondos", async () => {
    h.wallet = pollar();
    const { pasos } = await sellar();
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  it("sin saldo en testnet: lo cuenta, carga la cuenta con el grifo una vez y reintenta una vez", async () => {
    const enviar = vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("deadbeef");
    h.wallet = pollar(enviar);
    const { pasos, r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).toHaveBeenCalledWith(DIR);
    expect(h.seal).toHaveBeenCalledTimes(2);
    expect(enviar).toHaveBeenCalledTimes(2);
    // Lo que ve la pantalla: arma, firma (sin costo), prepara la cuenta, y vuelve a armar y firmar.
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "funding", "simulating", "signing", "sending", "confirmed"]);
    expect(eventos).toEqual([]);
  });

  it("antes de simular mira una sola vez si la cuenta existe, y si existe no dice nada ni espera", async () => {
    h.wallet = pollar();
    const { pasos } = await sellar();
    expect(h.accountOnRpc).toHaveBeenCalledTimes(1);
    expect(h.accountOnRpc).toHaveBeenCalledWith(DIR);
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
  });

  it("si el grifo no contesta: el error de verdad y la caja de fondos, sin reintentar", async () => {
    h.fundWithFriendbot.mockRejectedValue(new Error("friendbot-failed"));
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { error } = await sellar();
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(["tinkazo:sin-fondos"]);
  });

  it("si después del grifo sigue sin saldo: lo intenta dos veces en total y pide la caja de fondos", async () => {
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { error } = await sellar();
    expect(error).toBeInstanceOf(Error);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(["tinkazo:sin-fondos"]);
  });

  it("no insiste con el grifo: si ya se le pidió a esta cuenta hace poco, va directo a la caja de fondos", async () => {
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    await sellar();
    await sellar();
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(["tinkazo:sin-fondos", "tinkazo:sin-fondos"]);
  });

  it("en mainnet nunca hay grifo: no se pide nada, no se reintenta y no sale la caja de fondos", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // Con el portero, que le devolvió el pago a Pollar: sin portero, en mainnet no se firma nada (ver más abajo).
    porteroDeMentira("pollar");
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { pasos, error } = await sellar();
    // Quien entra con Google o con un correo ve el mensaje de falta de saldo y nada más:
    // la caja que pide copiar una dirección y mandarle XLM no es para ella.
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(avisos()).toEqual([]);
  });

  it("si la simulación falló (la ronda quedó cerca) no manda una transacción sin armar: lanza el error del contrato", async () => {
    const enviar = vi.fn(async () => "deadbeef");
    h.wallet = pollar(enviar);
    h.seal.mockImplementation(async () => txConSimulacionFallida("HostError: Error(Contract, #5)"));
    const { error } = await sellar();
    expect(enviar).not.toHaveBeenCalled();
    expect((error as Error).message).toContain("Error(Contract, #5)");
    // Con ese mensaje freeze.ts reintenta con otra ronda, igual que con las otras wallets.
    expect(selloSinGrabar(error)).toBe(true);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
  });

  it("si tras cargar la cuenta la ronda quedó cerca, sale ese error y no la caja de fondos: ya hay saldo", async () => {
    const enviar = vi.fn().mockRejectedValueOnce(sinSaldo());
    h.wallet = pollar(enviar);
    h.seal.mockImplementationOnce(async () => txSimulada()).mockImplementationOnce(async () => txConSimulacionFallida("HostError: Error(Contract, #5)"));
    const { error } = await sellar();
    expect((error as Error).message).toContain("Error(Contract, #5)");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual([]);
    expect(selloSinGrabar(error)).toBe(true);
  });

  it("un corte al mandar no se reintenta ni toca el grifo: sale como sello incierto, con el hash de lo que se entregó", async () => {
    const enviar = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
    h.wallet = pollar(enviar);
    const { error } = await sellar();
    // No se sabe si Pollar llegó a mandarlo: freeze.ts lo averigua antes de mandar otro.
    expect(esSelloIncierto(error)).toBe(true);
    const incierto = error as SelloIncierto;
    expect(incierto.intento.hash).toBe(HASH_ARMADA);
    expect(incierto.intento.organizer).toBe(DIR);
    expect((incierto.cause as Error).message).toBe("Failed to fetch");
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
  });

  it.each([
    ["el corte de Safari", "Load failed"],
    ["el tope de 30 s de Pollar", "Request timed out after 30000ms"],
    ["un rechazo sin motivo", "pollar-submit-failed"],
    ["la red ocupada, que también contesta así cuando ya entró", "TRY_AGAIN_LATER"],
    // `RATE_LIMITED` se cuenta como red ocupada, pero puede llegar al preguntar por una transacción que ya se mandó.
    ["demasiados pedidos a Pollar, que pudo contestarlo ya con la transacción mandada", "RATE_LIMITED"],
    ["se mandó y todavía no se confirmó", "TX_SUBMIT_UNCONFIRMED"],
  ])("Pollar no pudo y no se sabe si mandó (%s): sello incierto", async (_nombre, mensaje) => {
    h.wallet = pollar(vi.fn().mockRejectedValue(new Error(mensaje)));
    const { error } = await sellar();
    expect(esSelloIncierto(error)).toBe(true);
  });

  it.each([
    ["sin saldo", "txInsufficientBalance"],
    ["entró y falló", "txFailed"],
    ["la secuencia", "txBadSeq"],
    // Sin aprobación no hay firma ni envío: no hay nada en el aire que averiguar.
    ["la co-firma se rechazó", "SDK_COSIGN_REJECTED"],
  ])("Pollar contestó con el resultado de la red (%s): eso no es incierto, es la red diciendo que no", async (_nombre, mensaje) => {
    h.wallet = pollar(vi.fn().mockRejectedValue(new Error(mensaje)));
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // En mainnet Pollar manda solo con el portero puesto, que le devolvió el pago.
    porteroDeMentira("pollar");
    const { error } = await sellar();
    expect(esSelloIncierto(error)).toBe(false);
    expect((error as Error).message).toBe(mensaje);
  });

  it("Pollar la mandó y la red tarda en mostrarla: NOT_FOUND mientras sigue viva no es una falla", async () => {
    h.wallet = pollar();
    h.getTx
      .mockResolvedValueOnce({ status: "NOT_FOUND", latestLedgerCloseTime: cierre() })
      .mockResolvedValueOnce({ status: "NOT_FOUND", latestLedgerCloseTime: cierre() })
      .mockImplementation(async () => entro(nativeToScVal(7n, { type: "u64" })));
    const { r } = await sellar();
    expect(r?.raffleId).toBe(7n);
    expect(h.getTx).toHaveBeenCalledTimes(3);
  });
});

/**
 * En la red principal con una cuenta de Google o de correo, sin portero configurado: cada firma de esa cuenta le cuesta
 * a Tinkazo y nadie la contaría, así que no se pide ninguna (`elegirPatrocinador` y el candado de `submitElsewhere`).
 */
describe("en mainnet, una cuenta de Pollar sin portero", () => {
  beforeEach(() => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "");
  });

  const billetera = () => {
    const signAndSubmit = vi.fn(async () => "deadbeef");
    const signUnsponsored = vi.fn(async (_xdr: string) => "FIRMADA");
    return { w: { ...pollar(signAndSubmit), signUnsponsored }, signAndSubmit, signUnsponsored };
  };

  it("el sello da «cerrado» y no se pide ninguna firma ni se manda nada", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { w, signAndSubmit, signUnsponsored } = billetera();
    h.wallet = w;
    const { error, pasos } = await sellar();
    expect(error).toMatchObject({ name: "ErrorPortero", motivo: "cerrado" });
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(signUnsponsored).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("sending");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
    // Lo que lee la persona: que ahora no se pudo cubrir, lo mismo que cualquier cierre del portero.
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe(await anchorErrorText({ name: "ErrorPortero", motivo: "cerrado", estado: 0 }));
  });

  it("el sorteo, igual: «cerrado» sin firma", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { w, signAndSubmit, signUnsponsored } = billetera();
    h.wallet = w;
    h.getTx.mockImplementation(async () => resultadoDelSorteo());
    const { error } = await sortear();
    expect(error).toMatchObject({ name: "ErrorPortero", motivo: "cerrado" });
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(signUnsponsored).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });

  it("y pagar con mi cuenta tampoco existe: «cerrado» antes de firmar", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { w, signAndSubmit, signUnsponsored } = billetera();
    h.wallet = w;
    const { sealOnChain } = await import("./anchor");
    const error = await sealOnChain(argsDeAhora(), () => undefined, { pagarConMiCuenta: true }).catch((x: unknown) => x);
    expect(error).toMatchObject({ name: "ErrorPortero", motivo: "cerrado" });
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(signUnsponsored).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });

  it("con Freighter no cambia nada: firma y sella como siempre, sin portero", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const { r, error } = await sellar();
    expect(error).toBeUndefined();
    expect(r?.raffleId).toBe(7n);
  });
});

/**
 * Una cuenta de Pollar la abre Pollar de fondo después de entrar y tarda de 5 a 62 segundos.
 * Con el reloj de mentira: la espera de 90 segundos no se espera de verdad.
 */
describe("una cuenta de Pollar que todavía no existe en la red", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
  afterEach(() => vi.useRealTimers());

  /** Deja correr el reloj de mentira hasta que la corrida termina, y dice cuánto pasó. */
  async function correr<T>(corrida: Promise<T>, hastaMs = 150_000): Promise<T & { transcurrido: number }> {
    const t0 = Date.now();
    let listo = false;
    void corrida.then(
      () => (listo = true),
      () => (listo = true),
    );
    await correrElReloj(() => listo, hastaMs);
    expect(listo).toBe(true);
    return { ...(await corrida), transcurrido: Date.now() - t0 };
  }

  /** Un `document` que además guarda los oyentes, para poder avisar que la sesión cambió. */
  function documentoConOyentes() {
    const oyentes = new Map<string, Set<(e: Event) => void>>();
    vi.stubGlobal("document", {
      dispatchEvent: (e: Event) => {
        if (e.type === "tinkazo:sin-fondos") eventos.push(e.type);
        for (const f of oyentes.get(e.type) ?? []) f(e);
      },
      addEventListener: (tipo: string, f: (e: Event) => void) => {
        if (!oyentes.has(tipo)) oyentes.set(tipo, new Set());
        oyentes.get(tipo)?.add(f);
      },
      removeEventListener: (tipo: string, f: (e: Event) => void) => void oyentes.get(tipo)?.delete(f),
    });
    return {
      oyentes: (tipo: string) => oyentes.get(tipo)?.size ?? 0,
      avisarSesion: (detail: string | null) => document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail })),
    };
  }

  const noExiste = () => new Error("Account not found: " + DIR);

  it("espera a que exista ANTES de simular: lo cuenta con 'Preparando tu cuenta…' y sella cuando aparece", async () => {
    h.accountOnRpc.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    h.wallet = pollar();
    const { pasos, r } = await correr(sellar());
    expect(r?.txHash).toBe("deadbeef");
    expect(h.accountOnRpc).toHaveBeenCalledTimes(3);
    // "Preparando" va primero, antes de la primera simulación, y una sola vez.
    expect(pasos.map(([p]) => p)).toEqual(["preparing", "simulating", "signing", "sending", "confirmed"]);
    expect(h.seal).toHaveBeenCalledTimes(1);
    const { stepLabel } = await import("./anchor");
    expect(stepLabel("preparing")).toBe("Preparando tu cuenta…");
    // No era falta de saldo: nada de grifo ni de caja de fondos.
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
  });

  it("espera también antes de sortear, no solo antes de sellar", async () => {
    h.accountOnRpc.mockResolvedValueOnce(false).mockResolvedValue(true);
    h.wallet = pollar();
    h.draw.mockRejectedValue(new Error("se corta acá: lo que se mira es el orden"));
    const { drawOnChain } = await import("./anchor");
    const pasos: AnchorStep[] = [];
    await correr(drawOnChain(1n, new Uint8Array(96), (p) => void pasos.push(p)).catch(() => undefined));
    expect(pasos).toEqual(["preparing", "simulating"]);
    expect(h.accountOnRpc.mock.invocationCallOrder[0]).toBeLessThan(h.draw.mock.invocationCallOrder[0] as number);
  });

  it.each(["testnet", "mainnet"] as const)(
    "si a los 90 segundos no existe (%s): 'todavía no está lista', sin simular, sin grifo y sin caja de fondos",
    async (red) => {
      h.red.name = red;
      h.red.friendbotUrl = red === "testnet" ? "https://friendbot.stellar.org" : null;
      h.accountOnRpc.mockResolvedValue(false);
      h.wallet = pollar();
      const { pasos, error, transcurrido } = await correr(sellar());
      expect((error as Error).message).toBe("account-not-ready");
      const { anchorErrorText } = await import("./anchor");
      // No es "sin saldo" ni "la red rechazó la transacción".
      expect(await anchorErrorText(error)).toBe("Tu cuenta todavía no está lista. Probá de nuevo en un minuto.");
      expect(transcurrido).toBeGreaterThanOrEqual(90_000);
      expect(transcurrido).toBeLessThan(92_000);
      expect(pasos.map(([p]) => p)).toEqual(["preparing"]);
      expect(h.seal).not.toHaveBeenCalled();
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
      expect(eventos).toEqual([]);
    },
  );

  it("la línea de estado y el mensaje están en los dos idiomas", async () => {
    const { T } = await import("../i18n");
    expect(T.es["errAnchor.accountNotReady"]).toBe("Tu cuenta todavía no está lista. Probá de nuevo en un minuto.");
    expect(T.en["errAnchor.accountNotReady"]).toBe("Your account isn't ready yet. Try again in a minute.");
    expect(T.es.txPreparing).toBe("Preparando tu cuenta…");
    expect(T.en.txPreparing).toBe("Setting up your account…");
  });

  it("mira a lo sumo una vez por segundo", async () => {
    const cuando: number[] = [];
    h.accountOnRpc.mockImplementation(async () => {
      cuando.push(Date.now());
      return false;
    });
    h.wallet = pollar();
    await correr(sellar());
    expect(cuando.length).toBeGreaterThan(80);
    const entre = cuando.slice(1).map((t, i) => t - (cuando[i] as number));
    expect(Math.min(...entre)).toBeGreaterThanOrEqual(1000);
  });

  it("un corte de red a ratos no corta la espera", async () => {
    h.accountOnRpc.mockRejectedValueOnce(new Error("Failed to fetch")).mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValueOnce(false).mockResolvedValue(true);
    h.wallet = pollar();
    const { r, pasos } = await correr(sellar());
    expect(r?.txHash).toBe("deadbeef");
    expect(pasos.map(([p]) => p)[0]).toBe("preparing");
  });

  it("si la red no contesta en los 90 segundos, se dice como red caída y no como 'sin saldo'", async () => {
    h.accountOnRpc.mockRejectedValue(new Error("Failed to fetch"));
    h.wallet = pollar();
    const { error } = await correr(sellar());
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe("No pudimos llegar al registro público. Probá de nuevo en unos segundos.");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
  });

  describe("la espera se comió el margen de la ronda", () => {
    /** La cuenta aparece al cabo de `segundos` de preguntar una vez por segundo. */
    const apareceA = (segundos: number) => {
      for (let i = 0; i < segundos; i++) h.accountOnRpc.mockResolvedValueOnce(false);
      h.accountOnRpc.mockResolvedValue(true);
    };

    it("con una espera larga no manda el sello (iba a entrar al ledger y fallar con RoundTooSoon): pide otra ronda, como el contrato", async () => {
      apareceA(12);
      h.wallet = pollar();
      const { pasos, error } = await correr(sellar());
      expect((error as Error).message).toContain("Error(Contract, #5)");
      // Lo que hace freeze.ts: lo reconoce y reintenta con otra ronda, sin que haya quedado nada en la cadena.
      const { selloSinGrabar, anchorErrorText } = await import("./anchor");
      expect(selloSinGrabar(error)).toBe(true);
      expect(await anchorErrorText(error)).toBe("El sello tardó más de lo previsto. Tocá Sellar otra vez.");
      // Ni simuló, ni firmó, ni mandó nada.
      expect(pasos.map(([p]) => p)).toEqual(["preparing"]);
      expect(h.seal).not.toHaveBeenCalled();
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    });

    it("el reintento de freeze.ts, con la ronda nueva y la cuenta ya abierta, sella sin esperar", async () => {
      apareceA(12);
      const enviar = vi.fn(async () => "deadbeef");
      h.wallet = pollar(enviar);
      const primero = await correr(sellar());
      expect(primero.error).toBeDefined();
      const { r, pasos } = await correr(sellar());
      expect(r?.txHash).toBe("deadbeef");
      expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
      expect(enviar).toHaveBeenCalledTimes(1);
    });

    it("con una espera corta (la mediana de Pollar, 7 s) todavía alcanza y sella a la primera", async () => {
      apareceA(2);
      h.wallet = pollar();
      const { r, pasos } = await correr(sellar());
      expect(r?.txHash).toBe("deadbeef");
      expect(pasos.map(([p]) => p)).toEqual(["preparing", "simulating", "signing", "sending", "confirmed"]);
    });
  });

  describe("la red la mostró pero simular dice 'Account not found'", () => {
    it("un respiro, se mira otra vez y se reintenta una vez: si ahora sale bien, sella", async () => {
      h.wallet = pollar();
      h.seal.mockRejectedValueOnce(noExiste()).mockImplementation(async () => txSimulada());
      const { r } = await correr(sellar());
      expect(r?.txHash).toBe("deadbeef");
      expect(h.seal).toHaveBeenCalledTimes(2);
      expect(h.accountOnRpc.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
      expect(eventos).toEqual([]);
    });

    it("si sigue igual: 'todavía no está lista', y NO el grifo, aunque sea testnet con el grifo prendido", async () => {
      h.wallet = pollar();
      h.seal.mockRejectedValue(noExiste());
      const { error } = await correr(sellar());
      expect((error as Error).message).toBe("account-not-ready");
      expect(h.seal).toHaveBeenCalledTimes(2);
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
      expect(eventos).toEqual([]);
    });

    it("lo mismo si el que lo dice es el servidor de Pollar al recibir la transacción", async () => {
      const enviar = vi.fn().mockRejectedValue(new Error("txNoAccount"));
      h.wallet = pollar(enviar);
      const { error } = await correr(sellar());
      expect((error as Error).message).toBe("account-not-ready");
      expect(enviar).toHaveBeenCalledTimes(2);
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
      expect(eventos).toEqual([]);
    });
  });

  describe("se puede cancelar", () => {
    it("si se cierra la sesión mientras se espera, deja de esperar y deja de preguntarle a la red", async () => {
      const doc = documentoConOyentes();
      h.accountOnRpc.mockResolvedValue(false);
      h.wallet = pollar();
      const corrida = sellar();
      await avanzar(3500);
      const preguntas = h.accountOnRpc.mock.calls.length;
      expect(preguntas).toBeGreaterThanOrEqual(2);
      expect(doc.oyentes("tinkazo:sesion")).toBe(1);
      doc.avisarSesion(null);
      await avanzar(1000);
      const { error } = await corrida;
      expect((error as Error).message).toBe("account-wait-cancelled");
      await avanzar(10_000);
      expect(h.accountOnRpc.mock.calls.length).toBeLessThanOrEqual(preguntas + 1);
      expect(h.seal).not.toHaveBeenCalled();
      expect(doc.oyentes("tinkazo:sesion")).toBe(0);
    });

    it("si se entra con otra cuenta, también", async () => {
      const doc = documentoConOyentes();
      h.accountOnRpc.mockResolvedValue(false);
      h.wallet = pollar();
      const corrida = sellar();
      await avanzar(2500);
      doc.avisarSesion("GOTRACUENTA");
      await avanzar(1000);
      expect(((await corrida).error as Error).message).toBe("account-wait-cancelled");
    });

    it("repintar la pantalla con la misma cuenta (cambiar de idioma) no cancela nada", async () => {
      const doc = documentoConOyentes();
      h.accountOnRpc.mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
      h.wallet = pollar();
      const corrida = sellar();
      await avanzar(1500);
      doc.avisarSesion(DIR);
      const { r } = await correr(corrida);
      expect(r?.txHash).toBe("deadbeef");
    });

    it("no deja oyentes colgados cuando termina, salga como salga", async () => {
      const doc = documentoConOyentes();
      h.wallet = pollar();
      await correr(sellar());
      expect(doc.oyentes("tinkazo:sesion")).toBe(0);
      h.accountOnRpc.mockResolvedValue(false);
      await correr(sellar());
      expect(doc.oyentes("tinkazo:sesion")).toBe(0);
    });
  });
});

/**
 * La caja de fondos es la que pide copiar una dirección y mandarle XLM. Quien entra con Google o
 * con un correo no tiene por qué verla en mainnet, pase lo que pase: ahí ve el mensaje de lo que
 * pasó, y nada más.
 */
describe("en mainnet una cuenta de Pollar nunca ve la caja de fondos", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // Con el portero, que le devolvió el pago a Pollar: así llega a Pollar cada error que se prueba acá. Sin portero no
    // se firmaría nada y estas pruebas pasarían sin mirar nada.
    porteroDeMentira("pollar");
  });
  // Lo que carga el camino del portero, cargado antes de que el reloj de mentira empiece a correr: cargarlo lleva tiempo
  // de verdad, y mientras tanto `correr` adelanta el reloj y se come el margen de la ronda.
  beforeEach(async () => {
    await Promise.all([import("./anchor"), import("./envio-sdk"), import("../stellar/patrocinador"), import("../stellar/cobro-oficial"), import("../stellar/envio"), import("../stellar/errores")]);
  });
  afterEach(() => vi.useRealTimers());

  async function correr<T>(corrida: Promise<T>): Promise<T> {
    let listo = false;
    void corrida.then(
      () => (listo = true),
      () => (listo = true),
    );
    await correrElReloj(() => listo, 200_000);
    return corrida;
  }

  it.each([
    ["sin saldo (como lo guarda Pollar)", () => new Error("txInsufficientBalance")],
    ["sin saldo (como lo dice la red)", () => new Error("tx_insufficient_balance")],
    ["sin saldo (el texto de Pollar)", () => new Error("Insufficient XLM to cover the network fee and minimum reserve.")],
    ["un pago que no alcanza", () => new Error("op_underfunded")],
    ["comisión corta", () => new Error("txInsufficientFee")],
    ["secuencia corrida", () => new Error("tx_bad_seq")],
    ["la cuenta no existe", () => new Error("Account not found: " + DIR)],
    ["la cuenta no existe (al enviar)", () => new Error("txNoAccount")],
    ["la red caída", () => new Error("Failed to fetch")],
    ["la ronda quedó cerca", () => new Error("HostError: Error(Contract, #5)")],
    ["algo que nadie esperaba", () => new Error("boom")],
  ])("%s", async (_nombre, hacer) => {
    const enviar = vi.fn().mockRejectedValue(hacer());
    h.wallet = pollar(enviar);
    const { error } = await correr(sellar());
    expect(error).toBeInstanceOf(Error);
    // El error es el que dijo Pollar, no el cierre por falta de portero.
    expect((error as { name?: string }).name).not.toBe("ErrorPortero");
    expect(enviar).toHaveBeenCalled();
    expect(avisos()).toEqual([]);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
  });

  it("tampoco con la cuenta sin abrir al cabo de los 90 segundos", async () => {
    h.accountOnRpc.mockResolvedValue(false);
    h.wallet = pollar();
    await correr(sellar());
    expect(avisos()).toEqual([]);
  });

  it("tampoco cuando paga el portero y se quedó sin fondo: sale su no, sin grifo ni caja", async () => {
    const f = porteroDeMentira("portero", () => responder(503, { motivo: "fondo" }));
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    try {
      // El SDK de mentira y el cliente del contrato, cargados antes de que corra el reloj (ver arriba).
      await Promise.all([import("@stellar/stellar-sdk"), import("../stellar/contract")]);
      h.wallet = wallet;
      const { error } = await correr(sellar(argsConPortero()));
      expect(error).toMatchObject({ name: "ErrorPortero", motivo: "fondo" });
      expect(firmar).toHaveBeenCalledTimes(1);
      expect(pagosAlPortero(f).length).toBeGreaterThan(0);
      expect(avisos()).toEqual([]);
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    } finally {
      deshacer();
    }
  });

  it("la falta de saldo se le dice sin culparla y sin mandarla a ningún lado", async () => {
    h.wallet = pollar(vi.fn().mockRejectedValue(new Error("txInsufficientBalance")));
    const { error } = await correr(sellar());
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe("Ahora no se pudo sellar, y no es por tu cuenta: no pudimos cubrir el costo de la red. Avisanos en hola@tinkazo.app y probá de nuevo más tarde.");
  });

  it("al guardar un sorteo que la sala ya vio, el patrocinio vacío dice que el ganador ya salió y no culpa a la cuenta", async () => {
    const { anchorErrorText } = await import("./anchor");
    const alGuardar =
      "El ganador ya salió y no cambia. Falta guardar el sorteo. Ahora no pudimos cubrir el costo de la red. Queda en Mis sorteos para guardarlo más tarde.";
    h.wallet = pollar();
    // Las dos formas en que se queda sin con qué pagar el patrocinio de Pollar, y la del portero de Tinkazo.
    for (const e of [new Error("txInsufficientBalance"), new Error("SDK_CREDITS_INSUFFICIENT"), { name: "ErrorPortero", motivo: "fondo", estado: 503 }]) {
      const texto = await anchorErrorText(e, "guardar");
      expect(texto, String((e as Error).message ?? (e as { motivo: string }).motivo)).toBe(alGuardar);
      expect(texto).not.toContain("sellar");
    }
    // Al sellar sigue diciendo "sellar", que es lo que pasa en ese paso.
    expect(await anchorErrorText(new Error("SDK_CREDITS_INSUFFICIENT"), "sello")).toContain("no se pudo sellar");
  });

  describe("al guardar un sorteo que la sala ya vio, ningún motivo habla de un sorteo que no pasó", () => {
    const portero = (motivo: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(`portero-${motivo}`), { name: "ErrorPortero", motivo, estado: 403, ...extra });
    const CASOS: [string, unknown][] = [
      ["el tope del mes", portero("cupo-cuenta", { que: "sorteos", liberaEn: Date.UTC(2027, 0, 1) })],
      ["el fondo", portero("fondo")],
      ["el servicio apagado", portero("apagado")],
      ["sin acceso", portero("sin-alta")],
      ["una cuenta que el servicio no cubre", portero("cuenta-ajena")],
      ["la cuenta sin activar", new Error("account-not-ready")],
      ["la red", new TypeError("Failed to fetch")],
      ["la persona no lo aprobó", new Error("User rejected the request")],
      ["algo que no se reconoce", new Error("quién sabe")],
    ];
    it.each(CASOS)("%s: dice que el ganador no cambia y que falta guardarlo, en los dos idiomas", async (_caso, e) => {
      const { anchorErrorText } = await import("./anchor");
      const { setLang } = await import("../i18n");
      h.wallet = pollar();
      const es = await anchorErrorText(e, "guardar");
      expect(es).toMatch(/El ganador (ya salió y )?no cambia/);
      expect(es).toMatch(/guardar/);
      expect(es).not.toMatch(/va a ser el mismo|podés sortear|sortearla|lista sigue|retomarlo|otra cuenta/);
      expect(es.match(/no cambia/g)).toHaveLength(1);
      // La página, con lo justo para cambiar de idioma.
      vi.stubGlobal("document", { documentElement: { lang: "", dataset: {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], dispatchEvent: () => true });
      try {
        setLang("en");
        const en = await anchorErrorText(e, "guardar");
        expect(en).toMatch(/winner (is set and won't change|stays the same)/);
        expect(en).toMatch(/saved?\b/);
        expect(en).not.toMatch(/will be the same|run it again|can draw again|list stays|another/);
      } finally {
        setLang("es");
      }
    });

    it("el tope del mes dice desde cuándo se puede guardar, y dónde", async () => {
      const { anchorErrorText } = await import("./anchor");
      const texto = await anchorErrorText(CASOS[0]?.[1], "guardar");
      expect(texto).toMatch(/^El ganador ya salió y no cambia\. Falta guardar el sorteo\. Ya usaste los sorteos gratis de este mes: podés guardarlo desde Mis sorteos el .*enero.*\.$/);
    });

    it("los que ya lo dicen, o no saben si entró, van tal cual", async () => {
      const { anchorErrorText } = await import("./anchor");
      const { T } = await import("../i18n");
      const premio = Object.assign(new Error("premio"), { name: "PremioGuardado", que: "puede-guardar" });
      expect(await anchorErrorText(premio, "guardar")).toBe(T.es["errAnchor.premioGuardadoSorteo"]);
      const incierto = Object.assign(new Error("x"), { name: "SelloIncierto" });
      expect(await anchorErrorText(incierto, "guardar")).toBe(T.es["errAnchor.unconfirmed"]);
    });

    it("antes de que haya ganador (sortear) no se dice que ya salió", async () => {
      const { anchorErrorText } = await import("./anchor");
      for (const [, e] of CASOS) expect(await anchorErrorText(e, "sorteo")).not.toContain("ya salió");
    });
  });
});

describe("una comisión corta no es falta de saldo", () => {
  it.each(["tx_insufficient_fee", "txInsufficientFee", "txINSUFFICIENT_FEE"])("%s: no prende el grifo, no reintenta y no sale la caja de fondos", async (codigo) => {
    const enviar = vi.fn().mockRejectedValue(new Error(codigo));
    h.wallet = pollar(enviar);
    const { error } = await sellar();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
    const { anchorErrorText } = await import("./anchor");
    // "La red estaba ocupada": hay que probar de nuevo, no conseguir XLM.
    expect(await anchorErrorText(error)).toBe("El registro estaba ocupado. Probá de nuevo en unos segundos.");
  });

  it("y la secuencia corrida (tx_bad_seq) tampoco", async () => {
    const enviar = vi.fn().mockRejectedValue(new Error("tx_bad_seq"));
    h.wallet = pollar(enviar);
    await sellar();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(eventos).toEqual([]);
  });
});

/**
 * El contrato rechaza una ronda que nazca a menos de 30 s de la entrada al ledger. Al empezar a
 * armar el sello tienen que faltar al menos 40: lo que sobra de los 45 que da `freeze.ts` alcanza
 * para simular, firmar y entrar. Con el reloj fijo, para medirlo al segundo.
 */
describe("el margen de la ronda al empezar a armar el sello", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  /** Una ronda y el instante en que faltan exactamente `faltan` segundos para que nazca. */
  function conMargen(faltan: number) {
    const round = targetRound(Math.floor(Date.now() / 1000), 45);
    vi.setSystemTime((roundTime(round) - faltan) * 1000);
    return { ...argsDeAhora(), round };
  }

  it.each([45, 44, 41, 40])("faltan %s s: alcanza, se arma el sello", async (faltan) => {
    h.wallet = pollar();
    const { r } = await sellar(conMargen(faltan));
    expect(r?.txHash).toBe("deadbeef");
  });

  it.each([39.9, 35, 30, 29, 10, 0, -5])("faltan %s s: no alcanza, se pide otra ronda antes de mandar nada", async (faltan) => {
    h.wallet = pollar();
    const { error, pasos } = await sellar(conMargen(faltan));
    expect((error as Error).message).toContain("Error(Contract, #5)");
    expect(pasos).toEqual([]);
    expect(h.seal).not.toHaveBeenCalled();
  });

  it("vale para cualquier wallet, no solo Pollar: el margen se come también con una librería que tarda en bajar", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const { error } = await sellar(conMargen(20));
    expect((error as Error).message).toContain("Error(Contract, #5)");
    expect(h.seal).not.toHaveBeenCalled();
  });

  it("lo reconoce selloSinGrabar y lo cuenta errorKey como 'ronda cerca'", async () => {
    h.wallet = pollar();
    const { error } = await sellar(conMargen(10));
    const { selloSinGrabar, anchorErrorText } = await import("./anchor");
    expect(selloSinGrabar(error)).toBe(true);
    expect(await anchorErrorText(error)).toBe("El sello tardó más de lo previsto. Tocá Sellar otra vez.");
  });
});

/**
 * La prueba de punta a punta del 13 de noviembre de 2026 en la red principal, con la cuenta de Google y el portero: la
 * ronda nació a 65 s (`MARGEN_CON_PORTERO_S`), armar el sello llevó unos 2,5 s y la firma de Pollar llegó 32 s después de
 * pedirla. El portero la mandó, entró a un ledger 6,5 s después, a 25 s de la ronda, y el contrato la rechazó
 * (`RoundTooSoon`). Para el portero un sello que entró a un ledger y falló gasta el sorteo oficial, y la cuenta tenía uno.
 *
 * La red de mentira hace lo mismo: cada paso adelanta el reloj lo que tardó esa noche, y el ledger rechaza el sello si su
 * ronda nace a menos de 30 s, como el contrato. Lo que se mira es si la transacción le llega al portero.
 */
describe("la firma de Pollar que tarda, con el portero de la red principal", () => {
  beforeEach(() => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => vi.useRealTimers());

  /**
   * Sella con la ronda que elige `freeze.ts` cuando paga el portero (`margenS` desde ahora). Armar tarda 2,5 s, la firma de
   * Pollar lo que diga `firma`, y del portero al ledger pasan 6,5 s. Devuelve cómo terminó y cuántas veces se le pidió al
   * portero que pague, que es lo que gasta el sorteo.
   */
  async function sellarConElPortero(firma: { ms: number } | { faltanAlFirmar: number }, margenS = MARGEN_CON_PORTERO_S) {
    const round = targetRound(Date.now() / 1000, margenS);
    const f = porteroDeMentira("portero", () => {
      vi.setSystemTime(Date.now() + 6_500);
      return responder(200, { hash: HASH_FIRMADA, status: "PENDING", quedan: 0, quedanSorteos: 0 });
    });
    const firmar = vi.fn(async (_xdr: string) => {
      vi.setSystemTime("ms" in firma ? Date.now() + firma.ms : (roundTime(round) - firma.faltanAlFirmar) * 1000);
      return "FIRMADA";
    });
    const { wallet, deshacer } = pollarParaElPortero(firmar);
    try {
      await Promise.all([import("@stellar/stellar-sdk"), import("../stellar/contract")]);
      h.wallet = wallet;
      h.seal.mockImplementation(async () => {
        vi.setSystemTime(Date.now() + 2_500);
        return txSimulada();
      });
      // El ledger: con la ronda a menos de 30 s, el contrato dice que no (`RoundTooSoon`) y la transacción queda FAILED.
      h.getTx.mockImplementation(async () => (roundTime(round) - cierre() < 30 ? { status: "FAILED", latestLedgerCloseTime: cierre() } : entro(nativeToScVal(7n, { type: "u64" }))));
      const res = await sellar({ ...argsDeAhora(), round });
      return { ...res, pagos: pagosAlPortero(f).length, firmas: firmar.mock.calls.length };
    } finally {
      deshacer();
    }
  }

  it("como esa noche, la firma 32 s: no se le entrega al portero, no se gasta el sorteo y se pide otra ronda", async () => {
    const { error, pagos, firmas } = await sellarConElPortero({ ms: 32_000 });
    expect(firmas).toBe(1);
    expect(pagos).toBe(0);
    expect((error as Error).message).toContain("Error(Contract, #5)");
    expect(selloSinGrabar(error)).toBe(true);
  });

  it("la ronda siguiente (20 s más lejos) con la firma igual de lenta entra: un solo pago al portero", async () => {
    const { r, error, pagos } = await sellarConElPortero({ ms: 32_000 }, MARGEN_CON_PORTERO_S + MAS_LEJOS_POR_INTENTO_S);
    expect(error).toBeUndefined();
    expect(r?.raffleId).toBe(7n);
    expect(pagos).toBe(1);
  });

  it("con la firma de siempre (la de esa mañana, un segundo) entra a la primera", async () => {
    const { r, error, pagos } = await sellarConElPortero({ ms: 1_000 });
    expect(error).toBeUndefined();
    expect(r?.raffleId).toBe(7n);
    expect(pagos).toBe(1);
  });

  it.each([60, 46, 45])("a la ronda le faltan %s s al llegar la firma: se le entrega al portero", async (faltan) => {
    const { pagos } = await sellarConElPortero({ faltanAlFirmar: faltan });
    expect(pagos).toBe(1);
  });

  it.each([44.9, 40, 31.5, 10])("a la ronda le faltan %s s al llegar la firma: no se le entrega, entraría y fallaría", async (faltan) => {
    const { error, pagos } = await sellarConElPortero({ faltanAlFirmar: faltan });
    expect(pagos).toBe(0);
    expect(selloSinGrabar(error)).toBe(true);
  });
});

describe("con ?grifo=0 (testnet, el grifo apagado a propósito)", () => {
  /** La pestaña con el parámetro en la dirección, como si recién se hubiera abierto la página. */
  const conGrifoApagado = (search = "?grifo=0") => {
    vi.stubGlobal("location", { search });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  };

  it("sin saldo: el error sale tal cual, sin pedirle nada al grifo, sin reintento, sin 'preparando' y sin caja de fondos", async () => {
    conGrifoApagado();
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { pasos, error } = await sellar();
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(h.xlmBalance).not.toHaveBeenCalled();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(h.seal).toHaveBeenCalledTimes(1);
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  it("el error que ve la persona dice que no es su cuenta, no que le falta saldo", async () => {
    conGrifoApagado();
    h.wallet = pollar(vi.fn().mockRejectedValue(sinSaldo()));
    const { error } = await sellar();
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe("Ahora no se pudo sellar, y no es por tu cuenta: no pudimos cubrir el costo de la red. Avisanos en hola@tinkazo.app y probá de nuevo más tarde.");
  });

  it("si Pollar paga la comisión, sella igual que siempre: con la cuenta en 0 y sin tocar el grifo", async () => {
    conGrifoApagado();
    h.wallet = pollar();
    const { r, pasos } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
    expect(eventos).toEqual([]);
  });

  it("?grifo=1 lo prende de nuevo: el reintento con el grifo vuelve a andar", async () => {
    conGrifoApagado("?grifo=1");
    h.wallet = pollar(vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("deadbeef"));
    const { r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
  });

  it("en mainnet el parámetro se ignora, y sigue sin haber grifo ni caja", async () => {
    conGrifoApagado();
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // Con el portero, que le devolvió el pago a Pollar: sin portero, en mainnet no se firma nada.
    porteroDeMentira("pollar");
    h.wallet = pollar(vi.fn().mockRejectedValue(sinSaldo()));
    const { error } = await sellar();
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(avisos()).toEqual([]);
  });
});

describe("con cualquier otra wallet (Freighter, cuenta de prueba)", () => {
  /** Una wallet que firma acá y envía el SDK: no es de Pollar. */
  const otra = { kind: "external", address: DIR, signTransaction: vi.fn() };

  it("muestra la comisión al firmar, como siempre", async () => {
    h.wallet = otra;
    const { pasos } = await sellar();
    const firma = pasos.find(([p]) => p === "signing");
    expect(firma?.[1]).toMatch(/0,75|0\.75/);
    expect(firma?.[1]).toContain("XLM");
  });

  it("firma una vez, manda esa misma y lee el número del sorteo que devolvió el contrato", async () => {
    h.wallet = otra;
    const tx = txSimulada();
    h.seal.mockImplementation(async () => tx);
    h.getTx.mockImplementation(async () => entro(nativeToScVal(9n, { type: "u64" })));
    const { r, pasos } = await sellar();
    expect(r).toEqual({ raffleId: 9n, txHash: HASH_FIRMADA });
    expect(tx.sign).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.getTx).toHaveBeenCalledWith(HASH_FIRMADA);
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
  });

  it("la simulación fallida la descubre el SDK al firmar: sale el error del contrato y no se manda nada", async () => {
    h.wallet = otra;
    const lecturas = { n: 0 };
    h.seal.mockImplementation(async () => txConSimulacionFallida("HostError: Error(Contract, #5)", lecturas));
    const { error } = await sellar();
    expect((error as Error).message).toContain("Error(Contract, #5)");
    expect(selloSinGrabar(error)).toBe(true);
    // Una sola lectura, la del SDK al firmar: esta capa no la lee antes con estas wallets.
    expect(lecturas.n).toBe(1);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("no espera a que exista la cuenta ni se la pregunta a la red: eso es solo de Pollar", async () => {
    h.wallet = otra;
    h.accountOnRpc.mockResolvedValue(false);
    const { pasos } = await sellar();
    expect(h.accountOnRpc).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("preparing");
  });

  describe("'Account not found' al armar: el SDK lo dice también ante un corte", () => {
    it("si la red dice que la cuenta no existe, es 'sin saldo', como siempre: no se espera ni se reintenta", async () => {
      h.wallet = otra;
      h.accountOnRpc.mockResolvedValue(false);
      h.seal.mockRejectedValue(new Error("Account not found: " + DIR));
      const { error } = await sellar();
      const { anchorErrorText } = await import("./anchor");
      expect(await anchorErrorText(error)).toBe("Tu cuenta no tiene saldo para pagar la comisión de la red. Cargale XLM y probá de nuevo.");
      expect(h.seal).toHaveBeenCalledTimes(1);
      expect(h.accountOnRpc).toHaveBeenCalledTimes(1);
    });

    it("si la cuenta existe, fue un corte pasajero: se arma de nuevo una vez y sella", async () => {
      h.wallet = otra;
      h.accountOnRpc.mockResolvedValue(true);
      h.seal.mockRejectedValueOnce(new Error("Account not found: " + DIR)).mockImplementation(async () => txSimulada());
      const { r } = await sellar();
      expect(r?.raffleId).toBe(7n);
      expect(h.seal).toHaveBeenCalledTimes(2);
    });

    it("si la red no contesta ni para eso, es un corte de red y no 'sin saldo'", async () => {
      h.wallet = otra;
      h.accountOnRpc.mockRejectedValue(new TypeError("Failed to fetch"));
      h.seal.mockRejectedValue(new Error("Account not found: " + DIR));
      const { error } = await sellar();
      const { anchorErrorText } = await import("./anchor");
      expect(await anchorErrorText(error)).not.toBe("Ahora no se pudo sellar, y no es por tu cuenta: no pudimos cubrir el costo de la red. Avisanos en hola@tinkazo.app y probá de nuevo más tarde.");
      const { errorKey } = await import("../stellar/errores");
      expect(errorKey(error, { enLinea: true })).toBe("rpcDown");
    });
  });

  it("una respuesta del RPC que no se entiende al armar (un portal cautivo) es un corte, no 'la red rechazó'", async () => {
    h.wallet = otra;
    h.seal.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'headerXdr')"));
    const { error } = await sellar();
    const { errorKey } = await import("../stellar/errores");
    expect(errorKey(error, { enLinea: true })).toBe("rpcDown");
  });

  it("sin saldo, la red la rechaza al recibirla: el error sale tal cual, sin grifo, sin reintento y sin caja de fondos", async () => {
    h.wallet = otra;
    h.send.mockResolvedValue({ status: "ERROR", hash: HASH_FIRMADA, errorResult: { fee_charged: "100", result: "tx_insufficient_balance", ext: "v0" } });
    const { pasos, error } = await sellar();
    expect((error as Error).message).toBe("tx-REJECTED tx_insufficient_balance");
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe("Tu cuenta no tiene saldo para pagar la comisión de la red. Cargale XLM y probá de nuevo.");
    expect(h.seal).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  describe("si la transacción entró a un ledger y falló", () => {
    beforeEach(() => h.getTx.mockResolvedValue({ status: "FAILED", latestLedgerCloseTime: cierre() }));

    it("el sello lo dice con tx-FAILED (el SDK reventaba con un TypeError), así se reintenta con otra ronda", async () => {
      h.wallet = otra;
      const { error } = await sellar();
      expect((error as Error).message).toBe("tx-FAILED");
      expect(selloSinGrabar(error)).toBe(true);
      expect(h.fundWithFriendbot).not.toHaveBeenCalled();
      expect(eventos).toEqual([]);
    });

    it("el sorteo también: sale tx-FAILED", async () => {
      h.wallet = otra;
      const { error } = await sortear();
      expect((error as Error).message).toBe("tx-FAILED");
    });
  });

  describe("con la red que se corta después de mandar", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
    afterEach(() => vi.useRealTimers());

    async function correr<T>(corrida: Promise<T>): Promise<T> {
      let listo = false;
      void corrida.then(
        () => (listo = true),
        () => (listo = true),
      );
      await correrElReloj(() => listo, 120_000);
      return corrida;
    }

    it("un corte al mandar: reenvía la MISMA transacción firmada (sin otra ventana de la billetera) y la encuentra", async () => {
      h.wallet = otra;
      const tx = txSimulada();
      h.seal.mockImplementation(async () => tx);
      h.send.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ status: "DUPLICATE", hash: HASH_FIRMADA });
      h.getTx.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockImplementation(async () => entro(nativeToScVal(11n, { type: "u64" })));
      const { r } = await correr(sellar());
      expect(r?.raffleId).toBe(11n);
      expect(tx.sign).toHaveBeenCalledTimes(1);
      expect(h.seal).toHaveBeenCalledTimes(1);
      // Todo lo que se mandó fue lo mismo: la transacción firmada una sola vez.
      expect(new Set(h.send.mock.calls.map((c) => c[0])).size).toBe(1);
    });

    it("si la red no contesta más, el sello sale como incierto, con el hash de lo que se firmó: nunca como 'no entró'", async () => {
      h.wallet = otra;
      h.send.mockRejectedValue(new TypeError("Load failed"));
      h.getTx.mockRejectedValue(new TypeError("Load failed"));
      const { error } = await correr(sellar());
      expect(esSelloIncierto(error)).toBe(true);
      expect((error as SelloIncierto).intento.hash).toBe(HASH_FIRMADA);
      expect(selloSinGrabar(error)).toBe(false);
    });

    it("el sorteo, igual: sin red, sale 'sin confirmar' y draw.ts lo reintenta (es seguro)", async () => {
      h.wallet = otra;
      h.send.mockRejectedValue(new TypeError("Load failed"));
      h.getTx.mockRejectedValue(new TypeError("Load failed"));
      const { error } = await correr(sortear());
      const { errorKey } = await import("../stellar/errores");
      expect(errorKey(error, { enLinea: true })).toBe("unconfirmed");
    });
  });

  it("si al aprobar en la billetera la ronda ya no alcanza, no la manda: entraría y fallaría con la comisión cobrada", async () => {
    h.wallet = otra;
    const tx = txSimulada();
    // La persona tardó: cuando aprueba, a la ronda le faltan menos de 35 s.
    tx.sign.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 15_000);
      tx.signed = { hash: () => new Uint8Array(32).fill(2), timeBounds: { maxTime: String(cierre() + 60) } };
    });
    h.seal.mockImplementation(async () => tx);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { error } = await sellar();
      expect((error as Error).message).toContain("Error(Contract, #5)");
      expect(selloSinGrabar(error)).toBe(true);
      expect(h.send).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("el sorteo (drawOnChain) se ayuda igual que el sellado", () => {
  // Es el paso que ocurre frente a la sala, así que vale lo mismo que `seal`: se intenta, y si
  // falta saldo en testnet se carga la cuenta y se reintenta una vez, sin que nadie toque nada.
  beforeEach(() => h.getTx.mockImplementation(async () => resultadoDelSorteo()));

  it("Pollar sin saldo en testnet: carga la cuenta una vez, reintenta una vez y devuelve los ganadores", async () => {
    const enviar = vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("cafe");
    h.wallet = pollar(enviar);
    const { pasos, r } = await sortear();
    expect(r?.txHash).toBe("cafe");
    expect(r?.winners.map(Number)).toEqual([1, 2]);
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(h.draw).toHaveBeenCalledTimes(2);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "funding", "simulating", "signing", "sending", "confirmed"]);
    // Sin costo a la vista: quizá lo paga la app.
    expect(pasos.some(([, detalle]) => detalle?.includes("XLM"))).toBe(false);
    expect(eventos).toEqual([]);
  });

  it("quien lo graba lo puede frenar justo antes de la firma: no se pide ni se manda nada, y sale su error", async () => {
    const enviar = vi.fn(async () => "cafe");
    h.wallet = pollar(enviar);
    const { drawOnChain } = await import("./anchor");
    const pasos: AnchorStep[] = [];
    const frenado = new Error("frenado");
    const antesDeFirmar = vi.fn(() => {
      throw frenado;
    });
    const error = await drawOnChain(5n, new Uint8Array(96), (p) => void pasos.push(p), { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(antesDeFirmar).toHaveBeenCalledTimes(1);
    expect(h.draw).toHaveBeenCalledTimes(1);
    expect(enviar).not.toHaveBeenCalled();
    expect(pasos).toEqual(["simulating"]);
  });

  it("si quien lo graba lo deja seguir, se firma como siempre", async () => {
    h.wallet = pollar(vi.fn(async () => "cafe"));
    const { drawOnChain } = await import("./anchor");
    const antesDeFirmar = vi.fn();
    const r = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar });
    expect(r.winners.map(Number)).toEqual([1, 2]);
    // Una vez con la transacción armada y otra justo antes de pedirle la firma a Pollar, después de elegir quién paga.
    expect(antesDeFirmar).toHaveBeenCalledTimes(2);
  });

  it("si Pollar paga la comisión, sale a la primera: sin grifo, sin 'preparando' y sin caja de fondos", async () => {
    h.wallet = pollar(vi.fn(async () => "cafe"));
    const { pasos, r } = await sortear();
    expect(r?.winners.map(Number)).toEqual([1, 2]);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  it("si después del grifo sigue sin saldo: dos intentos en total y la caja de fondos", async () => {
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { error } = await sortear();
    expect(error).toBeInstanceOf(Error);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(["tinkazo:sin-fondos"]);
  });

  it("en mainnet nunca hay grifo ni caja de fondos: no se pide nada y el error sale tal cual", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // Con el portero, que le devolvió el pago a Pollar: sin portero, en mainnet no se firma nada.
    porteroDeMentira("pollar");
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    const { error } = await sortear();
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(avisos()).toEqual([]);
  });

  it("con otra wallet no cambia nada: el error sale tal cual, sin grifo ni caja de fondos", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    h.send.mockResolvedValue({ status: "ERROR", hash: HASH_FIRMADA, errorResult: { fee_charged: "100", result: "tx_insufficient_balance", ext: "v0" } });
    const { pasos, error } = await sortear();
    expect((error as Error).message).toBe("tx-REJECTED tx_insufficient_balance");
    expect(h.draw).toHaveBeenCalledTimes(1);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  it("con otra wallet, entra y devuelve los ganadores de la transacción firmada acá", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const { r } = await sortear();
    expect(r?.winners.map(Number)).toEqual([1, 2]);
    expect(r?.txHash).toBe(HASH_FIRMADA);
  });

  it("el sorteo vale un minuto si la cuenta firma sola y tres si hay que aprobar a mano", async () => {
    h.wallet = pollar(vi.fn(async () => "cafe"));
    await sortear();
    expect(h.draw.mock.calls[0]?.[1]).toEqual({ timeoutInSeconds: 60 });
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    await sortear();
    expect(h.draw.mock.calls[1]?.[1]).toEqual({ timeoutInSeconds: 180 });
  });
});

describe("cuánto vale cada envío", () => {
  it("el sello vale hasta 15 s después de que el contrato ya no lo aceptaría (round_time - 30)", async () => {
    const { vidaDelSello } = await import("./anchor");
    const ahora = 1_792_600_000;
    const round = targetRound(ahora, 45);
    expect(ahora + vidaDelSello(round, ahora)).toBe(roundTime(round) - 15);
    // Nunca menos de 20 s, aunque la ronda esté cerca.
    expect(vidaDelSello(round, roundTime(round) - 10)).toBe(20);
  });

  it("se lo pasa al SDK al armar el sello", async () => {
    h.wallet = pollar();
    const args = argsDeAhora();
    await sellar(args);
    const opciones = h.seal.mock.calls[0]?.[1] as { timeoutInSeconds: number };
    expect(opciones.timeoutInSeconds).toBeGreaterThanOrEqual(20);
    expect(opciones.timeoutInSeconds).toBeLessThanOrEqual(roundTime(args.round) - 15 - Math.floor(Date.now() / 1000) + 1);
  });

  it("con Freighter la ronda va con 45 s más de margen, para aprobar sin apuro; con las demás, nada", async () => {
    const { margenParaAprobar } = await import("./anchor");
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    expect(await margenParaAprobar()).toBe(45);
    h.wallet = pollar();
    expect(await margenParaAprobar()).toBe(0);
    h.wallet = { kind: "guest", address: DIR, signTransaction: vi.fn() };
    expect(await margenParaAprobar()).toBe(0);
  });

  it("la comisión la paga el portero solo si la cuenta manda sola, no eligió pagar ella y el portero dice que rige", async () => {
    const { pagaElPortero } = await import("./anchor");
    const portero = vi.fn(async () => ({ rige: "portero" }));
    h.wallet = pollar();
    expect(await pagaElPortero({}, portero)).toBe(true);
    expect(portero).toHaveBeenCalledWith(DIR);
    expect(await pagaElPortero({}, async () => ({ rige: "pollar" }))).toBe(false);
    expect(await pagaElPortero({}, async () => ({ rige: "cerrado" }))).toBe(false);
    // Ante la duda, el margen de siempre.
    expect(await pagaElPortero({}, async () => Promise.reject(new Error("sin red")))).toBe(false);
    // Pagar con la cuenta propia no pasa por el portero: ni se pregunta.
    portero.mockClear();
    expect(await pagaElPortero({ pagarConMiCuenta: true }, portero)).toBe(false);
    // Freighter y la cuenta de prueba pagan ellas.
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    expect(await pagaElPortero({}, portero)).toBe(false);
    h.wallet = { kind: "guest", address: DIR, signTransaction: vi.fn() };
    expect(await pagaElPortero({}, portero)).toBe(false);
    expect(portero).not.toHaveBeenCalled();
  });
});

describe("selloSinGrabar: cuándo se reintenta el sello con otra ronda", () => {
  it.each([
    ["la ronda quedó cerca, al simular", new Error("HostError: Error(Contract, #5)")],
    ["entró y falló (SDK de Stellar)", new Error("Transaction failed!")],
    ["entró y falló (esta capa)", new Error("tx-FAILED")],
    ["entró y falló (Pollar)", new Error("txFailed")],
    ["entró y falló (Pollar, con el código de API)", new Error("txFailed · TX_SUBMIT_FAILED")],
  ])("sí: %s", (_nombre, error) => {
    expect(selloSinGrabar(error)).toBe(true);
  });

  it.each([
    ["no hay saldo: lo resuelve la ayuda de fondos, no una ronda nueva", new Error("txInsufficientBalance")],
    ["un corte de red: no se sabe si el primero quedó grabado", new Error("Failed to fetch")],
    ["un plazo vencido: tampoco", new Error("tx-NOT_FOUND")],
    ["el contrato lo rechazó por otra razón", new Error("HostError: Error(Contract, #3)")],
    ["la comisión quedó corta", new Error("txInsufficientFee")],
  ])("no: %s", (_nombre, error) => {
    expect(selloSinGrabar(error)).toBe(false);
  });
});

describe("un grifo que no contesta", () => {
  afterEach(() => vi.useRealTimers());

  it("una carga por la cuenta puente que tarda 30 segundos entra: se reintenta y no sale la caja de fondos", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const enviar = vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("deadbeef");
    h.wallet = pollar(enviar);
    // El grifo con la cuenta puente: dos pedidos, Horizon y el pago. Llega a los 30 s.
    h.fundWithFriendbot.mockImplementation(
      () =>
        new Promise<void>((ok) =>
          setTimeout(() => {
            h.xlmBalance.mockResolvedValue(10_000);
            ok();
          }, 30_000),
        ),
    );
    let listo = false;
    const corrida = sellar().then((r) => {
      listo = true;
      return r;
    });
    await correrElReloj(() => listo, 60_000, 1000);
    const { r, error } = await corrida;
    expect(error).toBeUndefined();
    expect(r?.txHash).toBe("deadbeef");
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(eventos).toEqual([]);
  });

  it("no traba el sellado: pasado el tope de la carga se sigue con el último recurso", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    h.wallet = pollar(vi.fn().mockRejectedValue(sinSaldo()));
    // El grifo se cuelga: la promesa nunca se resuelve.
    h.fundWithFriendbot.mockImplementation(() => new Promise<void>(() => undefined));
    let listo = false;
    const corrida = sellar().then((r) => {
      listo = true;
      return r;
    });
    await correrElReloj(() => listo, 60_000, 1000);
    const { error } = await corrida;
    expect(listo).toBe(true);
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(["tinkazo:sin-fondos"]);
  });
});

describe("la carga del sellado y la de antes del toque son la misma", () => {
  afterEach(() => vi.useRealTimers());

  it("si la de antes del toque sigue en curso, el sellado la espera y no le pide otra al grifo", async () => {
    let soltar: () => void = () => undefined;
    h.fundWithFriendbot.mockImplementation(
      () =>
        new Promise<void>((ok) => {
          soltar = () => {
            h.xlmBalance.mockResolvedValue(10_000);
            ok();
          };
        }),
    );
    const { recargasDePrueba, recargaDeLaCuenta } = await import("./saldo-de-prueba");
    void recargasDePrueba.pedir(DIR, 3, recargaDeLaCuenta(DIR, false));
    await vi.waitFor(() => expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    const enviar = vi
      .fn()
      .mockImplementationOnce(async () => {
        setTimeout(() => soltar(), 0);
        throw sinSaldo();
      })
      .mockResolvedValueOnce("deadbeef");
    h.wallet = pollar(enviar);
    const { r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual([]);
  });

  it("sigue apenas el saldo subió lo que hacía falta, sin esperar un saldo grande en pleno sellado (#703)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // Llegan 60 en vez de los miles de una carga entera: sobra para el sello y la grabación.
    h.fundWithFriendbot.mockImplementation(async () => void h.xlmBalance.mockResolvedValue(60));
    h.wallet = pollar(vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("deadbeef"));
    let listo = false;
    const corrida = sellar().then((r) => {
      listo = true;
      return r;
    });
    let pasaron = 0;
    for (; pasaron < 30_000 && !listo; pasaron += 250) await avanzar(250);
    const { r, error } = await corrida;
    expect(error).toBeUndefined();
    expect(r?.txHash).toBe("deadbeef");
    // Antes eran dos esperas de 10 s: la de la carga y la de después.
    expect(pasaron).toBeLessThan(5_000);
  });

  it("una cuenta con un poco de saldo, que la red dice que no alcanza, también se carga", async () => {
    h.xlmBalance.mockResolvedValue(2);
    h.wallet = pollar(vi.fn().mockRejectedValueOnce(sinSaldo()).mockResolvedValueOnce("deadbeef"));
    const { r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
  });
});

describe("escribirError: sin conexión, igual dice algo", () => {
  afterEach(() => vi.doUnmock("./detalle-error"));

  it("si el detalle no se puede bajar (sin red, la página no alcanza ni sus archivos), escribe el mensaje igual", async () => {
    vi.doMock("./detalle-error", () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const { escribirError } = await import("./anchor");
    const status = { id: "seal-status", textContent: "" } as unknown as HTMLElement;
    vi.stubGlobal("document", { getElementById: () => null, dispatchEvent: () => true });
    vi.stubGlobal("navigator", { onLine: false });
    await escribirError(status, new TypeError("Failed to fetch"), "sello");
    expect(status.textContent).toBe("Estás sin internet. Conectate y probá de nuevo.");
    vi.stubGlobal("navigator", { onLine: true });
    await escribirError(status, new TypeError("Failed to fetch"), "sorteo");
    expect(status.textContent).toBe("No pudimos llegar al registro público. Probá de nuevo en unos segundos.");
  });
});

describe("entró pero no se pudo leer el número que devolvió", () => {
  /** SUCCESS sin `returnValue`: lo que contestaría un RPC que no lo trae. */
  const entroSinValor = () => ({ status: "SUCCESS", latestLedgerCloseTime: cierre() });

  it("con Freighter o la cuenta de prueba: sello incierto (lo dice el contrato), nunca 'otra ronda', que serían dos sellos", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    h.getTx.mockResolvedValue(entroSinValor());
    const { error } = await sellar();
    expect(esSelloIncierto(error)).toBe(true);
    expect((error as SelloIncierto).intento.hash).toBe(HASH_FIRMADA);
    expect(selloSinGrabar(error)).toBe(false);
  });

  it("con Pollar: lo mismo, con el hash que dio Pollar", async () => {
    h.wallet = pollar(vi.fn(async () => "cafe"));
    h.getTx.mockResolvedValue(entroSinValor());
    const { error } = await sellar();
    expect(esSelloIncierto(error)).toBe(true);
    expect((error as SelloIncierto).intento.hash).toBe("cafe");
    expect(selloSinGrabar(error)).toBe(false);
  });

  it("con el sorteo no hace falta: draw.ts lee el resultado del contrato (readDraw)", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    h.getTx.mockResolvedValue(entroSinValor());
    const { error } = await sortear();
    expect(esSelloIncierto(error)).toBe(false);
    expect((error as Error).message).toBe("tx-FAILED");
  });
});

/* ----------------------------------------------- el costo del sello de verdad */

/**
 * La simulación de verdad, antes de firmar o de entregarla a Pollar: si el patrocinador paga y el
 * sello cuesta más de lo que cubre (la oferta del fee-bump, unas tres veces el costo, pasa el tope de
 * Pollar), se corta ahí, sin gastar nada, para decirlo con su acción (`red.ts`). El 25 de octubre de
 * 2026 el sello de testnet llegó a 69 XLM: el rechazo de Pollar llegaba como error genérico y tarde.
 */
describe("el costo del sello de verdad (antes de firmar o de entregarlo)", () => {
  const nombre = (e: unknown): string => (e as { name?: string }).name ?? "";

  it("con Pollar y un costo por encima del tope (69 XLM en testnet): CostoAlto, sin entregar nada", async () => {
    const entregar = vi.fn(async () => "deadbeef");
    h.wallet = pollar(entregar);
    h.seal.mockImplementation(async () => txSimulada("690000000"));
    const { pasos, error } = await sellar();
    expect(nombre(error)).toBe("CostoAlto");
    expect((error as { costoXlm: number }).costoXlm).toBeCloseTo(69, 3);
    expect(entregar).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(pasos.map(([p]) => p)).toEqual(["simulating"]);
  });

  it("justo en el umbral todavía se sella, y por encima no: 33 XLM en testnet", async () => {
    h.wallet = pollar();
    h.seal.mockImplementation(async () => txSimulada("330000000"));
    expect((await sellar()).r?.txHash).toBe("deadbeef");
    h.seal.mockImplementation(async () => txSimulada("331000000"));
    expect(nombre((await sellar()).error)).toBe("CostoAlto");
  });

  it("en mainnet el tope es otro: 0,5 XLM ya corta, 0,1 no", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    // Con el portero que paga, como en mainnet con el cobro por uso: el tope corta antes de pedir la firma.
    const f = porteroDeMentira("portero");
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    try {
      h.wallet = wallet;
      h.seal.mockImplementation(async () => txSimulada("5000000"));
      expect(nombre((await sellar(argsConPortero())).error)).toBe("CostoAlto");
      expect(firmar).not.toHaveBeenCalled();
      expect(pagosAlPortero(f)).toHaveLength(0);
      h.seal.mockImplementation(async () => txSimulada("1000000"));
      const { r, error } = await sellar(argsConPortero());
      expect(error).toBeUndefined();
      expect(r?.txHash).toBe(HASH_FIRMADA);
      expect(firmar).toHaveBeenCalledTimes(1);
      expect(pagosAlPortero(f)).toHaveLength(1);
    } finally {
      deshacer();
    }
  });

  it("en mainnet, una noche cara deja sellar un evento de empresa pagado hasta 0,9 XLM, y a nadie más", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    const f = porteroDeMentira("portero");
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    const { olvidarElEstado } = await import("../stellar/patrocinador");
    const evento = (empresa?: unknown, lugar = true) => ({ prendida: true, horas: 12, tandas: 4, premios: 50, abierto: null, usa: [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }], cortesia: 0, lugar, tope: { quedan: 9, max: 12, faltaMs: null }, ...(empresa ? { empresa } : {}) });
    const deSiempre = f.getMockImplementation() as (...a: unknown[]) => Promise<Response>;
    const contesta = (empresa?: unknown, lugar = true): void => {
      olvidarElEstado();
      f.mockImplementation(async (...a: unknown[]) => {
        const r = await deSiempre(...a);
        if (!String(a[0]).includes("/cupo")) return r;
        return responder(200, { ...((await r.json()) as object), oficial: { acceso: true, sorteos: { quedan: 1, proximoVence: null }, evento: evento(empresa, lugar) } });
      });
    };
    try {
      h.wallet = wallet;
      h.seal.mockImplementation(async () => txSimulada("8000000"));
      for (const [empresa, lugar] of [[undefined, true], [{ cierres: 4, falta: "red" }, false]] as const) {
        contesta(empresa, lugar);
        expect(nombre((await sellar(argsConPortero())).error)).toBe("CostoAlto");
      }
      expect(firmar).not.toHaveBeenCalled();
      // Con lugar para este sello, el aviso de que más tarde puede faltar red no lo frena.
      contesta({ cierres: 4, falta: "red" });
      const { r, error } = await sellar(argsConPortero());
      expect(error).toBeUndefined();
      expect(r?.txHash).toBe(HASH_FIRMADA);
      contesta({ cierres: 4 });
      h.seal.mockImplementation(async () => txSimulada("9500000"));
      expect(nombre((await sellar(argsConPortero())).error)).toBe("CostoAlto");
      expect(firmar).toHaveBeenCalledTimes(1);
    } finally {
      deshacer();
    }
  });

  it("con un costo normal no pasa nada raro: sella como siempre", async () => {
    h.wallet = pollar();
    const { pasos, r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
  });

  it("con Freighter o la cuenta de prueba el costo es de quien firma: no hay tope que corte", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    h.seal.mockImplementation(async () => txSimulada("690000000"));
    const { pasos, r, error } = await sellar();
    expect(error).toBeUndefined();
    expect(r?.raffleId).toBe(7n);
    // Antes de firmar se le muestra lo que cuesta, como siempre.
    expect(pasos.find(([p]) => p === "signing")?.[1]).toContain("XLM");
  });

  it("el costo que se mira queda anotado en el registro, sin la cuenta", async () => {
    const { leerRegistro, olvidarRegistro } = await import("../stellar/registro-red");
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    olvidarRegistro();
    h.wallet = pollar();
    h.seal.mockImplementation(async () => txSimulada("690000000"));
    await sellar();
    const e = leerRegistro()[0];
    expect(e).toMatchObject({ paso: "sellar", red: "testnet", nivel: "rojo", umbralXlm: 33 });
    expect(e?.costoXlm).toBeCloseTo(69, 3);
    expect(JSON.stringify(leerRegistro())).not.toContain(DIR);
  });
});

describe("'Sellar pagando con mi cuenta': Pollar solo firma, sin patrocinio, y se manda acá", () => {
  /** Una transacción firmada de mentira que `TransactionBuilder.fromXDR` devuelve. */
  const firmadaSinPatrocinio = { hash: () => new Uint8Array(32).fill(3), timeBounds: { maxTime: String(cierre() + 60) } };

  beforeEach(() => {
    vi.doMock("@stellar/stellar-sdk", async (orig) => {
      const real = await orig<typeof import("@stellar/stellar-sdk")>();
      return { ...real, TransactionBuilder: { ...real.TransactionBuilder, fromXDR: () => firmadaSinPatrocinio } };
    });
  });
  afterEach(() => {
    vi.doUnmock("@stellar/stellar-sdk");
  });

  const pollarConPagoPropio = (firmar = vi.fn(async () => "FIRMADA")) => ({ ...pollar(vi.fn(async () => "no-se-usa")), signUnsponsored: firmar });
  const sellarPagando = async () => {
    const { sealOnChain } = await import("./anchor");
    const pasos: [AnchorStep, string | undefined][] = [];
    try {
      const r = await sealOnChain(argsDeAhora(), (paso, detalle) => void pasos.push([paso, detalle]), { pagarConMiCuenta: true });
      return { pasos, r };
    } catch (error) {
      return { pasos, error };
    }
  };

  it("con un costo por encima del tope no corta: firma sin patrocinio y manda la misma transacción", async () => {
    const firmar = vi.fn(async () => "FIRMADA");
    const w = pollarConPagoPropio(firmar);
    h.wallet = w;
    h.seal.mockImplementation(async () => txSimulada("690000000"));
    h.send.mockImplementation(async () => ({ status: "PENDING", hash: "03".repeat(32), latestLedgerCloseTime: cierre() }));
    const { pasos, r, error } = await sellarPagando();
    expect(error).toBeUndefined();
    expect(firmar).toHaveBeenCalledTimes(1);
    expect(firmar).toHaveBeenCalledWith("AAAA");
    // No se le entregó a Pollar para que la mande (eso sería con patrocinio).
    expect((w as unknown as { signAndSubmit: ReturnType<typeof vi.fn> }).signAndSubmit).not.toHaveBeenCalled();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(r?.raffleId).toBe(7n);
    expect(r?.txHash).toBe("03".repeat(32));
    expect(pasos.map(([p]) => p)).toEqual(["simulating", "signing", "sending", "confirmed"]);
  });

  it("si Pollar no sabe firmar sin patrocinio, falla antes de mandar nada", async () => {
    h.wallet = pollar();
    const { error } = await sellarPagando();
    expect((error as Error).message).toMatch(/pollar-sin-pago-propio/);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("si Pollar devuelve un fee-bump (siguió patrocinando), no se manda", async () => {
    vi.doMock("@stellar/stellar-sdk", async (orig) => {
      const real = await orig<typeof import("@stellar/stellar-sdk")>();
      return { ...real, TransactionBuilder: { ...real.TransactionBuilder, fromXDR: () => ({ innerTransaction: {}, hash: () => new Uint8Array(32) }) } };
    });
    h.wallet = pollarConPagoPropio();
    const { error } = await sellarPagando();
    expect((error as Error).message).toMatch(/patrocino-no-se-quito/);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("si la persona paga con su cuenta y le falta saldo, el mensaje es el de siempre: cargale XLM, no 'no es por tu cuenta'", async () => {
    h.wallet = pollarConPagoPropio();
    h.send.mockImplementation(async () => ({ status: "ERROR", errorResult: { result: "tx_insufficient_balance" } }));
    const { error } = await sellarPagando();
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(error)).toBe("Tu cuenta no tiene saldo para pagar la comisión de la red. Cargale XLM y probá de nuevo.");
  });

  it("y si después paga el patrocinio (otro sello, sin 'mi cuenta'), vuelve a decir que no es por su cuenta", async () => {
    h.wallet = pollarConPagoPropio();
    h.send.mockImplementation(async () => ({ status: "ERROR", errorResult: { result: "tx_insufficient_balance" } }));
    await sellarPagando();
    h.wallet = pollar(vi.fn().mockRejectedValue(new Error("txInsufficientBalance")));
    const { sealOnChain, anchorErrorText } = await import("./anchor");
    const error = await sealOnChain(argsDeAhora(), () => undefined).catch((x: unknown) => x);
    expect(await anchorErrorText(error)).toContain("no es por tu cuenta");
  });

  it("si la red la rechaza por falta de saldo, es la red diciendo que no (no un sello incierto)", async () => {
    h.wallet = pollarConPagoPropio();
    h.send.mockImplementation(async () => ({ status: "ERROR", errorResult: { result: "txInsufficientBalance" } }));
    const { error } = await sellarPagando();
    expect(esSelloIncierto(error)).toBe(false);
    expect((error as Error).message).toMatch(/tx-REJECTED/);
  });
});

describe("más ganadores de los que admite el contrato de la red", () => {
  const simulacionFallida = (): Error =>
    new Error('Transaction simulation failed: "HostError: Error(Contract, #4)\n\nEvent log (newest first):\n   0: [Diagnostic Event] topics:[error, Error(Contract, #4)]"');

  it("si se pidieron más de 32, dice que esa red todavía admite hasta 32 (y no que sobran ganadores)", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(simulacionFallida(), "sello", 50)).toBe("Esta red todavía admite hasta 32 ganadores por sorteo. Elegí 32 o menos y probá de nuevo.");
  });

  it("con 32 o menos es el mensaje de siempre", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(simulacionFallida(), "sello", 32)).toBe("Esa cantidad de ganadores no va. Elegí menos que las personas de la lista.");
    expect(await anchorErrorText(simulacionFallida(), "sello")).toBe("Esa cantidad de ganadores no va. Elegí menos que las personas de la lista.");
  });
});

describe("lo que dice cuando la billetera no firmó lo pedido", () => {
  it.each([
    ["wallet-firmo-otra", "Tu billetera firmó con otra cuenta. Abrí en ella la cuenta con la que entraste y probá de nuevo."],
    ["wallet-sin-ventana", "Tu billetera no se abrió. Dejá que tu navegador abra ventanas y probá de nuevo."],
  ])("%s", async (dice, texto) => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(new Error(dice), "sello")).toBe(texto);
  });
});

describe("la puerta del premio: el texto del sello y el del sorteo", () => {
  const premio = (que: "puede-guardar" | "no-se-sabe"): Error => Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que });
  const claves = ["errAnchor.premioGuardado", "errAnchor.premioGuardadoSorteo", "errAnchor.premioSinSaber", "errAnchor.premioSinSaberSorteo"] as const;

  it("al sellar: la cuenta puede guardar dinero, o no se pudo comprobar", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    expect(await anchorErrorText(premio("puede-guardar"), "sello")).toBe(T.es["errAnchor.premioGuardado"]);
    expect(await anchorErrorText(premio("no-se-sabe"), "sello")).toBe(T.es["errAnchor.premioSinSaber"]);
    // Sin decir el paso, es el del sello.
    expect(await anchorErrorText(premio("puede-guardar"))).toBe(T.es["errAnchor.premioGuardado"]);
  });

  it("al sortear, con la lista ya sellada: dice que el ganador no cambia, sin el aviso de Mis sorteos", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    const guardado = await anchorErrorText(premio("puede-guardar"), "sorteo");
    const sinSaber = await anchorErrorText(premio("no-se-sabe"), "sorteo");
    expect(guardado).toBe(T.es["errAnchor.premioGuardadoSorteo"]);
    expect(sinSaber).toBe(T.es["errAnchor.premioSinSaberSorteo"]);
    for (const texto of [guardado, sinSaber]) {
      expect(texto).toContain("El ganador no cambia");
      expect(texto).not.toContain(T.es.sorteoMasTarde as string);
    }
    // El de guardado dice que se puede probar de nuevo, y nombra el comprobante como la otra salida (issue 588).
    expect(guardado).toContain("Probá de nuevo");
    expect(guardado).toContain("comprobante");
    expect(guardado).not.toContain(T.es.vFinish as string);
  });

  it("los cuatro textos existen en los dos idiomas y ninguno dice hash, firma ni wallet", async () => {
    const { T } = await import("../i18n");
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}: ${clave}`).toBe("string");
        expect(texto as string).not.toMatch(/\bhash|\bfirmas?\b|\bsignatures?\b|\bXDR|drand|\bRPC\b/i);
        if (l === "es") expect(texto as string).not.toMatch(/\bwallet\b/i);
      }
    }
    expect(T.en["errAnchor.premioGuardadoSorteo"]).toContain("The winner stays the same");
  });

  it("no es un sello que no se grabó: no se reintenta con otra ronda", async () => {
    const { selloSinGrabar } = await import("./anchor");
    expect(selloSinGrabar(premio("puede-guardar"))).toBe(false);
    expect(selloSinGrabar(premio("no-se-sabe"))).toBe(false);
  });
});

describe("el voto por contenido que no votó: el texto del sello y el del sorteo", () => {
  const negativa = new Error("tinkazo-cofirma-distinta");
  const tope = new Error("tinkazo-cofirma-distinta-tope");
  const claves = ["errAnchor.cofirmaDistinta", "errAnchor.cofirmaDistintaSorteo", "cofirmaOtraVez", "cofirmaEscribinos"] as const;

  it("al sellar, la primera vez: lo que pasó y probar una vez más", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    expect(await anchorErrorText(negativa, "sello")).toBe(`${T.es["errAnchor.cofirmaDistinta"]} ${T.es.cofirmaOtraVez}`);
  });

  it("al sellar, con el tope de la pestaña: lo que pasó y escribir, sin invitar a probar de nuevo", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    const texto = await anchorErrorText(tope, "sello");
    expect(texto).toBe(`${T.es["errAnchor.cofirmaDistinta"]} ${T.es.cofirmaEscribinos}`);
    expect(texto).not.toContain(T.es.cofirmaOtraVez as string);
  });

  it("al sortear, la primera vez: el ganador no cambia y probar una vez más", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    expect(await anchorErrorText(negativa, "sorteo")).toBe(`${T.es["errAnchor.cofirmaDistintaSorteo"]} ${T.es.cofirmaOtraVez}`);
  });

  it("al sortear, con el tope: el ganador no cambia y escribir", async () => {
    h.wallet = pollar();
    const { anchorErrorText } = await import("./anchor");
    const { T } = await import("../i18n");
    expect(await anchorErrorText(tope, "sorteo")).toBe(`${T.es["errAnchor.cofirmaDistintaSorteo"]} ${T.es.cofirmaEscribinos}`);
  });

  it("los cuatro textos existen en los dos idiomas, con una sola oración cada uno", async () => {
    const { T } = await import("../i18n");
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}: ${clave}`).toBe("string");
        expect((texto as string).split(/(?<=[.:!?])\s+/).filter(Boolean), `${l}: ${clave}`).toHaveLength(1);
      }
    }
  });

  it("ninguno trae punto y coma, comillas angulares, raya larga, punto medio ni signos de exclamación", async () => {
    const { T } = await import("../i18n");
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) expect(T[l][clave] as string, `${l}: ${clave}`).not.toMatch(/[;«»—·!¡]/);
    }
  });

  it("ninguno dice hash, firma, red, co-firma, XDR ni contrato", async () => {
    const { T } = await import("../i18n");
    const tecnicas = /\bhash|\bfirmas?\b|\bsignatures?\b|\bred\b|\bnetwork\b|co-?firma|co-?sign|\bXDR|contrato|contract/i;
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) expect(T[l][clave] as string, `${l}: ${clave}`).not.toMatch(tecnicas);
    }
  });

  it("solo el sello y el sorteo arman la variante: la clave que se cuenta sigue siendo cofirmaDistinta", async () => {
    const { errorKey } = await import("../stellar/errores");
    expect(errorKey(negativa)).toBe("cofirmaDistinta");
    expect(errorKey(tope)).toBe("cofirmaDistinta");
  });
});

describe("si el sorteo pudo llegar a la red (entregado)", () => {
  /** Lo que anota el envío en el error (`anotarEntrega`): `grabar-sorteo.ts` marca el sorteo solo si no es `false`. */
  const entregado = (e: unknown): unknown => (e && typeof e === "object" ? (e as { entregado?: unknown }).entregado : undefined);
  /** Una wallet que firma acá y envía el SDK: no es de Pollar. */
  const otra = () => ({ kind: "external", address: DIR, signTransaction: vi.fn() });

  it("la simulación que falla no mandó nada", async () => {
    h.wallet = otra();
    h.draw.mockRejectedValue(new Error("HostError: Error(Contract, #8)"));
    const { error } = await sortear();
    expect(entregado(error)).toBe(false);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("la persona cancela la firma en su billetera: no se mandó nada, aunque se vio el paso de firmar", async () => {
    h.wallet = otra();
    const tx = txSimulada();
    tx.sign.mockRejectedValue(new Error("User declined access"));
    h.draw.mockImplementation(async () => tx);
    const { error, pasos } = await sortear();
    expect(pasos.map(([p]) => p)).toContain("signing");
    expect(entregado(error)).toBe(false);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("la red la rechaza al recibirla: no quedó nada", async () => {
    h.wallet = otra();
    h.send.mockResolvedValue({ status: "ERROR", hash: HASH_FIRMADA, errorResult: { fee_charged: "100", result: "tx_bad_seq", ext: "v0" } });
    const { error } = await sortear();
    expect((error as Error).message).toBe("tx-REJECTED tx_bad_seq");
    expect(entregado(error)).toBe(false);
  });

  it("entró a un ledger y falló: llegó", async () => {
    h.wallet = otra();
    h.getTx.mockResolvedValue({ status: "FAILED", latestLedgerCloseTime: cierre() });
    const { error } = await sortear();
    expect((error as Error).message).toBe("tx-FAILED");
    expect(entregado(error)).toBe(true);
  });

  describe("en la red principal, con una cuenta de Pollar", () => {
    beforeEach(() => {
      h.red.name = "mainnet";
      h.red.friendbotUrl = null;
    });

    it("el portero contesta 429 al recibir la transacción firmada, después de los pasos de firmar y mandar: no quedó nada", async () => {
      const f = porteroDeMentira("portero", () => responder(429, { motivo: "cupo-cuenta", que: "sorteos", liberaEn: Date.UTC(2026, 11, 1), max: 40 }));
      const { wallet, deshacer } = pollarParaElPortero();
      try {
        await import("@stellar/stellar-sdk");
        h.wallet = wallet;
        const { error, pasos } = await sortear();
        expect(error).toMatchObject({ name: "ErrorPortero", motivo: "cupo-cuenta", que: "sorteos" });
        expect(pasos.map(([p]) => p)).toEqual(expect.arrayContaining(["signing", "sending"]));
        expect(pagosAlPortero(f)).toHaveLength(1);
        expect(entregado(error)).toBe(false);
      } finally {
        deshacer();
      }
    });

    it("la firma sin patrocinio que no se aprueba: no se le entregó nada al portero", async () => {
      const f = porteroDeMentira("portero");
      const { wallet, deshacer } = pollarParaElPortero(
        vi.fn(async (_xdr: string): Promise<string> => {
          throw new Error("User rejected the request");
        }),
      );
      try {
        await import("@stellar/stellar-sdk");
        h.wallet = wallet;
        const { error } = await sortear();
        expect(pagosAlPortero(f)).toHaveLength(0);
        expect(entregado(error)).toBe(false);
      } finally {
        deshacer();
      }
    });

    it("Pollar firma y manda de una vez y se corta: pudo llegar", async () => {
      porteroDeMentira("pollar");
      h.wallet = pollar(
        vi.fn(async (): Promise<string> => {
          throw new TypeError("Failed to fetch");
        }),
      );
      const { error } = await sortear();
      expect(entregado(error)).toBe(true);
    });

    it("Pollar firma y manda de una vez y contesta que no hay saldo: no salió", async () => {
      porteroDeMentira("pollar");
      h.wallet = pollar(
        vi.fn(async (): Promise<string> => {
          throw sinSaldo();
        }),
      );
      const { error } = await sortear();
      expect((error as Error).message).toContain("txInsufficientBalance");
      expect(entregado(error)).toBe(false);
    });
  });

  describe("con la red que se corta después de mandar", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
    afterEach(() => vi.useRealTimers());

    it("sin respuesta de la red después de mandar: pudo llegar", async () => {
      h.wallet = otra();
      h.send.mockRejectedValue(new TypeError("Load failed"));
      h.getTx.mockRejectedValue(new TypeError("Load failed"));
      let listo = false;
      const corrida = sortear();
      void corrida.then(() => (listo = true));
      await correrElReloj(() => listo, 120_000);
      const { error } = await corrida;
      expect((error as Error).message).toBe("sin-confirmar");
      expect(entregado(error)).toBe(true);
    });
  });
});

describe("el reloj del aparato corrido (issue 529)", () => {
  const ahora = (): number => Date.now() / 1000;
  /** El aparato difiere `s` segundos de la red (positivo, atrasado): se anota como lo hace el chequeo de antes de sellar. */
  async function relojCorrido(s: number): Promise<void> {
    const { anotarLaHora } = await import("../stellar/hora-de-la-red");
    await anotarLaHora(ahora() + s - 3, { numero: async () => s });
  }
  /** Los argumentos del sello con la ronda que elige `freeze.ts`: con la hora de la red. */
  const argsEnLaRed = (s: number) => ({ ...argsDeAhora(), round: targetRound(ahora() + s, MARGEN_CON_PORTERO_S) });
  /** La transacción que arma y simula el SDK de verdad, con su vencimiento contado desde el reloj del aparato. */
  async function txDeVerdad(timeoutInSeconds: number) {
    const { Account, Address, Networks, Operation, SorobanDataBuilder, TransactionBuilder } = await import("@stellar/stellar-sdk");
    const built = new TransactionBuilder(new Account(DIR, "7"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.invokeContractFunction({ contract: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM", function: "seal", args: [new Address(DIR).toScVal()] }))
      .setSorobanData(new SorobanDataBuilder().setResourceFee("64099").build())
      .setTimeout(timeoutInSeconds)
      .build();
    return {
      built,
      simulationData: {},
      signed: undefined,
      sign: vi.fn(),
      toXDR(): string {
        return this.built.toEnvelope().toXdr("base64");
      },
    };
  }
  async function leer(xdr: string) {
    const { Networks, TransactionBuilder } = await import("@stellar/stellar-sdk");
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    return tx as unknown as { fee: string; sequence: string; timeBounds: { maxTime: string }; operations: unknown[]; toEnvelope(): { value: { tx: { ext: { type: string } } } } };
  }

  it.each([20, 300, 3 * 3600, 2 * 365 * 86_400])("atrasado %i segundos: el sello se arma, y vence en la hora de la red", async (s) => {
    h.wallet = pollar();
    await relojCorrido(s);
    const args = argsEnLaRed(s);
    const { r, error } = await sellar(args);
    expect(error).toBeUndefined();
    expect(r?.txHash).toBe("deadbeef");
    const { timeoutInSeconds } = h.seal.mock.calls[0]?.[1] as { timeoutInSeconds: number };
    // El SDK le suma el reloj del aparato.
    expect(Math.abs(ahora() + timeoutInSeconds - (roundTime(args.round) - 15))).toBeLessThanOrEqual(3);
  });

  it.each([300, 3 * 3600, 2 * 365 * 86_400])("adelantado %i segundos: lo que se entrega vence en la hora de la red, con la misma comisión", async (s) => {
    const entregado = vi.fn(async () => "deadbeef");
    h.wallet = pollar(entregado);
    h.seal.mockImplementation(async (_a: unknown, o: { timeoutInSeconds: number }) => txDeVerdad(o.timeoutInSeconds));
    await relojCorrido(-s);
    const args = argsEnLaRed(-s);
    const antes = await leer((await txDeVerdad(60)).toXDR());
    const { error } = await sellar(args);
    expect(error).toBeUndefined();
    const tx = await leer(String((entregado.mock.calls[0] as unknown[])[0]));
    expect(Number(tx.timeBounds.maxTime)).toBe(roundTime(args.round) - 15);
    expect(tx.fee).toBe(antes.fee);
    expect(tx.sequence).toBe(antes.sequence);
    expect(tx.operations).toEqual(antes.operations);
    expect(tx.toEnvelope().value.tx.ext).toEqual(antes.toEnvelope().value.tx.ext);
  });

  it("una ronda elegida con el reloj atrasado se frena antes de armar nada", async () => {
    h.wallet = pollar();
    await relojCorrido(300);
    const { error } = await sellar(argsDeAhora());
    expect(selloSinGrabar(error)).toBe(true);
    expect(h.seal).not.toHaveBeenCalled();
  });

  it("el sorteo vale un minuto de la red, aunque el aparato atrase cinco", async () => {
    h.wallet = pollar();
    h.getTx.mockImplementation(async () => resultadoDelSorteo());
    await relojCorrido(300);
    const { error } = await sortear();
    expect(error).toBeUndefined();
    const { timeoutInSeconds } = h.draw.mock.calls[0]?.[1] as { timeoutInSeconds: number };
    expect(Math.abs(timeoutInSeconds - 360)).toBeLessThanOrEqual(2);
  });

  it("si la hora de la red no se pudo leer y la ronda quedó cerca, dice que se revise la hora", async () => {
    h.wallet = pollar();
    const cerca = new Error("la ronda quedó cerca antes de mandar el sello (faltan 0 s): Error(Contract, #5)");
    const { anchorErrorText } = await import("./anchor");
    // `setLang` también escribe en la página: alcanza con lo que toca.
    vi.stubGlobal("document", { documentElement: { lang: "", dataset: {} }, title: "", dispatchEvent: () => true, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] });
    const { setLang } = await import("../i18n");
    expect(await anchorErrorText(cerca, "sello")).toBe("No se pudo sellar. Revisá que la hora de tu celular o tu compu esté bien y tocá Sellar otra vez.");
    setLang("en");
    expect(await anchorErrorText(cerca, "sello")).toBe("We couldn't seal your list. Check that the time on your phone or computer is right, then tap Seal again.");
    setLang("es");
    // Con la hora sabida, la causa es otra: el mensaje de siempre.
    await relojCorrido(0);
    expect(await anchorErrorText(cerca, "sello")).toBe("El sello tardó más de lo previsto. Tocá Sellar otra vez.");
  });
});

describe("el sorteo que se frena antes de la firma: después de la última espera de la red, no antes", () => {
  const entregado = (e: unknown): unknown => (e && typeof e === "object" ? (e as { entregado?: unknown }).entregado : undefined);
  beforeEach(() => h.getTx.mockImplementation(async () => resultadoDelSorteo()));

  /** Deja seguir la primera vez y frena desde la segunda: el sorteo siguiente arrancó mientras se esperaba a la red. */
  function frenaDesdeLaSegunda(frenado: Error) {
    let veces = 0;
    return vi.fn((): void => {
      veces++;
      if (veces > 1) throw frenado;
    });
  }

  it("en la red principal, con el portero: si arranca otro sorteo mientras se mira el acceso, no se pide la firma", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    const f = porteroDeMentira("portero");
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    try {
      await import("@stellar/stellar-sdk");
      h.wallet = wallet;
      const { drawOnChain } = await import("./anchor");
      const frenado = new Error("frenado");
      const antesDeFirmar = frenaDesdeLaSegunda(frenado);
      const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
      expect(error).toBe(frenado);
      expect(antesDeFirmar.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(firmar).not.toHaveBeenCalled();
      expect(pagosAlPortero(f)).toHaveLength(0);
      expect(entregado(error)).toBe(false);
    } finally {
      deshacer();
    }
  });

  it("con Pollar que firma y manda de una vez: si arranca otro sorteo mientras se elige quién paga, no se le pide nada", async () => {
    const enviar = vi.fn(async () => "cafe");
    h.wallet = pollar(enviar);
    const { drawOnChain } = await import("./anchor");
    const frenado = new Error("frenado");
    const antesDeFirmar = frenaDesdeLaSegunda(frenado);
    const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(enviar).not.toHaveBeenCalled();
    expect(entregado(error)).toBe(false);
  });

  it("con la billetera propia: si arranca otro sorteo mientras se prepara el envío, no se abre la billetera", async () => {
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const tx = txSimulada();
    h.draw.mockImplementation(async () => tx);
    const { drawOnChain } = await import("./anchor");
    const frenado = new Error("frenado");
    const antesDeFirmar = frenaDesdeLaSegunda(frenado);
    const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(tx.sign).not.toHaveBeenCalled();
    expect(entregado(error)).toBe(false);
  });

  it("con la billetera propia: si arranca otro sorteo con su ventana ya abierta y la persona lo aprueba, se manda y no se le pide otra vez", async () => {
    const { antesDeFirmar, arranca } = frenaSiArranco(new Error("frenado"));
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    const tx = txSimulada();
    const firmar = tx.sign;
    const sign = vi.fn(async (...a: unknown[]) => {
      arranca();
      await (firmar as (...x: unknown[]) => Promise<void>)(...a);
    });
    h.draw.mockImplementation(async () => Object.assign(tx, { sign }));
    const { drawOnChain } = await import("./anchor");
    // Lo aprobado no abre nada más: mandarlo es callado. Tirarlo obligaría a la persona a aprobar dos veces lo mismo.
    const r = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar });
    expect(r.txHash).toBe(HASH_FIRMADA);
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it("con la billetera propia que firma por el kit: si arranca otro sorteo mientras la billetera espera lo suyo, no se abre", async () => {
    const frenado = new Error("frenado");
    const { antesDeFirmar, arranca } = frenaSiArranco(frenado);
    const abrio = vi.fn();
    const signTransaction = vi.fn(async (xdr: string, opts?: { networkPassphrase?: string; address?: string; justoAntesDeAbrir?: () => void }) => {
      for (let i = 0; i < 3; i++) await Promise.resolve();
      arranca();
      opts?.justoAntesDeAbrir?.();
      abrio();
      return { signedTxXdr: xdr };
    });
    h.wallet = { kind: "external", address: DIR, signTransaction };
    const tx = txSimulada();
    // Como el SDK: `tx.sign(opts)` usa la billetera que recibe en `opts` (o la del cliente).
    const sign = vi.fn(async (opts?: { signTransaction?: typeof signTransaction }) => {
      await (opts?.signTransaction ?? signTransaction)("AAAA", { networkPassphrase: "Test SDF Network ; September 2015" });
      tx.signed = { hash: () => new Uint8Array(32).fill(2), timeBounds: { maxTime: String(cierre() + 60) } };
    });
    h.draw.mockImplementation(async () => Object.assign(tx, { sign }));
    const { drawOnChain } = await import("./anchor");
    const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(abrio).not.toHaveBeenCalled();
    expect(entregado(error)).toBe(false);
  });

  it("con la billetera propia que firma por el kit: si arranca otro sorteo con su ventana ya abierta y la persona aprueba, se manda y no se le pide otra vez", async () => {
    const { antesDeFirmar, arranca } = frenaSiArranco(new Error("frenado"));
    const signTransaction = vi.fn(async (xdr: string, opts?: { justoAntesDeAbrir?: () => void }) => {
      opts?.justoAntesDeAbrir?.();
      // La ventana ya está abierta: el sorteo siguiente arranca mientras la persona la mira, y aprueba.
      await Promise.resolve();
      arranca();
      return { signedTxXdr: xdr };
    });
    h.wallet = { kind: "external", address: DIR, signTransaction };
    const tx = txSimulada();
    const firmar = tx.sign;
    const sign = vi.fn(async (opts?: { signTransaction?: typeof signTransaction }) => {
      await (opts?.signTransaction ?? signTransaction)("AAAA");
      await (firmar as () => Promise<void>)();
    });
    h.draw.mockImplementation(async () => Object.assign(tx, { sign }));
    const { drawOnChain } = await import("./anchor");
    const r = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar });
    expect(r.txHash).toBe(HASH_FIRMADA);
    expect(signTransaction).toHaveBeenCalledTimes(1);
    expect(signTransaction.mock.calls[0]?.[1]?.justoAntesDeAbrir).toBeTypeOf("function");
  });

  it("con la billetera propia que firma por el kit: si la cuenta cambia después de armar el sorteo, firma la que lo armó y no la de ahora", async () => {
    const laDeAhora = vi.fn();
    const laQueArmo = vi.fn(async (xdr: string) => ({ signedTxXdr: xdr }));
    h.wallet = { kind: "external", address: DIR, signTransaction: laQueArmo };
    const tx = txSimulada();
    const firmar = tx.sign;
    const sign = vi.fn(async (opts?: { signTransaction?: typeof laQueArmo }) => {
      await (opts?.signTransaction ?? laQueArmo)("AAAA");
      await (firmar as () => Promise<void>)();
    });
    h.draw.mockImplementation(async () => {
      h.wallet = { kind: "external", address: `G${"B".repeat(55)}`, signTransaction: laDeAhora };
      return Object.assign(tx, { sign, options: { publicKey: DIR } });
    });
    const { drawOnChain } = await import("./anchor");
    const antesDeFirmar = vi.fn();
    await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar });
    expect(laDeAhora).not.toHaveBeenCalled();
    expect(laQueArmo).toHaveBeenCalledTimes(1);
  });

  it("si la cuenta cambió después de armar y arrancó otro sorteo, tampoco se abre la que lo armó", async () => {
    const frenado = new Error("frenado");
    const { antesDeFirmar, arranca } = frenaSiArranco(frenado);
    const tx = txSimulada();
    h.wallet = { kind: "external", address: DIR, signTransaction: vi.fn() };
    h.draw.mockImplementation(async () => {
      h.wallet = {
        kind: "external",
        signTransaction: vi.fn(),
        // Lo último que se mira antes de firmar es de quién es la billetera: ahí arranca el otro sorteo.
        get address() {
          arranca();
          return `G${"B".repeat(55)}`;
        },
      };
      return Object.assign(tx, { options: { publicKey: DIR } });
    });
    const { drawOnChain } = await import("./anchor");
    const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(tx.sign).not.toHaveBeenCalled();
    expect(entregado(error)).toBe(false);
  });

  /**
   * Una billetera que tarda en su propia espera (armar lo suyo, leer la red): en ese rato arranca el sorteo siguiente
   * (`arranca`), y recién después mira lo que le pasó quien graba justo antes de abrir, y abre.
   */
  function billeteraQueTarda(arranca: () => void) {
    const abrio = vi.fn();
    const esperar = async (justo?: () => void): Promise<void> => {
      for (let i = 0; i < 3; i++) await Promise.resolve();
      arranca();
      justo?.();
      abrio();
    };
    const signAndSubmit = vi.fn(async (_xdr: string, _antes?: () => void, justo?: () => void) => {
      await esperar(justo);
      return "deadbeef";
    });
    const signUnsponsored = vi.fn(async (_xdr: string, justo?: () => void) => {
      await esperar(justo);
      return "FIRMADA";
    });
    return { abrio, signAndSubmit, signUnsponsored };
  }

  /** Frena desde que arrancó el sorteo siguiente. */
  function frenaSiArranco(frenado: Error) {
    const estado = { arranco: false };
    const antesDeFirmar = vi.fn((): void => {
      if (estado.arranco) throw frenado;
    });
    return { antesDeFirmar, arranca: () => void (estado.arranco = true) };
  }

  it("con Pollar que firma y manda de una vez: si arranca otro sorteo mientras la billetera espera lo suyo, no se abre", async () => {
    const frenado = new Error("frenado");
    const { antesDeFirmar, arranca } = frenaSiArranco(frenado);
    const b = billeteraQueTarda(arranca);
    h.wallet = { ...pollar(), signAndSubmit: b.signAndSubmit };
    const { drawOnChain } = await import("./anchor");
    const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
    expect(error).toBe(frenado);
    expect(b.abrio).not.toHaveBeenCalled();
    expect(entregado(error)).toBe(false);
  });

  it("en la red principal, con el portero: si arranca otro sorteo mientras la billetera espera lo suyo, no se abre ni se paga", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    const f = porteroDeMentira("portero");
    const frenado = new Error("frenado");
    const { antesDeFirmar, arranca } = frenaSiArranco(frenado);
    const b = billeteraQueTarda(arranca);
    const { wallet, deshacer } = pollarParaElPortero(b.signUnsponsored);
    try {
      await import("@stellar/stellar-sdk");
      h.wallet = wallet;
      const { drawOnChain } = await import("./anchor");
      const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar }).catch((e: unknown) => e);
      expect(error).toBe(frenado);
      expect(b.abrio).not.toHaveBeenCalled();
      expect(pagosAlPortero(f)).toHaveLength(0);
      expect(entregado(error)).toBe(false);
    } finally {
      deshacer();
    }
  });

  it("pagando con la cuenta propia: si arranca otro sorteo mientras la billetera espera lo suyo, no se abre", async () => {
    const frenado = new Error("frenado");
    const { antesDeFirmar, arranca } = frenaSiArranco(frenado);
    const b = billeteraQueTarda(arranca);
    const { wallet, deshacer } = pollarParaElPortero(b.signUnsponsored);
    try {
      await import("@stellar/stellar-sdk");
      h.wallet = wallet;
      const { drawOnChain } = await import("./anchor");
      const error = await drawOnChain(5n, new Uint8Array(96), () => undefined, { antesDeFirmar, pagarConMiCuenta: true }).catch((e: unknown) => e);
      expect(error).toBe(frenado);
      expect(b.signUnsponsored).toHaveBeenCalledTimes(1);
      expect(b.abrio).not.toHaveBeenCalled();
      expect(entregado(error)).toBe(false);
    } finally {
      deshacer();
    }
  });

  it("el sello no cambia: sin quien lo frene, se firma como siempre", async () => {
    h.wallet = pollar();
    h.getTx.mockImplementation(async () => entro(nativeToScVal(7n, { type: "u64" })));
    const { r } = await sellar();
    expect(r?.txHash).toBe("deadbeef");
  });
});

describe("la ayuda con los fondos no sale encima del sorteo siguiente", () => {
  // Con Guardarlo ahora en el aviso del sorteo de antes, la carga del grifo y sus esperas pueden durar varios segundos: en ese
  // rato la persona puede tocar Sellar o Sortear. La caja de fondos y su línea no salen encima (docs/ux.md, principio 9).
  beforeEach(() => h.getTx.mockImplementation(async () => resultadoDelSorteo()));

  /** Quien graba frena desde que arrancó el sorteo siguiente (`arranca`). */
  function frenaSiArranco() {
    const frenado = new Error("frenado");
    const estado = { arranco: false };
    const antesDeFirmar = vi.fn((): void => {
      if (estado.arranco) throw frenado;
    });
    return { frenado, antesDeFirmar, arranca: () => void (estado.arranco = true) };
  }

  async function sortearCon(antesDeFirmar: () => void): Promise<{ pasos: AnchorStep[]; error: unknown }> {
    const { drawOnChain } = await import("./anchor");
    const pasos: AnchorStep[] = [];
    const error = await drawOnChain(5n, new Uint8Array(96), (p) => void pasos.push(p), { antesDeFirmar }).then(
      () => null,
      (e: unknown) => e,
    );
    return { pasos, error };
  }

  it("si falta saldo y mientras se mandaba arrancó otro sorteo, no carga la cuenta, no dice que la prepara ni saca la caja", async () => {
    const { frenado, antesDeFirmar, arranca } = frenaSiArranco();
    h.wallet = pollar(
      vi.fn(async () => {
        arranca();
        throw sinSaldo();
      }),
    );
    const { pasos, error } = await sortearCon(antesDeFirmar);
    expect(error).toBe(frenado);
    expect(h.fundWithFriendbot).not.toHaveBeenCalled();
    expect(pasos).not.toContain("funding");
    expect(eventos).toEqual([]);
  });

  it("si el grifo no contesta y en ese rato arrancó otro sorteo, no saca la caja de fondos", async () => {
    const { frenado, antesDeFirmar, arranca } = frenaSiArranco();
    const enviar = vi.fn().mockRejectedValue(sinSaldo());
    h.wallet = pollar(enviar);
    h.fundWithFriendbot.mockImplementation(async () => {
      arranca();
      throw new Error("friendbot-failed");
    });
    const { error } = await sortearCon(antesDeFirmar);
    expect(error).toBe(frenado);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual([]);
  });

  it("si después de cargar sigue sin saldo y en ese rato arrancó otro sorteo, no saca la caja de fondos", async () => {
    const { frenado, antesDeFirmar, arranca } = frenaSiArranco();
    const enviar = vi
      .fn()
      .mockRejectedValueOnce(sinSaldo())
      .mockImplementationOnce(async () => {
        arranca();
        throw sinSaldo();
      });
    h.wallet = pollar(enviar);
    const { error } = await sortearCon(antesDeFirmar);
    expect(error).toBe(frenado);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(h.fundWithFriendbot).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual([]);
  });

  it("sin otro sorteo, la caja de fondos sale como siempre", async () => {
    h.fundWithFriendbot.mockRejectedValue(new Error("friendbot-failed"));
    h.wallet = pollar(vi.fn().mockRejectedValue(sinSaldo()));
    const { error } = await sortearCon(vi.fn());
    expect((error as Error).message).toContain("txInsufficientBalance");
    expect(eventos).toEqual(["tinkazo:sin-fondos"]);
  });
});

/* ---------------------------------------------- la red de prueba llena (#716) */

/**
 * Cuando el estado de la red de prueba pasa su objetivo, el sello sube de unos centavos a más de 1 XLM. En Prueba, con una
 * cuenta de Google, paga el portero, que paga hasta 1 XLM por transacción. El sello no puede llegar a él para oír que no:
 * se corta antes de firmar, con el costo alto y su salida. Y si igual llega su no (el costo subió entre la simulación y la
 * entrega), es costo alto también, nunca "el registro estaba ocupado". En Oficial, nada cambia.
 */
describe("la red de prueba llena, con el portero de Prueba (#716)", () => {
  const nombre = (e: unknown): string => (e as { name?: string }).name ?? "";
  const caro = () => responder(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" });

  /** El portero de Prueba de mentira: `/cupo` dice quién rige y el pago contesta lo que se le pide. */
  function porteroDePrueba(rige: "pollar" | "portero", pago: () => Response = () => responder(200, { hash: HASH_FIRMADA, status: "PENDING", quedan: 19, quedanSorteos: 39 })) {
    vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", PORTERO);
    const cupo =
      rige === "pollar"
        ? { red: "testnet", rige: "pollar", prendido: false, motivo: "pollar" }
        : { red: "testnet", rige: "portero", prendido: true, sellos: { usados: 1, max: 20, quedan: 19 }, sorteos: { usados: 1, max: 40, quedan: 39 }, liberaEn: Date.UTC(2026, 11, 1) };
    const f = vi.fn(async (u: string) => (String(u).includes("/cupo") ? responder(200, cupo) : pago()));
    vi.stubGlobal("fetch", f);
    return f;
  }

  it("con el sello por encima del tope del portero: CostoAlto antes de firmar, sin pedirle nada al portero", async () => {
    const f = porteroDePrueba("portero");
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    try {
      h.wallet = wallet;
      for (const fee of ["12000000", "200000000"]) {
        h.seal.mockImplementation(async () => txSimulada(fee));
        const { error } = await sellar(argsConPortero());
        expect(nombre(error)).toBe("CostoAlto");
      }
      expect(firmar).not.toHaveBeenCalled();
      expect(pagosAlPortero(f)).toHaveLength(0);
    } finally {
      deshacer();
    }
  });

  it("por debajo del tope del portero se sella por él, como siempre", async () => {
    const f = porteroDePrueba("portero");
    const { wallet, firmar, deshacer } = pollarParaElPortero();
    try {
      h.wallet = wallet;
      h.seal.mockImplementation(async () => txSimulada("8500000"));
      const { r, error } = await sellar(argsConPortero());
      expect(error).toBeUndefined();
      expect(r?.txHash).toBe(HASH_FIRMADA);
      expect(firmar).toHaveBeenCalledTimes(1);
      expect(pagosAlPortero(f)).toHaveLength(1);
    } finally {
      deshacer();
    }
  });

  it("si el portero igual dice que cuesta demasiado, es costo alto con su salida, no la red ocupada", async () => {
    porteroDePrueba("portero", caro);
    const { wallet, deshacer } = pollarParaElPortero();
    try {
      h.wallet = wallet;
      const { error } = await sellar(argsConPortero());
      expect(nombre(error)).toBe("CostoAlto");
      expect((error as { costoXlm: number }).costoXlm).toBeGreaterThanOrEqual(0.9);
    } finally {
      deshacer();
    }
  });

  it("si paga Pollar, hasta 33 XLM se sella como siempre", async () => {
    porteroDePrueba("pollar");
    h.wallet = pollar();
    h.seal.mockImplementation(async () => txSimulada("120000000"));
    const { r, error } = await sellar();
    expect(error).toBeUndefined();
    expect(r?.txHash).toBe("deadbeef");
  });

  it("en Oficial el no del portero por costo sigue como siempre: no se vuelve costo alto", async () => {
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    porteroDeMentira("portero", caro);
    const { wallet, deshacer } = pollarParaElPortero();
    try {
      h.wallet = wallet;
      h.seal.mockImplementation(async () => txSimulada("1000000"));
      const { error } = await sellar(argsConPortero());
      expect(nombre(error)).toBe("ErrorPortero");
    } finally {
      deshacer();
    }
  });

  it("en Oficial el sello no le pregunta al portero por su tope, que no tiene: con Prueba, sí", async () => {
    const consultar = vi.fn(async (_g: string) => ({ rige: "portero" }));
    h.wallet = pollar();
    h.red.name = "mainnet";
    h.red.friendbotUrl = null;
    const oficial = await import("./anchor");
    expect(await oficial.conElTopeDelPorteroAlSellar(true, {}, consultar)).toBe(false);
    expect(consultar).not.toHaveBeenCalled();
    vi.resetModules();
    h.red.name = "testnet";
    const prueba = await import("./anchor");
    expect(await prueba.conElTopeDelPorteroAlSellar(true, {}, consultar)).toBe(true);
    expect(consultar).toHaveBeenCalledTimes(1);
    // Quien paga con su cuenta no pasa por el portero: no se pregunta.
    expect(await prueba.conElTopeDelPorteroAlSellar(false, {}, consultar)).toBe(false);
    expect(consultar).toHaveBeenCalledTimes(1);
  });
});
