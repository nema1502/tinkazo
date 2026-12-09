import { describe, expect, it } from "vitest";
import { accionDeLugaresCorrecta, bordeParaLoQueSigue, leerLugaresDelResultado } from "./flujo-lugares.mjs";

describe("la lectura visible de los lugares del mismo sello", () => {
  it("un contador intermedio pide mostrar el lugar que sigue", () => {
    expect(leerLugaresDelResultado({ contador: "Lugar 1 de 2", boton: "Siguiente premio" })).toEqual({ actual: 1, total: 2, pendientes: true });
    expect(leerLugaresDelResultado({ contador: "Place 1 of 3: Bike", boton: "Next prize" })).toEqual({ actual: 1, total: 3, pendientes: true });
  });

  it("el último lugar ya no pide otro del mismo sello", () => {
    const ultimo = leerLugaresDelResultado({ contador: "Lugar 2 de 2: Bici", boton: "Siguiente premio (quedan 16)" });
    expect(ultimo).toEqual({ actual: 2, total: 2, pendientes: false });
    expect(leerLugaresDelResultado({ contador: "Place 3 of 3", boton: "Next prize (16 left)" })).toEqual({ actual: 3, total: 3, pendientes: false });
  });

  it("el botón sin conteo también avisa que queda otro lugar si el contador no se puede leer", () => {
    expect(leerLugaresDelResultado({ contador: "", boton: "Siguiente premio" })).toEqual({ actual: null, total: null, pendientes: true });
    expect(leerLugaresDelResultado({ contador: "", boton: "Next prize" })).toEqual({ actual: null, total: null, pendientes: true });
  });

  it("sin progresión no inventa lugares y normaliza los espacios del botón", () => {
    expect(leerLugaresDelResultado({ contador: "", boton: "Siguiente premio (quedan 16)" })).toBeNull();
    expect(leerLugaresDelResultado({ contador: "", boton: "Next prize (16 left)" })).toBeNull();
    expect(leerLugaresDelResultado({ contador: "Lugar 0 de 0", boton: "Otra acción" })).toBeNull();
  });
});

describe("la acción principal del resultado con lugares", () => {
  const pendiente = { actual: 1, total: 2, pendientes: true };
  const ultimo = { actual: 2, total: 2, pendientes: false };

  it("mientras queda otro lugar exige el botón sin conteo y la línea del lugar que sigue", () => {
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Sigue el lugar 2 de 2." })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio (quedan 16)", linea: "Sigue el lugar 2 de 2." })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Quedan 16 personas sin premio." })).toBe(false);
  });

  it("hace la misma comprobación en inglés", () => {
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Next prize", linea: "Place 2 of 2 is next." })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Next prize (16 left)", linea: "Place 2 of 2 is next." })).toBe(false);
  });

  it("si solo se puede leer el botón, la línea igual tiene que anunciar un lugar", () => {
    const lugares = { actual: null, total: null, pendientes: true };
    expect(accionDeLugaresCorrecta({ lugares, boton: "Siguiente premio", linea: "Sigue el lugar 2 de 2." })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares, boton: "Next prize", linea: "16 people are left without a prize." })).toBe(false);
  });

  it("el conteo de quedan vuelve al terminar los lugares o cuando no hay progresión", () => {
    expect(accionDeLugaresCorrecta({ lugares: ultimo, boton: "Siguiente premio (quedan 16)", linea: "Quedan 16 personas sin premio." })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: ultimo, boton: "Siguiente premio", linea: "Quedan 16 personas sin premio." })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: null, boton: "Next prize (16 left)", linea: "16 people are left without a prize." })).toBe(true);
  });
});

describe("el borde desde el que se mide lo que sigue", () => {
  it("usa el último elemento visible entre ganadores, contador y línea", () => {
    const cajas = {
      ganadores: { bottom: 400 },
      lugarActual: { bottom: 510 },
      lugaresFijos: { bottom: 620 },
    };
    expect(bordeParaLoQueSigue(cajas)).toBe(620);
    expect(bordeParaLoQueSigue({ ...cajas, lugarActual: { bottom: 700 } })).toBe(700);
  });

  it("sin esas ayudas visibles conserva el borde de los ganadores", () => {
    expect(bordeParaLoQueSigue({ ganadores: { bottom: 400 }, lugarActual: null, lugaresFijos: null })).toBe(400);
    expect(bordeParaLoQueSigue({ ganadores: null, lugarActual: null, lugaresFijos: null })).toBeNull();
  });
});
