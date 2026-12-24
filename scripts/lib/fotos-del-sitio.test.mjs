import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SELECTOR } from "../../src/ui/recomendar";
import { DENSIDAD, ELEGIDAS, FORMATOS, TOMAS, TOPES, archivosDe, encuadrar, recorteDe } from "./fotos-del-sitio.mjs";

/** Ancho y alto de un WebP con pérdida, de su cabecera. */
function medidas(ruta) {
  const b = readFileSync(ruta), tipo = b.toString("ascii", 12, 16);
  if (tipo === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (tipo === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error(`${ruta}: ${tipo}`);
}

describe("las fotos de los juegos", () => {
  it("cada juego del selector tiene su momento pensado, y ninguno de más", () => {
    expect(Object.keys(ELEGIDAS).sort()).toEqual([...SELECTOR].sort());
  });

  it.each(Object.keys(ELEGIDAS))("%s: están todas, de noche y de día, a su tamaño y sin pasarse de su peso", (juego) => {
    const mal = [];
    for (const tema of ["dark", "light"]) for (const { archivo, tam, duro } of archivosDe(juego, tema)) {
      const ruta = resolve(archivo);
      if (!existsSync(ruta)) mal.push(`${archivo} no está`);
      else if (medidas(ruta).join() !== tam.join()) mal.push(`${archivo} mide ${medidas(ruta).join("x")}`);
      else if (statSync(ruta).size > duro) mal.push(`${archivo} pesa ${statSync(ruta).size}`);
    }
    expect(mal).toEqual([]);
  });

  it("cada foto busca pesar lo que la que estaba en su lugar, y cada carpeta queda cerca de lo que era", () => {
    const todas = Object.keys(ELEGIDAS).flatMap((j) => [...["dark", "light"].flatMap((t) => archivosDe(j, t).map((a) => [a.archivo, a.tope])), ...["", "-light"].map((l) => [`public/juegos/mundo/${j}${l}.webp`, TOPES[`public/juegos/mundo/${j}${l}.webp`]])]);
    expect(Object.fromEntries(todas)).toEqual(TOPES);
    const carpetas = {};
    for (const [archivo, tope] of todas) {
      const c = (carpetas[dirname(archivo)] ??= [0, 0]);
      c[0] += statSync(resolve(archivo)).size;
      c[1] += tope;
    }
    for (const [carpeta, [pesa, antes]] of Object.entries(carpetas)) expect(pesa / antes, carpeta).toBeLessThanOrEqual(1.15);
  });

  it("abrir el encuadre achica lo que se ve y no toca ni las sombras ni lo que no es la cámara", () => {
    const pedidas = [];
    class Falso {}
    Falso.prototype.uniformMatrix4fv = (_lugar, _girada, m) => void pedidas.push([...m]);
    vi.stubGlobal("WebGL2RenderingContext", Falso);
    try {
      encuadrar(2, 0.25, 0);
      const gl = new Falso(), camara = [4, 0, 0, 0, 0, 6, 0, 0, 0, 0, -1, -1, 0, 0, -2, 0], sombra = [4, 0, 0, 0, 0, 6, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
      gl.uniformMatrix4fv(null, false, camara);
      gl.uniformMatrix4fv(null, false, sombra);
      expect(pedidas[0]).toEqual([2, 0, 0, 0, 0, 3, 0, 0, -0.5, 0, -1, -1, 0, 0, -2, 0]);
      expect(pedidas[1]).toEqual(sombra);
      // Un punto en el medio (x = 0, a 2 de distancia) queda un cuarto de pantalla a la derecha: de -1 a 1, medio.
      expect((pedidas[0][8] * -2) / 2).toBe(0.5);
      expect(camara[0]).toBe(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("el recorte conserva la forma de la foto y no se sale de la pantalla", () => {
    for (const juego of Object.keys(ELEGIDAS)) for (const a of archivosDe(juego, "dark")) {
      const vista = TOMAS[a.toma], [x, y, w, h] = recorteDe(a, vista);
      expect(w / h).toBeCloseTo(a.tam[0] / a.tam[1], 5);
      expect([x >= -0.001, y >= -0.001, x + w <= vista[0] + 0.001, y + h <= vista[1] + 0.001], a.archivo).toEqual([true, true, true, true]);
      // Achicar, nunca agrandar: la toma se dibuja con más puntos que sus píxeles.
      expect(w * (DENSIDAD[a.toma] ?? 1), a.archivo).toBeGreaterThanOrEqual(a.tam[0]);
    }
    expect(recorteDe({ tam: [288, 192] }, [1600, 900])).toEqual([125, 0, 1350, 900]);
  });

  it("ningún archivo sale dos veces", () => {
    const todos = Object.keys(ELEGIDAS).flatMap((j) => [...archivosDe(j, "dark"), ...archivosDe(j, "light")].map((a) => a.archivo));
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos.length).toBeGreaterThan(Object.keys(FORMATOS).length * 10);
  });
});
