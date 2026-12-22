import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { amigoMessage, lineaParaQuienGano, mensajeDeEvento, mensajeDeSorteo, mensajeParaQuienGano, nombreDePila, type SorteoDelMensaje, turnNotice } from "./modos/mensajes";

/**
 * Lo que sale hacia un chat: una línea y el enlace en el renglón de abajo, en los dos idiomas. Una línea larga queda tapada, y un
 * segundo enlace hace que el chat arme la vista previa del equivocado.
 */

const E = "https://tinkazo.app/c/Ab3dE6gH#AAAAAAAAAAAAAAAAAAAAAA";
/** El mediodía del 16 de diciembre de 2026 en Bolivia: el mismo día en cualquier zona de América y de Europa. */
const FECHA = Date.UTC(2026, 11, 16, 16) / 1000;
const g = (n: number): string[] => ["Gabriela Flores", "Beto Mamani", "María José Gutiérrez", "Carla Choque", "Nora Quispe", "Inés Rojas", "Diego Vargas", "Ana Paz"].slice(0, n);
const base = (n: number, mas: Partial<SorteoDelMensaje> = {}): SorteoDelMensaje => ({ enlace: E, ganadores: g(n), total: 60, premio: "Una mochila", fecha: FECHA, red: "mainnet", ...mas });
const CAFE = { nombre: "Café del Centro" };

/** El punto y coma, las comillas angulares, el punto medio, la raya larga y la flecha se arman con su código. */
const PROHIBIDOS = new RegExp(`[;${String.fromCharCode(0xab, 0xbb, 0xb7, 0x2014, 0x2192)}]|\\b(rifa|raffle|apuesta|ticket|boleto)\\b`, "i");

describe("el mensaje para el grupo: una línea y el enlace", () => {
  it.each<[string, SorteoDelMensaje, string, string]>([
    ["un ganador", base(1), "Ganó Gabriela Flores", "Gabriela Flores won"],
    ["dos", base(2), "Ganaron Gabriela Flores y Beto Mamani", "Gabriela Flores and Beto Mamani won"],
    ["tres", base(3), "Ganaron Gabriela Flores, Beto Mamani y María José Gutiérrez", "Gabriela Flores, Beto Mamani and María José Gutiérrez won"],
    ["cuatro o más: cuántas son", base(8), "Ganaron 8 personas", "8 people won"],
    // De prueba, y no Prueba sola: al lado de ganó se leería como la prueba de que ganó.
    ["de Prueba", base(1, { red: "testnet" }), "Sorteo de prueba: ganó Gabriela Flores", "Test draw: Gabriela Flores won"],
    ["varios de Prueba", base(8, { red: "testnet" }), "Sorteo de prueba: ganaron 8 personas", "Test draw: 8 people won"],
    ["sin sello", base(1, { sinSello: true }), "Ganó Gabriela Flores, sin sello", "Gabriela Flores won, unsealed draw"],
    ["de una empresa", base(1, { empresa: CAFE }), "Café del Centro: ganó Gabriela Flores", "Café del Centro: Gabriela Flores won"],
    ["de una empresa, en Prueba", base(1, { empresa: CAFE, red: "testnet" }), "Sorteo de prueba, Café del Centro: ganó Gabriela Flores", "Test draw, Café del Centro: Gabriela Flores won"],
    ["equipos", base(2, { ganadores: ["Los Cóndores", "Las Vicuñas"], equipos: true }), "Ganaron Los Cóndores y Las Vicuñas", "Los Cóndores and Las Vicuñas won"],
    ["muchos equipos", base(5, { equipos: true }), "Ganaron 5 equipos", "5 teams won"],
    ["quien salió más de una vez va una sola vez", base(1, { ganadores: ["Ana", "Beto", "Ana"], total: 5, personas: 3 }), "Ganaron Ana (2 veces) y Beto", "Ana (2 times) and Beto won"],
    ["y si se llevó todo, en singular", base(1, { ganadores: ["Ana", "Ana"], total: 5, personas: 3 }), "Ganó Ana (2 veces)", "Ana (2 times) won"],
    ["los turnos", base(1, { ganadores: g(3), total: 3, premio: "Turnos de limpieza" }), "Orden de los turnos", "Turn order"],
    ["los turnos de Prueba", base(1, { ganadores: g(3), total: 3, premio: "Turnos", red: "testnet" }), "Sorteo de prueba: orden de los turnos", "Test draw: turn order"],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeDeSorteo("es", d)).toBe(`${es}\n${E}`);
    expect(mensajeDeSorteo("en", d)).toBe(`${en}\n${E}`);
  });

  it("lleva un solo enlace y ni el premio ni explicaciones: eso lo dice la foto", () => {
    for (const lang of ["es", "en"] as const) {
      for (const n of [1, 3, 8]) {
        const m = mensajeDeSorteo(lang, base(n));
        expect(m.match(/https?:/g)).toHaveLength(1);
        expect(m.split("\n")).toHaveLength(2);
        expect(m).not.toContain("mochila");
      }
    }
  });

  it("sin enlace, la línea sola", () => {
    expect(mensajeDeSorteo("es", base(1, { enlace: "" }))).toBe("Ganó Gabriela Flores");
  });
});

describe("el aviso a quien ganó: dice de qué sorteo es, para que no parezca una estafa", () => {
  it.each<[string, SorteoDelMensaje, string, string]>([
    ["de una empresa", base(1, { empresa: CAFE }), "Gabriela, ganaste una mochila en el sorteo de Café del Centro", "Gabriela, you won in the Café del Centro draw: Una mochila"],
    ["sin saber quién organiza, el día", base(1), "Gabriela, ganaste una mochila en el sorteo del 16 de diciembre", "Gabriela, you won in the December 16 draw: Una mochila"],
    ["un premio sin artículo va al final, como se escribió", base(1, { empresa: CAFE, premio: "iPhone 17" }), "Gabriela, ganaste en el sorteo de Café del Centro: iPhone 17", "Gabriela, you won in the Café del Centro draw: iPhone 17"],
    ["sin premio", base(1, { premio: "" }), "Gabriela, ganaste el sorteo del 16 de diciembre", "Gabriela, you won the December 16 draw"],
    ["sin sello", base(1, { sinSello: true }), "Gabriela, ganaste una mochila en el sorteo sin sello del 16 de diciembre", "Gabriela, you won in the unsealed December 16 draw: Una mochila"],
    // En Prueba armar un sorteo no cuesta nada: el aviso dice que es de prueba, como el mensaje al grupo.
    ["de Prueba", base(1, { red: "testnet" }), "Gabriela, ganaste una mochila en el sorteo de prueba del 16 de diciembre", "Gabriela, you won in the December 16 test draw: Una mochila"],
    ["de una empresa, en Prueba", base(1, { empresa: CAFE, red: "testnet" }), "Gabriela, ganaste una mochila en el sorteo de prueba de Café del Centro", "Gabriela, you won in the Café del Centro test draw: Una mochila"],
    ["varios de Prueba", base(8, { red: "testnet" }), "Ganaron 8 personas en el sorteo de prueba del 16 de diciembre: Una mochila", "8 people won in the December 16 test draw: Una mochila"],
    ["sin sello, aunque traiga la red de Prueba", base(1, { sinSello: true, red: "testnet" }), "Gabriela, ganaste una mochila en el sorteo sin sello del 16 de diciembre", "Gabriela, you won in the unsealed December 16 draw: Una mochila"],
    ["varios", base(2), "Gabriela y Beto, ganaron en el sorteo del 16 de diciembre: Una mochila", "Gabriela and Beto, you won in the December 16 draw: Una mochila"],
    ["varios sin premio", base(2, { premio: "" }), "Gabriela y Beto, ganaron el sorteo del 16 de diciembre", "Gabriela and Beto, you won the December 16 draw"],
    ["dos con el mismo nombre van enteros", base(1, { ganadores: ["Ana Quispe", "Ana Mamani"], premio: "" }), "Ana Quispe y Ana Mamani, ganaron el sorteo del 16 de diciembre", "Ana Quispe and Ana Mamani, you won the December 16 draw"],
    ["muchos", base(8), "Ganaron 8 personas en el sorteo del 16 de diciembre: Una mochila", "8 people won in the December 16 draw: Una mochila"],
    ["un equipo va con su nombre entero", base(1, { ganadores: ["Cóndores del Sur"], equipos: true }), "Cóndores del Sur, ganaste una mochila en el sorteo del 16 de diciembre", "Cóndores del Sur, you won in the December 16 draw: Una mochila"],
    [
      "con un premio por lugar, el de los lugares que sacó",
      base(1, { ganadores: ["Ana Paz", "Ana Paz"], total: 5, personas: 3, premio: "1.er premio: Una polera, 2.º premio: Un termo" }),
      "Ana, ganaste una polera y un termo en el sorteo del 16 de diciembre",
      "Ana, you won in the December 16 draw: Una polera and Un termo",
    ],
    [
      "varios con un premio por lugar: los premios, sin los rótulos",
      base(2, { premio: "1.er premio: Una bici, 2.º premio: Un termo" }),
      "Gabriela y Beto, ganaron en el sorteo del 16 de diciembre: Una bici y un termo",
      "Gabriela and Beto, you won in the December 16 draw: Una bici and Un termo",
    ],
    ["varios con el mismo premio en cada lugar, una vez", base(2, { premio: "1.er premio: Una mochila, 2.º premio: Una mochila" }), "Gabriela y Beto, ganaron en el sorteo del 16 de diciembre: Una mochila", "Gabriela and Beto, you won in the December 16 draw: Una mochila"],
    [
      "con más premios distintos de los que se leen en una línea, sin el premio: lo dice la foto",
      base(5, { premio: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro, 4.º premio: Taza, 5.º premio: Gorra" }),
      "Ganaron 5 personas en el sorteo del 16 de diciembre",
      "5 people won in the December 16 draw",
    ],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeParaQuienGano("es", d)).toBe(`${es}\n${E}`);
    expect(mensajeParaQuienGano("en", d)).toBe(`${en}\n${E}`);
    // El asunto del correo es la misma línea: se entiende sin abrirlo.
    expect(lineaParaQuienGano("es", d)).toBe(es);
    expect(lineaParaQuienGano("en", d)).toBe(en);
  });

  it("siempre nombra el sorteo, con la empresa o con la fecha", () => {
    for (const lang of ["es", "en"] as const) {
      for (const n of [1, 2, 5]) {
        for (const premio of ["", "Una mochila", "iPhone 17"]) {
          expect(lineaParaQuienGano(lang, base(n, { premio })), `${lang} ${n} ${premio}`).toMatch(/16 de diciembre|December 16/);
          expect(lineaParaQuienGano(lang, base(n, { premio, empresa: CAFE })), `${lang} ${n} ${premio}`).toContain("Café del Centro");
        }
      }
    }
  });

  it("el primer nombre, y entero lo que no parece el nombre de una persona", () => {
    expect(nombreDePila("María Fernanda Gutiérrez")).toBe("María");
    for (const entero of ["Ana", "Los Cóndores", "Equipo Rojo", "Mesa 4", "@nora.quispe", "Dr. Juan Paz", "J. Paz", "G".padEnd(56, "A")]) expect(nombreDePila(entero)).toBe(entero);
  });
});

describe("el mensaje de un evento", () => {
  const ev = (mas: Partial<Parameters<typeof mensajeDeEvento>[1]> = {}): Parameters<typeof mensajeDeEvento>[1] => ({ titulo: "Meetup de diciembre", sorteos: 3, enlaces: E, ...mas });
  it.each<[string, Partial<Parameters<typeof mensajeDeEvento>[1]>, string, string]>([
    ["su nombre y cuántos sorteos", {}, "Meetup de diciembre: 3 sorteos", "Meetup de diciembre: 3 draws"],
    ["uno solo", { sorteos: 1 }, "Meetup de diciembre: 1 sorteo", "Meetup de diciembre: 1 draw"],
    ["de Prueba: lo dice al contar", { prueba: true }, "Meetup de diciembre: 3 sorteos de prueba", "Meetup de diciembre: 3 test draws"],
    ["uno solo de Prueba", { prueba: true, sorteos: 1 }, "Meetup de diciembre: 1 sorteo de prueba", "Meetup de diciembre: 1 test draw"],
    ["de Prueba y alguno sin sello", { prueba: true, sinSello: 1 }, "Meetup de diciembre: 3 sorteos de prueba, 1 sin sello", "Meetup de diciembre: 3 test draws, 1 unsealed"],
    ["alguno sin sello", { sinSello: 1 }, "Meetup de diciembre: 3 sorteos, 1 sin sello", "Meetup de diciembre: 3 draws, 1 unsealed"],
    ["todos sin sello", { sinSello: 3 }, "Meetup de diciembre: 3 sorteos, sin sello", "Meetup de diciembre: 3 draws, unsealed"],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeDeEvento("es", ev(d))).toBe(`${es}\n${E}`);
    expect(mensajeDeEvento("en", ev(d))).toBe(`${en}\n${E}`);
  });

  it("el nombre por defecto ya dice que son sorteos: no se repite", () => {
    expect(mensajeDeEvento("es", ev({ titulo: "Sorteos del 20 de octubre de 2026" }))).toBe(`Sorteos del 20 de octubre de 2026\n${E}`);
    expect(mensajeDeEvento("es", ev({ titulo: "Sorteos del 20 de octubre de 2026", prueba: true }))).toBe(`De prueba: Sorteos del 20 de octubre de 2026\n${E}`);
    expect(mensajeDeEvento("en", ev({ titulo: "Draws from October 20, 2026" }))).toBe(`Draws from October 20, 2026\n${E}`);
  });
});

describe("los demás", () => {
  it("el turno de cada persona, y el enlace para verlo", () => {
    expect(turnNotice("es", { turn: 3, of: 12, enlace: E })).toBe(`Te toca el turno 3 de 12\n${E}`);
    expect(turnNotice("en", { turn: 3, of: 12, enlace: E })).toBe(`Your turn is 3 of 12\n${E}`);
  });

  it("el turno dice de qué sorteo es y si es de prueba, como el aviso a quien ganó", () => {
    const turnos = (mas: Partial<SorteoDelMensaje> = {}): SorteoDelMensaje => base(1, { ganadores: g(8), total: 8, premio: "Turnos", ...mas });
    const aviso = (lang: "es" | "en", d: SorteoDelMensaje): string => turnNotice(lang, { turn: 3, of: 8, enlace: E, ...(d.sinSello ? { sinSello: true } : {}), sorteo: d });
    expect(aviso("es", turnos())).toBe(`Te toca el turno 3 de 8 en el sorteo del 16 de diciembre\n${E}`);
    expect(aviso("en", turnos())).toBe(`Your turn is 3 of 8 in the December 16 draw\n${E}`);
    expect(aviso("es", turnos({ red: "testnet" }))).toBe(`Te toca el turno 3 de 8 en el sorteo de prueba del 16 de diciembre\n${E}`);
    expect(aviso("en", turnos({ red: "testnet" }))).toBe(`Your turn is 3 of 8 in the December 16 test draw\n${E}`);
    expect(aviso("es", turnos({ empresa: CAFE, red: "testnet" }))).toBe(`Te toca el turno 3 de 8 en el sorteo de prueba de Café del Centro\n${E}`);
    // Sin sello no hay enlace que lo muestre: la línea lo dice.
    expect(aviso("es", turnos({ sinSello: true }))).toBe("Te toca el turno 3 de 8 en el sorteo sin sello del 16 de diciembre");
    expect(aviso("en", turnos({ sinSello: true }))).toBe("Your turn is 3 of 8 in the unsealed December 16 draw");
  });

  it("el amigo secreto: cada enlace dice para quién es y qué es en el renglón de arriba, y el del grupo no lleva ninguno", () => {
    const deAna = (l: "es" | "en"): string => String(T[l].amigoEnlaceMsg).replace("{nombre}", "Ana").replace("{enlace}", E);
    expect(deAna("es")).toBe(`Ana, este es tu enlace del Amigo secreto. Es solo para vos: abrilo y vas a ver a quién le regalás.\n${E}`);
    expect(deAna("en")).toBe(`Ana, this is your Secret Santa link. It is only for you: open it to see who you give a gift to.\n${E}`);
    expect(amigoMessage("es", {})).toBe("Ya salió el amigo secreto: cada quien recibe su enlace y no se lo muestra a nadie");
    expect(amigoMessage("en", { prize: "Amigo del equipo" })).toBe("Amigo del equipo is drawn: everyone gets their own link and keeps it secret");
  });

  it("ningún texto de los mensajes lleva signos ni palabras que no van, y los fijos en inglés van sin tildes", () => {
    const claves = Object.keys(T.es).filter((k) => /^(msg[A-Z]|turnsMsg|turnsTell|amigoMsg|amigoEnlaceMsg)/.test(k));
    expect(claves.length).toBeGreaterThan(18);
    for (const k of claves) {
      expect(String(T.es[k]), k).not.toMatch(PROHIBIDOS);
      expect(String(T.en[k]), k).not.toMatch(PROHIBIDOS);
      if (k !== "turnsTellSubject") expect(String(T.en[k]), k).toMatch(/^[\x20-\x7e\n]+$/);
    }
  });
});
