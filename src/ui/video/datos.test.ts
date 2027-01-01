// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Proof } from "../../protocol/proof";
import type { Beacon } from "../../state";
import { nombresParaGanar } from "../../video/letra";
import { conLaMarca, DE_A_UNO_HASTA, videosDe, videosDelComprobante, videosDelEvento, type SorteoVisto } from "./datos";
import { anotarLoJugado, JUNTOS, loJugado } from "./lo-jugado";

const ronda: Beacon = { round: 7, signature: "", randomness: "ab".repeat(32) };
const GENTE = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera";
const visto = (mas: Partial<SorteoVisto> = {}): SorteoVisto => ({ evento: "", participantes: GENTE, ganan: [1], premio: "Termo", ronda, oficial: true, jugado: { [JUNTOS]: "sapo" }, ...mas });
const FIRMA = "83".repeat(48);
const comprobante = (mas: Partial<Proof> = {}): Proof => ({ v: 2, names: GENTE, round: 7, prize: "Termo", signature: FIRMA, net: "mainnet", id: "4", contract: "C", ...mas });

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("los videos de un sorteo", () => {
  it("con un premio hay uno solo, con quien ganó y el juego que se vio", () => {
    const [v, ...mas] = videosDe(visto());
    expect(mas).toEqual([]);
    expect(v?.quienes.map((q) => [q.nombre, q.premio])).toEqual([["Beto Ríos", "Termo"]]);
    expect([v?.sorteo.juego, v?.conJuego, v?.sorteo.seJugo]).toEqual(["sapo", true, undefined]);
    expect(v?.quienes[0]?.clave).not.toBeNull();
  });

  it("de a uno: primero el de todos, con el juego del último, y cada premio con el show que se vio", () => {
    // La sala los ve del último lugar al primero. En el de todos, el 1 va primero: es el que queda al medio del podio.
    const todos = videosDe(visto({ ganan: [3, 0, 4], premio: TRES, jugado: { "0": "race", "1": "sapo", "2": "trompo" } }));
    expect(todos.map((v) => v.quienes.map((q) => `${q.nombre}: ${q.premio}`))).toEqual([
      ["Diego Luna: Bici", "Ana Paz: Termo", "Eva Nina: Polera"], ["Eva Nina: Polera"], ["Ana Paz: Termo"], ["Diego Luna: Bici"],
    ]);
    expect(todos.map((v) => [v.todos, v.sorteo.juego, v.sorteo.seJugo])).toEqual([
      [true, "race", { ganan: [3], afuera: [4, 0] }], [false, "trompo", { ganan: [4] }], [false, "sapo", { ganan: [0], afuera: [4] }], [false, "race", { ganan: [3], afuera: [4, 0] }],
    ]);
    expect(new Set(todos.map((v) => v.clave)).size).toBe(4);
  });

  it("todos en un solo show: el de cada premio cuenta ese mismo juego, con todos los que ganaron", () => {
    const [todos, uno] = videosDe(visto({ ganan: [3, 0], premio: "Gorra" }));
    expect(todos?.quienes.map((q) => q.premio)).toEqual(["Gorra", "Gorra"]);
    expect([todos?.sorteo.seJugo, uno?.sorteo.seJugo]).toEqual([{ ganan: [3, 0] }, { ganan: [3, 0] }]);
    expect(uno?.sorteo.ganaron).toEqual([{ persona: 3, premio: "Gorra" }]);
  });

  it("con el logo de quien pone los premios van todos con él, y cada marca es otro video", () => {
    const sin = videosDe(visto({ ganan: [3, 0], premio: "Gorra" })), una = conLaMarca(sin, { t: "image/png", b: "AAAA" }), otra = conLaMarca(sin, { t: "image/webp", b: "BBBB" });
    expect(una.map((v) => v.sorteo.logo)).toEqual(sin.map(() => ({ t: "image/png", b: "AAAA" })));
    expect(new Set([...sin, ...una, ...otra].map((v) => v.clave)).size).toBe(3 * sin.length);
    expect(una.map(({ quienes, todos, conJuego }) => ({ quienes, todos, conJuego }))).toEqual(sin.map(({ quienes, todos, conJuego }) => ({ quienes, todos, conJuego })));
    // Sin logo, o con uno que el sitio no sabe abrir, quedan como estaban.
    for (const nada of [null, undefined, { t: "image/gif", b: "CCCC" }]) expect(conLaMarca(sin, nada)).toEqual(sin);
  });

  it("en la ruleta quien ya ganó sigue en la rueda", () => {
    expect(videosDe(visto({ ganan: [3, 0], premio: "Gorra", jugado: { "0": "wheel", "1": "wheel" } }))[0]?.sorteo.seJugo).toEqual({ ganan: [0] });
  });

  it("si no se sabe qué juego fue, o casi no quedaba nadie jugando, no lo inventa", () => {
    expect(videosDe(visto({ jugado: {} }))[0]?.conJuego).toBe(false);
    expect(videosDe(visto({ participantes: ["Ana", "Beto"], ganan: [0, 1], jugado: { "0": "race", "1": "race" } })).map((v) => v.conJuego)).toEqual([false, true, false]);
  });

  it("un orden de turnos y un Amigo secreto no tienen video, y con muchos premios va solo el de todos", () => {
    expect(videosDe(visto({ ganan: [2, 0, 1, 4, 3], premio: "Turnos" }))).toEqual([]);
    expect(videosDe(visto({ ganan: [2, 0, 1, 4, 3], premio: "Amigo secreto" }))).toEqual([]);
    const gente = Array.from({ length: 40 }, (_, i) => `Persona ${i}`);
    expect(videosDe(visto({ participantes: gente, ganan: gente.slice(0, DE_A_UNO_HASTA + 1).map((_, i) => i) }))).toHaveLength(1);
  });
});

describe("con varias participaciones por persona", () => {
  const LINEAS = ["Ana Paz (1/3)", "Ana Paz (2/3)", "Ana Paz (3/3)", "Beto Ríos", "Carla Soto"];
  const mostrar = (l: string): string => l.replace(/ \(\d\/\d\)$/, "");

  it("cada quien va una sola vez, quien ganó sin un número al lado, y el juego de a participaciones no se cuenta", () => {
    anotarLoJugado(7, 5, "race");
    const [v] = videosDelComprobante(comprobante({ names: LINEAS }), ["Ana Paz (2/3)"], { mostrar, personas: 3 });
    expect(v?.sorteo.participantes).toEqual(["Ana Paz", "Beto Ríos", "Carla Soto"]);
    expect([v?.sorteo.ganaron, v?.sorteo.personas, v?.conJuego]).toEqual([[{ persona: 0, premio: "Termo" }], 3, false]);
    expect(v?.quienes[0]?.clave).not.toBeNull();
    expect(nombresParaGanar(v?.sorteo.participantes ?? [], [0])).toEqual(["Ana Paz"]);
  });

  it("quien ganó dos veces sale con sus dos premios, y quien va después sigue siendo quien es", () => {
    const [todos, ...cada] = videosDelComprobante(comprobante({ names: LINEAS, prize: TRES }), ["Ana Paz (3/3)", "Carla Soto", "Ana Paz (1/3)"], { mostrar, personas: 3 });
    expect(todos?.quienes.map((q) => `${q.nombre}: ${q.premio}`)).toEqual(["Ana Paz: Bici", "Carla Soto: Termo", "Ana Paz: Polera"]);
    expect(cada.map((v) => v.sorteo.ganaron[0]?.persona)).toEqual([0, 2, 0]);
  });
});

describe("desde Mis sorteos", () => {
  it("rehace el sorteo del comprobante y recuerda el juego que se vio en este navegador", () => {
    anotarLoJugado(7, 5, "pinata");
    expect(loJugado(7, 5)).toEqual({ [JUNTOS]: "pinata" });
    const [v] = videosDelComprobante(comprobante(), ["Carla Soto"]);
    expect([v?.sorteo.juego, v?.conJuego, v?.sorteo.oficial, v?.sorteo.ganaron]).toEqual(["pinata", true, true, [{ persona: 2, premio: "Termo" }]]);
    expect(v?.sorteo.ronda.randomness).toMatch(/^[0-9a-f]{64}$/);
    expect(videosDelComprobante(comprobante({ net: "testnet" }), ["Carla Soto"])[0]?.sorteo.oficial).toBe(false);
  });

  it("sin sello, sin la firma o con cuentas en vez de nombres no hay video", () => {
    const { net: _n, id: _i, contract: _c, ...libre } = comprobante();
    expect(videosDelComprobante({ ...libre, sinSello: true }, ["Ana Paz"])).toEqual([]);
    const { signature: _s, ...sinFirma } = comprobante();
    expect(videosDelComprobante(sinFirma, ["Ana Paz"])).toEqual([]);
    const cuenta = `G${"A".repeat(55)}`;
    expect(videosDelComprobante(comprobante({ names: [cuenta, "Ana"] }), ["Ana"])).toEqual([]);
    expect(videosDelComprobante(comprobante(), ["Nadie"])).toEqual([]);
  });
});

describe("la noche entera", () => {
  const comoSeLee = (): { mostrar: (l: string) => string; personas: number } => ({ mostrar: (l) => l, personas: 5 });
  const evento = [
    { ...comprobante({ round: 7, prize: "Termo" }), ganadores: ["Beto Ríos"] },
    { ...comprobante({ round: 9, prize: "Bici", names: [...GENTE, "Fabio Vera"] }), ganadores: ["Fabio Vera"] },
  ];

  it("junta a todos los que ganaron, uno detrás de otro, con la gente de todas las listas y sin inventar un juego", () => {
    anotarLoJugado(9, 6, "race");
    const [noche, ...sueltos] = videosDelEvento("Fiesta", evento, comoSeLee);
    expect(noche?.quienes.map((q) => `${q.nombre}: ${q.premio}`)).toEqual(["Beto Ríos: Termo", "Fabio Vera: Bici"]);
    expect([noche?.todos, noche?.conJuego, noche?.sorteo.evento, noche?.sorteo.participantes.length]).toEqual([true, false, "Fiesta", 6]);
    expect(sueltos.map((v) => [v.todos, v.conJuego, v.sorteo.juego])).toEqual([[false, false, "race"], [false, true, "race"]]);
  });

  it("si uno de los sorteos no puede salir, no se ofrece una noche incompleta", () => {
    const { net: _n, id: _i, contract: _c, ...libre } = evento[0] as (typeof evento)[number];
    expect(videosDelEvento("Fiesta", [{ ...libre, sinSello: true }, evento[1] as (typeof evento)[number]], comoSeLee)).toEqual([]);
  });
});
