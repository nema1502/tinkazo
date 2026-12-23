// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VERSIONES_DE_ESPERA } from "./espera-viva/eleccion";
import { VERSIONES_DEL_ENLACE, datosDeLaEspera, datosDelEnlace, enlaceEspectador, ladoDelQr, type DatosEspectador } from "./espectador-enlace";
import type { Frozen } from "../state";

/**
 * La espera animada viaja en el enlace del celular (#626): en un campo propio, `a`, porque `v` es la versión del formato
 * y una nueva dejaría a todos los celulares sin abrir. Un celular viejo lo ignora, y uno nuevo ignora una versión que
 * no conoce: el enlace se abre igual.
 */

const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const DATOS: DatosEspectador = { r: 1_000_000, g: "race", p: "normal", w: 1, n: ["Ana", "Beto", "Nora"], net: "testnet", k: CONTRATO_PRUEBA, i: "42", h: 1 };
const hashDe = (d: object): string => new URL(enlaceEspectador(d as DatosEspectador, "https://tinkazo.app")).hash;
const crudo = (hash: string): Record<string, unknown> => {
  const b64 = hash.replace("#espectador=", "").replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
};

describe("la versión de la espera en el enlace", () => {
  it("va y vuelve", () => {
    expect(datosDelEnlace(hashDe({ ...DATOS, a: "viaje" }))?.a).toBe("viaje");
    expect(datosDelEnlace(hashDe({ ...DATOS, a: "tejido" }))?.a).toBe("tejido");
  });

  it("un enlace sin `a` queda como siempre", () => {
    const d = datosDelEnlace(hashDe(DATOS));
    expect(d).not.toBeNull();
    expect(d?.a).toBeUndefined();
  });

  it("una versión que no se conoce se ignora y el enlace se abre igual", () => {
    const d = datosDelEnlace(hashDe({ ...DATOS, a: "una-que-vendra" }));
    expect(d).not.toBeNull();
    expect(d?.a).toBeUndefined();
    expect(datosDelEnlace(hashDe({ ...DATOS, a: 7 }))).not.toBeNull();
  });

  it("`v` sigue siendo 1", () => {
    expect(crudo(hashDe({ ...DATOS, a: "viaje" })).v).toBe(1);
  });

  it("la lista del enlace es la misma que la de la elección", () => {
    expect([...VERSIONES_DEL_ENLACE]).toEqual([...VERSIONES_DE_ESPERA]);
  });

  it("la sala la escribe desde la espera, y sin versión no escribe nada", () => {
    const f = { names: DATOS.n, round: DATOS.r, raffleId: 42n } as unknown as Frozen;
    const base = { juego: "race" as const, ritmo: "normal" as const, premios: 1, red: "testnet" as const, contrato: CONTRATO_PRUEBA };
    expect(datosDeLaEspera(f, { ...base, espera: "viaje" })?.a).toBe("viaje");
    expect(datosDeLaEspera(f, { ...base, espera: null })?.a).toBeUndefined();
    expect(datosDeLaEspera(f, base)?.a).toBeUndefined();
  });
});

describe("el QR de la espera se lee desde las sillas", () => {
  it("mide un tercio del alto de la pantalla y crece con ella, también en 4K", () => {
    expect(ladoDelQr(1920, 1080)).toBe(367);
    expect(ladoDelQr(3840, 2160)).toBe(734);
    expect(ladoDelQr(1280, 720)).toBe(245);
  });

  it("en un celular, sin pantalla, no tapa la espera", () => {
    expect(ladoDelQr(390, 844)).toBe(179);
  });

  it("su frase se ve: la hoja de la herramienta no la deja en letra cero", () => {
    const hoja = readFileSync(join(process.cwd(), "src/ficha.css"), "utf8");
    const regla = hoja.split("\n").find((l) => l.includes(".espera-qr figcaption {")) ?? "";
    expect(regla).not.toBe("");
    expect(regla).not.toContain("font-size: 0");
  });
});
