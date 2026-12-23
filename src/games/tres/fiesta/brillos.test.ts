import type { BufferAttribute, Mesh } from "three";
import { expect, it } from "vitest";
import { crearBrillos } from "./cosas";

const puntos = (malla: Mesh): number[][] => { const p = malla.geometry.getAttribute("position") as BufferAttribute; return Array.from({ length: malla.geometry.drawRange.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]); };

it("el brillo rodea a cada premio, es el mismo a la misma hora y no hay nada sin premios", () => {
  const b = crearBrillos(3), uno = { x: 20, y: 60, z: 5, mide: 24, fuerza: 1 }, otro = { ...uno, x: 90 };
  expect(b.malla.geometry.drawRange.count).toBe(0);
  b.poner([uno, otro], 3.3);
  const antes = puntos(b.malla);
  expect(antes.length).toBeGreaterThan(100);
  // Nada se va lejos de su premio.
  for (const [x, y] of antes) expect(Math.min(...[uno, otro].map((p) => Math.hypot(x! - p.x, y! - p.y)))).toBeLessThan(uno.mide * 1.25);
  b.poner([otro], 7);
  b.poner([uno, otro], 3.3);
  expect(puntos(b.malla)).toEqual(antes);
  // Más premios de los que entran no se salen del molde, y sin premios no se dibuja.
  b.poner(Array.from({ length: 9 }, () => uno), 1);
  expect(puntos(b.malla)).toHaveLength((antes.length / 2) * 3);
  b.poner([], 1);
  expect(b.malla.geometry.drawRange.count).toBe(0);
  b.dispose();
});
