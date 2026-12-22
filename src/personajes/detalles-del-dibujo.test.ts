import { describe, expect, it } from "vitest";
import { armar, PIEZAS, type Eleccion, type Gesto, type Grilla } from "./figuras";
import { LLEVA } from "./motor";
import { trazos } from "./piezas";
import { TONOS, TONOS_GANA, type Tonos } from "./tonos";

/** La primera pieza de cada grupo, de frente y mirando hacia el mismo lado. */
const una = <T>(lista: readonly T[]): T => lista[0] as T;
const BASE: Eleccion = {
  cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda",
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

/** Las celdas que pinta un gesto y que sin él estaban vacías, de un lado de la figura y arriba de los hombros. */
function nuevas(con: Grilla, sin: Grilla, lado: (x: number) => boolean): number {
  let n = 0;
  con.slice(0, 38).forEach((fila, y) => fila.forEach((v, x) => {
    if (v && !sin[y]?.[x] && lado(x)) n++;
  }));
  return n;
}

describe("quien gana", () => {
  it("levanta la mano de un lado y lleva la llamita en el hombro del otro, con cualquier pose", () => {
    const mal: string[] = [];
    for (const pose of PIEZAS.poses) for (const cuerpo of PIEZAS.cuerpos) for (const pelo of PIEZAS.pelos) for (const lado of PIEZAS.lados) {
      const e: Eleccion = { ...BASE, pose, cuerpo, pelo, lado }, quieto = armar(e, "grande"), gana = armar(e, "grande", "gana");
      const izquierda = nuevas(gana, quieto, (x) => x < 12), derecha = nuevas(gana, quieto, (x) => x >= W - 12);
      if (izquierda < 20 || derecha < 20) mal.push(`${pose} ${cuerpo} ${pelo} ${lado}: ${izquierda} y ${derecha}`);
    }
    expect(mal).toEqual([]);
  });

  it("se pinta con los tres tonos de siempre, en amarillo, y el detalle se lee igual de bien", () => {
    /** El contraste entre dos colores, como lo mide la guía de accesibilidad. */
    const luz = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contraste = (a: string, b: string): number => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);
    const mide = (t: Tonos): number[] => [contraste(t.principal, t.detalle), contraste(t.medio, t.detalle), contraste(t.principal, t.medio)];
    for (const tema of ["oscuro", "claro"] as const) {
      const gana = TONOS_GANA[tema], siempre = TONOS[tema];
      // El contorno y el detalle son los mismos: solo cambian los dos tonos de la figura.
      expect([gana.detalle, gana.borde]).toEqual([siempre.detalle, siempre.borde]);
      expect(gana.principal).not.toBe(siempre.principal);
      const [principal, medio, entreTonos] = mide(gana) as [number, number, number];
      expect(principal, tema).toBeGreaterThanOrEqual(7);
      expect(medio, tema).toBeGreaterThanOrEqual(4.5);
      expect(entreTonos, tema).toBeGreaterThanOrEqual(1.3);
    }
  });
});

describe("la mano que saluda", () => {
  it("tiene cuatro dedos levantados y, más abajo, el pulgar", () => {
    const g = Array.from({ length: 54 }, () => Array<number>(W).fill(0));
    for (const [, x, y, ancho, alto, veces, dx, dy] of trazos("gestos", "saluda", "grande")) {
      for (let r = 0; r < veces; r++) for (let j = 0; j < alto; j++) for (let i = 0; i < ancho; i++) {
        const fila = g[y + r * dy + j];
        if (fila) fila[x + r * dx + i] = 1;
      }
    }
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
      const claras = trazos("cuerpos", cuerpo, "grande").filter(([tono]) => tono === "a");
      const llega = (desde: number, hasta: number): boolean => claras.some(([, x, , ancho]) => x + ancho > desde && x < hasta);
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
  // Un caso por gesto: cada uno recorre todas las mezclas y ninguno tarda mucho, aunque la máquina vaya lenta.
  const GESTOS: readonly (Gesto | undefined)[] = [undefined, "saluda", "gana"];
  it.each(GESTOS)("nunca se ve adentro de una figura grande, con ninguna pose ni cosa encima (gesto: %s)", (gesto) => {
    const mal: string[] = [];
    for (const cabeza of PIEZAS.cabezas) for (const pelo of PIEZAS.pelos) for (const cuerpo of PIEZAS.cuerpos) for (const pose of PIEZAS.poses) {
      for (const detalle of LLEVA[cuerpo] ?? ["nada"]) {
        const h = huecosDeFondo(armar({ ...BASE, cabeza, pelo, cuerpo, pose, detalle }, "grande", gesto));
        if (h.length > 0) mal.push(`${gesto ?? "quieto"} ${cabeza} ${pelo} ${cuerpo} ${pose} ${detalle}: ${h.slice(0, 3).join(" ")}`);
      }
    }
    expect(mal.slice(0, 10)).toEqual([]);
  });
});
