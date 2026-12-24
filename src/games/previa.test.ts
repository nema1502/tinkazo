import { afterEach, describe, expect, it } from "vitest";
import { abrirPrevia, dejarPendiente, enLaPrevia, mundoArmado } from "./previa";

/** Lo caro se paga mientras la sala lee el título, y el mundo se muestra recién cuando está entero (#851). */

afterEach(() => abrirPrevia(false));

describe("la previa", () => {
  it("sin nada pendiente, el mundo se muestra enseguida", () => {
    abrirPrevia(true);
    expect(enLaPrevia()).toBe(true);
    expect(mundoArmado()).toBe(true);
  });

  it("da un paso por cuadro hasta que no queda nada, y no lo vuelve a llamar", () => {
    let pasos = 0;
    abrirPrevia(true);
    dejarPendiente(() => ++pasos === 3);
    expect([mundoArmado(), mundoArmado(), mundoArmado(), mundoArmado()]).toEqual([false, false, true, true]);
    expect(pasos).toBe(3);
  });

  it("con el juego ya corriendo no se guarda nada, y lo que quedó a medias se olvida", () => {
    dejarPendiente(() => false);
    expect(mundoArmado()).toBe(true);
    abrirPrevia(true);
    dejarPendiente(() => false);
    abrirPrevia(false);
    expect(mundoArmado()).toBe(true);
  });
});
