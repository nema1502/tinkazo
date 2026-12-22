// @vitest-environment jsdom
import { Box3, InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D, type Scene } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { ALTO_CON_OREJAS, TAM3D, ZC, escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { bordesDelMundo } from "./carrera-bordes";
import { enTanda } from "./carrera-caminata";
import { PANTALLAS_SOLIDOS, geometriaDe } from "./carrera-caminata-datos";
import { cajaDeLaLlama, cajaDelJinete, enSuDibujo, escenaDePrueba, type Medida } from "./carrera-3d-escena-prueba";
import { LLAMA_HOCICO, type Pantalla } from "./carrera-forma";
import { ctxDe } from "./carrera-prueba";
import { RECTA, planCarrera, type Datos } from "./carrera-show";
import { saltoFestejoEn } from "./carrera-zoom-final";
import { Odometro } from "./llama-marcha";

/**
 * Nada toca a nadie, en ningún tramo: se arma la escena 3D de verdad, se lee pieza por pieza lo que tiene de fijo (la cerca, la pirca, las piedras
 * blancas, la soga, la paja, los arcos con sus letreros, el portón) y se comprueba que ningún cuerpo de la carrera pase por ninguna.
 *
 * Lo que está en el camino a propósito tiene su propia prueba y acá no entra: las rocas, las matas y las piedritas de la lista
 * (`carrera-rocas.test.ts`, `carrera-piedritas.test.ts`), las vallas que se saltan y los postes que bajan antes de que se abra la recta
 * (`audit-solidos`).
 */

/** Lo que ocupa de verdad una llama con quien la monta, en las unidades de su dibujo: se mide de la escena, en las posturas de la carrera, y no de una lista. */
let cuerpo: Medida, brazos: Medida;
beforeAll(async () => {
  const d = planCarrera(ctxDe(8, 1)).datos, P = PANTALLAS_SOLIDOS[0]![1], e = await escenaDePrueba(mundoDe(d, P, geometriaDe(d, P)), { nombres: ["Ana", "Beto", "Nora", "Tito", "Rosa"], grupos: [[0, 1, 2, 3, 4]], afuera: [] });
  const paso = new Odometro((t) => ({ x: 250 * t, y: 0, esc: 1, ritmo: 1, apura: 1, visible: true }), 0.4);
  cuerpo = { atras: 0, adelante: 0, costado: 0, alto: 0 };
  brazos = { ...cuerpo };
  const juntar = (en: Medida, m: Medida): void => { for (const k of ["atras", "adelante", "costado", "alto"] as const) en[k] = Math.max(en[k], m[k]); };
  for (const kind of [null, "salto", "echada", "festejo"]) for (let p = 0; p <= 1; p += 0.1) {
    const gente = [0, 1, 2, 3, 4].map((persona) => ({ persona, x: 1000 + persona * 400, y: 400, salto: 0, esc: 1, velocidad: 1, momento: kind ? { kind, p: kind === "echada" ? p * 6 : p * 2 } : null, andar: paso.en(3 + p), semilla: 0.4 }));
    const escena = e.frame({ t: 3 + p, u: P.u, gente, campeona: 0, corona: kind === "festejo" ? p : -1 });
    for (const [i, c] of gente.entries()) {
      juntar(cuerpo, enSuDibujo(cajaDeLaLlama(escena, i), c, P.u, TAM3D));
      juntar(brazos, enSuDibujo(cajaDelJinete(escena, i), c, P.u, TAM3D));
    }
  }
}, 60_000);

/** Una pieza de la escena, en el mundo 3D. */
interface Pieza { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; que: string }
/** Lo que se pisa: la raya a cuadros, los charcos y el pasto corto de la cuesta. */
const SE_PISA = 0.35;
/** A qué altura va sentado quien monta, en unidades del dibujo de la llama. */
const LOMO = 50;

const colgada = (o: Object3D, de: Object3D): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === de) return true;
  return false;
};

function piezasDe(escena: Scene, alturaMaxima: number): Pieza[] {
  escena.updateMatrixWorld(true);
  const camara = escena.children.find((o) => (o as { isCamera?: boolean }).isCamera), out: Pieza[] = [], m = new Matrix4(), caja = new Box3(), v = new Vector3();
  escena.traverse((o) => {
    const malla = o as Mesh;
    if (!malla.isMesh || (camara && colgada(o, camara)) || o.userData.tipo || o.userData.figura || o.userData.aparte) return;
    const que = o.userData.que as string | undefined ?? malla.geometry.type;
    const sumar = (matriz: Matrix4): void => {
      caja.makeEmpty();
      const p = malla.geometry.getAttribute("position");
      if (p.count <= 90) for (let i = 0; i < p.count; i++) caja.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(matriz));
      else {
        if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
        caja.copy(malla.geometry.boundingBox as Box3).applyMatrix4(matriz);
      }
      if (caja.max.y < SE_PISA || caja.min.y > alturaMaxima) return;
      out.push({ x0: caja.min.x, x1: caja.max.x, y0: caja.min.y, y1: caja.max.y, z0: caja.min.z, z1: caja.max.z, que });
    };
    if ((o as InstancedMesh).isInstancedMesh) for (let i = 0; i < (o as InstancedMesh).count; i++) {
      (o as InstancedMesh).getMatrixAt(i, m);
      sumar(m.premultiply(o.matrixWorld));
    } else sumar(o.matrixWorld);
  });
  return out;
}

/** El mundo de una ronda, con la misma cuenta que la escena para todo lo que bordea el camino. */
function mundoDe(d: Datos, P: Pantalla, g: ReturnType<typeof geometriaDe>): Geometria3D {
  const u = P.u, Xs = g.F0 + d.distAbre * P.w, xDeT = (t: number): number => g.F0 + d.dist(t) * P.w, color = { color: 0, acento: 0 };
  const zonas: Geometria3D["zonas"] = [{ desde: -1e9, hasta: 0, tipo: "corral", ...color }];
  d.tramos.forEach((tr, i) => zonas.push({ desde: i ? xDeT(tr.t0) : 0, hasta: xDeT(tr.t1), tipo: tr.terreno, ...color }));
  zonas.push({ desde: d.tramos.length ? Xs : 0, hasta: 1e9, tipo: "recta", ...color });
  return {
    ...bordesDelMundo({ d, grupo: g.forma, corre: Math.max(g.tr.delta(), g.tr.apertura()), tanda: d.tandas.length ? g.ub.formaArena : null, carr: g.carr, Xs, u }),
    w: P.w, h: P.h, u, F0: g.F0, Xs, metaX: Xs + RECTA * P.w + LLAMA_HOCICO * g.carr.esc, gateX: g.ub.gateX, y0: g.forma.y0, y1: g.forma.y1, carY0: g.carr.y0, carY1: g.carr.y1, carN: g.carr.n,
    zonas, pasoPostes: 0.2 * P.w, conPorton: d.tandas.length > 0, conPortonesRecta: d.tiempos.echadas.length > 0, tAbre: d.tAbre,
    corral: d.tandas.length ? -g.ub.gateX + P.w * 0.7 : g.forma.profundidad + 370 * u, rotuloMeta: "META", rotuloSalida: "SALIDA", vallas: [], rocas: [],
  };
}

/** Los choques de una ronda en una pantalla, y cuántas veces se miró un cuerpo en cada parte. */
async function choques(d: Datos, P: Pantalla): Promise<{ peor: string[]; mirados: Record<string, number>; quienes: number; piezas: number }> {
  const g = geometriaDe(d, P), G = mundoDe(d, P, g), s = escala3D(P.u), piezas = piezasDe((await escenaDePrueba(G)).frame({}), (G.altoLlama + 30 * P.u) * s);
  // Por tramos de a dos unidades, para no comparar todo con todo.
  const CELDA = 2, celdas = new Map<number, Pieza[]>();
  for (const p of piezas) for (let c = Math.floor(p.x0 / CELDA); c <= Math.floor(p.x1 / CELDA); c++) celdas.set(c, [...(celdas.get(c) ?? []), p]);
  const mirados: Record<string, number> = { tandas: 0, corral: 0, grupo: 0, descansa: 0, recta: 0, meta: 0 }, quienes = new Set<number>(), hallados = new Set<string>();
  const mirar = (persona: number, c: { x: number; y: number; esc: number; alza?: number }, parte: string): void => {
    mirados[parte] = (mirados[parte] ?? 0) + 1;
    quienes.add(persona);
    const k = c.esc * TAM3D * s, alza = (c.alza ?? 0) * s, x = c.x * s, z = c.y * s * ZC;
    // La llama, del suelo a las orejas, y quien la monta, del lomo para arriba: con los brazos abiertos es más ancho que ella.
    for (const [m, desde] of [[cuerpo, 0], [brazos, LOMO]] as const) {
      const a = { x0: x - m.atras * k, x1: x + m.adelante * k, z0: z - m.costado * k, z1: z + m.costado * k, y0: desde * k + alza, y1: m.alto * k + alza };
      for (let q = Math.floor(a.x0 / CELDA); q <= Math.floor(a.x1 / CELDA); q++) for (const p of celdas.get(q) ?? []) {
        if (p.x1 <= a.x0 || p.x0 >= a.x1 || p.z1 <= a.z0 || p.z0 >= a.z1 || p.y0 >= a.y1 || (desde && p.y1 <= a.y0)) continue;
        hallados.add(`${parte}: ${p.que} en x ${p.x0.toFixed(1)}, z ${p.z0.toFixed(2)} a ${p.z1.toFixed(2)}, y ${p.y0.toFixed(1)} a ${p.y1.toFixed(1)}`);
      }
    }
  };
  d.tandas.forEach((h, i) => {
    for (let t = Math.max(0, h.t0 - 1); t < d.tSalida; t += 0.25) for (const p of h.miembros) {
      const e = enTanda(h, p, t, g.ub.formaArena, g.ub.arenaX, g.cam, d.tandas[i - 1]);
      if (e.que !== "oculta") mirar(p, e, "tandas");
    }
  });
  for (let t = d.tSalida - 1; t <= d.tCrown + 1.5; t += 0.2) for (const p of d.gente.length ? d.gente : d.lanes) {
    // Después del cruce cada una queda donde está, y quien ganó salta debajo del arco.
    const c = { ...g.tr.posicion(p, Math.min(t, d.tCrown)), ...(t > d.tCrown && p === d.campeona ? { alza: saltoFestejoEn(t - d.tCrown, P.u) } : {}) };
    if (c.visible) mirar(p, c, c.momento?.kind === "echada" ? "descansa" : t < d.tSalida ? "corral" : t < d.tAbre ? "grupo" : t < d.tCrown - 0.5 ? "recta" : "meta");
  }
  return { peor: [...hallados].slice(0, 6), mirados, quienes: quienes.size, piezas: piezas.length };
}

describe("nada toca a nadie, de la largada a la meta", () => {
  it("se mira con lo que mide la llama de verdad, con quien la monta", () => {
    // Si la llama cambia de forma, estas medidas cambian solas y todo lo de abajo se mira con ellas. Acá solo se cuida que se haya medido algo.
    expect(cuerpo.atras + cuerpo.adelante).toBeGreaterThan(70);
    expect(cuerpo.alto).toBeGreaterThan(90);
    // La escena pone las vigas con este alto: ni la llama ni quien la monta lo pasan.
    expect(Math.max(cuerpo.alto, brazos.alto)).toBeLessThanOrEqual(ALTO_CON_OREJAS);
    expect(cuerpo.costado).toBeGreaterThan(12);
    expect(brazos.costado).toBeGreaterThan(cuerpo.costado);
  });
  for (const [nombre, P] of PANTALLAS_SOLIDOS) for (const lote of [[2, 3, 5, 8], [12, 18, 24, 30], [34, 60], [120, 200]]) {
    it(`${nombre}, con ${lote.join(", ")} personas`, async () => {
      const mal: string[] = [];
      for (const n of lote) for (const semilla of n > 30 ? [1] : [1, 2]) {
        const d = planCarrera(ctxDe(n, semilla)).datos, r = await choques(d, P);
        // Si no miró a todos, en todas las partes, el verde no dice nada.
        expect(r.quienes, `con ${n} se miró a cada persona`).toBe(n);
        expect(r.piezas, "la escena tiene sus piezas").toBeGreaterThan(100);
        for (const [parte, veces] of Object.entries(r.mirados)) {
          if (parte === "tandas" && !d.tandas.length) continue;
          if ((parte === "descansa" || parte === "grupo") && !d.tiempos.echadas.length) continue;
          expect(veces, `con ${n} se miró: ${parte}`).toBeGreaterThan(0);
        }
        mal.push(...r.peor.map((x) => `${n} personas, ronda ${semilla}, ${x}`));
      }
      expect(mal).toEqual([]);
    });
  }
});

describe("la que se echa a descansar", () => {
  it("se abre hacia su lado de la fila, y la de la orilla de abajo lo hace hacia afuera", () => {
    let miradas = 0;
    for (const [, P] of PANTALLAS_SOLIDOS) for (const n of [12, 30, 60]) {
      const d = planCarrera(ctxDe(n, 1)).datos, g = geometriaDe(d, P);
      for (const e of d.tiempos.echadas) {
        const lado = g.tr.signoDe(e.quien), va = g.tr.posicion(e.quien, e.t - 1.1).y, queda = g.tr.posicion(e.quien, e.t + 3).y;
        expect((queda - va) * lado, `${n} personas, la ${e.quien}`).toBeGreaterThanOrEqual(-1e-6);
        miradas++;
      }
    }
    expect(miradas).toBeGreaterThan(50);
  });
});
