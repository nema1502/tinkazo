import { BAJO, FOV } from "./pasos";

/**
 * Dónde va la pancarta con la marca de quien pone los premios (#749): atrás de quienes ganaron y por encima de sus cabezas, como el
 * fondo de un escenario. Puro: con la misma pantalla y el mismo podio, el mismo lugar.
 *
 * Se piensa como se ve, igual que la tribuna: en las unidades del muñeco sobre el plano de la tarima. Nada de lo que está en la pantalla
 * queda atrás de un premio ni debajo del título: si no entra, la cámara se aleja un poco, y si ni así, la pancarta es más chica.
 */

/** La tela toma una de tres formas, según el logo: no se estira al azar. `proporcion`, su ancho por cada unidad de alto. */
export const FORMAS = { ancha: 2.9, cuadrada: 1.35, alta: 0.86 } as const;
export type FormaDeTela = keyof typeof FORMAS;
/** `p`, el ancho del logo por cada unidad de alto. */
export const formaPara = (p: number): FormaDeTela => (p >= 1.9 ? "ancha" : p >= 0.8 ? "cuadrada" : "alta");
/** El borde de la tela y el aire alrededor del logo, en partes del alto de la tela. A uno cuadrado o alto lo limita el alto, y lleva menos. */
export const BORDE = 0.055, AIRE = { ancha: 0.065, cuadrada: 0.05, alta: 0.05 } as const;
/** Lo que mide el logo en su tela, en partes del alto de ella: entra entero, y nunca se deforma. */
export function enLaTela(p: number, forma: FormaDeTela = formaPara(p)): { readonly w: number; readonly h: number } {
  const queda = 2 * (BORDE + AIRE[forma]), h = Math.min(1 - queda, (FORMAS[forma] - queda) / p);
  return { w: h * p, h };
}

export interface CajaEnPantalla {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** Lo que se ve sobre el plano de la tarima, con el cero en su medio y en su piso. */
export interface CajaVista {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  /** Si es un palo de la pancarta, dónde se clava de verdad. */
  readonly palo?: { readonly x: number; readonly z: number };
}
export interface PedidoDeTela {
  readonly W: number;
  readonly H: number;
  /** El lugar del podio, el mismo de la cámara. */
  readonly libre: CajaEnPantalla;
  /** Lo que la página pone arriba: el título, el QR, el nombre del evento y los botones. La pancarta no los toca. */
  readonly estorbos: readonly CajaEnPantalla[];
  /** Hasta dónde llega el premio más alto, o el gorro, con quien ganó parado en su lugar. */
  readonly techo: number;
  /** Cuántos ganaron. */
  readonly ganan: number;
  /** El ancho del logo por cada unidad de alto. */
  readonly p: number;
  /** Con mucha gente alrededor, qué parte de lo más grande que se hace (`MAS_CHICA`). Sin decirlo, entera. */
  readonly achica?: number;
  /** El alto del logo en el cartelito de la esquina, en píxeles. Si en la tela queda más chico no hay pancarta, y sigue el cartelito. */
  readonly minimo?: number;
  /** Las caras de la gente del juego que quedan más atrás que la tela, si se ve `alto` (`carasEnVista`): no tapa ninguna. */
  readonly caras?: (alto: number) => readonly CajaVista[];
}
/** Las medidas que se prueban si con la entera la gente no entra a los costados. */
export const MAS_CHICA = [0.8, 0.64] as const;

/** Los palos salen de los costados de la tela con sus cintas, y pasan un poco de su borde de arriba, en unidades del muñeco. */
export const PALO = { sale: 3, cinta: 7, sube: 3 } as const;
/** El aire entre una soga de la que cuelga y la cara de alguien: contra el borde de la pantalla la soga se ve apenas más adentro o más afuera. */
const JUNTO_A_LA_SOGA = 3;
/** El aire con lo que tiene al lado, y con el borde de la pantalla. */
const LIBRE_PX = 9;
/**
 * Lo más grande que se hacen la tela, de ancho, y el logo, de alto, en partes de la pantalla. En un celular parado, con una más ancha la
 * gente no entraba a los costados, y para que se viera la cámara se iba tan lejos que quien ganó quedaba chico.
 */
const TOPE = { acostada: [0.36, 0.23], parada: [0.58, 0.15] } as const;
/** Lo que mide de ancho la tela, en partes de la pantalla, para que se lea desde la última fila: con eso la cámara no se aleja más. */
export const SE_LEE = { acostada: 0.3, parada: 0.58 } as const;
const parada = (W: number, H: number): boolean => H > W * 1.05;
/**
 * Lo más que se aleja la cámara para hacerle lugar: primero la persona, que no puede quedar chica por la marca. Un logo cuadrado o alto
 * necesita más alto que uno ancho. Con varias personas cada nombre va al pie de la suya, y se achicaría con ella. Con más de seis los nombres
 * van en la lista, y en un celular parado eso pasa con más de tres. Ahí, con dos personas, a cada una le sobra ancho.
 */
export const SE_ALEJA = { una: 1.2, unaAlta: 1.25, varias: 1.13, dosParada: 1.25, muchas: 1.3 } as const;
const PASO = 1.03;
type Cuanto = Pick<PedidoDeTela, "ganan" | "p" | "W" | "H">;
export const cuantoCede = ({ ganan, p, W, H }: Cuanto): number => (ganan > (parada(W, H) ? 3 : 6) ? SE_ALEJA.muchas : ganan === 2 && parada(W, H) ? SE_ALEJA.dosParada : ganan > 1 ? SE_ALEJA.varias : formaPara(p) === "ancha" ? SE_ALEJA.una : SE_ALEJA.unaAlta);
/**
 * Cuánto más lejos que sin marca puede quedar la cámara, contando también el lugar de la gente. Más lejos, en un celular con tres que ganan los
 * nombres ya no entran al pie de cada persona. Si con esto la gente no entra, no hay pancarta.
 */
export const topeDeLejos = (o: Cuanto): number => Math.max(SE_ALEJA.una, cuantoCede(o));

type Tela = CajaVista & { readonly logoPx: number };
/** Hasta dónde se corre del medio, en partes del ancho, y cuánto más grande tiene que quedar el logo para que valga la pena. */
const SE_CORRE = 0.14, VALE = 1.5;
/** Con el logo así de ancho, en partes de la pantalla, no hace falta correrla. */
const ALCANZA = { acostada: 0.14, parada: 0.3 } as const;
/**
 * La tela más grande que entra si de alto se ven `alto` unidades. `null` si no entra ninguna que se lea. Empieza donde termina el premio más
 * alto: cuando quien ganó pega un salto le puede rozar el borde, y nunca el logo. Va al medio de quienes ganaron. En un celular acostado el
 * título llega casi hasta ahí, y en uno parado el QR: al medio quedaba chiquita, y entonces se corre un poco al costado, donde entra grande.
 */
export function telaCon(alto: number, o: PedidoDeTela): Tela | null {
  const alMedio = telaEn(0, alto, o);
  if (alMedio && alMedio.logoPx >= (parada(o.W, o.H) ? ALCANZA.parada : ALCANZA.acostada) * o.W) return alMedio;
  let mejor = alMedio;
  for (let i = 1; i <= 14; i++) for (const lado of [1, -1]) {
    const otra = telaEn(lado * SE_CORRE * (i / 14) * o.W, alto, o);
    if (otra && otra.logoPx > (mejor === alMedio ? VALE : 1.02) * (mejor?.logoPx ?? 0)) mejor = otra;
  }
  return mejor;
}
/** La más grande con su medio corrido `corre` píxeles. */
function telaEn(corre: number, alto: number, o: PedidoDeTela): Tela | null {
  const { W, H, libre, achica = 1 } = o, s = (libre.h * 0.97) / alto, cx = libre.x + libre.w / 2 + corre, medio = alto / 2 - BAJO, yc = libre.y + libre.h / 2;
  const pie = yc - (o.techo - medio) * s, forma = formaPara(o.p), r = FORMAS[forma], logo = enLaTela(o.p, forma), [aw, ah] = parada(W, H) ? TOPE.parada : TOPE.acostada;
  // Hasta dónde crece sin llegar a una cara: o termina antes de costado, con sus cintas, o termina antes de arriba.
  const caras = (o.caras?.(alto) ?? []).filter((c) => c.y1 > o.techo);
  let entra = achica * Math.min((aw * W) / r, (ah * H) / logo.h);
  for (const c of caras) entra = Math.min(entra, Math.max((2 * s * (Math.max(c.x0 - corre / s, corre / s - c.x1) - PALO.sale - PALO.cinta)) / r, s * (c.y0 - o.techo - PALO.sube)));
  // De mayor a menor.
  for (let h = entra; h * logo.h >= Math.max(11, o.minimo ?? 0) && h * Math.sqrt(logo.w * logo.h) >= 0.035 * Math.min(W, H); h *= 0.98) {
    const y0 = pie - h, arriba = y0 - PALO.sube * s, medioAncho = (h * r) / 2 + (PALO.sale + PALO.cinta) * s;
    if (arriba < LIBRE_PX || cx - medioAncho < LIBRE_PX || cx + medioAncho > W - LIBRE_PX) continue;
    if (o.estorbos.some((e) => cx - medioAncho < e.x + e.w + LIBRE_PX && cx + medioAncho > e.x - LIBRE_PX && arriba < e.y + e.h + LIBRE_PX && pie > e.y - LIBRE_PX)) continue;
    // Las que quedan más arriba que la tela tienen al lado sus dos sogas, que suben hasta el borde.
    if (caras.some((c) => [-1, 1].some((lado) => {
      const soga = (corre + (lado * h * r) / 2) / s + lado * PALO.sale;
      return soga > c.x0 - JUNTO_A_LA_SOGA && soga < c.x1 + JUNTO_A_LA_SOGA;
    }))) continue;
    const a = (y: number): number => medio + (yc - y) / s;
    return { x0: (corre - (h * r) / 2) / s, x1: (corre + (h * r) / 2) / s, y0: a(pie), y1: a(y0), logoPx: h * logo.w };
  }
  return null;
}

/**
 * Cuánto se tiene que ver de alto para que la pancarta se lea. `base`, lo que ocupa el podio solo, y `desde`, lo que ya se ve sin ella porque la
 * gente necesitaba lugar: si con eso alcanza, la cámara no se aleja más.
 */
export function altoConPancarta(base: number, o: PedidoDeTela, desde = base): number {
  const lejos = Math.max(desde, base * cuantoCede(o)), forma = formaPara(o.p), quiere = o.W * (parada(o.W, o.H) ? SE_LEE.parada : SE_LEE.acostada) * (o.achica ?? 1) * (enLaTela(o.p, forma).w / FORMAS[forma]);
  let mejor = desde, mide = 0;
  for (let alto = desde; ; alto = Math.min(lejos, alto * PASO)) {
    const px = telaCon(alto, o)?.logoPx ?? 0;
    // Alejarse tiene que servir para algo: si con eso no crece, se queda más cerca.
    if (px > mide * 1.01) [mejor, mide] = [alto, px];
    if (px >= quiere || alto >= lejos) return mejor;
  }
}

/** Un punto de lo que se ve, llevado al plano que está en `z`, detrás de la tarima. `alto` y `lejos`, los de la cámara: los mismos de `tomaDe`. */
export function alPlano(x: number, y: number, z: number, o: { readonly alto: number; readonly lejos: number; readonly elevacion: number }): { readonly x: number; readonly y: number } {
  const medio = o.alto / 2 - BAJO, sen = Math.sin(o.elevacion), cos = Math.cos(o.elevacion), sube = y - medio;
  // La cámara está a `lejos` del medio del podio y lo mira de frente. El rayo pasa por el punto, y sigue hasta el plano.
  const cam = { y: medio + sen * o.lejos, z: cos * o.lejos }, en = { y: medio + sube * cos, z: -sube * sen }, k = (z - cam.z) / (en.z - cam.z);
  return { x: x * k, y: cam.y + (en.y - cam.y) * k };
}
/** Alguien del juego, en las unidades del muñeco y desde la tarima, y a qué escala. */
export interface Atras { readonly x: number; readonly y: number; readonly z: number; readonly tam: number }
/** Lo que ocupa su cara, desde el medio y desde sus pies, con el saltito del festejo. */
const CARA = { lado: 11, de: 29, a: 60 } as const;
/**
 * Dónde se ven las caras de quienes están más atrás que el plano `z`, contra lo que se dibuja en él: en las mismas unidades de `telaCon`. La
 * cámara gira despacio (`vuelta`) y sube y baja apenas, y vale todo lo que recorren.
 */
export function carasEnVista(gente: readonly Atras[], z: number, o: { readonly alto: number; readonly lejos: number; readonly elevacion: number; readonly vuelta: number }): CajaVista[] {
  const medio = o.alto / 2 - BAJO, L = o.lejos, sen = Math.sin(o.elevacion), cos = Math.cos(o.elevacion);
  const camaras = [-o.vuelta, 0, o.vuelta].flatMap((g) => [-0.03, 0.03].map((d) => ({ x: Math.sin(g) * Math.cos(o.elevacion + d) * L, y: medio + Math.sin(o.elevacion + d) * L, z: Math.cos(g) * Math.cos(o.elevacion + d) * L })));
  return gente.filter((p) => p.z < z).map((p) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of camaras) for (const [dx, dy] of [[-CARA.lado, CARA.de], [CARA.lado, CARA.a]] as const) {
      // De la cámara a la cara, y dónde cruza el plano. De ahí, a cómo se ve.
      const k = (z - c.z) / (p.z - c.z), X = c.x + (p.x + dx * p.tam - c.x) * k, Y = c.y + (p.y + dy * p.tam - c.y) * k - medio, f = L / (L - Y * sen - z * cos), y = medio + (Y * cos - z * sen) * f;
      [x0, x1, y0, y1] = [Math.min(x0, X * f), Math.max(x1, X * f), Math.min(y0, y), Math.max(y1, y)];
    }
    return { x0, x1, y0, y1 };
  });
}
/** Con más caras que estas se juntan las que se ven en el mismo cuadrito, y lo que mide cada uno: con una lista larguísima el golpe no carga con todas. */
const SE_JUNTAN = 100, CUADRITO = 8;
/** Las mismas caras en pocas cajas. Nunca deja ninguna afuera: cada caja cubre entera a las que junta. */
export function juntas(caras: readonly CajaVista[]): readonly CajaVista[] {
  if (caras.length <= SE_JUNTAN) return caras;
  const hay = new Map<string, CajaVista>();
  for (const c of caras) {
    const cual = `${Math.round(c.x0 / CUADRITO)},${Math.round(c.y0 / CUADRITO)}`, o = hay.get(cual);
    hay.set(cual, o ? { x0: Math.min(o.x0, c.x0), x1: Math.max(o.x1, c.x1), y0: Math.min(o.y0, c.y0), y1: Math.max(o.y1, c.y1) } : c);
  }
  return [...hay.values()];
}
/** De la cámara a la tarima cuando ya llegó, con lo que se ve de alto en ese lugar libre. */
export const lejosDe = (alto: number, H: number, libreH: number): number => (alto * H) / (libreH * 0.97) / (2 * Math.tan(FOV / 2));

const va = (t: number, a: number, b: number): number => Math.max(0, Math.min(1, (t - a) / (b - a)));
/**
 * Cuándo empieza a bajar y cuándo ya está plantada, en segundos desde que sale quien ganó el primer lugar. Primero la persona: la tela llega
 * atrás de ella cuando salta a la tarima, y ya está quieta cuando levanta su premio.
 */
export const SE_PLANTA = { sale: 0.48, llega: 0.84, quieta: 1.25 } as const;
/** Cuánto le falta llegar, de 1 a 0. */
export const leFalta = (tau: number): number => (1 - va(tau, SE_PLANTA.sale, SE_PLANTA.llega)) ** 2;
/** El golpecito al clavarse: baja y vuelve, en unidades del muñeco, y se apaga solo. */
export const golpecito = (tau: number): number => {
  const k = va(tau, SE_PLANTA.llega, SE_PLANTA.quieta);
  return k > 0 && k < 1 ? -3.2 * Math.sin(k * Math.PI * 2.5) * (1 - k) ** 2 : 0;
};
