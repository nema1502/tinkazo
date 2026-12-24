import { ponerGente } from "./escena";
import { type MarcaDeEmpresa, franjaDeLaMarca, marcaSobreElColor } from "./marca";
import { type Corte, type Medidor, type Pieza, type Plan, COLOR, encajar, HORAS, letraSobre, NOMBRE, partir, PREMIO, renglones, tinkazo } from "./medir";

/**
 * La foto de una campaña antes del sorteo, sin pintarla: la empresa la manda para que la gente vaya. Dice de quién es, qué se
 * sortea, cuándo se anota la gente, a qué hora es el sorteo y dónde. El fondo es el color de la marca.
 *
 * Son dos, como las del resultado: la cuadrada para el chat y la vertical para las historias. Ninguna lleva QR: el del lugar
 * vence a los pocos minutos a propósito, y desde la foto todavía no se puede anotar nadie.
 *
 * Tampoco lleva una dirección web: la gente se anota en el lugar, y quien viera tinkazo.app al pie entraría a buscar la campaña
 * y no la encontraría. Al pie va la marca Tinkazo, chica.
 */
export interface FotoDeCampana {
  empresa: MarcaDeEmpresa;
  /** Arriba del premio: Sorteo. */
  rotulo: string;
  /** 3 premios de 40 dólares digitales. */
  premio: string;
  /** El día, desde y hasta qué hora se anota la gente, y la hora del sorteo: cada uno en su renglón. */
  cuando: string[];
  /** El lugar, como se escribió. */
  lugar: string;
}

const LADO = 1080;
const ALTO = 1920;
const PISO = 38;

const RENGLON_DEL_PREMIO = 1.03;
const RENGLON_DE_LAS_HORAS = 1.2;
const RENGLON_DEL_LUGAR = 1.04;

/** El día y las horas, todos con la misma letra. Si uno no entra ni con la más chica, sigue en el renglón de abajo. */
function horas(medir: Medidor, cuando: readonly string[], w: number, tope: number, piso: number): Corte {
  const justo = Math.min(tope, ...cuando.map((t) => Math.floor(w / medir(t, HORAS))));
  if (justo >= piso) return { tam: justo, renglones: [...cuando] };
  return { tam: piso, renglones: cuando.flatMap((t) => partir(medir, t, w, piso, HORAS)) };
}

/** Sorteo y el premio, en el medio de lo que queda, y el día y las horas al pie. */
function centro(medir: Medidor, f: FotoDeCampana, x: number, w: number, arriba: number, abajo: number, o: { premio: number; horas: number }, color: string): Pieza[] {
  // Lo menos que queda entre el premio y las horas.
  const AIRE = 44;
  const ROTULO = 58, altoDelRotulo = ROTULO * 1.15;
  const h = horas(medir, f.cuando, w, o.horas, 44);
  const techo = abajo - h.renglones.length * h.tam * RENGLON_DE_LAS_HORAS;
  const p = encajar(medir, f.premio, w, techo - arriba - altoDelRotulo - AIRE, { tope: o.premio, piso: 56, maximo: 4, alto: RENGLON_DEL_PREMIO, letra: NOMBRE });
  const altoDelPremio = p.renglones.length * p.tam * RENGLON_DEL_PREMIO;
  const y = arriba + Math.max(0, (techo - arriba - altoDelRotulo - altoDelPremio - AIRE / 2) / 2);
  return [
    ...renglones(medir, "titulo", { tam: ROTULO, renglones: [f.rotulo] }, x, y, 1.15, PREMIO, color),
    ...renglones(medir, "premio", p, x, y + altoDelRotulo, RENGLON_DEL_PREMIO, NOMBRE, color),
    ...renglones(medir, "horas", h, x, techo, RENGLON_DE_LAS_HORAS, HORAS, color),
  ];
}

/** El lugar con su ícono, en uno o dos renglones. Devuelve también su alto. */
function lugar(medir: Medidor, texto: string, x: number, w: number, arriba: number, h: number, tope: number, color: string): { piezas: Pieza[]; alto: number } {
  const icono = Math.round(tope * 0.98), corrido = Math.round(icono * 0.76 + tope * 0.3);
  const c = encajar(medir, texto, w - corrido, h, { tope, piso: PISO, maximo: 2, alto: RENGLON_DEL_LUGAR, letra: NOMBRE });
  const alto = Math.max(icono, c.renglones.length * c.tam * RENGLON_DEL_LUGAR);
  return {
    alto,
    piezas: [
      { tipo: "lugar", x, y: Math.round(arriba + (alto - icono) / 2), alto: icono, color },
      ...renglones(medir, "lugar", c, x + corrido, arriba + (alto - c.renglones.length * c.tam * RENGLON_DEL_LUGAR) / 2, RENGLON_DEL_LUGAR, NOMBRE, color),
    ],
  };
}

/** Quien levanta el premio, uno de los muñecos de muestra del sitio: su imagen la dibuja `src/campana/foto-de-campana.ts`. */
export const LEVANTA = "Elena Condori";
/** Si alguien levanta el premio en la foto cuadrada. Con uno de más letras no hay lugar para nadie al lado: van las letras solas, sobre los rayos. */
export const llevaGente = (premio: string): boolean => premio.length <= 40;

/** Quien levanta el premio, al costado: el mismo muñeco y la misma moneda de los juegos. */
function escena(f: FotoDeCampana, x0: number, x1: number, techo: number, base: number): Pieza[] {
  return ponerGente([{ nombre: LEVANTA, premio: f.premio }], { x0, x1, techo, base }, "claro");
}

/** Hasta qué tamaño puede ir la marca: siempre un poco menos que el premio, que es lo que se lee de lejos. Con uno de muchas letras, el premio se achica y ella con él. */
const topeDeLaMarca = (medio: readonly Pieza[], tope: number): number => Math.min(tope, ...medio.flatMap((p) => (p.tipo === "texto" && p.que === "premio" ? [p.tam - 4] : [])));

/** La de la campaña para el chat. */
export function planCampanaCuadrada(medir: Medidor, f: FotoDeCampana): Plan {
  const M = 72, W = LADO - 2 * M, BANDA = 204, FRANJA = 176;
  const color = letraSobre(f.empresa.color), piso = LADO - BANDA, corto = llevaGente(f.premio);
  const donde = lugar(medir, f.lugar, M, W, 0, 92, 56, COLOR.crema);
  // El lugar y la marca Tinkazo, juntos en el medio de la banda.
  const MARCA = 40, aire = 22, arriba = Math.round(piso + (BANDA - donde.alto - aire - MARCA * 0.74) / 2);
  const medio = centro(medir, f, M, corto ? 560 : W, FRANJA + 36, piso - 40, { premio: corto ? 120 : 170, horas: 52 }, color);
  return {
    w: LADO,
    h: LADO,
    piezas: [
      { tipo: "caja", x: 0, y: 0, w: LADO, h: LADO, color: f.empresa.color },
      { tipo: "rayos", x: 840, y: 560, color: COLOR.blanco },
      // Al lado de la persona el premio va más chico, y la marca también.
      ...franjaDeLaMarca(medir, f.empresa, LADO, FRANJA, M, 120, topeDeLaMarca(medio, corto ? 60 : 78)),
      ...(corto ? escena(f, 600, LADO, FRANJA + 24, piso) : []),
      ...medio,
      { tipo: "caja", x: 0, y: piso, w: LADO, h: BANDA, color: COLOR.noche },
      ...lugar(medir, f.lugar, M, W, arriba, 92, 56, COLOR.crema).piezas,
      ...tinkazo(medir, M, Math.round(arriba + donde.alto + aire + MARCA * 0.74), MARCA, COLOR.crema, COLOR.rosa),
    ],
  };
}

/** La de la campaña para historias, entre 250 y 1670. */
export function planCampanaVertical(medir: Medidor, f: FotoDeCampana): Plan {
  const M = 64, W = LADO - 2 * M;
  const color = letraSobre(f.empresa.color), abajo = 1450;
  const donde = lugar(medir, f.lugar, M, W, abajo, 120, 60, color);
  const y = Math.round(abajo + donde.alto + 26);
  // El premio es lo que se lee desde lejos, más grande que la marca: con uno de muchas letras, quien lo levanta le deja un renglón más.
  const piso = f.premio.length <= 24 ? 960 : 880, medio = centro(medir, f, M, W, piso, 1430, { premio: 120, horas: 52 }, color);
  return {
    w: LADO,
    h: ALTO,
    piezas: [
      { tipo: "caja", x: 0, y: 0, w: LADO, h: ALTO, color: f.empresa.color },
      { tipo: "rayos", x: LADO / 2, y: 690, color: COLOR.blanco },
      ...marcaSobreElColor(medir, f.empresa, LADO, M, 262, 150, topeDeLaMarca(medio, 72)),
      ...escena(f, 0, LADO, 350, piso),
      ...medio,
      ...donde.piezas,
      ...tinkazo(medir, M, y + 52, 40, color),
    ],
  };
}
