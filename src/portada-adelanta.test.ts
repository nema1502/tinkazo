// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adelantarHerramienta, CALMA_MS } from "./portada-adelanta";

const conRed = (connection: unknown) => Object.defineProperty(navigator, "connection", { value: connection, configurable: true });
const llega = (ok = true) => ({ ok, arrayBuffer: async () => new ArrayBuffer(0) });
const pedir = vi.fn();
const pasan = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let listo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f));
  vi.stubGlobal("fetch", pedir.mockReset().mockImplementation(async () => llega()));
  document.head.innerHTML = `<script data-herramienta="main-a.js textos-b.js hojas-c.css"></script>`;
  listo = vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
  conRed(undefined);
});
afterEach(() => {
  listo.mockRestore();
  conRed(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("hasta que la portada no terminó de cargar no pide nada, y después baja todo con la prioridad más baja", async () => {
  listo.mockReturnValue("interactive");
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await pasan(5000);
  expect(pedir).not.toHaveBeenCalled();
  dispatchEvent(new Event("load"));
  expect(pedir.mock.calls).toEqual(["main-a.js", "textos-b.js", "hojas-c.css"].map((n) => [`/assets/${n}`, { priority: "low" }]));
  expect(document.querySelector("link")).toBeNull();
  await pasan(CALMA_MS - 1);
  expect(armar).not.toHaveBeenCalled();
  await pasan(50);
  expect(armar).toHaveBeenCalledTimes(1);
});

it("no la arma mientras alguien desliza la página: espera a que la deje quieta", async () => {
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await pasan(0);
  for (let i = 0; i < 6; i++) {
    await pasan(CALMA_MS - 100);
    document.dispatchEvent(new Event("scroll", { bubbles: true }));
  }
  expect(armar).not.toHaveBeenCalled();
  await pasan(CALMA_MS + 50);
  expect(armar).toHaveBeenCalledTimes(1);
});

it.each([
  ["se corta la red", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["el servidor no lo encuentra", async () => llega(false)],
  ["se corta a la mitad", async () => ({ ok: true, arrayBuffer: () => Promise.reject(new TypeError("network error")) })],
])("si %s, aunque sea en la hoja, no la arma: nadie pidió nada y no hay de qué avisar", async (_que, falla) => {
  pedir.mockImplementation((u: string) => (u.endsWith(".css") ? falla() : Promise.resolve(llega())));
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await pasan(10_000);
  expect(armar).not.toHaveBeenCalled();
});

it.each([{ saveData: true, effectiveType: "4g" }, { effectiveType: "2g" }, { effectiveType: "slow-2g" }])("con %o no baja nada que no se haya pedido", async (red) => {
  conRed(red);
  adelantarHerramienta(vi.fn());
  await pasan(10_000);
  expect(pedir).not.toHaveBeenCalled();
});

it("sin la lista del armado no hace nada", async () => {
  document.head.innerHTML = "";
  const armar = vi.fn();
  adelantarHerramienta(armar);
  await pasan(10_000);
  expect(armar).not.toHaveBeenCalled();
});
