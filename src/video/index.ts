/**
 * El video del sorteo (#31): qué se sorteaba, el final del juego tal como pasó y quien ganó, con el QR para comprobarlo.
 *
 * Se arma en el aparato de quien lo pide, después del sorteo: ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora
 * de cada cuadro, así que el mismo sorteo da el mismo video. Este módulo se baja con `import()` recién cuando alguien toca el botón.
 */

import { videoDescarga } from "../flags";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { elAparatoPuede } from "./aparato";
import { carasDe } from "./caras";
import { caminoDelVideo, conCodificador, conGrabador, FRECUENCIA, respirar, type Camino, type Trabajo } from "./codificar";
import { CABEN, escenaDeQuienGano } from "./escena-gana";
import { escenaDelJuego } from "./escena-juego";
import { escenaDelMicro } from "./escena-micro";
import { CAEN_EN, escenaDelPremio } from "./escena-premio";
import { guionDe } from "./guion";
import { abrirElJuego } from "./juego";
import { nombresCortos } from "./letra";
import { COLOR, lienzoNuevo, suave, telon } from "./lienzo";
import { munecosDe, type Munecos } from "./munecos";
import { componer } from "./sonido";
import { CUADROS_POR_SEGUNDO, MEDIDAS_DEL_VIDEO, type Escena, type Forma, type SorteoDelVideo } from "./tipos";
import { saleEnElVideo } from "./trato";

export { caminoDelVideo, type Camino } from "./codificar";
export { MEDIDAS_DEL_VIDEO, type Forma, type GanoEnElVideo, type SorteoDelVideo } from "./tipos";

export interface OpcionesDelVideo {
  readonly forma?: Forma;
  /** De 0 a 1, para mostrar cuánto va. */
  alAvanzar?(k: number): void;
  /** Para dejar de armarlo. La promesa falla con el motivo de la señal. */
  readonly senal?: AbortSignal;
  /** El final del juego en 3D: si el aparato puede (lo normal), siempre con toda la calidad (para armar muestras) o nunca. */
  readonly juego?: "si puede" | "siempre" | "nunca";
  /** Mira cada cuadro ya dibujado, en orden. Para las muestras y las pruebas. */
  alDibujar?(lienzo: HTMLCanvasElement, cuadro: number): void | Promise<void>;
}

export interface VideoArmado {
  readonly archivo: Blob;
  readonly camino: Camino;
  readonly segundos: number;
  /** Lo que se vio en el medio. */
  readonly medio: "juego" | "micro";
  /** El segundo en que aparece quien ganó. */
  readonly golpe: number;
  /** Cuánto tardó, en milisegundos. */
  readonly tardo: number;
}

/** Lo que mide el QR, en píxeles del video. */
const LADO_DEL_QR = 230;
/** Qué parte del avance se lleva preparar todo, antes del primer cuadro. */
const ABRIR = 0.12;
/** De esa parte, dónde terminan los muñecos y dónde termina de abrirse el juego. */
const CON_MUNECOS = 0.4, CON_JUEGO = 0.9;
/** Cuántos cuadros del juego se miden antes de decidir si el aparato llega, y cuánto puede llevar cada uno. */
const SE_MIDEN = 10;
const TOPE_POR_CUADRO = 90;

/** Lo más oscuro que ve quien no puede con el 3D es la noche del micro: nunca un juego en 2D. */
async function escenaDelMedio(s: SorteoDelVideo, o: OpcionesDelVideo, caras: ReturnType<typeof carasDe>, dibujos: readonly Dibujo[], enVivo: boolean, munecos: Munecos | null): Promise<{ escena: Escena; medio: VideoArmado["medio"] }> {
  const m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], cortos = nombresCortos(s.participantes), modo = o.juego ?? "si puede";
  const micro = async (): Promise<{ escena: Escena; medio: "micro" }> => ({ escena: await escenaDelMicro(s, m, caras, cortos, dibujos, munecos), medio: "micro" });
  // Al grabar en vivo no se puede ir más lento que el reloj: el juego entero, con su codificación al lado, no entra en un teléfono.
  if (modo === "nunca" || (enVivo && modo !== "siempre")) return micro();
  try {
    if (!saleEnElVideo(s.juego) || (modo !== "siempre" && !(await elAparatoPuede(s.juego)))) return await micro();
    const fuente = await abrirElJuego(s, m, { comoConPlaca: modo === "siempre", senal: o.senal, avance: (k) => o.alAvanzar?.(ABRIR * (CON_MUNECOS + (CON_JUEGO - CON_MUNECOS) * k)) });
    if (modo !== "siempre") {
      // Los primeros cuadros pagan el arranque: se miden repitiendo el mismo, sin mover el juego.
      const { lienzo: chico, c } = lienzoNuevo(8, 8), cero = performance.now();
      for (let i = 0; i < SE_MIDEN; i++) {
        c.drawImage(fuente.repetir(), 0, 0, 8, 8);
        await respirar();
      }
      // Leer un punto espera a que la placa termine de verdad.
      c.getImageData(0, 0, 1, 1);
      chico.width = 0;
      if ((performance.now() - cero) / SE_MIDEN > TOPE_POR_CUADRO) {
        fuente.soltar();
        return await micro();
      }
    }
    return { escena: escenaDelJuego(s, m, fuente, caras, cortos, dibujos, munecos), medio: "juego" };
  } catch (e) {
    o.senal?.throwIfAborted();
    console.warn("[video] el juego no se pudo volver a jugar, va el micro", e);
    return micro();
  }
}

/** Arma el video. Falla si el navegador no puede (`caminoDelVideo` lo dice antes) o si se cancela. */
export async function armarVideo(s: SorteoDelVideo, o: OpcionesDelVideo = {}): Promise<VideoArmado> {
  if (!videoDescarga()) throw new Error("el video del sorteo está apagado");
  if (!s.ganaron.length) throw new Error("sin nadie que haya ganado no hay video");
  const cero = performance.now(), m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], camino = await caminoDelVideo(m);
  if (!camino) throw new Error("este navegador no puede armar un video");
  o.alAvanzar?.(ABRIR * 0.05);
  const dibujos = s.ganaron.map((g) => g.dibujo ?? cualPremio(g.premio, s.idioma)), { lienzo, c } = lienzoNuevo(m.ancho, m.alto);
  const [{ qrLienzo }, { conOrigen }] = await Promise.all([import("../ui/qr"), import("../contar")]);
  // Con el enlace muy largo cada cuadrito mide menos de tres píxeles y ningún teléfono lo lee: entonces va la dirección escrita.
  const qr = await qrLienzo(conOrigen(s.enlace, "video"), LADO_DEL_QR, 1), seLee = qr !== null && qr.modulo >= 3 && qr.canvas.width <= LADO_DEL_QR;
  // Los premios distintos, en el orden en que se dieron: el podio no repite el mismo tres veces.
  const distintos = s.ganaron.length > 1 && new Set(dibujos).size > 1 ? [...new Set(dibujos)] : dibujos.slice(0, 1);
  const caras = carasDe(s.participantes), munecos = await munecosDe(caras, s.ganaron.slice(0, CABEN).map((g) => g.persona), {
    siempre: o.juego === "siempre", senal: o.senal, alAvanzar: (k) => o.alAvanzar?.(ABRIR * (0.05 + (CON_MUNECOS - 0.05) * k)),
  });
  o.senal?.throwIfAborted();
  const premio = escenaDelPremio(s, m, caras, distintos, munecos), { escena: medio, medio: cual } = await escenaDelMedio(s, o, caras, dibujos, camino === "grabador", munecos);
  o.alAvanzar?.(ABRIR);
  const escenas = [premio, medio, escenaDeQuienGano(s, m, caras, dibujos, seLee ? qr : null, munecos)];
  const guion = guionDe(escenas.map((e) => e.segundos)), { cuadros, segundos } = guion, [, desde = 0, golpe = 0] = guion.empieza;

  const trabajo: Trabajo = {
    medida: m, lienzo, senal: o.senal, cuadros,
    async dibujar(i) {
      const { escena, t, cierra, abre } = guion.en(i);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      await escenas[escena]?.dibujar(c, t);
      // La pantalla se cierra en cuadritos y se abre en la escena que sigue. Antes de quien ganó se cierra en su amarillo.
      telon(c, m, suave(cierra), escena ? COLOR.amarillo : COLOR.noche);
      telon(c, m, suave(abre));
      await o.alDibujar?.(lienzo, i);
    },
    async sonido() {
      try {
        return await componer({ segundos, golpe, caidas: CAEN_EN.slice(0, distintos.length), juego: [desde, golpe], semilla: parseInt(s.ronda.randomness.slice(0, 8), 16) | 0, corre: cual === "juego" }, FRECUENCIA);
      } catch (e) {
        console.warn("[video] va sin sonido", e);
        return null;
      }
    },
    avance: (k) => o.alAvanzar?.(ABRIR + k * (1 - ABRIR)),
  };
  try {
    const archivo = camino === "grabador" ? await conGrabador(trabajo) : await conCodificador(trabajo, camino === "codificador");
    return { archivo, camino, segundos, medio: cual, golpe, tardo: performance.now() - cero };
  } catch (e) {
    // El juego se quedó sin su escena a la mitad (el aparato soltó la placa de video): se arma de nuevo con el micro.
    if (cual !== "juego" || o.senal?.aborted || o.juego === "siempre") throw e;
    console.warn("[video] el juego se cortó, va el micro", e);
    return await armarVideo(s, { ...o, juego: "nunca" });
  } finally {
    for (const e of escenas) e.soltar?.();
    lienzo.width = lienzo.height = 0;
  }
}
