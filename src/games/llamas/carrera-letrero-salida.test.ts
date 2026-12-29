// @vitest-environment jsdom
import { Matrix4, Vector3, type Camera, type InstancedMesh, type Material, type Mesh, type PlaneGeometry, type Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { camara3D } from "./carrera-3d-mapa";
import { acercaEnLaPista, cercaALaHora, correnPorSegundo, crearCamara3D } from "./carrera-camara";
import { correr, pantallaDe } from "./carrera-camara-prueba";
import { geometriaDe } from "./carrera-caminata-datos";
import type { Edicion } from "./carrera-edicion";
import { bajoDelMarcador, hudDe } from "./carrera-forma";
import { EDICION_SALAR } from "./carrera-salar-edicion";
import { QUIETA } from "./llama-marcha";

/** El letrero de la largada mientras la cámara lo deja atrás: en un celular pasaba por detrás del contador y se leía la mitad. */
vi.setConfig({ testTimeout: 60_000 });

/**
 * Con `cuantas`, la cámara de la ronda: sigue al grupo desde la salida y en un celular se le va acercando (`acercaEnLaPista`). Con ocho o menos la recta
 * empieza en la largada, y la lleva el director del 3D, de más cerca. Sin `cuantas`, la de lejos.
 */
async function alPasar(w: number, h: number, cuantas = 0, edicion?: Edicion) {
  const P = pantallaDe(w, h), c = correr(cuantas || 24, 3, P, 1), g = geometriaDe(c.d, P), grupo = g.forma, esc = grupo.esc, deCerca = cuantas > 0 && c.d.tAbre - c.d.tSalida < 0.5;
  const director = () => {
    const { cuadro } = crearCamara3D({ marco: { w, h, u: P.u }, tAbre: c.d.tAbre, tCrown: c.d.tCrown, tGolpe: c.tGolpe, metaX: c.metaX, carriles: { y0: c.carr.y0, y1: c.carr.y1, n: c.carr.n, esc: c.carr.esc } });
    return (t: number) => cuadro({ t, puestos: c.puestosEn(t), puestosEn: c.puestosEn, base: camara3D({ x: g.F0 - 0.22 * w, y: h / 2, zoom: 1, rot: 0 }, w, h, P.u, esc), ganadora: c.d.campeona, golpeEn: null }).pose;
  }, seMira = director();
  const { vista, frame } = await escenaDePrueba({
    ...bordesDelMundo({ d: c.d, grupo, corre: 0, tanda: null, carr: c.carr, Xs: c.Xs, u: P.u }), w, h, u: P.u, F0: g.F0, Xs: c.Xs, metaX: c.metaX, gateX: 0, y0: grupo.y0, y1: grupo.y1,
    carY0: c.carr.y0, carY1: c.carr.y1, carN: c.carr.n, zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: c.d.tAbre, corral: 500, rotuloMeta: "", rotuloSalida: "A LA FIESTA", arribaHay: bajoDelMarcador(P), ...(deCerca ? { poseAlLargar: director()(c.d.tSalida) } : {}), vallas: [], rocas: [],
  }, undefined, edicion);
  /** Cuánto se ve cada parte del letrero, de 0 a 1: las letras y la tabla. */
  const pasan: ({ x: number; k: number; letras: number; tabla: number; x0: number; x1: number } & Partial<{ y0: number; y1: number }>)[] = [];
  const horas = correnPorSegundo(c.d, g.cuerpo, (p) => grupo.yPie(g.tr.filaDe(p))), cercas = acercaEnLaPista(P, grupo, horas, 0.72, hudDe(P).bajo + grupo.altoNombre, P.bottom);
  const camaras = cuantas
    ? Array.from({ length: 160 }, (_, i) => ({ x: g.tr.frente(c.d.tSalida + i / 10) - 0.22 * w, ...cercaALaHora(cercas, i / 10) }))
    : Array.from({ length: 101 }, (_, i) => ({ x: -w + (i * w) / 40, k: 1, baja: 0 }));
  let escena: Scene | null = null;
  for (const [i, { x, k, baja }] of camaras.entries()) {
    escena = frame({ t: 9, pose: deCerca ? seMira(c.d.tSalida + i / 10) : null, w, h, u: P.u, cam: { x, y: h / 2 + baja, zoom: k, rot: 0 }, sigue: 0, gente: [{ persona: 0, x, y: (grupo.y0 + grupo.y1) / 2, esc, salto: 0, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 }] });
    const camara = escena.children.find((o) => (o as Camera).isCamera) as Camera, esquinas: Vector3[] = [];
    let letras = -1, tabla = -1;
    escena.traverse((o) => {
      const seVe = o.visible ? ((o as Mesh).material as Material | undefined)?.opacity ?? 0 : 0;
      if (o.userData.que === "letrero" && Math.abs(o.position.x) < 9) {
        letras = Math.max(letras, seVe);
        // El plano entero de las letras, que en el navegador lo llenan: el lienzo de mentira las mide angostas.
        const p = (o as Mesh).geometry.getAttribute("position");
        for (let i = 0; i < p.count; i++) esquinas.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camara));
      }
      if (o.userData.que === "tabla de la largada") tabla = seVe;
    });
    const m = vista.letreros()[0];
    pasan.push({ x, k, letras, tabla, ...m, x0: ((Math.min(...esquinas.map((q) => q.x)) + 1) / 2) * w, x1: ((Math.max(...esquinas.map((q) => q.x)) + 1) / 2) * w });
  }
  return { P, pasan, escena: escena! };
}

describe("el letrero de la largada", () => {
  it.each([[390, 844], [360, 640], [414, 896], [768, 1024], [375, 667], [360, 720], [360, 800], [412, 915], [430, 932]] as const)("en %i por %i pasa por debajo del contador y de la cinta, se lo llega a leer entero, y no queda detrás de quienes ya salieron", async (w, h) => {
    const { P, pasan } = await alPasar(w, h), u = P.u, contador = bajoDelMarcador(P), cinta = hudDe(P).cinta;
    const seVen = pasan.filter((m) => m.letras > 0 && m.y0 !== undefined);
    for (const m of seVen) {
      expect(m.x0, `la cámara en ${m.x}`).toBeGreaterThan(100 * u);
      expect(m.y0, `la cámara en ${m.x}`).toBeGreaterThanOrEqual(contador);
    }
    const enteros = seVen.filter((m) => m.x1 <= w);
    expect(enteros.length).toBeGreaterThan(0);
    for (const m of enteros) expect(m.y0, `la cámara en ${m.x}`).toBeGreaterThanOrEqual(cinta.y + cinta.h / 2);
  });

  it.each([[390, 844, 8], [390, 844, 18], [390, 844, 30], [360, 640, 8], [360, 640, 18], [360, 640, 30], [412, 915, 18], [768, 1024, 18]] as const)("en %i por %i y con %i, mientras la cámara se acerca a la pista, se lo ve un rato y se apaga antes de llegar al contador y a la cinta", async (w, h, n) => {
    const { P, pasan } = await alPasar(w, h, n), u = P.u, contador = bajoDelMarcador(P), cinta = hudDe(P).cinta;
    const seVen = pasan.filter((m) => m.letras > 0 && m.y0 !== undefined);
    // Un segundo largo, además de todo lo que se ve antes de salir.
    expect(seVen.length).toBeGreaterThan(10);
    for (const m of seVen) {
      expect(m.x0, `la cámara en ${m.x}`).toBeGreaterThan(100 * u);
      expect(m.y0, `la cámara en ${m.x}, ${m.k} más cerca`).toBeGreaterThanOrEqual(Math.max(contador, cinta.y + cinta.h / 2));
    }
  });

  it.each([[390, 844, 2], [390, 844, 5], [390, 844, 8], [390, 844, 18], [390, 844, 30], [360, 640, 3], [360, 640, 8], [360, 640, 30], [412, 915, 18], [320, 568, 12], [768, 1024, 18], [800, 820, 18], [720, 760, 18], [900, 950, 18], [700, 780, 8]] as const)("en %i por %i y con %i, al largar está entero y a plena luz, y sigue así casi un segundo", async (w, h, n) => {
    const { pasan } = await alPasar(w, h, n);
    // Un cuadro cada décima. También en una ventana apenas más alta que ancha, donde nacía transparente.
    for (const m of pasan.slice(0, 6)) {
      expect(m.letras, `la cámara en ${m.x}`).toBe(1);
      expect(m.x1, `la cámara en ${m.x}`).toBeLessThanOrEqual(w);
    }
    expect(pasan.filter((m) => m.letras > 0.85 && m.x0 >= 0 && m.x1 <= w).length).toBeGreaterThanOrEqual(9);
  });

  it.each([[390, 844, 18, "siempre"], [360, 640, 30, "siempre"], [320, 568, 12, "siempre"], [768, 1024, 18, "siempre"], [390, 844, 18, "el Salar"], [360, 640, 30, "el Salar"], [1366, 768, 18, "el Salar"]] as const)("en %i por %i y con %i, la soga empieza pasando el letrero: ni los banderines ni las luces cuelgan delante de las letras, en la carrera de %s", async (w, h, n, cual) => {
    const { escena } = await alPasar(w, h, n, cual === "el Salar" ? EDICION_SALAR : undefined), m = new Matrix4();
    let letras = Infinity, soga = Infinity;
    escena.traverse((o) => {
      if (o.userData.que === "letrero" && Math.abs(o.position.x) < 9) letras = o.position.x + (o as Mesh<PlaneGeometry>).geometry.parameters.width / 2;
      if (o.userData.que === "postes de la soga") for (let i = 0; i < (o as InstancedMesh).count; i++) {
        (o as InstancedMesh).getMatrixAt(i, m);
        soga = Math.min(soga, m.elements[12]!);
      }
    });
    expect(letras).toBeLessThan(10);
    expect(soga).toBeLessThan(40);
    expect(soga).toBeGreaterThan(letras + 0.6);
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
    expect(pasan.some((m) => m.y0 !== undefined && m.x0 < 0.05 * 1366)).toBe(true);
  });
});
