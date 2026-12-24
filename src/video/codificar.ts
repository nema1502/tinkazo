/**
 * De los cuadros y el sonido al archivo, con lo que tenga el navegador.
 *
 * - **Codificador**: `VideoEncoder` y `AudioEncoder`. Cuadro por cuadro, sin mirar el reloj. Es el camino de casi todos.
 * - **Grabador**: `MediaRecorder` sobre el lienzo, en tiempo real, para el navegador que codifica la imagen y no el sonido.
 * - **Mudo**: el codificador sin sonido, para el que no sabe hacer AAC de ninguna manera. WhatsApp lo acepta igual.
 *
 * Los tres dan un MP4 con H.264. Si no se puede ninguno, `caminoDelVideo` devuelve null y quien llama ofrece la foto.
 */

import { hasWebGL } from "../games/webgl";
import { oDejar } from "./dejar";
import { armarMp4, POR_PAQUETE, type Muestra } from "./mp4";
import { CUADROS_POR_SEGUNDO, type Medida } from "./tipos";

export type Camino = "codificador" | "grabador" | "mudo";

/** El perfil base, sin cuadros que miren para adelante: lo decodifica cualquier teléfono. Nivel 3.1, que es 1280 por 720 a 30. */
const H264 = "avc1.42E01F";
const AAC = "mp4a.40.2";
/** Lo que pesa cada segundo de imagen y de sonido, en bits. Con 16 segundos el archivo queda por debajo de 8 MB. */
const BITS_DE_IMAGEN = 3_300_000;
const BITS_DE_SONIDO = 128_000;
export const FRECUENCIA = 48_000;
const CANALES = 2;
/** Cada cuántos cuadros va uno entero. */
const CADA_CLAVE = CUADROS_POR_SEGUNDO * 2;
/** Cuántos cuadros esperan en el codificador, como mucho: cada uno ocupa casi 4 MB. */
const EN_ESPERA = 3;
const GRABADO = `video/mp4;codecs=${H264},${AAC}`;

const deImagen = ({ ancho, alto }: Medida): VideoEncoderConfig => ({ codec: H264, width: ancho, height: alto, bitrate: BITS_DE_IMAGEN, framerate: CUADROS_POR_SEGUNDO, latencyMode: "quality", avc: { format: "avc" } });
const deSonido: AudioEncoderConfig = { codec: AAC, sampleRate: FRECUENCIA, numberOfChannels: CANALES, bitrate: BITS_DE_SONIDO };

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

const bytes = (d: AllowSharedBufferSource): Uint8Array => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice());

/** Le devuelve el turno a la página entre cuadro y cuadro. Con la pestaña escondida un temporizador esperaría un segundo cada vez. */
export function respirar(): Promise<void> {
  return new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      ok();
    };
    port2.postMessage(null);
  });
}

/** Espera esos milisegundos, o hasta que la página se esconda o vuelva: con la página escondida un temporizador se atrasa. */
const dormir = (ms: number): Promise<void> => new Promise((ok) => {
  const listo = (): void => {
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", listo);
    ok();
  }, reloj = setTimeout(listo, ms);
  document.addEventListener("visibilitychange", listo);
});

export interface Trabajo {
  readonly medida: Medida;
  readonly lienzo: HTMLCanvasElement;
  /** Dibuja el cuadro `i` en el lienzo. Se piden todos, en orden. */
  dibujar(i: number): Promise<void>;
  readonly cuadros: number;
  /** Solo al grabar en vivo: deja listo lo que tarda, antes de que corra la cinta. Falla si el aparato no llega. */
  preparar?(avance: (k: number) => void): Promise<void>;
  /** Compone el sonido. Se pide una vez, y puede correr mientras se dibuja. */
  sonido(avance?: (k: number) => void): Promise<AudioBuffer | null>;
  /** El sonido estaba y no se pudo codificar: el video va mudo. */
  quedoMudo?(): void;
  readonly senal?: AbortSignal;
  /** De 0 a 1. */
  avance(k: number): void;
}

/** Hasta dónde llega el avance con todos los cuadros dibujados: falta juntar el sonido. */
const DIBUJADO = 0.96;
/** Al grabar en vivo, hasta dónde llega el avance con el sonido hecho y con todo repasado. Lo que sigue tarda lo que dura el video. */
const CON_SONIDO = 0.1, REPASADO = 0.3;

/** El camino de siempre: cada cuadro se dibuja, se codifica y se suelta. El sonido se compone al mismo tiempo, fuera de la página. */
export async function conCodificador(t: Trabajo, conSonido: boolean): Promise<Blob> {
  let fallo: unknown = null, ajuste: Uint8Array | null = null;
  const muestras: Muestra[] = [];
  const codificador = new VideoEncoder({
    output: (parte, datos) => {
      const d = datos?.decoderConfig?.description;
      if (d) ajuste = bytes(d);
      const suyos = new Uint8Array(parte.byteLength);
      parte.copyTo(suyos);
      muestras.push({ datos: suyos, clave: parte.type === "key" });
    },
    error: (e) => { fallo = e; },
  });
  const revisar = (): void => {
    t.senal?.throwIfAborted();
    if (fallo) throw fallo;
  };
  const suena = conSonido ? t.sonido() : null;
  // Si se deja a la mitad nadie lo espera: lo que falle ahí no queda suelto.
  suena?.catch(() => undefined);
  try {
    codificador.configure(deImagen(t.medida));
    for (let i = 0; i < t.cuadros; i++) {
      revisar();
      await t.dibujar(i);
      const cuadro = new VideoFrame(t.lienzo, { timestamp: Math.round((i * 1e6) / CUADROS_POR_SEGUNDO), duration: Math.round(1e6 / CUADROS_POR_SEGUNDO) });
      try {
        codificador.encode(cuadro, { keyFrame: i % CADA_CLAVE === 0 });
      } finally {
        cuadro.close();
      }
      t.avance((DIBUJADO * (i + 1)) / t.cuadros);
      do await respirar(); while (codificador.encodeQueueSize > EN_ESPERA && !fallo && !t.senal?.aborted);
    }
    await codificador.flush();
    revisar();
  } finally {
    if (codificador.state !== "closed") codificador.close();
  }
  if (!ajuste || muestras.length !== t.cuadros) throw new Error("el codificador no devolvió todos los cuadros");
  const audio = await oDejar(Promise.resolve(suena), t.senal);
  revisar();
  // Un navegador puede decir que hace AAC y fallar al hacerlo: el video sale igual, sin sonido.
  const { ancho, alto } = t.medida, pista = audio && (await codificarSonido(audio, t.senal).catch((e: unknown) => {
    t.senal?.throwIfAborted();
    console.warn("[video] el sonido no se pudo codificar, va sin él", e);
    t.quedoMudo?.();
    return null;
  }));
  t.avance(1);
  return new Blob([armarMp4({ ancho, alto, porSegundo: CUADROS_POR_SEGUNDO, ajuste, muestras }, pista)], { type: "video/mp4" });
}

/** El `AudioSpecificConfig` de AAC simple, para el navegador que no lo devuelve: tipo 2, 48.000 por segundo y dos canales. */
const AJUSTE_AAC = Uint8Array.of((2 << 3) | (3 >> 1), ((3 & 1) << 7) | (CANALES << 3));

async function codificarSonido(audio: AudioBuffer, senal?: AbortSignal): Promise<NonNullable<Parameters<typeof armarMp4>[1]>> {
  let fallo: unknown = null, ajuste: Uint8Array = AJUSTE_AAC;
  const muestras: Uint8Array[] = [];
  const codificador = new AudioEncoder({
    output: (parte, datos) => {
      const d = datos?.decoderConfig?.description;
      if (d) ajuste = bytes(d);
      const suyos = new Uint8Array(parte.byteLength);
      parte.copyTo(suyos);
      muestras.push(suyos);
    },
    error: (e) => { fallo = e; },
  });
  try {
    codificador.configure(deSonido);
    const TROZO = POR_PAQUETE * 24;
    for (let desde = 0; desde < audio.length; desde += TROZO) {
      senal?.throwIfAborted();
      if (fallo) throw fallo;
      const n = Math.min(TROZO, audio.length - desde), datos = new Float32Array(n * CANALES);
      for (let k = 0; k < CANALES; k++) datos.set(audio.getChannelData(Math.min(k, audio.numberOfChannels - 1)).subarray(desde, desde + n), k * n);
      const trozo = new AudioData({ format: "f32-planar", sampleRate: FRECUENCIA, numberOfFrames: n, numberOfChannels: CANALES, timestamp: Math.round((desde * 1e6) / FRECUENCIA), data: datos });
      codificador.encode(trozo);
      trozo.close();
      await respirar();
    }
    await codificador.flush();
    if (fallo) throw fallo;
  } finally {
    if (codificador.state !== "closed") codificador.close();
  }
  return { frecuencia: FRECUENCIA, canales: CANALES, ajuste, muestras, relleno: Math.max(0, muestras.length * POR_PAQUETE - audio.length) };
}

/** Espera a que la página se vea otra vez, o a que se cancele. */
export const volver = (senal?: AbortSignal): Promise<void> => new Promise((ok, mal) => {
  const mirar = (): void => {
    if (!document.hidden) terminar(ok);
  };
  const cortar = (): void => terminar(() => mal(senal?.reason));
  const terminar = (fin: () => void): void => {
    document.removeEventListener("visibilitychange", mirar);
    senal?.removeEventListener("abort", cortar);
    fin();
  };
  document.addEventListener("visibilitychange", mirar);
  senal?.addEventListener("abort", cortar);
  mirar();
});

/** Lo más que se espera a que el sonido prenda. Safari, fuera de un toque, no dice que no: deja la pregunta sin contestar. */
export const PLAZO_DEL_SONIDO = 1500;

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

/** Prende el sonido. Contesta siempre: si anda, o falso cuando vence el plazo. Falla solo si el video se deja. */
export async function prender(contexto: AudioContext, senal?: AbortSignal, plazo = PLAZO_DEL_SONIDO): Promise<boolean> {
  const anda = (): boolean => contexto.state === "running";
  senal?.throwIfAborted();
  if (!anda()) await sinColgarse(contexto.resume(), senal, plazo);
  senal?.throwIfAborted();
  return anda();
}

/**
 * El camino, ya sabiendo si el sonido prende. Si para grabar en vivo no prende, el mismo navegador codifica la imagen sola: sale mudo,
 * cuadro por cuadro y con el final del juego. Si tampoco codifica, se graba sin sonido.
 */
export async function segunElSonido(camino: Camino, m: Medida, contexto: AudioContext | null, senal?: AbortSignal): Promise<Camino> {
  if (camino !== "grabador" || (contexto && (await prender(contexto, senal)))) return camino;
  return (await codificaLaImagen(m)) ? "mudo" : camino;
}

/** Espera a que eso termine, bien o mal, a que se deje el video o a que venza el plazo: lo que pase primero. */
const sinColgarse = (que: Promise<unknown>, senal?: AbortSignal, plazo = PLAZO_DEL_SONIDO): Promise<void> => new Promise((ok) => {
  const fin = (): void => {
    clearTimeout(reloj);
    senal?.removeEventListener("abort", fin);
    ok();
  }, reloj = setTimeout(fin, plazo);
  senal?.addEventListener("abort", fin);
  que.then(fin, fin);
});

/**
 * El camino de respaldo: el lienzo se graba mientras corre, con el sonido al lado. Tarda lo que dura el video. Manda el reloj: si el
 * aparato se atrasa, saltea los cuadros que ya pasaron en vez de estirar la imagen, y así cada golpe cae con su sonido. `contexto`: el
 * sonido, abierto en el toque de la persona. Sin él, o si no prende, el video sale mudo.
 */
export async function conGrabador(t: Trabajo, contexto: AudioContext | null): Promise<Blob> {
  const compuesto = contexto && (await oDejar(t.sonido((k) => t.avance(CON_SONIDO * k)), t.senal));
  t.avance(CON_SONIDO);
  await t.preparar?.((k) => t.avance(CON_SONIDO + (REPASADO - CON_SONIDO) * k));
  t.avance(REPASADO);
  const audio = contexto && compuesto && (await prender(contexto, t.senal)) ? compuesto : null;
  if (!audio) t.quedoMudo?.();
  const cinta = t.lienzo.captureStream(CUADROS_POR_SEGUNDO), fuente = audio && contexto ? contexto.createBufferSource() : null;
  try {
    if (audio && contexto && fuente) {
      const salida = contexto.createMediaStreamDestination();
      fuente.buffer = audio;
      fuente.connect(salida);
      for (const pista of salida.stream.getAudioTracks()) cinta.addTrack(pista);
    }
    const grabador = new MediaRecorder(cinta, { mimeType: GRABADO, videoBitsPerSecond: BITS_DE_IMAGEN, audioBitsPerSecond: BITS_DE_SONIDO }), partes: Blob[] = [];
    grabador.ondataavailable = (e) => void (e.data.size && partes.push(e.data));
    const fin = new Promise<void>((ok, mal) => {
      grabador.onstop = () => ok();
      grabador.onerror = () => mal(new Error("no se pudo grabar"));
    });
    await t.dibujar(0);
    grabador.start();
    fuente?.start();
    let cero = performance.now();
    for (let i = 1; i < t.cuadros; i = Math.max(i + 1, Math.min(t.cuadros - 1, Math.floor(((performance.now() - cero) * CUADROS_POR_SEGUNDO) / 1000)))) {
      t.senal?.throwIfAborted();
      if (document.hidden) {
        // Con la página escondida el navegador frena las esperas: se deja de grabar hasta que vuelve, y nada se corre.
        const seFue = performance.now();
        grabador.pause();
        if (contexto && audio) await sinColgarse(contexto.suspend(), t.senal);
        await volver(t.senal);
        if (contexto && audio) await prender(contexto, t.senal);
        grabador.resume();
        cero += performance.now() - seFue;
      }
      const falta = cero + (i * 1000) / CUADROS_POR_SEGUNDO - performance.now();
      if (falta > 1) await dormir(falta);
      await t.dibujar(i);
      t.avance(REPASADO + ((1 - REPASADO) * (i + 1)) / t.cuadros);
    }
    await new Promise((r) => setTimeout(r, 1000 / CUADROS_POR_SEGUNDO));
    grabador.stop();
    await fin;
    return new Blob(partes, { type: "video/mp4" });
  } finally {
    for (const pista of cinta.getTracks()) pista.stop();
  }
}
