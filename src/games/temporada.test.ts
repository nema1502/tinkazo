import { describe, expect, it } from "vitest";
import { roundAt } from "../protocol/quicknet-hora";
import { temporadaDe } from "./temporada";

describe("temporada de la ronda sellada", () => {
  it.each([
    ["2026-11-30T23:59:59", null],
    ["2026-12-01T00:00:00", "navidad"],
    ["2027-01-06T23:59:59", "navidad"],
    ["2027-01-07T00:00:00", null],
    ["2028-12-25T12:00:00", "navidad"],
    ["2029-01-07T00:00:00", null],
  ])("%s en Bolivia → %s", (fecha, esperada) => {
    const ronda = roundAt(Date.parse(fecha + "-04:00") / 1000);
    expect(temporadaDe(ronda, "")).toBe(esperada);
  });

  it("respeta la vista solicitada incluso fuera de fecha o sin ronda", () => {
    const diciembre = roundAt(Date.parse("2026-12-24T12:00Z") / 1000);
    expect(temporadaDe(diciembre, "?temporada=ninguna")).toBeNull();
    expect(temporadaDe(diciembre, "?temporada=otra")).toBe("navidad");
    expect(temporadaDe(1, "?temporada=navidad")).toBe("navidad");
    expect(temporadaDe(undefined, "?temporada=navidad")).toBe("navidad");
    expect(temporadaDe(undefined, "")).toBeNull();
  });
});
