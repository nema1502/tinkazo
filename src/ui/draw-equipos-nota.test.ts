// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La nota de arriba del cuadro después de un ganador ("Siguiente premio" y "No está") en un sorteo con equipos: en la
 * lista van las cuentas, y la nota tiene que decir el nombre del equipo, nunca las 56 letras de su cuenta.
 */

const h = vi.hoisted(() => ({ drawOnChain: vi.fn(), verError: vi.fn(), contar: vi.fn(), abrirSorteo: vi.fn() }));

vi.mock("./compartir", () => ({ abrirSorteo: (...a: unknown[]) => h.abrirSorteo(...a) }));

vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown> }) => {
    try {
      return { ok: true, valor: await o.intentar() };
    } catch (error) {
      return { ok: false, error };
    }
  },
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => true }));
vi.mock("../stellar/errores", async (orig) => ({ ...(await orig<typeof import("../stellar/errores")>()), errorKey: () => "porteroFondo" }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => h.contar(...a), contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: (...a: unknown[]) => h.verError(...a) }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ signature: "01".repeat(48) }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, rutaDe: () => "" }));

const CUENTAS = ["GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR", "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U", "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG"];

async function prepararEstado(): Promise<void> {
  const { app } = await import("../state");
  const { ponerEtiquetas } = await import("../equipos/etiquetas");
  ponerEtiquetas(new Map([[CUENTAS[0] as string, "Los Cóndores"], [CUENTAS[1] as string, "Pumas"], [CUENTAS[2] as string, "Halcones"]]));
  app.drawn = { winners: [0], randomness: "ab".repeat(32), beacon: { round: 1 } } as never;
  app.frozen = { names: [...CUENTAS], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n } as never;
}

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = [
    "again-note", "btn-recuperar", "btn-draw", "draw-status", "reverify-out", "again-row", "winner-box", "lore-box", "leyenda-box", "qr-box", "sec-draw",
    "winner-cards", "sec-participants", "btn-freeze",
  ].map((id) => `<div id="${id}"></div>`).join("") + `<textarea id="ta"></textarea><input id="nw" type="number" value="1">`;
  for (const el of document.querySelectorAll<HTMLElement>("div")) el.scrollIntoView = () => undefined;
  (document.getElementById("btn-draw") as HTMLElement).outerHTML = "<button id=\"btn-draw\"></button>";
});

describe("la nota después de un ganador, con equipos", () => {
  it("Siguiente premio nombra al equipo que ya ganó, no su cuenta", async () => {
    await prepararEstado();
    const { newDraw } = await import("./draw");
    newDraw("sinGanadores");
    const nota = document.getElementById("again-note")?.textContent ?? "";
    expect(nota).toContain("Los Cóndores");
    expect(nota).not.toContain(CUENTAS[0] as string);
  });

  it("No está nombra al equipo ausente, no su cuenta", async () => {
    await prepararEstado();
    const { newDraw } = await import("./draw");
    newDraw("ausente", 0);
    const nota = document.getElementById("again-note")?.textContent ?? "";
    expect(nota).toContain("Los Cóndores");
    expect(nota).not.toContain(CUENTAS[0] as string);
  });

  it("No está cuenta equipos por la lista sellada, aunque el cuadro esté vacío", async () => {
    await prepararEstado();
    const { newDraw } = await import("./draw");
    newDraw("ausente", 0);
    const nota = document.getElementById("again-note")?.textContent ?? "";
    expect(nota).toContain("equipos que quedan");
    expect(nota).not.toContain("personas");
  });
});

describe("Compartir el resultado, con equipos", () => {
  beforeEach(() => h.abrirSorteo.mockClear());

  it("avisa que la lista sellada es de equipos, para que el mensaje y la foto lo digan", async () => {
    await prepararEstado();
    const { shareProof } = await import("./draw");
    shareProof();
    await vi.waitFor(() => expect(h.abrirSorteo).toHaveBeenCalledTimes(1));
    expect(h.abrirSorteo.mock.calls[0]?.[0]).toMatchObject({ equipos: true, total: 3 });
  });

  it("dice qué lugares son de quienes no estaban, para que su premio no salga con dos ganadores", async () => {
    await prepararEstado();
    const { app } = await import("../state"), { shareProof } = await import("./draw");
    Object.assign(app.frozen!, { prize: "2 en orden: Bici, Termo." });
    Object.assign(app.drawn!, { winners: [0, 1] });
    shareProof();
    await vi.waitFor(() => expect(h.abrirSorteo).toHaveBeenCalledTimes(1));
    expect(h.abrirSorteo.mock.calls[0]?.[0]).not.toHaveProperty("ausentes");
    Object.assign(app.drawn!, { ausentes: [1] });
    shareProof();
    await vi.waitFor(() => expect(h.abrirSorteo).toHaveBeenCalledTimes(2));
    expect(h.abrirSorteo.mock.calls[1]?.[0]).toMatchObject({ ausentes: [1] });
  });

  it("con la pantalla del mundo suma Copiar el mensaje a la pantalla de compartir, cada vez que se abre (#854)", async () => {
    await prepararEstado();
    const { shareProof } = await import("./draw");
    document.body.dataset.mundo = "1";
    try {
      document.body.insertAdjacentHTML("beforeend", document.getElementById("btn-copy") ? "" : '<button id="btn-copy"></button>');
      shareProof();
      await vi.waitFor(() => expect(h.abrirSorteo).toHaveBeenCalledTimes(1));
      const { alMostrar } = h.abrirSorteo.mock.calls[0]?.[2] as { alMostrar: (d: HTMLElement) => void };
      for (let i = 0; i < 2; i++) {
        const dlg = document.createElement("dialog");
        dlg.innerHTML = '<div class="pco-acciones"></div>';
        alMostrar(dlg);
        await vi.waitFor(() => expect(dlg.textContent).toContain("Copiar el mensaje"));
      }
    } finally {
      delete document.body.dataset.mundo;
    }
  });

  it("con una lista de personas no lo avisa, aunque haya etiquetas viejas en memoria", async () => {
    await prepararEstado();
    const { app } = await import("../state");
    app.frozen = { ...(app.frozen as object), names: ["Ana", "Beto", "Carla"] } as never;
    const { shareProof } = await import("./draw");
    shareProof();
    await vi.waitFor(() => expect(h.abrirSorteo).toHaveBeenCalledTimes(1));
    expect(h.abrirSorteo.mock.calls[0]?.[0]).not.toHaveProperty("equipos");
  });
});
