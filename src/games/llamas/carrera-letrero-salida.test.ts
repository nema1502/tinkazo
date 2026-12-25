// @vitest-environment jsdom
import type { Material, Mesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { acercaEnLaPista, cercaALaHora, correnPorSegundo } from "./carrera-camara";
import { correr, pantallaDe } from "./carrera-camara-prueba";
import { geometriaDe } from "./carrera-caminata-datos";
import { bajoDelMarcador, hudDe } from "./carrera-forma";
import { QUIETA } from "./llama-marcha";

/** El letrero de la largada mientras la cámara lo deja atrás: en un celular pasaba por detrás del contador y se leía la mitad. */
vi.setConfig({ testTimeout: 60_000 });

/** Con `cuantas`, la cámara de la ronda: sigue al grupo desde la salida y en un celular se le va acercando (`acercaEnLaPista`). Sin eso, la de lejos. */
async function alPasar(w: number, h: number, cuantas = 0) {
  const P = pantallaDe(w, h), c = correr(cuantas || 24, 3, P, 1), g = geometriaDe(c.d, P), grupo = g.forma, esc = grupo.esc;
  const { vista, frame } = await escenaDePrueba({
    ...bordesDelMundo({ d: c.d, grupo, corre: 0, tanda: null, carr: c.carr, Xs: c.Xs, u: P.u }), w, h, u: P.u, F0: g.F0, Xs: c.Xs, metaX: c.metaX, gateX: 0, y0: grupo.y0, y1: grupo.y1,
    carY0: c.carr.y0, carY1: c.carr.y1, carN: c.carr.n, zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: c.d.tAbre, corral: 500, rotuloMeta: "", rotuloSalida: "A LA FIESTA", arribaHay: bajoDelMarcador(P), vallas: [], rocas: [],
  });
  /** Cuánto se ve cada parte del letrero, de 0 a 1: las letras y la tabla. */
  const pasan: ({ x: number; k: number; letras: number; tabla: number } & Partial<{ x0: number; x1: number; y0: number; y1: number }>)[] = [];
  const horas = correnPorSegundo(c.d, g.cuerpo, (p) => grupo.yPie(g.tr.filaDe(p))), cercas = acercaEnLaPista(P, grupo, horas, 0.72, hudDe(P).bajo + grupo.altoNombre, P.bottom);
  const camaras = cuantas
    ? Array.from({ length: 160 }, (_, i) => ({ x: g.tr.frente(c.d.tSalida + i / 10) - 0.22 * w, ...cercaALaHora(cercas, i / 10) }))
    : Array.from({ length: 101 }, (_, i) => ({ x: -w + (i * w) / 40, k: 1, baja: 0 }));
  for (const { x, k, baja } of camaras) {
    const escena = frame({ t: 9, w, h, u: P.u, cam: { x, y: h / 2 + baja, zoom: k, rot: 0 }, sigue: 0, gente: [{ persona: 0, x, y: (grupo.y0 + grupo.y1) / 2, esc, salto: 0, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 }] });
    let letras = -1, tabla = -1;
    escena.traverse((o) => {
      const seVe = o.visible ? ((o as Mesh).material as Material | undefined)?.opacity ?? 0 : 0;
      if (o.userData.que === "letrero" && Math.abs(o.position.x) < 1) letras = Math.max(letras, seVe);
      if (o.userData.que === "tabla de la largada") tabla = seVe;
    });
    const m = vista.letreros()[0];
    pasan.push({ x, k, letras, tabla, ...m });
  }
  return { P, pasan };
}

describe("el letrero de la largada", () => {
  it.each([[390, 844], [360, 640], [414, 896], [768, 1024], [375, 667], [360, 720], [360, 800], [412, 915], [430, 932]] as const)("en %i por %i pasa por debajo del contador y de la cinta, se lo llega a leer entero, y no queda detrás de quienes ya salieron", async (w, h) => {
    const { P, pasan } = await alPasar(w, h), u = P.u, contador = bajoDelMarcador(P), cinta = hudDe(P).cinta;
    const seVen = pasan.filter((m) => m.letras > 0 && m.x0 !== undefined);
    for (const m of seVen) {
      expect(m.x0, `la cámara en ${m.x}`).toBeGreaterThan(100 * u);
      expect(m.y0, `la cámara en ${m.x}`).toBeGreaterThanOrEqual(contador);
    }
    const enteros = seVen.filter((m) => m.x1! <= w);
    expect(enteros.length).toBeGreaterThan(0);
    for (const m of enteros) expect(m.y0, `la cámara en ${m.x}`).toBeGreaterThanOrEqual(cinta.y + cinta.h / 2);
  });

  it.each([[390, 844, 8], [390, 844, 18], [390, 844, 30], [360, 640, 8], [360, 640, 18], [360, 640, 30], [412, 915, 18], [768, 1024, 18]] as const)("en %i por %i y con %i, mientras la cámara se acerca a la pista, se lo ve un rato y se apaga antes de llegar al contador y a la cinta", async (w, h, n) => {
    const { P, pasan } = await alPasar(w, h, n), u = P.u, contador = bajoDelMarcador(P), cinta = hudDe(P).cinta;
    const seVen = pasan.filter((m) => m.letras > 0 && m.x0 !== undefined);
    // Un segundo largo, además de todo lo que se ve antes de salir.
    expect(seVen.length).toBeGreaterThan(10);
    for (const m of seVen) {
      expect(m.x0, `la cámara en ${m.x}`).toBeGreaterThan(100 * u);
      expect(m.y0, `la cámara en ${m.x}, ${m.k} más cerca`).toBeGreaterThanOrEqual(Math.max(contador, cinta.y + cinta.h / 2));
    }
  });

  it.each([[390, 844], [360, 640]] as const)("en %i por %i la tabla se apaga con sus letras: nunca queda vacía", async (w, h) => {
    const { pasan } = await alPasar(w, h);
    for (const m of pasan) expect(m.tabla, `la cámara en ${m.x}`).toBe(m.letras);
    expect(pasan.some((m) => m.tabla === 1)).toBe(true);
    expect(pasan.some((m) => m.tabla > 0.02 && m.tabla < 1)).toBe(true);
    expect(pasan.at(-1)?.tabla).toBe(0);
  });

  it("en una pantalla acostada, donde pasa debajo del contador, no se apaga", async () => {
    const { pasan } = await alPasar(1366, 768);
    expect(pasan.some((m) => m.x0 !== undefined && m.x0 < 0.05 * 1366)).toBe(true);
  });
});
