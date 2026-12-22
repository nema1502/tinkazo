import { montaje, type EntradaPinata } from "../tres/pinata-3d";
import { camaraFija, type Mira } from "./encuadre";
import type { ArmarLargada, Zona } from "./tipos";

/**
 * La largada de la piñata: cuelga entera y se mece, con el chico al lado y el palo en alto. Nadie está a la vista: la gente son
 * los caramelos, que siguen adentro. Por eso acá no va ningún nombre.
 */

/** El patio, en píxeles del dibujo. La piñata cuelga de una cuerda de `CUERDA` píxeles. */
const RADIO = 78;
const PISO = 430;
const CUERDA = 200;
const COLGADA = 170;
/** El chico se para a la izquierda, donde ni la piñata meciéndose ni el palo se tocan. */
const ESCALA_CHICO = 1.25;
export const LUGAR_DEL_CHICO = -250;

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
    mundo: { piso: PISO, R: RADIO, k: 1, ks: ESCALA_CHICO, ky: PISO + 24, top: 0, restY: COLGADA },
    olla: { x: 0, y: 0, rot: 0, escX: 1, escY: 1, ver: true, grietas: 0 },
    cuerda: { x: 0, y: COLGADA - CUERDA - 200 },
    chico: { x: 0, vueltas: 0, inclina: 0, paso: 0, amp: 0, palo: -0.95, mareo: 0, remera: o.colores[3 % o.colores.length] ?? 0x00a896 },
    car: [],
    asoma: { ver: false, x: 0, y: 0, tam: 0, rot: 0, color: 0 },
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
    e.chico.x = cx + LUGAR_DEL_CHICO;
    e.chico.inclina = 0.03 * Math.sin(t * 1.1);
    e.chico.palo = -0.95 + 0.07 * Math.sin(t * 1.3);
    // La hora del show en que la cámara ya terminó de entrar.
    Object.assign(e, { t: t + 10, w, h });
    e.cam.x = cx + m.x;
    e.cam.y = m.y;
    e.cam.zoom = m.zoom;
    vista.frame(e);
  };
  /** La piñata con todos sus picos y el chico de cuerpo entero, con la cámara de frente: la cuenta es la del dibujo. */
  const camara = camaraFija({ zoom: 0.5, x: 0, y: 200 }, (m, w, h): Zona => ({
    x0: w / 2 + (LUGAR_DEL_CHICO - 40 - m.x) * m.zoom,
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
