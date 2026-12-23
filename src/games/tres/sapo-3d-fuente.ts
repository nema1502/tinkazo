import { CircleGeometry, Color, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, ShaderMaterial, Vector2 } from "three";
import type { Basura } from "./motor";
import { Fusion, ruido, tubo, type Tema, type V3 } from "./sapo-3d-luz";

/**
 * La pila de piedra del patio: ocho lados, su columna y su plato de arriba, de donde cae el agua. Es adonde saltan las ranitas que no
 * se quedan en la mesa, y desde donde siguen cantando. Mide 1 de radio en el borde del agua, y el piso está en y = 0.
 *
 * Son dos dibujos: la piedra, con su luz horneada, y toda el agua junta.
 */

/** Lo alto del borde y del agua, contra el radio de la pila. */
export const BORDE_Y = 0.68;
export const AGUA_Y = 0.55;
const PLATO_Y = 1.5;
const PLATO_R = 0.42;

export interface Fuente {
  grupo: Group;
  /** El agua a la hora `t`. `luz`, la del mundo, y `canta`, de 0 a 1, cuánto se mueve por las que cantan. */
  cuadro(t: number, luz: number, canta: number): void;
}

/** `z0` es dónde está la pila contra la pared del fondo, para la luz de los focos. */
export function armarFuente(b: Basura, tema: Tema, chica: boolean, radio: number, lugar: { x: number; z: number }): Fuente {
  const noche = tema === "oscuro", grupo = new Group(), f = new Fusion(tema), m = new Matrix4().makeScale(radio, radio, radio);
  const piedra = new Color(noche ? 0xe0b48c : 0xdcc6a4), musgo = new Color(0x7da05a), cal = new Color(noche ? 0xffdcae : 0xf3e6cc), luz = new Matrix4().makeTranslation(lugar.x, -0.98, lugar.z).multiply(m);
  const tinte = (p: { x: number; y: number; z: number }, _n: unknown, s: Color): void => {
    const y = (p.y + 0.98) / radio, k = ruido(p.x * 7 + 40, (p.y + p.z) * 7 + 40, 71);
    s.copy(piedra).multiplyScalar(0.72 + 0.5 * k).lerp(cal, y > 0.56 && y < 0.74 ? 0.45 : 0).lerp(musgo, Math.max(0, 0.5 - y) * 0.7 * ruido(p.x * 5 + 9, p.z * 5 + 9, 72));
  };
  const torno = (perfil: readonly (readonly [number, number])[], caras: number): LatheGeometry => new LatheGeometry(perfil.map(([x, y]) => new Vector2(x, y)), caras, Math.PI / 8);
  // De ocho lados, con las caras marcadas: cada una con su luz.
  const pila = torno([[1.0, 0], [1.02, 0.08], [0.94, 0.12], [0.95, 0.5], [1.1, 0.56], [1.12, BORDE_Y], [0.92, BORDE_Y], [0.9, 0.3], [0, 0.3]], 8).toNonIndexed();
  pila.computeVertexNormals();
  const opciones = { m: luz, gana: noche ? 1.35 : 1.0, relleno: noche ? 0.1 : 0, apoyo: { y: -0.98, alto: 0.2, cuanto: 0.5 }, color: tinte as never };
  f.sumar(pila, opciones);
  const caras = chica ? 10 : 18;
  f.sumar(torno([[0.26, 0.3], [0.2, 0.5], [0.12, 0.72], [0.15, 0.86], [0.1, 1.0], [0.14, PLATO_Y - 0.16], [PLATO_R * 0.8, PLATO_Y - 0.05], [PLATO_R + 0.04, PLATO_Y + 0.04], [PLATO_R - 0.04, PLATO_Y + 0.05], [PLATO_R - 0.08, PLATO_Y - 0.02], [0.05, PLATO_Y - 0.02], [0.09, PLATO_Y + 0.16], [0.05, PLATO_Y + 0.27], [0, PLATO_Y + 0.3]], caras), opciones);
  f.sumar(new CylinderGeometry(1.16, 1.2, 0.05, 8, 1).rotateY(Math.PI / 8).translate(0, 0.02, 0), opciones);
  const gp = f.geometria(b);
  // La luz se calculó en su lugar del patio. La malla vuelve a su propio centro.
  gp.translate(-lugar.x, 0.98, -lugar.z);
  const matPiedra = b.add(new MeshBasicMaterial({ vertexColors: true })), base = matPiedra.color.clone();
  grupo.add(new Mesh(gp, matPiedra));

  /* ---------------------------------------------------------------- el agua */
  const agua = new Fusion(tema, `agua ${chica}`), nada = { luz: false, color: 0xffffff } as const;
  // El rojo del vértice dice qué agua es: 1, la de la pila; 0,5, la del plato; 0, la que cae.
  const que = (r: number) => ({ ...nada, m, color: (_p: unknown, _n: unknown, s: Color): void => void s.setRGB(r, 0, 0) }) as never;
  agua.sumar(new CircleGeometry(0.93, 8, Math.PI / 8).rotateX(-Math.PI / 2).translate(0, AGUA_Y, 0), que(1));
  agua.sumar(new CircleGeometry(PLATO_R - 0.05, caras).rotateX(-Math.PI / 2).translate(0, PLATO_Y + 0.03, 0), que(0.5));
  const CHORROS = 6;
  for (let i = 0; i < CHORROS; i++) {
    const a = (i / CHORROS) * Math.PI * 2 + 0.4, c = Math.cos(a), s = Math.sin(a), en = (r: number, y: number): V3 => [c * r, y, s * r];
    agua.sumar(tubo([en(PLATO_R - 0.02, PLATO_Y + 0.05), en(PLATO_R + 0.09, PLATO_Y - 0.05), en(PLATO_R + 0.16, PLATO_Y - 0.4), en(PLATO_R + 0.19, AGUA_Y)], (u) => 0.03 + 0.012 * u, chica ? 4 : 6, chica ? 6 : 12, false), que(0));
  }
  const g = agua.geometria(b), mat = b.add(new ShaderMaterial({
    transparent: true, depthWrite: false, vertexColors: true,
    uniforms: { uHora: { value: 0 }, uLuz: { value: 1 }, uCanta: { value: 0 }, uHondo: { value: new Color(noche ? 0x14365e : 0x2c9fb0) }, uCielo: { value: new Color(noche ? 0x8f6fc4 : 0xbfeaf2) }, uFoco: { value: new Color(noche ? 0xffb662 : 0xffffff) } },
    vertexShader: `varying vec3 vP;
varying float vQue;
varying vec2 vUv2;
void main() {
  vP = position / ${radio.toFixed(3)};
  vQue = color.r;
  vUv2 = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. );
}`,
    fragmentShader: `uniform float uHora, uLuz, uCanta;
uniform vec3 uHondo, uCielo, uFoco;
varying vec3 vP;
varying float vQue;
varying vec2 vUv2;
void main() {
  if ( vQue < .25 ) {
    // La que cae: hebras que bajan.
    float h = .5 + .5 * sin( vUv2.y * 26. - uHora * 15. + vUv2.x * 9. );
    gl_FragColor = vec4( mix( uCielo, vec3( 1. ), .35 + .5 * h ) * uLuz, .5 + .35 * h );
  } else {
    float r = length( vP.xz ), caida = abs( r - .61 );
    float onda = sin( r * 34. - uHora * 6.5 ) * .5 + sin( ( vP.x * 1.3 + vP.z ) * 23. + uHora * 2.7 ) * .3 + sin( ( vP.x - vP.z * 1.7 ) * 17. - uHora * 2.1 ) * .3;
    onda *= .7 + .9 * uCanta;
    vec3 c = mix( uHondo, uCielo, .3 + .13 * onda + .24 * ( .5 - .5 * vP.z ) );
    // Los focos se reflejan partidos por las ondas, y donde cae el agua se hace espuma.
    float brillo = pow( max( 0., .5 + .5 * sin( vP.x * 31. + 2. * onda + uHora * 1.3 ) * sin( vP.z * 27. - 2.4 * onda - uHora * 1.7 ) ), 9. );
    c += uFoco * brillo * .34 + vec3( .8 ) * smoothstep( .09, .0, caida ) * ( .22 + .2 * sin( atan( vP.z, vP.x ) * 6. - 2.4 ) ) * step( .75, vQue );
    c *= 1. - .35 * smoothstep( .8, .95, r ) * step( .75, vQue );
    gl_FragColor = vec4( c * uLuz, .94 );
  }
  #include <colorspace_fragment>
}`,
  }));
  const ma = new Mesh(g, mat);
  ma.renderOrder = 2;
  grupo.add(ma);
  return {
    grupo,
    cuadro(t, luzDelMundo, canta) {
      const u = mat.uniforms as Record<"uHora" | "uLuz" | "uCanta", { value: number }>;
      u.uHora.value = t;
      u.uLuz.value = luzDelMundo;
      u.uCanta.value = canta;
      matPiedra.color.copy(base).multiplyScalar(0.42 + 0.58 * luzDelMundo);
    },
  };
}
