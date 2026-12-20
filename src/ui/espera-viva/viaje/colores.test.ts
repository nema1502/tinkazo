import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR_DE_ESCENA, COLUMNAS, MARCA, TONOS, cssDeColores, deAdelante, enElPiso, type Tema } from "./colores";
import { HECHAS } from "./ruta";

/**
 * El contraste del viaje (#626), medido y no mirado a ojo: cada relleno de adelante (el protagonista y la viajera) se
 * separa de todo lo que tiene detrás (cada banda del cielo, el fondo y el medio que se le cruzan, y el piso) con 3 a 1 o
 * más, sin lavar y con el proyector lavado (`lavar` de `scripts/lib/contraste.mjs`). Se separa con su relleno, con su
 * trazo de tinta o con el halo de papel que lo rodea, como una calcomanía.
 */

type Rgb = [number, number, number];
interface Contraste {
  luminancia: (r: number, g: number, b: number) => number;
  razon: (a: number, b: number) => number;
  lavar: (c: Rgb) => Rgb;
}

async function contraste(): Promise<Contraste> {
  const ruta = "../../../../scripts/lib/contraste.mjs";
  return (await import(/* @vite-ignore */ ruta)) as Contraste;
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const TEMAS: Tema[] = ["claro", "oscuro"];

describe("los tonos", () => {
  it("cada tono está en las cuatro columnas, en hex", () => {
    for (const col of Object.values(COLUMNAS)) {
      for (const t of TONOS) expect(col[t], t).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("cada escena hecha tiene su cielo, y cada banda está en orden y en hex", () => {
    for (const id of HECHAS) {
      const c = COLOR_DE_ESCENA[id];
      expect(c, id).toBeDefined();
      for (const tema of TEMAS) {
        const b = c?.cielo[tema] ?? [];
        expect(b.length, `${id} ${tema}`).toBeGreaterThan(0);
        expect(b[0]?.[1]).toBe(0);
        for (let i = 1; i < b.length; i++) expect(b[i]?.[1] ?? 0).toBeGreaterThan(b[i - 1]?.[1] ?? 0);
        for (const [color] of b) expect(color).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});

describe("el contraste", () => {
  it("cada relleno de adelante se separa de todo lo que tiene detrás, sin lavar y lavado, en los dos temas", async () => {
    const { luminancia, razon, lavar } = await contraste();
    const c = (a: Rgb, b: Rgb): number => razon(luminancia(...a), luminancia(...b));
    const fallas: string[] = [];
    for (const id of HECHAS) {
      const escena = COLOR_DE_ESCENA[id];
      if (!escena) continue;
      for (const tema of TEMAS) {
        const lejos = tema === "claro" ? COLUMNAS.claroLejos : COLUMNAS.oscuroLejos;
        const detras: [string, string][] = [
          ...escena.cielo[tema].map(([color], i): [string, string] => [`cielo ${i}`, color]),
          ...escena.detras.map((t): [string, string] => [`lejos ${t}`, lejos[t]]),
          ...escena.piso.map((t): [string, string] => [`piso ${t}`, enElPiso(tema, t)]),
        ];
        const tinta = rgb(MARCA[tema].ink);
        const papel = rgb(MARCA[tema].paper);
        // La viajera va adelante en todas: magenta con su trazo.
        for (const relleno of [...escena.frente, "magenta" as const]) {
          const f = rgb(deAdelante(tema, relleno));
          for (const [nombre, hex] of detras) {
            const b = rgb(hex);
            const sin = Math.max(c(f, b), c(tinta, b), c(papel, b));
            const lavado = Math.max(c(lavar(f), lavar(b)), c(lavar(tinta), lavar(b)), c(lavar(papel), lavar(b)));
            if (sin < 3 || lavado < 3) fallas.push(`${id} ${tema}: ${relleno} contra ${nombre} (${hex}) da ${sin.toFixed(2)} y ${lavado.toFixed(2)} lavado`);
          }
        }
      }
    }
    expect(fallas).toEqual([]);
  });

  it("el piso del tema oscuro deja ver el trazo crema", async () => {
    const { luminancia, razon, lavar } = await contraste();
    const crema = rgb(MARCA.oscuro.ink);
    for (const id of HECHAS) {
      for (const t of COLOR_DE_ESCENA[id]?.piso ?? []) {
        const piso = rgb(enElPiso("oscuro", t));
        expect(razon(luminancia(...crema), luminancia(...piso)), `${id} ${t}`).toBeGreaterThanOrEqual(3);
        expect(razon(luminancia(...lavar(crema)), luminancia(...lavar(piso))), `${id} ${t} lavado`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("la hoja de colores sale de la tabla y no usa color-mix", () => {
    const css = cssDeColores();
    expect(css).toContain(`--v-monte:${COLUMNAS.claro.monte}`);
    expect(css).toContain(`--v-monte:${COLUMNAS.oscuroLejos.monte}`);
    expect(css).toContain(`[data-theme="dark"]`);
    expect(css).toContain("prefers-color-scheme: dark");
    expect(css).not.toContain("color-mix");
  });

  it("ningún archivo del viaje usa color-mix", () => {
    const raiz = join(__dirname);
    const archivos = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? archivos(p) : [p];
      });
    for (const p of archivos(raiz)) {
      if (p.endsWith(".test.ts")) continue;
      expect(readFileSync(p, "utf8"), p).not.toMatch(/color-mix/);
    }
  });
});
