// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { huellaDeLaImagen, huellaDelCamino, IMAGEN } from "../../../../scripts/lib/camino-huella.mjs";
import { pintar } from "../../../../scripts/lib/pintor-de-maquetas.mjs";
import { CAMINO, MARGEN } from "../../../ui/espera-viva/micro/paso";
import { camino, LADO, LUZ_DEL_CAMINO, TAPA } from "./camino";
import huella from "./camino.json";

/** El cerro que se cruza entre dos lugares de la espera (#853). */
const ARREGLO = "cambió el cerro y su imagen quedó vieja: node scripts/camino-a-imagen.mjs";

describe("el cerro del camino", () => {
  it("su imagen es la de su maqueta, y su dirección cambia con ella", () => {
    expect(huella.maqueta, ARREGLO).toBe(huellaDelCamino(camino(), LUZ_DEL_CAMINO));
    expect(huella.imagen, ARREGLO).toBe(huellaDeLaImagen());
    expect(CAMINO).toBe(`/lugares/camino.webp?v=${huella.imagen}`);
  });

  it("es tan fina como las de los lugares y pesa poco", () => {
    const b = readFileSync(IMAGEN);
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([LADO * 6, LADO * 6]);
    expect(b.length).toBeLessThan(34 * 1024);
  });

  it("tapa de arriba abajo el borde de los dos lugares: nunca se ve dónde termina uno", () => {
    // El que se va termina en la primera columna, y el que llega empieza en la segunda.
    expect(TAPA.columnas).toEqual([MARGEN, LADO - MARGEN]);
    const { rgba } = pintar(camino(), LUZ_DEL_CAMINO, 1, { pasadas: 1, rayos: 6, ancho: LADO, alto: LADO, suelta: true });
    for (const columna of TAPA.columnas) for (let y = TAPA.desde; y < LADO; y++) for (const x of [columna - 1, columna]) expect(rgba[4 * (y * LADO + x) + 3], `columna ${x}, fila ${y}`).toBe(255);
  });

  it("la hoja de estilos usa sus mismas medidas", () => {
    const css = readFileSync(new URL("../../../ui/espera-viva/micro/micro.css", import.meta.url), "utf8");
    expect(css).toContain(`.mi-cerca { position: absolute; z-index: 2; left: calc(var(--e) * -${MARGEN}); right: calc(var(--e) * -${MARGEN});`);
    const suya = css.slice(css.indexOf(".mi-camino {"));
    expect(suya.slice(0, suya.indexOf("}"))).toContain(`width: calc(var(--e) * ${LADO}); height: calc(var(--e) * ${LADO});`);
  });
});
