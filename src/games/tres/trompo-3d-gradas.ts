import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { filasDe, type Fila } from "../pixi/trompo-historia";

/**
 * Las gradas de barro de la cancha, para cuando juega mucha gente: cada fila un poco más alta que la de adelante, así a todos se les ve
 * la cara. En arco alrededor del ruedo, o derechas en una pantalla parada. El canto de cada una lleva una raya de aguayo.
 */

const BARRO = 0xb98a5e, CANTO = 0x9a6c46, RAYAS = [0xe5308f, 0x0fa58f, 0xff7a1a, 0x6c4ce0];
/** Cuánto sobra adelante y atrás de quien está parado, y a los costados del último. */
const ADELANTE = 0.15, ATRAS = 0.2, COSTADO = 0.24;

/** Las gradas para `n` personas, en radios del ruedo, o null si entran todas en el piso. */
export function geoGradas(n: number, parada: boolean): BufferGeometry | null {
  return geoFilas(filasDe(n, parada).filter((f) => f.y > 0), parada);
}
/** Esas filas de gradas. `piso`, a qué altura está la grada de adelante de la primera. */
export function geoFilas(filas: readonly Fila[], parada: boolean, piso = 0): BufferGeometry | null {
  if (!filas.length) return null;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new Color();
  type P = readonly [number, number, number];
  const cara = (tinta: number, [nx, ny, nz]: P, a: P, b: P, d: P, e: P): void => {
    c.setHex(tinta);
    for (const p of [a, b, d, a, d, e]) {
      pos.push(...p);
      nor.push(nx, ny, nz);
      col.push(c.r, c.g, c.b);
    }
  };
  filas.forEach((f, i) => {
    const r0 = f.r - ADELANTE, sigue = filas[i + 1], fondo = sigue ? sigue.r - ADELANTE + 0.03 : f.r + ATRAS, medio = parada ? ((f.entran - 1) / 2) * f.paso + COSTADO : ((f.entran - 1) / 2) * f.paso + (COSTADO + 0.15) / f.r, tramos = parada ? 1 : 24, baja = filas[i - 1]?.y ?? piso;
    /** Un punto de la grada: `u` va de una punta a la otra, y `r`, para atrás. */
    const en = (u: number, r: number, y: number): P => (parada ? [medio * u, y, -r] : [Math.sin(medio * u) * r, y, -Math.cos(medio * u) * r]);
    const raya = 0.035, tinta = RAYAS[i % RAYAS.length] as number;
    for (let k = 0; k < tramos; k++) {
      const a = -1 + (2 * k) / tramos, b = -1 + (2 * (k + 1)) / tramos, m = medio * ((a + b) / 2), frente: P = parada ? [0, 0, 1] : [-Math.sin(m), 0, Math.cos(m)];
      cara(BARRO, [0, 1, 0], en(a, r0, f.y), en(b, r0, f.y), en(b, fondo, f.y), en(a, fondo, f.y));
      cara(CANTO, frente, en(a, r0, baja), en(b, r0, baja), en(b, r0, f.y - raya), en(a, r0, f.y - raya));
      cara(tinta, frente, en(a, r0, f.y - raya), en(b, r0, f.y - raya), en(b, r0, f.y), en(a, r0, f.y));
    }
    for (const u of [-1, 1]) cara(CANTO, parada ? [u, 0, 0] : [u * Math.cos(medio), 0, u * Math.sin(medio)], en(u, r0, 0), en(u, fondo, 0), en(u, fondo, f.y), en(u, r0, f.y));
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  return geo;
}
