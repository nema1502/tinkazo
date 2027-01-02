import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { amigoMessage, lineaDeMiFoto, lineaParaQuienGano, mensajeDeEvento, mensajeDeSorteo, mensajeParaQuienGano, nombreDePila, type SorteoDelMensaje, turnNotice } from "./modos/mensajes";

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

describe("el mensaje para el grupo: invita a verlo, y no dice quién ganó", () => {
  it.each<[string, SorteoDelMensaje, string, string]>([
    ["un sorteo, con su día", base(1), "Mirá cómo salió el sorteo del 16 de diciembre", "See how the December 16 draw turned out"],
    ["con ocho es el mismo: tampoco dice cuántas personas ganaron", base(8), "Mirá cómo salió el sorteo del 16 de diciembre", "See how the December 16 draw turned out"],
    ["de Prueba", base(1, { red: "testnet" }), "Mirá cómo salió el sorteo de prueba del 16 de diciembre", "See how the December 16 test draw turned out"],
    ["sin sello", base(1, { sinSello: true }), "Mirá cómo salió el sorteo sin guardar del 16 de diciembre", "See how the unsaved December 16 draw turned out"],
    ["de una empresa", base(1, { empresa: CAFE }), "Mirá cómo salió el sorteo de Café del Centro", "See how the Café del Centro draw turned out"],
    ["de una empresa, en Prueba", base(1, { empresa: CAFE, red: "testnet" }), "Mirá cómo salió el sorteo de prueba de Café del Centro", "See how the Café del Centro test draw turned out"],
    ["de un evento con nombre", base(1, { evento: "Meetup de diciembre" }), "Mirá cómo salió el sorteo. Meetup de diciembre", "See how the draw turned out. Meetup de diciembre"],
    ["de un evento, en Prueba", base(1, { evento: "Meetup de diciembre", red: "testnet" }), "Mirá cómo salió el sorteo de prueba. Meetup de diciembre", "See how the test draw turned out. Meetup de diciembre"],
    ["con empresa manda la empresa", base(1, { evento: "Meetup", empresa: CAFE }), "Mirá cómo salió el sorteo de Café del Centro", "See how the Café del Centro draw turned out"],
    ["sin saber el día", base(1, { fecha: 0 }), "Mirá cómo salió el sorteo", "See how the draw turned out"],
    // En un orden de turnos el resultado es para usarlo: queda como siempre.
    ["los turnos", base(1, { ganadores: g(3), total: 3, premio: "Turnos de limpieza" }), "Orden de los turnos", "Turn order"],
    ["los turnos de Prueba", base(1, { ganadores: g(3), total: 3, premio: "Turnos", red: "testnet" }), "Sorteo de prueba: orden de los turnos", "Test draw: turn order"],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeDeSorteo("es", d)).toBe(`${es}\n${E}`);
    expect(mensajeDeSorteo("en", d)).toBe(`${en}\n${E}`);
  });

  it("nunca lleva un nombre, un premio, ni cuántas personas ganaron: eso se descubre viendo el show", () => {
    const equipos = { ganadores: ["Los Cóndores", "Las Vicuñas"], equipos: true }, repetida = { ganadores: ["Ana Paz", "Ana Paz"], total: 5, personas: 3 };
    for (const lang of ["es", "en"] as const) {
      for (const d of [...[1, 2, 3, 5, 8].map((n) => base(n)), base(2, equipos), base(1, repetida), base(2, { premio: "1.er premio: Una bici, 2.º premio: Un termo" })]) {
        const m = mensajeDeSorteo(lang, d), [linea = ""] = m.split("\n");
        expect(m.match(/https?:/g)).toHaveLength(1);
        expect(m.split("\n")).toHaveLength(2);
        for (const nombre of d.ganadores) for (const parte of nombre.split(" ")) expect(linea.split(/[^\p{L}]+/u), linea).not.toContain(parte);
        expect(linea).toBe(mensajeDeSorteo(lang, base(1)).split("\n")[0]);
        expect(linea).not.toMatch(/gan[óoae]|\bw[io]n|premio|prize|persona|people|equipo|team|mochila|bici|termo/i);
      }
    }
  });

  it("sin enlace, la línea sola", () => {
    expect(mensajeDeSorteo("es", base(1, { enlace: "" }))).toBe("Mirá cómo salió el sorteo del 16 de diciembre");
  });
});

describe("el aviso a quien ganó: lo invita a verlo, y dice de qué sorteo es para que no parezca una estafa", () => {
  it.each<[string, SorteoDelMensaje, string, string]>([
    ["de una empresa", base(1, { empresa: CAFE }), "Gabriela, tenés que ver cómo salió el sorteo de Café del Centro", "Gabriela, you have to see how the Café del Centro draw turned out"],
    ["sin saber quién organiza, el día", base(1), "Gabriela, tenés que ver cómo salió el sorteo del 16 de diciembre", "Gabriela, you have to see how the December 16 draw turned out"],
    ["de un evento con nombre", base(1, { evento: "Meetup de diciembre" }), "Gabriela, tenés que ver cómo salió el sorteo. Meetup de diciembre", "Gabriela, you have to see how the draw turned out. Meetup de diciembre"],
    ["sin premio es el mismo", base(1, { premio: "" }), "Gabriela, tenés que ver cómo salió el sorteo del 16 de diciembre", "Gabriela, you have to see how the December 16 draw turned out"],
    ["sin sello", base(1, { sinSello: true }), "Gabriela, tenés que ver cómo salió el sorteo sin guardar del 16 de diciembre", "Gabriela, you have to see how the unsaved December 16 draw turned out"],
    // En Prueba armar un sorteo no cuesta nada: el aviso dice que es de prueba, como el mensaje al grupo.
    ["de Prueba", base(1, { red: "testnet" }), "Gabriela, tenés que ver cómo salió el sorteo de prueba del 16 de diciembre", "Gabriela, you have to see how the December 16 test draw turned out"],
    ["sin sello, aunque traiga la red de Prueba", base(1, { sinSello: true, red: "testnet" }), "Gabriela, tenés que ver cómo salió el sorteo sin guardar del 16 de diciembre", "Gabriela, you have to see how the unsaved December 16 draw turned out"],
    ["varios", base(2), "Gabriela y Beto, tienen que ver cómo salió el sorteo del 16 de diciembre", "Gabriela and Beto, you have to see how the December 16 draw turned out"],
    ["dos con el mismo nombre van enteros", base(1, { ganadores: ["Ana Quispe", "Ana Mamani"] }), "Ana Quispe y Ana Mamani, tienen que ver cómo salió el sorteo del 16 de diciembre", "Ana Quispe and Ana Mamani, you have to see how the December 16 draw turned out"],
    ["quien salió dos veces, una sola vez", base(1, { ganadores: ["Ana Paz", "Ana Paz"], total: 5, personas: 3 }), "Ana, tenés que ver cómo salió el sorteo del 16 de diciembre", "Ana, you have to see how the December 16 draw turned out"],
    // Con más de los que se leen en una línea, la invitación de todos.
    ["muchos", base(8), "Mirá cómo salió el sorteo del 16 de diciembre", "See how the December 16 draw turned out"],
    ["un equipo va con su nombre entero", base(1, { ganadores: ["Cóndores del Sur"], equipos: true }), "Cóndores del Sur, tenés que ver cómo salió el sorteo del 16 de diciembre", "Cóndores del Sur, you have to see how the December 16 draw turned out"],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeParaQuienGano("es", d)).toBe(`${es}\n${E}`);
    expect(mensajeParaQuienGano("en", d)).toBe(`${en}\n${E}`);
    // El asunto del correo es la misma línea: se entiende sin abrirlo.
    expect(lineaParaQuienGano("es", d)).toBe(es);
    expect(lineaParaQuienGano("en", d)).toBe(en);
  });

  it("siempre nombra el sorteo, con la empresa o con la fecha, y nunca dice que ganó ni qué", () => {
    for (const lang of ["es", "en"] as const) {
      for (const n of [1, 2, 5]) {
        for (const premio of ["", "Una mochila", "iPhone 17"]) {
          const linea = lineaParaQuienGano(lang, base(n, { premio })), cual = `${lang} ${n} ${premio}`;
          expect(linea, cual).toMatch(/16 de diciembre|December 16/);
          expect(linea, cual).not.toMatch(/gan[óoae]|\bw[io]n|premio|prize|mochila|iphone/i);
          expect(lineaParaQuienGano(lang, base(n, { premio, empresa: CAFE })), cual).toContain("Café del Centro");
        }
      }
    }
  });

  it("el primer nombre, y entero lo que no parece el nombre de una persona", () => {
    expect(nombreDePila("María Fernanda Gutiérrez")).toBe("María");
    for (const entero of ["Ana", "Los Cóndores", "Equipo Rojo", "Mesa 4", "@nora.quispe", "Dr. Juan Paz", "J. Paz", "G".padEnd(56, "A")]) expect(nombreDePila(entero)).toBe(entero);
  });
});

describe("la foto que manda quien ganó", () => {
  it("dice que es suya y de qué sorteo es, sin invitar a abrir nada", () => {
    expect(lineaDeMiFoto("es", base(1))).toBe("Mi foto en el sorteo del 16 de diciembre");
    expect(lineaDeMiFoto("en", base(1))).toBe("My photo from the December 16 draw");
    expect(lineaDeMiFoto("es", base(1, { red: "testnet" }))).toBe("Mi foto en el sorteo de prueba del 16 de diciembre");
    expect(lineaDeMiFoto("es", base(1, { evento: "Meetup de diciembre" }))).toBe("Mi foto en el sorteo. Meetup de diciembre");
  });
});

describe("el mensaje de un evento", () => {
  const ev = (mas: Partial<Parameters<typeof mensajeDeEvento>[1]> = {}): Parameters<typeof mensajeDeEvento>[1] => ({ titulo: "Meetup de diciembre", sorteos: 3, enlaces: E, ...mas });
  it.each<[string, Partial<Parameters<typeof mensajeDeEvento>[1]>, string, string]>([
    ["su nombre y cuántos sorteos", {}, "Mirá cómo salió. Meetup de diciembre: 3 sorteos", "See how it turned out. Meetup de diciembre: 3 draws"],
    ["uno solo", { sorteos: 1 }, "Mirá cómo salió. Meetup de diciembre: 1 sorteo", "See how it turned out. Meetup de diciembre: 1 draw"],
    ["de Prueba: lo dice al contar", { prueba: true }, "Mirá cómo salió. Meetup de diciembre: 3 sorteos de prueba", "See how it turned out. Meetup de diciembre: 3 test draws"],
    ["uno solo de Prueba", { prueba: true, sorteos: 1 }, "Mirá cómo salió. Meetup de diciembre: 1 sorteo de prueba", "See how it turned out. Meetup de diciembre: 1 test draw"],
    ["de Prueba y alguno sin sello", { prueba: true, sinSello: 1 }, "Mirá cómo salió. Meetup de diciembre: 3 sorteos de prueba, 1 sin guardar", "See how it turned out. Meetup de diciembre: 3 test draws, 1 unsaved"],
    ["alguno sin sello", { sinSello: 1 }, "Mirá cómo salió. Meetup de diciembre: 3 sorteos, 1 sin guardar", "See how it turned out. Meetup de diciembre: 3 draws, 1 unsaved"],
    ["todos sin sello", { sinSello: 3 }, "Mirá cómo salió. Meetup de diciembre: 3 sorteos, sin guardar", "See how it turned out. Meetup de diciembre: 3 draws, unsaved"],
  ])("%s", (_caso, d, es, en) => {
    expect(mensajeDeEvento("es", ev(d))).toBe(`${es}\n${E}`);
    expect(mensajeDeEvento("en", ev(d))).toBe(`${en}\n${E}`);
  });

  it("el nombre por defecto ya dice que son sorteos: no se repite", () => {
    expect(mensajeDeEvento("es", ev({ titulo: "Sorteos del 20 de octubre de 2026" }))).toBe(`Mirá cómo salió. Sorteos del 20 de octubre de 2026\n${E}`);
    expect(mensajeDeEvento("es", ev({ titulo: "Sorteos del 20 de octubre de 2026", prueba: true }))).toBe(`Mirá cómo salió. De prueba: Sorteos del 20 de octubre de 2026\n${E}`);
    expect(mensajeDeEvento("en", ev({ titulo: "Draws from October 20, 2026" }))).toBe(`See how it turned out. Draws from October 20, 2026\n${E}`);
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
    // De un evento con nombre, el nombre en vez del día: nunca queda sin decir de cuál es.
    expect(aviso("es", turnos({ evento: "Meetup de diciembre" }))).toBe(`Te toca el turno 3 de 8 en el sorteo. Meetup de diciembre\n${E}`);
    expect(aviso("en", turnos({ evento: "Meetup de diciembre", red: "testnet" }))).toBe(`Your turn is 3 of 8 in the test draw. Meetup de diciembre\n${E}`);
    // Sin sello no hay enlace que lo muestre: la línea lo dice.
    expect(aviso("es", turnos({ sinSello: true }))).toBe("Te toca el turno 3 de 8 en el sorteo sin guardar del 16 de diciembre");
    expect(aviso("en", turnos({ sinSello: true }))).toBe("Your turn is 3 of 8 in the unsaved December 16 draw");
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
    expect(claves.length).toBeGreaterThan(14);
    for (const k of claves) {
      expect(String(T.es[k]), k).not.toMatch(PROHIBIDOS);
      expect(String(T.en[k]), k).not.toMatch(PROHIBIDOS);
      if (k !== "turnsTellSubject") expect(String(T.en[k]), k).toMatch(/^[\x20-\x7e\n]+$/);
    }
  });
});
