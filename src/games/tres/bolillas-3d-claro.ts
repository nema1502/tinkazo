import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from "three";
import { BOLILLA_R, RAYA, bordeDe, fondoDelHoyo, suave } from "../pixi/bolillas-tierra";
import { K, RUIDO_GLSL, esFina, type Luces } from "./bolillas-3d-luces";
import { BANCO, lomaEn, type Claro as Forma, type Toma } from "./bolillas-3d-mira";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { geoMata } from "./toborochi-3d-piezas";

/**
 * El claro: tierra colorada bajo un molle enorme, a media tarde, en un valle con cerros de colores. El árbol es sombra y marco, con el tronco
 * a un costado y la copa afuera del cuadro. Lo que importa es el hoyo con su luz.
 *
 * Todo lo que cambia (el sol que baja, la luz del golpe, el hoyo que se achica) son números: nada se arma en el medio del juego. Se mueven
 * las hojas con sus sombras, el pasto y las nubes, y nada más.
 */

interface Hora {
  cenit: number;
  alto: number;
  bajo: number;
  sol: number;
  luz: number;
  luzFuerza: number;
  cielo: number;
  suelo: number;
  cieloFuerza: number;
  nube: number;
  sombraNube: number;
}
/** El claro al empezar y en el último tiro, con el tema claro y con el oscuro. */
const HORAS: Record<"claro" | "oscuro", readonly [Hora, Hora]> = {
  claro: [
    { cenit: 0x2a7fdc, alto: 0x6cbcf2, bajo: 0xd4eefa, sol: 0xfff0c0, luz: 0xfff0d2, luzFuerza: 2.5, cielo: 0xdcefff, suelo: 0xe0a07c, cieloFuerza: 1.55, nube: 0xffffff, sombraNube: 0xb9cfe6 },
    { cenit: 0x3f7fce, alto: 0x9cc4e6, bajo: 0xffdca6, sol: 0xffdc96, luz: 0xffcf8e, luzFuerza: 2.6, cielo: 0xe6e0ee, suelo: 0xe09a70, cieloFuerza: 1.35, nube: 0xfff1da, sombraNube: 0xd9a99c },
  ],
  oscuro: [
    { cenit: 0x34509e, alto: 0x8c86c8, bajo: 0xffc48c, sol: 0xffd48c, luz: 0xffcc92, luzFuerza: 2.3, cielo: 0xcfc6f2, suelo: 0xd98f6e, cieloFuerza: 1.25, nube: 0xffe2c8, sombraNube: 0xb987ac },
    { cenit: 0x25285f, alto: 0x7c4f94, bajo: 0xff9660, sol: 0xffbe6a, luz: 0xffa868, luzFuerza: 2.1, cielo: 0xb8a8e4, suelo: 0xc97a66, cieloFuerza: 1.1, nube: 0xffb08c, sombraNube: 0x8a4f86 },
  ],
};

const CIELO_FRAGMENTO = /* glsl */ `
varying vec3 vRumbo;
uniform vec3 uCenit, uAlto, uBajo, uSol, uNube, uNubeS;
uniform float uHora, uMide, uBaja, uGolpe, uSombra;
${RUIDO_GLSL}
/** Una fila de cerros: cuánto sube en cada rumbo. */
float fila( float a, float n, float base, float sube ) { return base + sube * ( .62 * ruido( vec2( a * 2.3 + n * 7.1, n ) ) + .28 * ruido( vec2( a * 6.1 + n * 3.7, n + 4. ) ) + .1 * ruido( vec2( a * 19., n + 9. ) ) ); }
void main() {
  vec3 d = normalize( vRumbo );
  // El claro está en una ladera y se mira un poco para abajo: el valle empieza donde termina la loma.
  float a = atan( d.x, - d.z ) / uMide, y = ( d.y + uBaja ) / uMide;
  vec3 c = mix( uBajo, uAlto, smoothstep( 0., .24, y ) );
  c = mix( c, uCenit, smoothstep( .16, .62, y ) );
  // Las nubes: gordas, de copos redondos, chatas abajo y con la panza en sombra.
  for ( int i = 0; i < 6; i ++ ) {
    float n = float( i ), lado = ( azar( vec2( n, 3. ) ) - .5 ), tam = .1 + .075 * azar( vec2( n, 5. ) );
    vec2 q = vec2( a - ( ( n - 2.5 ) * .8 + lado * .4 + uHora * .0024 ), y - ( .24 + .13 * azar( vec2( n, 8. ) ) ) ) / tam;
    if ( abs( q.x ) > 3. || abs( q.y ) > 2. ) continue;
    float f = -1.;
    for ( int j = 0; j < 5; j ++ ) {
      float m = float( j ), r = .62 + .5 * azar( vec2( n * 5. + m, 2. ) ) - .2 * abs( m - 2. );
      f = max( f, 1. - length( ( q - vec2( ( m - 2. ) * .72, r * .52 + .12 * azar( vec2( m, n ) ) ) ) * vec2( 1., 1.12 ) ) / r );
    }
    f += .1 * ( ruido( q * 3.4 ) - .5 );
    float hay = smoothstep( .0, .07, f ) * smoothstep( -.12, .02, q.y );
    vec3 nube = mix( uNubeS, uNube, smoothstep( -.05, .75, q.y + .35 * f - .12 * q.x ) );
    c = mix( c, nube, hay * .96 );
  }
  // Los cerros de colores: los de atrás azules, los del medio con sus franjas, y los de adelante con el verde del valle.
  float h0 = fila( a, 1., .13, .19 ), h1 = fila( a, 2., .03, .25 ), h2 = fila( a, 3., -.02, .17 );
  vec3 bruma = mix( uBajo, uAlto, .35 );
  c = mix( mix( bruma, vec3( .15, .19, .44 ), .6 ), c, smoothstep( h0 - .001, h0 + .0016, y ) );
  if ( y < h1 + .002 ) {
    float cae = ruido( vec2( a * 34., y * 22. ) ), t = ( y / max( h1, .001 ) ) * 4.6 + 1.5 * ruido( vec2( a * 5., 2. ) ) + .5 * cae, k = fract( t ), j = mod( floor( t ), 5. );
    vec3 u = j < 1. ? vec3( .43, .08, .03 ) : j < 2. ? vec3( .69, .25, .08 ) : j < 3. ? vec3( .3, .05, .1 ) : j < 4. ? vec3( .74, .43, .16 ) : vec3( .27, .25, .08 );
    vec3 v = j < 1. ? vec3( .69, .25, .08 ) : j < 2. ? vec3( .3, .05, .1 ) : j < 3. ? vec3( .74, .43, .16 ) : j < 4. ? vec3( .27, .25, .08 ) : vec3( .43, .08, .03 );
    vec3 roca = mix( u, v, smoothstep( .72, 1., k ) ) * ( .82 + .34 * cae );
    // La cara que mira al sol, más clara.
    roca *= .86 + .3 * smoothstep( -.03, .03, h1 - fila( a - .05, 2., .03, .25 ) );
    c = mix( mix( roca, bruma, .26 ) * mix( vec3( 1. ), uSol, .3 ), c, smoothstep( h1 - .001, h1 + .0014, y ) );
  }
  if ( y < h2 + .002 ) {
    float mata = ruido( vec2( a * 70., y * 130. ) );
    vec3 verde = mix( vec3( .07, .14, .035 ), vec3( .25, .34, .07 ), mata );
    c = mix( mix( verde, bruma, .14 ) * mix( vec3( 1. ), uSol, .3 ), c, smoothstep( h2 - .001, h2 + .0014, y ) );
  }
  c *= 1. - .3 * uSombra * ( 1. - uGolpe );
  gl_FragColor = vec4( c, 1. );
  #include <colorspace_fragment>
}`;

const PISO_COMUN = /* glsl */ `
varying vec3 vMundo;
uniform vec4 uClaro;
uniform vec3 uSol;
uniform float uHoyo, uEsHoyo, uHora, uSombra, uGolpe, uFina, uFoco, uTiraR;
${RUIDO_GLSL}
/** Cuánto sol pasa entre las hojas en un lugar: manchas redondas que se corren despacio con el viento. */
float entreLasHojas( vec2 p ) {
  vec2 q = p + vec2( .05 * sin( uHora * .7 + p.y * 2. ), .035 * sin( uHora * .9 + p.x * 2.4 ) );
  // Muchas manchitas de sol en la sombra de la copa, que es más cerrada del lado del tronco.
  float n = .45 * ruido( q * 2.1 + 11. ) + .3 * ruido( q * 5.7 + 3. ) + .25 * ruido( q * 12.5 + 8. );
  return smoothstep( .43, .55, n + .05 * clamp( p.x, -2., 2. ) );
}
#include <common>`;

const PISO_COLOR = /* glsl */ `
vec2 lugar = vMundo.xz / ${K.toFixed(1)};
float radio = length( lugar ), alto = vMundo.y / ${K.toFixed(1)}, fino = length( fwidth( lugar ) );
if ( uEsHoyo < .5 && radio < uHoyo * 1.66 ) discard;
float verde = 0.;
{
  float grande = ruido( lugar * 1.1 + 5. ), chico = ruido( lugar * 7. ), grano = uFina > .5 ? ruido( lugar * 60. ) * ( 1. - smoothstep( .004, .02, fino ) ) : .5;
  // La tierra colorada: más clara donde se pisa, con piedritas y terrones.
  vec3 tierra = mix( vec3( .3, .062, .022 ), vec3( .56, .135, .05 ), .25 + .5 * grande + .25 * chico );
  tierra = mix( tierra, vec3( .7, .235, .1 ), .55 * smoothstep( 1.4, .2, radio ) );
  tierra *= .9 + .2 * grano;
  // Piedritas: una cada tanto, redondas y con su sombra.
  vec2 casa = floor( lugar * 9. ), c0 = ( casa + .25 + .5 * vec2( azar( casa ), azar( casa + 17. ) ) ) / 9.;
  float mide = .006 + .012 * azar( casa + 5. ), hay = step( .8, azar( casa + 41. ) ) * step( uHoyo * 2.2, radio ), cerca = length( ( lugar - c0 ) * vec2( 1., 1.25 ) );
  tierra *= 1. - .5 * hay * smoothstep( mide * 1.7, mide, length( lugar - c0 - vec2( .5, -.3 ) * mide ) );
  tierra = mix( tierra, vec3( .62, .33, .2 ) * ( .8 + .35 * azar( casa + 9. ) ), hay * smoothstep( mide + fino, mide - fino, cerca ) );
  // El surco de la raya: un trazo hundido en la tierra, con la orilla levantada.
  vec2 rumbo = lugar / max( radio, .001 );
  float baila = .012 * ( ruido( lugar * 9. ) - .5 ), d = radio - uTiraR - baila, va = smoothstep( ${Math.cos(RAYA.abre + 0.05).toFixed(4)}, ${Math.cos(RAYA.abre - 0.05).toFixed(4)}, dot( rumbo, vec2( ${Math.cos(RAYA.medio).toFixed(4)}, ${Math.sin(RAYA.medio).toFixed(4)} ) ) );
  tierra = mix( tierra, vec3( .09, .016, .006 ), va * ( 1. - smoothstep( .014, .026 + fino, abs( d ) ) ) * .92 );
  tierra = mix( tierra, vec3( .8, .37, .18 ), va * ( 1. - smoothstep( .006, .016 + fino, abs( abs( d ) - .036 ) ) ) * .55 );
  // El pasto entra por los bordes, a mechones.
  vec2 e = lugar - vec2( ( uClaro.x + uClaro.y ) * .5, ( uClaro.z + uClaro.w ) * .5 );
  e /= vec2( uClaro.y - uClaro.x, uClaro.w - uClaro.z ) * .5;
  float borde = pow( pow( abs( e.x ), 2.6 ) + pow( abs( e.y ), 2.6 ), .3846 ) + .2 * ( ruido( lugar * 3.1 + 7. ) - .5 ) + .1 * ( ruido( lugar * 11. ) - .5 );
  verde = smoothstep( .95, 1.08, borde );
  float hebra = ruido( vec2( lugar.x * 26., lugar.y * 9. ) );
  vec3 pasto = mix( vec3( .06, .14, .015 ), vec3( .26, .4, .05 ), .15 + .45 * grande + .4 * hebra );
  pasto = mix( pasto, vec3( .5, .38, .08 ), .35 * smoothstep( .55, .8, ruido( lugar * .9 + 20. ) ) );
  vec3 piso = mix( tierra, pasto, verde );
  if ( uEsHoyo > .5 ) {
    // El cuenco: la tierra húmeda de abajo, más oscura cuanto más hondo.
    float hondo = smoothstep( 0., -.075, alto );
    piso = mix( piso * 1.06, vec3( .13, .023, .009 ) * ( .85 + .3 * chico ), .85 * hondo );
    piso = mix( piso, vec3( .8, .33, .15 ), .55 * smoothstep( .004, .012, alto ) );
  }
  diffuseColor.rgb = piso;
}`;

const PISO_LUZ = /* glsl */ `
{
  float hojas = entreLasHojas( lugar );
  // Encima del hoyo el sol entra siempre: es lo que hay que mirar.
  float foco = exp( - radio * radio / .3 ), tapa = ( 1. - hojas ) * ( 1. - .92 * foco ) * ( 1. - .5 * uGolpe );
  outgoingLight *= mix( vec3( 1. ), vec3( .5, .46, .62 ), tapa * .85 );
  outgoingLight += diffuseColor.rgb * uSol * ( .16 * hojas + ( .3 + .32 * uFoco ) * foco );
  // En el último tiro lo de alrededor se apaga un poco y queda el hoyo.
  outgoingLight *= mix( vec3( 1. ), vec3( .52, .44, .62 ), uSombra * ( 1. - uGolpe ) * smoothstep( .35, 1.5, radio ) );
  // Con el golpe la luz sale del hoyo.
  float anillo = exp( - pow( ( radio - 2.6 * uGolpe ) * 3.4, 2. ) ) * uGolpe * ( 1. - uGolpe );
  outgoingLight = mix( outgoingLight, vec3( 1., .86, .52 ), clamp( uGolpe * exp( - radio * 2.1 ) * .8 + 1.9 * anillo, 0., .92 ) );
}
#include <opaque_fragment>`;

const HOJA_VERTICE = /* glsl */ `
attribute vec3 tono;
attribute float sube;
varying vec3 vC;
uniform float uHora, uMece;
uniform vec3 uSol;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4( position, 1. );
  float f = uHora * 1.5 + w.x * .07 + w.z * .05;
  w.x += sube * uMece * ( sin( f ) + .4 * sin( f * 2.3 + 1. ) );
  w.z += sube * uMece * .5 * cos( f * .8 );
  vC = tono * mix( vec3( .72, .76, .84 ), uSol * 1.12, clamp( .3 + .7 * color.r, 0., 1. ) ) * ( .62 + .5 * color.g );
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HOJA_FRAGMENTO = /* glsl */ `
varying vec3 vC;
uniform float uSombra, uGolpe;
void main() {
  gl_FragColor = vec4( vC * ( 1. - .35 * uSombra * ( 1. - uGolpe ) ), 1. );
  #include <colorspace_fragment>
}`;

/** Lo que la vista le dice al lugar en cada cuadro. */
export interface EstadoDelClaro {
  hora: number;
  baja: number;
  /** Cuánto se apaga lo de alrededor en el último tiro. */
  cerca: number;
  golpe: number;
  /** El radio del hoyo, y el de la bolilla que entra: el fondo es de su medida. */
  hoyo: number;
  r: number;
  /** Cuánto se enciende el hoyo al empezar, de 0 a 1. */
  foco: number;
  /** Cuánto falta para que la cámara termine de bajar entre las hojas, de 1 a 0. */
  entra: number;
  /** Cuánto se corre la imagen para abajo en esta toma, en partes del alto. */
  corre: number;
}
export interface Claro extends Luces {
  cuadro(e: EstadoDelClaro, camara: readonly [number, number, number], mira: readonly [number, number, number]): void;
  /** Con otra pantalla o con otra gente: por dónde va el pasto, cuánto mide el banco, y de dónde cuelgan las hojas de adelante. */
  acomodar(forma: Forma, toma: Toma, p: { w: number; h: number; top: number }): void;
}

/** Piezas de un solo color que van juntas en una malla. */
interface Pieza {
  geo: BufferGeometry;
  m: Matrix4;
  color: number;
  /** Cuánto cambia el color de una cara a otra. */
  varia?: number;
}
function soldar(piezas: readonly Pieza[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], v = new Vector3(), c = new Color();
  piezas.forEach(({ geo, m, color, varia = 0 }, k) => {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.getAttribute("position"), n = g.getAttribute("normal"), propio = g.getAttribute("color");
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).transformDirection(m);
      nor.push(v.x, v.y, v.z);
      c.setHex(color).multiplyScalar((1 - varia / 2 + varia * hash(Math.floor(i / 3), 500 + k)) * (propio ? propio.getX(i) : 1));
      col.push(c.r, c.g, c.b);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** Un tronco o una rama: un tubo por esos puntos, con su radio en cada uno, abollado y con la corteza surcada. */
function madera(puntos: readonly (readonly [x: number, y: number, z: number, r: number])[], lados: number, semilla: number): BufferGeometry {
  const pos: number[] = [], idx: number[] = [], col: number[] = [];
  puntos.forEach(([x, y, z, r], i) => {
    const a = puntos[Math.max(0, i - 1)] as (typeof puntos)[number], b = puntos[Math.min(puntos.length - 1, i + 1)] as (typeof puntos)[number], t = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new Vector3(0, 0, 1).cross(t).normalize(), v = new Vector3().crossVectors(t, u);
    for (let k = 0; k < lados; k++) {
      const g = (k / lados) * Math.PI * 2, surco = 1 + (k % 2 ? 0.1 : -0.08) + 0.16 * (hash(k * 17 + i, semilla) - 0.5);
      pos.push(x + (u.x * Math.cos(g) + v.x * Math.sin(g)) * r * surco, y + (u.y * Math.cos(g) + v.y * Math.sin(g)) * r * surco, z + (u.z * Math.cos(g) + v.z * Math.sin(g)) * r * surco);
      const luz = k % 2 ? 1.1 : 0.72;
      col.push(luz, luz, luz);
      if (i < puntos.length - 1) {
        const A = i * lados + k, B = i * lados + ((k + 1) % lados);
        idx.push(A, B, A + lados, B, B + lados, A + lados);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Por dónde va el tronco del molle, atrás a la izquierda: grueso, torcido y con las raíces afuera. */
const TRONCO = { x: -2.35, z: -2.35 } as const;
function arbol(): BufferGeometry {
  const { x, z } = TRONCO, y = lomaEn(z), quieta = new Matrix4(), corteza = 0x8a5a40, piezas: Pieza[] = [];
  const pieza = (puntos: Parameters<typeof madera>[0], lados: number, s: number): void => void piezas.push({ geo: madera(puntos, lados, s), m: quieta, color: corteza, varia: 0.16 });
  pieza([[x - 0.02, y - 0.2, z, 0.62], [x, y + 0.06, z, 0.46], [x + 0.03, y + 0.3, z, 0.36], [x + 0.1, y + 0.62, z + 0.02, 0.33], [x + 0.08, y + 0.95, z + 0.05, 0.35], [x - 0.02, y + 1.3, z + 0.05, 0.3], [x - 0.06, y + 1.75, z, 0.24], [x, y + 2.6, z, 0.2]], 14, 1);
  // Las raíces.
  for (const [i, a] of [0.3, 1.25, 2.3, 3.4, 5.4].entries()) {
    const c = Math.cos(a), s = Math.sin(a), l = 0.62 + 0.4 * hash(i, 510);
    pieza([[x + c * 0.2, y + 0.24, z + s * 0.2, 0.17], [x + c * 0.48, y + 0.07, z + s * 0.48, 0.12], [x + c * (0.4 + l * 0.6), y + 0.01, z + s * (0.4 + l * 0.6) + 0.05, 0.075], [x + c * (0.5 + l), y - 0.06, z + s * (0.5 + l), 0.03]], 7, 11 + i);
  }
  // Las ramas gruesas cruzan por arriba y se van del cuadro.
  pieza([[x + 0.06, y + 0.98, z + 0.05, 0.24], [x + 0.55, y + 1.42, z + 0.1, 0.19], [x + 1.25, y + 1.72, z + 0.1, 0.15], [x + 2.2, y + 1.98, z, 0.12], [x + 3.6, y + 2.3, z - 0.1, 0.07]], 9, 21);
  pieza([[x - 0.02, y + 1.25, z, 0.2], [x - 0.6, y + 1.62, z + 0.1, 0.15], [x - 1.5, y + 1.95, z + 0.1, 0.1], [x - 2.6, y + 2.2, z, 0.05]], 8, 22);
  // Unas piedras, al borde del claro.
  const roca = new IcosahedronGeometry(1, 1);
  for (const [i, [px, pz, t]] of ([[-1.95, -1.35, 0.13], [-2.25, -1.2, 0.08], [2.35, -1.6, 0.16], [2.62, -1.45, 0.09], [-2.7, 0.75, 0.12]] as const).entries()) piezas.push({ geo: roca, m: new Matrix4().makeRotationY(i * 1.7).premultiply(new Matrix4().makeScale(t * 1.3, t * 0.8, t)).premultiply(new Matrix4().makeTranslation(px, lomaEn(pz) + 0.02, pz)), color: [0xb98a78, 0xa9786a, 0xc49c86][i % 3] as number, varia: 0.2 });
  const g = soldar(piezas);
  for (const x2 of piezas) x2.geo.dispose();
  return g;
}

/** El banco: un tronco caído, de largo 1, que se estira a lo que ocupa la gente. Con sus dos cortes a la vista. */
function banco(): BufferGeometry {
  const tubo = new CylinderGeometry(1, 1, 1, 14, 6, true).rotateZ(Math.PI / 2), corte = new CircleGeometry(1, 14), p = tubo.getAttribute("position"), luz: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const a = Math.round((Math.atan2(p.getZ(i), p.getY(i)) / (2 * Math.PI)) * 14);
    luz.push(...(a % 2 ? [1.12, 1.12, 1.12] : [0.76, 0.76, 0.76]));
  }
  tubo.setAttribute("color", new BufferAttribute(new Float32Array(luz), 3));
  const nada = new Matrix4(), g = soldar([
    { geo: tubo, m: nada, color: 0xa9724e, varia: 0.14 },
    ...[1, -1].flatMap((lado): Pieza[] => [
      { geo: corte, m: new Matrix4().makeRotationY((lado * Math.PI) / 2).premultiply(new Matrix4().makeTranslation(lado * 0.5, 0, 0)), color: 0xe3b27c },
      { geo: corte, m: new Matrix4().makeRotationY((lado * Math.PI) / 2).premultiply(new Matrix4().makeScale(1, 0.62, 0.62)).premultiply(new Matrix4().makeTranslation(lado * 0.502, 0, 0)), color: 0xc98f5e },
      { geo: corte, m: new Matrix4().makeRotationY((lado * Math.PI) / 2).premultiply(new Matrix4().makeScale(1, 0.28, 0.28)).premultiply(new Matrix4().makeTranslation(lado * 0.504, 0, 0)), color: 0xe3b27c },
    ]),
  ]);
  tubo.dispose();
  corte.dispose();
  return g;
}

/** Una rama del molle que cuelga, de largo 1: el nervio y sus hojitas finas de a pares, que se achican hacia la punta. */
function geoColgante(pares = 11): BufferGeometry {
  const pos: number[] = [], sube: number[] = [], col: number[] = [];
  const cara = (xs: readonly (readonly [number, number, number])[], y: number, sol: number, tono: number): void => xs.forEach((p) => {
    pos.push(...p);
    // Se mece más cuanto más abajo.
    sube.push(-y);
    col.push(sol, tono, 0);
  });
  cara([[-0.006, 0, 0], [0.006, 0, 0], [0.002, -1, 0]], -0.5, 0.2, 0.4);
  for (let i = 0; i < pares; i++) {
    const y = -0.06 - (0.92 * i) / pares, l = 0.17 * (1 - 0.45 * (i / pares)), w = 0.026;
    for (const s of [1, -1]) cara([[0, y, 0], [s * l * 0.45, y - l * 0.32 + w, 0.02], [s * l, y - l * 0.75, 0], [0, y, 0], [s * l, y - l * 0.75, 0], [s * l * 0.42, y - l * 0.52 - w, 0.01]], y, s > 0 ? 0.95 : 0.35, 0.55 + 0.45 * hash(i, 520 + s));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("sube", new BufferAttribute(new Float32Array(sube), 1));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}
/** Un montón de hojas: una bola abollada, más clara arriba. */
function geoMonton(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 2), p = g.getAttribute("position"), sube: number[] = [], col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.22 * hash(Math.round(x * 40) * 131 + Math.round(y * 40), Math.round(z * 40)), cara = hash(Math.floor(i / 3), 575);
    p.setXYZ(i, x * k, y * k, z * k);
    sube.push(0.25);
    col.push(Math.max(0, 0.3 + 0.6 * y) * (0.7 + 0.5 * cara), 0.35 + 0.5 * cara, 0);
  }
  g.setAttribute("sube", new BufferAttribute(new Float32Array(sube), 1));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}
function geoPasto(): BufferGeometry {
  const g = geoMata(), p = g.getAttribute("position"), sube: number[] = [], col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    sube.push(0.35 * p.getY(i));
    col.push(0.35 + 0.6 * p.getY(i), 0.35 + 0.65 * p.getY(i), 0);
  }
  g.setAttribute("sube", new BufferAttribute(new Float32Array(sube), 1));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}

const COPA = 150, BOLAS = 34, CUELGAN = 46, MATAS = 760;
const VERDES = [0x6f9a3c, 0x5c8a38, 0x88a848, 0x4d7a38], MONTES = [0x557f36, 0x4a7232, 0x638f3c], PASTOS = [0x7c9c38, 0x678a30, 0xa3a544, 0x587a2c];

/** Dónde termina la loma, y a qué altura. */
const CRESTA = [-3.5, lomaEn(-3.5)] as const;

export function armarClaro(motor: Motor3D, tema: "claro" | "oscuro", mundo: Group): Claro {
  const B = motor.basura, [antes, despues] = HORAS[tema], c1 = new Color(), c2 = new Color(), haciaElSol = new Vector3(-0.62, 0.46, -0.52).normalize();
  const comunes = {
    uCenit: { value: new Color() }, uAlto: { value: new Color() }, uBajo: { value: new Color() }, uSol: { value: new Color() }, uNube: { value: new Color() }, uNubeS: { value: new Color() },
    uSombra: { value: 0 }, uGolpe: { value: 0 }, uHora: { value: 0 }, uFina: { value: 0 },
  };
  const afinar = (): void => void (comunes.uFina.value = esFina(motor.ajustes.nivel) ? 1 : 0), uMide = { value: 1 }, uBaja = { value: 0 };
  afinar();
  motor.alCambiarNivel(afinar);

  /* -------- el cielo y los cerros */
  const cielo = new Mesh(B.add(new SphereGeometry(1800, 24, 16)), B.add(new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { ...comunes, uMide, uBaja },
    vertexShader: "varying vec3 vRumbo; void main() { vRumbo = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }",
    fragmentShader: CIELO_FRAGMENTO,
  })));
  // Al final de lo que no es transparente: lo que tapa el árbol no se pinta dos veces.
  cielo.renderOrder = 9;
  cielo.frustumCulled = false;
  motor.escena.add(cielo);
  const niebla = new Fog(0xffffff, 95, 330);
  motor.escena.fog = niebla;

  /* -------- la tierra */
  const uClaro = { value: new Vector4(-2.3, 1.2, -1.5, 1.6) }, uHoyo = { value: 0.13 }, uFoco = { value: 0 }, uTiraR = { value: RAYA.r };
  const deTierra = (esHoyo: number): MeshLambertMaterial => {
    const m = B.add(new MeshLambertMaterial({ color: 0xffffff }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, comunes, { uClaro, uHoyo, uFoco, uTiraR, uEsHoyo: { value: esHoyo } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "varying vec3 vMundo;\n#include <common>").replace("#include <begin_vertex>", "#include <begin_vertex>\nvMundo = ( modelMatrix * vec4( position, 1. ) ).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", PISO_COMUN).replace("#include <color_fragment>", PISO_COLOR).replace("#include <opaque_fragment>", PISO_LUZ);
    };
    m.customProgramCacheKey = () => "claro";
    return m;
  };
  const NX = 44, NZ = 46, plano = B.add(new PlaneGeometry(1, 1, NX, NZ)), pp = plano.getAttribute("position");
  // Los renglones, más juntos cerca del claro y en la loma.
  for (let i = 0; i < pp.count; i++) {
    const u = pp.getX(i) * 2, v = pp.getY(i) + 0.5, x = Math.sign(u) * (3.4 * Math.abs(u) + 26 * Math.abs(u) ** 5), z = v < 0.72 ? 6 - (v / 0.72) * 10 : -4 - 26 * ((v - 0.72) / 0.28) ** 1.6;
    pp.setXYZ(i, x, lomaEn(z), z);
  }
  plano.computeVertexNormals();
  const piso = new Mesh(plano, deTierra(0));
  piso.receiveShadow = true;
  piso.frustumCulled = false;
  mundo.add(piso);

  /* -------- el hoyo: un cuenco redondeado con el borde de tierra levantado. Se achica a la vista */
  const ANILLOS = 18, GAJOS = 56, geoHoyo = B.add(new BufferGeometry()), deHoyo = new BufferAttribute(new Float32Array((ANILLOS + 1) * GAJOS * 3), 3), idx: number[] = [];
  for (let i = 0; i < ANILLOS; i++) for (let k = 0; k < GAJOS; k++) {
    const a = i * GAJOS + k, b = i * GAJOS + ((k + 1) % GAJOS);
    idx.push(a, b, a + GAJOS, b, b + GAJOS, a + GAJOS);
  }
  geoHoyo.setAttribute("position", deHoyo);
  geoHoyo.setIndex(idx);
  const cuenco = new Mesh(geoHoyo, deTierra(1));
  cuenco.material.side = DoubleSide;
  cuenco.receiveShadow = true;
  cuenco.frustumCulled = false;
  mundo.add(cuenco);
  /** Cuánto bajan las hojas de adelante al empezar, cuando la cámara pasa entre ellas. */
  let sale = 1, corrida = 0;
  let conHoyo = "";
  const cavar = (hoyo: number, r: number): void => {
    const cual = `${hoyo.toFixed(4)} ${r.toFixed(4)}`;
    if (cual === conHoyo) return;
    conHoyo = cual;
    for (let i = 0; i <= ANILLOS; i++) {
      // Más anillos en la pared y en el borde, que es lo redondo.
      const u = i / ANILLOS, d = hoyo * (u < 0.15 ? u * 2 : 0.3 + ((u - 0.15) / 0.85) * 1.42), y = perfilDelHoyo(d, hoyo, r);
      for (let k = 0; k < GAJOS; k++) {
        const a = (k / GAJOS) * Math.PI * 2;
        deHoyo.setXYZ(i * GAJOS + k, d * Math.cos(a), y, d * Math.sin(a));
      }
    }
    deHoyo.needsUpdate = true;
    geoHoyo.computeVertexNormals();
  };
  cavar(1.5 * BOLILLA_R, BOLILLA_R);

  /* -------- el árbol, las piedras y el banco */
  const deMadera = B.add(new MeshLambertMaterial({ vertexColors: true })), elArbol = new Mesh(B.add(arbol()), deMadera), elBanco = new Mesh(B.add(banco()), deMadera);
  for (const x of [elArbol, elBanco]) {
    x.castShadow = x.receiveShadow = true;
    mundo.add(x);
  }

  /* -------- las hojas y el pasto: el mismo programa, y se mecen en la placa */
  const uMece = { value: 0.32 }, deHojas = B.add(new ShaderMaterial({ uniforms: { ...comunes, uMece }, vertexColors: true, side: DoubleSide, vertexShader: HOJA_VERTICE, fragmentShader: HOJA_FRAGMENTO }));
  const m = new Matrix4(), pos = new Vector3(), q = new Quaternion(), giro = new Quaternion(), escala = new Vector3(), Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);
  const muchas = (geo: BufferGeometry, cuantas: number, tonos: readonly number[]): InstancedMesh => {
    const im = new InstancedMesh(B.add(geo), deHojas, cuantas), tono = new Float32Array(cuantas * 3);
    for (let i = 0; i < cuantas; i++) c1.setHex(tonos[Math.floor(hash(i, 530) * tonos.length)] as number).multiplyScalar(0.82 + 0.3 * hash(i, 531)).toArray(tono, i * 3);
    geo.setAttribute("tono", new InstancedBufferAttribute(tono, 3));
    im.frustumCulled = false;
    B.add({ dispose: () => im.dispose() });
    mundo.add(im);
    return im;
  };
  const cuelgan = muchas(geoColgante(), COPA, VERDES), marco = muchas(geoColgante(), CUELGAN, VERDES), pasto = muchas(geoPasto(), MATAS, PASTOS);
  // La copa: arriba, montones de hojas que cierran el árbol, y de ellos y de las ramas gruesas cuelga lo demás. En el juego queda afuera del
  // cuadro, y se ve cuando la cámara se aleja con quien ganó.
  const montones = muchas(geoMonton(), BOLAS, MONTES);
  for (let i = 0; i < BOLAS; i++) {
    const u = (i + hash(i, 570)) / BOLAS, x = TRONCO.x - 2.7 + 6.4 * u, sube = 1 - ((u - 0.42) / 0.58) ** 2, t = 0.62 + 0.42 * hash(i, 571);
    montones.setMatrixAt(i, m.compose(pos.set(x, lomaEn(TRONCO.z) + 2.3 + 1.1 * Math.max(0, sube) * hash(i, 572) + 0.2 * Math.abs(x - TRONCO.x) * 0.4, TRONCO.z - 0.1 - 0.9 * hash(i, 573)), q.setFromAxisAngle(Y, 6.28 * hash(i, 574)), escala.set(t * 1.25, t * 0.72, t)));
  }
  for (let i = 0; i < COPA; i++) {
    const u = hash(i, 540), x = TRONCO.x - 2.4 + 6.2 * u, z = TRONCO.z + 0.45 - 0.9 * hash(i, 541), arriba = lomaEn(TRONCO.z) + 1.75 + 0.22 * Math.abs(x - TRONCO.x) + 0.5 * hash(i, 542);
    // Encima del claro cuelgan menos y más cortas, así se ve el cielo.
    const largo = (0.55 + 0.5 * hash(i, 543)) * (x > -1.1 ? 0.6 : 1);
    cuelgan.setMatrixAt(i, m.compose(pos.set(x, arriba, z), q.setFromAxisAngle(Y, 6.28 * hash(i, 544)), escala.setScalar(largo)));
  }
  const pequeno = (): void => void (pasto.count = motor.ajustes.nivel === "minima" ? Math.round(MATAS * 0.5) : MATAS);
  pequeno();
  motor.alCambiarNivel(pequeno);

  /* -------- la luz */
  const deArriba = new HemisphereLight(), sol = new DirectionalLight(), frente = new DirectionalLight(0xffffff, 0.5);
  motor.escena.add(sol, sol.target, deArriba, frente);
  frente.position.set(20, 30, 60);
  const sombras = (): void => {
    sol.castShadow = motor.ajustes.sombras === "mapa";
    if (!sol.castShadow) return void sol.shadow.map?.dispose();
    sol.shadow.mapSize.set(2048, 2048);
    Object.assign(sol.shadow.camera, { left: -36, right: 36, top: 30, bottom: -30, near: 1, far: 220 });
    sol.shadow.camera.updateProjectionMatrix();
    sol.shadow.bias = -0.0012;
    sol.shadow.normalBias = 0.05;
    sol.shadow.radius = 4;
  };
  sombras();
  motor.alCambiarNivel(sombras);
  sol.target.position.set(0, 0, -6);

  const entre = (sale: Color, a: number, b: number, k: number): Color => sale.copy(c1.setHex(a)).lerp(c2.setHex(b), k);
  return {
    haciaElSol, comunes,
    acomodar(forma, toma, p) {
      uClaro.value.set(forma.x0, forma.x1, forma.z0, forma.z1);
      // El cielo mide lo que queda entre la loma y la barra de arriba: en cualquier pantalla entran los cerros y las nubes.
      const sube = Math.atan2(toma.mira[1] - toma.pos[1], Math.hypot(toma.mira[2] - toma.pos[2])) + Math.atan(((p.h / 2 - p.top + toma.cy) / (p.h / 2)) * Math.tan(toma.fov / 2)), cresta = Math.atan2(CRESTA[1] - toma.pos[1], toma.pos[2] - CRESTA[0]);
      uMide.value = Math.min(0.62, Math.max(0.2, (sube - cresta) / 0.46));
      const r = 0.155;
      elBanco.position.set(forma.banco.x, BANCO.alto - r, BANCO.z);
      elBanco.scale.set(forma.banco.largo, r, r);
      for (const x of [elArbol, cuelgan, montones]) x.position.set(forma.arbol.x, lomaEn(TRONCO.z + forma.arbol.z) - lomaEn(TRONCO.z), forma.arbol.z);
      // Los mechones, por fuera del claro: más juntos en la orilla.
      const mx = (forma.x0 + forma.x1) / 2, mz = (forma.z0 + forma.z1) / 2, ax = (forma.x1 - forma.x0) / 2, az = (forma.z1 - forma.z0) / 2;
      for (let i = 0; i < MATAS; i++) {
        const a = 6.2832 * hash(i, 550), lejos = 1.0 + 1.9 * hash(i, 551) ** 1.7, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6) ** -0.3846, x = mx + c * k * ax * lejos, z = mz + s * k * az * lejos - (lejos > 1.6 ? 0.4 : 0);
        const mide = (0.07 + 0.09 * hash(i, 552)) * (lejos < 1.1 ? 0.8 : 1);
        pasto.setMatrixAt(i, m.compose(pos.set(x, lomaEn(z) - 0.006, z), q.setFromAxisAngle(Y, 6.28 * hash(i, 553)), escala.set(mide * 1.1, mide, mide * 1.1)));
      }
      pasto.instanceMatrix.needsUpdate = true;
      // Las de adelante cuelgan del borde de arriba de la pantalla, a los dos costados: son el marco, y van con la cámara.
      const alto = 2 * Math.tan(toma.fov / 2), l = Math.hypot(toma.pos[1] - toma.mira[1], toma.pos[2] - toma.mira[2]);
      for (let i = 0; i < CUELGAN; i++) {
        const lado = i % 2, u = hash(i, 560) ** 1.4, ancho = p.w < p.h ? 0.3 : 0.24, sx = lado ? 1.02 - ancho * u : -0.02 + ancho * u, d = l * (0.36 + 0.16 * hash(i, 561)), asoma = Math.max(0, toma.cy) / p.h + 0.05, mide = alto * d * (asoma + (p.w < p.h ? 0.6 : 1) * (0.1 + 0.16 * (1 - u) * (0.4 + 0.6 * hash(i, 562))));
        marco.setMatrixAt(i, m.compose(pos.set((sx - 0.5) * (p.w / p.h) * alto * d, (0.5 + asoma) * alto * d, -d), q.setFromAxisAngle(Y, 1.1 * (hash(i, 563) - 0.5)), escala.setScalar(mide)));
      }
      marco.instanceMatrix.needsUpdate = true;
      sale = 0.5 * alto * l * 0.44;
      corrida = toma.cy / p.h;
    },
    cuadro(e, camara, mira) {
      marco.position.set(camara[0] / K, camara[1] / K, camara[2] / K);
      marco.rotation.x = Math.atan2(mira[1] - camara[1], camara[2] - mira[2]);
      // La imagen se corre para arriba o para abajo en cada toma: las hojas de adelante la siguen, y su punta de arriba nunca se ve.
      marco.translateY(-sale * e.entra + (e.corre - corrida) * sale * 2);
      const k = suave(e.baja);
      entre(comunes.uCenit.value, antes.cenit, despues.cenit, k);
      entre(comunes.uAlto.value, antes.alto, despues.alto, k);
      entre(comunes.uBajo.value, antes.bajo, despues.bajo, k);
      entre(comunes.uSol.value, antes.sol, despues.sol, k);
      entre(comunes.uNube.value, antes.nube, despues.nube, k);
      entre(comunes.uNubeS.value, antes.sombraNube, despues.sombraNube, k);
      comunes.uSombra.value = 0.75 * e.cerca;
      comunes.uGolpe.value = e.golpe;
      comunes.uHora.value = e.hora;
      uFoco.value = Math.max(e.foco, e.cerca);
      uHoyo.value = e.hoyo;
      cavar(e.hoyo, e.r);
      // El sol viene de adelante a la izquierda, y baja: las sombras se alargan y las caras quedan siempre con luz.
      const alto = 0.86 - 0.42 * e.baja;
      sol.position.set(-0.72 * Math.cos(alto), Math.sin(alto), 0.69 * Math.cos(alto)).multiplyScalar(110).add(sol.target.position);
      entre(sol.color, antes.luz, despues.luz, k);
      const apaga = 1 - 0.3 * e.cerca * (1 - e.golpe);
      sol.intensity = (antes.luzFuerza + (despues.luzFuerza - antes.luzFuerza) * k) * apaga;
      entre(deArriba.color, antes.cielo, despues.cielo, k);
      entre(deArriba.groundColor, antes.suelo, despues.suelo, k);
      deArriba.intensity = (antes.cieloFuerza + (despues.cieloFuerza - antes.cieloFuerza) * k) * apaga;
      // Con el golpe, el oro es oro y no naranja.
      sol.color.lerp(c1.setHex(0xfff0d0), 0.6 * e.golpe);
      niebla.color.copy(comunes.uBajo.value).lerp(comunes.uAlto.value, 0.3);
      cielo.position.set(camara[0], camara[1], camara[2]);
      uBaja.value = Math.sin(Math.atan2(camara[1] - CRESTA[1] * K, camara[2] - CRESTA[0] * K)) + 0.004;
    },
  };
}

/** Lo que baja la tierra a `d` del centro de un hoyo de radio `hoyo` donde entra una bolilla de radio `r`: el fondo, la pared redondeada y el borde levantado. */
export function perfilDelHoyo(d: number, hoyo: number, r: number): number {
  return -fondoDelHoyo(r) * 1.03 * (1 - suave((d - (hoyo - 1.15 * r)) / (1.13 * r))) + bordeDe(d, hoyo);
}
