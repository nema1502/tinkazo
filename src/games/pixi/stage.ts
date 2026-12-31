import { Application, CanvasSource, Container, Graphics, Sprite, Text, Texture, WebGLRenderer, loadEnvironmentExtensions, type Filter, type TextStyleOptions } from "pixi.js";
// La política de contenido del sitio (`vercel.json`) no deja evaluar texto como código, y PixiJS arma por defecto con
// `new Function` lo que sube los uniformes de cada sombreador: sin esto, `app.init` lanza "does not allow unsafe-eval" y
// todos los juegos caen al motor anterior. Este módulo cambia esas funciones por las mismas sin evaluar texto.
import "pixi.js/unsafe-eval";
import { gsap } from "gsap";
import { avatarColor } from "../../avatar";
import { $ } from "../../dom";
import { T, getLang, setPickSeed, t } from "../../i18n";
import { LCOLORS, anotarGolpe, app as estado, auditaCon, drawAvatar, largoNominal, lugarDelShow, numeroDelPremio, paceFactor, paraCompartir, params, skipMotion, takeShowGate, type Beacon } from "../../state";
import { musicBreath, musicCue, startMusic, stopMusic, type MusicStyle } from "../../music";
import { beep, callarEfectos, note } from "../../sound";
import { Cadencia, darLosPasos, Repartidor } from "../cuadros-parejos";
import { PASO_S, anotarCierre, avisarCorona, relojDelShow, tomarHorario } from "../en-hora";
import { abrirPrevia, mundoArmado } from "../previa";
import { contarAlVideo, type FinalParaElVideo } from "../para-el-video";
import { relevoDelEstadio, type QuienesSiguen } from "../mundo/relevo";
import { finalPropio } from "../../sonidos/carrera-eleccion";
import { registerSkip, releaseScreen, takeOverScreen, winnerNames } from "../overlay";
import { NOMBRE_PUESTO } from "./nombres-de-quienes-ganan";
import { caraDeRespaldo } from "../cara-de-respaldo";
import { AMARILLO, caraDelShow, conMundo, mirarElResalte, RESALTE as YELLOW } from "../cara";
import { showDeNoche } from "../tema-del-show";
import { FONT, MONO, placaDelShow } from "../placas";
import { Camera } from "./camera";
import { Gobernador, ajustesDe, aprender, dibujaPorSoftware, esPorPlaca, nivelInicial, nivelMedido, type Nivel } from "./calidad";
import { aLoAncho, guardiaNombre, meter, type Lados } from "./encuadre";
import { GOLPE_GANADOR, vibrar } from "../../vibrar";
import { enStand } from "../../ensayo-modo";
import { esResultadoDeTurnos } from "../../modos/turnos";
import { DE_SIEMPRE, altoDeVarios, cartelQueEntre } from "./cartel-de-varios";
import { altoCartelDe, centroCartel, filasCorona, filasEnCartel, nombresEnCartel, premioDelCartel, premioEnRenglones, reboteCartel } from "./stage-cartel";
import { rotuloDelPanel } from "./rotulo";
import { CHIP_SCALE, LEGIBLE, dibujadoSeLee, escalaChipLegible, letraMinima, seLee, type NombreDibujado } from "./letra";
import { ajusteGanador, ENTRADA_RELATOR, nombreDeLaFicha, sobrepasoRelator } from "./ganador-altura";
import { acomodarGanador, ajustarEnRenglones, planNombres } from "../nombres";
import { separarEtiquetas, type Rect as RectNombre } from "./kit/nombres";
import { estadoFoco, focoDelJuego, latidosFoco, tiemposDelGolpe } from "./foco";
import { FocoVista, type FocoPunto } from "./foco-vista";
import { PALABRA, elegirRenglones, lugarDeLaPalabra, momentoDeLaPalabra, partirEnDos, tapado, type Caja as CajaPalabra, type LugarDePalabra } from "./palabra-sala";
import type { Arc } from "../drama";
import { cuantasTiras, reves, tira } from "./papel-picado";
import { altoDeLaPantalla, anchoDeLaPantalla, medirLaPantalla } from "../mide-la-pantalla";
import { cuidarElLienzo, pasarAOtroLienzo } from "./otro-lienzo";
import { watchRecovery } from "./recover";
import { cuadroOCierre } from "./cuadro-seguro";
import { sinBotonDelMotor } from "./sin-boton-del-motor";

/**
 * El andamiaje de los juegos en PixiJS: lo mismo que `overlay.ts` hace para
 * el motor de siempre, en el motor nuevo.
 *
 * Monta el lienzo, siembra el azar con la ronda, prende la música, le da al
 * juego el relator, las caras, los chips con nombre, el cartel del ganador, el
 * papel picado y una cámara, y lo desmonta todo al final. Un juego nuevo solo
 * escribe su escena y su guion.
 *
 * Capas, de atrás hacia adelante: `bg` (el cielo, que no se mueve), `scene`
 * (lo que mira la cámara), `hud` (la interfaz, siempre en su lugar) y, encima
 * de todo, el cartel del ganador.
 */

// GSAP duerme su reloj cuando no le queda nada que animar. Por defecto espera
// ciento veinte cuadros; con el estadio cerrado eso es un bucle de más que el
// auditor exigente cuenta como fuga.
gsap.config({ autoSleep: 20 });

export const INK = 0x191919;

/**
 * El contador de "quedan N" que llevan los juegos, arriba a la izquierda: lo
 * que la sala mira para saber cuánto falta. A 14 px en una pantalla de 720 (el
 * 1,9 % del alto) no se leía desde el fondo del proyector (24 de octubre de
 * 2026): ahora, 22 px de letra en una caja de 52, que son un 3 % del alto. Todo
 * en unidades `k` del juego (un píxel del diseño de 720 de alto).
 */
export const CONTADOR = { fuente: 22, alto: 52, aire: 44 } as const;

/**
 * Las medidas del contador para la unidad `k` del juego: la letra nunca baja de
 * 15 px aunque la pantalla sea chica (un celular girado, 390 de alto, donde `k`
 * vale 0,54 y los 22 del diseño quedaban en 12), y la caja crece con ella.
 */
export function medidasContador(k: number): { fuente: number; alto: number; aire: number } {
  const fuente = Math.max(15, CONTADOR.fuente * k);
  const e = fuente / CONTADOR.fuente;
  return { fuente, alto: CONTADOR.alto * e, aire: CONTADOR.aire * e };
}
export { LEGIBLE, letraMinima, letraSala } from "./letra";
export const CREAM = 0xf6efe2;
/** Lo que se resalta en un juego. Con la cara nueva del show (`../cara.ts`) va en claro: el amarillo es solo de quien ganó. */
export { YELLOW };

/**
 * El contorno de un texto claro que va suelto sobre la escena, donde lo de
 * atrás cambia (la tierra del patio, los gajos de la rueda, una cabina, la
 * tribuna): un trazo de tinta maciza alrededor de cada letra, como los dorsales
 * de la carrera. Con él la letra se lee en un proyector o por Zoom sobre
 * cualquier color, que es lo que pide `audit-pantalla` (4,5 a 1 contra el
 * fondo, o un contorno oscuro de 1,5 píxeles o más). Sólido y sin desenfoque,
 * como manda `docs/marca.md`. PixiJS pinta el trazo debajo del relleno, así que
 * la letra no adelgaza: el borde que se ve es la mitad del ancho, por fuera.
 * `size` es el tamaño de letra del texto.
 */
export const contorno = (size: number, color: number = INK): { color: number; width: number; join: "round" } => ({
  color,
  width: Math.max(3, size / 4),
  join: "round",
});

const hex = (css: string, fallback = 0xe93d9c): number => {
  const m = /^#?([0-9a-f]{6})$/i.exec(css.trim());
  return m ? parseInt(m[1] as string, 16) : fallback;
};

/** Un azar que depende solo de sus argumentos: para lo que se calcula desde la hora. */
export function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** Un generador sembrado, el mismo de todos los juegos. */
export function seeded(seed: number): () => number {
  let s = seed | 0;
  return (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lo que PixiJS baja recién al arrancar, pedido antes: el entorno del
 * navegador (`loadEnvironmentExtensions`) y el renderizador de WebGL, que
 * `app.init` importa aparte. Con la referencia de acá, el renderizador viaja
 * en el mismo archivo que este andamiaje y ya está cuando el juego arranca.
 * No crea ningún contexto ni toca la pantalla.
 */
export async function warmPixi(): Promise<string> {
  await loadEnvironmentExtensions(false);
  return WebGLRenderer.name;
}

/** El motor no pudo arrancar en este equipo: el juego se cuenta con el de siempre. */
export class PixiInitError extends Error {
  constructor(cause: unknown) {
    super("PixiJS no arrancó", { cause });
  }
}

export { FONT, MONO };

/**
 * El tamaño de los chips con nombre, sobre el de 12 px de letra en una
 * pantalla de 720 con que nacieron. Proyectados, a 12 px no se leían desde el
 * fondo de la sala, y el crítico de juegos pidió 1,6 o más (16 de octubre de
 * 2026): la letra queda en 19 px. El `scale` de cada chip sigue siendo
 * relativo a esto, así que un juego que necesite otro tamaño lo pide igual que
 * antes. Un juego que dibuja sobre el chip o reparte chips usa su alto de
 * verdad (`chip.height`) o esta escala, nunca los 22 de alto de antes.
 */
export { CHIP_SCALE, escalaChipLegible } from "./letra";

/**
 * Las filas del cartel de la corona y todo lo que se cuenta de él (cuántos
 * nombres muestra, su alto, dónde va su centro) vive en `stage-cartel.ts`, aparte para poder probarlo sin una placa de video, igual que `letra.ts`.
 */
export { altoCartelDe, centroCartel, filasCorona, filasEnCartel, nombresEnCartel } from "./stage-cartel";

/** Dónde va el nombre de alguien (`tags`): el punto sobre su cabeza. */
export interface LugarDeEtiqueta {
  readonly x: number;
  readonly y: number;
  /** El color de su borde. */
  readonly color?: number;
  /** De qué punto de su ficha sale una punta de ese color, y adónde llega, o null si no lleva. */
  readonly punta?: (caja: { x: number; y: number; w: number; h: number }) => readonly [x0: number, y0: number, x1: number, y1: number] | null;
  /** Con el nombre y la inicial del apellido, donde con el apellido entero no entran todos. */
  readonly corto?: boolean;
}

export interface PixiStage {
  app: Application;
  view: HTMLCanvasElement;
  bg: Container;
  scene: Container;
  hud: Container;
  /** Los nombres de quienes ganan, que siguen con el cartel puesto: en un celular `hud` se apaga cuando entra. Debajo del cartel. */
  deQuienesGanan: Container;
  cam: Camera;
  sw(): number;
  sh(): number;
  /** La unidad: un píxel de un diseño de 720 de alto, o lo que entre en un celular. */
  u(): number;
  /**
   * El tamaño de letra de lo que la sala tiene que leer desde el fondo: `px` es
   * el tamaño en un diseño de 720. Crece con la pantalla (hasta el doble, 1440
   * y más) y, con el modo para compartir, un veinte por ciento más.
   */
  letra(px: number): number;
  /** El modo para compartir está prendido: más contraste, nombres más grandes y menos partículas. */
  compartir: boolean;
  portrait(): boolean;
  /** Dónde empieza el juego debajo de la barra de arriba, y dónde termina encima del relator. */
  top(): number;
  bottom(): number;
  /**
   * Encaja el cuerpo entre cartel físico y relator transformado; reduce solo si no cabe por traslación. Con `sinChip`, el
   * juego ya nombra a quien gana con su propia ficha: el chip con el nombre completo no se crea ni se muestra, y no se le
   * reserva lugar arriba del cuerpo.
   */
  despejarGanador(cuerpo: { x: number; y: number; w: number; h: number }, holgura?: number, opciones?: OpcionesDespeje): number;
  rng: () => number;
  dark: boolean;
  color(k: number): number;
  /**
   * El relator dice `msg`. Con `grito`, la línea se ve entera en mayúsculas
   * (en pantalla; el texto queda como se escribió, con el nombre bien escrito).
   */
  say(msg: string, heat?: number, grito?: boolean): void;
  /**
   * Lo dice solo a los lectores de pantalla, en una región propia (`#commentary-sr`): para cuando la caja del relator
   * queda vacía a propósito y el nombre de quien gana igual tiene que oírse.
   */
  anunciarLector(msg: string): void;
  /**
   * El foco de la corona va sobre un modelo 3D que ya arrancó: los rayos salen de un hueco y el resplandor baja a 0,5
   * (`FocoVista`). Solo lo pide la carrera, y solo cuando su 3D arrancó. Hay que pedirlo antes de armar la corona.
   */
  focoSobreTres(): void;
  /** El 3D cayó al 2D en medio del show (`tres/salida-2d.ts`): la corona que todavía no se armó vuelve al foco del 2D. */
  focoDel2D(): void;
  face(name: string): Texture;
  /** El personaje de una persona para ponerlo al lado de su nombre, con la cara nueva del show. Sin ella, `null`. */
  figura?(name: string): Texture | null;
  text(s: string, style: TextStyleOptions): Text;
  /**
   * Un chip con la cara y el nombre, anclado por la izquierda al medio.
   * `scale` es relativo al tamaño legible de `CHIP_SCALE`; `faceOf`, de quién
   * es la cara, cuando la etiqueta es una versión corta del nombre.
   */
  /**
   * `textura` reemplaza a la cara del glifo cuadrado (el emblema de la carrera con pelotón: una persona, una cara).
   * `conCara: false` es el chip compacto, solo con el nombre: para donde la cara ya está a la vista (el aro de un
   * agujero) y el ancho es lo que falta.
   */
  chip(name: string, scale?: number, faceOf?: string, textura?: Texture | null, conCara?: boolean, ancho?: number): Container;
  /**
   * Los nombres de `who` encima de cada uno, en una capa propia que los juegos
   * no vacían: repartidos para que no se pisen y adentro de la pantalla. `at(i)`
   * es el punto de la pantalla sobre la cabeza de la persona `i`, o null si no
   * se ve. Se llama en cada cuadro con la lista de ese momento (vacía, para
   * sacarlos).
   */
  tags(names: string[], who: readonly number[], at: (i: number) => LugarDeEtiqueta | null, avoid?: readonly { x: number; y: number; width: number; height: number }[]): void;
  /** Cuánto mide la ficha que `tags` pone para esa persona, en píxeles: un nombre largo va en dos o tres renglones. `corto`: con el nombre y la inicial. */
  tagSize(names: string[], i: number, corto?: boolean): { w: number; h: number };
  /**
   * El contador de arriba a la izquierda (y su fila de marcas) avisa dónde está, en píxeles de la pantalla, o `null` si
   * se esconde. Los juegos del kit lo hacen: con eso prendido, la última guardia de los nombres separa los que se pisan
   * y no deja que uno tape el contador (`separarEtiquetas`, en `kit/nombres.ts`).
   */
  reservarContador(r: readonly { x: number; y: number; w: number; h: number }[] | null): void;
  /**
   * La tanda de la lista que toca en `t`: de a `max` (ocho si no se pide otra
   * cosa), entre `t0` y `t1`, tomando uno de cada tantos de `order` para que la
   * tanda quede repartida por la escena. Vacía fuera de ese rato o con más de 64
   * personas, donde los nombres ya no entran.
   */
  batch(n: number, t: number, t0: number, t1: number, order?: readonly number[], max?: number): number[];
  /**
   * El respiro antes del ganador: la música se corta 0,4 s reales antes de
   * coronar y el remate la vuelve a abrir. `t` es el reloj del juego, `at`
   * cuándo corona en ese reloj, y `speed` qué tan rápido corre ese reloj en
   * ese momento (0,4 en la cámara lenta de la carrera). Se llama en cada cuadro.
   */
  breath(t: number, at: number, speed?: number): void;
  /** Deja anotado un dato para los auditores (arco, puesto…). */
  mark(key: string, value: string): void;
  /**
   * El cartel del ganador y el papel picado: se arman una vez y se llevan a la
   * hora. Con `conFoco`, el cartel espera al foco (`foco.ts`): ver `Crown.at`.
   */
  /**
   * `caraPropia` da la textura que reemplaza al glifo cuadrado de la persona (el emblema de figura de la carrera con
   * pelotón): así la misma persona no tiene una cara en el pelotón y otra en el cartel del ganador.
   */
  crown(names: string[], winners: readonly number[], conFoco?: boolean, caraPropia?: (persona: number) => Texture | null, opciones?: OpcionesCorona): Crown;
  /**
   * Hasta dónde baja el cartel de la corona con `m` premios, en píxeles de
   * pantalla, con su sombra. Un juego lo usa para que la ganadora quede debajo.
   * Con `rebote`, lo más abajo que llega mientras entra (`reboteCartel`).
   */
  placaBajo(m: number, rebote?: boolean): number;
  /** Lo que tapa la muesca del celular a cada costado, en píxeles: ahí no va ningún nombre. */
  lados(): Lados;
  /** Todo lo que ocupa ese cartel, con su sombra, en píxeles de la pantalla: lo que quede ahí no se ve desde el golpe. */
  placaCaja(m: number): { x: number; y: number; w: number; h: number };
  /**
   * El borde de abajo del cartel de la corona como se dibujó en el último cuadro, en píxeles de pantalla, o null si no
   * se ve. Mientras entra con su rebote pasa de `placaBajo`: la ruleta lo mira para que el cartel no le tape el gajo
   * ganador (issue 507).
   */
  cartelBajo(): number | null;
  /** Hasta dónde se ve la escena, en píxeles desde arriba: el borde de arriba del relator con el texto que tiene ahora. */
  piso(): number;
  /**
   * Dónde está quien gana en la pantalla (la caja de su cuerpo o su agujero y, donde lo lleva al lado, su nombre, en
   * píxeles de la pantalla), para el auditor de emoción: con el golpe de la cámara tiene que quedar entero a la vista y
   * sin el cartel encima. El juego da una función que lo calcula con la cámara de ese cuadro; solo se llama con
   * `?auditar=camara`. En el sorteo de verdad no hace nada.
   */
  ganadorEn(fn: () => { x: number; y: number; w: number; h: number } | null,
    cuerpo?: () => { x: number; y: number; w: number; h: number } | null,
    estado?: () => { activa: boolean; tiempo: number; fase: string }): void;
  /**
   * Los nombres que el juego dibuja fuera de PixiJS (la ruleta en 3D los pinta en la textura del disco), medidos en la
   * pantalla después de la cámara: así `?auditar=identidad` los cuenta como cuenta los textos de la escena. Solo se
   * llama con `?auditar=identidad`. En el sorteo de verdad no hace nada.
   */
  nombresDibujados(fn: () => readonly NombreDibujado[]): void;
  run(fn: (dt: number, now: number) => void): void;
  /**
   * La palabra de la sala (`palabra-sala.ts`): lo que la sala grita junta en un momento fijo del juego, grande y adentro de
   * la escena, en lugar de la línea del relator de ese momento. El juego la dice con su reloj y la lleva en cada cuadro.
   */
  palabra: PalabraSala;
  /**
   * El momento decisivo del juego: desde ahí se empieza a ver quién gana (o, con varios premios, quién gana alguno). El
   * juego da su propio reloj y la hora, en ese reloj. Con el final retenido (el celular de quien mira, `en-hora.ts`) el
   * estadio no deja pasar el juego de ese momento hasta que se suelta. Sin decirlo, la mitad del juego. `video`: cómo termina,
   * para el video del sorteo.
   */
  decisivoEn(reloj: () => number, desde: number, video?: FinalParaElVideo): void;
  /**
   * Desde cuándo se ve quién gana, en el mismo reloj que `decisivoEn`. No es el cartel, que llega después: es lo primero que ya lo dice (el
   * cruce de la meta, la argolla que entra, la luz que cae sobre alguien). El celular de quien mira espera justo antes a que en la sala
   * también se vea (`en-hora.ts`, `yaSePuede`).
   */
  coronaEn?(cuando: () => number): void;
  onResize(fn: () => void): void;
  /** Quiénes siguen en juego ahora, según el plan: lo usa el mundo sin WebGL si tiene que seguir el show a la mitad (`mundo/relevo.ts`). */
  siguen?(fn: QuienesSiguen): void;
  /** El 3D se cayó y no vuelve (`tres/enchufe.ts`): desde este cuadro, el show sigue en el mundo sin WebGL. */
  sin3D?(): void;
  /**
   * Vuelve a armar la escena como al cambiar el tamaño, sin mover la cámara: lo usa el juego que pasa del 3D al 2D en
   * medio del show (`tres/salida-2d.ts`).
   */
  rearmar?(): void;
  /** Algo que hay que soltar al cerrar: una línea de tiempo, un sonido. */
  onCleanup(fn: () => void): void;
  cleanup(): void;
}

/** Dónde está quien gana en la pantalla y cómo se corona: lo que pide el foco. */
export interface FocoAt extends FocoPunto {
  arco: Arc;
}

/** Lo que un juego pide distinto de lo de siempre al despejar a quien gana (`despejarGanador`). */
export interface OpcionesDespeje {
  /** Sin el chip con el nombre completo: el juego ya lo muestra en su propia ficha, y dos nombres apilados sobran. */
  sinChip?: boolean;
}

/** Lo que un juego pide distinto de lo de siempre al coronar con foco. */
export interface OpcionesCorona {
  /** El silencio del foco es silencio: entre la meta y el golpe no suena ningún latido. */
  sinLatidos?: boolean;
  /** El cartel entra con el golpe (la luz, el acercamiento y la fanfarria) y no un instante después, con la placa. */
  cartelConGolpe?: boolean;
  /**
   * A cuántos segundos reales de coronar cae el golpe, si no es a los del arco. Hasta ahí el foco no prende nada (`horaDelFoco`).
   * Sin foco, el cartel sale en ese segundo. Con varios premios es la hora del golpe del primero, el último (`kit/golpes.ts`).
   */
  golpeEn?: number;
  /** Con varios premios, los nombres entran todos con el cartel y no de a uno: el juego ya le dio a cada uno su golpe. */
  renglonesJuntos?: boolean;
  /** Sin la capa oscura, el cono, los rayos ni la luz que baja: el juego enciende su propia escena, y la cara de quien gana no se lava. */
  sinPenumbra?: boolean;
  /** Sin los dos aros que se abren desde quien gana: donde hay más gente alrededor, les cruzan la cara. */
  sinOndas?: boolean;
  /** Cuánto blanco lleva el golpe, de 0 a 1. Sin decirlo, lo de siempre: el de cada arco con foco, y 0,9 sin él. */
  destello?: number;
  /** Sin el papel picado: en este juego vuela otra cosa, o termina con su propia fiesta (en la ruleta, la ciudad que se enciende). */
  sinPapelitos?: boolean;
}

/**
 * La palabra de la sala, ya en el estadio: clara con borde de tinta (el amarillo es solo de quien gana), en una capa
 * propia encima de la escena y de los nombres (los juegos vacían la suya al cambiar el tamaño de la pantalla). Se ve
 * 1,1 s del reloj del juego desde que se dice, con un salto al entrar, y nunca junto con el cartel de quien gana.
 */
export interface PalabraSala {
  /**
   * La sala dice `texto` (se ve en mayúsculas) desde la hora `desde` del reloj del juego. La caja del relator queda vacía
   * (la palabra es la línea de ese momento, con su `calor` para la música) y los lectores de pantalla la oyen.
   */
  decir(texto: string, desde: number, calor?: number): void;
  /**
   * La pone como va a la hora `t` del reloj del juego. `duras`: lo que nunca tapa (quien va adelante), en píxeles de la
   * pantalla; los nombres a la vista los evita sola mientras haya lugar, y el contador también. `centro`: dónde la quiere
   * el juego (si no, arriba al medio de la escena). El lugar se decide una vez y solo cambia si algo de `duras` llega a
   * quedar debajo. `sinContador`: el juego ya apagó el contador, así que su lugar está libre.
   */
  cuadro(t: number, duras?: readonly CajaPalabra[], centro?: { x: number; y: number }, sinContador?: boolean): void;
  /** Si hay una palabra dicha que todavía se ve a la hora `t`: para no calcular lo que no tapa cuando no hace falta. */
  viva(t: number): boolean;
  /** Dónde está ahora, en píxeles de la pantalla, o `null` si no se ve. */
  caja(): CajaPalabra | null;
}

export interface Crown {
  root: Container;
  /**
   * Lleva el cartel, el destello y el papel picado a `t` segundos del final.
   * Sin `placa`, solo el destello y el papel picado: para un juego que arma su
   * propio cartel.
   *
   * Con `foco` (y una corona armada `conFoco`), antes del cartel viene el foco:
   * la penumbra, la luz sobre quien gana y la onda. El cartel y el papel picado
   * esperan al golpe (`tiemposFoco`), y el juego tiene que sostener el cartel
   * esos segundos más. Sin `foco`, todo sale como siempre.
   */
  at(t: number, placa?: boolean, foco?: FocoAt | null): void;
  /** Reproyecta únicamente el foco tras un encuadre local, sin repetir eventos ni avanzar tiempo. */
  enfocar?(foco: FocoAt): void;
  /** Vuelve a armarse para otro tamaño de pantalla. */
  rebuild(): void;
  /** Dibuja el cartel una vez a una textura que se tira: ver `warmUp`. */
  warm(): void;
}

/** Lo que mide `?auditar=identidad`: cuándo se leyó por primera vez cada nombre. */
interface Identidad {
  n: number;
  /** Segundos desde que arrancó el juego, o -1 si no se leyó antes del ganador. */
  vistos: number[];
  /**
   * Lo mismo, pero solo cuando se leyó con su apellido (la forma del juego, el
   * nombre y el primer apellido, o el nombre entero): lo que promete la carrera
   * de hasta 30. Solo con la inicial no cuenta. -1 si no se leyó así.
   */
  completos: number[];
  /** Cuándo salió el cartel del ganador; lo que se lee después no cuenta. */
  revelado: number | null;
  muestras: number;
}

/**
 * `?auditar=identidad`, para `scripts/audit-identidad.mjs`: qué nombres se
 * llegan a leer antes de que salga el ganador. Cada persona tiene que poder
 * saber en dos segundos si sigue en juego, y la forma más directa es ver su
 * nombre (auditoría de los juegos, 4 de octubre de 2026).
 *
 * Recorre los textos de la escena, del HUD y de pasar lista, no los del
 * cartel del ganador.
 * Un nombre cuenta si se ve entero en pantalla, con opacidad de 0,6 o más y
 * una letra que llegue a la regla de la sala (`seLee` en `letra.ts`: 28 px de letra en 1080 y 17 en un celular parado: la misma
 * vara de `audit-legible`, no el alto de la caja del texto). Las formas cortas ("María Gutiérrez", "María G.")
 * cuentan solo si no se confunden con otro nombre.
 *
 * `dibujados` son los nombres que el juego dibuja fuera de PixiJS (la ruleta en 3D los pinta en el disco), ya medidos
 * en la pantalla después de la cámara (`nombresDibujados`): cuentan con la misma vara (`dibujadoSeLee`).
 */
function identidadDe(names: string[]): { estado: Identidad; mirar: (raices: Container[], ahora: number, sw: number, sh: number, dibujados?: readonly NombreDibujado[]) => void } {
  const norm = (s: string): string => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  const nombres = names.map(norm);
  const exactos = new Map<string, number[]>();
  nombres.forEach((nm, i) => exactos.set(nm, [...(exactos.get(nm) ?? []), i]));
  // Para el nombre entero: las mismas letras en el mismo orden, sin mirar los espacios. Un nombre
  // largo sin espacios se parte en dos líneas después de un guion bajo, y el salto de línea no
  // estaba en el nombre: sigue siendo el nombre entero.
  const sinEspacios = (s: string): string => norm(s).replace(/\s+/g, "");
  const enteros = new Map<string, number[]>();
  names.forEach((nm, i) => enteros.set(sinEspacios(nm), [...(enteros.get(sinEspacios(nm)) ?? []), i]));
  // La forma del juego y la de la inicial, separadas en toda la lista: cada una es de una sola persona.
  const iniciales = new Map<string, number>();
  planNombres(names).formas.forEach(([, inicial, apellido], i) => {
    const k = sinEspacios(apellido);
    if (!enteros.get(k)?.includes(i)) enteros.set(k, [...(enteros.get(k) ?? []), i]);
    iniciales.set(sinEspacios(inicial), i);
  });
  const memo = new Map<string, number>();
  const quien = (txt: string): number => {
    const s = norm(txt);
    const hecho = memo.get(s);
    if (hecho !== undefined) return hecho;
    let hit = -1;
    const ex = exactos.get(s);
    const entero = enteros.get(sinEspacios(s));
    if (ex) hit = ex.length === 1 ? (ex[0] as number) : -1;
    // El nombre partido en dos líneas donde no había un espacio (después de un guion bajo).
    else if (entero) hit = entero.length === 1 ? (entero[0] as number) : -1;
    else if (iniciales.has(sinEspacios(s))) hit = iniciales.get(sinEspacios(s)) as number;
    else {
      const ts = s.split(" ").map((x) => x.replace(/[.…]+$/, "")).filter(Boolean);
      for (let i = 0; ts.length && i < nombres.length; i++) {
        const ns = (nombres[i] as string).split(" ");
        if (ts.length > ns.length) continue;
        const ok = ts.every((a, j) => (j < ts.length - 1 ? a === ns[j] : (ns[j] ?? "").startsWith(a)));
        if (!ok) continue;
        if (hit >= 0) {
          hit = -1;
          break;
        }
        hit = i;
      }
    }
    memo.set(s, hit);
    return hit;
  };
  const estado: Identidad = { n: names.length, vistos: names.map(() => -1), completos: names.map(() => -1), revelado: null, muestras: 0 };
  /** El nombre `texto`, de la persona `i`, se leyó ahora: la primera vez, y con su apellido si es la forma entera. */
  const anotar = (i: number, texto: string, ahora: number): void => {
    if ((estado.vistos[i] as number) < 0) estado.vistos[i] = ahora;
    // Con su apellido: la forma del juego o el nombre entero (el salto de línea de un nombre partido en dos cuenta como espacio).
    const unico = enteros.get(sinEspacios(texto));
    if (unico?.length === 1 && unico[0] === i && (estado.completos[i] as number) < 0) estado.completos[i] = ahora;
  };
  const mirar = (raices: Container[], ahora: number, sw: number, sh: number, dibujados: readonly NombreDibujado[] = []): void => {
    if (estado.revelado !== null) return;
    estado.muestras++;
    for (const d of dibujados) {
      if (!dibujadoSeLee(d, sw, sh)) continue;
      const i = quien(d.texto);
      if (i >= 0) anotar(i, d.texto, ahora);
    }
    const visitar = (c: Container, alfa: number): void => {
      if (!c.visible || !c.renderable) return;
      const a = alfa * c.alpha;
      if (a < 0.05) return;
      if (c instanceof Text) {
        const i = a >= 0.6 ? quien(c.text) : -1;
        if (i >= 0 && ((estado.vistos[i] as number) < 0 || (estado.completos[i] as number) < 0)) {
          const b = c.getBounds();
          // La letra, como en `audit-legible` (tamaño de fuente por la escala con que se dibuja), y no el alto de la caja.
          const escala = Math.hypot(c.worldTransform.a, c.worldTransform.b);
          const letraPx = (parseFloat(String(c.style.fontSize)) || 0) * (Number.isFinite(escala) ? escala : 1);
          if (seLee(letraPx, sw, sh) && b.x >= 0 && b.y >= 0 && b.x + b.width <= sw && b.y + b.height <= sh) anotar(i, c.text, ahora);
        }
        return;
      }
      for (const ch of c.children) visitar(ch as Container, a);
    };
    for (const r of raices) visitar(r, 1);
  };
  return { estado, mirar };
}

/**
 * Los márgenes que el sistema reserva (muesca, esquinas redondeadas, barra de
 * gestos), en píxeles de la ventana. Se leen del CSS (`env(safe-area-inset-*)`),
 * que solo vale algo con `viewport-fit=cover` (index.html).
 */
/** `--reserva-abajo`: lo que la página deja siempre a la vista debajo del juego, como el nombre de quien mira en su celular. */
export function leerZonaSegura(): { top: number; right: number; bottom: number; left: number } {
  const cero = { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof document === "undefined" || !document.body) return cero;
  const sonda = document.createElement("div");
  sonda.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) calc(env(safe-area-inset-bottom,0px) + var(--reserva-abajo,0px)) env(safe-area-inset-left,0px)";
  document.body.appendChild(sonda);
  const cs = getComputedStyle(sonda);
  const z = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  sonda.remove();
  return z;
}

/** Avisa cuando hay que volver a leerla: cambió la pantalla, o lo que la página reserva abajo con el juego ya andando. */
export function alCambiarLaZonaSegura(hacer: () => void): () => void {
  const cuando = ["resize", "orientationchange", "tinkazo:reserva"];
  for (const e of cuando) addEventListener(e, hacer);
  return () => cuando.forEach((e) => removeEventListener(e, hacer));
}

/** Hasta dónde crece a lo ancho la ficha de un nombre antes de pasar a dos renglones, en unidades de su letra (12). */
const ANCHO_FICHA = 168;

/** Lo que un juego pide al montar el estadio. */
export interface MountOptions {
  /** La música del juego: la andina de siempre, salvo que pida otra. */
  music?: MusicStyle;
  /**
   * El fondo del lienzo sin pintar, para que se vea otro dibujo debajo (el 3D de la carrera, que se
   * ve por defecto donde se puede). Hay que pedirlo al crear el lienzo: después no se puede cambiar.
   */
  transparente?: boolean;
}

export async function mountPixi(beacon: Beacon, done: () => void, onSkip: () => void, opts: MountOptions = {}): Promise<PixiStage | null> {
  if (skipMotion()) return null;
  mirarElResalte();
  const ov = $("stadium");
  const base = $<HTMLCanvasElement>("race-canvas");
  const commentEl = $("commentary");
  commentEl.textContent = "";
  commentEl.classList.remove("grito");
  const lectorEl = $("commentary-sr");
  lectorEl.textContent = "";
  $("st-round").textContent = `${t("seed")} ${beacon.round}`;

  // El lienzo de siempre queda escondido; PixiJS dibuja en uno propio, porque
  // un lienzo que ya dio un contexto 2D no puede dar uno de WebGL.
  base.style.visibility = "hidden";
  delete base.dataset.cartel;
  delete base.dataset.mitad;
  // La hora del arranque y de la corona son de este show (las lee el recorrido de los espectadores).
  delete base.dataset.arranco;
  delete base.dataset.corona;
  delete base.dataset.retenido;
  document.getElementById("pixi-canvas")?.remove();
  /** El lienzo de los nombres. Cambia una sola vez como mucho, si la placa se cae y no vuelve (`otro-lienzo.ts`). */
  let view = document.createElement("canvas");
  view.id = "pixi-canvas";
  base.after(view);

  let s0 = parseInt(beacon.randomness.slice(0, 8), 16) | 0;
  const rng = (): number => {
    s0 = (s0 + 0x6d2b79f5) | 0;
    let q = Math.imul(s0 ^ (s0 >>> 15), 1 | s0);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
  setPickSeed(rng);

  // Con la cara nueva (`../cara.ts`) el show siempre es de noche, y ninguna persona va de amarillo antes de que alguien gane.
  const mundo = conMundo();
  const dark = showDeNoche();
  const cs = getComputedStyle(document.documentElement);
  const P = LCOLORS.filter((v) => !mundo || v !== "--yellow").map((v) => hex(cs.getPropertyValue(v)));

  const app = new Application();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // El modo para compartir se lee al montar el estadio: lo que se elige en el
  // sorteo vale para el próximo show, no cambia uno que ya está corriendo.
  const compartir = paraCompartir();
  // Lo que se dibuja según lo que aguanta el equipo (`calidad.ts`). Por
  // software, sin suavizado de bordes: es lo que más le cuesta a un equipo sin
  // placa, y no se puede apagar después de arrancar.
  const software = dibujaPorSoftware();
  // `?calidad2d=` fija solo este lienzo: en un celular el 3D abre más liviano y este no (`scripts/probar-celular.mjs`).
  const arranque = nivelInicial(params.get("calidad2d") ?? params.get("calidad"), software);
  let aj = ajustesDe(arranque.nivel, window.devicePixelRatio || 1, compartir);
  // Para que los auditores puedan leer el lienzo entre cuadros. En un sorteo de verdad no lo lee nadie, y guardarlo le hace copiar la
  // pantalla entera a la placa de un celular en cada cuadro.
  const como = { alpha: !!opts.transparente, antialias: !software, preserveDrawingBuffer: ["auditar", "demo", "pose"].some((k) => params.has(k)) };
  try {
    await app.init({
      canvas: view,
      width: innerWidth,
      height: innerHeight,
      antialias: como.antialias,
      resolution: aj.resolucion,
      autoDensity: true,
      backgroundColor: 0x10101c,
      backgroundAlpha: opts.transparente ? 0 : 1,
      autoStart: false,
      preserveDrawingBuffer: como.preserveDrawingBuffer,
      preference: "webgl",
    });
    sinBotonDelMotor(app.renderer);
  } catch (err) {
    // Sin motor no se muestra nada: todo queda como estaba y el sorteo sigue
    // con el motor de siempre.
    view.remove();
    base.style.visibility = "";
    setPickSeed(null);
    throw new PixiInitError(err);
  }
  // La pantalla completa ahora se pide con la tarjeta, así que la ventana pudo
  // cambiar de tamaño mientras el motor arrancaba, antes de que existiera el
  // aviso de resize: se mide de nuevo.
  if (app.screen.width !== innerWidth || app.screen.height !== innerHeight) app.renderer.resize(innerWidth, innerHeight);
  const bg = new Container();
  const scene = new Container();
  const hud = new Container();
  // El cartel del ganador tiene su propia capa: los juegos vacían `hud` cuando
  // cambia el tamaño de la pantalla, y el cartel se rearma solo.
  const podium = new Container();
  // Los nombres de pasar lista tienen su capa: los juegos vacían `hud` cuando
  // cambia el tamaño de la pantalla, y estos se rearman solos.
  const tagLayer = new Container();
  const deQuienesGanan = new Container();
  app.stage.addChild(bg, scene, hud, tagLayer, deQuienesGanan, podium);
  const cam = new Camera().desenfoque(aj.desenfoque);
  // `?auditar=camara`: la cámara y la escena a mano de los auditores
  // (`window.__tinkazo`), para medir el zoom del golpe (`scripts/lib/zoom.mjs`).
  // Sin el parámetro no se expone nada.
  // Los campos «cartel» y «ganador» los llenan la corona y el juego (`ganadorEn`): dónde está el cartel y dónde quien gana.
  // `rotuloDe`: de quién es el texto de cada chip y si es el puente con el nombre entero, para que el auditor
  // (`scripts/audit-ganador-altura.mjs`) cuente solo los nombres finales y no confunda Ana María con María.
  // Sin el parámetro no se crea el registro: `chip()` no anota nada.
  const rotulos = auditaCon("camara") ? new WeakMap<Text, { rol: "puente" | "chip"; original: string }>() : null;
  if (auditaCon("camara") || auditaCon("encuadre")) (window as unknown as { __tinkazo: unknown }).__tinkazo = { aplicacion: app, camara: cam, escena: scene, hud, cartel: null, ganador: null, cuerpoGanador: null, pantalla: () => ({ w: innerWidth, h: innerHeight, top: top(), bottom: bottom() }),
    rotuloDe: (n: unknown) => rotulos?.get(n as Text) ?? null };
  // `?auditar=nino`: la foto de los cinco años no lleva letras (`scripts/audit-nino.mjs`).
  // Mientras `window.__nino.sinLetras` esté prendido, todo texto del motor queda sin
  // dibujar (`renderable`, no `visible`: los juegos mandan la visibilidad), y al
  // apagarlo vuelve. `__ninoRepintar` dibuja el mismo cuadro otra vez sin avanzar
  // el juego. Sin el parámetro no se expone nada y el cuadro no cambia.
  const ninoPedido = auditaCon("nino");
  const letrasOcultas = new Set<Container>();
  const letrasNino = (): void => {
    const sin = !!(window as unknown as { __nino?: { sinLetras?: boolean } }).__nino?.sinLetras;
    if (!sin) {
      for (const h of letrasOcultas) h.renderable = true;
      letrasOcultas.clear();
      return;
    }
    const recorrer = (c: Container): void => {
      for (const h of c.children as Container[]) {
        if (typeof (h as unknown as { text?: unknown }).text === "string") {
          if (h.renderable) {
            h.renderable = false;
            letrasOcultas.add(h);
          }
        } else recorrer(h);
      }
    };
    recorrer(app.stage);
  };
  if (ninoPedido) {
    (window as unknown as { __ninoRepintar: () => void }).__ninoRepintar = () => {
      letrasNino();
      app.renderer.render(app.stage);
    };
  }
  // El nivel queda anotado en el lienzo, para medirlo y para los auditores.
  view.dataset.calidad = arranque.nivel;
  // Si los cuadros empiezan a tardar, baja de nivel en el mismo show y deja
  // anotado para el próximo. Cambiar la resolución redimensiona el lienzo, no
  // la escena: lo que se ve es lo mismo, con menos píxeles.
  const bajarA = (n: Nivel, porPlaca: boolean): void => {
    aj = ajustesDe(n, window.devicePixelRatio || 1, compartir, porPlaca);
    view.dataset.calidad = n;
    cam.desenfoque(aj.desenfoque);
    if (app.renderer.resolution !== aj.resolucion) app.renderer.resize(innerWidth, innerHeight, aj.resolucion);
    aprender(n);
  };
  const gobernador = new Gobernador(arranque.nivel, bajarA, arranque.fijo);
  // `?auditar=identidad`: ver `identidadDe`. Se arma con los nombres del primer cartel.
  const identPedida = auditaCon("identidad");
  // `?auditar=mezcla`: el instante del revelado, para que el auditor de mezcla
  // compare lo que suena antes y después del ganador.
  const mezclaPedida = auditaCon("mezcla");
  let ident: ReturnType<typeof identidadDe> | null = null;
  /** Los nombres que el juego dibuja fuera de PixiJS (`nombresDibujados`), para la misma medida. */
  let dibujados: (() => readonly NombreDibujado[]) | null = null;
  let relojId = 0;
  let cuadros = 0;
  let picoAnotado = -1;

  // El estadio aparece recién con el juego armado y el primer cuadro
  // dibujado, justo antes de que corra el bucle (ver `run`). Dos razones:
  // arrancar el motor tarda distinto en cada carga, y si el estadio se
  // mostraba antes, el primer cuadro del juego caía en otro momento de cada
  // corrida y el auditor exigente comparaba dos corridas desfasadas; y entre
  // mostrarlo y el primer cuadro la sala veía el lienzo vacío, hasta dos
  // segundos en un celular lento (auditoría del stack, 29 de septiembre de 2026).
  let shown = false;
  const show = (): void => {
    if (shown) return;
    shown = true;
    ov.style.display = "block";
    document.body.style.overflow = "hidden";
    // La escena de quien ganó va por encima del estadio, en la página: si hay que pedir la pantalla completa, es de la página entera.
    takeOverScreen(mundo ? document.documentElement : ov);
    registerSkip(onSkip);
  };

  /**
   * Las caras: el emblema de 7 por 7 celdas de `avatar.ts`, pasado a textura.
   * En un lienzo de 48 px las celdas salían de 6 o 7 px, desparejas, y
   * agrandadas con filtro lineal se veían blandas; más que nada la del cartel
   * del ganador, que mide 76 px en 720 y 152 en 1440, la que mira toda la sala
   * (21 de octubre de 2026). Ahora cada celda mide un número entero de píxeles
   * y el lienzo es potencia de dos, para que tenga mipmaps en cualquier placa:
   * las caras chicas se achican sin titilar. Las primeras 64 personas que
   * aparecen tienen la cara de 128 (las cartas de "De pie" la muestran grande);
   * las demás, de 64: con doscientas las caras son chicas, y la memoria de la
   * placa es la del celular. La del cartel tiene su textura de 256: son pocas,
   * una por premio.
   */
  const texturas: Texture[] = [];
  const caras = (lado: number, celda: number, delCartel = false): ((name: string) => Texture) => {
    const memo = new Map<string, Texture>();
    const m = Math.floor((lado - 7 * celda) / 2);
    return (name) => {
      let tx = memo.get(name);
      if (!tx) {
        // Con la cara nueva, la persona en vez del emblema.
        const suyo = (delCartel && caraDelShow()?.muneco?.(name, lado)) || (caraDelShow() ? caraDelShow()?.retrato(name, lado) : caraDeRespaldo(name, lado));
        const c = suyo ?? document.createElement("canvas");
        const cx = suyo ? null : c.getContext("2d");
        if (cx) {
          c.width = c.height = lado;
          cx.fillStyle = avatarColor(name);
          cx.fillRect(0, 0, lado, lado);
          drawAvatar(cx, name, m, m, 7 * celda);
        }
        tx = new Texture({ source: new CanvasSource({ resource: c, autoGenerateMipmaps: true, scaleMode: "linear" }) });
        memo.set(name, tx);
        texturas.push(tx);
      }
      return tx;
    };
  };
  const caraMedia = caras(128, 18);
  const caraChica = caras(64, 9);
  const caraGrande = caras(256, 36, true);
  const tallaDe = new Map<string, (name: string) => Texture>();
  const face = (name: string): Texture => {
    let talla = tallaDe.get(name);
    if (!talla) {
      talla = tallaDe.size < 64 ? caraMedia : caraChica;
      tallaDe.set(name, talla);
    }
    return talla(name);
  };

  // Se lee una vez y cuando cambia (`../mide-la-pantalla.ts`): preguntárselo al navegador en cada uso era lo más caro del cuadro.
  medirLaPantalla();
  const sw = anchoDeLaPantalla;
  const sh = altoDeLaPantalla;
  const portrait = (): boolean => sh() > sw() * 1.1;
  const u = (): number => (portrait() ? Math.min(sw() / 420, sh() / 900) : sh() / 720);
  // La zona segura de la pantalla (muescas y barra de gestos de un celular): el
  // juego no pone nada importante debajo. Vale cero donde no hay muesca, así que
  // en una computadora el diseño es el de siempre.
  let seguro = leerZonaSegura();
  const lados = (): Lados => ({ izq: seguro.left, der: seguro.right });
  const dejarLaZona = alCambiarLaZonaSegura(() => (seguro = leerZonaSegura()));
  const top = (): number => (sw() <= 520 ? 100 : 82) + seguro.top;
  const bottom = (): number => (sw() <= 520 ? 118 : 106) + seguro.bottom;
  const letra = (px: number): number => px * Math.min(2, u()) * (compartir ? 1.2 : 1);

  // Los textos se dibujan al doble: la cámara se acerca hasta 1,5× o más sobre
  // el ganador, y un nombre dibujado a la resolución de la pantalla se veía
  // borroso justo ahí (el sapo, 4 de octubre de 2026). El tope en 3 cuida la
  // memoria en pantallas de alta densidad.
  const textRes = Math.min(3, dpr * 2);
  const text = (s: string, style: TextStyleOptions): Text =>
    new Text({ text: s, style: { fontFamily: FONT, ...style }, resolution: textRes });

  /**
   * La guardia de los nombres (revisión visual del 21 de octubre de 2026): en
   * un celular, el sapo y la carrera dejaban nombres cortados contra el borde,
   * y cada juego acomoda los suyos a su manera. Esta es la última palabra, la
   * misma para todos: antes de dibujar cada cuadro, un chip con nombre que
   * asoma cortado por el borde de la pantalla, o metido debajo de la barra de
   * arriba o de la caja del relator, se corre lo justo para verse entero; y si
   * para eso tendría que alejarse más de la mitad de su tamaño de donde lo
   * puso el juego, en ese cuadro no se dibuja. Un nombre se ve entero o no se
   * ve (`guardiaNombre`, en `encuadre.ts`).
   *
   * No toca lo que el juego decide (el alfa, si se ve): para no dibujar un
   * chip le apaga `renderable` solo en ese cuadro, y lo vuelve a prender en el
   * siguiente. Las medidas de PixiJS no miran `renderable`, así que un juego
   * que mide sus chips mide lo mismo.
   */
  const chipsVivos = new Set<Container>();
  const sinDibujar: Container[] = [];
  /** De quién es cada chip (el nombre entero), para darle prioridad al que nombra el relator. */
  const dueno = new WeakMap<Container, readonly string[]>();
  /** Los juegos del kit piden la pasada de separación avisando dónde está su contador (`reservarContador`). */
  let separarNombres = false;
  let vedaContador: readonly RectNombre[] = [];
  /** Lo que el juego pidió no tapar al poner sus nombres en este cuadro (`tags`: el contador, los ojos del palo): la pasada final también lo respeta. */
  let vedasDelCuadro: RectNombre[] = [];
  /**
   * Hasta dónde llega un nombre por abajo: la franja del relator o, si una frase
   * larga lo hizo crecer más que ella, su borde de arriba de verdad. La ruta del
   * Trueque, en tres o cuatro renglones en un celular, tapaba nombres que la
   * franja dejaba pasar (21 de octubre de 2026). `offsetTop` no mira el
   * acercamiento con que entra cada frase.
   */
  let animacionRelator: Animation | null = null;
  // Medirlo obliga al navegador a acomodar la página en medio del cuadro. Cambia con lo que dice y con la pantalla: el resto de los cuadros
  // vale lo medido, y dos veces por segundo se mira de nuevo por si la letra terminó de bajar.
  let relatorDe = "", relatorEn = 0, relatorArriba = 0;
  const pisoRelator = (): number => {
    if (!commentEl.textContent) return Infinity;
    const de = `${commentEl.className}|${sw()}x${sh()}|${commentEl.textContent}`, ahora = performance.now();
    if (de !== relatorDe || ahora - relatorEn > 500) [relatorDe, relatorEn, relatorArriba] = [de, ahora, commentEl.offsetTop];
    return relatorArriba - 4;
  };
  const piso = (): number => Math.min(sh() - bottom(), pisoRelator());
  /** Si el chip se dibuja de verdad: él y todos los de arriba, visibles y colgados de la escena. */
  const seDibuja = (c: Container): boolean => {
    let a = 1;
    for (let p: Container | null = c; p; p = p.parent) {
      if (!p.visible || !p.renderable) return false;
      a *= p.alpha;
      if (p === app.stage) return a >= 0.05;
    }
    return false;
  };
  const guardia = (): void => {
    for (const c of sinDibujar) if (!c.destroyed) c.renderable = true;
    sinDibujar.length = 0;
    const W = sw(), H = sh();
    const zona = { x0: 2 + seguro.left, y0: top(), x1: W - 2 - seguro.right, y1: piso() };
    const correr = (c: Container, dx: number, dy: number): void => {
      const padre = c.parent;
      if (!padre || (dx === 0 && dy === 0)) return;
      const g = padre.toGlobal(c.position);
      const l = padre.toLocal({ x: g.x + dx, y: g.y + dy });
      c.position.set(l.x, l.y);
    };
    for (const c of chipsVivos) {
      if (c.destroyed) {
        chipsVivos.delete(c);
        continue;
      }
      if (!seDibuja(c)) continue;
      const b = c.getBounds();
      const g = guardiaNombre({ x: b.x, y: b.y, w: b.width, h: b.height }, zona, W, H);
      if (g.tipo === "nada") continue;
      if (g.tipo === "tapar") {
        c.renderable = false;
        sinDibujar.push(c);
        continue;
      }
      if (g.s < 1) {
        // Más grande que lo que se ve: se achica, se vuelve a medir y se corre.
        c.scale.set(c.scale.x * g.s, c.scale.y * g.s);
        const b2 = c.getBounds();
        const m = meter({ x: b2.x, y: b2.y, w: b2.width, h: b2.height }, zona);
        if (m) correr(c, m.dx, m.dy);
      } else correr(c, g.dx, g.dy);
    }
    if (separarNombres) separar(zona.y0, zona.y1, correr);
  };

  /**
   * Una última pasada con los nombres ya puestos y metidos en la pantalla: dos que se pisan se separan (el de menos
   * prioridad se corre arriba o abajo) y uno no tapa el contador; si no cabe, no se dibuja en ese cuadro. La prioridad
   * la tiene el que nombra el relator y, después, el que se ve más (el alfa); a igualdad, el orden en que nacieron.
   */
  const separar = (y0: number, y1: number, correr: (c: Container, dx: number, dy: number) => void): void => {
    const habla = (commentEl.textContent ?? "").toLowerCase();
    const vivos: Container[] = [];
    // Los nombres de quienes ganan ya tienen su lugar: no se corren, y los demás los esquivan.
    const puestos: RectNombre[] = [];
    for (const c of chipsVivos) {
      if (c.destroyed || !seDibuja(c)) continue;
      if (c.label !== NOMBRE_PUESTO) vivos.push(c);
      else puestos.push(((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height }))(c.getBounds()));
    }
    const cajas = vivos.map((c) => {
      const b = c.getBounds();
      const loNombra = (dueno.get(c) ?? []).some((nm) => nm !== "" && habla.includes(nm.toLowerCase()));
      return { x: b.x, y: b.y, w: b.width, h: b.height, prioridad: (loNombra ? 100 : 0) + 10 * c.alpha };
    });
    const res = separarEtiquetas(cajas, { y0, y1 }, [...vedaContador, ...vedasDelCuadro, ...puestos]);
    vedasDelCuadro = [];
    vivos.forEach((c, i) => {
      const r = res[i];
      if (!r) return;
      if (r.callar) {
        c.renderable = false;
        sinDibujar.push(c);
      } else if (r.dy !== 0) correr(c, 0, r.dy);
    });
  };

  /** El personaje de una persona para su rótulo, sin fondo. Uno por persona. */
  const rotulosDe = new Map<string, Texture>();
  const figuraDelRotulo = (name: string): Texture | null => {
    let tx = rotulosDe.get(name);
    if (tx) return tx;
    const c = caraDelShow()?.figura(name, 76);
    if (!c) return null;
    tx = new Texture({ source: new CanvasSource({ resource: c, autoGenerateMipmaps: true, scaleMode: "linear" }) });
    rotulosDe.set(name, tx);
    texturas.push(tx);
    return tx;
  };

  const chip = (name: string, scale = 1, faceOf = name, textura: Texture | null = null, conCara = true, ancho?: number, completo = false): Container => {
    const k = u() * scale * CHIP_SCALE * (compartir ? 1.2 : 1);
    const c = new Container();
    chipsVivos.add(c);
    dueno.set(c, [name, faceOf]);
    const label = text(name, { fontSize: 12 * k, fontWeight: "800", fill: mundo ? CREAM : INK });
    rotulos?.set(label, { rol: completo ? "puente" : "chip", original: faceOf });
    // En los renglones que haga falta, sin cortar el nombre ni achicarlo. El completo (el puente hasta el cartel) tiene todo el
    // ancho; el del juego, lo que mide una ficha de unas veinte letras.
    const anchoMax = sw() - 12 - (conCara ? 32 : 14) * k;
    const a = ajustarEnRenglones(name, completo ? anchoMax : Math.min(anchoMax, ancho === undefined ? ANCHO_FICHA * k : Math.max(1, ancho - (conCara ? 32 : 14) * k)), (s) => {
      label.text = s;
      return label.width;
    }, 1);
    label.text = a.lineas.join("\n");
    const alto = a.lineas.length > 1 ? Math.max(22 * k, label.height + 7 * k) : 22 * k;
    const rotulo = mundo && !textura ? figuraDelRotulo(faceOf) : null;
    const av = new Sprite(textura ?? rotulo ?? face(faceOf));
    av.width = av.height = 16 * k;
    av.position.set(5 * k, 3 * k);
    // La persona asoma por arriba del rótulo, parada en su borde.
    if (rotulo) {
      av.width = av.height = 24 * k;
      av.position.set(0, alto - 24 * k);
    }
    label.position.set((conCara ? 25 : 7) * k, 3.5 * k);
    const w = label.width + (conCara ? 32 : 14) * k;
    const bgc = mundo ? placaDelShow(new Graphics(), 0, 0, w, alto, 7 * k, 1.5 * k) : new Graphics()
      .roundRect(3 * k, 3 * k, w, alto, 5 * k)
      .fill(INK)
      .roundRect(0, 0, w, alto, 5 * k)
      .fill(dark ? CREAM : 0xffffff)
      .stroke({ width: (compartir ? 3 : 2) * k, color: INK });
    if (conCara) c.addChild(bgc, av, label);
    else {
      av.destroy();
      c.addChild(bgc, label);
    }
    c.pivot.set(0, alto / 2);
    return c;
  };

  const mark = (key: string, value: string): void => {
    base.dataset[key] = value;
    view.dataset[key] = value;
  };
  /** Ya se vio el cartel de quien gana en este show. */
  let coronaVista = false;
  /** Quien ganó se ve en la escena de la cara nueva (`../cara.ts`) y no en el cartel del estadio. */
  let enLaEscena = false;
  /** El momento decisivo que dijo el juego (`decisivoEn`), en su propio reloj. */
  let decisivo: { reloj: () => number; desde: number; video?: FinalParaElVideo } | null = null;
  /** La hora en que se ve quién gana, si el juego la dijo (`coronaEn`). */
  let coronaCae: (() => number) | null = null;

  let rafId = 0;
  let dead = false;
  /** El mundo se ve detrás del título (cara nueva) y el juego todavía no larga. */
  let previo = false;
  let porDecir: [msg: string, heat: number, grito: boolean] | null = null;
  let loopFn: ((dt: number, now: number) => void) | null = null;
  const resizers: (() => void)[] = [];
  const cleaners: (() => void)[] = [dejarLaZona];
  const crowns: Crown[] = [];
  const onResize = (): void => {
    app.renderer.resize(innerWidth, innerHeight);
    for (const c of crowns) c.rebuild();
    for (const f of resizers) f();
  };
  addEventListener("resize", onResize);

  // The GPU can drop textures while the tab is hidden (mobile). Pixi uploads
  // them again on its own; the winner plate and the chips need a rebuild.
  // Cheap path (tab back, context intact): only the crowns, no game resizers,
  // no camera. Heavy path (context restored): full resize, camera pose kept
  // so the shot does not snap.
  const repaint = (full: boolean): void => {
    if (dead) return;
    try {
      if (full) {
        const pose = cam.snapshot();
        try {
          onResize();
        } finally {
          cam.restore(pose);
        }
      } else {
        for (const c of crowns) c.rebuild();
      }
      app.renderer.render(app.stage);
    } catch {
      /* the loop goes on; a failed recovery must not skip done() */
    }
  };
  const mirarLaPlaca = (): (() => void) => watchRecovery(view, document, { onReturn: () => repaint(false), onRestore: () => repaint(true) });
  let stopWatching = mirarLaPlaca();
  // Si no se la devuelven, los nombres siguen en otro lienzo, como el 3D (`../tres/rearmar.ts`).
  cleaners.push(cuidarElLienzo(view, () => {
    const nuevo = dead ? null : pasarAOtroLienzo(app.renderer as WebGLRenderer, view, como);
    if (!nuevo) return null;
    stopWatching();
    view = nuevo;
    stopWatching = mirarLaPlaca();
    repaint(true);
    view.style.visibility = "";
    return view;
  }));

  /**
   * Lo que cuesta la primera vez, pagado antes de mostrar el estadio: el
   * desenfoque de la cámara (su compilación congelaba el primer zoom), el
   * nombre del ganador dibujado a textura (se rasterizaba en el cuadro del
   * revelado, el que toda la sala está mirando) y un primer dibujo de la
   * escena armada, con sus texturas ya en la placa. Si algo de esto falla, se
   * paga en el primer cuadro, como antes.
   */
  const warmUp = (): void => {
    // La música arma su sala (el eco sale de una respuesta al impulso de un
    // segundo y medio) antes de que se vea el estadio: armarla en el primer
    // cuadro lo congelaba.
    startMusic(parseInt(beacon.randomness.slice(8, 16), 16), opts.music);
    try {
      cam.warm(app.renderer);
      for (const c of crowns) c.warm();
      app.renderer.render(app.stage);
    } catch {
      /* se paga después, en su momento */
    }
    calibrar();
  };

  /**
   * Antes de mostrar el estadio, con la escena ya armada: cuánto tarda la placa
   * en dibujarla sin y con el desenfoque pleno (la mediana de tres, esperando a
   * que termine con la lectura de un píxel). Si el desenfoque le cuesta
   * demasiado, el show arranca en media; si ni sin él le da, en baja
   * (`nivelMedido`). Pasa mientras la sala lee la tarjeta de cómo se juega.
   * Con el reloj cambiado del auditor exigente el reloj no avanza adentro de un
   * cuadro, todo mide cero y la misma ronda se dibuja igual.
   */
  const calibrar = (): void => {
    if (arranque.fijo || gobernador.nivel !== "alta") return;
    const gl = (app.renderer as Partial<WebGLRenderer>).gl;
    if (!gl) return;
    const px = new Uint8Array(4);
    const mediana = (v: number[]): number => v.sort((a, b) => a - b)[1] ?? 0;
    /** Lo que tarda el cuadro entero y lo que se lleva el código antes de esperar a la placa. */
    const medir = (filtros: Filter[] | null): { total: number; codigo: number } => {
      const total: number[] = [];
      const codigo: number[] = [];
      for (let i = 0; i < 3; i++) {
        scene.filters = filtros;
        const t0 = performance.now();
        app.renderer.render(app.stage);
        codigo.push(performance.now() - t0);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        total.push(performance.now() - t0);
      }
      return { total: mediana(total), codigo: mediana(codigo) };
    };
    try {
      const sin = medir(null);
      const con = medir(cam.filtrosDePrueba(sw(), sh()));
      scene.filters = null;
      view.dataset.calibrado = `${sin.codigo.toFixed(1)}+${(sin.total - sin.codigo).toFixed(1)}/${con.total.toFixed(1)}`;
      const n = nivelMedido("alta", sin.total, con.total);
      if (n !== "alta") {
        gobernador.nivel = n;
        bajarA(n, esPorPlaca(sin.codigo, sin.total));
      }
    } catch {
      scene.filters = null;
    }
  };

  /** Lo que mide de alto el cartel de la corona armada, para `placaBajo`. */
  let cartelAlto: { m: number; k: number; ph: number; pw: number; muchos: boolean } | null = null;
  /** El foco de la corona va sobre un 3D que arrancó (`focoSobreTres`). Sin el pedido, el foco es el del 2D. */
  let focoTres = false;
  /** El mundo sin WebGL, para cuando el 3D no arranca o se cae y no vuelve. */
  const relevo = relevoDelEstadio(ov, dark, beacon.randomness);
  /** Las vistas de foco ya armadas sobre el 3D: si el 3D cae al 2D, pasan al foco del 2D (`focoDel2D`). */
  const focosTres: FocoVista[] = [];
  /** Dónde está quien gana en la pantalla, según el juego (`ganadorEn`): de ahí sale en la escena de la cara nueva. */
  let ganadorAhora: (() => { x: number; y: number; w: number; h: number } | null) | null = null;
  const enSuLugar = (): { x: number; y: number; r: number } | null => {
    const b = ganadorAhora?.();
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.max(b.w, b.h) / 2 } : null;
  };
  /** La superficie del cartel en pantalla, el puente con el nombre completo y si el cartel ya lo muestra legible (`despejarGanador`). */
  let fondoGanador: () => { x: number; y: number; w: number; h: number } | null = () => null;
  let nombrePrevio: Container | null = null, textoGanador = "";
  let nombreListo = (): boolean => false;

  const crown = (names: string[], winners: readonly number[], conFoco = false, caraPropia?: (persona: number) => Texture | null, opciones: OpcionesCorona = {}): Crown => {
    relevo.gente(names, winners);
    if (identPedida && !ident) {
      ident = identidadDe(names);
      (window as unknown as { __identidad: Identidad }).__identidad = ident.estado;
    }
    const root = new Container();
    podium.addChild(root);
    const flash = new Graphics();
    // El papel picado son rectángulos blancos teñidos (`papel-picado.ts`): se
    // arman una vez y en cada cuadro solo se mueven, sin volver a dibujar.
    const confetti = new Container();
    const tiras: Sprite[] = [];
    const plate = new Container();
    // El foco va debajo del papel picado y del cartel: lo que oscurece es la
    // escena, nunca el nombre.
    const vista = conFoco ? new FocoVista(focoTres) : null;
    if (vista) {
      focosTres.push(vista);
      cleaners.push(() => {
        const i = focosTres.indexOf(vista);
        if (i >= 0) focosTres.splice(i, 1);
      });
    }
    root.addChild(...(vista ? [vista.root] : []), confetti, plate, flash);
    const tl = gsap.timeline({ paused: true });
    /** Cuándo empieza a crecer el cartel en su línea de tiempo: antes va el destello. */
    const entraCartel = 0.12;
    cleaners.push(() => tl.kill());
    if (vista) cleaners.push(() => vista.soltar());
    const all = winnerNames(names, winners);
    textoGanador = nombreDeLaFicha(all);
    // El show de un solo lugar con un premio por lugar (issue #630): el cartel dice quién gana y qué se lleva. En los
    // demás, nada, y el cartel queda como siempre.
    const premioDelShow = premioDelCartel(estado.frozen?.prize ?? "", lugarDelShow()?.lugar);
    /** El modo del sorteo, fijo para toda la corona: el tope de nombres del cartel depende de él. */
    const deTurnos = esResultadoDeTurnos();
    /** Cuándo entra cada premio después del primero, en segundos de la corona. */
    let entradas: number[] = [];
    const sonados = new Set<number>();
    /** Cuántos nombres entran enteros en el cartel: baja de a uno si con todos se sale de la pantalla. */
    let tope = Infinity;
    /** Los nombres no entraron en el cartel de siempre: van en el de muchos (`cartel-de-varios.ts`). */
    let apretados = false;
    /** La letra con que quedó el nombre más achicado del cartel, para saber cuándo ya se lee (`nombreListo`). */
    let letraDelCartel = 0;
    const build = (): void => {
      plate.removeChildren().forEach((c) => c.destroy({ children: true }));
      nombrePrevio?.destroy({ children: true });
      nombrePrevio = null;
      flash.clear().rect(0, 0, sw(), sh()).fill(0xffffff);
      const k = u();
      // En una ronda de stand nadie gana nada («SALIÓ», nunca «GANA») y en un orden de turnos tampoco: es «EL ORDEN».
      const rotulo = rotuloDelPanel(getLang(), all.length, { stand: enStand(), turnos: esResultadoDeTurnos() });
      const title = text(rotulo, {
        fontFamily: MONO, fontSize: letra(LEGIBLE.prin), fontWeight: "900", fill: INK, letterSpacing: 3 * k,
      });
      // El tope de nombres (`nombresEnCartel`, `stage-cartel.ts`): hasta ocho en un orden de turnos — seis en un celular
      // vertical, donde no caben ocho filas — y en un sorteo de premios todos hasta diez, y con más, tres. Con más, los
      // primeros y «y N más». El relato no contradice: en un orden no nombra a nadie («El orden quedó listo») y en los premios
      // nombra a los mismos (`winnersLabel`, `overlay.ts`).
      // Van enteros: si con nombres muy largos no entran todos, se muestran menos y se dice cuántos más.
      const nombres = Math.min(tope, nombresEnCartel(all.length, deTurnos, portrait()));
      const resto = all.length - nombres;
      const lines = resto > 0 ? [...all.slice(0, nombres), getLang() === "es" ? `y ${resto} más` : `and ${resto} more`] : all;
      const big = lines.length === 1;
      if (!big && !deTurnos && (apretados || nombres > DE_SIEMPRE)) {
        buildVarios(title, lines, nombres);
        return;
      }
      // Con varios premios, el primero un poco más grande y cada uno con su
      // cara: antes eran renglones chicos e iguales, sin cara, y desde el fondo
      // no se sabía quién era quién ni cuál era el primero. En un orden, cada
      // nombre del orden lleva su cara; solo el renglón del resto no.
      const conCara = (i: number): boolean => !big && i < nombres;
      const talla = (i: number): number => (big ? 54 : i === 0 ? 46 : 38) * k * (compartir ? 1.2 : 1);
      const nameTexts = lines.map((n, i) =>
        text(conCara(i) ? `${numeroDelPremio(i)}. ${n}` : n, { fontSize: talla(i), fontWeight: "900", fill: INK }),
      );
      // Debajo del nombre, en más chico: Se lleva: Parlante. Solo con un ganador, fuera del stand y de un orden. Nunca más
      // chico que la letra que se lee en el cartel (`letraMinima`, la regla del celular parado).
      const tallaPremio = Math.max(30 * k * (compartir ? 1.2 : 1), letraMinima(k, true));
      const premioTx = premioDelShow && big && !deTurnos && !enStand()
        ? text(`${t("winsPrize")} ${premioDelShow}`, { fontSize: tallaPremio, fontWeight: "800", fill: INK })
        : null;
      const altoPremio = (): number => (premioTx ? premioTx.height + 8 * k : 0);
      const cara = (i: number): number => (conCara(i) ? talla(i) * 1.1 : 0);
      const hueco = (i: number): number => (conCara(i) ? cara(i) + 12 * k : 0);
      const altos = filasCorona(lines.length, k);
      // El cartel entra con un rebote (`REBOTE`: la elástica llega a 1,18 de su tamaño) y un poco girado, y a ese tamaño
      // tiene que entrar en la pantalla: en un celular de 390 rebotaba a 414 y se cortaba contra los dos costados. Su ancho
      // máximo sale de ahí (y no del 86 % de la pantalla de antes), descontando su sombra y lo que da el giro.
      const REBOTE = 1.2;
      const phAprox = 12 * k + title.height + 6 * k + altos.reduce((a, h) => a + h, 0) + altoPremio() + 20 * k;
      const pwMaxDe = (ph: number): number => Math.min(sw() * 0.86, (sw() - 4 - 12 * k) / REBOTE - 0.12 * ph);
      let pwMax = pwMaxDe(phAprox);
      // Con una cara al costado el nombre tiene ~175 px en un celular de 390 y ~160 en uno de 360: una palabra de diez
      // letras o más no entra ni a la letra de la regla y se partía a mitad de palabra («Maximilia / no Paz»). Si pasa,
      // la cara se va arriba, con «GANA», y el nombre usa todo el ancho (unos 100 px más); si aun así no entra, se parte
      // por sílaba, con guion. Solo en vertical y solo si gana el ancho: con un nombre normal el cartel es el de siempre.
      const CARA_ARRIBA = 58;
      /** Solo si un nombre larguísimo no entra a la letra de siempre (30 px en un celular parado): hasta lo menos que pide la regla, 22. */
      const pisoChico = (i: number): number => Math.min(1, LEGIBLE.prinPx / talla(i));
      letraDelCartel = letraMinima(k, true);
      let caraArriba = false;
      if (big && portrait()) {
        const tx0 = nameTexts[0] as Text;
        const nombre0 = lines[0] as string;
        const piso0 = Math.min(1, letraMinima(k, true) / talla(0));
        const medir0 = (x: string): number => {
          tx0.text = x;
          return tx0.width;
        };
        const arribaPh = phAprox + (CARA_ARRIBA - 18) * k;
        const acomodar = (piso: number): ReturnType<typeof acomodarGanador> => acomodarGanador(nombre0, pwMax - 132 * k, pwMaxDe(arribaPh) - 56 * k, medir0, piso, true);
        let r = acomodar(piso0);
        if (r.ajuste.partida) {
          const chico = acomodar(pisoChico(0));
          if (!chico.ajuste.partida) r = chico;
        }
        if (r.caraArriba) {
          caraArriba = true;
          pwMax = pwMaxDe(arribaPh);
        }
        tx0.text = nombre0;
      }
      for (const [i, tx] of nameTexts.entries()) {
        const maxW = pwMax - (big && !caraArriba ? 132 : 56) * k - hueco(i);
        const piso = Math.min(1, letraMinima(k, true) / talla(i));
        if (tx.width <= maxW) continue;
        const nombre = lines[i] as string;
        const prefijo = conCara(i) ? `${numeroDelPremio(i)}. ` : "";
        const medir = (s: string): number => {
          tx.text = prefijo + s;
          return tx.width;
        };
        if (big) {
          // Un solo ganador: el nombre entero en los renglones que haga falta, a su tamaño antes que achicado; nunca bajo la regla.
          let a = ajustarEnRenglones(nombre, maxW, medir, piso);
          if (a.partida) a = ajustarEnRenglones(nombre, maxW, medir, pisoChico(i));
          letraDelCartel = Math.min(letraDelCartel, talla(i) * a.escala);
          tx.text = a.lineas.join("\n");
          tx.style.lineHeight = talla(i) * 1.08;
          tx.scale.set(a.escala);
        } else {
          // Varios premios: el nombre de cada uno también va entero, en dos renglones a la letra más grande que se pueda y, si
          // no alcanza, en los que haga falta hasta la letra de la regla. Nunca una forma más corta.
          const suelto = (s: string): number => { tx.text = s; return tx.width; };
          const dos = ajustarEnRenglones(prefijo + nombre, maxW, suelto, piso, 2);
          const a = dos.partida ? ajustarEnRenglones(prefijo + nombre, maxW, suelto, pisoChico(i)) : dos;
          letraDelCartel = Math.min(letraDelCartel, talla(i) * a.escala);
          tx.text = a.lineas.join("\n");
          tx.style.lineHeight = talla(i) * 1.08;
          tx.scale.set(a.escala);
          altos[i] = Math.max(altos[i] ?? 0, tx.height + 6 * k);
        }
      }
      // Con el nombre en varios renglones el renglón del cartel crece. `width` y `height` de PixiJS ya vienen con la
      // escala puesta: multiplicarlos otra vez por `scale` dejaba el cartel angosto y bajo para el nombre achicado, y el
      // nombre se salía por el costado y por abajo.
      if (big && nameTexts[0]) altos[0] = Math.max(altos[0] ?? 0, nameTexts[0].height + 6 * k);
      // El premio entra en el ancho del nombre: si es largo va en dos renglones, sin bajar de la letra que se lee, y si ni así
      // entra se corta con puntos suspensivos (`premioEnRenglones`). Nunca agranda el cartel más allá de la pantalla.
      if (premioTx) {
        const maxP = pwMax - (caraArriba ? 56 : 132) * k;
        const medirP = (s: string): number => {
          premioTx.text = s;
          return premioTx.width;
        };
        const a = premioEnRenglones(premioTx.text, maxP, medirP, Math.min(1, letraMinima(k, true) / tallaPremio));
        premioTx.text = a.lineas.join("\n");
        premioTx.style.lineHeight = tallaPremio * 1.08;
        premioTx.scale.set(a.escala);
        letraDelCartel = Math.min(letraDelCartel, tallaPremio * a.escala);
      }
      const innerW = Math.max(title.width, ...nameTexts.map((x, i) => x.width + hueco(i)), premioTx?.width ?? 0);
      const lado0 = CARA_ARRIBA * k;
      // Con la cara arriba, «GANA» va a su lado y el cartel es tan ancho como lo más ancho de las dos filas.
      const pw = (caraArriba ? Math.max(innerW, lado0 + 14 * k + title.width) : innerW) + (big && !caraArriba ? 132 : 56) * k;
      const lineH = altos[0] ?? 60 * k;
      // «GANA» es lo principal de la sala (48 px en 1080): los nombres arrancan debajo de él, no encima.
      const arriba = 12 * k + (caraArriba ? Math.max(title.height, lado0) : title.height) + 6 * k;
      const ph = arriba + altos.reduce((a, h) => a + h, 0) + altoPremio() + 20 * k;
      // En un celular parado el relator ocupa hasta tres renglones: el cartel le deja ese lugar.
      // Y con varios premios, un nombre en cuatro renglones o más es un cartel larguísimo: van en el de muchos.
      if (nombres > 1 && (12 * k + ph > altoLibre() || (!deTurnos && nameTexts.some((tx) => tx.text.split("\n").length > 3)))) {
        if (deTurnos) tope = nombres - 1;
        else apretados = true;
        for (const tx of [title, ...nameTexts, ...(premioTx ? [premioTx] : [])]) tx.destroy();
        build();
        return;
      }
      const dy = arriba / 2 - 18 * k;
      const bgp = fondo(pw, ph, k);
      const x0 = -pw / 2 + (big && !caraArriba ? 112 : 28) * k;
      if (big) {
        const propia = caraPropia?.(winners[0] as number) ?? null;
        const av = new Sprite(propia ?? caraGrande(all[0] ?? ""));
        const lado = caraArriba ? lado0 : 76 * k;
        const ax = caraArriba ? x0 : -pw / 2 + 22 * k;
        const ay = caraArriba ? -ph / 2 + 12 * k : -38 * k + dy;
        av.width = av.height = lado;
        av.position.set(ax, ay);
        const border = new Graphics().rect(ax - 2 * k, ay - 2 * k, lado + 4 * k, lado + 4 * k).stroke({ width: 4 * k, color: INK });
        plate.addChild(av);
        // El emblema ya trae su propio borde: el marco de siempre solo va con el glifo cuadrado.
        if (!propia) plate.addChild(border);
      }
      if (caraArriba) title.position.set(x0 + lado0 + 14 * k, -ph / 2 + 12 * k + (lado0 - title.height) / 2);
      else title.position.set(x0, -ph / 2 + 12 * k);
      plate.addChild(title);
      // Cada renglón en su contenedor, para que con varios premios entren de a uno.
      const renglones: Container[] = [];
      let y = -ph / 2 + arriba;
      nameTexts.forEach((tx, i) => {
        const fila = new Container();
        if (conCara(i)) ponerCara(fila, i, cara(i), (altos[i] ?? lineH) / 2 - cara(i) / 2 - 2 * k, k);
        tx.position.set(hueco(i), 0);
        fila.addChild(tx);
        fila.position.set(x0, y);
        y += altos[i] ?? lineH;
        plate.addChild(fila);
        renglones.push(fila);
      });
      if (premioTx) {
        premioTx.position.set(x0, y + 4 * k);
        plate.addChild(premioTx);
      }
      entrar(bgp, pw, ph, k, nameTexts, premioTx, renglones, false);
    };
    /** Lo más abajo que llega el cartel: en un celular parado le deja al relator sus tres renglones. */
    const altoLibre = (): number => sh() - bottom() - (portrait() ? 110 : 8) * u();
    const fondo = (pw: number, ph: number, k: number): Graphics => {
      const bgp = new Graphics()
        .roundRect(-pw / 2 + 10 * k, -ph / 2 + 10 * k, pw, ph, 14 * k)
        .fill(INK)
        .roundRect(-pw / 2, -ph / 2, pw, ph, 14 * k)
        .fill(AMARILLO)
        .stroke({ width: 5 * k, color: INK });
      plate.addChild(bgp);
      return bgp;
    };
    /** La cara de quien ganó el lugar `i`, al costado de su renglón. */
    const ponerCara = (fila: Container, i: number, lado: number, y: number, k: number): void => {
      const propia = caraPropia?.(winners[i] as number) ?? null;
      const av = new Sprite(propia ?? caraGrande(all[i] ?? ""));
      av.width = av.height = lado;
      av.position.set(0, y);
      fila.addChild(av);
      if (!propia) fila.addChild(new Graphics().rect(av.x - 2 * k, av.y - 2 * k, lado + 4 * k, lado + 4 * k).stroke({ width: 3 * k, color: INK }));
    };
    /** El cartel de muchos nombres, o de nombres largos: la cuenta es de `cartel-de-varios.ts`, y acá se dibuja. */
    const buildVarios = (title: Text, lines: readonly string[], nombres: number): void => {
      const k = u(), REGLA = 40, regla = text("", { fontSize: REGLA, fontWeight: "900", fill: INK });
      // Medir es caro (cada medida dibuja el texto) y se prueban varias letras: cada texto se mide una vez.
      const anchos = new Map<string, number>();
      const medir = (s: string, px: number): number => {
        let w = anchos.get(s);
        if (w === undefined) {
          regla.text = s;
          anchos.set(s, (w = regla.width));
        }
        return (w * px) / REGLA;
      };
      const c = cartelQueEntre({
        nombres: lines.map((n, i) => ({ texto: i < nombres ? `${numeroDelPremio(i)}. ${n}` : n, cara: i < nombres })),
        k, pantalla: sh(), parado: portrait(), alto: altoLibre() - 12 * k,
        altoMaximo: (portrait() ? sh() - bottom() - 60 : altoLibre()) - 12 * k, titulo: { w: title.width, h: title.height },
        // Entra con menos rebote y menos giro que el de siempre (`entrar`), y así usa mejor el ancho.
        ancho: (alto) => Math.min(sw() * 0.88, (sw() - 4 - 12 * k) / 1.08 - 0.04 * alto),
        minima: letraMinima(k), minimaPrimero: letraMinima(k, true), pisoPrimero: LEGIBLE.prinPx, agranda: compartir ? 1.2 : 1, medir,
      }, () => {
        const { formas } = planNombres(names);
        return ([2, 1] as const).map((f) => winners.slice(0, nombres).map((p, i) => `${numeroDelPremio(i)}. ${formas[p]?.[f] ?? ""}`));
      });
      regla.destroy();
      if (!c && nombres > 1) {
        title.destroy();
        tope = nombres - 1;
        build();
        return;
      }
      const filas = c?.filas ?? [], ph = c?.h ?? title.height;
      letraDelCartel = c?.letra ?? 0;
      const pw = c?.w ?? title.width, bgp = fondo(pw, ph, k);
      title.position.set(-(c?.w ?? 0) / 2 + 28 * k, -ph / 2 + 12 * k);
      plate.addChild(title);
      const nameTexts: Text[] = [], renglones: Container[] = [];
      filas.forEach((f, i) => {
        const fila = new Container();
        if (f.cara) ponerCara(fila, i, f.cara, (f.alto - f.cara) / 2, k);
        const tx = text(f.lineas.join("\n"), { fontSize: f.letra, fontWeight: "900", fill: INK, lineHeight: f.letra * 1.08 });
        tx.position.set(f.nombreEn, (f.alto - tx.height) / 2);
        fila.addChild(tx);
        fila.position.set(f.x, f.y);
        plate.addChild(fila);
        nameTexts.push(tx);
        renglones.push(fila);
      });
      entrar(bgp, pw, ph, k, nameTexts, null, renglones, true);
    };
    /** Con todo en su lugar: dónde va el cartel, cómo entra y lo que leen los auditores. */
    const entrar = (bgp: Graphics, pw: number, ph: number, k: number, nameTexts: readonly Text[], premioTx: Text | null, renglones: readonly Container[], muchos: boolean): void => {
      const big = nameTexts.length === 1;
      cartelAlto = { m: winners.length, k, ph, pw, muchos };
      plate.position.set(sw() / 2, centroCartel(ph, k, sh(), portrait()));
      tl.clear();
      tl.fromTo(flash, { alpha: opciones.destello ?? 0.9 }, { alpha: 0, duration: 0.5, ease: "power2.out" }, 0);
      if (!muchos) {
        tl.fromTo(plate.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.9, ease: "elastic.out(1, 0.55)" }, entraCartel)
          .fromTo(plate, { rotation: -0.12 }, { rotation: 0, duration: 0.9, ease: "elastic.out(1, 0.4)" }, entraCartel);
      } else {
        // Casi tan ancho como la pantalla: con el rebote de siempre se saldría por los costados.
        tl.fromTo(plate.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.6, ease: "back.out(1.2)" }, entraCartel)
          .fromTo(plate, { rotation: -0.04 }, { rotation: 0, duration: 0.6, ease: "power2.out" }, entraCartel);
      }
      // Solo lectura para el auditor: el texto realmente dibujado y su caja transformada.
      const A = (window as unknown as { __tinkazo?: { nombres: unknown; superficieCartel: unknown } }).__tinkazo;
      fondoGanador = () => {
        if (!root.visible || !plate.visible || plate.scale.x <= 0) return null;
        const b = bgp.getBounds();
        return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
      };
      nombreListo = () => !!fondoGanador() && [...nameTexts, ...(premioTx ? [premioTx] : [])].every((tx) => {
        const m = tx.getGlobalTransform();
        return tx.getGlobalAlpha() > 0 && Number(tx.style.fontSize) * Math.hypot(m.c, m.d) >= letraDelCartel - 0.5;
      });
      if (A) A.superficieCartel = fondoGanador;
      if (A) A.nombres = () => nameTexts.map((tx, i) => {
        const b = tx.getBounds();
        return { id: tx.uid, original: all[i], texto: tx.text, caja: { x: b.x, y: b.y, w: b.width, h: b.height },
          visible: root.visible && plate.visible && tx.getGlobalAlpha() > 0 && b.width > 0 && b.height > 0 };
      });
      // Con varios premios, el primero aparece con el cartel y los demás
      // llegan después, de a uno: cada premio tiene su momento.
      // En segundos reales: la corona recibe la hora del juego, que el
      // selector de duración estira, y en "épico" el tercer premio entraba
      // cuando el cartel ya se iba.
      const real = (s: number): number => s / paceFactor();
      // En un orden de turnos los renglones no llegan de a uno: es una lista, no premios que se van entregando, y con
      // ocho turnos el último entraría cuando el cartel ya se va. Cada premio que suena es de los premios.
      // Con más de cuatro renglones llegan más seguido: el último entra cuando entraba el cuarto.
      const juntos = big || deTurnos || !!opciones.renglonesJuntos, paso = 0.35 * Math.min(1, 3 / Math.max(1, renglones.length - 1));
      entradas = juntos ? [] : renglones.slice(1).map((_, i) => real(0.55 + (i + 1) * paso));
      if (!juntos) {
        renglones.forEach((fila, i) => {
          if (i === 0) return;
          const x = fila.x;
          tl.fromTo(fila, { alpha: 0, x: x - 40 * k }, { alpha: 1, x, duration: real(0.35), ease: "back.out(2)" }, real(0.55 + i * paso));
        });
      }
    };
    build();
    // Para el auditor de emoción (`?auditar=camara`): dónde está el cartel en cada cuadro, en píxeles de la pantalla.
    const aud = (window as unknown as { __tinkazo?: { cartel: unknown } }).__tinkazo;
    if (aud) {
      aud.cartel = () => {
        if (!plate.visible || !root.visible) return null;
        const b = plate.getBounds();
        return { x: b.x, y: b.y, w: b.width, h: b.height };
      };
    }
    root.visible = false;
    // The last pose, to put a rebuilt plate back where it was.
    let lastT = 0;
    let lastPlaca = true;
    let lastFoco: FocoAt | null = null;
    let tiempoCartel = -1;
    const audCorona = (window as unknown as { __tinkazo?: { corona: unknown } }).__tinkazo;
    if (audCorona) audCorona.corona = () => ({ activa: root.visible, placaVisible: !!fondoGanador(),
      tiempo: lastT, tiempoCartel, nombres: all });
    // El celular vibra una sola vez, en el golpe; y en el silencio, los latidos.
    let vibro = false;
    const latidosSonados = new Set<number>();
    // Con foco, el destello lo da el foco en el golpe, no el cartel.
    flash.visible = !vista;
    const c: Crown = {
      root,
      at(tt: number, placa = true, foco: FocoAt | null = null) {
        if (ident && ident.estado.revelado === null) ident.estado.revelado = relojId;
        // Con foco, el cartel y el papel picado esperan: `tp` es la hora del
        // cartel y `tg` la del golpe, en segundos del juego (los tiempos del
        // foco son reales, y el selector de duración estira los del juego).
        const pace = paceFactor();
        const T = vista && foco ? tiemposDelGolpe(foco.arco, opciones.golpeEn) : null;
        lastT = tt;
        lastPlaca = placa;
        lastFoco = foco;
        // Sin foco, la hora del golpe que pide el juego corre todo el cartel: hasta ahí no hay nada que mostrar.
        if (!T && opciones.golpeEn) {
          tt -= opciones.golpeEn / pace;
          if (tt < 0) return;
        }
        const tr = tt * pace;
        const tg = T ? tt - T.golpe / pace : tt;
        // Con `cartelConGolpe` el cartel no espera a la placa: su línea de tiempo se adelanta lo que tarda en arrancar el rebote, así
        // crece desde el cuadro del golpe y a los 60 ms ya mide la mitad, junto con la luz, el acercamiento y la fanfarria.
        const conGolpe = !!T && !!opciones.cartelConGolpe;
        const tp = T ? (conGolpe ? tg + entraCartel : tt - T.placa / pace) : tt;
        tiempoCartel = tp;
        const w = window as unknown as { __revelado?: number };
        if (mezclaPedida && w.__revelado === undefined && tg >= 0) w.__revelado = performance.now();
        root.visible = true;
        // Con la cara nueva, en el mismo cuadro en que salía el cartel se abre la escena de quien ganó, desde donde estaba.
        const saleElCartel = placa && (conGolpe ? tg >= 0 : tp >= 0);
        // La primera vez que se ve el cartel de quien gana: la hora queda anotada y la sala se entera (`en-hora.ts`).
        if (saleElCartel && !coronaVista) {
          coronaVista = true;
          mark("corona", String(Date.now()));
          avisarCorona();
          relevo.coronar();
          const r = view.getBoundingClientRect(), suyo = foco ?? enSuLugar();
          enLaEscena = caraDelShow()?.corona({ nombres: all, personas: winners, hace: Math.max(0, conGolpe ? tg : tp) * pace,
            desde: suyo ? { x: r.left + (suyo.x * r.width) / Math.max(1, sw()), y: r.top + (suyo.y * r.height) / Math.max(1, sh()), r: suyo.r } : null }) ?? false;
        }
        plate.visible = saleElCartel && !enLaEscena;
        // `?auditar=`: cuándo cae cada parte del golpe (la luz, el cartel), en segundos del reloj de la página: lo lee `scripts/medir-drama-carrera.mjs`.
        if (params.get("auditar")) {
          if (saleElCartel) anotarGolpe("cartel");
          if (foco && T && tr >= T.golpe) anotarGolpe("luz");
        }
        tl.time(Math.max(0, tp));
        // En un celular el cartel ocupa casi todo el ancho: el contador y las marcas (la capa `hud`) se van mientras entra,
        // en el mismo rato (el cartel arranca a los 0,12 s y su rebote llega a su tamaño en unos 0,5), y no asoman
        // por los costados ni quedan restos al lado de un cartel de dos renglones.
        hud.alpha = placa && portrait() ? 1 - Math.max(0, Math.min(1, (tp - entraCartel) / 0.4)) : 1;
        if (vista) {
          if (foco && T) {
            // Un latido grave por cada marca, si no se saltó el silencio.
            latidosFoco(foco.arco, opciones.golpeEn).forEach((te, i) => {
              if (tr < te || latidosSonados.has(i)) return;
              latidosSonados.add(i);
              if (tr - te > 0.15) return;
              // Con el final de la carrera que se eligió escuchando, o si el juego lo pide (`sinLatidos`), el silencio de antes del golpe es
              // silencio: ningún latido.
              if (finalPropio() || opciones.sinLatidos) return;
              beep(note(0), 0.22, "sine", i === 0 ? 0.06 : 0.05);
            });
            if (!vibro && tr >= T.golpe) {
              vibro = true;
              vibrar(GOLPE_GANADOR);
            }
            vista.pintar(focoDelJuego(foco.arco, tr, opciones), foco, sw(), sh(), u());
            view.dataset.foco = tr.toFixed(2);
          } else vista.esconder();
        }
        // Cada premio que entra suena, más grave cuanto más abajo en la lista.
        // Si se saltó la animación, no suenan todos juntos de golpe.
        entradas.forEach((te, i) => {
          if (tp < te || sonados.has(i)) return;
          sonados.add(i);
          if (tp - te > 0.3) return;
          // El golpe del ganador, también en la mano (solo donde el celular vibra).
          if (i === 0) vibrar("cartel");
          beep(note(12 - 2 * i), 0.42, "triangle", 0.055);
          beep(note(7 - 2 * i), 0.6, "triangle", 0.04);
        });
        // El cartel queda anotado para el auditor exigente, en píxeles del lienzo.
        if (placa && !enLaEscena && tp > 0.6) {
          const b = plate.getBounds();
          const res = app.renderer.resolution;
          view.dataset.cartel = [b.x, b.y, b.width, b.height].map((v) => Math.round(v * res)).join(",");
        }
        // Papel picado: cada tira se calcula desde la hora, no se acumula. La
        // cantidad sale del nivel de calidad (menos con el modo para compartir:
        // el ruido se pierde en Zoom).
        const k = u();
        const W = sw(), H = sh();
        // Los papelitos de la cara nueva son de su escena, que tapa el juego.
        const n = cuantasTiras(aj.papeles, enLaEscena, opciones);
        while (tiras.length < n) {
          const s = new Sprite(Texture.WHITE);
          s.anchor.set(0.5);
          confetti.addChild(s);
          tiras.push(s);
        }
        tiras.forEach((s, i) => {
          const p = i < n && tg >= 0 ? tira(i, tg, k, W, H) : null;
          s.visible = !!p;
          if (!p) return;
          s.position.set(p.x, p.y);
          s.rotation = p.rot;
          s.scale.set(p.w, p.h);
          const c = P[i % P.length] ?? YELLOW;
          // El color cambia solo cuando la tira se da vuelta: teñir cuesta.
          const tinte = p.reves ? reves(c) : c;
          if (s.tint !== tinte) s.tint = tinte;
        });
      },
      enfocar(foco) {
        if (vista) vista.pintar(focoDelJuego(foco.arco, lastT * paceFactor(), opciones), foco, sw(), sh(), u());
        lastFoco = foco;
      },
      rebuild() {
        tope = Infinity;
        apretados = false;
        build();
        // `build` leaves the plate at scale 0 (the entrance animation starts
        // there): if it was already shown, replay it to the same moment.
        if (root.visible) c.at(lastT, lastPlaca, lastFoco);
      },
      warm() {
        // El cartel arranca en escala cero por su animación: sin tamaño no se
        // dibuja nada, y el nombre no se rasteriza.
        const sx = plate.scale.x;
        const sy = plate.scale.y;
        plate.scale.set(1);
        // También con la cara nueva: si su escena no llega a abrirse, en el golpe sale este cartel.
        app.renderer.generateTexture(plate).destroy(true);
        plate.scale.set(sx, sy);
        // El foco: sus texturas y sus formas, dibujadas una vez en el aire para
        // que el golpe que mira toda la sala no pague el primer cuadro.
        if (vista) {
          vista.calentar();
          vista.pintar({ ...estadoFoco("remontada", 0.62), marco: 1, marcoRival: 1, onda2: 0.3, destello: 0.2 }, { x: sw() / 2, y: sh() / 2, r: sh() * 0.1, rival: { x: sw() / 3, y: sh() / 2, r: sh() * 0.08 } }, sw(), sh(), u());
          root.visible = true;
          plate.visible = false;
          app.renderer.render(app.stage);
          root.visible = false;
          plate.visible = true;
          vista.esconder();
        }
      },
    };
    crowns.push(c);
    return c;
  };

  /**
   * Pasar lista (auditoría de identificación, 4 de octubre de 2026): cada
   * persona tiene que poder saber en dos segundos cuál es la suya. Lo usan los
   * juegos donde cada uno tiene su lugar desde el arranque.
   */
  let tagChips = new Map<number, Container>();
  let tagK = 0;
  let tagNombres: { de: string[]; formas: ReturnType<typeof planNombres>["formas"] } | null = null;
  /** Los bordes de color y las puntas de los nombres que los piden, debajo de todas las fichas. */
  let tagMarcos: Graphics | null = null;
  /** Las fichas son de un tamaño de pantalla: si cambia, se hacen de nuevo. */
  const fichasDeEsteTamano = (): void => {
    const k = u();
    if (k === tagK) return;
    tagLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    tagChips = new Map();
    tagMarcos = null;
    tagK = k;
  };
  /** La ficha de alguien. Nace escondida: la muestra `tags`. */
  const fichaDe = (names: string[], i: number, corto = false): Container => {
    const cual = corto ? -1 - i : i;
    let c = tagChips.get(cual);
    if (!c) {
      // Sin el 0,9 de antes en el celular: con él la letra quedaba en 15 px, debajo de la regla (docs/marca.md, "La letra").
      if (tagNombres?.de !== names) tagNombres = { de: names, formas: planNombres(names).formas };
      c = chip(tagNombres.formas[i]?.[corto ? 1 : 2] ?? "", 1, names[i] ?? "");
      c.visible = false;
      tagChips.set(cual, c);
      tagLayer.addChild(c);
    }
    return c;
  };
  const tagSize = (names: string[], i: number, corto = false): { w: number; h: number } => {
    fichasDeEsteTamano();
    const { width: w, height: h } = fichaDe(names, i, corto);
    return { w, h };
  };
  const tags = (names: string[], who: readonly number[], at: (i: number) => LugarDeEtiqueta | null, avoid: readonly { x: number; y: number; width: number; height: number }[] = []): void => {
    const k = u();
    fichasDeEsteTamano();
    tagMarcos?.clear();
    const conBorde: { caja: { x: number; y: number; w: number; h: number }; p: LugarDeEtiqueta; color: number }[] = [];
    for (const c of tagChips.values()) c.visible = false;
    // Lo que mide cero no tapa nada: el ave del Guajojó, cuando vuela, empujaba lejos los nombres que se le cruzaban.
    const duras = avoid.filter((r) => r.width > 0 && r.height > 0);
    vedasDelCuadro = duras.map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    const placed: { x: number; y: number; w: number; h: number }[] = duras.map((r) => ({ x: r.x, y: r.y + r.height / 2, w: r.width, h: r.height }));
    const W = sw(), H = sh();
    const pts = who.map((i) => ({ i, p: at(i) })).filter((a): a is { i: number; p: LugarDeEtiqueta } => !!a.p).sort((a, b) => a.p.y - b.p.y);
    for (const { i, p } of pts) {
      const c = fichaDe(names, i, p.corto);
      c.visible = true;
      // El alto de verdad, con la sombra: con los 24 de antes escritos a mano,
      // los chips de letra legible se encimaban al apilarse (16 de octubre de 2026).
      const cw = c.width, ch = c.height;
      const lo = top() + ch / 2 + 2 * k, hi = piso() - ch / 2 - 3 * k;
      // Con color, su lugar lo eligió el juego sabiendo cuánto mide y dónde van los demás: ahí se queda, y siempre se ve. Fuera de la
      // muesca, porque la última guardia lo correría de ella sin su borde ni su punta.
      const elegido = p.color !== undefined, cx = (v: number): number => aLoAncho(v, cw, W, 8 * k, elegido ? lados() : undefined);
      const cy = (v: number): number => Math.max(lo, Math.min(hi, v));
      const choca = (a: number, b: number): boolean => placed.some((r) => a < r.x + r.w && a + cw > r.x && b - ch / 2 < r.y + r.h / 2 && b + ch / 2 > r.y - r.h / 2);
      let x = cx(p.x - cw / 2);
      let y = cy(p.y - ch / 2);
      // Primero encima, después a los costados: apilados en escalera quedaban
      // lejos de su dueño (lo vio la revisión visual en el trompo, en celular).
      const libre = elegido ? ([x, y] as const) : ([[x, y], [x - cw * 0.62, y], [x + cw * 0.62, y]] as const).map(([a, b]) => [cx(a), cy(b)] as const).find(([a, b]) => !choca(a, b));
      const golpe = (a: number, b: number): { x: number; y: number; w: number; h: number } | undefined =>
        placed.find((r) => a < r.x + r.w && a + cw > r.x && b - ch / 2 < r.y + r.h / 2 && b + ch / 2 > r.y - r.h / 2);
      // Si no, apilado hacia arriba en su columna; y si la columna llega al
      // borde de arriba o a lo que no se tapa, en la de al lado. Con la letra
      // legible, en un celular la escalera de abajo no alcanzaba y la pila
      // terminaba encima del contador del trompo (16 de octubre de 2026).
      let hallado = !!libre;
      if (libre) [x, y] = libre;
      for (const dx of hallado ? [] : [0, cw * 0.62, -cw * 0.62, cw * 1.24, -cw * 1.24]) {
        const a = cx(x + dx);
        let b = y;
        for (let tries = 0; tries < 12; tries++) {
          const hit = golpe(a, b);
          if (!hit) { hallado = true; break; }
          b = hit.y - (hit.h + ch) / 2 - 2 * k;
          if (b < lo) break;
        }
        if (hallado) {
          [x, y] = [a, b];
          break;
        }
      }
      for (let tries = 0; tries < 8 && !hallado; tries++) {
        const hit = golpe(x, y);
        if (!hit) break;
        y = hit.y - (hit.h + ch) / 2 - 2 * k;
        if (y < lo) {
          y = hit.y + (hit.h + ch) / 2 + 2 * k;
          x = Math.max(8 * k, Math.min(W - cw - 8 * k, x + cw * 0.35));
        }
      }
      // Si después de todos los intentos sigue encima de otra ficha o de lo que no se tapa, en este cuadro no se muestra:
      // una ficha tapada del todo no se lee y tapa a la de abajo (el trompo, al pasar lista, dejaba un nombre entero
      // debajo de otro); vuelve a salir cuando hay lugar o en la tanda siguiente.
      // Un roce no la esconde: solo si le tapa más de un tercio de su área a otra ficha o a lo que no se tapa.
      const tapa = !elegido && placed.some((r) => {
        const w = Math.min(x + cw, r.x + r.w) - Math.max(x, r.x);
        const h = Math.min(y + ch / 2, r.y + r.h / 2) - Math.max(y - ch / 2, r.y - r.h / 2);
        return w > 0 && h > 0 && (w * h) / Math.min(cw * ch, r.w * r.h) > 1 / 3;
      });
      if (tapa) {
        c.visible = false;
        continue;
      }
      placed.push({ x, y, w: cw, h: ch });
      c.position.set(x, y);
      // La última guardia tampoco lo corre de su borde.
      if (p.color !== undefined) conBorde.push({ caja: { x, y: y - ch / 2, w: cw, h: ch }, p, color: p.color });
      if (p.color !== undefined) c.label = NOMBRE_PUESTO;
      else if (c.label === NOMBRE_PUESTO) c.label = "";
    }
    if (!conBorde.length) return;
    if (!tagMarcos) tagLayer.addChildAt((tagMarcos = new Graphics()), 0);
    const b = 3 * k, tinta = { width: 1.5 * k, color: INK, join: "round" } as const;
    for (const { caja, p, color } of conBorde) {
      const punta = p.punta?.(caja);
      if (!punta) continue;
      // No termina en un punto: con el borde oscuro, la última parte se perdía sobre la gente.
      const [x0, y0, x1, y1] = punta, base = 4.5 * k, fin = 1.6 * k, y = y0 + (y1 > y0 ? -b : b);
      tagMarcos.poly([x0 - base, y, x0 + base, y, x1 + fin, y1, x1 - fin, y1]).fill(color).stroke({ ...tinta, width: k });
    }
    for (const { caja: q, color } of conBorde) tagMarcos.roundRect(q.x - b, q.y - b, q.w + 2 * b, q.h + 2 * b, 8 * k).fill(color).stroke(tinta);
  };
  /* ------------------------------------------------------------ la palabra de la sala */
  // Su capa va última, después del cartel: así las capas de siempre conservan su lugar (los auditores leen la escena, la
  // interfaz, los nombres y el cartel por su posición). Nunca se ve junto con el cartel.
  const capaPalabra = new Container();
  app.stage.addChild(capaPalabra);
  let palabraTx: Text | null = null;
  let palabraK = 0;
  let palabraDicha: { texto: string; desde: number; decidida: boolean } | null = null;
  /** El lugar decidido y los renglones con que se dibuja; `undefined` mientras no se decidió, `null` si no entra. */
  let palabraLugar: (LugarDePalabra & { renglones: string }) | null | undefined;
  const textoPalabra = (): Text => {
    const k = u();
    if (palabraTx && !palabraTx.destroyed && palabraK === k) return palabraTx;
    palabraTx?.destroy();
    const size = letra(PALABRA.letra);
    palabraTx = text("", {
      fontSize: size, fontWeight: "900", fill: CREAM, align: "center", lineHeight: size * 1.04,
      stroke: { color: INK, width: size * PALABRA.borde, join: "round" }, letterSpacing: size * PALABRA.aire,
    });
    palabraTx.anchor.set(0.5);
    palabraTx.visible = false;
    palabraK = k;
    capaPalabra.addChild(palabraTx);
    return palabraTx;
  };
  /** Lo que la palabra mejor no tapa: los nombres que se están dibujando. */
  const nombresALaVista = (): CajaPalabra[] => {
    const out: CajaPalabra[] = [];
    for (const c of chipsVivos) {
      if (c.destroyed || !seDibuja(c)) continue;
      const b = c.getBounds();
      out.push({ x: b.x, y: b.y, w: b.width, h: b.height });
    }
    return out;
  };
  /** Decide dónde va la palabra: en un renglón o, si así sale muy chica, en dos; donde no tape lo que no puede tapar. */
  const decidirPalabra = (tx: Text, texto: string, duras: readonly CajaPalabra[], centro: { x: number; y: number } | undefined, sinContador: boolean): (LugarDePalabra & { renglones: string }) | null => {
    const W = sw(), H = sh(), k = u();
    const y0 = top() + 4 * k, y1 = H - bottom() - 8 * k;
    const pedido = (ancho: number, alto: number): LugarDePalabra | null => lugarDeLaPalabra({
      ancho, alto, W, H, y0, y1, k, centro: centro ?? { x: W / 2, y: y0 + (y1 - y0) * 0.22 },
      duras: sinContador ? duras : [...duras, ...vedaContador], blandas: nombresALaVista(),
    });
    tx.scale.set(1);
    const medir = (s: string): { w: number; h: number } => {
      tx.text = s;
      return { w: tx.width, h: tx.height };
    };
    const con = (renglones: string): (LugarDePalabra & { renglones: string }) | null => {
      const m = medir(renglones);
      const l = pedido(m.w, m.h);
      // Más chica que la letra que se lee desde el fondo no es una palabra grande: ahí la dice el relator.
      return l && letra(PALABRA.letra) * l.escala >= letraMinima(k, true) ? { ...l, renglones } : null;
    };
    const uno = con(texto);
    if (uno?.escala === 1) return uno;
    // Si en un renglón queda más chica, se prueba en dos: gana la que deja la letra más grande.
    const dos = partirEnDos(texto, (r) => medir(r).w);
    return elegirRenglones(uno, dos && con(dos.join("\n")));
  };
  const esconderPalabra = (): void => {
    if (palabraTx && !palabraTx.destroyed) palabraTx.visible = false;
  };
  resizers.push(() => {
    palabraTx?.destroy();
    palabraTx = null;
    if (palabraLugar) palabraLugar = undefined;
  });
  const palabra: PalabraSala = {
    decir(texto, desde, calor = 0) {
      palabraDicha = { texto: texto.toLocaleUpperCase(getLang()), desde, decidida: false };
      palabraLugar = undefined;
      // La palabra es la línea de este momento: la caja del relator calla y la música toma su calor, como con una línea.
      commentEl.textContent = "";
      commentEl.classList.remove("grito");
      musicCue(calor);
      lectorEl.textContent = texto;
      relevo.palabra(texto);
    },
    cuadro(t, duras = [], centro, sinContador = false) {
      if (!palabraDicha) return esconderPalabra();
      const m = momentoDeLaPalabra(t - palabraDicha.desde);
      if (!m.visible || crowns.some((c) => c.root.visible)) {
        if (t - palabraDicha.desde >= PALABRA.fin || t < palabraDicha.desde) palabraDicha = null;
        return esconderPalabra();
      }
      const tx = textoPalabra();
      if (palabraLugar) {
        // El lugar se decide una vez; solo si la cámara dejó debajo algo que no puede tapar, se busca otro (un roce no cuenta).
        const s = palabraLugar.escala, w = (tx.width / tx.scale.x) * s, h = (tx.height / tx.scale.y) * s;
        const caja = { x: palabraLugar.x - w / 2, y: palabraLugar.y - h / 2, w, h };
        if (duras.some((d) => tapado(caja, d) > 0.05)) palabraLugar = undefined;
      }
      if (palabraLugar === undefined) {
        palabraLugar = decidirPalabra(tx, palabraDicha.texto, duras, centro, sinContador);
        // Si al decirla no entra en ningún lado sin tapar a quien va adelante, la dice el relator, como siempre.
        if (!palabraLugar && !palabraDicha.decidida) commentEl.textContent = palabraDicha.texto;
        palabraDicha.decidida = true;
      }
      if (!palabraLugar) return esconderPalabra();
      tx.text = palabraLugar.renglones;
      tx.scale.set(palabraLugar.escala * (1 + palabraLugar.salto * m.salto));
      tx.position.set(palabraLugar.x, palabraLugar.y);
      tx.alpha = m.alfa;
      tx.visible = true;
      // Los nombres que se mueven mientras se ve (los juegos del kit) le dejan su lugar: si no, uno que camina quedaba debajo.
      if (separarNombres) {
        const w = (tx.width / tx.scale.x) * palabraLugar.escala, h = (tx.height / tx.scale.y) * palabraLugar.escala;
        vedasDelCuadro.push({ x: palabraLugar.x - w / 2, y: palabraLugar.y - h / 2, w, h });
      }
    },
    viva: (t) => !!palabraDicha && momentoDeLaPalabra(t - palabraDicha.desde).visible,
    caja() {
      if (!palabraTx || palabraTx.destroyed || !palabraTx.visible) return null;
      const b = palabraTx.getBounds();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    },
  };

  let breathed = false;
  const breath = (t: number, at: number, speed = 1): void => {
    if (breathed || t >= at) return;
    if (t >= at - (0.4 * speed) / paceFactor()) {
      breathed = true;
      musicBreath();
    }
  };
  const reservarContador = (r: readonly { x: number; y: number; w: number; h: number }[] | null): void => {
    separarNombres = true;
    vedaContador = r ?? [];
  };
  const batch = (n: number, t: number, t0: number, t1: number, order?: readonly number[], max = 8): number[] => {
    if (n > 64 || n <= 0 || t < t0 || t >= t1) return [];
    const B = Math.max(1, Math.ceil(n / Math.max(1, max)));
    const b = Math.min(B - 1, Math.floor(((t - t0) / (t1 - t0)) * B));
    const seq = order ?? Array.from({ length: n }, (_, i) => i);
    return seq.filter((_, j) => j % B === b);
  };

  const stage: PixiStage = {
    app, get view() { return view; }, bg, scene, hud, deQuienesGanan, cam, sw, sh, u, letra, compartir, portrait, top, bottom, rng, dark, reservarContador,
    despejarGanador(cuerpo, holgura = 0, opciones: OpcionesDespeje = {}) {
      // Por encima de la penumbra del foco, pero fuera de la superficie del cartel. Con `sinChip` no se crea: el juego ya
      // nombra a quien gana con su ficha.
      if (!opciones.sinChip) nombrePrevio ??= podium.addChild(chip(textoGanador, Math.max(1, escalaChipLegible(u())), textoGanador, null, true, undefined, true));
      if (nombrePrevio) nombrePrevio.visible = !opciones.sinChip && !nombreListo();
      const fondo = fondoGanador(), r = view.getBoundingClientRect();
      const techo = fondo ? Math.max(top(), fondo.y + fondo.h + 4 + holgura) : top();
      // El relator ya entrado, a escala 1, y no el de este cuadro: su entrada es una animación del DOM con el reloj de
      // verdad, y con el piso medido en pleno rebote la misma ronda dibujaba cuadros distintos. La escala va alrededor
      // del centro, así que el centro no se mueve, y `offsetHeight` es el alto sin transformar. Arriba se reserva solo lo
      // que el rebote asoma de más, igual en todos los cuadros.
      const visto = commentEl.getBoundingClientRect(), alto = commentEl.offsetHeight;
      const relator = { x: visto.x, width: visto.width, height: alto,
        top: Math.round((visto.top + visto.height / 2 - alto / 2) * 64) / 64 };
      const animando = !!animacionRelator && (animacionRelator.pending || animacionRelator.playState === "running");
      const reservaPop = sobrepasoRelator(alto);
      const pisoReal = commentEl.textContent ? (relator.top - r.top - 4 - holgura - reservaPop) * sh() / r.height : sh() - bottom();
      const A = (window as unknown as { __tinkazo?: { encuadreGanador: unknown } }).__tinkazo;
      if (A) A.encuadreGanador = { timestamp: performance.now(), frase: commentEl.textContent,
        relator: { x: relator.x, y: relator.top, w: relator.width, h: relator.height }, reservaPop, pisoReal,
        animacion: { activa: animando, tiempo: animacionRelator?.currentTime ?? null, estado: animacionRelator?.playState ?? null } };
      const reserva = nombrePrevio?.visible ? nombrePrevio.height + 4 : 0;
      const zona = { x0: 2 + seguro.left, y0: techo + reserva, x1: sw() - 2 - seguro.right, y1: pisoReal };
      if (zona.y1 <= zona.y0) return 0; // Banda imposible: el auditor debe informar la restricción.
      const a = ajusteGanador(cuerpo, zona), cx = cuerpo.x + cuerpo.w / 2, cy = cuerpo.y + cuerpo.h / 2;
      if (a.s !== 1 || a.dx || a.dy) {
        scene.position.set(cx + (scene.position.x - cx) * a.s + a.dx, cy + (scene.position.y - cy) * a.s + a.dy);
        scene.scale.set(scene.scale.x * a.s, scene.scale.y * a.s);
        const p = cam.snapshot(), z = scene.scale.x;
        cam.restore({ ...p, zoom: p.zoom * a.s, lastZoom: p.lastZoom * a.s,
          x: p.x - ((1 - a.s) * (cx - sw() / 2) + a.dx) / z,
          y: p.y - ((1 - a.s) * (cy - sh() / 2) + a.dy) / z });
      }
      if (nombrePrevio?.visible) {
        const b = nombrePrevio.getBounds();
        nombrePrevio.position.x += Math.max(zona.x0, Math.min(a.caja.x + a.caja.w / 2 - b.width / 2, zona.x1 - b.width)) - b.x;
        nombrePrevio.position.y += a.caja.y - 4 - b.height - b.y;
      }
      return a.dy;
    },
    placaBajo: (m, rebote = false) => {
      const k = u();
      // El alto de verdad del cartel, si la corona de `m` premios ya se armó; si no, la estimación con las mismas partes.
      // El conteo de renglones es el del cartel (`stage-cartel.ts`): en un orden de turnos son muchos más que antes, y la
      // protección de la cámara tiene que usarlos, para que el cartel no tape a nadie. Hasta el 26 de octubre de 2026 esto
      // era 40k + filas + 16k, de cuando «GANA» era chico: con «GANA» a 48 px en 1080 el cartel bajaba 12 px más de lo que
      // decía, y lo protegido quedaba debajo de él.
      const deTurnos = esResultadoDeTurnos(), filas = filasEnCartel(m, deTurnos, portrait());
      const armado = cartelAlto && cartelAlto.m === m && cartelAlto.k === k ? cartelAlto : null;
      const ph = armado
        ? armado.ph
        : !deTurnos && filas > DE_SIEMPRE ? altoDeVarios(filas, portrait(), k, 1.2 * letra(LEGIBLE.prin)) : altoCartelDe(filas, k, 1.2 * letra(LEGIBLE.prin));
      const bajo = centroCartel(ph, k, sh(), portrait()) + ph / 2 + 10 * k;
      // Diez nombres largos en un celular ocupan casi toda la pantalla: a la escena le queda siempre un lugar donde se ve algo, y no
      // un renglón en el que la cámara se iría lejísimos.
      // Ese entra casi sin rebote: lo que baja de más es del cartel de siempre.
      return cartelAlto?.muchos ? Math.min(bajo, sh() - bottom() - 0.22 * sh()) : bajo + (rebote ? reboteCartel(armado?.pw ?? 0.8 * sw(), ph, k) : 0);
    },
    lados,
    placaCaja(m) {
      const k = u(), a = cartelAlto && cartelAlto.m === m && cartelAlto.k === k ? cartelAlto : null;
      if (!a) return { x: 0.1 * sw(), y: 0, w: 0.8 * sw(), h: this.placaBajo(m) };
      return { x: (sw() - a.pw) / 2, y: centroCartel(a.ph, k, sh(), portrait()) - a.ph / 2, w: a.pw + 10 * k, h: a.ph + 10 * k };
    },
    piso,
    cartelBajo: () => {
      const b = fondoGanador();
      return b ? b.y + b.h : null;
    },
    ganadorEn(fn, cuerpo, estado) {
      ganadorAhora = fn;
      const T = (window as unknown as { __tinkazo?: { ganador: unknown; cuerpoGanador: unknown; estadoGanador: unknown } }).__tinkazo;
      if (T) {
        T.ganador = fn;
        // Optativo y solo de auditoría: no sustituye el proxy que usan otros auditores.
        T.cuerpoGanador = cuerpo ?? null;
        T.estadoGanador = estado ?? null;
      }
    },
    nombresDibujados(fn) {
      if (identPedida) dibujados = fn;
    },
    color: (k) => P[((k % P.length) + P.length) % P.length] ?? 0xe93d9c,
    say(msg, heat = 0, grito = false) {
      // Antes de largar, con el título todavía arriba: lo que el juego dice en su primer cuadro espera a que empiece.
      if (previo) {
        porDecir = [msg, heat, grito];
        return;
      }
      // Fixture explícito de auditoría: nunca se instala en un sorteo normal.
      const fixture = auditaCon("camara")
        ?(window as unknown as { __auditarGanador?: { relator: (msg: string, heat: number) => string } }).__auditarGanador : null;
      commentEl.textContent = fixture ? fixture.relator(msg, heat) : msg;
      commentEl.classList.toggle("grito", grito);
      animacionRelator = commentEl.animate(
        ENTRADA_RELATOR.escalas.map((s) => ({ transform: `translateX(-50%) scale(${s})` })),
        { duration: ENTRADA_RELATOR.duracion, easing: `cubic-bezier(${ENTRADA_RELATOR.curva.join(",")})` },
      );
      musicCue(heat);
    },
    anunciarLector(msg) {
      lectorEl.textContent = msg;
    },
    focoSobreTres() {
      focoTres = true;
    },
    siguen: (fn) => relevo.siguen(fn),
    sin3D: () => relevo.entrar(),
    focoDel2D() {
      focoTres = false;
      for (const f of focosTres) f.usar2D();
    },
    face, figura: figuraDelRotulo, text, chip, tags, tagSize, batch, breath, mark, crown, palabra,
    onResize: (fn) => resizers.push(fn),
    rearmar: () => repaint(true),
    onCleanup: (fn) => cleaners.push(fn),
    decisivoEn(reloj, desde, video) {
      decisivo = { reloj, desde, ...(video && { video }) };
    },
    coronaEn(cuando) {
      coronaCae = cuando;
    },
    run(fn) {
      loopFn = fn;
      // Lo que de verdad se ve en este show. Si se pidió el 3D y no arrancó, el mundo sin WebGL desde el primer cuadro.
      if (opts.transparente && !document.getElementById("tres-canvas")) relevo.entrar();
      else ov.dataset.motor = opts.transparente ? "3d" : "2d";
      const cadencia = new Cadencia();
      const repartidor = new Repartidor();
      /** La calidad mínima la dice el lienzo del 3D, así vale para todos los juegos. */
      const enElMinimo = (): boolean => document.getElementById("tres-canvas")?.dataset.calidad === "minima";
      let prev = 0;
      let start = -1;
      /** Lo que ya se vio del mundo antes de largar: lo que se mueve solo (las hojas, las luces) sigue y no salta. */
      let antes = 0;
      let cuadroAuditoria = 0;
      /** Lo que se llevó el código del juego en el cuadro anterior: ver `Gobernador`. */
      let codigo = 0;
      const pace = paceFactor();
      // Con horario (la sala lanzada desde la espera, el celular de quien mira), el juego sigue la hora del ancla y no
      // la de cada cuadro (`en-hora.ts`). Sin horario, como siempre.
      const conHora = tomarHorario();
      const reloj = conHora ? relojDelShow(conHora.horario, { ritmo: pace, avisos: conHora.avisos, callar: callarEfectos }) : null;
      /** Los segundos de juego corridos: el momento decisivo de un juego que no dice el suyo es la mitad. */
      let tJuego = 0;
      const mitad = largoNominal() / 2;
      contarAlVideo(() => ({ ...decisivo?.video, decisivo: decisivo?.desde ?? mitad, corona: largoNominal(), hora: decisivo?.reloj ?? (() => tJuego) }));
      const enElDecisivo = (): boolean => (decisivo ? decisivo.reloj() >= decisivo.desde : mitad > 0 && tJuego >= mitad);
      /** Cuánto le falta para eso, en segundos de juego. */
      const faltaParaElDecisivo = (): number => (decisivo ? decisivo.desde - decisivo.reloj() : mitad - tJuego);
      /** El paso que sigue ya mostraría a quien gana, o falta para eso menos de `antes` segundos de reloj. */
      const alBorde = (antes = 0): boolean => (coronaCae?.() ?? Infinity) - (decisivo?.reloj() ?? 0) <= (PASO_S + 0.01 + antes) / pace;
      if (reloj) {
        const visibilidad = (): void => (document.hidden ? reloj.esconder(performance.now()) : reloj.mostrar(performance.now()));
        document.addEventListener("visibilitychange", visibilidad);
        cleaners.push(() => document.removeEventListener("visibilitychange", visibilidad));
      }
      // Con o sin horario: también lo cierra quien vuelve a la página con Atrás (`ui/lo-de-encima.ts`).
      anotarCierre(() => stage.cleanup());
      cleaners.push(() => anotarCierre(null));
      const cuadro = (now: number): void => {
        const pasos = prev ? repartidor.pasos(now - prev, document.hidden) : [0];
        if (prev) gobernador.cuadro(now - prev, codigo, enElMinimo());
        const c0 = performance.now();
        prev = now;
        if (start < 0) {
          start = now;
          if (!reloj) mark("arranco", String(Date.now()));
        }
        if (reloj) {
          const primero = !reloj.estado.arranco;
          reloj.cuadro(now, (d, t) => {
            if (dead) return false;
            loopFn?.(d, t + antes);
            tJuego += d;
            return !dead;
          }, enElDecisivo, faltaParaElDecisivo, coronaCae ? alBorde : undefined);
          // La hora (del reloj de la página) del segundo 0 del juego: con el horario, la del ancla, no la del cuadro.
          if (primero) mark("arranco", String(Math.round(Date.now() - (performance.now() - reloj.inicioDelJuego()))));
          if (reloj.estado.retenidoS > 0) mark("retenido", reloj.estado.retenidoS.toFixed(2));
        } else {
          // Un cuadro lento se reparte en varios pasos: el show dura lo mismo en todos los aparatos (`cuadros-parejos.ts`).
          darLosPasos(pasos, (d) => {
            if (!dead) loopFn?.(d / pace, (now - start) / 1000 + antes);
          });
        }
        if (dead) return;
        relevo.cuadro();
        // El pico del zoom de emoción, en la hora de la cámara, para el auditor
        // de emoción: si no hubo zoom de emoción, no se anota nada.
        const pico = cam.pico();
        if (pico.z > 0 && pico.t !== picoAnotado) {
          picoAnotado = pico.t;
          mark("zoomPico", pico.t.toFixed(3));
        }
        guardia();
        if (ninoPedido) letrasNino();
        // Con la escena de quien ganó ya encima, el juego sigue contando su tiempo pero no se dibuja.
        const cara = caraDelShow();
        if (!cara?.tapaElJuego() && !cara?.enElMundo?.()) app.renderer.render(app.stage);
        if (auditaCon("camara")) {
          (window as unknown as { __auditarGanador?: { frame: (cuadro: number, timestamp: number) => void } })
            .__auditarGanador?.frame(++cuadroAuditoria, now);
        }
        codigo = performance.now() - c0;
        if (ident) {
          relojId = (now - start) / 1000;
          if (cuadros++ % 5 === 0) ident.mirar([scene, hud, tagLayer, deQuienesGanan, ...app.stage.children.filter((c) => c.label === "etiquetas")], relojId, sw(), sh(), dibujados?.() ?? []);
        }
      };
      // Un cuadro que lanza no deja el estadio tapando la pantalla: se cierra y sale el resultado (`cuadro-seguro.ts`).
      const loop = (now: number): void => {
        if (dead) return;
        // Con la calidad mínima, veinticuatro cuadros parejos.
        if (enElMinimo() && !cadencia.dibuja(now)) {
          rafId = requestAnimationFrame(loop);
          return;
        }
        if (cuadroOCierre(cuadro, now, () => stage.cleanup()) && !dead) rafId = requestAnimationFrame(loop);
      };
      /**
       * La cara nueva: mientras la sala lee el título, el mundo del juego ya se ve detrás, vivo y parado en su primer instante.
       * El reloj del juego no corre (`dt` en cero), nada suena y nada se dice hasta que larga, así que el show dura lo mismo.
       */
      const mostrarElMundo = (): void => {
        previo = true;
        // Detrás del título va el mundo solo: ni contador ni listas de un juego que todavía no empezó.
        hud.renderable = false;
        ov.classList.add("st-previo");
        ov.style.display = "block";
        document.body.style.overflow = "hidden";
        abrirPrevia(true);
        // El acercamiento con que aparece el mundo empieza cuando hay mundo.
        const lienzos = [...ov.querySelectorAll("canvas")], animar = (como: string): void => lienzos.forEach((c) => void (c.style.animation = como));
        animar("none");
        let desde = -1, mostrado = false;
        const otro = (): void => void (rafId = requestAnimationFrame((n) => void cuadroOCierre(cuadroPrevio, n, () => stage.cleanup())));
        const cuadroPrevio = (now: number): void => {
          if (!previo || dead) return;
          const primero = desde < 0;
          if (primero) desde = now;
          if (!mundoArmado()) return otro();
          antes = (now - desde) / 1000;
          // Callado solo el juego: la cuenta de la tarjeta (3, 2, 1) sí suena.
          callarEfectos(true);
          try {
            loopFn?.(0, antes);
          } finally {
            callarEfectos(false);
          }
          // El primer cuadro arma el mundo. Lo que la placa tiene que hacer una sola vez va de a poco, y hasta entonces no se lo muestra.
          if (primero && !mundoArmado()) return otro();
          if (!mostrado) {
            mostrado = true;
            animar("");
            caraDelShow()?.mundoListo();
          }
          guardia();
          app.renderer.render(app.stage);
          otro();
        };
        otro();
      };
      const arrancar = (): void => {
        if (previo) {
          previo = false;
          abrirPrevia(false);
          for (const c of ov.querySelectorAll("canvas")) c.style.animation = "";
          hud.renderable = true;
          cancelAnimationFrame(rafId);
          ov.classList.remove("st-previo");
        }
        show();
        caraDelShow()?.arranca();
        if (porDecir) stage.say(...porDecir);
        porDecir = null;
        rafId = requestAnimationFrame(loop);
      };
      // Con la tarjeta de "cómo se juega" arriba, lo caro se paga mientras la
      // sala la lee (la música ya suena) y la escena espera armada: el reloj del
      // juego corre recién cuando la tarjeta termina.
      warmUp();
      const gate = takeShowGate();
      if (gate) {
        void gate.then(() => (dead ? undefined : arrancar()));
        if (caraDelShow() && !dead) mostrarElMundo();
      } else arrancar();
    },
    cleanup() {
      if (dead) return;
      dead = true;
      if (previo) abrirPrevia(false);
      relevo.soltar();
      delete ov.dataset.motor;
      cancelAnimationFrame(rafId);
      removeEventListener("resize", onResize);
      stopWatching();
      for (const f of cleaners) {
        try {
          f();
        } catch {
          /* que un desmontaje falle no deja el estadio abierto */
        }
      }
      // La escena se destruye al terminar el cuadro: el juego suele cerrar
      // desde adentro de su propio cuadro, y lo que sigue en ese cuadro todavía
      // la usa (la cámara, el dibujo). Destruirla ahí mismo tiraba un error.
      setTimeout(() => {
        for (const tx of texturas) tx.destroy(true);
        app.destroy({ removeView: true }, { children: true });
      }, 0);
      base.style.visibility = "";
      commentEl.classList.remove("grito");
      ov.classList.remove("st-previo");
      releaseScreen();
      ov.style.display = "none";
      document.body.style.overflow = "";
      registerSkip(null);
      setPickSeed(null);
      stopMusic();
      $("sec-draw").scrollIntoView({ behavior: "smooth", block: "start" });
      done();
    },
  };
  return stage;
}

/** El texto del ganador, en el idioma de la página, para el relator. */
export const winLine = (label: string): string => T[getLang()].cWin(label);
