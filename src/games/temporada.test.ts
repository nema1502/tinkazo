import { afterEach, describe, expect, it, vi } from "vitest";
import { roundAt } from "../protocol/quicknet-hora";
import { temporadaDe } from "./temporada";

/** La ronda que se publica en esa hora de Bolivia. */
const rondaDe = (horaBoliviana: string): number => roundAt(Date.parse(horaBoliviana + "-04:00") / 1000);

describe("temporada de la ronda sellada", () => {
  it.each([
    ["2026-11-30T23:59:59", null],
    ["2026-12-01T00:00:00", "navidad"],
    ["2026-12-31T23:59:57", "navidad"],
    ["2027-01-01T00:00:00", null],
    ["2027-01-06T12:00:00", null],
    ["2028-12-25T12:00:00", "navidad"],
    ["2029-01-01T00:00:00", null],
  ])("%s en Bolivia da %s", (fecha, esperada) => {
    expect(temporadaDe(rondaDe(fecha), "")).toBe(esperada);
  });

  it("fuera de la ventana no hay temporada ningún día del año", () => {
    const conNavidad: string[] = [];
    for (let d = Date.parse("2026-01-01T12:00:00-04:00"); d < Date.parse("2027-01-01T12:00:00-04:00"); d += 86_400_000) {
      if (temporadaDe(roundAt(d / 1000), "") !== null) conNavidad.push(new Date(d).toISOString().slice(5, 10));
    }
    const dias = (mes: string, hasta: number): string[] => Array.from({ length: hasta }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
    expect(conNavidad).toEqual(dias("12", 31));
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

describe("dos aparatos con la misma ronda", () => {
  const husoDeAntes = process.env.TZ;
  afterEach(() => {
    vi.useRealTimers();
    if (husoDeAntes === undefined) delete process.env.TZ;
    else process.env.TZ = husoDeAntes;
  });

  it("eligen lo mismo con otra fecha en el reloj y en otro huso", () => {
    // Los bordes de la ventana, donde el día de cada huso es distinto, y dos días de adentro y de afuera.
    const rondas = ["2026-11-30T23:59:57", "2026-12-01T00:00:00", "2026-12-24T22:00:00", "2026-12-31T23:59:57", "2027-01-01T00:00:00", "2027-07-15T12:00:00"].map(rondaDe);
    const esperado = [null, "navidad", "navidad", "navidad", null, null];
    const corrimientos = new Set<number>();
    for (const huso of ["America/La_Paz", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Asia/Kolkata", "America/Santiago"]) {
      for (const reloj of ["2020-02-29T03:00:00Z", "2026-12-25T00:00:00Z", "2027-01-01T04:00:00Z", "2031-08-06T15:00:00Z"]) {
        process.env.TZ = huso;
        vi.useFakeTimers({ now: Date.parse(reloj) });
        corrimientos.add(new Date(Date.parse("2026-12-25T00:00:00Z")).getTimezoneOffset());
        expect(rondas.map((r) => temporadaDe(r, "")), `${huso} ${reloj}`).toEqual(esperado);
        vi.useRealTimers();
      }
    }
    // El huso cambió de verdad en cada vuelta: si no, esta prueba no estaría probando nada.
    expect(corrimientos.size).toBe(5);
  });
});
