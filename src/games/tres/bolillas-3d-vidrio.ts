import {
  Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type Group, type Object3D,
} from "three";
import type { P3 } from "./bolillas-3d-mira";
import { RUIDO_GLSL, type Luces } from "./bolillas-3d-luces";
import type { Basura } from "./motor";

/**
 * Las bolillas de vidrio, a contraluz: el borde oscuro, la media luna encendida del lado de quien mira (es la luz del sol que el vidrio
 * junta y saca por el otro lado) y el remolino de tres hojas adentro, que se ve girar. Son una sola malla, sean dos o doscientas: el
 * remolino se dibuja recorriendo el vidrio por adentro en cada píxel, así que no hay piezas ni transparencias que ordenar.
 *
 * Con ellas va lo que dejan en la tierra: la sombra de color de cada una y la mancha de luz de la que descansa en el pasto.
 */

/** Los tres colores de un vidrio: el cuerpo y las dos llamas del remolino. */
export type Tres = readonly [number, number, number];

const VIDRIO_VERTICE = /* glsl */ `
attribute vec3 cuerpo, llama, otra;
attribute vec2 luces;
varying vec3 vN, vW, vL, vR, vA, vB, vC;
varying vec2 vLuces;
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  mat3 g = mat3( normalize( m[ 0 ].xyz ), normalize( m[ 1 ].xyz ), normalize( m[ 2 ].xyz ) );
  vec4 w = m * vec4( position, 1. );
  vN = g * normal;
  vW = w.xyz;
  vL = position;
  vR = ( w.xyz - cameraPosition ) * g;
  vA = cuerpo; vB = llama; vC = otra; vLuces = luces;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const VIDRIO_FRAGMENTO = /* glsl */ `
varying vec3 vN, vW, vL, vR, vA, vB, vC;
varying vec2 vLuces;
uniform vec3 uHaciaElSolV, uBajo, uAlto, uSol;
uniform float uSombra, uGolpe;
void main() {
  vec3 n = normalize( vN ), v = normalize( cameraPosition - vW ), o = normalize( vL );
  float mira = max( dot( n, v ), 0. );
  float apagado = mix( 1., .5, uSombra * ( 1. - uGolpe ) * ( 1. - vLuces.x ) );
  // El vidrio de atrás: más oscuro hacia el borde.
  vec3 fondo = mix( vA * .16, vA * .92, smoothstep( .1, .8, mira ) );
  // La media luna: la luz del sol, juntada del otro lado.
  vec3 sale = normalize( vec3( - uHaciaElSolV.x, - .42, - uHaciaElSolV.z ) );
  float luna = smoothstep( .42, .96, dot( n, sale ) ) * smoothstep( .05, .4, mira );
  fondo += ( vA * .95 + .05 ) * luna;
  // El remolino: tres hojas torcidas alrededor de un eje.
  vec3 rd = refract( normalize( vR ), o, .74 );
  float largo = - 2. * dot( o, rd ), tapa = 0.;
  vec3 hojas = vec3( 0. );
  for ( int i = 0; i < 9; i ++ ) {
    vec3 p = o + rd * largo * ( float( i ) + .5 ) / 9.;
    float r = length( p.xz ), a = atan( p.z, p.x ) + p.y * 2.5, t = a * .4774648;
    float hoja = abs( fract( t ) - .5 ) * 2. * r;
    float d = smoothstep( .2, .07, hoja ) * smoothstep( .8, .62, r ) * smoothstep( .92, .7, abs( p.y ) ) * .5;
    float cual = mod( floor( t ), 3. );
    vec3 c = cual < .5 ? vB : cual < 1.5 ? vC : vec3( .98, .95, .92 );
    c *= .8 + .3 * luna;
    hojas += ( 1. - tapa ) * d * c;
    tapa += ( 1. - tapa ) * d;
  }
  vec3 color = fondo * ( 1. - tapa ) + hojas;
  // La que ya está en la mano de su dueño, o la del golpe, tiene el sol de lleno.
  color = mix( color, color * 1.04 + vA * .18, vLuces.x );
  // El cielo reflejado en el borde y la ventana de luz arriba.
  vec3 rebota = reflect( - v, n );
  color = mix( color, mix( uBajo, uAlto, smoothstep( 0., .5, rebota.y ) ), .42 * pow( 1. - mira, 4. ) );
  vec3 arriba = normalize( vec3( - .5, .78, .5 ) );
  float ventana = smoothstep( .966, .986, dot( n, arriba ) );
  color = mix( color, vec3( 1. ), .86 * ventana );
  color += uSol * pow( max( dot( rebota, uHaciaElSolV ), 0. ), 60. ) * 1.4 * ( 1. - uSombra );
  color *= apagado;
  // Con el golpe, el vidrio se llena de luz: es la que pinta todo.
  color = 1. - ( 1. - min( color, 1. ) ) * ( 1. - ( vA * .5 + vB * .22 ) * pow( mira, 1.6 ) * vLuces.y );
  gl_FragColor = vec4( color, 1. );
  #include <colorspace_fragment>
}`;

const LUZ_VERTICE = /* glsl */ `
attribute vec3 cuerpo, llama, otra;
attribute vec4 forma;
varying vec2 vP;
varying vec3 vA, vB, vC;
varying vec4 vF;
void main() {
  vP = position.xz * 2.;
  vA = cuerpo; vB = llama; vC = otra; vF = forma;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4( position, 1. );
}`;

/**
 * Lo que hay en la tierra debajo de cada cosa. `forma.x`: 0 es la sombra con su luz de color, 1, la mancha de luz de la que descansa, 2, una
 * sombra sola, 3, un chorro de luz de color que corre hacia el hoyo, y 4, un pétalo de la flor de colores del golpe. `forma.y` es cuánto se ve, y `forma.z`, cuánto corrió, de 0 a 1.
 */
const LUZ_FRAGMENTO = /* glsl */ `
varying vec2 vP;
varying vec3 vA, vB, vC;
varying vec4 vF;
uniform float uSombra, uGolpe, uHora;
${RUIDO_GLSL}
void main() {
  float r = length( vP );
  vec4 c;
  if ( vF.x > 3.5 ) {
    // Un pétalo de vidrio: angosto contra el hoyo, ancho hacia afuera, con su nervio claro y el borde encendido.
    float largo = vP.y * .5 + .5, ancho = .24 + .72 * sin( 3.1416 * pow( largo, 1.35 ) ), x = abs( vP.x ) / max( ancho, .001 );
    float k = smoothstep( 1., .86, x ) * smoothstep( 0., .06, largo ) * smoothstep( 1., .93, largo );
    vec3 color = mix( mix( vA, vB, smoothstep( .15, .6, largo ) ), vC, smoothstep( .55, .95, largo + .12 * x ) );
    color = mix( color, vec3( 1., .97, .9 ), .5 * smoothstep( .12, .0, x ) + .35 * smoothstep( .74, .9, x ) );
    c = vec4( color * ( 1.05 + .08 * sin( uHora * 2.1 + vA.x * 9. + largo * 5. ) ), k * mix( .92, .6, largo ) );
  } else if ( vF.x > 2.5 ) {
    float largo = vP.y * .5 + .5, cabeza = vF.z * 1.25, baila = .22 * sin( largo * 9. - uHora * 7. );
    float x = abs( vP.x - baila * largo * ( 1. - largo ) * 3. ), k = smoothstep( 1., .15, x ) * smoothstep( cabeza, cabeza - .12, 1. - largo ) * smoothstep( 1., .9, largo );
    c = vec4( mix( mix( vA, vB, smoothstep( .2, .8, largo ) ), vec3( 1. ), .45 * smoothstep( .35, .0, x ) ) * 1.15, k * .9 );
  } else if ( vF.x > 1.5 ) c = vec4( vec3( .2, .08, .1 ), .42 * smoothstep( 1., .1, r ) );
  else if ( vF.x > .5 ) {
    // La luz que junta el vidrio: el corazón claro, el cuerpo de su color y un remolino de los otros dos, como agua al sol.
    float a = atan( vP.y, vP.x ), agua = ruido( vec2( a * 2.2 + uHora * .35, r * 5. - uHora * .3 ) ), aro = smoothstep( .5, .72, r ) * smoothstep( 1., .74, r );
    vec3 luz = mix( vA * 1.18 + .06, mix( vB, vC, step( .5, agua ) ), .5 * aro );
    luz = mix( luz, vec3( 1., .97, .9 ), .75 * smoothstep( .42, .0, r ) );
    c = vec4( luz * ( 1. + .2 * uGolpe ), ( smoothstep( 1., .25, r ) * .72 + .3 * aro * agua ) * ( .92 + .08 * sin( uHora * 2.3 + vA.x * 9. ) ) );
  } else {
    // La sombra del vidrio es de color: oscura en el borde y clara en el medio, donde el vidrio junta la luz.
    float borde = smoothstep( 1., .62, r );
    float foco = smoothstep( .6, .0, length( vP - vec2( 0., .2 ) ) );
    vec3 tinta = mix( vA * .3 + vec3( .1, .03, .02 ), vA * 1.3 + .1, foco );
    c = vec4( tinta, borde * mix( .62, .95, foco ) * ( 1. - .5 * uSombra ) );
  }
  if ( c.a * vF.y < .004 ) discard;
  gl_FragColor = vec4( c.rgb, c.a * vF.y );
  #include <colorspace_fragment>
}`;

export interface Vidrios {
  /** Pone la bolilla `i` en `p`, de radio `r`, girada. `prende` la pone al sol y `llena`, de 0 a 1, le llena el vidrio de luz: solo la de quien ganó. */
  poner(i: number, p: P3, r: number, giro: Quaternion, prende: number, llena?: number): void;
  sacar(i: number): void;
  /** Los colores de la bolilla `i`. */
  pintar(i: number, c: Tres): void;
  /** Una luz en la tierra, a la altura `y`: `que` es 0 la de una bolilla que se mueve, 1 la de una que descansa, 2 una sombra, 3 un chorro de luz y 4 un pétalo. Se piden en orden, en cada cuadro. */
  enLaTierra(que: 0 | 1 | 2 | 3 | 4, x: number, y: number, z: number, ancho: number, largo: number, giro: number, seVe: number, colores?: Tres, corre?: number): void;
  /** Una bolilla suelta, de radio `r`, para que la lleve otro: es un objeto más de la escena. */
  suelta(c: Tres, r: number): Object3D;
  /** Al aparato no le alcanza: las mismas bolillas, con menos caras. */
  aliviar(): void;
  /** Sube lo del cuadro. */
  fin(): void;
  /** Suelta todo lo que ocupa, sin esperar a que cierre el juego. */
  soltar(): void;
}

export function armarVidrios(B: Basura, mundo: Group, lucen: Luces, cuantas: number, luces: number, fina: boolean): Vidrios {
  const c = new Color(), m = new Matrix4(), pos = new Vector3(), escala = new Vector3(), quieto = new Quaternion();
  const uniforms = { ...lucen.comunes, uHaciaElSolV: { value: lucen.haciaElSol } };
  const atributo = (n: number, de: number): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(n * de), de).setUsage(DynamicDrawUsage);

  /* -------- las bolillas */
  const chica = new SphereGeometry(1, 18, 12), geo = !fina ? chica : cuantas > 80 ? new SphereGeometry(1, 24, 16) : new SphereGeometry(1, 32, 22);
  const cuerpo = atributo(cuantas, 3), llama = atributo(cuantas, 3), otra = atributo(cuantas, 3), prendidas = atributo(cuantas, 2);
  for (const [k, a] of Object.entries({ cuerpo, llama, otra, luces: prendidas })) for (const g of [geo, chica]) g.setAttribute(k, a);
  const vidrio = new ShaderMaterial({ uniforms, vertexShader: VIDRIO_VERTICE, fragmentShader: VIDRIO_FRAGMENTO }), canicas = new InstancedMesh<SphereGeometry, ShaderMaterial>(geo, vidrio, cuantas);
  canicas.frustumCulled = false;
  canicas.castShadow = false;
  canicas.instanceMatrix.setUsage(DynamicDrawUsage);
  const nada = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < cuantas; i++) canicas.setMatrixAt(i, nada);

  /* -------- lo que dejan en la tierra */
  const plano = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), forma = atributo(luces, 4), de = [atributo(luces, 3), atributo(luces, 3), atributo(luces, 3)] as const;
  plano.setAttribute("forma", forma);
  ["cuerpo", "llama", "otra"].forEach((k, i) => plano.setAttribute(k, de[i] as InstancedBufferAttribute));
  const deLuz = new ShaderMaterial({ uniforms: lucen.comunes, vertexShader: LUZ_VERTICE, fragmentShader: LUZ_FRAGMENTO, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), enTierra = new InstancedMesh(plano, deLuz, luces);
  enTierra.frustumCulled = false;
  enTierra.renderOrder = 1;
  enTierra.instanceMatrix.setUsage(DynamicDrawUsage);

  mundo.add(canicas, enTierra);

  let puestas = 0;
  const colorear = (a: { setXYZ(i: number, x: number, y: number, z: number): unknown }, i: number, x: number): void => {
    c.setHex(x);
    a.setXYZ(i, c.r, c.g, c.b);
  };
  return {
    pintar(i, tres) {
      [cuerpo, llama, otra].forEach((a, k) => {
        colorear(a, i, tres[k] as number);
        a.needsUpdate = true;
      });
    },
    poner(i, p, r, giro, prende, llena = 0) {
      canicas.setMatrixAt(i, m.compose(pos.set(p[0], p[1], p[2]), giro, escala.setScalar(r)));
      prendidas.setXY(i, prende, llena);
    },
    sacar(i) {
      canicas.setMatrixAt(i, nada);
    },
    enLaTierra(que, x, y, z, ancho, largo, giro, seVe, tres, corre = 0) {
      if (puestas >= luces || seVe <= 0.004) return;
      quieto.setFromAxisAngle(pos.set(0, 1, 0), giro);
      enTierra.setMatrixAt(puestas, m.compose(pos.set(x, y + 0.003 + 0.0001 * (puestas % 12), z), quieto, escala.set(ancho, 1, largo)));
      forma.setXYZW(puestas, que, seVe, corre, 0);
      if (tres) de.forEach((a, k) => colorear(a, puestas, tres[k] as number));
      puestas++;
    },
    suelta(tres, r) {
      // Con lo suyo y nada prestado: sigue en la fiesta aunque estas se suelten.
      const g = new SphereGeometry(1, 32, 22);
      ["cuerpo", "llama", "otra"].forEach((k, i) => {
        c.setHex(tres[i] as number);
        g.setAttribute(k, new InstancedBufferAttribute(new Float32Array([c.r, c.g, c.b]), 3));
      });
      g.setAttribute("luces", new InstancedBufferAttribute(new Float32Array([1, 1]), 2));
      const una = new InstancedMesh(B.add(g), B.add(vidrio.clone()), 1);
      Object.assign(una.material.uniforms, uniforms);
      una.setMatrixAt(0, new Matrix4().makeScale(r, r, r));
      una.frustumCulled = false;
      B.add({ dispose: () => una.dispose() });
      return una;
    },
    aliviar() {
      canicas.geometry = chica;
    },
    fin() {
      enTierra.count = puestas;
      puestas = 0;
      for (const a of [canicas.instanceMatrix, prendidas, enTierra.instanceMatrix, forma, ...de]) a.needsUpdate = true;
    },
    soltar() {
      for (const x of [canicas, enTierra]) x.removeFromParent();
      for (const x of [canicas, enTierra, geo, chica, plano, vidrio, deLuz]) x.dispose();
    },
  };
}
