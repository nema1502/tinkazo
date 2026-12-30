import { describe, expect, it, vi } from "vitest";
import { lugarDe } from "../tres/bolillas-3d-mira";
import { planDePrueba } from "./bolillas-de-prueba";
import { aMundo, bolillaDe, estanciaDe, mapeoDe, radioDe } from "./bolillas-plan";
import { mapeoPlano } from "./bolillas";

// Solo la cuenta de dónde cae cada bolilla: sin PixiJS ni estadio.
vi.mock("./kit", () => ({ crearJuego: () => vi.fn(), INK: 0, CREAM: 0, CHIP_SCALE: 1.6 }));
vi.mock("./kit/anfitrion", () => ({ anfitrionTinkazo: {} }));
vi.mock("./stage", () => ({ mountPixi: vi.fn() }));
vi.mock("../../state", () => ({ auditaCon: () => false }));
vi.mock("../../sound", () => ({ isMuted: () => true }));
vi.mock("../tres/enchufe", () => ({}));
vi.mock("pixi.js", () => ({}));

/** Bolillas sin 3D, visto desde arriba. */
describe("el dibujo plano", () => {
  it("todas las bolillas quedan adentro de la pantalla toda la ronda: quien se prepara para tirar, quien espera y quien ya tiró", () => {
    for (const p of [{ w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }, { w: 1366, h: 768, k: 1.067, top: 82, bottom: 655 }]) for (const n of [2, 8, 12, 30, 200]) {
      const { datos: d } = planDePrueba(n, 1, 2), m = mapeoPlano(d, p), parada = p.w < p.h;
      // El hoyo no se mueve: la cámara del final lo busca en el mismo lugar.
      expect([m.cx, m.cy]).toEqual([mapeoDe(p).cx, mapeoDe(p).cy]);
      for (let t = 0; t <= d.duracion; t += 0.25) for (let i = 0; i < n; i++) {
        const b = bolillaDe(d, i, t), q = lugarDe(d, i, estanciaDe(d, i, t).ahora, parada), w = aMundo(m, b.p && b.donde === "tierra" ? b.p : { x: q.x, y: q.z }), r = radioDe(d, i, t) * m.e, caso = `${n} personas en ${p.w}, la ${i}, segundo ${t}`;
        expect(w.x - r, caso).toBeGreaterThanOrEqual(0);
        expect(w.x + r, caso).toBeLessThanOrEqual(p.w);
        expect(w.y - r, caso).toBeGreaterThanOrEqual(p.top);
        expect(w.y + r, caso).toBeLessThanOrEqual(p.bottom);
      }
    }
  });
});
