import { medidasMarcador, MARCADOR } from "../pixi/kit/marcador";
import { vistaDelCorral, type Forma, type Hud, type Pantalla } from "./carrera-forma";

/**
 * Los tres tiempos de quien se queda en el camino, sin PixiJS: primero se la señala, después tiende su aguayo y al final su cara vuela a
 * la fila del picnic, que queda a la vista hasta la recta. Con tandas, quienes no pasan llegan a la fila en una ola, cuando cierra el portón.
 *
 * Todo es función de la hora y sale del plan (`Datos.tiempos`, `Datos.tandas`): quién se queda y cuándo ya estaba decidido. No sabe quién gana.
 */

/** El rosado del picnic: el mismo en el medallón, en la fila y en el aro del piso. El hondo es para lo que lleva letra clara encima. */
export const ROSADO = 0xe8488f;
export const ROSADO_HONDO = 0xa8195c;
/** Quienes no pasaron, en la tarjeta de nombres: sobre tinta, a media luz y tachados. */
export const ROSADO_CLARO = 0xff9cc2;
export const NO_PASA_ALFA = 0.55;

/** Cuánto antes de echarse se la señala y cuánto dura después, en segundos, como mucho. */
export const ANTES = 1;
export const DESPUES = 1.3;
/** Con la siguiente cerca, qué parte del hueco es de antes de la segunda. Lo demás es de después de la primera, menos el aire. */
const PARTE_ANTES = 0.4;
/** Lo que queda libre entre una y la siguiente: el medallón termina de irse y se ve salir la cara a la fila. */
export const AIRE_ENTRE = 0.18;
/** Lo que nunca se recorta por un cambio de punta: a menos de esto de una echada la punta no cambia con anuncio (`carrera-show.ts`). */
const JUSTO_ANTES = 0.5, JUSTO_DESPUES = 0.8;
/** Lo que tarda la cara en volar hasta la fila. */
export const VUELA = 0.4;
/** Cuándo empieza la ola de una tanda, contado desde que cierra el portón, y cuánto después sale la última. */
const OLA = { desde: 0.1, dura: 0.5 } as const;

export interface Ventana {
  quien: number;
  /** Desde cuándo se la señala. */
  desde: number;
  /** Cuándo se echa su llama. */
  t: number;
  /** Cuándo su cara sale volando. */
  hasta: number;
}

/**
 * Una ventana por echada, en orden. Dos nunca se pisan ni se tocan: el centro de atención es uno solo. Y si cerca cambia quién va adelante
 * (`cambios`), la ventana le cede el lugar: entra después, o se va antes. Si quien se va lleva la marca de la punta, se la señala recién cuando
 * la marca pasa a otra, o con la echada: el aro de quien va primero y el de quien se queda, juntos, decían dos cosas a la vez.
 */
export function ventanasDe(echadas: readonly { t: number; quien: number }[], cambios: readonly { t: number; quien?: number }[] = []): Ventana[] {
  const e = [...echadas].sort((a, b) => a.t - b.t);
  return e.map((x, i) => {
    const previa = e[i - 1], sigue = e[i + 1];
    let antes = Math.min(ANTES, previa ? PARTE_ANTES * (x.t - previa.t) : ANTES), despues = Math.min(DESPUES, sigue ? (1 - PARTE_ANTES) * (sigue.t - x.t) - AIRE_ENTRE : DESPUES);
    for (const c of cambios) {
      const p = c.t - x.t;
      if (p <= -JUSTO_ANTES && p > -antes) antes = Math.max(JUSTO_ANTES, -p - 0.25);
      if (p >= JUSTO_DESPUES && p < despues) despues = Math.max(JUSTO_DESPUES, p - 0.1);
    }
    cambios.forEach((c, k) => {
      const suelta = Math.min(x.t, cambios[k + 1]?.t ?? Infinity);
      if (c.quien === x.quien && c.t < x.t && suelta > x.t - antes) antes = x.t - suelta;
    });
    return { quien: x.quien, t: x.t, desde: x.t - antes, hasta: x.t + despues };
  });
}

export const ventanaEn = (v: readonly Ventana[], t: number): Ventana | null => v.find((x) => t >= x.desde && t < x.hasta) ?? null;

/** Lo menos que se lee una línea del relator, en segundos. */
const SE_LEE = 0.9;
/**
 * Entre qué horas la caja del relator cede: la línea que sigue ahí dice que se queda otra persona, y ya se ve en grande la cara de la siguiente. Las
 * dos juntas decían que la de la cara era la nombrada. Va desde que se la señala, con la línea ya leída, hasta que sale la línea que sigue.
 */
export function relatoAjeno(guion: readonly { t: number; texto?: unknown; hecho?: { tipo: string; quien?: number } }[], ventanas: readonly Ventana[]): { desde: number; hasta: number }[] {
  const lineas = guion.filter((l) => l.texto !== undefined).sort((a, b) => a.t - b.t);
  return ventanas.flatMap((v) => {
    const i = lineas.filter((l) => l.t <= v.desde).length - 1, l = lineas[i];
    if (!l || l.hecho?.tipo !== "salio" || l.hecho.quien === v.quien) return [];
    const desde = Math.max(v.desde, l.t + SE_LEE), hasta = lineas[i + 1]?.t ?? v.t;
    return hasta > desde ? [{ desde, hasta }] : [];
  });
}

/** Alguien de la fila: desde cuándo vuela su cara hasta ahí. `sola`: sale de su medallón. Las de una tanda salen de su llama. */
export interface EnLaFila {
  quien: number;
  vuela: number;
  sola: boolean;
}

/** Todos los que se quedan, en el orden en que llegan a la fila. */
export function filaDe(tandas: readonly { tCierra: number; noPasan: readonly number[] }[], ventanas: readonly Ventana[]): EnLaFila[] {
  return [
    ...tandas.flatMap((h) => h.noPasan.map((quien, i) => ({ quien, vuela: h.tCierra + OLA.desde + (OLA.dura * i) / Math.max(1, h.noPasan.length - 1), sola: false }))),
    ...ventanas.map((v) => ({ quien: v.quien, vuela: v.hasta, sola: true })),
  ].sort((a, b) => a.vuela - b.vuela);
}

/** Cuántos ya salieron para la fila a la hora `t`. */
export function cuantosEn(fila: readonly EnLaFila[], t: number): number {
  let n = 0;
  while (n < fila.length && (fila[n] as EnLaFila).vuela <= t) n++;
  return n;
}

/** Desde que pasó la última, cuándo se apaga el primer nombre de quienes no pasan, y cuánto antes de que cierre el portón se apaga el último. */
const SE_APAGAN = { desde: 0.3, hasta: 0.4 } as const;
/** Cuánto queda la tarjeta de la última tanda después de que cierra el portón: ahí nadie espera su turno. */
const TARJETA_ULTIMA = 1.5;
interface TandaEnTarjeta { salidas: readonly number[]; noPasan: readonly number[]; tCierra: number; tFin: number }
/**
 * Cuándo se apaga el nombre de quien no pasa. Con la última que pasó ya no hay lugar para nadie más: los demás se van apagando uno por uno hasta
 * que el portón cierra. Así se llega a leer quién quedó afuera, sin alargar el show.
 */
export function seApagaEn(h: TandaEnTarjeta, persona: number): number {
  const i = h.noPasan.indexOf(persona), a = (h.salidas.at(-1) ?? h.tCierra) + SE_APAGAN.desde, b = h.tCierra - SE_APAGAN.hasta;
  return i < 0 ? Infinity : Math.min(h.tCierra, a + (Math.max(0, b - a) * i) / Math.max(1, h.noPasan.length - 1));
}
/** De qué tanda es la tarjeta a la hora `t` y cuánto se ve, de 0 a 1. */
export function tarjetaDeTanda<T extends TandaEnTarjeta & { t0: number }>(tandas: readonly T[], t: number): { h: T; alfa: number } | null {
  const i = tandas.findIndex((x) => t < x.tFin), ultima = i < 0 || i === tandas.length - 1, h = ultima ? tandas.at(-1) : tandas[i];
  if (!h) return null;
  const alfa = liso((t - (h.t0 - 0.05)) / 0.25) * (1 - liso((t - (ultima ? h.tCierra + TARJETA_ULTIMA : h.tFin - 0.2)) / 0.25));
  return alfa > 0 ? { h, alfa } : null;
}

/** El rincón de la fila, en píxeles. `cinta`: hasta dónde llega la cinta del camino, que le deja el lugar. */
export interface RinconDeLaFila { x0: number; x1: number; y: number; alto: number; cinta: number }
/** Cuánto mide el signo del principio de la fila, contra el alto del rincón, y lo que ocupa con su aire. */
export const SIGNO = 0.62;
export const lugarDelSigno = (alto: number): number => 1.25 * SIGNO * alto;
/** Lo más que la fila le toma a la cinta, a lo ancho. */
const PARTE_DE_LA_CINTA = 0.6;
/**
 * Dónde va la fila. En un celular parado, el renglón libre debajo del contador. En una pantalla ancha, al lado de la cinta y a su derecha: arriba
 * de la pista y lejos del contador. Debajo de la cinta les caía encima a las llamas de la fila de atrás. Pide lo que ocupan todas sus caras.
 */
export function rinconDeLaFila(p: Pantalla, hud: Hud, total: number): RinconDeLaFila {
  const u = p.u, x1 = p.w - MARCADOR.x * u;
  if (p.retrato) {
    const alto = hud.bajo - (p.top + 18 * u + medidasMarcador(u).alto);
    return { x0: MARCADOR.x * u, x1, y: hud.bajo - alto, alto, cinta: hud.cinta.x1 };
  }
  const y = p.top + 4 * u, alto = hud.bajo - 2 * u - y, lado = alto / 1.4;
  const pide = lugarDelSigno(alto) + (1.8 + 1.12 * Math.max(0, total - 1)) * lado + 2;
  const x0 = x1 - Math.min(pide, PARTE_DE_LA_CINTA * (x1 - hud.cinta.x0));
  return { x0, x1, y, alto, cinta: total ? x0 - 14 * u : hud.cinta.x1 };
}

/** Hasta dónde llega la cinta a la hora `t`: entera mientras no hay a quién poner en la fila, y corta desde que sale la primera cara (`vuela`). */
const CEDE_LA_CINTA = 0.5;
export function cintaALaHora(t: number, vuela: number, entera: number, corta: number): number {
  return entera + (corta - entera) * liso((t - vuela + CEDE_LA_CINTA) / CEDE_LA_CINTA);
}

export interface LugarDeLaFila {
  /** Lo que mide cada cara, de una columna a la siguiente y de un renglón al otro, en píxeles. */
  lado: number;
  paso: number;
  baja: number;
  renglones: number;
  /** Cuántas caras se ven a la vez. Con más gente quedan las últimas que llegaron. */
  caben: number;
}
/** Lo menos que mide una cara para reconocerse, en píxeles, y cuánto de cada una queda a la vista si van encimadas. */
const CARA_MINIMA = 18, A_LA_VISTA = 0.62;

/**
 * Cómo se acomodan las caras en un rincón de `ancho` por `alto`: en un renglón, o en dos si son muchas, con la que las deje más grandes. Se
 * decide una vez, con todos los que se van a quedar, así ninguna cambia de tamaño ni de lugar mientras se llena.
 */
export function acomodarFila(total: number, ancho: number, alto: number): LugarDeLaFila {
  const con = (renglones: number): LugarDeLaFila & { seVe: number } => {
    const lado = alto / (1.12 * renglones + 0.28), columnas = Math.ceil(total / renglones), libre = Math.max(0, ancho - 1.8 * lado);
    const paso = Math.max(A_LA_VISTA * lado, Math.min(1.12 * lado, columnas > 1 ? libre / (columnas - 1) : 0)), caben = Math.min(total, renglones * (1 + Math.floor(libre / paso + 1e-6)));
    return { lado, paso, baja: 1.12 * lado, renglones, caben, seVe: Math.min(lado, paso) * (caben / Math.max(1, total)) ** 0.5 };
  };
  const { seVe, ...uno } = con(1), { seVe: enDos, ...dos } = con(2);
  // Si en uno alguien queda afuera, van en dos: que estén todos vale más que una cara más grande.
  return dos.lado >= CARA_MINIMA && (enDos > seVe || dos.caben > uno.caben) ? dos : uno;
}

/** Desde cuál de la lista se muestran, con `llegaron` en la fila: se corren de a una columna entera. */
export const primeraALaVista = (llegaron: number, l: Pick<LugarDeLaFila, "caben" | "renglones">): number => Math.max(0, Math.ceil((llegaron - l.caben) / l.renglones) * l.renglones);

/** Cuántas columnas toma el número de quienes ya no entran en la fila, si mide `ancho`. Nunca más de la mitad. */
export const columnasDelMas = (l: LugarDeLaFila, ancho: number): number => Math.max(1, Math.min(Math.floor(l.caben / l.renglones / 2), Math.ceil((ancho + 2) / l.paso)));

export interface Medallon { x: number; y: number; lado: number }
/** La letra del nombre contra la cara, y el alto de su placa con dos renglones, en letras. */
export const LETRA = 0.27;
const DOS_RENGLONES = 2.51;

/**
 * Dónde va el medallón y cuánto mide la cara. En un celular parado, arriba a la izquierda, pegado a la fila (`arriba`: dónde termina), sobre el
 * campo de atrás: abajo tapaba a las llamas más grandes y a la que se queda. En una pantalla ancha, a la derecha, donde el grupo todavía no llegó,
 * entero entre lo de arriba y lo que se le reserva al relator (`piso`), también con el nombre en dos renglones de `letra`.
 * Siempre en el mismo lugar, así la vista aprende dónde mirar. Sin 3D (`plano`) las llamas llegan hasta arriba: en un celular parado va más chico y la
 * cámara le hace lugar (`vistaConMedallon`).
 */
export function lugarDelMedallon(p: { w: number; h: number; retrato: boolean; arriba: number; piso: number; letra: number; plano?: boolean }): Medallon {
  if (p.retrato) {
    // Hasta acá llega el lugar libre: más grande tapaba a las últimas de las filas de atrás, medido con 12, 24 y 40 personas.
    const lado = Math.min(0.18 * p.w, 0.1 * p.h) * (p.plano ? 0.68 : 1);
    return { x: 1.24 * lado, y: p.arriba + 0.66 * lado, lado };
  }
  const cabe = p.piso - p.arriba, lado = Math.min(0.18 * p.h, (cabe - DOS_RENGLONES * p.letra) / 1.86, cabe / (1.86 + DOS_RENGLONES * LETRA));
  return { x: p.w - 1.75 * lado, y: Math.min(0.52 * p.h, p.piso - 0.86 * lado - DOS_RENGLONES * Math.max(p.letra, LETRA * lado)), lado };
}

/** Lo que mide la flecha que señala a su llama, y lo que se separa del medallón, contra la cara. */
export const FLECHA = 0.3, SEPARA = 0.05;
/** Dónde termina la placa con su nombre, en un renglón: en un celular parado, sin 3D, ningún nombre de la pista sube de ahí. */
export const bajoDelMedallon = (m: Medallon, letra: number): number => m.y + 0.86 * m.lado + (DOS_RENGLONES / 2 + 0.35) * Math.max(letra, LETRA * m.lado);
/**
 * La cámara del grupo sin 3D, con el medallón en su lugar: las llamas no lo pisan nunca, ni sus nombres. En un celular parado el grupo queda entero
 * debajo, como con la tarjeta del corral. En una pantalla ancha, a su izquierda: se corre lo que tiene libre atrás y, si no alcanza, se aleja lo justo.
 * `camX`: la de siempre, con el frente del grupo en `forma.ancla`. `atras`: cuánto mide el grupo del frente a la última, con su nombre. `asoma`: cuánto
 * pasa del hocico de la primera su nombre, si va arriba y es más ancho que ella.
 */
export function vistaConMedallon(P: Pantalla, forma: Pick<Forma, "y0" | "y1" | "ancla">, o: { camX: number; atras: number; asoma: number; m: Medallon; letra: number }): { x: number; y: number; z: number } {
  const { m } = o, aire = 6 * P.u, flecha = FLECHA + SEPARA;
  if (P.retrato) return vistaDelCorral(P, forma, { camX: o.camX, atras: 0, yTop: bajoDelMedallon(m, o.letra) + flecha * m.lado + aire });
  // Con la flecha del lado de las llamas, o con un nombre largo en la placa, que es más ancho que el aguayo.
  const tope = m.x - Math.max(1.15 + flecha, 1.55) * m.lado - aire - o.asoma, borde = 0.02 * P.w;
  if (forma.ancla <= tope) return { x: o.camX, y: P.h / 2, z: 1 };
  const z = Math.max(0.6, Math.min(1, (tope - borde) / o.atras)), frente = o.camX + forma.ancla - P.w / 2;
  // Las patas de la última fila quedan donde estaban, encima del relator.
  return { x: frente - (tope - P.w / 2) / z, y: P.bottom - (P.bottom - P.h / 2) / z, z };
}

/** Cuánto se señala a alguien a la hora `t`, de 0 a 1: entra y se va en dos décimas. */
export const cuantoSenala = (v: Ventana, t: number): number => liso((t - v.desde) / 0.2) * (1 - liso((t - v.hasta + 0.2) / 0.2));

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};
/** Llega de más y vuelve: el rebote de lo que se planta. */
export const rebote = (p: number): number => {
  const q = Math.max(0, Math.min(1, p)) - 1;
  return 1 + 2.7 * q * q * q + 1.7 * q * q;
};

export interface Pose {
  /** El tamaño de todo el medallón, de 0 a 1 con un rebote, y cuánto se ve. */
  escala: number;
  alfa: number;
  /** Cuánto se alza la cara, en lados: el salto hasta el aguayo. Y cuánto se aplasta al caer. */
  salto: number;
  aplasta: number;
  /** El globito con lo que la tentó, de 0 a 1. */
  globo: number;
  /** El aguayo desenrollado, la comida servida y el polvo que levanta al caer, de 0 a 1. */
  aguayo: number;
  comida: number;
  polvo: number;
  /** Cuánto se apagó su cara, y el sello de que ya no corre (la llama tachada), que cae con un rebote. De 0 a 1. */
  apagada: number;
  sello: number;
}

/** Cuánto dura el salto hasta el aguayo. */
const SALTA = 0.26;

/** Lo que hace falta para ver a la persona con lo que la tentó, y lo que tiene que quedar después para ver el sello, en segundos. */
const SE_VE_ANTES = 0.5, SE_VE_DESPUES = 0.7;
/**
 * Cuánto después de la echada salta su cara al aguayo. Casi siempre, nada. A quien va adelante se la señala recién con la echada (`ventanasDe`): su cara
 * espera un momento con lo que la tentó, así también se entiende por qué se queda. Solo lo que deja la que sigue.
 */
export const corrida = (v: Ventana): number => Math.max(0, Math.min(SE_VE_ANTES - (v.t - v.desde), v.hasta - v.t - SE_VE_DESPUES));

/** El medallón de esa ventana a la hora `t`. `quieto`: quien pidió menos movimiento ve lo mismo, sin rebotes, saltos ni aplastes. */
export function poseDe(v: Ventana, t: number, quieto = false): Pose {
  const a = t - v.desde, p = t - v.t - corrida(v), sale = liso((t - v.hasta) / 0.18);
  if (quieto) {
    const si = (ya: boolean): number => (ya ? 1 : 0), cayo = p > SALTA;
    return { escala: si(a >= 0), alfa: liso(a / 0.2) * (1 - sale), salto: 0, aplasta: 0, globo: si(a >= 0 && p < 0), aguayo: si(p >= 0), comida: si(p >= 0), polvo: 0, apagada: liso((p - SALTA) / 0.14), sello: si(cayo) };
  }
  return {
    escala: (a < 0 ? 0 : rebote(a / 0.24)) * (1 - 0.4 * sale),
    alfa: a < 0 ? 0 : 1 - sale,
    salto: p > 0 && p < SALTA ? 0.34 * Math.sin((Math.PI * p) / SALTA) : 0,
    aplasta: p > SALTA ? 0.16 * Math.exp(-9 * (p - SALTA)) * Math.cos(22 * (p - SALTA)) : 0,
    globo: rebote((a - 0.16) / 0.2) * (a > 0.16 ? 1 : 0) * (1 - liso(p / 0.12)),
    aguayo: liso((p - 0.04) / 0.24),
    comida: p > 0.24 ? rebote((p - 0.24) / 0.2) : 0,
    polvo: Math.max(0, Math.min(1, (p - SALTA) / 0.45)),
    apagada: liso((p - SALTA) / 0.14),
    sello: p > SALTA + 0.04 ? rebote((p - SALTA - 0.04) / 0.18) : 0,
  };
}
