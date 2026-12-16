import { describe, expect, it } from "vitest";
import { buscar, normalizar, parecidos, repetidos, vecesExacto } from "./buscar";

const lista = ["María Quispe", "Jorge Mamani", "ana quispe", "Ana Quispe", "Mariana Flores"];

describe("buscarse en la lista", () => {
  it("compara sin tildes, mayúsculas ni espacios de más", () => {
    expect(normalizar("  María   QUISPE ")).toBe("maria quispe");
  });

  it("da los puestos desde 1 de todo lo que coincide", () => {
    expect(buscar(lista, "maria")).toEqual([1, 5]);
    expect(buscar(lista, "Jorge")).toEqual([2]);
    expect(buscar(lista, "nadie")).toEqual([]);
    expect(buscar(lista, "   ")).toEqual([]);
  });

  it("marca los repetidos aunque estén escritos distinto", () => {
    expect([...repetidos(lista)].sort()).toEqual([2, 3]);
    expect(repetidos(["Ana", "Luis"]).size).toBe(0);
  });

  it("dice qué nombres parecen la misma persona escrita distinto, como se escribieron (D09)", () => {
    expect(parecidos(lista)).toEqual([["ana quispe", "Ana Quispe"]]);
    expect(parecidos(["José Pérez", "JOSE PEREZ", "Luis", "luis", "Carla"])).toEqual([
      ["José Pérez", "JOSE PEREZ"],
      ["Luis", "luis"],
    ]);
    expect(parecidos(["Ana", "Luis"])).toEqual([]);
  });

  it("cuenta las veces exactas de un nombre", () => {
    expect(vecesExacto(lista, "ANA QUISPE")).toBe(2);
    expect(vecesExacto(lista, "Jorge Mamani")).toBe(1);
  });
});

describe("buscar por palabras (#528)", () => {
  const nombres = [
    "María Fernanda Gutiérrez Villarroel",
    "Juan Mamani",
    "Sean O'Brien",
    "Jean-Pierre Dupont",
    "Pedro D’Angelo",
    "Carlos Núñez",
    "王小明",
    "Анна Иванова",
    "Ana Quispe",
  ];
  const puestos = (q: string): number[] => buscar(nombres, q);

  it("encuentra con el nombre y el apellido salteando el segundo nombre", () => {
    expect(puestos("María Gutiérrez")).toEqual([1]);
    expect(puestos("maria villarroel")).toEqual([1]);
  });

  it("encuentra con el apellido primero, en cualquier orden", () => {
    expect(puestos("Mamani Juan")).toEqual([2]);
    expect(puestos("villarroel gutierrez fernanda maria")).toEqual([1]);
  });

  it("el apóstrofo, recto o curvo, no cuenta", () => {
    expect(puestos("OBrien")).toEqual([3]);
    expect(puestos("O'Brien")).toEqual([3]);
    expect(puestos("O’Brien")).toEqual([3]);
    expect(puestos("DAngelo")).toEqual([5]);
    expect(puestos("D'Angelo")).toEqual([5]);
    expect(puestos("D Angelo")).toEqual([5]);
  });

  it("el guion y el punto separan palabras", () => {
    expect(puestos("Jean Pierre")).toEqual([4]);
    expect(puestos("Jean-Pierre")).toEqual([4]);
    expect(puestos("Pierre Jean")).toEqual([4]);
    expect(puestos("J. Dupont")).toEqual([4]);
  });

  it("no distingue mayúsculas ni tildes, y la eñe se encuentra con la ene y al revés", () => {
    expect(puestos("CARLOS NUNEZ")).toEqual([6]);
    expect(puestos("carlos núñez")).toEqual([6]);
    expect(puestos("nuñez")).toEqual([6]);
    expect(buscar(["Muñoz", "Munoz"], "muñoz")).toEqual([1, 2]);
    expect(buscar(["Muñoz", "Munoz"], "munoz")).toEqual([1, 2]);
  });

  it("cada palabra tiene que empezar una palabra del nombre, o estar adentro con tres letras o más", () => {
    expect(puestos("fern")).toEqual([1]);
    expect(puestos("rroel")).toEqual([1]);
    expect(puestos("ma")).toEqual([1, 2]);
    expect(puestos("an")).toEqual([9]);
    expect(puestos("ni")).toEqual([]);
    expect(puestos("mam")).toEqual([2]);
    expect(puestos("mani")).toEqual([2]);
  });

  it("todas las palabras escritas tienen que estar", () => {
    expect(puestos("Juan Quispe")).toEqual([]);
    expect(puestos("Ana Mamani")).toEqual([]);
  });

  it("los nombres en otros alfabetos o sin espacios se buscan como trozo", () => {
    expect(puestos("小明")).toEqual([7]);
    expect(puestos("王小明")).toEqual([7]);
    expect(puestos("Иванова")).toEqual([8]);
    expect(puestos("ива")).toEqual([8]);
    expect(buscar(["JuanMamani"], "mamani")).toEqual([1]);
  });

  it("no hay resultados con nada escrito ni con solo signos", () => {
    expect(puestos("")).toEqual([]);
    expect(puestos(" - ' . ")).toEqual([]);
  });

  it("un apodo hecho solo de emojis o de signos se busca tal cual", () => {
    const lista = ["Ana Quispe", "\u{1F525}\u{1F525}\u{1F525}", "Juan Pérez (1)", "***"];
    expect(buscar(lista, "\u{1F525}")).toEqual([2]);
    expect(buscar(lista, "***")).toEqual([4]);
    expect(buscar(lista, "(")).toEqual([3]);
    expect(buscar(lista, "\u{1F338}")).toEqual([]);
  });

  it("ignora los caracteres que no se ven", () => {
    expect(buscar(["Ana\u200B Quispe"], "ana quispe")).toEqual([1]);
    expect(buscar(["Ana Quispe"], "an\u200Ba")).toEqual([1]);
  });

  it("con 2.000 nombres, escribir sigue siendo inmediato", () => {
    const apellidos = ["Mamani", "Quispe", "Gutiérrez", "Villarroel", "Flores", "Condori", "O'Brien", "Núñez"];
    const grande = Array.from({ length: 2000 }, (_, i) => `Persona${i} ${apellidos[i % 8]} de ${apellidos[(i * 3) % 8]}`);
    buscar(grande, "calentar");
    const t0 = performance.now();
    for (const q of ["p", "pe", "per", "pers", "persona19", "persona19 nunez", "obrien persona", "zzz"]) buscar(grande, q);
    expect((performance.now() - t0) / 8).toBeLessThan(25);
  });
});
