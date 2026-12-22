/**
 * La gente en tres dimensiones: de la clave de cada uno a su muñeco de cuerpo entero, y todos juntos en un solo dibujo.
 *
 * `crearGente` arma a los que haya, sean uno o doscientos, en una sola malla: cada vértice sabe de qué hueso y de qué persona es,
 * los huesos de todos van en una textura que se manda en cada cuadro, y los colores de cada uno, en otra. Por eso dibujar a
 * sesenta cuesta una llamada, y otra para la sombra. `crearMuneco` es lo mismo para uno solo.
 *
 * No sabe quién gana: el oro lo pide quien dibuja, con el resultado a la vista (`dorar`).
 */
import {
  BackSide, BufferAttribute, BufferGeometry, DataTexture, FloatType, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, RedFormat, RGBADepthPacking, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3,
  type Matrix4, type Texture, type WebGLProgramParametersWithUniforms,
} from "three";
import type { Clave } from "../../../personajes/clave";
import type { Eleccion } from "../../../personajes/motor";
import { quienEs, Taller } from "./armar";
import { enOro, paletaDe, TONOS } from "./colores";
import { H, HUESOS, M } from "./huesos";
import type { Pieza } from "./molde";
import { aireDe, GESTO_DE, huesosDe, parpadea, type Aire, type Momento, type Pose, type Puesto } from "./poses";
import type { Gesto } from "./telar";

export { POSES, type Pose } from "./poses";
/** Lo que mide una persona sin gorro, en sus unidades. */
export const ALTO = M.alto;

/** Un taller para toda la página: las piezas y la tela se arman una vez, aunque haya varios juegos. */
let taller: Taller | undefined;

/** Las columnas de la textura de huesos: tres por hueso, y una más con dónde está su cara y cuánto brilla. */
const COLUMNAS = HUESOS * 3 + 1;

const LEER = /* glsl */ `
attribute vec4 dato;
attribute float persona;
uniform highp sampler2D huesos;
vec4 fila(int f) { return texelFetch(huesos, ivec2(int(dato.x + .5) * 3 + f, int(persona + .5)), 0); }
`;
/** El contorno de tinta de la lista: la misma malla, un poco inflada y vista de adentro. Cuánto se infla, en celdas. */
const GROSOR = 0.42;
/** El resplandor de quien ganó, en los dos pasos de la lista: el de adentro y, más ancho y apagado, el de afuera. */
const BRILLOS = [[1.3, 0xffe08a], [2.3, 0xe09a1c]] as const;
const PUNTO = /* glsl */ `vec4 q = vec4(position, 1.); vec3 transformed = vec3(dot(fila(0), q), dot(fila(1), q), dot(fila(2), q));`;

interface Uniformes { huesos: { value: Texture }; paleta: { value: Texture }; tela: { value: Texture }; propia: { value: number }; gana: { value: number }; filo: { value: Vector3 } }

function cuerpoDeTodos(u: Uniformes, muestras: number): MeshLambertMaterial {
  const m = new MeshLambertMaterial();
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${LEER}attribute vec2 celda;\nvarying vec2 vCelda;\nvarying vec2 vLuz;\nflat varying float vPersona;`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(dot(fila(0).xyz, normal), dot(fila(1).xyz, normal), dot(fila(2).xyz, normal));")
      .replace("#include <begin_vertex>", `${PUNTO}
        vec4 suyo = texelFetch(huesos, ivec2(${COLUMNAS - 1}, int(persona + .5)), 0);
        vCelda = celda / 16. + (dato.z > .5 ? suyo.xy : vec2(0.));
        vLuz = vec2(dato.y / 255., suyo.z);
        vPersona = persona;`);
    const lee = (corre: string): string => `tono(vCelda + ${corre})`;
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform highp sampler2D tela; uniform highp sampler2D paleta; uniform float propia; uniform float gana; uniform vec3 filo;
        varying vec2 vCelda; varying vec2 vLuz; flat varying float vPersona;
        vec3 tono(vec2 p) { return texelFetch(paleta, ivec2(int(texelFetch(tela, ivec2(p), 0).r * 255. + .5), int(vPersona + .5)), 0).rgb; }`)
      // De lejos entran varias celdas en un píxel: se promedian cuatro lugares, y el tejido no titila.
      .replace("#include <map_fragment>", muestras > 1
        ? `vec2 dx = dFdx(vCelda), dy = dFdy(vCelda);
        diffuseColor.rgb *= (${[".125 * dx + .375 * dy", "-.125 * dx - .375 * dy", ".375 * dx - .125 * dy", "-.375 * dx + .125 * dy"].map(lee).join(" + ")}) * .25 * vLuz.x;`
        : `diffuseColor.rgb *= ${lee("0.")} * vLuz.x;`)
      // Un poco de luz propia, para que ninguna cara quede apagada, y un filo en el borde que la despega del fondo.
      .replace("#include <emissivemap_fragment>", `
        float canto = pow(1. - abs(dot(normal, normalize(vViewPosition))), 4.);
        totalEmissiveRadiance += diffuseColor.rgb * (propia + vLuz.y) + canto * filo * (1. + vLuz.y * 2.);
        diffuseColor.rgb *= gana;`);
  };
  m.customProgramCacheKey = () => `gente ${muestras}`;
  return m;
}

/** Una malla inflada y vista de adentro, de un color liso. Con `atras` queda detrás de toda la persona, y solo se ve por afuera. */
function tinta(u: Uniformes, grosor: { value: number }, color: number, atras = false): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, side: BackSide });
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, { huesos: u.huesos, grosor });
    // Se infla lo mismo en todos lados, también en un brazo estirado: por eso el rumbo se mide de nuevo después de girar.
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${LEER}attribute vec3 tinta;\nuniform float grosor;`).replace("#include <begin_vertex>", `${PUNTO}
      vec3 rumbo = vec3(dot(fila(0).xyz, tinta), dot(fila(1).xyz, tinta), dot(fila(2).xyz, tinta));
      float escala = length(vec3(fila(0).x, fila(1).x, fila(2).x));
      transformed += rumbo * (grosor * escala / max(length(rumbo), .0001)) * step(.1, length(tinta));`);
    if (atras) s.vertexShader = s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      vec4 lejos = projectionMatrix * (mvPosition - vec4(0., 0., escala * 30., 0.));
      gl_Position.z = lejos.z / lejos.w * gl_Position.w;`);
  };
  m.customProgramCacheKey = () => `gente tinta ${atras}`;
  return m;
}

function sombraDeTodos(u: Uniformes): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.huesos = u.huesos;
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${LEER}`).replace("#include <begin_vertex>", PUNTO)
      // Lo que no hace sombra se va afuera del cuadro.
      .replace("#include <project_vertex>", "#include <project_vertex>\nif (mod(dato.w, 2.) > .5) gl_Position = vec4(2., 2., 2., 1.);");
  };
  m.customProgramCacheKey = () => "gente sombra";
  return m;
}

export interface OpcionesDeGente {
  /** A quiénes se les pone la figura simple, con un tercio de las caras: los de las filas de atrás. */
  readonly lejos?: (i: number) => boolean;
  /** Para un equipo justo: una muestra de la tela en vez de cuatro, y sin el contorno de tinta. */
  readonly liviano?: boolean;
}

export interface OpcionesDePose extends Pick<Momento, "antes" | "k" | "mira"> {
  /** La cara, si no es la que va con la pose. Con una puesta a propósito no parpadea. */
  readonly gesto?: Gesto | undefined;
}

interface Persona { readonly clave: Clave | null; readonly e: Eleccion; readonly aire: Aire; readonly espejo: boolean; readonly puesto: Puesto; brillo: number }

export class Gente {
  readonly malla: Mesh<BufferGeometry, MeshLambertMaterial>;
  /** Cuántas caras tiene cada uno. */
  readonly caras: readonly number[];
  private readonly personas: readonly Persona[];
  /** En qué punta de la malla empieza cada uno. */
  private readonly desde: number[] = [];
  private readonly auras = new Map<number, { value: number }>();
  private readonly datos: Float32Array;
  private readonly colores: Uint8Array;
  private readonly texturas: { huesos: DataTexture; paleta: DataTexture; tela: DataTexture };
  private readonly taller: Taller;
  private version: number;
  private readonly u: Uniformes;

  constructor(claves: readonly (Clave | null)[], { lejos, liviano = false }: OpcionesDeGente = {}) {
    const T = (this.taller = taller ??= new Taller());
    this.personas = claves.map((clave) => {
      const e = quienEs(clave);
      return { clave, e, espejo: e.lado === "derecha", puesto: { x: 0, y: 0, z: 0, giro: 0, escala: 1 }, brillo: 0, aire: aireDe(clave, e) };
    });
    // Los de cerca van primero en la malla: son los que llevan el contorno.
    const orden = claves.map((_, i) => i).sort((a, b) => Number(lejos?.(a) ?? false) - Number(lejos?.(b) ?? false) || a - b), piezas = this.personas.map(({ clave, e }, i) => T.piezasDe(clave, e, !lejos?.(i)));
    this.caras = piezas.map((ps) => ps.reduce((n, p) => n + p.n / 3, 0));
    const N = Math.max(1, claves.length);
    this.datos = new Float32Array(COLUMNAS * 4 * N);
    this.colores = new Uint8Array(TONOS * 4 * N);
    const textura = (datos: Float32Array | Uint8Array, w: number, h: number, formato: typeof RGBAFormat | typeof RedFormat, tipo: typeof FloatType | typeof UnsignedByteType): DataTexture => {
      const t = new DataTexture(datos as unknown as Uint8Array<ArrayBuffer>, w, h, formato, tipo);
      t.minFilter = t.magFilter = NearestFilter;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      return t;
    };
    this.texturas = { huesos: textura(this.datos, COLUMNAS, N, RGBAFormat, FloatType), paleta: textura(this.colores, TONOS, N, RGBAFormat, UnsignedByteType), tela: textura(T.telar.celdas, T.telar.ancho, T.telar.alto, RedFormat, UnsignedByteType) };
    this.texturas.paleta.colorSpace = SRGBColorSpace;
    this.u = { huesos: { value: this.texturas.huesos }, paleta: { value: this.texturas.paleta }, tela: { value: this.texturas.tela }, propia: { value: 0.14 }, gana: { value: 1.42 }, filo: { value: new Vector3(0.26, 0.21, 0.26) } };
    const forma = this.coser(piezas, orden);
    this.malla = new Mesh(forma, cuerpoDeTodos(this.u, liviano ? 1 : 4));
    this.malla.customDepthMaterial = sombraDeTodos(this.u);
    this.malla.castShadow = this.malla.receiveShadow = true;
    // Cada uno está donde dicen sus huesos, y eso three.js no lo sabe: la malla no se descarta por quedar fuera de cuadro.
    this.malla.frustumCulled = false;
    const conTinta = liviano ? 0 : orden.reduce((n, i) => n + (lejos?.(i) ? 0 : (this.caras[i] as number) * 3), 0);
    if (conTinta) {
      this.pegar(0, conTinta, tinta(this.u, { value: GROSOR }, 0x1d1230));
    }
    this.personas.forEach((_, i) => {
      this.dorar(i, 0);
      this.posar(i, "quieta", 0);
    });
    this.version = T.telar.version;
  }

  /** Suma un dibujo más de la misma malla: de esa punta en adelante, tantas. */
  private pegar(desde: number, cuantas: number, material: MeshBasicMaterial): Mesh {
    const g = new BufferGeometry();
    for (const [nombre, a] of Object.entries(this.malla.geometry.attributes)) g.setAttribute(nombre, a as BufferAttribute);
    g.setDrawRange(desde, cuantas);
    const m = new Mesh(g, material);
    m.frustumCulled = false;
    this.malla.add(m);
    return m;
  }

  /** Junta las piezas de todos en una sola malla. Quien mira para el otro lado va dado vuelta. */
  private coser(piezas: readonly (readonly Pieza[])[], orden: readonly number[]): BufferGeometry {
    const total = this.caras.reduce((a, b) => a + b * 3, 0), pos = new Float32Array(total * 3), nor = new Int8Array(total * 4), uv = new Uint16Array(total * 2), dato = new Uint8Array(total * 4), tinta = new Int8Array(total * 4), quien = new Uint16Array(total);
    let o = 0;
    for (const i of orden) {
      const espejo = this.personas[i]?.espejo;
      this.desde[i] = o;
      for (const p of piezas[i] ?? []) {
        pos.set(p.pos, o * 3);
        nor.set(p.nor, o * 4);
        uv.set(p.uv, o * 2);
        dato.set(p.dato, o * 4);
        tinta.set(p.tinta, o * 4);
        quien.fill(i, o, o + p.n);
        if (espejo) for (let v = o; v < o + p.n; v += 3) {
          for (let k = v; k < v + 3; k++) {
            pos[k * 3] = -(pos[k * 3] as number);
            nor[k * 4] = -(nor[k * 4] as number);
            tinta[k * 4] = -(tinta[k * 4] as number);
          }
          // Dada vuelta, cada cara se recorre al revés para seguir mirando para afuera.
          for (const [a, n] of [[pos, 3], [nor, 4], [uv, 2], [dato, 4], [tinta, 4]] as const) for (let k = 0; k < n; k++) {
            const b = (v + 1) * n + k, c = (v + 2) * n + k, x = a[b] as number;
            a[b] = a[c] as number;
            a[c] = x;
          }
        }
        o += p.n;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(nor, 4, true));
    g.setAttribute("celda", new BufferAttribute(uv, 2));
    g.setAttribute("dato", new BufferAttribute(dato, 4));
    g.setAttribute("tinta", new BufferAttribute(tinta, 4, true));
    g.setAttribute("persona", new BufferAttribute(quien, 1));
    return g;
  }

  get cuantos(): number {
    return this.personas.length;
  }

  /** Dónde está parado alguien, para dónde mira (en radianes, 0 es hacia `+z`) y cuánto mide cada unidad suya. */
  poner(i: number, x: number, y: number, z: number, giro = 0, escala = 1): void {
    const p = this.personas[i];
    if (p) Object.assign(p.puesto, { x, y, z, giro, escala });
  }

  /**
   * En qué pose está alguien en la hora `t`, con la cara que va con ella. Con `antes` y `k` de 0 a 1, va de una pose a la otra. Después
   * de mover a todos se llama a `listo`.
   */
  posar(i: number, pose: Pose, t: number, { antes, k = 1, mira, gesto }: OpcionesDePose = {}): void {
    const p = this.personas[i];
    if (!p) return;
    const desde = i * COLUMNAS * 4;
    huesosDe(this.datos, desde, { pose, t, antes, k, mira }, p.aire, p.espejo, p.puesto);
    const suya = GESTO_DE[k < 0.5 && antes ? antes : pose], cara = this.taller.telar.cara(p.e.cara, gesto ?? (suya !== "rie" && parpadea(t, p.aire.fase) ? "parpadea" : suya));
    this.datos.set([cara.x, cara.y, p.brillo, 0], desde + HUESOS * 12);
  }

  /** Dónde queda, y para dónde mira, lo que alguien sostiene en la pose de ahora: una vela entre las manos o un premio en alto. */
  cosa(i: number, sale: Matrix4): Matrix4 {
    const d = this.datos, o = i * COLUMNAS * 4 + H.cosa * 12, n = (k: number): number => d[o + k] as number;
    return sale.set(n(0), n(1), n(2), n(3), n(4), n(5), n(6), n(7), n(8), n(9), n(10), n(11), 0, 0, 0, 1);
  }

  /** De 0 a 1, cuánto de oro y de resplandor tiene alguien. Es de quien ganó y de nadie más. */
  dorar(i: number, cuanto: number): void {
    const p = this.personas[i];
    if (!p) return;
    const suya = paletaDe(p.clave, p.e), oro = enOro(suya);
    p.brillo = cuanto * 0.16;
    if (cuanto > 0) for (const [k, [grosor, color]] of BRILLOS.entries()) {
      const llave = i * 2 + k, v = this.auras.get(llave) ?? { value: 0 };
      v.value = grosor * cuanto;
      if (!this.auras.has(llave)) this.pegar(this.desde[i] as number, (this.caras[i] as number) * 3, tinta(this.u, v, color, true));
      this.auras.set(llave, v);
    }
    suya.forEach((c, j) => [16, 8, 0].forEach((d, k) => {
      const a = (c >> d) & 255, b = ((oro[j] as number) >> d) & 255;
      this.colores[(i * TONOS + j) * 4 + k] = Math.round(a + (b - a) * cuanto);
    }));
    this.texturas.paleta.needsUpdate = true;
  }

  /** Manda a la placa lo que se movió. */
  listo(): void {
    this.texturas.huesos.needsUpdate = true;
    if (this.version !== this.taller.telar.version) {
      this.version = this.taller.telar.version;
      this.texturas.tela.needsUpdate = true;
    }
  }

  /** La luz propia, la que se le suma a la de la escena y el filo del borde, para acompañar otra hora del día. */
  luz(propia: number, gana: number, filo: readonly [number, number, number]): void {
    this.u.propia.value = propia;
    this.u.gana.value = gana;
    this.u.filo.value.set(...filo);
  }

  dispose(): void {
    for (const m of [this.malla, ...this.malla.children] as Mesh<BufferGeometry, MeshLambertMaterial>[]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.malla.customDepthMaterial?.dispose();
    for (const t of Object.values(this.texturas)) t.dispose();
  }
}

export const crearGente = (claves: readonly (Clave | null)[], o?: OpcionesDeGente): Gente => new Gente(claves, o);

/** El muñeco de una clave, para poner donde haga falta: es una malla común de three.js, con los pies en su origen. */
export interface Muneco { readonly malla: Mesh; readonly gente: Gente }
export function crearMuneco(clave: Clave | null, o?: OpcionesDeGente): Muneco {
  const gente = crearGente([clave], o);
  return { malla: gente.malla, gente };
}

/** Lo pone en una pose, en la hora `t`. */
export function posar({ gente }: Muneco, pose: Pose, t: number, o?: OpcionesDePose): void {
  gente.posar(0, pose, t, o);
  gente.listo();
}
