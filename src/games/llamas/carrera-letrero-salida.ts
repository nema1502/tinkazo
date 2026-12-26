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
/** Cuánto aire queda al largar entre su punta y el borde de la pantalla, y entre él y lo de arriba, en `u`: con eso se lo lee entero cerca de un segundo más. */
const AL_BORDE = 10, ABAJO_DE_LO_DE_ARRIBA = 55;
/** Dónde pone la cámara al frente del grupo cuando larga, en anchos de pantalla desde el medio. */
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
 * achica (`k`, de 0 a 1).
 */
export function dondeVaLaSalida(g: Geometria3D, { z, y, ...entero }: { z: number; y: number; mitad: number; tope: number }): { medio: number; y: number; k: number } {
  const { w, h, u } = g, pose = g.poseAlLargar ?? camara3D({ x: g.F0 - FRENTE * w, y: h / 2, zoom: 1, rot: 0 }, w, h, u, g.escGrupo ?? 0.5), camara = new PerspectiveCamera((pose.fov * 180) / Math.PI, w / h, 0.1, 1000), v = new Vector3();
  camara.position.set(...pose.pos);
  camara.lookAt(...pose.mira);
  camara.updateMatrixWorld();
  const cae = (x: number, alto: number): { x: number; y: number } => {
    v.set(x, alto, z).project(camara);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const k = Math.min(1, (MAS_ANCHO * w) / (cae(entero.mitad, y).x - cae(-entero.mitad, y).x)), mitad = k * entero.mitad, tope = k * entero.tope;
  let medio = 0, va = y;
  // Con la perspectiva no es una cuenta sola: en unas pocas vueltas llega.
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const a = cae(medio - mitad, va + tope), b = cae(medio + mitad, va + tope), metro = (b.x - a.x) / (2 * mitad);
    // Contra el borde derecho, que es por donde más tarda en irse, y sin meterse en la fila de la izquierda.
    medio -= Math.min(b.x - (w - AL_BORDE * u), a.x - (DE_LA_FILA[1] + AL_BORDE) * u) / metro;
    const alto = Math.min(cae(medio - mitad, va + tope).y, cae(medio + mitad, va + tope).y);
    va = Math.max(PISO, Math.min(y, va - ((g.arribaHay ?? 0) + ABAJO_DE_LO_DE_ARRIBA * u - alto) / metro));
  }
  return { medio, y: va, k };
}
