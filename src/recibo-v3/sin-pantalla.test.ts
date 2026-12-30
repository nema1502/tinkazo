import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Esta carpeta la usan todas las pantallas, así que no puede depender de ninguna: ni directo, ni por algo que importe. */

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const SRC = resolve(AQUI, "..");
const IMPORTA = /(?:^\s*(?:import|export)\s[^"';]*?from\s*|^\s*import\s*|\bimport\(\s*)["'](\.{1,2}\/[^"']+)["']/gmu;

/** Lo que una página baja al abrir: sin los tipos, que no viajan, y sin `import()`, que se baja cuando hace falta. */
const BAJA_AL_ABRIR = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;

/** Los archivos de un import, con lo que importan. Los tipos también cuentan: atan igual. */
function alcanza(desde: readonly string[], importa = IMPORTA): string[] {
  const vistos = new Set(desde);
  for (const archivo of vistos) {
    if (archivo.endsWith(".json")) continue;
    for (const [, ruta = ""] of readFileSync(archivo, "utf8").matchAll(importa)) {
      const base = resolve(dirname(archivo), ruta);
      const encontrado = [base, `${base}.ts`, join(base, "index.ts")].find((r) => existsSync(r) && /\.(ts|json)$/.test(r));
      if (encontrado) vistos.add(encontrado);
    }
  }
  return [...vistos].map((r) => relative(SRC, r).split("\\").join("/"));
}

describe("el recibo no depende de ninguna pantalla", () => {
  const propios = readdirSync(AQUI)
    .filter((a) => a.endsWith(".ts") && !a.endsWith(".test.ts") && a !== "ayuda-de-pruebas.ts")
    .map((a) => join(AQUI, a));

  it("ni un archivo de la interfaz, y solo las carpetas que tiene que usar", () => {
    const todos = alcanza(propios);
    expect(todos).toContain("protocol/v3/evento.ts");
    expect(todos).toContain("stellar/v3/codigo.ts");
    expect(todos.filter((a) => a.startsWith("ui/"))).toEqual([]);
  });

  it("ninguna página lo baja al abrir", () => {
    const raiz = resolve(SRC, "..");
    const entradas = readdirSync(raiz)
      .filter((a) => a.endsWith(".html"))
      .flatMap((a) => readFileSync(join(raiz, a), "utf8").split('src="/src/').slice(1).map((resto) => join(SRC, resto.split('"')[0] ?? "")));
    expect(alcanza(entradas, BAJA_AL_ABRIR)).toContain("entrada-portada.ts");
    // Una dirección directa pide además la herramienta.
    const abre = alcanza([...entradas, join(SRC, "main.ts")], BAJA_AL_ABRIR);
    for (const pagina of ["main.ts", "verify.ts", "participar.ts"]) expect(abre).toContain(pagina);
    expect(abre.length).toBeGreaterThan(100);
    expect(abre.filter((a) => a.startsWith("recibo-v3/"))).toEqual([]);
  });

  it("no le pide nada a la red ni guarda nada", () => {
    for (const a of propios) expect(readFileSync(a, "utf8")).not.toMatch(/\bfetch\(|localStorage|sessionStorage|\bdocument\b|\bwindow\b/);
  });
});
