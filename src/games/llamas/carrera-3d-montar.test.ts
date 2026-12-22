// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Geometria3D, Quienes3D } from "./carrera-3d-mapa";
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
const quienes = (...nombres: string[]): Quienes3D => ({ nombres, grupos: [nombres.map((_, i) => i)], afuera: [] });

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
