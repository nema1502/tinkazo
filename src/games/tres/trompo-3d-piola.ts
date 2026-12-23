import { BufferAttribute, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from "three";
import type { Basura } from "./motor";

/**
 * La piola de cada persona, que es lo suyo de este juego: tira el trompo, lo pesca, gira arriba de la cabeza como una cinta y, en el
 * golpe, hace el remolino. Todo se mide en radios del ruedo, adentro de su grupo.
 *
 * Cada una es una tira, y la curva la hace la placa con la hora: doscientas son un solo dibujo. Tiene tres maneras: **tendida** de un
 * punto a otro, tirante o colgando; en **cinta**, que sube en espiral desde un puño; y en **remolino**, que nace del trompo de quien
 * ganó y sube girando a su alrededor.
 */

/** El grosor de una piola tendida, el ancho de una cinta en la punta y el de las del remolino. */
const GROSOR = 0.0058, CINTA = 0.019, REMOLINO = 0.036;
/** Las vueltas que da una cinta desde el puño hasta la punta, y las que da cada una del remolino. */
const VUELTAS = 1.5, VUELTAS_DEL_REMOLINO = 1.35;
const TENDIDA = 0, EN_CINTA = 1, EN_REMOLINO = 2;

const CURVA = /* glsl */ `
attribute vec3 aDe;
attribute vec3 aHasta;
attribute vec4 aForma;
attribute vec3 aTinta;
uniform float uPixel, uGrueso, uTalla;
varying vec3 vTinta;
varying vec3 vHilo;
varying vec3 vCara;
// aForma: cuánto sube en el medio (o cuánto cuelga), el ancho, la manera y cuánto de ella ya salió.
vec3 enLaCurva(float s) {
  if (aForma.z < 0.5) {
    vec3 p = mix(aDe, aHasta, s);
    p.y = max(0.006, p.y + aForma.x * 4.0 * s * (1.0 - s));
    return p;
  }
  // aHasta: por dónde va su vuelta, cuánto sube y su radio.
  float t = s * aForma.w;
  if (aForma.z < 1.5) {
    float a = aHasta.x + ${(VUELTAS * Math.PI * 2).toFixed(4)} * t, r = aHasta.z * smoothstep(0.0, 0.45, t) * (0.7 + 0.3 * t);
    return aDe + vec3(cos(a) * r, aHasta.y * pow(t, 0.85), sin(a) * r);
  }
  float a = aHasta.x + ${(VUELTAS_DEL_REMOLINO * Math.PI * 2).toFixed(4)} * t, r = 0.035 + 0.2 * smoothstep(0.0, 0.2, t) + 0.77 * pow(t, 2.2);
  return aDe + uTalla * vec3(cos(a) * r, 1.85 * pow(t, 1.05), sin(a) * r);
}
void main() {
  float s = position.x, lado = position.y;
  vec3 aca = enLaCurva(s), va = enLaCurva(s + 0.01) - aca;
  float mundo = length(modelViewMatrix[0].xyz);
  vec4 p = modelViewMatrix * vec4(aca, 1.0);
  if (aForma.z < 0.5) {
    // Una piola mira siempre a la cámara. Nunca más fina que un punto de la pantalla, ni de cerca más gorda que un hilo grueso.
    vec4 q = modelViewMatrix * vec4(aca + va, 1.0);
    vec2 d = q.xy * p.z - p.xy * q.z;
    d = length(d) > 1e-7 ? normalize(d) : vec2(1.0, 0.0);
    p.xy += vec2(-d.y, d.x) * lado * (aForma.y > 0.0 ? clamp(aForma.y * mundo, uPixel * -p.z, uPixel * -p.z * uGrueso) : 0.0);
    vCara = vec3(0.0, 0.0, 1.0);
  } else {
    // Una cinta tiene cara y contracara: su ancho va parado, y un poco volcado hacia afuera.
    vec2 afuera = normalize(aca.xz - aDe.xz + 1e-5);
    vec3 ancho = normalize(vec3(afuera.x * 0.45, 1.0, afuera.y * 0.45)), n = normalize(cross(va, ancho));
    float punta = aForma.z < 1.5 ? 0.5 + 0.5 * s : smoothstep(0.0, 0.1, s) * (0.75 + 0.6 * s) * uTalla;
    p = modelViewMatrix * vec4(aca + ancho * lado * max(aForma.y * punta, uPixel * -p.z / mundo * 0.9) * step(0.001, aForma.w), 1.0);
    vCara = normalize(mat3(modelViewMatrix) * n);
  }
  gl_Position = projectionMatrix * p;
  vTinta = aTinta;
  vHilo = vec3(s, lado, aForma.z);
}`;
const TELA = /* glsl */ `
uniform float uLuz;
varying vec3 vTinta;
varying vec3 vHilo;
varying vec3 vCara;
void main() {
  vec3 c = vTinta;
  if (vHilo.z < 0.5) {
    // Dos hebras torcidas, la suya y la cruda, y el canto más oscuro para que se vea redonda.
    c = mix(c, vec3(0.95, 0.85, 0.66), step(0.5, fract(vHilo.x * 26.0 + vHilo.y * 0.35)) * 0.55) * (1.0 - 0.45 * vHilo.y * vHilo.y) * uLuz;
  } else {
    // Raso: la cara de adelante brilla donde mira a la luz, la de atrás es más honda, y los dos bordes llevan una costura clara.
    float mira = gl_FrontFacing ? vCara.z : -vCara.z, brillo = pow(clamp(abs(vCara.z), 0.0, 1.0), 6.0);
    c = c * (mira > 0.0 ? 0.92 + 0.35 * brillo : 0.72 + 0.12 * brillo) + vec3(0.16) * brillo * step(0.0, mira);
    c = mix(c, vec3(1.0, 0.95, 0.84), smoothstep(0.7, 0.78, abs(vHilo.y)) * 0.75);
    c *= mix(uLuz, 1.0, 0.5);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export interface Piolas {
  readonly malla: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly cuantas: number;
  color(i: number, c: number): void;
  /** La piola `i` va de `de` a `hasta`. `arco`: cuánto sube en el medio, o cuánto cuelga si es negativo. */
  tender(i: number, de: Vector3, hasta: Vector3, arco: number): void;
  /** La piola `i` gira arriba del puño, que está en `de`. `cuanto` ya salió, de 0 a 1; `gira`, en radianes; `alto` es lo que sube. */
  cinta(i: number, de: Vector3, cuanto: number, gira: number, alto: number): void;
  /** La piola `i` sube en remolino desde `de`, lo más alto del trompo de quien ganó. `gira`, en radianes, la separa de las otras. */
  remolino(i: number, de: Vector3, cuanto: number, gira: number): void;
  guardar(i: number): void;
  /** Alrededor de alguien de cuánto alto sube el remolino, contra lo que mide una persona de la ronda. */
  talla(k: number): void;
  /** Sube los cambios. `pixel` es la mitad de lo más fina que puede verse, a una unidad de la cámara, `grueso`, cuántas veces eso puede llegar a medir, y `luz`, la del lugar. */
  fin(pixel: number, grueso: number, luz: number): void;
}

/** `n` piolas de `tramos` tramos cada una. */
export function crearPiolas(b: Basura, n: number, tramos: number): Piolas {
  const geo = b.add(new InstancedBufferGeometry()), pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= tramos; i++) {
    pos.push(i / tramos, -1, 0, i / tramos, 1, 0);
    if (i < tramos) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(idx);
  geo.instanceCount = n;
  /** Un dato por piola. */
  const dato = (nombre: string, de: number): InstancedBufferAttribute => {
    const a = new InstancedBufferAttribute(new Float32Array(n * de), de).setUsage(DynamicDrawUsage);
    geo.setAttribute(nombre, a);
    return a;
  };
  const de = dato("aDe", 3), hasta = dato("aHasta", 3), forma = dato("aForma", 4), tinta = dato("aTinta", 3), c = new Color();
  const uniforms = { uPixel: { value: 0 }, uGrueso: { value: 6 }, uTalla: { value: 1 }, uLuz: { value: 1 } };
  const malla = new Mesh(geo, b.add(new ShaderMaterial({ vertexShader: CURVA, fragmentShader: TELA, side: DoubleSide, uniforms })));
  malla.frustumCulled = false;
  return {
    malla, cuantas: n,
    color: (i, x) => {
      c.setHex(x);
      tinta.setXYZ(i, c.r, c.g, c.b);
      tinta.needsUpdate = true;
    },
    tender(i, a, z, arco) {
      de.setXYZ(i, a.x, a.y, a.z);
      hasta.setXYZ(i, z.x, z.y, z.z);
      forma.setXYZW(i, arco, GROSOR, TENDIDA, 1);
    },
    cinta(i, a, cuanto, gira, alto) {
      de.setXYZ(i, a.x, a.y, a.z);
      hasta.setXYZ(i, gira, alto, alto * 0.4);
      forma.setXYZW(i, 0, CINTA * Math.min(1, alto / 0.3 + 0.2), EN_CINTA, cuanto);
    },
    remolino(i, a, cuanto, gira) {
      de.setXYZ(i, a.x, a.y, a.z);
      hasta.setXYZ(i, gira, 0, 0);
      forma.setXYZW(i, 0, REMOLINO, EN_REMOLINO, cuanto);
    },
    guardar: (i) => forma.setXYZW(i, 0, 0, TENDIDA, 0),
    talla: (k) => void (uniforms.uTalla.value = k),
    fin(pixel, grueso, luz) {
      for (const a of [de, hasta, forma]) a.needsUpdate = true;
      uniforms.uPixel.value = pixel;
      uniforms.uGrueso.value = grueso;
      uniforms.uLuz.value = luz;
    },
  };
}
