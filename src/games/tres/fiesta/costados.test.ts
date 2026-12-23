import { describe, expect, it } from "vitest";
import { alCostado, POCOS } from "./costados";
import { podiosDe, porFilaDe, separaDe } from "./pasos";

const PANTALLAS = [["compu", 1366 / 768], ["tele", 16 / 9], ["celular", 390 / 844], ["chica", 320 / 568], ["acostado", 844 / 390]] as const;
/** Quien se ve: su cara no queda detrás de quien ganó ni afuera de la pantalla. En las unidades del muñeco, a 480 de la cámara. */
const seVe = (x: number, z: number, ganan: number, aspecto: number): boolean => {
  const f = 480 / (480 - z * 56), visto = x * 56 * f, parada = aspecto < 0.95;
  return Math.abs(visto) + 11 * f <= 125 * aspecto && podiosDe(ganan, porFilaDe(ganan, parada), separaDe(ganan, parada)).every((p) => Math.abs(visto - p.x) >= 25 + 10 * f);
};

describe("con muy poca gente, nadie desaparece detrás de quien ganó", () => {
  it.each(PANTALLAS)("de a dos y hasta seis se ve a todos, en %s", (_, aspecto) => {
    for (let n = 2; n <= POCOS; n++) {
      // En ronda, como los deja el juego: alguno justo atrás.
      const otros = Array.from({ length: n - 1 }, (_, i) => ({ persona: i + 1, x: 1.6 * Math.sin((i * 2 * Math.PI) / n), z: -2.6 - 0.9 * Math.cos((i * 2 * Math.PI) / n) })), van = alCostado(otros, 1, { delante: 0, alto: 1, aspecto });
      const quedan = otros.map((q) => ({ ...q, x: van.get(q.persona) ?? q.x }));
      // En un celular parado entran dos a cada lado.
      const seVen = quedan.filter((q) => seVe(q.x, q.z, 1, aspecto)).length;
      expect(seVen, `${n} personas`).toBeGreaterThanOrEqual(aspecto < 1 ? Math.min(n - 1, 2) : n - 1);
    }
  });

  it("quien ya se ve no se mueve, y dos no van al mismo lugar", () => {
    const van = alCostado([{ persona: 1, x: 2, z: -2 }, { persona: 2, x: 0, z: -2 }, { persona: 3, x: 0.1, z: -2.2 }], 1, { delante: 0, alto: 1, aspecto: 1.78 });
    expect(van.has(1)).toBe(false);
    expect([van.has(2), van.has(3)]).toEqual([true, true]);
    expect(Math.abs((van.get(2) as number) - (van.get(3) as number))).toBeGreaterThan(0.4);
  });
});
