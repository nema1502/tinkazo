// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { T } from "../i18n";
import { entreCuantos } from "./pantalla";

/**
 * El resultado en grande dice entre cuántos salió, con la palabra y la cuenta de la foto del sorteo (`compartir.ts`):
 * «Salió entre 18 personas». Con varias participaciones por persona, las dos cuentas. Lo que se ve de verdad lo mira el
 * ensayo con un navegador.
 */

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaParaLaSala: () => null }));

const lista = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);

afterEach(() => setLang("es"));

describe("el resultado en grande: entre cuántos salió", () => {
  it("con un ganador, «Salió entre N personas»; con varios, «Salieron»", () => {
    setLang("es");
    const nombres = lista(18);
    expect(entreCuantos(nombres, ["Persona 4"])).toBe("Salió entre 18 personas");
    expect(entreCuantos(nombres, ["Persona 4", "Persona 9", "Persona 1"])).toBe("Salieron entre 18 personas");
  });

  it("en inglés, la misma línea de la foto", () => {
    setLang("en");
    expect(entreCuantos(lista(57), ["Persona 2"])).toBe("Drawn from 57 people");
  });

  it("es la misma frase que lleva la foto del sorteo, en los dos idiomas", () => {
    for (const idioma of ["es", "en"] as const) {
      setLang(idioma);
      const foto = String(T[idioma].fotoEntreUno).replace("{n}", "8");
      expect(entreCuantos(lista(8), ["Persona 1"])).toBe(foto);
    }
  });
});
