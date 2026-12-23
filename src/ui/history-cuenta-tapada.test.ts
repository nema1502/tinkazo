// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Mis sorteos con la cuenta de quien ya salió en otra pestaña (#718). Al terminar el sorteo, la página lo anota y vuelve a dibujar Mis
 * sorteos con la cuenta que lo hizo: con esa cuenta tapada, la sección queda escondida, lo pida quien lo pida.
 */

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  document.body.innerHTML = html.slice(desde, html.indexOf("</section>", html.indexOf('id="hist-vacio"')) + "</section>".length);
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const seccion = (): HTMLElement => document.getElementById("sec-history") as HTMLElement;

describe("Mis sorteos con la cuenta de quien ya salió", () => {
  it("no se dibuja aunque lo pida el sorteo que acaba de terminar, y vuelve con quien entre después", async () => {
    const hist = await import("./history");
    const { taparLaCuenta } = await import("./cuenta-tapada");
    hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "Canasta", names: ["Ana", "Beto"] });
    hist.renderHistory(WHO);
    expect(seccion().style.display).toBe("block");
    taparLaCuenta(true);
    hist.renderHistory(null);
    // El sorteo terminó: se anota, y se pide dibujar otra vez con la cuenta que lo hizo.
    hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "Canasta", names: ["Ana", "Beto"], winners: ["Beto"] });
    hist.renderHistory(WHO);
    expect(seccion().style.display).toBe("none");
    expect(hist.historyOf(WHO)[0]?.winners).toEqual(["Beto"]);
    taparLaCuenta(false);
    hist.renderHistory(WHO);
    expect(seccion().style.display).toBe("block");
  });
});
