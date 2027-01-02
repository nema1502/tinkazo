import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lasEtapas } from "./etapas-del-armado";

describe("las etapas del armado (#1000, segunda parte)", () => {
  it("corre cada etapa en orden y después de soltar el turno: ninguna arranca a mitad del armado", async () => {
    const hechas: string[] = [];
    const armado = lasEtapas(
      [() => hechas.push("uno"), () => hechas.push("dos"), () => hechas.push("tres")],
      () => false,
      () => () => undefined,
    );
    expect(hechas).toEqual([]);
    await armado;
    expect(hechas).toEqual(["uno", "dos", "tres"]);
  });

  it("si se retoma sin tocar Sellar al ceder el turno, espera el resultado aunque la lista siga sellada", async () => {
    vi.useFakeTimers();
    try {
      let sellada = false, resultado = false;
      const hechas: string[] = [];
      const armado = lasEtapas(
        [() => hechas.push("uno"), () => hechas.push("dos")],
        () => sellada,
        () => () => undefined,
        () => sellada && !resultado,
      );
      sellada = true;
      await vi.advanceTimersByTimeAsync(6000);
      expect(hechas).toEqual([]);
      resultado = true;
      await vi.advanceTimersByTimeAsync(6000);
      expect(hechas).toEqual(["uno", "dos"]);
      await armado;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("con un sorteo ya en marcha corre todo en el acto, como la barra", async () => {
    const hechas: string[] = [];
    const armado = lasEtapas([() => hechas.push("uno"), () => hechas.push("dos")], () => true, () => () => undefined);
    expect(hechas).toEqual(["uno", "dos"]);
    await armado;
  });

  it("si tocan Sellar con etapas pendientes se terminan antes de sellar, y no se vuelven a correr", async () => {
    let oyente: (() => void) | null = null;
    let sueltos = 0;
    const hechas: string[] = [];
    const armado = lasEtapas(
      [() => hechas.push("uno"), () => hechas.push("dos")],
      () => false,
      (fn) => {
        oyente = fn;
        return () => {
          sueltos++;
          oyente = null;
        };
      },
    );
    const avisar = oyente!;
    avisar();
    avisar();
    expect(hechas).toEqual(["uno", "dos"]);
    expect(sueltos).toBe(1);
    await armado;
    expect(hechas).toEqual(["uno", "dos"]);
  });

  it("después de la última etapa suelta el toque de Sellar y la promesa queda cumplida", async () => {
    let sueltos = 0;
    const armado = lasEtapas(
      [() => undefined],
      () => false,
      () => () => {
        sueltos++;
      },
    );
    await armado;
    expect(sueltos).toBe(1);
  });

  it("si una etapa se rompe, el error se avisa, las que siguen corren igual y el mundo no queda esperando", async () => {
    vi.useFakeTimers();
    try {
      const hechas: string[] = [];
      let listo = false;
      const rota = (): void => {
        throw new Error("no estaba la pieza");
      };
      void lasEtapas([rota, () => hechas.push("dos")], () => false, () => () => undefined).then(() => (listo = true));
      await expect(vi.advanceTimersByTimeAsync(100)).rejects.toThrow("no estaba la pieza");
      await vi.advanceTimersByTimeAsync(100);
      expect(hechas).toEqual(["dos"]);
      expect(listo).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si se rompe justo al tocar Sellar, el toque sigue su camino", async () => {
    vi.useFakeTimers();
    try {
      let tocar = (): void => undefined;
      const hechas: string[] = [];
      const rota = (): void => {
        throw new Error("no estaba la pieza");
      };
      void lasEtapas([rota, () => hechas.push("dos")], () => false, (fn) => {
        tocar = fn;
        return () => undefined;
      });
      expect(tocar).not.toThrow();
      expect(hechas).toEqual(["dos"]);
      await expect(vi.advanceTimersByTimeAsync(100)).rejects.toThrow("no estaba la pieza");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("main.ts arma la herramienta por etapas y no repite las visuales sueltas", () => {
  const main = readFileSync(join(process.cwd(), "src/main.ts"), "utf8");

  it("llama a las etapas con el sorteo y el toque de Sellar", () => {
    expect(main).toContain("lasEtapas(");
    expect(main).toContain("lasEtapas(elMundo ? [armarLaMesa] : [], enPlenoSorteo, alCambiarElToqueDeSellar, sigueEnSorteo);");
    expect(main).toContain("\nif (!elMundo) armarLaMesa();");
  });

  it("la barra va en la cola detrás de la mesa: adelante se medía dos veces", () => {
    expect(main.indexOf("laBarraDespues(iniciarBarra")).toBeGreaterThan(main.indexOf("const armado = lasEtapas("));
    expect(main.indexOf("setTimeout(iniciarBarra)")).toBeGreaterThan(main.indexOf("const armado = lasEtapas("));
  });

  it("las visuales que se fueron a su archivo ya no se llaman en main.ts", () => {
    for (const suelta of [
      "\niniciarControlesDelEstadio();",
      "\niniciarLogoEnElEstadio();",
      "\nconectarVitrina(",
      "\niniciarFicha();",
      "\nponerPaginaDeLaMesa(",
      "\nmontarMomentos();",
    ]) {
      expect(main).not.toContain(suelta);
    }
  });

  it("los controles de la herramienta y los avisos no esperan las etapas visuales", () => {
    const inicio = main.slice(0, main.indexOf("const armado = lasEtapas("));
    const visual = readFileSync(join(process.cwd(), "src/ui/arranque-visual.ts"), "utf8");
    for (const llamada of [
      "iniciarLaMarcaSiHay();",
      "montarAvisoDePlata();",
      "initStandSala();",
      "ponerElBotonDeLosCelulares(enPlenoSorteo);",
      "iniciarFeedback(",
      "installVersionNotice(",
      "iniciarTerminosAlSellar(",
      "initLumaAyuda();",
    ]) {
      expect(inicio).toContain("\n" + llamada);
      expect(visual).not.toContain(llamada);
    }
  });

  it("si el mundo no baja, la mesa se muestra recién cuando está armada", () => {
    expect(main).toMatch(/\.catch\(async \(e: unknown\) => \{\s*console\.warn\("\[mundo\] queda la mesa", e\);\s*(?:\/\/[^\n]*\n\s*)*await armado;\s*quedaLaMesa\(\);\s*\}\)/);
  });

  it("lo que la herramienta necesita para responder un toque sigue en main.ts, en su orden", () => {
    expect(main.indexOf("\nbindParticipants();")).toBeGreaterThan(0);
    expect(main.indexOf("\ninitVistas();")).toBeGreaterThan(0);
    expect(main.indexOf("\ninitWalletUI();")).toBeGreaterThan(main.indexOf("\ninitVistas();"));
    expect(main.indexOf("\niniciarRed(")).toBeGreaterThan(main.indexOf("\ninitStand("));
    expect(main.indexOf("\nrefreshFreezeLabel();")).toBeGreaterThan(0);
    expect(main.indexOf("\nelse laBarraDespues(iniciarBarra, enPlenoSorteo, alCambiarElToqueDeSellar);")).toBeGreaterThan(0);
  });
});
