/**
 * Dónde va el letrero de la largada en una pantalla parada, para que al largar se lo lea entero: con su punta derecha adentro de la pantalla, a la
 * derecha de la fila de quienes ya salieron y debajo del contador. Puro: se prueba sin placa de video.
 */
import { PerspectiveCamera, Vector3 } from "three";
import { camara3D, type Geometria3D } from "./carrera-3d-mapa";

/**
 * En una pantalla parada se apaga entero antes de quedar detrás de lo que va escrito, en unidades `u`: desde la izquierda, donde empieza la fila de
 * quienes ya salieron, y desde lo de arriba, adonde sube a medida que la cámara se acerca a la pista.
 */
export const DE_LA_FILA = [95, 140] as const, DE_LO_DE_ARRIBA = [0, 14] as const;
/**
 * Cuánto aire queda entre su punta y el borde de la pantalla, y entre él y lo de arriba, en `u`: justo al largar, con lo que se lo lee entero cerca de un
 * segundo más, y mientras la cámara termina de llegar a la pista.
 */
const AL_BORDE = 10, ABAJO_DE_LO_DE_ARRIBA = 55, ABAJO_AL_LLEGAR = 18;
/** Dónde queda el frente del grupo, en anchos de pantalla desde el medio, si nadie dice desde dónde se mira (`Geometria3D.posesAlLargar`). */
const FRENTE = 0.22;
/** Lo más bajo que va la tabla, en metros. */
const PISO = 1.2;
/**
 * Lo más ancho que se lo ve, en anchos de pantalla. Con pocas personas la cámara larga de más cerca: a su tamaño ocupaba dos tercios de un celular, y
 * entre que entraba por la derecha y se iba por la izquierda no llegaba a medio segundo.
 */
const MAS_ANCHO = 0.53;

/**
 * `mitad` es lo que mide para cada lado, `tope` lo que sube desde `y`, y `y` lo más alto que puede ir. Devuelve el medio, la altura y cuánto se lo
 * achica (`k`, de 0 a 1). Con la cámara de verdad, que se acerca y sigue al grupo, entra entero en todas las poses de `posesAlLargar`: con una sola
 * que no era la suya, con 12 personas nacía a medio apagar.
 */
export function dondeVaLaSalida(g: Geometria3D, { z, y, ...entero }: { z: number; y: number; mitad: number; tope: number }): { medio: number; y: number; k: number } {
  const { w, h, u } = g, v = new Vector3(), arriba = g.arribaHay ?? 0;
  const poses = g.posesAlLargar?.length ? g.posesAlLargar : [camara3D({ x: g.F0 - FRENTE * w, y: h / 2, zoom: 1, rot: 0 }, w, h, u, g.escGrupo ?? 0.5)];
  const camaras = poses.map((pose) => {
    const camara = new PerspectiveCamera((pose.fov * 180) / Math.PI, w / h, 0.1, 1000);
    camara.position.set(...pose.pos);
    camara.lookAt(...pose.mira);
    camara.updateMatrixWorld();
    return camara;
  });
  const cae = (camara: PerspectiveCamera, x: number, alto: number): { x: number; y: number } => {
    v.set(x, alto, z).project(camara);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const ancho = Math.max(...camaras.map((c) => cae(c, entero.mitad, y).x - cae(c, -entero.mitad, y).x)), k = Math.min(1, (MAS_ANCHO * w) / ancho), mitad = k * entero.mitad, tope = k * entero.tope;
  let medio = 0, va = y;
  // Con la perspectiva no es una cuenta sola: en unas pocas vueltas llega.
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const puntas = (): { a: { x: number; y: number }; b: { x: number; y: number }; metro: number }[] => camaras.map((c) => {
      const a = cae(c, medio - mitad, va + tope), b = cae(c, medio + mitad, va + tope);
      return { a, b, metro: (b.x - a.x) / (2 * mitad) };
    });
    // Contra el borde derecho, que es por donde más tarda en irse, y al largar sin meterse en la fila de la izquierda.
    const antes = puntas(), alLargar = antes[0]!;
    medio -= Math.min(Math.max(...antes.map(({ b, metro }) => (b.x - (w - AL_BORDE * u)) / metro)), (alLargar.a.x - (DE_LA_FILA[1] + AL_BORDE) * u) / alLargar.metro);
    // Sube hasta donde la cámara que menos lugar le deja lo tenga debajo de lo que va escrito.
    va = Math.max(PISO, Math.min(y, va - Math.max(...puntas().map(({ a, b, metro }, i) => (arriba + (i ? ABAJO_AL_LLEGAR : ABAJO_DE_LO_DE_ARRIBA) * u - Math.min(a.y, b.y)) / metro))));
  }
  return { medio, y: va, k };
}
