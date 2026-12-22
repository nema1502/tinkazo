import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lo del piloto de la cuenta (#662) se baja solo con el piloto: sus textos, la llama, sus estilos y sus vistas viajan con `import()`
 * detrás de la marca, nunca en lo que baja todo el que abre la herramienta. Esta prueba recorre los `import` estáticos (los que el
 * armado mete en el mismo trozo, o en uno que se pide junto) desde la entrada de la herramienta (`src/main.ts`, el de `index.html`),
 * desde el trozo del ingreso (`src/ingreso/entrada.ts`) y desde el módulo de la llave (`src/llave/modulo-principal.ts`), y exige que no
 * lleguen a ningún archivo del piloto. Los `import type` no cuentan: el armado los borra.
 */

const RAIZ = resolve(__dirname, "..", "..");

/** Los archivos que son solo del piloto: sus textos, la llama, sus estilos y sus vistas. */
const DEL_PILOTO = [
  "src/ingreso/textos-cuenta.ts",
  "src/ingreso/ventana-cuenta.ts",
  "src/ingreso/ventana-cuenta.css",
  "src/ingreso/cuenta-llave.ts",
  "src/llave/textos-cuenta.ts",
  "src/llave/vista-cuenta.ts",
  "src/llave/pantalla-cuenta.ts",
  "src/llave/pantalla-cuenta.css",
  "src/ui/llama-guia.ts",
  "src/ui/llama-guia.css",
  "src/ui/llama-poses.ts",
];

/** Las rutas de los `import` y `export … from` estáticos de un archivo, sin los de solo tipos. */
function importsEstaticos(codigo: string): string[] {
  const rutas: string[] = [];
  // Cada sentencia que empieza en el renglón con import o export y termina en su from "…", o un import "…" suelto. Sin un = en el
  // medio: un `export type X = {…}` sin punto y coma no se junta con el import que le sigue.
  const sentencias = codigo.matchAll(/^(import|export)\s+(type\s+)?([^;=]*?)\s*from\s*["']([^"']+)["']|^import\s+["']([^"']+)["']/gms);
  for (const m of sentencias) {
    if (m[5]) {
      rutas.push(m[5]);
      continue;
    }
    if (m[2]) continue;
    const ruta = m[4];
    if (ruta) rutas.push(ruta);
  }
  return rutas;
}

/** El archivo de una ruta relativa, como la resuelve el armado (con .ts, .css o index.ts). */
function resolver(desde: string, ruta: string): string | null {
  if (!ruta.startsWith(".")) return null;
  const base = resolve(dirname(desde), ruta);
  for (const c of [base, `${base}.ts`, join(base, "index.ts")]) if (existsSync(c) && /\.(ts|css)$/.test(c)) return c;
  return null;
}

/** Todo lo que baja junto con un archivo, por sus `import` estáticos. */
function cierre(inicio: string): Set<string> {
  const vistos = new Set<string>();
  const pila = [resolve(RAIZ, inicio)];
  while (pila.length) {
    const archivo = pila.pop() as string;
    if (vistos.has(archivo)) continue;
    vistos.add(archivo);
    if (!archivo.endsWith(".ts")) continue;
    for (const ruta of importsEstaticos(readFileSync(archivo, "utf8"))) {
      const otro = resolver(archivo, ruta);
      if (otro && !vistos.has(otro)) pila.push(otro);
    }
  }
  return new Set([...vistos].map((a) => relative(RAIZ, a).split("\\").join("/")));
}

describe("lo del piloto de la cuenta se baja solo con el piloto", () => {
  it("el recorrido de imports encuentra lo que se importa estático y saltea los import type", () => {
    const codigo = [
      'import { a } from "./uno";',
      'import type { B } from "./dos";',
      'import "./tres.css";',
      "import {",
      "  c,",
      '} from "./cuatro";',
      'export { d } from "./cinco";',
      'export type { E } from "./seis";',
      'const m = () => import("./siete");',
      // Un tipo sin punto y coma no se junta con el import que le sigue: ese import cuenta.
      "export type F = {",
      "  g: string",
      "}",
      'import { h } from "./ocho";',
    ].join("\n");
    expect(importsEstaticos(codigo)).toEqual(["./uno", "./tres.css", "./cuatro", "./cinco", "./ocho"]);
  });

  it("con import(), lo del piloto se pide solo desde sus dos puertas, que miran la marca antes", () => {
    const PUERTAS = ["src/ingreso/piloto-bajado.ts", "src/llave/piloto-bajado.ts"];
    const piezas = ["src/ingreso/piezas-del-piloto.ts", "src/llave/piezas-del-piloto.ts"];
    const archivos = (readdirSync(join(RAIZ, "src"), { recursive: true }) as string[])
      .map((a) => `src/${a.split("\\").join("/")}`)
      .filter((a) => a.endsWith(".ts") && !a.endsWith(".test.ts") && !a.endsWith(".d.ts"));
    expect(archivos.length).toBeGreaterThan(100);
    const fuera: string[] = [];
    for (const archivo of archivos) {
      if (PUERTAS.includes(archivo)) continue;
      const codigo = readFileSync(join(RAIZ, archivo), "utf8");
      for (const m of codigo.matchAll(/(?<!typeof\s)\bimport\(\s*["']([^"']+)["']\s*\)/gu)) {
        const otro = resolver(join(RAIZ, archivo), m[1] as string);
        const rel = otro ? relative(RAIZ, otro).split("\\").join("/") : null;
        if (rel && (DEL_PILOTO.includes(rel) || piezas.includes(rel))) fuera.push(`${archivo}: ${m[1]}`);
      }
    }
    expect(fuera).toEqual([]);
  });

  it("la llave usa lo del ingreso solo con el literal de la bandera en la misma expresión o en el if de arriba", () => {
    // El armado sin el ingreso propio borra lo que queda detrás del literal, pero no evalúa una llamada como `enPiloto()`: una sola
    // línea que use lo del ingreso sin el literal lo mete en el trozo de la llave, y ese armado se frena (`ingresoDelSitio`).
    const LITERAL = "import.meta.env.VITE_INGRESO_PROPIO";
    const renglones = readFileSync(join(RAIZ, "src/llave/pagina.ts"), "utf8").split(/\r?\n/u);
    const importacion = renglones.find((r) => /^import \{[^}]*\} from "\.\.\/ingreso\/piloto-cuenta";$/u.test(r));
    const nombres = (importacion?.match(/\{([^}]*)\}/u)?.[1] ?? "").split(",").map((n) => n.trim()).filter(Boolean);
    expect(nombres).toContain("primerNombre");
    const sueltos: string[] = [];
    renglones.forEach((r, i) => {
      if (r === importacion || /^\s*(\/\/|\*|\/\*\*)/u.test(r)) return;
      for (const n of nombres) {
        // Un uso es una llamada o la función que se pasa (`n(` o `n)`): no cuenta una opción con el mismo nombre (`o.n`, `n?:`).
        if (!r.includes(`${n}(`) && !r.includes(`${n})`)) continue;
        const antes = renglones[i - 1] ?? "";
        if (!r.includes(LITERAL) && !(/^\s*if \(/u.test(antes) && antes.includes(LITERAL))) sueltos.push(`${i + 1}: ${r.trim().slice(0, 90)}`);
      }
    });
    expect(sueltos).toEqual([]);
  });

  for (const inicio of ["src/main.ts", "src/ingreso/entrada.ts", "src/llave/modulo-principal.ts"]) {
    it(`${inicio} no trae ningún archivo del piloto sin import()`, () => {
      const todo = cierre(inicio);
      // Que el recorrido llegó lejos: si se rompe, la prueba no puede pasar sin mirar nada.
      expect(todo.size).toBeGreaterThan(20);
      expect(DEL_PILOTO.filter((a) => todo.has(a))).toEqual([]);
    });
  }
});
