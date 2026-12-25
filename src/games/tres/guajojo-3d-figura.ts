import { BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, ShaderMaterial, type Matrix4 } from "three";
import type { Clave } from "../../personajes/clave";
import { GORRO } from "../../personajes/motor";
import { elegirMuneco } from "./gente/a-medida";
import { paleta } from "./gente/colores";
import { TINTA } from "./gente/cosas";
import { AL_FINAL, COMUNES, type Luces } from "./guajojo-3d-luz";
import type { Basura } from "./motor";

/**
 * El muñeco liviano: la misma persona de la lista, con su pelo, su gorro, sus lentes y sus colores, en una figura que cuesta cincuenta
 * veces menos que la de vinilo. La cara no se moldea, se pinta: por eso se le ven los ojos, la sonrisa y el pelo con tan pocas caras.
 *
 * La usan los equipos justos, las listas de cientos o de miles, y todos en los primeros instantes, mientras se arman los muñecos de
 * vinilo. Sean los que sean, es una sola malla y una sola llamada, y a nadie se le mueven los huesos uno por uno.
 *
 * Mide lo mismo que el muñeco de vinilo (`ALTO`), pisa en el cero y mira hacia +z.
 */

/** Con cuánto detalle va: de a pocos, de a cientos o de a miles. */
export type Corte = "pocos" | "cientos" | "miles";
export const corteDe = (n: number): Corte => (n <= 40 ? "pocos" : n <= 120 ? "cientos" : "miles");
/** Vueltas y pisos de cada parte: la cabeza, el cuerpo, las piernas, los brazos y el ala del gorro. */
const CORTES: Readonly<Record<Corte, { cabeza: readonly [number, number]; cuerpo: number; pierna: number; brazo: number; ala: number }>> = {
  pocos: { cabeza: [10, 6], cuerpo: 7, pierna: 5, brazo: 4, ala: 10 },
  cientos: { cabeza: [7, 5], cuerpo: 5, pierna: 3, brazo: 3, ala: 7 },
  miles: { cabeza: [6, 4], cuerpo: 5, pierna: 0, brazo: 3, ala: 5 },
};
/** Las partes, como las lee el sombreador. */
const PARTE = { cuerpo: 0, cabeza: 1, brazo: 2, ala: 4, melena: 5, pierna: 6 } as const;
/** El centro de la cabeza y lo que mide, los mismos que en el muñeco de vinilo. */
const CABEZA = 43, RX = 13, ARRIBA = 12.8, ABAJO = 13, RZ = 11.9;

export function geoFigura(corte: Corte): BufferGeometry {
  const c = CORTES[corte], pos: number[] = [], nor: number[] = [], parte: number[] = [], idx: number[] = [];
  const punto = (p: readonly [number, number, number], n: readonly [number, number, number], q: number): number => {
    const l = Math.hypot(...n) || 1;
    pos.push(...p);
    nor.push(n[0] / l, n[1] / l, n[2] / l);
    return parte.push(q) - 1;
  };
  /** Un cuerpo de vuelta: cada piso con su altura, sus dos radios y cuánto se corre. Los que terminan en punta se cierran solos. */
  const vuelta = (pisos: readonly (readonly [y: number, rx: number, rz: number, cz?: number])[], lados: number, q: number, x = 0): void => {
    let antes: number[] = [];
    pisos.forEach(([y, rx, rz, cz = 0], k) => {
      const [y0, r0] = pisos[Math.max(0, k - 1)]!, [y1, r1] = pisos[Math.min(pisos.length - 1, k + 1)]!, sube = (r0 - r1) / Math.max(0.1, y1 - y0);
      const ahora = rx < 0.01 ? [punto([x, y, cz], [0, k ? 1 : -1, 0], q)] : Array.from({ length: lados }, (_, i) => {
        const a = ((i + 0.5) / lados) * Math.PI * 2, s = Math.sin(a), co = Math.cos(a);
        return punto([x + rx * s, y, cz + rz * co], [s, sube, co], q);
      });
      for (let i = 0; k && i < lados; i++) {
        const a = antes[i % antes.length]!, b = antes[(i + 1) % antes.length]!, d = ahora[i % ahora.length]!, e = ahora[(i + 1) % ahora.length]!;
        if (a !== b) idx.push(a, b, d);
        if (d !== e) idx.push(b, e, d);
      }
      antes = ahora;
    });
  };
  // La cabeza: una bola apenas más alta que ancha.
  const [L, N] = c.cabeza;
  vuelta(Array.from({ length: N + 1 }, (_, i) => {
    const a = (i / N - 0.5) * Math.PI, r = i === 0 || i === N ? 0 : Math.cos(a) ** 0.9;
    return [CABEZA + Math.sin(a) * (a > 0 ? ARRIBA : ABAJO), RX * r, RZ * r] as const;
  }), L, PARTE.cabeza);
  if (c.pierna) {
    vuelta([[9, 7.6, 6.2], [14.5, 7.5, 6], [22, 6.9, 5.4], [30.5, 4.2, 3.6]], c.cuerpo, PARTE.cuerpo);
    for (const l of [-1, 1]) vuelta(corte === "pocos" ? [[0.2, 3.9, 5.4, 1.4], [4.4, 3.4, 3.9, 0.4], [12, 3.5, 3.6]] : [[0.2, 3.9, 5, 1], [11, 3.4, 3.6]], c.pierna, PARTE.pierna, 4 * l);
    const T = corte === "pocos" ? 6 : 4, m = Array.from({ length: T + 1 }, (_, i) => [0, 1].map((k) => { const a = Math.PI * (0.42 + (1.16 * i) / T); return punto([Math.sin(a), k, Math.cos(a)], [Math.sin(a), 0.1, Math.cos(a)], PARTE.melena); }));
    for (let i = 0; i < T; i++) idx.push(m[i]![0]!, m[i + 1]![0]!, m[i]![1]!, m[i + 1]![0]!, m[i + 1]![1]!, m[i]![1]!);
  } else vuelta([[0, 6.2, 5.6], [13, 7.2, 6], [31, 4.4, 3.8]], c.cuerpo, PARTE.cuerpo);
  // El ala del gorro y el pelo que cae atrás: quien no los lleva los tiene plegados.
  const b = Array.from({ length: c.ala }, (_, i) => [0, 1].map((k) => { const a = (i / c.ala) * Math.PI * 2; return punto([Math.sin(a), k, Math.cos(a)], [0.3 * Math.sin(a), 1, 0.3 * Math.cos(a)], PARTE.ala); }));
  b.forEach((p, i) => { const s = b[(i + 1) % b.length]!; idx.push(p[0]!, s[0]!, p[1]!, s[0]!, s[1]!, p[1]!); });
  // Los brazos van a lo largo de Y, de 0 en el hombro a 1 en la mano: el sombreador los lleva a donde van.
  for (const k of [0, 1]) {
    let antes: number[] = [];
    for (const [s, r] of corte === "pocos" ? ([[0, 2.9], [0.72, 2.6], [1.02, 2.9], [1.18, 0]] as const) : ([[0, 2.9], [1.1, 2.7]] as const)) {
      const ahora = r ? Array.from({ length: c.brazo }, (_, i) => { const a = (i / c.brazo) * Math.PI * 2; return punto([r * Math.cos(a), s, r * Math.sin(a)], [Math.cos(a), 0, Math.sin(a)], PARTE.brazo + k); }) : [punto([0, s, 0], [0, 1, 0], PARTE.brazo + k)];
      for (let i = 0; antes.length && i < c.brazo; i++) {
        const a = antes[i]!, b = antes[(i + 1) % c.brazo]!, d = ahora[i % ahora.length]!, e = ahora[(i + 1) % ahora.length]!;
        idx.push(a, b, d);
        if (d !== e) idx.push(b, e, d);
      }
      antes = ahora;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("parte", new Float32BufferAttribute(parte, 1));
  g.setIndex(idx);
  return g;
}

const FIGURA_V = /* glsl */ `
attribute float parte;
attribute vec4 pinta;
attribute vec4 pinta2;
attribute vec4 estado;
attribute vec4 cara;
varying vec3 vP;
varying vec3 vN;
varying vec3 vLuz;
varying vec3 vA;
varying vec3 vB;
varying vec3 vC;
varying vec4 vTipo;
varying vec4 vCara;
varying float vBruma;
${COMUNES}
vec3 tinte(float c) {
  return pow(vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) / 255.0, vec3(2.2));
}
void main() {
  // El pelo (0 corto, 1 flequillo, 2 rulos), el gorro (0 nada, 1 gorro, 2 vincha, 3 auriculares), los lentes y la ropa.
  float q = pinta2.w, pelo = mod(q, 4.0), gorro = mod(floor(q / 4.0), 4.0), lentes = mod(floor(q / 16.0), 4.0), ropa = mod(floor(q / 64.0), 4.0), largo = mod(floor(q / 256.0), 4.0), ala = mod(floor(q / 1024.0), 4.0);
  vec3 p = position, n = normal;
  float deCabeza = 0.0;
  if (parte < 0.5) {
    // El poncho y el tejido caen más anchos.
    p.xz *= 1.0 + 0.2 * step(0.5, ropa) * step(ropa, 1.5) * smoothstep(29.0, 12.0, p.y);
  } else if (parte < 1.5) {
    deCabeza = 1.0;
    float y = p.y - ${CABEZA.toFixed(1)}, atras = smoothstep(2.0, -3.0, p.z);
    // El pelo y el gorro tienen cuerpo.
    float cubre = max(smoothstep(4.0, 7.5, y), atras * smoothstep(-9.0, -4.0, y));
    p.xz *= 1.0 + 0.075 * cubre + 0.05 * step(1.5, pelo) * cubre;
    p.y += cubre * smoothstep(4.0, 11.0, y) * (1.2 + 1.2 * step(1.5, pelo) + 2.2 * step(0.5, gorro) * step(gorro, 1.5));
  } else if (parte < 3.5) {
    float l = parte < 2.5 ? 1.0 : -1.0, habil = step(0.0, l * cara.w);
    // De sostener la vela a levantar los brazos. La mano hábil también va a la boca o a los ojos.
    vec3 hombro = vec3(l * 6.6, 26.0, 0.0), a = vec3(-l * 3.6, -4.6, 12.6);
    a = mix(a, vec3(-l * 3.0, 7.5, 13.4), habil * estado.w);
    float sube = estado.z;
    a = mix(a, vec3(l * 7.0, 25.0, 3.0), sube) + vec3(l * 11.0 * sube * (1.0 - sube), 0.0, 0.0);
    vec3 y = normalize(a), x = normalize(cross(y, vec3(0.0, 0.31, -1.0) + vec3(0.0, 0.9, 0.0) * step(0.5, sube))), z = cross(x, y);
    vP = p;
    n = x * n.x + y * n.y + z * n.z;
    p = hombro + a * p.y + x * p.x + z * p.z;
  } else if (parte < 4.5) {
    deCabeza = 1.0;
    // La visera va adelante, la del sombrero da toda la vuelta y la boina se cae de costado.
    float sale = p.y * (ala < 0.5 ? 0.0 : ala < 1.5 ? 9.5 * max(0.0, p.z * 1.25 - 0.25) : ala < 2.5 ? 7.6 : 3.4);
    p = vec3(p.x * (12.9 + sale), ${(CABEZA + 4.6).toFixed(1)} - 0.16 * sale + (ala > 2.5 ? 4.5 : 0.0), p.z * (12.0 + sale));
    if (ala < 0.5) p = vec3(0.0, ${CABEZA.toFixed(1)}, 0.0);
  } else if (parte < 5.5) {
    deCabeza = 1.0;
    float baja = largo > 1.5 ? 21.0 : 14.0;
    p = largo < 0.5 ? vec3(0.0, ${CABEZA.toFixed(1)}, 0.0) : vec3(p.x * (13.6 - 1.2 * p.y), ${(CABEZA + 3).toFixed(1)} - p.y * baja, p.z * (12.4 - 1.6 * p.y));
  }
  if (parte < 1.5 || parte > 3.5) vP = p;
  if (deCabeza > 0.5) {
    // La cabeza que se le va para adelante, y vuelve.
    float c = cos(cara.z), s = sin(cara.z);
    p.yz = vec2(29.0, 0.0) + mat2(c, s, -s, c) * (p.yz - vec2(29.0, 0.0));
    n.yz = mat2(c, s, -s, c) * n.yz;
  }
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vec3 w = wp.xyz / uK, N = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n), ojo = cameraPosition / uK - w;
  float lejos = length(ojo);
  // La luz del monte, con la suavidad del vinilo, y la de su vela, que le sube desde las manos.
  vec3 luz = 1.55 * mix(uPiso, uCielo, N.y * 0.5 + 0.5) + uRelleno * (0.5 + 1.5 * max(dot(N, uDirRelleno), 0.0));
  luz *= 1.0 - 0.3 * smoothstep(31.0, 24.0, p.y) * step(parte, 0.5);
  vec3 dv = vec3(0.0, 27.0, 17.5) - p;
  float d2 = dot(dv, dv);
  luz = luz * (1.0 - 0.72 * estado.y) + vec3(1.0, 0.56, 0.22) * estado.x * 2.9 * max(0.42 + 0.58 * dot(n, dv / sqrt(d2 + 0.1)), 0.0) / (1.0 + d2 * 0.0034);
  vLuz = luz + uLuna * pow(1.0 - abs(dot(N, ojo / lejos)), 3.0) * 0.45;
  vN = N;
  bool deCuerpo = parte < 0.5, dePierna = parte > 5.5, deBrazo = parte > 1.5 && parte < 3.5, deAla = parte > 3.5 && parte < 4.5;
  vec3 tela = tinte(pinta.z), otra = tinte(pinta2.y), deGorro = tinte(pinta2.x);
  vA = deCuerpo || deBrazo ? tela : dePierna ? tinte(pinta.w) : deAla ? deGorro : parte > 4.5 ? tinte(pinta.y) : tinte(pinta.x);
  vB = deCuerpo ? otra : dePierna ? tinte(pinta2.z) : deBrazo ? tinte(pinta.x) : tinte(pinta.y);
  vC = deGorro;
  vTipo = vec4(pelo, gorro, lentes, deCuerpo ? ropa : -1.0);
  // Qué se pinta acá: 1 la cara, 2 el cuerpo, 3 un brazo, 4 una pierna y 0 nada.
  vCara = vec4(cara.x, cara.y, abs(cara.w) - 1.0, parte > 0.5 && parte < 1.5 ? 1.0 : deCuerpo ? 2.0 : deBrazo ? 3.0 : dePierna ? 4.0 : 0.0);
  vBruma = bruma(lejos) * 0.8;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FIGURA_F = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vLuz;
varying vec3 vA;
varying vec3 vB;
varying vec3 vC;
varying vec4 vTipo;
varying vec4 vCara;
varying float vBruma;
uniform vec3 uBruma, uDirRelleno;
float gota(vec2 p, vec2 r, float aa) { float d = length(p / r); return 1.0 - smoothstep(1.0 - aa / r.x, 1.0 + aa / r.x, d); }
/** Un arco: cuánto se aparta de la curva, con su grueso. */
float arco(vec2 p, float ancho, float comba, float grueso, float aa) {
  float y = p.y - comba * (p.x * p.x) / (ancho * ancho);
  return (1.0 - smoothstep(grueso - aa * 0.5, grueso + aa, abs(y))) * (1.0 - smoothstep(ancho - aa, ancho + aa, abs(p.x)));
}
void main() {
  vec3 col = vA;
  float aa = clamp(length(vec2(dFdx(vP.x), dFdy(vP.y))), 0.05, 2.4), brillo = 0.34;
  if (vCara.w > 0.5 && vCara.w < 1.5) {
    vec2 p = vec2(vP.x, vP.y - ${CABEZA.toFixed(1)});
    float flequillo = step(0.5, vTipo.x) * step(vTipo.x, 1.5), gorro = step(0.5, vTipo.y) * step(vTipo.y, 1.5), adelante = step(0.0, vP.z);
    // Los ojos: con quien se duerme o se los frota se cierran, y quedan dos arcos.
    vec2 o = vec2(abs(p.x) - 5.3, p.y - 0.6);
    float abre = 1.0 - vCara.x;
    vec3 tinta = vec3(0.028, 0.012, 0.03);
    col = mix(col, vec3(0.92, 0.24, 0.17), 0.5 * adelante * gota(vec2(abs(p.x) - 8.4, p.y + 5.2), vec2(2.7, 2.0), aa + 0.8));
    if (vTipo.z > 1.5) {
      col = mix(col, tinta, adelante * max(gota(o, vec2(4.3, 3.2), aa), step(abs(p.x), 3.0) * (1.0 - smoothstep(0.4, 0.4 + aa, abs(p.y - 1.6)))));
      col = mix(col, vec3(0.6, 0.66, 0.8), 0.7 * adelante * gota(vec2(p.x - sign(p.x) * 5.3 + 1.6, p.y - 1.8), vec2(1.1, 0.45), aa));
    } else {
      float ojo = gota(o, vec2(2.45, 2.85 * max(0.12, abre)), aa) * step(0.35, abre), cerrado = arco(vec2(o.x, o.y + 1.1), 2.5, 1.0, 0.42, aa) * (1.0 - step(0.35, abre));
      col = mix(col, tinta, adelante * max(ojo, cerrado));
      // De lejos el brillo del ojo se comería el ojo entero: se apaga solo.
      col = mix(col, vec3(1.0), adelante * ojo * smoothstep(1.5, 0.5, aa) * gota(vec2(p.x - sign(p.x) * 5.3 + 0.7, p.y - 1.8), vec2(0.95, 1.1), aa));
      if (vTipo.z > 0.5) col = mix(col, tinta, 0.8 * adelante * (1.0 - smoothstep(0.35, 0.35 + aa, abs(length(o) - 4.3))));
    }
    // La boca: una sonrisa, un bostezo redondo, o la risa de quien festeja, ancha y derecha por arriba.
    float b = vCara.y;
    col = mix(col, vec3(0.42, 0.08, 0.08), adelante * (b < 0.12 ? arco(vec2(p.x, p.y + 7.6), 3.2, 1.3, 0.42, aa) : b < 1.5 ? gota(vec2(p.x, p.y + 7.0), vec2(1.2 + 1.7 * b, 0.6 + 2.6 * b), aa) : gota(vec2(p.x, p.y + 5.2), vec2(4.4, 4.0), aa) * smoothstep(aa, -aa, p.y + 5.4)));
    // El pelo: adelante, por arriba de la frente. A los costados y atrás, hasta la nuca.
    float frente = (flequillo > 0.5 ? 3.3 : 5.9) + 0.7 * sin(p.x * 1.1 + 0.6) - 0.02 * p.x * p.x, lado = (0.5 + 0.22 * p.y) - vP.z;
    float pelo = max(smoothstep(-aa, aa, p.y - frente), smoothstep(-aa, aa, lado) * smoothstep(-10.5 - aa, -10.5 + aa, p.y));
    col = mix(col, vB * (0.86 + 0.14 * sin(p.x * (vTipo.x > 1.5 ? 2.2 : 0.9)) * (vTipo.x > 1.5 ? sin(p.y * 2.2 + vP.z) : 1.0)), pelo);
    // El gorro, con su vuelta más oscura. La vincha es una franja, y los auriculares, un arco de oreja a oreja.
    float g = gorro * smoothstep(-aa, aa, p.y - 4.4);
    if (vTipo.y > 1.5 && vTipo.y < 2.5) g = smoothstep(-aa, aa, 1.6 - abs(p.y - 5.6));
    if (vTipo.y > 2.5) g = max(smoothstep(-aa, aa, 1.5 - abs(vP.z)) * step(0.0, p.y), gota(vec2(vP.z, p.y), vec2(3.6, 4.4), aa) * step(9.0, abs(p.x)));
    col = mix(col, vC * (1.0 - 0.3 * gorro * smoothstep(aa, -aa, p.y - 6.4)), g);
  } else if (vCara.w > 1.5 && vCara.w < 2.5) {
    // La ropa: franjas del tejido, la abertura de la campera o la bufanda.
    float t = vTipo.w, k = t < 0.5 ? 0.0 : t < 1.5 ? step(0.5, fract(vP.y / 6.5)) : t < 2.5 ? step(0.0, vP.z) * (1.0 - smoothstep(1.3, 1.3 + aa, abs(vP.x))) : smoothstep(-aa, aa, vP.y - 24.5);
    col = mix(col, vB, k);
  } else if (vCara.w > 2.5 && vCara.w < 3.5) {
    col = mix(col, vB, smoothstep(0.74, 0.78, vP.y));
  } else if (vCara.w > 3.5) {
    col = mix(col, vB, smoothstep(aa, -aa, vP.y - 4.2));
  }
  // El brillo del vinilo, y el del oro.
  vec3 N = normalize(vN);
  float b = pow(max(dot(N, normalize(uDirRelleno + vec3(0.0, 0.25, 0.9))), 0.0), 26.0);
  col = col * vLuz * (1.0 + 0.35 * vCara.z) + vLuz * b * (brillo * 0.35 + 0.8 * vCara.z);
  gl_FragColor = vec4(mix(col, uBruma, vBruma), 1.0);
  ${AL_FINAL}
}`;

/** Cómo está alguien en este cuadro, de 0 a 1 cada cosa. */
export interface EstadoFigura {
  /** La luz de su vela, y cuánto queda en penumbra. */
  luz: number;
  penumbra: number;
  /** Los brazos en alto, y la mano hábil en la cara. */
  arriba: number;
  mano: number;
  /** Los ojos cerrados y la boca abierta: hasta 1, de un bostezo, y con 2 se ríe. */
  cierra: number;
  boca: number;
  /** Cuánto se le va la cabeza para adelante, en radianes. */
  cabecea: number;
}

export interface Figuras {
  readonly malla: InstancedMesh;
  /** Pone a la persona `i` con esa matriz, que lleva de lo que mide el muñeco al mundo. */
  poner(i: number, m: Matrix4, e: EstadoFigura): void;
  /** No se la dibuja: en su lugar hay otro muñeco. */
  esconder(i: number): void;
  /** Quien ganó va de oro. */
  dorar(i: number): void;
  fin(): void;
}

/** Los pelos, los gorros, los lentes y la ropa de la lista, en lo que esta figura sabe pintar. */
export function tipoDe(c: Clave): number {
  const p = elegirMuneco(c), tiene = (r: RegExp, de: string): boolean => r.test(de);
  const pelo = tiene(/flequillo|cortina/, p.pelo) ? 1 : tiene(/rulos|ondas|revuelto|alto/, p.pelo) ? 2 : 0;
  const gorro = tiene(/vincha/, p.pelo) ? 2 : tiene(/auri/, p.pelo) ? 3 : GORRO.test(p.pelo) ? 1 : 0;
  // Con lentes elegidos en el vestidor la cara es su gesto y, después, los lentes.
  const lentes = tiene(/(?:^| )(?:sol|aviador)$/, p.cara) ? 2 : tiene(/redondos|cuadrados|lectura/, p.cara) ? 1 : 0, ropa = tiene(/poncho|tejido/, p.cuerpo) ? 1 : tiene(/campera|saco|camisa/, p.cuerpo) ? 2 : tiene(/chalina/, p.cuerpo) ? 3 : 0;
  const largo = tiene(/melena|ondas|trenzas/, p.pelo) || p.suelto === "largo" ? 2 : tiene(/cortina/, p.pelo) || !/^(?:nada|atado)$/.test(p.suelto) ? 1 : 0, ala = tiene(/sombrero/, p.pelo) ? 2 : tiene(/gorra/, p.pelo) ? 1 : tiene(/boina/, p.pelo) ? 3 : 0;
  return pelo + 4 * gorro + 16 * lentes + 64 * ropa + 256 * largo + 1024 * ala;
}

export function crearFiguras(claves: readonly Clave[], lados: readonly number[], luces: Luces, B: Basura): Figuras {
  const n = Math.max(1, claves.length), geo = B.add(geoFigura(corteDe(claves.length)));
  const mat = B.add(new ShaderMaterial({ uniforms: { ...luces }, vertexShader: FIGURA_V, fragmentShader: FIGURA_F, side: DoubleSide }));
  const malla = new InstancedMesh(geo, mat, n), suma = (nombre: string, dinamico: boolean): Float32Array => {
    const a = new InstancedBufferAttribute(new Float32Array(4 * n), 4);
    if (dinamico) a.setUsage(DynamicDrawUsage);
    geo.setAttribute(nombre, a);
    return a.array as Float32Array;
  };
  const pinta = suma("pinta", false), pinta2 = suma("pinta2", false), estado = suma("estado", true), cara = suma("cara", true), puestas = malla.instanceMatrix.array as Float32Array;
  malla.instanceMatrix.setUsage(DynamicDrawUsage);
  malla.name = "gente";
  malla.count = claves.length;
  malla.frustumCulled = false;
  B.add({ dispose: () => malla.dispose() });
  const oro = new Uint8Array(n);
  const pintar = (i: number): void => {
    const c = claves[i]!, q = paleta(c, elegirMuneco(c), oro[i] === 1);
    pinta.set([q[TINTA.piel]!, q[TINTA.pelo]!, q[TINTA.ropa]!, q[TINTA.pantalon]!], 4 * i);
    pinta2.set([q[TINTA.gorro]!, q[TINTA.ropa2]!, q[TINTA.zapato]!, tipoDe(c)], 4 * i);
  };
  claves.forEach((_, i) => pintar(i));
  return {
    malla,
    poner(i, m, e) {
      puestas.set(m.elements, 16 * i);
      const k = 4 * i;
      estado[k] = e.luz;
      estado[k + 1] = e.penumbra;
      estado[k + 2] = e.arriba;
      estado[k + 3] = e.mano;
      cara[k] = e.cierra;
      cara[k + 1] = e.boca;
      cara[k + 2] = e.cabecea;
      // El signo dice cuál es la mano hábil, y lo que pasa de uno, el oro.
      cara[k + 3] = (lados[i] ?? 1) * (1 + oro[i]!);
    },
    esconder: (i) => void puestas.fill(0, 16 * i, 16 * i + 16),
    dorar(i) {
      if (oro[i]) return;
      oro[i] = 1;
      pintar(i);
      geo.getAttribute("pinta").needsUpdate = geo.getAttribute("pinta2").needsUpdate = true;
    },
    fin() {
      malla.instanceMatrix.needsUpdate = geo.getAttribute("estado").needsUpdate = geo.getAttribute("cara").needsUpdate = true;
    },
  };
}
