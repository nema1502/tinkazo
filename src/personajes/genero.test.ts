import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { APELLIDO_PRIMERO, EN_DUDA, leerNombre, type LecturaConFuente } from "./genero";

const lee = (nombre: string, formato?: string): LecturaConFuente => leerNombre(clave(nombre) ?? "", formato);
const como = (esperado: string, nombres: readonly string[], formato?: string): void => {
  for (const n of nombres) expect(lee(n, formato).toLowerCase(), n).toBe(esperado);
};

describe("qué se lee en un nombre", () => {
  it("contesta cuando es seguro, por la lista o por la terminación", () => {
    como("f", ["Andrea Rojas", "María José Vargas", "Guadalupe Flores", "Ma. Elena Rojas", "Lic. Carla Vargas", "Noemí Calle", "Ruth Apaza", "Carmen Ticona", "Nicole Rojas", "Lourdes Vargas"]);
    como("m", ["José María Quispe", "René Apaza", "Ing. Marco Paz", "DIEGO ROJAS", "beto", "Joshua Mendoza", "Elías Gómez", "Jhon Mamani", "Kevin Choque", "Juan Pablo Ríos"]);
    expect([lee("Carmen"), lee("Paola"), lee("Carlos"), lee("Beto")]).toEqual(["F", "f", "M", "m"]);
  });

  it("no contesta si lo pueden llevar los dos o si no lo conoce", () => {
    como("", ["Rosario Mamani", "Cruz Choque", "Alex Torrez", "Inti Mamani", "Sasha Limachi", "Noah Pérez", "Noa Vargas", "Nicola Rojas", "Gaby", "Yoko Quispe", "Luca Rossi"]);
  });

  it("no contesta por una mesa, una cuenta ni una pareja", () => {
    como("", ["Mesa 4", "@maria_lp", "Equipo Rojo", "Familia Quispe", "Ana y Luis", "Ana & Luis", "ana@example.org"]);
  });

  it("no contesta en otro alfabeto, con emojis ni con cualquier cosa rara", () => {
    como("", ["王芳", "Анна", "محمد", "🔥🔥🔥", "x".repeat(5_000), "constructor", "__proto__", "toString", "hasOwnProperty", "-", "1234"]);
    expect(leerNombre("")).toBe("");
  });

  it("con el apellido primero lee el nombre que va después", () => {
    como("m", ["QUISPE MAMANI JUAN CARLOS", "MAMANI JUAN", "LAURA MAMANI EDWIN"], APELLIDO_PRIMERO);
    como("f", ["QUISPE MAMANI MARIA", "JIMENEZ ROJAS ROSA"], APELLIDO_PRIMERO);
    // Un apellido que termina en -a o en -o no se toma por nombre.
    como("", ["MEDINA QUISPE", "VACA PINTO NOZA YOSHUA"], APELLIDO_PRIMERO);
  });

  it("si las dos lecturas se contradicen, no contesta", () => {
    como("", ["Gabriel Mamani Roxana", "Samuel Apaza Mayerli", "Madai Apaza Daniel", "Juan Carlos Mamani Roxana"], EN_DUDA);
    como("m", ["Victor Mamani Quispe"], EN_DUDA);
  });
});
