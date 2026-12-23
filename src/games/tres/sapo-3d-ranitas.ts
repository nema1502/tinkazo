import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Quaternion, SphereGeometry, Vector3, type Matrix4, type MeshMatcapMaterial } from "three";
import { SUBIDA } from "../pixi/sapo-coro";
import type { Basura } from "./motor";
import { bulto, esculpir, fundir, Lustres, palo, tubo, type Sdf } from "./sapo-3d-luz";
import { forma } from "./sapo-3d-moldes";

/**
 * Las ranitas del coro: una por persona, de su color. Las de la mesa se asoman a su agujero y las demás flotan en la fuente. Son dos
 * mallas instanciadas y dos llamadas de dibujo, sean dos o doscientas. Todo lo que hacen (asomarse, agacharse, inflar la garganta,
 * abrir los ojos) lo mueve la placa con dos cuartetos de números por ranita, que calcula `pixi/sapo-coro.ts`.
 *
 * Miden en radios de su agujero, miran hacia +z y el agujero está en y = 0: lo que queda debajo lo tapa la mesa.
 */

/** Qué es cada punto. La tinta es el contorno de la casa: la misma forma, inflada y dada vuelta. */
const CUERPO = 0, GARGANTA = 1, OJO = 2, PUPILA = 3, BOCA = 4, MANO = 5;
/** Dónde están los ojos y la garganta, para agrandarlos desde su centro. */
const OJO_EN = [0.54, 1.3, 0.24] as const;
const OJO_R = 0.36;
const GARGANTA_EN = [0, 0.52, 0.56] as const;

/** La panza y la garganta. */
const CREMA = 0xfff3cf;

interface Punto {
  readonly geo: BufferGeometry;
  readonly parte: number;
  /** Su color propio, o cuánto aclara el de la persona. */
  readonly tinte: (p: Vector3, n: Vector3) => readonly [r: number, g: number, b: number, fijo: number];
}

/** Con cuánto detalle va una ranita: 0 es la de cerca, y 3, la de la fuente cuando son muchas o el aparato va justo, que se ve de veinte puntos. */
export type Detalle = 0 | 1 | 2 | 3;

/** Una ranita entera en una sola geometría: la de la mesa, con sus manos en el aro, o la de la fuente, con sus ancas. */
export const geoRanita = (donde: "mesa" | "fuente", nivel: Detalle): BufferGeometry => forma(`ranita ${donde} ${nivel}`, () => hacerRanita(donde, nivel));

function hacerRanita(donde: "mesa" | "fuente", nivel: Detalle): BufferGeometry {
  const G = ([[24, 17], [16, 11], [10, 7], [8, 5]] as const)[nivel], ojo = ([[14, 9], [10, 7], [6, 4], [5, 3]] as const)[nivel];
  const mesa = donde === "mesa";
  const cuerpo: Sdf = fundir(0.22,
    fundir(0.3, bulto(0, 0.05, -0.04, 0.84, mesa ? 1.0 : 0.62, mesa ? 0.78 : 0.86), bulto(0, 0.86, 0.02, 1.04, 0.56, 0.84)),
    bulto(-0.54, 1.22, 0.1, 0.36, 0.34, 0.34), bulto(0.54, 1.22, 0.1, 0.36, 0.34, 0.34),
    ...(mesa ? [] : [bulto(-0.78, 0.12, -0.2, 0.36, 0.34, 0.56), bulto(0.78, 0.12, -0.2, 0.36, 0.34, 0.56)]),
  );
  const crema = new Color(CREMA), partes: Punto[] = [];
  partes.push({
    geo: esculpir(cuerpo, [0, mesa ? 0.5 : 0.55, 0], 2, G[0], G[1]), parte: CUERPO,
    tinte: (p, n) => {
      // La panza y la papada, crema. Los cachetes, más vivos. Abajo se oscurece: ahí no llega la luz.
      const panza = Math.min(1, Math.max(0, n.z - 0.15) * 1.9 * Math.max(0, Math.min(1, (0.78 - p.y) * 3)) * Math.max(0, 1 - Math.abs(p.x) * 1.15));
      const sombra = 0.62 + 0.38 * Math.min(1, Math.max(0, (p.y + 0.1) / 0.6)), claro = 1 + 0.16 * Math.max(0, n.y);
      return panza > 0.3 ? [crema.r * sombra, crema.g * sombra, crema.b * sombra, 1] : [sombra * claro, sombra * claro, sombra * claro, 0];
    },
  });
  partes.push({ geo: esculpir(bulto(...GARGANTA_EN, 0.52, 0.3, 0.3), GARGANTA_EN, 0.8, ([22, 14, 8, 5] as const)[nivel], ([14, 8, 5, 3] as const)[nivel]), parte: GARGANTA, tinte: (_p, n) => { const k = 0.86 + 0.14 * n.y; return [crema.r * k, crema.g * k, crema.b * k, 1]; } });
  const mirada = new Vector3(0, 0.42, 0.9).normalize(), z = new Vector3(0, 0, 1);
  for (const s of [-1, 1]) {
    const en = [OJO_EN[0] * s, OJO_EN[1], OJO_EN[2]] as const;
    partes.push({ geo: new SphereGeometry(OJO_R, ojo[0], ojo[1]).translate(...en), parte: OJO, tinte: () => [1, 0.98, 0.92, 1] });
    const casquete = (r: number, ang: number, dx: number, dy: number): BufferGeometry => {
      const g = new SphereGeometry(r, ojo[0], Math.max(2, ojo[1] >> 1), 0, Math.PI * 2, 0, ang).rotateX(Math.PI / 2), hacia = mirada.clone().add(new Vector3(dx, dy, 0)).normalize();
      return g.applyQuaternion(cuaternion(z, hacia)).translate(...en);
    };
    partes.push({ geo: casquete(OJO_R * 1.03, 0.72, -0.12 * s, 0), parte: PUPILA, tinte: () => [0.012, 0.01, 0.02, 1] });
    if (nivel < 2) partes.push({ geo: casquete(OJO_R * 1.06, 0.24, -0.12 * s - 0.24, 0.26), parte: PUPILA, tinte: () => [1.1, 1.1, 1.1, 1] });
  }
  // La sonrisa, de una comisura a la otra, que se abre al cantar.
  if (nivel < 2 || mesa) {
    const sonrisa = Array.from({ length: 9 }, (_, i): readonly [number, number, number] => {
      const x = -0.62 + (1.24 * i) / 8;
      return [x, 0.82 + 0.3 * x * x, 0.86 * Math.sqrt(Math.max(0.05, 1 - (x / 1.02) ** 2)) + 0.02];
    });
    partes.push({ geo: tubo(sonrisa, () => 0.034, nivel ? 5 : 7, nivel ? 10 : 18), parte: BOCA, tinte: () => [0.02, 0.012, 0.03, 1] });
  }
  if (mesa && nivel < 2) {
    // Las manos, agarradas del aro.
    for (const s of [-1, 1]) {
      const dedo = (dx: number, dz: number): Sdf => palo([0.66 * s, 0.32, 0.74], [(0.66 + dx) * s, 0.24, 0.74 + dz], 0.1, 0.095);
      partes.push({ geo: esculpir(fundir(0.06, bulto(0.66 * s, 0.32, 0.72, 0.15, 0.12, 0.16), dedo(-0.2, 0.24), dedo(0.02, 0.32), dedo(0.24, 0.2)), [0.66 * s, 0.31, 0.76], 0.6, nivel ? 10 : 16, nivel ? 7 : 10), parte: MANO, tinte: () => [1.05, 1.05, 1.05, 0] });
    }
  } else if (!mesa && nivel < 2) {
    for (const s of [-1, 1]) {
      const dedo = (dx: number, dz: number): Sdf => palo([0.5 * s, 0.05, 0.72], [(0.5 + dx) * s, 0.0, 0.72 + dz], 0.09, 0.085);
      partes.push({ geo: esculpir(fundir(0.06, bulto(0.5 * s, 0.08, 0.66, 0.15, 0.13, 0.2), dedo(-0.16, 0.24), dedo(0.04, 0.3), dedo(0.26, 0.18)), [0.5 * s, 0.05, 0.72], 0.6, 10, 7), parte: MANO, tinte: () => [0.95, 0.95, 0.95, 0] });
    }
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], dato: number[] = [], idx: number[] = [], p = new Vector3(), n = new Vector3();
  const sumar = ({ geo, parte, tinte }: Punto, tinta: number): void => {
    const P = geo.getAttribute("position"), N = geo.getAttribute("normal"), I = geo.getIndex(), base = pos.length / 3, cuantos = I ? I.count : P.count;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
      const [r, g, b, fijo] = tinte(p, n);
      p.addScaledVector(n, tinta);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      if (tinta) col.push(0.008, 0.006, 0.014);
      else col.push(r, g, b);
      dato.push(parte, tinta ? 1 : fijo, tinta ? 1 : 0);
    }
    for (let i = 0; i < cuantos; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => base + (I ? I.getX(i + k) : i + k)) as [number, number, number];
      idx.push(a, tinta ? c : b, tinta ? b : c);
    }
  };
  for (const x of partes) sumar(x, 0);
  // El contorno de tinta va en la misma malla: el cuerpo, los ojos y las manos, inflados y mirando para adentro. En lo justo no va.
  if (nivel < 2) for (const x of partes) if (x.parte === CUERPO || x.parte === OJO || x.parte === MANO || x.parte === GARGANTA) sumar(x, mesa ? 0.055 : 0.07);
  for (const x of partes) x.geo.dispose();
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setAttribute("dato", new Float32BufferAttribute(dato, 3));
  g.setIndex(idx);
  return g;
}

const cuaternion = (a: Vector3, b: Vector3): Quaternion => new Quaternion().setFromUnitVectors(a, b);

const v3 = (p: readonly [number, number, number]): string => `vec3( ${p.map((x) => x.toFixed(3)).join(", ")} )`;

/** El sombreador: lo de siempre, con el gesto de cada una. `gesto`: asoma, agachada, garganta y ojos. `cara`: boca, mirada y luz. */
function conGesto(m: MeshMatcapMaterial): MeshMatcapMaterial {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec3 dato;
attribute vec4 gesto;
attribute vec4 cara;
varying float vPrende;`)
      .replace("#include <color_vertex>", `vColor = mix( instanceColor * color, color, dato.y );
bool esOjo = dato.x > 1.5 && dato.x < 3.5;
vColor *= mix( 1., esOjo ? 1. : .05, gesto.y );
vPrende = ( abs( dato.x - 1. ) < .5 ? 1. : dato.x < .5 ? .1 : 0. ) * cara.w * ( 1. - dato.z );`)
      .replace("#include <begin_vertex>", `vec3 transformed = position;
float lado = sign( position.x );
if ( abs( dato.x - 1. ) < .5 ) {
  vec3 c = ${v3(GARGANTA_EN)};
  float g = gesto.z;
  transformed = c + vec3( 0., -.1 * g, .24 * g ) + ( transformed - c ) * vec3( .92 + .52 * g, .8 + .44 * g, .8 + .7 * g );
}
if ( esOjo ) {
  vec3 c = ${v3(OJO_EN)} * vec3( lado, 1., 1. );
  vec3 d = transformed - c;
  if ( dato.x > 2.5 ) d.xy += cara.yz * .13;
  float abre = gesto.w;
  transformed = c + d * vec3( max( 1., abre ), abre, max( 1., abre ) ) * mix( 1., 1.18, gesto.y );
}
if ( abs( dato.x - 4. ) < .5 ) {
  float medio = 1. - smoothstep( .1, .6, abs( transformed.x ) );
  float abajo = step( normal.y, 0. );
  transformed.y += cara.x * medio * ( .22 - .36 * abajo );
  transformed.z += cara.x * medio * .09;
}
float asoma = smoothstep( .15, .85, gesto.x );
if ( abs( dato.x - 5. ) < .5 ) transformed.y -= ( 1. - asoma ) * 1.2;
else transformed.y += ( gesto.x - 1. ) * ${SUBIDA.toFixed(2)};
transformed.xz *= mix( .8, 1., asoma );
transformed.y = mix( transformed.y, .06 + max( 0., transformed.y ) * .045, gesto.y );
transformed.xz *= mix( 1., .8, gesto.y );`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vPrende;")
      .replace("#include <opaque_fragment>", "outgoingLight += vPrende * vec3( 1., .62, .2 ) * ( .35 + .65 * outgoingLight );\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "ranita";
  return m;
}

export interface GestoDibujado {
  sube: number;
  baja: number;
  garganta: number;
  ojos: number;
  boca: number;
  /** La mirada, de -1 a 1 a lo ancho y a lo alto. */
  mira: readonly [number, number];
  /** Cuánta luz tiene en la garganta. */
  luz: number;
}

/** Muchas ranitas en una malla. */
export class Ranitas {
  readonly malla: InstancedMesh;
  private readonly gesto: InstancedBufferAttribute;
  private readonly cara: InstancedBufferAttribute;
  private readonly c = new Color();

  constructor(b: Basura, mat: Lustres, donde: "mesa" | "fuente", readonly detalle: Detalle, max: number) {
    const geo = b.add(geoRanita(donde, detalle));
    this.gesto = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage);
    this.cara = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage);
    geo.setAttribute("gesto", this.gesto);
    geo.setAttribute("cara", this.cara);
    this.malla = new InstancedMesh(geo, conGesto(mat.de("esmalte", 0xffffff, { vertices: true, propio: `ranita-${donde}` })), max);
    this.malla.frustumCulled = false;
    this.malla.count = 0;
    // Los colores existen desde el primer cuadro: sin ellos el sombreador se arma sin el color de cada una.
    this.malla.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    b.add({ dispose: () => this.malla.dispose() });
  }

  poner(i: number, m: Matrix4, color: number, g: GestoDibujado): void {
    this.malla.setMatrixAt(i, m);
    this.malla.setColorAt(i, this.c.setHex(color));
    this.gesto.setXYZW(i, g.sube, g.baja, g.garganta, g.ojos);
    this.cara.setXYZW(i, g.boca, g.mira[0], g.mira[1], g.luz);
  }

  /** Cuántas se dibujan, después de ponerlas. */
  usar(n: number): void {
    this.malla.count = n;
    this.malla.instanceMatrix.needsUpdate = true;
    if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
    this.gesto.needsUpdate = this.cara.needsUpdate = true;
  }
}

/** El parpadeo de la ranita `s`: 1 abiertos, cerca de 0 cerrados. Cada una a su hora. */
export function parpadeo(s: number, t: number): number {
  const u = (t + s * 1.37) % (3.1 + (s % 5) * 0.35);
  return u < 0.15 ? 1 - 0.9 * Math.sin((Math.PI * u) / 0.15) : 1;
}

/* ============================================================================ la corona */

/** La corona que sale de la argolla: la banda y sus cinco puntas con su bolita. Mide 1 de radio, y a lo alto crece desde la argolla. */
export const geoCorona = (fina: boolean): BufferGeometry => forma(`corona ${fina}`, () => hacerCorona(fina));

function hacerCorona(fina: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], n = new Vector3();
  const lados = fina ? 40 : 20;
  // La banda, con las puntas en el borde de arriba.
  const alto = (a: number): number => 0.42 + 0.62 * Math.pow(Math.abs(Math.cos((a * 5) / 2)), 1.7);
  const R = (y: number): number => 0.86 + 0.16 * y;
  for (const [cara, dentro] of [[1, 0], [-1, 0.1]] as const) {
    const base = pos.length / 3;
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * Math.PI * 2;
      for (const y of [0, 0.3, alto(a)]) {
        const r = R(y) - dentro;
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        n.set(Math.sin(a) * cara, 0.1, Math.cos(a) * cara).normalize();
        nor.push(n.x, n.y, n.z);
      }
      if (i === lados) continue;
      for (const k of [0, 1]) {
        const q = base + i * 3 + k;
        if (cara < 0) idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3);
        else idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
      }
    }
  }
  const pegar = (g: BufferGeometry): void => {
    const P = g.getAttribute("position"), N = g.getAttribute("normal"), I = g.getIndex() as BufferAttribute, base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
    }
    for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    g.dispose();
  };
  // La argolla de siempre queda en la base, y una bolita en cada punta.
  const aro = Array.from({ length: 13 }, (_, i): readonly [number, number, number] => [Math.sin((i / 12) * Math.PI * 2) * 0.9, 0.08, Math.cos((i / 12) * Math.PI * 2) * 0.9]);
  pegar(tubo(aro, () => 0.13, fina ? 8 : 5, lados, false));
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    pegar(new SphereGeometry(0.13, fina ? 10 : 6, fina ? 7 : 4).translate(Math.sin(a) * R(1.1), 1.1, Math.cos(a) * R(1.1)));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
