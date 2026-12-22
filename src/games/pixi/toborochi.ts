import { Container, Graphics, Sprite } from "pixi.js";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { musicHold } from "../../music";
import { paceFactor } from "../../state";
import { formasDesde, nivelDeTodos, pideCara, type Formas, type Nivel } from "../nombres";
import { INK, anchoMarcador, crearJuego, hashDe, planNombres, reservaDeMarcas, textoMarcador, type Caja, type DefJuego, type Kit, type Lanzador, type PlanNombres } from "./kit";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { PRIORIDAD_SIEMPRE } from "../tres/etiquetas";
import { Etiquetas3D } from "../tres/etiquetas-pixi";
import type { Montaje3D, Pantalla3D, Vista3D } from "../tres/tipos";
import { bajada, entradaVacia, type EntradaToborochi, type FlorE } from "../tres/toborochi-3d-mapa";
import { latidosFoco } from "./foco";
import { anfitrionTinkazo, type Anfitrion } from "./kit/anfitrion";
import { mountPixi } from "./stage";
import { anchoAprox, casilla, conMarcador, enElPiso, geoDe, ladoDelContador, puntoDe, ramitaDe, rejillaDe, rondaDe, tamanoDelAve, type Geo, type Lugar, type LugarEnLaRonda, type Rejilla } from "./toborochi-arbol";
import { T_QUEDAN, T_SILENCIO, apartadoEn, bajaEn, cajaDeFinalista, crecenEn, enElArbolEn, faseDe, frenteEn, hiloEn, luzDelArbol, nombradasAlFinal, nubladoEn, planToborochi, subeEn, tPosa, tiembla, vientoEn, type Datos, type Visita } from "./toborochi-plan";
import { TEXTOS } from "./toborochi-textos";

/**
 * El Toborochi: la escena.
 *
 * Un toborochi en flor, sin hojas, en una mañana de mayo (tema claro) o al atardecer (tema oscuro). Cada persona es una
 * flor en la copa, y en el 3D está sentada en ella; el nombre aparece de a ocho en la brisa del principio y en cada calma, y
 * viaja con la flor cuando el surazo la suelta hasta quedar en la ronda, al pie del árbol. El colibrí espera en su rama todo el
 * juego: cuando quedan dos va de una a la otra, y toma de la que ya era la suya.
 *
 * Todo lo que no es dibujo lo hace el kit (`./kit`): el montaje, la cámara, el foco de quien gana, los subtítulos, el
 * contador y el cierre. Lo que decide qué pasa y cuándo lo hace el plan (`toborochi-plan.ts`); acá se dibuja como función
 * del segundo `t`: la misma ronda dibuja los mismos cuadros, y saltar da lo mismo que mirar. La leyenda no se cuenta acá.
 *
 * Nada de lo que se ve distingue a quien gana antes de tiempo: el viento dobla la copa entera, las que tiemblan se
 * sortean entre todas, el colibrí visita a las dos, y la cámara mira el árbol entero.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};
/** Mezcla dos colores, canal por canal. */
function mezcla(a: number, b: number, k: number): number {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, k);
  const g = lerp((a >> 8) & 255, (b >> 8) & 255, k);
  const bl = lerp(a & 255, b & 255, k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

/** Los rosados del toborochi, de a tres: el tema oscuro los prende un poco más. */
const ROSAS = [0xff80b8, 0xff97c6, 0xf56aab];
const ROSA_BORDE = 0xc23a78;
const CREMA = 0xfff4d6;
/** La pasada del colibrí al empezar, en segundos de juego: cruza la copa y se posa en su rama cuando entran los primeros nombres. */
const T_PASADA: [number, number] = [0.5, 2.5];

interface Flor {
  raiz: Container;
  petalos: Graphics;
  brillo: Graphics;
  cara: Sprite | null;
}

interface Escena {
  raiz: Container;
  g: Geo;
  suelo: Graphics;
  ramas: Graphics;
  flores: Flor[];
  aire: Graphics;
  remolino: Graphics;
  colibri: Container;
  alas: Graphics[];
  capaChips: Container;
  chips: Map<number, Container>;
  /** Cuándo cayó el golpe, en segundos de juego. */
  tCorona: number | null;
  /** Qué ráfagas ya dieron su sacudón de cámara. */
  sacudidas: Set<number>;
  musica: boolean;
  /** Por rama, cuándo se desprende su última flor (infinito si alguna se queda hasta el final). */
  ramaFin: number[];
  /** Ya se apagó el desenfoque de la cámara (desde «quedan dos»). */
  sinBlur: boolean;
  /** El nombre que va en la alfombra y en vuelo (nivel 1 a 3), el ancho de su casilla y su rejilla. */
  formas: PlanNombres;
  nivel: Nivel;
  rejilla: Rejilla;
  /** Por persona, el puesto en que llegó a la alfombra. */
  puesto: number[];
  nubes: Graphics;
  /** La vista 3D de debajo (`src/games/tres/README.md`), o null en el 2D de siempre, y lo que se le pasa en cada cuadro. */
  v3: Vista3D<EntradaToborochi> | null;
  entrada3: EntradaToborochi | null;
  /** El lugar de cada persona al pie del árbol. Quien no baja no tiene. */
  ronda: (LugarEnLaRonda | null)[];
  /** Ya sonaron los frutos que se abren. */
  sonoFiesta: boolean;
  /** Con el 3D, los nombres los reparte el kit (que no se pisen ni tapen la cara de otra persona). */
  et3: Etiquetas3D | null;
}

/* ---------------------------------------------------------------- la flor */

function hacerFlor(i: number, r: number, cara: ReturnType<Kit["figura"]> | null, dark: boolean): Flor {
  const raiz = new Container();
  const brillo = new Graphics();
  brillo.blendMode = "add";
  const petalos = new Graphics();
  const rosa = mezcla(ROSAS[Math.floor(hashDe(i, 5) * 3)] as number, 0xffffff, dark ? 0.12 : 0);
  const borde = Math.max(1, r * 0.075);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
    petalos.circle(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.46).fill(rosa).stroke({ width: borde, color: ROSA_BORDE });
  }
  // Las vetas más oscuras de cada pétalo, hacia el centro.
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
    petalos.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4).lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72).stroke({ width: Math.max(0.8, r * 0.04), color: ROSA_BORDE, alpha: 0.5 });
  }
  petalos.circle(0, 0, r * 0.52).fill(CREMA).stroke({ width: borde, color: INK });
  raiz.addChild(brillo, petalos);
  let sp: Sprite | null = null;
  if (cara) {
    sp = new Sprite(cara);
    sp.anchor.set(0.5);
    sp.width = r * 0.98;
    sp.height = r * 0.98;
    raiz.addChild(sp);
  } else {
    // Sin cara (con más de sesenta y cuatro): los estambres, un puñado de puntos amarillos.
    for (let m = 0; m < 5; m++) {
      const a = (m / 5) * Math.PI * 2 + hashDe(i, 6);
      petalos.circle(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2, Math.max(0.8, r * 0.1)).fill(0xf2a93b);
    }
  }
  return { raiz, petalos, brillo, cara: sp };
}

/* ------------------------------------------------------------ el paisaje */

function pintarCielo(bg: Container, w: number, h: number, g: Geo, dark: boolean): void {
  bg.removeChildren().forEach((c) => c.destroy({ children: true }));
  const cielo = new Graphics();
  // Mañana de mayo: celeste que baja a durazno. Atardecer: violeta que baja a naranja.
  const bandas: [number, number][] = dark
    ? [
        [0x2d2352, 0x4a3470],
        [0x6b3b78, 0x9a4b80],
        [0xc2587a, 0xe07a72],
        [0xf2985c, 0xffc07a],
      ]
    : [
        [0x8fc7f0, 0xa9d6f5],
        [0xc2e2f5, 0xdcecf0],
        [0xf6e6dc, 0xfbe0d0],
        [0xfdd8c2, 0xfcd0b4],
      ];
  const B = bandas.length;
  const hor = g.suelo; // el horizonte es la línea del suelo
  for (let i = 0; i < B; i++) {
    const y0 = (hor * i) / B;
    const y1 = i === B - 1 ? h : (hor * (i + 1)) / B + 1;
    cielo.rect(0, y0, w, y1 - y0).fill(mezcla((bandas[i] as [number, number])[0], (bandas[i] as [number, number])[1], 0.5));
  }
  // El sol, bajo en el atardecer y alto y claro de mañana.
  const sx = w * (dark ? 0.78 : 0.2);
  const sy = g.suelo - (dark ? g.suelo * 0.1 : g.suelo * 0.62);
  const sr = Math.min(w, h) * 0.07;
  for (const [m, a] of [[3.4, 0.07], [2.2, 0.11], [1.5, 0.18]] as const) cielo.circle(sx, sy, sr * m).fill({ color: dark ? 0xffd08a : 0xfff3c4, alpha: a });
  cielo.circle(sx, sy, sr).fill(dark ? 0xffe2a8 : 0xfff6d6);
  // Los cerros del fondo, en dos capas.
  const cerros = (alto: number, color: number, fase: number): void => {
    const pts: number[] = [0, h];
    for (let i = 0; i <= 24; i++) pts.push((i / 24) * w, g.suelo - alto * (0.55 + 0.45 * Math.sin(i * 0.9 + fase)) * (0.7 + 0.3 * hashDe(i, fase * 10)));
    pts.push(w, h);
    cielo.poly(pts).fill(color);
  };
  cerros(g.suelo * 0.2, dark ? 0x4e3a6c : 0xb2cfae, 1);
  cerros(g.suelo * 0.12, dark ? 0x3b2c58 : 0x95bd92, 3);
  bg.addChild(cielo);
}

function pintarSuelo(e: Escena, dark: boolean): void {
  const g = e.g;
  const s = e.suelo.clear();
  const verde = dark ? 0x59764a : 0x8dbb78;
  s.rect(-g.w, g.suelo, g.w * 3, g.h * 2).fill(verde);
  s.rect(-g.w, g.suelo, g.w * 3, Math.max(2, 3 * g.k)).fill({ color: INK, alpha: 0.35 });
  // Pasto: unas briznas más oscuras.
  for (let i = 0; i < 90; i++) {
    const x = hashDe(i, 21) * g.w;
    const y = g.suelo + 4 * g.k + hashDe(i, 22) * (g.alfombra.h - 6 * g.k);
    s.moveTo(x, y).lineTo(x + (hashDe(i, 23) - 0.5) * 6 * g.k, y - (3 + 4 * hashDe(i, 24)) * g.k).stroke({ width: Math.max(1, g.k), color: dark ? 0x3f5a35 : 0x6ea15d, alpha: 0.7 });
  }
}

/** El tronco con panza de botella y sus espinas cónicas: el toborochi, sin hojas. */
function pintarTronco(raiz: Container, g: Geo, dark: boolean): void {
  const t = new Graphics();
  const base = g.troncoBase;
  const cima = g.troncoCima;
  const H = base - cima;
  const wB = g.troncoAncho;
  const piel = dark ? 0x7f8f6a : 0x9aae7e;
  const sombra = dark ? 0x586848 : 0x728a5c;
  const perfil = (y01: number): number => {
    // 0 arriba, 1 abajo: angosto arriba, panza al 60 %, un pie un poco más fino.
    const panza = Math.exp(-Math.pow((y01 - 0.6) / 0.28, 2));
    // Al pie se ensancha en vez de afinarse: el tronco se agarra al suelo con sus raíces, no se apoya como una maceta.
    const pie = suave((y01 - 0.82) / 0.18);
    return wB * (0.5 + 0.5 * panza) * (1 + 0.5 * pie);
  };
  const izq: number[] = [];
  const der: number[] = [];
  // El contorno: baja por la izquierda y sube por la derecha (si no, las dos mitades se cruzan como un moño).
  for (let i = 0; i <= 16; i++) {
    const y01 = i / 16;
    const y = cima + H * y01;
    izq.push(g.cx - perfil(y01) / 2, y);
    der.push(g.cx + perfil(y01) / 2, y);
  }
  const poly: number[] = [...izq];
  for (let i = der.length - 2; i >= 0; i -= 2) poly.push(der[i] as number, der[i + 1] as number);
  t.poly(poly).fill(piel).stroke({ width: Math.max(2, 2.5 * g.k), color: INK, join: "round" });
  // El lado en sombra, a la derecha.
  const som: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const y01 = i / 16;
    som.push(g.cx + perfil(y01) * 0.12, cima + H * y01);
  }
  for (let i = 16; i >= 0; i--) som.push(g.cx + perfil(i / 16) / 2 - Math.max(1, g.k), cima + H * (i / 16));
  t.poly(som).fill({ color: sombra, alpha: 0.55 });
  // Las espinas: conos chicos, en hileras.
  for (let fila = 0; fila < 9; fila++) {
    const y01 = 0.12 + (fila / 8) * 0.8;
    const y = cima + H * y01;
    const ancho = perfil(y01);
    for (let m = -2; m <= 2; m++) {
      if ((fila + m) % 2) continue;
      const x = g.cx + (m / 2.6) * ancho * 0.42;
      const l = Math.max(2.5, ancho * 0.05);
      t.poly([x - l * 0.7, y + l * 0.4, x, y - l * 1.6, x + l * 0.7, y + l * 0.4]).fill(dark ? 0xd9d3b8 : 0xe9e1c4).stroke({ width: Math.max(0.8, g.k * 0.9), color: INK });
    }
  }
  // Las raíces: lomos que salen del pie y se hunden en el pasto, tres a cada lado.
  const ancho0 = perfil(1);
  const hueso = Math.max(2, 2.5 * g.k);
  for (const lado of [-1, 1]) {
    for (let m = 0; m < 3; m++) {
      const largo = ancho0 * (0.5 + 0.2 * hashDe(m + (lado > 0 ? 3 : 0), 71) + 0.3 * m);
      const x0 = g.cx + lado * ancho0 * (0.34 + 0.1 * m);
      const y0 = base + g.k * 2 - m * 3 * g.k;
      const alto = Math.max(3, ancho0 * (0.24 - 0.06 * m));
      t.poly([x0, y0 - alto, x0 + lado * largo * 0.55, y0 - alto * 0.15, x0 + lado * largo, y0 + 2 * g.k, x0, y0 + 2 * g.k])
        .fill(m === 0 ? piel : sombra)
        .stroke({ width: Math.max(1.2, hueso * 0.7), color: INK, join: "round" });
    }
  }
  raiz.addChild(t);
  // El pasto que se le sube por delante: unas matas a cada lado del pie, para que el tronco nazca del suelo.
  const pasto = new Graphics();
  for (let m = 0; m < 16; m++) {
    const x = g.cx + (m / 15 - 0.5) * ancho0 * 1.9;
    const h = (10 + 12 * hashDe(m, 72)) * g.k;
    const y = base + 1.5 * g.k;
    pasto.poly([x - 4 * g.k, y, x + (hashDe(m, 73) - 0.5) * 6 * g.k, y - h, x + 4 * g.k, y]).fill(dark ? 0x4c6a3f : 0x73a95f).stroke({ width: Math.max(0.8, g.k * 0.8), color: dark ? 0x3a5430 : 0x5a8a4a });
  }
  raiz.addChild(pasto);
}

/* ------------------------------------------------------------- las posiciones */

/** Dónde está la flor `i` en el segundo `t`, ya doblada por el viento. */
function dondeEsta(d: Datos, g: Geo, i: number, t: number, w: number, destino: { x: number; y: number }): { x: number; y: number; ox: number; oy: number; rot: number; escala: number; suelo: boolean; cae: number; cuelga: number } {
  const l = d.lugar[i] as Lugar;
  const base = puntoDe(g, l);
  // La copa entera se dobla con el viento, más arriba más: igual para todas.
  const dobla = w * g.copa.ancho * 0.048 * (0.3 + 0.7 * l.v);
  const vaiven = Math.sin(t * 1.1 + i * 1.7) * g.r * 0.05 + w * Math.sin(t * 9 + l.u * 5 + i * 0.3) * g.r * 0.1;
  let x = base.x + dobla + vaiven;
  let y = base.y - Math.abs(dobla) * 0.12;
  let rot = Math.sin(t * 1.4 + i) * 0.03 + w * Math.sin(t * 8 + i) * 0.1;
  // Las que tiemblan fuerte, sorteadas entre todas.
  const tr = tiembla(d, i, t);
  if (tr > 0) {
    x += Math.sin(t * 31 + i) * g.r * 0.28 * tr;
    y += Math.cos(t * 27 + i) * g.r * 0.16 * tr;
    rot += Math.sin(t * 26 + i) * 0.5 * tr;
  }
  // Una que cuelga de un pétalo y trepa, o que baja un tramo y se sienta más abajo.
  const h = hiloEn(d, i, t), b = bajaEn(d, i, t);
  if (h > 0) rot += Math.sin(t * 9) * 0.3 * h;
  if (b > 0) y += b * (d.engancha?.dv ?? 0) * g.copa.alto;
  const cuelga = Math.max(h, b > 0 && b < 1 ? Math.sin(Math.PI * Math.sqrt(Math.min(1, b))) : 0);
  const tc = d.tCae[i] as number;
  // Florece: las flores se abren de abajo hacia afuera, una tras otra, en los primeros segundos.
  const abre = suave((t - (0.1 + 1.3 * l.v)) / 0.8);
  if (t < tc) return { x, y, ox: x, oy: y, rot, escala: abre, suelo: false, cae: 0, cuelga };
  // Baja como un paracaídas: pareja, hamacándose, hasta su lugar en la ronda.
  const dur = d.durCaida[i] as number;
  const f = c01((t - tc) / dur);
  const xf = lerp(x, destino.x, f) + Math.sin(f * 7.5 + i) * g.r * 0.7 * (1 - f), yf = lerp(y, destino.y, bajada(f));
  return { x: xf, y: yf, ox: x, oy: y, rot: Math.sin(f * 6 + i) * 0.5 * (1 - f), escala: lerp(1, enElPiso(g, d.n - d.arriba.length), f), suelo: f >= 1, cae: f, cuelga: 0 };
}

/* ------------------------------------------------------------- el colibrí */

function hacerColibri(): { raiz: Container; alas: Graphics[] } {
  const raiz = new Container();
  const cola = new Graphics().poly([-0.7, 0.05, -1.75, 0.55, -1.5, -0.05]).fill(0x127a5a).stroke({ width: 0.08, color: INK });
  const alaTras = new Graphics().ellipse(-0.1, -0.1, 0.85, 0.24).fill({ color: 0xdff7ff, alpha: 0.5 }).stroke({ width: 0.05, color: 0x6b8da0, alpha: 0.7 });
  const cuerpo = new Graphics()
    .ellipse(0, 0, 0.95, 0.46)
    .fill(0x1fa67a)
    .stroke({ width: 0.08, color: INK })
    .ellipse(0.12, 0.17, 0.62, 0.24)
    .fill(0xcfeccb)
    .circle(0.98, -0.12, 0.38)
    .fill(0x2ec4a0)
    .stroke({ width: 0.08, color: INK })
    .circle(1.04, 0.1, 0.17)
    .fill(0xe0364f)
    .circle(1.1, -0.2, 0.07)
    .fill(INK)
    .poly([1.28, -0.28, 2.5, -0.1, 1.28, -0.06])
    .fill(INK);
  const alaFrente = new Graphics().ellipse(-0.1, -0.1, 0.85, 0.24).fill({ color: 0xeafaff, alpha: 0.6 }).stroke({ width: 0.05, color: 0x6b8da0, alpha: 0.8 });
  alaTras.pivot.set(0.1, 0);
  alaFrente.pivot.set(0.1, 0);
  alaTras.position.set(0.1, -0.2);
  alaFrente.position.set(0.1, -0.2);
  raiz.addChild(cola, alaTras, cuerpo, alaFrente);
  return { raiz, alas: [alaTras, alaFrente] };
}

interface PoseColibri {
  x: number;
  y: number;
  /** 1 mira a la derecha, -1 a la izquierda, y en el medio se da vuelta. */
  mira: number;
  escala: number;
  /** 0 quieto, 1 aleteo a pleno. */
  aleteo: number;
  visible: boolean;
  /** Cuánto adelante de la flor vuela, en radios de flor (para el 3D; igual para todas las visitas). */
  prof: number;
  /** 1 quieto en su rama. */
  posado: number;
}

/**
 * El vuelo del colibrí. Espera en su rama, a la vista, desde que cruza la copa al empezar hasta que quedan las últimas. `r` es lo que
 * miden las flores en este cuadro y `ven` lo que se ve del mundo de la escena, de lado a lado, con la cámara donde esté.
 */
function poseColibri(d: Datos, g: Geo, t: number, tau: number, r: number, posDe: (i: number) => { x: number; y: number }, ven: { x0: number; x1: number }): PoseColibri {
  // Con varios en un celular va más chico y a la altura de los pies: no le tapa la cara al de al lado.
  const juntos = g.retrato && d.ganan.length > 2, s = tamanoDelAve(g) * (juntos && t >= d.tColibri0 ? lerp(1, 0.62, suave((t - d.tColibri0) / 0.5)) : 1), rama = ramitaDe(g);
  // Posado mira hacia el árbol, nunca a alguien.
  const enSuRama: PoseColibri = { x: rama.x, y: rama.y, mira: -1, escala: rama.s, aleteo: 0, visible: true, prof: 1, posado: 1 };
  // La pasada del principio: cruza la copa, se asoma a las flores que se abren y se posa. Es el mismo vuelo en todas las rondas.
  if (t < T_PASADA[0]) return { ...enSuRama, visible: false };
  if (t < T_PASADA[1]) {
    const u = (t - T_PASADA[0]) / (T_PASADA[1] - T_PASADA[0]), v = suave((u - 0.62) / 0.38), a = Math.min(1, u / 0.8);
    const x = lerp(-g.w * 0.06, g.cx + g.copa.ancho * 0.42, a), y = g.copa.base - g.copa.alto * (0.62 + 0.12 * Math.sin(a * Math.PI) - 0.1 * Math.sin(a * Math.PI * 2));
    return { x: lerp(x, rama.x, v), y: lerp(y, rama.y, v) - Math.sin(v * Math.PI) * g.copa.alto * 0.05, mira: 1 - 2 * suave((u - 0.72) / 0.2), escala: lerp(s, rama.s, v), aleteo: 1 - suave((u - 0.9) / 0.1), visible: true, prof: 2, posado: suave((u - 0.86) / 0.14) };
  }
  // En la primera calma da una vuelta frente a la copa, sin parar en nadie, y vuelve a su rama.
  if (d.lejos && t >= d.lejos[0] && t < d.lejos[1] && t < d.tColibri0) {
    const u = (t - d.lejos[0]) / (d.lejos[1] - d.lejos[0]), an = suave(u) * Math.PI * 2, sale = Math.min(1, u * 7, (1 - u) * 7);
    // Una elipse que empieza y termina en la rama: sube por la derecha, cruza por arriba hacia la izquierda y vuelve por abajo.
    const cy = g.copa.base - g.copa.alto * 0.36, rx = rama.x - (g.cx - g.copa.ancho * 0.2), ry = rama.y - cy;
    return { x: rama.x - (rx * (1 - Math.cos(an))) / 2, y: rama.y - ry * (1 - Math.cos(an)) * 0.5 - Math.sin(an) * g.copa.alto * 0.24, mira: Math.cos(Math.min(Math.PI, Math.max(0, (u - 0.42) / 0.16) * Math.PI)) * -1 * (u > 0.9 ? lerp(1, -1, suave((u - 0.9) / 0.1)) : 1), escala: lerp(rama.s, s, sale), aleteo: sale, visible: true, prof: 2.4, posado: 1 - sale };
  }
  if (t < d.tColibri0) return enSuRama;
  // Si el lado de afuera no tiene lugar (un celular, una flor pegada al borde), se suspende del otro: nunca se corta.
  const vs = d.visitas.map((v): Visita => {
    const afuera = posDe(v.quien).x + v.lado * (r * 0.95 + 4.6 * s);
    return afuera < 0 || afuera > g.w ? { ...v, lado: (v.lado > 0 ? -1 : 1) as 1 | -1 } : v;
  });
  // Si el borde del cuadro queda cerca, el colibrí se achica lo justo para que entre entero del lado de afuera de su flor (cola
  // incluida), y nunca menos de la mitad.
  const tam = (v: Visita): number => {
    const fx = posDe(v.quien).x, lugar = (v.lado > 0 ? ven.x1 - fx : fx - ven.x0) - 5 * g.k;
    return Math.max(s * 0.5, Math.min(s, (lugar - r * 0.95) / 4.05));
  };
  /** Suspendido al lado de la flor y, con `mete` en 1, con la punta del pico adentro: en el pétalo de arriba, que la cara queda a la vista. */
  const punto = (v: Visita, sv: number, mete = 0): { x: number; y: number } => {
    const f = posDe(v.quien);
    return { x: f.x + v.lado * (r * lerp(1, 0.5, mete) + 2.45 * sv), y: f.y + r * (juntos ? 0.3 : -lerp(0.34, 0.42, mete)) };
  };
  const primero = vs[0] as Visita, s0 = tam(primero), p0 = punto(primero, s0, Number.isFinite(primero.toma) ? 1 : 0);
  // Levanta vuelo de su rama y va a la primera, por arriba.
  if (t < primero.llega) {
    const u = (t - d.tColibri0) / (primero.llega - d.tColibri0), v = suave(u), llega = -primero.lado;
    const alto = Math.max(g.r * 1.2, Math.abs(p0.y - rama.y) * 0.3);
    // Entra a la flor desde afuera: primero se abre hacia ese lado y después llega.
    const abre = Math.sin(v * Math.PI) * primero.lado * r * 1.6;
    return { x: lerp(rama.x, p0.x, v) + abre, y: lerp(rama.y, p0.y, v) - Math.sin(v * Math.PI) * alto, mira: lerp(-1, llega, suave((u - 0.55) / 0.25)), escala: lerp(rama.s, s0, v), aleteo: Math.min(1, u * 6), visible: true, prof: lerp(2, 1.2, v), posado: 1 - suave(u / 0.18) };
  }
  for (let m = 0; m < vs.length; m++) {
    const v = vs[m] as Visita, ultima = m === vs.length - 1, miraA = -v.lado, sv = tam(v);
    // Con varios premios toma de cada flor apenas llega, y sigue.
    const rapida = Number.isFinite(v.toma), mete = rapida ? 1 : 0;
    const pa = punto(v, sv, mete);
    // Suspendido frente a la flor, con el vaivén de un colibrí.
    if (t < v.sale) return { x: pa.x + Math.sin(t * 5 + m) * sv * 0.06, y: pa.y + Math.sin(t * 11 + m) * sv * 0.1, mira: miraA, escala: sv, aleteo: 1, visible: true, prof: 1.2, posado: 0 };
    if (ultima) {
      // Calla el zumbido y mete el pico despacio. Con el golpe retrocede, volando para atrás como solo él sabe, y se lo ve entero. En un celular
      // parado sube, porque al costado está la otra persona.
      const u = suave((t - v.sale) / T_SILENCIO), de = punto(v, sv), a = punto(v, sv, 1), atras = tau >= 0 ? suave(tau / 0.5) : 0;
      const lugar = (v.lado > 0 ? ven.x1 - a.x : a.x - ven.x0) - 2.4 * sv, sale = Math.min(r * 0.9 + sv * 0.8, Math.max(0, lugar));
      return {
        x: lerp(de.x, a.x, u) + v.lado * sale * (g.retrato ? 0.1 : 1) * atras + Math.sin(t * 5) * sv * 0.08 * atras, y: lerp(de.y, a.y, u) - r * (g.retrato ? 1.7 : 0.55) * atras + Math.sin(t * 7) * sv * 0.1 * atras,
        mira: miraA, escala: sv, aleteo: Math.max(atras, 1 - 0.85 * u), visible: true, prof: 1.2, posado: 0,
      };
    }
    const sig = vs[m + 1] as Visita;
    if (t < sig.llega) {
      // Retrocede (vuela para atrás, mirando a la que deja) y se va a la otra por arriba.
      const u = c01((t - v.sale) / (sig.llega - v.sale)), ss = tam(sig), pb = punto(sig, ss, Number.isFinite(sig.toma) ? 1 : 0);
      const ctrl = { x: rapida ? (pa.x + pb.x) / 2 : pa.x + v.lado * (r * 1.4 + 2 * sv), y: Math.min(pa.y, pb.y) - r * (rapida ? 0.6 : 1.3) - sv };
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      return { x: a * pa.x + b * ctrl.x + c * pb.x, y: a * pa.y + b * ctrl.y + c * pb.y, mira: lerp(miraA, -sig.lado, suave((u - 0.35) / 0.3)), escala: lerp(sv, ss, u), aleteo: 1, visible: true, prof: 1.2 + b * 1.4, posado: 0 };
    }
  }
  return enSuRama;
}

/* ------------------------------------------------------------- los nombres */

/** Dónde llega la persona `i`: a su lugar en la ronda. En el 2D, su flor queda tendida debajo de su casilla. */
function destinoDe(e: Escena, d: Datos, g: Geo, i: number): { x: number; y: number } {
  const suyo = e.v3 ? e.ronda[i] : null;
  if (suyo) return suyo;
  const c = casilla(e.rejilla, (e.puesto[i] as number) % e.rejilla.cap);
  return { x: c.x + (hashDe(i, 4) - 0.5) * e.rejilla.colW * 0.35, y: g.alfombra.y + g.alfombra.h * (0.76 + 0.2 * hashDe(i, 3)) };
}

/** Cuándo se termina de ir la última flor de una rama: cuando ya cayó, un momento más. */
const tPosa0 = (tUltimaCaida: number): number => tUltimaCaida + 0.6;

/** Una casilla de la alfombra que ya no está libre: la de más atrás se pisa con la de más adelante (anillo). */
const casillaDe = (e: Escena, i: number): { x: number; y: number } => casilla(e.rejilla, (e.puesto[i] as number) % e.rejilla.cap);

function chipDe(k: Kit, e: Escena, i: number): Container {
  let c = e.chips.get(i);
  if (c) return c;
  const { S } = k;
  const lado = e.rejilla.colW - 4 * k.pantalla().k;
  // La forma baja hasta que entra: menos texto, nunca letra más chica.
  for (const s of formasDesde(e.formas.formas[i] as Formas, e.nivel)) {
    c?.destroy({ children: true });
    c = S.chip(s, 1, k.nombres[i], null, pideCara(e.formas.formas[i] as Formas, s));
    // Un poco de más se lee mejor que una letra suelta.
    if (c.width <= lado * 1.12) break;
  }
  c = c as Container;
  e.chips.set(i, c);
  e.capaChips.addChild(c);
  return c;
}

/**
 * El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): la escena se vuelve a armar en 2D, con las caras en las flores,
 * en el mismo show y sin mover la cámara.
 */
function volverA2D(k: Kit): void {
  const e = k.escena as Escena | undefined;
  if (e) {
    e.v3 = null;
    e.entrada3 = null;
    e.raiz.visible = true;
  }
  k.S.bg.visible = true;
  k.S.rearmar?.();
}

/** La definición del juego. Con `tres` (el 3D) el lienzo queda transparente y el árbol lo dibuja three.js; el 2D sigue decidiendo todo. */
const definicion = (tres?: Montaje3D<EntradaToborochi>): DefJuego<Datos, Escena> => ({
  id: "toborochi",
  textos: TEXTOS,
  plan: planToborochi,

  arma(k, plan, previa) {
    const { S } = k;
    const d = plan.datos;
    const p = k.pantalla();
    const g = geoDe(conMarcador(p, d.n), d.n);
    const raiz = previa?.raiz ?? new Container();
    if (!previa) S.scene.addChild(raiz);
    raiz.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const c of previa?.chips.values() ?? []) c.destroy({ children: true });
    previa?.capaChips.destroy({ children: true });
    previa?.et3?.destruir();
    pintarCielo(S.bg, p.w, p.h, g, S.dark);
    const nubes = new Graphics();
    S.bg.addChild(nubes);

    const suelo = new Graphics();
    const ramas = new Graphics();
    const aire = new Graphics();
    const remolino = new Graphics();
    const florRaiz = new Container();
    florRaiz.sortableChildren = true;
    const { raiz: colibri, alas } = hacerColibri();
    colibri.visible = false;
    raiz.addChild(suelo);
    const esc: Escena = {
      raiz, g, suelo, ramas, flores: [], aire, remolino, colibri, alas, capaChips: new Container(), chips: new Map(),
      tCorona: previa?.tCorona ?? null, sacudidas: previa?.sacudidas ?? new Set(), musica: previa?.musica ?? false, ramaFin: [], sinBlur: previa?.sinBlur ?? false,
      formas: planNombres(k.nombres as string[]), nivel: 3, rejilla: { cols: 1, rows: 1, cap: 1, colW: 100, rowH: 30, x: 0, y: 0 }, puesto: [], nubes,
      v3: null, entrada3: null, ronda: [], sonoFiesta: previa?.sonoFiesta ?? false, et3: null,
    };
    esc.ramaFin = Array.from({ length: d.dis.ramas }, (_, r) => Math.max(...d.lugar.map((l, i) => (l.rama === r ? (d.tCae[i] as number) : -Infinity))));
    pintarSuelo(esc, S.dark);
    pintarTronco(raiz, g, S.dark);
    raiz.addChild(ramas, florRaiz, aire, colibri, remolino);

    // El 3D (si está prendido y arrancó): el fondo y el árbol del 2D se apagan. En cada flor va su persona, con su muñeco.
    const v3 = previa ? previa.v3 : enchufar3D(S, tres, () => volverA2D(k));
    v3?.reconstruir?.();
    if (v3) {
      raiz.visible = false;
      S.bg.visible = false;
    }
    // Las flores: con cara hasta sesenta y cuatro; con más, solo la flor.
    const conCara = d.n <= 64;
    for (let i = 0; i < d.n; i++) {
      const f = hacerFlor(i, g.r, conCara && !v3 ? k.figura(i) : null, S.dark);
      florRaiz.addChild(f.raiz);
      esc.flores.push(f);
    }
    esc.v3 = v3;
    esc.et3 = v3 ? new Etiquetas3D(S) : null;
    // Las fichas viven en el HUD, como las del 2D: ahí las miran los auditores de identidad y de letra.
    if (esc.et3) S.hud.addChild((esc.et3 as unknown as { capa: Container }).capa);
    esc.entrada3 = v3 ? previa?.entrada3 ?? entradaVacia(d.n, g, personas(k.nombres)) : null;
    // En el orden de la lista: del primer lugar no dice nada.
    if (esc.entrada3) esc.entrada3.quedan = [...d.arriba].sort((a, b) => a - b);
    // La alfombra: el nombre que entra en la casilla, y cuántas casillas hay.
    const letra = k.letra("nombre");
    const colW = p.retrato ? p.w * 0.46 : Math.max(150 * p.k, p.w * 0.15);
    esc.nivel = nivelDeTodos(esc.formas.formas, colW - 30 * p.k, (s) => anchoAprox(s, letra));
    const muestra = S.chip("Mg", 1, undefined, null, false);
    const chipH = muestra.height;
    muestra.destroy({ children: true });
    esc.rejilla = rejillaDe(g, colW, chipH);
    esc.puesto = new Array<number>(d.n).fill(0);
    const orden = Array.from({ length: d.n }, (_, i) => i).filter((i) => Number.isFinite(d.tCae[i])).sort((a, b) => tPosa(d, a) - tPosa(d, b) || a - b);
    orden.forEach((i, r) => (esc.puesto[i] = r));
    esc.ronda = lugaresEnLaRonda(d, g);
    S.hud.addChild(esc.capaChips);
    // Los nombres de las que caen se arman ahora y no a mitad del show: nada se crea por cuadro y la misma ronda dibuja lo mismo.
    if (esc.et3) esc.et3.poner(orden.map((i) => fichaDe(k, esc, i, 0)), () => ({ x: p.w / 2, y: p.h / 2, alto: 10 }));
    else for (const i of orden) chipDe(k, esc, i).visible = false;
    // Para el auditor de emoción: la flor de quien gana, entera, en la pantalla de ese cuadro.
    S.ganadorEn(() => {
      if (esc.v3) {
        const q = esc.v3.pantallaDe(d.ganador);
        return q ? { x: q.x - q.alto / 2, y: q.y, w: q.alto, h: q.alto } : null;
      }
      const f = esc.flores[d.ganador];
      if (!f) return null;
      const z = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x;
      const c = k.cam.toScreen(f.raiz.x, f.raiz.y, p.w, p.h);
      const r = g.r * f.raiz.scale.x * 1.05 * z;
      return { x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r };
    });
    k.cam.cut(p.w / 2, (p.top + p.bottom) / 2, 1);
    if (!previa) S.onCleanup(() => musicHold(false));
    return esc;
  },

  cuadro(k, plan, e, t) {
    const d = plan.datos;
    const { S } = k;
    const g = e.g;
    const p = k.pantalla();
    if (k.coronado && e.tCorona === null) e.tCorona = t;
    const tau = e.tCorona === null ? -1 : t - e.tCorona;
    const { fase, ola } = faseDe(d, t);
    const w = vientoEn(d, t);
    // El 3D, si hay: la cámara tal como quedó aplicada (antes de que nada la toque) y lo que se le pasa en este cuadro.
    const en = e.entrada3;
    if (en) Object.assign(en, entradaBase(S, t));

    // Desde «quedan dos» la cámara se acerca a las dos: sin desenfoque, que los nombres se lean.
    if (t >= d.tQuedan0 && !e.sinBlur) {
      e.sinBlur = true;
      k.cam.noBlur();
    }

    // El silencio: el viento para al quedar dos y la música calla cuando el colibrí se suspende frente a la primera flor, hasta el golpe.
    const quiereCalla = t >= (d.visitas[0]?.llega ?? d.tQuedan0) && !k.coronado;
    if (quiereCalla !== e.musica) {
      e.musica = quiereCalla;
      musicHold(quiereCalla);
    }

    // El cielo: se nubla de a poco y se aclara con el golpe. Solo el cielo; las flores no se tocan.
    // En el silencio del colibrí el cielo se va oscureciendo de a poco: así el golpe no es un salto de claro a oscuro y a claro (un destello), sino un cielo que ya venía apagándose y se aclara.
    const latidos = latidosDelSilencio(plan.arco, t - plan.duracion);
    const dimSilencio = 0.85 * suave((t - (d.tQuedan0 + T_QUEDAN)) / Math.max(0.5, d.tPico - d.tQuedan0 - T_QUEDAN));
    const nube = Math.max(nubladoEn(d, t), dimSilencio) * (tau >= 0 ? 1 - suave((tau - 0.5) / 2.4) : 1);
    if (en) en.nube = nube;
    if (!e.v3) e.nubes.clear().rect(0, 0, p.w, g.suelo).fill({ color: S.dark ? 0x2b2542 : 0x6c7893, alpha: nube * 0.7 });

    // A los siete décimos del golpe los frutos sueltan su algodón.
    if (tau >= 0 && !e.sonoFiesta) {
      e.sonoFiesta = true;
      k.sonido.despues(700, () => k.sonido.escalera([12, 14, 15, 17, 19], 60));
    }

    /* ----------------------------------------------------- las flores */
    const crece = crecenEn(d, g, t), nombradas = quienesSeNombran(k, d, t, fase);
    const pos = new Array<ReturnType<typeof dondeEsta>>(d.n);
    for (let i = 0; i < d.n; i++) {
      const q = dondeEsta(d, g, i, t, w, destinoDe(e, d, g, i));
      // Desde «quedan dos» las que siguen crecen y se hacen lugar, todas lo mismo.
      const dx = apartadoEn(d, g, i, t), dy = subeEn(d, g, i, t);
      q.x += dx;
      q.y += dy;
      q.ox += dx;
      q.oy += dy;
      if (q.cae <= 0) q.escala *= crece;
      pos[i] = q;
    }
    const posDe = (i: number): { x: number; y: number } => pos[i] as { x: number; y: number };

    const lugarGanadora = d.lugar[d.ganador] as Lugar;
    for (let i = 0; i < d.n; i++) {
      const f = e.flores[i] as Flor;
      const q = pos[i] as ReturnType<typeof dondeEsta>;
      f.raiz.position.set(q.x, q.y);
      let esc = q.escala;
      let rot = q.rot;
      let luz = 0;
      f.brillo.clear();
      const primera = i === d.ganador, desde = primera ? tau : t - (d.tPremio[i] as number), gana = desde > 0 ? Math.min(1, desde / 0.32) : 0;
      if (gana > 0) {
        // La flor se enciende: crece apenas, late y suelta luz dorada.
        const u = suave(gana), pulso = 1 + 0.03 * Math.sin(desde * 7) * u;
        luz = u;
        esc *= (1 + (primera ? 0.12 : 0.05) * u) * pulso;
        const alfa = (primera ? 0.22 : 0.16) * u;
        f.brillo.circle(0, 0, g.r * 3.2).fill({ color: 0xffd36a, alpha: alfa * 0.35 }).circle(0, 0, g.r * 2.1).fill({ color: 0xffe08a, alpha: alfa * 0.6 }).circle(0, 0, g.r * 1.35).fill({ color: 0xfff1b8, alpha: alfa });
      }
      f.raiz.scale.set(esc);
      f.raiz.rotation = q.suelo ? 0 : rot;
      // Tendida en el suelo: aplastada, como pétalos sobre el pasto.
      if (q.suelo) f.raiz.scale.set(esc, esc * 0.5);
      f.raiz.alpha = q.suelo ? 0.92 : 1;
      // La flor que gana pasa adelante de todas recién cuando el colibrí mete el pico, nunca en una visita: antes, con las dos
      // muy juntas, quedaba detrás de la rival y apagada en el golpe.
      f.raiz.zIndex = q.suelo ? 0 : primera && t >= d.tPico ? 2 : 1;
      if (en) {
        const o = en.flores[i] as FlorE;
        const lg = d.lugar[i] as Lugar;
        o.x = q.x;
        o.y = q.y;
        o.rot = q.rot;
        o.escala = esc;
        o.suelo = q.suelo;
        o.cae = q.cae;
        o.brillo = luz;
        o.gana = gana;
        o.ox = q.ox;
        o.oy = q.oy;
        o.cuelga = q.cuelga;
        o.saluda = fase === "tandas" && nombradas.includes(i) ? 1 : Math.max(0, o.saluda - 0.08);
        const suyo = q.cae > 0 ? destinoDe(e, d, g, i) : null;
        o.px = suyo?.x ?? 0;
        o.py = suyo?.y ?? 0;
        o.hace = q.suelo ? t - tPosa(d, i) : 0;
        o.u = lg.u;
        o.v = lg.v;
        o.rx = Number.NaN;
        o.ry = Number.NaN;
      }
    }

    /* ---------------------------------------- las ramas y el viento en el aire */
    e.ramas.clear();
    const pie = { x: g.cx, y: g.copa.base };
    const doblaDe = (v: number): number => w * g.copa.ancho * 0.048 * (0.3 + 0.7 * v);
    const ancho = Math.max(2, g.troncoAncho * 0.12);
    for (let r = 0; r < d.dis.ramas; r++) {
      const ang = d.dis.ramaAng[r] as number;
      const lar = d.dis.ramaLargo[r] as number;
      const fin = { u: Math.sin(ang) * lar, v: Math.cos(ang) * lar - 0.04 };
      const q = puntoDe(g, fin);
      const x1 = q.x + doblaDe(fin.v);
      const y1 = q.y;
      // Una rama que se quedó sin flores se desvanece: no queda un palo pelado ocupando la pantalla.
      const sinFlores = e.ramaFin[r] as number;
      const alfaRama = Number.isFinite(sinFlores) ? 1 - suave((t - tPosa0(sinFlores)) / 0.7) : 1;
      if (en) {
        const ra = (en.ramas[r] ??= { x1, y1, alfa: 0 });
        ra.x1 = x1;
        ra.y1 = y1;
        ra.alfa = Math.max(0, alfaRama);
      }
      if (alfaRama <= 0.01) continue;
      if (!e.v3) e.ramas.moveTo(pie.x, pie.y).quadraticCurveTo(pie.x + (x1 - pie.x) * 0.15, lerp(pie.y, y1, 0.55), x1, y1).stroke({ width: ancho, color: S.dark ? 0x6f6a58 : 0x7d6e58, cap: "round", alpha: alfaRama });
    }
    // Las ramitas: de cada flor que sigue en el árbol a la rama de su abanico.
    for (let i = 0; i < d.n; i++) {
      if (t >= (d.tCae[i] as number)) continue;
      const l = d.lugar[i] as Lugar;
      const r = l.rama;
      const ang = d.dis.ramaAng[r] as number;
      const lar = d.dis.ramaLargo[r] as number;
      const dir = { u: Math.sin(ang), v: Math.cos(ang) };
      const tp = Math.max(0.1, Math.min(lar, l.u * dir.u + (l.v + 0.04) * dir.v));
      const pr = puntoDe(g, { u: dir.u * tp, v: dir.v * tp - 0.04 });
      const px = pr.x + doblaDe(dir.v * tp - 0.04);
      const f = pos[i] as ReturnType<typeof dondeEsta>;
      if (en) {
        const o = en.flores[i] as FlorE;
        o.rx = px;
        o.ry = pr.y;
      }
      if (!e.v3) e.ramas.moveTo(px, pr.y).lineTo(f.x, f.y).stroke({ width: Math.max(1, ancho * 0.5), color: S.dark ? 0x6f6a58 : 0x7d6e58, cap: "round" });
    }
    // El viento: unas rayas largas que cruzan de izquierda a derecha, y pétalos que se lleva.
    e.aire.clear();
    if (en) {
      en.viento = w;
      en.frente = ola ? frenteEn(d, t) : -1;
      en.olaJ = ola ? ola.j : -1;
    }
    if (!e.v3 && w > 0.04 && ola) {
      const fr = frenteEn(d, t);
      for (let m = 0; m < 14; m++) {
        const y = g.top + (g.suelo - g.top) * (0.05 + 0.85 * hashDe(m, 31 + ola.j));
        const ini = hashDe(m, 32 + ola.j) * 0.6;
        const u = c01((fr + 0.2 - ini) / 0.9);
        if (u <= 0 || u >= 1) continue;
        const x0 = lerp(-g.w * 0.1, g.w * 1.1, u);
        const largo = g.w * (0.1 + 0.12 * hashDe(m, 33));
        e.aire.moveTo(x0 - largo, y + Math.sin(u * 6 + m) * 6 * g.k).quadraticCurveTo(x0 - largo / 2, y - 10 * g.k, x0, y + Math.sin(u * 6 + m + 1) * 6 * g.k).stroke({ width: Math.max(1.5, 2 * g.k), color: 0xffffff, alpha: 0.45 * w });
      }
      for (let m = 0; m < 18; m++) {
        const u = c01((fr + 0.15 - hashDe(m, 41) * 0.5) / 0.9);
        if (u <= 0 || u >= 1) continue;
        const x = lerp(g.w * 0.25, g.w * 1.05, u);
        const y = g.copa.base - g.copa.alto * (0.2 + 0.7 * hashDe(m, 42)) + u * g.copa.alto * 0.3 + Math.sin(u * 9 + m) * 10 * g.k;
        e.aire.ellipse(x, y, 4 * g.k, 2.6 * g.k).fill({ color: 0xff97c6, alpha: 0.85 * (1 - u * 0.5) });
      }
    }
    // En cada ráfaga, un sacudón chico de la cámara cuando cruza el frente, y una inclinación leve de toda la escena.
    if (ola && w > 0.55 && !e.sacudidas.has(ola.j)) {
      e.sacudidas.add(ola.j);
      k.cam.shake(2.6 * p.k).punch(0.01);
    }
    // Con el 3D el horizonte queda quieto: la inclinación la hacen las ramas.
    if (!e.v3) S.scene.rotation += w * 0.012;

    /* -------------------------------------------------------- el colibrí */
    const z0 = k.cam.toScreen(0, 0, p.w, p.h).x;
    const zz = Math.max(0.05, k.cam.toScreen(1, 0, p.w, p.h).x - z0);
    const pc = poseColibri(d, g, t, tau, g.r * crece, posDe, { x0: -z0 / zz, x1: (p.w - z0) / zz });
    if (en) {
      const cb = en.colibri;
      cb.visible = pc.visible;
      cb.x = pc.x;
      cb.y = pc.y;
      cb.mira = pc.mira;
      cb.escala = pc.escala;
      cb.aleteo = pc.aleteo;
      cb.prof = pc.prof;
      cb.posado = pc.posado;
    }
    e.colibri.visible = pc.visible;
    if (pc.visible) {
      e.colibri.position.set(pc.x, pc.y);
      e.colibri.scale.set(pc.escala * pc.mira, pc.escala);
      const ritmo = pc.aleteo;
      (e.alas[0] as Graphics).rotation = (Math.sin(t * 58) * 0.85 + 0.2) * ritmo;
      (e.alas[1] as Graphics).rotation = (Math.sin(t * 58 + 1.7) * 0.85 + 0.2) * ritmo;
    }

    /* ------------------------------------ el golpe: los pétalos suben en remolino */
    e.remolino.clear();
    if (!e.v3 && tau >= 0 && tau < 3.2) {
      const q = pos[d.ganador] as ReturnType<typeof dondeEsta>;
      const suelo = Array.from({ length: d.n }, (_, i) => i).filter((i) => (pos[i] as ReturnType<typeof dondeEsta>).suelo).slice(0, 48);
      suelo.forEach((i, m) => {
        const o = pos[i] as ReturnType<typeof dondeEsta>;
        const u = suave((tau - 0.1 - 0.5 * hashDe(i, 51)) / 2.2);
        if (u <= 0 || u >= 1) return;
        const an = hashDe(i, 52) * 6.28 + u * (5 + 3 * hashDe(i, 53));
        const rad = (1 - u) * g.w * 0.12 * hashDe(i, 54) + g.r * 1.2 * u;
        const x = lerp(o.x, q.x, u) + Math.cos(an) * rad;
        const y = lerp(o.y, q.y, u) - Math.sin(u * Math.PI) * g.copa.alto * 0.25 + Math.sin(an) * rad * 0.5;
        // Los pétalos suben y se acercan, pero ninguno tapa la cara de quien gana.
        if (Math.hypot(x - q.x, y - q.y) < g.r * 1.5) return;
        e.remolino.ellipse(x, y, Math.max(2, g.r * 0.3), Math.max(1.4, g.r * 0.2)).fill({ color: m % 3 ? 0xff97c6 : 0xffd36a, alpha: 0.7 * (1 - u * 0.4) });
      });
    }

    /* ------------------------------------------------------------ los nombres */
    // El 3D dibuja el cuadro con lo que el 2D acaba de poner; quién gana se sabe recién con el golpe.
    if (e.v3 && en) {
      en.geo = g;
      en.n = d.n;
      en.tau = tau;
      en.tQuedan0 = d.tQuedan0;
      en.tPico = d.tPico;
      en.ganador = tau >= 0 ? d.ganador : -1;
      en.elige = t >= d.tPico ? d.ganador : -1;
      en.premios = t >= d.tColibri0 ? d.ganan.length : 0;
      en.luz = luzDelArbol(d, t, latidos, tau >= 0);
      en.apaga = suave((t - d.tPico) / 0.22) * (tau >= 0 ? 1 - suave(tau / 0.35) : 1);
      e.v3.frame(en);
    }
    nombres(k, d, e, g, t, fase, pos, nombradas, pc);
  },

  // La palabra de la sala («¿SERÁ ANA?»), en cada visita del colibrí: arriba, entre las que quedan, sin tapar a ninguna, ni el
  // lugar donde se suspende el colibrí al lado de cada una. Todas las visitas la ponen en el mismo lugar.
  palabra(k, plan, e, t) {
    const d = plan.datos;
    const p = k.pantalla();
    const g = e.g;
    const zc = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x;
    const enPantalla = (c: Caja): Caja => {
      const s = k.cam.toScreen(c.x, c.y, p.w, p.h);
      return { x: s.x, y: s.y, w: c.w * zc, h: c.h * zc };
    };
    const duras: Caja[] = [];
    const xs: number[] = [];
    const ave = tamanoDelAve(g);
    for (const q of d.arriba.slice(0, 10)) {
      const lado = d.visitas.find((v) => v.quien === q)?.lado ?? 1;
      const pf = e.v3?.pantallaDe(q);
      // En el 3D, (x, y) es el punto de arriba de la flor y `alto` lo que mide: su caja con un décimo de aire. Con más, la palabra
      // de la segunda visita salía más chica que la de la primera, porque la cámara ya se había arrimado.
      const flor = pf ? { x: pf.x - pf.alto * 0.6, y: pf.y - pf.alto * 0.1, w: pf.alto * 1.2, h: pf.alto * 1.2 } : enPantalla(cajaDeFinalista(d, g, q, t, 1.6));
      duras.push(flor);
      // El colibrí, del lado de afuera de la flor.
      const ancho = 5.2 * ave * zc;
      duras.push({ x: lado > 0 ? flor.x + flor.w : flor.x - ancho, y: flor.y + flor.h / 2 - 1.8 * ave * zc, w: ancho, h: 3.6 * ave * zc });
      xs.push(flor.x + flor.w / 2);
    }
    // Las caras de la ronda tampoco se tapan: la palabra va en el hueco entre la copa y las cabezas, o arriba si ahí entra mejor.
    for (let i = 0; i < d.n && d.n <= 64; i++) {
      const q = (d.tCae[i] as number) < t ? e.v3?.pantallaDe(i) : null;
      if (q) duras.push({ x: q.x - q.alto * 0.22, y: q.y + q.alto * 0.2, w: q.alto * 0.44, h: q.alto * 0.4 });
    }
    const pie = k.cam.toScreen(g.cx, g.copa.base + (g.suelo - g.copa.base) * 0.2, p.w, p.h);
    return { duras, centro: p.retrato ? { x: xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), y: arribaDeLaEscena(k) } : { x: pie.x, y: pie.y } };
  },
});

/** Arriba de la escena, debajo de la barra: donde la palabra de la sala no tapa a las finalistas. */
const arribaDeLaEscena = (k: Kit): number => {
  const p = k.pantalla();
  return p.top + (p.bottom - p.top) * 0.16;
};

export const toborochiPixi = crearJuego<Datos, Escena>(definicion());

/** El mismo juego con el 3D debajo: lo lanza `src/games/tres/toborochi-3d.ts`. */
const anfitrion3D: Anfitrion = { ...anfitrionTinkazo, montar: (baliza, listo, alSaltar, o) => mountPixi(baliza, listo, alSaltar, { music: o.musica, transparente: true }) };
export const toborochiPixi3D = (tres: Montaje3D<EntradaToborochi>): Lanzador => crearJuego<Datos, Escena>(definicion(tres), anfitrion3D);

/** La persona de cada flor. Un nombre en blanco también tiene la suya. */
const personas = (nombres: readonly string[]): Clave[] => clavesDeLista(nombres).map((c, i) => c ?? (clave(`persona ${i + 1}`) as Clave));

/** El lugar de cada persona en la ronda: el más cercano a donde cae, entre los que le tocan a su ráfaga, de atrás para adelante. */
function lugaresEnLaRonda(d: Datos, g: Geo): (LugarEnLaRonda | null)[] {
  const salida = new Array<LugarEnLaRonda | null>(d.n).fill(null), todos = rondaDe(g, d.tCae.filter((c) => Number.isFinite(c)).length);
  let van = 0;
  for (const o of d.olas) {
    const suyos = todos.slice(van, van + o.cae.length).sort((a, b) => a.x - b.x || a.fila - b.fila);
    van += o.cae.length;
    [...o.cae].sort((a, b) => puntoDe(g, d.lugar[a] as Lugar).x - puntoDe(g, d.lugar[b] as Lugar).x || a - b).forEach((q, m) => (salida[q] = suyos[m] ?? null));
  }
  return salida;
}

/** Cuántos latidos del silencio ya sonaron, de 0 a 1, `hace` segundos del juego después de que el colibrí mete el pico. Con cada uno la luz sube. */
function latidosDelSilencio(arco: Parameters<typeof latidosFoco>[0], hace: number): number {
  const real = hace * paceFactor(), horas = latidosFoco(arco);
  return hace <= 0 ? 0 : horas.reduce((a, h) => a + suave((real - h) / 0.2), 0) / horas.length;
}

/* ------------------------------------------------------------------------ los nombres */

/**
 * A quiénes de los que siguen en el árbol se nombra: de a ocho en la brisa, hasta ocho en cada calma y hasta seis durante las
 * ráfagas (cuatro, cuatro y tres en un celular, donde con cinco se pisaban), y al final a las que quedan.
 */
function quienesSeNombran(k: Kit, d: Datos, t: number, fase: string): readonly number[] {
  const chico = k.pantalla().retrato;
  if (fase === "tandas" && d.tTandas) return k.S.batch(d.n, t, d.tTandas[0], d.tTandas[1], undefined, chico ? 4 : 8);
  if (k.coronado) return [];
  if (fase === "calma" || fase === "ola") {
    return enElArbolEn(d, t)
      .map((i) => ({ i, h: hashDe(i, 61) }))
      .sort((a, b) => a.h - b.h || a.i - b.i)
      .slice(0, fase === "calma" ? (chico ? 4 : 8) : chico ? 3 : 6)
      .map((x) => x.i);
  }
  return fase === "quedan" || fase === "colibri" ? nombradasAlFinal(d, t) : [];
}

const fichaDe = (k: Kit, e: Escena, i: number, prioridad: number): { id: number; nombre: string; entero: string; prioridad: number } => ({ id: i, nombre: e.formas.formas[i]?.[2] ?? "", entero: k.nombres[i] ?? "", prioridad });
/** Cuántos nombres de la ronda se leen a la vez, y en un celular. */
const EN_LA_RONDA: readonly [number, number] = [28, 12];

function nombres(k: Kit, d: Datos, e: Escena, g: Geo, t: number, fase: string, pos: ReturnType<typeof dondeEsta>[], quienes: readonly number[], ave: PoseColibri): void {
  const { S } = k;
  const p = k.pantalla();
  // El contador de arriba a la izquierda no se tapa: lleva el total («QUEDAN  18 DE 18») y debajo la fila de marcas.
  const lado = ladoDelContador(p, d.n), reserva = reservaDeMarcas(d.n, S.u(), p.w, lado?.ancho, lado?.filas);
  const contador = { x: 0, y: S.top() - 4 * p.k, width: Math.max(anchoMarcador(textoMarcador(k.txt("marcadorQuedan"), d.n, { de: k.txt("marcadorDe"), cuantos: d.n }), S.u()), reserva.ancho), height: 74 * p.k + reserva.alto + (p.retrato ? 20 * p.k : 0) };
  for (const c of e.chips.values()) c.visible = false;
  if (e.v3 && e.et3) {
    nombresEn3D(k, d, e, t, fase, quienes, ave, contador);
    return;
  }
  S.tags(k.nombres as string[], [...quienes], (i) => {
    const q = pos[i] as ReturnType<typeof dondeEsta>;
    return k.cam.toScreen(q.x, q.y - g.r * 0.9, p.w, p.h);
  }, [contador]);

  /* Los nombres de las que caen y los de la alfombra. */
  let aterrizadas = 0;
  for (let i = 0; i < d.n; i++) if (Number.isFinite(d.tCae[i]) && t >= tPosa(d, i)) aterrizadas++;
  for (let i = 0; i < d.n; i++) {
    if (!Number.isFinite(d.tCae[i]) || t < (d.tCae[i] as number)) continue;
    const q = pos[i] as ReturnType<typeof dondeEsta>;
    const slot = casillaDe(e, i);
    if (t >= tPosa(d, i)) {
      // Sigue en la alfombra mientras no la pise otra: se muestran las últimas que entran en la rejilla.
      if ((e.puesto[i] as number) < aterrizadas - e.rejilla.cap) continue;
      const c = chipDe(k, e, i);
      // Al empezar «quedan» las de la alfombra se oscurecen y se van. Siempre opacas: con alfa era gris sobre gris.
      const f = suave((t - d.tQuedan0) / 0.5);
      c.visible = f <= 0.97;
      c.alpha = 1;
      const gris = Math.round(255 - 95 * f);
      c.tint = (gris << 16) | (gris << 8) | gris;
      c.position.set(slot.x - c.width / 2, slot.y - c.height / 2);
    } else if (d.vuelo[i]) {
      const c = chipDe(k, e, i);
      const s = k.cam.toScreen(q.x, q.y - g.r * 1.1, p.w, p.h);
      // Va con la flor y, al final de la caída, se acomoda en su casilla.
      const m = suave((q.cae - 0.7) / 0.3);
      c.visible = true;
      c.alpha = 1;
      c.position.set(Math.max(4 * p.k, Math.min(p.w - c.width - 4 * p.k, lerp(s.x, slot.x, m) - c.width / 2)), Math.max(S.top() + 2 * p.k, lerp(s.y, slot.y, m) - c.height / 2));
    }
  }
}

/**
 * Con el 3D el kit reparte las fichas sobre cada persona: ninguna tapa una cara, el contador ni al colibrí. Manda quien viene
 * bajando, después quienes siguen en el árbol y después la ronda, primero quien acaba de aterrizar.
 */
function nombresEn3D(k: Kit, d: Datos, e: Escena, t: number, fase: string, quienes: readonly number[], ave: PoseColibri, contador: { x: number; y: number; width: number; height: number }): void {
  const vista = e.v3 as Vista3D<EntradaToborochi>, p = k.pantalla(), finales = fase === "quedan" || fase === "colibri";
  // En un celular los tres de recién se ven siempre. Los de antes, si no le tapan la cara a nadie.
  const siempre = p.retrato ? 3 : 5;
  const fichas = quienes.map((i, m) => fichaDe(k, e, i, fase === "tandas" || (finales && m < siempre) ? PRIORIDAD_SIEMPRE : 1000 - m));
  if (!k.coronado && t < d.tQuedan0 + 0.5) {
    const bajaron = Array.from({ length: d.n }, (_, i) => i).filter((i) => (d.tCae[i] as number) <= t);
    for (const i of bajaron) if (t < tPosa(d, i) && d.vuelo[i]) fichas.push(fichaDe(k, e, i, 2000 - (d.tCae[i] as number)));
    bajaron.filter((i) => t >= tPosa(d, i)).sort((a, b) => tPosa(d, b) - tPosa(d, a) || a - b).slice(0, EN_LA_RONDA[p.retrato ? 1 : 0]).forEach((i, m) => fichas.push(fichaDe(k, e, i, 900 - m)));
  }
  // Lo que ninguna ficha tapa: el contador, el colibrí y la cara de cada persona.
  const FALSA = 100000, cuadro = contador.height / 0.32, tramos = Math.max(1, Math.ceil(contador.width / (0.56 * cuadro * 0.8)));
  // Con el colibrí volando el contador está apagado: su lugar queda libre.
  const fijas: Pantalla3D[] = Array.from({ length: fase === "colibri" ? 0 : tramos }, (_, j) => ({ x: contador.x + ((j + 0.5) * contador.width) / tramos, y: contador.y + 0.02 * cuadro, alto: cuadro }));
  if (ave.visible) {
    const z = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x, s = ave.escala * z, c = k.cam.toScreen(ave.x, ave.y, p.w, p.h);
    for (const lado of [-1, 1]) fijas.push({ x: c.x + lado * 1.1 * s + ave.mira * 0.4 * s, y: c.y - 0.8 * s, alto: 5 * s });
  }
  // A quien está sentado en la copa el nombre le va a los pies, como un cartelito en su flor: arriba taparía la cara del vecino. A
  // quien baja, a la ronda y a las del final, arriba. Las caras van aparte, también la propia.
  const CARA = 200000, alto = e.rejilla.rowH;
  const donde = (cual: number): Pantalla3D | null => {
    if (cual >= CARA) {
      const q = vista.pantallaDe(cual - CARA);
      return q ? { x: q.x, y: q.y + 0.12 * q.alto, alto: 1.1 * q.alto } : null;
    }
    if (cual >= FALSA) return fijas[cual - FALSA] ?? null;
    const q = vista.pantallaDe(cual);
    return q ? { x: q.x, y: Math.max(k.S.top(), q.y) + (!finales && (d.tCae[cual] as number) > t ? 0.62 * q.alto + alto : 0.05 * q.alto), alto: q.alto } : null;
  };
  const caras = (d.n <= 64 ? Array.from({ length: d.n }, (_, i) => i) : quienes).map((i) => CARA + i);
  for (let j = 0; j < fijas.length; j++) caras.push(FALSA + j);
  (e.et3 as Etiquetas3D).poner(fichas, donde, caras);
}
