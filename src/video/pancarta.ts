/**
 * La pancarta de quien pone los premios, atrás de quien ganó (#749): la misma tela con sus palos que se planta en la fiesta del juego, acá
 * en el plató. Baja aparte y solo si el sorteo lleva un logo.
 */

import { PerspectiveCamera, Vector3, type Group } from "three";
import { crearTela } from "../games/tres/fiesta/pancarta";
import { FORMAS, formaPara, golpecito, leFalta, PALO } from "../games/tres/fiesta/pancarta-lugar";
import { logoALienzo, type Logo } from "../logo";
import { telaPara } from "../ui/show/tela-de-la-pancarta";
import { encuadrar, type Encuadre, type Plato } from "./plato";

/** Una toma de quien ganó: el encuadre en cada punto suyo, de 0 a 1, y dónde puede ir la tela, en píxeles del video. */
export interface TomaDeLaMarca {
  readonly encuadre: (k: number) => Encuadre;
  /** Desde qué punto suyo se la ve: en la primera, la tela todavía viene bajando. */
  readonly de?: number;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
}
export interface PedidoDeMarca {
  /** Hasta dónde llega quien está más alto, con su premio, y en qué plano está. */
  readonly techo: number;
  readonly z: number;
  /** Lo más alta que se hace una tela ancha, en unidades del plató. Una cuadrada va un poco más alta. */
  readonly alta: number;
  readonly tomas: readonly TomaDeLaMarca[];
}
export interface MarcaPlantada {
  readonly grupo: Group;
  /** El encuadre de esa toma con la tela adentro. `entra`, de 0 a 1: la cámara se aleja junto con ella. */
  con(toma: number, e: Encuadre, entra?: number): Encuadre;
  /** `tau`, los segundos desde el golpe. */
  mover(tau: number, toma: number): void;
  /** Las puntas de la tela en el video, si se ve: ahí no van ni el resplandor ni los bordes oscuros, que le cambiaban los colores. */
  puntas(camara: PerspectiveCamera): readonly (readonly [number, number])[] | null;
}
export interface MarcaDelVideo {
  /** `null` si en ninguna toma entra una que se lea. */
  plantar(p: Plato, o: PedidoDeMarca): MarcaPlantada | null;
}

/** Cuánto atrás de quien ganó va la tela, y el aire sobre su premio. */
const ATRAS = 30, AIRE = 2;
/** Lo más que se aleja la cámara: primero la persona. */
const SE_ALEJA = 1.32;
/** De cuánto más arriba baja. */
const BAJA = 190;
/** El aire con lo que tiene al lado, en píxeles. */
const LIBRE_PX = 8;

/** Con más lugar arriba y sin mover lo de abajo. */
const mas = (e: Encuadre, k: number): Encuadre => ({ ...e, alto: e.alto * k, mira: [e.mira[0], e.mira[1] + (e.alto * (k - 1)) / 2, e.mira[2]] });

const punto = new Vector3();
const enElVideo = (p: Plato, camara: PerspectiveCamera, x: number, y: number, z: number): readonly [number, number] => {
  punto.set(x, y, z).project(camara);
  return [((punto.x + 1) / 2) * p.medida.ancho, ((1 - punto.y) / 2) * p.medida.alto];
};

/** Abre el logo y pinta su tela, una sola vez para todo el video. `null` si no se pudo abrir: el video sale igual, sin ella. */
export async function marcaDelVideo(logo: Logo): Promise<MarcaDelVideo | null> {
  const fuente = await logoALienzo(logo);
  if (!fuente) return null;
  const dibujo = telaPara(fuente);
  return { plantar: (p, o) => plantar(p, dibujo, o) };
}

export function plantar(p: Plato, dibujo: Parameters<typeof crearTela>[0] & { readonly p: number }, { techo, z: de, alta, tomas }: PedidoDeMarca): MarcaPlantada | null {
  const r = FORMAS[formaPara(dibujo.p)], camara = new PerspectiveCamera(), z = de - ATRAS, abajo = techo + AIRE;
  camara.aspect = p.medida.ancho / p.medida.alto;
  const entra = (h: number, { encuadre, de: desde = 0, x0, x1, y0 }: TomaDeLaMarca, k: number): boolean => [0, 0.25, 0.5, 0.75, 1].every((va) => {
    encuadrar(camara, p.medida, mas({ ...encuadre(desde + (1 - desde) * va), tiembla: [0, 0] }, k));
    const medio = (h * r) / 2 + PALO.sale + PALO.cinta;
    return [-medio, medio].every((x) => [abajo, abajo + h + PALO.sube].every((y) => {
      const [a, b] = enElVideo(p, camara, x, y, z);
      return a > x0 + LIBRE_PX && a < x1 - LIBRE_PX && b > y0 + LIBRE_PX;
    }));
  });
  /** La más grande que entra en esa toma, y cuánto se aleja la cámara. Entre una toma y otra se corta: cada una tiene la suya. */
  const laDe = (toma: TomaDeLaMarca): { readonly h: number; readonly k: number } | null => {
    const tope = alta * (r > 2 ? 1 : 1.3);
    for (let h = tope; h > tope * 0.45; h *= 0.95) for (let k = 1; k <= SE_ALEJA; k += 0.02) if (entra(h, toma, k)) return { h, k };
    return null;
  };
  const suyas = tomas.map(laDe);
  if (!suyas.some(Boolean)) return null;
  const tela = p.guardar(crearTela(dibujo, 0));
  let h = 0, ancho = 0, sube = 0;
  return {
    grupo: tela.grupo,
    con: (toma, e, va = 1) => mas(e, 1 + ((suyas[toma]?.k ?? 1) - 1) * va),
    mover(tau, toma) {
      const falta = leFalta(tau);
      h = suyas[toma]?.h ?? 0;
      tela.grupo.visible = falta < 1 && h > 0;
      if (!tela.grupo.visible) return;
      ancho = h / tela.mide(1);
      sube = golpecito(tau) + falta * BAJA;
      tela.poner({ de: -ancho / 2, ancho, abajo, z, tau, falta, sube });
    },
    puntas: (con) => (tela.grupo.visible ? [[-ancho / 2, abajo], [-ancho / 2, abajo + h], [ancho / 2, abajo + h], [ancho / 2, abajo]].map(([x = 0, y = 0]) => enElVideo(p, con, x, y + sube, z)) : null),
  };
}
