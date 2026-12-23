// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SorteoDelVideo } from "../../video/tipos";

/** Un sorteo sellado que se retoma desde Mis sorteos vuelve a su espera: el video que se armaba se deja, sin nada encima. */

vi.mock("../../protocol/quicknet", async (de) => ({ ...(await de<object>()), fetchRound: async () => Promise.reject(new Error("sin red en la prueba")) }));
vi.mock("../../protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("../../games/engine", () => ({ preloadGame: () => undefined, puede3D: () => false, usa3D: () => false }));
vi.mock("../pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../../video", () => ({ armarVideo: (_s: unknown, o: { senal: AbortSignal }) => new Promise((_ok, mal) => o.senal.addEventListener("abort", () => mal(o.senal.reason))) }));

const NOMBRES = ["Ana", "Beto", "Carla"];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-21T20:00:00Z") });
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  const pagina = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  for (const s of pagina.querySelectorAll("script")) s.remove();
  document.body.replaceChildren(...pagina.body.children);
  Element.prototype.scrollIntoView = () => undefined;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

it("retomarlo deja el video y saca la burbuja", async () => {
  const [freeze, { listHash }, { bytesToHex, targetRound }, { fabrica }, { ponerBurbuja }] = await Promise.all([import("../freeze"), import("../../protocol/canonical"), import("../../protocol/quicknet"), import("./fabrica"), import("./burbuja")]);
  const f = fabrica(), ahora = Math.floor(Date.now() / 1000);
  f.pedir({ clave: "a", forma: "vertical", conJuego: true, sorteo: {} as SorteoDelVideo });
  ponerBurbuja(f, null, () => undefined);
  freeze.resumeFrozen({ names: NOMBRES, listHash: bytesToHex(listHash(NOMBRES)), sealedAt: ahora, prize: "Una pizza", round: targetRound(ahora, 5), numWinners: 1 });
  expect(f.estado().como).toBe("nada");
  expect(document.querySelector(".vd-burbuja")).toBeNull();
});
