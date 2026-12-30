// @vitest-environment jsdom
import { Matrix4, Vector3, type Camera, type InstancedMesh, type Material, type Mesh, type PlaneGeometry, type Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { minimoPx, tamanoLetra } from "../pixi/kit/nombres";
import { planNombres } from "../nombres";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { camara3D, escala3D, type Camara2D } from "./carrera-3d-mapa";
import { acercaEnLaPista, cercaALaHora, correnPorSegundo, crearCamara3D } from "./carrera-camara";
import { correr, pantallaDe } from "./carrera-camara-prueba";
import { anchoAproximado, geometriaDe, type GeometriaDePrueba } from "./carrera-caminata-datos";
import type { Edicion } from "./carrera-edicion";
import { bajoDelMarcador, hudDe, vistaDelCorral, vistasAlLargar, LLEGA_A_LA_PISTA, type Pantalla } from "./carrera-forma";
import { EDICION_SALAR } from "./carrera-salar-edicion";
import type { Datos } from "./carrera-show";
import { tarjetaRetrato } from "./carrera-tarjeta";
import { QUIETA } from "./llama-marcha";

/** El letrero de la largada mientras la cámara lo deja atrás: en un celular pasaba por detrás del contador y se leía la mitad. */
vi.setConfig({ testTimeout: 60_000 });

/**
 * La cámara que se publica, cada décima desde la largada (`vistaCorral` y `vistaGrupo` de `carrera.ts`): en un celular larga de lejos, con el corral
 * debajo de la tarjeta de nombres, y en unos dos segundos llega a la pista siguiendo al frente del grupo. `ancla` es a qué altura del ancho va ese frente.
 */
function camaraDeLaRonda(d: Datos, g: GeometriaDePrueba, P: Pantalla): { alLargar: { s: number; cam: Camara2D }[]; en: Camara2D[] } {
  const { w, h, u } = P, { forma, tr } = g, nombreW = 110 * u, hud = hudDe(P), t0 = d.tSalida;
  const ancla = Math.max(0.5, Math.min(0.8, (forma.profundidad + (forma.arriba ? nombreW / 2 + forma.largo / 2 : nombreW + forma.largo)) / w + 0.03));
  const camX = (t: number): number => tr.frente(t) - (ancla - 0.5) * w, { formas } = planNombres(d.names), minimo = minimoPx("nombre", w, h);
  const alto = P.retrato ? tarjetaRetrato({ textos: d.names.map((_, i) => formas[i]?.[2] ?? ""), cortos: d.names.map((_, i) => formas[i]?.[1] ?? ""), medir: anchoAproximado, w, h, u, pxNominal: Math.max(tamanoLetra("nombre", u), minimo), pxMinimo: minimo, alto: P.bottom + 30 - hud.bajo - 8 * u }).h : 0;
  const corral = vistaDelCorral(P, forma, { camX: camX(t0), atras: P.retrato ? camX(t0) : Math.min(...d.gente.map((q) => tr.posicion(q, t0).x)), yTop: alto ? hud.bajo + 22 * u + alto : null });
  const cercas = acercaEnLaPista(P, forma, correnPorSegundo(d, g.cuerpo, (p) => forma.yPie(tr.filaDe(p))), ancla, hud.bajo + forma.altoNombre, P.bottom);
  const pide = (s: number): { x: number; y: number; z: number } => { const v = Math.min(1, s / LLEGA_A_LA_PISTA), k = v * v * (3 - 2 * v); return { x: camX(t0 + s), y: corral.y + (h / 2 - corral.y) * k, z: corral.z + (1 - corral.z) * k }; };
  const conLaPista = (v: { s: number; x: number; y: number; z: number }): Camara2D => { const c = cercaALaHora(cercas, v.s); return { x: v.x, y: v.y + (P.retrato ? c.baja : (0.03 * h) / v.z), zoom: v.z * c.k, rot: 0 }; };
  return { alLargar: vistasAlLargar(corral, pide).map((v) => ({ s: v.s, cam: conLaPista(v) })), en: vistasAlLargar(corral, pide, 15.9, 0.1).map(conLaPista) };
}

/**
 * Con `cuantas`, la cámara de la ronda: sigue al grupo desde la salida y en un celular se le va acercando (`acercaEnLaPista`). Con ocho o menos la recta
 * empieza en la largada, y la lleva el director del 3D, de más cerca. Sin `cuantas`, la de lejos.
 */
async function alPasar(w: number, h: number, cuantas = 0, edicion?: Edicion) {
  const P = pantallaDe(w, h), c = correr(cuantas || 24, 3, P, 1), g = geometriaDe(c.d, P), grupo = g.forma, esc = grupo.esc, deCerca = cuantas > 0 && c.d.tAbre - c.d.tSalida < 0.5, ronda = camaraDeLaRonda(c.d, g, P);
  const director = () => {
    const { cuadro } = crearCamara3D({ marco: { w, h, u: P.u }, tAbre: c.d.tAbre, tCrown: c.d.tCrown, tGolpe: c.tGolpe, metaX: c.metaX, carriles: { y0: c.carr.y0, y1: c.carr.y1, n: c.carr.n, esc: c.carr.esc } });
    return (t: number, cam: Camara2D) => {
      const base = camara3D(cam, w, h, P.u, esc), va = cuadro({ t, puestos: c.puestosEn(t), puestosEn: c.puestosEn, base, ganadora: c.d.campeona, golpeEn: null });
      return va.plano === "base" ? base : va.pose;
    };
  }, seMira = director(), alLargar = director();
  const { vista, frame } = await escenaDePrueba({
    ...bordesDelMundo({ d: c.d, grupo, corre: 0, tanda: null, carr: c.carr, Xs: c.Xs, u: P.u }), w, h, u: P.u, F0: g.F0, Xs: c.Xs, metaX: c.metaX, gateX: 0, y0: grupo.y0, y1: grupo.y1,
    carY0: c.carr.y0, carY1: c.carr.y1, carN: c.carr.n, zonas: [], pasoPostes: 0.2 * w, conPorton: false, conPortonesRecta: false, tAbre: c.d.tAbre, corral: 500, rotuloMeta: "", rotuloSalida: "A LA FIESTA", arribaHay: bajoDelMarcador(P), ...(cuantas && w < h ? { posesAlLargar: ronda.alLargar.map(({ s, cam }) => alLargar(c.d.tSalida + s, cam)) } : {}), vallas: [], rocas: [],
  }, undefined, edicion);
  /** Cuánto se ve cada parte del letrero, de 0 a 1: las letras y la tabla. */
  const pasan: ({ x: number; k: number; letras: number; tabla: number; x0: number; x1: number } & Partial<{ y0: number; y1: number }>)[] = [];
  const camaras: readonly Camara2D[] = cuantas ? ronda.en : Array.from({ length: 101 }, (_, i) => ({ x: -w + (i * w) / 40, y: h / 2, zoom: 1, rot: 0 }));
  let escena: Scene | null = null;
  for (const [i, cam] of camaras.entries()) {
    const { x, zoom: k } = cam;
    escena = frame({ t: 9, pose: deCerca ? seMira(c.d.tSalida + i / 10, cam) : null, w, h, u: P.u, cam, sigue: 0, gente: [{ persona: 0, x, y: (grupo.y0 + grupo.y1) / 2, esc, salto: 0, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 }] });
    const camara = escena.children.find((o) => (o as Camera).isCamera) as Camera, esquinas: Vector3[] = [];
    let letras = -1, tabla = -1;
    escena.traverse((o) => {
      const seVe = o.visible ? ((o as Mesh).material as Material | undefined)?.opacity ?? 0 : 0;
      if (o.userData.que === "letrero" && Math.abs(o.position.x) < 14) {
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

  it.each([[390, 844, 2], [390, 844, 5], [390, 844, 8], [390, 844, 12], [390, 844, 18], [390, 844, 24], [390, 844, 30], [412, 915, 12], [360, 640, 3], [360, 640, 8], [360, 640, 30], [412, 915, 18], [320, 568, 12], [768, 1024, 18], [800, 820, 18], [720, 760, 18], [900, 950, 18], [700, 780, 8]] as const)("en %i por %i y con %i, al largar está entero y a plena luz, y sigue así casi un segundo", async (w, h, n) => {
    const { pasan } = await alPasar(w, h, n);
    // Un cuadro cada décima. También en una ventana apenas más alta que ancha, donde nacía transparente.
    for (const m of pasan.slice(0, 6)) {
      expect(m.letras, `la cámara en ${m.x}`).toBe(1);
      expect(m.x1, `la cámara en ${m.x}`).toBeLessThanOrEqual(w);
    }
    expect(pasan.filter((m) => m.letras > 0.85 && m.x0 >= 0 && m.x1 <= w).length).toBeGreaterThanOrEqual(9);
  });

  it.each([[390, 844, 8, "siempre"], [390, 844, 12, "siempre"], [390, 844, 18, "siempre"], [360, 640, 30, "siempre"], [320, 568, 12, "siempre"], [768, 1024, 5, "siempre"], [768, 1024, 18, "siempre"], [390, 844, 18, "el Salar"], [360, 640, 30, "el Salar"], [768, 1024, 5, "el Salar"], [1366, 768, 18, "el Salar"]] as const)("en %i por %i y con %i, ni los banderines ni las luces cuelgan delante de las letras, y la soga sigue pegada al letrero, en la carrera de %s", async (w, h, n, cual) => {
    const { escena } = await alPasar(w, h, n, cual === "el Salar" ? EDICION_SALAR : undefined), m = new Matrix4(), postes: number[] = [], cuelgan: number[] = [];
    let de = Infinity, a = -Infinity;
    escena.traverse((o) => {
      if (o.userData.que === "letrero" && Math.abs(o.position.x) < 14) {
        const mitad = (o as Mesh<PlaneGeometry>).geometry.parameters.width / 2;
        [de, a] = [o.position.x - mitad, o.position.x + mitad];
      }
      const lista = o.userData.que === "postes de la soga" ? postes : o.userData.que === "lo que cuelga de la soga" ? cuelgan : null;
      if (lista) for (let i = 0; i < (o as InstancedMesh).count; i++) {
        (o as InstancedMesh).getMatrixAt(i, m);
        lista.push(m.elements[12]!);
      }
    });
    expect(a).toBeLessThan(14);
    expect(cuelgan.length).toBeGreaterThan(20);
    expect([...postes, ...cuelgan].filter((x) => x > de - 0.1 && x < a + 0.1)).toEqual([]);
    if (w > h) return;
    // Los postes que había antes del letrero siguen, y del otro lado el primero va pegado a su poste: el fondo no queda pelado.
    const salto = 0.2 * w * escala3D(pantallaDe(w, h).u);
    expect(Math.min(...postes.filter((x) => x > a)) - a).toBeLessThan(0.6 * salto);
    expect(Math.min(...cuelgan.filter((x) => x > a)) - a).toBeLessThan(0.6 * salto + 1);
    if (de > 1.6 * salto) expect(postes.filter((x) => x < de).length).toBeGreaterThan(1);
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
