import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Con poca altura (un celular acostado, la página a 200 %), el pie de una ventana en forma de hoja no puede comerse el último
 * botón: la tarjeta corta lo que no entra (`overflow: hidden`). Pagar en Prueba lo arregla con una fila de íconos, y Se te
 * acabaron los sorteos, que lleva la tecla y hasta tres salidas, también: las salidas van en una fila, cada una con su ícono
 * arriba y su nombre, y si aun así no entra, el pie se recorre.
 */
const css = readFileSync(join(process.cwd(), "src/ui/hoja.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Lo de adentro de cada `@media (max-height: 480px)`, con sus llaves balanceadas. */
function bloquesDePocaAltura(): string[] {
  const bloques: string[] = [];
  const re = /@media \(max-height: 480px\) \{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    let hondo = 1;
    let i = m.index + m[0].length;
    const desde = i;
    for (; i < css.length && hondo > 0; i++) hondo += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
    bloques.push(css.slice(desde, i - 1));
  }
  return bloques;
}

describe("Se te acabaron los sorteos, con poca altura", () => {
  const todo = bloquesDePocaAltura().join("\n");

  it("el pie pone las salidas en una fila y se puede recorrer", () => {
    const pie = /\.dlg-card\.hoja\.sin-sorteos > \.dlg-pie \{([^}]*)\}/.exec(todo)?.[1] ?? "";
    expect(pie).toMatch(/flex-direction: row/);
    expect(pie).toMatch(/flex-wrap: wrap/);
    expect(pie).toMatch(/overflow-y: auto/);
    expect(pie).toMatch(/min-height: 0/);
  });

  it("la tecla ocupa su renglón y cada salida, una parte del de abajo, con su nombre a 16 px", () => {
    expect(todo).toMatch(/\.dlg-card\.hoja\.sin-sorteos > \.dlg-pie > \.dlg-main \{[^}]*flex: 1 0 100%/);
    const salida = /\.dlg-card\.hoja\.sin-sorteos > \.dlg-pie > \.hoja-tono \{([^}]*)\}/.exec(todo)?.[1] ?? "";
    expect(salida).toMatch(/flex: 1 1 0/);
    expect(salida).toMatch(/min-width: 0/);
    expect(salida).not.toMatch(/font-size: (0|1[0-5])px/);
  });
});
