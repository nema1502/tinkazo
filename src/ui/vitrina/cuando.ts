import type { AparatoYConexion } from "../../games/engine";
import { permite3D, quiere3D } from "../../games/permite3d";
import type { Nivel3D } from "../../games/tres/calidad";

/**
 * Cuándo la vitrina muestra el juego en 3D y cuándo se queda con su imagen (#626). Puro, para probarlo.
 *
 * El 3D de la vitrina es un gusto, no hace falta para elegir: ante la duda queda la imagen, que ya está a la vista. Es más
 * exigente que el show, que es en 3D en todo aparato con WebGL: con la conexión lenta o con ahorro de datos no lo baja, y
 * tampoco va con movimiento reducido, con la batería baja ni en los aparatos que abren el show en el nivel bajo o en el mínimo.
 * En un celular que sí puede, el juego se arma una sola vez con la gente de la lista y se dibuja con los puntos de su pantalla (`vaQuieta`). Se
 * mueve un rato al aparecer y cada vez que se toca la pantalla (`VIDA_MS`), a pocos cuadros, y después queda quieto: nítido, vivo y sin gastar
 * mientras nadie lo mira. Lo pasea siempre la cámara de `quieta.css`, como a la foto.
 *
 * Solo lee: nunca anota que el 3D no alcanzó (`CLAVE_SIN_3D`). Lo que no alcanza en la vitrina no le saca el 3D al show.
 */
export interface AparatoDeLaVitrina extends AparatoYConexion {
  /** Se pidió menos movimiento. */
  reducido: boolean;
  /** Es un celular (`esCelular`). Una tableta no: su placa suele dar para el 3D en vivo. */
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
export type PorQueLaImagen = "juego" | "movimiento" | "aparato" | "bateria" | "calidad";

export function porQueLaImagen(e: AparatoDeLaVitrina, j: JuegoDeLaVitrina): PorQueLaImagen | null {
  if (!j.conLargada || !quiere3D({ motor: e.motor, ofrecido: j.ofrecido })) return "juego";
  if (e.reducido) return "movimiento";
  const aPedido = e.motor === "3d";
  if (!permite3D(e) || e.ahorroDeDatos || (e.conexion !== null && e.conexion !== "4g")) return "aparato";
  if (aPedido) return null;
  // El mínimo es sin placa de video, con 2 GB o dos núcleos, o donde el show ya tropezó (`tres/calidad.ts`).
  if (e.nivel === "minima") return "aparato";
  if (e.bateriaBaja) return "bateria";
  return e.nivel === "baja" ? "calidad" : null;
}

/** Un celular: se toca con el dedo y su pantalla es chica. Una compu con la ventana baja, o con el zoom al 200 %, también mide poco, y no lo es. */
export const esCelular = (conElDedo: boolean, ancho: number, alto: number): boolean => conElDedo && Math.min(ancho, alto) <= 520;

/** El juego se arma una vez, se mueve de a ratos y queda quieto. Quien prueba con `?motor=3d` lo pidió en vivo. */
export const vaQuieta = (e: Pick<AparatoDeLaVitrina, "celular" | "motor">): boolean => e.celular && e.motor !== "3d";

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

/** Cuánto se mueve la escena de un celular cuando aparece y después de cada toque, y cada cuánto se dibuja mientras tanto. */
export const VIDA_MS = 4000;
export const CUADRO_DE_VIDA_MS = 1000 / 12;
/** Después de un toque no se dibuja nada por este rato: el teléfono entero es para contestarle al dedo. */
export const PRIMERO_EL_DEDO_MS = 350;
/**
 * Si después de dibujar la página tarda más que esto en volver, se nota al tocar. Y con esto, muchísimo. Lo que tarda se cuenta en cuadros de
 * pantalla enteros: a 60 por segundo, dos son 33 ms y tres son 50 con unas décimas de más o de menos, así que la raya va entre los dos.
 */
const SE_NOTA_MS = 40, SE_TRABA_MS = 150;
/** De los últimos tantos cuadros, cuántos lentos alcanzan para frenar. */
const SE_MIRAN = 6, LENTOS = 3;

/**
 * Mira si dibujar la escena frena a la página en este celular. Si la frena, queda quieta: nítida igual, y sin gastar. Así moverla nunca le saca
 * fluidez a quien está armando su lista.
 */
export class FrenoDeLaVida {
  private vistos = 0;
  private readonly ultimos: number[] = [];

  /** Suma lo que la página tardó en volver después de un cuadro. `true` si no alcanza. */
  cuadro(ms: number): boolean {
    // El primero después de estar quieta siempre tarda más.
    if (++this.vistos === 1) return false;
    this.ultimos.push(ms > SE_TRABA_MS ? 2 : ms > SE_NOTA_MS ? 1 : 0);
    if (this.ultimos.length > SE_MIRAN) this.ultimos.shift();
    if (this.ultimos.reduce((suma, x) => suma + x, 0) < LENTOS) return false;
    // Ese juego ya queda quieto: el que sigue empieza de cero.
    this.ultimos.length = 0;
    return true;
  }

  /** Vuelve a moverse después de estar quieta. */
  vuelve(): void {
    this.vistos = 0;
  }
}
