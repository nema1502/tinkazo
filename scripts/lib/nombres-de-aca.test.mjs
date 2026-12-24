import { describe, expect, it } from "vitest";
import { clave } from "../../src/personajes/clave";
import { leerNombre } from "../../src/personajes/genero";
import { APELLIDOS, APODO_DE_MUJER, APODO_DE_VARON, DE_MUJER, DE_NADIE, DE_VARON } from "./nombres-de-aca.mjs";

const lee = (nombre) => leerNombre(clave(nombre) ?? "");
/** Los que de verdad pueden ser las dos cosas: solos se leen como el nombre que son. */
const TAMBIEN_NOMBRES = ["paz", "leon", "laura", "franco", "roman", "santos", "tito", "lara", "vidal", "oliver", "jordan"];

describe("los nombres de Bolivia, escritos a mano", () => {
  // Se escriben acá porque los registros de afuera no los tienen o los leen al revés: si la tabla no les hace caso, no sirven de nada.
  it.each([["varón", "m", [...DE_VARON, ...APODO_DE_VARON]], ["mujer", "f", [...DE_MUJER, ...APODO_DE_MUJER]], ["nadie en especial", "", DE_NADIE]])("la tabla lee como de %s a cada uno de su lista", (_, es, lista) => {
    expect(lista.filter((n) => lee(n) !== es)).toEqual([]);
  });

  it("con una inicial detrás se leen igual que solos", () => {
    // Así se anota mucha gente en un grupo: Laura M. La inicial es del apellido y no dice nada de quién es.
    for (const [es, lista] of [["m", [...DE_VARON, ...APODO_DE_VARON]], ["f", [...DE_MUJER, ...APODO_DE_MUJER]]]) for (const inicial of ["M.", "Q", "r."]) expect(lista.filter((n) => lee(`${n} ${inicial}`) !== es), `con ${inicial}`).toEqual([]);
  });

  it("ninguno está en dos listas que digan cosas distintas", () => {
    const varon = new Set([...DE_VARON, ...APODO_DE_VARON]), mujer = new Set([...DE_MUJER, ...APODO_DE_MUJER]);
    expect([...varon].filter((n) => mujer.has(n) || DE_NADIE.includes(n))).toEqual([]);
    expect([...mujer].filter((n) => DE_NADIE.includes(n))).toEqual([]);
  });

  it("con el apellido adelante, solo o después de un título, los más comunes no se toman por un nombre", () => {
    const comunes = APELLIDOS.slice(0, 80).filter((a) => !TAMBIEN_NOMBRES.includes(a));
    expect(comunes.filter((a) => lee(a) !== "")).toEqual([]);
    for (const [nombre, es] of [["juan", "m"], ["maria", "f"], ["kevin", "m"], ["ana", "f"]]) for (const forma of ["", "Lic. "]) expect(comunes.filter((a) => lee(`${forma}${a} ${nombre}`) !== es), `${forma}apellido ${nombre}`).toEqual([]);
  });
});
