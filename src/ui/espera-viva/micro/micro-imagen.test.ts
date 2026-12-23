// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fuentesDelMolde, HOJAS, huellaDeLasImagenes, huellaDelMolde } from "../../../../scripts/lib/micro-huella.mjs";
import guardada from "../../../../scripts/lib/micro-huella.json";
import { bulto, BULTOS, chapa, FONDO, LLAMA, placaDe, rueda, type Recorte } from "./bus";
import { HUELLA } from "./huella";
import { ALTO_MICRO, ANCHO_MICRO, CARTEL, HOJA, LETRERO, LOGO_STELLAR, NOMBRE, PINTURAS, VENTANILLA } from "./medidas";

/** Las imágenes del micro: que sean las de su molde, que estén todas y que pesen lo que tienen que pesar. */

const DIR = new URL("../../../../public/micro/", import.meta.url), ARREGLO = "hay que volver a sacarlas: node scripts/micro-a-imagen.mjs";
/** Lo que mide un WebP que se transparenta, leído de su principio. */
function medida(nombre: string): [number, number] {
  const b = readFileSync(new URL(`${nombre}.webp`, DIR));
  expect(b.toString("latin1", 8, 16)).toBe("WEBPVP8X");
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}
const pesan = (...cuales: string[]): number => cuales.reduce((s, c) => s + statSync(new URL(`${c}.webp`, DIR)).size, 0) / 1024;

describe("las imágenes del micro", () => {
  it("son las de su molde", () => {
    expect(huellaDelMolde(), `cambió el molde del micro y sus imágenes quedaron viejas: ${ARREGLO}`).toBe(guardada.molde);
    expect(huellaDeLasImagenes(), `las imágenes cambiaron y su dirección no: ${ARREGLO}`).toBe(HUELLA);
  });

  it("la huella mira todo lo que el molde usa, hasta el final", () => {
    const van = [...fuentesDelMolde().keys()].map((f) => f.split("/").slice(-2).join("/"));
    // Los que nadie nombra en el guion y entran porque otro los trae.
    for (const f of ["premios/molde.ts", "gente/malla.ts", "tres/ids.ts", "micro/medidas.ts", "lib/micro-molde.mjs", "lib/micro-cosas.mjs", "lib/micro-pintor.mjs", "lib/pintor-de-vinilo.mjs", "scripts/micro-a-imagen.mjs", "marca/llama.svg", "marca/logo-horizontal.svg"]) expect(van).toContain(f);
    // Ni el resto del sitio, ni la huella misma.
    expect(van.length).toBeLessThan(20);
    expect(van.join(" ")).not.toContain("huella");
  });

  it("están todas, en sus dos tamaños, y no hay ninguna de más", () => {
    expect(readdirSync(DIR).sort()).toEqual(HOJAS.map((h) => `${h}.webp`).sort());
    const mide = { comun: [HOJA.ancho, HOJA.comun.alto], placas: [HOJA.placas.ancho, HOJA.placas.alto] } as const;
    for (const h of ["comun", "placas", ...PINTURAS.keys()]) {
      const [ancho, alto] = mide[h as keyof typeof mide] ?? [HOJA.ancho, HOJA.alto];
      expect(medida(`${h}`)).toEqual([ancho * 6, alto * 6]);
      expect(medida(`${h}-g`)).toEqual([ancho * 12, alto * 12]);
    }
  });

  it("el primer micro pesa hasta 45 KB en el celular y hasta 110 KB en la tele, y cada color que se suma mucho menos", () => {
    expect(pesan("comun", "0")).toBeLessThanOrEqual(45);
    expect(pesan("comun-g", "0-g")).toBeLessThanOrEqual(110);
    for (const k of PINTURAS.keys()) {
      expect(pesan(`${k}`)).toBeLessThanOrEqual(28);
      expect(pesan(`${k}-g`)).toBeLessThanOrEqual(65);
    }
  });

  it("cada recorte cae entero adentro de su hoja, y ninguno pisa al otro", () => {
    const alto = (r: Recorte): number => (r.hoja === "comun" ? HOJA.comun.alto : r.hoja === "placas" ? HOJA.placas.alto : HOJA.alto);
    const comunes = [FONDO, rueda(0), rueda(0, true), LLAMA, ...Array.from({ length: BULTOS }, (_, i) => bulto(i))], placas = [placaDe("entera"), placaDe("media")];
    for (const r of [chapa(0), ...comunes, ...placas]) {
      expect(r.dx >= 0 && r.dy >= 0 && r.dy + r.alto <= alto(r) + 0.01).toBe(true);
      expect(r.dx + r.ancho).toBeLessThanOrEqual(HOJA.ancho);
    }
    for (const juntos of [comunes, placas]) for (const [i, a] of juntos.entries()) for (const b of juntos.slice(i + 1)) {
      expect(a.dx + a.ancho <= b.dx || b.dx + b.ancho <= a.dx || a.dy + a.alto <= b.dy || b.dy + b.alto <= a.dy).toBe(true);
    }
  });

  it("el micro mide lo de siempre, y Stellar va con la proporción de su archivo y más chico que TINKAZO", () => {
    expect([ANCHO_MICRO, ALTO_MICRO]).toEqual([128, 77]);
    expect(LOGO_STELLAR.ancho / LOGO_STELLAR.alto).toBeCloseTo(511 / 128, 2);
    expect(LOGO_STELLAR.ancho).toBeLessThan(NOMBRE.ancho * 0.6);
    expect(LOGO_STELLAR.alto).toBeLessThan(NOMBRE.alto);
    for (const lado of [LOGO_STELLAR.x - CARTEL.x, CARTEL.x + CARTEL.ancho - LOGO_STELLAR.x - LOGO_STELLAR.ancho]) expect(lado).toBeGreaterThanOrEqual(3.9);
    expect(LETRERO.y + LETRERO.alto).toBeLessThan(VENTANILLA.y);
  });
});
