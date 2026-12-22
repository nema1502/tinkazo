import { describe, expect, it } from "vitest";
import { azar } from "./ayuda-de-pruebas";
import { lineasPorPersona, personaDe, resolverTanda, type ResultadoDeLaTanda } from "./personas";
import { suplentesPara } from "./plan";

/**
 * Cuántos suplentes lleva una tanda, y la medida de la regla de las participaciones repetidas. Un premio queda sin dueño cuando entre
 * los lugares de la tanda hay menos personas distintas que premios más No está. Se cuenta solo si había a quién dárselo: si ya salió
 * toda la gente, ninguna cantidad alcanza.
 */

/** Los No está de cada tanda en las dos medidas. */
const NO_ESTAN = 3;

const iguales = (personas: number, lineas: number): number[] => Array.from({ length: personas }, () => lineas);
const con = (premios: number, porPersona: readonly number[], esElMayor = false): number => suplentesPara({ premios, esElMayor, porPersona });

describe("cuántos suplentes", () => {
  it("sin participaciones repetidas: dos con varios premios, uno en un premio solo y ninguno en el mayor", () => {
    expect([con(6, iguales(40, 1)), con(1, iguales(40, 1)), con(1, iguales(40, 1), true)]).toEqual([2, 1, 0]);
  });

  it("con repetidas depende de la lista: ocho en una común, y todas las líneas si casi toda la gente hace falta", () => {
    expect([1, 3, 5, 10].map((premios) => con(premios, iguales(60, 3)))).toEqual([8, 8, 9, 11]);
    expect([1, 3, 5, 10].map((premios) => con(premios, iguales(300, 10)))).toEqual([8, 8, 8, 8]);
    expect([1, 3, 5].map((premios) => con(premios, iguales(6, 10)))).toEqual([11, 37, 55]);
    // No importa en qué orden vengan las personas.
    expect([con(2, [1, 1, 1, 1, 1, 1, 1, 10]), con(2, [10, 1, 1, 1, 1, 1, 1, 1])]).toEqual([15, 15]);
  });

  it("el premio mayor no lleva ninguno si va solo, tampoco con repetidas: con suplentes a la vista se podría elegir a quién darlo", () => {
    for (const lista of [iguales(60, 3), iguales(300, 10), iguales(6, 10), [1, 1, 10]]) expect(con(1, lista, true)).toBe(0);
    // En una tanda con otros premios van los de siempre: cubren a todos.
    expect([con(3, iguales(40, 1), true), con(3, iguales(60, 3), true)]).toEqual([2, 8]);
  });

  it("nunca más que quienes quedan ni que los lugares de una tanda", () => {
    expect([con(3, iguales(4, 1)), con(3, iguales(3, 1)), con(1, iguales(2, 1)), con(299, iguales(2_000, 1)), con(300, iguales(2_000, 1))]).toEqual([1, 0, 1, 1, 0]);
    expect([con(2, [2, 1]), con(299, iguales(400, 5)), con(300, iguales(400, 5))]).toEqual([1, 1, 0]);
  });
});

describe("un premio sin dueño en menos del 1 % de las noches, con 3 No está en todas las tandas", () => {
  /** La chance exacta de que entre esos lugares haya menos personas que las que hacen falta, si todas tienen la misma cantidad de líneas. */
  function quedaCorto(personas: number, lineas: number, lugares: number, hacenFalta: number): number {
    // Que hasta ahora se hayan visto 0, 1, 2… personas. Las líneas que quedan son de alguien ya visto o de alguien nuevo.
    let vistas = [1, ...iguales(hacenFalta - 1, 0)];
    for (let sacadas = 0; sacadas < lugares; sacadas++) {
      const quedan = personas * lineas - sacadas;
      vistas = vistas.map((chance, j) => (chance * (j * lineas - sacadas) + (vistas[j - 1] ?? 0) * (personas - j + 1) * lineas) / quedan);
    }
    return vistas.reduce((a, b) => a + b, 0);
  }

  /** La peor noche desde cada cantidad de personas, con los premios por tanda, hasta 30, que peor salgan. De cada tanda se va quien salió. */
  function peorNoche(lineas: number, hasta: number): number[] {
    const peor = [0, 0];
    for (let personas = 2; personas <= hasta; personas++) {
      const noches = Array.from({ length: Math.min(personas, 30) }, (_, i) => {
        const premios = i + 1;
        const hacenFalta = premios + Math.min(NO_ESTAN, personas - premios);
        const corta = quedaCorto(personas, lineas, premios + con(premios, iguales(personas, lineas)), hacenFalta);
        return 1 - (1 - corta) * (1 - (peor[personas - hacenFalta] ?? 0));
      });
      peor.push(Math.max(...noches));
    }
    return peor;
  }

  // La tabla del comentario de `suplentesPara`: 6, 20, 60 y 300 personas.
  it.each([
    [2, [0, 0, 0, 0]],
    [3, [0, 0, 0, 0.01]],
    [5, [0.01, 0.03, 0.06, 0.12]],
    [10, [0.12, 0.29, 0.37, 0.56]],
  ])("con %i líneas por persona, la peor noche posible", (lineas, tabla) => {
    const peor = peorNoche(lineas, 300);
    expect([6, 20, 60, 300].map((personas) => Math.round((peor[personas] ?? 1) * 10_000) / 100)).toEqual(tabla);
    // Con cualquier otra cantidad de personas, tampoco.
    expect(Math.max(...peor)).toBeLessThan(0.01);
  });

  it("también con listas mezcladas, con el reparto de verdad", () => {
    const r = azar(763);
    const MEZCLAS: readonly [string, (i: number) => number][] = [
      ["una persona con 10 y el resto con una", (i) => (i === 0 ? 10 : 1)],
      ["la mitad con 10 y la mitad con una", (i) => (i % 2 === 0 ? 10 : 1)],
      ["con 1, 2, 3, 5 y 10", (i) => [1, 2, 3, 5, 10][i % 5] as number],
      ["al azar, de 1 a 10", () => 1 + r(10)],
    ];
    const PROGRAMAS = [[1, 1, 1, 1, 1], [1, 1, 3, 5, 4], [3, 3, 3, 1], [10]];

    /** Una noche, mientras haya repetidas. Falso si algún premio quedó sin dueño y todavía había gente que no había salido. */
    function alcanzo(lista: readonly string[], programa: readonly number[]): boolean {
      let quedan = [...lista];
      for (const premios of programa) {
        const porPersona = lineasPorPersona(quedan);
        // Cuando a cada persona le queda una sola línea vuelve la otra regla, que cubre menos No está.
        if (porPersona.length < Math.max(2, premios) || porPersona.length === quedan.length) break;
        const suplentes = con(premios, porPersona);
        const mezcladas = quedan.map((_, linea) => [r(1 << 30), linea] as const).sort(([x], [y]) => x - y).map(([, linea]) => linea);
        const t = { premios, suplentes, elegidas: mezcladas.slice(0, premios + suplentes) };
        const nombres = quedan;
        const repartir = (tocadas: readonly number[]): ResultadoDeLaTanda => resolverTanda(t, (linea) => nombres[linea] ?? "", tocadas) as ResultadoDeLaTanda;
        const salieron = (sala: ResultadoDeLaTanda): Set<string> => new Set(sala.usadas.map((linea) => personaDe(nombres[linea] ?? "")));
        const tocadas: number[] = [];
        let sala = repartir(tocadas);
        while (tocadas.length < NO_ESTAN && sala.sinDueno.length === 0 && salieron(sala).size < porPersona.length) {
          tocadas.push(sala.lugares[r(premios)] as number);
          sala = repartir(tocadas);
        }
        const afuera = salieron(sala);
        if (sala.sinDueno.length > 0 && afuera.size < porPersona.length) return false;
        quedan = quedan.filter((nombre) => !afuera.has(personaDe(nombre)));
      }
      return true;
    }

    for (const [que, lineasDe] of MEZCLAS) {
      let noches = 0;
      let cortas = 0;
      for (const personas of [6, 20, 60]) {
        for (let vez = 0; vez < 120; vez++) {
          const lista = Array.from({ length: personas }, (_, i) => {
            const lineas = lineasDe(i);
            return Array.from({ length: lineas }, (_x, k) => (lineas === 1 ? `Persona ${i}` : `Persona ${i} (${k + 1}/${lineas})`));
          }).flat();
          noches++;
          if (!alcanzo(lista, PROGRAMAS[vez % PROGRAMAS.length] as number[])) cortas++;
        }
      }
      expect(cortas / noches, `${que}: ${cortas} de ${noches}`).toBeLessThan(0.01);
    }
  });
});
