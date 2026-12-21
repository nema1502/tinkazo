import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/** El cuerpo de una regla de estilo, sin depender de otros cambios de la hoja. */
function cuerpoDeRegla(css: string, selector: string): string {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escapado}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

describe("el contraste no mide el contenido de respaldo de video y audio", () => {
  it("los salta justo después de descartar las cajas de tamaño cero", () => {
    const auditor = leer("scripts/audit-ui.mjs");
    const probe = /const PROBE = `([\s\S]*?)`;/.exec(auditor)?.[1] ?? "";
    expect(probe).toMatch(
      /if \(r\.width === 0 \|\| r\.height === 0\) continue;\s*(?:\/\/[^\n]*\n\s*)+if \(el\.closest\('video, audio'\)\) continue;/,
    );
    expect(probe).toMatch(/respaldo[\s\S]*navegador que los reproduce/);
  });
});

describe("la comprobación 11 sigue los dos shows de dos premios", () => {
  const auditor = leer("scripts/audit-game.mjs");
  const desde = auditor.indexOf("7. con dos premios");
  const hasta = auditor.indexOf('"en un celular el cartel del ganador entra en la pantalla"');
  const tramo = auditor.slice(desde, hasta);

  it("guarda el relato de cada show y exige dos índices en el comprobante", () => {
    expect(desde).toBeGreaterThanOrEqual(0);
    expect(hasta).toBeGreaterThan(desde);
    expect(tramo).toContain("const dichosPrimero = new Set()");
    expect(tramo).toContain("const dichosSegundo = new Set()");
    expect(tramo).toContain("/winners=\\[(\\d+),(\\d+)\\]/");
    expect(tramo).toContain("selladoDos");
  });

  it("pide el siguiente premio por programa y espera los dos nombres con un tope para dos shows", () => {
    const pedido = "await pedirSiguiente()";
    expect(tramo).toContain("document.getElementById('btn-again-sin')");
    expect(tramo).toContain("for (let i = 0; i < 1800 && !segundo; i++)");
    expect(tramo).toContain("await sleep(3000)");
    expect(tramo).toContain(pedido);
    // Primero el comprobante con los dos lugares y la pausa, después el pedido.
    expect(tramo.indexOf("await sleep(3000)")).toBeLessThan(tramo.indexOf(pedido));
    expect(tramo.indexOf("selladoDos = !!sellado")).toBeLessThan(tramo.indexOf(pedido));
    // Si el segundo show no arranca, se pide una vez más y después falla, sin agotar el tope.
    expect(tramo).toMatch(/clics >= 2/);
    // El segundo show arrancó cuando el estadio vuelve a verse, y su relato se junta recién ahí: entre un show y el
    // otro queda a la vista la última línea del primero.
    expect(tramo).toContain("document.getElementById('stadium').style.display === 'block'");
    expect(tramo).toContain("else if (linea && arranco) dichosSegundo.add(linea.trim());");
    expect(tramo).not.toContain("(primero ? dichosSegundo : dichosPrimero)");
    expect(tramo).toContain("const anuncioPrimero");
    expect(tramo).toContain("const anuncioSegundo");
    expect(tramo).toContain("nombres.length === 2");
  });

  it("la tabla explica el sello con dos lugares y el anuncio de a uno", () => {
    const fila11 = "| 11 | **Dos premios, dos shows** | El sello fija los dos. " +
      "El primer show nombra al primero y el siguiente al segundo. Al final quedan los dos |";
    expect(leer("docs/juegos.md")).toContain(fila11);
  });
});

describe("la letra secundaria llega al piso de 14 px", () => {
  it("sube las tres reglas de la hoja general", () => {
    const css = leer("src/styles.css");
    expect(cuerpoDeRegla(css, ".ji-rep")).toContain("font-size: max(14px, 0.72em)");
    expect(cuerpoDeRegla(css, ".ji-p-ejemplo")).toContain("font-size: clamp(14px, 1.4vw, 17px)");
    expect(cuerpoDeRegla(css, ".varias-num small")).toContain("font-size: 14px");
  });

  it("la palabra Sacar del tacho de la mesa por momentos mide 14 px y el auditor de letra mide ficha.css", () => {
    const tacho = '#momento-premios-filas .momento-contador > button.momento-menos[data-ico="borrar"]';
    expect(cuerpoDeRegla(leer("src/ficha.css"), tacho)).toContain("font-size: 14px");
    expect(leer("scripts/audit-legible.mjs")).toContain('"src/styles.css", "src/ficha.css"');
  });

  it("sube las cuatro reglas de la página de escucha", () => {
    const html = leer("escucha.html");
    for (const selector of [".nota, .aviso-sin-audio", ".aviso-votos", ".estado", ".datos"]) {
      expect(cuerpoDeRegla(html, selector), selector).toContain("font-size: 0.875rem");
    }
  });
});
