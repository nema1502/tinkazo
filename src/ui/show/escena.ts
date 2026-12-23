import type { Clave } from "../../personajes/clave";
import { lienzoDeFigura } from "../../personajes/lienzo";
import { AIRE_DEL_LUGAR, TONOS, TONOS_GANA, type Tonos } from "../../personajes/tonos";
import { LUGAR, TROFEO } from "../../personajes/poses";
import { semilla } from "../../personajes/semilla";
import type { Dibujo } from "../../premios-vivos/dibujos";
import { cuandoLlegue, pintarPremio } from "../../premios-vivos/lienzo";
import { acomodar } from "../mundo/acomodar";
import { ANTES_DEL_PREMIO, disponer, letras, type Disposicion, type Medir } from "./disposicion";
import { BAJO_LA_PLACA, CHICO, DORADO, GRANDE as BUSTO, LE_SOBRA, SE_HUNDE, type MunecosDelFinal } from "./munecos-del-final";
import { redondo } from "./redondo";

/**
 * La escena de quien ganó (#773), pintada en un lienzo para un instante dado: la persona sale del golpe del juego, crece, levanta
 * los brazos y su premio le cae en las manos, el nombre entra letra por letra y los demás hacen la ola. Después sigue bailando.
 *
 * Es una función de la hora y nada más: no mira ningún reloj, no usa azar y no guarda nada de un cuadro para el otro. La misma
 * hora pinta siempre lo mismo, en la página y en un video. Los botones y el QR no están acá: van en la página, donde se tocan.
 *
 * El amarillo es solo de quien ganó.
 */

export interface DatosDeGano {
  /** El nombre entero, como se muestra. */
  readonly nombre: string;
  readonly clave: Clave | null;
  readonly premio: { readonly dibujo: Dibujo; readonly nombre: string } | null;
  /** Ganó, en el idioma de la página. */
  readonly rotulo: string;
  /** Lo que se le dice en grande a quien mira, si es quien ganó. En la sala no va. */
  readonly titular?: string;
  /** 1 de 3, si son varios premios. */
  readonly cual: string;
  /** Los demás, sin quien ganó. */
  readonly otros: readonly (Clave | null)[];
  /** Con USDC, el cielo. */
  readonly cielo: boolean;
  /** Si el nombre le deja su lugar al QR. */
  readonly conQr: boolean;
  /** Un ejemplo lo dice arriba: en el celular parado la persona le deja lugar. */
  readonly ejemplo: boolean;
  /** Con el logo de quien organiza, que en el celular parado va arriba de la persona. */
  readonly logo?: boolean;
  /** Entre cuántos salió. En el celular parado va en la placa, debajo del nombre. En las demás pantallas, al lado del QR. */
  readonly entre: string;
  /** Cuánto ocupa desde abajo lo que la página pone encima, si ya lo midió. Sin esto, lo que reserva `disposicion.ts`. */
  readonly abajo?: number;
  /** Cómo está la pantalla, si la escena ocupa solo una parte. Sin decirlo, sale de sus medidas. */
  readonly retrato?: boolean;
  /** La fiesta sigue en el mundo del juego. */
  readonly enElMundo?: boolean;
  /** Todos como su muñeco. Sin esto, con su figura. */
  readonly munecos?: MunecosDelFinal | null;
}

/** Dónde va cada cosa, con todo lo que ocupa lugar: la escena y quien quiera saber hasta dónde llega la placa. */
export const dondeVa = (d: DatosDeGano, W: number, H: number, medir: Medir): Disposicion =>
  disponer({ nombre: d.nombre, conQr: d.conQr, pie: d.entre, ejemplo: d.ejemplo, retrato: d.retrato, abajo: d.abajo, titular: d.titular, logo: d.logo === true, enElMundo: d.enElMundo, premio: d.premio && { rotulo: d.rotulo, nombre: d.premio.nombre, cual: d.cual } }, W, H, medir);

/** Los segundos de cada momento, desde el golpe. El nombre se lee entero antes de los siete décimos, como el cartel de antes. */
export const MOMENTOS = { abre: 0.36, letras: 0.1, nombre: 0.62, salta: 0.36, crece: 0.74, brazos: 0.94, premio: 1.3, baila: 1.36 } as const;
/** Desde acá el dibujo tapa todo lo de atrás. */
export const TAPA_S = MOMENTOS.abre;

/** Cuántas personas se dibujan alrededor. Con más gente se eligen repartidas por la lista. */
const TOPE_DE_GENTE = 64;
const NOCHE = "#171126", TINTA = "#191919", ORO = "#ffd24d", CANTO = "#a87b12";
const PAPELES = [ORO, "#fff6e9", ORO, "#ff5cb3", "#22cdbb", "#9b7bff", "#ff8b3d"];
export const LETRA = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const entre = (a: number, b: number, k: number): number => a + (b - a) * k;
const tope = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
/** Cuánto pasó de un tramo, de 0 a 1. */
const va = (t: number, de: number, a: number): number => tope((t - de) / (a - de));
const llega = (x: number): number => 1 - (1 - x) ** 3;
const cae = (x: number): number => x * x * (1.4 - 0.4 * x);
const suave = (x: number): number => x * x * (3 - 2 * x);
const resto = (a: number, b: number): number => ((a % b) + b) % b;

type Lienzo = CanvasRenderingContext2D;

/** Las celdas de una pose en su lienzo: 76 por 92 para la grande y 24 por 35 para la chica. */
const GRANDE = { lado: 93, ancho: 76, alto: 92 } as const;
const CHICA = { lado: 36, ancho: 24, alto: 35 } as const;
/** Las alturas de los brazos de quien gana, una por cuadro. */
const SUBE = [0, 0.18, 0.45, 0.75, 1, 0.9] as const;

interface Alguien {
  /** Sus tres cuadros: brazos abajo, al medio y arriba. */
  readonly cuadros: readonly HTMLCanvasElement[];
  /** El medio y el pie, desde la esquina de la tarima. */
  readonly x: number;
  readonly y: number;
  readonly celda: number;
  /** Lo que mide su dibujo, en celdas. */
  readonly lado: number;
  /** Cuándo le llega la ola. */
  readonly ola: number;
}

export interface Escena {
  readonly d: DatosDeGano;
  readonly W: number;
  readonly H: number;
  readonly donde: Disposicion;
  readonly gana: readonly HTMLCanvasElement[];
  readonly premio: HTMLCanvasElement | null;
  readonly premioGuina: HTMLCanvasElement | null;
  readonly gente: readonly Alguien[];
  /** Un azar que sale del nombre: el mismo en cada cuadro y en cada aparato. */
  readonly azar: (i: number) => number;
}

/** Los demás van con sus colores, en penumbra: cuanto más lejos, más perdidos en la noche. */
const LEJOS = [0.12, 0.3, 0.46, 0.6] as const;
const FILAS: readonly Tonos[] = LEJOS.map((k) => ({ ...TONOS.oscuro, aire: [AIRE_DEL_LUGAR.noche, k] }));

/** Los que se dibujan de una lista larga, repartidos y en su orden. */
export function repartidos<T>(todos: readonly T[], cuantos: number): T[] {
  return todos.length <= cuantos ? [...todos] : Array.from({ length: cuantos }, (_, i) => todos[Math.floor((i * todos.length) / cuantos)] as T);
}

/** Los demás que se llegan a ver, con la pantalla parada o acostada. */
export const losQueSeVen = <T>(otros: readonly T[]): T[] => repartidos(otros, TOPE_DE_GENTE);

/** El premio en su propio lienzo. Si su imagen todavía no llegó sale la silueta, y se completa sola en el mismo lienzo, tarde lo que tarde. */
function dibujoDelPremio(cual: Dibujo, ojos: "abiertos" | "cerrados"): HTMLCanvasElement {
  const lienzo = document.createElement("canvas");
  const lado = 384, c = lienzo.getContext("2d");
  lienzo.width = lienzo.height = lado;
  if (c && !pintarPremio(c, cual, 0, 0, lado, ojos)) void cuandoLlegue(cual).then((llego) => {
    if (!llego) return;
    c.clearRect(0, 0, lado, lado);
    pintarPremio(c, cual, 0, 0, lado, ojos);
  });
  return lienzo;
}

/**
 * Las figuras del final ya dibujadas, guardadas aparte. La memoria de las figuras (`LIENZOS`) es una sola para todo el show, y con
 * mucha gente las caras que pide el juego sacaban a estas justo antes del golpe.
 */
export type Preparado = Map<string, readonly HTMLCanvasElement[]>;
const deQuienGana = (clave: Clave | null, i: number): string => `gana ${i} ${clave}`;
const deLaGente = (clave: Clave | null, fila: number): string => `gente ${fila} ${clave}`;

/** Los cuadros de una persona chica. Se arman antes del golpe para que no se paguen en él. */
function cuadrosDe(clave: Clave | null, fila: number): HTMLCanvasElement[] {
  return [0, 0.5, 1].map((sube) => lienzoDeFigura(clave, CHICA.lado * 2, { nivel: "chico", gesto: { sube }, tonos: FILAS[fila] }));
}

/** Los cuadros de quien gana: la sorpresa y los brazos que suben. */
const cuadroDeQuienGana = (clave: Clave | null, i: number): HTMLCanvasElement =>
  i === 0
    ? lienzoDeFigura(clave, GRANDE.lado * 4, { nivel: "grande", gesto: { sube: 0, cara: "sorpresa" }, tonos: { ...TONOS_GANA.oscuro, brillo: undefined } })
    : lienzoDeFigura(clave, GRANDE.lado * 4, { nivel: "grande", gesto: { sube: SUBE[i] as number, brillo: true }, tonos: TONOS_GANA.oscuro });

/** El muñeco de uno de los demás, en el lugar de su figura. */
const munecoDe = (d: DatosDeGano, p: Parada): HTMLCanvasElement | null => d.munecos?.gente(p.clave, p.celda * CHICO, LEJOS[p.tono] ?? 0) ?? null;

type Parada = Omit<Alguien, "cuadros" | "lado"> & { readonly clave: Clave | null; readonly tono: number };

/** Dónde se para cada una de las demás personas. */
function pararLaGente(d: DatosDeGano, { tarima, figura, retrato, escala }: Disposicion): Parada[] {
  const otros = repartidos(losQueSeVen(d.otros), retrato ? 26 : TOPE_DE_GENTE);
  const ancho = retrato ? tarima.w * 0.45 : (tarima.w - figura * GRANDE.ancho * 0.8) / 2, alto = tarima.h * (retrato ? 0.6 : 0.58);
  const gente: Parada[] = [];
  [0, 1].forEach((lado) => {
    const suyos = otros.filter((_, i) => i % 2 === lado);
    if (!suyos.length) return;
    const { celda, lugares } = acomodar(suyos.length, ancho / escala, alto / escala);
    suyos.forEach((clave, i) => {
      const l = lugares[i];
      if (!l) return;
      const x = (lado ? tarima.w - ancho : 0) + (l.x + celda * 8) * escala, lejos = Math.abs(x - tarima.w / 2) / (tarima.w / 2);
      gente.push({ clave, tono: Math.min(3, Math.round(l.fila * 0.8 + lejos * 1.4)), x, y: tarima.h - alto + (l.y + celda * 18) * escala, celda: celda * escala, ola: lejos * 0.7 });
    });
  });
  return gente;
}

/**
 * Lo que cuesta de la escena, en pedazos chicos: quien los corre de a uno mientras el juego anda no traba ningún cuadro, y en el
 * golpe `armarEscena` encuentra todo dibujado en `en`.
 */
export function pedazosDeLaEscena(d: DatosDeGano, W: number, H: number, medir: Medir, en: Preparado): (() => void)[] {
  const donde = dondeVa(d, W, H, medir);
  if (d.munecos) return pararLaGente(d, donde).map((p) => () => void munecoDe(d, p));
  return [
    ...SUBE.map((_, i) => () => void en.set(deQuienGana(d.clave, i), [cuadroDeQuienGana(d.clave, i)])),
    ...pararLaGente(d, donde).map((p) => () => void en.set(deLaGente(p.clave, p.tono), cuadrosDe(p.clave, p.tono))),
  ];
}

/** Arma la escena para un tamaño de pantalla. Lo que se dibuja sale todo de acá y de la hora. `listo`: lo que ya se dibujó. */
export function armarEscena(d: DatosDeGano, W: number, H: number, medir: Medir, listo?: Preparado): Escena {
  const donde = dondeVa(d, W, H, medir), base = semilla(d.nombre);
  return {
    d, W, H, donde,
    // En el mundo del juego las figuras están en 3D: no se dibuja ninguna de estas.
    gana: d.enElMundo || d.munecos ? [] : SUBE.map((_, i) => listo?.get(deQuienGana(d.clave, i))?.[0] ?? cuadroDeQuienGana(d.clave, i)),
    gente: (d.enElMundo ? [] : pararLaGente(d, donde)).map((p) => {
      const { clave, tono, ...suyo } = p, m = munecoDe(d, p);
      return m ? { ...suyo, lado: CHICO, cuadros: [m, m, m] } : { ...suyo, lado: CHICA.lado, cuadros: listo?.get(deLaGente(clave, tono)) ?? cuadrosDe(clave, tono) };
    }),
    premio: d.premio && dibujoDelPremio(d.premio.dibujo, "abiertos"),
    premioGuina: d.premio && dibujoDelPremio(d.premio.dibujo, "cerrados"),
    azar: (i) => ((Math.imul(base ^ (i * 0x9e3779b1), 0x85ebca6b) >>> 9) % 10007) / 10007,
  };
}

/** Pinta una imagen con su pie en `x, y`, estirada desde ahí. */
function parada(c: Lienzo, img: HTMLCanvasElement, x: number, y: number, lado: number, sx = 1, sy = 1, giro = 0): void {
  c.save();
  c.translate(x, y);
  if (giro) c.rotate(giro);
  c.scale(sx, sy);
  c.drawImage(img, -lado / 2, -lado, lado, lado);
  c.restore();
}

/* ---------------------------------------------------------------- el fondo */
function pintarFondo(c: Lienzo, e: Escena, t: number, quieta: boolean): void {
  const { W, H, d } = e, vmax = Math.max(W, H), vmin = Math.min(W, H), cx = W / 2;
  const g = c.createRadialGradient(cx, H * 0.34, 0, cx, H * 0.34, vmax * 0.8);
  for (const [k, color] of d.cielo ? [[0, "#1f3b6e"], [0.62, "#10142e"], [1, "#0b0a1c"]] as const : [[0, "#2c2145"], [0.6, NOCHE], [1, "#0f0a1c"]] as const) g.addColorStop(k, color);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const luz = quieta ? 1 : va(t, MOMENTOS.abre - 0.1, MOMENTOS.crece);
  if (d.cielo) pintarCielo(c, e, t, luz, quieta);
  // Los rayos, que giran despacio.
  const giro = quieta ? 0.1 : (t / 44) * Math.PI * 2;
  c.save();
  c.translate(cx, H * 0.36);
  c.rotate(giro);
  c.globalAlpha = 0.14 * luz;
  c.fillStyle = d.cielo ? "#9fd8ff" : ORO;
  c.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * vmax * 1.2, Math.sin(a) * vmax * 1.2);
    c.lineTo(Math.cos(a + 0.2) * vmax * 1.2, Math.sin(a + 0.2) * vmax * 1.2);
  }
  c.fill();
  c.restore();
  const late = quieta ? 0 : (1 - Math.cos((t / 1.3) * Math.PI * 2)) / 2, r = vmin * 0.6 * (1 + late * 0.1);
  const halo = c.createRadialGradient(cx, H * 0.38, 0, cx, H * 0.38, r), tono = d.cielo ? "127,211,255" : "255,210,77";
  halo.addColorStop(0, `rgba(${tono},.5)`);
  halo.addColorStop(0.48, `rgba(${tono},.16)`);
  halo.addColorStop(1, `rgba(${tono},0)`);
  c.globalAlpha = luz * (1 - late * 0.22);
  c.fillStyle = halo;
  c.fillRect(cx - r, H * 0.38 - r, 2 * r, 2 * r);
  c.globalAlpha = 1;
}

/** Dos constelaciones que se dibujan, estrellas que titilan y tres fugaces: el guiño a la red donde vive el premio. */
const HILOS = [[[8, 22], [17, 11], [27, 20], [36, 9]], [[64, 10], [73, 21], [83, 12], [92, 24], [84, 40], [94, 54]]] as const;
function pintarCielo(c: Lienzo, e: Escena, t: number, luz: number, quieta: boolean): void {
  const { W, H, azar, donde: { escala } } = e;
  const cruz = (x: number, y: number, r: number): void => {
    c.fillRect(x - r, y - r * 0.28, 2 * r, r * 0.56);
    c.fillRect(x - r * 0.28, y - r, r * 0.56, 2 * r);
  };
  c.fillStyle = "#ffffff";
  for (let i = 0; i < 70; i++) {
    const lado = (1 + Math.floor(azar(i * 3 + 2) * 3)) * 2 * escala;
    c.globalAlpha = luz * (quieta || resto(t + azar(i) * 2.6, 2.6) < 1.3 ? 0.9 : 0.3);
    c.fillRect(azar(i * 3) * W, azar(i * 3 + 1) * H, lado, lado);
  }
  const dibujado = quieta ? 1 : llega(va(t, 0.7, 2.6));
  c.strokeStyle = "#bfe6ff";
  c.lineWidth = 1.5 * escala;
  for (const hilo of HILOS) {
    c.globalAlpha = 0.7 * luz;
    c.beginPath();
    const tramos = (hilo.length - 1) * dibujado;
    hilo.forEach(([x, y], i) => {
      if (i === 0) return c.moveTo((x * W) / 100, (y * H) / 100);
      const k = tope(tramos - i + 1), [px, py] = hilo[i - 1] as readonly [number, number];
      if (k > 0) c.lineTo((entre(px, x, k) * W) / 100, (entre(py, y, k) * H) / 100);
    });
    c.stroke();
    c.globalAlpha = luz;
    for (const [x, y] of hilo) cruz((x * W) / 100, (y * H) / 100, 7 * escala);
  }
  if (!quieta) for (let i = 0; i < 3; i++) {
    const p = resto(t - 1.4 - i * 2.1, 6.2) / 0.68;
    if (p > 1 || t < 1.4 + i * 2.1) continue;
    const x = (0.62 - i * 0.22) * W - p * 0.46 * W, y = (0.08 + i * 0.13) * H + p * 0.24 * H, largo = 150 * escala;
    const cola = c.createLinearGradient(x, y, x + largo, y - largo * 0.52);
    cola.addColorStop(0, "rgba(255,255,255,.95)");
    cola.addColorStop(1, "rgba(255,255,255,0)");
    c.globalAlpha = Math.min(1, (1 - p) * 2);
    c.strokeStyle = cola;
    c.lineWidth = 3 * escala;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + largo, y - largo * 0.52);
    c.stroke();
  }
  c.globalAlpha = 1;
}

/* ----------------------------------------------------------------- la gente */
/** La ola: a cada quien le llega a su tiempo, levanta los brazos y salta. */
export function ola(t: number): { cuadro: 0 | 1 | 2; sube: number } {
  if (t < 0) return { cuadro: 0, sube: 0 };
  const p = resto(t, 1.6) / 1.6;
  const cuadro = p < 0.12 || p >= 0.62 ? 0 : p < 0.22 || p >= 0.5 ? 1 : 2;
  const sube = p < 0.12 || p > 0.6 ? 0 : p < 0.32 ? 0.22 * suave(va(p, 0.12, 0.32)) : p < 0.48 ? entre(0.22, 0.04, suave(va(p, 0.32, 0.48))) : 0.04 * (1 - va(p, 0.48, 0.6));
  return { cuadro, sube };
}

function pintarGente(c: Lienzo, e: Escena, t: number, quieta: boolean): void {
  const { tarima } = e.donde, sube = quieta ? 1 : llega(va(t, 0.04, MOMENTOS.crece));
  for (const p of e.gente) {
    const paso = quieta ? { cuadro: 2 as const, sube: 0 } : ola(t - 1 - p.ola), img = p.cuadros[paso.cuadro];
    if (!img) continue;
    const alto = p.celda * 18, y = tarima.y + p.y + (1 - sube) * (tarima.h * 0.7 + alto);
    parada(c, img, tarima.x + p.x, y - paso.sube * alto, p.celda * p.lado);
  }
}

/* ---------------------------------------------------------------- quien ganó */
interface Golpe { readonly x: number; readonly y: number; readonly r: number }

/** Dónde está, cuánto mide y con qué cuadro va quien ganó en un instante. Puro. */
export function pasoDeQuienGana(e: Pick<Escena, "donde">, t: number, desde: Golpe | null, quieta = false): { x: number; y: number; sx: number; sy: number; giro: number; cuadro: number } {
  const { tarima, figura } = e.donde, x = tarima.x + tarima.w / 2, y = tarima.y + tarima.h, alto = GRANDE.alto * figura;
  if (quieta) return { x, y, sx: 1, sy: 1, giro: 0, cuadro: 4 };
  const { salta, crece, brazos, baila } = MOMENTOS;
  if (t >= baila) {
    const p = resto(t - baila, 1.12) / 1.12, dos = (1 - Math.cos(p * Math.PI * 4)) / 2, entra = va(t, baila, baila + 0.5);
    return { x, y: y - alto * 0.036 * dos * entra, sx: 1 + (0.02 - 0.035 * dos) * entra, sy: 1 + (-0.02 + 0.045 * dos) * entra, giro: -0.045 * Math.cos(p * Math.PI * 2) * entra, cuadro: p % 0.5 < 0.25 ? 4 : 5 };
  }
  // Sale del golpe del juego, chiquita y con cara de sorpresa, y vuela en arco hasta su lugar.
  const chica = desde ? tope((desde.r * 2) / (54 * figura), 0.14, 0.5) : 0.24;
  if (t < salta) {
    const k = suave(va(t, 0.02, salta)), x0 = desde?.x ?? x, y0 = (desde?.y ?? y) + (desde?.r ?? 0);
    return { x: entre(x0, x, k), y: entre(y0, y, k) - Math.sin(Math.PI * k) * alto * 0.08, sx: chica, sy: chica, giro: Math.sin(Math.PI * k) * 0.12, cuadro: 0 };
  }
  // Se agacha, salta y crece en el aire.
  const k = va(t, salta, crece), k2 = va(t, crece, crece + 0.12);
  if (t < crece) {
    const baja = k < 0.24 ? k / 0.24 : 1 - va(k, 0.24, 0.5), talla = entre(chica, 0.96, llega(va(k, 0.2, 1)));
    return { x, y: y - alto * 0.1 * Math.sin(Math.PI * va(k, 0.24, 1)), sx: talla * (1 + 0.14 * baja), sy: talla * (1 - 0.2 * baja), giro: 0, cuadro: 0 };
  }
  const aplasta = Math.sin(Math.PI * k2), i = 1 + Math.floor(va(t, crece, brazos) * 3.999);
  return { x, y, sx: entre(0.96, 1, k2) * (1 + 0.08 * aplasta), sy: entre(0.96, 1, k2) * (1 - 0.1 * aplasta), giro: 0, cuadro: Math.min(4, i) };
}

function pintarQuienGana(c: Lienzo, e: Escena, t: number, desde: Golpe | null, quieta: boolean): void {
  const { figura: u } = e.donde, p = pasoDeQuienGana(e, t, desde, quieta), img = e.gana[p.cuadro], m = e.d.munecos, U = (DORADO * u) / TROFEO.cuadro;
  if (!img && !m) return;
  c.save();
  // El muñeco se corre un poco a la izquierda, como en la foto: en un celular parado, lo que levanta también entra.
  c.translate(p.x - (m && e.premio ? TROFEO.corre * U * (quieta ? 1 : va(t, 0, MOMENTOS.salta)) : 0), p.y);
  c.rotate(p.giro);
  c.scale(p.sx, p.sy);
  if (img) c.drawImage(img, -(GRANDE.lado * u) / 2, -GRANDE.lado * u, GRANDE.lado * u, GRANDE.lado * u);
  if (m) {
    // El de siempre y, cuando llega, el dorado con los brazos en alto, con un fundido corto.
    const oro = m.dorados?.cuadros[p.cuadro === 5 ? 1 : 0], k = !m.dorados || !oro ? 0 : quieta ? 1 : va(t, m.dorados.desde, m.dorados.desde + 0.2), lado = BUSTO * u;
    c.translate(0, SE_HUNDE * u);
    if (k < 1) c.drawImage(m.gana, -lado / 2, -lado, lado, lado);
    if (oro && k > 0) {
      c.globalAlpha = k;
      const suyo = DORADO * u, alto = suyo * (1 - LE_SOBRA);
      c.drawImage(oro, 0, 0, oro.width, oro.height * (1 - LE_SOBRA), -suyo / 2, BAJO_LA_PLACA * u - alto, suyo, alto);
      c.globalAlpha = 1;
    }
  }
  const { brazos, premio, baila } = MOMENTOS;
  // Los brazos del muñeco llegan con el dorado: hasta ahí no hay mano que lo sostenga.
  const cuando = m ? (m.dorados ? m.dorados.desde : Infinity) : brazos - 0.1, toca = cuando + premio - brazos + 0.02;
  if (e.premio && (quieta ? cuando < Infinity : t >= cuando)) {
    // Cae de arriba de todo, gira, y rebota en las manos.
    const k = quieta ? 1 : va(t, cuando, toca), bota = quieta ? 0 : Math.sin(Math.PI * va(t, toca, toca + 0.2));
    const sigue = quieta ? 0 : va(t, baila, baila + 0.5), s = Math.cos((resto(t - baila, 1.12) / 1.12) * Math.PI * 2) * sigue;
    // En la palma de una mano, al costado de la cara: la de la figura (`LUGAR`) y la del muñeco (`TROFEO`).
    const suyo = LUGAR.grande, lado = m ? TROFEO.lado * U : suyo.lado * u, x = m ? TROFEO.x * U : (suyo.x + suyo.lado / 2 - 40) * u, y = (m ? BAJO_LA_PLACA * u + (LE_SOBRA * TROFEO.cuadro - TROFEO.y - TROFEO.pisa) * U : (suyo.y + suyo.lado - GRANDE.alto) * u) - (1 - cae(k)) * e.H * 0.75 + s * 0.06 * lado;
    c.translate(x, y);
    c.rotate((1 - k) * -3.4 + s * -0.12);
    c.scale((1 + 0.12 * bota) * entre(1.3, 1, k), (1 - 0.16 * bota) * entre(1.3, 1, k));
    const guina = !quieta && resto(t, 4.4) > 4.18 ? e.premioGuina : e.premio;
    c.drawImage(guina ?? e.premio, -lado / 2, -lado, lado, lado);
  }
  c.restore();
}

/* ---------------------------------------------------------- papelitos y brillos */
function pintarPapeles(c: Lienzo, e: Escena, t: number): void {
  const { W, H, azar, donde: { escala, retrato } } = e, n = retrato ? 36 : 66;
  for (let i = 0; i < n; i++) {
    const dura = 2.6 + azar(i * 5) * 2.8, sale = 0.5 + azar(i * 5 + 1) * 2.4;
    if (t < sale) continue;
    const p = resto(t - sale, dura) / dura, g = azar(i * 5 + 2), corre = (azar(i * 5 + 3) * 60 - 30) * escala;
    const w = (8 + g * 9) * escala, h = (8 + azar(i * 5 + 4) * 9) * escala, ancho = w * Math.cos(p * Math.PI * 4);
    c.save();
    c.translate(azar(i * 7 + 1) * W + corre * Math.sin(p * Math.PI * 2), -24 * escala + p * 1.12 * H);
    c.rotate(p * 9);
    c.fillStyle = PAPELES[i % PAPELES.length] as string;
    c.fillRect(-ancho / 2, -h / 2, ancho, h);
    c.restore();
  }
}

function pintarBrillos(c: Lienzo, e: Escena, t: number): void {
  const { azar, donde: { tarima, figura, escala, retrato } } = e, w = GRANDE.ancho * figura, h = GRANDE.alto * figura;
  c.fillStyle = "#fffbe8";
  for (let i = 0; i < (retrato ? 6 : 10); i++) {
    const p = resto(t - 1 - i * 0.23, 1.7) / 1.7;
    if (t < 1 + i * 0.23 || p > 0.7) continue;
    const a = azar(i + 300) * Math.PI * 2, r = 13 * escala * (p < 0.4 ? (p / 0.4) * 1.1 : 1.1 * (1 - va(p, 0.4, 0.7)));
    c.save();
    c.translate(tarima.x + tarima.w / 2 + Math.cos(a) * w * (0.3 + azar(i + 320) * 0.28), tarima.y + tarima.h - h * 0.56 - Math.sin(a) * h * 0.36);
    c.rotate(p * 2.2);
    c.fillRect(-r, -r * 0.16, 2 * r, r * 0.32);
    c.fillRect(-r * 0.16, -r, r * 0.32, 2 * r);
    c.restore();
  }
}

/* ------------------------------------------------------------------ la placa */
function caja(c: Lienzo, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  redondo(c, x, y, w, h, r);
  c.fill();
}

function recortar(c: Lienzo, texto: string, ancho: number): string {
  if (c.measureText(texto).width <= ancho) return texto;
  const l = letras(texto);
  while (l.length > 1 && c.measureText(`${l.join("").trimEnd()}\u2026`).width > ancho) l.pop();
  return `${l.join("").trimEnd()}\u2026`;
}

function pintarPlaca(c: Lienzo, e: Escena, t: number, quieta: boolean): void {
  const { d, donde } = e, { placa, escala: k, padX, padY, g1, g2, renglones, anchoLibre } = donde;
  const entra = quieta ? 1 : llega(va(t, 0, 0.3)), y0 = placa.y + (1 - entra) * (e.H - placa.y + 20 * k), r = donde.radio;
  c.save();
  c.translate(0, y0 - placa.y);
  c.fillStyle = "rgba(255,210,77,.13)";
  caja(c, placa.x - 12 * k, placa.y - 8 * k, placa.w + 24 * k, placa.h + 34 * k, r + 12 * k);
  c.fillStyle = CANTO;
  caja(c, placa.x, placa.y + donde.canto, placa.w, placa.h, r);
  c.fillStyle = ORO;
  caja(c, placa.x, placa.y, placa.w, placa.h, r);
  // Qué ganó.
  c.fillStyle = TINTA;
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const base = placa.y + padY + g1 * 0.95;
  let x = placa.x + padX;
  c.font = `900 ${g1}px ${LETRA}`;
  c.fillText(d.rotulo, x, base);
  x += c.measureText(d.rotulo).width + g1 * ANTES_DEL_PREMIO.trasElRotulo;
  if (d.premio && e.premio) {
    const lado = g1 * ANTES_DEL_PREMIO.dibujo;
    c.drawImage(e.premio, x, placa.y + padY - g1 * 0.17, lado, lado);
    x += lado + g1 * ANTES_DEL_PREMIO.trasElDibujo;
    if (donde.premio) {
      const { renglones: suyos, px, y } = donde.premio;
      c.font = `900 ${px}px ${LETRA}`;
      suyos.forEach((r, i) => c.fillText(recortar(c, r, anchoLibre), placa.x + padX, y + i * px * 1.15));
      c.font = `900 ${g1}px ${LETRA}`;
      x -= c.measureText(" ").width;
    } else {
      const deEsto = d.cual ? c.measureText(` ${d.cual}`).width : 0;
      // Por si la letra de verdad mide un pelo más que lo calculado.
      const nombre = recortar(c, d.premio.nombre, placa.x + padX + anchoLibre - x - deEsto);
      c.fillText(nombre, x, base);
      x += c.measureText(nombre).width;
    }
  }
  if (d.cual) {
    c.font = `700 ${g1}px ${LETRA}`;
    c.fillStyle = "rgba(25,25,25,.84)";
    c.fillText(` ${d.cual}`, x, base);
    c.fillStyle = TINTA;
  }
  if (donde.pie) {
    c.font = `700 ${donde.pie.px}px ${LETRA}`;
    c.fillText(d.entre, placa.x + padX, donde.pie.y);
  }
  // El nombre, letra por letra. Ya puesto va de un trazo, con sus letras acomodadas por la fuente.
  c.font = `900 ${g2}px ${LETRA}`;
  let puestas = 0;
  const todas = renglones.reduce((s, l) => s + letras(l).length, 0), cada = Math.min(0.026, (MOMENTOS.nombre - MOMENTOS.letras - 0.22) / Math.max(1, todas - 1));
  renglones.forEach((renglon, i) => {
    const y = donde.nombreY + i * g2 * 0.97, x0 = placa.x + padX;
    if (quieta || t >= MOMENTOS.nombre) return c.fillText(renglon, x0, y);
    let antes = "";
    for (const letra of letras(renglon)) {
      const p = va(t, MOMENTOS.letras + puestas++ * cada, MOMENTOS.letras + 0.22 + (puestas - 1) * cada), lx = x0 + c.measureText(antes).width, an = c.measureText(letra).width;
      antes += letra;
      if (p <= 0) continue;
      const q = p < 0.7 ? 1 - p / 0.7 : 0, s = 1 + q * 0.8 - (p > 0.7 ? 0.06 * Math.sin(Math.PI * va(p, 0.7, 1)) : 0);
      c.save();
      c.globalAlpha = Math.min(1, p * 2.4);
      // Las del segundo renglón caen de más cerca: no pasan por encima del primero.
      c.translate(lx + an / 2, y - g2 * 0.36 - q * g2 * (i ? 0.4 : 1.1));
      c.rotate(q * 0.16);
      c.scale(s, s);
      c.fillText(letra, -an / 2, g2 * 0.36);
      c.restore();
    }
  });
  c.restore();
}

/** Lo que se le dice a quien mira y ganó: llega de un salto cuando su nombre ya está puesto. */
function pintarTitular(c: Lienzo, e: Escena, t: number, quieta: boolean): void {
  const { titular } = e.donde, p = quieta ? 1 : va(t, MOMENTOS.nombre, MOMENTOS.nombre + 0.42);
  if (!titular || !e.d.titular || p <= 0) return;
  const s = p < 0.6 ? 0.4 + (p / 0.6) * 0.72 : 1 + 0.12 * (1 - suave(va(p, 0.6, 1)));
  c.save();
  c.globalAlpha = Math.min(1, p * 3);
  c.translate(titular.x, titular.y - titular.px * 0.34);
  c.scale(s, s);
  c.font = `900 ${titular.px}px ${LETRA}`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.lineJoin = "round";
  c.lineWidth = titular.px * 0.2;
  c.strokeStyle = NOCHE;
  c.strokeText(e.d.titular, 0, titular.px * 0.34);
  c.fillStyle = ORO;
  c.fillText(e.d.titular, 0, titular.px * 0.34);
  c.restore();
}

/**
 * Pinta la escena a los `t` segundos del golpe. `desde` es dónde estaba la persona en el juego: de ahí se abre la escena y de ahí
 * sale ella. Con `quieta`, la escena completa y sin movimiento, para quien pidió menos animación.
 */
export function pintarGano(c: Lienzo, e: Escena, t: number, op: { desde?: Golpe | null; quieta?: boolean; enElMundo?: boolean } = {}): void {
  const { W, H } = e, quieta = op.quieta === true, desde = op.desde ?? null;
  c.clearRect(0, 0, W, H);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  // La fiesta está en el mundo del juego, debajo de este lienzo: acá va solo la placa, con un poco de noche atrás de los botones.
  if (op.enElMundo) {
    const { y } = e.donde.placa, k = quieta ? 1 : va(t, 0, 0.4), noche = c.createLinearGradient(0, y - H * 0.06, 0, H);
    noche.addColorStop(0, "rgba(23,17,38,0)");
    noche.addColorStop(0.5, `rgba(23,17,38,${0.62 * k})`);
    noche.addColorStop(1, `rgba(23,17,38,${0.92 * k})`);
    c.fillStyle = noche;
    c.fillRect(0, y - H * 0.06, W, H);
    pintarPlaca(c, e, t, quieta);
    pintarTitular(c, e, t, quieta);
    return;
  }
  c.save();
  if (!quieta && t < MOMENTOS.abre && desde) {
    // La escena se abre desde donde estaba quien ganó: el juego sigue alrededor hasta que lo tapa.
    const k = cae(va(t, 0, MOMENTOS.abre)), lejos = Math.hypot(Math.max(desde.x, W - desde.x), Math.max(desde.y, H - desde.y));
    c.beginPath();
    c.arc(desde.x, desde.y, entre(desde.r, lejos + 4, k), 0, Math.PI * 2);
    c.clip();
  }
  const golpe = quieta ? 0 : Math.sin(Math.PI * va(t, MOMENTOS.premio - 0.08, MOMENTOS.premio + 0.18)) * 0.03;
  if (golpe > 0) {
    c.translate(W / 2, H / 2);
    c.scale(1 + golpe, 1 + golpe);
    c.translate(-W / 2, -H / 2);
  }
  pintarFondo(c, e, t, quieta);
  pintarGente(c, e, t, quieta);
  if (!quieta) pintarPapeles(c, e, t);
  c.restore();
  if (quieta || t >= 0) pintarQuienGana(c, e, t, desde, quieta);
  if (!quieta) pintarBrillos(c, e, t);
  pintarPlaca(c, e, t, quieta);
  pintarTitular(c, e, t, quieta);
}
