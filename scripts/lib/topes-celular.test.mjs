import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { EDICIONES, SELECTOR } from "./juegos.mjs";
import { esUnNumero, malDeLaEspera, pasados, pasadosDelTitulo, peores, rotos } from "./topes-celular.mjs";

/** Lo que cada juego le pide a un celular de gama media no crece sin que alguien lo vea (#851). */

const fila = (juego, x = {}) => ({ juego, tres: { llamadas95: 60, tri95: 90_000, pintados: 1_000_000, ...x }, pixi: { llamadas95: 3, tri95: 1_000, pintados: 200_000 }, programasDeGolpe: x.programas ?? 0 });
const TOPES = { sapo: { llamadas: 70, triangulos: 100_000, puntos: 1_300_000, programas: 2 } };

describe("los topes del celular", () => {
  it("junta los dos lienzos y se queda con el peor de todas las cantidades de gente", () => {
    expect(peores([fila("sapo"), fila("sapo", { tri95: 95_000 }), fila("sapo", { llamadas95: 20 })])).toEqual({ sapo: { llamadas: 63, triangulos: 96_000, puntos: 1_200_000, programas: 0 } });
  });

  it("adentro no dice nada, y afuera dice qué juego, cuánto es y cuánto podía ser", () => {
    expect(pasados([fila("sapo")], TOPES)).toEqual([]);
    expect(pasados([fila("sapo", { llamadas95: 90, programas: 21 })], TOPES)).toEqual([
      "sapo: 93 llamadas de dibujo por cuadro, y el tope es 70",
      "sapo: 21 programas armados en un mismo cuadro, con el juego ya andando, y el tope es 2",
    ]);
  });

  it("una edición se mide con los topes de su juego", () => {
    const race = { llamadas: 70, triangulos: 100_000, puntos: 1_300_000, programas: 2 };
    expect(pasados([fila("salar")], { race })).toEqual([]);
    expect(pasados([fila("salar", { llamadas95: 90 })], { race })).toEqual(["salar: 93 llamadas de dibujo por cuadro, y el tope es 70"]);
    expect(pasadosDelTitulo([{ juego: "salar", llego: true, errores: [], programas: 30, titulo: 12, larga: 0 }], { race: { titulo: 10, larga: 4 } })).toHaveLength(1);
    const topes = JSON.parse(readFileSync(new URL("./topes-celular.json", import.meta.url), "utf8"));
    for (const e of EDICIONES) for (const cual of ["justo", "fuerte", "titulo"]) expect([e, cual, topes[cual][e]]).toEqual([e, cual, undefined]);
  });

  it("un juego sin topes, o una corrida que no contó nada, también falla", () => {
    expect(pasados([fila("nuevo")], TOPES)).toHaveLength(4);
    expect(pasados([], TOPES)).toEqual(["no se contó ningún juego"]);
  });

  it("los ocho juegos que se pueden elegir tienen los suyos", () => {
    const topes = JSON.parse(readFileSync(new URL("./topes-celular.json", import.meta.url), "utf8"));
    for (const j of SELECTOR) {
      for (const cual of ["justo", "fuerte"]) expect(Object.keys(topes[cual][j] ?? {}), `${j} ${cual}`).toEqual(["llamadas", "triangulos", "puntos", "programas"]);
      expect(Object.keys(topes.titulo[j] ?? {}), j).toEqual(["titulo", "larga"]);
    }
  });

  it("un juego que se corta pide menos trabajo que uno sano, y no por eso pasa", () => {
    const sana = { juego: "sapo", n: 12, llego: true, errores: [], etapas: { juego: true, final: true } };
    expect(rotos([sana])).toEqual([]);
    expect(rotos([{ ...sana, llego: false, etapas: { juego: true } }])).toEqual(["sapo con 12: no llegó a quien gana", "sapo con 12: no dibujó nada en la etapa final"]);
    expect(rotos([sana, { ...sana, n: 40, errores: ["TypeError: x", "TypeError: y"] }])).toEqual(["sapo con 40: errores: 2, el primero, TypeError: x"]);
  });

  it("con el título arriba, los programas van repartidos, y ninguno queda para cuando el juego larga", () => {
    const sana = { juego: "trompo", llego: true, errores: [], programas: 29, titulo: 5, larga: 0 }, topes = { trompo: { titulo: 10, larga: 4 } };
    expect(pasadosDelTitulo([sana], topes)).toEqual([]);
    expect(pasadosDelTitulo([{ ...sana, titulo: 29 }], topes)).toEqual(["trompo: 29 programas en un mismo cuadro con el título arriba, y el tope es 10"]);
    expect(pasadosDelTitulo([{ ...sana, larga: 25 }], topes)).toEqual(["trompo: 25 programas en un mismo cuadro al largar, y el tope es 4"]);
    expect(pasadosDelTitulo([{ ...sana, llego: false, programas: 0 }], topes)).toHaveLength(2);
    expect(pasadosDelTitulo([{ ...sana, juego: "nuevo" }], topes)).toEqual(["nuevo: faltan sus topes con el título"]);
    expect(pasadosDelTitulo([], topes)).toEqual(["no se contó ningún juego"]);
  });

  it("si el servicio de números públicos no contesta no se frena una unión, pero un juego que no larga con el número en la mano sí falla", () => {
    expect(pasadosDelTitulo([], {}, true)).toEqual([]);
    const cortado = { juego: "trompo", llego: false, errores: [], programas: 20, titulo: 5, larga: 0 };
    expect(pasadosDelTitulo([cortado], { trompo: { titulo: 10, larga: 4 } }, true)).toEqual(["trompo: el juego no largó después del título"]);
    expect(esUnNumero({ url: "https://numeros.example.org/abc123/public/4242", status: 200 })).toBe(true);
    expect(esUnNumero({ url: "https://numeros.example.org/v2/chains/abc123/rounds/4242", status: 200 })).toBe(true);
    for (const x of [{ url: "https://numeros.example.org/abc123/public/4242", status: 503 }, { url: "https://numeros.example.org/abc123/info", status: 200 }, { url: "http://localhost:4394/public/juego.webp", status: 200 }]) expect(esUnNumero(x)).toBe(false);
  });

  it("una espera rota, parada o que no se midió no pasa por gastar poco", () => {
    const topes = { largas: 250, elementos: 800, elementosMinimo: 50 }, sana = { largas: 20, elementos: 580, traza: true, anda: true, errores: [] };
    expect(malDeLaEspera(sana, topes)).toEqual([]);
    expect(malDeLaEspera(null, topes)).toEqual(["no hubo espera para medir"]);
    expect(malDeLaEspera({ ...sana, traza: false, elementos: 0 }, topes)).toHaveLength(2);
    expect(malDeLaEspera({ ...sana, anda: false }, topes)).toEqual(["el viaje no está en la pantalla, o está parado"]);
    expect(malDeLaEspera({ ...sana, errores: ["TypeError: x"] }, topes)).toEqual(["errores: 1, el primero, TypeError: x"]);
    expect(malDeLaEspera({ ...sana, elementos: 3300, largas: 300 }, topes)).toHaveLength(2);
  });
});
