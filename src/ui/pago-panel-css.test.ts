import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Pagar con un toque (`pago-panel.ts`): en el celular, Abrir en mi app de pagos es la acción principal del panel, con la
 * forma de la principal del lugar. Mientras no se tocó, la principal de la pantalla (Ya pagué) se ve secundaria, para
 * que nunca haya dos principales a la vista. Estas pruebas leen las reglas tal cual, sin comentarios.
 */
const sinComentarios = (x: string): string => x.replace(/\/\*[\s\S]*?\*\//g, "");
const estilos = sinComentarios(readFileSync("src/styles.css", "utf8"));
const hoja = sinComentarios(readFileSync("src/ui/hoja.css", "utf8"));

/** El cuerpo de la regla cuyo selector es exactamente `selector` (con la sangría que tenga), o una cadena vacía. */
function regla(css: string, selector: string): string {
  for (const linea of css.split("\n")) {
    const l = linea.trim();
    if (l.startsWith(`${selector} {`) && l.endsWith("}")) return l.slice(selector.length + 2, -1);
  }
  return "";
}

const MAGENTA = "background: var(--magenta);";

describe("la forma de Abrir en mi app de pagos cuando es la principal", () => {
  it("en Dejá tu cuenta lista, como la principal de la pantalla: magenta, todo el ancho y 56 px", () => {
    const r = regla(estilos, ".pago-panel > .pago-app.pago-app-principal");
    expect(r).toContain(MAGENTA);
    expect(r).toContain("width: 100%;");
    expect(r).toContain("min-height: 56px;");
  });

  it("en la hoja, como la tecla: magenta y 60 px", () => {
    const r = regla(hoja, ".dlg-card.hoja .pago-panel > .pago-app.pago-app-principal");
    expect(r).toContain(MAGENTA);
    expect(r).toContain("min-height: 60px;");
  });

  it("como secundaria, con 48 px de blanco de toque", () => {
    expect(regla(estilos, ".pago-panel > .pago-app")).toContain("min-height: 48px;");
  });
});

describe("el QR del enlace en la compu", () => {
  it("se achica con la ventana angosta o el zoom alto, y sigue cuadrado", () => {
    const r = regla(estilos, ".pago-qr");
    expect(r).toContain("max-width: 100%;");
    expect(r).toContain("height: auto;");
    expect(r).toContain("aspect-ratio: 1;");
  });

  it("si el QR no entra con módulos legibles, la caja queda sin alto y sin verse, pero sigue ocupando el ancho para medirla", () => {
    const r = regla(estilos, ".pago-qr-caja[data-sin-qr]");
    expect(r).toContain("height: 0;");
    expect(r).toContain("visibility: hidden;");
    expect(r).not.toContain("display: none");
  });

  it("si al lado del QR no entra su texto, el texto baja debajo del QR en vez de quedar en una columna finita", () => {
    expect(regla(estilos, ".pago-qr-caja")).toContain("flex-wrap: wrap;");
    const ayuda = regla(estilos, ".pago-qr-ayuda");
    expect(ayuda).toMatch(/flex: 1 1 \d+ch;/);
    expect(ayuda).toContain("min-width: 0;");
  });
});

describe("los pliegues del pago en la hoja dicen si están abiertos", () => {
  it("abierto, el ícono pasa del más al menos", () => {
    const r = regla(hoja, '.dlg-card.hoja details.mas.pago-mas[open] > summary[data-ico="mas"]');
    expect(r).toContain("--ico:");
    expect(r).toContain("M5 12h14");
    expect(r).not.toContain("M12 5v14");
  });
});

describe("una sola principal a la vista mientras Abrir es la principal", () => {
  // Sin :has(), que los WebViews viejos no entienden y dejaban dos principales a la vista: el botón del pie lleva su marca
  // (data-demotada, la pone `marcarElPie` de `pago-panel.ts`) mientras Abrir es la principal.
  it("en Dejá tu cuenta lista, Ya pagué se ve secundaria hasta que se toca Abrir", () => {
    const r = regla(estilos, '.cl-principal[data-demotada][data-accion="ya-pague"]:not(:disabled):not([aria-busy="true"])');
    expect(r).toContain("background: var(--card);");
    expect(r).not.toContain("magenta");
  });

  it("en la hoja, Ya pagué se ve de tono hasta que se toca Abrir", () => {
    const r = regla(hoja, '.dlg-card.hoja > .dlg-pie > .dlg-main[data-demotada][data-accion="ya-pague"]:not(:disabled):not([aria-busy="true"])');
    expect(r).toContain("background: var(--f-tono);");
    expect(r).not.toContain("magenta");
  });

  it("ninguna regla del pago depende de :has() del panel", () => {
    for (const css of [estilos, hoja]) expect(css).not.toMatch(/:has\(\.pago-panel/);
  });
});
