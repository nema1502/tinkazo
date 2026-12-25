import { describe, expect, it } from "vitest";
import { DIRECCION_DE_LA_CAMPANA, direccionDeEquipos, direccionDelPanel } from "./direccion-del-panel";

describe("la dirección del panel de la campaña", () => {
  it("sin idioma ni tema en la dirección de origen es la de siempre", () => {
    expect(DIRECCION_DE_LA_CAMPANA).toBe("/?campana&red=oficial");
    expect(direccionDelPanel("")).toBe("/?campana&red=oficial");
    expect(direccionDelPanel("?demo=1")).toBe("/?campana&red=oficial");
  });

  it("el idioma y el tema del armado pasan al panel", () => {
    expect(direccionDelPanel("?lang=en&theme=light")).toBe("/?campana&red=oficial&lang=en&theme=light");
    expect(direccionDelPanel("theme=dark")).toBe("/?campana&red=oficial&theme=dark");
    expect(direccionDelPanel("?lang=es")).toBe("/?campana&red=oficial&lang=es");
    // El portugués está solo en la portada: no viaja a páginas que no lo tienen.
    expect(direccionDelPanel("?lang=pt")).toBe("/?campana&red=oficial");
  });

  it("la de una campaña de Prueba abre en Prueba", () => {
    expect(direccionDelPanel("", true)).toBe("/?campana&red=prueba");
    expect(direccionDelPanel("?lang=en", true)).toBe("/?campana&red=prueba&lang=en");
  });

  it("lo que no es un idioma ni un tema conocido no se pasa", () => {
    expect(direccionDelPanel("?lang=fr&theme=rosa")).toBe("/?campana&red=oficial");
    expect(direccionDelPanel("?lang=en%26red%3Dprueba")).toBe("/?campana&red=oficial");
  });
});

describe("la dirección del registro de equipos", () => {
  it("sin idioma ni tema es la de siempre, con la pestaña Sortear", () => {
    expect(direccionDeEquipos("")).toBe("/?equipos#sortear");
    expect(direccionDeEquipos("?demo=1")).toBe("/?equipos#sortear");
  });

  it("lleva el idioma y el tema de la dirección de donde se sale, y nada más", () => {
    expect(direccionDeEquipos("?lang=en&theme=light")).toBe("/?equipos&lang=en&theme=light#sortear");
    expect(direccionDeEquipos("theme=dark")).toBe("/?equipos&theme=dark#sortear");
    expect(direccionDeEquipos("?lang=fr&theme=rosa")).toBe("/?equipos#sortear");
  });
});
