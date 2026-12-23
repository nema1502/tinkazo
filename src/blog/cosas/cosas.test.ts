import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { huellaDeLasCosas, huellaDelPintorDeCosas } from "../../../scripts/lib/cosas-huella.mjs";
import { huellasDe } from "../../../scripts/lib/premios-huella.mjs";
import { cosaSvg } from "./cosas";
import { HUELLA, SILUETAS } from "./dibujos";
import huellas from "./huellas.json";
import { COSAS, moldear, type CosaMoldeada } from "../../games/tres/cosas/moldes";

const TODAS = Object.keys(COSAS) as CosaMoldeada[];
const SACALAS = "corré node scripts/cosas-a-imagen.mjs";

describe("las cosas del blog", () => {
  it.each(TODAS)("%s: su imagen es la de su molde, y entra en su peso", (cual) => {
    const ahora = huellasDe(moldear(cual), moldear(cual, true)), guardada = (huellas as Record<string, string | number[]>)[cual] as number[];
    expect(ahora.length).toBe(guardada.length);
    ahora.forEach((v, i) => expect(Math.abs(v - (guardada[i] ?? NaN)), SACALAS).toBeLessThan(0.01));
    const f = readFileSync(`public/cosas/${cual}.webp`);
    expect([f.readUIntLE(24, 3) + 1, f.readUIntLE(27, 3) + 1]).toEqual([384, 384]);
    expect(f.length).toBeLessThanOrEqual(10 * 1024);
  });

  it("se pintaron con esta luz, no sobra ninguna y la dirección lleva la huella de lo que hay", () => {
    expect(huellas.pintor, SACALAS).toBe(huellaDelPintorDeCosas());
    expect(huellaDeLasCosas(TODAS), SACALAS).toBe(HUELLA);
    expect(readdirSync("public/cosas").sort()).toEqual(TODAS.map((c) => `${c}.webp`).sort());
    expect(Object.keys(SILUETAS)).toEqual(TODAS);
  });

  it("la página usa sus imágenes: ningún archivo de los que baja pide los moldes", () => {
    for (const f of readdirSync("src/blog", { recursive: true, encoding: "utf8" }).filter((x) => /(?<!\.test)\.ts$/.test(x))) expect(readFileSync(`src/blog/${f}`, "utf8"), f).not.toMatch(/(?:from|import)\s*\(?["'][^"']*games\/tres\//);
  });

  it("una cosa sale con su silueta y su imagen, y una que es un premio usa la del premio", () => {
    expect(cosaSvg("lista")).toMatch(new RegExp(`^<svg class="bl-cosa" .*<path .*<image href="/cosas/lista\\.webp\\?v=${HUELLA}"`));
    for (const premio of ["celular", "reloj", "sorpresa"]) expect(cosaSvg(premio)).toMatch(new RegExp(`^<svg class="bl-cosa" .*href="/premios/${premio}\\.webp`));
    for (const no of ["gato", "", "toString", "usdc"]) expect(cosaSvg(no), no).toBeNull();
  });
});
