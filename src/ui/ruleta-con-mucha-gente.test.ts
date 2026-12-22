import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ofrece3D } from "../games/tres/ofrecidos";

/** Con más de doscientas personas la ruleta no entra: el sorteo pasa a otro juego en 3D, y el aviso no promete uno que no va. */
describe("la ruleta con mucha gente", () => {
  let T: typeof import("../i18n").T;
  let estado: typeof import("../state");
  beforeAll(async () => {
    // `state.ts` lee la dirección al cargarse, y esto corre en Node.
    vi.stubGlobal("location", { search: "" });
    estado = await import("../state");
    ({ T } = await import("../i18n"));
  });

  it("pasa a un juego que se ve en 3D, con pocos premios y con muchos", () => {
    for (const premios of [1, 8, 9, 40]) expect(ofrece3D(estado.juegoQueSeJuega("wheel", estado.WHEEL_MAX + 1, premios, true))).toBe(true);
  });

  it("el aviso dice hasta cuántos llega y no nombra la tómbola", () => {
    const aviso = { es: T.es.wheelCap, en: T.en.wheelCap };
    for (const texto of Object.values(aviso)) {
      expect(texto).toContain(String(estado.WHEEL_MAX));
      expect(texto).not.toMatch(/t[oó]mbola|drum/i);
    }
    // El texto que trae la página antes de que corra el código es el mismo.
    expect(readFileSync("index.html", "utf8")).toContain(`data-i="wheelCap">${aviso.es}</p>`);
  });
});
