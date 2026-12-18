// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El enlace al sello no se pierde al cerrar la lista: la línea que lo traía se va con la ficha, y el sello queda como un botón
 * con su ícono en Opciones (con la lista cerrada) y en Más (con el resultado).
 */
const html = readFileSync(join(process.cwd(), "index.html"), "utf8");

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
});

describe("Ver el sello, con la lista cerrada y con el resultado", () => {
  it("con sello, los dos botones llevan a la transacción del sello, y sin sello no se ven", async () => {
    const { app } = await import("../state");
    const { ponerVerSello } = await import("./ver-sello");
    app.frozen = { names: ["Ana", "Beto"], listHash: "x", ts: 0, at: "-", prize: "", round: 1, raffleId: 7n, sealTx: "abc123" };
    ponerVerSello();
    for (const id of ["btn-sello-espera", "btn-sello"]) {
      const a = document.getElementById(id) as HTMLAnchorElement;
      expect(a.hidden, id).toBe(false);
      expect(a.getAttribute("href"), id).toMatch(/\/tx\/abc123$/);
      expect(a.target, id).toBe("_blank");
      expect(a.classList.contains("ghost"), id).toBe(true);
      expect(a.dataset.ico, id).toBe("candado");
      expect(a.dataset.i, id).toBe("selloVer");
    }
    app.frozen = { names: ["Ana", "Beto"], listHash: "x", ts: 0, at: "-", prize: "", round: 1 };
    ponerVerSello();
    for (const id of ["btn-sello-espera", "btn-sello"]) {
      const a = document.getElementById(id) as HTMLAnchorElement;
      expect(a.hidden, id).toBe(true);
      expect(a.hasAttribute("href"), id).toBe(false);
    }
  });

  it("con la lista cerrada va en Opciones, y con el resultado en Más, al lado de Registro", async () => {
    const { initPlegables } = await import("./plegable");
    initPlegables();
    expect(document.getElementById("mas-ajustes")?.contains(document.getElementById("btn-sello-espera"))).toBe(true);
    const mas = document.getElementById("mas-resultado") as HTMLElement;
    expect(mas.contains(document.getElementById("btn-sello"))).toBe(true);
    expect(document.getElementById("btn-registro")?.nextElementSibling?.id).toBe("btn-sello");
  });

  it("el texto del botón está en los dos idiomas, sin flecha", () => {
    expect(T.es.selloVer).toBe("Sello");
    expect(T.en.selloVer).toBe("Seal");
  });

  it("se pinta cada vez que se pinta el número del sorteo y cuando el sello entra tarde", () => {
    const freeze = readFileSync(join(process.cwd(), "src", "ui", "freeze.ts"), "utf8");
    const numero = /export function pintarNumeroDelSorteo\(\): void \{[\s\S]*?\n\}/.exec(freeze)?.[0] ?? "";
    expect(numero).toContain("ponerVerSello();");
    const tarde = /function alEntrarElSello\([\s\S]*?\n\}/.exec(freeze)?.[0] ?? "";
    expect(tarde).toContain("ponerVerSello();");
  });
});
