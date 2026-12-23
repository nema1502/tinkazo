// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * La lista en grande (`sala.ts`) con el enlace de la noche (`juntos/`): si la noche se muda a otro enlace con la lista a la
 * vista, el QR y lo que se manda pasan al nuevo. El de antes ya no se actualiza.
 */
const h = vi.hoisted(() => ({ noche: "https://tinkazo.example.org/c/Noche001#clave", qr: [] as string[], pedidos: 0 }));
vi.mock("./participants", () => ({ parseNames: () => ["Ana", "Beto", "Carla"] }));
vi.mock("./qr", () => ({
  pintarQr: async (_img: unknown, enlace: string) => {
    h.qr.push(enlace);
    return true;
  },
}));
vi.mock("../contar", () => ({ contar: () => undefined }));
vi.mock("../juntos/sala", () => ({ sePuedeSeguir: () => true, pedirElEnlace: async () => (h.pedidos++, h.noche) }));

beforeEach(() => {
  h.qr.length = 0;
  document.body.innerHTML = '<input id="prize" value="Una pizza">';
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("CompressionStream", undefined);
});
afterEach(() => vi.unstubAllGlobals());

it("si la noche se muda de enlace, el QR y lo que se manda pasan al nuevo, y cerrada ya no escucha", async () => {
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  await vi.waitFor(() => expect(sala.dataset.url).toBe(h.noche));
  h.noche = "https://tinkazo.example.org/c/Noche002#clave";
  document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
  await vi.waitFor(() => expect(sala.dataset.url).toBe(h.noche));
  expect(h.qr[h.qr.length - 1]).toBe(h.noche);
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
  const antes = h.pedidos;
  document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
  await new Promise((r) => setTimeout(r, 0));
  expect(h.pedidos).toBe(antes);
});
