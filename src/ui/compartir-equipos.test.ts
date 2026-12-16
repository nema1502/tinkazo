import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { mensajeDeSorteo } from "../modos/mensajes";
import { fotoDeSorteo } from "./compartir";

/**
 * Con una lista de equipos, lo que se pega en el grupo y el texto de la foto dicen equipos y no personas. Quien
 * llama sabe si la lista sellada es de equipos y lo avisa con `equipos`. Sin ese dato, todo sigue igual que antes.
 */

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";

describe("el mensaje del sorteo con una lista de equipos", () => {
  const diez = Array.from({ length: 10 }, (_, i) => `Equipo ${i + 1}`);

  it("nombra a los equipos que ganaron, y con muchos dice cuántos equipos son, nunca personas", () => {
    const uno = { ganadores: ["Los Cóndores"], total: 12, premio: "Pizza", enlace, equipos: true };
    expect(mensajeDeSorteo("es", uno)).toBe(`Ganó Los Cóndores\n${enlace}`);
    expect(mensajeDeSorteo("en", uno)).toBe(`Los Cóndores won\n${enlace}`);
    expect(mensajeDeSorteo("es", { ...uno, ganadores: diez })).toBe(`Ganaron 10 equipos\n${enlace}`);
    expect(mensajeDeSorteo("en", { ...uno, ganadores: diez })).toBe(`10 teams won\n${enlace}`);
  });

  it("sin el dato de equipos, o con varias participaciones por persona, cuenta personas", () => {
    const d = { ganadores: diez, total: 12, premio: "", enlace };
    expect(mensajeDeSorteo("es", d)).toContain("Ganaron 10 personas");
    expect(mensajeDeSorteo("en", d)).toContain("10 people won");
    expect(mensajeDeSorteo("es", { ...d, total: 20, personas: 12, equipos: true })).toContain("Ganaron 10 personas");
    expect(fotoDeSorteo("es", { ...d, total: 20, personas: 12, equipos: true }).entre).toBe("entre 12 personas");
  });
});

describe("la foto del sorteo con una lista de equipos", () => {
  it("dice equipos, en singular y en plural, en los dos idiomas", () => {
    const uno = { ganadores: ["Los Cóndores"], total: 12, premio: "", enlace, equipos: true };
    const varios = { ganadores: ["Los Cóndores", "Pumas"], total: 12, premio: "", enlace, equipos: true };
    expect(fotoDeSorteo("es", uno).entre).toBe("entre 12 equipos");
    expect(fotoDeSorteo("es", varios)).toMatchObject({ entre: "entre 12 equipos", tituloDeMuchos: "Ganaron 2 equipos" });
    expect(fotoDeSorteo("en", uno).entre).toBe("out of 12 teams");
    expect(fotoDeSorteo("en", varios)).toMatchObject({ entre: "out of 12 teams", tituloDeMuchos: "2 teams won" });
  });

  it("sin el dato de equipos sigue diciendo personas", () => {
    const d = { ganadores: ["Ana"], total: 12, premio: "", enlace };
    expect(fotoDeSorteo("es", d).entre).toBe("entre 12 personas");
    expect(fotoDeSorteo("en", d).entre).toBe("out of 12 people");
  });
});

describe("la nota de No está, con equipos", () => {
  it("cuenta equipos en los dos idiomas y personas por omisión", () => {
    expect(T.es.ausenteNota("Pumas", 5, false, 1, true)).toContain("entre los 5 equipos que quedan");
    expect(T.en.ausenteNota("Pumas", 5, false, 1, true)).toContain("among the 5 teams left");
    expect(T.es.ausenteNota("Ana", 5, false, 1, false)).toContain("entre las 5 personas que quedan");
    expect(T.en.ausenteNota("Ana", 5, false, 1, false)).toContain("among the 5 people left");
  });
});
