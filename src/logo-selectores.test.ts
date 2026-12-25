import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ninguna hoja de estilos nombra un control del logo que ya no existe: el logo de antes tenía Cambiar, Quitar y Cambiar el
 * fondo en la ficha, y la ventana Tu logo los reemplazó. Una regla que apunta a algo que no está no hace nada y confunde.
 */

const HOJAS = ["src/styles.css", "src/ficha.css", "src/herramienta.css", "src/logo.css", "src/ui/logo-cuadro.css", "src/ui/logo-ventana.css"];

function codigo(dir: string): string[] {
  const salida: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) salida.push(...codigo(p));
    else if (p.endsWith(".ts") && !p.endsWith(".test.ts")) salida.push(readFileSync(p, "utf8"));
  }
  return salida;
}

describe("las reglas del logo apuntan a algo que existe", () => {
  it("cada #logo-... de las hojas está en la página o lo crea el código", () => {
    const dondeEstan = [readFileSync("index.html", "utf8"), ...codigo("src")].join("\n");
    for (const hoja of HOJAS) {
      const css = readFileSync(hoja, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, id] of css.matchAll(/#(logo-[\w-]+)/g)) {
        expect(new RegExp(`["'\`]${id}["'\`]|id="${id}"`).test(dondeEstan), `${hoja}: #${id}`).toBe(true);
      }
    }
  });
});
