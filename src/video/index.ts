/**
 * El video del sorteo (#31, #748), dirigido como el tráiler de un juego: el premio que cae, la gente, el final del juego tal como
 * pasó, la foto de llegada y quien ganó, con el QR para comprobarlo.
 *
 * Se arma en el aparato de quien lo pide, después del sorteo: ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora
 * de cada cuadro, así que el mismo sorteo da el mismo video. Este módulo se baja con `import()` recién cuando alguien toca el botón.
 */

import { videoDescarga } from "../flags";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { cargarPremios, PLAZO } from "../premios-vivos/lienzo";
import { elAparatoPuede } from "./aparato";
import { carasDe } from "./caras";
import { abrirElSonido, caminoDelVideo, cerrarElSonido, conCodificador, conGrabador, FRECUENCIA, puedeGrabar, respirar, segunElSonido, type Camino, type Trabajo } from "./codificar";
import { DURA } from "./compas";
import { traerLasPiezas } from "./cuerpos";
import { escenaDeLaFoto } from "./escena-foto";
import { escenaDeQuienGano, LADO_DEL_QR } from "./escena-gana";
import { escenaDelGancho } from "./escena-gancho";
import { escenaDeLaGente } from "./escena-gente";
import { escenaDelJuego } from "./escena-juego";
import { escenaDelMicro } from "./escena-micro";
import { guionDe } from "./guion";
import { abrirElJuego, type FuenteDelJuego } from "./juego";
import { nombresCortos } from "./letra";
import { lienzoNuevo } from "./lienzo";
import { munecosDe, type Munecos } from "./munecos";
import { abrirPlato } from "./plato";
import { componer } from "./sonido";
import { MEDIDAS_DEL_VIDEO, type Escena, type Forma, type SorteoDelVideo } from "./tipos";
import { planosDe } from "./tomas";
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
  /**
   * El sonido, abierto en el toque de quien pidió el video (`abrirElSonido`): Safari no lo prende después. Solo lo usa el camino que
   * graba en vivo. Lo cierra quien lo abrió.
   */
  readonly contexto?: AudioContext;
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

/** Qué parte del avance se lleva preparar todo, antes del primer cuadro. */
const ABRIR = 0.12;
/** Cuántos cuadros del juego se miden antes de decidir si el aparato llega, y cuánto puede llevar cada uno. */
const SE_MIDEN = 10;
const TOPE_POR_CUADRO = 90;

/** Al grabar en vivo: qué momentos de cada escena se repasan, cuánto puede llevar cada cuadro, y cuánto ya es demasiado. */
const SE_REPASA = [0.05, 0.3, 0.62, 0.97];
const LLEGA = 26;
const NO_LLEGA = 100;

/** Quiénes van, con su cara, y qué se llevan: lo mismo para todas las escenas. */
interface Gente {
  readonly caras: ReturnType<typeof carasDe>;
  readonly cortos: readonly string[];
  readonly dibujos: readonly Dibujo[];
  readonly munecos: Munecos | null;
}

type Medio = { readonly escena: Escena; readonly medio: VideoArmado["medio"] };

/** El final del juego en 3D o, si el aparato no puede, el viaje en micro. Nunca un juego en 2D. */
async function escenaDelMedio(s: SorteoDelVideo, o: OpcionesDelVideo, { caras, cortos, dibujos, munecos }: Gente, enVivo: boolean): Promise<Medio> {
  const m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], modo = o.juego ?? "si puede";
  const micro = async (): Promise<Medio> => ({ escena: await escenaDelMicro(s, m, caras, cortos, dibujos, munecos), medio: "micro" });
  // Al grabar en vivo no se puede ir más lento que el reloj: el juego entero, con su codificación al lado, no entra en un teléfono.
  if (modo === "nunca" || !saleEnElVideo(s.juego) || (modo !== "siempre" && (enVivo || !(await elAparatoPuede(s.juego))))) return micro();
  let fuente: FuenteDelJuego | undefined;
  try {
    fuente = await abrirElJuego(s, m, { comoConPlaca: modo === "siempre", senal: o.senal, avance: (k) => o.alAvanzar?.(ABRIR * (0.25 + 0.3 * k)) });
    const planos = planosDe(s.juego, fuente.juego, m.alto > m.ancho), [primero] = planos;
    if (!primero) throw new Error("un juego sin tomas");
    await fuente.adelantar(primero.desde, (k) => o.alAvanzar?.(ABRIR * (0.55 + 0.4 * k)));
    if (modo !== "siempre") {
      // Los primeros cuadros pagan el arranque: se miden repitiendo el mismo, sin mover el juego.
      const { lienzo: chico, c } = lienzoNuevo(8, 8), cero = performance.now();
      for (let i = 0; i < SE_MIDEN; i++) {
        // Si se dejó en el medio, la placa de video ya es de otro juego: ni un cuadro más.
        o.senal?.throwIfAborted();
        c.drawImage(fuente.cuadro(primero.desde, primero.de).lienzo, 0, 0, 8, 8);
        await respirar();
      }
      o.senal?.throwIfAborted();
      // Leer un punto espera a que la placa termine de verdad.
      c.getImageData(0, 0, 1, 1);
      chico.width = 0;
      if ((performance.now() - cero) / SE_MIDEN > TOPE_POR_CUADRO) throw new Error("este aparato es lento para el juego en 3D");
    }
    return { escena: escenaDelJuego(m, fuente, planos, caras, cortos, munecos), medio: "juego" };
  } catch (e) {
    fuente?.soltar();
    o.senal?.throwIfAborted();
    console.warn("[video] el juego no se pudo volver a jugar, va el micro", e);
    return micro();
  }
}

/** Arma el video. Falla si el navegador no puede (`caminoDelVideo` lo dice antes) o si se cancela. */
export async function armarVideo(s: SorteoDelVideo, o: OpcionesDelVideo = {}): Promise<VideoArmado> {
  if (!videoDescarga()) throw new Error("el video del sorteo está apagado");
  if (!s.ganaron.length) throw new Error("sin nadie que haya ganado no hay video");
  const cero = performance.now(), m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"];
  const puede = await caminoDelVideo(m);
  if (!puede) throw new Error("este navegador no puede armar un video");
  const propio = puede === "grabador" && !o.contexto ? abrirElSonido() : null, contexto = o.contexto ?? propio;
  try {
    let camino = await segunElSonido(puede, m, contexto, o.senal), juego = o.juego ?? "si puede";
    o.senal?.throwIfAborted();
    o.alAvanzar?.(ABRIR * 0.1);
    const dibujos = s.ganaron.map((g) => g.dibujo ?? cualPremio(g.premio, s.idioma)), caras = carasDe(s.participantes);
    const [{ qrLienzo }, { conOrigen }] = await Promise.all([import("../ui/qr"), import("../contar"), cargarPremios(dibujos, PLAZO, true), traerLasPiezas(caras)]);
    const gente: Gente = { caras, cortos: nombresCortos(s.participantes), dibujos, munecos: await munecosDe(caras, { siempre: juego === "siempre", senal: o.senal, alAvanzar: (k) => o.alAvanzar?.(ABRIR * (0.1 + 0.15 * k)) }) };
    o.senal?.throwIfAborted();
    o.alAvanzar?.(ABRIR * 0.25);
    // Un video que dice que se puede comprobar lleva cómo: si el enlace es tan largo que ningún teléfono lo leería, no lo dice.
    const hecho = await qrLienzo(conOrigen(s.enlace, "video"), LADO_DEL_QR, 1), qr = hecho && hecho.modulo >= 3 && hecho.canvas.width <= LADO_DEL_QR ? hecho.canvas : null;
    for (;;) {
      const intento: Intento = { medio: "micro" };
      try {
        return { ...(await unIntento(s, { ...o, juego }, gente, camino, contexto, qr, intento)), tardo: performance.now() - cero };
      } catch (e) {
        if (o.senal?.aborted) throw e;
        // Se soltó todo lo del intento anterior. Primero se prueba sin el juego, y después con el otro camino.
        if (intento.medio === "juego" && juego === "si puede") juego = "nunca";
        else if (camino !== "grabador" && puedeGrabar()) camino = "grabador";
        else throw e;
        console.warn("[video] se arma de otra manera", juego, camino, e);
      }
    }
  } finally {
    cerrarElSonido(propio);
  }
}

/** Lo que un intento dice de sí mismo, también cuando falla. */
interface Intento {
  medio: VideoArmado["medio"];
}

async function unIntento(s: SorteoDelVideo, o: OpcionesDelVideo, gente: Gente, camino: Camino, contexto: AudioContext | null, qr: HTMLCanvasElement | null, intento: Intento): Promise<Omit<VideoArmado, "tardo">> {
  const m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], { lienzo, c } = lienzoNuevo(m.ancho, m.alto), escenas: Escena[] = [], plato = abrirPlato(m);
  try {
    const { caras, cortos, dibujos } = gente;
    escenas.push(escenaDelGancho(s, plato, caras, [...new Set(dibujos)]), escenaDeLaGente(s, plato, caras, cortos));
    const { escena, medio } = await escenaDelMedio(s, o, gente, camino === "grabador"), foto = escenaDeLaFoto(m);
    intento.medio = medio;
    escenas.push(escena, foto);
    o.alAvanzar?.(ABRIR);
    const guion = guionDe([...escenas.map((e) => e.segundos), DURA.gana]), { cuadros, segundos } = guion, [, todos = 0, juego = 0, congela = 0, golpe = 0] = guion.empieza;
    let va = 0;
    const quienGano = (): Escena => (escenas[4] ??= escenaDeQuienGano(s, plato, caras, dibujos, qr, foto.dorada));
    const trabajo: Trabajo = {
      medida: m, lienzo, senal: o.senal, cuadros,
      async preparar() {
        // Todo se arma y se dibuja una vez antes de grabar: lo que se hace la primera vez tarda, y en vivo se vería trabado.
        const van = [...escenas.filter((e) => e !== foto), quienGano()], repasar = async (): Promise<number> => {
          let peor = 0;
          for (const e of van) {
            const desde = performance.now();
            for (const k of SE_REPASA) {
              await e.dibujar(c, e.segundos * k);
              await respirar();
            }
            // Leer un punto espera a que la placa termine de verdad.
            c.getImageData(0, 0, 1, 1);
            peor = Math.max(peor, (performance.now() - desde) / SE_REPASA.length);
            o.senal?.throwIfAborted();
          }
          return peor;
        };
        await repasar();
        if ((await repasar()) > LLEGA) {
          plato.aliviar();
          await repasar();
          if ((await repasar()) > NO_LLEGA) throw new Error("este aparato es lento para grabar el video");
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, m.ancho, m.alto);
      },
      async dibujar(i) {
        const { escena: cual, t } = guion.en(i);
        // Quien ganó se arma con la foto ya tomada, y lo que ya pasó se suelta: el juego deja la placa de video para lo que sigue.
        if (cual === 4) quienGano();
        for (; va < cual; va++) if (va !== 3) escenas[va]?.soltar?.();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        await escenas[cual]?.dibujar(c, t);
        await o.alDibujar?.(lienzo, i);
      },
      async sonido() {
        try {
          return await componer({ segundos, gente: todos, juego, congela, golpe, cual: medio === "juego" ? s.juego : null, semilla: parseInt(s.ronda.randomness.slice(0, 8), 16) | 0, ganan: Math.min(s.ganaron.length, 8) }, FRECUENCIA, o.senal);
        } catch (e) {
          o.senal?.throwIfAborted();
          console.warn("[video] va sin sonido", e);
          return null;
        }
      },
      avance: (k) => o.alAvanzar?.(ABRIR + k * (1 - ABRIR)),
    };
    const archivo = camino === "grabador" ? await conGrabador(trabajo, contexto) : await conCodificador(trabajo, camino === "codificador");
    return { archivo, camino, segundos, medio, golpe };
  } finally {
    for (const e of escenas) e.soltar?.();
    plato.soltar();
    lienzo.width = lienzo.height = 0;
  }
}
