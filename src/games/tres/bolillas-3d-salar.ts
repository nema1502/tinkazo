import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight,
  IcosahedronGeometry, Matrix4, Mesh, MeshLambertMaterial, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4,
} from "three";
import { CIRCULO_R } from "../pixi/bolillas-plan";
import { suave, type P3 } from "./bolillas-3d-mira";
import type { Pose3D } from "./camara";
import { hash } from "./ids";
import type { Motor3D } from "./motor";

/**
 * El Salar de Uyuni: el cielo con el sol que baja, el Tunupa a la derecha, la isla Incahuasi con sus cactus a la izquierda, y el piso
 * de sal con sus hexágonos. Como se ve desde el borde del Salar una tarde de junio, con el sol de frente.
 *
 * El piso es un solo material desde el primer cuadro: la penumbra, el rayo y los vitrales de quienes ganan son números que cambian, así
 * que nada se arma en el golpe ni se nota antes. La luz de una canica tiñe la sal (`mix`) y no se suma: sumada se quema en el blanco.
 */

/** Si a este nivel le alcanza para lo fino: las nubes, el grano de la sal y las canicas bien redondas. */
export const esFina = (nivel: string): boolean => nivel === "alta" || nivel === "media";
/** Cuántas unidades del 3D mide una del círculo. */
export const K = 10;
/** De qué lado está el sol, en radianes desde el fondo: apenas a la izquierda. */
const RUMBO_SOL = -0.13;
const RUMBO_TUNUPA = 0.3;
const RUMBO_ISLA = -0.42;

interface Hora {
  cenit: number;
  medio: number;
  alto: number;
  bajo: number;
  sol: number;
  /** La luz del sol, la del cielo y la que devuelve la sal. */
  luz: number;
  luzFuerza: number;
  cielo: number;
  suelo: number;
  cieloFuerza: number;
  frente: number;
  frenteFuerza: number;
}
/** El Salar al empezar y con el sol en el horizonte, de día y al atardecer. */
const HORAS: Record<"claro" | "oscuro", readonly [Hora, Hora]> = {
  claro: [
    { cenit: 0x1f6fcb, medio: 0x4aa6e8, alto: 0x93d0f2, bajo: 0xffe2ac, sol: 0xfff0b4, luz: 0xfff0d0, luzFuerza: 1.9, cielo: 0xdcefff, suelo: 0xfff1dd, cieloFuerza: 1.5, frente: 0xfff4e6, frenteFuerza: 1.1 },
    { cenit: 0x3c55b4, medio: 0x9a80cc, alto: 0xf6a294, bajo: 0xffd08c, sol: 0xfff0b8, luz: 0xffc98a, luzFuerza: 1.9, cielo: 0xd9ccff, suelo: 0xffd9c0, cieloFuerza: 1.35, frente: 0xffe0d0, frenteFuerza: 1 },
  ],
  oscuro: [
    { cenit: 0x35408f, medio: 0x8b5fb4, alto: 0xf28f86, bajo: 0xffc684, sol: 0xfff0b0, luz: 0xffc489, luzFuerza: 2, cielo: 0xd2c4ff, suelo: 0xffcdb4, cieloFuerza: 1.2, frente: 0xffd9cc, frenteFuerza: 0.95 },
    { cenit: 0x181a4e, medio: 0x4d317f, alto: 0xc2498a, bajo: 0xff7d58, sol: 0xffd070, luz: 0xff9a70, luzFuerza: 1.7, cielo: 0xb7a2f2, suelo: 0xe79ab4, cieloFuerza: 1.1, frente: 0xf0bcd8, frenteFuerza: 0.85 },
  ],
};

export const RUIDO_GLSL = /* glsl */ `
float azar( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float ruido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3. - 2. * f );
  return mix( mix( azar( i ), azar( i + vec2( 1., 0. ) ), f.x ), mix( azar( i + vec2( 0., 1. ) ), azar( i + vec2( 1., 1. ) ), f.x ), f.y );
}`;

/**
 * El vitral que pinta una canica: doce rayos, sus anillos, un rombo de aguayo en cada vidrio y el plomo oscuro entre ellos. `q` es el
 * lugar desde su centro y `e`, lo que mide un anillo: del tercero en adelante cada uno es más ancho que el de antes, así el vitral
 * llega al horizonte con vidrios grandes y no hecho polvo. Devuelve el color del vidrio y, en `a`, cuánto hay de plomo.
 */
export const VITRAL_GLSL = /* glsl */ `
vec4 vitral( vec2 q, float e, vec3 a, vec3 b, vec3 c ) {
  float r = length( q ), fino = length( fwidth( q ) ), an = r < 3. * e ? r / e : 3. + log( r / ( 3. * e ) ) * 3.1, i = floor( an ), f = an - i, ancho = r < 3. * e ? e : r * .3226;
  float g = atan( q.y, q.x ) * 1.9098593 + .5 * mod( i, 2. ), j = floor( g ), h = g - j - .5;
  float d = abs( h ) * 2. + abs( f - .5 ) * 2.;
  float cual = mod( i + mod( j, 12. ), 3. ), otro = mod( cual + 1. + mod( i, 2. ), 3. );
  vec3 fuera = cual < .5 ? a : cual < 1.5 ? b : c, dentro = otro < .5 ? a : otro < 1.5 ? b : c;
  float rombo = 1. - smoothstep( .58, .62, d );
  vec3 color = mix( fuera, dentro, rombo );
  // El centro de cada rombo, más claro: por ahí pasa la luz.
  color = mix( color, vec3( 1. ), .34 * ( 1. - smoothstep( 0., .5, d ) ) );
  float w = .03 * ancho, x = min( min( ( .5 - abs( h ) ) * .5236 * r, min( f, 1. - f ) * ancho ), abs( d - .6 ) * .21 * ancho );
  float plomo = ( 1. - smoothstep( w, w + fino * 1.1 + .004 * ancho, x ) ) * smoothstep( .3, .06, fino / ancho );
  return vec4( mix( color, ( a * 2. + b + c ) / 4., smoothstep( .22, .7, fino / ancho ) ), plomo );
}`;

const COMUN = /* glsl */ `
uniform vec3 uCenit, uMedio, uAlto, uBajo, uSol, uRumbo;
uniform float uSombra, uGolpe, uHora, uHalo, uFina;
vec3 elCielo( vec3 d ) {
  float y = max( d.y, 0. );
  vec3 c = mix( uBajo, uAlto, smoothstep( 0., .11, y ) );
  c = mix( c, uMedio, smoothstep( .07, .34, y ) );
  c = mix( c, uCenit, smoothstep( .26, .85, y ) );
  float s = max( dot( d, uRumbo ), 0. );
  c += uSol * uHalo * ( .5 * pow( s, 28. ) + .22 * pow( s, 6. ) ) * ( 1. - .55 * uSombra );
  return mix( c, c * vec3( .56, .5, .82 ), uSombra * ( 1. - .65 * uGolpe ) );
}`;

const PISO_VERTICE = /* glsl */ `varying vec3 vMundo;
#include <common>`;

const PISO_FRAGMENTO = /* glsl */ `
varying vec3 vMundo;
uniform vec4 uRayo, uPozo;
uniform vec2 uHaciaElSol;
uniform vec4 uVit[ 3 ];
uniform vec3 uVitA[ 3 ], uVitB[ 3 ], uVitC[ 3 ];
uniform vec3 uTiza;
${COMUN}
${RUIDO_GLSL}
${VITRAL_GLSL}
/** Un punto del piso adentro de su hexágono, y cuánto le falta para el borde (0 en el borde, 0,5 en el medio). */
vec3 hexagono( vec2 p ) {
  const vec2 s = vec2( 1., 1.7320508 );
  vec2 a = p - s * ( floor( p / s ) + .5 ), b = p - s * ( floor( p / s - .5 ) + 1. );
  vec2 q = dot( a, a ) < dot( b, b ) ? a : b, m = abs( q );
  return vec3( q, .5 - max( m.x, dot( m, s * .5 ) ) );
}
#include <common>`;

/** El color de la sal, antes de la luz: hexágonos de bordes levantados, el círculo de tiza y su doble trazo. */
const PISO_COLOR = /* glsl */ `
vec2 lugar = vMundo.xz / ${K.toFixed(1)};
float lejos = length( cameraPosition - vMundo ), fino = length( fwidth( lugar ) );
float radio = length( lugar );
{
  vec2 torcido = lugar + .09 * vec2( ruido( lugar * 1.7 ), ruido( lugar * 1.7 + 40. ) );
  vec3 h = hexagono( torcido * 1.45 + 3. );
  float adentro = smoothstep( .9, 1.12, radio ), seVe = 1. - smoothstep( .1, .5, fino );
  float cordon = ( 1. - smoothstep( .012, .062 + fino, h.z ) ) * seVe * mix( .3, 1., adentro );
  float pendiente = dot( normalize( h.xy + 1e-4 ), uHaciaElSol );
  float grano = .5;
  if ( uFina > .5 ) grano = ruido( lugar * 46. ) * ( 1. - smoothstep( .004, .02, fino ) );
  float mancha = ruido( lugar * .55 + 9. ) * .6 + ruido( lugar * 2.3 ) * .4;
  vec3 sal = diffuseColor.rgb * ( .9 + .1 * mancha + .05 * grano );
  sal *= 1. - .16 * cordon * smoothstep( -.1, .9, pendiente );
  sal += .1 * cordon * smoothstep( .1, -.9, pendiente );
  // La tiza: el trazo del círculo, hecho a mano, y su eco.
  float a = atan( lugar.y, lugar.x ), baila = .006 * sin( a * 3. + 1.1 ) + .004 * sin( a * 7. + .4 );
  float polvo = .72 + .28 * smoothstep( .25, .6, ruido( lugar * 34. ) );
  float trazo = 1. - smoothstep( .015, .022 + fino, abs( radio - ${CIRCULO_R.toFixed(3)} - baila ) );
  float eco = 1. - smoothstep( .003, .009 + fino, abs( radio - 1.046 + baila ) );
  sal = mix( sal, uTiza, max( trazo * polvo, .45 * eco * polvo ) );
  diffuseColor.rgb = sal;
}`;

/** Lo que le pasa a la sal con la luz: el reflejo del cielo, la penumbra, el rayo y los vitrales de quienes ganan. */
const PISO_LUZ = /* glsl */ `
{
  vec3 vista = normalize( cameraPosition - vMundo ), rebota = normalize( vec3( -vista.x, vista.y, -vista.z ) );
  float roce = pow( 1. - max( vista.y, 0. ), 5. );
  vec3 cielo = elCielo( rebota );
  // La penumbra entra por los costados y se cierra: adentro del último pozo de sol todavía es de día.
  float pozo = 1. - smoothstep( uPozo.z * .82, uPozo.z * 1.1 + .03, length( lugar - uPozo.xy ) );
  float penumbra = uPozo.w * ( 1. - pozo );
  outgoingLight = mix( outgoingLight, outgoingLight * vec3( .44, .37, .74 ), penumbra );
  outgoingLight = mix( outgoingLight, outgoingLight * vec3( 1.2, 1.04, .82 ), pozo * uPozo.w );
  outgoingLight = mix( outgoingLight, cielo, .72 * roce );
  // El camino de luz que deja el sol en la sal.
  vec2 plano = normalize( vMundo.xz - cameraPosition.xz );
  float camino = exp( - pow( ( plano.x * uHaciaElSol.y - plano.y * uHaciaElSol.x ) * 7., 2. ) ) * step( 0., dot( plano, uHaciaElSol ) );
  outgoingLight += uSol * camino * ( .05 + .5 * roce ) * ( .7 + .3 * ruido( lugar * 7. ) ) * ( 1. - uSombra ) * smoothstep( 8., 40., lejos );
  // Los vitrales: el del primero abajo de todo, hasta el horizonte.
  for ( int i = 0; i < 3; i ++ ) {
    if ( uVit[ i ].w > .001 ) {
      vec2 q = lugar - uVit[ i ].xy;
      float r = length( q ), R = uVit[ i ].z, ancho = max( .05, R * .1 );
      if ( r < R ) {
        vec4 v = vitral( q, i == 0 ? .42 : .3, uVitA[ i ], uVitB[ i ], uVitC[ i ] );
        float k = uVit[ i ].w * ( 1. - smoothstep( R - ancho, R, r ) );
        float luce = 1.12 + .32 * exp( - r * .55 ) + .06 * sin( r * 6. - uHora * 3. );
        vec3 pinta = mix( v.rgb * luce, v.rgb * .16, .82 * v.a );
        outgoingLight = mix( outgoingLight, pinta, k * mix( .9, .62, roce ) );
        // El filo de luz que corre por la sal mientras se abre.
        outgoingLight = mix( outgoingLight, vec3( 1., .97, .88 ), k * .7 * smoothstep( R - ancho * 2., R - ancho, r ) * smoothstep( 30., 6., R ) );
      }
    }
  }
  // El último rayo de sol, quieto encima de la canica.
  if ( uRayo.z > .001 ) {
    vec2 q = lugar - uRayo.xy;
    float largo = dot( q, uHaciaElSol ), ancho = uRayo.w * ( 1. + .05 * max( largo, 0. ) );
    float haz = ( 1. - smoothstep( ancho * .45, ancho, abs( q.x * uHaciaElSol.y - q.y * uHaciaElSol.x ) ) ) * smoothstep( - ancho, ancho * .3, largo );
    float charco = 1. - smoothstep( ancho * .7, ancho * 1.25, length( q ) );
    outgoingLight = mix( outgoingLight, diffuseColor.rgb * vec3( 1.25, 1.02, .66 ), uRayo.z * max( haz * .7, charco ) );
  }
  // A lo lejos, la sal y el cielo son uno.
  outgoingLight = mix( outgoingLight, elCielo( vec3( -vista.x, .004, -vista.z ) ), smoothstep( 120., 900., lejos ) * ( 1. - .72 * uVit[ 0 ].w ) );
}
#include <opaque_fragment>`;

const CIELO_FRAGMENTO = /* glsl */ `
varying vec3 vRumbo;
uniform float uJunta;
${COMUN}
${RUIDO_GLSL}
/** El filo de los cerros en cada rumbo: las serranías bajas y, a la derecha, el Tunupa con su cráter abierto. */
float serrania( float a ) { return .012 + .012 * ruido( vec2( a * 7. + 3., 1. ) ) + .005 * ruido( vec2( a * 31., 5. ) ); }
float tunupa( float a ) {
  float x = a - ${RUMBO_TUNUPA.toFixed(3)}, falda = .118 * exp( - pow( abs( x ) * 6.2, 1.25 ) );
  float crater = .016 * smoothstep( .045, .0, abs( x - .012 ) ) - .012 * smoothstep( .02, .0, abs( x + .02 ) );
  return falda + crater * smoothstep( .2, 0., abs( x ) ) + .006 * ruido( vec2( a * 60., 2. ) ) * smoothstep( .3, .05, abs( x ) );
}
void main() {
  vec3 d = normalize( vRumbo );
  float a = atan( d.x, - d.z ) * uJunta, y = d.y;
  vec3 c = elCielo( d );
  float s = dot( d, uRumbo );
  // Las nubes de la tarde: tiras largas, prendidas por abajo del lado del sol.
  if ( uFina > .5 && y < .62 ) {
    vec2 q = vec2( a * 2.1 + uHora * .004, y * 17. );
    float n = ruido( q * 1.3 ) * .55 + ruido( q * vec2( 3.1, 2.4 ) + 7. ) * .3 + ruido( q * vec2( 7.4, 4.1 ) + 19. ) * .15;
    float nube = smoothstep( .53, .8, n ) * smoothstep( .02, .09, y ) * smoothstep( .62, .2, y );
    vec3 prende = mix( mix( uMedio, uAlto, .55 ), uSol, .25 + .75 * smoothstep( .55, 1., s ) );
    c = mix( c, prende * ( .86 + .3 * n ), nube * .72 * ( 1. - .45 * uSombra ) );
  }
  // El sol.
  float disco = smoothstep( .99905, .99925, s );
  c = mix( c, mix( uSol, vec3( 1. ), .35 ) * 1.25, disco );
  // Los cerros, con la bruma al pie y la luz del lado del sol.
  float h2 = tunupa( a ), h1 = serrania( a );
  float alto = max( h1, h2 );
  if ( y < alto + .002 ) {
    float esTunupa = step( h1, h2 ), sube = clamp( y / max( alto, .001 ), 0., 1. );
    float barranco = ruido( vec2( a * 90. + y * 60., y * 30. ) );
    vec3 roca = mix( uMedio * .62, uAlto * .7, .35 * sube + .2 * barranco );
    roca = mix( roca, mix( roca, vec3( .92, .42, .3 ), .45 ), esTunupa * smoothstep( .5, .95, sube ) );
    roca *= mix( .82, 1.18, smoothstep( .06, -.07, a - ${RUMBO_TUNUPA.toFixed(3)} + .05 * barranco ) * esTunupa + .4 * ( 1. - esTunupa ) );
    vec3 bruma = elCielo( normalize( vec3( d.x, .002, d.z ) ) );
    roca = mix( bruma, roca, .25 + .62 * smoothstep( 0., .06, y ) );
    c = mix( roca, c, smoothstep( alto - .0008, alto + .0012, y ) );
  }
  gl_FragColor = vec4( c, 1. );
  #include <colorspace_fragment>
}`;

const RAYO_FRAGMENTO = /* glsl */ `
varying vec2 vUv2;
uniform float uFuerza;
void main() {
  float x = abs( vUv2.x * 2. - 1. ), k = pow( 1. - x, 1.6 ) * ( .3 + .7 * smoothstep( 1., .1, vUv2.y ) ) * smoothstep( 0., .03, vUv2.y );
  gl_FragColor = vec4( vec3( 1., .8, .42 ) * k * uFuerza, 1. );
  #include <colorspace_fragment>
}`;

/** Lo que la vista le dice al Salar en cada cuadro. */
export interface EstadoDelSalar {
  hora: number;
  baja: number;
  sombra: number;
  golpe: number;
  /** Dónde cae el último rayo, en unidades del círculo, su fuerza y su ancho. */
  rayo: { x: number; z: number; fuerza: number; ancho: number };
  /** Lo que todavía queda al sol mientras la penumbra se cierra: su centro, su radio y cuánta penumbra hay alrededor. */
  pozo: { x: number; z: number; r: number; fuerza: number };
  /** El vitral de cada uno de los tres primeros: su centro, su radio y cuánto se ve. */
  vitrales: readonly { x: number; z: number; r: number; fuerza: number }[];
}

export interface Salar {
  readonly sol: DirectionalLight;
  /** Hacia dónde está el sol, en el mundo. La comparten las canicas y las sombras. */
  readonly haciaElSol: Vector3;
  readonly comunes: Record<string, { value: unknown }>;
  /** Los tres colores del vitral de un premio, del primero al tercero. */
  pintar(lugar: number, colores: readonly [number, number, number]): void;
  cuadro(e: EstadoDelSalar, pose: Pose3D): void;
  /** En una pantalla parada entra menos cielo: el Tunupa y la isla se acercan al sol. */
  orientar(parada: boolean): void;
}

/** Suelda geometrías con un color cada una. */
export function soldar(piezas: readonly { geo: BufferGeometry; m: Matrix4; color: number }[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], v = new Vector3(), c = new Color();
  for (const { geo, m, color } of piezas) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.getAttribute("position"), n = g.getAttribute("normal");
    c.setHex(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).transformDirection(m);
      nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** La isla Incahuasi: una loma de roca de coral llena de cactus gigantes. Mide cerca de 1 de medio ancho, y se mira de lejos. */
function isla(): BufferGeometry {
  const piezas: { geo: BufferGeometry; m: Matrix4; color: number }[] = [];
  const roca = new IcosahedronGeometry(1, 2), m = (x: number, y: number, z: number, sx: number, sy: number, sz: number, giro = 0): Matrix4 =>
    new Matrix4().makeRotationY(giro).premultiply(new Matrix4().makeScale(sx, sy, sz)).premultiply(new Matrix4().makeTranslation(x, y, z));
  const lomas = [[0, 0, 0, 1.5, 0.52, 0.7], [-1, 0, 0.15, 0.95, 0.34, 0.5], [1.05, 0, 0.1, 1, 0.3, 0.5], [0.35, 0.2, -0.05, 0.75, 0.5, 0.5], [-0.45, 0.1, 0.2, 0.7, 0.42, 0.45], [1.75, 0, 0.1, 0.5, 0.14, 0.3], [-1.8, 0, 0.1, 0.5, 0.16, 0.3]] as const;
  const alto = (x: number): number => Math.max(...lomas.map(([lx, ly, , sx, sy]) => (Math.abs(x - lx) < sx ? ly + sy * Math.sqrt(1 - ((x - lx) / sx) ** 2) : 0)));
  lomas.forEach(([x, y, z, sx, sy, sz], i) => piezas.push({ geo: roca, m: m(x, y, z, sx, sy, sz, i), color: [0x8a5a4a, 0x7a4e46, 0x93634c][i % 3] as number }));
  for (let i = 0; i < 26; i++) piezas.push({ geo: roca, m: m(-1.9 + 3.8 * hash(i, 301), 0.05 + 0.1 * hash(i, 302), 0.35 + 0.25 * hash(i, 303), 0.1 + 0.12 * hash(i, 304), 0.08 + 0.07 * hash(i, 305), 0.1, i), color: 0xa06f58 });
  const tronco = new CapsuleGeometry(1, 6, 3, 7);
  for (let i = 0; i < 30; i++) {
    const x = -1.7 + 3.4 * ((i + 0.6 * hash(i, 311)) / 30), h = 0.24 + 0.3 * hash(i, 312), y = alto(x) - 0.05, r = 0.026 + 0.008 * hash(i, 313), z = 0.2 * (hash(i, 314) - 0.5), verde = hash(i, 315) > 0.5 ? 0x5a7a4a : 0x4a6a48;
    piezas.push({ geo: tronco, m: m(x, y + h / 2, z, r, h / 8, r), color: verde });
    // Los brazos: suben pegados al tronco, como un candelabro.
    for (let b = 0; b < Math.floor(3 * hash(i, 316)); b++) {
      const lado = b % 2 ? 1 : -1, sube = h * (0.36 + 0.16 * b);
      piezas.push({ geo: tronco, m: m(x + lado * r * 2.6, y + sube + h * 0.17, z, r * 0.72, h / 22, r * 0.72), color: verde });
      piezas.push({ geo: tronco, m: new Matrix4().makeRotationZ(Math.PI / 2).premultiply(new Matrix4().makeScale(1, 1, 1)).premultiply(m(x + lado * r * 1.4, y + sube, z, r * 0.42, r * 0.7, r * 0.7)), color: verde });
    }
  }
  const g = soldar(piezas);
  for (const x of [roca, tronco]) x.dispose();
  return g;
}

export function armarSalar(motor: Motor3D, tema: "claro" | "oscuro", mundo: Group): Salar {
  const B = motor.basura, [antes, despues] = HORAS[tema], c1 = new Color(), c2 = new Color();
  const haciaElSol = new Vector3(), rumbo = new Vector3();
  const comunes = {
    uCenit: { value: new Color() }, uMedio: { value: new Color() }, uAlto: { value: new Color() }, uBajo: { value: new Color() }, uSol: { value: new Color() }, uRumbo: { value: rumbo },
    uSombra: { value: 0 }, uGolpe: { value: 0 }, uHora: { value: 0 }, uHalo: { value: tema === "claro" ? 0.42 : 0.9 },
    // Las nubes y el grano de la sal. Es un número y no otro programa: si el aparato baja de nivel en el medio, se apagan en el acto y nada se traba.
    uFina: { value: 0 },
  };
  const afinar = (): void => void (comunes.uFina.value = esFina(motor.ajustes.nivel) ? 1 : 0), uJunta = { value: 1 };
  afinar();
  motor.alCambiarNivel(afinar);

  /* -------- el cielo */
  const cielo = new Mesh(B.add(new SphereGeometry(1800, 24, 16)), B.add(new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { ...comunes, uJunta },
    vertexShader: "varying vec3 vRumbo; void main() { vRumbo = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }",
    fragmentShader: CIELO_FRAGMENTO,
  })));
  cielo.renderOrder = -10;
  cielo.frustumCulled = false;
  motor.escena.add(cielo);
  motor.escena.fog = new Fog(0xffffff, 130, 900);

  /* -------- la isla */
  const laIsla = new Mesh(B.add(isla()), B.add(new MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  laIsla.scale.setScalar(17);
  motor.escena.add(laIsla);
  const orientar = (parada: boolean): void => {
    const junta = parada ? 0.5 : 1;
    uJunta.value = 1 / junta;
    laIsla.position.set(Math.sin(RUMBO_ISLA * junta) * 190, -0.3, -Math.cos(RUMBO_ISLA * junta) * 190);
    laIsla.rotation.y = -RUMBO_ISLA * junta * 0.6;
  };
  orientar(false);

  /* -------- el piso */
  const vit = [0, 1, 2].map(() => new Vector4(0, 0, 0.01, 0)), colores = [0, 1, 2].map(() => [new Color(), new Color(), new Color()] as const);
  const propios = {
    uRayo: { value: new Vector4(0, 0, 0, 0.2) }, uPozo: { value: new Vector4(0, 0, 60, 0) }, uHaciaElSol: { value: new Vector2(0, -1) }, uTiza: { value: new Color(tema === "claro" ? 0xd42a86 : 0xe0338f) },
    uVit: { value: vit }, uVitA: { value: colores.map((x) => x[0]) }, uVitB: { value: colores.map((x) => x[1]) }, uVitC: { value: colores.map((x) => x[2]) },
  };
  const matPiso = B.add(new MeshLambertMaterial({ color: tema === "claro" ? 0xe9e6e4 : 0xe6d6de, fog: false }));
  matPiso.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, comunes, propios);
    s.vertexShader = s.vertexShader.replace("#include <common>", PISO_VERTICE).replace("#include <begin_vertex>", "#include <begin_vertex>\nvMundo = ( modelMatrix * vec4( position, 1. ) ).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", PISO_FRAGMENTO).replace("#include <color_fragment>", PISO_COLOR).replace("#include <opaque_fragment>", PISO_LUZ);
  };
  matPiso.customProgramCacheKey = () => "salar";
  const piso = new Mesh(B.add(new CircleGeometry(1500, 48).rotateX(-Math.PI / 2)), matPiso);
  piso.receiveShadow = true;
  piso.frustumCulled = false;
  motor.escena.add(piso);

  /* -------- el rayo, en el aire: una cinta de luz desde el sol hasta la sal */
  const geoRayo = B.add(new BufferGeometry()), deRayo = new BufferAttribute(new Float32Array(12), 3);
  geoRayo.setAttribute("position", deRayo);
  geoRayo.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geoRayo.setIndex([0, 1, 2, 1, 3, 2]);
  const matRayo = B.add(new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uFuerza: { value: 0 } },
    vertexShader: "varying vec2 vUv2; void main() { vUv2 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }", fragmentShader: RAYO_FRAGMENTO,
  }));
  const rayo = new Mesh(geoRayo, matRayo);
  rayo.frustumCulled = false;
  rayo.renderOrder = 8;
  mundo.add(rayo);

  /* -------- la luz */
  const deArriba = new HemisphereLight(), sol = new DirectionalLight(), frente = new DirectionalLight();
  motor.escena.add(sol, sol.target, deArriba, frente);
  frente.position.set(18, 40, 60);
  const sombras = (): void => {
    sol.castShadow = motor.ajustes.sombras === "mapa";
    if (!sol.castShadow) return void sol.shadow.map?.dispose();
    sol.shadow.mapSize.set(2048, 2048);
    Object.assign(sol.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 1, far: 220 });
    sol.shadow.camera.updateProjectionMatrix();
    sol.shadow.bias = -0.0012;
    sol.shadow.normalBias = 0.05;
    sol.shadow.radius = 4;
  };
  sombras();
  motor.alCambiarNivel(sombras);

  const entre = (sale: Color, a: number, b: number, k: number): Color => sale.copy(c1.setHex(a)).lerp(c2.setHex(b), k);
  return {
    sol, haciaElSol, comunes, orientar,
    pintar(lugar, tres) {
      tres.forEach((x, i) => colores[lugar]?.[i]?.setHex(x));
    },
    cuadro(e, pose) {
      const k = suave(e.baja * 0.9 + 0.1 * e.sombra);
      entre(comunes.uCenit.value, antes.cenit, despues.cenit, k);
      entre(comunes.uMedio.value, antes.medio, despues.medio, k);
      entre(comunes.uAlto.value, antes.alto, despues.alto, k);
      entre(comunes.uBajo.value, antes.bajo, despues.bajo, k);
      entre(comunes.uSol.value, antes.sol, despues.sol, k);
      comunes.uSombra.value = e.sombra;
      comunes.uGolpe.value = e.golpe;
      comunes.uHora.value = e.hora;
      // El sol baja en el cielo, y con la penumbra se mete detrás del horizonte. La luz que da nunca viene tan de abajo: las sombras no
      // se harían infinitas.
      const alto = 0.17 * (1 - e.baja) + 0.045 - 0.062 * e.sombra, luz = 0.62 - 0.26 * e.baja;
      rumbo.set(Math.sin(RUMBO_SOL) * Math.cos(alto), Math.sin(alto), -Math.cos(RUMBO_SOL) * Math.cos(alto));
      haciaElSol.set(Math.sin(RUMBO_SOL) * Math.cos(luz), Math.sin(luz), -Math.cos(RUMBO_SOL) * Math.cos(luz)).normalize();
      propios.uHaciaElSol.value.set(rumbo.x, rumbo.z).normalize();
      sol.position.copy(haciaElSol).multiplyScalar(110);
      entre(sol.color, antes.luz, despues.luz, k);
      sol.intensity = (antes.luzFuerza + (despues.luzFuerza - antes.luzFuerza) * k) * (1 - 0.72 * e.sombra * (1 - e.golpe)) + 1 * e.golpe;
      sol.color.lerp(c1.setHex(0xffefcc), 0.75 * e.golpe);
      entre(deArriba.color, antes.cielo, despues.cielo, k);
      entre(deArriba.groundColor, antes.suelo, despues.suelo, k);
      deArriba.intensity = (antes.cieloFuerza + (despues.cieloFuerza - antes.cieloFuerza) * k) * (1 - 0.34 * e.sombra * (1 - e.golpe));
      entre(frente.color, antes.frente, despues.frente, k);
      // Con el golpe, el vitral devuelve la luz del sol a quien ganó: clara y de frente, así el oro es oro y no naranja.
      frente.color.lerp(c1.setHex(0xfff3d8), 0.9 * e.golpe);
      frente.intensity = (antes.frenteFuerza + (despues.frenteFuerza - antes.frenteFuerza) * k) * (1 - 0.3 * e.sombra * (1 - e.golpe)) + 0.6 * e.golpe;
      deArriba.color.lerp(c1.setHex(0xfff0f4), 0.6 * e.golpe);
      (motor.escena.fog as Fog).color.copy(comunes.uBajo.value).lerp(comunes.uAlto.value, 0.3);
      cielo.position.set(pose.pos[0], 0, pose.pos[2]);

      propios.uRayo.value.set(e.rayo.x, e.rayo.z, e.rayo.fuerza, e.rayo.ancho);
      propios.uPozo.value.set(e.pozo.x, e.pozo.z, e.pozo.r, e.pozo.fuerza);
      e.vitrales.forEach((v, i) => vit[i]?.set(v.x, v.z, Math.max(0.01, v.r), v.fuerza));
      rayo.visible = e.rayo.fuerza > 0.01;
      matRayo.uniforms.uFuerza!.value = 0.5 * e.rayo.fuerza;
      if (rayo.visible) {
        // Viene bajito desde donde se metió el sol.
        const L = 26, lejos: P3 = [e.rayo.x + rumbo.x * L, 2.1, e.rayo.z + rumbo.z * L], a = e.rayo.ancho;
        deRayo.set([e.rayo.x - a, 0.01, e.rayo.z, e.rayo.x + a, 0.01, e.rayo.z, lejos[0] - a * 2.4, lejos[1], lejos[2], lejos[0] + a * 2.4, lejos[1], lejos[2]]);
        deRayo.needsUpdate = true;
      }
    },
  };
}
