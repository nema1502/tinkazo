// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Mesh } from "three";
import type { ConFiesta } from "../tres/fiesta";
import { escala3D, type Geometria3D, type Quienes3D } from "./carrera-3d-mapa";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";

/** Cambiar un nombre en la lista cambia quién monta, y nada más: lo que ya estaba moldeado se vuelve a usar. Moldear de cero trababa la página. */

const moldeados: string[] = [];
vi.mock("../tres/gente/ropa", async (original) => {
  const m = await original<typeof import("../tres/gente/ropa")>();
  return { ...m, moldearCuerpo: (...a: Parameters<typeof m.moldearCuerpo>) => (moldeados.push(`${a[1]}|${a[2]}`), m.moldearCuerpo(...a)) };
});

const PISTA: Geometria3D = {
  w: 1280, h: 720, u: 1, F0: -70, Xs: 0, metaX: 3000, gateX: -900, y0: -100, y1: 100, carY0: -100, carY1: 100, carN: 3, zonas: [], pasoPostes: 150, conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620,
  rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [], bordeCorral: { arriba: -120, abajo: 120 }, bordeMeta: { arriba: -120, abajo: 120 }, bordePista: { arriba: -120, abajo: 120 }, altoLlama: 130,
};
const quienes = (...nombres: string[]): Quienes3D => ({ nombres, grupos: [nombres.map((_, i) => i)] });

describe("cuando cambia un nombre de la lista", () => {
  it("con la misma gente no se vuelve a moldear nada, y con uno nuevo, a lo más lo suyo", async () => {
    const { vista } = await escenaDePrueba(PISTA, quienes("Ana", "Beto", "Nora"));
    expect(moldeados.length).toBeGreaterThan(0);
    moldeados.length = 0;
    vista.montar?.(quienes("Beto", "Nora", "Ana"));
    expect(moldeados).toEqual([]);
    vista.montar?.(quienes("Beto", "Nora", "Tito"));
    // Las tres distancias de una sola persona.
    expect(moldeados.length).toBeLessThanOrEqual(3);
    vista.destruir();
  });
});

describe("lo que la carrera le da a la fiesta de quien ganó", () => {
  it("la tarima va pasando la meta, a cada quien le toca su cinta para la cabeza, del cielo no cae nada y la gente la acomoda la fiesta", async () => {
    const { vista, frame } = await escenaDePrueba(PISTA, quienes("Ana", "Beto", "Nora"));
    frame({ corona: 0.1, campeona: 1 });
    const suya = vista as typeof vista & ConFiesta, f = suya.fiesta!({ ganadores: [1, 2], retrato: false })!;
    // La fiesta pone a todos alrededor de la tarima, con la cara a la vista: si la carrera dijera que ya los tiene, quien ganó festejaba sin nadie.
    expect(suya.conSuGente).toBeUndefined();
    expect(f.lugar.x).toBeGreaterThan(PISTA.metaX * escala3D(PISTA.u));
    // La gente que la rodea no llega a las llamas que quedaron en la meta.
    expect(f.lugar.x - f.ancho! / 2).toBeGreaterThan(PISTA.metaX * escala3D(PISTA.u));
    expect(f.cae).toBe("nada");
    const [una, otra] = [0, 1].map((k) => f.obsequio!(k)!);
    expect([una!.donde, otra!.donde]).toEqual(["cabeza", "cabeza"]);
    // Dos cintas, no una que pasa de cabeza en cabeza, y con la misma forma.
    expect(una!.cosa).not.toBe(otra!.cosa);
    expect((una!.cosa as Mesh).geometry).toBe((otra!.cosa as Mesh).geometry);
    expect(typeof f.gente?.donde).toBe("function");
    expect(() => f.gente!.sacar(1)).not.toThrow();
    vista.destruir();
  });
});
