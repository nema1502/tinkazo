// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adelantarHerramienta, CALMA_MS } from "./portada-adelanta";

const pedidos = () => [...document.head.querySelectorAll<HTMLLinkElement>("link[href^='/assets/']")];
const llega = (que: "load" | "error" = "load") => pedidos().forEach((l) => l.dispatchEvent(new Event(que)));
const conRed = (connection: unknown) => Object.defineProperty(navigator, "connection", { value: connection, configurable: true });
let listo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f));
  document.head.innerHTML = `<script data-herramienta="main-a.js textos-b.js hojas-c.css"></script>`;
  listo = vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
  conRed(undefined);
});
afterEach(() => {
  listo.mockRestore();
  conRed(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("hasta que la portada no terminó de cargar no pide nada, y después baja sin correr", async () => {
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await vi.advanceTimersByTimeAsync(5000);
  expect(pedidos()).toHaveLength(0);
  dispatchEvent(new Event("load"));
  expect(pedidos().map((l) => [l.rel, l.getAttribute("href"), l.getAttribute("fetchpriority")])).toEqual([
    ["modulepreload", "/assets/main-a.js", "low"],
    ["modulepreload", "/assets/textos-b.js", "low"],
    ["prefetch", "/assets/hojas-c.css", "low"],
  ]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(armar).not.toHaveBeenCalled();
});

it("la arma recién con todo bajado y el celular en calma, aunque Safari no avise de la hoja", async () => {
  listo.mockReturnValue("complete");
  const armar = vi.fn();
  adelantarHerramienta(armar);
  for (const l of pedidos()) if (l.rel === "modulepreload") l.dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(CALMA_MS - 1);
  expect(armar).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(50);
  expect(armar).toHaveBeenCalledTimes(1);
});

it("si un archivo no llega, no la arma: nadie pidió nada y no hay de qué avisar", async () => {
  listo.mockReturnValue("complete");
  const armar = vi.fn();
  adelantarHerramienta(armar);
  llega("error");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(armar).not.toHaveBeenCalled();
});

it.each([{ saveData: true, effectiveType: "4g" }, { effectiveType: "2g" }, { effectiveType: "slow-2g" }])("con %o no baja nada que no se haya pedido", async (red) => {
  listo.mockReturnValue("complete");
  conRed(red);
  adelantarHerramienta(vi.fn());
  await vi.advanceTimersByTimeAsync(10_000);
  expect(pedidos()).toHaveLength(0);
});

it("sin la lista del armado no hace nada", async () => {
  listo.mockReturnValue("complete");
  document.head.innerHTML = "";
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(armar).not.toHaveBeenCalled();
});
