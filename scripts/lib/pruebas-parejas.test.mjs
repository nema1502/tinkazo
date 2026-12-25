import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pesoDe, PruebasParejas } from "./pruebas-parejas.mjs";

const raiz = resolve(import.meta.dirname, "..", "..");
const leer = (f) => readFileSync(resolve(raiz, f), "utf8").replaceAll("\r\n", "\n");

/** Los archivos de prueba del repositorio, como se los pasa Vitest: con su dirección entera. */
const deLaCarpeta = (d) => readdirSync(resolve(raiz, d), { recursive: true })
  .map((f) => `${d}/${f}`.replaceAll("\\", "/"))
  .filter((f) => /\.test\.(?:ts|mjs)$/.test(f) && !f.includes("node_modules"));
const archivos = ["src", "scripts", "workers", "packages"].flatMap(deLaCarpeta).map((ruta) => ({ ruta, moduleId: `${raiz.replaceAll("\\", "/")}/${ruta}` }));
const reparto = (index, count) => new PruebasParejas({ config: { root: raiz, shard: { index, count } } });
const ci = leer(".github/workflows/ci.yml");
/** Cada trabajo de la revisión, con su texto. */
const trabajos = new Map(ci.slice(ci.indexOf("\njobs:")).split(/\n {2}(?=[a-z-]+:\n)/).slice(1).map((t) => [t.slice(0, t.indexOf(":")), t]));

describe("la batería, repartida en la revisión", () => {
  it("cada archivo de prueba corre en una parte, y en una sola", () => {
    expect(archivos.length).toBeGreaterThan(2000);
    for (const count of [1, 6, 9]) {
      const juntas = Array.from({ length: count }, (_, i) => reparto(i + 1, count).shard(archivos)).flat().map((a) => a.ruta);
      expect(juntas).toHaveLength(archivos.length);
      expect(new Set(juntas).size).toBe(archivos.length);
    }
  });

  it("las partes tardan parecido, y adentro de cada una sale primero lo más pesado", () => {
    const partes = Array.from({ length: 6 }, (_, i) => reparto(i + 1, 6)).map((r) => r.sort(r.shard(archivos)).map((a) => pesoDe(a.ruta)));
    const lleva = partes.map((p) => p.reduce((s, x) => s + x, 0));
    expect(Math.max(...lleva) / Math.min(...lleva)).toBeLessThan(1.05);
    for (const p of partes) expect(p).toEqual([...p].sort((a, b) => b - a));
  });

  it("Vitest usa este reparto cuando se le pide una parte, y si no, el suyo", () => {
    expect(leer("vite.config.ts")).toContain('...(process.argv.some((a) => a.startsWith("--shard")) && { sequence: { sequencer: PruebasParejas } }),');
  });
});

describe("lo demás que va repartido en la revisión", () => {
  const repartidos = [...trabajos].filter(([, t]) => t.includes("strategy:"));
  const SU_PARTE = "{{ matrix.parte }}/";

  it("cada uno tiene todas sus partes, de la 1 a la última, y ninguna corta a las otras", () => {
    expect(repartidos.map(([nombre]) => nombre)).toEqual(["pruebas", "paginas", "celular"]);
    for (const [nombre, t] of repartidos) {
      const partes = /parte: \[([\d, ]+)\]/.exec(t)[1].split(", ").map(Number);
      expect(partes, nombre).toEqual(partes.map((_, i) => i + 1));
      expect(t, nombre).toContain("fail-fast: false");
    }
  });

  it("cada guion repartido recibe su parte", () => {
    const ordenes = (nombre, guion) => trabajos.get(nombre).split("\n").filter((l) => l.includes(guion) && !l.trim().startsWith("#"));
    const conSuParte = (nombre, guion, cuantas) => {
      const suyas = ordenes(nombre, guion);
      expect(suyas, guion).toHaveLength(cuantas);
      for (const l of suyas) {
        expect(l).toContain(SU_PARTE);
        expect(l).toContain("strategy.job-total");
      }
    };
    conSuParte("pruebas", "pnpm test", 1);
    conSuParte("paginas", "check-paginas.mjs", 1);
    conSuParte("celular", "probar-celular.mjs", 3);
    for (const l of ordenes("celular", "probar-celular.mjs")) expect(l).toContain("--topes");
  });

  it("el nombre que exige la rama principal espera a todos y mira cómo terminó cada uno", () => {
    const web = trabajos.get("web");
    const espera = /needs: \[([^\]]+)\]/.exec(web)[1].split(", ");
    expect([...espera].sort()).toEqual([...trabajos.keys()].filter((n) => !["contracts", "web"].includes(n)).sort());
    const lineas = web.split("\n");
    for (const nombre of espera) {
      const variable = lineas.find((l) => l.includes(`needs.${nombre}.result`))?.trim().split(":")[0];
      expect(variable, nombre).toBeTruthy();
      expect(lineas.some((l) => l.trim().startsWith("if [") && l.includes(`$${variable}" != "success"`)), nombre).toBe(true);
    }
  });
});
