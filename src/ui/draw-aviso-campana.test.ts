// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El aviso a quien ganó en el sorteo de una campaña (`draw.ts`): cuando la sala contesta, el aviso se vuelve a armar con el nombre
 * de la empresa. Si mientras tanto llegó el enlace corto, va el corto, aunque la respuesta que llega última sea la de la pregunta
 * que se hizo con el largo.
 */

const h = vi.hoisted(() => ({
  pintarQr: vi.fn(async () => true),
  campana: vi.fn(),
  alAcortar: null as null | ((ruta: string, c: { corto: string }) => void),
  oficial: true,
}));
const ENLACE = "https://tinkazo.app/verificar.html#prueba";
const CORTO = "https://tinkazo.app/c/abc123";

vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./campana-en-la-foto", () => ({ campanaEnLaFoto: (...a: unknown[]) => h.campana(...a) }));
vi.mock("../campana/en-curso", async (orig) => ({ ...(await orig<typeof import("../campana/en-curso")>()), esSorteoDeCampana: () => true }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return { ...real, get hayModoOficial() { return h.oficial; } };
});
vi.mock("./pantalla", () => ({ mostrarResultado: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../protocol/proof")>()), proofUrl: async () => ENLACE }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async () => ({ ok: false, error: new Error("no") }),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => true }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/quicknet", async (orig) => ({ ...(await orig<typeof import("../protocol/quicknet")>()), fetchRound: async () => ({ signature: "01".repeat(48) }) }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: (...a: unknown[]) => h.pintarQr(...(a as [])) }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({
  acortar: async () => "",
  alAcortar: (f: (ruta: string, c: { corto: string }) => void) => {
    h.alAcortar = f;
  },
  cortoGuardado: () => null,
  ponerLogoDeRuta: () => undefined,
  rutaDe: () => "ruta-del-comprobante",
}));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const NOMBRES = ["Ana Quispe", "Beto Mamani", "Carla Choque"];
const beacon = { round: 1, randomness: "00".repeat(32), signature: "00" };
const wa = (): HTMLAnchorElement => document.getElementById("btn-whatsapp") as HTMLAnchorElement;
const correo = (): HTMLAnchorElement => document.getElementById("btn-email") as HTMLAnchorElement;
const CAFE = { empresa: { nombre: "Café del Centro", color: null, logo: null }, premio: "Auriculares" };

beforeEach(() => {
  vi.resetModules();
  h.pintarQr.mockClear();
  h.campana.mockReset();
  h.alAcortar = null;
  h.oficial = true;
  sessionStorage.clear();
  history.replaceState(null, "", "/?lang=es");
  Element.prototype.scrollIntoView = () => undefined;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as never;
  if (typeof window.requestAnimationFrame !== "function") window.requestAnimationFrame = ((cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0)) as never;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

describe("el aviso a quien ganó en el sorteo de una campaña", () => {
  it("si la sala contesta después de que llegó el enlace corto, el aviso queda con el corto y con la empresa", async () => {
    // La pregunta que se hizo con el largo contesta última.
    let conElLargo: (v: unknown) => void = () => undefined, conElCorto: (v: unknown) => void = () => undefined;
    h.campana.mockReturnValueOnce(new Promise((r) => (conElLargo = r))).mockReturnValueOnce(new Promise((r) => (conElCorto = r)));
    const { app } = await import("../state");
    app.drawn = { winners: [1], beacon };
    app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: "Auriculares", round: 1, raffleId: 7n } as never;
    const { reveal } = await import("./draw");
    reveal(NOMBRES, [1], beacon, "00".repeat(32));
    await vi.waitFor(() => expect(h.pintarQr).toHaveBeenCalled());
    await vi.waitFor(() => expect(h.campana).toHaveBeenCalledTimes(1));
    h.alAcortar?.("ruta-del-comprobante", { corto: CORTO });
    await vi.waitFor(() => expect(h.campana).toHaveBeenCalledTimes(2));
    conElCorto(CAFE);
    await vi.waitFor(() => expect(decodeURIComponent(wa().href)).toContain("Café del Centro"));
    conElLargo(CAFE);
    await new Promise((r) => setTimeout(r, 0));
    for (const a of [wa(), correo()]) {
      const dice = decodeURIComponent(a.href);
      expect(dice, a.id).toContain(CORTO);
      expect(dice, a.id).not.toContain(ENLACE);
      expect(dice, a.id).toContain("Café del Centro");
    }
  });
});

describe("el aviso a quien ganó dice que es de prueba solo si hay otro modo del que distinguirlo", () => {
  it.each([[true, "el sorteo de prueba"], [false, "el sorteo del"]] as const)("con el modo Oficial a la vista: %s", async (oficial, dice) => {
    h.oficial = oficial;
    h.campana.mockResolvedValue(null);
    const { app } = await import("../state");
    app.drawn = { winners: [1], beacon };
    app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1_792_500_000, at: "", prize: "", round: 1, raffleId: 7n } as never;
    const { reveal } = await import("./draw");
    reveal(NOMBRES, [1], beacon, "00".repeat(32));
    await vi.waitFor(() => expect(h.pintarQr).toHaveBeenCalled());
    for (const a of [wa(), correo()]) expect(decodeURIComponent(a.href), a.id).toContain(dice);
  });
});
