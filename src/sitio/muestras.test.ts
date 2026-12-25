import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clave } from "../personajes/clave";
import { colorDePersona } from "../personajes/color";
import { archivoDelBlog, archivoDeQuienLevanta, DEL_BLOG, EL_GRUPO, EL_GRUPO_FINO, GRUPO, LADO_DEL_BLOG, LADO_DEL_GRUPO, LADO_DE_QUIEN_LEVANTA, LEVANTAN } from "./muestras";

/** Las imágenes de la gente de muestra: están todas, son las que el código pide, y pesan poco. */
const TODAS: Readonly<Record<string, readonly [ancho: number, alto: number]>> = {
  [EL_GRUPO]: [GRUPO.length * LADO_DEL_GRUPO, LADO_DEL_GRUPO],
  [EL_GRUPO_FINO]: [2 * GRUPO.length * LADO_DEL_GRUPO, 2 * LADO_DEL_GRUPO],
  ...Object.fromEntries(Object.keys(LEVANTAN).map((n) => [archivoDeQuienLevanta(n), [LADO_DE_QUIEN_LEVANTA, LADO_DE_QUIEN_LEVANTA]])),
  ...Object.fromEntries(Object.entries(DEL_BLOG).flatMap(([n, gestos]) => ["", ...gestos].map((g) => [archivoDelBlog(n, g), [LADO_DEL_BLOG, LADO_DEL_BLOG]]))),
};
const enDisco = (f: string): string => resolve("public", f.slice(1));

/** Lo que mide un WebP con fondo transparente, leído de su cabecera. */
function medida(f: string): readonly [number, number] {
  const b = readFileSync(f), en24 = (i: number): number => 1 + b.readUIntLE(i, 3);
  expect(b.toString("latin1", 12, 16), f).toBe("VP8X");
  return [en24(24), en24(27)];
}

describe("la gente de muestra de las páginas", () => {
  it("cada imagen está, mide lo que dice y no sobra ninguna", () => {
    expect(readdirSync(resolve("public/gente")).sort()).toEqual(Object.keys(TODAS).map((f) => f.slice("/gente/".length)).sort());
    for (const [f, mide] of Object.entries(TODAS)) expect(medida(enDisco(f)), f).toEqual(mide);
  });

  it("pesan poco: la del público menos de 30 KB, la fina menos de 64 y cada persona menos de 20", () => {
    for (const f of Object.keys(TODAS)) expect(statSync(enDisco(f)).size, f).toBeLessThan((f === EL_GRUPO ? 30 : f === EL_GRUPO_FINO ? 64 : 20) * 1024);
  });

  it("en el público están los cuatro colores: nadie es la mitad de la sala", () => {
    const de = GRUPO.map((n) => colorDePersona(clave(n)));
    expect(new Set(de).size).toBe(4);
    expect(new Set(GRUPO.map((n) => clave(n))).size).toBe(GRUPO.length);
  });

  it("el dorado es solo de quien ganó en la muestra", () => {
    expect(Object.entries(LEVANTAN).filter(([, { oro }]) => oro).map(([n]) => n)).toEqual(["Nora Flores"]);
  });
});
