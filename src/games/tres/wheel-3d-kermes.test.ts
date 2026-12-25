import { Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, type BufferGeometry, type InstancedBufferGeometry, type Material, type MeshBasicMaterial, type Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T_CROWN, T_LOCK } from "../pixi/wheel-beats";
import { T_TINC } from "../pixi/wheel-historia";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import { crearFiesta } from "./fiesta/escena";
import { Basura, type Motor3D } from "./motor";
import { fabricaRueda, type EntradaRueda, type VistaRueda3D } from "./wheel-3d";
import { GOLPE_3D, PARTE_DE_QUIEN_GANO, zoomALaCara } from "../pixi/wheel-corona";
import { ACERCA, ENTRA_EN, MIRA_ARRIBA } from "../pixi/wheel-luz";
import { letraMinima, unidadDePantalla } from "../pixi/letra";
import { COMODA, OJOS, PASO_DEL_NOMBRE, ROZA, SE_RECONOCE, caraDe, colitaDe, enSuBaranda, lugarDeLosNombres, lugarDelCartelito, nombresDeLaGrada, renglonesDeLaBaranda } from "../pixi/wheel-nombres";
import { asientosDeLosPremios, huecosDeLosPremios } from "./wheel-3d-gente";
import { ANCHO_PERSONA, FAROL_DE_MAS, MEDIO_GORRO, claveDelPlano, enFarolDeMas, enPixelesDe, planoDe, quienesSeVen, ruedaParada, seVe, tribunaPara, type Parada } from "./wheel-3d-plano";
import { anguloCamara, poseRueda } from "./wheel-3d";
import { escala3D } from "./camara";
import { planNombres } from "../nombres";
import { quienEsQuien } from "../../quien-es-quien";
import { moldesGuardados } from "./gente/gente";

/** Cuántas veces se moldeó el cuerpo de alguien. */
const moldeados = vi.hoisted(() => ({ cuerpos: 0 }));
vi.mock("./gente/ropa", async (original) => {
  const real = await original<typeof import("./gente/ropa")>();
  return { ...real, moldearCuerpo: (...a: Parameters<typeof real.moldearCuerpo>) => (moldeados.cuerpos++, real.moldearCuerpo(...a)) };
});

/**
 * La kermés de la ruleta: dónde se para la gente, que a todas se les vea la cara y que ninguna tape la rueda, que quien gana no se
 * distinga antes de que la rueda se trabe, que la llama del centro no quede cabeza abajo y que todo se suelte al cerrar.
 */

/** Las pantallas anchas del show, con el radio y el lugar que les da `wheel.ts` en el 3D, y el borde de la caja del relator. */
const ANCHAS = {
  laptop: { w: 1366, h: 768, R: 266, cx: 683, cy: 383, abajo: 660 },
  televisor: { w: 1920, h: 1080, R: 398, cx: 960, cy: 542, abajo: 971 },
  proyector: { w: 1024, h: 768, R: 240, cx: 512, cy: 370, abajo: 660 },
  "celular girado": { w: 844, h: 390, R: 125, cx: 422, cy: 214, abajo: 283 },
};
/** En una parada, la rueda depende de cuánta gente hay: arriba, la barra de 100, y abajo, los 118 del relator. */
const enUnCelular = (w: number, h: number) => (n: number) => {
  const u = Math.min(w / 420, h / 900), abajo = h - 118 - 2 * u;
  return { w, h, abajo, ...ruedaParada({ w, h, u, arriba: 100, abajo }, n) };
};
const CELULARES = { celular: enUnCelular(390, 844), "celular con las barras del navegador": enUnCelular(390, 664), "celular bajo": enUnCelular(375, 667), "celular angosto y bajo": enUnCelular(360, 640), "celular chico": enUnCelular(320, 568) };
type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pantalla = { w: number; h: number; R: number; cx: number; cy: number; abajo: number };
const PANTALLAS: Record<string, (n: number) => Pantalla> = { ...Object.fromEntries(Object.entries(ANCHAS).map(([k, q]) => [k, () => q])), ...CELULARES };
const CUANTAS = [2, 3, 5, 8, 12, 18, 24, 30, 40, 48, 60, 61, 200];

describe.each(Object.entries(PANTALLAS))("la gente en las gradas: %s", (_, en) => {
  const planoPara = (n: number) => planoDe(en(n)), { alta } = planoPara(12), { w: ancho, h: altura } = en(12);
  const gradas = (n: number) => tribunaPara(quienesSeVen(n).length, planoPara(n));

  it("cada persona tiene su lugar: nadie pisa a nadie, todas se ven enteras a lo ancho y nadie está encima de la rueda ni de su tarima", () => {
    for (const n of CUANTAS) {
      const { paradas } = gradas(n), p = planoPara(n);
      expect(paradas).toHaveLength(quienesSeVen(n).length);
      paradas.forEach((a, i) => {
        const medio = (a.alto * ANCHO_PERSONA) / 2, v = seVe(p, a.z, alta ? 1 : ACERCA);
        // Con su gorro y todo. En un celular parado, el ala puede rozar el borde.
        const gorro = a.alto * MEDIO_GORRO * (alta ? 0.84 : 1);
        expect(a.x - gorro, `${n}: ${i}`).toBeGreaterThanOrEqual(v.x0 - 1e-9);
        expect(a.x + gorro, `${n}: ${i}`).toBeLessThanOrEqual(v.x1 + 1e-9);
        // La tarima va de -1,3 a 1,3 y de -1,37 a 0,13.
        expect(Math.abs(a.x) - medio >= 1.3 - 1e-9 || a.z > 0.13, `${n}: ${i}`).toBe(true);
        for (const b of paradas.slice(i + 1)) expect(Math.abs(a.z - b.z) > 0.4 * a.alto || Math.abs(a.x - b.x) >= a.alto * ANCHO_PERSONA, `${n}: ${i}`).toBe(true);
      });
    }
  });

  it("todas pisan: en el suelo la primera fila, y cada una de atrás en su escalón, con su baranda adelante", () => {
    for (const n of CUANTAS) {
      const { paradas, escalones, vallas } = gradas(n), suelo = Math.min(...paradas.map((a) => a.y));
      for (const a of paradas) {
        const debajo = escalones.filter((e) => Math.abs(a.x - e.x) <= e.ancho / 2 && Math.abs(a.z - e.z) <= e.hondo / 2 + 1e-9);
        expect(Math.max(suelo, ...debajo.map((e) => e.arriba)), `${n}`).toBeCloseTo(a.y, 9);
        expect(vallas.some((v) => v.z > a.z && v.z - a.z < 0.3 * a.alto && v.y === a.y && a.x > v.x0 && a.x < v.x1), `${n}`).toBe(true);
      }
      // La baranda va por debajo de la cintura.
      for (const v of vallas) expect(v.alto).toBeLessThan((paradas[0] as Parada).alto * 0.3);
    }
  });

  it("la luz pasa siempre a quien está al lado: el orden de la lista va en zigzag", () => {
    for (const n of CUANTAS.filter((x) => x > 3)) {
      const { paradas } = gradas(n), mitad = alta ? 0 : Math.ceil(paradas.length / 2);
      paradas.forEach((a, i) => {
        const b = paradas[i + 1];
        if (!b || i + 1 === mitad) return;
        const cerca = Math.hypot(a.x - b.x, a.y - b.y);
        // En la misma fila, quien sigue; al cambiar de fila, la de arriba o la de abajo.
        expect(cerca, `${n}: de ${i} a ${i + 1}`).toBeLessThan(a.alto * 1.9);
      });
      if (!alta) paradas.forEach((a, i) => expect(Math.sign(a.x), `${n}: ${i}`).toBe(i < mitad ? -1 : 1));
    }
  });

  /** Lo que se ve de cada una con la cámara de verdad: de la barbilla a la frente, y su cabeza entera con el gorro. */
  const vistas = (n: number, zoom: number, t: number): { cara: Rect; cuerpo: Rect; z: number }[] => deCerca(n, zoom, t).gente;
  const deCerca = (n: number, zoom: number, t: number) => {
    const q = en(n), s = escala3D(q.h / 720), k = s * q.R, { az, el } = anguloCamara(t), camara = new PerspectiveCamera();
    const reposo = { x: q.w / 2 - q.cx, y: q.h / 2 - q.cy }, y = zoom > 1 ? -MIRA_ARRIBA * q.R : reposo.y;
    aplicarPose(camara, poseRueda({ t, w: q.w, h: q.h, u: q.h / 720, cam: { x: reposo.x, y, zoom, rot: 0, sacudonX: 0, sacudonY: 0 } }, s, az, el), q.w / q.h);
    const v = new Vector3(), punto = (x: number, yy: number, z: number): [number, number] => {
      v.set(x * k, yy * k, z * k).project(camara);
      return [((v.x + 1) / 2) * q.w, ((1 - v.y) / 2) * q.h];
    };
    const caja = (a: Parada, abajo: number, arriba: number, medio: number): Rect => {
      const [x0, y0] = punto(a.x - medio * a.alto, a.y + arriba * a.alto, a.z), [x1, y1] = punto(a.x + medio * a.alto, a.y + abajo * a.alto, a.z);
      return { x0, y0, x1, y1 };
    };
    return { punto, gente: gradas(n).paradas.map((a) => ({ cara: caja(a, 0.62, 0.92, 0.15), cuerpo: caja(a, 0.45, 1.08, 0.2), z: a.z })) };
  };
  /** La coronilla y el alto de cada una en la pantalla, como los lee `wheel.ts`. */
  const lasCabezas = (n: number, zoom: number) => {
    const { punto } = deCerca(n, zoom, 13);
    return { punto, cabezas: gradas(n).paradas.map((a) => {
      const [x, y] = punto(a.x, a.y + 1.02 * a.alto, a.z);
      return { x, y, alto: (punto(a.x, a.y, a.z)[1] - y) / 1.02 };
    }) };
  };

  it("a todas se les ve la cara, entera y sin nadie adelante, con la cámara de cada tramo", () => {
    for (const n of CUANTAS) for (const [zoom, t] of alta ? [[ENTRA_EN, 0.2], [1, 5], [1, 13]] as const : [[ENTRA_EN, 0.2], [1, 5], [ACERCA, 13]] as const) {
      const todas = vistas(n, zoom, t), q = en(n);
      todas.forEach((a, i) => {
        expect(a.cara.x0, `${n}: ${i}`).toBeGreaterThan(0);
        expect(a.cara.x1, `${n}: ${i}`).toBeLessThan(q.w);
        expect(a.cara.y0, `${n}: ${i}`).toBeGreaterThan(0);
        expect(a.cara.y1, `${n}: ${i}`).toBeLessThan(alta ? q.abajo : q.h);
        const area = (a.cara.x1 - a.cara.x0) * (a.cara.y1 - a.cara.y0);
        let tapada = 0;
        for (const b of todas) if (b.z > a.z + 0.01) tapada += Math.max(0, Math.min(a.cara.x1, b.cuerpo.x1) - Math.max(a.cara.x0, b.cuerpo.x0)) * Math.max(0, Math.min(a.cara.y1, b.cuerpo.y1) - Math.max(a.cara.y0, b.cuerpo.y0));
        expect(tapada / area, `${n}: ${i}, a ${zoom}`).toBeLessThan(0.12);
      });
    }
  });

  it("el foquito de cada una se ve: nadie lo tapa, y no le tapa la cara a nadie", () => {
    for (const n of CUANTAS) {
      const { punto, gente } = deCerca(n, alta ? 1 : ACERCA, 13), t = gradas(n), q = en(n);
      t.focos.forEach((f, i) => {
        const r = 0.04 * (t.paradas[0] as Parada).alto, [x0, y0] = punto(f.x - r, f.y + r, f.z), [x1, y1] = punto(f.x + r, f.y - r, f.z), x = (x0 + x1) / 2, y = (y0 + y1) / 2;
        expect(x0 > 0 && x1 < q.w && y0 > 0 && y1 < (alta ? q.abajo : q.h), `${n}: ${i} afuera`).toBe(true);
        gente.forEach(({ cara: c, cuerpo: b, z }, j) => {
          if (z > f.z + 0.01) expect(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1, `${n}: a ${i} lo tapa ${j}`).toBe(false);
          expect(x0 < c.x1 && x1 > c.x0 && y0 < c.y1 && y1 > c.y0, `${n}: ${i} tapa a ${j}`).toBe(false);
        });
      });
    }
  });

  it("con varios premios, ningún farol de más le tapa la cara a nadie, esté donde esté en el borde", () => {
    for (const n of CUANTAS) {
      const { punto, gente } = deCerca(n, alta ? 1 : ACERCA, 13);
      // La cara es redonda: 1 es su borde y 0, el medio. El aro ya le roza el cachete a quien está al lado, y es lo más que se permite.
      let adentro = Infinity;
      for (let a = 0; a < 360; a += 3) for (const [x, y] of [[0, 1.33], [-0.108, 1.24], [0.108, 1.24], [-0.1, 1.1], [0.1, 1.1]] as const) {
        const r = enFarolDeMas(y), m = x * FAROL_DE_MAS.chico, g = (a * Math.PI) / 180;
        const [px, py] = punto(Math.sin(g) * r + Math.cos(g) * m, Math.cos(g) * r - Math.sin(g) * m, FAROL_DE_MAS.frente + 0.17 * FAROL_DE_MAS.chico);
        for (const { cara: c } of gente) adentro = Math.min(adentro, Math.hypot((2 * px - c.x0 - c.x1) / (c.x1 - c.x0), (2 * py - c.y0 - c.y1) / (c.y1 - c.y0)));
      }
      expect(adentro, `${n}`).toBeGreaterThan(0.75);
    }
  });

  it("el cartelito de quien tiene la luz no tapa la cara de nadie, no queda más cerca de otra y su colita no le pasa por encima a nadie", () => {
    const k = unidadDePantalla(ancho, altura), letra = letraMinima(k), w = letra * 0.6 * 13 + letra, h = letra * 2.1, zona = { x0: 8 * k, x1: ancho - 8 * k, y0: 20 * k, y1: en(12).abajo };
    // Con más de veinticuatro no hay cartelitos: nombra la placa del gajo.
    for (const n of CUANTAS.filter((x) => x <= 24)) {
      const { cabezas, punto } = lasCabezas(n, alta ? 1 : ACERCA), [cx, cy] = punto(0, 0, 0), r = punto(1, 0, 0)[0] - cx;
      const disco = { x0: cx - 0.8 * r, x1: cx + 0.8 * r, y0: cy - 0.95 * r, y1: cy + 0.6 * r }, sin: number[] = [];
      cabezas.forEach((de, i) => {
        const caras = cabezas.filter((_, j) => j !== i).map(caraDe), l = lugarDelCartelito({ de, w, h, zona, caras, ocupado: [disco] });
        if (!l) return void sin.push(i);
        const c = { x0: l.x - w / 2, x1: l.x + w / 2, y0: l.y - h / 2, y1: l.y + h / 2 };
        for (const o of [caraDe(de), ...caras, disco]) expect(l.x - w / 2 < o.x1 && l.x + w / 2 > o.x0 && l.y - h / 2 < o.y1 && l.y + h / 2 > o.y0, `${n}: ${i}`).toBe(false);
        const lejosDe = (o: Rect): number => Math.hypot(Math.max(0, o.x0 - c.x1, c.x0 - o.x1), Math.max(0, o.y0 - c.y1, c.y0 - o.y1));
        for (const o of caras) expect(lejosDe(o), `${n}: ${i}, más cerca de otra`).toBeGreaterThan(lejosDe(caraDe(de)) - 0.06 * de.alto);
        // Por donde el ojo sigue la colita, del cartelito a la cara de su dueña, no hay otra cara.
        const q = colitaDe(de, c);
        for (let u = 0; q && u <= 1; u += 0.05) {
          const x = (q.base[0] + q.base[2]) / 2, y = (q.base[1] + q.base[3]) / 2, px = x + 2 * u * (q.punta[0] - x), py = y + 2 * u * (q.punta[1] - y);
          for (const o of caras) expect(px > o.x0 && px < o.x1 && py > o.y0 && py < o.y1, `${n}: ${i}, su colita`).toBe(false);
        }
      });
      // Donde no hay lugar para que se lea como suyo no sale, y el nombre lo dice el relator. En un celular parado, desde seis va en la baranda.
      if (n <= (ancho >= 1366 ? 20 : 5)) expect(sin, `${n}`).toEqual([]);
    }
  });

  it("en un celular parado se le ve la cara a cada una, y hasta dieciocho llevan su nombre en la baranda, sin taparle la boca a su dueña ni los ojos a quien está adelante", () => {
    if (!alta) return;
    const letra = letraMinima(unidadDePantalla(ancho, altura));
    for (const n of CUANTAS.filter((x) => x <= 24)) {
      const { cabezas } = lasCabezas(n, 1), p = planoPara(n), { alto } = enPixelesDe(gradas(n), p);
      // La cabeza es casi la mitad del muñeco: con 50 píxeles de alto se le ven los ojos y la boca.
      expect(alto, `${n}`).toBeGreaterThanOrEqual(50);
      const paso = Math.min(...cabezas.flatMap((a, i) => cabezas.slice(i + 1).filter((b) => Math.abs(b.y - a.y) < a.alto * 0.2).map((b) => Math.abs(b.x - a.x)))), van = renglonesDeLaBaranda(cabezas, letra, paso);
      if (n <= 18 || altura > 600) expect(van, `${n}: sin nombres`).toBeGreaterThan(0);
      if (paso < PASO_DEL_NOMBRE * letra) expect(van, `${n}`).toBe(0);
      for (let renglones = 1; renglones <= van; renglones++) cabezas.forEach((a, i) => {
        const va = enSuBaranda(a, letra, renglones);
        expect(va.y0, `${n}: ${i}, su boca, en ${renglones}`).toBeGreaterThanOrEqual(caraDe(a).y1 - ROZA * letra);
        for (const b of cabezas) if (b.y > a.y + 0.2 * a.alto && Math.abs(b.x - a.x) < paso) expect(va.y1, `${n}: ${i}, los ojos de adelante, en ${renglones}`).toBeLessThanOrEqual(b.y + OJOS * b.alto + ROZA * letra);
      });
    }
  });

  it("en el golpe se distingue a quien ganó aunque sean muchas, y con pocas la caída es la de siempre", () => {
    const cerca = alta || altura < 500, minimo = cerca ? 1.14 : 1.02, parte = cerca ? PARTE_DE_QUIEN_GANO.cerca : PARTE_DE_QUIEN_GANO.ancha;
    for (const n of [2, 6, 12, 24, 40, 60, 200]) {
      const { alto } = enPixelesDe(gradas(n), planoPara(n)), zoom = zoomALaCara(alto, altura, parte, minimo), queda = (alto * zoom * (1 + GOLPE_3D)) / altura;
      expect(zoom, `${n}`).toBeGreaterThanOrEqual(minimo);
      expect(queda, `${n}: mide ${queda.toFixed(2)} del alto`).toBeGreaterThanOrEqual(cerca ? 0.17 : 0.27);
      if (zoom > minimo) expect(queda, `${n}`).toBeLessThanOrEqual(parte + 1e-9);
    }
  });

  it("en un celular parado cada una lleva su nombre de pila entero, o partido entre sílabas en dos renglones: nunca «Migu.» ni «Jor. 2»", () => {
    if (!alta) return;
    const letra = letraMinima(unidadDePantalla(ancho, altura)), medir = (s: string): number => [...s].reduce((x, c) => x + (/[ijlt.,'I ]/u.test(c) ? 0.34 : /[mwMW]/u.test(c) ? 0.9 : 0.6) * letra, 0);
    const comunes = ["María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce", "Camila Suárez", "Andrés Vaca", "Paola Ibáñez", "Franco Ibarra", "Daniela Cruz", "Óscar Limachi", "Diego Rivera", "Ana Vaca", "Carlos Condori", "Lucía Fernández", "Jorge Mamani", "María Quispe"];
    const largos = ["Maximiliano Paz", "Alejandra Ríos", "Guadalupe Arce", "Sebastián Vaca", ...comunes];
    for (const lista of [comunes, largos]) for (let n = 2; n <= 24; n++) {
      const nombres = lista.slice(0, n), { cabezas } = lasCabezas(n, 1), { paso, anchos } = lugarDeLosNombres(cabezas, ancho, letra), renglones = renglonesDeLaBaranda(cabezas, letra, paso);
      const van = renglones ? nombresDeLaGrada(nombres, planNombres(nombres).formas, anchos, medir, renglones) : null;
      // Desde 360 de ancho van siempre, con la gente del alto que pide un nombre de dos renglones. En uno más chico, si no entran, ninguno.
      if (ancho >= 360) {
        expect(van, `${n}: ninguna lleva su nombre`).not.toBeNull();
        expect(Math.min(...cabezas.map((c) => c.alto)), `${n}`).toBeGreaterThanOrEqual(0.95 * COMODA * letra);
      }
      van?.forEach((s, i) => {
        const pila = ((nombres[i] as string).split(" ")[0] as string).toLowerCase(), leido = s.replace("-\n", "").replaceAll("\n", " ").toLowerCase();
        expect(s.split("\n").length, `${n}: ${s}`).toBeLessThanOrEqual(renglones);
        if (!leido.startsWith(pila)) expect(leido.endsWith(".") && leido.length > SE_RECONOCE && pila.startsWith(leido.slice(0, -1)), `${n}: ${s}`).toBe(true);
      });
    }
  });

  it("nadie tapa la rueda: adelante, todas quedan debajo", () => {
    for (const n of CUANTAS) for (const a of gradas(n).paradas) if (a.z > 0) {
      const p = planoPara(n), k = p.dist / (p.dist - a.z), alto = p.ojoY + (a.y + a.alto * 1.08 - p.ojoY) * k;
      expect(alto, `${n}`).toBeLessThan(-1.03);
    }
  });
});

describe("a quiénes se ve", () => {
  it("hasta sesenta, a todas y en su orden, en cualquier pantalla. Con más, sesenta, parejas entre los gajos", () => {
    for (const n of [1, 2, 5, 12, 18, 24, 25, 40, 48, 60]) expect(quienesSeVen(n).map((x) => x.persona), `${n}`).toEqual(Array.from({ length: n }, (_, i) => i));
    for (const n of [61, 90, 200]) {
      const q = quienesSeVen(n);
      expect(q).toHaveLength(60);
      for (let u = 0; u < 24; u++) expect([2, 3]).toContain(q.filter((x) => x.unidad === u).length);
      q.forEach((x, i) => i && expect(x.persona).toBeGreaterThan((q[i - 1] as { persona: number }).persona));
    }
    expect(quienesSeVen(40, 6)).toHaveLength(6);
  });

  it("el lugar se rearma con otra pantalla, y no con una diferencia de un píxel", () => {
    expect(claveDelPlano(planoDe({ w: 1366, h: 768, R: 270 }))).toBe(claveDelPlano(planoDe({ w: 1367, h: 768, R: 270 })));
    expect(claveDelPlano(planoDe({ w: 1366, h: 768, R: 270 }))).not.toBe(claveDelPlano(planoDe({ w: 768, h: 1366, R: 270 })));
  });
});

describe("el asiento de cada premio", () => {
  const lugares = quienesSeVen(200), sentadas = new Set(lugares.map((l) => l.persona)), delGajo = (p: number): number => lugares.filter((l) => l.persona <= p).at(-1)?.unidad ?? 0;
  const afuera = Array.from({ length: 200 }, (_, i) => i).filter((i) => !sentadas.has(i));

  it("dos premios del mismo gajo nunca comparten asiento, se los haya visto antes o no", () => {
    for (const a of [...afuera.slice(0, 40), ...lugares.slice(0, 12).map((l) => l.persona)]) for (const b of afuera.slice(0, 40)) if (a !== b) {
      const s = asientosDeLosPremios([a, b], lugares, delGajo), x = s.get(a) as number, y = s.get(b) as number;
      expect(x, `${a} y ${b}`).not.toBe(y);
      if (sentadas.has(a)) expect(lugares[x]?.persona).toBe(a);
      expect(lugares[y]?.unidad, `${b}`).toBe(delGajo(b));
    }
  });

  it("con más premios que lugares en el gajo toma el de al lado, y si no queda ninguno no se la ve", () => {
    const diez = afuera.slice(0, 10), s = asientosDeLosPremios(diez, lugares, () => 3);
    expect(new Set(s.values()).size).toBe(10);
    for (const i of s.values()) expect(Math.abs((lugares[i]?.unidad ?? 99) - 3)).toBeLessThan(4);
    expect(asientosDeLosPremios([7, 8, 9], lugares.slice(0, 2), () => 0).size).toBe(2);
    expect(asientosDeLosPremios([7], [], () => 0).size).toBe(0);
  });

  it("quien gana sin haber entrado sale en un hueco: no tapa del todo a nadie, no se sale de la fila y nunca pisa a otra persona con premio", () => {
    for (const en of Object.values(PANTALLAS)) {
      const p = planoDe(en(200)), { paradas } = tribunaPara(lugares.length, p);
      for (const [a, b] of [[afuera[0], afuera[1]], [afuera[8], afuera[9]], [lugares[4]?.persona, afuera[5]], [lugares[29]?.persona, lugares[30]?.persona], [afuera[60], afuera[61]]] as [number, number][]) {
        const asientos = asientosDeLosPremios([a, b], lugares, delGajo), xs = huecosDeLosPremios(asientos, lugares, paradas);
        for (const quien of [a, b]) {
          const q = paradas[asientos.get(quien) as number] as Parada, x = xs.get(quien) as number, fila = paradas.filter((o) => o.z === q.z).map((o) => o.x);
          if (sentadas.has(quien)) expect(x).toBe(q.x);
          else expect(Math.abs(x - q.x), `${a} y ${b}`).toBeGreaterThan(0.2 * q.alto);
          expect(Math.min(...fila) - 1e-9 <= x && x <= Math.max(...fila) + 1e-9, `${a} y ${b}`).toBe(true);
        }
        const [qa, qb] = [a, b].map((o) => paradas[asientos.get(o) as number] as Parada) as [Parada, Parada];
        expect(qa.z !== qb.z || Math.abs((xs.get(a) as number) - (xs.get(b) as number)) >= 0.44 * qa.alto - 1e-9, `${a} y ${b} se pisan`).toBe(true);
      }
    }
  });
});

/* ------------------------------------------------------------------ la escena de verdad, sin placa */

const { w, h, R } = ANCHAS.laptop;
const NOMBRES = Array.from({ length: 12 }, (_, i) => `Persona ${String.fromCharCode(65 + i)}`);

beforeEach(() => {
  const c = new Proxy({ measureText: () => ({ width: 10 }), createRadialGradient: () => ({ addColorStop: () => undefined }) } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => c, addEventListener: () => undefined }) });
});
/** Las vistas de cada prueba, que se sueltan al terminar: los moldes de la gente se comparten. */
const vistas: VistaRueda3D[] = [];
afterEach(() => {
  for (const v of vistas.splice(0)) v.destruir();
  vi.unstubAllGlobals();
});

function montar(tema: "claro" | "oscuro" = "oscuro", fabrica = fabricaRueda): { motor: Motor3D; vista: VistaRueda3D } {
  const escena = new Scene(), camara = new PerspectiveCamera();
  const motor = {
    escena, camara, basura: new Basura(), tema, auditoria: null,
    ajustes: { nivel: "alta", pixelRatio: 1, sombras: "no", particulas: 1, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } }, getContext: () => ({ isContextLost: () => false }) },
    alCambiarNivel: () => undefined,
    tamano: () => ({ w, h }),
    pantalla: () => ({ x: 1, y: 2, alto: 3 }),
    cuadro(e: EntradaRueda, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
  const vista = fabrica(motor, { tema, auditar: false });
  vistas.push(vista);
  return { motor, vista };
}
const entrada = (o: Partial<EntradaRueda> = {}): EntradaRueda => ({
  t: 8, w, h, u: h / 720, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
  R, version: 1, letra: 16, angulo: 0.4, velocidad: 0, paleta: 0, golpePaleta: 1, cubo: 0, foquitos: 64, encendidos: false, ganan: null, gente: NOMBRES,
  gajos: Array.from({ length: 24 }, (_, j) => ({ color: 0xe93d9c, nombre: NOMBRES[j % 12] as string })),
  ...o,
});
/** Los muñecos: la malla con los huesos en una textura. Lo que guarda dice dónde está cada uno, qué postura tiene, su color y su luz. */
const datosDeLaGente = (escena: Object3D): Float32Array[] => {
  const sale: Float32Array[] = [];
  escena.traverse((o) => {
    const datos = ((o as Mesh).material as Material | undefined)?.userData?.datos as Float32Array | undefined;
    if (datos && (o as Mesh).visible) sale.push(Float32Array.from(datos));
  });
  return sale;
};
const conLuz = (o: Partial<EntradaRueda> = {}): EntradaRueda => entrada({ recorrido: 60, real: 0.4, ...o });

describe.each(["claro", "oscuro"] as const)("la kermés armada, con el tema %s", (tema) => {
  it("hasta que la rueda se traba, nadie se distingue por ganar: la escena es la misma con cualquiera", () => {
    const foto = (persona: number, t: number): string => {
      const { motor, vista } = montar(tema);
      // `wheel.ts` dice quién gana recién con la rueda trabada.
      vista.frame(conLuz({ t, premiados: t >= T_LOCK ? [{ persona, tinkazo: T_TINC }] : null }));
      return JSON.stringify(datosDeLaGente(motor.escena).map((d) => [...d].map((x) => Math.round(x * 1e4))));
    };
    for (const t of [3, 9, 13, T_LOCK - 0.01]) expect(foto(2, t)).toBe(foto(7, t));
    expect(foto(2, T_CROWN + 0.6)).not.toBe(foto(7, T_CROWN + 0.6));
  });

  it("la gente está viva: se mueve siempre, a quien le toca la luz se le aclara la cara, y con el golpe festejan todas", () => {
    const { motor, vista } = montar(tema), A = (Math.PI * 2) / 24;
    /** La fila de cada persona: sus huesos, sus colores y su luz. */
    const filas = (e: Partial<EntradaRueda>): Float32Array[] => {
      vista.frame(conLuz(e));
      const d = datosDeLaGente(motor.escena)[0] as Float32Array, k = d.length / 12;
      return Array.from({ length: 12 }, (_, i) => d.slice(i * k, (i + 1) * k));
    };
    const distintas = (a: Float32Array[], b: Float32Array[]): number[] => a.flatMap((f, i) => (f.some((x, k) => Math.abs(x - ((b[i] as Float32Array)[k] as number)) > 1e-4) ? [i] : []));
    expect(distintas(filas({ t: 12 }), filas({ t: 12.3 }))).toHaveLength(12);
    // La luz en la quinta persona: su penumbra es la menor.
    const penumbra = (f: Float32Array): number => f[f.length - 4] as number;
    const con = filas({ t: 13, angulo: -4.4 * A }).map(penumbra);
    expect(con.indexOf(Math.min(...con))).toBe(4);
    expect(con.filter((x) => x < 0.2)).toHaveLength(1);
    // Y a las demás se les ve la cara igual, también en el apagón y antes de que la luz las visite: nunca más de media penumbra.
    for (const e of [{ t: 13 }, { t: 1.5, recorrido: 0 }, { t: T_LOCK + 0.1 }, { t: T_TINC - 0.05, premiados: [{ persona: 4, tinkazo: T_TINC }] }]) for (const x of filas(e).map(penumbra)) expect(x, `${e.t}`).toBeLessThanOrEqual(0.5);
    // Antes de frenar es pareja para todas, también mientras arranca despacio.
    const arranca = filas({ t: 1.5, angulo: -4.4 * A }).map(penumbra);
    expect(Math.max(...arranca) - Math.min(...arranca)).toBeLessThan(1e-6);
    // Quien tiene la luz se alza de su asiento, y nadie más. Con el golpe todas saltan: a cada una se la ve más arriba que quieta en algún momento.
    const alto = (f: Float32Array): number => f[7] as number, unas = filas({ t: 13 }).map(alto), otras = filas({ t: 13, angulo: -4.4 * A }).map(alto), quietas = unas.map((y, i) => Math.min(y, otras[i] as number)), arriba = quietas.map(() => -Infinity);
    expect(otras.flatMap((y, i) => (y - (unas[i] as number) > 0.01 ? [i] : []))).toEqual([4]);
    for (let t = T_CROWN + 0.6; t < T_CROWN + 2; t += 0.05) filas({ t, premiados: [{ persona: 4, tinkazo: T_TINC }] }).forEach((f, i) => (arriba[i] = Math.max(arriba[i] as number, alto(f))));
    arriba.forEach((y, i) => expect(y, `${i}`).toBeGreaterThan((quietas[i] as number) + 0.02));
  });

  it("cuando la rueda se queda, quien gana sube desde donde estaba alzada: ni baja ni se achica en el golpe", () => {
    const { motor, vista } = montar(tema), A = (Math.PI * 2) / 24;
    /** La altura y el tamaño de la quinta persona, la que tiene la luz. */
    const suya = (t: number): { y: number; mide: number } => {
      vista.frame(conLuz({ t, real: 0, angulo: -4.5 * A, premiados: t >= T_LOCK ? [{ persona: 4, tinkazo: T_TINC }] : null }));
      const d = datosDeLaGente(motor.escena)[0] as Float32Array, k = d.length / 12, f = d.slice(4 * k, 5 * k);
      return { y: f[7] as number, mide: Math.hypot(f[0] as number, f[4] as number, f[8] as number) };
    };
    const horas = Array.from({ length: 20 }, (_, i) => T_LOCK + (i - 2) / 60), va = horas.map(suya), sentada = (vista.frame(conLuz({ t: 13, real: 0, angulo: -9.5 * A })), datosDeLaGente(motor.escena)[0] as Float32Array);
    const base = sentada[(4 * sentada.length) / 12 + 7] as number, alzada = (va[1] as { y: number }).y - base;
    expect(alzada).toBeGreaterThan(0.01);
    va.slice(1).forEach((x, i) => {
      expect(x.y - (va[i] as { y: number }).y, `cuadro ${i}`).toBeGreaterThan(-0.15 * alzada);
      expect(x.mide / (va[i] as { mide: number }).mide, `cuadro ${i}`).toBeGreaterThan(0.98);
    });
  });

  it("toda la lista está en una sola malla, y quien no entraba en las gradas aparece en el lugar de su gajo si gana", () => {
    const { motor, vista } = montar(tema), lista = Array.from({ length: 200 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" }));
    vista.frame(conLuz({ gente: lista, gajos, t: 13 }));
    expect(datosDeLaGente(motor.escena)).toHaveLength(1);
    expect(vista.pantallaDe(5)).toBeNull();
    vista.frame(conLuz({ gente: lista, gajos, t: T_CROWN + 0.5, premiados: [{ persona: 5, tinkazo: T_TINC }] }));
    expect(datosDeLaGente(motor.escena)).toHaveLength(2);
    expect(vista.pantallaDe(5)).not.toBeNull();
  });

  it("con dos premios del mismo gajo se ven los dos, cada uno en su lugar, y se arman de a uno por cuadro", () => {
    const { motor, vista } = montar(tema), lista = Array.from({ length: 200 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" })), sentadas = quienesSeVen(200).map((l) => l.persona);
    const [a, b] = Array.from({ length: 200 }, (_, i) => i).filter((i) => !sentadas.includes(i)) as [number, number];
    const premiados = [{ persona: a, tinkazo: T_TINC }, { persona: b, tinkazo: T_TINC + 1 }], base = conLuz({ gente: lista, gajos, premiados });
    vista.frame({ ...base, t: T_LOCK - 0.05, premiados: null });
    const cuantos = [0.01, 0.03, 0.05].map((d) => (vista.frame({ ...base, t: T_LOCK + d }), datosDeLaGente(motor.escena).length));
    expect(cuantos).toEqual([2, 3, 3]);
    vista.frame({ ...base, t: T_TINC });
    const f = vista.fiesta?.({ ganadores: [a, b], retrato: false }), p = f?.gente?.donde(a), q = f?.gente?.donde(b);
    expect(p && q && Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(0.3);
    // Y nadie de las gradas desaparece para hacerles lugar.
    const todas = (datosDeLaGente(motor.escena)[0] as Float32Array), fila = todas.length / 60;
    expect(Array.from({ length: 60 }, (_, i) => todas[i * fila + 7] as number).filter((y) => y < -50)).toHaveLength(0);
    for (const l of sentadas) expect(vista.pantallaDe(l), `${l}`).not.toBeNull();
    // Cuando se van a la fiesta tampoco: solo se van ellos dos.
    for (const x of [a, b]) f?.gente?.sacar(x);
    vista.frame({ ...base, t: T_CROWN + 0.5 });
    const [quedan, ...propios] = datosDeLaGente(motor.escena) as [Float32Array, ...Float32Array[]];
    expect(Array.from({ length: 60 }, (_, i) => quedan[i * fila + 7] as number).filter((y) => y < -50)).toHaveLength(0);
    expect(propios.map((d) => (d[7] as number) < -50)).toEqual([true, true]);
  });

  it("con decenas de premios los muñecos que faltan se arman de a uno por cuadro, también en el tinkazo, y todos están antes del cartel", () => {
    const { motor, vista } = montar(tema), lista = Array.from({ length: 200 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" })), sentadas = new Set(quienesSeVen(200).map((l) => l.persona));
    const ganan = Array.from({ length: 200 }, (_, i) => i).filter((i) => !sentadas.has(i)).slice(0, 50), premiados = ganan.map((persona) => ({ persona, tinkazo: T_TINC })), base = conLuz({ gente: lista, gajos, premiados });
    vista.frame({ ...base, t: T_LOCK - 0.05, premiados: null });
    const seVen = (): number => ganan.filter((p) => vista.pantallaDe(p)).length;
    // El primer cuadro ya cae en el tinkazo, como en un aparato que se atrasó: antes salían los cincuenta juntos.
    let antes = 0, cuadros = 0;
    for (let t = T_TINC; antes < ganan.length && cuadros < 60; t += 1 / 60, cuadros++) {
      vista.frame({ ...base, t });
      const van = seVen();
      expect(van - antes, `cuadro ${cuadros}`).toBeLessThanOrEqual(8);
      expect(van, `cuadro ${cuadros}`).toBeLessThanOrEqual(cuadros + 1);
      antes = van;
    }
    expect(antes).toBe(ganan.length);
    // Van de a varios por malla, y con menos detalle: ni cincuenta llamadas más ni cincuenta muñecos enteros.
    vista.frame({ ...base, t: T_CROWN + 1 });
    expect(datosDeLaGente(motor.escena).length).toBeLessThanOrEqual(8);
    // Y nadie de las gradas les dejó su lugar.
    for (const l of sentadas) expect(vista.pantallaDe(l), `${l}`).not.toBeNull();
  });

  it("moldear a la gente no frena el arranque: con pocas se llega a todo el detalle de a una por cuadro, y con muchas nadie lo lleva", () => {
    const puntos = (escena: Object3D): number => {
      let n = 0;
      escena.traverse((o) => void (((o as Mesh).material as Material | undefined)?.userData?.datos && (n += (o as Mesh).geometry.getAttribute("position").count)));
      return n;
    };
    const { motor, vista } = montar(tema);
    vista.frame(conLuz({ t: 0 }));
    const primero = puntos(motor.escena);
    for (let i = 0; i < 11; i++) vista.frame(conLuz({ t: 0.1 + i / 60 }));
    expect(puntos(motor.escena)).toBe(primero);
    vista.frame(conLuz({ t: 0.4 }));
    const entero = puntos(motor.escena);
    expect(entero).toBeGreaterThan(primero * 1.5);
    expect(datosDeLaGente(motor.escena)).toHaveLength(1);
    // Con veinticuatro, cada una pesa como al empezar, y no cambia.
    const otra = montar(tema), gente = Array.from({ length: 24 }, (_, i) => `Persona ${String.fromCharCode(65 + i)}`);
    for (let i = 0; i < 30; i++) otra.vista.frame(conLuz({ t: i / 60, gente }));
    expect(puntos(otra.motor.escena) / 24).toBeLessThan((entero / 12) * 0.7);
  });

  /** A dónde apunta cada haz prendido, en radios, y cuánto alumbra. */
  const haces = (escena: Object3D): { p: Vector3; luz: number }[] => {
    let sale: { p: Vector3; luz: number }[] = [];
    escena.traverse((o) => {
      const g = (o as Mesh).geometry as InstancedBufferGeometry | undefined, a = g?.getAttribute?.("aA"), que = g?.getAttribute?.("aQue");
      if (g && a && que) sale = Array.from({ length: g.instanceCount }, (_, i) => ({ p: new Vector3(a.getX(i), a.getY(i), a.getZ(i)), luz: que.getZ(i) })).filter((h) => h.luz > 0.02);
    });
    return sale;
  };

  it("la luz siempre cae sobre alguien de su gajo: ande por donde ande la rueda, ningún haz apunta a un lugar vacío", () => {
    // Cae en el mismo lugar con los dos temas.
    if (tema === "claro") return;
    const A = (Math.PI * 2) / 24;
    for (const [n, segs] of [[12, 24], [18, 18], [34, 24], [200, 24]] as const) {
      const { motor, vista } = montar(tema), gente = Array.from({ length: n }, (_, i) => `Persona ${i}`), lugares = quienesSeVen(n), { paradas } = tribunaPara(lugares.length, planoDe(ANCHAS.laptop)), alto = (paradas[0] as Parada).alto;
      const gajos = Array.from({ length: segs }, () => ({ color: 0xe93d9c, nombre: "" })), a = segs === 24 ? A : (Math.PI * 2) / segs;
      let antes: { p: Vector3; luz: number }[] = [];
      for (let s = 0; s < segs; s += 0.09) {
        vista.frame(conLuz({ gente, gajos, t: 13, real: 0.4, angulo: -(s + 0.001) * a }));
        const van = haces(motor.escena), gajo = Math.floor(s + 0.001), suyas = [gajo, gajo + 1, gajo + segs - 1].map((g) => (n > 24 ? g % segs : (g % segs) % n));
        expect(van.length, `${n} en ${s}`).toBeGreaterThan(0);
        for (const h of van) {
          // Al hombro de alguien, o a no más de medio cuerpo: cuando pasa de una a la de al lado, los dos cuerpos se tocan.
          const cerca = Math.min(...paradas.flatMap((q, i) => (suyas.includes((lugares[i] as { unidad: number }).unidad) ? [Math.hypot(q.x - h.p.x, q.y - 0.02 * alto - h.p.y)] : [])));
          expect(cerca, `${n} en ${s.toFixed(2)}`).toBeLessThan(0.56 * alto);
          // Nada salta: un haz que aparece o se va, lo hace de a poco.
          if (antes.length && !antes.some((x) => x.p.distanceTo(h.p) < alto)) expect(h.luz, `${n} en ${s.toFixed(2)}: salta`).toBeLessThan(0.3);
        }
        antes = van;
      }
      vista.destruir();
    }
  });

  describe.each([["laptop", [5, 12, 24, 60]], ["celular", [5, 12, 24]], ["celular angosto y bajo", [12, 24]]] as const)("cuando la rueda se traba, en %s", (cual, cuantas) => {
    const alta = cual !== "laptop";
    /** La cámara de la traba, con la gente de esa pantalla. */
    const enLaTraba = (n: number, persona: number, t: number): EntradaRueda => {
      const q = (PANTALLAS[cual] as (n: number) => Pantalla)(n);
      return conLuz({
        t, w: q.w, h: q.h, u: q.h / 720, R: q.R, centro: { x: q.cx, y: q.cy }, abajo: q.abajo, real: 0, angulo: -(persona + 0.4) * ((Math.PI * 2) / Math.min(24, n)),
        cam: { x: q.w / 2 - q.cx, y: alta ? q.h / 2 - q.cy : -MIRA_ARRIBA * q.R, zoom: alta ? 1 : ACERCA, rot: 0, sacudonX: 0, sacudonY: 0 },
        gente: Array.from({ length: n }, (_, i) => `Persona ${i}`), gajos: Array.from({ length: Math.min(24, n) }, () => ({ color: 0xe93d9c, nombre: "" })), premiados: [{ persona, tinkazo: T_TINC }],
      });
    };
    const gajoDe = (n: number, persona: number): number => quienesSeVen(n)[persona]?.unidad ?? persona;

    it("la luz termina en la cara o el pecho de quien gana, sea quien sea, y nadie queda más claro", () => {
      for (const n of cuantas) {
        const { motor, vista } = montar(tema), A = (Math.PI * 2) / Math.min(24, n);
        for (let persona = 0; persona < n; persona++) for (const t of [T_LOCK + 0.25, T_TINC - 0.001, T_TINC + 0.05, T_TINC + 0.07]) {
          const e = { ...enLaTraba(n, persona, t), angulo: -(gajoDe(n, persona) + 0.4) * A }, k = escala3D(e.u) * e.R, quien = `${n}: ${persona} a las ${t.toFixed(2)}`;
          vista.frame(e);
          const pantalla = (x: number, y: number, z: number): { x: number; y: number } => {
            const v = new Vector3(x, y, z).project(motor.camara);
            return { x: ((v.x + 1) / 2) * e.w, y: ((1 - v.y) / 2) * e.h };
          };
          const van = haces(motor.escena), f = vista.fiesta?.({ ganadores: [persona], retrato: false });
          expect(van, `${quien}, un solo haz`).toHaveLength(1);
          const { p } = van[0] as { p: Vector3 }, cae = pantalla(p.x * k, p.y * k, p.z * k);
          const cuerpo = (i: number, abajo: number, arriba: number): Rect | null => {
            const d = f?.gente?.donde(i);
            if (!d) return null;
            const a = pantalla(d.x - 0.17 * d.alto, d.y + arriba * d.alto, d.z), b = pantalla(d.x + 0.17 * d.alto, d.y + abajo * d.alto, d.z);
            return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
          };
          const adentro = (c: Rect | null): boolean => !!c && cae.x > c.x0 && cae.x < c.x1 && cae.y > c.y0 && cae.y < c.y1;
          expect(adentro(cuerpo(persona, 0.4, 0.98)), `${quien}: no cae en su cara ni en su pecho`).toBe(true);
          // Quien está atrás no cuenta: ahí el cuerpo de quien gana va adelante, y la luz se ve sobre él.
          const z = f?.gente?.donde(persona)?.z ?? 0;
          for (let i = 0; i < n; i++) if (i !== persona && (f?.gente?.donde(i)?.z ?? 0) > z) expect(adentro(cuerpo(i, 0.62, 0.92)), `${quien}: cae en la cara de ${i}, que está adelante`).toBe(false);
          // La luz que le llega a cada una y su penumbra, como las lee el sombreador.
          const [todas, propia] = datosDeLaGente(motor.escena) as [Float32Array, Float32Array?], fila = todas.length / n;
          const deLa = (i: number): { luz: number; penumbra: number } => {
            const d = i === persona && propia ? propia : todas, desde = i === persona && propia ? 0 : i * fila;
            return { luz: d[desde + fila - 5] as number, penumbra: d[desde + fila - 4] as number };
          };
          const suya = deLa(persona);
          expect(suya.luz, `${quien}: no la alumbra nada`).toBeGreaterThan(1);
          for (let i = 0; i < n; i++) if (i !== persona) {
            expect(deLa(i).luz, `${quien}: a ${i} también la alumbra`).toBeLessThan(0.1 * suya.luz);
            // Hasta el tinkazo, todas las demás en penumbra. Después la ciudad se prende y ellas también: ahí manda que la luz sea solo suya.
            if (t < T_TINC) expect(deLa(i).penumbra - suya.penumbra, `${quien}: ${i} queda igual de clara`).toBeGreaterThan(0.25);
          }
        }
        vista.destruir();
      }
    });

    it("quien gana se ve entero, con su gorro, también en la punta", () => {
      for (const n of cuantas) {
        const { motor, vista } = montar(tema), A = (Math.PI * 2) / Math.min(24, n);
        for (let persona = 0; persona < n; persona++) for (const d of [0.05, 0.13, 0.28]) {
          const e = { ...enLaTraba(n, persona, T_LOCK + d), angulo: -(gajoDe(n, persona) + 0.4) * A };
          // Ya subida, con aire al costado: la cámara todavía se está acercando y da un empujón en la traba.
          if (d > 0.2) e.cam = { ...e.cam, zoom: e.cam.zoom * 1.04 };
          vista.frame(e);
          const q = vista.fiesta?.({ ganadores: [persona], retrato: false })?.gente?.donde(persona) as { x: number; y: number; z: number; alto: number };
          const [x0, x1] = [-1, 1].map((s) => ((new Vector3(q.x + s * MEDIO_GORRO * (alta ? 0.84 : 1) * q.alto, q.y + 0.9 * q.alto, q.z).project(motor.camara).x + 1) / 2) * e.w) as [number, number];
          const arriba = ((1 - new Vector3(q.x, q.y + 1.15 * q.alto, q.z).project(motor.camara).y) / 2) * e.h;
          expect(x0, `${n}: ${persona}`).toBeGreaterThanOrEqual(-0.5);
          expect(x1, `${n}: ${persona}`).toBeLessThanOrEqual(e.w + 0.5);
          expect(arriba, `${n}: ${persona}`).toBeGreaterThan(0);
        }
        vista.destruir();
      }
    });

    it("el haz pasa por detrás de la gente: no le aclara la cara a quien está en el camino", () => {
      const { motor, vista } = montar(tema);
      vista.frame(enLaTraba(12, 4, T_LOCK + 0.27));
      let haz: Mesh | null = null;
      const gente: Mesh[] = [];
      motor.escena.traverse((o) => {
        const m = o as Mesh;
        if ((m.geometry as BufferGeometry | undefined)?.getAttribute?.("aA")) haz = m;
        if ((m.material as Material | undefined)?.userData?.datos) gente.push(m);
      });
      // Los dos van en la misma pasada (la de lo opaco), y ahí manda el orden: primero el haz, y encima la gente.
      expect((haz as unknown as Mesh).material).toMatchObject({ transparent: false, depthWrite: false });
      expect(gente.length).toBeGreaterThan(0);
      for (const g of gente) {
        expect((g.material as Material).transparent).toBe(false);
        expect(g.renderOrder).toBeGreaterThan((haz as unknown as Mesh).renderOrder);
      }
      vista.destruir();
    });
  });

  it("de día las luces que se suman dan menos con la rueda trabada, así quien ganó no queda en blanco, y antes el haz es el mismo", () => {
    if (tema === "oscuro") return;
    const luz = (con: "claro" | "oscuro", t: number): number => {
      const { motor, vista } = montar(con);
      for (let i = 3; i >= 0; i--) vista.frame(conLuz({ t: t - i / 60 }));
      const suma = haces(motor.escena).reduce((s, h) => s + h.luz, 0);
      vista.destruir();
      return suma;
    };
    expect(luz("claro", 13)).toBeCloseTo(luz("oscuro", 13), 5);
    const noche = luz("oscuro", T_TINC - 0.02);
    expect(noche).toBeGreaterThan(0.3);
    expect(luz("claro", T_TINC - 0.02)).toBeCloseTo(0.6 * noche, 5);
  });

  it("si la calidad baja en el medio del show, la gente se aliviana de a una por cuadro, y con la rueda trabada no se toca nada", () => {
    const { motor, vista } = montar(tema), puntos = (): number => {
      let n = 0;
      motor.escena.traverse((o) => void (((o as Mesh).material as Material | undefined)?.userData?.datos && (n += (o as Mesh).geometry.getAttribute("position").count)));
      return n;
    };
    for (let i = 0; i < 14; i++) vista.frame(conLuz({ t: 4 + i / 60 }));
    const entera = puntos();
    (motor.ajustes as { nivel: string }).nivel = "baja";
    for (let i = 0; i < 16; i++) vista.frame(conLuz({ t: T_LOCK + 0.1 + i / 60 }));
    expect(puntos()).toBe(entera);
    for (let i = 0; i < 14; i++) vista.frame(conLuz({ t: 6 + i / 60 }));
    expect(puntos()).toBeLessThan(entera / 4);
    expect(datosDeLaGente(motor.escena)).toHaveLength(1);
  });

  it("con sesenta personas también se aliviana, aunque no iban con todo el detalle", () => {
    const { motor, vista } = montar(tema), gente = Array.from({ length: 60 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" })), puntos = (): number => {
      let n = 0;
      motor.escena.traverse((o) => void (((o as Mesh).material as Material | undefined)?.userData?.datos && (n += (o as Mesh).geometry.getAttribute("position").count)));
      return n;
    };
    // Una pantalla con muchos píxeles, donde sesenta van con el detalle del medio.
    (motor.ajustes as { pixelRatio: number }).pixelRatio = 2;
    vista.frame(conLuz({ t: 4, gente, gajos }));
    const entera = puntos();
    (motor.ajustes as { nivel: string }).nivel = "baja";
    for (let i = 0; i < 62; i++) vista.frame(conLuz({ t: 6 + i / 60, gente, gajos }));
    expect(puntos()).toBeLessThan(entera * 0.8);
    expect(datosDeLaGente(motor.escena)).toHaveLength(1);
  });

  it("con varias participaciones, cada persona es siempre el mismo muñeco", () => {
    const lista = ["Ana Rojas (1/3)", "Ana Rojas (2/3)", "Ana Rojas (3/3)", "Nora Paz (1/1)", "Beto Paz (1/2)", "Beto Paz (2/2)"], quien = quienEsQuien(lista, true), claves = lista.map((l) => quien.clave(l));
    expect(claves[1]).toBe(claves[0]);
    expect(claves[2]).toBe(claves[0]);
    expect(claves[5]).toBe(claves[4]);
    expect(new Set(claves).size).toBe(3);
  });

  it("la plaza y la gente se arman antes de empezar, de a partes: el primer cuadro no arma nada, y si se cierra en el medio no queda nada", async () => {
    let hora = 0;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => (hora += 7));
    const esperas = vi.spyOn(globalThis, "setTimeout");
    const { motor, vista } = montar(tema), mallas = (): Set<BufferGeometry> => {
      const s = new Set<BufferGeometry>();
      motor.escena.traverse((o) => void ((o as Mesh).geometry && s.add((o as Mesh).geometry)));
      return s;
    };
    const vacia = mallas().size;
    await vista.preparar?.(conLuz({ t: 0 }));
    expect(esperas.mock.calls.length).toBeGreaterThan(8);
    const armada = mallas();
    expect(armada.size).toBeGreaterThan(vacia + 12);
    vista.frame(conLuz({ t: 0 }));
    const nuevas = [...mallas()].filter((g) => !armada.has(g));
    expect(nuevas).toEqual([]);
    // Con otra pantalla en el medio, el cuadro arma lo que corresponde.
    const otra = montar(tema), aMedias = otra.vista.preparar?.(conLuz({ t: 0 }));
    otra.vista.frame(conLuz({ t: 0, gente: NOMBRES.slice(0, 5) }));
    await aMedias;
    expect((datosDeLaGente(otra.motor.escena)[0] as Float32Array).length / 5).toBe((datosDeLaGente(motor.escena)[0] as Float32Array).length / 12);
    // Con otra lista mientras se armaba la primera, lo que estaba por la mitad se suelta y queda la segunda, sin nada repetido.
    const dos = montar(tema);
    await dos.vista.preparar?.(conLuz({ t: 0 }));
    dos.vista.frame(conLuz({ t: 0 }));
    const una = dos.vista.preparar?.(conLuz({ t: 0, w: 390, h: 844, R: 156, u: 1, centro: { x: 195, y: 320 }, gente: NOMBRES.slice(0, 7) }));
    for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r));
    const seis = conLuz({ t: 0, w: 390, h: 844, R: 156, u: 1, centro: { x: 195, y: 320 }, gente: NOMBRES.slice(0, 6) });
    await Promise.all([una, dos.vista.preparar?.(seis)]);
    dos.vista.frame(seis);
    const quedaron = datosDeLaGente(dos.motor.escena);
    expect(quedaron.map((d) => d.length)).toEqual([(6 * (datosDeLaGente(motor.escena)[0] as Float32Array).length) / 12]);
    const limpia = montar(tema);
    limpia.vista.frame(seis);
    const cosas = (e: Object3D): number => {
      let n = 0;
      e.traverse((o) => {
        if ((o as Mesh).geometry) n++;
      });
      return n;
    };
    expect(cosas(dos.motor.escena)).toBe(cosas(limpia.motor.escena));
    for (const v of [vista, otra.vista, dos.vista, limpia.vista]) v.destruir();
    // Se cierra justo cuando estaba moldeando a la gente.
    const cerrada = montar(tema), seCierra = cerrada.vista.preparar?.(conLuz({ t: 0 }));
    for (let i = 0; i < 200 && !moldesGuardados(); i++) await new Promise((r) => setTimeout(r));
    expect(moldesGuardados()).toBeGreaterThan(0);
    cerrada.vista.destruir();
    await seCierra;
    expect(datosDeLaGente(cerrada.motor.escena)).toHaveLength(0);
    expect(moldesGuardados()).toBe(0);
    reloj.mockRestore();
    esperas.mockRestore();
  });

  it("dejar por la mitad el armado de otra lista y volver a la de antes no deja la plaza vacía ni nada repetido, se corte donde se corte", async () => {
    let hora = 0;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => (hora += 7));
    const cosas = (e: Object3D): number => {
      let n = 0;
      e.traverse((o) => {
        if ((o as Mesh).geometry) n++;
      });
      return n;
    };
    const una = conLuz({ t: 0 }), otra = conLuz({ t: 0, w: 390, h: 844, R: 156, u: 1, centro: { x: 195, y: 320 }, gente: NOMBRES.slice(0, 7) });
    const limpia = montar(tema);
    limpia.vista.frame(una);
    const tiene = cosas(limpia.motor.escena), gente = datosDeLaGente(limpia.motor.escena).map((d) => d.length);
    let cortes = 0;
    for (let corta = 4; corta < 400; corta += 9) {
      const { motor, vista } = montar(tema);
      vista.frame(una);
      let lista = false;
      const aMedias = vista.preparar?.(otra).then(() => (lista = true));
      for (let i = 0; i < corta && !lista; i++) await new Promise((r) => setTimeout(r));
      const llego = lista;
      if (!llego) cortes++;
      await Promise.all([aMedias, vista.preparar?.(una)]);
      vista.frame(una);
      expect(datosDeLaGente(motor.escena).map((d) => d.length), `cortado en ${corta}`).toEqual(gente);
      expect(cosas(motor.escena), `cortado en ${corta}`).toBe(tiene);
      vista.destruir();
      if (llego) break;
    }
    expect(cortes).toBeGreaterThan(1);
    limpia.vista.destruir();
    reloj.mockRestore();
  });

  it("la luz le llega a tiempo también en un equipo justo, donde las posturas cambian doce veces por segundo", () => {
    const { motor, vista } = montar(tema), A = (Math.PI * 2) / 24;
    (motor.ajustes as { nivel: string }).nivel = "baja";
    const deQuien = (e: Partial<EntradaRueda>): number => {
      vista.frame(conLuz(e));
      const d = datosDeLaGente(motor.escena)[0] as Float32Array, k = d.length / 12, p = Array.from({ length: 12 }, (_, i) => d[(i + 1) * k - 4] as number);
      return p.indexOf(Math.min(...p));
    };
    expect(deQuien({ t: 13, angulo: -4.4 * A })).toBe(4);
    expect(deQuien({ t: 13.01, angulo: -5.4 * A })).toBe(5);
  });

  it("la llama del centro nunca queda cabeza abajo, gire lo que gire la rueda", () => {
    const { motor, vista } = montar(tema);
    for (const cubo of [-1.2, -0.4, 0, 0.7, 1.2]) {
      vista.frame(entrada({ cubo, angulo: cubo * 30 }));
      let llama: Mesh | null = null;
      motor.escena.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && m.geometry.type === "ExtrudeGeometry" && Math.abs(m.position.z - 0.07) < 1e-9 && m.parent instanceof Group) llama = m;
      });
      const arriba = new Vector3(0, 1, 0).transformDirection((llama as unknown as Mesh).matrixWorld);
      expect(arriba.y).toBeGreaterThan(0.97);
    }
  });

  it("la fiesta sigue en la plaza: quien ganó sale de su lugar con su foquito, y las gradas dejan de dibujarlo", () => {
    const { motor, vista } = montar(tema), ganan = { t: T_CROWN + 0.4, premiados: [{ persona: 4, tinkazo: T_TINC }] };
    vista.frame(conLuz(ganan));
    const f = vista.fiesta?.({ ganadores: [4], retrato: false }), de = f?.gente?.donde(4);
    expect(vista.conSuGente).toBe(true);
    expect(de).not.toBeNull();
    // Adelante de todos, con lugar: ni la rueda ni las gradas llegan hasta ahí.
    for (let i = 0; i < 12; i++) expect((f?.lugar.z ?? 0) - (f?.gente?.donde(i)?.z ?? 0)).toBeGreaterThan((f?.lugar.alto ?? 0) * 1.1);
    expect(f?.obsequio?.(0)).toMatchObject({ donde: "habil", yaLoTiene: true });
    const antes = datosDeLaGente(motor.escena)[0] as Float32Array;
    f?.gente?.sacar(4);
    vista.frame(conLuz(ganan));
    const fila = antes.length / 12, dato = datosDeLaGente(motor.escena)[0] as Float32Array;
    const cambiaron = Array.from({ length: 12 }, (_, i) => i).filter((i) => dato.slice(i * fila, i * fila + 12).some((x, k) => Math.abs(x - (antes[i * fila + k] as number)) > 1e-6));
    expect(cambiaron).toEqual([4]);
  });

  it("en la fiesta la plaza sigue hasta el borde de abajo de la pantalla: por más que se aleje la cámara, no se ve dónde termina", () => {
    // El piso es el mismo con los dos temas.
    if (tema === "claro") return;
    // Cuántos ganan, y dónde empieza y cuánto mide lo que les deja la lista de nombres, en partes del alto.
    for (const [cual, ganan, desde, mide] of [["celular", 3, 0.15, 0.37], ["celular", 5, 0.15, 0.31], ["celular", 24, 0.06, 0.22], ["celular angosto y bajo", 5, 0.18, 0.31], ["celular chico", 1, 0.2, 0.4], ["laptop", 5, 0.17, 0.45], ["laptop", 10, 0.17, 0.37], ["laptop", 24, 0.08, 0.22]] as const) {
      const { motor, vista } = montar(tema), q = (PANTALLAS[cual] as (n: number) => Pantalla)(60), gente = Array.from({ length: 60 }, (_, i) => `Persona ${i}`), gajos = Array.from({ length: 24 }, () => ({ color: 0xe93d9c, nombre: "" }));
      vista.frame(conLuz({ t: T_CROWN + 0.4, w: q.w, h: q.h, u: q.h / 720, R: q.R, centro: { x: q.cx, y: q.cy }, abajo: q.abajo, gente, gajos }));
      let piso: Mesh | null = null;
      motor.escena.traverse((o) => {
        const p = (o as Mesh).geometry?.getAttribute("apagada") && (o as Mesh).geometry.getAttribute("position");
        if (p && Array.from({ length: p.count }, (_, i) => p.getY(i)).every((y) => y === p.getY(0))) piso = o as Mesh;
      });
      const fiesta = crearFiesta({ escena: motor.escena, camara: motor.camara, ajustes: { nivel: "baja", particulas: 0, sombras: "no" } }, vista), rayo = new Raycaster();
      fiesta.empezar(Array.from({ length: ganan }, (_, persona) => ({ persona, clave: null, premio: null })), "wheel");
      for (const tau of [1.05, 3, 9, 15, 26]) {
        fiesta.hora(tau, { W: q.w, H: q.h, libre: { x: 0, y: desde * q.h, w: q.w, h: mide * q.h } });
        const deshacer = fiesta.cuadro({ pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 });
        motor.escena.updateMatrixWorld(true);
        for (const x of [-1, 0, 1]) {
          rayo.setFromCamera(new Vector2(x, -1), motor.camara);
          expect(rayo.intersectObject(piso as unknown as Mesh), `${cual} con ${ganan}, a los ${tau}`).not.toEqual([]);
        }
        deshacer?.();
      }
      fiesta.soltar();
      vista.destruir();
    }
  });

  it("los foquitos del aro no corren ni titilan: quietos hasta la traba, apagados en el apagón y dorados con el tinkazo", () => {
    const { motor, vista } = montar(tema);
    const luces = (e: Partial<EntradaRueda>): number[] => {
      vista.frame(entrada(e));
      let m: InstancedMesh | null = null;
      motor.escena.traverse((o) => {
        const q = o as InstancedMesh;
        if (q.isInstancedMesh && q.count === 64 && q.geometry.type === "SphereGeometry") m = q;
      });
      return [...((m as unknown as InstancedMesh).instanceColor?.array ?? [])];
    };
    const antes = luces({ t: 3 });
    for (const t of [3.4, 6, 9.9, 14, T_LOCK - 0.01]) expect(luces({ t, angulo: t })).toEqual(antes);
    const suma = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    expect(suma(luces({ t: T_LOCK + 0.2 }))).toBeLessThan(suma(antes) * 0.3);
    const todas = luces({ t: T_CROWN + 1, ganan: [3] });
    for (let i = 3; i < todas.length; i += 3) expect(todas.slice(i, i + 3)).toEqual(todas.slice(0, 3));
    expect(todas).not.toEqual(antes);
  });

  it("la ciudad: encendida un instante, a oscuras hasta el tinkazo, y con el golpe entera, de la rueda a los cerros", () => {
    const { motor, vista } = montar(tema);
    const ola = (t: number): number => {
      vista.frame(entrada({ t }));
      let cuanto = -9;
      motor.escena.traverse((o) => {
        const m = (o as Mesh).material as MeshBasicMaterial | undefined;
        if (!m?.vertexColors || !(o as Mesh).geometry.getAttribute("apagada")) return;
        const s = { uniforms: {} as Record<string, { value: number }>, vertexShader: "", fragmentShader: "" };
        m.onBeforeCompile(s as never, null as never);
        cuanto = s.uniforms.uOla?.value ?? cuanto;
      });
      return cuanto;
    };
    expect(ola(0)).toBeGreaterThan(1);
    for (const t of [1.2, 5, 14, T_LOCK, T_TINC]) expect(ola(t), `${t}`).toBeLessThan(0);
    const camina = [0.1, 0.2, 0.3, 0.4].map((d) => ola(T_TINC + d));
    camina.forEach((x, i) => i && expect(x).toBeGreaterThan(camina[i - 1] as number));
    expect(ola(T_CROWN)).toBeGreaterThan(1);
    expect(ola(T_CROWN + 3)).toBeGreaterThan(1);
  });

  it("con otra lista de la misma cantidad se rearma solo la gente, y con otra pantalla lo de antes se suelta", () => {
    const { motor, vista } = montar(tema);
    vista.frame(entrada());
    const geos = (): Set<BufferGeometry> => {
      const s = new Set<BufferGeometry>();
      motor.escena.traverse((o) => {
        const g = (o as Mesh).geometry as BufferGeometry | undefined;
        if (g) s.add(g);
      });
      return s;
    };
    const antes = geos(), sueltas = new Set<BufferGeometry>();
    for (const g of antes) g.addEventListener("dispose", () => sueltas.add(g));
    vista.frame(entrada({ gente: [...NOMBRES].reverse() }));
    const quedan = geos(), salieron = [...antes].filter((g) => !quedan.has(g));
    // Los muñecos, los foquitos, sus luces, las sombras y los haces: ni una malla de la kermés.
    expect(salieron.length).toBeLessThanOrEqual(6);
    expect(salieron.every((g) => sueltas.has(g))).toBe(true);
    // Si se suma alguien cambian además las dos mallas de las gradas. La plaza, no.
    vista.frame(entrada({ gente: [...NOMBRES, "Nora Z"] }));
    const conUnaMas = geos(), cambian = [...quedan].filter((g) => !conUnaMas.has(g));
    expect(cambian.length).toBeGreaterThan(6);
    expect(cambian.length).toBeLessThanOrEqual(8);
    vista.frame(entrada({ w: 390, h: 844, R: 156, u: 1, version: 2, centro: { x: 195, y: 320 } }));
    const ahora = geos(), idas = [...antes].filter((g) => !ahora.has(g));
    expect(idas.length).toBeGreaterThan(8);
    expect(idas.every((g) => sueltas.has(g))).toBe(true);
    const vivas = new Set<unknown>();
    motor.escena.traverse((o) => {
      const m = o as Mesh;
      for (const x of [m.geometry, ...(m.material ? [m.material].flat() : [])] as (BufferGeometry | Material | undefined)[]) if (x) {
        vivas.add(x);
        (x as Material).addEventListener("dispose", () => vivas.delete(x));
      }
    });
    vista.destruir();
    motor.basura.vaciar();
    expect(vivas.size).toBe(0);
  });

  it("al girar el celular o si llega la lista de nuevo, a nadie se lo moldea otra vez en el medio del show", async () => {
    // Una página recién abierta, con una sola ruleta: los moldes se tiran cuando se va la última sala.
    vi.resetModules();
    const { vista } = montar(tema, (await import("./wheel-3d")).fabricaRueda);
    moldeados.cuerpos = 0;
    vista.frame(entrada());
    const alEmpezar = moldeados.cuerpos;
    expect(alEmpezar).toBeGreaterThan(0);
    vista.frame(entrada({ w: 390, h: 844, R: 156, u: 1, version: 2, centro: { x: 195, y: 320 } }));
    vista.frame(entrada({ w: 390, h: 844, R: 156, u: 1, version: 2, centro: { x: 195, y: 320 }, gente: [...NOMBRES] }));
    expect(moldeados.cuerpos).toBe(alEmpezar);
    vista.destruir();
  });

  it("el mismo cuadro da lo mismo, y no se usa el azar", () => {
    const azar = vi.spyOn(Math, "random");
    const foto = (): string => {
      const { motor, vista } = montar(tema);
      // three.js pone un identificador al azar a cada cosa que arma: eso lo presta el motor. Acá se mira el cuadro que sigue a todo armado.
      for (let i = 0; i < 14; i++) vista.frame(entrada({ t: 6 }));
      azar.mockClear();
      vista.frame(entrada({ t: 6.5 }));
      expect(azar).not.toHaveBeenCalled();
      const n: number[] = [];
      motor.escena.traverse((o) => {
        if ((o as InstancedMesh).isInstancedMesh) n.push(...(o as InstancedMesh).instanceMatrix.array.slice(0, 160));
      });
      return JSON.stringify(n);
    };
    expect(foto()).toBe(foto());
    azar.mockRestore();
  });
});
