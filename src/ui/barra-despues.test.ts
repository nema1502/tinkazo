// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../state";
import { laBarraDespues } from "./barra-despues";
import { alCambiarElToqueDeSellar, marcarTocoSellar } from "./logo-a-tiempo";
import { initSiguiente, pasoActual } from "./siguiente";

const nunca = (): boolean => false;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  marcarTocoSellar(false);
  app.frozen = null;
  app.drawn = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("la barra de lo que sigue espera a que el navegador atienda los botones (#1000)", () => {
  it("no corre en el mismo turno: cede el turno con setTimeout cuando no hay scheduler.yield", async () => {
    const iniciar = vi.fn();
    laBarraDespues(iniciar, nunca, alCambiarElToqueDeSellar);
    expect(iniciar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it("usa scheduler.yield cuando existe, sin esperar un temporizador", async () => {
    const cedido = vi.fn(async () => undefined);
    vi.stubGlobal("scheduler", { yield: cedido });
    const iniciar = vi.fn();
    laBarraDespues(iniciar, nunca, alCambiarElToqueDeSellar);
    expect(cedido).toHaveBeenCalledTimes(1);
    expect(iniciar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it("si alguien toca Sellar antes de su turno, se arma antes de que el sello siga, y una sola vez", async () => {
    const orden: string[] = [];
    laBarraDespues(() => orden.push("barra"), nunca, alCambiarElToqueDeSellar);
    marcarTocoSellar(true);
    orden.push("sello");
    marcarTocoSellar(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(orden).toEqual(["barra", "sello"]);
  });

  it("con un sorteo ya a la vista se arma en el acto, sin esperar a que haya otra lista", async () => {
    const iniciar = vi.fn();
    laBarraDespues(iniciar, () => true, alCambiarElToqueDeSellar);
    expect(iniciar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });
});

describe("la página de verdad: el paso que sigue aparece igual al terminar", () => {
  const html = readFileSync("index.html", "utf8");
  const sello = { names: ["Ana", "Beto", "Nora"], listHash: "ab", ts: 1, at: "-", prize: "", round: 1 };

  beforeEach(() => {
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    delete document.body.dataset.paso;
    document.getElementById("names")!.innerHTML = "<li>Ana</li><li>Beto</li><li>Nora</li>";
  });

  it("antes de que la barra esté armada, el paso ya se sabe: Cómo se usa abre en su tarjeta", () => {
    expect(pasoActual()).toBe(2);
    app.frozen = sello;
    expect(pasoActual()).toBe(3);
  });

  it("quien toca Sellar enseguida ve el paso 3 en la espera y el 4 con el resultado", async () => {
    laBarraDespues(() => initSiguiente({ segundos: () => 0 }), () => app.frozen !== null, alCambiarElToqueDeSellar);
    expect(document.body.dataset.paso).toBeUndefined();
    marcarTocoSellar(true);
    expect(document.body.dataset.paso).toBe("2");
    app.frozen = sello;
    marcarTocoSellar(false);
    const { actualizarPaso } = await import("./siguiente");
    actualizarPaso();
    expect(document.body.dataset.paso).toBe("3");
    app.drawn = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [1] };
    document.getElementById("winner-box")!.style.display = "block";
    actualizarPaso();
    expect(document.body.dataset.paso).toBe("4");
    expect(document.querySelector("#pasos li.actual")?.getAttribute("data-paso")).toBe("4");
  });
});

describe("main.ts arma la barra por el camino de siempre (#1000)", () => {
  it("sin toque temprano en cola, la barra se mide después de los botones, y un toque de Sellar la arma antes", () => {
    const fuente = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");
    expect(fuente).toContain("else laBarraDespues(iniciarBarra, enPlenoSorteo, alCambiarElToqueDeSellar);");
    expect(fuente).not.toContain("else iniciarBarra();");
    // Con un toque temprano en cola se sigue midiendo después de ese toque, como hoy.
    expect(fuente).toContain("setTimeout(iniciarBarra)");
  });
});
