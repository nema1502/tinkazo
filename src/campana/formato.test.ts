import { describe, expect, it } from "vitest";
import { TEXTOS_CAMPANA } from "./textos";
import { fechaTexto, horaTexto, montoConCentavos, montoTexto, premioDelCuadroEnIdioma, premioParaElCuadro, premiosTexto } from "./formato";

const DIA = Date.UTC(2025, 10, 30, 2, 30);
const CIERRE = Date.UTC(2025, 10, 30, 1, 0);
const MEDIANOCHE = Date.UTC(2025, 10, 30, 4, 0);
const ZONA = "America/La_Paz";

describe("montoTexto", () => {
  it("formatea un entero en español", () => {
    expect(montoTexto(400000000n, "es")).toBe("40");
  });

  it("formatea un entero en inglés", () => {
    expect(montoTexto(400000000n, "en")).toBe("40");
  });

  it("trunca y separa los centavos en español", () => {
    expect(montoTexto(125000000n, "es")).toBe("12,50");
  });

  it("trunca y separa los centavos en inglés", () => {
    expect(montoTexto(125000000n, "en")).toBe("12.50");
  });

  it("nunca redondea para arriba: lo que no llega a un centavo más no lo suma", () => {
    expect(montoTexto(125990000n, "es")).toBe("12,59");
    expect(montoTexto(125990000n, "en")).toBe("12.59");
  });

  it("un centavo exacto se muestra como un centavo", () => {
    expect(montoTexto(100000n, "es")).toBe("0,01");
    expect(montoTexto(100000n, "en")).toBe("0.01");
  });
});

describe("montoConCentavos", () => {
  it("siempre lleva dos decimales, con coma en español y punto en inglés", () => {
    expect(montoConCentavos(1200000000n, "es")).toBe("120,00");
    expect(montoConCentavos(1200000000n, "en")).toBe("120.00");
    expect(montoConCentavos(15000000n, "es")).toBe("1,50");
    expect(montoConCentavos(15000000n, "en")).toBe("1.50");
    expect(montoConCentavos(0n, "es")).toBe("0,00");
  });

  it("recorta hacia abajo por defecto: nunca suma lo que no llegó", () => {
    expect(montoConCentavos(12345678n, "es")).toBe("1,23");
    expect(montoConCentavos(12999999n, "en")).toBe("1.29");
  });

  it("lo que hay que mandar se redondea hacia arriba, para no quedarse corto", () => {
    expect(montoConCentavos(5001000n, "es", "arriba")).toBe("0,51");
    expect(montoConCentavos(5000000n, "es", "arriba")).toBe("0,50");
  });

  it("exacto muestra más decimales solo si el monto los tiene", () => {
    expect(montoConCentavos(125000000n, "es", "exacto")).toBe("12,50");
    expect(montoConCentavos(12345678n, "en", "exacto")).toBe("1.2345678");
  });

  it("un monto menor que un centavo no se dice como cero", () => {
    expect(montoConCentavos(5000n, "es")).toBe("0,0005");
    expect(montoConCentavos(5000n, "en")).toBe("0.0005");
  });
});

describe("premiosTexto", () => {
  it("fija el texto de un premio", () => {
    expect(premiosTexto([400000000n], "es")).toBe("40 dólares digitales");
  });

  it("fija el texto de varios premios iguales", () => {
    expect(premiosTexto([400000000n, 400000000n], "en")).toBe(
      "2 prizes of 40 digital dollars",
    );
  });

  it("un dólar justo va en singular, con centavos o sin ellos, y lo que se sella no cambia", () => {
    const uno = 10_000_000n;
    expect(premiosTexto([uno], "es")).toBe("1 dólar digital");
    expect(premiosTexto([uno], "en", true)).toBe("1.00 digital dollar");
    expect(premiosTexto([uno, uno, uno], "es", true)).toBe("3 premios de 1,00 dólar digital");
    expect(premiosTexto([uno, uno, uno], "en")).toBe("3 prizes of 1 digital dollar");
    for (const otro of [15_000_000n, 110_000_000n, 210_000_000n]) expect(premiosTexto([otro], "es")).toMatch(/dólares digitales$/);
    expect(premioParaElCuadro(uno)).toBe("1 dólares digitales");
  });

  it("lista premios distintos en inglés sin coma antes de and", () => {
    const premios = [400000000n, 200000000n, 100000000n];
    expect(premiosTexto(premios, "en")).toBe("Prizes for 3 people: 40, 20 and 10 digital dollars.");
  });

  it("lista premios distintos en español", () => {
    const premios = [400000000n, 200000000n, 100000000n];
    expect(premiosTexto(premios, "es")).toBe("Premios para 3 personas: 40, 20 y 10 dólares digitales.");
  });

  it("con centavos escribe cada monto con dos decimales, con coma en español y punto en inglés", () => {
    expect(premiosTexto([1200000000n], "es", true)).toBe("120,00 dólares digitales");
    expect(premiosTexto([1200000000n], "en", true)).toBe("120.00 digital dollars");
    expect(premiosTexto([1200000000n, 1200000000n], "en", true)).toBe("2 prizes of 120.00 digital dollars");
    expect(premiosTexto([400000000n, 200000000n], "es", true)).toBe("Premios para 2 personas: 40,00 / 20,00 dólares digitales.");
  });

  it("sin pedir centavos no cambia: un monto entero va sin decimales", () => {
    expect(premiosTexto([1200000000n], "es", false)).toBe("120 dólares digitales");
    expect(premiosTexto([1200000000n], "en")).toBe("120 digital dollars");
  });

  it("separa con barras una lista española que tiene decimales", () => {
    const premios = [125000000n, 200000000n, 100000000n];
    expect(premiosTexto(premios, "es")).toBe(
      "Premios para 3 personas: 12,50 / 20 / 10 dólares digitales.",
    );
  });
});

describe("fechaTexto", () => {
  it("usa la zona del evento y omite el año en español", () => {
    expect(fechaTexto(DIA, ZONA, "es")).toBe("29 de noviembre");
  });

  it("usa la zona del evento y omite el año en inglés", () => {
    expect(fechaTexto(DIA, ZONA, "en")).toBe("November 29");
  });

  it("incluye el año en español cuando se pide para un plazo", () => {
    expect(fechaTexto(DIA, ZONA, "es", true)).toBe("29 de noviembre de 2025");
  });

  it("incluye el año en inglés cuando se pide para un plazo", () => {
    expect(fechaTexto(DIA, ZONA, "en", true)).toBe("November 29, 2025");
  });
});

describe("horaTexto", () => {
  it("fija una hora de la noche en español", () => {
    expect(horaTexto(CIERRE, ZONA, "es")).toBe("21:00");
  });

  it("fija una hora de la noche en inglés", () => {
    expect(horaTexto(CIERRE, ZONA, "en")).toBe("21:00");
  });

  it("escribe la medianoche como 00:00", () => {
    expect(horaTexto(MEDIANOCHE, ZONA, "es")).toBe("00:00");
    expect(horaTexto(MEDIANOCHE, ZONA, "en")).toBe("00:00");
  });
});

describe("TEXTOS_CAMPANA", () => {
  it("tiene las mismas claves no vacías en los dos idiomas", () => {
    expect(Object.keys(TEXTOS_CAMPANA.es).sort()).toEqual(Object.keys(TEXTOS_CAMPANA.en).sort());
    for (const clave of Object.keys(TEXTOS_CAMPANA.es)) {
      const textoEs = TEXTOS_CAMPANA.es[clave] ?? "";
      const textoEn = TEXTOS_CAMPANA.en[clave] ?? "";
      expect(textoEs).not.toBe("");
      expect(textoEn).not.toBe("");
      expect(textoEs.match(/\{[^}]+\}/gu)?.sort()).toEqual(textoEn.match(/\{[^}]+\}/gu)?.sort());
    }
  });

  it("explica los pasos con vocabulario cotidiano en español", () => {
    expect(TEXTOS_CAMPANA.es.cpPasosNota).toBe(
      "Es un pedido. No cambia quién gana.",
    );
  });

  it("explica en inglés que cada persona puede rehacer el cálculo", () => {
    expect(TEXTOS_CAMPANA.en.cpComoSeEligeDetalle).toContain("anyone can work out who won for themselves");
  });

  it("no usa tecnicismos para explicar qué datos se guardan", () => {
    expect(TEXTOS_CAMPANA.es.cpQueGuardamos).not.toContain("cifrado");
    expect(TEXTOS_CAMPANA.en.cpQueGuardamos).not.toContain("encrypted");
  });
});

describe("premioDelCuadroEnIdioma", () => {
  it("en español el texto del cuadro vuelve igual", () => {
    expect(premioDelCuadroEnIdioma("40 dólares digitales", "es")).toBe("40 dólares digitales");
  });

  it("en inglés dice el mismo premio en inglés, con punto para los centavos", () => {
    expect(premioDelCuadroEnIdioma("40 dólares digitales", "en")).toBe("40 digital dollars");
    expect(premioDelCuadroEnIdioma("12,50 dólares digitales", "en")).toBe("12.50 digital dollars");
    expect(premioDelCuadroEnIdioma(premioParaElCuadro(125_000_000n), "en")).toBe("12.50 digital dollars");
  });

  it("un texto que no es el del cuadro de una campaña vuelve igual", () => {
    expect(premioDelCuadroEnIdioma("Una notebook", "en")).toBe("Una notebook");
    expect(premioDelCuadroEnIdioma("", "en")).toBe("");
    expect(premioDelCuadroEnIdioma("dos mil dólares digitales", "en")).toBe("dos mil dólares digitales");
  });
});
