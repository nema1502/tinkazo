import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const SRC = new URL("../", import.meta.url);
const hojas = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith(".css"));

/**
 * La cara de cada persona es un `span` adentro de la ficha de su nombre, que también es un `span`. Con un espacio en vez de `>`, el borde, el
 * fondo y el relleno de la ficha caen también sobre la cara: en el celular no le dejaban lugar y se veía una cajita vacía (#542).
 */
it("lo que viste la ficha de la cinta no alcanza a la cara que lleva adentro", () => {
  const conCinta = hojas.map((f) => [f, readFileSync(new URL(f.replaceAll("\\", "/"), SRC), "utf8")] as const).filter(([, css]) => css.includes(".espera-cinta"));
  expect(conCinta.length).toBeGreaterThanOrEqual(4);
  for (const [f, css] of conCinta) expect(css, f).not.toMatch(/\.espera-cinta(?:[.:[][^\s,{>]*)?\s+(?:span|\*)/);
  // Y la ficha sigue vestida.
  expect(conCinta.find(([f]) => f === "styles.css")?.[1]).toMatch(/\.espera-cinta > span \{[^}]*border:/);
});
