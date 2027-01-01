/**
 * El video del sorteo (#31, #748), dirigido como el tráiler de un juego: el premio que cae, la gente, el final del juego tal como
 * pasó, la foto de llegada y quien ganó, con el QR para comprobarlo.
 *
 * Se arma en el aparato de quien lo pide, después del sorteo: ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora
 * de cada cuadro, así que el mismo sorteo da el mismo video. Este módulo se baja con `import()` recién cuando alguien toca el botón.
 */

import { cargaOpcional } from "../carga-opcional";
import { videoDescarga } from "../flags";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import type { Vestuario } from "../games/tres/gente/a-medida";
import { cargarPremios, PLAZO } from "../premios-vivos/lienzo";
import { elAparatoPuede } from "./aparato";
import { carasDe } from "./caras";
import { abrirElSonido, caminoDelVideo, cerrarElSonido, conCodificador, conGrabador, FRECUENCIA, puedeGrabar, respirar, segunElSonido, volver, type Camino, type Trabajo } from "./codificar";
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
import type { MarcaDelVideo } from "./pancarta";
import { abrirPlato } from "./plato";
import { componer } from "./sonido";
import { CUADROS_POR_SEGUNDO, MEDIDAS_DEL_VIDEO, type Escena, type Forma, type SorteoDelVideo } from "./tipos";
import { loQueSeJugo } from "./se-jugo";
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
  /** Si suena todo, si le falta algo que no bajó, o si va mudo. */
  readonly sonido: "entero" | "incompleto" | "mudo";
  /** Cuánto tardó, en milisegundos. */
  readonly tardo: number;
}

/** Qué parte del avance se lleva preparar todo, antes del primer cuadro. */
const ABRIR = 0.12;
/** Cuántos cuadros del juego se miden antes de decidir si el aparato llega, y cuánto puede llevar cada uno. */
const SE_MIDEN = 10;
const TOPE_POR_CUADRO = 90;
/** Lo más que alguien espera, en milisegundos, desde que lo pidió: si con el juego el video entero va a pasar de ahí, va el micro. */
const TOPE_DEL_VIDEO = 40_000;
/** Desde cuánto por cuadro lo que no es el juego va sin sombras y con menos puntos: a ese paso, solo dibujar ya se lleva la mitad del tope. */
const VA_LIVIANO = 45;

/** Un reloj que no cuenta el rato con la página escondida: ahí el navegador la frena, y eso no dice nada del aparato. */
interface RelojALaVista {
  /** Los milisegundos a la vista desde que se abrió. */
  pasa(): number;
  /** Cuántas veces se escondió. */
  veces(): number;
  soltar(): void;
}
function relojALaVista(): RelojALaVista {
  const cero = performance.now();
  let afuera = 0, veces = 0, desde = document.hidden ? cero : null;
  const mirar = (): void => {
    if (document.hidden && desde === null) {
      desde = performance.now();
      veces++;
    } else if (!document.hidden && desde !== null) {
      afuera += performance.now() - desde;
      desde = null;
    }
  };
  document.addEventListener("visibilitychange", mirar);
  return {
    pasa: () => (desde ?? performance.now()) - cero - afuera, veces: () => veces,
    soltar: () => document.removeEventListener("visibilitychange", mirar),
  };
}

/**
 * Cuánto tarda la placa en un cuadro, en milisegundos, contando solo los últimos: los primeros pagan el arranque. Leer un punto al
 * final espera a que termine de verdad. Si la página se escondió mientras medía, espera a que vuelva y mide de nuevo.
 */
async function loQueTarda(reloj: RelojALaVista, cuadro: () => CanvasImageSource | Promise<CanvasImageSource>, veces: number, calienta = 0, senal?: AbortSignal): Promise<number> {
  for (;;) {
    if (document.hidden) await volver(senal);
    const antes = reloj.veces(), tarda = await unaMedida(cuadro, veces, calienta, senal);
    if (reloj.veces() === antes) return tarda;
  }
}

async function unaMedida(cuadro: () => CanvasImageSource | Promise<CanvasImageSource>, veces: number, calienta: number, senal?: AbortSignal): Promise<number> {
  const { lienzo: chico, c } = lienzoNuevo(8, 8);
  let cero = performance.now();
  for (let i = 0; i < calienta + veces; i++) {
    senal?.throwIfAborted();
    if (calienta && i === calienta) {
      c.getImageData(0, 0, 1, 1);
      cero = performance.now();
    }
    c.drawImage(await cuadro(), 0, 0, 8, 8);
    await respirar();
  }
  senal?.throwIfAborted();
  c.getImageData(0, 0, 1, 1);
  chico.width = 0;
  return (performance.now() - cero) / veces;
}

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
  /** La marca de quien pone los premios, si el sorteo lleva un logo. Es un adorno: si no llega, el video sale igual. */
  readonly marca: MarcaDelVideo | null;
  /** La ropa del juego, si viste a todos (`carrera-edicion.ts`). */
  readonly vestuario: Vestuario | undefined;
}

/** Con qué ropa se jugó. Si no llega a bajar, cada quien va con la suya de siempre y el video sale igual. */
const ropaDe = async (juego: SorteoDelVideo["juego"]): Promise<Vestuario | undefined> => (juego === "salar" ? import("../games/tres/gente/abrigo").then((m) => m.abrigado).catch(() => undefined) : undefined);

type Medio = { readonly escena: Escena; readonly medio: VideoArmado["medio"] };

/** El final del juego en 3D o, si el aparato no puede, el viaje en micro. Nunca un juego en 2D. */
async function escenaDelMedio(s: SorteoDelVideo, o: OpcionesDelVideo, { caras, cortos, dibujos, munecos }: Gente, enVivo: boolean, reloj: RelojALaVista, alPasar: (porCuadro: number) => number): Promise<Medio> {
  const m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], modo = o.juego ?? "si puede";
  const micro = async (): Promise<Medio> => ({ escena: await escenaDelMicro(s, m, caras, cortos, dibujos, munecos), medio: "micro" });
  // Al grabar en vivo no se puede ir más lento que el reloj: el juego entero, con su codificación al lado, no entra en un teléfono.
  if (modo === "nunca" || !saleEnElVideo(s.juego) || (modo !== "siempre" && (enVivo || !(await elAparatoPuede(s.juego))))) return micro();
  let fuente: FuenteDelJuego | undefined;
  try {
    fuente = await abrirElJuego(s, m, { comoConPlaca: modo === "siempre", senal: o.senal, avance: (k) => o.alAvanzar?.(ABRIR * (0.25 + 0.3 * k)) });
    const planos = planosDe(s.juego, fuente.juego, m.alto > m.ancho, loQueSeJugo(s).ganadores.length > 1), [primero] = planos;
    if (!primero) throw new Error("un juego sin tomas");
    await fuente.adelantar(primero.desde, (k) => o.alAvanzar?.(ABRIR * (0.55 + 0.4 * k)));
    if (modo !== "siempre") {
      // Se mide repitiendo el mismo cuadro, sin mover el juego. Si se dejó en el medio, la placa de video ya es de otro juego: ni un cuadro más.
      const suya = fuente, cuesta = await loQueTarda(reloj, () => suya.cuadro(primero.desde, primero.de).lienzo, SE_MIDEN, 0, o.senal);
      if (cuesta > TOPE_POR_CUADRO || alPasar(cuesta) > TOPE_DEL_VIDEO) throw new Error("este aparato es lento para el juego en 3D");
    }
    return { escena: escenaDelJuego(m, fuente, planos, caras, cortos, munecos), medio: "juego" };
  } catch (e) {
    fuente?.soltar();
    o.senal?.throwIfAborted();
    console.warn("[video] el juego no se pudo volver a jugar, va el micro", e);
    return micro();
  }
}

/** Lo que se espera la marca de quien pone los premios cuando lo demás ya está. */
const PLAZO_DE_LA_MARCA = 4_000;

/** Arma el video. Falla si el navegador no puede (`caminoDelVideo` lo dice antes) o si se cancela. */
export async function armarVideo(s: SorteoDelVideo, o: OpcionesDelVideo = {}): Promise<VideoArmado> {
  if (!videoDescarga()) throw new Error("el video del sorteo está apagado");
  if (!s.ganaron.length) throw new Error("sin nadie que haya ganado no hay video");
  const cero = performance.now(), reloj = relojALaVista(), m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"];
  let propio: AudioContext | null = null;
  try {
    const puede = await caminoDelVideo(m);
    if (!puede) throw new Error("este navegador no puede armar un video");
    propio = puede === "grabador" && !o.contexto ? abrirElSonido() : null;
    const contexto = o.contexto ?? propio;
    let camino = await segunElSonido(puede, m, contexto, o.senal), juego = o.juego ?? "si puede";
    o.senal?.throwIfAborted();
    o.alAvanzar?.(ABRIR * 0.1);
    const dibujos = s.ganaron.map((g) => g.dibujo ?? cualPremio(g.premio, s.idioma)), caras = carasDe(s.participantes);
    const { logo } = s, suMarca = logo && cargaOpcional(import("./pancarta").then((x) => x.marcaDelVideo(logo)));
    const [{ qrLienzo }, { conOrigen }, vestuario] = await Promise.all([import("../ui/qr"), import("../contar"), ropaDe(s.juego), cargarPremios(dibujos, PLAZO, true), traerLasPiezas(caras)]);
    const munecos = await munecosDe(caras, { siempre: juego === "siempre", senal: o.senal, alAvanzar: (k) => o.alAvanzar?.(ABRIR * (0.1 + 0.15 * k)) });
    // La marca es un adorno: tuvo todo el rato de lo demás y un poco más. Con un pedido colgado, el video sale sin ella.
    const marca = suMarca ? ((await Promise.race([suMarca, new Promise<undefined>((r) => setTimeout(r, PLAZO_DE_LA_MARCA, undefined))])) ?? null) : null;
    const gente: Gente = { caras, cortos: nombresCortos(s.participantes), dibujos, vestuario, marca, munecos };
    o.senal?.throwIfAborted();
    o.alAvanzar?.(ABRIR * 0.25);
    // Un video que dice que se puede comprobar lleva cómo: si el enlace es tan largo que ningún teléfono lo leería, no lo dice.
    const hecho = await qrLienzo(conOrigen(s.enlace, "video"), LADO_DEL_QR, 1), qr = hecho && hecho.modulo >= 3 && hecho.canvas.width <= LADO_DEL_QR ? hecho.canvas : null;
    let llego = 0;
    for (;;) {
      const intento: Intento = { medio: "micro", sonido: "entero" }, corta = new AbortController(), dejar = (): void => corta.abort(o.senal?.reason), desde = llego;
      o.senal?.addEventListener("abort", dejar);
      if (o.senal?.aborted) dejar();
      // Otro intento reparte lo que falta de la barra: nunca vuelve para atrás.
      const alAvanzar = (k: number): void => {
        const va = desde + (1 - desde) * k;
        if (va > llego) o.alAvanzar?.((llego = va));
      };
      try {
        return { ...(await unIntento(s, { ...o, juego, alAvanzar, senal: corta.signal }, gente, camino, contexto, qr, intento, reloj)), tardo: performance.now() - cero };
      } catch (e) {
        if (o.senal?.aborted) throw e;
        // Se soltó todo lo del intento anterior. Primero se prueba sin el juego, y después con el otro camino.
        if (intento.medio === "juego" && juego === "si puede") juego = "nunca";
        else if (camino !== "grabador" && puedeGrabar()) camino = "grabador";
        else throw e;
        console.warn("[video] se arma de otra manera", juego, camino, e);
      } finally {
        // Lo que haya quedado andando de este intento, como el sonido a medio componer, se corta acá.
        o.senal?.removeEventListener("abort", dejar);
        corta.abort(new Error("ese intento terminó"));
      }
    }
  } finally {
    reloj.soltar();
    cerrarElSonido(propio);
  }
}

/** Lo que un intento dice de sí mismo, también cuando falla. */
interface Intento {
  medio: VideoArmado["medio"];
  sonido: VideoArmado["sonido"];
}

async function unIntento(s: SorteoDelVideo, o: OpcionesDelVideo, gente: Gente, camino: Camino, contexto: AudioContext | null, qr: HTMLCanvasElement | null, intento: Intento, reloj: RelojALaVista): Promise<Omit<VideoArmado, "tardo">> {
  const m = MEDIDAS_DEL_VIDEO[o.forma ?? "vertical"], { lienzo, c } = lienzoNuevo(m.ancho, m.alto), escenas: Escena[] = [], plato = abrirPlato(m, gente.vestuario);
  try {
    const { caras, cortos, dibujos } = gente;
    const gancho = escenaDelGancho(s, plato, caras, [...new Set(dibujos)]);
    escenas.push(gancho, escenaDeLaGente(s, plato, caras, cortos));
    // Todo lo que no es el juego se dibuja con las mismas luces: si el aparato tarda con el primer cuadro, va más liviano desde el
    // principio. Al grabar en vivo eso ya lo mira el repaso, y para una muestra va siempre entero.
    const porCuadro = camino !== "grabador" && o.juego !== "siempre" ? await loQueTarda(reloj, async () => { await gancho.dibujar(c, 0); return lienzo; }, 4, 2, o.senal) : 0;
    if (porCuadro > VA_LIVIANO) plato.aliviar();
    /** Cuánto habrá tardado el video entero si cada cuadro del juego lleva eso: lo que ya pasó y lo que falta dibujar. */
    const alPasar = (delJuego: number): number => reloj.pasa() + (delJuego * DURA.juego + porCuadro * (DURA.gancho + DURA.gente + DURA.foto + DURA.gana)) * CUADROS_POR_SEGUNDO;
    const { escena, medio } = await escenaDelMedio(s, o, gente, camino === "grabador", reloj, alPasar), foto = escenaDeLaFoto(m);
    intento.medio = medio;
    escenas.push(escena, foto);
    o.alAvanzar?.(ABRIR);
    const guion = guionDe([...escenas.map((e) => e.segundos), DURA.gana]), { cuadros, segundos } = guion, [, todos = 0, juego = 0, congela = 0, golpe = 0] = guion.empieza;
    let va = 0;
    const quienGano = (): Escena => (escenas[4] ??= escenaDeQuienGano(s, plato, caras, dibujos, qr, foto.dorada, gente.marca));
    const trabajo: Trabajo = {
      medida: m, lienzo, senal: o.senal, cuadros,
      async preparar(avance) {
        // Todo se arma y se dibuja una vez antes de grabar: lo que se hace la primera vez tarda, y en vivo se vería trabado.
        const van = [...escenas.filter((e) => e !== foto), quienGano()], PASADAS = 4;
        let hechas = 0, seFueron = 0;
        const seFue = (): void => { if (document.hidden) seFueron++; };
        const repasar = async (): Promise<number> => {
          let peor = 0;
          for (let i = 0; i < van.length; i++) {
            const e = van[i] as Escena;
            // Con la página escondida el navegador la frena: eso no dice nada del aparato. Se espera a que vuelva y se mide de nuevo.
            if (document.hidden) await volver(o.senal);
            const antes = seFueron;
            // El juego corre en un solo sentido: del suyo se repasa el primer cuadro. Más adelante, el video lo mostraría congelado.
            const horas = e === escena && medio === "juego" ? [0] : SE_REPASA, desde = performance.now();
            for (const k of horas) {
              await e.dibujar(c, e.segundos * k);
              await respirar();
            }
            // Leer un punto espera a que la placa termine de verdad.
            c.getImageData(0, 0, 1, 1);
            if (seFueron !== antes) {
              i--;
              continue;
            }
            peor = Math.max(peor, (performance.now() - desde) / horas.length);
            o.senal?.throwIfAborted();
            avance(++hechas / (van.length * PASADAS));
          }
          return peor;
        };
        for (const e of van) {
          e.armar?.();
          await respirar();
        }
        document.addEventListener("visibilitychange", seFue);
        try {
          await repasar();
          if ((await repasar()) > LLEGA) {
            plato.aliviar();
            await repasar();
            if ((await repasar()) > NO_LLEGA) throw new Error("este aparato es lento para grabar el video");
          }
        } finally {
          document.removeEventListener("visibilitychange", seFue);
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
      quedoMudo: () => void (intento.sonido = "mudo"),
      async sonido(avance) {
        try {
          return await componer({ segundos, gente: todos, juego, congela, golpe, cual: medio === "juego" ? s.juego : null, semilla: parseInt(s.ronda.randomness.slice(0, 8), 16) | 0, ganan: Math.min(s.ganaron.length, 8), seVen: new Set(s.participantes).size }, FRECUENCIA, { senal: o.senal, avance, faltan: () => void (intento.sonido = "incompleto") });
        } catch (e) {
          o.senal?.throwIfAborted();
          console.warn("[video] va sin sonido", e);
          intento.sonido = "mudo";
          return null;
        }
      },
      avance: (k) => o.alAvanzar?.(ABRIR + k * (1 - ABRIR)),
    };
    if (camino === "mudo") intento.sonido = "mudo";
    const archivo = camino === "grabador" ? await conGrabador(trabajo, contexto) : await conCodificador(trabajo, camino === "codificador");
    return { archivo, camino, segundos, medio, golpe, sonido: intento.sonido };
  } finally {
    for (const e of escenas) e.soltar?.();
    plato.soltar();
    lienzo.width = lienzo.height = 0;
  }
}
