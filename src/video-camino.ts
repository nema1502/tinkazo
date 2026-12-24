/**
 * Si este navegador puede armar el video del sorteo (#748), y con qué. Es lo que hace falta para ofrecer el botón, así que no baja ni
 * arma nada y va fuera de `src/video/`, que no baja al abrir ninguna página. Con qué se arma cada camino, en `video/codificar.ts`.
 */

import { hasWebGL } from "./games/webgl";

export type Forma = "vertical" | "horizontal";

export interface Medida {
  readonly ancho: number;
  readonly alto: number;
  /**
   * Lo que tapan los botones de un estado, en píxeles: arriba, la barra y el nombre de quien lo subió. Abajo, la respuesta. Ni un
   * texto ni el QR van ahí.
   */
  readonly arriba: number;
  readonly abajo: number;
}

export const MEDIDAS_DEL_VIDEO: Readonly<Record<Forma, Medida>> = {
  vertical: { ancho: 720, alto: 1280, arriba: 180, abajo: 220 },
  horizontal: { ancho: 1280, alto: 720, arriba: 40, abajo: 40 },
};

export const CUADROS_POR_SEGUNDO = 30;

export type Camino = "codificador" | "grabador" | "mudo";

/** El perfil base, sin cuadros que miren para adelante: lo decodifica cualquier teléfono. Nivel 3.1, que es 1280 por 720 a 30. */
const H264 = "avc1.42E01F";
const AAC = "mp4a.40.2";
/** Lo que pesa cada segundo de imagen y de sonido, en bits. Con 16 segundos el archivo queda por debajo de 8 MB. */
export const BITS_DE_IMAGEN = 3_300_000;
export const BITS_DE_SONIDO = 128_000;
export const FRECUENCIA = 48_000;
export const CANALES = 2;
export const GRABADO = `video/mp4;codecs=${H264},${AAC}`;

export const deImagen = ({ ancho, alto }: Medida): VideoEncoderConfig => ({ codec: H264, width: ancho, height: alto, bitrate: BITS_DE_IMAGEN, framerate: CUADROS_POR_SEGUNDO, latencyMode: "quality", avc: { format: "avc" } });
export const deSonido: AudioEncoderConfig = { codec: AAC, sampleRate: FRECUENCIA, numberOfChannels: CANALES, bitrate: BITS_DE_SONIDO };

/** Si el navegador graba un lienzo en MP4. */
export const puedeGrabar = (): boolean => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(GRABADO);

const puede = async (preguntar: () => Promise<{ supported?: boolean }>): Promise<boolean> => {
  try {
    return (await preguntar()).supported === true;
  } catch {
    return false;
  }
};
/** Si el navegador codifica la imagen cuadro por cuadro, haga o no el sonido. */
export const codificaLaImagen = async (m: Medida): Promise<boolean> => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined" && (await puede(() => VideoEncoder.isConfigSupported(deImagen(m))));

/** Con qué se arma el video en este navegador, o null si no hay con qué. No baja ni arma nada. */
export async function caminoDelVideo(m: Medida): Promise<Camino | null> {
  if (typeof CanvasRenderingContext2D === "undefined" || !("roundRect" in CanvasRenderingContext2D.prototype) || !hasWebGL()) return null;
  const imagen = await codificaLaImagen(m);
  if (imagen && typeof AudioEncoder !== "undefined" && (await puede(() => AudioEncoder.isConfigSupported(deSonido)))) return "codificador";
  if (puedeGrabar()) return "grabador";
  return imagen ? "mudo" : null;
}

/** Por dónde pasa el sonido al grabar en vivo, o null si el navegador no lo da. Quien lo abre lo cierra. */
export function abrirElSonido(): AudioContext | null {
  try {
    return new AudioContext();
  } catch {
    return null;
  }
}
export const cerrarElSonido = (contexto: AudioContext | null | undefined): void => {
  if (contexto && contexto.state !== "closed") void contexto.close().catch(() => undefined);
};
