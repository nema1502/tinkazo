// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { anotarQuienNoEsta, remember, renderHistory, type Entry } from "./history";

/** Quien ganó y no estaba queda dicho al lado de su nombre en Mis sorteos, también después de cerrar la pestaña (#744). */
const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const fila = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "aa", count: 5, numWinners: 2, round: 100, sealedAt: Math.floor(Date.now() / 1000) - 60,
  prize: "1.er premio: Bici, 2.º premio: Termo", names: ["Ana", "Beto", "Nora", "Dani", "Eva"], winners: ["Ana", "Beto"], ...mas,
});
const dice = (): string => document.querySelector("#hist-list .hc-meta b")?.textContent ?? "";

beforeEach(() => {
  localStorage.clear();
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8"), desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  document.body.innerHTML = html.slice(desde, html.indexOf("</section>", desde) + "</section>".length);
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  setLang("es");
  vi.unstubAllGlobals();
});

it("al marcar y al sacar la marca, su fila cambia sola, y lo que se anota después no la borra", () => {
  remember(fila());
  renderHistory(WHO);
  // Con premios distintos se dicen en el orden en que salieron.
  expect(dice()).toBe("Beto (Termo), Ana (Bici)");
  anotarQuienNoEsta("aa", 100, [1]);
  expect(dice()).toBe("Beto (Termo, no estaba), Ana (Bici)");
  // Terminó de guardarse: la misma fila, con lo que ya decía.
  remember(fila({ porGrabar: false, drawTx: "ab" }));
  renderHistory(WHO);
  expect(dice()).toBe("Beto (Termo, no estaba), Ana (Bici)");
  setLang("en");
  renderHistory(WHO);
  expect(dice()).toBe("Beto (Termo, was not here), Ana (Bici)");
  setLang("es");
  anotarQuienNoEsta("aa", 100, []);
  expect(dice()).toBe("Beto (Termo), Ana (Bici)");
});

it("con un solo premio también, y un sorteo que no está anotado no inventa una fila", () => {
  remember(fila({ numWinners: 1, prize: "Termo", winners: ["Ana"] }));
  renderHistory(WHO);
  anotarQuienNoEsta("otra", 100, [0]);
  expect([dice(), document.querySelectorAll("#hist-list article")]).toEqual(["Ana", expect.objectContaining({ length: 1 })]);
  anotarQuienNoEsta("aa", 100, [0]);
  expect(dice()).toBe("Ana (no estaba)");
});
