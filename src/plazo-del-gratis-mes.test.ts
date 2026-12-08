import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANTICIPO_GRATIS_MES_MS, hastaDelGratisMes } from "./plazo-del-gratis-mes";

/**
 * El plazo de respaldo del gratis por mes en el sitio: vence en el mismo instante en que el servicio cambia de mes, 24 horas
 * antes del fin del mes de Bolivia (UTC-4). La misma cuenta contra lo que contesta el servicio está en
 * `workers/patrocinio/src/altas-mensual.test.ts`.
 */

const en = (iso: string): number => Date.parse(iso);

describe("hasta cuándo vale lo sabido del gratis por mes, con el cambio de mes del servicio", () => {
  it("el anticipo es el mismo del servicio: 24 horas", () => {
    expect(ANTICIPO_GRATIS_MES_MS).toBe(24 * 3_600_000);
    const config = readFileSync(new URL("../workers/patrocinio/src/config.ts", import.meta.url), "utf8");
    expect(config).toContain("export const ANTICIPO_GRATIS_MES_MS = 24 * 3_600_000;");
  });

  it.each([
    // Noviembre de 2026: el mes de Bolivia termina el 1 de diciembre a las 04:00 UTC y el servicio cambia 24 horas antes.
    ["un minuto antes del cambio", "2026-11-30T03:59:00.000Z", "2026-11-30T04:00:00.001Z"],
    ["justo en el cambio, que todavía es noviembre", "2026-11-30T04:00:00.000Z", "2026-11-30T04:00:00.001Z"],
    ["un milisegundo después, ya diciembre para el servicio", "2026-11-30T04:00:00.001Z", "2026-12-31T04:00:00.001Z"],
    ["el último minuto de noviembre", "2026-12-01T03:59:00.000Z", "2026-12-31T04:00:00.001Z"],
    ["el primer minuto de diciembre", "2026-12-01T04:00:00.000Z", "2026-12-31T04:00:00.001Z"],
    // Diciembre: el cambio que sigue cae en el año siguiente.
    ["un minuto antes del cambio de diciembre", "2026-12-31T03:59:00.000Z", "2026-12-31T04:00:00.001Z"],
    ["justo en el cambio de diciembre", "2026-12-31T04:00:00.000Z", "2026-12-31T04:00:00.001Z"],
    ["el último minuto de diciembre", "2027-01-01T03:59:00.000Z", "2027-01-31T04:00:00.001Z"],
    ["el primer minuto de enero", "2027-01-01T04:00:00.000Z", "2027-01-31T04:00:00.001Z"],
    // Febrero de 2027, de 28 días: el cambio es el 28 a las 00:00 de La Paz.
    ["un minuto antes del cambio de febrero", "2027-02-28T03:59:00.000Z", "2027-02-28T04:00:00.001Z"],
    ["justo en el cambio de febrero", "2027-02-28T04:00:00.000Z", "2027-02-28T04:00:00.001Z"],
    ["el último minuto de febrero", "2027-03-01T03:59:00.000Z", "2027-03-31T04:00:00.001Z"],
    ["el primer minuto de marzo", "2027-03-01T04:00:00.000Z", "2027-03-31T04:00:00.001Z"],
    // Febrero de 2028, de 29 días: el cambio es el 29.
    ["un minuto antes del cambio de febrero de 29 días", "2028-02-29T03:59:00.000Z", "2028-02-29T04:00:00.001Z"],
    ["el último minuto de febrero de 29 días", "2028-03-01T03:59:00.000Z", "2028-03-31T04:00:00.001Z"],
  ])("%s", (_nombre, ahora, hasta) => {
    expect(hastaDelGratisMes(en(ahora))).toBe(en(hasta));
  });

  it("siempre vence después de ahora y antes de los 32 días que el sitio acepta del servicio", () => {
    const desde = en("2026-11-01T04:00:00.000Z");
    for (let ms = desde; ms < desde + 400 * 24 * 3_600_000; ms += 3_600_000 + 7) {
      const hasta = hastaDelGratisMes(ms);
      expect(hasta).toBeGreaterThan(ms);
      expect(hasta - ms).toBeLessThan(32 * 24 * 3_600_000);
    }
  });
});
