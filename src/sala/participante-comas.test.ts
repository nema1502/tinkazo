import { describe, expect, it } from "vitest";
import { canonicalList, listHash } from "../protocol/canonical";
import { type RondaViva, ganadoresDe, listaEnOrden, resultadoPersonal } from "./participante";
import { comprobarNombre } from "./filtro";

/**
 * Un nombre con coma que llegó de una página del celular de antes: la pantalla lo lee sin la coma y sella esa lista. El
 * celular tiene que armar la misma lista para que su huella coincida y para que quien ganó lea que le tocó.
 */
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Lo que sella la pantalla: cada nombre ya revisado, uno por línea. */
function rondaDeLaPantalla(crudos: string[], k = 1): RondaViva {
  const lista = crudos.map((c) => {
    const v = comprobarNombre(c);
    if (v.estado === "descartar") throw new Error("no debería descartarse");
    return v.nombre;
  });
  const sellada = canonicalList(lista.join("\n"));
  return { r: 7, randomness: "ab".repeat(32), listHash: hex(listHash(sellada)), k };
}

describe("el nombre con coma en el celular", () => {
  const crudos = ["Mamani Quispe, Juan", "Mamani Quispe, Rosa", "Ana Pérez"];

  it("la lista del celular coincide con la que selló la pantalla", () => {
    const ronda = rondaDeLaPantalla(crudos, 2);
    const nombres = new Map(crudos.map((c, i) => [i + 1, c] as const));
    const ganadores = ganadoresDe(listaEnOrden(nombres), ronda);
    expect(ganadores).not.toBeNull();
    expect(ganadores).toHaveLength(2);
    for (const g of ganadores ?? []) expect(g).not.toContain(",");
  });

  it("quien ganó lee que le tocó, y quien no, que no", () => {
    const ronda = rondaDeLaPantalla(crudos, 1);
    const ganadores = ganadoresDe(crudos, ronda) as string[];
    expect(ganadores).toHaveLength(1);
    const resultados = crudos.map((c) => resultadoPersonal(crudos, ronda, c));
    expect(resultados.filter((r) => r === "te-toco")).toHaveLength(1);
    expect(resultados.filter((r) => r === "no-gano")).toHaveLength(2);
    expect(resultados).not.toContain("lista-distinta");
  });

  it("dos personas con los mismos apellidos siguen siendo dos", () => {
    const ronda = rondaDeLaPantalla(["Mamani Quispe, Juan", "Mamani Quispe, Rosa"], 1);
    expect(ganadoresDe(["Mamani Quispe, Juan", "Mamani Quispe, Rosa"], ronda)).toHaveLength(1);
  });

  it("el nombre que ya llegó sin coma sigue dando lo mismo", () => {
    const limpios = ["Mamani Quispe Juan", "Mamani Quispe Rosa", "Ana Pérez"];
    const ronda = rondaDeLaPantalla(crudos, 1);
    expect(ganadoresDe(limpios, ronda)).toEqual(ganadoresDe(crudos, ronda));
  });

  it("con una pantalla de antes, que cortó un nombre en la coma, nadie lee un resultado que puede ser de otra persona", () => {
    // Ana entró desde una página nueva y «Ana, Rosa» desde una de antes: la pantalla de antes las selló como una sola.
    const nombres = ["Ana", "Ana, Rosa", "Beto"];
    const sellada = canonicalList(nombres.join("\n"));
    expect(sellada).toEqual(["Ana", "Beto"]);
    for (const k of [1, 2]) {
      const ronda: RondaViva = { r: 7, randomness: "ab".repeat(32), listHash: hex(listHash(sellada)), k };
      expect(ganadoresDe(nombres, ronda)).not.toBeNull();
      expect(resultadoPersonal(nombres, ronda, "Ana")).toBe("lista-distinta");
      expect(resultadoPersonal(nombres, ronda, "Ana, Rosa")).toBe("lista-distinta");
      // Quien no se confunde con nadie sí lee lo suyo.
      expect(resultadoPersonal(nombres, ronda, "Beto")).not.toBe("lista-distinta");
    }
  });
});
