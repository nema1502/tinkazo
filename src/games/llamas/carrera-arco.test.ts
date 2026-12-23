// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ALTO_CON_OREJAS, TAM3D, ZC, escala3D } from "./carrera-3d-mapa";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { grupoFinal2D, proyectar } from "./carrera-camara";
import { correr, pantallaDe } from "./carrera-camara-prueba";
import { geometriaDe } from "./carrera-caminata-datos";
import { LLAMA_HOCICO } from "./carrera-forma";
import { FOTO, estadoFoto } from "./foto-de-llegada";
import { QUIETA } from "./llama-marcha";

/** El letrero de la meta en la foto de llegada, el cuadro que todos comparten: entra entero, en cualquier pantalla, y no tapa la cabeza de ninguna de las que pelean. */
vi.setConfig({ testTimeout: 60_000 });

async function enLaFoto(w: number, h: number, n: number, semilla = 3) {
  const P = pantallaDe(w, h), c = correr(n, semilla, P, 3), u = P.u, s = escala3D(u), grupo = geometriaDe(c.d, P).forma;
  const { vista, frame } = await escenaDePrueba({
    ...bordesDelMundo({ d: c.d, grupo, corre: 0, tanda: null, carr: c.carr, Xs: c.Xs, u }), w, h, u, F0: -100, Xs: c.Xs, metaX: c.metaX, gateX: 0, y0: grupo.y0, y1: grupo.y1,
    carY0: c.carr.y0, carY1: c.carr.y1, carN: c.carr.n, zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: c.d.tAbre, corral: 500, rotuloMeta: "META", rotuloSalida: "", vallas: [], rocas: [],
  });
  const foto = c.cuadros.find((q) => q.foto)!, dibujar = (q: typeof foto, corona: number) => {
    frame({ t: c.d.tCrown + corona, w, h, pose: q.pose, angosta: q.angosta ?? null, corona, foto: null, gente: q.puestos.map((p) => ({ ...p, salto: 0, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 })) });
    return vista.letreros()[0];
  };
  /** A qué distancia de la cámara va: más, más cerca. */
  const letreroZ = (): number => {
    let z = -Infinity;
    frame({ t: c.d.tCrown, w, h, pose: foto.pose, corona: 0 }).traverse((o) => void (o.userData.que === "letrero" && (z = Math.max(z, o.position.z))));
    return z;
  };
  return { c, foto, s, dibujar, letreroZ };
}

describe("el letrero de la meta en la foto de llegada", () => {
  for (const [w, h] of [[1366, 768], [1920, 1080], [2340, 1080], [1024, 768], [844, 390], [390, 844], [360, 640], [768, 1024]] as const) {
    it(`${w}x${h}: entra entero y deja libres las cabezas`, async () => {
      for (const n of [2, 3, 5, 8, 18]) {
        const { c, foto, s, dibujar, letreroZ } = await enLaFoto(w, h, n), m = dibujar(foto, 0)!, donde = `${n} personas`;
        expect(m, donde).toBeDefined();
        expect(m.y0, donde).toBeGreaterThanOrEqual(0);
        expect(m.x0, donde).toBeGreaterThanOrEqual(0);
        expect(m.x1, donde).toBeLessThanOrEqual(w);
        // Se lee desde lejos: nunca más chico que un nombre.
        expect(m.y1 - m.y0, donde).toBeGreaterThan(0.04 * h);
        const pelean = grupoFinal2D(foto.puestos.map((p) => ({ q: p.persona, nariz: p.x + LLAMA_HOCICO * p.esc })));
        for (const p of foto.puestos.filter((q) => pelean.includes(q.persona))) {
          const k = p.esc * TAM3D * s, orejas = proyectar(foto.pose, w, h, [p.x * s, ALTO_CON_OREJAS * k, p.y * s * ZC]).y;
          expect(m.y1, `${donde}, la ${p.persona}`).toBeLessThanOrEqual(orejas);
        }
        // Si baja, va adelante de la viga y del poste de este lado: vistos de canto le pasaban por el medio.
        if (m.y0 > 0.01 * h && m.y0 < 0.02 * h) expect(letreroZ(), donde).toBeGreaterThan(c.carr.y1 * s * ZC);
      }
    });
  }

  for (const [w, h] of [[1366, 768], [844, 390], [390, 844], [360, 640]] as const) it(`${w}x${h}: también entra entero de frente, los tres segundos de antes`, async () => {
    for (const n of [2, 5, 8]) {
      const { c, dibujar } = await enLaFoto(w, h, n), deFrente = c.cuadros.filter((q) => q.angosta);
      expect(deFrente.length).toBeGreaterThan(60);
      for (const q of deFrente.filter((_, i) => i % 15 === 0)) {
        const m = dibujar(q, -0.5);
        // Acostada y con muchas, el letrero queda más arriba que la pantalla.
        if (!m) {
          expect(w, `${n} personas`).toBeGreaterThan(h);
          continue;
        }
        expect(m.x0, `${n} personas`).toBeGreaterThanOrEqual(0);
        expect(m.x1, `${n} personas`).toBeLessThanOrEqual(w);
        expect(m.x1 - m.x0, `${n} personas`).toBeGreaterThan(0.1 * w);
      }
    }
  });

  it("después del golpe vuelve a su lugar sin saltar, y termina donde lo ve quien saltó el show", async () => {
    const uno = await enLaFoto(1366, 768, 8), otro = await enLaFoto(1366, 768, 8), fin = uno.c.cuadros.at(-1)!;
    uno.dibujar(uno.foto, 0);
    // Con la cámara quieta, lo que se mueve es el letrero.
    let antes = uno.dibujar(uno.foto, 0)!.y0;
    for (let t = 1 / 60; t < 0.7; t += 1 / 60) {
      const m = uno.dibujar(uno.foto, t);
      if (!m) break;
      expect(Math.abs(m.y0 - antes)).toBeLessThan(0.02 * 768);
      antes = m.y0;
    }
    expect(uno.dibujar(fin, 1)).toEqual(otro.dibujar(fin, 1));
    expect(estadoFoto(FOTO.golpe)?.gana).toBe(1);
  });
});
