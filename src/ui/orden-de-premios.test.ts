import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { enteros } from "./lugares-de-meta";
import { lugarDelProximoShow, lugarRecienVisto, lugaresEnElOrdenVisto, lugaresVistos, ordenDeMuestra, premiosDistintos, premiosEnElOrdenQueSalen, premiosEnLaEspera, premiosEnLaFoto, renglonesDePremios, lugaresDelProximoShow, showsVistos } from "./orden-de-premios";

/**
 * El orden en que la sala ve los lugares (issue #630): con dos o más premios distintos, del último al primero, y el
 * lugar 1 al final. Con premios iguales o uno solo, como siempre. El resultado no cambia: solo el orden de los shows.
 */

const TRES = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";
const DOS = "1.er premio: Bici, 2.º premio: Parlante";
const IGUALES = "1.er premio: Polera, 2.º premio: polera, 3.er premio: Polera";

describe("cuándo hay premios distintos", () => {
  it("con dos o tres premios distintos sí", () => {
    expect(premiosDistintos(TRES)).toBe(true);
    expect(premiosDistintos(DOS)).toBe(true);
  });

  it("con premios iguales, con uno solo para todos o sin premio, no", () => {
    expect(premiosDistintos(IGUALES)).toBe(false);
    expect(premiosDistintos("Una pizza")).toBe(false);
    expect(premiosDistintos("")).toBe(false);
  });
});

describe("el orden de los shows", () => {
  it("con tres premios distintos, del 3 al 1", () => {
    expect(ordenDeMuestra(3, TRES)).toEqual([2, 1, 0]);
  });

  it("con dos premios distintos, del 2 al 1", () => {
    expect(ordenDeMuestra(2, DOS)).toEqual([1, 0]);
  });

  it("con premios iguales o un solo premio, del 1 al último, como siempre", () => {
    expect(ordenDeMuestra(3, IGUALES)).toEqual([0, 1, 2]);
    expect(ordenDeMuestra(3, "Una pizza")).toEqual([0, 1, 2]);
    expect(ordenDeMuestra(1, TRES)).toEqual([0]);
  });
});

describe("qué lugares ya vio la sala", () => {
  it("con tres premios distintos, primero el 3, después el 2 y el 3, y al final los tres en su lugar", () => {
    expect(lugaresVistos(3, 1, TRES)).toEqual([2]);
    expect(lugaresVistos(3, 2, TRES)).toEqual([1, 2]);
    expect(lugaresVistos(3, 3, TRES)).toEqual([0, 1, 2]);
  });

  it("con premios iguales, desde el 1", () => {
    expect(lugaresVistos(3, 1, "Una pizza")).toEqual([0]);
    expect(lugaresVistos(3, 2, IGUALES)).toEqual([0, 1]);
  });

  it("sin la progresión de a uno, todos", () => {
    expect(lugaresVistos(3, undefined, TRES)).toEqual([0, 1, 2]);
  });

  it("nunca más de los que hay", () => {
    expect(lugaresVistos(3, 9, TRES)).toEqual([0, 1, 2]);
    expect(lugaresVistos(3, 0, TRES)).toEqual([]);
  });
});

describe("el show que acaba de terminar y el que sigue", () => {
  it("con tres premios distintos van 3, 2 y 1", () => {
    expect([1, 2, 3].map((r) => lugarRecienVisto(3, r, TRES))).toEqual([2, 1, 0]);
    expect([0, 1, 2, 3].map((r) => lugarDelProximoShow(3, r, TRES))).toEqual([2, 1, 0, null]);
  });

  it("con premios iguales van 1, 2 y 3", () => {
    expect([1, 2, 3].map((r) => lugarRecienVisto(3, r, "Una pizza"))).toEqual([0, 1, 2]);
    expect([1, 2, 3].map((r) => lugarDelProximoShow(3, r, "Una pizza"))).toEqual([1, 2, null]);
  });

  it("sin progresión o con un solo lugar no hay show que siga", () => {
    expect(lugarDelProximoShow(3, undefined, TRES)).toBeNull();
    expect(lugarDelProximoShow(1, 0, TRES)).toBeNull();
    expect(lugarRecienVisto(3, undefined, TRES)).toBeNull();
  });
});

describe("los premios en una línea, en el orden en que salen", () => {
  it("con premios distintos, primero el que sale primero, sin números que digan otra cosa", () => {
    expect(premiosEnElOrdenQueSalen(TRES, "es")).toBe("Polera, Parlante y Bici");
    expect(premiosEnElOrdenQueSalen("1st prize: Bike, 2nd prize: Mug", "en")).toBe("Mug and Bike");
  });

  it("los iguales que salen seguidos se dicen una vez, con cuántos son", () => {
    expect(premiosEnElOrdenQueSalen("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Termo", "es")).toBe("Termo x2 y Bici");
    expect(premiosEnElOrdenQueSalen("1.er premio: Termo, 2.º premio: Termo", "es")).toBe("Termo x2");
  });

  it("un solo premio, o un texto que no tiene lugares, queda como está", () => {
    expect(premiosEnElOrdenQueSalen("Una pizza, grande", "es")).toBe("Una pizza, grande");
    expect(premiosEnElOrdenQueSalen("", "es")).toBe("");
  });
});

describe("lo que repite Ver de nuevo, en el orden en que la sala lo vio", () => {
  it("con premios distintos, del último al primero y solo los que ya se vieron", () => {
    expect(lugaresEnElOrdenVisto(3, 1, TRES)).toEqual([2]);
    expect(lugaresEnElOrdenVisto(3, 2, TRES)).toEqual([2, 1]);
    expect(lugaresEnElOrdenVisto(3, 3, TRES)).toEqual([2, 1, 0]);
  });

  it("con premios iguales, del primero al último", () => {
    expect(lugaresEnElOrdenVisto(3, 2, IGUALES)).toEqual([0, 1]);
  });

  it("sin la progresión de a uno, todos en el orden de muestra, y nunca más de los que hay", () => {
    expect(lugaresEnElOrdenVisto(3, undefined, TRES)).toEqual([2, 1, 0]);
    expect(lugaresEnElOrdenVisto(3, 9, TRES)).toEqual([2, 1, 0]);
    expect(lugaresEnElOrdenVisto(3, 0, TRES)).toEqual([]);
  });
});

describe("la espera nombra el premio mayor, y todos si entran", () => {
  const diez = Array.from({ length: 10 }, (_, i) => `${i + 1}.º premio: Un fin de semana para dos personas en la ciudad número ${i + 1}`).join(", ");

  it("con diez premios de nombre largo dice los dos primeros que salen, cuántos más hay y el mayor, con las palabras de la tarjeta del juego", () => {
    const viaje = (n: number): string => `Un fin de semana para dos personas en la ciudad número ${n}`;
    expect(premiosEnLaEspera(diez, T.es.losPremios)).toBe(`${viaje(10)}, ${viaje(9)}, 7 más y ${viaje(1)}`);
    expect(premiosEnLaEspera(diez, T.en.losPremios)).toBe(`${viaje(10)}, ${viaje(9)}, 7 more, and ${viaje(1)}`);
    // Los repetidos cuentan cada uno, y el mayor también dice cuántos son.
    expect(premiosEnLaEspera(`11 en orden: ${viaje(1)} x2, ${viaje(2)} x4, ${viaje(3)} x3, Taza, Termo.`, T.es.losPremios)).toBe(`Termo, Taza, 7 más y ${viaje(1)} x2`);
  });

  it("una lista corta de más de tres se dice entera, con el mayor al final", () => {
    expect(premiosEnLaEspera("5 en orden: Bici, Mate, Polera, Gorra, Termo.", T.es.losPremios)).toBe("Termo, Gorra, Polera, Mate y Bici");
  });

  it("los que quedaron sin nombre en lo sellado también se cuentan: la sala los muestra", () => {
    expect(premiosEnLaEspera("8 en orden: Bici, Mate, Polera, - x5.", T.es.losPremios)).toBe("Polera, Mate, Bici y 5 más");
    const v = (n: number): string => `Vale de compra en la tienda del barrio ${n}`;
    expect(premiosEnLaEspera(`70 en orden: ${v(1)}, ${v(2)}, ${v(3)}, ${v(4)}, - x66.`, T.en.losPremios)).toBe(`${v(4)}, ${v(3)}, 67 more, and ${v(1)}`);
  });

  it("en la foto para mandar van los tres primeros que salen y cuántos más, y si entran, todos", () => {
    const v = (n: number): string => `Vale de compra en la tienda del barrio ${n}`;
    expect(premiosEnLaFoto(`6 en orden: ${v(1)} x2, ${v(2)}, ${v(3)}, ${v(4)}, ${v(5)}.`, "es")).toBe(`${v(5)}, ${v(4)}, ${v(3)} y 3 más`);
    expect(premiosEnLaFoto("5 en orden: Bici, Mate, Polera, Gorra, Termo.", "es")).toBe("Termo, Gorra, Polera, Mate y Bici");
    expect(premiosEnLaFoto("Una bici", "es")).toBe("Una bici");
  });

  it("un lugar que quien organiza dejó sin premio no se anuncia como uno más", () => {
    const hueco = "4 en orden: Bici, -, Mate, Polera.";
    expect(premiosEnLaEspera(hueco, T.es.losPremios)).toBe("Polera, Mate y Bici");
    expect([premiosEnElOrdenQueSalen(hueco, "es"), premiosEnLaFoto(hueco, "es")]).toEqual(["Polera, Mate y Bici", "Polera, Mate y Bici"]);
    // Los que no entraron van al final, y esos sí.
    expect(premiosEnLaEspera("9 en orden: Bici, -, Mate,- x6.", T.es.losPremios)).toBe("Mate, Bici y 6 más");
  });

  it("el mismo sorteo dice la misma cantidad en todas las pantallas, también los que quedaron sin nombre", () => {
    const v = (n: number): string => `Vale de compra en la tienda del barrio ${n}`, pocos = "8 en orden: Bici, Mate, Polera, - x5.", muchos = `70 en orden: ${v(1)}, ${v(2)}, ${v(3)}, ${v(4)}, - x66.`;
    expect([premiosEnElOrdenQueSalen(pocos, "es"), premiosEnLaFoto(pocos, "es")]).toEqual(["Polera, Mate, Bici y 5 más", "Polera, Mate, Bici y 5 más"]);
    expect(premiosEnElOrdenQueSalen("8 in order: Bike, Mug, - x6.", "en")).toBe("Mug, Bike, and 6 more");
    expect(premiosEnLaFoto(muchos, "es")).toBe(`${v(4)}, ${v(3)}, ${v(2)} y 67 más`);
    // La que lista a todos suma los setenta: cuatro con su nombre y los que no lo tienen.
    expect(premiosEnElOrdenQueSalen(muchos, "es")).toBe(`${v(4)}, ${v(3)}, ${v(2)}, ${v(1)} y 66 más`);
  });

  it("con tres o menos los dice todos, los iguales una vez, y lo que no son lugares queda tal cual", () => {
    expect(premiosEnLaEspera(TRES, T.es.losPremios)).toBe(premiosEnElOrdenQueSalen(TRES, "es"));
    expect(premiosEnLaEspera("12 en orden: Bici, Termo x11.", T.es.losPremios)).toBe("Termo x11 y Bici");
    expect(premiosEnLaEspera("Una bici", T.es.losPremios)).toBe("Una bici");
  });

  it("la sala, quien mira y el celular del evento dicen lo mismo", () => {
    for (const ruta of ["src/ui/espera.ts", "src/ui/espectador.ts", "src/juntos/celular.ts"]) expect(readFileSync(ruta, "utf8"), ruta).toMatch(/premiosEnLaEspera\((?:f\.prize|datos\.z|p\.z), T\[getLang\(\)\]\.losPremios\)/);
  });
});

describe("los que faltan, todos en un juego (#809)", () => {
  it("el show que viene muestra el que sigue o, juntos, todos los que faltan, del primer lugar al último", () => {
    expect(lugaresDelProximoShow(3, 1, TRES)).toEqual([1]);
    expect(lugaresDelProximoShow(3, 1, TRES, true)).toEqual([0, 1]);
    expect(lugaresDelProximoShow(3, 1, IGUALES, true)).toEqual([1, 2]);
    expect(lugaresDelProximoShow(3, 2, TRES, true)).toEqual([0]);
    expect(lugaresDelProximoShow(3, 3, TRES, true)).toEqual([]);
    expect(lugaresDelProximoShow(3, undefined, TRES, true)).toEqual([]);
  });

  it("Ver de nuevo repite los shows que hubo: los de a uno y el que los juntó", () => {
    expect(showsVistos(5, 5, TRES, 2)).toEqual([[4], [3], [0, 1, 2]]);
    expect(showsVistos(3, 3, IGUALES, 1)).toEqual([[0], [1, 2]]);
    expect(showsVistos(3, 2, TRES)).toEqual([[2], [1]]);
    expect(showsVistos(3, undefined, IGUALES)).toEqual([[0, 1, 2]]);
    expect(showsVistos(3, 0, TRES)).toEqual([]);
  });
});

describe("los premios de las bases, uno por renglón (issue 854)", () => {
  it("un premio con coma o con una y no se confunde con otro: son tres renglones", () => {
    expect(renglonesDePremios({}, "1.er premio: Bici, casco y luz, 2.º premio: Termo, 3.er premio: $& y polera", "Prize {n}: {premio}")).toEqual([
      "Prize 3: $& y polera",
      "Prize 2: Termo",
      "Prize 1: Bici, casco y luz",
    ]);
  });
  it("con premios iguales va del primero al último, uno por renglón, y sin lugares no hay renglones", () => {
    expect(renglonesDePremios(null, IGUALES, "Premio {n}: {premio}")).toEqual(["Premio 1: Polera", "Premio 2: polera", "Premio 3: Polera"]);
    expect(renglonesDePremios(null, "Bici, casco y luz", "Premio {n}: {premio}")).toBeNull();
  });

  it("en las bases de una lista corta sin los nombres va lo sellado: ni premios de menos ni un número al lado de otro", () => {
    for (const corta of ["50 en orden: Bici, Premio 7, Mate, - x47.", "3 in order: Bike, Prize 2, Mug."]) expect(renglonesDePremios(null, corta, "Premio {n}: {premio}"), corta).toBeNull();
    // Donde se armó están todos.
    const suyos = ["Bici", "Una cena para dos personas", "Mate"], meta = "3 en orden: Bici, Premio 2, Mate.";
    enteros.set(meta, suyos);
    expect(renglonesDePremios(null, meta, "Premio {n}: {premio}")).toHaveLength(3);
    enteros.clear();
  });
});
