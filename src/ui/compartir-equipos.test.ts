import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { mensajeDeSorteo } from "../modos/mensajes";
import { fotoDeSorteo } from "./compartir";

/**
 * Con una lista de equipos, el texto de la foto dice equipos y no personas, y lo que se pega en el grupo invita a verlo. Quien
 * llama sabe si la lista sellada es de equipos y lo avisa con `equipos`. Sin ese dato, todo sigue igual que antes.
 */

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";

describe("el mensaje del sorteo con una lista de equipos", () => {
  const diez = Array.from({ length: 10 }, (_, i) => `Equipo ${i + 1}`);

  it("es la misma invitación: ni qué equipo ganó ni cuántos", () => {
    const uno = { ganadores: ["Los Cóndores"], total: 12, premio: "Pizza", enlace, equipos: true };
    for (const ganadores of [uno.ganadores, diez]) {
      expect(mensajeDeSorteo("es", { ...uno, ganadores })).toBe(`Mirá cómo salió el sorteo\n${enlace}`);
      expect(mensajeDeSorteo("en", { ...uno, ganadores })).toBe(`See how the draw turned out\n${enlace}`);
    }
  });

  it("con varias participaciones por persona, la foto cuenta personas", () => {
    const d = { ganadores: diez, total: 12, premio: "", enlace };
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
