// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { mostrarLista } from "./sala";

vi.mock("./participants", () => ({ parseNames: () => Array.from({ length: 600 }, (_, i) => "Ana " + i) }));
vi.mock("./qr", () => ({ pintarQr: async () => true }));
vi.mock("../contar", () => ({ contar: () => undefined }));

afterEach(() => {
  document.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function proyectar(reducir = false, ancho = 1280) {
  vi.useFakeTimers();
  vi.stubGlobal("innerWidth", ancho);
  vi.stubGlobal("innerHeight", 720);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reducir && q.includes("reduced-motion") }));
  vi.stubGlobal("CompressionStream", undefined);
  await mostrarLista();
  const ol = document.querySelector<HTMLElement>(".sala-nombres")!;
  Object.defineProperties(ol, { clientHeight: { value: 400 }, scrollHeight: { value: 950 } });
  ol.scrollTo = vi.fn(({ top }: ScrollToOptions) => { ol.scrollTop = top ?? 0; }) as typeof ol.scrollTo;
  window.dispatchEvent(new Event("resize"));
  return ol;
}

it.each([false, true])("con 600 nombres conserva la letra, llega al final y vuelve al inicio (menos movimiento: %s)", async (reducir) => {
  const ol = await proyectar(reducir);
  expect(ol.style.fontSize).toBe("19px");
  expect(ol.children).toHaveLength(600);
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBeGreaterThan(0);
  expect(ol.scrollTop).toBeLessThan(400);
  expect(ol.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: reducir ? "instant" : "smooth" }));
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBe(550);
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBe(0);
  document.querySelector<HTMLButtonElement>("[data-cerrar]")!.click();
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(3);
});

it.each(["pointerdown", "wheel", "ArrowDown", "ArrowUp"])("con %s no vuelve a avanzar ni al medir otra vez", async (tipo) => {
  const ol = await proyectar();
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBeGreaterThan(0);
  ol.dispatchEvent(tipo.startsWith("Arrow") ? new KeyboardEvent("keydown", { key: tipo, bubbles: true }) : new Event(tipo, { bubbles: true }));
  window.dispatchEvent(new Event("resize"));
  vi.advanceTimersByTime(16000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(1);
});

it("en el celular no pasa sola", async () => {
  const ol = await proyectar(false, 390);
  vi.advanceTimersByTime(16000);
  expect(ol.scrollTo).not.toHaveBeenCalled();
});
