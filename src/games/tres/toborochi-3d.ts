import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, DirectionalLight, DoubleSide, Euler, Float32BufferAttribute,
  Fog, Group, HemisphereLight, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SphereGeometry,
  Object3D, Vector3, type Material,
} from "three";
import { hashDe } from "../pixi/kit/azar";
import { disposicion, puntoDe, type Geo } from "../pixi/toborochi-arbol";
import { CIELOS, SombrasDeContacto, esparcirPorHash } from "./escena";
import { Instancias } from "./figuras";
import { hash, sinAzarDeTres } from "./ids";
import { definir3D } from "./motor";
import type { Motor3D } from "./motor";
import { aMundo, camaraParaMotor, distanciaDe, perfilEn, profMax, suave, type EntradaToborochi, type PantallaFlor } from "./toborochi-3d-mapa";
import { APLASTE, capasDeFlores, copaDe, fondoDelTronco, panzaDe } from "./toborochi-3d-copa";
import { geoCorazon, geoEspina, geoFlor, geoFlorChica, geoMata, geoPetalo, geoRacimo, geoRamas, geoTronco, radioDelTronco, type MedidasTronco, type RamaFija } from "./toborochi-3d-piezas";
import type { Fabrica3D, Lanzador } from "./tipos";

export type { EntradaToborochi, FlorE, PantallaFlor } from "./toborochi-3d-mapa";

/**
 * El Toborochi en 3D (src/games/tres/README.md; el 2D y el plan en `pixi/toborochi*.ts`).
 *
 * Un toborochi solo en un campo abierto, de verdad: el tronco de botella, alto y panzón, con sus vetas y sus espinas, la copa
 * ancha y siempre llena de flores (`toborochi-3d-copa.ts`), los pétalos que caen de a poco sobre la alfombra rosada, las
 * flores que caen girando y enseñando el revés hasta quedar tendidas en el pasto, y un colibrí que se acerca y retrocede
 * en profundidad. No decide nada: el 2D pone dónde está cada flor, cuánto se dobla con el viento, cuánto brilla y por
 * dónde vuela el colibrí; esto lo viste. La cámara es la del director del 2D (ver `toborochi-3d-mapa.ts`), así que la
 * flor de quien gana, el foco, la placa y los nombres caen donde el 2D los espera. Las caras y los nombres siguen siendo
 * de PixiJS, encima.
 *
 * Sin azar: todo es función de `t` y de un hash del lugar. Nada de esto sabe quién gana antes del golpe: el único dato es
 * `e.ganador`, que el 2D llena recién cuando cae el golpe.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));

/* ------------------------------------------------------------- la paleta */
interface Paleta {
  /** Las cuatro franjas del cielo, de arriba al horizonte (cada una, de un color al otro). */
  bandas: readonly (readonly [number, number])[];
  suelo: number;
  matas: number;
  /** La alfombra de pétalos debajo del árbol, y la sombra que la copa le echa. */
  alfombra: number;
  sombraCopa: number;
  /** La copa, de abajo (en sombra) a arriba (al sol). */
  copa: readonly [number, number, number];
  cerroLejos: number;
  cerroCerca: number;
  piel: number;
  sombra: number;
  espina: number;
  rama: number;
  sol: number;
  nube: number;
  tinta: number;
  /** De dónde viene el sol: la elevación en grados. */
  elevacionSol: number;
  /** Los acentos de la luz (la hemisférica y el sol) y cuánto pesan. */
  rosaMezcla: number;
}

const PALETAS: Record<"claro" | "oscuro", Paleta> = {
  oscuro: {
    bandas: [[0x2d2352, 0x4a3470], [0x6b3b78, 0x9a4b80], [0xc2587a, 0xe07a72], [0xf2985c, 0xffc07a]],
    suelo: 0x59764a, matas: 0x7d9c5e, alfombra: 0xd987a8, sombraCopa: 0x6d5560, copa: [0xa8427c, 0xe06aa4, 0xff9cc8], cerroLejos: 0x4e3a6c, cerroCerca: 0x3b2c58,
    piel: 0x98a384, sombra: 0x646f55, espina: 0xcfc6a8, rama: 0x6f6a58, sol: 0xffe2a8, nube: 0x2b2542, tinta: 0x16161f, elevacionSol: 20, rosaMezcla: 0.12,
  },
  claro: {
    bandas: [[0x8fc7f0, 0xa9d6f5], [0xc2e2f5, 0xdcecf0], [0xf6e6dc, 0xfbe0d0], [0xfdd8c2, 0xfcd0b4]],
    suelo: 0x8dbb78, matas: 0x6aa257, alfombra: 0xf3b4cc, sombraCopa: 0xa7a08a, copa: [0xcf6899, 0xf488b8, 0xffb6d6], cerroLejos: 0xb2cfae, cerroCerca: 0x95bd92,
    piel: 0xa9b496, sombra: 0x7f8d6c, espina: 0xece4cb, rama: 0x7d6e58, sol: 0xfff6d6, nube: 0x6c7893, tinta: 0x191919, elevacionSol: 50, rosaMezcla: 0,
  },
};

/** De dónde viene la luz del sol: de adelante a la izquierda, a la altura que dice la paleta. */
function haciaElSolDe(P: Paleta): Vector3 {
  const E = (P.elevacionSol * Math.PI) / 180;
  return new Vector3(-0.5 * Math.cos(E), Math.sin(E), 0.87 * Math.cos(E)).normalize();
}

const ROSAS = [0xff8fc0, 0xffa2cc, 0xfa7fb6];
/** El contorno de las flores de la gente: con él se distinguen de las de adorno, que no llevan. */
const ROSA_BORDE = 0x9c1f5e;
const CREMA = 0xfff4d6;
const ORO = 0xffc629;
const ORO_NOCHE = 0xffd24d;
const BLANCO = 0xffffff;

const mezcla = (a: number, b: number, k: number): number => {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, k), g = lerp((a >> 8) & 255, (b >> 8) & 255, k), bl = lerp(a & 255, b & 255, k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
};

/** Cuántos pétalos suben en el remolino del golpe, y cuántas rayas de viento y pétalos en el aire hay. */
const REMOLINO_MAX = 48;
const RAYAS = 14;
const AIRE = 18;
/** Cuántos pétalos caen de a poco todo el tiempo, con la calidad más alta y con la más baja. */
const CAEN: readonly [number, number] = [34, 12];
/** Cuántos pétalos hay tendidos en la alfombra. */
const TENDIDOS = 420;
const TRAMOS_RAYA = 7;
/** Hasta cuántas flores llevan el contorno fino; con más, uno de menos caras. Todas lo llevan: es lo que las distingue de las de adorno. */
const CONTORNO_FINO = 60;

/** El radio de la cúpula del cielo, en unidades 3D. */
const RC = 2600;

/* --------------------------------------------------------------- lo que arma */
interface Armado {
  /** Con qué tamaño de pantalla se armó. */
  w: number;
  h: number;
  n: number;
  actualizar(e: EntradaToborochi, s: number): void;
  pantallaDe(id: number): PantallaFlor | null;
  soltar(): void;
}

const fabrica: Fabrica3D<EntradaToborochi> = (motor, o) => {
  const P = PALETAS[o.tema];
  const noche = o.tema === "oscuro";
  const B = motor.basura;
  const escena = motor.escena;

  /* ---------------------------------------------------------- luces y niebla */
  const C = CIELOS[o.tema];
  const horizonte = new Color(mezcla((P.bandas[3] as readonly [number, number])[0], (P.bandas[3] as readonly [number, number])[1], 0.5));
  const niebla = new Fog(horizonte, 1, 2);
  escena.fog = niebla;
  const hemi = new HemisphereLight(C.hemiCielo, C.hemiSuelo, C.hemiFuerza);
  const sol = new DirectionalLight(C.luzSol, C.luzSolFuerza);
  escena.add(hemi, sol, sol.target);
  const haciaElSol = haciaElSolDe(P);

  /* ---------------------------------------------------------------- el cielo */
  const cenit = new Color(mezcla((P.bandas[0] as readonly [number, number])[0], 0x000000, noche ? 0.25 : 0));
  const franjas = P.bandas.map(([a, b]) => new Color(mezcla(a, b, 0.5)));
  const domoGeo = B.add(new SphereGeometry(RC, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const pos = domoGeo.getAttribute("position");
  const colores: number[] = [];
  const cT = new Color();
  for (let i = 0; i < pos.count; i++) {
    // Cuatro franjas entre el horizonte y unos 20 grados; después, hacia el cenit.
    const k = c01(pos.getY(i) / RC / 0.36) * 3;
    const j = Math.min(2, Math.floor(k));
    cT.copy(franjas[3 - j] as Color).lerp(franjas[2 - j] as Color, k - j);
    if (k >= 3) cT.copy(franjas[0] as Color).lerp(cenit, c01((pos.getY(i) / RC - 0.36) / 0.5));
    colores.push(cT.r, cT.g, cT.b);
  }
  domoGeo.setAttribute("color", new Float32BufferAttribute(colores, 3));
  const matCielo = B.add(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  const domo = new Mesh(domoGeo, matCielo);
  // El cielo va al final de lo que no es transparente: lo que tapa el árbol no se pinta dos veces.
  domo.renderOrder = 9;
  domo.frustumCulled = false;
  escena.add(domo);
  // El sol (de mañana, alto a la izquierda; al atardecer, bajo a la derecha), plano. En una pantalla parada quedaba partido por el
  // borde: ahí sale del cuadro.
  const disco = new Mesh(B.add(new CircleGeometry(RC * 0.045, 24)), B.add(new MeshBasicMaterial({ color: P.sol, fog: false })));
  disco.renderOrder = 8;
  disco.frustumCulled = false;
  domo.add(disco);
  const ponerSol = (aspecto: number): void => {
    const az = (noche ? 1 : -1) * (aspecto < 1.05 ? 0.7 : noche ? 0.3 : 0.32), el = noche ? 0.09 : 0.2;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    disco.position.copy(dir).multiplyScalar(RC * 0.92);
    disco.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), dir.negate());
  };
  const blanco = new Color(0xffffff);
  const velo = new Color(P.nube).lerp(new Color(0xffffff), 0.35);
  const tinte = new Color();

  let armado: Armado | null = null;
  let ultimaCalidad = motor.ajustes.nivel;
  motor.alCambiarNivel((a) => {
    ultimaCalidad = a.nivel;
  });

  return {
    frame(e) {
      const claveH = `${e.w}x${e.h}`;
      if (!armado || `${armado.w}x${armado.h}` !== claveH || armado.n !== e.n) {
        armado?.soltar();
        // three.js le pone a cada objeto un identificador al azar: el auditor cuenta cada tirada, y el motor ya presta un contador al armar la vista y en cada cuadro, pero este armado cae entre los dos.
        armado = sinAzarDeTres(() => armar(motor, o, P, e));
        ponerSol(e.w / Math.max(1, e.h));
      }
      const a = armado;
      const perfil = perfilEn(e);
      const ent = { ...e, cam: camaraParaMotor(e.cam) };
      motor.cuadro(ent, perfil, (mapa, pose) => {
        // El cielo sigue a la cámara; el velo del surazo solo lo oscurece a él (a las flores no las toca).
        domo.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        tinte.copy(blanco).lerp(velo, c01(e.nube) * 0.7);
        matCielo.color.copy(tinte);
        sol.target.position.set(pose.mira[0], pose.mira[1], pose.mira[2]);
        sol.position.set(pose.mira[0] + haciaElSol.x * 200, pose.mira[1] + haciaElSol.y * 200, pose.mira[2] + haciaElSol.z * 200);
        // La niebla separa los planos: desde 1,5 veces la distancia a la escena y cierra a 5.
        const dist = distanciaDe(e.h) * mapa.s;
        niebla.near = dist * 1.5;
        niebla.far = dist * 5;
        a.actualizar(e, mapa.s);
      });
      const au = motor.auditoria as unknown as Record<string, number> | null;
      if (au) {
        const info = motor.renderer.info;
        au.llamadas = info.render.calls;
        au.triangulos = info.render.triangles;
        au.maxLlamadas = Math.max(au.maxLlamadas ?? 0, info.render.calls);
        au.nivel3d = ultimaCalidad === "alta" ? 2 : ultimaCalidad === "media" ? 1 : 0;
        // Para el medidor de encuadre (scripts/medir-toborochi-3d.mjs): dónde cae cada flor en la pantalla en este cuadro.
        au.tQuedan0 = e.tQuedan0;
        au.tPico = e.tPico;
        au.tau = e.tau;
        const lista: unknown[] = [];
        for (let i = 0; i < e.n; i++) {
          const f = e.flores[i];
          const p = f && f.escala > 0.015 ? armado?.pantallaDe(i) : null;
          if (p && f) lista.push([i, p.x, p.y, p.alto, f.cae > 0 || f.suelo ? 0 : 1]);
        }
        (au as unknown as { pantallas: unknown[] }).pantallas = lista;
      }
    },
    pantallaDe: (id) => armado?.pantallaDe(id) ?? null,
    reconstruir() {
      armado?.soltar();
      armado = null;
    },
    destruir() {
      armado?.soltar();
      armado = null;
    },
  };
};

/* ----------------------------------------------------------- el armado del mundo */

function armar(motor: Motor3D, o: { tema: "claro" | "oscuro" }, P: Paleta, e0: EntradaToborochi): Armado {
  const noche = o.tema === "oscuro";
  const g: Geo = e0.geo;
  const n = e0.n;
  const h = e0.h;
  const D = distanciaDe(h);
  const DZ = profMax(h);
  const mundo = new Group();
  motor.escena.add(mundo);
  const desechos: { dispose(): void }[] = [];
  const reg = <T extends { dispose(): void }>(x: T): T => {
    desechos.push(x);
    motor.basura.add(x);
    return x;
  };
  const lambert = (color: number, extra: object = {}): MeshLambertMaterial => reg(new MeshLambertMaterial({ color, flatShading: true, ...extra }));
  const basico = (color: number, extra: object = {}): MeshBasicMaterial => reg(new MeshBasicMaterial({ color, ...extra }));
  // Lo que mira para arriba (el campo, la alfombra, el pasto) recibe siempre la misma luz: se la calcula una vez y se pinta con
  // un material sin luces. El campo es media pantalla, y así cuesta mucho menos en un equipo justo.
  const C = CIELOS[o.tema];
  const cieloL = new Color(C.hemiCielo), sueloL = new Color(C.hemiSuelo), solL = new Color(C.luzSol), alSol = haciaElSolDe(P);
  /** La luz que recibe una cara que mira hacia `(x, y, z)`: la misma cuenta que hace la placa con la luz del cielo y la del sol. */
  const luzEn = (x: number, y: number, z: number): Color => new Color().copy(sueloL).lerp(cieloL, 0.5 * y + 0.5).multiplyScalar(C.hemiFuerza)
    .add(new Color().copy(solL).multiplyScalar(C.luzSolFuerza * Math.max(0, x * alSol.x + y * alSol.y + z * alSol.z))).multiplyScalar(1 / Math.PI);
  const deArriba = luzEn(0, 1, 0);
  const iluminado = (color: number, extra: object = {}): MeshBasicMaterial => {
    const m = reg(new MeshBasicMaterial({ color, ...extra }));
    m.color.multiply(deArriba);
    return m;
  };
  const agregar = (m: Object3D): void => void mundo.add(m);
  const mesh = (geo: BufferGeometry, mat: Material): Mesh => new Mesh(reg(geo), mat);
  const copa = copaDe(g);
  /** El pasto y los pétalos del piso: en un equipo justo se dibujan menos. Están esparcidos en cualquier orden. */
  const deFondo: [InstancedMesh, number][] = [];

  /* ------------------------------------------------------------ el piso y los cerros */
  const GRANDE = Math.max(g.w, h) * 40;
  const piso = mesh(new PlaneGeometry(GRANDE, GRANDE), iluminado(P.suelo));
  piso.renderOrder = 2;
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(g.cx, -0.5, 0);
  agregar(piso);
  // La alfombra: el pasto teñido de rosa debajo de la copa, con la sombra del árbol en el medio, que se pierde hacia los bordes.
  {
    const rx = g.copa.ancho * 0.62, rz = g.copa.ancho * 0.36, N = 28;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const cSuelo = new Color(P.suelo), cRosa = new Color(P.alfombra).lerp(cSuelo, 0.4), cSombra = new Color(P.sombraCopa).lerp(cRosa, 0.3);
    const anillos: readonly (readonly [number, Color])[] = [[0, cSombra], [0.22, cSombra], [0.5, cRosa], [1, cSuelo]];
    anillos.forEach(([k, c], a) => {
      for (let i = 0; i < N; i++) {
        const an = (i / N) * Math.PI * 2, r = k * (a === 2 ? 0.92 + 0.16 * hash(i, 81) : 1);
        pos.push(Math.cos(an) * rx * r, 0, Math.sin(an) * rz * r);
        col.push(c.r, c.g, c.b);
        const j = (i + 1) % N;
        if (a) idx.push((a - 1) * N + i, a * N + j, a * N + i, (a - 1) * N + i, (a - 1) * N + j, a * N + j);
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const alf = mesh(geo, iluminado(BLANCO, { vertexColors: true, side: DoubleSide }));
    alf.renderOrder = 1;
    alf.position.set(g.cx, 0.3, fondoDelTronco(g) * 0.4);
    agregar(alf);
  }
  // Los pétalos tendidos: más juntos cerca del tronco.
  {
    const im = new Instancias(reg(geoPetalo()), iluminado(BLANCO, { side: DoubleSide }), TENDIDOS, motor.basura);
    const d = new Object3D();
    for (let i = 0; i < TENDIDOS; i++) {
      const an = 6.28 * hash(i, 83), r = Math.pow(hash(i, 84), 0.7);
      const t = Math.max(3 * g.k, g.copa.ancho * 0.0085) * (0.7 + 0.6 * hash(i, 85));
      d.position.set(g.cx + Math.cos(an) * r * g.copa.ancho * 0.72, 0.8, fondoDelTronco(g) * 0.4 + Math.sin(an) * r * g.copa.ancho * 0.44);
      d.rotation.set(0, 6.28 * hash(i, 86), 0);
      d.scale.setScalar(t);
      d.updateMatrix();
      im.ponerMatriz(i, d.matrix, hash(i, 87) > 0.6 ? 0xffd9e8 : hash(i, 88) > 0.5 ? 0xff9ccb : 0xf57ab4);
    }
    im.usar(TENDIDOS);
    im.fin();
    agregar(im.malla);
    deFondo.push([im.malla, TENDIDOS]);
  }
  // Las matas, esparcidas por hash.
  {
    const im = esparcirPorHash(motor, {
      geo: reg(geoMata()), material: iluminado(P.matas, { side: DoubleSide }), x0: g.cx - g.w * 0.75, x1: g.cx + g.w * 0.75, z0: -D * 0.9, z1: D * 0.5, cantidad: 420, semilla: 3,
      evitar: (x, z) => Math.hypot(x - g.cx, z - fondoDelTronco(g)) < panzaDe(g) * 0.75,
      ubicar: (r, d, x, z) => {
        d.position.set(x, 0, z);
        const alto = (6 + 9 * r) * g.k;
        d.scale.set(alto * 0.8, alto, alto * 0.8);
        d.rotation.y = (r - 0.5) * 1.6;
      },
    });
    mundo.add(im);
    deFondo.push([im, im.count]);
  }
  // Los cerros, en dos capas, apoyados en el piso donde ya es pura bruma: nunca flotan sobre el campo.
  {
    const Hc = Math.max(1, g.suelo - (g.top + g.bottom) / 2);
    const cBruma = new Color(mezcla((P.bandas[3] as readonly [number, number])[0], (P.bandas[3] as readonly [number, number])[1], 0.5));
    const cerros = (lejos: number, alto: number, color: number, fase: number): void => {
      const z = -D * lejos, escala = 1 + lejos;
      const ancho = Math.max(g.w, h) * escala * 1.1;
      const N = 38;
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      const c = new Color(color), pie = new Color(color).lerp(cBruma, 0.7);
      for (let i = 0; i <= N; i++) {
        const x = g.cx - ancho + (i / N) * 2 * ancho;
        const forma = (0.5 + 0.5 * Math.sin(i * 0.9 + fase)) * (0.65 + 0.35 * hashDe(i, fase * 10));
        // La cresta queda por encima del horizonte (la altura de la vista) lo que dice `alto`, en partes del alto de la pantalla.
        const cresta = Hc + (0.012 + alto * forma) * h * escala;
        pos.push(x, 0, z, x, Hc * 0.9, z, x, cresta, z);
        col.push(cBruma.r, cBruma.g, cBruma.b, pie.r, pie.g, pie.b, c.r, c.g, c.b);
        if (i < N) for (const f of [0, 1]) idx.push(3 * i + f, 3 * i + f + 1, 3 * i + f + 3, 3 * i + f + 1, 3 * i + f + 4, 3 * i + f + 3);
      }
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      agregar(mesh(geo, reg(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }))));
    };
    cerros(4.6, 0.062, P.cerroLejos, 1);
    cerros(3.9, 0.036, P.cerroCerca, 3);
  }

  /* --------------------------------------------------------------------- el tronco */
  // El tronco de botella, plantado atrás del plano de las flores: ninguna que cae girando lo toca.
  const zT = fondoDelTronco(g);
  const W3 = panzaDe(g);
  const pieCopa = g.suelo - g.copa.base;
  const medidas: MedidasTronco = { y0: -2 * g.k, y1: pieCopa * 0.9, ancho: W3 };
  const alturaTronco = medidas.y1 - medidas.y0;
  const troncoG = new Group();
  troncoG.matrixAutoUpdate = false;
  let bordeTronco: Mesh;
  troncoG.userData.figura = "tronco";
  {
    const geoT = reg(geoTronco(medidas, P.piel, P.sombra));
    const tronco = new Mesh(geoT, reg(new MeshLambertMaterial({ color: BLANCO, vertexColors: true })));
    troncoG.add(tronco);
    // El contorno de tinta: la misma forma por dentro, un poco más ancha.
    bordeTronco = new Mesh(geoT, basico(P.tinta, { side: BackSide }));
    bordeTronco.scale.set(1.045, 1.0, 1.045);
    troncoG.add(bordeTronco);
    // Las espinas: conos chicos repartidos por todo el frente y los costados, cada uno hacia afuera y un poco arriba.
    const ESPINAS = 84;
    const espinas = new Instancias(reg(geoEspina()), lambert(P.espina), ESPINAS, motor.basura);
    const m = new Matrix4(), q = new Quaternion(), vS = new Vector3(), vP = new Vector3(), arriba = new Vector3(0, 1, 0), dir = new Vector3();
    for (let i = 0; i < ESPINAS; i++) {
      // Repartidas como las semillas de un girasol sobre el cilindro: parejas, sin hileras.
      const s = 0.07 + 0.6 * ((i + 0.5) / ESPINAS);
      const y = medidas.y0 + alturaTronco * s;
      const ang = (((i * 0.6180339887) % 1) - 0.5) * 3.7;
      const radio = radioDelTronco(medidas, y);
      const l = W3 * (0.026 + 0.014 * hash(i, 5));
      dir.set(Math.sin(ang), 0.35, Math.cos(ang)).normalize();
      q.setFromUnitVectors(arriba, dir);
      vP.set(Math.sin(ang) * radio * 0.97, y, Math.cos(ang) * radio * 0.97);
      vS.set(l, l * 2.1, l);
      m.compose(vP, q, vS);
      espinas.ponerMatriz(i, m);
    }
    espinas.usar(ESPINAS);
    espinas.fin();
    troncoG.add(espinas.malla);
    agregar(troncoG);
    // La sombra del tronco, justo debajo de su pie.
    const sombra = new SombrasDeContacto(motor, 1, 0.34);
    sombra.usar(1);
    sombra.poner(0, g.cx + W3 * 0.12, zT + W3 * 0.05, W3 * 0.78, W3 * 0.5, 0.9);
    sombra.fin();
    mundo.add(sombra.malla);
  }

  /* --------------------------------------------------------------------- la copa */
  // Las ramas, los racimos y las flores de adorno: quietas en su grupo, que se dobla entero con el viento sin rehacer nada.
  const copaG = new Group();
  copaG.matrixAutoUpdate = false;
  const tonoCopa = new Color();
  const cRama = mezcla(P.piel, noche ? 0x3f3626 : 0x5a4a34, 0.35);
  {
    // Salen de la boca del tronco, en ronda, y se abren hasta meterse en los racimos: se ven por debajo de la copa.
    const ancho = g.copa.ancho / 2, cuello = radioDelTronco(medidas, medidas.y1), medio = Math.sqrt(ancho * g.copa.alto);
    const ramas: RamaFija[] = [-0.92, -0.66, -0.42, -0.16, 0.1, 0.36, 0.62, 0.88].map((u, i) => ({
      de: [u * cuello * 0.62, medidas.y1 - cuello * 1.3, zT + (i % 2 ? -0.4 : 0.42) * cuello],
      a: [u * ancho * 0.8, pieCopa + g.copa.alto * (0.24 + 0.3 * (1 - u * u)), copa.frente - medio * (i % 2 ? 0.75 : 0.42)],
      r0: cuello * 0.5, r1: W3 * 0.028,
    }));
    copaG.add(new Mesh(reg(geoRamas(ramas)), lambert(cRama, { side: DoubleSide })));
  }
  // La copa no gira nunca: la luz de cada racimo y de cada flor de adorno se calcula una vez, al armarla. Son cientos.
  const matRacimo = basico(BLANCO, { vertexColors: true });
  const matAdorno = basico(BLANCO, { vertexColors: true, side: DoubleSide });
  const racimos = new Instancias(reg(geoRacimo(luzEn, APLASTE)), matRacimo, copa.racimos.length, motor.basura);
  const adornos = new Instancias(reg(geoFlorChica()), matAdorno, copa.adornos.length, motor.basura);
  {
    const d = new Object3D(), q = new Quaternion(), frente = new Vector3(0, 0, 1), hacia = new Vector3(), giro = new Quaternion();
    const [baja, media, alta] = P.copa.map((c) => new Color(c)) as [Color, Color, Color];
    const deLuz = (l: number): number => (l < 0.5 ? tonoCopa.copy(baja).lerp(media, l * 2) : tonoCopa.copy(media).lerp(alta, l * 2 - 1)).getHex();
    copa.racimos.forEach((r, i) => racimos.poner(i, r.x - g.cx, r.y, r.z, r.r, r.r * APLASTE, r.r, 0, deLuz(r.luz)));
    racimos.usar(copa.racimos.length);
    racimos.fin();
    const claro = new Color(0xffffff), tinte = new Color();
    copa.adornos.forEach((a, i) => {
      hacia.set(a.nx, a.ny, a.nz);
      q.setFromUnitVectors(frente, hacia).multiply(giro.setFromAxisAngle(frente, a.giro));
      d.position.set(a.x - g.cx, a.y, a.z);
      d.quaternion.copy(q);
      d.scale.setScalar(a.r);
      d.updateMatrix();
      // Del rosa claro al encendido, y más apagadas las de abajo.
      const alto = c01((a.y - pieCopa) / g.copa.alto);
      tinte.setHex(a.tono < 0.4 ? 0xffe3f0 : a.tono < 0.75 ? 0xffbcdc : 0xf98fc4).lerp(claro, 0.1).multiplyScalar(0.78 + 0.3 * alto);
      adornos.ponerMatriz(i, d.matrix);
      adornos.malla.setColorAt(i, tinte.multiply(luzEn(a.nx, a.ny, a.nz)));
    });
    adornos.fin();
    for (const x of [racimos, adornos]) x.malla.userData = { figura: "copa", de: () => 0 };
    copaG.add(racimos.malla, adornos.malla);
    // De adelante hacia atrás: lo de atrás que queda tapado no se pinta.
    adornos.malla.renderOrder = -5;
    racimos.malla.renderOrder = -4;
    agregar(copaG);
  }
  /** Cuántas flores de adorno se dibujan: en un equipo justo, la mitad: los racimos ya son del mismo rosa. Están en un orden repartido, así la copa sigue pareja. */
  const cuantosAdornos = (): number => Math.round(copa.adornos.length * (motor.ajustes.nivel === "baja" ? 0.5 : 1));

  /* ----------------------------------------------------------------- las flores */
  // Una malla por flor de cinco pétalos (ver `geoFlor`). El contorno es la misma flor crecida para todos lados y apenas atrás.
  const florGeo = reg(geoFlor(0, n <= CONTORNO_FINO ? 5 : 3));
  const centroGeo = reg(new SphereGeometry(1, 10, 4));
  const matPetalo = lambert(BLANCO, { vertexColors: true, side: DoubleSide });
  const petalos = new Instancias(florGeo, matPetalo, n, motor.basura);
  const matBorde = basico(BLANCO, { side: DoubleSide });
  const contornos = new Instancias(reg(n <= CONTORNO_FINO ? geoFlor(0.065) : geoFlor(0.13, 3)), matBorde, n, motor.basura);
  const centros = new Instancias(centroGeo, lambert(CREMA), n, motor.basura);
  const estambres = new Instancias(reg(geoCorazon()), basico(BLANCO, { vertexColors: true, side: DoubleSide }), n, motor.basura);
  for (const x of [contornos, petalos, centros, estambres]) {
    x.malla.userData.figura = "flor";
    x.malla.renderOrder = x === contornos ? -6 : -7;
    agregar(x.malla);
  }
  const oro = noche ? ORO_NOCHE : ORO;

  // Lo de cada pieza, en la flor de radio 1.
  const O = new Object3D();
  const locBorde = new Matrix4().compose(new Vector3(0, 0, -0.05), new Quaternion(), new Vector3(1, 1, 1));
  const locBordeOro = new Matrix4().compose(new Vector3(0, 0, -0.06), new Quaternion(), new Vector3(1.09, 1.09, 1));
  const locCentro = new Matrix4().compose(new Vector3(0, 0, 0.06), new Quaternion(), new Vector3(0.5, 0.5, 0.15));
  
  // El color de cada flor, como en el 2D.
  const rosaDe = (i: number): number => mezcla(ROSAS[Math.floor(hashDe(i, 5) * 3)] as number, 0xffffff, P.rosaMezcla);
  const clave = new Int16Array(n).fill(-1);
  const colorTmp = new Color();
  const posF = new Float32Array(n * 3);
  const orient = new Float32Array(n * 3);
  const rad = new Float32Array(n);
  const visible = new Uint8Array(n);

  // La profundidad de cada flor sale de su lugar en la copa: dos que se pisan en la pantalla van en capas distintas.
  const capas = new Map<string, number>();
  {
    const lugares = disposicion(n).lugares, z = capasDeFlores(lugares, g);
    lugares.forEach((l, i) => capas.set(`${l.u}|${l.v}`, z[i] ?? 0));
  }

  const mF = new Matrix4(), mP = new Matrix4();
  const vP = new Vector3(), vS = new Vector3(), qF = new Quaternion(), eF = new Euler();
  const cero = new Matrix4().makeScale(0, 0, 0);

  // El hilo de la flor que se descuelga, y dónde está el lugar del que cuelga.
  const hPos = new Float32Array(n * 12);
  const hGeo = new BufferGeometry();
  hGeo.setAttribute("position", new BufferAttribute(hPos, 3));
  hGeo.setIndex(Array.from({ length: n }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => k + i * 4)).flat());
  const hilos = mesh(hGeo, basico(cRama, { side: DoubleSide }));
  hilos.frustumCulled = false;
  hilos.visible = false;
  agregar(hilos);
  const sitioDe = new Map<string, { x: number; y: number }>(disposicion(n).lugares.map((l) => [`${l.u}|${l.v}`, puntoDe(g, l)] as const));

  /* ------------------------------------------------------------------ el colibrí */
  const ave = new Group();
  ave.visible = false;
  const parte = (geo: BufferGeometry, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0): Mesh => {
    const m = new Mesh(reg(geo), lambert(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.z = rz;
    ave.add(m);
    return m;
  };
  const esf = (a: number, b: number): SphereGeometry => new SphereGeometry(1, a, b);
  parte(esf(8, 6), 0x1fa67a, 0, 0, 0, 0.95, 0.46, 0.5);
  parte(esf(7, 4), 0xcfeccb, 0.12, -0.17, 0.05, 0.62, 0.24, 0.42);
  parte(esf(7, 5), 0x2ec4a0, 0.98, 0.12, 0, 0.38, 0.38, 0.38);
  parte(esf(6, 4), 0xe0364f, 1.04, -0.1, 0.1, 0.17, 0.17, 0.2);
  parte(esf(5, 4), 0x16161f, 1.1, 0.2, 0.3, 0.07, 0.07, 0.07);
  {
    // El pico: un cono largo que apunta hacia adelante.
    const pico = new ConeGeometry(1, 1, 4, 1);
    pico.rotateZ(-Math.PI / 2);
    pico.translate(0.5, 0, 0);
    parte(pico, 0x16161f, 1.28, 0.06, 0, 1.22, 0.15, 0.15);
    // La cola: tres puntas hacia atrás.
    const cola = new ConeGeometry(1, 1, 3, 1);
    cola.rotateZ(Math.PI / 2);
    cola.translate(-0.5, 0, 0);
    parte(cola, 0x127a5a, -0.7, 0, 0, 1.15, 0.38, 0.5);
  }
  // Las alas: un abanico translúcido a cada lado (no un aleteo cuadro a cuadro, que sería un destello).
  const alas: Mesh[] = [];
  {
    const geoAla = reg(new PlaneGeometry(1.7, 0.5));
    geoAla.translate(0.85, 0, 0);
    const matAla = reg(new MeshBasicMaterial({ color: 0xdff7ff, transparent: true, opacity: 0.38, side: DoubleSide, depthWrite: false }));
    for (const lado of [1, -1]) {
      for (const abre of [-0.38, 0, 0.38]) {
        const ala = new Mesh(geoAla, matAla);
        ala.position.set(0.1, 0.2, 0.12 * lado);
        ala.userData.base = Math.PI - 0.9 + abre;
        ala.rotation.z = ala.userData.base as number;
        ala.rotation.y = lado * 0.22;
        ave.add(ala);
        alas.push(ala);
      }
    }
  }
  agregar(ave);

  /* ---------------------------------------------------- el viento y los pétalos que sube */
  const rayasGeo = new BufferGeometry();
  const yPos = new Float32Array(RAYAS * (TRAMOS_RAYA + 1) * 2 * 3);
  rayasGeo.setAttribute("position", new BufferAttribute(yPos, 3));
  {
    const idx: number[] = [];
    for (let r = 0; r < RAYAS; r++) {
      for (let j = 0; j < TRAMOS_RAYA; j++) {
        const a = (r * (TRAMOS_RAYA + 1) + j) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    rayasGeo.setIndex(idx);
  }
  const matRaya = reg(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: DoubleSide, depthWrite: false, fog: false }));
  const rayas = new Mesh(reg(rayasGeo), matRaya);
  rayas.frustumCulled = false;
  rayas.renderOrder = 3;
  agregar(rayas);
  const petaloMenor = new Instancias(reg(geoPetalo()), basico(BLANCO, { fog: false, side: DoubleSide }), CAEN[0] + AIRE + REMOLINO_MAX, motor.basura);
  petaloMenor.malla.renderOrder = 3;
  agregar(petaloMenor.malla);

  /* --------------------------------------------------------------- cada cuadro */
  const mundoAD = (x: number, y: number, dz: number): { X: number; Y: number; Z: number; k: number } => aMundo(g, D, x, y, dz);
  const vC = new Vector3();

  const actualizar = (e: EntradaToborochi, s: number): void => {
    mundo.scale.setScalar(s);
    const { tau, t } = e;
    // Desde «quedan dos» las que siguen en el árbol se alinean con el plano del árbol: la profundidad de cada una sale de su lugar.
    // Nunca del todo: si las dos últimas son vecinas, una sigue delante de la otra.
    const plano = 1 - 0.5 * suave((t - e.tQuedan0) / 1.2);

    /* ------------------------------------------------- el viento en la copa */
    {
      // Todo lo de la copa se corre con la altura, igual que las flores de la gente en el 2D: alcanza con inclinar el grupo.
      const abajo = e.viento * g.copa.ancho * 0.048 * 0.3, porAlto = (e.viento * g.copa.ancho * 0.048 * 0.7) / g.copa.alto;
      copaG.matrix.set(1, porAlto, 0, g.cx + abajo - porAlto * pieCopa, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      troncoG.matrix.set(1, abajo / pieCopa, 0, g.cx, 0, 1, 0, 0, 0, 0, 1, zT, 0, 0, 0, 1);
      copaG.matrixWorldNeedsUpdate = troncoG.matrixWorldNeedsUpdate = true;
      // Cuando quedan dos, la copa baja de tono, entera y para las dos por igual: así se las encuentra.
      const apaga = 1 - 0.3 * suave((t - e.tQuedan0) / 1.4);
      matRacimo.color.setScalar(apaga);
      matAdorno.color.setScalar(apaga);
      adornos.usar(cuantosAdornos());
      for (const [malla, todas] of deFondo) malla.count = Math.round(todas * (motor.ajustes.nivel === "baja" ? 0.28 : 1));
      bordeTronco.visible = motor.ajustes.nivel !== "baja";
    }

    /* ------------------------------------------------------------- las flores */
    petalos.usar(n);
    centros.usar(e.conCara ? n : 0);
    estambres.usar(e.conCara ? 0 : n);
    for (let i = 0; i < n; i++) {
      const f = e.flores[i];
      if (!f || f.escala < 0.015) {
        visible[i] = 0;
        petalos.ponerMatriz(i, cero);
        centros.ponerMatriz(i, cero);
        estambres.ponerMatriz(i, cero);
        continue;
      }
      visible[i] = 1;
      // La que gana, ya con el golpe, crece: se adelanta lo que crece y no toca a su vecina.
      const dz = (capas.get(`${f.u}|${f.v}`) ?? 0) * (f.cae > 0 ? 1 : plano) + (tau >= 0 ? 0.7 * g.r * f.brillo : 0);
      const M = mundoAD(f.x, f.y, dz);
      // Con doscientas personas la flor es chica: la que gana termina de crecer hasta que la sala la ve.
      const crece = tau >= 0 && f.cae <= 0 ? 1 + f.brillo * Math.min(0.6, Math.max(0, (24 * g.k) / g.r - 1)) : 1;
      const rW = g.r * f.escala * M.k * crece;
      let yaw = 0, pitch = 0, roll = 0;
      if (f.suelo) {
        yaw = (hash(i, 9) - 0.5) * 2.4;
        pitch = -1.1;
      } else if (f.cae > 0) {
        yaw = f.rot * 1.9;
        roll = f.rot * 0.5;
        pitch = -1.1 * suave((f.cae - 0.55) / 0.45);
      } else {
        yaw = f.rot * 1.4;
        roll = f.rot * 0.6;
      }
      // Nunca se hunde en el piso: tendida, se apoya en su pétalo más bajo.
      const Y = Math.max(M.Y, rW * (1.06 * Math.cos(pitch) + 0.04));
      posF[i * 3] = M.X;
      posF[i * 3 + 1] = Y;
      posF[i * 3 + 2] = M.Z;
      orient[i * 3] = pitch;
      orient[i * 3 + 1] = yaw;
      orient[i * 3 + 2] = roll;
      rad[i] = rW;
      qF.setFromEuler(eF.set(pitch, yaw, roll, "YXZ"));
      mF.compose(vP.set(M.X, Y, M.Z), qF, vS.setScalar(rW));
      const brilla = f.brillo > 0.02;
      const k10 = Math.round(f.brillo * 10);
      if (clave[i] !== k10) {
        clave[i] = k10;
        const cuerpo = mezcla(rosaDe(i), 0xfff1b8, 0.4 * c01(f.brillo));
        petalos.malla.setColorAt(i, colorTmp.setHex(cuerpo).multiplyScalar(1.1));
        if (petalos.malla.instanceColor) petalos.malla.instanceColor.needsUpdate = true;
        centros.malla.setColorAt(i, colorTmp.setHex(CREMA));
        if (centros.malla.instanceColor) centros.malla.instanceColor.needsUpdate = true;
      }
      petalos.ponerMatriz(i, mF);
      if (e.conCara) {
        mP.multiplyMatrices(mF, locCentro);
        centros.ponerMatriz(i, mP);
      } else estambres.ponerMatriz(i, mF);
      mP.multiplyMatrices(mF, brilla ? locBordeOro : locBorde);
      contornos.ponerMatriz(i, mP, brilla ? oro : ROSA_BORDE);
    }
    for (let i = 0; i < n; i++) if (!visible[i]) contornos.ponerMatriz(i, cero);
    contornos.usar(n);
    petalos.fin();
    contornos.fin();
    centros.fin();
    estambres.fin();

    /* --------------------------------------------------------------- los hilos */
    // La flor que se descuelga sin caer queda prendida de su lugar por un hilo: una cinta de dos caras. Las demás no lo muestran.
    {
      hPos.fill(0);
      let hay = false;
      const ancho = Math.max(0.8, g.r * 0.05);
      for (let i = 0; i < n; i++) {
        const f = e.flores[i];
        const s = sitioDe.get(f ? `${f.u}|${f.v}` : "");
        if (!f || !s || !visible[i] || f.cae > 0 || f.suelo) continue;
        const yS = g.suelo - s.y, yF = posF[i * 3 + 1] as number;
        if (yS - yF < g.r * 0.35) continue;
        hay = true;
        const b = i * 12, x0 = s.x + (e.viento * g.copa.ancho * 0.048 * (0.3 + 0.7 * f.v)), x1 = posF[i * 3] as number, z0 = copa.frente, z1 = (posF[i * 3 + 2] as number) - 0.1 * g.r;
        hPos[b] = x0 - ancho; hPos[b + 1] = yS; hPos[b + 2] = z0;
        hPos[b + 3] = x0 + ancho; hPos[b + 4] = yS; hPos[b + 5] = z0;
        hPos[b + 6] = x1 - ancho; hPos[b + 7] = yF; hPos[b + 8] = z1;
        hPos[b + 9] = x1 + ancho; hPos[b + 10] = yF; hPos[b + 11] = z1;
      }
      hilos.visible = hay;
      if (hay) hGeo.attributes.position!.needsUpdate = true;
    }

    /* ----------------------------------------------------------------- el colibrí */
    const cb = e.colibri;
    ave.visible = cb.visible;
    if (cb.visible) {
      const M = mundoAD(cb.x, cb.y, 0);
      // El que pasa lejos va por detrás de toda la copa, y el que visita nunca se mete en ella.
      ave.position.set(M.X, M.Y, cb.prof < -5.5 ? copa.frente - g.copa.ancho * 0.6 : Math.max(cb.prof, -0.45) * g.r);
      ave.scale.setScalar(cb.escala);
      ave.rotation.y = cb.mira > 0 ? 0 : Math.PI;
      // El cuerpo cabecea un poco; las alas, un temblor chico, nunca un aleteo cuadro a cuadro.
      ave.rotation.z = Math.sin(t * 5) * 0.04 * cb.aleteo;
      for (const ala of alas) ala.rotation.z = (ala.userData.base as number) + Math.sin(t * 30 + (ala.position.z > 0 ? 0 : 1.7)) * 0.07 * cb.aleteo;
    }

    /* ------------------------------------------------- el viento y el remolino */
    {
      const w = e.viento;
      matRaya.opacity = 0.4 * w;
      // Una brisa no deja rayas en el cielo: solo una ráfaga. Los pétalos se los lleva igual.
      const sopla = w > 0.04 && e.frente > -1;
      rayas.visible = sopla && w > 0.2;
      yPos.fill(0);
      if (rayas.visible) {
        const fr = e.frente;
        const j = e.olaJ;
        for (let m = 0; m < RAYAS; m++) {
          const y = g.top + (g.suelo - g.top) * (0.05 + 0.85 * hash(m, 31 + j));
          const ini = hash(m, 32 + j) * 0.6;
          const u = c01((fr + 0.2 - ini) / 0.9);
          if (u <= 0 || u >= 1) continue;
          const x0 = lerp(-g.w * 0.1, g.w * 1.1, u);
          const largo = g.w * (0.1 + 0.12 * hash(m, 33));
          const pA = { x: x0 - largo, y: y + Math.sin(u * 6 + m) * 6 * g.k };
          const pC = { x: x0 - largo / 2, y: y - 10 * g.k };
          const pB = { x: x0, y: y + Math.sin(u * 6 + m + 1) * 6 * g.k };
          const zr = 3 * DZ + hash(m, 34) * DZ;
          const ancho = Math.max(1.5, 2 * g.k) * 1.2;
          for (let q = 0; q <= TRAMOS_RAYA; q++) {
            const sq = q / TRAMOS_RAYA;
            const x = (1 - sq) * (1 - sq) * pA.x + 2 * sq * (1 - sq) * pC.x + sq * sq * pB.x;
            const yy = (1 - sq) * (1 - sq) * pA.y + 2 * sq * (1 - sq) * pC.y + sq * sq * pB.y;
            const k = ((m * (TRAMOS_RAYA + 1) + q) * 2) * 3;
            yPos[k] = x;
            yPos[k + 1] = g.suelo - yy + ancho;
            yPos[k + 2] = zr;
            yPos[k + 3] = x;
            yPos[k + 4] = g.suelo - yy - ancho;
            yPos[k + 5] = zr;
          }
        }
      }
      rayasGeo.attributes.position!.needsUpdate = true;
      // Los pétalos: los que caen de a poco todo el tiempo, los que se lleva el viento y los que suben con el golpe.
      let np = 0;
      const caen = Math.round(lerp(CAEN[1], CAEN[0], c01((motor.ajustes.particulas - 0.25) / 0.75)));
      const altoCopa = pieCopa + g.copa.alto * 0.8, tPet = Math.max(3.4 * g.k, g.copa.ancho * 0.0095);
      for (let m = 0; m < caen; m++) {
        const dura = 7 + 5 * hash(m, 91), vuelta = t / dura + hash(m, 92), u = vuelta % 1, cual = Math.floor(vuelta);
        const sale = (hash(m, 93 + (cual % 97)) - 0.5) * g.copa.ancho * 0.94;
        const y = altoCopa * (1 - u) * (0.5 + 0.5 * hash(m, 94)) + 1;
        const x = g.cx + sale + Math.sin(u * 11 + m) * 9 * g.k + u * 16 * g.k;
        // Delante del tronco y de las flores de la gente, o bien atrás de todo: nunca en el medio de una.
        const z = Math.abs(sale) < W3 * 1.3 || m % 3 ? DZ + g.r * (0.6 + 1.2 * hash(m, 95)) : zT - W3 * (1.2 + hash(m, 96));
        const crece = Math.min(1, u * 8, (1 - u) * 14);
        petalo(np++, x, y, z, tPet * crece, tPet * crece, u * 9 + m * 1.7, m % 3 === 1 ? 0xffc4dc : 0xff93c1);
      }
      if (sopla) {
        const fr = e.frente;
        for (let m = 0; m < AIRE; m++) {
          const u = c01((fr + 0.15 - hash(m, 41) * 0.5) / 0.9);
          if (u <= 0 || u >= 1) continue;
          const x = lerp(g.w * 0.25, g.w * 1.05, u);
          const y = g.copa.base - g.copa.alto * (0.2 + 0.7 * hash(m, 42)) + u * g.copa.alto * 0.3 + Math.sin(u * 9 + m) * 10 * g.k;
          petalo(np++, x, g.suelo - y, DZ + g.r * (0.7 + hash(m, 43)), tPet, tPet, u * 8 + m, 0xff97c6);
        }
      }
      if (tau >= 0 && tau < 3.2 && e.ganador >= 0) {
        const q = e.flores[e.ganador];
        if (q) {
          let m = 0;
          for (let i = 0; i < n && m < REMOLINO_MAX; i++) {
            const f = e.flores[i];
            if (!f || !f.suelo) continue;
            const u = suave((tau - 0.1 - 0.5 * hashDe(i, 51)) / 2.2);
            const idx = m++;
            if (u <= 0 || u >= 1) continue;
            const an = hashDe(i, 52) * 6.28 + u * (5 + 3 * hashDe(i, 53));
            const rd = (1 - u) * g.w * 0.12 * hashDe(i, 54) + g.r * 1.2 * u;
            const x = lerp(f.x, q.x, u) + Math.cos(an) * rd;
            const y = lerp(f.y, q.y, u) - Math.sin(u * Math.PI) * g.copa.alto * 0.25 + Math.sin(an) * rd * 0.5;
            if (Math.hypot(x - q.x, y - q.y) < g.r * 1.5) continue;
            const Mf = mundoAD(f.x, f.y, 0);
            const Z = lerp(Mf.Z, 0, u) + Math.sin(an) * rd * 0.6;
            if (np >= CAEN[0] + AIRE + REMOLINO_MAX) break;
            petalo(np++, x, Math.max(2, g.suelo - y), Z, Math.max(2, g.r * 0.22), Math.max(1.4, g.r * 0.15), an * 2, idx % 3 ? 0xff97c6 : 0xffd36a);
          }
        }
      }
      petaloMenor.usar(np);
      petaloMenor.fin();
    }
  };

  // Un pétalo suelto (el que se lleva el viento, el que sube en el remolino): chato, a (x, altura, z).
  const petalo = (i: number, x: number, y: number, z: number, rx: number, ry: number, giro: number, color: number): void => {
    const d = O;
    d.position.set(x, y, z);
    d.rotation.set(giro * 0.4, giro, giro * 0.7);
    d.scale.set(rx, Math.min(rx, ry), ry);
    d.updateMatrix();
    petaloMenor.ponerMatriz(i, d.matrix, color);
  };

  /* ----------------------------------------------------------- lo que ve la pantalla */
  const pa = new Vector3(), ex = new Vector3(), ey = new Vector3(), en = new Vector3();
  const pantallaDe = (id: number): PantallaFlor | null => {
    if (id < 0 || id >= n || !visible[id]) return null;
    const s = mundo.scale.x;
    const r = (rad[id] as number) * s;
    const cx = (posF[id * 3] as number) * s, cy = (posF[id * 3 + 1] as number) * s, cz = (posF[id * 3 + 2] as number) * s;
    const alto = motor.pantalla([cx, cy + 1.05 * r, cz], [cx, cy - 1.05 * r, cz]);
    if (!alto) return null;
    qF.setFromEuler(eF.set(orient[id * 3] as number, orient[id * 3 + 1] as number, orient[id * 3 + 2] as number, "YXZ"));
    ex.set(1, 0, 0).applyQuaternion(qF);
    ey.set(0, 1, 0).applyQuaternion(qF);
    en.set(0, 0, 1).applyQuaternion(qF);
    const cam = motor.camara.position;
    pa.set(cam.x - cx, cam.y - cy, cam.z - cz).normalize();
    const mira = en.dot(pa);
    // La cara, en el disco del centro (un poco hacia quien mira), a medio radio de lado.
    const cf = vC.set(cx, cy, cz).addScaledVector(en, 0.2 * r);
    const media = 0.49 * r;
    const P0 = motor.proyectar(cf.x, cf.y, cf.z);
    const Px1 = motor.proyectar(cf.x + ex.x * media, cf.y + ex.y * media, cf.z + ex.z * media);
    const Px0 = motor.proyectar(cf.x - ex.x * media, cf.y - ex.y * media, cf.z - ex.z * media);
    const Py1 = motor.proyectar(cf.x - ey.x * media, cf.y - ey.y * media, cf.z - ey.z * media);
    const Py0 = motor.proyectar(cf.x + ey.x * media, cf.y + ey.y * media, cf.z + ey.z * media);
    if (!P0 || !Px1 || !Px0 || !Py1 || !Py0) return { ...alto, mira, m: { a: 0, b: 0, c: 0, d: 0, tx: 0, ty: 0 } };
    return { ...alto, mira, m: { a: Px1.x - Px0.x, b: Px1.y - Px0.y, c: Py1.x - Py0.x, d: Py1.y - Py0.y, tx: P0.x, ty: P0.y } };
  };

  // Los programas de la placa se compilan ahora, con todo prendido (el colibrí y el viento recién salen a mitad del show y compilarlos ahí se ve como un tirón).
  {
    const viaAve = ave.visible, viaRayas = rayas.visible;
    ave.visible = true;
    rayas.visible = true;
    try {
      motor.renderer.compile(motor.escena, motor.camara);
    } catch {
      // Si no puede, compila al dibujar el primer cuadro.
    }
    ave.visible = viaAve;
    rayas.visible = viaRayas;
  }

  return {
    w: e0.w,
    h: e0.h,
    n,
    actualizar,
    pantallaDe,
    soltar() {
      motor.escena.remove(mundo);
      for (const d of desechos) d.dispose();
      desechos.length = 0;
    },
  };
}

export const montaje = definir3D(fabrica);

/** Lo que `registro.ts` busca: el Toborochi con el 3D debajo. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/toborochi");
  return m.toborochiPixi3D(montaje);
};
