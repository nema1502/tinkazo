import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3, type Group, type Texture,
} from "three";
import type { Clave } from "../../personajes/clave";
import { ciudad, OLA, tinc, type HorasDelFinal } from "../pixi/wheel-historia";
import { T_LOCK } from "../pixi/wheel-beats";
import { PAREJA_DESDE, cuantoSeJunta, luzDeCadaUna, luzDeFlecha } from "../pixi/wheel-luz";
import { ALTO, crearGente as crearSala, posar, type Distancia, type Gente as Sala, type Pose } from "./gente/gente";
import { hash } from "./ids";
import { Basura } from "./motor";
import type { Nivel3D } from "./calidad";
import { prendido } from "./wheel-3d-ola";
import { MEDIO_GORRO, type Lugar, type Parada, type Tribuna } from "./wheel-3d-plano";
import type { Punto } from "./wheel-3d-taller";
import { clavesDeLasLineas } from "../../quien-es-quien";

/**
 * La gente de la lista en las gradas de la ruleta, y la luz que la visita. Cada una es su muñeco de vinilo, con un foquito en la baranda
 * del color de su gajo. La luz sale del farol de la flecha y cae sobre quien tiene la flecha encima: alza el puño, y cuando la luz sigue
 * de largo aplaude a quien viene. Todos la siguen con la cabeza.
 *
 * Quién tiene la luz sale solo de por dónde va la rueda (`wheel-luz.ts`). Quién gana llega recién con la rueda trabada: esa persona agarra
 * su foquito, le da un tinkazo y se le prende en las manos.
 */

/** Alguien con premio, desde que la rueda se trabó: quién es y cuándo es su tinkazo. */
export interface ConPremio {
  persona: number;
  tinkazo: number;
}

export interface CuadroDeGente {
  t: number;
  /** Por dónde va la rueda, en gajos, cuánto anduvo desde que arrancó y a cuántos gajos por segundo real. */
  s: number;
  recorrido: number;
  real: number;
  /** Todavía no frenó: la luz es pareja, aunque arranque despacio. */
  pareja: boolean;
  segs: number;
  /** Dónde está el farol de cada flecha y a cuántos gajos de la primera señala. */
  flechas: readonly { farol: Punto; corre: number }[];
  /** Cuántos gajos tiene que andar la rueda para visitar a cada unidad. */
  visita: readonly number[];
  horas: HorasDelFinal;
  /** Cuánta ciudad está prendida, y cuánto dura el apagón de la traba. */
  prendida: number;
  apagon: number;
  ganan: readonly ConPremio[] | null;
  /** Quienes ya ganaron antes de este show: van de dorado, y la luz les pasa a media fuerza. */
  yaGanaron: ReadonlySet<number>;
  /** El color del gajo de cada unidad. */
  color(unidad: number): number;
  /** La escena en reposo de la herramienta: todo prendido y nadie espera nada. */
  enPaz?: boolean;
  /** Dónde están los ojos de la cámara, en radios. */
  ojo: Punto;
}

export interface Gente {
  readonly lugares: readonly Lugar[];
  /** Dónde está la cabeza de la persona, en radios, y la altura de sus pies. Null si no se la ve. */
  cabeza(persona: number): { x: number; y: number; z: number; pie: number; alto: number } | null;
  /** Deja de dibujar a quien ganó, con su foquito: desde el golpe lo lleva la fiesta (`fiesta.ts`). */
  sacar(persona: number): void;
  mover(c: CuadroDeGente): void;
  soltar(): void;
}

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};
const mod = (a: number, m: number): number => ((a % m) + m) % m;

const BLANCO = new Color(0xfff2d8);

/** Lo menos que se ve de cada una con la feria apagada: a oscuras, pero con la cara a la vista. */
const SE_LE_VE_LA_CARA = 0.55;

/** Cuántas veces por segundo cambia de postura cada una: en los equipos justos, menos. */
const POSTURAS: Readonly<Record<Nivel3D, number>> = { alta: Infinity, media: 30, baja: 12, minima: 6 };

/** Un lugar a donde apunta la luz, y cuánto ocupa. */
interface Blanco {
  p: Punto;
  ancho: number;
}
/** De día, cuánto dan el haz de la rueda trabada, el resplandor del foquito de quien ganó y la luz que le da en la cara, contra 1 de noche. */
const SUMA_DE_DIA = 0.6;
/**
 * El orden en que se dibujan el haz y la gente, los dos en la pasada de lo opaco: primero la plaza y la rueda, después el haz, y encima la
 * gente. Así la luz se ve llegar por detrás de todos y no le lava la cara a quien está en el camino: a cada una la alumbra solo la suya.
 */
const ORDEN = { haz: 1, gente: 2 } as const;
/** El haz de quien gana: dónde termina, contra su alto (la boca), cuánto sigue más allá, así la rodea entera, y cuánto ocupa ahí. */
const EN_QUIEN_GANA = { cae: 0.62, sigue: 0.62, ancho: 1.5 } as const;
/** La luz de frente que tiene quien está bajo la flecha, y la que tiene con su foquito prendido en las manos. */
const DE_LA_FLECHA = 1.25, DE_SUS_MANOS = 1.15;
/** Cuánto se alza de su asiento quien tiene la luz, contra su alto, y cuánto más grande se la ve. */
const ALZA = { sube: 0.1, crece: 0.09 } as const;
/** Cuánto se arrima a la rueda, al subirse a su baranda, quien gana y está en la punta: la cámara llega hasta su gorro y da un empujón justo ahí, y se lo cortaba. */
const SE_ARRIMA = 0.07;
/** Cuántos haces hay como mucho: hasta diez flechas, cada una con el de quien la tiene y el de quien sigue. */
const HACES = 32;

/** El haz: un cuadro largo que siempre muestra la cara, angosto en el farol y ancho en la persona, con los bordes blandos. Va delante de la plaza y detrás de la gente (`ORDEN`). Todos son una llamada. `cola`: cuánto sigue más allá de `a`, en radios, con la punta redonda. */
function armarHaces(B: Basura, max: number): { malla: Mesh; poner(i: number, de: Punto, a: Punto, w0: number, w1: number, luz: number, cola: number, fijo: number): void; fin(n: number): void } {
  const g = B.add(new InstancedBufferGeometry());
  g.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const de = new InstancedBufferAttribute(new Float32Array(max * 3), 3), a = new InstancedBufferAttribute(new Float32Array(max * 3), 3), que = new InstancedBufferAttribute(new Float32Array(max * 3), 3), punta = new InstancedBufferAttribute(new Float32Array(max * 2), 2);
  g.setAttribute("aDe", de);
  g.setAttribute("aA", a);
  g.setAttribute("aQue", que);
  g.setAttribute("aPunta", punta);
  g.instanceCount = 0;
  const m = B.add(new ShaderMaterial({
    transparent: false, depthWrite: false, depthTest: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: `attribute vec3 aDe, aA, aQue;
attribute vec2 aPunta;
varying vec2 vP, vPunta;
varying float vLuz;
varying vec3 vDonde;
void main() {
  float cola = aPunta.x / max( length( aA - aDe ), .001 ), y = position.y * ( 1. + cola ), ancho = mix( aQue.x, aQue.y, min( y, 1. ) );
  vDonde = mix( aDe, aA, y ) + normalize( vec3( aA.y - aDe.y, aDe.x - aA.x, 0. ) ) * position.x * ancho;
  vP = vec2( position.x * 2., y );
  vPunta = vec2( cola, aPunta.y );
  vLuz = aQue.z;
  vec3 p0 = ( modelViewMatrix * vec4( aDe, 1. ) ).xyz, p1 = ( modelViewMatrix * vec4( aA, 1. ) ).xyz, p = mix( p0, p1, y );
  float e = length( modelViewMatrix[ 0 ].xyz );
  p += normalize( cross( p1 - p0, p ) ) * position.x * ancho * e;
  gl_Position = projectionMatrix * vec4( p, 1. );
}`,
    // Mientras pasea la luz se apaga antes de llegar. Cuando se queda no: ahí es donde más alumbra.
    fragmentShader: `varying vec2 vP, vPunta;
varying float vLuz;
varying vec3 vDonde;
void main() {
  float borde = 1. - length( vec2( vP.x, max( 0., vP.y - 1. ) / max( vPunta.x, .001 ) ) ), nucleo = smoothstep( 0., 1., borde );
  float largo = mix( .3, .15, smoothstep( 0., .45, vP.y ) ) * mix( smoothstep( 1., .8, vP.y ), 1. + 3. * smoothstep( .55, 1., vP.y ), vPunta.y ) * smoothstep( 0., .06, vP.y );
  // Sobre la rueda apenas se insinúa: los nombres se leen igual.
  largo *= mix( vDonde.z < .1 ? .34 : .7, 1., smoothstep( .97, 1.06, length( vDonde.xy ) ) );
  gl_FragColor = vec4( vec3( 1., .86, .5 ) * nucleo * largo * vLuz, 1. );
  #include <colorspace_fragment>
}`,
  }));
  const malla = new Mesh(g, m);
  malla.frustumCulled = false;
  malla.renderOrder = ORDEN.haz;
  return {
    malla,
    poner(i, p, q, w0, w1, luz, cola, fijo) {
      de.setXYZ(i, ...p);
      a.setXYZ(i, ...q);
      que.setXYZ(i, w0, w1, luz);
      punta.setXY(i, cola, fijo);
    },
    fin(n) {
      g.instanceCount = n;
      de.needsUpdate = a.needsUpdate = que.needsUpdate = punta.needsUpdate = true;
    },
  };
}

/** Un foquito de feria: la ampolla y su rosca, con la rosca más oscura en el vértice. Mide uno de radio y apoya en `y = -1,5`. */
export function geoFoquito(detalle = 2): BufferGeometry {
  const bola = new IcosahedronGeometry(1, detalle), p = bola.getAttribute("position"), pos: number[] = [], col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), brillo = 0.8 + 0.32 * Math.pow(Math.max(0, -0.4 * x + 0.6 * y + 0.7 * z), 6);
    pos.push(x, y * 1.12, z);
    col.push(brillo, brillo, brillo);
  }
  bola.dispose();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832, r = 0.55, q = (ang: number, y: number): number[] => [Math.cos(ang) * r, y, Math.sin(ang) * r];
    pos.push(...q(b, -0.8), ...q(a, -0.8), ...q(a, -1.55), ...q(b, -0.8), ...q(a, -1.55), ...q(b, -1.55));
    for (let k = 0; k < 6; k++) col.push(0.3, 0.26, 0.26);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** Con cuánto detalle va alguien que mide `px` en la pantalla. */
const detalle = (px: number): Distancia => (px > 150 ? "cerca" : px > 60 ? "lejos" : "muylejos");
/** Con más de tantas personas nadie va con todo el detalle: moldear a sesenta así frenaba el arranque casi medio segundo. */
export const DE_CERCA = 16;
/** Hasta cuántas personas con premio van con todo el detalle, cada una en su malla, y de a cuántas van por malla si son más. */
const DE_A_UNO = 10;
const POR_MALLA = 8;

/**
 * En qué asiento queda cada persona con premio. Quien ya estaba en las gradas, en el suyo. A quien no entraba le toca uno de su gajo que
 * no sea de otra persona con premio, y si no queda, el más cercano en la fila. Nunca dos en el mismo: si no queda ninguno, no se la ve.
 */
export function asientosDeLosPremios(ganan: readonly number[], lugares: readonly Lugar[], unidadDe: (persona: number) => number): Map<number, number> {
  const asientos = new Map<number, number>(), tomados = new Set<number>();
  const sentar = (persona: number, i: number): void => {
    asientos.set(persona, i);
    tomados.add(i);
  };
  for (const persona of ganan) {
    const i = lugares.findIndex((l) => l.persona === persona);
    if (i >= 0) sentar(persona, i);
  }
  for (const persona of ganan) {
    if (asientos.has(persona)) continue;
    const u = unidadDe(persona), suyo = Math.max(0, lugares.findIndex((l) => l.unidad === u));
    let mejor = -1, aQueDistancia = Infinity;
    lugares.forEach((l, i) => {
      const d = (l.unidad === u ? 0 : 1000) + Math.abs(i - suyo);
      if (!tomados.has(i) && d < aQueDistancia) [mejor, aQueDistancia] = [i, d];
    });
    if (mejor >= 0) sentar(persona, mejor);
  }
  return asientos;
}

/** Cuánto se corre hacia la rueda quien gana y no entraba: al hueco entre dos personas de esa fila. */
const AL_HUECO = 0.28;
/** Lo que tiene que haber entre dos personas con premio para que no se pisen, contra su alto. */
const SIN_PISARSE = 0.44;

/**
 * En qué `x` se sube a la baranda cada persona con premio. Quien ya se veía, en la suya. Quien no entraba, en el hueco de al lado del
 * asiento que le tocó: nadie de las gradas le deja su lugar ni desaparece. Si ahí ya hay otra con premio, en el hueco del otro lado.
 */
export function huecosDeLosPremios(asientos: ReadonlyMap<number, number>, lugares: readonly Lugar[], paradas: readonly Parada[]): Map<number, number> {
  const sale = new Map<number, number>(), puestos: { x: number; z: number }[] = [];
  const parar = (persona: number, x: number, z: number): void => {
    sale.set(persona, x);
    puestos.push({ x, z });
  };
  const nuevas = [...asientos].filter(([persona, i]) => {
    const p = paradas[i]!, suyo = lugares[i]?.persona === persona;
    if (suyo) parar(persona, p.x, p.z);
    return !suyo;
  });
  for (const [persona, i] of nuevas) {
    const p = paradas[i]!, fila = paradas.filter((q) => q.z === p.z && Math.sign(q.x) === Math.sign(p.x)).map((q) => q.x), lado = p.x < 0 ? 1 : -1;
    // Del lado de afuera no se pasa de la última de la fila: ahí se termina la pantalla.
    const xs = [p.x + lado * AL_HUECO * p.alto, Math.max(Math.min(...fila), Math.min(Math.max(...fila), p.x - lado * AL_HUECO * p.alto))];
    const libre = xs.map((x) => Math.min(SIN_PISARSE * p.alto, ...puestos.filter((q) => q.z === p.z).map((q) => Math.abs(q.x - x))));
    parar(persona, xs[libre[1]! > libre[0]! + 1e-9 ? 1 : 0]!, p.z);
  }
  return sale;
}

export interface OpcionesDeGente {
  tribuna: Tribuna;
  lugares: readonly Lugar[];
  /** Cuántas unidades tiene la rueda: las personas, o los gajos si cada uno es de un grupo. */
  unidades: number;
  nombres: readonly string[];
  brillo: Texture | null;
  nivel: () => Nivel3D;
  /** Cuántos píxeles mide la gente en la pantalla. */
  pixeles: number;
  /** De día el fondo ya es claro: las luces que se suman dan menos, así quien ganó no queda en blanco. */
  deDia?: boolean;
}

export const esJusto = (nivel: Nivel3D): boolean => nivel === "baja" || nivel === "minima";
/** Con cuánto detalle termina la gente, y con cuánto empieza: con todo el detalle se arranca con menos, y se cambia de a una por cuadro. */
function detalles(o: OpcionesDeGente, n: number): { hasta: Distancia; empieza: Distancia } {
  const nivel = o.nivel(), pide = detalle(o.pixeles * (nivel === "alta" ? 1 : 0.6)), hasta: Distancia = esJusto(nivel) ? "muylejos" : n > DE_CERCA && pide === "cerca" ? "lejos" : pide;
  return { hasta, empieza: hasta === "cerca" ? "lejos" : hasta };
}
/** El muñeco de una persona: el suyo, y si su nombre no trae uno, el de alguien de la lista. */
const muneco = (claves: readonly (Clave | null)[], persona: number): Clave => (claves[persona] ?? claves.find((k) => k !== null) ?? "") as Clave;

/** Arma la gente de a partes: moldea a una por vez, y con todas moldeadas las junta en una sola malla. Si se la deja por la mitad, suelta los moldes. */
export function* armarGente(grupo: Group, o: OpcionesDeGente): Generator<void, Gente> {
  const claves = clavesDeLasLineas(o.nombres), sentadas = o.lugares.slice(0, o.tribuna.paradas.length), moldes = new Basura();
  yield;
  try {
    const { empieza } = detalles(o, sentadas.length);
    for (const clave of new Set(sentadas.map((l) => muneco(claves, l.persona)))) {
      moldes.add(crearSala([clave], { distancia: empieza }));
      yield;
    }
    return crearGente(grupo, o, claves);
  } finally {
    moldes.vaciar();
  }
}

function crearGente(grupo: Group, o: OpcionesDeGente, claves: readonly (Clave | null)[]): Gente {
  const B = new Basura(), { paradas } = o.tribuna, n = Math.min(paradas.length, o.lugares.length);
  const alto = paradas[0]?.alto ?? 1, escala = alto / ALTO, unidades = Math.max(1, o.unidades);
  /** El equipo va justo: menos detalle y menos luces. La calidad puede bajar en el medio del show. */
  let justo = esJusto(o.nivel());
  const nueva = (cuales: readonly number[], distancia: Distancia): Sala => {
    const s = B.add(crearSala(cuales.map((p) => muneco(claves, p)), { distancia }));
    s.malla.castShadow = false;
    s.malla.renderOrder = ORDEN.gente;
    s.malla.userData.siluetas = siluetas;
    return s;
  };
  const sentadas = o.lugares.slice(0, n).map((l) => l.persona), lugarDe = new Map(sentadas.map((persona, i) => [persona, i] as const));
  let { hasta } = detalles(o, n);
  /** Para `scripts/audit-largadas.mjs`: el cuerpo y la cabeza de cada una, en puntos de la escena. */
  const siluetas = (): number[][][] => ahi.map((p) => [[0, 0.6, 0.15], [0.6, 1.02, 0.2]].map(([y0, y1, r]) => {
    const puntos: number[] = [];
    for (const y of [y0!, y1!]) for (let i = 0; i < 8; i++) puntos.push(...q.set(p[0] + Math.cos((i * Math.PI) / 4) * r! * alto, p[1] + y * alto, p[2] + Math.sin((i * Math.PI) / 4) * r! * alto).applyMatrix4(sala.malla.matrixWorld).toArray());
    return puntos;
  }));
  let sala = nueva(sentadas, detalles(o, n).empieza);
  grupo.add(sala.malla);
  let moldeadas: Sala[] = [];
  let moldeando = hasta === "cerca";
  const moldear = (): void => {
    if (moldeadas.length < n) {
      moldeadas.push(nueva([sentadas[moldeadas.length]!], hasta));
      return;
    }
    moldeando = false;
    const antes = sala;
    sala = nueva(sentadas, hasta);
    grupo.add(sala.malla);
    for (const s of [antes, ...moldeadas]) s.destruir();
    moldeadas = [];
    tick.fill(-1);
  };
  /** Si la calidad bajó en el medio del show: sin manchas de luz, y todas con el detalle más bajo, también de a una por cuadro. */
  const aliviar = (): void => {
    justo = true;
    if (hasta === "muylejos") return;
    for (const s of moldeadas) s.destruir();
    moldeadas = [];
    hasta = "muylejos";
    moldeando = true;
  };
  /** El muñeco propio de quien gana, si no entraba en las gradas o si ahí van con menos detalle: en qué malla está, en qué fila y desde cuándo se lo ve. */
  const propios = new Map<number, { sala: Sala; k: number; desde: number }>(), susSalas = new Set<Sala>();
  /** Los ya moldeados que esperan para salir juntos en una sola malla. */
  let moldesDePropios: Sala[] = [], enFila: number[] = [];
  /**
   * Arma los muñecos propios recién con la rueda trabada, **uno por cuadro siempre**: todos juntos congelaban la pantalla en el tinkazo.
   * Con pocos, cada uno sale con todo el detalle apenas está. Con muchos van con menos, y de a varios por malla: hasta que le toca, su
   * asiento queda como estaba.
   */
  const armarPropios = (ganan: readonly ConPremio[], t: number): void => {
    const sinLugar = ganan.filter((g) => asientos.has(g.persona) && !lugarDe.has(g.persona)), muchos = sinLugar.length > DE_A_UNO;
    const faltan = [...sinLugar, ...(justo || hasta === "cerca" ? [] : ganan.filter((g) => lugarDe.has(g.persona)).slice(0, DE_A_UNO))].map((g) => g.persona).filter((p) => !propios.has(p) && !enFila.includes(p));
    const [sigue] = faltan;
    if (sigue === undefined) return;
    const distancia: Distancia = justo ? (muchos ? "muylejos" : "lejos") : muchos && !lugarDe.has(sigue) ? "lejos" : "cerca";
    if (!muchos || lugarDe.has(sigue)) {
      const suya = nueva([sigue], distancia);
      grupo.add(suya.malla);
      susSalas.add(suya);
      propios.set(sigue, { sala: suya, k: 0, desde: t });
      return;
    }
    moldesDePropios.push(nueva([sigue], distancia));
    enFila.push(sigue);
    if (enFila.length < POR_MALLA && faltan.some((p) => p !== sigue && !lugarDe.has(p))) return;
    const suya = nueva(enFila, distancia);
    grupo.add(suya.malla);
    susSalas.add(suya);
    enFila.forEach((p, k) => propios.set(p, { sala: suya, k, desde: t }));
    for (const s of moldesDePropios) s.destruir();
    [moldesDePropios, enFila] = [[], []];
  };
  let asientos = new Map<number, number>(), huecos = new Map<number, number>(), asientosPara = "";
  const deLaUnidad: number[][] = Array.from({ length: unidades }, () => []);
  o.lugares.slice(0, n).forEach((l, i) => deLaUnidad[l.unidad]?.push(i));

  /** Dónde apoya el foquito de cada una: en el palito de su baranda (`Tribuna`), a un costado para no taparle nada. */
  const rFoco = 0.05 * alto, palitos = o.tribuna.focos.slice(0, n);
  const baranda = palitos.map((q) => ({ y: q.desde, z: q.z })), enLaBaranda = palitos.map((q): Punto => [q.x, q.y, q.z]);
  const instancias = (g: BufferGeometry, m: MeshBasicMaterial, max: number, orden = 0): InstancedMesh => {
    const im = new InstancedMesh(B.add(g), B.add(m), Math.max(1, max));
    im.count = max;
    im.frustumCulled = false;
    im.renderOrder = orden;
    B.add({ dispose: () => im.dispose() });
    grupo.add(im);
    return im;
  };
  const focos = instancias(geoFoquito(justo ? 1 : 2), new MeshBasicMaterial({ vertexColors: true, fog: false }), n, ORDEN.gente);
  // El resplandor de cada foquito y la mancha de luz en el piso de quien la tiene, en una sola llamada.
  const luces = instancias(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: o.brillo, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide }), 2 * n, 5);
  const redonda = new PlaneGeometry(1, 1);
  redonda.rotateX(-Math.PI / 2);
  const sombras = instancias(redonda, new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, fog: false, map: o.brillo }), n, 1);
  const d = new Object3D(), c = new Color(), m = new Matrix4(), q = new Vector3();
  paradas.slice(0, n).forEach((p, i) => {
    d.position.set(p.x, p.y + 0.008, p.z);
    d.scale.set(0.95 * alto, 1, 0.6 * alto);
    d.updateMatrix();
    sombras.setMatrixAt(i, d.matrix);
  });
  const haces = armarHaces(B, HACES);
  /** Cuánto dan las luces que se suman a lo que ya se ve. */
  const suma = o.deDia ? SUMA_DE_DIA : 1;
  grupo.add(haces.malla);
  /** Dónde está parada cada una ahora: quien gana se sube a su baranda. */
  const ahi = paradas.slice(0, n).map((p): Punto => [p.x, p.y, p.z]);
  /** Lo mismo, de quien gana y no entraba. */
  const enElHueco = new Map<number, Punto>();
  const tick = new Int32Array(n).fill(-1);
  /** Qué tan en la punta está alguien, de 0 a 1. */
  const laPunta = Math.max(0.01, ...paradas.slice(0, n).map((p) => Math.abs(p.x))), enLaPunta = (x: number): number => liso((Math.abs(x) / laPunta - 0.6) / 0.4);
  /** Quienes ya se fueron a la fiesta. */
  const sacados = new Set<number>();

  /**
   * A dónde apunta la luz de cada unidad: al medio de quienes se tocan, con el ancho que ocupan. Casi siempre es un solo lugar. Un gajo
   * que quedó mitad en cada grada tiene dos: apuntar al medio de los dos era alumbrar la rueda.
   */
  const blancos = deLaUnidad.map((suyos): Blanco[] => {
    const juntos: number[][] = [];
    for (const i of suyos) {
      const ultimo = juntos.at(-1), p = paradas[i]!, q = ultimo && paradas[ultimo.at(-1)!]!;
      if (ultimo && q && Math.hypot(p.x - q.x, p.y - q.y) < 1.3 * alto) ultimo.push(i);
      else juntos.push([i]);
    }
    return juntos.map((g) => {
      const xs = g.map((i) => paradas[i]!.x), ys = g.map((i) => paradas[i]!.y), medio = (v: number[]): number => v.reduce((x, y) => x + y, 0) / v.length;
      return { p: [medio(xs), medio(ys) + 0.3 * alto, medio(g.map((i) => paradas[i]!.z))], ancho: alto * 1.05 + Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
    });
  });
  /** Si están pegados, la luz se corre de uno al otro. Si no, uno se apaga mientras el otro se prende: en el medio no hay nadie. */
  const pegados = (a: Blanco, b: Blanco): boolean => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) <= (a.ancho + b.ancho) / 2;
  const entreDos = (a: Punto, b: Punto, k: number): Punto => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

  const mover = (f: CuadroDeGente): void => {
    const { t } = f, j = f.enPaz || f.pareja ? 0 : cuantoSeJunta(f.real);
    const unidadDe = (g: number): number => mod(g, unidades);
    const luz = f.enPaz ? [] : luzDeCadaUna({ flechas: f.flechas.map((x) => f.s + x.corre), segs: f.segs, unidades, unidadDe, real: f.pareja ? PAREJA_DESDE : f.real });
    const trabada = t >= T_LOCK && !f.enPaz, ganan = trabada ? (f.ganan ?? []) : [];
    // En un equipo que da, cambia en cada cuadro.
    const hz = POSTURAS[o.nivel()], ahora = Number.isFinite(hz) ? Math.floor(t * hz) : null;
    // Antes de girar esperan. A toda velocidad alientan. Cuando frena, contienen el aliento y siguen la luz.
    const euforia = f.enPaz ? 0 : liso((f.real - 5) / 7);
    /** Desde la traba, la luz de quienes no ganan se va: queda una sola. */
    const deLosDemas = trabada ? 1 - liso((t - T_LOCK) / 0.2) : 1;
    const encendida = (i: number): number => (f.enPaz ? 1 : prendido(f.prendida, 0.03 + 0.05 * hash(i, 641)));

    // A dónde miran todos: al farol, y con la luz junta, a quien la tiene.
    const flecha = f.flechas[0], farol: Punto = flecha?.farol ?? [0, 1.2, 0.2];
    let mira: Punto = [0, 0.9, 0.3];
    const l0 = luzDeFlecha(f.s, f.segs), aca = blancos[unidadDe(l0.gajo)]?.[0], otro = l0.alOtro > 0 ? blancos[unidadDe(l0.otro)]?.[0] : undefined;
    if (aca && !f.enPaz) {
      // Con quien sigue lejos, las cabezas esperan y giran de golpe: si no, todas miraban un lugar vacío.
      const k = liso(j * 1.4), con = !otro ? 0 : pegados(aca, otro) ? l0.alOtro : 0.5 * liso((l0.alOtro - 0.3) / 0.2), hacia = otro ? entreDos(aca.p, otro.p, con) : aca.p;
      const en = (e: 0 | 1 | 2): number => hacia[e];
      mira = [mira[0] * (1 - k) + en(0) * k, mira[1] * (1 - k) + (en(1) + 0.45 * alto) * k, mira[2] * (1 - k) + (en(2) + 0.35 * alto) * k];
    }

    if (!justo && !trabada && esJusto(o.nivel())) aliviar();
    if (moldeando) moldear();
    // Quién gana, desde que la rueda se trabó. Si no entraba en las gradas, se suma en las de su gajo.
    const premioDe = new Map<number, ConPremio>();
    const para = ganan.map((g) => g.persona).join(",");
    if (para !== asientosPara) {
      asientosPara = para;
      asientos = asientosDeLosPremios(ganan.map((g) => g.persona), o.lugares.slice(0, n), unidadDeLaPersona);
      huecos = huecosDeLosPremios(asientos, o.lugares, paradas);
    }
    if (ganan.length) armarPropios(ganan, t);
    for (const g of ganan) {
      const i = asientos.get(g.persona);
      if (i !== undefined && (lugarDe.has(g.persona) || propios.has(g.persona))) premioDe.set(i, g);
    }
    for (const s of susSalas) s.malla.visible = false;
    for (const g of ganan) {
      const suyo = propios.get(g.persona);
      if (suyo) suyo.sala.malla.visible = true;
    }

    /** Una persona del asiento `i`, con su foquito. `premio` es el suyo. Con `x`, es quien gana sin haber entrado: sale en el hueco de al lado y toma ese foquito. */
    const unaPersona = (i: number, persona: number, premio: ConPremio | undefined, x?: number): void => {
      const entraba = x === undefined, p = entraba ? paradas[i]! : { ...paradas[i]!, x }, { unidad } = o.lugares[i]!, dorada = f.yaGanaron.has(persona);
      const sup = premio ? propios.get(persona) : undefined;
      const quien = sup?.sala ?? sala, k = sup?.k ?? i;
      const suLuz = (luz[unidad] ?? 0) * (dorada ? 0.5 : 1) * (premio ? 1 : deLosDemas), visita = f.enPaz ? 1 : liso((f.recorrido - (f.visita[unidad] ?? 0)) / 0.5 + (f.recorrido > 0 ? 0.5 : 0));
      const enOla = encendida(i), golpe = premio ? premio.tinkazo + OLA : Infinity;
      // Lo que hace que la luz le llegó, en gajos: menos de uno es que la tiene.
      const hace = mod(f.s - unidad, unidades);
      const cambia = ahora === null || ahora !== tick[i] || !!premio;
      // Quien tiene la luz se alza de su asiento, y cuando pasa a otra persona se vuelve a sentar. En el borde del gajo están las dos a medio alzar.
      // Quien gana sigue alzada y de ahí se sube a su baranda: volver a sentarla justo cuando la luz se queda se leía al revés.
      // Quien gana se sube a su baranda: que se la vea entera, por encima de la fila de adelante.
      // Quien no entraba y se armó después, desde que está.
      const lleva = premio ? t - (entraba ? T_LOCK : Math.max(T_LOCK, sup?.desde ?? T_LOCK)) : 0, trepa = liso(lleva / 0.26), enBaranda = baranda[i]!;
      const alza = f.enPaz ? 0 : j * liso((suLuz - 0.3) / 0.5) * (1 + 0.12 * Math.sin(t * 7) * j) * (1 - trepa), sube = ALZA.crece * alza;
      if (sup && entraba) sala.poner(i, 0, -90, 0, 0, escala);
      // Al adelantarse no se corre en la pantalla, y si estaba en la punta se arrima antes de terminar de subir: que entre entera, con su gorro.
      const gorro = MEDIO_GORRO * alto, acerca = (1 - ((enBaranda.z - p.z) / Math.max(1, f.ojo[2] - p.z)) * trepa) * (1 - SE_ARRIMA * enLaPunta(p.x) * liso(lleva / 0.16));
      const px = Math.sign(p.x) * ((Math.abs(p.x) + gorro) * acerca - gorro), py = p.y + ALZA.sube * alto * alza + (enBaranda.y - p.y) * trepa + 0.1 * alto * Math.sin(Math.PI * trepa), pz = p.z + (enBaranda.z - p.z) * trepa;
      if (entraba) ahi[i] = [px, py, pz];
      else enElHueco.set(persona, [px, py, pz]);
      quien.poner(k, px, py, pz, p.mira * (1 - trepa), escala * (1 + sube) * (entraba ? 1 : Math.max(0.01, trepa)));
      if (cambia) {
        if (entraba) tick[i] = ahora ?? -1;
        const tp = t + 0.37 * hash(i, 642);
        let pose: Pose = "quieto", desde: Pose | undefined, avanza = 1, aQuien: Punto = mira, atento = 0.5;
        if (premio) {
          // Agarra su foquito con las dos manos, y con el golpe lo levanta.
          if (t >= golpe) [pose, desde, avanza] = ["gana", "sostiene", (t - golpe) / 0.24];
          else [pose, desde, avanza] = ["sostiene", "alienta", (t - T_LOCK) / 0.24];
          aQuien = f.ojo;
          atento = t >= golpe ? 0.5 : 0.15;
        } else if (trabada) {
          const primero = Math.min(...ganan.map((g) => g.tinkazo + OLA), f.horas.corona) + 0.16 * hash(i, 643);
          if (t >= primero) [pose, desde, avanza] = ["festeja", "aplaude", (t - primero) / 0.3];
          else [pose, desde, avanza] = ["aplaude", "quieto", (t - (primero - OLA) - 0.1) / 0.35];
        } else if (j > 0.35 && hace < 1) {
          // Le toca: alza el puño, y mira el farol.
          [pose, desde, avanza] = ["alienta", "quieto", liso(hace / 0.16) * (dorada ? 0.4 : 1) * liso((j - 0.35) * 2.2)];
          aQuien = farol;
          atento = 0.4;
        } else if (j > 0.6 && hace < 1.3) [pose, desde, avanza] = ["aplaude", "alienta", (hace - 1) / 0.3];
        else if (j > 0.6 && hace < 2.6) [pose, desde, avanza] = ["quieto", "aplaude", (hace - 1.3) / 1.3];
        else if (euforia > 0) [pose, desde, avanza] = ["alienta", "quieto", liso(euforia * 1.7 - 0.7 * hash(i, 644))];
        else if (f.enPaz && hash(Math.floor(t / 3.2 + 3 * hash(i, 645)) * 97 + i, 646) < 0.22) [pose, desde, avanza] = ["saluda", "quieto", Math.sin(Math.PI * ((t / 3.2 + 3 * hash(i, 645)) % 1)) * 2.4];
        posar(quien, pose, tp, k, { ...(desde ? { desde, k: Math.max(0, Math.min(1, avanza)) } : {}), mira: aQuien, atento });
        if (dorada) quien.ganar(k);
        if (premio) quien.ganar(k, t >= golpe);
      }
      // La luz va al día en cada cuadro, también donde las posturas cambian menos veces: si no, llegaba tarde a quien la tiene.
      {
        // El haz le da de arriba y de adelante. Con el tinkazo, la luz sale de sus manos.
        const enManos = premio ? tinc(t, premio.tinkazo) : 0, junta = j * Math.max(0, (suLuz - 0.2) / 0.8), deFrente: Punto = [px + (farol[0] - px) * 0.12, py + 1.35 * alto, pz + 0.62 * alto];
        // Hay una sola luz por persona. A quien gana, la del farol se le vuelve la de sus manos sin bajar en el medio: nunca queda a oscuras.
        if (premio) quien.alumbrar(k, (DE_LA_FLECHA + (DE_SUS_MANOS * suma - DE_LA_FLECHA) * enManos) * (1 - 0.55 * enOla), enManos > 0.5 ? undefined : deFrente);
        else quien.alumbrar(k, Math.max(DE_LA_FLECHA * junta, 1.15 * (1 - j) * suLuz * visita * (1 - f.apagon)) * (1 - enOla), deFrente);
        const claridad = premio ? 1 : SE_LE_VE_LA_CARA + (1 - SE_LE_VE_LA_CARA) * Math.max(enOla, suLuz * visita * (1 - f.apagon));
        quien.oscurecer(k, 1 - claridad);
      }

      // El foquito del asiento lo tiene quien gana ahí.
      if (entraba && !premio && premioDe.has(i)) return;
      // Su foquito: se le prende con la primera visita y queda prendido. Con la rueda trabada se apagan todos hasta la ola.
      const visible = premio ? tinc(t, premio.tinkazo) : Math.max(enOla, visita * (1 - f.apagon));
      const lugar = enLaBaranda[i]!, sostenido = premio ? liso((t - T_LOCK) / 0.24) : 0;
      let fx = lugar[0], fy = lugar[1], fz = lugar[2], r = rFoco * (1 + 0.5 * j * Math.max(0, suLuz - 0.4) * (1 - f.apagon));
      if (premio && sostenido > 0) {
        q.setFromMatrixPosition(quien.agarre(k, "manos", m));
        fx += (q.x - fx) * sostenido; fy += (q.y + rFoco * 2.6 * sostenido - fy) * sostenido; fz += (q.z - fz) * sostenido;
        r *= 1 + 0.55 * sostenido;
      }
      d.rotation.set(0, 0, 0);
      d.position.set(fx, fy, fz);
      d.scale.setScalar(r);
      d.updateMatrix();
      focos.setMatrixAt(i, d.matrix);
      const tinte = f.color(unidad);
      c.setHex(premio ? 0xffb63e : tinte).lerp(BLANCO, (premio ? 0.1 : 0.22) * visible).multiplyScalar(0.16 + 0.96 * visible);
      focos.setColorAt(i, c);
      d.scale.setScalar(r * (premio && t >= premio.tinkazo ? 11 : 8));
      d.position.z += r;
      d.updateMatrix();
      luces.setMatrixAt(i, d.matrix);
      luces.setColorAt(i, c.setHex(premio ? 0xffb347 : tinte).multiplyScalar((premio ? 0.62 * suma : 0.5) * visible));
      // La mancha de luz a sus pies.
      const mancha = justo || f.enPaz ? 0 : j * Math.max(0, suLuz - 0.1) * (premio ? 1 : 1 - f.apagon) * (1 - 0.7 * enOla);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.position.set(p.x, p.y + 0.014, p.z + 0.04 * alto);
      d.scale.set(1.5 * alto, 1.05 * alto, 1);
      d.updateMatrix();
      luces.setMatrixAt(n + i, d.matrix);
      luces.setColorAt(n + i, c.setHex(0xffd98a).multiplyScalar(0.6 * mancha));
    };
    for (let i = 0; i < n; i++) {
      const { persona } = o.lugares[i]!, premio = premioDe.get(i);
      unaPersona(i, persona, premio?.persona === persona ? premio : undefined);
      if (premio && premio.persona !== persona) unaPersona(i, premio.persona, premio, huecos.get(premio.persona) ?? paradas[i]!.x);
    }

    for (const persona of sacados) {
      const suyo = lugarDe.get(persona), i = suyo ?? asientos.get(persona);
      if (i === undefined) continue;
      const suya = propios.get(persona);
      suya?.sala.poner(suya.k, 0, -90, 0, 0, escala);
      m.makeScale(0, 0, 0);
      for (const [im, k] of [[focos, i], [luces, i], [luces, n + i]] as const) im.setMatrixAt(k, m);
      if (suyo === undefined) continue;
      sala.poner(suyo, 0, -90, 0, 0, escala);
      sombras.setMatrixAt(suyo, m);
    }

    // Los haces, uno por flecha: apuntan a quien tiene la luz, y cerca del borde del gajo se corren hacia quien sigue, o se asoman si está lejos.
    let h = 0;
    // Con muchas flechas los haces se suman donde se cruzan: cada uno da menos, así no queda una mancha blanca.
    const deMuchos = Math.min(1, (2.5 / Math.max(1, f.flechas.length)) ** 2);
    const deLaTraba = trabada ? 1 - Math.min(1, ciudad(t, f.horas) * 1.3) : 1;
    // El haz da lo de siempre mientras la luz pasea, y desde la traba se suma al foquito de quien ganó.
    const enElFinal = 1 - (1 - suma) * liso((t - T_LOCK) / 0.26);
    for (const x of f.flechas) {
      if (f.enPaz) break;
      const l = luzDeFlecha(f.s + x.corre, f.segs), as = blancos[unidadDe(l.gajo)] ?? [], bs = l.alOtro > 0 ? (blancos[unidadDe(l.otro)] ?? []) : [], [a] = as, [b] = bs;
      // Trabada la rueda, sigue a quien gana, que se subió a su baranda, y los demás haces de ese gajo se apagan.
      const gana = ganan.find((g) => asientos.has(g.persona) && o.lugares[asientos.get(g.persona)!]!.unidad === unidadDe(l.gajo)), g = gana && dondeEsta(gana.persona), trepa = g ? liso((t - T_LOCK) / 0.26) : 0;
      const juntos = as.length === 1 && bs.length === 1 && a && b && pegados(a, b);
      const suyos = juntos ? [{ p: entreDos(a.p, b.p, l.alOtro), ancho: a.ancho + (b.ancho - a.ancho) * l.alOtro, luz: 1 }] : [...as.map((q) => ({ ...q, luz: bs.length ? l.en : 1 })), ...bs.map((q) => ({ ...q, luz: l.alOtro }))];
      suyos.forEach((q, i) => {
        if (h >= HACES) return;
        const a: Punto = [q.p[0], q.p[1] - 0.32 * alto, q.p[2]], suya = g && !i ? trepa : 0, hacia = g && suya ? entreDos(a, [g[0], g[1] + EN_QUIEN_GANA.cae * alto, g[2]], suya) : a, ancho = q.ancho + (1 - j) * 1.6;
        haces.poner(h++, x.farol, hacia, 0.09, ancho + (EN_QUIEN_GANA.ancho * alto - ancho) * suya, 0.95 * enElFinal * liso(j * 1.2) * deLaTraba * deMuchos * (i ? q.luz * (1 - trepa) : q.luz + (1 - q.luz) * trepa), EN_QUIEN_GANA.sigue * alto * suya, suya);
      });
    }
    haces.fin(h);
    sala.fin();
    for (const s of susSalas) if (s.malla.visible) s.fin();
    for (const im of [focos, luces, ...(sacados.size ? [sombras] : [])]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  };
  /** Dónde pisa ahora alguien de la lista, si se la ve. */
  const dondeEsta = (persona: number): Punto | undefined => {
    const i = lugarDe.get(persona);
    return i === undefined ? (asientos.has(persona) ? enElHueco.get(persona) : undefined) : ahi[i];
  };
  /** El gajo de alguien que no se ve: el de quien está más cerca antes en la lista. */
  const unidadDeLaPersona = (persona: number): number => {
    let u = 0;
    for (const l of o.lugares) if (l.persona <= persona) u = l.unidad;
    return u;
  };
  return {
    lugares: o.lugares,
    cabeza(persona) {
      const p = dondeEsta(persona);
      return p ? { x: p[0], y: p[1] + alto * 1.02, z: p[2], pie: p[1], alto } : null;
    },
    sacar: (persona) => void sacados.add(persona),
    mover,
    soltar() {
      sala.malla.removeFromParent();
      for (const x of [focos, luces, sombras, haces.malla, ...[...susSalas].map((s) => s.malla)]) x.removeFromParent();
      B.vaciar();
    },
  };
}
