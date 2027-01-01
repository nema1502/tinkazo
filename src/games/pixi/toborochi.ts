import { Container, Graphics, Sprite } from "pixi.js";
import { musicHold } from "../../music";
import { currentPace, motionReduced, paceFactor } from "../../state";
import { formasDesde, nivelDeTodos, pideCara, type Formas, type Nivel } from "../nombres";
import { INK, anchoMarcador, crearJuego, hashDe, planNombres, textoMarcador, type Caja, type DefJuego, type Kit, type Lanzador, type PlanNombres } from "./kit";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import { PRIORIDAD_SIEMPRE } from "../tres/etiquetas";
import { Etiquetas3D, type QuienEtiqueta } from "../tres/etiquetas-pixi";
import type { Montaje3D, Pantalla3D, Vista3D } from "../tres/tipos";
import { capasDeFlores } from "../tres/toborochi-3d-copa";
import { bajada, entradaVacia, type EntradaToborochi, type FlorE } from "../tres/toborochi-3d-mapa";
import { relatoQueCede } from "../llamas/carrera-relato";
import { cuantosSiguen, despedida, palabraDibujada, sigueEn } from "../vineta/chau";
import type { Vineta } from "../vineta/reglas";
import { relatoConVinetas, type RelatoConVinetas } from "../vineta/relato";
import { crearVineta, type VinetaDibujada } from "../vineta/vista";
import { latidosFoco } from "./foco";
import { anfitrionTinkazo, type Anfitrion } from "./kit/anfitrion";
import { mountPixi } from "./stage";
import { anchoAprox, caraDe, carasACuidar, cajasDelContador, casilla, conMarcador, enCaras, enElPiso, geoDe, nombresALosPies, puntoDe, ramitaDe, rejillaDe, rondaDe, tamanoDelAve, type Geo, type Lugar, type LugarEnLaRonda, type Rejilla } from "./toborochi-arbol";
import { poseColibri, type PoseColibri } from "./toborochi-colibri";
import { T_QUEDAN, apartadoEn, bajaEn, cajaDeFinalista, crecenEn, enElArbolEn, esquivanAlColibri, conInicialAlFinal, faseDe, festejanEn, fichasDelFinal, frenteEn, halladasEn, hiloEn, luzDelArbol, nombradasAlFinal, nubladoEn, planEnPlano, planToborochi, quedanEnOrden, subeEn, tPosa, tiembla, vientoEn, type Datos } from "./toborochi-plan";
import { carrilesDe, lugarDeQuienNoSalio, lugaresEnLaRonda } from "./toborochi-bajada";
import { personas } from "./toborochi-personas";
import { aguantanEn, seLeenLosDeArriba, seNombran, seVanEn, sueltaEn } from "./toborochi-salida";
import { TEXTOS } from "./toborochi-textos";
import { lugarEnElToborochi, vinetasDelToborochi } from "./toborochi-vineta";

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
  /** Y el de quien llegó al final y no salió. Vacío hasta el golpe. */
  alFinal: { x: number; y: number }[];
  /** A quiénes de la ronda el nombre les va a los pies. */
  aLosPies: boolean[];
  /** En qué carril baja cada quien, para no cruzarse en el aire. */
  carril: number[];
  /** Ya sonaron los frutos que se abren. */
  sonoFiesta: boolean;
  /** Con el 3D, los nombres los reparte el kit (que no se pisen ni tapen la cara de otra persona). */
  et3: Etiquetas3D | null;
  /** La hora del último reparto de nombres del 3D. */
  tFichas: number;
  /** Si en un celular los nombres del final van con la inicial del apellido (`conInicialAlFinal`). Null hasta que haga falta saberlo. */
  conInicial: boolean | null;
  /** La viñeta de quien queda colgando de un hilo, si entra en esta pantalla, y cómo se guarda la caja del relator por ella. */
  vineta: { dibujo: VinetaDibujada; capa: Container; cuales: readonly Vineta[]; estira: number; entra: boolean; relato: RelatoConVinetas; guardar(reloj: number | null): void } | null;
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

/** La rama seca donde espera el colibrí, con su horqueta: la misma del 3D, para que no quede posado en el aire. */
function pintarRamita(raiz: Container, g: Geo, dark: boolean): void {
  const { x, y, s } = ramitaDe(g), pisa = y + 0.62 * s;
  const rama = new Graphics().moveTo(g.cx + g.troncoAncho * 0.3, pisa + g.troncoAncho * 0.12).lineTo(x + 1.5 * s, pisa - 0.12 * s).moveTo(x - 0.9 * s, pisa + 0.05 * s).lineTo(x + 0.5 * s, pisa - 1.1 * s);
  raiz.addChild(rama.stroke({ width: Math.max(2, 0.22 * s), color: dark ? 0x586848 : 0x728a5c, cap: "round", join: "round" }));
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

/** Lo que mide en el pasto una flor sin su persona, contra lo que medía en la copa. */
const FLOR_TENDIDA = 0.78;

/** Dónde está la flor `i` en el segundo `t`, ya doblada por el viento. */
function dondeEsta(d: Datos, g: Geo, i: number, t: number, w: number, destino: { x: number; y: number }, enElPasto: number): { x: number; y: number; ox: number; oy: number; rot: number; escala: number; suelo: boolean; cae: number; cuelga: number } {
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
  return { x: xf, y: yf, ox: x, oy: y, rot: Math.sin(f * 6 + i) * 0.5 * (1 - f), escala: lerp(1, enElPasto, f), suelo: f >= 1, cae: f, cuelga: 0 };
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

/* ------------------------------------------------------------- los nombres */

/** Dónde llega la persona `i`: a su lugar en la ronda. En el 2D, su flor queda tendida debajo de su casilla. */
/** Cuánto después del golpe se suelta quien llegó al final y no salió, y cuánto tarda en bajar. */
const ESPERA_LA_FLOR = 0.05, BAJA_DEL_FINAL = 1.15;
function destinoDe(e: Escena, d: Datos, g: Geo, i: number): { x: number; y: number } {
  const suyo = e.v3 ? (e.alFinal[i] ?? e.ronda[i]) : null;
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
  plan: tres ? planToborochi : planEnPlano,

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
      v3: null, entrada3: null, ronda: [], alFinal: [], aLosPies: [], carril: [], sonoFiesta: previa?.sonoFiesta ?? false, et3: null, tFichas: 0, conInicial: null, vineta: previa?.vineta ?? null,
    };
    esc.ramaFin = Array.from({ length: d.dis.ramas }, (_, r) => Math.max(...d.lugar.map((l, i) => (l.rama === r ? (d.tCae[i] as number) : -Infinity))));
    pintarSuelo(esc, S.dark);
    pintarTronco(raiz, g, S.dark);
    pintarRamita(raiz, g, S.dark);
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
    if (esc.entrada3) esc.entrada3.quedan = quedanEnOrden(d);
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
    esc.carril = v3 ? carrilesDe(d, g, esc.ronda, capasDeFlores(d.lugar, g)) : [];
    esc.aLosPies = nombresALosPies(esc.ronda);
    S.hud.addChild(esc.capaChips);
    // Los nombres de las que caen se arman ahora y no a mitad del show: nada se crea por cuadro y la misma ronda dibuja lo mismo.
    if (esc.et3) esc.et3.poner(orden.map((i) => fichaDe(k, esc, i, 0)), () => ({ x: p.w / 2, y: p.h / 2, alto: 10 }));
    if (esc.et3 && p.retrato && d.arriba.length > 2) for (const i of d.arriba) esc.et3.ancho(fichaApretada(k, d, esc, i));
    else for (const i of orden) chipDe(k, esc, i).visible = false;
    esc.vineta ??= laVineta(k, d);
    if (esc.vineta) {
      S.hud.addChild(esc.vineta.capa);
      const contador = anchoMarcador(textoMarcador(k.txt("marcadorQuedan"), d.n, { de: k.txt("marcadorDe"), cuantos: d.n }), S.u());
      const { cuales, estira } = esc.vineta, cuando = { desde: (cuales[0] as Vineta).abre / estira, hasta: (cuales.at(-1) as Vineta).cierra / estira };
      const lugar = lugarEnElToborochi(d, cuando, g, p, contador, k.letra("nombre"));
      esc.vineta.entra = lugar !== null;
      esc.vineta.dibujo.medir(lugar, p);
    }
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
    const crece = crecenEn(d, g, t), festejan = e.v3 ? festejanEn(d, g, tau) : 1, nombradas = quienesSeNombran(k, d, t, fase);
    const pos = new Array<ReturnType<typeof dondeEsta>>(d.n);
    // En el pasto cada quien mide lo que le deja la ronda. En el 2D lo que queda tendido es la flor sola, y va a su tamaño de siempre.
    const enElPasto = e.v3 ? enElPiso(g, d.n - d.arriba.length) : FLOR_TENDIDA;
    for (let i = 0; i < d.n; i++) {
      const q = dondeEsta(d, g, i, t, w, destinoDe(e, d, g, i), enElPasto);
      // En el dibujo plano no hay quien cuelgue: la flor baja lo suyo y se ve que se soltó. En el 3D cuelga la persona.
      if (!e.v3) q.y += hiloEn(d, i, t) * g.r * 1.2;
      // Desde «quedan dos» las que siguen crecen y se hacen lugar, todas lo mismo.
      const dx = apartadoEn(d, g, i, t), dy = subeEn(d, g, i, t);
      q.x += dx;
      q.y += dy;
      q.ox += dx;
      q.oy += dy;
      if (q.cae <= 0) q.escala *= crece * festejan;
      // Con el golpe, quien llegó al final y no salió baja en su flor a la ronda, con los demás: arriba quedaba cortado por el borde.
      if (e.v3 && tau > ESPERA_LA_FLOR && !Number.isFinite(d.tCae[i]) && !d.ganan.includes(i)) {
        const suyo = (e.alFinal[i] ??= lugarDeQuienNoSalio(d, g, i)), f = c01((tau - ESPERA_LA_FLOR) / BAJA_DEL_FINAL);
        Object.assign(q, { x: lerp(q.x, suyo.x, f), y: lerp(q.y, suyo.y, bajada(f)), cae: f, suelo: f >= 1, cuelga: 0, escala: lerp(q.escala, enElPasto, f) });
      }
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
        o.suelta = q.cae > 0 ? 0 : sueltaEn(d, i, t);
        o.solto = t >= (d.tCae[i] as number) ? t - (d.tCae[i] as number) : -1;
        o.saluda = fase === "tandas" && nombradas.includes(i) ? 1 : Math.max(0, o.saluda - 0.08);
        const suyo = q.cae > 0 ? destinoDe(e, d, g, i) : null;
        o.px = suyo?.x ?? 0;
        o.py = suyo?.y ?? 0;
        o.carril = e.carril[i] ?? 0;
        o.hace = !q.suelo ? 0 : Number.isFinite(d.tCae[i]) ? t - tPosa(d, i) : tau - ESPERA_LA_FLOR - BAJA_DEL_FINAL;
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
      if (e.vineta) en.vineta = { marcos: e.vineta.dibujo.marcos(t * e.vineta.estira), preparar: t * e.vineta.estira < (e.vineta.cuales[0]?.abre ?? 0) };
      e.v3.frame(en);
    }
    if (e.vineta) {
      const reloj = t * e.vineta.estira;
      e.vineta.dibujo.cuadro(reloj, e.v3?.vinetas?.() ?? SIN_VIVAS, (i) => {
        const c = e.v3?.pantallaDe(i);
        return c ? { x: c.x, y: c.y + 0.4 * c.alto } : null;
      });
      // Desde la corona la caja es la de siempre.
      e.vineta.guardar(k.coronado ? null : reloj);
    }
    nombres(k, d, e, g, t, fase, pos, nombradas, pc);
  },

  // Mientras se ve de cerca a quien cuelga de su hilo, o si está por verse, el relator no nombra a otra persona.
  calla: (_k, _plan, e, quien, t) => e.vineta?.relato.calla(quien, t * e.vineta.estira) === true,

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
      // En un celular parado va a los pies.
      if (p.retrato) duras.push({ x: flor.x, y: flor.y + flor.h * 0.8, w: flor.w, h: 2.4 * ave * zc });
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

const SIN_VIVAS: ReadonlySet<string> = new Set();
/** La viñeta de esta ronda, o null si nadie queda colgando. */
function laVineta(k: Kit, d: Datos): Escena["vineta"] {
  const estira = paceFactor(), cuales = vinetasDelToborochi(d, currentPace(), estira);
  if (!cuales.length) return null;
  const capa = new Container(), corto = planNombres(k.nombres as string[]).formas, nombre = (i: number): string => corto[i]?.[2] ?? k.nombres[i] ?? "", pasos = cuales.flatMap((v) => v.pasos);
  const dibujo = crearVineta(capa, cuales, {
    texto: (s, estilo) => k.S.text(s, estilo), cara: (i) => k.figura(i), nombre,
    despide: (paso) => despedida(k.idioma, { quien: paso.quien, lista: k.nombres, premios: k.ganadores.length, sigue: sigueEn(pasos, paso.t) }),
    palabra: (clave) => palabraDibujada(clave, k.idioma), siguen: () => cuantosSiguen(d.n, k.idioma), fondo: k.S.dark ? 0x6b3b78 : 0xc2e2f5,
    letraMinima: () => k.letra("nombre"), quieto: motionReduced(),
  });
  const caja = document.querySelector<HTMLElement>(".commentary"), ceder = relatoQueCede(caja);
  k.S.onCleanup(() => ceder(false));
  const suya: NonNullable<Escena["vineta"]> = { dibujo, capa, cuales, estira, entra: false, relato: relatoConVinetas(() => (suya.entra ? cuales : [])),
    guardar: (reloj) => ceder(reloj !== null && !suya.relato.seVe(reloj, caja?.textContent ?? "")) };
  return suya;
}

/** Arriba de la escena, debajo de la barra: donde la palabra de la sala no tapa a las finalistas. */
const arribaDeLaEscena = (k: Kit): number => {
  const p = k.pantalla();
  return p.top + (p.bottom - p.top) * 0.16;
};

export const toborochiPixi = crearJuego<Datos, Escena>(definicion());

/** El mismo juego con el 3D debajo: lo lanza `src/games/tres/toborochi-3d.ts`. */
const anfitrion3D: Anfitrion = { ...anfitrionTinkazo, montar: (baliza, listo, alSaltar, o) => mountPixi(baliza, listo, alSaltar, { music: o.musica, transparente: true }) };
export const toborochiPixi3D = (tres: Montaje3D<EntradaToborochi>): Lanzador => crearJuego<Datos, Escena>(definicion(tres), anfitrion3D);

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

const fichaDe = (k: Kit, e: Escena, i: number, prioridad: number): QuienEtiqueta => ({ id: i, nombre: e.formas.formas[i]?.[2] ?? "", entero: k.nombres[i] ?? "", prioridad });
/**
 * La de una de las del final en un celular parado con varias: sin la cara al lado, que la persona está justo debajo, y con la inicial del
 * apellido si los nombres no entran a lo ancho. Todas igual.
 */
function fichaApretada(k: Kit, d: Datos, e: Escena, i: number): QuienEtiqueta {
  const p = k.pantalla(), una = (q: number, nivel: 1 | 2): QuienEtiqueta => ({ id: q, nombre: e.formas.formas[q]?.[nivel] ?? "", entero: k.nombres[q] ?? "", sinCara: true });
  e.conInicial ??= conInicialAlFinal(d, e.g, (q) => (e.et3 as Etiquetas3D).ancho(una(q, 2)), p.w - 18 * p.k);
  return una(i, e.conInicial ? 1 : 2);
}
/** El color de la ficha de quien ya bajó: un rosa apagado, porque ya no juega. La de quien sigue en el árbol va clara. */
const EN_EL_PASTO = 0xb79aab;
/** Cuántos nombres de la ronda se leen a la vez, y en un celular. */
const EN_LA_RONDA: readonly [number, number] = [28, 12];

function nombres(k: Kit, d: Datos, e: Escena, g: Geo, t: number, fase: string, pos: ReturnType<typeof dondeEsta>[], quienes: readonly number[], ave: PoseColibri): void {
  const { S } = k;
  const p = k.pantalla();
  // El contador de arriba a la izquierda no se tapa: lleva el total («QUEDAN  18 DE 18») y debajo la fila de marcas.
  const contador = cajasDelContador(p, d.n, anchoMarcador(textoMarcador(k.txt("marcadorQuedan"), d.n, { de: k.txt("marcadorDe"), cuantos: d.n }), S.u()));
  for (const c of e.chips.values()) c.visible = false;
  if (e.v3 && e.et3) {
    nombresEn3D(k, d, e, t, fase, quienes, ave, contador);
    return;
  }
  S.tags(k.nombres as string[], [...quienes], (i) => {
    const q = pos[i] as ReturnType<typeof dondeEsta>;
    return k.cam.toScreen(q.x, q.y - g.r * 0.9, p.w, p.h);
  }, contador.map((c) => ({ x: c.x, y: c.y, width: c.w, height: c.h })));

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
 * bajando, después quienes siguen en el árbol y después la ronda, primero quien acaba de aterrizar. En la ronda el nombre va pegado a
 * su dueña, arriba o a los pies (`nombresALosPies`): corrido, se apilaba con otros y no se sabía de quién era.
 */
function nombresEn3D(k: Kit, d: Datos, e: Escena, t: number, fase: string, quienes: readonly number[], ave: PoseColibri, contador: readonly Caja[]): void {
  const vista = e.v3 as Vista3D<EntradaToborochi>, p = k.pantalla(), finales = fase === "quedan" || fase === "colibri";
  const delFinal = finales ? fichasDelFinal(quienes.length, d.arriba.length, p.retrato, halladasEn(d, t).length) : [], apretadas = finales && p.retrato && d.arriba.length > 1;
  // Las que no se ven siempre van pegadas a su dueña, o no van: corridas quedaban al lado de otra.
  // Mientras a alguien se le afloja la flor, el nombre que se lee es el suyo y no el de quien sigue arriba.
  const seVan = k.coronado ? [] : seVanEn(d, t), aguantan = k.coronado || finales ? [] : aguantanEn(d, t).filter((i) => !seVan.includes(i)), arriba = (!seLeenLosDeArriba(d, t) || aguantan.length) && !finales ? [] : quienes, siempre = seNombran(d.n, p.retrato);
  const fichas = arriba.map((i, m): QuienEtiqueta => (fase === "tandas" ? fichaDe(k, e, i, PRIORIDAD_SIEMPRE) : { ...fichaDe(k, e, i, 1000 - m), pegada: "aca", ...(apretadas ? fichaApretada(k, d, e, i) : {}), ...delFinal[m] }));
  if (!k.coronado && t < d.tQuedan0 + 0.5) {
    const bajaron = Array.from({ length: d.n }, (_, i) => i).filter((i) => (d.tCae[i] as number) <= t);
    // Desde que se le afloja la flor hasta que pisa el pasto. Los primeros se leen siempre, y con muchos a la vez, los demás donde entren.
    seVan.filter((i) => t < tPosa(d, i)).forEach((i, m) => {
      if (m < siempre) fichas.push({ ...fichaDe(k, e, i, PRIORIDAD_SIEMPRE + siempre - m), pegada: "piernas" });
      else if (d.vuelo[i]) fichas.push({ ...fichaDe(k, e, i, 2000 - m), pegada: "aca" });
    });
    aguantan.forEach((i, m) => fichas.push({ ...fichaDe(k, e, i, PRIORIDAD_SIEMPRE - m), pegada: "piernas" }));
    bajaron.filter((i) => t >= tPosa(d, i)).sort((a, b) => tPosa(d, b) - tPosa(d, a) || a - b).slice(0, EN_LA_RONDA[p.retrato ? 1 : 0]).forEach((i, m) => fichas.push({ ...fichaDe(k, e, i, 900 - m), pegada: e.aLosPies[i] ? "abajo" : "arriba", tinte: EN_EL_PASTO }));
  }
  // Lo que ninguna ficha tapa: el contador, el colibrí y la cara de cada persona.
  const FALSA = 100000;
  // Con el colibrí volando el contador está apagado: su lugar queda libre.
  const fijas: Pantalla3D[] = fase === "colibri" ? [] : contador.flatMap(enCaras);
  if (ave.visible && (!finales || esquivanAlColibri(d.arriba.length, p.retrato))) {
    const z = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x, s = ave.escala * z, c = k.cam.toScreen(ave.x, ave.y, p.w, p.h);
    for (const lado of [-1, 1]) fijas.push({ x: c.x + lado * 1.1 * s + ave.mira * 0.4 * s, y: c.y - 0.8 * s, alto: 5 * s });
  }
  // A quien está sentado en la copa el nombre le va a los pies, como un cartelito en su flor: arriba taparía la cara del vecino. A
  // quien baja, a la ronda y a las del final, arriba. Las caras van aparte, también la propia.
  // A quien se le afloja la flor, igual que al bajar: arriba, a los pies o sobre las piernas, y así su nombre no pega un salto al soltarse.
  const CARA = 200000, alto = e.rejilla.rowH, sentada = (i: number): boolean => !finales && (d.tCae[i] as number) > t && !seVan.includes(i) && !aguantan.includes(i);
  const donde = (cual: number): Pantalla3D | null => {
    if (cual >= CARA) {
      const i = cual - CARA, q = vista.pantallaDe(i);
      return q && caraDe(q, (d.tPremio[i] as number) <= t ? "gano" : (d.tCae[i] as number) <= t && t < tPosa(d, i) ? "baja" : "quieta");
    }
    if (cual >= FALSA) return fijas[cual - FALSA] ?? null;
    const q = vista.pantallaDe(cual);
    return q ? { x: q.x, y: Math.max(k.S.top(), q.y) + (sentada(cual) ? 0.62 * q.alto + alto : 0.05 * q.alto), alto: q.alto } : null;
  };
  const vineta = e.vineta?.dibujo.caja();
  const caras = carasACuidar(d.n, quienes, finales).map((i) => CARA + i);
  for (let j = 0; j < fijas.length; j++) caras.push(FALSA + j);
  const et3 = e.et3 as Etiquetas3D;
  if (Math.abs(t - e.tFichas) > 0.5) et3.olvidar();
  e.tFichas = t;
  et3.poner(fichas, donde, caras, t, (cual) => (cual >= CARA ? cual - CARA : undefined), vineta ? [vineta] : []);
}
