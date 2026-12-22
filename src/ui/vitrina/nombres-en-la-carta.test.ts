import { describe, expect, it } from "vitest";
import { ALTO_DE_LA_FICHA, LETRA_DEL_NOMBRE, fichasDeNombres, type PedidoDeNombres } from "./nombres-en-la-carta";

/** Los nombres sobre las figuras de la vitrina (#626): toda la lista o nadie, y siempre legibles. */

const CARTA = { x0: 6, y0: 4, x1: 354, y1: 170 };
/** Cuatro figuras bien separadas. */
const LUGARES = [[60, 60], [150, 60], [240, 60], [310, 60]] as const;
const pedir = ({ nombres = ["Ana", "Beto", "Nora", "Luz"], ...x }: Partial<PedidoDeNombres> & { nombres?: string[] } = {}): PedidoDeNombres => {
  return { formas: [nombres], figuras: nombres.length, cabeza: (i) => (LUGARES[i] ? { x: LUGARES[i][0], y: LUGARES[i][1], alto: 40 } : null), medir: (s) => s.length * 9, libre: CARTA, ...x };
};

describe("los nombres en la carta", () => {
  it("si entran todos, va cada uno arriba de su figura, con letra de 16 o más", () => {
    expect(LETRA_DEL_NOMBRE).toBeGreaterThanOrEqual(16);
    const f = fichasDeNombres(pedir());
    expect(f.map((x) => x.texto)).toEqual(["Ana", "Beto", "Nora", "Luz"]);
    expect(f[1]).toEqual({ texto: "Beto", x: 150, y: 60 });
  });

  it("si uno solo no entra, no va ninguno: nunca una parte", () => {
    // Se sale por el costado.
    expect(fichasDeNombres(pedir({ nombres: ["Ana", "Beto", "Nora", "Maximiliano"] }))).toEqual([]);
    // Pisa al de al lado.
    expect(fichasDeNombres(pedir({ nombres: ["Ana", "Bartolomea Quisbert", "Nora", "Luz"] }))).toEqual([]);
    // Se sale por arriba.
    expect(fichasDeNombres(pedir({ cabeza: (i) => ({ x: 60 + i * 80, y: i === 2 ? ALTO_DE_LA_FICHA : 60, alto: 40 }) }))).toEqual([]);
    // Tapa una flecha.
    expect(fichasDeNombres(pedir({ obstaculos: [{ x0: 10, y0: 40, x1: 60, y1: 90 }] }))).toEqual([]);
    // Queda encima de otra figura.
    expect(fichasDeNombres(pedir({ cabeza: (i) => (i === 3 ? { x: 150, y: 95, alto: 40 } : { x: 60 + i * 90, y: 60, alto: 60 }) }))).toEqual([]);
    // Una figura que no se ve.
    expect(fichasDeNombres(pedir({ cabeza: (i) => (i === 3 ? null : { x: 60 + i * 90, y: 60, alto: 40 }) }))).toEqual([]);
  });

  it("si con el apellido no entran todos, van todos con la inicial: nunca mezclados", () => {
    const largos = ["Ana Flores", "Beto Rojas Paz", "Nora Quispe", "Luz Vargas"], cortos = ["Ana F.", "Beto R.", "Nora Q.", "Luz V."];
    expect(fichasDeNombres(pedir({ nombres: largos, formas: [largos, cortos], medir: (s) => s.length * 7 })).map((f) => f.texto)).toEqual(cortos);
  });

  it("con más gente que figuras, con menos o sin lista, no va ningún nombre", () => {
    expect(fichasDeNombres(pedir({ figuras: 3 }))).toEqual([]);
    expect(fichasDeNombres(pedir({ figuras: 6 }))).toEqual([]);
    expect(fichasDeNombres(pedir({ nombres: [], figuras: 0 }))).toEqual([]);
    expect(fichasDeNombres(pedir({ nombres: ["Ana"] }))).toEqual([]);
  });
});
