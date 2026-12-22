// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bytes32, eventoDePrueba, planear, sellar, sortear } from "../evento-v3/ayuda-de-pruebas";
import { listaDeLaTanda } from "../evento-v3/en-pantalla";
import { leerCuadro } from "../evento-v3/estado";
import { t } from "../i18n";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { app, type Frozen } from "../state";
import deployments from "../stellar/deployments.json";

/**
 * Lo que mira el sello de la lista cerrada, sin la pantalla del sorteo: la espera, la lista en grande, el enlace de quien mira,
 * los pagos y el número. Cada uno con un sorteo de la v2, como siempre, y con una tanda de un evento de la v3 (issue 763), que no
 * tiene número en la v2 y cuyos nombres no son la lista sellada.
 */
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GORG" }) }));
// Comprimir el enlace y dibujar el QR usan lo que jsdom no trae, y no es lo que se mira acá.
vi.mock("../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../protocol/proof")>()), previewUrl: async () => "https://lista.example/#1" }));
vi.mock("./qr", () => ({ pintarQr: async () => true, pintarQrDelComprobante: async () => false }));
const h = vi.hoisted(() => ({ campana: false, panel: vi.fn() }));
vi.mock("../campana/en-curso", async (orig) => ({
  ...(await orig<typeof import("../campana/en-curso")>()),
  esSorteoDeCampana: () => h.campana,
  campanaDeLaLista: () => (h.campana ? {} : null),
}));
vi.mock("./panel-ganadores", async (orig) => ({ ...(await orig<typeof import("./panel-ganadores")>()), montarGanadores: h.panel }));

const cuentas = Array.from({ length: 6 }, () => Keypair.random().publicKey());
const CONTRATO_V2 = deployments.testnet.contractId;
/** La segunda tanda de una noche: quien ganó en la primera ya no está entre los nombres. */
const tandaDeLaV3 = (nombres: readonly string[], cambios: Partial<Frozen> = {}): Frozen => {
  let e = leerCuadro(eventoDePrueba(["Bici", "Termo"], false, bytes32(12)), nombres.join("\n")).evento;
  e = sortear(e, { premios: [2] });
  e = sellar(e, planear(e, { premios: [1] }));
  return { ...listaDeLaTanda(e, 2), ts: 1, at: "", prize: "Bici", ...cambios };
};
const sorteoDeLaV2 = (nombres: readonly string[]): Frozen => ({ names: [...nombres], listHash: bytesToHex(listHash([...nombres])), ts: 1, at: "", prize: "Bici", round: 33_000_002, numWinners: 1, raffleId: 7n });
const NUMERO = { round: 33_000_002, randomness: "cd".repeat(32), signature: "ef".repeat(48) };

beforeEach(() => {
  document.body.innerHTML = '<div id="pagos-box" style="display:none"></div>';
  h.campana = false;
  h.panel.mockClear();
  app.frozen = null;
  app.drawn = null;
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("sin red"))));
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la lista en grande", () => {
  it("dice la huella que se selló, y no la de los nombres que se ven", async () => {
    const { mostrarLista } = await import("./sala");
    const f = tandaDeLaV3(["Ana", "Beto", "Nora", "Rita"]);
    app.frozen = f;
    await mostrarLista();
    const dice = document.querySelector(".sala-huella b")?.textContent;
    expect(dice).toBe(f.listHash.slice(0, 12));
    expect(dice).not.toBe(bytesToHex(listHash([...f.names])).slice(0, 12));
    expect(document.querySelectorAll(".sala-nombres li")).toHaveLength(3);
    expect(document.querySelector(".sala .sticker")?.textContent).toBe(t("salaTSellada"));
  });
});

describe("la espera en grande", () => {
  const abrir = async (f: Frozen): Promise<HTMLElement> => {
    app.frozen = f;
    const { mostrarEspera } = await import("./espera");
    expect(mostrarEspera(() => 30, { premios: () => f.numWinners ?? 1, juegos: () => [], elegir: () => undefined, sortear: () => undefined } as never)).toBe(true);
    return document.querySelector(".espera") as HTMLElement;
  };

  // La espera es una sola: la de un caso se cierra antes del siguiente, como quien vuelve a la página.
  const cerrar = (): void => void dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  afterEach(cerrar);

  it("muestra el número de la v2", async () => {
    expect((await abrir(sorteoDeLaV2(["Ana", "Beto"]))).querySelector(".espera-id")?.textContent).toBe(t("waitIdPagina").replace("{n}", "7"));
  });

  it("con la v3 muestra la sala, o nada si la red todavía no la dijo, y no el QR de un sorteo de la v2", async () => {
    const f = tandaDeLaV3(["Ana", "Beto", "Nora", "Rita"]);
    const espera = await abrir(f);
    expect(espera.querySelector(".espera-id")?.textContent).toBe(t("waitIdPagina").replace("{n}", "100001"));
    expect(espera.querySelector<HTMLElement>(".espera-qr")?.hidden).toBe(true);
    expect(espera.querySelector(".espera-pie")?.getAttribute("data-ico")).toBe("candado");
    cerrar();
    // La sala se sabe recién cuando la red contesta: mientras tanto no hay número, y la lista ya está sellada igual.
    const { sala: _, ...sinSala } = f.v3 as NonNullable<Frozen["v3"]>;
    const antes = await abrir({ ...f, v3: sinSala });
    expect(antes.querySelector(".espera-id")).toBeNull();
    expect(antes.querySelector(".espera-pie")?.getAttribute("data-ico")).toBe("candado");
  });
});

describe("el enlace para mirar el sorteo en el celular", () => {
  const datos = async (f: Frozen) =>
    (await import("./espectador-enlace")).datosDeLaEspera(f, { juego: "race", ritmo: "normal", premios: 1, red: "testnet", contrato: CONTRATO_V2 } as never);

  it("lleva el número de la v2, y con una tanda de la v3 no hay enlace", async () => {
    expect(await datos(sorteoDeLaV2(["Ana", "Beto"]))).toMatchObject({ i: "7", k: CONTRATO_V2, n: ["Ana", "Beto"] });
    expect(await datos(tandaDeLaV3(["Ana", "Beto", "Nora"]))).toBeNull();
    // Ni aunque alguien le haya dejado puesto un número.
    expect(await datos(tandaDeLaV3(["Ana", "Beto", "Nora"], { raffleId: 7n }))).toBeNull();
  });
});

describe("los pagos de los premios", () => {
  it("se ofrecen con el número de la v2, que va en la nota, y nunca con una tanda de la v3", async () => {
    vi.stubEnv("VITE_PAGOS", "1");
    const { destinoDeLaLista, mostrarPagosDelResultado } = await import("./pagos-resultado");
    app.drawn = { beacon: NUMERO, winners: [0] };
    app.frozen = sorteoDeLaV2(cuentas);
    mostrarPagosDelResultado();
    expect(h.panel).toHaveBeenCalledTimes(1);
    expect(h.panel.mock.calls[0]?.[1]).toMatchObject({ raffleId: "7" });
    expect(destinoDeLaLista("7", 0)).toBe(cuentas[0]);

    h.panel.mockClear();
    const f = tandaDeLaV3(cuentas);
    app.frozen = f;
    mostrarPagosDelResultado();
    expect(h.panel).not.toHaveBeenCalled();
    for (const n of ["7", "100001", "undefined", String(f.v3?.tanda)]) expect(destinoDeLaLista(n, 0), n).toBeNull();
  });
});

describe("el resultado en grande", () => {
  const abrir = async (f: Frozen, winners: number[], revelados?: number): Promise<Element | null> => {
    app.frozen = f;
    app.drawn = { beacon: NUMERO, winners, ...(revelados === undefined ? {} : { revelados }) };
    const { mostrarResultado } = await import("./pantalla");
    await mostrarResultado("");
    return document.querySelector(".pantalla");
  };

  it("con lugares por mostrar ofrece el QR para mirar solo si ese enlace existe", async () => {
    const deLaV2 = await abrir({ ...sorteoDeLaV2(["Ana", "Beto", "Nora"]), numWinners: 2 }, [0, 1], 1);
    expect(deLaV2?.querySelector("[data-espectador]")).not.toBeNull();
    document.body.innerHTML = "";
    const deLaV3 = await abrir(tandaDeLaV3(["Ana", "Beto", "Nora", "Rita"]), [0, 1], 1);
    expect(deLaV3?.querySelector("[data-espectador]")).toBeNull();
    // Sin recibo tampoco queda el lugar del QR de comprobar.
    expect(deLaV3?.querySelector(".pantalla-qr")).toBeNull();
  });

  it("una tanda donde salen todos no se muestra como un orden de turnos", async () => {
    const turnos = { ...sorteoDeLaV2(["Ana", "Beto"]), prize: "Turnos de limpieza", numWinners: 2 };
    expect((await abrir(turnos, [0, 1]))?.classList.contains("turnos")).toBe(true);
    document.body.innerHTML = "";
    const tanda = { ...tandaDeLaV3(["Ana", "Beto", "Nora"]), prize: "Turnos de limpieza", numWinners: 2 };
    expect(tanda.names).toHaveLength(2);
    expect((await abrir(tanda, [0, 1]))?.classList.contains("turnos")).toBe(false);
  });
});
