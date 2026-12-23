import { describe, expect, it } from "vitest";
import { armar, PIEZAS, type Eleccion, type Grilla } from "./figuras";
import { GORRO, LLEVA, taparHuecos, type Expresion } from "./motor";
import { dibujoDe } from "./piezas";

/** La primera pieza de cada grupo, de frente y mirando hacia el mismo lado. */
const una = <T>(lista: readonly T[]): T => lista[0] as T;
const BASE: Eleccion = {
  cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda",
};
/** El ancho de la grande, en celdas. */
const W = 48;

/**
 * Las celdas de fondo que quedan encerradas adentro de la figura. El contorno tapa una celda alrededor de todo, así que el fondo
 * se ve solo donde hay una celda vacía sin ninguna pintada alrededor. Si desde ahí no se llega al borde de la grilla, en la
 * pantalla se ve un agujero con el fondo adentro de la persona.
 */
function huecosDeFondo(g: Grilla): string[] {
  const alto = g.length, ancho = g[0]?.length ?? 0;
  const libre = (x: number, y: number): boolean => {
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (g[y + j]?.[x + i]) return false;
    return true;
  };
  const afuera = new Set<string>(), pila: [number, number][] = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    if ((x === 0 || y === 0 || x === ancho - 1 || y === alto - 1) && libre(x, y)) {
      afuera.add(`${x},${y}`);
      pila.push([x, y]);
    }
  }
  for (let sigue = pila.pop(); sigue; sigue = pila.pop()) {
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = sigue[0] + i, y = sigue[1] + j;
      if (x < 0 || y < 0 || x >= ancho || y >= alto || afuera.has(`${x},${y}`) || !libre(x, y)) continue;
      afuera.add(`${x},${y}`);
      pila.push([x, y]);
    }
  }
  const encerradas: string[] = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) if (libre(x, y) && !afuera.has(`${x},${y}`)) encerradas.push(`${x},${y}`);
  return encerradas;
}

describe("la mano que saluda", () => {
  it("tiene cuatro dedos levantados y, más abajo, el pulgar", () => {
    const g = Array.from({ length: 54 }, (_, y) => [...dibujoDe("gestos", "saluda", W).slice(y * W, (y + 1) * W)]);
    /** Cuántos tramos pintados, separados por celdas vacías, tiene una fila. */
    const tramos = (fila: readonly number[]): number => fila.filter((v, x) => v && !fila[x - 1]).length;
    // De arriba abajo: primero asoman los dedos, hasta que están los cuatro, y después se suma el pulgar.
    const porFila = g.map(tramos).filter(Boolean);
    expect(porFila.indexOf(4)).toBeGreaterThanOrEqual(0);
    expect(porFila.indexOf(4)).toBeLessThan(porFila.indexOf(5));
    expect(Math.max(...porFila)).toBe(5);
  });
});

describe("la ropa", () => {
  it("la sombra del costado mide cuatro columnas y más afuera vuelve la luz", () => {
    const conLuz: string[] = [], sinSombra: string[] = [];
    for (const cuerpo of PIEZAS.cuerpos) {
      const g = armar({ ...BASE, cuerpo, tonoCuerpo: "claro" }, "grande");
      const dibujo = dibujoDe("cuerpos", cuerpo, W);
      const llega = (desde: number, hasta: number): boolean => dibujo.some((v, p) => v === 1 && p % W >= desde && p % W < hasta);
      const hay = (desde: number, hasta: number, valor: number): boolean => g.slice(38).some((fila) => fila.slice(desde, hasta).includes(valor));
      // Donde la ropa clara llega al costado, ahí está la sombra.
      if (llega(41, 45) && !hay(41, 45, 3)) sinSombra.push(cuerpo);
      // Y si sigue más allá, la última franja vuelve al tono claro: es la luz que la separa del fondo.
      if (llega(45, W)) conLuz.push(`${cuerpo} ${hay(45, W, 1) ? "con luz" : "sin luz"}`);
    }
    expect(sinSombra).toEqual([]);
    expect(conLuz.length).toBeGreaterThan(0);
    expect(conLuz.filter((c) => c.endsWith("sin luz"))).toEqual([]);
  });
});

describe("el fondo", () => {
  it("lo que llega a un costado da afuera, aunque el otro costado esté pintado: una fila no sigue en la de abajo", () => {
    // Abierto a la izquierda, y con pared arriba, abajo y a la derecha.
    const abierto = ["#######", "......#", "......#", "......#", "......#", "......#", "#######"].join("").split("").map((c) => +(c === "#")), g = [...abierto];
    taparHuecos(g, 7);
    expect(g).toEqual(abierto);
    // Con la cuarta pared queda encerrado, y ahí sí se tapa.
    const cerrado = abierto.map((v, i) => (i % 7 ? v : 1));
    taparHuecos(cerrado, 7);
    expect(cerrado).not.toContain(0);
  });

  // Un caso por gesto y por cabeza: cada uno recorre todas las mezclas y ninguno tarda mucho, aunque la máquina vaya lenta.
  const GESTOS: readonly (Expresion | undefined)[] = [undefined, "saluda"];
  const CASOS = GESTOS.flatMap((gesto) => PIEZAS.cabezas.map((cabeza) => [gesto, cabeza] as const));
  it.each(CASOS)("nunca se ve adentro de una figura grande, con ninguna pose ni cosa encima (gesto: %s, cabeza: %s)", (gesto, cabeza) => {
    const mal: string[] = [];
    for (const pelo of PIEZAS.pelos) for (const cuerpo of PIEZAS.cuerpos) for (const pose of PIEZAS.poses) {
      for (const detalle of LLEVA[cuerpo] ?? ["nada"]) for (const suelto of GORRO.test(pelo) || /flequillo|vincha/.test(pelo) ? (["nada", "suelto", "largo"] as const) : (["nada"] as const)) {
        const h = huecosDeFondo(armar({ ...BASE, cabeza, pelo, suelto, cuerpo, pose, detalle }, "grande", gesto));
        if (h.length > 0) mal.push(`${gesto ?? "quieto"} ${cabeza} ${pelo} ${suelto} ${cuerpo} ${pose} ${detalle}: ${h.slice(0, 3).join(" ")}`);
      }
    }
    expect(mal.slice(0, 10)).toEqual([]);
  });
});
