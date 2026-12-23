/**
 * La foto de llegada: en el instante en que la ganadora cruza, la carrera se congela de costado, justo sobre la raya. La imagen queda en blanco y
 * negro y a oscuras, se calla todo, y una raya de luz la barre de punta a punta. Cuando termina la que ganó se enciende y cae el golpe.
 *
 * La foto dice la verdad: es el cuadro del cruce, con las cuatro a un hocico (`carrera-llegada-pareja.ts`). La luz entra por las colas y llega a los
 * hocicos al final, así quién cruzó primero se sabe recién ahí. Mientras barre no hay nombres, ni cartel, ni nada que señale a una.
 *
 * Todo es función de los segundos reales desde el cruce: sale del plan, así la sala y los celulares ven el mismo cuadro a la vez. Puro, sin DOM.
 */

/**
 * Los momentos de la foto, en segundos reales desde el cruce: el destello del obturador, la raya de luz que empieza y termina, la que ganó que se enciende
 * en su color, y el golpe, con el nombre, el sonido y los papelitos. Entre lo uno y lo otro pasa lo que tarda en verse.
 */
export const FOTO = { obturador: 0.22, barre: 0.26, barrida: 1.38, enciende: 1.4, golpe: 1.7 } as const;
/** La foto con `premios` premios: a qué hora se enciende cada lugar (`enciende[0]` es la primera) y cuándo cae el golpe, en segundos reales desde el cruce. */
export interface HorasDeLaFoto {
  readonly enciende: readonly number[];
  readonly golpe: number;
}
/** Lo que hay entre una luz y la que sigue cuando se dicen de a una, y cuando van en ola. */
export const ENTRE_LUCES = 0.6;
export const ENTRE_LA_OLA = 0.15;
/** Lo que la primera espera a la última de la ola. */
const TRAS_LA_OLA = 0.3;

/**
 * Las horas de la foto según cuántas ganan. Con una, las de siempre (`FOTO`). Con más, la foto dice el orden de llegada, del último lugar al primero:
 * dos o tres, de a una; de cuatro a ocho, una ola y la primera al final; y si son más de la mitad de la gente, las demás juntas y después la tercera,
 * la segunda y la primera. La primera luz es siempre a la misma hora y el golpe, lo de siempre después de la última. Mira cuántas son, nunca quiénes.
 */
export function horasDeLaFoto(premios: number, personas: number): HorasDeLaFoto {
  const n = Math.max(1, Math.floor(premios) || 1), deAUna = n < 4, podio = !deAUna && n * 2 > personas;
  const enciende = Array.from({ length: n }, (_, lugar) => {
    if (deAUna) return FOTO.enciende + ENTRE_LUCES * (n - 1 - lugar);
    if (podio) return FOTO.enciende + ENTRE_LUCES * Math.max(0, 3 - lugar);
    return FOTO.enciende + (lugar ? ENTRE_LA_OLA * (n - 1 - lugar) : ENTRE_LA_OLA * (n - 2) + TRAS_LA_OLA);
  });
  return { enciende, golpe: FOTO.golpe + ((enciende[0] as number) - FOTO.enciende) };
}
const DE_UNA = horasDeLaFoto(1, 1);

/** Qué lugares ya se encendieron a `s` segundos reales del cruce, del último al primero: en ese orden se prenden. */
export function encendidosEn(s: number, horas: HorasDeLaFoto): number[] {
  return horas.enciende.map((_, lugar) => lugar).filter((lugar) => s >= (horas.enciende[lugar] as number)).reverse();
}

/** Quiénes ya se encendieron, a los `s` segundos del cruce en la foto. La carrera nueva no tiene foto: ahí se enciende quien ganó, con el golpe. */
export function quienesSeEncienden(d: { nueva: boolean; tCrown: number; campeona: number; premiadas: readonly number[]; horasFoto: HorasDeLaFoto }, real: number, s: number, corona: number): number[] {
  if (d.nueva) return corona > 0 ? [d.campeona] : [];
  return real < d.tCrown ? [] : encendidosEn(s, d.horasFoto).map((lugar) => d.premiadas[lugar] as number);
}

/** Sin barrido, cuándo empieza a aparecer la imagen, entera y de a poco: termina cuando terminaría la luz. Hasta ahí, a oscuras. */
const APARECE = 1.2;
/** Cuánto tarda la escena en volver a su color con el golpe: de una, sin ola ni destello. */
export const FOTO_VUELVE = 0.12;

export interface EstadoFoto {
  /** Dónde va la raya de luz, de 0 (el borde de la izquierda) a 1. Lo que dejó atrás ya se ve. */
  barra: number;
  /** Sin barrido: cuánto apareció la imagen entera, de 0 a 1. Con la raya de luz es 0. */
  entera: number;
  /** El destello del obturador, de 0 a 1. Uno solo. */
  obturador: number;
  /** Cuánto se enciende la que ganó, o con varios premios la primera en encenderse, de 0 a 1. Cero hasta que la luz terminó de pasar. */
  gana: number;
  /** Cuánto volvió el color a todo lo demás, de 0 a 1. */
  vuelve: number;
}

const tope = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = tope(v);
  return x * x * (3 - 2 * x);
};

/**
 * La foto a `s` segundos reales del cruce, o `null` si no toca. Con `quieta` (quien pidió menos movimiento y quiso ver el show igual) no hay barrido ni
 * destello: la imagen sigue a oscuras el mismo rato, aparece entera de a poco y ahí se enciende quien ganó. Mostrarla nítida desde el cruce decía quién
 * había llegado primero más de un segundo antes que a los demás.
 */
export function estadoFoto(s: number, quieta = false, horas: HorasDeLaFoto = DE_UNA): EstadoFoto | null {
  if (!(s >= 0) || s >= horas.golpe + FOTO_VUELVE) return null;
  const desdeElGolpe = s - horas.golpe;
  return {
    barra: quieta ? 0 : suave((s - FOTO.barre) / (FOTO.barrida - FOTO.barre)),
    entera: quieta ? suave((s - APARECE) / (FOTO.barrida - APARECE)) : 0,
    obturador: quieta ? 0 : (1 - tope(s / FOTO.obturador)) ** 2,
    gana: suave((s - FOTO.enciende) / 0.16),
    vuelve: suave(desdeElGolpe / FOTO_VUELVE),
  };
}

/** Una franja de color encima de la escena, de arriba a abajo: dónde empieza, cuánto mide de ancho y su transparencia. */
export interface Franja { x: number; ancho: number; color: number; alfa: number }
const TINTA = 0x0b0a13, LUZ = 0xfff2d6;
/**
 * La misma foto sin el 3D, donde no hay con qué dejarla en blanco y negro: franjas encima de la escena quieta. Lo que la luz no pasó queda a oscuras, lo
 * que dejó atrás se ve apagado, y la raya va entre los dos con su resplandor. Con el golpe el velo se levanta. Nada mira quién ganó.
 */
export function franjasDeLaFoto(foto: EstadoFoto, ancho: number): Franja[] {
  const queda = 1 - foto.vuelve, x = Math.max(0, Math.min(ancho, (foto.barra * 1.16 - 0.08) * ancho)), franjas: Franja[] = [];
  const poner = (desde: number, hasta: number, color: number, alfa: number): void => {
    const a = Math.max(0, desde), b = Math.min(ancho, hasta);
    if (b > a && alfa > 0.004) franjas.push({ x: a, ancho: b - a, color, alfa });
  };
  poner(0, x, TINTA, 0.38 * queda);
  poner(x, ancho, TINTA, (0.9 - 0.52 * foto.entera) * queda);
  if (foto.barra > 0 && foto.barra < 1) {
    for (const [atras, adelante, alfa] of [[0.09, 0.02, 0.1], [0.045, 0.012, 0.16], [0.015, 0.006, 0.3], [0.003, 0.003, 1]] as const) poner(x - atras * ancho, x + adelante * ancho, LUZ, alfa);
  }
  poner(0, ancho, LUZ, foto.obturador);
  return franjas;
}

/**
 * La hora de la escena: corre con el show hasta el cruce, se queda en el cruce mientras dura la foto y sigue desde ahí con el golpe. `golpe` es la hora de
 * juego en que cae. Así nada de lo que se dibuja (el paso, el salto del festejo, la gente) se mueve en la foto.
 */
export const horaDeLaEscena = (t: number, cruce: number, golpe: number): number => (t <= cruce ? t : t < golpe ? cruce : cruce + (t - golpe));

/** Si a la hora `t` la escena está congelada en la foto. */
export const enLaFoto = (t: number, cruce: number, golpe: number): boolean => t >= cruce && t < golpe;
