import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Euler,
  ExtrudeGeometry, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, Vector3, type BufferAttribute, type Material,
} from "three";
import { BAJA_CON_GORRO, GORRO_DEL_CUBO, adornosDelAro, colorDeLuz, estrella, foquitoTapado } from "../navidad";
import { avatarColor, drawAvatar } from "../../avatar";
import { caraDelShow } from "../cara";
import { caraDeRespaldo } from "../cara-de-respaldo";
import { aplicarPose, escala3D, perfil, type Pose3D } from "./camara";
import { Rafagas } from "./escena";
import { hash, sinAzarDeTres } from "./ids";
import { entornoDelEquipo3D, nivelInicial3D } from "./calidad";
import { definir3D, type Motor3D } from "./motor";
import type { EntradaBase, Lanzador, OpcionesVista, Vista3D } from "./tipos";
import { COMPLETO, T_BRAKE, T_CROWN, T_HOLD, T_LOCK, T_WIND, type TiemposGiro } from "../pixi/wheel-beats";
import { T_TINC, apagon, ciudad, type HorasDelFinal } from "../pixi/wheel-historia";
import { ruedaDe, unidadDe } from "../pixi/wheel-lugares";
import { primeraVisita } from "../pixi/wheel-luz";
import { dibujadoSeLee, type NombreDibujado } from "../pixi/letra";
import type { ConFiesta } from "./fiesta";
import { adelantarRuleta, usarLoAdelantado } from "./wheel-3d-antes";
import { armarGente, geoFoquito, type ConPremio, type Gente } from "./wheel-3d-gente";
import { armarKermes, type Kermes } from "./wheel-3d-kermes";
import { FAROL_DE_MAS, claveDelPlano, enFarolDeMas, pisoDe, planoDe, quienesSeVen, tribunaPara } from "./wheel-3d-plano";
import { prendido } from "./wheel-3d-ola";
import { Taller, lugar, texturaAro, texturaBrillo, texturaMadera, vetas, type Punto } from "./wheel-3d-taller";

/**
 * La ruleta en 3D (`?motor=3d`). Dibuja lo que `pixi/wheel.ts` ya decidió: el ángulo de la rueda, cómo se dobla la
 * paleta, cuántos foquitos hay prendidos, qué gajos ganaron. No calcula nada del juego (src/games/tres/README.md).
 *
 * La historia: la feria está por empezar y la ciudad sigue a oscuras. ¿Quién prende las luces? De la flecha de una rueda de madera sale
 * una luz que visita a toda la gente de la lista (`wheel-3d-gente.ts`), y donde se queda, esa persona le da un tinkazo a su foquito y
 * una ola prende la ciudad entera, de la feria a los cerros (`wheel-3d-kermes.ts`). Las horas están en `wheel-historia.ts`, y a quién
 * ilumina, en `wheel-luz.ts`: sale solo de por dónde va la rueda. Todo lo que se arma está medido en radios de la
 * rueda (la rueda mide 1 y vive en el origen del mundo 2D, igual que en `wheel.ts`): un grupo lo lleva a la escala de la
 * pantalla (`mapa.s * R`), y lo único que se rearma es el lugar, si la pantalla cambia de forma. Lo único que depende del 2D de verdad es la
 * textura del disco (los colores y los nombres de los gajos) y el ángulo.
 *
 * La cámara es la del director del 2D (el mismo punto, el mismo acercamiento, el mismo sacudón) más dos cosas que son
 * solo de la hora del juego y nunca de quién gana: entra girada diez grados y los deshace en 1,2 s, y sube hasta doce
 * grados sobre la flecha mientras la rueda frena, para ver los pernos pasar contra la paleta. Con el tinkazo se abre alzada ocho
 * grados, para que se vea prenderse la ciudad, y en el golpe vuelve a mirar de frente. El horizonte va siempre derecho.
 *
 * Con quienes ya ganaron en la rueda (un Siguiente premio) o con varios premios en un solo show (la cadena de giros), el
 * 2D le pasa cómo dejó cada gajo (apagado, o afuera en la marca de su premio) y qué medallas se ven (`marcas`): el 3D
 * pinta los gajos uno por uno con ese brillo y esa salida, y pone las medallas con su número, sin nombrar a nadie.
 *
 * Los nombres van pintados en el disco: el estadio no los ve. Por eso la vista los mide con la proyección de verdad de
 * cada gajo (`medirNombres`) y se los da al estadio (`nombresLegibles`), que los cuenta como a los textos del 2D.
 *
 * Las caras también van pintadas en el disco, con los nombres: sin mallas ni dibujos de más, giran, se apagan y salen con
 * su gajo. El 2D dice de quién es (`GajoEntrada.cara`). No cuentan como nombre leído, igual que en el 2D: la cara dice cuál
 * gajo es el tuyo, y el nombre se lee en la lista de al lado de la rueda o en la placa.
 */

/* ===================================================================== lo que el 2D le pasa */

/**
 * Un gajo: el color que le toca y el nombre escrito (vacío si no lleva, con más de veinticuatro personas). `cara`: de quién es
 * la cara del gajo, con su nombre entero. Va sola donde el nombre no entra, o al lado del nombre de dos que se leerían igual.
 */
export interface GajoEntrada {
  color: number;
  nombre: string;
  cara?: string;
  /** Con más de veinticuatro personas, las primeras del grupo de este gajo: sus caras van una arriba de la otra. */
  caras?: readonly string[];
}

export interface EntradaRueda extends EntradaBase {
  navidad?: boolean;
  /** La lista entera, para la gente que mira la rueda. Sin decirlo, no hay nadie. */
  gente?: readonly string[];
  /** Cuánta gente se ve como mucho. Sin decirlo, la que entra. */
  topeGente?: number;
  /** Hasta dónde llega lo libre abajo, en píxeles: el borde de la caja del relator. */
  abajo?: number;
  /** Los gajos que anduvo la rueda desde que arrancó, y a cuántos va por segundo real. Sin decirlo, la rueda está quieta. */
  recorrido?: number;
  real?: number;
  /** A cuántos gajos de la flecha de arriba señala cada una de las demás, con varios premios. */
  flechas?: readonly number[];
  /** Cuándo es cada tinkazo y cuándo sale el cartel. Sin decirlo, las horas de un premio. */
  horas?: HorasDelFinal;
  /** Quiénes ganan y cuándo es el tinkazo de cada uno, solo desde que la rueda se trabó: antes de eso, `null`. */
  premiados?: readonly ConPremio[] | null;
  /** Quienes ya ganaron antes de este show. */
  yaGanaron?: ReadonlySet<number>;
  /** La escena en reposo de la herramienta: la feria encendida, sin sorteo. */
  enPaz?: boolean;
  /** Dónde queda el centro de la rueda en la pantalla con la cámara en reposo, en píxeles. Sin decirlo, en el medio. */
  centro?: { readonly x: number; readonly y: number };
  /** El radio de la rueda en píxeles del mundo 2D. */
  R: number;
  /** Cambia cada vez que el 2D rearma los gajos (otro tamaño de pantalla): la textura del disco se vuelve a pintar. */
  version: number;
  gajos: readonly GajoEntrada[];
  /** El tamaño de la letra de los gajos, en píxeles del mundo 2D. */
  letra: number;
  /** `wheel.rotation`: el ángulo de la rueda en radianes (positivo gira a la derecha en la pantalla). */
  angulo: number;
  /** Gajos por segundo. */
  velocidad: number;
  /** El ángulo de la paleta (`flapA`) y cuánto crece en la traba (`1 + (flash + bump) * 2.5`). */
  paleta: number;
  golpePaleta: number;
  /** El giro del cubo (`hub.rotation`). */
  cubo: number;
  /** Cuántos foquitos hay (de 0 a 64) y si brillan: se prenden todos juntos con quien gana. */
  foquitos: number;
  encendidos: boolean;
  /** Los gajos que ganaron, solo desde el golpe: antes de eso, `null` (el 3D no sabe quién gana). */
  ganan: readonly number[] | null;
  /**
   * Con quienes ya ganaron en la rueda o con la cadena de giros: cómo dejó el 2D cada gajo y qué medallas se ven en
   * este cuadro. Sin marcas, `null` o ausente, y el disco va entero como siempre.
   */
  marcas?: MarcasEntrada | null;
  /** El giro en curso, en su propio reloj (la cadena tiene varios). Sin esto, el primero y la hora del show. */
  giro?: GiroEntrada;
  /** Cuándo sale el cartel, en la hora del show. Sin esto, `T_CROWN`. Con la cadena, al final del último giro. */
  tCorona?: number;
  /** Lo del 2D que tapa la rueda en la pantalla en este cuadro (la placa del nombre), en píxeles de pantalla. */
  tapas?: readonly Caja[];
}

/** Lo que hace falta para armar el lugar, antes de que el juego tenga un cuadro. */
export type LoQueSeArma = Pick<EntradaRueda, "w" | "h" | "R" | "centro" | "abajo" | "gente" | "topeGente" | "navidad" | "version" | "gajos" | "letra" | "u">;

/** Una caja en la pantalla, en píxeles. */
export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Cómo dejó el 2D un gajo: cuánto salió de la rueda (de 0 a 1) y su opacidad (0,45 si ya ganó quien lo tiene). */
export interface GajoMarcado {
  afuera: number;
  alfa: number;
}

/** Una medalla que se ve, como la puso el 2D: en píxeles del disco del 2D, sin girar con la rueda. */
export interface MedallaEntrada {
  x: number;
  y: number;
  /** El giro de la medalla en el disco del 2D (las cintas apuntan al centro). */
  rot: number;
  /** Su radio, en píxeles del 2D. */
  r: number;
  numero: number;
  /** El rebote con que sale (1, quieta). */
  escala: number;
  /** La del premio que acaba de salir va encima de la flecha. */
  encima: boolean;
}

export interface MarcasEntrada {
  gajos: readonly GajoMarcado[];
  medallas: readonly MedallaEntrada[];
}

/** Los tramos de un giro que miran la cámara y las astillas (los de `wheel-beats.ts`). */
export type TramosGiro = Pick<TiemposGiro, "wind" | "brake" | "creep" | "hold" | "lock" | "marca">;

/** El giro: su hora y sus tramos. */
export interface GiroEntrada {
  hora: number;
  tramos: TramosGiro;
}

/** La vista de la ruleta en 3D, con la medida de los nombres que el estadio no ve. */
export interface VistaRueda3D extends Vista3D<EntradaRueda>, ConFiesta {
  /**
   * Arma la plaza, el disco y la gente antes del primer cuadro, de a partes y dejando respirar a la página. `e` es la pantalla y la lista con que va
   * a empezar. Lo que falte, o lo que haya cambiado, lo completa `frame`: nunca hace falta llamarla.
   */
  preparar?(e: LoQueSeArma): Promise<void>;
  /** Los nombres del disco que se leen en el último cuadro dibujado, medidos con la proyección de cada gajo. */
  nombresLegibles(): NombreDibujado[];
  /** El gajo `seg` con la flecha, en el mundo del director: lo que encuadra la cámara en la pantalla baja apaisada. */
  cuerpoDelGanador(e: EntradaRueda, seg: number): Caja | null;
  /**
   * La caja en la pantalla del gajo `seg` con la flecha, como los va a dibujar el cuadro de `e`, sin dibujar: el 2D despeja
   * con esto (`S.despejarGanador`) y recién después dibuja.
   */
  cajaParaDespejar(e: EntradaRueda, seg: number): Caja | null;
  /** Lo mismo con quien gana y su foquito en alto, si está en las gradas. */
  cajaDeLaPersona(e: EntradaRueda, persona: number): Caja | null;
}

/** El montaje de la ruleta en 3D: como `Montaje3D`, con la vista de arriba. */
export type MontajeRueda3D = (lienzoPixi: HTMLCanvasElement, o: OpcionesVista & { readonly cara?: CaraDelGajo | undefined }) => VistaRueda3D | null;
/** La cara de alguien en ese lienzo, para la rueda en vivo de la herramienta: ahí no hay un show que la dé. `null` si no la tiene hecha. */
export type CaraDelGajo = (nombre: string, lado: number, en: HTMLCanvasElement) => HTMLCanvasElement | null;

/* ===================================================================== las cuentas (puras, se prueban en Node) */

const GRAD = Math.PI / 180;
/** El radio de los gajos, en radios de la rueda (el aro empieza en 0,88). */
export const RADIO_GAJOS = 0.86;
/** El campo de visión de la lente larga. */
export const FOV_RUEDA = 36 * GRAD;

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};

/**
 * Cómo está girada y alzada la cámara en la hora `t`. Solo depende de la hora: nunca de quién gana, así hasta el golpe
 * la cámara es la misma con cualquier ganador.
 *
 * - `az`: entra girada diez grados hacia la izquierda y los deshace en 1,2 s (se ve el canto de la rueda).
 * - `el`: seis grados de altura (el horizonte cae en el tercio de arriba); mientras frena sube hasta doce, con el tinkazo se abre a
 *   ocho, para que se vea prenderse la ciudad, y en el golpe vuelve a mirar de frente.
 *
 * `giro`: la hora y los tramos del giro. Sin él, el de siempre en la hora del show. `horas`: las del final, si hay varios premios.
 */
export function anguloCamara(t: number, giro: GiroEntrada = { hora: t, tramos: COMPLETO }, horas?: HorasDelFinal): { az: number; el: number } {
  const az = -10 * GRAD * (1 - liso(t / T_WIND));
  const ti = giro.tramos;
  const h = giro.hora;
  const tension = liso((h - ti.brake) / (ti.hold - ti.brake));
  const suba = (6 + 6 * tension) * GRAD, abre = liso((h - (horas?.tinkazos[0] ?? T_TINC)) / 0.4);
  const el = suba + (8 * GRAD - suba) * abre;
  return { az, el: el + (4 * GRAD - el) * liso((h - (horas?.corona ?? ti.marca)) / 0.6) };
}

/** Del mundo 2D (píxeles, y hacia abajo) al 3D de la rueda (unidades, y hacia arriba, sobre el plano de la rueda). */
export const aMundoRueda = (x: number, y: number, s: number): [number, number, number] => [x * s, -y * s, 0];

/**
 * La cámara 3D a partir de la del director del 2D: mira el mismo punto de la rueda (el sacudón se copia como un
 * corrimiento, no como un temblor aparte) y está a la distancia en que el alto que se ve en el plano de la rueda es el
 * mismo que veía el 2D con ese acercamiento. Con `az` y `el` en cero, un punto del 2D cae en el 3D en el mismo píxel.
 */
export function poseRueda(e: EntradaBase, s: number, az: number, el: number): Pose3D {
  const zoom = Math.max(0.05, e.cam.zoom || 1);
  const cx = e.cam.x - (e.cam.sacudonX || 0) / zoom;
  const cy = e.cam.y - (e.cam.sacudonY || 0) / zoom;
  const mira = aMundoRueda(cx, cy, s);
  const dist = ((e.h / zoom) * s) / (2 * Math.tan(FOV_RUEDA / 2));
  const ce = Math.cos(el);
  return {
    pos: [mira[0] + dist * Math.sin(az) * ce, mira[1] + dist * Math.sin(el), mira[2] + dist * Math.cos(az) * ce],
    mira,
    fov: FOV_RUEDA,
    // El horizonte va siempre derecho: la inclinación del director no pasa al lugar.
    giro: 0,
  };
}

/** Cuánto gira el disco en el 3D: el 2D gira a la derecha de la pantalla (y hacia abajo), el 3D hacia arriba. */
export const rotacionDisco = (angulo: number): number => -angulo;

/**
 * Qué gajo está bajo la flecha, mirando la rotación del disco en el 3D. La flecha está arriba (a 90 grados del eje x en
 * el 3D); el gajo `j` abarca, sin girar, de `90 - (j + 1) * A` a `90 - j * A` grados. Tiene que dar lo mismo que
 * `segUnder` de `pixi/wheel.ts`.
 */
export function gajoBajoLaFlecha3D(rotZ: number, segs: number): number {
  const A = (Math.PI * 2) / segs;
  const local = Math.PI / 2 - rotZ;
  const k = Math.floor((Math.PI / 2 - local) / A);
  return ((k % segs) + segs) % segs;
}

/** Cuánto sale la escena de golpe de la corona, de 0 a 1 (los gajos se adelantan y los demás se apagan). */
export const corona = (t: number, tc: number = T_CROWN): number => Math.max(0, Math.min(1, (t - tc) * 2));

/* ===================================================================== lo que se dibuja */

/** Cuánto se trabaja seguido mientras se arma, en milisegundos: así la tarjeta del juego se sigue moviendo. */
const UN_CUADRO = 12;
const NADIE: ReadonlySet<number> = new Set();
const TAU = Math.PI * 2;
const INK = 0x191919;
const CREAM = 0xf6efe2;
const YELLOW = 0xffc629;
const FUENTE = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const css = (c: number): string => `#${c.toString(16).padStart(6, "0")}`;
/** Un punto del disco: el ángulo del 2D (a la derecha, y hacia abajo, desde el eje x) a coordenadas 3D (y hacia arriba). */
const en3D = (a: number, r: number): [number, number] => [Math.cos(a) * r, -Math.sin(a) * r];

const mezcla = (a: number, b: number, k: number): number => new Color(a).lerp(new Color(b), k).getHex();

/* ===================================================================== los nombres y las marcas (puras, se prueban en Node) */

/**
 * Cuánto más grande pinta el 3D la letra de los nombres que el 2D (`letraMinima`). El 2D los escribe justo en la regla
 * de la letra; en el 3D, con la rueda alzada mientras frena, la perspectiva achica hasta un 3 % la mitad que queda lejos
 * y esos nombres quedaban por debajo de la regla. Con un 6 % más llegan con la cámara de reposo y con la alzada.
 */
export const AUMENTO_LETRA = 1.06;
/**
 * Dónde termina cada nombre, hacia afuera, como parte del radio de los gajos (el 2D lo termina en 0,9). Un poco más
 * afuera, para que el nombre más grande no se acerque al cubo ni al vecino; las cintas de las medallas empiezan después.
 */
export const BORDE_NOMBRE = 0.93;
/** La altura de las medallas sobre el disco: encima de los pernos, y la del premio que acaba de salir, encima de la flecha. */
export const Z_MEDALLA = 0.125;
export const Z_MEDALLA_ENCIMA = 0.2;
/** Los pasos del arco de cada gajo en las mallas de gajos sueltos (los que ganan y los de las marcas). */
const PASOS_SECTOR = 6;
/** Cuántos vértices lleva cada gajo suelto: el centro y los puntos del arco. */
const VERTICES_SECTOR = PASOS_SECTOR + 2;

/** Un nombre del disco para medir: el texto pintado, su ancho, su opacidad y lo que su gajo salió de la rueda. */
export interface NombreParaMedir {
  texto: string;
  /** El ancho del nombre pintado, en píxeles del mundo 2D. */
  ancho: number;
  /** La opacidad del gajo (apagado, si ya ganó quien lo tiene). */
  alfa: number;
  /** Lo que el gajo salió de la rueda, en radios (la marca de un premio). */
  dx: number;
  dy: number;
  dz: number;
}

const cruzan = (a: Caja, b: Caja): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Los nombres del disco que se leen, medidos con la proyección de verdad de cada gajo. `aPantalla` lleva un punto del
 * disco (en radios de la rueda, sin girar: el disco de `rueda`) a la pantalla con la cámara de este cuadro, o da null
 * si cae detrás de la cámara.
 *
 * Cada nombre está escrito hacia afuera, a lo largo del radio del medio de su gajo, y termina en `BORDE_NOMBRE`. Cuenta
 * si: su gajo no está apagado (opacidad de 0,6 o más); el disco lo muestra de frente (las cuatro esquinas de su caja
 * proyectadas giran como de frente: visto de atrás, el orden se invierte); se ve entero en la pantalla; su letra,
 * medida en la punta más chica después de la perspectiva, llega a la regla de la letra (`dibujadoSeLee`, la misma vara
 * que el estadio usa con los textos del 2D); y no lo tapa nada de `tapas`.
 */
export function medirNombres(p: {
  nombres: readonly NombreParaMedir[];
  /** El radio de la rueda en píxeles del 2D. */
  R: number;
  /** La letra pintada en el disco, en píxeles del 2D. */
  letra: number;
  aPantalla: (x: number, y: number, z: number) => { x: number; y: number } | null;
  w: number;
  h: number;
  tapas?: readonly Caja[];
}): NombreDibujado[] {
  const segs = p.nombres.length;
  const salida: NombreDibujado[] = [];
  if (!segs || !(p.R > 0) || !(p.letra > 0)) return salida;
  const A = TAU / segs;
  const r1 = BORDE_NOMBRE * RADIO_GAJOS;
  const media = p.letra / (2 * p.R);
  // La caja del renglón, como la de un texto de PixiJS: un poco más alta que la letra.
  const caja = (0.6 * p.letra) / p.R;
  for (let j = 0; j < segs; j++) {
    const n = p.nombres[j];
    if (!n || !n.texto || !(n.alfa >= 0.6) || !(n.ancho > 0)) continue;
    const r0 = Math.max(0, r1 - n.ancho / p.R);
    const [rx, ry] = en3D(j * A - Math.PI / 2 + A / 2, 1);
    // A lo largo del gajo (hacia afuera) y de costado (hacia donde miran las letras).
    const tx = -ry, ty = rx;
    const punto = (r: number, d: number): { x: number; y: number } | null => p.aPantalla(n.dx + rx * r + tx * d, n.dy + ry * r + ty * d, n.dz);
    const esquinas = [punto(r0, -caja), punto(r1, -caja), punto(r1, caja), punto(r0, caja)];
    let area = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let detras = false;
    for (let k = 0; k < 4; k++) {
      const a = esquinas[k], b = esquinas[(k + 1) % 4];
      if (!a || !b) {
        detras = true;
        break;
      }
      area += a.x * b.y - b.x * a.y;
      x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); y0 = Math.min(y0, a.y); y1 = Math.max(y1, a.y);
    }
    // De frente, en la pantalla (y hacia abajo) las esquinas van al revés de las agujas del reloj del 3D: área negativa.
    if (detras || !(area < 0)) continue;
    const alto = (r: number): number => {
      const a = punto(r, -media), b = punto(r, media);
      return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    };
    const d: NombreDibujado = { texto: n.texto, x: x0, y: y0, w: x1 - x0, h: y1 - y0, letraPx: Math.min(alto(r0), alto(r1)), alfa: n.alfa };
    if (!dibujadoSeLee(d, p.w, p.h)) continue;
    if (p.tapas?.some((t) => cruzan(t, d))) continue;
    salida.push(d);
  }
  return salida;
}

/**
 * El brillo con que el 3D pinta un gajo que el 2D dejó con opacidad `alfa`. El disco del 3D no se transparenta: se
 * oscurece, como en la corona sin marcas (1 − 0,6 cuando el 2D baja a 1 − 0,55). Un gajo apagado (0,45) queda en 0,4.
 */
export function brilloDeGajo(alfa: number): number {
  const a = Math.max(0, Math.min(1, alfa));
  return Math.max(0, 1 - (1 - a) * (0.6 / 0.55));
}

/** Cómo dibuja el 3D un gajo con marcas: su brillo y lo que sale de la rueda (en radios). */
export interface GajoDibujado {
  brillo: number;
  dx: number;
  dy: number;
  dz: number;
}

/** Cómo dibuja el 3D una medalla: en el disco (radios, y hacia arriba), su giro, su tamaño y el giro del número. */
export interface MedallaDibujada {
  x: number;
  y: number;
  z: number;
  giro: number;
  escala: number;
  numero: number;
  /** El número se endereza: sumado al giro de la rueda y al de la medalla, da cero (se lee derecho en la pantalla). */
  giroNumero: number;
}

/**
 * Lo que el 3D dibuja con marcas, sacado de lo que el 2D ya puso (`wheel.ts`, `pintarGajos`): cada gajo con su brillo
 * y su salida (16 px del 2D hacia afuera, como el 2D, y un poco hacia la cámara), y cada medalla en su lugar del disco,
 * con su número derecho. No decide nada: sin marcas, null, y el disco va entero.
 */
export function dibujoDeMarcas(e: Pick<EntradaRueda, "marcas" | "R" | "u" | "angulo">): { gajos: GajoDibujado[]; medallas: MedallaDibujada[] } | null {
  const m = e.marcas;
  if (!m || !m.gajos.length || !(e.R > 0)) return null;
  const segs = m.gajos.length;
  const A = TAU / segs;
  const sale = (16 * e.u) / e.R;
  const gajos = m.gajos.map((g, j): GajoDibujado => {
    const [dx, dy] = en3D(j * A - Math.PI / 2 + A / 2, sale * g.afuera);
    return { brillo: brilloDeGajo(g.alfa), dx, dy, dz: 0.05 * g.afuera };
  });
  const medallas = m.medallas.map((md): MedallaDibujada => ({
    x: md.x / e.R,
    y: -md.y / e.R,
    z: md.encima ? Z_MEDALLA_ENCIMA : Z_MEDALLA,
    giro: -md.rot,
    escala: (md.r / e.R) * md.escala,
    numero: md.numero,
    giroNumero: e.angulo + md.rot,
  }));
  return { gajos, medallas };
}

/** Hasta dónde llega el cubo con su aro, en radios de la rueda: una cara no se pinta debajo. */
const RADIO_CUBO = 0.215;

/**
 * Dónde va la cara de un gajo y cuánto mide, en píxeles del 2D: `r`, del centro de la rueda al centro de la cara. Las mismas
 * cuentas del 2D (`discGraphics` en `wheel.ts`), salvo que sola va un poco más adentro, para que las cintas de una medalla no
 * la tapen cuando el gajo sale. `Rd` es el radio de los gajos, `A` lo que abarca cada uno, `letra` y `ancho`
 * los del nombre pintado. Sin nombre (`ancho` en cero) va sola y grande; con nombre, después de él, hacia el centro. Con un
 * nombre largo se acomoda entre él y el cubo, que en el 2D la mordía. Null si ahí no queda ni media letra.
 */
export function lugarDeCara(p: { Rd: number; A: number; letra: number; ancho: number }): { r: number; lado: number } | null {
  const { Rd, A, letra, ancho } = p;
  if (!(ancho > 0)) return { r: Rd * 0.75, lado: Math.min(Rd * 0.2, 2 * Rd * 0.78 * Math.sin(A / 2) * 0.78) };
  const cubo = (Rd * RADIO_CUBO) / RADIO_GAJOS + letra * 0.1;
  const libre = Rd * BORDE_NOMBRE - ancho - letra * 0.2 - cubo;
  const r = Rd * BORDE_NOMBRE - ancho - letra * 0.85;
  const lado = Math.min(letra * 1.15, libre, 2 * Math.max(r, cubo) * Math.sin(A / 2) * 0.8);
  return lado >= letra * 0.5 ? { r: Math.max(r, cubo + lado / 2), lado } : null;
}

/* ===================================================================== el gajo ganador en la pantalla (puro, se prueba en Node) */

/** Dónde cuelga la flecha, y su triángulo con el contorno de tinta (`m` de más por lado), en radios de la rueda. */
const ALTURA_FLECHA = 1.065;
/** Dónde está la luz del farol. */
const FAROL_Y = 1.174;
const FAROL_Z = 0.17;
const CONTORNO_FLECHA = 0.022;
const puntasFlecha = (m: number): readonly (readonly [number, number])[] => [[-0.06 - m, 0.02 + m * 0.6], [0.06 + m, 0.02 + m * 0.6], [0, -0.14 - m * 1.4]];

/**
 * Los puntos que encierran el gajo `seg` y la flecha como los dibuja el cuadro de `e`, en radios de la rueda y con la rueda
 * ya girada: el gajo salido hacia afuera si tiene marca (o adelantado con la corona, si no) y la flecha doblada y crecida.
 */
function puntosDelGanador(e: EntradaRueda, seg: number): Vector3[] {
  const segs = e.gajos.length;
  if (!Number.isInteger(seg) || seg < 0 || seg >= segs || !(e.R > 0)) return [];
  const A = TAU / segs;
  const g = corona(e.t, e.tCorona ?? T_CROWN);
  const m = dibujoDeMarcas(e)?.gajos[seg];
  const crece = m ? 1 : 1 + 0.025 * g;
  const z = 0.004 + (m ? m.dz : 0.05 * g);
  const disco = new Matrix4().makeRotationZ(rotacionDisco(e.angulo));
  const puntos = [new Vector3(m?.dx ?? 0, m?.dy ?? 0, z)];
  for (let p = 0; p <= PASOS_SECTOR; p++) {
    const [x, y] = en3D(seg * A - Math.PI / 2 + (A * p) / PASOS_SECTOR, RADIO_GAJOS * crece);
    puntos.push(new Vector3(x + (m?.dx ?? 0), y + (m?.dy ?? 0), z));
  }
  for (const p of puntos) p.applyMatrix4(disco);
  const flecha = new Matrix4().makeRotationZ(-e.paleta).scale(new Vector3().setScalar(e.golpePaleta)).setPosition(0, ALTURA_FLECHA, 0);
  for (const [x, y] of puntasFlecha(CONTORNO_FLECHA)) for (const zf of [0.094, 0.154]) puntos.push(new Vector3(x, y, zf).applyMatrix4(flecha));
  for (const [x, y] of puntasFlecha(0)) puntos.push(new Vector3(x, y, 0.18).applyMatrix4(flecha));
  return puntos;
}

function encerrar(puntos: readonly { x: number; y: number }[]): Caja | null {
  if (!puntos.length) return null;
  const xs = puntos.map((p) => p.x), ys = puntos.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** El gajo `seg` y la flecha en el mundo 2D (píxeles, con la rueda en el origen), como los pide la cámara del director. */
export function cuerpoDelGanador(e: EntradaRueda, seg: number): Caja | null {
  return encerrar(puntosDelGanador(e, seg).map((p) => ({ x: p.x * e.R, y: -p.y * e.R })));
}

/** El gajo `seg` y la flecha en la pantalla, con la cámara que va a dibujar el cuadro de `e`. Null si cae detrás de ella. */
export const cajaDelGanador = (e: EntradaRueda, seg: number): Caja | null => enPantalla(e, puntosDelGanador(e, seg), true);

/** Unos puntos (en radios) en la pantalla, con la cámara que va a dibujar el cuadro de `e`. `conLaRueda`: se inclinan con ella. */
function enPantalla(e: EntradaRueda, puntos: Vector3[], conLaRueda: boolean): Caja | null {
  const s = escala3D(e.u);
  const { az, el } = anguloCamara(e.t, e.giro, e.horas);
  const camara = new PerspectiveCamera();
  aplicarPose(camara, poseRueda(e, s, az, el), e.w / Math.max(1, e.h));
  const mundo = new Matrix4().makeScale(s * e.R, s * e.R, s * e.R).multiply(new Matrix4().makeRotationX(conLaRueda ? -0.5 * el : 0));
  const vistos = puntos.map((p) => p.applyMatrix4(mundo).project(camara));
  if (vistos.some((v) => !(v.z >= -1 && v.z <= 1))) return null;
  return encerrar(vistos.map((v) => ({ x: ((v.x + 1) / 2) * e.w, y: ((1 - v.y) / 2) * e.h })));
}

const fabrica = (motor: Motor3D, o: OpcionesVista, caraPropia?: CaraDelGajo): VistaRueda3D => {
  const B = motor.basura;
  const oscuro = o.tema === "oscuro";
  // La luz de lo que gira y de la flecha. El lugar trae la suya ya calculada (`wheel-3d-kermes.ts`).
  const hemi = new HemisphereLight(oscuro ? 0xffe4cc : 0xffffff, oscuro ? 0x8a5a78 : 0xc9b896, oscuro ? 1.75 : 1.9);
  const sol = new DirectionalLight(oscuro ? 0xffd2a0 : 0xfff3dc, oscuro ? 1.5 : 1.7);
  sol.position.set(-40, 60, 80);
  motor.escena.add(hemi, sol, sol.target);
  const hemiBase = hemi.intensity, solBase = sol.intensity;
  const brillo = texturaBrillo(B), vetaDeMadera = texturaMadera(B);

  const lambert = (color: number, extra: { side?: typeof DoubleSide } = {}): MeshLambertMaterial =>
    B.add(new MeshLambertMaterial({ color, flatShading: true, ...extra }));
  const basico = (color: number, extra: Partial<ConstructorParameters<typeof MeshBasicMaterial>[0]> = {}): MeshBasicMaterial =>
    B.add(new MeshBasicMaterial({ color, ...extra }));

  const mundo = new Group();
  motor.escena.add(mundo);
  /** La rueda y lo que la sostiene se inclinan un poco hacia la cámara cuando sube, para que la cara no se achate. */
  const inclina = new Group();
  mundo.add(inclina);
  /** Lo único que gira. */
  const rueda = new Group();
  rueda.userData.figura = "rueda";
  inclina.add(rueda);

  /* ------------------------------------------------------------ la kermés y su gente */
  const ACENTOS = oscuro ? [0xff5cb3, 0xff8b3d, 0x17c3b2, 0xffd24d, 0x9b7bff] : [0xe93d9c, 0xff7a1a, 0x00a896, 0xffc629, 0x6c4ce0];
  let kermes: Kermes | null = null;
  let gente: Gente | null = null;
  /** Dónde pisa la plaza y dónde hay lugar para la tarima de la fiesta: adelante de todos. */
  let suelo = -1.5, tarima = 2.1;
  let plazaPara = "", gradasPara = "", genteDe: readonly string[] | null = null;
  /** De qué unidad es cada gajo, y cuánto anda la rueda hasta visitar a cada una. */
  let visita: number[] = [], visitaPara = "";
  /** La plaza se arma una vez para la forma de la pantalla. Con otra lista cambia solo la gente, y con otra cantidad, también las gradas. */
  function* armarElLugar(e: LoQueSeArma): Generator<void> {
    const nombres = e.gente ?? [], plano = planoDe({ w: e.w, h: e.h, R: e.R, cx: e.centro?.x, cy: e.centro?.y, abajo: e.abajo });
    const lugares = quienesSeVen(nombres.length, e.topeGente), clave = claveDelPlano(plano), deGradas = `${clave}|${lugares.length}`;
    if (deGradas === gradasPara && nombres === genteDe) return;
    const tribuna = tribunaPara(lugares.length, plano), piso = pisoDe(plano, tribuna), deLaPlaza = `${clave}|${piso.toFixed(3)}`;
    // Lo de antes se suelta recién con lo nuevo armado: la gente comparte lo que ya está moldeado.
    const antes = gente, deAntes = kermes, otra = !kermes || deLaPlaza !== plazaPara ? yield* armarKermes(motor, plano, tribuna, { oscuro, acentos: ACENTOS, madera: vetaDeMadera, brillo }) : null;
    if (otra) {
      gente = null;
      kermes = otra;
      mundo.add(otra.grupo);
      suelo = piso;
    } else if (deGradas !== gradasPara) kermes?.gradas(tribuna);
    const enLaPlaza = kermes?.grupo;
    plazaPara = deLaPlaza;
    // Si esto queda por la mitad, no hay gente de ninguna lista ni gradas de nadie: la próxima vez se arma todo.
    gradasPara = "";
    genteDe = null;
    tarima = Math.max(2.1, ...tribuna.paradas.map((q) => q.z + 1.2));
    const rueda = ruedaDe(nombres.length), a = tribuna.paradas[0];
    try {
      gente = a && enLaPlaza ? yield* armarGente(enLaPlaza, { tribuna, lugares, nombres, brillo, deDia: !oscuro, nivel: () => motor.ajustes.nivel, unidades: rueda.grupos ? rueda.segs : nombres.length, pixeles: (a.alto * e.R * plano.dist * 1.15 * motor.ajustes.pixelRatio) / (plano.dist - a.z) }) : null;
      gradasPara = deGradas;
      genteDe = nombres;
    } finally {
      // También si se la dejó por la mitad: lo que ya no se muestra, se suelta.
      if (gente !== antes) antes?.soltar();
      if (otra) deAntes?.soltar();
    }
  }

  const focoDeFiesta = B.add(geoFoquito()), luzDeFiesta = basico(0xffb84a, { vertexColors: true, fog: false });
  /** El resplandor de ese foquito: sin él parecía una bola opaca. Mira siempre a la cámara, aunque la mano se incline. */
  const haloDeFiesta = B.add(new SpriteMaterial({ color: 0xff8f3a, map: brillo, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));

  // El resplandor que la rueda le tira al aire: apenas con la ciudad a oscuras, y entero cuando se prende.
  const resplandorMat = basico(0xff9a5c, { map: brillo, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false });
  const resplandor = new Mesh(B.add(new PlaneGeometry(4.4, 4.4)), resplandorMat);
  resplandor.position.z = -0.7;
  resplandor.renderOrder = 2;
  mundo.add(resplandor);

  /* ------------------------------------------------------------ el sostén de la flecha */
  const maderaOscura = oscuro ? 0xb9783f : 0xc98a4e;
  const madera = B.add(new MeshLambertMaterial({ color: maderaOscura, map: vetaDeMadera, flatShading: true }));
  const negro = lambert(INK);
  const laton = lambert(0xd9a441);
  const cajaMesh = (w: number, h: number, d: number, x: number, y: number, z: number, m: Material, rz = 0): Mesh => {
    const me = new Mesh(B.add(new BoxGeometry(w, h, d)), m);
    me.position.set(x, y, z);
    me.rotation.z = rz;
    return me;
  };
  // La columna de atrás y el brazo que lleva el poste de la flecha. Las patas están plantadas en la kermés y no se mueven.
  const patas = new Group();
  patas.add(cajaMesh(0.1, 1.5, 0.1, 0, 0.55, -0.25, madera));
  patas.add(cajaMesh(0.09, 0.09, 0.52, 0, 1.28, -0.03, madera));
  patas.add(cajaMesh(0.13, 0.035, 0.13, 0, 1.335, 0.17, laton));
  inclina.add(patas);

  /* ------------------------------------------------------------ el disco y el aro */
  const celu = (e: LoQueSeArma): boolean => Math.min(e.w, e.h) <= 520 || motor.ajustes.nivel === "baja";
  const lienzo = document.createElement("canvas");
  let textura: CanvasTexture | null = null;
  let version = -1;
  let tamTextura = 0;
  const caraMat = B.add(new MeshBasicMaterial({ color: 0xffffff }));
  const ganaMat = B.add(new MeshBasicMaterial({ color: 0xffffff }));
  /** Los gajos uno por uno, con marcas: la textura del disco por el brillo de cada gajo (en los vértices). */
  const marcasMat = B.add(new MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  /** El ancho de cada nombre pintado, en píxeles del 2D: lo que mide `medirNombres`. */
  const anchos: number[] = [];
  const cara = new Mesh(B.add(new CircleGeometry(RADIO_GAJOS, 96)), caraMat);
  cara.position.z = 0.002;
  rueda.add(cara);
  const cantoGeo = B.add(new CylinderGeometry(RADIO_GAJOS + 0.012, RADIO_GAJOS + 0.012, 0.18, 48, 1, false));
  cantoGeo.rotateX(Math.PI / 2);
  const canto = new Mesh(cantoGeo, madera);
  canto.position.z = -0.09;
  rueda.add(canto);
  // El aro de madera torneada, con su guarda pintada adelante y el canto redondeado por el uso. De atrás hacia adelante: así mira para afuera.
  const perfilAro: readonly (readonly [number, number])[] = [[0.87, -0.13], [1.01, -0.13], [1.034, -0.1], [1.034, 0], [1.026, 0.034], [1.006, 0.05], [0.888, 0.05], [0.874, 0.034], [0.866, -0.02]];
  const aroGeo = B.add(new LatheGeometry(perfilAro.map(([r, z]) => new Vector2(r, z)), 96));
  // Ocho tramos de ocho rombos: uno entre cada par de los 64 foquitos.
  const uvAro = aroGeo.getAttribute("uv") as BufferAttribute;
  for (let i = 0; i < uvAro.count; i++) {
    const [r, z] = perfilAro[i % perfilAro.length] as readonly [number, number];
    uvAro.setXY(i, uvAro.getX(i) * 8, z < 0.03 ? 0.02 : Math.max(0.02, Math.min(0.98, (r - 0.874) / 0.152)));
  }
  aroGeo.rotateX(Math.PI / 2);
  const aro = new Mesh(aroGeo, B.add(new MeshLambertMaterial({ map: texturaAro(B, [0, 2, 1, 4].map((i) => css(ACENTOS[i] ?? YELLOW))) })));
  rueda.add(aro);
  // El perno cero con las tres barritas, que sobresale arriba del aro: marca la vuelta.
  const marca = new Group();
  marca.add(cajaMesh(0.1, 0.13, 0.05, 0, 0, 0, negro));
  const colores = [0xd52b1e, 0xf9e300, 0x007a33];
  colores.forEach((c, i) => marca.add(cajaMesh(0.082, 0.032, 0.056, 0, 0.04 - i * 0.04, 0.004, B.add(new MeshLambertMaterial({ color: c, flatShading: true })))));
  marca.position.set(0, 1.09, 0.0);
  rueda.add(marca);

  // Los 24 pernos de los bordes de gajo (o los que sean) y los 64 foquitos, instanciados.
  const pernoGeo = B.add(new CylinderGeometry(0.019, 0.027, 0.09, 14));
  pernoGeo.rotateX(Math.PI / 2);
  const pernos = new InstancedMesh(pernoGeo, B.add(new MeshLambertMaterial({ color: 0xffd27a })), 48);
  pernos.count = 0;
  pernos.frustumCulled = false;
  B.add({ dispose: () => pernos.dispose() });
  rueda.add(pernos);
  let pernosPara = -1;
  const bombilla = B.add(new SphereGeometry(1, 7, 5));
  const foquitos = new InstancedMesh(bombilla, basico(0xffffff), 64);
  foquitos.count = 0;
  foquitos.frustumCulled = false;
  B.add({ dispose: () => foquitos.dispose() });
  rueda.add(foquitos);
  // El resplandor de cada foquito: prenden y corren por el aro, a la hora del juego y nunca según quién gana.
  const halos = new InstancedMesh(B.add(new PlaneGeometry(1, 1)), basico(0xffffff, { map: brillo, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), 64);
  halos.count = 0;
  halos.frustumCulled = false;
  halos.renderOrder = 4;
  B.add({ dispose: () => halos.dispose() });
  rueda.add(halos);
  const objeto = new Object3D();
  const color = new Color();
  let fKey = "";

  /* ------------------------------------------------------------ el cubo, la llama y la flecha */
  const hubGeo = B.add(new CylinderGeometry(0.2, 0.2, 0.07, 40));
  hubGeo.rotateX(Math.PI / 2);
  const cubo = new Group();
  cubo.position.z = 0.0;
  const hubMat = basico(CREAM);
  const hubCuerpo = new Mesh(hubGeo, hubMat);
  hubCuerpo.position.z = 0.035;
  const hubAro = new Mesh(B.add(new TorusGeometry(RADIO_CUBO - 0.012, 0.022, 8, 40)), laton);
  hubAro.position.z = 0.05;
  cubo.add(hubAro, hubCuerpo);
  // La llama de la marca en relieve: las mismas cajas que dibuja el 2D, en un solo cuerpo.
  const sc = (0.2 * 1.25) / 26;
  const trozosLlama: [number, number, number, number][] = [[2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [0, 9, 3, 4], [3, 18, 2.5, 6], [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6]];
  const enRelieve = (trozos: readonly (readonly [number, number, number, number])[]): ExtrudeGeometry => {
    const formas = trozos.map(([rx, ry, rw, rh]) => {
      const x0 = (rx - 11) * sc, y0 = -(ry - 11) * sc, x1 = (rx - 11 + rw) * sc, y1 = -(ry - 11 + rh) * sc;
      const f = new Shape();
      f.moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, y1).lineTo(x0, y1).closePath();
      return f;
    });
    return B.add(new ExtrudeGeometry(formas, { depth: 0.022, bevelEnabled: false }));
  };
  const llamaGeo = enRelieve(trozosLlama);
  const llama = new Mesh(llamaGeo, lambert(ACENTOS[0] as number));
  llama.position.z = 0.07;
  cubo.add(llama);

  let navidad = false;
  /** Una sola vez, en el primer cuadro: la corona de ramas en el aro y el gorro de la llama del cubo. */
  const vestirDeNavidad = (): void => {
    navidad = true;
    for (const { color, cajas } of GORRO_DEL_CUBO) llama.add(new Mesh(enRelieve(cajas), lambert(color)));
    llama.position.y = -BAJA_CON_GORRO * sc;
    guirnaldaDeRamas();
  };
  /** La corona de Navidad, con volumen: hojas de pino en ronda alrededor del aro, y encima las estrellas y los frutos de siempre. */
  const guirnaldaDeRamas = (): void => {
    const HOJAS = 300, hojaGeo = B.add(new BufferGeometry());
    // Una hoja doblada por el medio, de largo 1.
    hojaGeo.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0.45, -0.22, 0.02, 0.5, 0, 0.12, 0, 0, 0, 0.5, 0, 0.12, 0.45, 0.22, 0.02, 0.45, -0.22, 0.02, 1, 0, 0.03, 0.5, 0, 0.12, 0.5, 0, 0.12, 1, 0, 0.03, 0.45, 0.22, 0.02], 3));
    hojaGeo.computeVertexNormals();
    const hojas = new InstancedMesh(hojaGeo, B.add(new MeshLambertMaterial({ side: DoubleSide })), HOJAS);
    hojas.frustumCulled = false;
    B.add({ dispose: () => hojas.dispose() });
    for (let i = 0; i < HOJAS; i++) {
      const a = (i / HOJAS) * TAU, r = 0.945 + 0.05 * (hash(i, 611) - 0.5), largo = 0.075 + 0.035 * hash(i, 612);
      objeto.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.052 + 0.014 * hash(i, 613));
      objeto.rotation.set(0, -0.25 * hash(i, 614), a + Math.PI / 2 + (i % 2 ? 0.75 : -0.75) + 0.6 * (hash(i, 615) - 0.5));
      objeto.scale.setScalar(largo);
      objeto.updateMatrix();
      hojas.setMatrixAt(i, objeto.matrix);
      hojas.setColorAt(i, color.setHex([0x1f8a5b, 0x17a67a, 0x2fbf83, 0x146b4c][Math.floor(hash(i, 616) * 4)] ?? 0x1f8a5b));
    }
    rueda.add(hojas);
    const fruto = B.add(new SphereGeometry(0.017, 8, 6)), rojo = lambert(0xff429c), oro = lambert(YELLOW);
    const punta = new Shape();
    estrella(0.05).forEach(([x, y], i) => (i ? punta.lineTo(x, -y) : punta.moveTo(x, -y)));
    punta.closePath();
    const estrellaGeo = B.add(new ExtrudeGeometry(punta, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 }));
    for (const q of adornosDelAro()) {
      if (q.tipo === "estrella") {
        const m = new Mesh(estrellaGeo, oro);
        m.position.set(q.x, -q.y, 0.078);
        m.rotation.z = -q.giro;
        rueda.add(m);
      } else for (const k of [-1, 0, 1]) {
        const m = new Mesh(fruto, rojo), a = Math.atan2(-q.y, q.x) + k * 0.026, r = 0.94 + (k ? 0.012 : -0.014);
        m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.082);
        rueda.add(m);
      }
    }
  };
  inclina.add(cubo);

  // La flecha: un farol de lata que cuelga del brazo, con su punta amarilla y el contorno de tinta, que se dobla contra los pernos. Con
  // varios premios hay una por cada uno, y las de más corren por el borde.
  const tri = (m: number): Shape => {
    const s = new Shape();
    puntasFlecha(m).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    return s;
  };
  const puntaGeo = B.add(new ExtrudeGeometry(tri(0), { depth: 0.08, bevelEnabled: false })), tintaGeo = B.add(new ExtrudeGeometry(tri(CONTORNO_FLECHA), { depth: 0.06, bevelEnabled: false })), puntaMat = basico(YELLOW);
  const lata = new Taller((_x, _y, _z, nx, ny, nz, sale) => sale.setScalar(0.5 + 0.34 * Math.max(0, -0.45 * nx + 0.5 * ny + 0.74 * nz) + 0.5 * Math.pow(Math.max(0, -0.4 * nx + 0.3 * ny + 0.87 * nz), 18)));
  const torno = (perfil: readonly (readonly [number, number])[], color: number, brilla = false): void => void lata.pieza(new LatheGeometry(perfil.map(([r, y]) => new Vector2(r, y)), 14), color, { suave: true, brilla });
  torno([[0, 1.33], [0.03, 1.325], [0.035, 1.3], [0.1, 1.262], [0.108, 1.24], [0.088, 1.235]], 0xb9c4d2);
  torno([[0.074, 1.236], [0.082, 1.2], [0.082, 1.15], [0.074, 1.112]], 0xf2b84a, true);
  torno([[0.088, 1.116], [0.1, 1.108], [0.1, 1.092], [0.05, 1.072], [0, 1.07]], 0xa9b4c4);
  for (let i = 0; i < 5; i++) lata.pieza(new BoxGeometry(0.012, 0.13, 0.012), 0x8f9aac, { en: lugar(0.086 * Math.sin(i * 1.2566 + 0.63), 1.174, 0.086 * Math.cos(i * 1.2566 + 0.63)) });
  const lataGeo = lata.geometria(B), lataMat = basico(0xffffff, { vertexColors: true });
  const faroles = B.add(new MeshBasicMaterial({ color: 0xffca6a, map: brillo, transparent: true, opacity: 0.42, blending: AdditiveBlending, depthWrite: false, fog: false }));
  interface Flecha { giro: Group; todo: Group; punta: Group }
  const nuevaFlecha = (): Flecha => {
    const giro = new Group(), todo = new Group(), punta = new Group(), amarilla = new Mesh(puntaGeo, puntaMat), tinta = new Mesh(tintaGeo, negro);
    amarilla.position.z = 0.1;
    tinta.position.z = 0.094;
    punta.add(tinta, amarilla);
    punta.position.set(0, ALTURA_FLECHA, 0);
    const cuerpo = new Mesh(lataGeo, lataMat), aire = new Mesh(brilloGeo, faroles);
    cuerpo.position.z = aire.position.z = FAROL_Z;
    aire.position.set(0, FAROL_Y, FAROL_Z + 0.09);
    aire.scale.setScalar(0.62);
    aire.renderOrder = 7;
    todo.add(cuerpo, aire, punta);
    giro.add(todo);
    inclina.add(giro);
    return { giro, todo, punta };
  };
  const brilloGeo = B.add(new PlaneGeometry(1, 1)), lasFlechas = [nuevaFlecha()];

  /* ------------------------------------------------------------ los gajos que ganan: una malla aparte, desde el golpe */
  let ganaMalla: Mesh | null = null;
  let ganaPara = "";
  const sectores = (js: readonly number[], segs: number): BufferGeometry => {
    const A = TAU / segs;
    const pasos = PASOS_SECTOR;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const j of js) {
      const base = pos.length / 3;
      pos.push(0, 0, 0);
      uv.push(0.5, 0.5);
      const a0 = j * A - Math.PI / 2;
      for (let p = 0; p <= pasos; p++) {
        const [x, y] = en3D(a0 + (A * p) / pasos, RADIO_GAJOS);
        pos.push(x, y, 0);
        uv.push(0.5 + x / (2 * RADIO_GAJOS), 0.5 + y / (2 * RADIO_GAJOS));
      }
      for (let p = 0; p < pasos; p++) idx.push(base, base + 2 + p, base + 1 + p);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };

  /* ------------------------------------------------------------ con marcas: los gajos uno por uno y las medallas */
  // Con quienes ya ganaron o con la cadena, el disco entero se cambia por esta malla: un gajo suelto por cada uno, con
  // el brillo en los vértices y corrido lo que el 2D lo sacó. Se arma una vez por cantidad de gajos; en cada cuadro
  // solo se tocan los gajos que cambiaron.
  let marcasMalla: Mesh | null = null;
  let marcasPara = -1;
  let marcasBase = new Float32Array(0);
  /** Lo último que se puso en cada gajo: dx, dy, dz y brillo. */
  let marcasPuesto = new Float64Array(0);
  const armarMarcas = (segs: number): Mesh => {
    if (marcasMalla) {
      rueda.remove(marcasMalla);
      marcasMalla.geometry.dispose();
    }
    const geo = sectores(Array.from({ length: segs }, (_, j) => j), segs);
    const n = geo.getAttribute("position").count;
    geo.setAttribute("color", new Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    marcasBase = Float32Array.from((geo.getAttribute("position") as BufferAttribute).array);
    marcasPuesto = new Float64Array(segs * 4).fill(Number.NaN);
    const malla = new Mesh(geo, marcasMat);
    malla.position.z = 0.004;
    malla.frustumCulled = false;
    rueda.add(malla);
    marcasMalla = malla;
    marcasPara = segs;
    return malla;
  };
  const ponerMarcas = (gajos: readonly GajoDibujado[], segs: number): void => {
    const malla = marcasPara === segs && marcasMalla ? marcasMalla : armarMarcas(segs);
    malla.visible = true;
    const pos = malla.geometry.getAttribute("position") as BufferAttribute;
    const col = malla.geometry.getAttribute("color") as BufferAttribute;
    let movio = false, pinto = false;
    for (let j = 0; j < segs; j++) {
      const s = gajos[j];
      if (!s) continue;
      const k = j * 4;
      const v0 = j * VERTICES_SECTOR;
      if (marcasPuesto[k] !== s.dx || marcasPuesto[k + 1] !== s.dy || marcasPuesto[k + 2] !== s.dz) {
        marcasPuesto[k] = s.dx;
        marcasPuesto[k + 1] = s.dy;
        marcasPuesto[k + 2] = s.dz;
        for (let v = v0; v < v0 + VERTICES_SECTOR; v++) {
          pos.setXYZ(v, (marcasBase[v * 3] as number) + s.dx, (marcasBase[v * 3 + 1] as number) + s.dy, (marcasBase[v * 3 + 2] as number) + s.dz);
        }
        movio = true;
      }
      if (marcasPuesto[k + 3] !== s.brillo) {
        marcasPuesto[k + 3] = s.brillo;
        for (let v = v0; v < v0 + VERTICES_SECTOR; v++) col.setXYZ(v, s.brillo, s.brillo, s.brillo);
        pinto = true;
      }
    }
    if (movio) pos.needsUpdate = true;
    if (pinto) col.needsUpdate = true;
  };

  // La medalla: el disco amarillo con su borde de tinta, las dos cintas en V hacia el centro y el número en tinta. Se
  // arma de radio 1 y se agranda al radio que le da el 2D. Las mallas se reusan de un cuadro al otro.
  const medallaDisco = B.add(new CylinderGeometry(1, 1, 0.25, 24));
  medallaDisco.rotateX(Math.PI / 2);
  const medallaBorde = B.add(new CylinderGeometry(1.14, 1.14, 0.2, 24));
  medallaBorde.rotateX(Math.PI / 2);
  const cinta = (s: number): ExtrudeGeometry => {
    // Los puntos de la cinta del 2D, con la y hacia arriba.
    const f = new Shape();
    f.moveTo(s * 0.1, 0).lineTo(s * 0.75, 0).lineTo(s * 0.95, -1.75).lineTo(s * 0.5, -1.5).lineTo(s * 0.15, -1.75).closePath();
    return B.add(new ExtrudeGeometry(f, { depth: 0.1, bevelEnabled: false }));
  };
  const cintaIzq = cinta(-1);
  const cintaDer = cinta(1);
  const numeroGeo = B.add(new PlaneGeometry(2, 2));
  const medallaAmarilla = basico(YELLOW);
  const cintaRoja = basico(0xd52b1e);
  const cintaVerde = basico(0x007a33);
  const texturasNumero = new Map<number, CanvasTexture>();
  const texturaNumero = (numero: number): CanvasTexture | null => {
    const hecha = texturasNumero.get(numero);
    if (hecha) return hecha;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const c = cv.getContext("2d");
    if (!c) return null;
    c.font = `900 84px ${FUENTE}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = css(INK);
    c.fillText(String(numero), 64, 68);
    const tx = B.add(new CanvasTexture(cv));
    tx.colorSpace = SRGBColorSpace;
    texturasNumero.set(numero, tx);
    return tx;
  };
  interface MedallaMalla { grupo: Group; numero: Mesh; mat: MeshBasicMaterial; puesto: number }
  const medallasMallas: MedallaMalla[] = [];
  const nuevaMedalla = (): MedallaMalla => {
    const grupo = new Group();
    const izq = new Mesh(cintaIzq, cintaRoja);
    const der = new Mesh(cintaDer, cintaVerde);
    izq.position.z = der.position.z = -0.12;
    const borde = new Mesh(medallaBorde, negro);
    const disco = new Mesh(medallaDisco, medallaAmarilla);
    disco.position.z = 0.03;
    const mat = B.add(new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const numero = new Mesh(numeroGeo, mat);
    numero.position.z = 0.17;
    grupo.add(izq, der, borde, disco, numero);
    grupo.visible = false;
    rueda.add(grupo);
    return { grupo, numero, mat, puesto: -1 };
  };
  const ponerMedallas = (ms: readonly MedallaDibujada[]): void => {
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i] as MedallaDibujada;
      const mm = medallasMallas[i] ?? (medallasMallas[i] = nuevaMedalla());
      mm.grupo.visible = m.escala > 1e-4;
      mm.grupo.position.set(m.x, m.y, m.z);
      mm.grupo.rotation.z = m.giro;
      mm.grupo.scale.setScalar(Math.max(1e-4, m.escala));
      mm.numero.rotation.z = m.giroNumero;
      if (mm.puesto !== m.numero) {
        mm.mat.map = texturaNumero(m.numero);
        mm.mat.needsUpdate = true;
        mm.puesto = m.numero;
      }
    }
    for (let i = ms.length; i < medallasMallas.length; i++) (medallasMallas[i] as MedallaMalla).grupo.visible = false;
  };

  /* ------------------------------------------------------------ las astillas de la flecha */
  const astillas = new Rafagas(motor, { max: 6, porRafaga: 10, color: 0xd9b27a, tam: 0.22, vida: 0.4, gravedad: 9, velocidad: 2.4, empujeArriba: 2.2 });
  let ultimoGajo = -1;
  let trabado = false;

  /* ------------------------------------------------------------ la textura del disco */
  /** Una cara a la vez, con celdas de un número entero de píxeles, y de acá al disco: en el giro salía despareja. */
  let lienzoCara: HTMLCanvasElement | null = null;
  const caraDe = (nombre: string): HTMLCanvasElement | null => {
    if (!lienzoCara) {
      lienzoCara = document.createElement("canvas");
      lienzoCara.width = lienzoCara.height = 256;
    }
    // Con la cara nueva del show, la persona y no su emblema, en el mismo lienzo: con doscientos gajos no se crea uno por cada uno.
    const suya = caraPropia?.(nombre, 256, lienzoCara) ?? (caraDelShow() ? caraDelShow()?.retrato(nombre, 256, lienzoCara) : caraDeRespaldo(nombre, 256, lienzoCara));
    if (suya) return suya;
    const c = lienzoCara.getContext("2d");
    if (!c) return null;
    c.fillStyle = avatarColor(nombre);
    c.fillRect(0, 0, 256, 256);
    drawAvatar(c, nombre, 2, 2, 252);
    // El borde de tinta de la casa: sin él, una cara del mismo color que su gajo se perdía.
    c.lineWidth = 20;
    c.strokeStyle = css(INK);
    c.strokeRect(10, 10, 236, 236);
    return lienzoCara;
  };
  const pintarDisco = (e: LoQueSeArma): void => {
    const TS = celu(e) ? 1024 : 2048;
    if (lienzo.width !== TS) { lienzo.width = TS; lienzo.height = TS; }
    const c = lienzo.getContext("2d");
    if (!c) return;
    const segs = e.gajos.length;
    const A = TAU / segs;
    const Rd = RADIO_GAJOS * e.R;
    const k = TS / (2 * Rd);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, TS, TS);
    c.translate(TS / 2, TS / 2);
    c.scale(k, k);
    c.lineJoin = "round";
    for (let j = 0; j < segs; j++) {
      const a0 = j * A - Math.PI / 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, Rd, a0, a0 + A);
      c.closePath();
      c.fillStyle = css(e.gajos[j]!.color);
      c.fill();
      c.lineWidth = 2.5 * e.u;
      c.strokeStyle = css(INK);
      c.stroke();
    }
    // Está pintada sobre tablas: las vetas y las juntas se ven debajo del color, sin tocar los nombres, que van encima.
    c.save();
    c.beginPath();
    c.arc(0, 0, Rd, 0, TAU);
    c.clip();
    c.globalAlpha = 0.42;
    c.translate(-Rd, -Rd);
    c.scale(Rd / 256, Rd / 256);
    vetas(c, 512, 512);
    c.fillStyle = "rgba(20,8,2,0.55)";
    for (let i = 1; i < 6; i++) c.fillRect(0, i * 85.3, 512, 1.6);
    c.restore();
    // La sombra radial de la rueda: sin esto, veinticuatro gajos planos son papilla.
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.arc(0, 0, Rd * (1 - i * 0.12), 0, TAU);
      c.fillStyle = "rgba(0,0,0,0.03)";
      c.fill();
    }
    // Un poco más grande que en el 2D y un poco más afuera: ver `AUMENTO_LETRA` y `BORDE_NOMBRE`.
    const letra = e.letra * AUMENTO_LETRA;
    c.font = `900 ${letra}px ${FUENTE}`;
    c.textAlign = "right";
    c.textBaseline = "middle";
    c.strokeStyle = css(INK);
    c.fillStyle = css(CREAM);
    c.lineWidth = Math.max(3, letra / 4);
    anchos.length = segs;
    for (let j = 0; j < segs; j++) {
      const nombre = e.gajos[j]!.nombre;
      anchos[j] = nombre ? c.measureText(nombre).width : 0;
      const mid = j * A - Math.PI / 2 + A / 2;
      const varias = e.gajos[j]!.caras;
      if (varias?.length) {
        // De afuera hacia adentro, cada una más chica: el gajo se angosta.
        varias.forEach((quien, k) => {
          const r = Rd * (0.8 - 0.23 * k), lado = Math.min(Rd * 0.19, 2 * (r - Rd * 0.08) * Math.sin(A / 2) * 0.86), dibujo = caraDe(quien);
          if (!dibujo) return;
          c.save();
          c.rotate(mid);
          c.translate(r, 0);
          c.rotate(Math.PI / 2);
          c.drawImage(dibujo, -lado / 2, -lado / 2, lado, lado);
          c.restore();
        });
        continue;
      }
      const de = e.gajos[j]!.cara;
      const lugar = de ? lugarDeCara({ Rd, A, letra, ancho: anchos[j] ?? 0 }) : null;
      const dibujo = de && lugar ? caraDe(de) : null;
      if (lugar && dibujo) {
        c.save();
        c.rotate(mid);
        c.translate(lugar.r, 0);
        // Sola, con la frente hacia afuera; al lado del nombre, en el mismo sentido que las letras.
        if (!nombre) c.rotate(Math.PI / 2);
        c.drawImage(dibujo, -lugar.lado / 2, -lugar.lado / 2, lugar.lado, lugar.lado);
        c.restore();
      }
      if (!nombre) continue;
      c.save();
      c.rotate(mid);
      c.strokeText(nombre, Rd * BORDE_NOMBRE, 0);
      c.fillText(nombre, Rd * BORDE_NOMBRE, 0);
      c.restore();
    }
    if (!textura || tamTextura !== TS) {
      textura?.dispose();
      textura = new CanvasTexture(lienzo);
      textura.colorSpace = SRGBColorSpace;
      textura.anisotropy = Math.min(8, motor.renderer.capabilities.getMaxAnisotropy());
      tamTextura = TS;
      caraMat.map = textura;
      ganaMat.map = textura;
      marcasMat.map = textura;
      caraMat.needsUpdate = true;
      ganaMat.needsUpdate = true;
      marcasMat.needsUpdate = true;
    } else textura.needsUpdate = true;
    version = e.version;
  };

  const armarPernos = (segs: number): void => {
    const A = TAU / segs;
    for (let j = 0; j < segs; j++) {
      const [x, y] = en3D(j * A - Math.PI / 2, 0.905);
      // Sobre la corona de ramas, enteros: a la altura de siempre la corona los cortaba por la mitad.
      objeto.position.set(x, y, navidad ? 0.115 : 0.07);
      objeto.rotation.set(0, 0, 0);
      objeto.scale.set(1, 1, 1);
      objeto.updateMatrix();
      pernos.setMatrixAt(j, objeto.matrix);
    }
    pernos.count = segs;
    pernos.instanceMatrix.needsUpdate = true;
    pernosPara = segs;
  };

  /** Los foquitos del aro, quietos: `cuanta` luz tienen, de 0 a 1, y si ya son los dorados de quien gana. */
  const ponerFoquitos = (cuantos: number, dorados: boolean, cuanta: number, estira: number): void => {
    const lugares = `${cuantos}|${estira.toFixed(2)}`, key = `${lugares}|${dorados}|${cuanta.toFixed(3)}`;
    if (key === fKey) return;
    const nuevo = !fKey.startsWith(`${lugares}|`);
    fKey = key;
    foquitos.count = halos.count = cuantos;
    for (let i = 0; i < cuantos; i++) {
      if (nuevo) {
        const a = (i / 64) * TAU - Math.PI / 2;
        const [x, y] = en3D(a, navidad ? 0.95 : 0.968);
        const r = navidad && foquitoTapado(i) ? 0 : 0.026;
        objeto.position.set(x, y, navidad ? 0.088 : 0.066);
        objeto.rotation.set(0, 0, -a + Math.PI / 2);
        objeto.scale.set(r * (1 + estira), r, r);
        objeto.updateMatrix();
        foquitos.setMatrixAt(i, objeto.matrix);
        objeto.position.z += 0.03;
        objeto.scale.set(r * (6.5 + 3 * estira), r * 6.5, 1);
        objeto.updateMatrix();
        halos.setMatrixAt(i, objeto.matrix);
      }
      const suyo = navidad ? colorDeLuz(i) : 0xffe2b0;
      foquitos.setColorAt(i, color.setHex(dorados ? YELLOW : suyo).multiplyScalar(0.2 + 0.8 * cuanta));
      // El dorado se prende hacia el naranja: sumado al verde de las ramas, el amarillo solo se veía lima.
      halos.setColorAt(i, color.setHex(dorados ? 0xff9d2e : suyo).multiplyScalar(cuanta * (oscuro ? 0.5 : 0.3) * (dorados ? 1 : 0.62)));
    }
    if (nuevo) foquitos.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = true;
    if (foquitos.instanceColor) foquitos.instanceColor.needsUpdate = true;
    if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
  };

  /* ------------------------------------------------------------ lo que se arma antes de dibujar */
  /** Todo lo que hace falta para el cuadro de `e` y todavía no está, de a partes. */
  function* armarLoQueFalta(e: LoQueSeArma): Generator<void> {
    if (version === -1 && e.navidad) {
      vestirDeNavidad();
      yield;
    }
    if (version !== e.version) {
      pintarDisco(e);
      yield;
    }
    if (pernosPara !== e.gajos.length) armarPernos(e.gajos.length);
    yield* armarElLugar(e);
  }
  /** Lo que `preparar` dejó por la mitad. */
  let armando: Generator<void> | null = null;
  const terminar = (g: Generator<void> | null): void => {
    if (g) while (!g.next().done);
  };

  /* ------------------------------------------------------------ lo que se mide de los nombres */
  /** La entrada del último cuadro dibujado, cómo quedó cada gajo con marcas y cuánto se apagó el disco en la corona. */
  let ultima: EntradaRueda | null = null;
  let ultimoDibujo: ReturnType<typeof dibujoDeMarcas> = null;
  let ultimaApaga = 1;
  const vp = new Vector3();
  let escalaDelMundo = 1;
  const punto = new Vector3(), alzada = new Euler();
  /** Un punto del disco (radios, sin girar) a la pantalla del último cuadro: la misma matriz y la misma cámara que dibujaron. */
  const aPantalla = (x: number, y: number, z: number): { x: number; y: number } | null => {
    if (!ultima) return null;
    vp.set(x, y, z).applyMatrix4(rueda.matrixWorld).project(motor.camara);
    if (!(vp.z >= -1 && vp.z <= 1)) return null;
    return { x: ((vp.x + 1) / 2) * ultima.w, y: ((1 - vp.y) / 2) * ultima.h };
  };

  return {
    async preparar(e) {
      // Lo que estaba armando para otra lista se deja, y suelta lo suyo.
      armando?.return(undefined);
      const este = (armando = armarLoQueFalta(e));
      let desde = performance.now();
      try {
        while (armando === este && !sinAzarDeTres(() => este.next()).done) {
          // Con la pestaña tapada nadie mira, y ahí cada espera dura un segundo entero.
          if (document.hidden || performance.now() - desde < UN_CUADRO) continue;
          await new Promise((r) => setTimeout(r));
          desde = performance.now();
        }
      } catch (err) {
        console.warn("[3d] la plaza no se armó antes de empezar", err);
      }
      if (armando === este) armando = null;
    },
    frame(e) {
      ultima = e;
      motor.cuadro(e, perfil({ fov: FOV_RUEDA }), (mapa, pose) => {
        const t = e.t;
        const tc = e.tCorona ?? T_CROWN;
        const giro = e.giro ?? { hora: t, tramos: COMPLETO };
        const horas = e.horas ?? { tinkazos: [T_TINC], corona: tc };
        const segs = e.gajos.length;
        const k = mapa.s * e.R;
        mundo.scale.setScalar(k);
        terminar(armando);
        armando = null;
        terminar(armarLoQueFalta(e));

        // La cámara: la del director, mirando a la rueda en su plano.
        const { az, el } = anguloCamara(t, giro, e.horas);
        const p = poseRueda(e, mapa.s, az, el);
        pose.pos = p.pos;
        pose.mira = p.mira;
        pose.fov = p.fov;
        pose.giro = p.giro;
        inclina.rotation.x = -0.5 * el;

        // La rueda: solo gira.
        rueda.rotation.z = rotacionDisco(e.angulo);
        const g = corona(t, tc);
        // La ciudad, a oscuras hasta el tinkazo, y el apagón de la traba, que deja solo la luz de la flecha y su gajo.
        const prendida = e.enPaz ? 1 : ciudad(t, horas), negro = e.enPaz ? 0 : apagon(t, horas), feria = prendido(prendida, 0);
        const estira = e.velocidad > 12 ? Math.min(2.4, (e.velocidad - 12) / 9) : 0;
        ponerFoquitos(e.foquitos, !e.enPaz && t >= T_LOCK && prendida > 0.05, 1 - negro, Math.round(estira * 20) / 20);
        resplandorMat.opacity = (oscuro ? 0.36 : 0.12) * (0.3 + 0.7 * feria) * (1 - 0.8 * negro);

        // Las flechas: el ángulo y el golpe salen del 2D. Las de más, en el gajo donde va a parar cada premio.
        const A = TAU / segs, corren = e.flechas ?? [0];
        while (lasFlechas.length < corren.length) lasFlechas.push(nuevaFlecha());
        // Las de más salen de atrás de la primera y crecen al correrse.
        const crece = (i: number): number => (i ? liso((Math.abs(corren[i] ?? 0) * A) / 0.2) : 1);
        lasFlechas.forEach((f, i) => {
          const corre = corren[i], k1 = crece(i);
          f.giro.visible = corre !== undefined && k1 > 0.02;
          f.giro.rotation.z = -(corre ?? 0) * A;
          if (i) {
            f.todo.scale.setScalar(FAROL_DE_MAS.chico * k1);
            f.todo.position.set(0, enFarolDeMas(0, k1), FAROL_DE_MAS.frente);
          }
          f.punta.rotation.z = -e.paleta;
          f.punta.scale.setScalar(e.golpePaleta);
        });
        // La llama no da vueltas: se hamaca apenas con el envión y nunca queda cabeza abajo.
        cubo.rotation.z = -e.cubo * 0.12;

        // Con marcas, los gajos uno por uno y las medallas, como los dejó el 2D (que ya incluye la corona).
        const dibujo = dibujoDeMarcas(e);
        ultimoDibujo = dibujo;
        const s0 = -e.angulo / A, debajo = corren.map((x) => ((Math.floor(s0 + x) % segs) + segs) % segs);
        cara.visible = !dibujo;
        if (dibujo) {
          if (negro > 0) dibujo.gajos.forEach((q, i) => void (debajo.includes(i) || (q.brillo *= 1 - 0.8 * negro)));
          ponerMarcas(dibujo.gajos, segs);
          ponerMedallas(dibujo.medallas);
          if (ganaMalla) ganaMalla.visible = false;
        } else {
          if (marcasMalla) marcasMalla.visible = false;
          ponerMedallas([]);
        }
        // El gajo de la luz, aparte mientras dura el apagón, y desde el golpe los de quien gana, que se adelantan; los demás se
        // apagan. Con marcas ya están en la malla de los gajos sueltos.
        const sueltos = e.ganan?.length ? e.ganan : t >= T_LOCK && !e.enPaz ? debajo : null;
        if (!dibujo && sueltos) {
          const clave = sueltos.join(",") + "|" + segs;
          if (clave !== ganaPara) {
            ganaPara = clave;
            if (ganaMalla) { ganaMalla.geometry.dispose(); rueda.remove(ganaMalla); }
            ganaMalla = new Mesh(sectores(sueltos, segs), ganaMat);
            rueda.add(ganaMalla);
          }
          if (ganaMalla) {
            ganaMalla.visible = true;
            ganaMalla.position.z = 0.004 + 0.05 * g;
            ganaMalla.scale.setScalar(1 + 0.025 * g);
          }
        } else if (ganaMalla) ganaMalla.visible = false;
        const apaga = (1 - 0.8 * negro) * (1 - 0.5 * g);
        ultimaApaga = apaga;
        caraMat.color.setScalar(apaga);
        // El centro es un farol de papel: espera a oscuras y se prende con la ola.
        hubMat.color.setHex(oscuro ? 0x8d7fa8 : 0xcbbfd0).lerp(color.setHex(CREAM), feria).multiplyScalar(1 - 0.5 * negro);

        // La luz de lo que gira y de la gente. En la traba queda la de la flecha.
        hemi.intensity = hemiBase * (0.36 + 0.64 * feria) * (1 - 0.35 * negro);
        sol.intensity = solBase * (0.32 + 0.68 * feria) * (1 - 0.35 * negro);
        kermes?.mover(t, prendida, p.pos, k);
        if (gente) {
          const n = e.gente?.length ?? 0, rueda = ruedaDe(n), arranque = s0 - (e.recorrido ?? 0), para = `${n}|${segs}|${arranque.toFixed(4)}`;
          if (para !== visitaPara) {
            visitaPara = para;
            visita = primeraVisita({ arranque, segs, unidades: rueda.grupos ? segs : n, unidadDe: (j) => unidadDe(rueda, j) });
          }
          motor.camara.position.set(...p.pos);
          motor.camara.lookAt(...p.mira);
          alzada.set(inclina.rotation.x, 0, 0);
          gente.mover({
            t, s: s0, recorrido: e.recorrido ?? 0, real: e.real ?? 0, pareja: t < T_BRAKE, segs, visita, horas, prendida, apagon: negro, ganan: e.premiados ?? null, yaGanaron: e.yaGanaron ?? NADIE,
            flechas: corren.map((corre, i) => {
              // La luz de una de más sale de la primera hasta que se separa.
              const c = crece(i), y = i ? FAROL_Y + (enFarolDeMas(FAROL_Y) - FAROL_Y) * c : FAROL_Y;
              punto.set(Math.sin(corre * A) * y, Math.cos(corre * A) * y, FAROL_Z + 0.1).applyEuler(alzada);
              return { corre, farol: [punto.x, punto.y, punto.z] as Punto };
            }),
            color: (u) => e.gajos[u % segs]?.color ?? CREAM, ...(e.enPaz ? { enPaz: true } : {}),
            ojo: [p.pos[0] / k, p.pos[1] / k, p.pos[2] / k],
          });
        }
        escalaDelMundo = k;

        // Astillas: cada perno que pasa contra la flecha en el último tramo, y la traba.
        const s = debajo[0] ?? 0;
        const punta: [number, number, number] = [0, 0.93 * k, 0.12 * k];
        const hg = giro.hora, ti = giro.tramos;
        if (hg >= ti.creep && hg < ti.lock && s !== ultimoGajo && ultimoGajo >= 0) astillas.emitir(t, punta[0], punta[1], punta[2], 0.45);
        ultimoGajo = s;
        if (hg >= ti.lock && !trabado) {
          trabado = true;
          astillas.emitir(t, punta[0], punta[1], punta[2], 1);
          astillas.emitir(t + 0.02, punta[0], punta[1], punta[2], 0.8);
        }
        if (hg < ti.lock) trabado = false;
        astillas.actualizar(t);

        if (motor.auditoria) {
          (window as unknown as { __ruleta3d: unknown }).__ruleta3d = {
            t,
            llamadas: motor.renderer.info.render.calls,
            triangulos: motor.renderer.info.render.triangles,
            gajoBajoLaFlecha: gajoBajoLaFlecha3D(rueda.rotation.z, segs),
            textura: tamTextura,
          };
        }
      });
    },
    pantallaDe(i) {
      const c = gente?.cabeza(i), k = escalaDelMundo;
      return c ? motor.pantalla([c.x * k, c.y * k, c.z * k], [c.x * k, c.pie * k, c.z * k]) : null;
    },
    nombresLegibles() {
      const e = ultima;
      if (!e || version !== e.version || !e.gajos.length || !e.letra) return [];
      // Sin contexto no se dibuja nada: ningún nombre está a la vista.
      if (motor.renderer.getContext().isContextLost()) return [];
      rueda.updateWorldMatrix(true, false);
      motor.camara.updateMatrixWorld();
      const nombres: NombreParaMedir[] = e.gajos.map((gj, j) => {
        const s = ultimoDibujo?.gajos[j];
        const alfa = ultimoDibujo ? (e.marcas?.gajos[j]?.alfa ?? 1) : e.ganan?.includes(j) ? 1 : ultimaApaga;
        return { texto: gj.nombre, ancho: anchos[j] ?? 0, alfa, dx: s?.dx ?? 0, dy: s?.dy ?? 0, dz: s?.dz ?? 0 };
      });
      return medirNombres({ nombres, R: e.R, letra: e.letra * AUMENTO_LETRA, aPantalla, w: e.w, h: e.h, ...(e.tapas ? { tapas: e.tapas } : {}) });
    },
    cuerpoDelGanador,
    cajaParaDespejar: cajaDelGanador,
    cajaDeLaPersona(e, persona) {
      const c = gente?.cabeza(persona);
      return c ? enPantalla(e, [[-0.36, 0.5], [0.36, 0.5], [-0.36, 1.36], [0.36, 1.36]].map(([x, y]) => new Vector3(c.x + x! * c.alto, c.pie + y! * c.alto, c.z)), false) : null;
    },
    conSuGente: true,
    // La fiesta sigue en la plaza con la ciudad encendida atrás, que sale de la hora del juego: quien ganó lleva su foquito.
    fiesta: () => {
      const k = escalaDelMundo;
      return {
        lugar: { x: 0, y: suelo * k, z: tarima * k, giro: 0, alto: 1.05 * k },
        gente: {
          donde: (persona) => {
            const c = gente?.cabeza(persona);
            return c ? { x: c.x * k, y: c.pie * k, z: c.z * k, giro: 0, alto: c.alto * k } : null;
          },
          sacar: (persona) => gente?.sacar(persona),
        },
        obsequio: () => {
          // Lo que se sostiene toma la medida de la mano: la suya va adentro.
          const foco = new Mesh(focoDeFiesta, luzDeFiesta), halo = new Sprite(haloDeFiesta), cosa = new Group().add(foco, halo);
          // La rosca queda en la palma y la luz, arriba, con el resplandor delante de la ampolla. Más grande le tapaba la boca al correr.
          foco.scale.setScalar(2.6);
          foco.position.y = halo.position.y = 3.8;
          halo.position.z = 3;
          halo.scale.setScalar(27);
          halo.renderOrder = 5;
          // Con su premio en alto el foquito ya cumplió: en el piso, a sus pies, nadie entendía qué era.
          return { cosa, donde: "habil", yaLoTiene: true, seVa: true };
        },
      };
    },
    destruir() {
      armando?.return(undefined);
      armando = null;
      gente?.soltar();
      kermes?.soltar();
      textura?.dispose();
      if (ganaMalla) ganaMalla.geometry.dispose();
      if (marcasMalla) marcasMalla.geometry.dispose();
    },
  };
};

/** La vista sin el motor de WebGL: para las pruebas, con un motor de mentira. */
export const fabricaRueda = fabrica;

/** `definir3D` arma el motor y la vista; acá se le suman las medidas de los nombres y del gajo ganador, que son de la ruleta. */
export const montaje: MontajeRueda3D = (lienzoPixi, o) => {
  const hecha: { vista?: VistaRueda3D } = {};
  const base = definir3D<EntradaRueda>((motor, op) => (hecha.vista = fabrica(motor, op, o.cara)))(lienzoPixi, o);
  const propia = hecha.vista;
  if (!base || !propia) return null;
  // El fondo de la herramienta también es esta plaza, y ahí lo adelantado sigue: es para el show.
  const soltarLoAdelantado = o.caja ? null : usarLoAdelantado();
  return {
    ...base,
    destruir() {
      base.destruir();
      soltarLoAdelantado?.();
    },
    preparar: async (e) => propia.preparar?.(e),
    nombresLegibles: () => propia.nombresLegibles(),
    cuerpoDelGanador: (e, seg) => propia.cuerpoDelGanador(e, seg),
    cajaParaDespejar: (e, seg) => propia.cajaParaDespejar(e, seg),
    cajaDeLaPersona: (e, persona) => propia.cajaDeLaPersona(e, persona),
    conSuGente: true,
    ...(propia.fiesta ? { fiesta: propia.fiesta } : {}),
  };
};

/** Con la lista cerrada y antes del sorteo: va moldeando a la gente de a poco, para que el show no se haga esperar. */
export const preparar3D = (nombres: readonly string[]): void => adelantarRuleta(nombres, nivelInicial3D(entornoDelEquipo3D()).nivel);

/** Lo que `registro.ts` busca: la ruleta en 3D aparece sin editar ningún otro archivo. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/wheel");
  return (names, winners, beacon, done) => m.wheelPixi(names, winners, beacon, done, montaje);
};

/** Para el cálculo de los tiempos que la cámara usa (se prueba que no dependan de nada más). */
export const TIEMPOS_CAMARA = { T_WIND, T_BRAKE, T_HOLD, T_CROWN } as const;
