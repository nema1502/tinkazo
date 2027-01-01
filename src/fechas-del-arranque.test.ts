import { expect, it, vi } from "vitest";

it("al cargar las fechas de los textos no arranca Intl y se leen igual en los dos idiomas", async () => {
  vi.resetModules();
  const Original = Intl.DateTimeFormat;
  const formato = vi.spyOn(Intl, "DateTimeFormat");
  try {
    const { DIA_DE_LOS_NOMBRES, LOS_NOMBRES_DESDE } = await import("./video-desde");
    const { DIA_DE_LAS_VISITAS, LAS_VISITAS_DESDE } = await import("./visitas-desde");
    for (const [dia, texto] of [
      [DIA_DE_LOS_NOMBRES, LOS_NOMBRES_DESDE],
      [DIA_DE_LAS_VISITAS, LAS_VISITAS_DESDE],
    ] as const) {
      for (const idioma of ["es", "en"] as const) {
        const original = new Original(idioma === "es" ? "es" : "en-US", { dateStyle: "long", timeZone: "UTC" });
        expect(texto[idioma]).toBe(original.format(new Date(dia)));
      }
    }
    expect(formato).not.toHaveBeenCalled();
  } finally {
    formato.mockRestore();
  }
});
