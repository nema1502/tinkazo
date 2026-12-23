import { describe, expect, it } from "vitest";
import { comoLoVe, distancia, numero } from "../../ayuda-de-pruebas-color";
import { clave, type Clave } from "../../personajes/clave";
import { colorDePersona, COLORES } from "../../personajes/color";
import { elegir } from "../../personajes/figuras";
import { paleta, TINTA } from "../../personajes/paleta";
import { fondoDelRetrato } from "./gentio";

describe("el retrato de alguien", () => {
  const TODOS = Array.from({ length: 1_500 }, (_, i) => clave(`Persona ${i}`) as Clave);
  /** Una persona de cada color. */
  const GENTE = COLORES.map((color) => TODOS.find((k) => colorDePersona(k) === color) as Clave);

  it("la cara, el pelo, la ropa y el gorro de cualquiera se separan del fondo", () => {
    expect(GENTE.every(Boolean)).toBe(true);
    // Se junta lo que se repite: son pocos colores, y cada uno se mide una vez.
    const pares = new Map(TODOS.flatMap((k) => (["piel", "pielSombra", "pelo", "peloClaro", "ropa", "gorro"] as const).map((que) => {
      const color = paleta(k, elegir(k))[TINTA[que]] as string, fondo = fondoDelRetrato(k);
      return [`${que} ${color} sobre ${fondo}`, [color, fondo]] as const;
    })));
    for (const [cual, [color, fondo]] of pares) expect(distancia(numero(color), numero(fondo)), cual).toBeGreaterThan(10);
  });

  it("los cuatro fondos se distinguen entre ellos, y ninguno se acerca al amarillo de quien ganó", () => {
    const fondos = GENTE.map((k) => numero(fondoDelRetrato(k)));
    fondos.forEach((a, i) => {
      for (const b of fondos.slice(i + 1)) expect(distancia(a, b)).toBeGreaterThan(15);
      // Tampoco para quien no tiene los conos del verde, contra la ropa dorada y contra el amarillo.
      for (const oro of [numero(paleta(GENTE[0] as Clave, elegir(GENTE[0] as Clave), true)[TINTA.ropa]), 0xffd24d]) {
        expect(distancia(a, oro)).toBeGreaterThan(20);
        expect(distancia(comoLoVe("deutan", a), comoLoVe("deutan", oro))).toBeGreaterThan(15);
      }
    });
  });
});
