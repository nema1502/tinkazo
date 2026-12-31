import { describe, expect, it, vi } from "vitest";
import "../i18n";

/**
 * La marca de Prueba distingue un modo del otro: en un sitio sin el modo Oficial todos los sorteos son de Prueba y no hay qué
 * distinguir. El mensaje y la foto de un sorteo siguen la misma regla que el evento, las bases y la verificación.
 */

const h = vi.hoisted(() => ({ oficial: true }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return { ...real, get hayModoOficial() { return h.oficial; } };
});

import { prepararSorteo } from "./compartir";

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";
const deUno = { enlace, ganadores: ["Ana Quispe"], total: 12, premio: "Un libro", numero: "7", red: "testnet" };

describe("la marca de Prueba en el mensaje y en la foto de un sorteo", () => {
  it.each([["es", "Mirá cómo salió el sorteo de prueba", "De prueba"], ["en", "See how the test draw turned out", "Test"]] as const)("con los dos modos a la vista, lo dicen los dos (%s)", async (lang, linea, etiqueta) => {
    h.oficial = true;
    const l = await prepararSorteo(deUno, lang, { corto: false });
    expect(l.mensaje).toBe(`${linea}\n${enlace}`);
    expect(l.foto.etiqueta).toBe(etiqueta);
  });

  it.each([["es", "Mirá cómo salió el sorteo"], ["en", "See how the draw turned out"]] as const)("sin el modo Oficial, ninguno lo dice (%s)", async (lang, linea) => {
    h.oficial = false;
    const l = await prepararSorteo(deUno, lang, { corto: false });
    expect(l.mensaje).toBe(`${linea}\n${enlace}`);
    expect(l.foto.etiqueta).toBeUndefined();
    // Los datos de quien llama quedan como estaban.
    expect(deUno.red).toBe("testnet");
  });
});
