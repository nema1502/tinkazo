/**
 * El cuarto donde el juego se vuelve a jugar para el video: una ventana aparte adentro de la página, que nadie ve.
 *
 * Encuentra el pedido que le dejó `juego.ts` y corre el mismo juego que vio la sala, con el mismo resultado, en una ventana con su
 * propio tamaño, su propia memoria y un reloj prestado. Así el video es el show de verdad y el juego no se entera.
 *
 * Se arma aparte, en un solo archivo con todo lo suyo adentro (`?worker&url` en `juego.ts`). Si compartiera trozos con el sitio, un
 * trozo podría vivir en el archivo de una página, y al cargarlo acá esa página entera volvería a correr. Además, partir los trozos de
 * otra manera les sumaría peso a todas las páginas. Así ninguna cambia ni un byte, y esto lo baja solo quien pide el video.
 */

import type { Lanzador } from "../games/tres/tipos";
import { escucharAlJuego } from "../games/para-el-video";
import { cerrarElShow, estadoDelShow, pedirHorario } from "../games/en-hora";
import { setLang } from "../i18n";
import { paceFactor, params } from "../state";
import { PEDIDO, saleEnElVideo, type PedidoAlCuarto, type SaleEnElVideo } from "./trato";

/** Cómo se trae cada juego en 3D. */
const JUEGOS: Readonly<Record<SaleEnElVideo, () => Promise<Lanzador>>> = {
  race: async () => {
    const [carrera, vista] = await Promise.all([import("../games/llamas/carrera"), import("../games/llamas/carrera-3d")]);
    return carrera.carreraPixi3D(vista.crearVista3D);
  },
};

async function correr(p: PedidoAlCuarto): Promise<void> {
  if (!saleEnElVideo(p.juego)) throw new Error("este juego todavía no sale en el video");
  const lanzar = await JUEGOS[p.juego]();
  setLang(p.idioma);
  // La capa de arriba del juego, la de los nombres y los carteles, no se ve: el video pone los suyos.
  params.set("calidad", "baja");
  escucharAlJuego((juego) => p.listo({ juego, segundo: 1000 * paceFactor(), atraso: () => estadoDelShow()?.atraso ?? Infinity, cerrar: cerrarElShow }));
  pedirHorario({ inicio: 0, alcanzar: true });
  await lanzar([...p.participantes], p.ganadores, p.ronda, () => p.fallo(new Error("el juego terminó antes que el video")));
}

const pedido = (globalThis as unknown as Record<string, PedidoAlCuarto | undefined>)[PEDIDO];
if (pedido) correr(pedido).catch((e: unknown) => pedido.fallo(e));
