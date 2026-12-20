// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { desplazamiento } from "./desplazamiento";

/**
 * Los desplazamientos de la página respetan el movimiento reducido (issue #657). Hasta el 20 de diciembre
 * de 2026 seis llamadas a `scrollIntoView` deslizaban la página siempre, aunque la persona hubiera pedido
 * menos movimiento en su sistema. Ahora todas piden el comportamiento a `desplazamiento()`, que con esa
 * preferencia salta sin deslizar.
 */

function pedirMenosMovimiento(menos: boolean): void {
  window.matchMedia = ((q: string) => ({
    matches: menos && q.includes("prefers-reduced-motion: reduce"),
    media: q,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});

const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");

/** La llamada a `scrollIntoView` que empieza con `destino`, con su objeto de opciones hasta el cierre. */
function llamada(fuente: string, destino: string): string {
  const desde = fuente.indexOf(`${destino}.scrollIntoView({`);
  if (desde < 0) return "";
  const cierre = fuente.indexOf("})", desde);
  return cierre < 0 ? "" : fuente.slice(desde, cierre + 2);
}

describe("desplazamiento()", () => {
  it("con menos movimiento salta sin deslizar", () => {
    pedirMenosMovimiento(true);
    expect(desplazamiento()).toBe("auto");
  });

  it("sin esa preferencia desliza", () => {
    pedirMenosMovimiento(false);
    expect(desplazamiento()).toBe("smooth");
  });
});

describe("cada desplazamiento le pregunta a desplazamiento()", () => {
  const casos: [archivo: string, destino: string, que: string, aparicion: number][] = [
    ["src/ui/draw.ts", "(recien ?? $(\"sec-draw\"))", "el resultado que se encuadra", 0],
    ["src/ui/draw.ts", "$(\"sec-participants\")", "la lista al pasar al siguiente premio", 1],
    ["src/ui/freeze.ts", "btn", "el botón de sortear cuando nace el número", 0],
    ["src/ui/freeze.ts", "(cerca ? document.body : cerrada)", "la lista cerrada al sellar", 0],
    ["src/ui/wallet-ui.ts", "box", "la caja de fondos desde la cuenta", 0],
    ["src/ui/wallet-ui.ts", "box", "la caja de fondos cuando falta saldo", 1],
  ];

  it.each(casos)("%s: %s (%s)", (archivo, destino, _que, aparicion) => {
    let fuente = leer(archivo);
    for (let i = 0; i < aparicion; i++) {
      const en = fuente.indexOf(`${destino}.scrollIntoView({`);
      fuente = fuente.slice(en + 1);
    }
    const texto = llamada(fuente, destino);
    expect(texto).not.toBe("");
    expect(texto).toContain("behavior: desplazamiento()");
    expect(texto).not.toContain('"smooth"');
  });

  it("en draw.ts, freeze.ts y wallet-ui.ts no queda ningún desplazamiento suave fijo", () => {
    for (const archivo of ["src/ui/draw.ts", "src/ui/freeze.ts", "src/ui/wallet-ui.ts"]) {
      expect(leer(archivo).includes('behavior: "smooth"'), archivo).toBe(false);
    }
  });
});
