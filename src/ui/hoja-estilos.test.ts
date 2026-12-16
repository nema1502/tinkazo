import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Las reglas de `hoja.css` que no se ven en jsdom. Con poco alto (un celular acostado o 200 % de zoom), el pie del paso
 * de pagar es una sola fila: Sortear en Prueba pasa a un cuadro con su ícono al lado de la tecla, y los datos para pagar
 * quedan a la vista. El nombre sigue en el botón para quien no ve.
 */

const css = readFileSync(join(process.cwd(), "src", "ui", "hoja.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** El cuerpo de cada `@media` con poco alto. */
function bloquesDePocoAlto(): string[] {
  const bloques: string[] = [];
  const re = /@media\s*\(max-height:\s*(\d+)px\)\s*\{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    let nivel = 1;
    let i = re.lastIndex;
    for (; i < css.length && nivel > 0; i++) nivel += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
    if (Number(m[1]) >= 420) bloques.push(css.slice(re.lastIndex, i - 1));
  }
  return bloques;
}

describe("el pie del paso de pagar con poco alto", () => {
  it("Sortear en Prueba va como un cuadro de ícono al lado de la tecla, en la misma fila", () => {
    const bloque = bloquesDePocoAlto().find((b) => b.includes("pago-paquete") && b.includes('[data-accion="prueba"]'));
    expect(bloque, "una regla de poco alto para el pie del paso de pagar").toBeDefined();
    const prueba = /\.pago-paquete\s*>\s*\.dlg-pie\s*>\s*\.hoja-tono\[data-accion="prueba"\]\s*\{([^}]*)\}/.exec(bloque ?? "")?.[1] ?? "";
    expect(prueba).toMatch(/grid-column:\s*2/);
    expect(prueba).toMatch(/font-size:\s*0/);
    expect(prueba).toMatch(/width:\s*60px/);
    const tecla = /\.pago-paquete\s*>\s*\.dlg-pie\s*>\s*\.dlg-main\s*\{([^}]*)\}/.exec(bloque ?? "")?.[1] ?? "";
    expect(tecla).toMatch(/grid-column:\s*1\b/);
  });
});

describe("los botones de tono de la hoja", () => {
  it("escondidos no se ven: Sortear en Prueba se esconde cuando llegó el pago", () => {
    expect(css).toMatch(/\.hoja \.hoja-tono\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
  });
});
