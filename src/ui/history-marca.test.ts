// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import type { Entry } from "./history";

/**
 * Compartir desde Mis sorteos un sorteo de otro día no pasa por ningún show: la pancarta de su foto baja con la lista a la vista, y solo si alguno
 * lleva un logo (#749).
 */
const baja = vi.hoisted(() => vi.fn());
vi.mock("../foto/pancarta", () => (baja(), {}));
const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const sorteo = (id: string, mas: Partial<Entry> = {}): Entry => ({ organizer: WHO, listHash: id, count: 3, numWinners: 1, round: 100, sealedAt: Math.floor(Date.now() / 1000) - 60, prize: "Termo", id, names: ["Ana", "Beto", "Nora"], winners: ["Beto"], proof: "https://tinkazo.app/verificar.html#rPRUEBA", ...mas });

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren(...new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").querySelectorAll("#sec-history"));
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});

it("sin ningún logo no se pide, y con uno en la lista sí", async () => {
  const hist = await import("./history");
  hist.remember(sorteo("9"));
  hist.renderHistory(WHO);
  await vi.dynamicImportSettled();
  expect(document.querySelectorAll("#hist-list article")).toHaveLength(1);
  expect(baja).not.toHaveBeenCalled();
  hist.remember(sorteo("10", { round: 101, logo: "AAAAAAAAAAAAAAAAAAAAAA" }));
  hist.renderHistory(WHO);
  await vi.waitFor(() => expect(baja).toHaveBeenCalledOnce(), { timeout: 10_000 });
});
