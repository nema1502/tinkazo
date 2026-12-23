/**
 * Un ejemplo entero, para copiar: una ronda de noche donde cada uno cuida su vela. Mientras está prendida la mira, y la vela le alumbra
 * la cara. Cuando se apaga, queda en penumbra y mira a lo que haya en el medio. Quién se apaga y cuándo lo dice el juego: acá no se
 * decide nada, y la vela de quien va a ganar es igual a las demás.
 *
 * Doce o sesenta velas son tres llamadas de dibujo: la cera, el fuego y su resplandor. Ninguna es una luz de verdad.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, Color, InstancedMesh, LatheGeometry, Matrix4, MeshBasicMaterial, Points, ShaderMaterial, Vector2, Vector3 } from "three";
import type { Clave } from "../../../personajes/clave";
import { crearGente, posar, type Distancia, type Gente } from "./gente";
import { suave } from "./malla";
import { crearVela, MECHA } from "./utileria";

export interface RondaDeVelas {
  readonly grupo: Group;
  readonly gente: Gente;
  /** Un cuadro, a la hora `t`. `fuego` dice cuánto queda de la vela de cada uno, de 1 a 0. `medio` es lo que mira quien ya no tiene. */
  cuadro(t: number, fuego: (i: number) => number, medio: readonly [number, number, number]): void;
  destruir(): void;
}

/** `lugar` dice dónde va cada uno y hacia dónde mira. */
export function crearRondaDeVelas(claves: readonly Clave[], lugar: (i: number) => { x: number; z: number; giro: number }, distancia: Distancia | ((i: number) => Distancia) = "cerca"): RondaDeVelas {
  const n = claves.length, gente = crearGente(claves, { distancia }), vela = crearVela(), grupo = new Group();
  const cera = new InstancedMesh(vela.malla.geometry, vela.malla.material, n);
  cera.customDepthMaterial = vela.malla.customDepthMaterial;
  const gota = new LatheGeometry([[0, 0], [0.75, 0.6], [1, 1.6], [0.75, 3], [0.3, 4.3], [0, 5.2]].map(([r, y]) => new Vector2(r, y)), 10), fuego = new InstancedMesh(gota, new MeshBasicMaterial({ color: 0xffa04a, side: DoubleSide }), n);
  const donde = new BufferAttribute(new Float32Array(n * 3), 3), fuerza = new BufferAttribute(new Float32Array(n), 1), aire = new BufferGeometry();
  aire.setAttribute("position", donde);
  aire.setAttribute("fuerza", fuerza);
  const brillo = new Points(aire, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: "attribute float fuerza; varying float f; void main() { f = fuerza; vec4 p = modelViewMatrix * vec4( position, 1. ); gl_Position = projectionMatrix * p; gl_PointSize = 26000. * projectionMatrix[ 1 ][ 1 ] / - p.z * step( .01, f ); }",
    fragmentShader: "varying float f; void main() { float r = length( gl_PointCoord - .5 ) * 2.; gl_FragColor = vec4( vec3( 1., .5, .2 ) * f * ( .7 * exp( - r * 14. ) + .22 * pow( max( 0., 1. - r ), 2.5 ) ), 1. ); }",
  }));
  // Las cosas van adentro de la malla de la gente: así comparten su mundo, y mover el grupo mueve todo.
  gente.malla.add(cera, fuego, brillo);
  for (const m of [cera, fuego, brillo]) m.frustumCulled = false;
  cera.castShadow = true;
  vela.alumbrar(1);
  grupo.add(gente.malla);
  claves.forEach((_, i) => { const { x, z, giro } = lugar(i); gente.poner(i, x, 0, z, giro); });
  const m = new Matrix4(), p = new Vector3(), c = new Color();
  return {
    grupo, gente,
    cuadro(t, queda, medio) {
      for (let i = 0; i < n; i++) {
        const q = queda(i), tiembla = 1 + 0.1 * Math.sin(t * 9 + i * 2.1) + 0.06 * Math.sin(t * 23 + i * 5.3), l = q * tiembla;
        // Cuando le queda poco, de a poco levanta la vista hacia el medio.
        posar(gente, "sostiene", t, i, { mira: medio, atento: suave(0.5, 0, q), ...(q ? {} : { animo: "triste" as const }) });
        gente.alumbrar(i, l);
        gente.oscurecer(i, 0.6 * (1 - q));
        cera.setMatrixAt(i, gente.agarre(i, "manos", m));
        cera.setColorAt(i, c.setRGB(l, 0, 0));
        p.set(0, MECHA - 0.6, 0).applyMatrix4(m);
        donde.setXYZ(i, p.x, p.y + 2, p.z);
        fuerza.setX(i, l);
        const ancho = suave(0, 0.25, q) * (0.75 + 0.25 * tiembla);
        fuego.setMatrixAt(i, m.multiply(new Matrix4().makeTranslation(0, MECHA - 0.6, 0)).scale(p.set(ancho, l, ancho)));
      }
      for (const x of [cera.instanceMatrix, cera.instanceColor!, fuego.instanceMatrix, donde, fuerza]) x.needsUpdate = true;
      gente.fin();
    },
    destruir() {
      grupo.removeFromParent();
      for (const x of [cera, fuego, gota, fuego.material, aire, brillo.material]) (Array.isArray(x) ? x : [x]).forEach((y) => y.dispose());
      vela.destruir();
      gente.destruir();
    },
  };
}
