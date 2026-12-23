import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  Object3D, PlaneGeometry, Points, PointsMaterial, Vector3, type Material, type MeshBasicMaterialParameters, type MeshLambertMaterialParameters,
} from "three";
import { hash } from "./ids";
import type { Hora, Lugar } from "./trompo-3d-hora";
import type { Motor3D } from "./motor";
import { ALTO_POSTE, ANCHO_CHOLET, FONDO_POSTES, LADRILLO, Obra, POSTES, arco, casa, cholet, muro, postes, type Obras } from "./trompo-3d-casas";
import { texturaFachada, texturaLadrillo, texturaLuz, texturaNube, texturaTierra } from "./trompo-3d-texturas";

/**
 * La cancha de tierra de un barrio de La Paz y El Alto, donde se juega al trompo: el Illimani nevado atrás, la ladera llena de
 * casas de ladrillo visto y calamina, un cholet de colores, el muro pintado con rayas de aguayo, el arco, los postes de luz, los
 * volantines y el teleférico que cruza. Es solo el lugar: no sabe quién juega ni qué pasa en el ruedo.
 *
 * La luz es la de la hora (`trompo-3d-hora.ts`) y cambia con el juego. Todo está medido en radios del ruedo, sale de cuentas y de `hash`, y nada usa azar ni imágenes de afuera.
 */

type HoraDelLugar = Hora & Lugar;

/** Hacia dónde está el sol que alumbra. */
export function haciaElSol(h: Lugar): Vector3 {
  const a = (h.solAz * Math.PI) / 180, e = (h.solEl * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

/** Desde dónde se mira, en radios del ruedo: con eso se acomoda lo de lejos para que asome igual en cualquier pantalla. */
export interface Mirador {
  /** Qué tan atrás del centro está la cámara y a qué altura. */
  atras: number;
  alto: number;
  /** La tangente de medio campo de visión, de alto y de ancho. */
  tanV: number;
  tanH: number;
  /** Cuánto se ve por encima del horizonte, en medias pantallas. */
  cielo: number;
  /** Cuánto mide un radio del ruedo en unidades 3D. */
  radio: number;
}

export interface Barrio {
  /** Lo que se mide en radios del ruedo: va adentro del grupo del ruedo. */
  cerca: Group;
  /** El cielo y el nevado: siguen a la cámara. */
  lejos: Group;
  acomodar(m: Mirador): void;
  /** Le pone al cielo, a la ciudad y a lo de lejos la luz de una hora. */
  alumbrar(h: Hora): void;
  cuadro(t: number): void;
}

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => c01(v) * c01(v) * (3 - 2 * c01(v));

/** Una geometría con sus puntos y el color de cada uno. */
function geoDe(pos: number[], col: number[], idx?: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  if (idx) g.setIndex(idx);
  return g;
}

/* ============================================================================ el Illimani */

/** La silueta del Illimani desde la ciudad: el pico Norte, el Central y el Sur, que es el más alto. */
const CUMBRE: readonly (readonly [number, number])[] = [[-1.5, 0], [-1.12, 0.15], [-0.84, 0.36], [-0.62, 0.6], [-0.45, 0.85], [-0.36, 0.89], [-0.24, 0.72], [-0.08, 0.84], [0, 0.92], [0.1, 0.82], [0.2, 0.75], [0.34, 0.98], [0.42, 1], [0.52, 0.84], [0.68, 0.55], [0.86, 0.33], [1.14, 0.14], [1.5, 0]];
export function alturaIllimani(x: number): number {
  for (let i = 1; i < CUMBRE.length; i++) {
    const [x0, y0] = CUMBRE[i - 1] as [number, number], [x1, y1] = CUMBRE[i] as [number, number];
    if (x <= x1) return x <= x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return 0;
}

/** El nevado, facetado: cada cara con su luz según mire al sol o no. Mide de -1,5 a 1,5 de ancho y 1 de alto. */
function geoIllimani(h: HoraDelLugar): BufferGeometry {
  const COL = 58, FIL = 9, pos: number[] = [], col: number[] = [];
  const punto = (i: number, j: number): Vector3 => {
    const k = j / FIL, suelto = i === 0 || i === COL ? 0 : 1;
    const x = -1.5 + (3 * (i + suelto * (hash(i, 71) - 0.5) * 0.7 + (j < FIL ? suelto * (hash(i * 13 + j, 72) - 0.5) * 0.8 : 0))) / COL;
    // Los filos bajan desde cada pico: es lo que hace que una cara mire al sol y la de al lado no.
    const filo = Math.abs((((x * 5.5 + (1 - k) * 0.7 * Math.sin(x * 7)) % 1) + 1) % 1 - 0.5) + 0.35 * hash(i * 7 + j * 3, 73);
    return new Vector3(x, alturaIllimani(x) * Math.pow(k, 0.92) + (j && j < FIL ? (hash(i + j * 31, 74) - 0.5) * 0.03 : 0), 0.5 * (1 - k) + 0.3 * filo);
  };
  const sol = new Vector3(0.82, 0.5, 0.35).normalize(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  const nieve = new Color(h.nieve), nieveS = new Color(h.nieveSombra), roca = new Color(h.roca), rocaS = new Color(h.rocaSombra), bruma = new Color(h.bruma), c = new Color();
  const cara = (a: Vector3, b: Vector3, d: Vector3, id: number): void => {
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(d, a)).normalize();
    const y = (a.y + b.y + d.y) / 3, luz = suave((n.dot(sol) - 0.1) / 0.62), blanco = y > 0.3 + 0.2 * hash(id, 75);
    c.copy(blanco ? nieveS : rocaS).lerp(blanco ? nieve : roca, luz).lerp(bruma, 0.86 * Math.pow(1 - c01(y / 0.62), 1.25) + 0.06);
    for (const p of [a, b, d]) {
      pos.push(p.x, p.y, 0);
      col.push(c.r, c.g, c.b);
    }
  };
  for (let i = 0; i < COL; i++) for (let j = 0; j < FIL; j++) {
    const a = punto(i, j), b = punto(i + 1, j), d = punto(i + 1, j + 1), e = punto(i, j + 1), id = i * 41 + j * 2;
    if ((i + j) % 2) {
      cara(a, b, d, id);
      cara(a, d, e, id + 1);
    } else {
      cara(a, b, e, id);
      cara(b, d, e, id + 1);
    }
  }
  return geoDe(pos, col);
}

/* ============================================================================ la ladera */

/** Dónde empieza a subir la ladera, y dónde está el filo. */
const PIE = -7.4, FILO = -17;
/** Qué tan alta es la ladera en un punto, de 0 a 1. */
export function alturaLadera(x: number, z: number): number {
  // En el medio baja: por ahí asoma el nevado entero.
  const filo = 0.78 + 0.1 * Math.sin(x * 0.32 + 1.1) + 0.07 * Math.sin(x * 0.9 + 0.4) + 0.04 * Math.sin(x * 2.1) - 0.3 * Math.exp(-Math.pow((x + 0.6) / 4.6, 2));
  return suave((PIE - z) / (PIE - FILO)) * filo;
}

/* ============================================================================ todo junto */

/** Los radios de lo que sigue a la cámara, en unidades 3D: el cielo es lo último. */
const RC = 2600;

/**
 * Arma el barrio. Con `rico` en falso (un equipo justo) va lo mismo con menos casas en la ladera, sin nubes y sin texturas en lo
 * que ocupa media pantalla.
 */
export function crearBarrio(motor: Motor3D, h: HoraDelLugar, rico: boolean): Barrio {
  const B = motor.basura, cerca = new Group(), lejos = new Group();
  const lambert = (o: MeshLambertMaterialParameters): MeshLambertMaterial => B.add(new MeshLambertMaterial(o));
  const basico = (o: MeshBasicMaterialParameters): MeshBasicMaterial => B.add(new MeshBasicMaterial(o));
  const malla = (g: BufferGeometry, m: Material, donde: Group = cerca): Mesh => {
    const x = new Mesh(B.add(g), m);
    x.frustumCulled = false;
    donde.add(x);
    return x;
  };
  const puntos = (pos: number[], m: PointsMaterial, donde: Group, col?: number[]): Points => {
    const g = B.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    if (col) g.setAttribute("color", new Float32BufferAttribute(col, 3));
    const p = new Points(g, B.add(m));
    p.frustumCulled = false;
    donde.add(p);
    return p;
  };
  /** Pone algo en el cielo, mirando a la cámara: `az` hacia la derecha y `el` hacia arriba, en radianes. */
  const alCielo = (o: Object3D, az: number, el: number, r: number): void => {
    o.position.set(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r);
    o.rotation.set(el, -az, 0, "YXZ");
  };
  const texLuz = B.add(texturaLuz()), cuadrado = B.add(new PlaneGeometry(1, 1));
  const luzSuelta = (color: number, opacity: number): MeshBasicMaterial => basico({ map: texLuz, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false });

  /* ---------------------------------------------------------------- el cielo */
  const N_CIELO = 36, cieloCol = new BufferAttribute(new Float32Array(h.cielo.length * (N_CIELO + 1) * 3), 3).setUsage(DynamicDrawUsage), tinta1 = new Color(), tinta2 = new Color();
  const pintarCielo = (cielo: Hora["cielo"]): void => {
    cielo.forEach(([, alSol, alOtro], j) => {
      for (let i = 0; i <= N_CIELO; i++) {
        const az = (i / N_CIELO) * Math.PI * 2 - Math.PI;
        tinta1.setHex(alOtro).lerp(tinta2.setHex(alSol), Math.pow(0.5 + 0.5 * Math.cos(az - 0.42), 6));
        cieloCol.setXYZ(j * (N_CIELO + 1) + i, tinta1.r, tinta1.g, tinta1.b);
      }
    });
    cieloCol.needsUpdate = true;
  };
  {
    const N = N_CIELO, pos: number[] = [], idx: number[] = [];
    h.cielo.forEach(([g], j) => {
      for (let i = 0; i <= N; i++) {
        const az = (i / N) * Math.PI * 2 - Math.PI, el = (g * Math.PI) / 180;
        pos.push(Math.sin(az) * Math.cos(el) * RC, Math.sin(el) * RC, -Math.cos(az) * Math.cos(el) * RC);
        if (!j || i === N) continue;
        const q = j * (N + 1) + i, p = q - N - 1;
        idx.push(p, p + 1, q + 1, p, q + 1, q);
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", cieloCol);
    geo.setIndex(idx);
    pintarCielo(h.cielo);
    // Va al final de lo que no es transparente: lo que tapa el barrio no se pinta dos veces.
    malla(geo, basico({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false }), lejos).renderOrder = 9;
  }
  const resplandor = malla(cuadrado, luzSuelta(h.resplandor, h.brilloResplandor), lejos), disco = malla(cuadrado, luzSuelta(h.sol, 1), lejos);
  resplandor.scale.setScalar(RC * 0.72);
  disco.scale.setScalar(RC * 0.16);
  resplandor.renderOrder = 10;
  disco.renderOrder = 11;
  /** Lo de lejos que no recibe la luz: se tiñe con la hora. */
  const tenidos: { m: MeshBasicMaterial; de: Color }[] = [], tenir = (m: MeshBasicMaterial): MeshBasicMaterial => (tenidos.push({ m, de: m.color.clone() }), m);
  const nubes: { m: Mesh; az: number; el: number }[] = [];
  if (rico) {
    const mat = tenir(basico({ map: B.add(texturaNube()), color: h.nube, transparent: true, opacity: h.prendida ? 0.72 : 0.9, depthWrite: false, fog: false }));
    for (const [az, el, w, alto] of [[-0.62, 0.118, 0.62, 0.085], [-0.2, 0.145, 0.5, 0.06], [0.3, 0.125, 0.55, 0.075], [0.68, 0.1, 0.5, 0.07], [0.04, 0.095, 0.3, 0.034]] as const) {
      const m = malla(cuadrado, mat, lejos);
      m.scale.set(w * RC, alto * RC, 1);
      m.renderOrder = 12;
      nubes.push({ m, az, el });
    }
  }
  const nevado = malla(geoIllimani(h), tenir(basico({ vertexColors: true, fog: false, side: DoubleSide })), lejos);
  /** Las ventanas de la ciudad y de la ladera. */
  const luces: PointsMaterial[] = [];
  // Los cerros de atrás, y las luces de la ciudad que trepan por ellos.
  {
    const N = 72, R = 2100, pos: number[] = [], col: number[] = [], idx: number[] = [], arriba = new Color(h.cerro), abajo = new Color(h.cerro).lerp(new Color(h.bruma), 0.75);
    const filo = (az: number): number => 0.021 + 0.011 * Math.sin(az * 5.2 + 0.6) + 0.006 * Math.sin(az * 13 + 2) + 0.003 * Math.sin(az * 31);
    for (let i = 0; i <= N; i++) {
      const az = -1.2 + (2.4 * i) / N;
      for (const [el, c] of [[-0.05, abajo], [filo(az), arriba]] as const) {
        pos.push(Math.sin(az) * R, Math.sin(el) * R, -Math.cos(az) * R);
        col.push(c.r, c.g, c.b);
      }
      if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
    }
    malla(geoDe(pos, col, idx), tenir(basico({ vertexColors: true, fog: false, side: DoubleSide })), lejos);
    if (h.prendida && rico) {
      const p: number[] = [], c: number[] = [], tono = new Color();
      for (let i = 0; i < 260; i++) {
        const az = -0.9 + 1.8 * hash(i, 81), el = filo(az) * (0.05 + 0.85 * hash(i, 82));
        p.push(Math.sin(az) * 2050, Math.sin(el) * 2050, -Math.cos(az) * 2050);
        tono.setHex(hash(i, 83) > 0.75 ? 0xfff2d0 : 0xffc05a).multiplyScalar(0.55 + 0.45 * hash(i, 84));
        c.push(tono.r, tono.g, tono.b);
      }
      luces.push(puntos(p, new PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true }), lejos, c).material as PointsMaterial);
    }
  }

  /* ---------------------------------------------------------------- el piso */
  {
    // Anillos desde el centro: la tierra barrida del ruedo, la pisada de alrededor y, lejos, la bruma.
    const R = [0, 0.3, 0.6, 0.8, 0.89, 0.93, 1, 1.12, 1.3, 1.6, 2, 2.6, 3.4, 4.6, 6.4, 9, 14, 34], N = 56;
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const barrida = new Color(h.barrida), tierra = new Color(h.tierra), fondo = new Color(h.lejos), c = new Color();
    R.forEach((r, j) => {
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, pisada = 1 - 0.1 * Math.exp(-Math.pow((r - 1.05) / 0.16, 2));
        pos.push(x, 0, z);
        nor.push(0, 1, 0);
        uv.push(x * 1.5, z * 1.5);
        c.copy(barrida).lerp(tierra, suave((r - 0.86) / 0.12)).lerp(fondo, suave((r - 3) / 6)).multiplyScalar((0.94 + 0.1 * hash((i % N) * 5 + j, 91)) * pisada);
        col.push(c.r, c.g, c.b);
        if (!j || i === N) continue;
        const q = j * (N + 1) + i, p = q - N - 1;
        idx.push(p, q + 1, q, p, p + 1, q + 1);
      }
    });
    const g = geoDe(pos, col, idx);
    g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    malla(g, lambert({ vertexColors: true, ...(rico ? { map: B.add(texturaTierra()) } : {}) })).receiveShadow = true;
  }

  /* ---------------------------------------------------------------- la ladera y sus casas */
  const CASAS = rico ? 420 : 150, cubo = B.add(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const cajas = new InstancedMesh(cubo, lambert({ color: 0xffffff, map: B.add(texturaFachada()) }), CASAS), techos = new InstancedMesh(cubo, lambert({ color: 0xffffff }), CASAS);
  B.add({ dispose: () => void [cajas, techos].forEach((x) => x.dispose()) });
  const lotes = Array.from({ length: CASAS }, (_, i) => {
    // En hileras, como las calles que cruzan la ladera.
    const fila = Math.floor(Math.pow(hash(i, 101), 0.85) * 11);
    // Más juntas en el medio, que es lo que se ve en una pantalla parada.
    const lado = hash(i, 103) * 2 - 1;
    return { x: Math.sign(lado) * Math.pow(Math.abs(lado), 1.5) * 20, z: PIE - 0.5 - fila * 0.92 - 0.3 * hash(i, 102), w: 0.6 + 0.5 * hash(i, 104), alto: 0.34 + 0.44 * hash(i, 105), giro: (hash(i, 106) - 0.5) * 0.7 };
  });
  const suelo = new PlaneGeometry(56, 14, 56, 12);
  suelo.rotateX(-Math.PI / 2);
  suelo.translate(0, 0, -13);
  {
    const p = suelo.getAttribute("position"), c = new Color();
    for (let i = 0; i < p.count; i++) p.setY(i, alturaLadera(p.getX(i), p.getZ(i)) - 0.004);
    suelo.computeVertexNormals();
    lotes.forEach((_, i) => {
      const k = hash(i, 107);
      cajas.setColorAt(i, c.setHex(k < 0.52 ? (LADRILLO[i % 4] as number) : k < 0.74 ? 0xeedcba : k < 0.82 ? 0x8fc0b0 : k < 0.91 ? 0xf0b48c : 0xc3a2cc));
      techos.setColorAt(i, c.setHex(hash(i, 108) < 0.55 ? 0x9aa7ae : hash(i, 109) < 0.5 ? 0xa65240 : 0xb9aa98));
    });
    cajas.frustumCulled = techos.frustumCulled = false;
    cerca.add(cajas, techos);
  }
  const ladera = malla(suelo, lambert({ color: h.ladera }));
  const ventanas = h.prendida ? puntos(new Array<number>(CASAS * 3).fill(0), new PointsMaterial({ size: 0.12, color: 0xffd27a, fog: false, transparent: true }), cerca) : null;
  if (ventanas) luces.push(ventanas.material as PointsMaterial);

  /* ---------------------------------------------------------------- el barrio de cerca */
  const obras: Obras = { ladrillo: new Obra(), liso: new Obra(), luz: new Obra() };
  {
    // Una hilera de casas del otro lado de la calle, con el cholet apenas corrido del medio.
    const X_CHOLET = 1.05;
    for (const lado of [-1, 1]) {
      let x = lado < 0 ? X_CHOLET - 0.14 : X_CHOLET + ANCHO_CHOLET + 0.18;
      for (let i = lado < 0 ? 0 : 20; Math.abs(x) < 9.6; i++) {
        const w = 0.95 + 0.5 * hash(i, 111);
        casa(obras, i, x + (lado * w) / 2, -5.5 - 0.35 * hash(i, 113), w, 0.9, Math.abs(x) < 2.4 || hash(i, 112) < 0.45 ? 1 : 2, (hash(i, 114) - 0.5) * 0.12, h.prendida);
        x += lado * (w + 0.14 + 0.3 * hash(i, 115));
      }
    }
    cholet(obras, X_CHOLET + ANCHO_CHOLET / 2, -5.5, -0.06, h.prendida);
    muro(obras.liso, -9.5, 9.5, -4.15);
    arco(obras.liso, -2.75, -2.95, 0.62);
    postes(obras, h.prendida);
    if (h.prendida) {
      // La luz de cada foco: el halo y la mancha en el piso.
      const halo = luzSuelta(0xffcf7a, 0.75), mancha = luzSuelta(0xffb24d, 0.34), acostado = B.add(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
      for (const x of POSTES) {
        const f = malla(cuadrado, halo), m = malla(acostado, mancha);
        f.position.set(x, ALTO_POSTE - 0.06, FONDO_POSTES + 0.42);
        f.scale.setScalar(0.62);
        f.renderOrder = 13;
        m.position.set(x, 0.004, FONDO_POSTES + 0.7);
        m.scale.set(2.6, 1, 1.7);
      }
    }
  }
  malla(obras.ladrillo.geo(), lambert({ vertexColors: true, ...(rico ? { map: B.add(texturaLadrillo()) } : {}) }));
  malla(obras.liso.geo(), lambert({ vertexColors: true, side: DoubleSide }));
  if (!obras.luz.vacia) malla(obras.luz.geo(), basico({ vertexColors: true }));

  /* ---------------------------------------------------------------- lo que se mueve: el teleférico y los volantines */
  const via = new Group(), cabinas: Mesh[] = [];
  cerca.add(via);
  {
    const cable = new Obra(), c = new Obra(), ROJO = 0xe0283c;
    cable.frente(0x3a3040, [[-30, -0.02], [30, -0.02], [30, 0.02], [-30, 0.02]], 0);
    for (const x of [-9.5, 6.5]) cable.caja(0xd8d4cc, x - 0.09, x + 0.09, -3.4, 0.06, -0.1, 0);
    malla(cable.geo(), lambert({ vertexColors: true, side: DoubleSide }), via);
    c.caja(ROJO, -0.27, 0.27, -0.72, -0.44, -0.2, 0.2);
    c.caja(0x2c3a58, -0.25, 0.25, -0.44, -0.22, -0.18, 0.18);
    c.caja(ROJO, -0.28, 0.28, -0.22, -0.17, -0.2, 0.2);
    c.caja(0x3a3040, -0.02, 0.02, -0.17, 0.02, -0.02, 0.02);
    const g = c.geo(), m = lambert({ vertexColors: true });
    for (let i = 0; i < 5; i++) cabinas.push(malla(g, m, via));
  }
  const volantines = ([[-0.4, 0xe5308f, 0xffc629, 0], [0.62, 0x0fa58f, 0xff7a1a, 2.4]] as const).map(([k, a, b, f], i) => {
    const o = new Obra(), g = new Group();
    o.frente(a, [[-0.13, 0], [0, -0.19], [0, 0.15]], 0);
    o.frente(b, [[0, -0.19], [0.13, 0], [0, 0.15]], 0);
    // La cola, con sus moñitos de trapo.
    for (let k = 1; k <= 6; k++) {
      const X = 0.05 * Math.sin(k * 0.9), Y = -0.19 - k * 0.075;
      for (const s of [-0.035, 0.035]) o.frente(k % 2 ? b : a, [[X, Y], [X + s, Y - 0.016], [X + s, Y + 0.016]], 0);
    }
    malla(o.geo(), basico({ vertexColors: true, side: DoubleSide }), g);
    cerca.add(g);
    return { g, k, x: 0, y: 0, z: -5 - i * 0.6, f };
  });

  /* ---------------------------------------------------------------- acomodar y mover */
  let hecho = "", nubeAz = 1;
  const d = new Object3D();
  return {
    cerca,
    lejos,
    acomodar(m) {
      const clave = [m.atras, m.alto, m.tanH, m.radio].map((v) => v.toFixed(2)).join();
      if (clave === hecho) return;
      hecho = clave;
      /** Qué alto hay que tener a esa distancia para asomar `k` medias pantallas por encima del horizonte. */
      const asoma = (z: number, k: number): number => m.alto + k * m.tanV * (m.atras - z);
      // En una pantalla parada la cámara baja más al acercarse, y la ladera taparía el cielo: ahí queda más baja.
      const parada = c01((1.25 - m.tanH / m.tanV) / 0.7), cresta = asoma(FILO, 0.05 - 0.11 * parada) / 0.78, deCasas = ventanas?.geometry.getAttribute("position") as BufferAttribute | undefined;
      ladera.scale.y = cresta;
      lotes.forEach((l, i) => {
        const y = alturaLadera(l.x, l.z) * cresta;
        d.position.set(l.x, y - 0.25, l.z);
        d.rotation.set(0, l.giro, 0);
        d.scale.set(l.w, l.alto + 0.25, 0.6);
        d.updateMatrix();
        cajas.setMatrixAt(i, d.matrix);
        d.position.y = y + l.alto;
        d.scale.set(l.w + 0.09, 0.045, 0.7);
        d.updateMatrix();
        techos.setMatrixAt(i, d.matrix);
        deCasas?.setXYZ(i, l.x + (hash(i, 122) - 0.5) * l.w * 0.5, hash(i, 121) > 0.3 ? y + l.alto * 0.55 : -50, l.z + 0.36);
      });
      cajas.instanceMatrix.needsUpdate = techos.instanceMatrix.needsUpdate = true;
      if (deCasas) deCasas.needsUpdate = true;
      // El tamaño de un punto va en unidades 3D: no lo agranda el grupo.
      if (ventanas) (ventanas.material as PointsMaterial).size = 0.12 * m.radio;
      via.position.set(0, asoma(FILO + 0.6, 0.5 * m.cielo), FILO + 0.6);
      for (const v of volantines) {
        v.y = asoma(v.z, 0.5 * m.cielo);
        v.x = v.k * m.tanH * (m.atras - v.z);
      }
      // En una pantalla parada el nevado se angosta, para que entren los tres picos.
      const medio = Math.atan(m.tanH);
      alCielo(nevado, medio > 0.4 ? -0.05 : 0, 0.004, 2200);
      nevado.scale.set((Math.min(0.38, medio * 0.78) * 2200) / 1.12, 0.7 * m.cielo * m.tanV * 2200, 1);
      const azSol = Math.min(0.5, medio * 0.72);
      alCielo(resplandor, azSol, h.prendida ? 0.05 : 0.13, 2450);
      alCielo(disco, azSol, h.prendida ? 0.055 : 0.16, 2440);
      nubeAz = Math.min(1, medio / 0.7);
    },
    alumbrar(x) {
      pintarCielo(x.cielo);
      for (const [m, color, brillo] of [[resplandor, x.resplandor, x.brilloResplandor], [disco, x.sol, x.brilloSol]] as const) {
        const mat = m.material as MeshBasicMaterial;
        mat.color.setHex(color);
        mat.opacity = brillo;
      }
      for (const { m, de } of tenidos) m.color.copy(de).multiply(tinta1.setHex(x.velo));
      for (const m of luces) m.opacity = x.ventanas;
    },
    cuadro(t) {
      cabinas.forEach((c, i) => {
        c.position.x = ((((i * 6.4 + t * 0.42) % 32) + 32) % 32) - 16;
        c.rotation.z = 0.03 * Math.sin(t * 1.3 + i);
      });
      for (const v of volantines) {
        v.g.position.set(v.x + 0.22 * Math.sin(t * 0.5 + v.f), v.y + 0.1 * Math.sin(t * 0.83 + v.f * 2), v.z);
        v.g.rotation.set(0, 0.3 * Math.sin(t * 0.9 + v.f), 0.2 * Math.sin(t * 0.7 + v.f));
      }
      for (const n of nubes) alCielo(n.m, (n.az + 0.0016 * t) * nubeAz, n.el, 2350);
    },
  };
}
