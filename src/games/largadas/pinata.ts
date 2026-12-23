import { montaje, type EntradaPinata } from "../tres/pinata-3d";
import { camaraFija, type Mira } from "./encuadre";
import type { ArmarLargada, Zona } from "./tipos";

/**
 * La largada de la piñata: cuelga entera y se mece, prendida por la estrella que tiene adentro, y a su lado espera quien pega, con los
 * ojos vendados y el palo en las manos. Es una sola persona, así que acá no va ningún nombre.
 */

/** El patio, en píxeles del dibujo. La piñata cuelga de una cuerda de `CUERDA` píxeles. */
const RADIO = 78;
const PISO = 430;
const CUERDA = 200;
const COLGADA = 170;
/** Quien pega cree que la piñata está un poco más lejos: así espera a la izquierda, donde ni la piñata meciéndose ni el palo se tocan. */
const ESCALA_CHICO = 1.25;
export const BUSCA = -170;
/** Hasta dónde llega por la izquierda, con su palo. */
const COSTADO = -372;
const NADIE: readonly number[] = [-1];

/** Cuánto se inclina la cuerda a la hora `t`, en radianes: un vaivén parejo que nunca llega al palo. */
export const vaiven = (t: number): number => 0.1 * Math.sin(t * 1.5);

/** Dónde está la piñata a la hora `t`, desde el lugar del que cuelga. */
export const lugarDeLaPinata = (t: number): { x: number; y: number } => ({ x: Math.sin(vaiven(t)) * CUERDA, y: COLGADA - CUERDA + Math.cos(vaiven(t)) * CUERDA });

export const largada: ArmarLargada = (o) => {
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const e: EntradaPinata = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    fase: "hang",
    mundo: { piso: PISO, R: RADIO, k: 1, ks: ESCALA_CHICO, top: 0, restY: COLGADA },
    olla: { x: 0, y: 0, rot: 0, escX: 1, escY: 1, ver: true, grietas: 0 },
    cuerda: { x: 0, y: COLGADA - CUERDA - 200 },
    // Ya dio sus tres vueltas y está listo para pegar.
    chico: { busca: 0, vueltas: 3, inclina: 0, paso: 0, amp: 0, mareo: 0, golpe: null },
    ronda: { nombres: ["Ana"], colores: o.colores, pega: 0, estrellas: 1, sale: NADIE, llega: NADIE, faltan: null, desde: 0, corren: [], luces: [], ritmo: 1, asoma: null },
    rotura: -1,
    corona: -1,
  };
  const poner = (t: number, w: number, h: number, m: Mira): void => {
    const p = lugarDeLaPinata(t);
    // El patio cuelga sus guirnaldas alrededor del centro de la pantalla: el mundo se corre ahí.
    const cx = w / 2;
    e.olla.x = cx + p.x;
    e.olla.y = p.y;
    e.olla.rot = -vaiven(t) * 1.2;
    e.cuerda.x = cx;
    e.chico.busca = cx + BUSCA;
    e.chico.inclina = 0.03 * Math.sin(t * 1.1);
    // La hora del show en que la cámara ya terminó de entrar.
    Object.assign(e, { t: t + 10, w, h });
    e.cam.x = cx + m.x;
    e.cam.y = m.y;
    e.cam.zoom = m.zoom;
    vista.frame(e);
  };
  /** La piñata con todos sus picos y quien pega de cuerpo entero, con la cámara de frente: la cuenta es la del dibujo. */
  const camara = camaraFija({ zoom: 0.5, x: 0, y: 200 }, (m, w, h): Zona => ({
    x0: w / 2 + (COSTADO - m.x) * m.zoom,
    y0: h / 2 + (COLGADA - RADIO * 1.95 - m.y) * m.zoom,
    x1: w / 2 + (RADIO * 1.95 + 20 - m.x) * m.zoom,
    y1: h / 2 + (PISO + 34 - m.y) * m.zoom,
  }));
  return {
    figuras: 0,
    // Los pies van un poco más abajo que las figuras de los otros juegos: ahí el nombre tapa el piso, y no la piñata.
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, { ...zona, y1: zona.y1 + (h - zona.y1) * 0.35 })),
    cabeza: () => null,
    soltar: () => vista.destruir(),
  };
};
