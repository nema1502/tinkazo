/**
 * El cuarto donde el juego se vuelve a jugar para el video: una ventana aparte adentro de la página, que nadie ve.
 *
 * Encuentra el pedido que le dejó `juego.ts` y corre el mismo juego que vio la sala, con el mismo resultado, en una ventana con su
 * propio tamaño, su propia memoria y un reloj prestado. Así el video es el show de verdad y el juego no se entera.
 *
 * Se arma aparte, con todo lo suyo adentro (`?worker&url` en `juego.ts`). Si compartiera trozos con el sitio, un trozo podría vivir
 * en el archivo de una página, y al cargarlo acá esa página entera volvería a correr. Además, partir los trozos de otra manera les
 * sumaría peso a todas las páginas. Esto lo baja solo quien pide el video, y solo el juego que pide.
 */

import type { Lanzador } from "../games/tres/tipos";
import { escucharAlJuego, figurasDelJuego, type FiguraDelJuego } from "../games/para-el-video";
import { cerrarElShow, pedirHorario } from "../games/en-hora";
import { setLang } from "../i18n";
import { contarLaListaCerrada } from "../lista-cerrada";
import { VESTIDOR, type Clave } from "../personajes/clave";
import { CARAS } from "../personajes/dibujos";
import { paceFactor, params } from "../state";
import type { Lang } from "../idioma";
import { ponerLaCamara } from "./camara";
import { PEDIDO, saleEnElVideo, type PedidoAlCuarto, type SaleEnElVideo } from "./trato";

const de = (baja: () => Promise<{ lanzador3D(): Promise<Lanzador> }>) => async (): Promise<Lanzador> => (await baja()).lanzador3D();
/** Cómo se trae cada juego en 3D. */
const JUEGOS: Readonly<Record<SaleEnElVideo, () => Promise<Lanzador>>> = {
  race: async () => {
    const [carrera, vista] = await Promise.all([import("../games/llamas/carrera"), import("../games/llamas/carrera-3d")]);
    return carrera.carreraPixi3D(vista.crearVista3D);
  },
  sapo: de(() => import("../games/tres/sapo-3d")),
  trompo: de(() => import("../games/tres/trompo-3d")),
  pinata: de(() => import("../games/tres/pinata-3d")),
  wheel: de(() => import("../games/tres/wheel-3d")),
  guajojo: de(() => import("../games/tres/guajojo-3d")),
  toborochi: de(() => import("../games/tres/toborochi-3d")),
  bolillas: de(() => import("../games/tres/bolillas-3d")),
  salar: async () => {
    const [carrera, e, vista] = await Promise.all([import("../games/llamas/carrera"), import("../games/llamas/carrera-salar-edicion"), import("../games/llamas/carrera-3d")]);
    return carrera.carreraDeEdicion(e.EDICION_SALAR, vista.crearVista3D);
  },
};

/** Cómo queda la ventana antes de lanzar el juego. */
export function alistar(idioma: Lang): void {
  setLang(idioma);
  // La capa de arriba del juego, la de los nombres y los carteles, no se ve: el video pone los suyos.
  params.set("calidad", "baja");
}

/** Lo que viste es de la página, y la cara que arma queda anotada allá: se la trae, o la persona saldría sin ojos ni boca. */
function ponerPersonajes(suyos: typeof VESTIDOR, deLaPagina: Readonly<Record<string, string>>): void {
  Object.assign(VESTIDOR, suyos, {
    viste: <T extends object | string>(loSuyo: T, clave: Clave): T => {
      const van = suyos.viste(loSuyo, clave), { cara } = van as { cara?: string };
      if (cara && !CARAS[cara] && deLaPagina[cara]) (CARAS as Record<string, string>)[cara] = deLaPagina[cara];
      return van;
    },
  });
}

async function correr(p: PedidoAlCuarto): Promise<void> {
  if (!saleEnElVideo(p.juego)) throw new Error("este juego todavía no sale en el video");
  // El cuarto no sabe del sorteo: se le dice la lista entera, y nadie cambia de cara porque otro ya se llevó su premio.
  contarLaListaCerrada(() => p.lista);
  // Y quien eligió su personaje sale con el suyo.
  if (p.personajes) ponerPersonajes(p.personajes, p.caras ?? {});
  const figuras = (): FiguraDelJuego[] => figurasDelJuego(p.participantes.length), camara = ponerLaCamara(figuras), lanzar = await JUEGOS[p.juego]();
  alistar(p.idioma);
  escucharAlJuego((juego) => p.listo({ juego, segundo: 1000 * paceFactor(), figuras, ...camara, cerrar: () => cerrarElShow() }));
  pedirHorario({ inicio: 0, alcanzar: true });
  await lanzar([...p.participantes], p.ganadores, p.ronda, () => p.fallo(new Error("el juego terminó antes que el video")));
}

const pedido = (globalThis as unknown as Record<string, PedidoAlCuarto | undefined>)[PEDIDO];
if (pedido) correr(pedido).catch((e: unknown) => pedido.fallo(e));
