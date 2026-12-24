import type { AparatoYConexion } from "../../games/engine";
import { permite3D, quiere3D } from "../../games/permite3d";
import type { Nivel3D } from "../../games/tres/calidad";

/**
 * Cuándo la vitrina muestra el juego en 3D y cuándo se queda con su imagen (#626). Puro, para probarlo.
 *
 * El 3D de la vitrina es un gusto, no hace falta para elegir: ante la duda queda la imagen, que ya está a la vista. Es más
 * exigente que el show, que es en 3D en todo aparato con WebGL: con la conexión lenta o con ahorro de datos no lo baja, y
 * tampoco va con movimiento reducido, con la batería baja ni en los aparatos que abren el show en el nivel bajo o en el mínimo.
 * En un celular tampoco: ahí se dibuja a la mitad de la nitidez de la pantalla, se ve más blando que la foto y gasta batería mientras se
 * arma la lista. Queda la foto, que se mueve despacio (`mundo.css`), y el 3D es del juego.
 *
 * Solo lee: nunca anota que el 3D no alcanzó (`CLAVE_SIN_3D`). Lo que no alcanza en la vitrina no le saca el 3D al show.
 */
export interface AparatoDeLaVitrina extends AparatoYConexion {
  /** Se pidió menos movimiento. */
  reducido: boolean;
  /** Pantalla de celular, angosta. Una tableta no: su foto no tiene tantos puntos y su placa suele dar. */
  celular: boolean;
  /** Con qué nivel abriría el show en este aparato (`nivelInicial3D`). */
  nivel: Nivel3D;
  /** Queda poca batería y no está enchufado. */
  bateriaBaja: boolean;
  /** `?motor=` de la dirección: con `3d`, quien prueba lo pidió a propósito, y con otro valor los juegos van en 2D. */
  motor: string | null;
}

export interface JuegoDeLaVitrina {
  /** El show de este juego se ve en 3D (`ofrece3D`). */
  ofrecido: boolean;
  /** Tiene su largada (`games/largadas/indice.ts`). */
  conLargada: boolean;
}

/** Por qué queda la imagen, o null si va el 3D. */
export type PorQueLaImagen = "juego" | "movimiento" | "aparato" | "celular" | "bateria" | "calidad";

export function porQueLaImagen(e: AparatoDeLaVitrina, j: JuegoDeLaVitrina): PorQueLaImagen | null {
  if (!j.conLargada || !quiere3D({ motor: e.motor, ofrecido: j.ofrecido })) return "juego";
  if (e.reducido) return "movimiento";
  const aPedido = e.motor === "3d";
  if (!permite3D(e) || e.ahorroDeDatos || (e.conexion !== null && e.conexion !== "4g")) return "aparato";
  if (aPedido) return null;
  // El mínimo es sin placa de video, con 2 GB o dos núcleos, o donde el show ya tropezó (`tres/calidad.ts`).
  if (e.nivel === "minima") return "aparato";
  if (e.celular) return "celular";
  if (e.bateriaBaja) return "bateria";
  return e.nivel === "baja" ? "calidad" : null;
}

/** Menos de una quinta parte y sin enchufar. Si el navegador no lo dice, no es baja. */
export const esBateriaBaja = (b: { level: number; charging: boolean } | null | undefined): boolean => !!b && !b.charging && b.level <= 0.2;

/** Cuadros por segundo de la vitrina, y cuánto dura uno en ms. */
export const CUADROS = 30;
export const CUADRO_MS = 1000 / CUADROS;
/** Con la mitad de los cuadros más lentos que esto (menos de 16 por segundo), el 3D se va y vuelve la imagen. */
const LENTO_MS = 62;
const ARRANQUE = 12;
const VENTANA = 45;

/** Mira si el 3D de la vitrina anda lento en este aparato. Avisa una sola vez. No anota nada en el navegador. */
export class RitmoDeLaVitrina {
  private vistos = 0;
  private readonly ventana: number[] = [];

  /** Suma lo que pasó entre dos cuadros dibujados. `true` si no alcanza. */
  cuadro(ms: number): boolean {
    if (++this.vistos <= ARRANQUE) return false;
    this.ventana.push(ms);
    if (this.ventana.length < VENTANA) return false;
    const orden = [...this.ventana].sort((a, b) => a - b);
    this.ventana.length = 0;
    return (orden[orden.length >> 1] ?? 0) > LENTO_MS;
  }

  /** Después de una pausa, lo que se venía contando no sigue. */
  pausa(): void {
    this.vistos = 0;
    this.ventana.length = 0;
  }
}
