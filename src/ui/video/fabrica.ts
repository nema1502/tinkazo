/**
 * Donde se arma el video (#748): uno a la vez, por atrás de la página, y sigue aunque se cierre la pantalla que lo pidió.
 *
 * Guarda los últimos que salieron: volver a pedir el mismo lo da en el acto. No dibuja nada en la página: deja el cuadro que va
 * saliendo en `vista` y ocho de recuerdo en `tira`, y avisa a quien escuche. Cuando arranca otro sorteo se deja de armar, porque la
 * placa de video es del juego. Mientras arma, la pantalla no se apaga sola: con el celular bloqueado el video quedaría a medias.
 */

import type { Forma, SorteoDelVideo } from "../../video/tipos";
import { mantenerDespierta, soltarDespierta } from "../despierta";
import { cerrarElSonido } from "../../video-camino";
import { alArrancarOtroSorteo } from "./oir-el-arranque";
import { soltarElSonido, tomarElSonido } from "./sonido-del-toque";

export interface Pedido {
  /** El mismo video, la misma clave. */
  readonly clave: string;
  readonly sorteo: SorteoDelVideo;
  readonly forma: Forma;
  /** Si el final del juego se puede contar. */
  readonly conJuego: boolean;
}

export type Estado =
  | { readonly como: "nada" }
  | { readonly como: "armando"; readonly pedido: Pedido; readonly avance: number }
  | { readonly como: "listo"; readonly pedido: Pedido; readonly archivo: Blob }
  | { readonly como: "fallo"; readonly pedido: Pedido };

/** Lo que cambió: el estado, o un cuadro nuevo en `vista` y en `tira`. */
export type Aviso = "estado" | "cuadro";

export const CUADROS_DE_LA_TIRA = 8;
/** Cuántos videos se guardan mientras la página está abierta: unos cinco megas cada uno. */
export const SE_GUARDAN = 4;
/** El lado largo del cuadro que se muestra, en píxeles. El video sale del original, que mide el doble. */
const LADO = 640;
/** Qué parte del avance se lleva preparar todo, antes del primer cuadro (`src/video/index.ts`). */
const ABRIR = 0.12;
/** Se copia uno de cada tantos cuadros: alcanza para ver que se mueve. */
const CADA = 2;
/** Lo más que un video espera a que el anterior suelte lo suyo. Si no lo suelta, arranca igual. */
export const PLAZO_DEL_ANTERIOR = 5_000;
/** Si el video no avanza en todo este tiempo, con la página a la vista, no va a salir: se dice y queda la foto. */
export const SE_TRABO = 60_000;
/** Cada cuánto se mira si avanzó. */
const SE_MIRA = 5_000;

type Armar = (s: SorteoDelVideo, o: { forma: Forma; juego: "si puede" | "nunca"; senal: AbortSignal; contexto?: AudioContext; alAvanzar(k: number): void; alDibujar(lienzo: HTMLCanvasElement, cuadro: number): void }) => Promise<{ archivo: Blob }>;

/** El video baja recién acá, cuando ya lo pidieron. */
const deVerdad: Armar = async (s, o) => (await import("../../video")).armarVideo(s, o);

export interface Fabrica {
  estado(): Estado;
  /** Lo que se ve mientras se arma. */
  readonly vista: HTMLCanvasElement;
  readonly tira: readonly HTMLCanvasElement[];
  /** Cuántos cuadros de la tira ya salieron. */
  van(): number;
  /** Lo empieza a armar, o lo da en el acto si ya estaba. */
  pedir(p: Pedido): void;
  /** Lo deja a la mitad. Los que ya estaban listos se quedan. */
  dejar(): void;
  oir(fn: (que: Aviso) => void): () => void;
}

const lienzo = (): HTMLCanvasElement => document.createElement("canvas");

export function crearFabrica(armar: Armar = deVerdad): Fabrica {
  const oyentes = new Set<(que: Aviso) => void>(), listos = new Map<string, Blob>();
  const vista = lienzo(), tira = Array.from({ length: CUADROS_DE_LA_TIRA }, lienzo);
  let estado: Estado = { como: "nada" }, control: AbortController | null = null, van = 0, ultima: Promise<unknown> = Promise.resolve();

  const avisar = (que: Aviso): void => {
    for (const fn of [...oyentes]) fn(que);
  };
  // Aunque se cierre la burbuja, el trabajo sigue hasta que la fábrica cambia de estado.
  const preguntarAntesDeSalir = (ev: BeforeUnloadEvent): void => {
    ev.preventDefault();
    ev.returnValue = "";
  };
  const pasar = (e: Estado): void => {
    estado = e;
    if (e.como === "armando") {
      window.addEventListener("beforeunload", preguntarAntesDeSalir);
      mantenerDespierta("video");
    } else {
      window.removeEventListener("beforeunload", preguntarAntesDeSalir);
      soltarDespierta("video");
    }
    avisar("estado");
  };
  const limpiar = (forma: Forma): void => {
    van = 0;
    const [w, h] = forma === "vertical" ? [(LADO * 9) / 16, LADO] : [LADO, (LADO * 9) / 16];
    vista.width = w;
    vista.height = h;
    for (const c of tira) {
      c.width = Math.round(w / 4);
      c.height = Math.round(h / 4);
    }
  };
  const copiar = (de: HTMLCanvasElement, a: HTMLCanvasElement): void => {
    const c = a.getContext("2d");
    if (!c) return;
    c.imageSmoothingQuality = "medium";
    c.drawImage(de, 0, 0, a.width, a.height);
  };

  const pedir = (p: Pedido): void => {
    if (estado.como === "armando" && estado.pedido.clave === p.clave) return;
    control?.abort();
    control = null;
    const ya = listos.get(p.clave);
    if (ya) {
      // El más usado queda último, que es el que más dura.
      listos.delete(p.clave);
      listos.set(p.clave, ya);
      return pasar({ como: "listo", pedido: p, archivo: ya });
    }
    const mio = new AbortController(), { signal } = mio, antes = ultima, contexto = tomarElSonido();
    control = mio;
    limpiar(p.forma);
    pasar({ como: "armando", pedido: p, avance: 0 });
    let avance = 0, quieto = 0;
    const fallar = (): void => {
      control = null;
      pasar({ como: "fallo", pedido: p });
    };
    // Con la página escondida el video puede estar esperando a que vuelva: ese rato no cuenta.
    const mira = setInterval(() => {
      if (document.hidden || (quieto += SE_MIRA) < SE_TRABO) return;
      console.warn("[video] dejó de avanzar");
      mio.abort();
      fallar();
    }, SE_MIRA);
    const terminar = (): void => {
      clearInterval(mira);
      cerrarElSonido(contexto);
    };
    // También si se quedó esperando algo que no contesta: dejarlo suelta todo en el momento.
    signal.addEventListener("abort", terminar, { once: true });
    ultima = (async () => {
      // El que se dejó tiene que soltar la placa de video antes de que arranque este.
      await Promise.race([antes, new Promise((r) => setTimeout(r, PLAZO_DEL_ANTERIOR))]);
      try {
        signal.throwIfAborted();
        const { archivo } = await armar(p.sorteo, {
          forma: p.forma, juego: p.conJuego ? "si puede" : "nunca", senal: signal, ...(contexto ? { contexto } : {}),
          alAvanzar: (k) => {
            if (signal.aborted) return;
            quieto = 0;
            avance = k;
            estado = { como: "armando", pedido: p, avance: k };
          },
          alDibujar: (de, i) => {
            if (signal.aborted) return;
            // Si el video vuelve a empezar (el juego se cortó y va el micro), la tira también.
            if (i === 0) van = 0;
            const toca = van < CUADROS_DE_LA_TIRA && avance >= ABRIR + ((1 - ABRIR) * (van + 0.5)) / CUADROS_DE_LA_TIRA;
            if (toca) copiar(de, tira[van++] as HTMLCanvasElement);
            if (!toca && i % CADA) return;
            copiar(de, vista);
            avisar("cuadro");
          },
        });
        if (signal.aborted) return;
        listos.set(p.clave, archivo);
        for (const k of [...listos.keys()].slice(0, -SE_GUARDAN)) listos.delete(k);
        control = null;
        pasar({ como: "listo", pedido: p, archivo });
      } catch (e) {
        if (signal.aborted) return;
        console.warn("[video] no salió", e);
        fallar();
      } finally {
        terminar();
      }
    })();
  };

  const dejar = (): void => {
    control?.abort();
    control = null;
    soltarElSonido();
    if (estado.como !== "nada") pasar({ como: "nada" });
  };
  return {
    estado: () => estado, vista, tira, van: () => van, pedir, dejar,
    oir(fn) {
      oyentes.add(fn);
      return () => void oyentes.delete(fn);
    },
  };
}

let unica: Fabrica | null = null;
/** La de la página. Desde que arranca otro sorteo, lo que estaba a medias se deja. */
export function fabrica(): Fabrica {
  if (unica) return unica;
  const f = (unica = crearFabrica());
  alArrancarOtroSorteo(() => f.dejar());
  return f;
}
