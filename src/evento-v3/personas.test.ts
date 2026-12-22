import { describe, expect, it } from "vitest";
import { groupOf, resolveAbsences } from "../protocol/v3";
import { cuantasPersonas, leerAusencias, personaDe, resolverTanda } from "./personas";

/** Ana tiene tres líneas y Beto dos. */
const LISTA = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto (1/2)", "Beto (2/2)", "Nora", "Luz", "Iván", "Rosa"];
const [ANA1, ANA2, ANA3, BETO1, BETO2, NORA, LUZ, IVAN] = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const nombreDe = (linea: number): string => LISTA[linea] ?? "";
const tanda = (premios: number, ...elegidas: number[]): { premios: number; suplentes: number; elegidas: number[] } => ({ premios, suplentes: elegidas.length - premios, elegidas });
const motivos = (r: ReturnType<typeof resolverTanda>): string[] => (r?.ausencias ?? []).map((a) => `${a.lugar}:${a.motivo}`);

describe("de quién es cada línea", () => {
  it("lee las participaciones con la regla del protocolo", () => {
    expect(personaDe("Ana Quispe (2/3)")).toBe("Ana Quispe");
    for (const otra of ["Ana Quispe", "Ana Quispe(2/3)", "Ana Quispe (0/3)", "Ana Quispe (1/11)"]) expect(personaDe(otra)).toBe(otra);
    expect(cuantasPersonas(LISTA)).toBe(6);
  });

  it("un nombre solo y el mismo con participaciones son la misma persona, aunque el protocolo no los agrupe", () => {
    expect([groupOf("Ana"), groupOf("Ana (1/2)")]).toEqual([null, "Ana"]);
    expect(cuantasPersonas(["Ana", "Ana (1/2)", "Ana (2/2)"])).toBe(1);
    const r = resolverTanda(tanda(2, 0, 1, 2), (linea) => ["Ana", "Ana (1/2)", "Nora"][linea] ?? "", []);
    expect(motivos(r)).toEqual(["1:otro-premio"]);
    expect(r?.duenos).toEqual([0, 2]);
  });
});

describe("quién se lleva cada premio", () => {
  it("sin nada que cambiar, cada premio es de quien salió", () => {
    const r = resolverTanda(tanda(2, NORA, ANA1, LUZ), nombreDe, []);
    expect(r).toMatchObject({ ausencias: [], duenos: [NORA, ANA1], usadas: [NORA, ANA1], sinDueno: [], suplentesLibres: 1 });
  });

  it("la misma persona sale dos veces: se queda con el premio mayor y el otro pasa al suplente", () => {
    const r = resolverTanda(tanda(3, ANA2, NORA, ANA1, LUZ, IVAN), nombreDe, []);
    expect(motivos(r)).toEqual(["2:otro-premio"]);
    expect(r?.duenos).toEqual([ANA2, NORA, LUZ]);
    expect(r?.usadas).toEqual([ANA2, NORA, ANA1, LUZ]);
    expect(r?.suplentesLibres).toBe(1);
  });

  it("gana Ana, no está, y la suplente es otra línea de Ana: se saltea", () => {
    const r = resolverTanda(tanda(1, ANA1, ANA3, NORA), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "1:misma-persona"]);
    expect(r?.duenos).toEqual([NORA]);
    expect(r?.ausencias.map((a) => a.para)).toEqual([ANA3, NORA]);
  });

  it("el suplente ya tiene un premio de esa tanda: se saltea y nadie pierde el suyo", () => {
    // Beto ya tiene el segundo premio. Al faltar Nora, el suplente es la otra línea de Beto.
    const r = resolverTanda(tanda(2, NORA, BETO1, BETO2, LUZ), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "2:otro-premio"]);
    expect(r?.duenos).toEqual([LUZ, BETO1]);
  });

  it("falta quien había quedado con un solo premio de los dos que le salieron", () => {
    const r = resolverTanda(tanda(2, ANA1, ANA2, NORA, ANA3, LUZ), nombreDe, [0]);
    expect(motivos(r)).toEqual(["1:otro-premio", "0:no-estaba", "3:misma-persona"]);
    expect(r?.duenos).toEqual([LUZ, NORA]);
  });

  it("si no quedan suplentes, el premio queda sin dueño", () => {
    const r = resolverTanda(tanda(1, ANA1, ANA2, ANA3), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "1:misma-persona", "2:misma-persona"]);
    expect(r).toMatchObject({ duenos: [null], lugares: [null], sinDueno: [0], suplentesLibres: 0 });
  });

  it("sigue el orden del toque", () => {
    const t = tanda(2, NORA, LUZ, IVAN, 8);
    expect(resolverTanda(t, nombreDe, [1, 0])?.duenos).toEqual([8, IVAN]);
    expect(resolverTanda(t, nombreDe, [0, 1])?.duenos).toEqual([IVAN, 8]);
    // El suplente que cubrió un premio tampoco está.
    expect(resolverTanda(t, nombreDe, [0, 2])?.duenos).toEqual([8, LUZ]);
  });

  it("tocar un lugar que no tiene ningún premio no vale", () => {
    const t = tanda(1, NORA, LUZ);
    expect(resolverTanda(t, nombreDe, [1])).toBeNull();
    expect(resolverTanda(t, nombreDe, [0, 0])).toBeNull();
    expect(resolverTanda(t, nombreDe, [7])).toBeNull();
    // El segundo lugar de Ana ya cedió solo: no lo tiene nadie.
    expect(resolverTanda(tanda(2, ANA1, ANA2, NORA), nombreDe, [1])).toBeNull();
  });

  it("quien solo tiene lo declarado lee los mismos motivos y los mismos dueños", () => {
    const casos = [
      { t: tanda(3, ANA2, NORA, ANA1, LUZ, IVAN), tocadas: [1, 0] },
      { t: tanda(2, ANA1, ANA2, NORA, ANA3, LUZ), tocadas: [0] },
      { t: tanda(2, NORA, BETO1, BETO2, LUZ), tocadas: [0, 1] },
    ];
    for (const { t, tocadas } of casos) {
      const r = resolverTanda(t, nombreDe, tocadas);
      const declaradas = r?.ausencias.map((a) => a.lugar) ?? [];
      expect(leerAusencias(t, nombreDe, declaradas)).toEqual(r);
      expect(resolveAbsences(t.premios, t.suplentes, declaradas)?.owners).toEqual(r?.lugares);
    }
  });

  it("una declaración que no sigue la regla del protocolo no se lee", () => {
    expect(leerAusencias(tanda(1, NORA, LUZ), nombreDe, [1])).toBeNull();
    expect(() => leerAusencias({ premios: 1, suplentes: 1, elegidas: [NORA] }, nombreDe, [])).toThrow(RangeError);
  });
});
