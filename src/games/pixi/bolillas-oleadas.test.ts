import { Container, Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { sembrar } from "./kit/azar";
import type { DefJuego, Kit } from "./kit/tipos";
import type { Datos } from "./bolillas-plan";
import { bolillasPixi, bolillasPixi3D } from "./bolillas";

// El kit entrega la definición sin montar un navegador. Las dos escenas arman y dibujan nodos Pixi reales.
vi.mock("./kit", () => ({ INK: 0, crearJuego: (def: unknown) => def }));
vi.mock("./kit/anfitrion", () => ({ anfitrionTinkazo: {} }));
vi.mock("./stage", () => ({ mountPixi: vi.fn() }));
vi.mock("../../sound", () => ({ isMuted: () => true }));
vi.mock("../tres/enchufe", () => ({ enchufar3D: (_s: unknown, montar?: () => unknown) => montar?.(), entradaBase: () => ({}) }));

for (const motor of ["2D", "3D"]) {
  describe(`Bolillas ${motor}: nombres de la clasificatoria`, () => {
    function montar(n: number, ganadores = [3]) {
      const frame = vi.fn();
      const juego = (motor === "2D" ? bolillasPixi : bolillasPixi3D(() => ({ frame, pantallaDe: () => null, destruir: vi.fn() }))) as unknown as DefJuego<Datos, unknown>;
      const nombres = Array.from({ length: n }, (_, i) => `P${i}`);
      const rng = sembrar(7);
      const plan = juego.plan({ nombres, ganadores, rng, ronda: "a".repeat(64), idioma: "es", txt: (c) => c,
        azar: () => 0.5, historia: (actores, ganador) => writeStory(rng, actores, ganador) });
      const scene = new Container(), hud = new Container();
      const k = {
        nombres, pantalla: () => ({ w: 960, h: 600, k: 1, top: 90, bottom: 500 }),
        cam: { cut: vi.fn(), shake: vi.fn(), toScreen: (x: number) => ({ x }) }, sonido: { una: vi.fn() },
        S: { scene, hud, bg: new Container(), color: () => 0, chip: (nombre: string) => {
          const c = new Graphics().rect(0, 0, 120, 32).fill(0xffffff);
          c.label = nombre;
          return c;
        } },
      } as unknown as Kit;
      const e = juego.arma(k, plan);
      const visibles = (t: number) => {
        juego.cuadro(k, plan, e, t);
        const leer = (c: Container): string[] => !c.visible || !c.alpha ? [] : nombres.includes(c.label) ? [c.label] : c.children.flatMap(leer);
        return [...leer(scene), ...leer(hud)].sort();
      };
      return { visibles, nombres, plan, frame, scene, k };
    }

    it("sin rival se identifica el primer premio durante el casi y se retira al coronar", () => {
      const premios = Array.from({ length: 12 }, (_, i) => 17 - i);
      const { visibles, plan, k } = montar(18, premios);
      expect(visibles(plan.datos.casi.t - 0.01)).toEqual([]);
      expect(visibles(plan.duracion - 0.05)).toEqual(["P17"]);
      Object.assign(k, { coronado: true });
      expect(visibles(plan.duracion)).toEqual([]);
      expect(plan.datos.ganadores).toEqual(premios);
    });

    if (motor === "2D") {
      it("la tiza viaja con las canicas al acercarse la cámara", () => {
        const { scene, visibles, plan } = montar(18, Array.from({ length: 12 }, (_, i) => i));
        visibles(plan.duracion - 0.05);
        // La tiza ocupa el diámetro de la troya: 90 % de la franja de 410 px.
        expect(scene.children.some((c) => c instanceof Graphics && c.width >= 369)).toBe(true);
      });

      it("las estelas del golpe final no tapan la ficha ni la canica", () => {
        const { visibles, plan } = montar(18);
        const trazo = vi.spyOn(Graphics.prototype, "stroke");
        try {
          expect(visibles(plan.datos.tiros.at(-1)!.t)).toEqual(["P3"]);
          const anchos = trazo.mock.calls.map(([s]) => typeof s === "object" && s && "width" in s ? Number(s.width) : 0);
          expect(Math.max(...anchos)).toBeLessThan(18.45); // diámetro del vidrio
        } finally {
          trazo.mockRestore();
        }
      });
    }

    it.each([12, 18, 30, 200])("muestra a los %i y retira cada oleada a su hora, incluso al saltar", (n) => {
      const { visibles, nombres, plan, frame } = montar(n);
      const inicial = [...nombres].sort();
      expect(visibles(0)).toEqual(inicial);
      const quedan = new Set(nombres);
      for (const o of plan.datos.oleadas) {
        expect(visibles(o.t - 0.01)).toEqual([...quedan].sort());
        for (const i of o.gente) quedan.delete(nombres[i]!);
        expect(visibles(o.t)).toEqual([...quedan].sort());
      }
      expect(visibles(plan.datos.tTroya)).toEqual([]);
      expect(visibles(0)).toEqual(inicial);
      expect(plan.datos.ganadores).toEqual([3]);
      expect(frame.mock.calls.length > 0).toBe(motor === "3D");
    });
  });
}
