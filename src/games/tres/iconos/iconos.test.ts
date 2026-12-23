// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { huellaDeLosIconos, huellaDelPintorDeIconos } from "../../../../scripts/lib/iconos-huella.mjs";
import { huellasDe } from "../../../../scripts/lib/premios-huella.mjs";
import { HUELLA_DE_LOS_ICONOS, ICONOS_DE_VINILO } from "../../../iconos-vivos/dibujos";
import { iconoSvg } from "../../../iconos-vivos/svg";
import { CUADRO, LADO, leerImagen, OJOS } from "../../../premios-vivos/imagen";
import { LADO_DEL_PREMIO, MOLDES } from "../premios/premios";
import huellas from "./huellas.json";
import { ICONOS, moldearIcono, type Icono } from "./iconos";

const TODOS = Object.keys(ICONOS) as Icono[], IMAGENES = new URL("../../../../public/iconos/", import.meta.url);
const ARREGLO = "cambió su molde y su imagen quedó vieja: node scripts/iconos-a-imagen.mjs";
/** Con cuánto detalle se guardan: se ven hasta a 300 píxeles. */
const DETALLE = 1.5;

describe("los iconos de vinilo", () => {
  it("son estos siete, y ninguno se puede elegir como premio", () => {
    expect([...TODOS].sort()).toEqual(["candado", "casi", "celular", "duda", "estrella", "llave", "mal"]);
    expect(Object.keys(ICONOS_DE_VINILO)).toEqual(TODOS);
    // El celular sí es también un premio: es el mismo molde.
    expect(TODOS.filter((c) => c in MOLDES)).toEqual(["celular"]);
    expect(ICONOS.celular).toBe(MOLDES.celular);
  });

  it.each(TODOS)("%s mide lo que un premio y está apoyado en el piso", (cual) => {
    const m = moldearIcono(cual), eje = (e: number): number[] => m.pos.filter((_, i) => i % 3 === e), largo = (v: number[]): number => v.reduce((a, b) => Math.max(a, b), -Infinity) - v.reduce((a, b) => Math.min(a, b), Infinity);
    expect([...m.pos, ...m.nor].every(Number.isFinite)).toBe(true);
    expect(Math.max(largo(eje(0)), largo(eje(1)))).toBeCloseTo(LADO_DEL_PREMIO, 6);
    expect(eje(1).reduce((a, b) => Math.min(a, b), Infinity)).toBeCloseTo(0, 6);
  });
});

describe("las imágenes de los iconos", () => {
  it("se pintaron con la luz de ahora", () => {
    expect(huellas.pintor, "cambió cómo se pintan: node scripts/iconos-a-imagen.mjs").toBe(huellaDelPintorDeIconos());
  });

  it.each(TODOS)("la de %s es la de su molde", (cual) => {
    const suya = huellasDe(moldearIcono(cual), moldearIcono(cual, true)), guardada: readonly number[] = huellas[cual];
    expect(suya).toHaveLength(guardada.length);
    suya.forEach((v, i) => expect(Math.abs(v - (guardada[i] ?? NaN)), ARREGLO).toBeLessThan(0.0003));
  });

  it("su dirección cambia cuando cambia alguna", () => {
    expect(HUELLA_DE_LOS_ICONOS, ARREGLO).toBe(huellaDeLosIconos(TODOS));
    expect(iconoSvg("llave", "x")).toContain(`href="/iconos/llave.webp?v=${HUELLA_DE_LOS_ICONOS}"`);
  });

  it.each(TODOS)("la de %s pesa hasta 9 KB y mide lo que dice", (cual) => {
    const b = readFileSync(new URL(`${cual}.webp`, IMAGENES)), { color, silueta, x, y, ancho, alto } = leerImagen("", ICONOS_DE_VINILO[cual]);
    expect(b.length).toBeLessThanOrEqual(9 * 1024);
    expect([b.toString("latin1", 8, 12), b.toString("latin1", 12, 16)]).toEqual(["WEBP", "VP8X"]);
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([LADO * DETALLE, (OJOS + alto) * DETALLE]);
    // Los ojos, adentro del cuadro y en pares, para que el pedacito caiga justo.
    expect([x, y, ancho, alto].every((v) => v >= 0 && v % 2 === 0) && x + ancho <= LADO && y + alto <= LADO).toBe(true);
    expect(color).toMatch(/^#[\da-f]{6}$/);
    expect(silueta).toMatch(/^(?:M[\d.]+ [\d.]+l[-.\d ]+z)+$/);
    for (const ronda of silueta.split("z").filter(Boolean)) {
      const [cx = 0, cy = 0, ...pasos] = (ronda.match(/-?\d*\.?\d+/g) ?? []).map(Number), p = [cx, cy];
      pasos.forEach((d, i) => {
        p[i % 2] = (p[i % 2] ?? 0) + d;
        expect((p[i % 2] ?? -1) >= 0 && (p[i % 2] ?? 99) <= CUADRO).toBe(true);
      });
    }
  });

  it("no sobra ninguna", () => {
    expect(readdirSync(IMAGENES).sort()).toEqual(TODOS.map((c) => `${c}.webp`).sort());
  });

  it("los moldes no bajan con ninguna página ni con ningún juego: se ven sus imágenes", () => {
    const SRC = new URL("../../../", import.meta.url), otros = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("games/tres/iconos/"));
    expect(otros.length).toBeGreaterThan(200);
    expect(otros.filter((f) => /from "[^"]*\/iconos\/iconos"/.test(readFileSync(new URL(f, SRC), "utf8")))).toEqual([]);
  });
});
