// @vitest-environment jsdom
import { Box3, InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D, type Scene } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { ALTO_CON_OREJAS, TAM3D, ZC, escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { bordesDelMundo } from "./carrera-bordes";
import { enTanda } from "./carrera-caminata";
import { PANTALLAS_SOLIDOS, geometriaDe, pantallaDe } from "./carrera-caminata-datos";
import { cajaDeLaLlama, cajaDelJinete, enSuDibujo, escenaDePrueba, rebanadasDeLaLlama, rebanadasDelJinete, seMeteEnSuCuello, type Medida } from "./carrera-3d-escena-prueba";
import { SE_ASOMA } from "./carrera-3d-jinetes";
import { LLEGADA_ANTES, crearCamara3D } from "./carrera-camara";
import { pantallaDe as pantallaDeLaSala } from "./carrera-camara-prueba";
import { LLAMA_HOCICO, type Pantalla } from "./carrera-forma";
import { ctxDe } from "./carrera-prueba";
import { picnicDe } from "./carrera-picnic";
import { RECTA, planCarrera, type Datos } from "./carrera-show";
import { saltoFestejoEn } from "./carrera-zoom-final";
import { FOTO } from "./foto-de-llegada";
import { CADERA, GIRO_MAX, Odometro } from "./llama-marcha";

/**
 * Nada toca a nadie, en ningún tramo: se arma la escena 3D de verdad, se lee pieza por pieza lo que tiene de fijo (la cerca, la pirca, las piedras
 * blancas, la soga, la paja, los arcos con sus letreros, el portón) y se comprueba que ningún cuerpo de la carrera pase por ninguna.
 *
 * Lo que está en el camino a propósito tiene su propia prueba y acá no entra: las rocas, las matas y las piedritas de la lista
 * (`carrera-rocas.test.ts`, `carrera-piedritas.test.ts`), las vallas que se saltan y los postes que bajan antes de que se abra la recta
 * (`audit-solidos`).
 *
 * De frente, en los últimos tres segundos, la pista se angosta y las llamas no: ese tramo se mira aparte, con las llamas y quienes las montan tal como
 * quedan en la escena, contra todo lo fijo y también entre vecinos.
 */

/** Cuánto dobla: derecho, lo más que gira la llama y lo más que se inclina quien la monta. */
const DOBLA = [0, GIRO_MAX, 0.3 / 1.4] as const;
/** Todo lo que le puede pasar a una llama de camino. */
const POSTURAS = [null, "salto", "echada", "festejo", "tropiezo", "malsalto", "plantada", "piedra", "escupe", "escupido", "ventarron", "trote"] as const;
/**
 * Lo que ocupa de verdad una llama y quien la monta, en las unidades de su dibujo, para cada una de `DOBLA`: se mide de la escena, en las posturas de la
 * carrera, y no de una lista.
 */
const cuerpo: Medida[] = [], brazos: Medida[] = [];
beforeAll(async () => {
  const d = planCarrera(ctxDe(8, 1)).datos, P = PANTALLAS_SOLIDOS[0]![1], e = await escenaDePrueba(mundoDe(d, P, geometriaDe(d, P)), { nombres: ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo"], grupos: [[0, 1, 2, 3, 4, 5]] });
  const paso = new Odometro((t) => ({ x: 250 * t, y: 0, esc: 1, ritmo: 1, apura: 1, visible: true }), 0.4);
  const juntar = (en: Medida[], i: number, m: Medida): void => {
    const suma = (en[i] ??= { atras: 0, adelante: 0, costado: 0, alto: 0 });
    for (const k of ["atras", "adelante", "costado", "alto"] as const) suma[k] = Math.max(suma[k], m[k]);
  };
  for (const kind of POSTURAS) for (let p = 0; p <= 1; p += 0.1) {
    // Las seis hacen lo mismo y doblan distinto: para un lado y para el otro.
    const gente = [0, 1, 2, 3, 4, 5].map((persona) => ({
      persona, x: 1000 + persona * 400, y: 400, salto: 0, esc: 1, velocidad: 1, momento: kind ? { kind, p: kind === "echada" ? p * 6 : kind === "festejo" ? p * 2 : p, giro: 1 } : null,
      andar: { ...paso.en(3 + p), vira: (persona % 2 ? -1 : 1) * DOBLA[persona >> 1]! }, semilla: 0.4,
    }));
    const escena = e.frame({ t: 3 + p, u: P.u, gente, campeona: 0, corona: kind === "festejo" ? p : -1 });
    for (const [i, c] of gente.entries()) {
      juntar(cuerpo, i >> 1, enSuDibujo(cajaDeLaLlama(escena, i), c, P.u, TAM3D));
      juntar(brazos, i >> 1, enSuDibujo(cajaDelJinete(escena, i), c, P.u, TAM3D));
    }
  }
}, 60_000);

/** Lo que ocupa doblando `vira`: entre dos de las medidas, lo que corresponde. */
function medidaEn(m: readonly Medida[], vira: number): Medida {
  const v = Math.min(DOBLA[2], Math.abs(vira)), i = v > DOBLA[1] ? 1 : 0, k = (v - DOBLA[i]!) / (DOBLA[i + 1]! - DOBLA[i]!), a = m[i]!, b = m[i + 1]!, en = (q: keyof Medida): number => a[q] + (b[q] - a[q]) * k;
  return { atras: en("atras"), adelante: en("adelante"), costado: en("costado"), alto: en("alto") };
}

/** Una pieza de la escena, en el mundo 3D. */
interface Pieza { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; que: string }
/** Lo que se pisa: la raya a cuadros, los charcos y el pasto corto de la cuesta. */
const SE_PISA = 0.35;
/** A qué altura va sentado quien monta, en unidades del dibujo de la llama. */
const LOMO = 50;

/** Una sala de gente: sus puntos los pone la placa, y se la mide aparte. */
const conDatos = (o: Object3D): boolean => !!((o as Mesh).material as { userData?: { datos?: unknown } } | undefined)?.userData?.datos;
const colgada = (o: Object3D, de: Object3D): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === de) return true;
  return false;
};

function piezasDe(escena: Scene, alturaMaxima: number): Pieza[] {
  escena.updateMatrixWorld(true);
  const camara = escena.children.find((o) => (o as { isCamera?: boolean }).isCamera), out: Pieza[] = [], m = new Matrix4(), caja = new Box3(), v = new Vector3();
  escena.traverse((o) => {
    const malla = o as Mesh;
    if (!malla.isMesh || (camara && colgada(o, camara)) || o.userData.tipo || o.userData.figura || o.userData.aparte || conDatos(o)) return;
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
    picnic: picnicDe({ d, tr: g.tr, arena: d.tandas.length ? g.ub.formaArena : null, arenaX: g.ub.arenaX, caminata: g.cam, rocas: [] }),
  };
}

/** Cada cuánto se mira. Entre una mirada y la otra se cuenta todo lo que barrió el cuerpo: nada queda en el medio, por rápido que vaya. */
const PASO = 0.1;
/** Por tramos de a dos unidades, para no comparar todo con todo. */
const CELDA = 2;
/**
 * Lo que se pueden rozar dos vecinas de frente, en el mundo 3D. Se comparan cajas, que son un poco más anchas que la lana, y con ocho carriles en un
 * celular parado hay rondas en que se pisan hasta 0,07, según la ropa que le toca a cada quien.
 */
const ROCE = 0.1;
type EnElPiso = { x: number; y: number; esc: number; alza?: number };
const enCeldas = (piezas: readonly Pieza[]): Map<number, Pieza[]> => {
  const celdas = new Map<number, Pieza[]>();
  for (const p of piezas) for (let c = Math.floor(p.x0 / CELDA); c <= Math.floor(p.x1 / CELDA); c++) celdas.set(c, [...(celdas.get(c) ?? []), p]);
  return celdas;
};
const comoEs = (p: Pieza): string => `${p.que} en x ${p.x0.toFixed(1)}, z ${p.z0.toFixed(2)} a ${p.z1.toFixed(2)}, y ${p.y0.toFixed(1)} a ${p.y1.toFixed(1)}`;

/** Los choques de una ronda en una pantalla, y a quiénes se miró en cada parte. */
async function choques(d: Datos, P: Pantalla): Promise<{ peor: string[]; mirados: Record<string, Set<number>>; piezas: readonly Pieza[] }> {
  const g = geometriaDe(d, P), G = mundoDe(d, P, g), s = escala3D(P.u);
  const piezas = piezasDe((await escenaDePrueba(G, { nombres: d.names, grupos: [] })).frame({}), (G.altoLlama + 30 * P.u) * s), celdas = enCeldas(piezas);
  const mirados: Record<string, Set<number>> = { tandas: new Set(), corral: new Set(), grupo: new Set(), descansa: new Set(), recta: new Set(), meta: new Set() }, hallados = new Set<string>();
  /** Recorre el camino de una persona, de `t0` a `t1`. */
  const seguir = (persona: number, t0: number, t1: number, en: (t: number) => (EnElPiso & { parte: string }) | null): void => {
    let antes: EnElPiso | null = null, doblaba = 0;
    for (let i = 0; t0 + i * PASO <= t1; i++) {
      const c = en(t0 + i * PASO);
      if (!c) {
        antes = null;
        continue;
      }
      (mirados[c.parte] as Set<number>).add(persona);
      const de: EnElPiso = antes ?? c, vira = antes ? ((c.y - de.y) * ZC) / Math.max(Math.abs(c.x - de.x), PASO * CADERA * c.esc * TAM3D) : 0, dobla = Math.max(Math.abs(vira), doblaba);
      const k = Math.max(c.esc, de.esc) * TAM3D * s, alza = Math.min(c.alza ?? 0, de.alza ?? 0) * s, tope = Math.max(c.alza ?? 0, de.alza ?? 0) * s;
      const x0 = Math.min(c.x, de.x) * s, x1 = Math.max(c.x, de.x) * s, z0 = Math.min(c.y, de.y) * s * ZC, z1 = Math.max(c.y, de.y) * s * ZC;
      // La llama, del suelo a las orejas, y quien la monta, del lomo para arriba: con los brazos abiertos es más ancho que ella.
      for (const [m, desde] of [[medidaEn(cuerpo, dobla), 0], [medidaEn(brazos, dobla), LOMO]] as const) {
        const a = { x0: x0 - m.atras * k, x1: x1 + m.adelante * k, z0: z0 - m.costado * k, z1: z1 + m.costado * k, y0: desde * k + alza, y1: m.alto * k + tope };
        for (let q = Math.floor(a.x0 / CELDA); q <= Math.floor(a.x1 / CELDA); q++) for (const p of celdas.get(q) ?? []) {
          if (p.x1 <= a.x0 || p.x0 >= a.x1 || p.z1 <= a.z0 || p.z0 >= a.z1 || p.y0 >= a.y1 || (desde && p.y1 <= a.y0)) continue;
          hallados.add(`${c.parte}: ${comoEs(p)}`);
        }
      }
      // Lo que dobla se reparte entre un paso y el que sigue (`Odometro`).
      doblaba = Math.abs(vira);
      antes = c;
    }
  };
  d.tandas.forEach((h, i) => {
    for (const p of h.miembros) seguir(p, Math.max(0, h.t0 - 1), d.tSalida, (t) => {
      const e = enTanda(h, p, t, g.ub.formaArena, g.ub.arenaX, g.cam, d.tandas[i - 1], i === d.tandas.length - 1);
      return e.que === "oculta" ? null : { ...e, parte: "tandas" };
    });
  });
  for (const p of d.gente.length ? d.gente : d.lanes) seguir(p, d.tSalida - 1, d.tCrown + 1.5, (t) => {
    // Después del cruce cada una queda donde está, y quien ganó salta debajo del arco.
    const c = { ...g.tr.posicion(p, Math.min(t, d.tCrown)), ...(t > d.tCrown && p === d.campeona ? { alza: saltoFestejoEn(t - d.tCrown, P.u) } : {}) };
    return c.visible ? { ...c, parte: c.momento?.kind === "echada" ? "descansa" : t < d.tSalida ? "corral" : t < d.tAbre ? "grupo" : t < d.tCrown - 0.5 ? "recta" : "meta" } : null;
  });
  return { peor: [...hallados].slice(0, 6), mirados, piezas };
}

/** El cabeza a cabeza, de frente: lo que toca a cada una y a quien la monta, con lo fijo y con la de al lado. */
async function choquesDeFrente(d: Datos, P: Pantalla): Promise<{ peor: string[]; miradas: number; alcance: number; tapan: number[] }> {
  const g = geometriaDe(d, P), G = mundoDe(d, P, g), s = escala3D(P.u), { frame } = await escenaDePrueba(G, { nombres: d.names, grupos: [d.lanes] });
  const puestosEn = (t: number) => d.lanes.map((persona) => ({ ...g.tr.posicion(persona, t), persona })), hallados = new Set<string>();
  const camara = crearCamara3D({ marco: { w: P.w, h: P.h, u: P.u }, tAbre: d.tAbre, tCrown: d.tCrown, tGolpe: d.tCrown + FOTO.golpe, metaX: G.metaX, carriles: { y0: g.carr.y0, y1: g.carr.y1, n: g.carr.n, esc: g.carr.esc } });
  const pasos = new Map(d.lanes.map((p) => [p, new Odometro((t) => { const c = g.tr.posicion(p, t); return { x: c.x, y: c.y * ZC, esc: c.esc * TAM3D, ritmo: 1, apura: 1, visible: t > d.tAbre && c.visible }; }, (p * 0.618) % 1)]));
  const alto = 8 * g.carr.esc * TAM3D * s;
  let miradas = 0, alcance = 0;
  const tapan: number[] = [];
  for (let i = 0; i < 6; i++) {
    const t = d.tCrown - LLEGADA_ANTES + 0.02 + (i * (LLEGADA_ANTES - 0.05)) / 5, puestos = puestosEn(t);
    const { angosta, pose } = camara.cuadro({ t, puestos, puestosEn, base: { pos: [0, 5, 20], mira: [0, 0, 0], fov: 0.4, giro: 0 }, ganadora: -1, golpeEn: null });
    if (!angosta) throw new Error("no es la toma de frente");
    const escena = frame({ t, w: P.w, h: P.h, u: P.u, pose, angosta, gente: puestos.map((c) => ({ persona: c.persona, x: c.x, y: c.y, esc: c.esc, salto: c.alza ?? 0, velocidad: 1, momento: c.momento, andar: pasos.get(c.persona)!.en(t), semilla: 0.4 })) });
    const piezas = piezasDe(escena, Infinity), postes = piezas.filter((p) => p.que === "poste de la meta"), celdas = enCeldas(piezas), orden = puestos.map((c, k) => ({ k, y: c.y })).sort((a, b) => a.y - b.y).map((o) => o.k);
    const cuerpos = orden.map((k) => ({ llama: rebanadasDeLaLlama(escena, k, alto), jinete: rebanadasDelJinete(escena, k, alto) }));
    for (const [j, c] of cuerpos.entries()) {
      const pie = angosta.z + (puestos[orden[j]!]!.y * s * ZC - angosta.z) * angosta.k;
      for (const [que, cajas] of Object.entries(c)) for (const b of cajas) {
        if (!b) continue;
        miradas++;
        // El poste está entre la cámara y ellas: aunque todavía no llegaron a la línea, si comparten costado se lo ve encima de una cara.
        expect(postes).toHaveLength(2);
        for (const p of postes) if (p.z1 > b.min.z && p.z0 < b.max.z) hallados.add(`${que} detrás del poste, z ${p.z0.toFixed(2)}`);
        if (que === "jinete") alcance = Math.max(alcance, (Math.max(b.max.z - pie, pie - b.min.z) * 8) / alto);
        for (let q = Math.floor(b.min.x / CELDA); q <= Math.floor(b.max.x / CELDA); q++) for (const p of celdas.get(q) ?? []) if (p.x1 > b.min.x && p.x0 < b.max.x && p.z1 > b.min.z && p.z0 < b.max.z && p.y1 > b.min.y && p.y0 < b.max.y) hallados.add(`${que}: ${comoEs(p)}`);
      }
      // A la altura de la cara de quien monta, qué parte de su ancho queda detrás del cuello y la cabeza de su llama.
      for (const r of [8, 9]) {
        const a = c.llama[r], b = c.jinete[r];
        if (a && b) tapan.push(Math.max(0, Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z)) / (b.max.z - b.min.z));
      }
      const otra = cuerpos[j + 1];
      if (otra) for (const [a, unas] of Object.entries(c)) for (const [b, otras] of Object.entries(otra)) unas.forEach((x, r) => {
        const y = otras[r];
        if (y && x.intersectsBox(y) && Math.min(x.max.z - y.min.z, y.max.z - x.min.z) > ROCE) hallados.add(`${a} con ${b} de al lado, ${(x.max.z - y.min.z).toFixed(2)}, ${d.lanes.length} carriles`);
      });
    }
  }
  return { peor: [...hallados].slice(0, 6), miradas, alcance, tapan };
}

describe("nada toca a nadie, de la largada a la meta", () => {
  it("se mira con lo que mide la llama de verdad, con quien la monta", () => {
    // Si la llama cambia de forma, estas medidas cambian solas y todo lo de abajo se mira con ellas. Acá solo se cuida que se haya medido algo.
    for (const [i, c] of cuerpo.entries()) {
      expect(c.atras + c.adelante).toBeGreaterThan(70);
      expect(c.alto).toBeGreaterThan(90);
      // La escena pone las vigas con este alto: ni la llama ni quien la monta lo pasan.
      expect(Math.max(c.alto, brazos[i]!.alto)).toBeLessThanOrEqual(ALTO_CON_OREJAS);
      expect(c.costado).toBeGreaterThan(12);
      expect(brazos[i]!.costado).toBeGreaterThan(12);
    }
    // Doblando ocupan más de costado: la nariz se va para un lado, y quien la monta se inclina.
    expect(cuerpo[1]!.costado).toBeGreaterThan(cuerpo[0]!.costado);
    expect(brazos[2]!.costado).toBeGreaterThan(brazos[1]!.costado);
  });
  it("quien monta nunca se mete en el cuello de su llama, tampoco mientras ella se echa", async () => {
    const d = planCarrera(ctxDe(8, 1)).datos, P = PANTALLAS_SOLIDOS[0]![1], e = await escenaDePrueba(mundoDe(d, P, geometriaDe(d, P)), { nombres: ["Ana", "Beto", "Nora"], grupos: [[0, 1, 2]] });
    const paso = new Odometro((t) => ({ x: 250 * t, y: 0, esc: 1, ritmo: 1, apura: 1, visible: true }), 0.4), mete: Record<string, number> = {};
    for (const kind of POSTURAS) for (let i = 0; i <= 24; i++) {
      const p = (kind === "echada" ? 6 : kind === "festejo" ? 2 : 1) * (i / 24), t = 3 + p / 2;
      const escena = e.frame({ t, u: P.u, gente: [0, 1, 2].map((persona) => ({ persona, x: 1000 + persona * 400, y: 400, salto: 0, esc: 1, velocidad: 1, momento: kind ? { kind, p, giro: 1 } : null, andar: paso.en(t + persona / 9), semilla: 0.4 })) });
      for (const persona of [0, 1, 2]) mete[String(kind)] = Math.max(mete[String(kind)] ?? 0, seMeteEnSuCuello(escena, persona));
    }
    // Un pelo de lana, de los noventa y tantos que mide de alto. Al escupir da vuelta la cabeza hacia quien la monta, y según el peinado
    // que le toca a cada nombre va de 1,4 a 2,05 (medido con noventa nombres): el tope es de cualquiera, no de estos tres.
    for (const [kind, cuanto] of Object.entries(mete)) expect(cuanto, `${kind}: ${JSON.stringify(mete)}`).toBeLessThan(2.2);
  }, 30_000);
  for (const [nombre, P] of PANTALLAS_SOLIDOS) for (const lote of [[2, 3, 5, 8], [12, 18, 24, 30], [34, 60], [120, 200]]) {
    it(`${nombre}, con ${lote.join(", ")} personas`, async () => {
      const mal: string[] = [];
      for (const n of lote) for (const semilla of n > 30 ? [1] : [1, 2]) {
        const d = planCarrera(ctxDe(n, semilla)).datos, r = await choques(d, P);
        // Si no miró a todos, cada uno en cada parte en que está, el verde no dice nada.
        const echadas = d.tiempos.echadas.map((e) => e.quien), corren = d.gente.length ? d.gente : d.lanes;
        const debe: Record<string, readonly number[]> = { tandas: d.tandas.flatMap((h) => h.miembros), corral: corren, grupo: echadas.length ? d.lanes : [], descansa: echadas, recta: d.lanes, meta: d.lanes };
        for (const [parte, quienes] of Object.entries(debe)) for (const p of quienes) expect(r.mirados[parte]!.has(p), `con ${n}, la persona ${p} en: ${parte}`).toBe(true);
        expect(new Set(Object.values(r.mirados).flatMap((q) => [...q])).size, `con ${n} se miró a cada persona`).toBe(n);
        expect(r.piezas.length, "la escena tiene sus piezas").toBeGreaterThan(100);
        expect(r.piezas.some((p) => p.que === "poste de la meta"), "los postes de la meta").toBe(true);
        mal.push(...r.peor.map((x) => `${n} personas, ronda ${semilla}, ${x}`));
      }
      expect(mal).toEqual([]);
    });
  }
});

describe("nada toca a nadie, con los márgenes de la escena de verdad", () => {
  // Las de arriba llevan las medidas de `audit-solidos`. En la sala la barra de arriba y la de abajo miden otra cosa, y con eso cambia por dónde corren las tandas.
  for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1366, 768], [2340, 1080]] as const) {
    it(`${w}x${h}`, async () => {
      const mal: string[] = [];
      for (const n of [5, 18, 60, 200]) {
        const r = await choques(planCarrera(ctxDe(n, 1)).datos, pantallaDeLaSala(w, h));
        expect(new Set(Object.values(r.mirados).flatMap((q) => [...q])).size).toBe(n);
        mal.push(...r.peor.map((x) => `${n} personas, ${x}`));
      }
      expect(mal).toEqual([]);
    });
  }
});

describe("nada toca a nadie, de frente", () => {
  for (const [nombre, P] of [...PANTALLAS_SOLIDOS, ["768x1024", pantallaDe(768, 1024)] as [string, Pantalla]]) {
    it(`${nombre}: ni los postes de la meta, ni la cerca, ni quien va al lado`, async () => {
      const mal: string[] = [], tapan: number[] = [];
      let alcance = 0;
      for (const n of [2, 3, 5, 8, 18, 60]) for (const semilla of [1, 2]) {
        const d = planCarrera(ctxDe(n, semilla)).datos, r = await choquesDeFrente(d, P);
        expect(r.miradas, `con ${n}`).toBeGreaterThan(d.lanes.length * 60);
        alcance = Math.max(alcance, r.alcance);
        tapan.push(...r.tapan);
        mal.push(...r.peor.map((x) => `${n} personas, ronda ${semilla}, ${x}`));
      }
      expect(mal).toEqual([]);
      // Con esto se abren los postes: si quien monta llega más lejos, el número está mal aunque hoy no toque nada.
      expect(alcance).toBeLessThanOrEqual(SE_ASOMA);
      expect(alcance).toBeGreaterThan(SE_ASOMA - 8);
      // Y se le ve la cara a quien monta: el cuello de su llama va para el otro lado.
      expect(tapan.reduce((a, b) => a + b, 0) / tapan.length).toBeLessThan(0.3);
    });
  }
});

describe("el costado de la meta", () => {
  it("queda atrás de la pista, con todos los que se quedaron en el camino, y nadie de los que corren llega hasta ahí", async () => {
    for (const [nombre, P] of PANTALLAS_SOLIDOS) for (const n of [18, 60, 200]) {
      const d = planCarrera(ctxDe(n, 1)).datos, g = geometriaDe(d, P), G = mundoDe(d, P, g), s = escala3D(P.u), quienes = G.picnic!.mantas.map((m) => m.persona);
      const { frame } = await escenaDePrueba(G, { nombres: d.names, grupos: [quienes] }), borde = G.bordePista.arriba * s * ZC;
      const escena = frame({ t: d.tCrown, w: P.w, h: P.h, u: P.u, cam: { x: G.metaX, y: P.h / 2, zoom: 1, rot: 0 }, campeona: d.campeona, corona: -1 });
      for (let i = 0; i < quienes.length; i += 9) {
        const caja = cajaDelJinete(escena, i);
        // La escena de prueba es la de un equipo justo, y aun así se ven todos.
        expect(caja.isEmpty(), `${nombre}, ${n}, ${i}`).toBe(false);
        expect(borde - caja.max.z, `${nombre}, ${n}, ${i}`).toBeGreaterThan(1);
      }
    }
  });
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
