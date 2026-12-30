// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { anotarQuienNoEsta, remember, renderHistory, toCsv, type Entry } from "./history";

const comparte = vi.hoisted(() => vi.fn());
vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: (...a: unknown[]) => comparte(...a) }));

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

it("la planilla que se baja dice quién no estaba, sin mover las demás columnas", () => {
  const filas = (): string[][] => toCsv(WHO).split("\n").map((f) => f.slice(1, -1).split('","'));
  const noEstaban = (): (string | undefined)[] => filas().map((f, _, todas) => f[todas[0]?.indexOf("no_estaban") ?? -1]);
  remember(fila());
  expect(noEstaban()).toEqual(["no_estaban", ""]);
  anotarQuienNoEsta("aa", 100, [1]);
  const [cabecera = [], suya = []] = filas();
  expect([suya[cabecera.indexOf("ganadores")], suya[cabecera.indexOf("no_estaban")]]).toEqual(["Ana | Beto", "Beto"]);
  // Con dos premios de la misma persona va una vez, y un nombre que parece una fórmula sale con su resguardo.
  remember(fila({ listHash: "bb", names: ["p1:x", "=1+1", "Nora"], winners: ["=1+1", "=1+1"], ausentes: [0, 1], round: 101, sealedAt: Math.floor(Date.now() / 1000) }));
  expect(noEstaban()[1]).toMatch(/^'?=1\+1$/);
});

it("la planilla dice cada premio con su nombre entero, en el orden de quienes ganaron, si este aparato los tiene", () => {
  const largos = ["Un fin de semana para dos en Tarija", "", "Termo"], prize = "3 en orden: Un fin de semana…, -, Termo.";
  const premio = (): string | undefined => {
    const [cabecera = [], suya = []] = toCsv(WHO).split("\n").map((f) => f.slice(1, -1).split('","'));
    return suya[cabecera.indexOf("premio")];
  };
  remember(fila({ prize, numWinners: 3, winners: ["Ana", "Beto", "Nora"], premios: largos }));
  expect(premio()).toBe("Un fin de semana para dos en Tarija |  | Termo");
  // El de otro aparato dice lo que se selló.
  localStorage.clear();
  remember(fila({ prize, numWinners: 3, winners: ["Ana", "Beto", "Nora"] }));
  expect(premio()).toBe(prize);
});

it("con un solo premio también, y un sorteo que no está anotado no inventa una fila", () => {
  remember(fila({ numWinners: 1, prize: "Termo", winners: ["Ana"] }));
  renderHistory(WHO);
  anotarQuienNoEsta("otra", 100, [0]);
  expect([dice(), document.querySelectorAll("#hist-list article")]).toEqual(["Ana", expect.objectContaining({ length: 1 })]);
  anotarQuienNoEsta("aa", 100, [0]);
  expect(dice()).toBe("Ana (no estaba)");
});

it("al compartirlo desde Mis sorteos se dice quién no estaba, para no ofrecer su tarjeta", async () => {
  // Los toques se conectan una sola vez por página: esta empieza de cero.
  vi.resetModules();
  const suyos = await import("./history");
  suyos.remember(fila({ proof: "https://tinkazo.app/verificar.html#rPRUEBA" }));
  suyos.anotarQuienNoEsta("aa", 100, [1]);
  suyos.renderHistory(WHO);
  document.querySelector<HTMLButtonElement>("#hist-list [data-compartir]")!.click();
  expect(comparte).toHaveBeenCalledTimes(1);
  expect(comparte.mock.calls[0]?.[4]).toMatchObject({ ausentes: [1] });
});
