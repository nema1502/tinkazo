/**
 * La pancarta de quien pone los premios, atrás de quien ganó (#749): la misma tela de la fiesta del juego, acá en el plató. Cuelga de dos
 * sogas, como en un juego que deja a su gente donde estaba: con palos hasta el piso, le cruzaban la cara al público de atrás. Baja aparte y solo si el sorteo lleva un logo.
 */

import { PerspectiveCamera, Vector3, type Group } from "three";
import { crearTela } from "../games/tres/fiesta/pancarta";
import { FORMAS, formaPara, golpecito, leFalta, PALO, SE_PLANTA } from "../games/tres/fiesta/pancarta-lugar";
import { logoALienzo, type Logo } from "../logo";
import { laOscuraDe, telaDeLaMarca } from "../ui/show/tela-de-la-marca";
import { entre01, suave } from "./lienzo";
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
  /** Con una sola persona, dónde está su premio, que va de un lado: del otro, más bajo que él, también puede ir la tela. `techo`, el de su gorro. */
  readonly premio?: { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly techo: number };
  /** Lo más alta que se hace una tela ancha, en unidades del plató. Una cuadrada va un poco más alta. */
  readonly alta: number;
  /** Cuándo ya está plantada, en segundos desde el golpe: nunca antes de que caiga quien ganó el primer premio. */
  readonly llega: number;
  /** Sale de atrás del podio, y no desde arriba: cuando arriba está el título, que en la bajada le pasaba por encima al logo. */
  readonly brota?: boolean;
  readonly tomas: readonly TomaDeLaMarca[];
}
export interface MarcaPlantada {
  readonly grupo: Group;
  /** `t`, los segundos desde el golpe. Va antes de `con`. */
  mover(t: number): void;
  /** El encuadre de esa toma con la tela adentro. Si sobra alto, la gente baja un poco junto con ella, igual de grande: en el golpe es el de siempre. */
  con(toma: number, e: Encuadre): Encuadre;
  /** Si en alguna toma la tela, una de sus sogas o sus cintas le tapan la cara a alguien del público que se para ahí. `talla`, lo que mide contra un muñeco entero. */
  tapa(lugar: { readonly x: number; readonly y: number; readonly z: number; readonly talla: number }): boolean;
  /** Las puntas de la tela en el video, si se ve: ahí no van ni el resplandor ni los bordes oscuros, que le cambiaban los colores. */
  puntas(camara: PerspectiveCamera): readonly (readonly [number, number])[] | null;
}
export interface MarcaDelVideo {
  /** El dibujo de la tela, para donde va sola: al lado del título, cuando las cartas de quienes ganaron tapan el podio. */
  readonly tela: HTMLCanvasElement;
  /** `null` si no entra una que se lea en todas las tomas. */
  plantar(p: Plato, o: PedidoDeMarca): MarcaPlantada | null;
}

/** Cuánto atrás de quien ganó va la tela, y el aire sobre su premio. */
const ATRAS = 30, AIRE = 2;
/** Cuánto se prueba correrla del medio de quien ganó, hacia donde no tiene su premio, en unidades del plató. */
const SE_CORRE = [10, 15, 20, 25, 30, 35, 40] as const;
/** Con lo que le falta para llegar todavía está detrás de quienes ganaron: ahí el resplandor es de ellos. */
const DETRAS = 8;
/** De cuánto más arriba baja. */
const BAJA = 190;
/** Lo que ocupa la cara de alguien, desde su medio y desde sus pies. */
const CARA = { lado: 11, de: 30, a: 55 } as const;
/** Lo que ocupa cada soga hacia los dos lados y cuánto se cuenta de ella para arriba, y hasta dónde cuelgan las cintas. */
const GROSOR = 2, CUELGAN = 23, SOGA = 60;
/** El aire con lo que tiene al lado, en píxeles. */
const LIBRE_PX = 8;

/**
 * Cuánto más alto puede ser un encuadre sin que nadie se vea más chico: lo que sobra de alto en su lugar cuando lo que manda es el ancho. Primero la
 * persona: con la marca se ve igual de grande que sin ella, y si la tela no entra así, no va.
 */
const sobra = ({ ancho, alto, en }: Encuadre): number => Math.max(1, (en.alto * ancho) / (en.ancho * alto));
/** Con más lugar arriba y sin mover lo de abajo. */
const mas = (e: Encuadre, k: number): Encuadre => ({ ...e, alto: e.alto * k, mira: [e.mira[0], e.mira[1] + (e.alto * (k - 1)) / 2, e.mira[2]] });

const punto = new Vector3();
const enElVideo = (p: Plato, camara: PerspectiveCamera, x: number, y: number, z: number): readonly [number, number] => {
  punto.set(x, y, z).project(camara);
  return [((punto.x + 1) / 2) * p.medida.ancho, ((1 - punto.y) / 2) * p.medida.alto];
};

/** Abre el logo y pinta su tela, una sola vez para todo el video. `null` si no se pudo abrir, o si en ninguna tela se lee: el video sale igual, sin ella. */
export async function marcaDelVideo(logo: Logo): Promise<MarcaDelVideo | null> {
  const fuente = await logoALienzo(logo);
  if (!fuente) return null;
  const dibujo = (await telaDeLaMarca(fuente, laOscuraDe(logo)))?.tela;
  if (!dibujo) return null;
  return { tela: dibujo.lienzo, plantar: (p, o) => plantar(p, dibujo, o) };
}

export function plantar(p: Plato, dibujo: Parameters<typeof crearTela>[0] & { readonly p: number }, { techo, z: de, premio, alta, llega, brota = false, tomas }: PedidoDeMarca): MarcaPlantada | null {
  const r = FORMAS[formaPara(dibujo.p)], camara = new PerspectiveCamera(), z = de - ATRAS;
  camara.aspect = p.medida.ancho / p.medida.alto;
  /** Un lugar para la tela: su medio y su borde de abajo. */
  interface Puesto { readonly x: number; readonly abajo: number; readonly junto?: boolean }
  const puestos: readonly Puesto[] = [{ x: 0, abajo: techo + AIRE }, ...(premio ? SE_CORRE.map((x) => ({ x: -x * Math.sign(premio.x0 + premio.x1), abajo: premio.techo + AIRE, junto: true })) : [])];
  const entra = (h: number, { x: corre, abajo, junto }: Puesto, { encuadre, de: desde = 0, x0, x1, y0 }: TomaDeLaMarca, k: number): boolean => [0, 0.25, 0.5, 0.75, 1].every((va) => {
    encuadrar(camara, p.medida, mas({ ...encuadre(desde + (1 - desde) * va), tiembla: [0, 0] }, k));
    const lona = (h * r) / 2 + PALO.sale, puntas = (medio: number, pie: number, punta: number, en: number, x = corre): readonly (readonly [number, number])[] => [-medio, medio].flatMap((lado) => [pie, punta].map((y) => enElVideo(p, camara, x + lado, y, en)));
    if (!puntas(lona + PALO.cinta, abajo, abajo + h + PALO.sube, z).every(([a, b]) => a > x0 + LIBRE_PX && a < x1 - LIBRE_PX && b > y0 + LIBRE_PX)) return false;
    if (!junto || !premio) return true;
    // Al lado del premio: con la cámara de costado se corre contra lo que está más atrás, y no tiene que pasarle por delante al logo.
    const caja = (v: readonly (readonly [number, number])[]): readonly number[] => [Math.min(...v.map((q) => q[0])), Math.max(...v.map((q) => q[0])), Math.min(...v.map((q) => q[1])), Math.max(...v.map((q) => q[1]))];
    const [a0 = 0, a1 = 0, a2 = 0, a3 = 0] = caja(puntas(lona, abajo, abajo + h, z)), [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = caja(puntas((premio.x1 - premio.x0) / 2, premio.y0, premio.y1, de, (premio.x0 + premio.x1) / 2));
    return a1 < b0 || b1 < a0 || a3 < b2 || b3 < a2;
  });
  /**
   * La más grande que entra en todas las tomas, siempre en el mismo lugar: es una sola tela en un solo escenario, y en un corte no cambia de tamaño
   * ni se va. Lo que cambia es cuánto lugar se le hace arriba en cada una. `null` si en alguna no entra ninguna que se lea.
   */
  const elegir = (): { readonly h: number; readonly en: Puesto; readonly k: readonly number[] } | null => {
    const tope = alta * (r > 2 ? 1 : 1.3), hasta = tomas.map(({ encuadre }) => sobra(encuadre(0)));
    for (let h = tope; h > tope * 0.3; h *= 0.96) for (const en of puestos) {
      const k: number[] = [];
      for (const [i, toma] of tomas.entries()) {
        const lejos = hasta[i] ?? 1;
        let cuanto = 1;
        while (cuanto <= lejos + 1e-9 && !entra(h, en, toma, cuanto)) cuanto += 0.02;
        if (cuanto > lejos + 1e-9) break;
        k.push(cuanto);
      }
      if (k.length === tomas.length) return { h, en, k };
    }
    return null;
  };
  const puesta = elegir();
  if (!puesta) return null;
  const { h, en: { x: corre, abajo }, k: suyas } = puesta;
  const tela = p.guardar(crearTela(dibujo, 0));
  const ancho = h / tela.mide(1);
  // Lo que puede pasar por delante de alguien: la tela, sus dos sogas y las cintas que le cuelgan de la punta.
  const punta = abajo + h, palo = ancho / 2 + PALO.sale;
  const partes: readonly (readonly [x0: number, x1: number, y0: number, y1: number])[] = [[-ancho / 2, ancho / 2, abajo, punta], ...[-1, 1].flatMap((lado) => [[lado * palo - GROSOR, lado * palo + GROSOR, abajo, punta + SOGA] as const, [Math.min(lado * palo, lado * (palo + PALO.cinta)), Math.max(lado * palo, lado * (palo + PALO.cinta)), Math.max(abajo, punta - CUELGAN), punta] as const])];
  let sube = 0, tau = 0;
  return {
    grupo: tela.grupo,
    con: (toma, e) => mas(e, 1 + ((suyas[toma] ?? 1) - 1) * suave(entre01((tau - SE_PLANTA.sale + 0.18) / 0.6))),
    mover(t) {
      tau = t - llega + SE_PLANTA.llega;
      const falta = leFalta(tau);
      tela.grupo.visible = falta < 1;
      if (!tela.grupo.visible) return;
      sube = golpecito(tau) + falta * (brota ? -(abajo + h + PALO.sube) : BAJA);
      tela.poner({ de: corre - ancho / 2, ancho, abajo, z, tau, falta, sube, colgada: true });
    },
    tapa: (l) => tomas.some(({ encuadre, de: desde = 0 }, i) => [0, 0.25, 0.5, 0.75, 1].some((va) => {
      encuadrar(camara, p.medida, mas({ ...encuadre(desde + (1 - desde) * va), tiembla: [0, 0] }, suyas[i] ?? 1));
      const caja = (v: readonly (readonly [number, number])[]): readonly [number, number, number, number] => [Math.min(...v.map((q) => q[0])), Math.max(...v.map((q) => q[0])), Math.min(...v.map((q) => q[1])), Math.max(...v.map((q) => q[1]))];
      const cara = caja([-CARA.lado, CARA.lado].flatMap((x) => [CARA.de, CARA.a].map((y) => enElVideo(p, camara, l.x + x * l.talla, l.y + y * l.talla, l.z))));
      return partes.some(([x0, x1, y0, y1]) => {
        const suya = caja([x0, x1].flatMap((x) => [y0, y1].map((y) => enElVideo(p, camara, corre + x, y, z))));
        return suya[0] < cara[1] && cara[0] < suya[1] && suya[2] < cara[3] && cara[2] < suya[3];
      });
    })),
    puntas(con) {
      if (!tela.grupo.visible || sube < -DETRAS) return null;
      // En cada corte cambia la lente: sin esto las puntas del primer cuadro eran las de la toma anterior.
      con.aspect = camara.aspect;
      con.updateProjectionMatrix();
      return [[-ancho / 2, abajo], [-ancho / 2, abajo + h], [ancho / 2, abajo + h], [ancho / 2, abajo]].map(([x = 0, y = 0]) => enElVideo(p, con, corre + x, y + sube, z));
    },
  };
}
