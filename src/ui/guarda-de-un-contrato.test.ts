// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextoDeLaLlave } from "../llave/modulo";
import { ElSorteoEsDeUnEvento, claveDelSorteo } from "../sorteo-clave";
import { app, type Frozen } from "../state";

/**
 * Un sorteo, un contrato (issue 763): las tres puertas hacia el contrato v2 (sellar, grabar y sellar con la llave) cortan antes de
 * armar, de firmar y de pedir nada si lo que se les pide es la tanda de la v3 que está en la pantalla. Un sorteo de la v2 sigue
 * como siempre, también uno anterior que se termina de sellar o de guardar con una tanda a la vista.
 */
const h = vi.hoisted(() => ({ cliente: vi.fn(), leido: vi.fn() }));
vi.mock("../stellar/contract", async (orig) => ({
  ...(await orig<typeof import("../stellar/contract")>()),
  getClient: async () => {
    h.cliente();
    // Leer lo grabado no pide firma ni manda nada. Armar un sello o un sorteo es lo que no puede pasar.
    return {
      get_draw: async () => ({ result: h.leido() }),
      seal: async () => {
        throw new Error("se armó un sello");
      },
      draw: async () => {
        throw new Error("se armó un sorteo");
      },
    };
  },
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ kind: "guest", address: "GAAA" }) }));

const comun = { names: ["Ana", "Beto"], listHash: "ab".repeat(32), ts: 1, at: "", prize: "", round: 100 };
const DE_LA_V2: Frozen = { ...comun, raffleId: 7n };
const DE_LA_V3: Frozen = { ...comun, v3: { evento: "cd".repeat(32), tanda: 1, sala: 100_001n, cantidad: 2, afuera: [], premios: 1, suplentes: 0 } };

const HUELLA_DE_LA_TANDA = DE_LA_V3.listHash;
const OTRA_HUELLA = "12".repeat(32);

/** Un sorteo de la v2 jugado y sin guardar, con un número de verdad. */
const PEDIDO = { round: 100, signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac", esperados: [0] };

const intento = (p: Promise<unknown>): Promise<unknown> => p.then(() => null, (e: unknown) => e);
const sellar = async (huella: string): Promise<unknown> => {
  const { sealOnChain } = await import("./anchor");
  const { hexToBytes, targetRound } = await import("../protocol/quicknet");
  return intento(sealOnChain({ organizer: "GAAA", listHash: hexToBytes(huella), count: 2, numWinners: 1, round: targetRound(Date.now() / 1000, 90), meta: "" }, () => undefined));
};
const grabar = async (numero: bigint): Promise<unknown> => intento((await import("./anchor")).drawOnChain(numero, new Uint8Array(96), () => undefined));
/** El toque de sellar con la llave en un aparato sin preparar: no hay nada que desbloquear, y contesta null. Si contesta, en qué queda. */
const conLaLlave = async (huellaHex: string): Promise<unknown> => {
  const { crearLlaveDeLaPagina } = await import("../llave/pagina");
  const { REDES_DE_LLAVE } = await import("../llave/redes");
  const deMentira = (en: Map<string, string>) => ({ getItem: (k: string) => en.get(k) ?? null, setItem: (k: string, v: string) => void en.set(k, v), removeItem: (k: string) => void en.delete(k) });
  const guardado = new Map<string, string>();
  const nada = async (): Promise<never> => Promise.reject(new Error("no se pide nada"));
  const ctx = { fila: REDES_DE_LLAVE.testnet, rp: { rpId: "sitio.example.org", origenes: ["https://sitio.example.org"] }, desplegador: "", cliente: new Proxy({}, { get: () => nada }), rpc: nada, horizon: "", rpcUrls: [], clienteDeGoogle: "" } as unknown as ContextoDeLaLlave;
  const lp = crearLlaveDeLaPagina(ctx, { almacen: deMentira(guardado), pestana: deMentira(new Map()), aparato: { enApp: false, puedeSellar: true, tipo: "compu" }, idioma: () => "es", persona: () => null, correoDeLaSesion: () => null });
  const lista = { huella: new Uint8Array(32), huellaHex, cantidad: 2, ganadores: 1, meta: "" };
  const pidio = vi.fn();
  const toque = lp.tocarSellar(lista, pidio, pidio, pidio);
  if (toque === null) return null;
  const fin = await lp.seguirSello(await toque, lista, nada);
  // Ni se pidió el desbloqueo ni quedó nada guardado para preguntar después.
  expect(pidio).not.toHaveBeenCalled();
  expect([...guardado.keys()]).toEqual([]);
  return fin;
};

beforeEach(() => {
  app.frozen = null;
  h.cliente.mockClear();
  h.leido.mockReset().mockReturnValue(null);
  vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("sin red")));
});

describe("la tanda de la v3 que está en la pantalla no llega a la v2", () => {
  beforeEach(() => void (app.frozen = DE_LA_V3));

  it("ni un sello con su huella, ni un sorteo con su sala, ni un sello con la llave", async () => {
    expect(await sellar(HUELLA_DE_LA_TANDA)).toBeInstanceOf(ElSorteoEsDeUnEvento);
    expect(await grabar(100_001n)).toBeInstanceOf(ElSorteoEsDeUnEvento);
    // Con la llave la lista no se selló, y se sabe: nunca que quizás salió.
    expect(await conLaLlave(HUELLA_DE_LA_TANDA)).toEqual({ tipo: "fallo", fallo: "no-se-pudo" });
    expect(h.cliente).not.toHaveBeenCalled();
  });

  it("quien la quiera grabar en la v2 falla en el momento: no insiste ni la da por mandada", async () => {
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const esperas: number[] = [];
    expect(await grabarElSorteo({ ...PEDIDO, raffleId: 100_001n, dormir: async (ms) => void esperas.push(ms) })).toEqual({ estado: "fallo", error: expect.any(ElSorteoEsDeUnEvento) as unknown });
    expect(esperas).toEqual([]);
  });

  it("y el error se lee en los dos idiomas: qué pasó, y no que algo salió mal", async () => {
    const { anchorErrorText } = await import("./anchor");
    const { setLang } = await import("../i18n");
    try {
      setLang("es");
      for (const paso of ["sello", "guardar"] as const) expect(await anchorErrorText(new ElSorteoEsDeUnEvento(), paso)).toBe("Este sorteo es parte de un evento y se guarda con él.");
      setLang("en");
      expect(await anchorErrorText(new ElSorteoEsDeUnEvento(), "guardar")).toBe("This draw is part of an event and is saved with it.");
    } finally {
      setLang("es");
    }
  });
});

describe("un sorteo de la v2 sigue de largo", () => {
  it("con uno de la v2 en la pantalla, sin ninguno, o con una tanda de la v3 que es otra", async () => {
    for (const f of [DE_LA_V2, null, DE_LA_V3]) {
      app.frozen = f;
      const cual = claveDelSorteo(f)?.contrato ?? "ninguno";
      expect(await sellar(OTRA_HUELLA), cual).toEqual(new Error("se armó un sello"));
      expect(await grabar(7n), cual).toEqual(new Error("se armó un sorteo"));
      expect(await conLaLlave(OTRA_HUELLA), cual).toBeNull();
    }
  });

  it("el anterior que quedó por guardar llega al contrato con la tanda a la vista", async () => {
    const { grabarElSorteo } = await import("./grabar-sorteo");
    app.frozen = DE_LA_V3;
    // Llega a armarse contra el contrato de mentira: lo que lo frena es ese contrato, y no la tanda de la pantalla.
    expect(await grabarElSorteo({ ...PEDIDO, raffleId: 7n, dormir: async () => undefined })).toEqual({ estado: "fallo", error: new Error("se armó un sorteo") });
  });
});
