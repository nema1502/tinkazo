import { describe, expect, it } from "vitest";
import { laParte, leerParte, repartir } from "./partes.mjs";

const lista = Array.from({ length: 41 }, (_, i) => `cosa-${i}`);

describe("un trabajo largo, en partes", () => {
  it("todas las partes juntas son la lista entera, y nada se repite", () => {
    for (let de = 1; de <= 6; de++) {
      const juntas = Array.from({ length: de }, (_, i) => laParte(lista, `${i + 1}/${de}`)).flat();
      expect(juntas).toHaveLength(lista.length);
      expect(new Set(juntas)).toEqual(new Set(lista));
    }
  });

  it("sin pedir una parte, todo, en su orden", () => {
    expect(laParte(lista, "")).toEqual(lista);
    expect(leerParte(undefined)).toEqual({ parte: 1, de: 1 });
  });

  it("una parte que no existe se dice: en silencio no miraría nada y daría verde", () => {
    for (const mal of ["0/3", "4/3", "2", "a/b", "1/0", "?", "-1/3", "2/3 "]) expect(() => laParte(lista, mal), mal).toThrow(/no existe/);
  });
});

describe("partes que tardan parecido", () => {
  const pesos = { grande: 100, mediana: 60, otra: 55, chica: 5 };
  const pesoDe = (x) => pesos[x] ?? 1;

  it("cada cosa cae en una sola parte, y el reparto es el mismo aunque lleguen en otro orden", () => {
    const nombres = [...Object.keys(pesos), ...lista];
    const una = repartir(nombres, pesoDe, 3);
    expect(una.flat().sort()).toEqual([...nombres].sort());
    expect(repartir([...nombres].reverse(), pesoDe, 3)).toEqual(una);
  });

  it("lo más pesado se separa, y lo liviano empareja a las demás", () => {
    const partes = repartir([...Object.keys(pesos), ...lista], pesoDe, 3);
    expect(partes[0]).toEqual(["grande"]);
    const lleva = partes.slice(1).map((p) => p.reduce((s, x) => s + pesoDe(x), 0));
    expect(Math.abs(lleva[0] - lleva[1])).toBeLessThanOrEqual(1);
  });
});
