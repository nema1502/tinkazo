import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * El evento v3 va aparte: ninguna página lo baja al abrirse, y no depende de ninguna pantalla. Sigue los imports de cada archivo, sin
 * contar los de tipos, que no quedan en el sitio.
 */

const SRC = fileURLToPath(new URL("..", import.meta.url));
const ESTATICO = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
const DINAMICO = /(?<!typeof\s+)\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/gu;

/** Lo que se baja desde esos archivos, con rutas desde `src/`. */
function desde(entradas: readonly string[], cuales: readonly RegExp[]): string[] {
  const vistos = new Set(entradas);
  // Un `Set` se sigue recorriendo con lo que se le suma en el camino.
  for (const archivo of vistos) {
    const texto = readFileSync(archivo, "utf8");
    for (const m of cuales.flatMap((c) => [...texto.matchAll(c)])) {
      const base = resolve(dirname(archivo), m[1] ?? "");
      const ruta = [`${base}.ts`, join(base, "index.ts"), base].find((r) => r.endsWith(".ts") && existsSync(r));
      if (ruta !== undefined) vistos.add(ruta);
    }
  }
  return [...vistos].map((r) => relative(SRC, r).split(sep).join("/"));
}

describe("el evento v3 va aparte", () => {
  it("ninguna página lo baja al abrirse", () => {
    const raiz = join(SRC, "..");
    const entradas = readdirSync(raiz)
      .filter((f) => f.endsWith(".html"))
      .flatMap((f) => [...readFileSync(join(raiz, f), "utf8").matchAll(/src="\/src\/([^"]+\.ts)"/g)].map((m) => join(SRC, m[1] ?? "")));
    expect(desde(entradas, [ESTATICO])).toContain("entrada-portada.ts");
    // También se audita la herramienta: las direcciones directas la piden al abrir.
    const bajan = desde([...new Set([...entradas, join(SRC, "main.ts")])], [ESTATICO]);
    expect(bajan).toContain("main.ts");
    expect(bajan.length).toBeGreaterThan(100);
    // La bandera se puede cargar siempre: es la que decide si se baja lo demás.
    expect(bajan.filter((r) => /^(evento-v3|stellar\/v3)\//.test(r) && r !== "stellar/v3/bandera.ts")).toEqual([]);
  });

  it("no usa nada de ninguna pantalla, tampoco más adentro", () => {
    const suyos = desde([join(SRC, "evento-v3", "index.ts")], [ESTATICO, DINAMICO]);
    expect(suyos).toEqual(expect.arrayContaining(["evento-v3/mandar.ts", "stellar/v3/lecturas.ts", "stellar/envio.ts", "protocol/v3/evento.ts"]));
    expect(suyos.filter((r) => r.startsWith("ui/"))).toEqual([]);
    // Lo de las pruebas no viaja.
    expect(suyos.filter((r) => /mentira|pruebas|al-azar/.test(r))).toEqual([]);
  });

  it("lo que usa la pantalla del sorteo no arrastra la comprobación de firmas, que partiría en dos lo que baja la v2", () => {
    const suyos = desde([join(SRC, "evento-v3", "en-pantalla.ts")], [ESTATICO, DINAMICO]);
    expect(suyos).toEqual(expect.arrayContaining(["evento-v3/estado.ts", "protocol/v3/seleccion.ts"]));
    expect(suyos.filter((r) => ["protocol/v3/index.ts", "protocol/v3/firma.ts", "protocol/v3/evento.ts"].includes(r))).toEqual([]);
  });
});
