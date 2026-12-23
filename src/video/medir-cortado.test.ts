// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FuenteDelJuego } from "./juego";
import type { SorteoDelVideo } from "./tipos";

/** Si el video se deja mientras se mide cuánto tarda el juego en dibujarse, no se dibuja ni un cuadro más: la placa ya es de otro sorteo. */

const h = vi.hoisted(() => ({ abrir: vi.fn(), micro: vi.fn() }));
vi.mock("../flags", async (de) => ({ ...(await de<object>()), videoDescarga: () => true }));
vi.mock("./codificar", async (de) => ({ ...(await de<object>()), caminoDelVideo: async () => "codificador", respirar: async () => undefined }));
vi.mock("./juego", () => ({ abrirElJuego: h.abrir }));
vi.mock("./escena-micro", () => ({ escenaDelMicro: h.micro }));
vi.mock("./plato", () => ({ abrirPlato: () => ({ soltar: () => undefined }) }));
vi.mock("./escena-gancho", () => ({ escenaDelGancho: () => ({ segundos: 1, dibujar: () => undefined }) }));
vi.mock("./escena-gente", () => ({ escenaDeLaGente: () => ({ segundos: 1, dibujar: () => undefined }) }));
vi.mock("./aparato", () => ({ elAparatoPuede: async () => true }));
vi.mock("./munecos", () => ({ munecosDe: async () => null }));
vi.mock("../premios-vivos/lienzo", async (de) => ({ ...(await de<object>()), cargarPremios: async () => undefined }));
vi.mock("../ui/qr", () => ({ qrLienzo: async () => null }));

const S = { evento: "", participantes: ["Ana", "Beto"], ganaron: [{ persona: 0, premio: "Termo" }], juego: "race", ronda: { round: 7, signature: "", randomness: "ab" }, enlace: "https://example.org/", idioma: "es", oficial: false } as SorteoDelVideo;

beforeEach(() => {
  const pincel = { drawImage: () => undefined, getImageData: () => ({}) };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pincel as unknown as null);
});
afterEach(() => {
  vi.restoreAllMocks();
  h.micro.mockReset();
});

it("dejado en la medición, no dibuja más, suelta el juego y no arma el micro", async () => {
  const quien = new AbortController(), soltar = vi.fn(), cuadro = vi.fn(() => {
    if (cuadro.mock.calls.length === 3) quien.abort();
    return { lienzo: document.createElement("canvas"), figuras: [] };
  });
  h.abrir.mockResolvedValue({ juego: { decisivo: 20, corona: 30 }, adelantar: async () => undefined, cuadro, soltar } as unknown as FuenteDelJuego);
  const { armarVideo } = await import("./index");
  await expect(armarVideo(S, { senal: quien.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(cuadro).toHaveBeenCalledTimes(3);
  expect(soltar).toHaveBeenCalled();
  expect(h.micro).not.toHaveBeenCalled();
});
