// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clave } from "../../../personajes/clave";
import { PIEZAS } from "../../../personajes/motor";
import { quienEs, Taller } from "./armar";
import { enOro, paletaDe, PIEL, T } from "./colores";
import { H, HUESOS, M } from "./huesos";
import type { Pieza } from "./molde";
import { huesosDe, FLOTANTES, POSES, type Aire, type Pose } from "./poses";

const NOMBRES = [...["Ana", "Beto", "Nora"].flatMap((n) => Array.from({ length: 80 }, (_, i) => `${n} ${i}`)), "", "名前", "🦙🦙", "a".repeat(200), "ÑANDÚ ñandú"];
const taller = new Taller();
const AIRE: Aire = { fase: 0.37, ladea: 1, atenta: 0, bulto: 0, porte: "cintura" };
const PARADO = { x: 0, y: 0, z: 0, giro: 0, escala: 1 };

function huesos(pose: Pose, t: number, espejo = false): (hueso: number, x: number, y: number, z: number) => [number, number, number] {
  const m = new Float32Array(FLOTANTES);
  huesosDe(m, 0, { pose, t }, AIRE, espejo, PARADO);
  return (h, x, y, z) => [0, 4, 8].map((f) => (m[h * 12 + f] as number) * x + (m[h * 12 + f + 1] as number) * y + (m[h * 12 + f + 2] as number) * z + (m[h * 12 + f + 3] as number)) as [number, number, number];
}
const lejos = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - (b[i] as number)));

describe("cualquier nombre tiene su muñeco", () => {
  it("de cerca y de lejos, sin pasarse de caras", () => {
    for (const nombre of NOMBRES) {
      const k = clave(nombre), e = quienEs(k), cuenta = (fino: boolean): number => taller.piezasDe(k, e, fino).reduce((n, p) => n + p.n / 3, 0);
      expect(cuenta(true), nombre).toBeLessThan(2000);
      expect(cuenta(false), nombre).toBeLessThan(cuenta(true) * 0.6);
    }
  });

  it("todas las piezas de la lista tienen volumen propio", () => {
    const e = quienEs(clave("Ana")), firma = (p: Pieza): string => `${p.n} ${p.pos.reduce((a, b) => a + Math.abs(b), 0).toFixed(1)}`;
    for (const [grupo, cuales] of [["pelo", PIEZAS.pelos], ["cuerpo", PIEZAS.cuerpos], ["cabeza", PIEZAS.cabezas]] as const) {
      const formas = cuales.map((cual) => taller.piezasDe(clave("Ana"), { ...e, [grupo]: cual, suelto: "nada" }, true).map(firma).join("|"));
      expect(new Set(formas).size, grupo).toBe(cuales.length);
    }
  });

  it("la tela alcanza para todas las caras y todas las ropas", () => {
    for (const cara of PIEZAS.caras) for (const gesto of ["quieta", "parpadea", "saluda", "rie", "contenta"] as const) taller.telar.cara(cara, gesto);
    for (const cuerpo of PIEZAS.cuerpos) for (const detalle of PIEZAS.detalles) for (const nombre of ["Ana", "Beto", "Nora", "Ana 2"]) taller.piezasDe(clave(nombre), { ...quienEs(clave(nombre)), cuerpo, detalle }, true);
    expect(taller.telar.ocupa).toBeLessThanOrEqual(taller.telar.alto);
  });
});

describe("los colores", () => {
  const tono = (c: number): { matiz: number; vivo: number } => {
    const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min || 1;
    return { matiz: ((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360, vivo: max ? (max - min) / max : 0 };
  };

  it("la piel es una sola para todos", () => {
    for (const nombre of NOMBRES) if (clave(nombre)) expect(paletaDe(clave(nombre), quienEs(clave(nombre)))[T.piel]).toBe(PIEL);
  });

  it("nadie va de amarillo: es de quien ganó", () => {
    for (const nombre of NOMBRES) for (const c of paletaDe(clave(nombre), quienEs(clave(nombre)))) {
      const { matiz, vivo } = tono(c);
      expect(matiz > 38 && matiz < 66 && vivo > 0.4, `${nombre}: ${c.toString(16)}`).toBe(false);
    }
    const oro = enOro(paletaDe(clave("Ana"), quienEs(clave("Ana"))));
    for (const que of [T.piel, T.pelo, T.ropa, T.gorro, T.pantalon]) expect(tono(oro[que as number] as number).matiz).toBeGreaterThan(30);
  });
});

describe("las poses", () => {
  const HORAS = Array.from({ length: 40 }, (_, i) => i * 0.17);

  it("los brazos salen del hombro y llegan a la mano, y las piernas llegan al pie", () => {
    for (const pose of POSES) for (const t of HORAS) {
      const en = huesos(pose, t);
      for (const [s, brazo, muslo] of [[-1, H.brazoI, H.musloI], [1, H.brazoD, H.musloD]] as const) {
        const hombro = en(H.pecho, s * M.hombros, M.hombro - M.cintura, 0);
        expect(lejos(en(brazo, 0, 0, 0), hombro), `${pose} ${t}`).toBeLessThan(0.4);
        expect(lejos(en(brazo, 0, -M.brazo, 0), en(brazo + 1, 0, 0, 0)), `${pose} ${t}`).toBeLessThan(0.02);
        expect(lejos(en(brazo + 1, 0, -M.antebrazo, 0), en(brazo + 2, 0, 0, 0)), `${pose} ${t}`).toBeLessThan(0.02);
        expect(lejos(en(muslo, 0, -M.muslo, 0), en(muslo + 1, 0, 0, 0)), `${pose} ${t}`).toBeLessThan(0.02);
        expect(lejos(en(muslo + 1, 0, -M.pierna, 0), en(muslo + 2, 0, 0, 0)), `${pose} ${t}`).toBeLessThan(0.02);
      }
    }
  });

  it("quieto, los pies están apoyados y no se mueven", () => {
    for (const t of HORAS) {
      const en = huesos("quieta", t);
      for (const pie of [H.pieI, H.pieD]) {
        expect(en(pie, 0, -M.tobillo, 0)[1]).toBeCloseTo(0, 5);
        expect(lejos(en(pie, 0, 0, 0), huesos("quieta", 0)(pie, 0, 0, 0))).toBeLessThan(1e-4);
      }
    }
  });

  it("las manos nunca le tapan la cara", () => {
    for (const pose of POSES) for (const t of HORAS) for (const mano of [H.manoI, H.manoD]) {
      const en = huesos(pose, t), [x, y] = en(mano, 0, -M.nudillos, 0), [cx, cy] = en(H.cabeza, 0, 12, 12);
      expect(Math.abs(x - cx) > 11 || Math.abs(y - cy) > 9, `${pose} ${t.toFixed(2)}`).toBe(true);
    }
  });

  it("quien mira para el otro lado es el mismo, dado vuelta", () => {
    for (const pose of POSES) {
      const a = huesos(pose, 1.3), b = huesos(pose, 1.3, true);
      for (let h = 0; h < HUESOS; h++) {
        const [x, y, z] = a(h, 1, 2, 3), [X, Y, Z] = b(h, -1, 2, 3);
        expect(lejos([-x, y, z], [X, Y, Z])).toBeLessThan(1e-3);
      }
    }
  });
});
