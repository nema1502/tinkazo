/**
 * La cámara del 3D de la carrera, pura: de la recta al festejo, sin DOM ni three.js, para probarla en Node con cualquier
 * pantalla. `carrera-3d.ts` la dibuja y `carrera.ts` la maneja; este archivo solo decide dónde está la cámara y hacia dónde mira.
 *
 * Es lo que pide la sección 4 de la dirección de la carrera y la 2, la foto. La cámara no decide nada
 * del sorteo: lee dónde pisa cada finalista (`posicion` de la escena) y encuadra. Todo sale de la hora y de esas posiciones;
 * no hay azar, y la misma ronda se mira igual cuadro por cuadro.
 *
 * Tampoco depende de cuántos cuadros reales hubo ni de cuándo cayeron (como las fichas de nombre, `carrera-fichas-mov.ts`): lo que se
 * integra en el tiempo, el riel de la recta, avanza sobre una grilla fija de pasos virtuales atada a la hora del show (el paso
 * `k = floor(t * 60)`) y con el objetivo evaluado en la hora de cada paso, no en la del cuadro; y los hitos (la llegada, la foto, el
 * golpe) son horas nominales, no el cuadro que cayó primero. Así, en una hora dada, la cámara es la misma con cuadros a 20, 60 o 120
 * por segundo, y también con un cuadro largo en el medio.
 *
 * Los tramos, con T el instante en que la ganadora cruza la meta:
 *
 * - **base**: hasta que se abre la recta manda la cámara del director del 2D, traducida a perspectiva (`camara3D`).
 * - **recta**: de costado, un poco adelante y baja, sobre un riel junto a la pista: la cámara viaja con el grupo de punta (el
 *   promedio de las cinco de adelante, nunca una sola llama) sin girar. Las finalistas miden de 150 px de alto en 1080 (`ALTO_RECTA`).
 * - **llegada** (de T − 3 s a T): de frente. Un corte lleva la cámara detrás de la meta, baja y con lente largo, quieta, mirando a todas venir
 *   hacia la línea: se ven las cabezas juntas, y con el lente largo y la cámara a ras unas décimas de cuerpo no se notan, así que no se puede decir
 *   cuál va adelante. No apunta a nadie: encuadra los carriles de todas.
 *   Antes el riel giraba de costado hasta la línea y la que iba primera se veía llegar tres segundos antes.
 * - **foto** (de T al golpe): otro corte, de costado y en el plano de la línea, quieta: la escena está congelada (`foto-de-llegada.ts`). La línea cae
 *   vertical, así que la nariz que la pasó primero se ve pasada en cualquier carril. El encuadre va corrido (`CORRE_FOTO`): los cuerpos llenan la
 *   pantalla y la línea queda a la derecha del centro.
 * - **festejo** (del golpe en adelante): desde el golpe, la cámara se acerca a la ganadora hasta que mide `ALTO_FESTEJO` de la
 *   pantalla (300 px en 1080), en el tercio de abajo (el cartel va arriba), y después gira muy despacio.
 *
 * Los topes de movimiento (los verifica `carrera-camara.test.ts` cuadro a cuadro, salvo los cortes declarados: el de frente, el de la foto y el del celular):
 *
 * - **Giro**: el eje óptico gira `GIRO_MAX` (30 grados por segundo) como mucho. Los cambios de plano que no son cortes se hacen con una
 *   curva suave (cero en los extremos, pico de 1,5 veces el promedio) que dura lo que hace falta para que el pico quede en `GIRO_PICO`
 *   (24 grados por segundo): el resto del margen es para el giro de las órbitas que corren a la vez. El riel de la recta no gira.
 * - **Acercamiento**: la ampliación en el punto mirado (1 / (distancia por tangente de la mitad del campo)) cambia `ZOOM_MAX` (1,5 veces por
 *   segundo) como mucho, con el mismo reparto: pico de `ZOOM_PICO` (1,38 veces por segundo) en los cambios. La foto no se
 *   mueve.
 * - **Sin sacudón, sin desenfoque**: la cámara 3D no recibe el sacudón del golpe del 2D.
 */

import { LLAMA_ALTO, LLAMA_COLA, LLAMA_HOCICO } from "./carrera-forma";
import { AIRE_LIDER, HOLGURA_LIDER, TAM3D, ZC, camara3D, escala3D, type Pose3D } from "./carrera-3d-mapa";
import { cabe, crecer, unir, type Caja, type Zona } from "../pixi/encuadre";
import { PASOS_POR_SEGUNDO, pasoDe } from "./carrera-fichas-mov";
import { CUERPO, PUESTOS_AL_90 } from "./carrera-marcha";
import { ENSANCHE } from "./carrera-obstaculos";
import { RECTA } from "./carrera-base";

export type V3 = [number, number, number];

/* ------------------------------------------------------------------ los topes */
const RAD = Math.PI / 180;
/** Lo que más puede girar el eje óptico, en radianes por segundo (30 grados: la dirección). */
export const GIRO_MAX = 30 * RAD;
/** Lo más que cambia la ampliación, en logaritmo natural por segundo (1,5 veces por segundo: la dirección). */
export const ZOOM_MAX = Math.log(1.5);
/** El pico que se permite un cambio de plano: deja el 20 % para lo que gira o se acerca a la vez. */
export const GIRO_PICO = 24 * RAD;
export const ZOOM_PICO = 0.32;
/** Lo más rápido que corre el punto mirado cuando va a buscar al grupo, en alturas de llama por segundo. */
export const VIAJE_MAX = 7;
/** El pico de la curva suave es 1,5 veces su velocidad media. */
const PICO_SUAVE = 1.5;
/** Lo menos que dura un cambio de plano que no es un corte, en segundos. */
export const GLIDE_MIN = 1.4;

/* --------------------------------------------------------------- las medidas */
/**
 * Alto de las finalistas en la recta, como fracción del alto de la pantalla: lo menos (156 px en 1080, y la meta pide 150 de mediana) y lo más. Entre
 * uno y otro la cámara se acerca todo lo que puede mientras entren todos los carriles enteros entre la cinta de arriba y el relator (`acercaRecta`).
 */
export const ALTO_RECTA = 0.145;
export const ALTO_RECTA_MAX = 0.3;
/** Lo mismo en el celular, parado: 90 px en 844 (la meta pide 70). */
export const ALTO_RECTA_CEL = 0.108;
export const ALTO_RECTA_CEL_MAX = 0.19;
/** Entre qué alturas de la pantalla tiene que caber la recta, y qué parte del ancho puede ocupar el grupo, que se estira desde el medio de las cinco de adelante, en cuerpos (`ESTIRA_RECTA`). */
export const ZONA_RECTA = { arriba: 0.22, abajo: 0.85, ancho: 0.88 } as const;
export const ZONA_RECTA_CEL = { arriba: 0.31, abajo: 0.86, ancho: 0.94 } as const;
export const ESTIRA_RECTA = { atras: 2.2, adelante: 1 } as const;
/** Cuánto se acerca la foto, en veces la ampliación de la recta, si las cuatro entran en la pantalla. */
export const FOTO_A = 1.9;
export const FOTO_A_CEL = 1.5;
/** Lo que la foto deja libre arriba y abajo, como fracción del alto de la pantalla: entran enteras las de todos los carriles, de las orejas a los pies. */
export const MARGEN_LLEGADA_ARRIBA = 0.14;
export const MARGEN_FOTO_ABAJO = 0.02;
/** Cuánto se corre el encuadre de la foto a la derecha, en fracción del ancho: la línea no va en el medio, y la cámara sigue en su plano. */
export const CORRE_FOTO = 0.2;
/**
 * A qué altura mira la vista de la línea, en altos de llama desde el suelo. A media altura (0,5) lo que limitaba el acercamiento era el borde de
 * abajo (la llama del carril más cercano, que se ve más grande y más abajo, sacaba los pies) y arriba sobraba lugar; además, las de punta que
 * venían por los carriles cercanos se salían por abajo en el último segundo. Mirando más abajo el cuadro se reparte parejo: entra más acercamiento
 * y se cortan menos.
 */
export const MIRA_LINEA_Y = 0.2;
/** Alto de la ganadora en el festejo, como fracción del alto de la pantalla: 0,31 son 335 px en 1080 (la meta pide 300). */
export const ALTO_FESTEJO = 0.31;
/** A qué altura de la pantalla va el centro de la ganadora en el festejo (el cartel queda arriba). */
export const Y_FESTEJO = 0.66;

/** Cuánto antes de T se corta a la vista de frente, en segundos. */
export const LLEGADA_ANTES = 3;
/**
 * Cuánto antes de abrirse la recta empieza a bajar la cámara. El viaje de la base al riel (más baja y más cerca) dura de 1,4 a 2,4 s por los
 * topes de giro y de acercamiento: si empezara recién al abrirse, durante el primer segundo y medio de la recta las finalistas se verían
 * a mitad de camino. Así llega cuando las llamas ya están en sus carriles.
 */
export const RECTA_ANTES = 1.6;
/**
 * Más tiempo que esto entre dos cuadros, o ir hacia atrás, es un corte del reloj (saltar el show, abrir la página en medio, armar la cámara de
 * nuevo): la cámara corta sin viaje. Un cuadro largo que no llega a esto no es un corte: el riel avanza todos los pasos que se perdió.
 */
export const SALTO_RELOJ = 1;
/** Cuántos segundos atrás se rehace el riel cuando no se lo venía siguiendo: el filtro de 0,7 s olvida todo lo anterior (queda menos de 0,2 px). */
const REHACE_RIEL = 6;
/** Cuánto después de su hora nominal puede caer el golpe (el cuadro que lo ve) para contar como el nominal. */
const TOLERA_GOLPE = 0.25;
/**
 * Cuánto antes de su hora nominal puede caer el golpe para contar como el nominal: un cuadro. El kit (`crear.ts`) suma a la espera del golpe el
 * cuadro entero que cruza T, así que el golpe cae hasta un cuadro antes; un cuadro no pasa de 0,05 s reales (`overlay.ts`), que con el ritmo más
 * corto (0,55) son 0,09 s de juego.
 */
const TOLERA_GOLPE_ANTES = 0.1;
/** Lo que mide un cuerpo de la marcha, en anchos de pantalla. */
const CUERPO_ANCHO = CUERPO * ENSANCHE * RECTA;
/** Cuántas de adelante marcan el centro del riel de la recta. */
export const GRUPO_RIEL = 5;

/** Cómo mira cada plano: el costado desde donde se mira (`yaw`, adelante es positivo), qué tan baja (`pitch`) y el campo vertical. */
export const FOV_RECTA = 20 * RAD;
/**
 * Casi de costado y no tan baja: con la cámara más adelante (0,36) y a ras (0,17) las ocho se apilaban en diagonal, en cuatro de cada diez pares la que iba
 * adelante se veía atrás, y a uno de cada cinco jinetes lo tapaba la llama del carril de al lado.
 */
export const YAW_RECTA = 0.16;
export const PITCH_RECTA = 0.23;
/** El celular parado mira casi derecho de costado: en una pantalla angosta, a la que va adelante se la ve adelante (antes, uno de cada cuatro pares salía al revés). */
export const YAW_RECTA_CEL = 0.03;
/**
 * La foto mira desde más arriba que la recta: con la cámara casi a ras (0,1) la llama del carril de adelante quedaba gigante y cortada tapando la línea, y los
 * carriles no se escalonaban; con 0,3 se ven de arriba y se distingue quién cruza. El lente es más largo (`FOV_FOTO`) para lo mismo: la cámara queda más lejos
 * y ninguna llama está en primer plano; el acercamiento (alto de las llamas) es el mismo.
 */
export const PITCH_FOTO = 0.3;
export const FOV_FOTO = 20 * RAD;
/**
 * La vista de frente: el lente (largo: aplasta la distancia), a qué altura mira y cuánto lugar deja a los costados de los carriles que encuadra, en
 * carriles. `MIRA_FRENTE_Y`, a qué altura del alto de una llama va el centro de la pantalla.
 */
export const FOV_FRENTE = 15 * RAD;
export const PITCH_FRENTE = 0.075;
export const PITCH_FRENTE_CEL = 0.11;
export const AIRE_FRENTE = 0.8;
/**
 * De frente la pista se ve más angosta: los carriles quedan a esta parte del alto de una llama uno de otro (en el celular parado, más juntos). Con su
 * ancho de siempre las ocho entraban diminutas. Se angosta el mundo entero alrededor del medio de los carriles, con el corte, y las llamas no.
 */
export const CARRIL_FRENTE = 0.56;
export const CARRIL_FRENTE_CEL = 0.47;
export const MIRA_FRENTE_Y = 0.72;
/** En el celular parado sobra alto: las llamas van más abajo del medio, en esta fracción de la pantalla, y arriba entran sus nombres. */
export const BAJA_FRENTE_CEL = 0.21;
export const YAW_FESTEJO = 0.5;
export const PITCH_FESTEJO = 0.15;
/**
 * En un celular parado la pantalla es alta y angosta: con la cámara baja, los ocho carriles quedaban en una franja de un cuarto del alto y abajo,
 * pista vacía (se vio en las tiras). Más alta, los carriles se abren hacia abajo y llenan la pantalla. Con 0,36 a uno de cada
 * cinco jinetes lo tapaba la llama del carril de al lado. Más alta que esto, los carriles piden tanto lugar que las llamas quedan chicas.
 */
export const PITCH_RECTA_CEL = 0.42;
export const PITCH_FOTO_CEL = 0.35;
export const PITCH_FESTEJO_CEL = 0.28;
/**
 * Cuánto tarda en aplicarse el despeje del cartel desde el golpe: el cartel entra desde cero y la cámara no salta (cero velocidad en los extremos).
 * Con `cartelConGolpe` el cartel crece desde el golpe (`stage.ts`): su escala va de 0 a 1 en 0,9 s con `elastic.out(1, 0.55)`, que llega a 1 por
 * primera vez a un cuarto del período (0,55 / 4 de la curva), o sea a los 0,124 s. El despeje termina en ese momento, cuando el cartel ya está entero.
 */
export const RAMPA_CARTEL = (0.9 * 0.55) / 4;
/** El giro lento del festejo y hasta dónde llega, en radianes por segundo y en radianes. */
export const GIRO_FESTEJO = 0.035;
export const GIRO_FESTEJO_TOPE = 0.22;
/** Cuánto se corre el grupo del centro de la pantalla en la recta, en anchos: queda un poco más de aire adelante. */
export const CORRE_RECTA = -0.02;

/* ------------------------------------------------------------------ proyección */
const suave = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/**
 * Dónde cae un punto del mundo 3D en una pantalla de `W` por `H`, con la pose de la cámara (la misma cuenta de `PerspectiveCamera` y
 * `lookAt` de three.js, con el vertical arriba). `prof` es la distancia a lo largo del eje óptico: negativa, el punto está detrás.
 */
export function proyectar(pose: Pose3D, W: number, H: number, p: V3): { x: number; y: number; prof: number } {
  const f: V3 = [pose.mira[0] - pose.pos[0], pose.mira[1] - pose.pos[1], pose.mira[2] - pose.pos[2]];
  const lf = Math.hypot(f[0], f[1], f[2]) || 1;
  f[0] /= lf; f[1] /= lf; f[2] /= lf;
  // derecha = f × arriba (arriba = (sin giro, cos giro, 0))
  const up: V3 = [Math.sin(pose.giro), Math.cos(pose.giro), 0];
  let r: V3 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
  const lr = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / lr, r[1] / lr, r[2] / lr];
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d: V3 = [p[0] - pose.pos[0], p[1] - pose.pos[1], p[2] - pose.pos[2]];
  const cx = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
  const cy = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const prof = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const foco = H / 2 / Math.tan(pose.fov / 2);
  return { x: W * (0.5 + (pose.corre ?? 0)) + (cx / prof) * foco, y: H / 2 - (cy / prof) * foco, prof };
}

/** Una finalista tal como la deja la escena: dónde pisa en el mundo 2D (píxeles) y de qué tamaño. */
export interface Puesto {
  persona: number;
  x: number;
  y: number;
  esc: number;
  /**
   * Lo más alto que llega su salto en esta hora (el festejo de quien gana), en píxeles del mundo 2D, como el `salto` del 3D: la llama entera sube eso.
   * Sin él, pisa el suelo.
   */
  salto?: number;
}

/** Dónde caen en la pantalla la cabeza y los pies de una llama (en lo más alto de su salto, si salta): lo que mide `medir-escala-carrera` (el alto de su caja). */
export function cajaEnPantalla(pose: Pose3D, W: number, H: number, u: number, c: Puesto): { x: number; y: number; alto: number; prof: number } {
  const s = escala3D(u);
  const escala = c.esc * s * TAM3D;
  const x = c.x * s, z = c.y * s * ZC;
  const aire = Math.max(0, c.salto ?? 0) * s;
  const cab = proyectar(pose, W, H, [x + 6 * escala, LLAMA_ALTO * escala + aire, z]);
  const pie = proyectar(pose, W, H, [x, aire, z]);
  return { x: cab.x, y: cab.y, alto: Math.abs(pie.y - cab.y), prof: cab.prof };
}

/** ¿El centro de la caja de la llama (de la cabeza al pie) está adentro de la pantalla? Igual que `aLaVista` de `scripts/lib/escala-carrera.mjs`. */
export function aLaVistaPx(c: { x: number; y: number; alto: number; prof: number }, W: number, H: number): boolean {
  return c.prof > 0 && c.x >= 0 && c.x <= W && c.y + c.alto / 2 >= 0 && c.y + c.alto / 2 <= H;
}

/** Hasta cuánto se acerca la cámara en la pista, en un celular parado, y cada cuánto se prueba. */
const ACERCA_PISTA = 1.4, PASO_PISTA = 0.05;
/** En cuántos segundos llega a lo que puede, y con cuántas miradas hacia atrás se suaviza. */
const LLEGA_PISTA_S = 3, MIRADAS = 16;
/** Cuántas veces más cerca, y cuánto baja lo que mira, en píxeles del mundo 2D: así la última fila sube y no queda debajo del relator. */
export interface CercaDeLaPista { k: number; baja: number }
/** Dónde pisa una que corre: `x` en píxeles del mundo 2D desde el frente del grupo, e `y`, la de su fila. */
export interface EnLaPista { x: number; y: number }
const DE_LEJOS: CercaDeLaPista = { k: 1, baja: 0 };

/** Dónde pisan las que siguen corriendo, segundo a segundo, de la salida a la recta. */
export function correnPorSegundo(d: { gente: readonly number[]; tSalida: number; tAbre: number; tiempos: { cae: ReadonlyMap<number, number> }; orden: { puntaje(persona: number, t: number): number } }, cuerpo: number, y: (persona: number) => number): EnLaPista[][] {
  return Array.from({ length: Math.max(1, Math.ceil(d.tAbre - d.tSalida)) }, (_, s) => {
    const t = d.tSalida + s;
    return d.gente.filter((p) => (d.tiempos.cae.get(p) ?? Infinity) > t).map((p) => ({ x: d.orden.puntaje(p, t) * cuerpo, y: y(p) }));
  });
}

/**
 * En un celular parado, con mucha gente, el director del 2D mira de tan lejos que cada llama medía 31 px y media pantalla era cielo. La cámara
 * del 3D se acerca lo que dejan las filas, que la primera y la última entren enteras entre `arriba` y `abajo`, y lo que deja el grupo a lo
 * ancho, con su frente donde el director lo pone (`frente`, en anchos de pantalla).
 *
 * `horas` dice dónde pisan, segundo a segundo, las que siguen corriendo, y la respuesta es una por segundo: con treinta el grupo es más ancho
 * que la pantalla y se angosta a medida que se quedan, así que la cámara se acerca con él y nunca vuelve atrás. **No deja afuera a nadie que
 * de lejos se veía.** Mira dónde pisan todas, nunca quién es cada una. En las demás pantallas no cambia nada.
 */
export function acercaEnLaPista(P: { w: number; h: number; u: number }, forma: { esc: number; filas: number; yPie(fila: number): number }, horas: readonly (readonly EnLaPista[])[], frente: number, arriba: number, abajo: number): CercaDeLaPista[] {
  if (P.w >= P.h) return horas.map(() => DE_LEJOS);
  const mira = (c: CercaDeLaPista): Pose3D => camara3D({ x: 0, y: P.h / 2 + c.baja, zoom: c.k, rot: 0 }, P.w, P.h, P.u, forma.esc);
  const caja = (pose: Pose3D, q: EnLaPista): ReturnType<typeof cajaEnPantalla> => cajaEnPantalla(pose, P.w, P.h, P.u, { persona: 0, x: (frente - 0.5) * P.w + q.x, y: q.y, esc: forma.esc });
  const filas = [0, forma.filas - 1].map((f) => ({ x: 0, y: forma.yPie(f) })), pasos = [DE_LEJOS];
  for (let k = 1 + PASO_PISTA; k < ACERCA_PISTA + 1e-6; k += PASO_PISTA) {
    let baja = pasos.at(-1)!.baja, sobra = Infinity, sube = 0;
    // Baja lo justo para que la última fila quede arriba del relator. Con la perspectiva no es una cuenta sola: en unas pocas vueltas llega.
    for (let v = 0; v < 6 && sobra > 0.5; v++) {
      const pose = mira({ k, baja }), cs = filas.map((q) => caja(pose, q));
      sobra = Math.max(...cs.map((c) => c.y + c.alto)) - abajo;
      sube = Math.min(...cs.map((c) => c.y));
      if (sobra > 0.5) baja += sobra / k;
    }
    if (sobra > 0.5 || sube < arriba) break;
    pasos.push({ k, baja });
  }
  const poses = pasos.map(mira);
  /** Cuántas quedan afuera de lado. Si la que va adelante no entra, la cámara se corre con ella (`corrimientoLider`) y las de atrás se van más. */
  const afuera = (pose: Pose3D, corren: readonly EnLaPista[]): number => {
    const cs = corren.map((q) => caja(pose, q)), va = cs[corren.reduce((a, q, i) => (q.x > corren[a]!.x ? i : a), 0)];
    if (!va) return 0;
    const corre = Math.max(0, va.x + 0.45 * va.alto - (P.w - AIRE_LIDER - HOLGURA_LIDER)) / va.alto;
    return cs.filter((c) => c.x - corre * c.alto < 0 || c.x - corre * c.alto > P.w).length;
  };
  let hasta = pasos.length - 1;
  // De atrás para adelante: lo que se acerca en un segundo tiene que servir también para todos los que siguen.
  return [...horas].reverse().map((corren) => {
    const deLejos = afuera(poses[0]!, corren);
    let i = 0;
    while (i < hasta && afuera(poses[i + 1]!, corren) <= deLejos) i++;
    return pasos[(hasta = i)]!;
  }).reverse();
}

/** Cuánto se acerca `s` segundos después de la salida: un promedio de lo que ya podía, así va sin tirones y no se adelanta a lo que entra. */
export function cercaALaHora(cercas: readonly CercaDeLaPista[], s: number): CercaDeLaPista {
  const de = [DE_LEJOS, ...cercas], en = (x: number, que: "k" | "baja"): number => {
    const i = Math.max(0, Math.min(x, de.length - 1)), antes = de[Math.floor(i)]![que];
    return antes + (de[Math.ceil(i)]![que] - antes) * (i % 1);
  };
  let k = 0, baja = 0, peso = 0;
  for (let i = 0; i < MIRADAS; i++) {
    const u = (i + 0.5) / MIRADAS, w = u * (1 - u), x = s - u * LLEGA_PISTA_S;
    k += w * en(x, "k");
    baja += w * en(x, "baja");
    peso += w;
  }
  return { k: k / peso, baja: baja / peso };
}

/* ----------------------------------------------------------------- las órbitas */
/** Cómo mira la cámara a un punto: desde qué costado, qué tan alto, a qué distancia (logaritmo) y con qué campo (logaritmo de su tangente). */
interface Orbita {
  yaw: number;
  pitch: number;
  lDist: number;
  lTg: number;
}
interface Mira extends Orbita {
  m: V3;
  /** Cuánto se corre el encuadre a la derecha, en fracción del ancho. Sin decir, nada. */
  corre?: number;
}

const orbita = (yaw: number, pitch: number, dist: number, fov: number): Orbita => ({ yaw, pitch, lDist: Math.log(dist), lTg: Math.log(Math.tan(fov / 2)) });
const distDe = (o: Orbita): number => Math.exp(o.lDist);
const fovDe = (o: Orbita): number => 2 * Math.atan(Math.exp(o.lTg));
/** La ampliación en el punto mirado (en logaritmo): sube cuando la cámara se acerca o cierra el campo. */
const lMag = (o: Orbita): number => -(o.lDist + o.lTg);

/** La pose de three.js para una mira: la cámara a `dist` del punto mirado, del costado `yaw` (adelante es +x), a la altura `pitch`. */
export function poseDe(m: Mira): Pose3D {
  const d = distDe(m), ce = Math.cos(m.pitch);
  return { pos: [m.m[0] + d * Math.sin(m.yaw) * ce, m.m[1] + d * Math.sin(m.pitch), m.m[2] + d * Math.cos(m.yaw) * ce], mira: [m.m[0], m.m[1], m.m[2]], fov: fovDe(m), giro: 0, ...(m.corre ? { corre: m.corre } : {}) };
}

/** De una pose a su mira (la cámara que viene de la base, con el vertical arriba): para empezar un cambio de plano desde donde está. */
export function miraDe(p: Pose3D): Mira {
  const o: V3 = [p.pos[0] - p.mira[0], p.pos[1] - p.mira[1], p.pos[2] - p.mira[2]];
  const d = Math.hypot(o[0], o[1], o[2]) || 1;
  return { m: [p.mira[0], p.mira[1], p.mira[2]], yaw: Math.atan2(o[0], o[2]), pitch: Math.asin(Math.max(-1, Math.min(1, o[1] / d))), lDist: Math.log(d), lTg: Math.log(Math.tan(p.fov / 2)) };
}

/** Hacia dónde mira la cámara, normalizado. */
export function ejeDe(p: Pose3D): V3 {
  const f: V3 = [p.mira[0] - p.pos[0], p.mira[1] - p.pos[1], p.mira[2] - p.pos[2]];
  const l = Math.hypot(f[0], f[1], f[2]) || 1;
  return [f[0] / l, f[1] / l, f[2] / l];
}

/** El ángulo entre dos ejes, en radianes. */
export const anguloEntre = (a: V3, b: V3): number => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

/** La ampliación de una pose en su punto mirado (en logaritmo): 1 / (distancia por tangente de la mitad del campo). */
export function ampliacionDe(p: Pose3D): number {
  const d = Math.hypot(p.pos[0] - p.mira[0], p.pos[1] - p.mira[1], p.pos[2] - p.mira[2]);
  return -Math.log(d * Math.tan(p.fov / 2));
}

/** Lo que se fija una vez para el final: entre qué carriles se mira, la vista de frente (y lo que mide ahí un carril) y el acercamiento de la foto. */
interface Final {
  z: number;
  frente: Mira;
  carrilPx: number;
  veces: number;
}

/* --------------------------------------------------------------- el director */
export type Plano = "base" | "recta" | "llegada" | "foto" | "festejo";

export interface Marco {
  w: number;
  h: number;
  u: number;
}

export interface ConfigCamara {
  marco: Marco;
  /** Cuándo se abre la recta, cuándo cruza la ganadora (T) y cuándo cae el golpe si no se mueve (T + lo que dura la foto dividido por el ritmo, como en `crear.ts`). */
  tAbre: number;
  tCrown: number;
  tGolpe: number;
  /** Dónde está la meta, en x del mundo 2D, y los carriles de la final (píxeles del mundo 2D). */
  metaX: number;
  carriles: { y0: number; y1: number; n: number; esc: number };
}

export interface EntradaCamara {
  t: number;
  /** Las finalistas en este cuadro, con la posición que les dio la escena. */
  puestos: readonly Puesto[];
  /**
   * Dónde pisa cada finalista en una hora cualquiera (la misma cuenta que `puestos`, que son las de `t`): la cámara la pide para las horas de
   * la grilla por las que pasa entre dos cuadros y para las de los hitos. Sin ella, todas las horas usan `puestos`.
   */
  puestosEn?: (t: number) => readonly Puesto[];
  /** La cámara del director del 2D traducida a perspectiva: manda hasta que se abre la recta. */
  base: Pose3D;
  /** Quién gana (se mira recién desde el golpe), y la hora de juego en que cayó el golpe (`null` si no cayó). */
  ganadora: number;
  golpeEn: number | null;
  /**
   * Dónde termina el cartel de quien gana, en píxeles desde arriba de la pantalla (con su margen). Desde el golpe la cabeza de la ganadora no queda
   * encima de ese borde: si el viaje al festejo la pasa por detrás del cartel, la cámara sube entera (sin girar ni cambiar el acercamiento) lo que haga
   * falta. Sin él no se despeja nada.
   */
  bajoCartel?: number;
  /**
   * El borde de abajo de lo que se ve, en píxeles (encima del relator). Con él, desde el golpe la ganadora entra entera entre el cartel y ese borde: en
   * el celular apaisado la banda es más baja que la llama del festejo y la cámara se aleja lo justo.
   */
  pisoCierre?: number;
}

export interface Angosta {
  z: number;
  k: number;
  /** Cuánto mide un carril en la pantalla cuando empieza la vista de frente, en píxeles: después solo crece. Con eso se reparten los nombres. */
  carrilPx: number;
}

export interface SalidaCamara {
  pose: Pose3D;
  plano: Plano;
  /** Este cuadro es un corte declarado (de un plano a otro sin viaje, o un salto del reloj): los auditores no lo cuentan como giro. */
  corte: boolean;
  /** De frente, cuánto se angosta la pista alrededor de `z` (el medio de los carriles, en el mundo 3D): `k` por su ancho. */
  angosta?: Angosta;
  /** Este cuadro es de la foto: la escena está congelada y la cámara, quieta. */
  foto: boolean;
}

export interface Camara3D {
  cuadro(e: EntradaCamara): SalidaCamara;
  /** La hora de juego en que empieza la llegada y en que empieza la foto, para los auditores: las nominales, las mismas en cualquier corrida. */
  hitos(): { llegada: number; foto: number };
}

/** Cuántos segundos hace falta para ir de `a` a `b` sin pasar el pico de giro ni de acercamiento. */
export function duracionDelCambio(a: Orbita, b: Orbita): number {
  // Lo que gira el eje: el costado (sobre el círculo a la altura de la cámara) y la altura.
  const giro = Math.hypot(Math.cos((a.pitch + b.pitch) / 2) * (b.yaw - a.yaw), b.pitch - a.pitch);
  const zoom = Math.abs(lMag(b) - lMag(a));
  return Math.max(GLIDE_MIN, (PICO_SUAVE * giro) / GIRO_PICO, (PICO_SUAVE * zoom) / ZOOM_PICO);
}

export function crearCamara3D(cfg: ConfigCamara): Camara3D {
  const { marco, tAbre, tCrown, metaX, carriles } = cfg;
  const { w: W, h: H, u } = marco;
  const retrato = H > W * 1.1;
  const s = escala3D(u);
  const metaX3 = metaX * s;
  // El alto de una llama de las finalistas en el mundo 3D, y el centro de los carriles a lo ancho de la pista.
  const hl = LLAMA_ALTO * carriles.esc * s * TAM3D;
  const zLanes = ((carriles.y0 + carriles.y1) / 2) * s * ZC;
  /** Lo que mide un carril a lo ancho, y cuánto se angosta la pista de frente. */
  const CARRIL = ((carriles.y1 - carriles.y0) / Math.max(1, carriles.n)) * s * ZC;
  const angosta = { z: zLanes, k: Math.min(1, ((retrato ? CARRIL_FRENTE_CEL : CARRIL_FRENTE) * hl) / CARRIL) };
  const x3 = (c: Puesto): number => (c.x + ((LLAMA_HOCICO + LLAMA_COLA) / 2) * c.esc) * s;
  const z3 = (c: Puesto): number => c.y * s * ZC;
  const nariz = (c: Puesto): number => (c.x + LLAMA_HOCICO * c.esc) * s;
  const altoRecta = retrato ? ALTO_RECTA_CEL : ALTO_RECTA;
  const acercaFoto = retrato ? FOTO_A_CEL : FOTO_A;
  /** Las horas nominales de los hitos: no dependen de los cuadros que haya habido. */
  const tRecta = tAbre - RECTA_ANTES;
  const tLlegada = tCrown - LLEGADA_ANTES;
  const tGolpeNominal = Math.max(tCrown + 0.05, cfg.tGolpe);

  /** La distancia a la que una llama de alto `hl` mide `frac` del alto de la pantalla, mirada desde la altura `pitch` con el campo `fov`. */
  const distPara = (frac: number, pitch: number, fov: number): number => (hl * Math.cos(pitch)) / (2 * frac * Math.tan(fov / 2));

  /* ------------------------------------------------------------ los planos */
  // La recta: la órbita fija. El punto mirado lo pone el riel.
  const pitchRecta = retrato ? PITCH_RECTA_CEL : PITCH_RECTA;
  const pitchFoto = retrato ? PITCH_FOTO_CEL : PITCH_FOTO;
  const fovFoto = retrato ? FOV_RECTA : FOV_FOTO;
  const pitchFestejo = retrato ? PITCH_FESTEJO_CEL : PITCH_FESTEJO;
  const yawRecta = retrato ? YAW_RECTA_CEL : YAW_RECTA;
  /**
   * El plano de la recta de esta pantalla y esta cantidad de carriles: el mayor acercamiento con el que entran enteras la del carril del fondo (con su
   * nombre encima) y la del de adelante, y cuánto por encima del suelo mira para dejarlas en el medio de lo que queda libre.
   */
  const acercaRecta = (): { orb: Orbita; y: number; coloca: number } => {
    const zona = retrato ? ZONA_RECTA_CEL : ZONA_RECTA, fondo = carriles.y0 * s * ZC + CARRIL - zLanes, frente = carriles.y1 * s * ZC - zLanes, cuerpo = CUERPO_ANCHO * W * s, largo = (LLAMA_HOCICO - LLAMA_COLA) * carriles.esc * s * TAM3D;
    const probar = (alto: number): { orb: Orbita; y: number; coloca: number; entra: boolean } => {
      const orb = orbita(yawRecta, pitchRecta, distPara(alto, pitchRecta, FOV_RECTA), FOV_RECTA);
      let y = 0.55 * hl, sobra = 0, ancho = 0, coloca = 0.5;
      for (let i = 0; i < 5; i++) {
        const pose = poseDe({ ...orb, m: [0, y, 0] }), en = (p: V3): { x: number; y: number } => proyectar(pose, W, H, p);
        const cabeza = en([0, hl, fondo]).y / H - zona.arriba, pie = zona.abajo - en([0, 0, frente]).y / H;
        const xs = [fondo, frente].flatMap((z) => [-ESTIRA_RECTA.atras * cuerpo - largo / 2, ESTIRA_RECTA.adelante * cuerpo + largo / 2].map((x) => en([x, 0.5 * hl, z]).x / W));
        sobra = cabeza + pie;
        ancho = Math.max(...xs) - Math.min(...xs);
        coloca = 1 - (Math.max(...xs) + Math.min(...xs)) / 2 + CORRE_RECTA;
        // Lo que falta de un lado se le saca al otro.
        y += (((cabeza - pie) / 2) * hl) / alto * -1;
      }
      return { orb, y, coloca, entra: sobra >= 0 && ancho <= zona.ancho };
    };
    let lo = altoRecta, hi = retrato ? ALTO_RECTA_CEL_MAX : ALTO_RECTA_MAX;
    if (!probar(lo).entra) return probar(lo);
    if (probar(hi).entra) return probar(hi);
    for (let i = 0; i < 14; i++) {
      const alto = (lo + hi) / 2;
      if (probar(alto).entra) lo = alto;
      else hi = alto;
    }
    return probar(lo);
  };
  const { orb: ORB_RECTA, y: MIRA_RECTA_Y, coloca: COLOCA_GRUPO } = acercaRecta();
  /** Medio ancho de la pantalla a la distancia de la recta, en unidades 3D: para colocar el grupo. */
  const mediaAnchoRecta = (distDe(ORB_RECTA) * Math.tan(FOV_RECTA / 2) * W) / H;

  /** El centro del grupo de punta: el promedio de los cuerpos de las `k` de adelante (por la nariz). Nunca una sola. */
  const centroDelGrupo = (puestos: readonly Puesto[], k: number): { x: number; z: number } => {
    const todas = [...puestos].sort((a, b) => nariz(b) - nariz(a) || a.persona - b.persona);
    const orden = todas.slice(0, Math.max(1, Math.min(k, todas.length)));
    const n = orden.length || 1;
    let sx = 0, sz = 0;
    for (const c of orden) {
      sx += x3(c);
      sz += z3(c);
    }
    return { x: orden.length ? sx / n : metaX3, z: orden.length ? sz / n : zLanes };
  };

  /* --------------------------------------------------------------- el estado */
  let plano: Plano = "base";
  let tPrev = -Infinity;
  let ultimaBase: Pose3D | null = null;
  /** El cambio de plano en curso: desde dónde, desde cuándo y cuánto dura. */
  let cambio: { t0: number; dur: number; desde: Mira } | null = null;
  /** El festejo: desde cuándo corre (la hora nominal del golpe) y cómo termina el cambio. */
  let tFestejo = -1;
  let ultimoMira: Mira | null = null;

  function salida(m: Mira, p: Plano, corte: boolean, foto = false): SalidaCamara {
    ultimoMira = m;
    return { pose: poseDe(m), plano: p, corte, foto };
  }

  /* ------------------------------------------------------------ el riel */
  const H_PASO = 1 / PASOS_POR_SEGUNDO;
  /** Lo que el filtro del riel se queda atrás del grupo, en segundos: apunta esa misma parte más adelante, y así el grupo queda en su lugar de la pantalla. */
  const ATRASO = 0.7;
  /** Un pasa-bajos suave (0,7 s) y con tope de velocidad: el riel acompaña al grupo sin tirones. Los dos, por paso de la grilla. */
  const FILTRO_RIEL = 1 - Math.exp(-H_PASO / ATRASO);
  const TOPE_RIEL = VIAJE_MAX * hl * H_PASO;
  /** El primer paso de la grilla en que existe el riel: el de la hora en que empieza la recta. */
  const kRecta = pasoDe(tRecta);
  const REHACE_PASOS = Math.round(REHACE_RIEL * PASOS_POR_SEGUNDO);
  /** El riel en el paso `rielK` (`rielA`) y en el siguiente (`rielB`, que se calcula adelantado para mostrar entre los dos pasos). */
  let rielK = 0;
  let rielA: V3 | null = null;
  let rielB: V3 | null = null;

  /** Dónde quiere estar el riel: el punto mirado va delante del centro del grupo lo justo para que el grupo quede a `COLOCA_GRUPO` del ancho (deja aire adelante). */
  const objetivoRiel = (puestos: readonly Puesto[]): V3 => {
    const g = centroDelGrupo(puestos, GRUPO_RIEL);
    return [g.x + (0.5 - COLOCA_GRUPO) * 2 * mediaAnchoRecta, MIRA_RECTA_Y, zLanes];
  };
  /** El riel en el paso `k + 1` a partir del que tiene en el paso `k`, con el objetivo de la hora de ese paso. */
  const pasoRiel = (r: V3, k: number, en: (t: number) => readonly Puesto[]): V3 => {
    const objetivo = objetivoRiel(en((k + 1) * H_PASO + ATRASO));
    const sale: V3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const d = ((objetivo[i] as number) - (r[i] as number)) * FILTRO_RIEL;
      sale[i] = (r[i] as number) + Math.max(-TOPE_RIEL, Math.min(TOPE_RIEL, d));
    }
    return sale;
  };

  /**
   * Dónde está el riel en la hora `t`: función de la hora y nada más. Avanza los pasos enteros de la grilla (60 por segundo) que van desde el
   * último calculado hasta el de `t`, sin importar cuántos cuadros hubo ni cuándo cayeron, y entre dos pasos se muestra la mezcla de los dos
   * (así a 120 cuadros por segundo no se mueve de a escalones). Empieza en el objetivo del primer paso de la recta; si no se lo venía siguiendo
   * (la hora salta, o la cámara es nueva) se rehace desde seis segundos antes, de donde el filtro ya olvidó cómo era.
   */
  function rielEn(t: number, en: (t: number) => readonly Puesto[]): V3 {
    const k = pasoDe(t);
    let a = rielA, b = rielB;
    if (!a || k < rielK || k - rielK > REHACE_PASOS) {
      rielK = Math.max(kRecta, k - REHACE_PASOS);
      a = objetivoRiel(en(rielK * H_PASO + ATRASO));
      b = null;
    }
    while (rielK < k) {
      a = b ?? pasoRiel(a, rielK, en);
      b = null;
      rielK++;
    }
    b ??= pasoRiel(a, rielK, en);
    rielA = a;
    rielB = b;
    const f = Math.max(0, Math.min(1, t * PASOS_POR_SEGUNDO - k));
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  }

  /** La mira del riel de la recta: la órbita fija con el punto mirado en el riel. */
  const miraRecta = (t: number, en: (t: number) => readonly Puesto[]): Mira => {
    const m = rielEn(t, en), ahora = en(t);
    // Con poca gente largan más grandes y llegan a su tamaño al entrar en su carril: mientras tanto la cámara queda más lejos en la misma medida.
    const mas = ahora.length ? Math.max(1, ahora.reduce((a, c) => a + c.esc, 0) / ahora.length / carriles.esc) : 1;
    return { ...ORB_RECTA, lDist: ORB_RECTA.lDist + Math.log(mas), m: [m[0], m[1] * mas, m[2]] };
  };

  /**
   * La vista de la foto, a `veces` la ampliación de la recta: de costado, perpendicular a la línea, mirando la línea misma a `MIRA_LINEA_Y` del alto
   * de una llama y a la profundidad `z` (entre los carriles de las que pelean). La cámara queda en el plano de la línea, así que la línea cae vertical en el
   * centro de la pantalla en todos los carriles: una nariz que la pasó se ve pasada esté en el carril que esté (mirando un punto antes de la línea,
   * la perspectiva la inclinaba y una nariz del carril de atrás parecía más atrás de lo que iba).
   */
  const miraSobreLaLinea = (veces: number, z: number): Mira => ({ ...orbita(0, pitchFoto, distPara(altoRecta, pitchFoto, fovFoto) / veces, fovFoto), m: [metaX3, MIRA_LINEA_Y * hl, z], corre: CORRE_FOTO });

  /**
   * Lo que fija la vista de frente y la de la foto, con las finalistas tal como están en la hora nominal del corte (no en el cuadro que cayó primero):
   * entran todas, no solo las que pelean, así nadie que llega corriendo se queda afuera de su llegada y la meta queda en el medio. De frente, a lo ancho
   * entran con aire. En la foto, el acercamiento es el mayor que las deja enteras hasta `FOTO_A`. No mira quién va adelante: solo en qué carriles corren.
   */
  function fijarLlegada(puestos: readonly Puesto[]): Final {
    const zs = puestos.map(z3);
    const zMin = zs.length ? Math.min(...zs) : zLanes, zMax = zs.length ? Math.max(...zs) : zLanes;
    const z = (zMin + zMax) / 2;
    /** ¿A `veces` entran la cabeza (con su nombre arriba) y el pie de una llama parada en la línea en los dos carriles de las puntas? */
    const caben = (veces: number, arriba: number, abajo: number): boolean => {
      const pose = poseDe(miraSobreLaLinea(veces, z));
      for (const zz of [zMin, zMax]) {
        if (proyectar(pose, W, H, [metaX3, hl, zz]).y < arriba * H) return false;
        if (proyectar(pose, W, H, [metaX3, 0, zz]).y > (1 - abajo) * H) return false;
      }
      return true;
    };
    /** El mayor acercamiento, entre 1 y `tope`, con el que caben: acercarse las separa, así que se busca por bisección. */
    const mayor = (tope: number, arriba: number, abajo: number): number => {
      if (caben(tope, arriba, abajo)) return tope;
      let lo = 1, hi = tope;
      if (!caben(lo, arriba, abajo)) return lo;
      for (let i = 0; i < 16; i++) {
        const m = (lo + hi) / 2;
        if (caben(m, arriba, abajo)) lo = m;
        else hi = m;
      }
      return lo;
    };
    // De frente: a la distancia en que todos los carriles, con su aire, llenan el ancho (y en una pantalla baja, el alto de una llama con su nombre).
    const mitad = Math.max(((zMax - zMin) / 2 + AIRE_FRENTE * CARRIL) * angosta.k * (H / W), 1.35 * hl);
    const frente: Mira = { ...orbita(Math.PI / 2, retrato ? PITCH_FRENTE_CEL : PITCH_FRENTE, mitad / Math.tan(FOV_FRENTE / 2), FOV_FRENTE), m: [metaX3, MIRA_FRENTE_Y * hl + (retrato ? 2 * BAJA_FRENTE_CEL * mitad : 0), angosta.z + (z - angosta.z) * angosta.k] };
    const vista = poseDe(frente), lejos = puestos.length ? Math.min(...puestos.map(x3)) : metaX3;
    const carrilPx = Math.abs(proyectar(vista, W, H, [lejos, hl, angosta.z + CARRIL * angosta.k]).x - proyectar(vista, W, H, [lejos, hl, angosta.z]).x);
    return { z, frente, carrilPx, veces: mayor(acercaFoto, MARGEN_LLEGADA_ARRIBA, MARGEN_FOTO_ABAJO) };
  }
  /** Las dos vistas del final de esta ronda, fijadas la primera vez que hacen falta (siempre con las finalistas de la hora nominal). */
  let llegada: Final | null = null;
  const llegadaDe = (en: (t: number) => readonly Puesto[]): Final => (llegada ??= fijarLlegada(en(tLlegada)));

  /** La llegada, de frente: la cámara quieta y ellas que vienen. */
  const miraLlegada = (en: (t: number) => readonly Puesto[]): Mira => llegadaDe(en).frente;

  /** La foto: de costado, en el plano de la línea, quieta. */
  const miraFoto = (en: (t: number) => readonly Puesto[]): Mira => {
    const ll = llegadaDe(en);
    return miraSobreLaLinea(ll.veces, ll.z);
  };

  /** El festejo: la ganadora a `ALTO_FESTEJO` en el tercio de abajo, vista de tres cuartos, y un giro lento. */
  function miraFestejo(puestos: readonly Puesto[], ganadora: number, t: number): Mira {
    const c = puestos.find((p) => p.persona === ganadora) ?? puestos[0];
    const giro = Math.min(GIRO_FESTEJO_TOPE, Math.max(0, t - (tFestejo + cambioDur)) * GIRO_FESTEJO);
    const dist = distPara(ALTO_FESTEJO, pitchFestejo, FOV_RECTA);
    // Para que el cuerpo de la ganadora caiga en `Y_FESTEJO` de la pantalla, el punto mirado va por encima: el desplazamiento vertical
    // del encuadre a esa distancia es (Y_FESTEJO − 0,5) del alto visible.
    const sube = (Y_FESTEJO - 0.5) * 2 * dist * Math.tan(FOV_RECTA / 2);
    const cx = c ? x3(c) : metaX3;
    const cz = c ? z3(c) : zLanes;
    return { ...orbita(YAW_FESTEJO + giro, pitchFestejo, dist, FOV_RECTA), m: [cx, 0.5 * hl + sube, cz] };
  }
  let cambioDur = GLIDE_MIN;

  /**
   * Despeja el cartel: si la cabeza de la ganadora (en lo más alto de su salto del festejo, `Puesto.salto`) quedó más arriba que el borde de abajo del cartel
   * (`bajo`, en píxeles), sube la cámara entera lo que haga falta para que baje en la pantalla. Es un desplazamiento de toda la mira sin girar: el eje y el acercamiento no cambian. Entra de a poco desde el golpe
   * (`RAMPA_CARTEL`) porque el cartel entra desde cero. Función de la hora y de las posiciones, como todo lo demás.
   */
  function bajoElCartel(m: Mira, puestos: readonly Puesto[], ganadora: number, t: number, golpe: number | null, bajo: number | undefined, piso: number | undefined): Mira {
    const c = puestos.find((p) => p.persona === ganadora);
    if (bajo === undefined || !c || golpe === null) return m;
    // Subir la mira `dy` en el mundo baja a todo lo que está a la profundidad de la ganadora `dy por foco / prof` píxeles; con la perspectiva (la cabeza no está
    // a la misma profundidad que el centro) no es exacto, así que se corrige con lo que sigue faltando.
    const mide = (dy: number, lejos: number): { falta: number; sobra: number; alto: number; escala: number } => {
      const pose = poseDe({ ...m, lDist: m.lDist + lejos, m: [m.m[0], m.m[1] + dy, m.m[2]] });
      const cab = cajaEnPantalla(pose, W, H, u, c);
      const enElPiso = cajaEnPantalla(pose, W, H, u, { ...c, salto: 0 }), pie = enElPiso.y + enElPiso.alto;
      return { falta: bajo - cab.y, sobra: piso === undefined ? -Infinity : pie - piso, alto: pie - cab.y, escala: cab.prof > 0 ? (2 * cab.prof * Math.tan(pose.fov / 2)) / H : 0 };
    };
    // Si no entra entre el cartel y el piso, primero se aleja lo justo.
    let lejos = 0;
    if (piso !== undefined && piso > bajo) {
      for (let i = 0; i < 4; i++) {
        const { alto } = mide(0, lejos);
        if (!(alto > (piso - bajo) * (i ? 1.0005 : 1))) break;
        lejos += Math.log(alto / (piso - bajo));
      }
    }
    // Baja en la pantalla si la cabeza queda detrás del cartel; si no, sube si pisa por debajo de lo que se ve.
    let dy = 0;
    const r0 = mide(0, lejos), baja = r0.falta > 0;
    if (baja || r0.sobra > 0) {
      for (let i = 0; i < 4; i++) {
        const r = i ? mide(dy, lejos) : r0, falta = baja ? r.falta : -r.sobra;
        if (!(r.escala > 0) || Math.abs(falta) < 0.01) break;
        dy += falta * r.escala;
      }
    }
    if (dy === 0 && lejos === 0) return m;
    // Entra desde el golpe, sin saltar: arranca rápido y termina despacio, porque el cartel crece desde cero en el centro y la alcanzaba en los primeros cuadros.
    const x = Math.min(1, Math.max(0, (t - golpe + 1 / PASOS_POR_SEGUNDO) / RAMPA_CARTEL)), k = x * (2 - x);
    return { ...m, lDist: m.lDist + lejos * k, m: [m.m[0], m.m[1] + dy * k, m.m[2]] };
  }

  /** Empieza un cambio de plano suave desde donde está la cámara ahora hasta `hasta`. */
  function empezar(t: number, desde: Mira, hasta: Mira): void {
    cambioDur = duracionDelCambio(desde, hasta);
    cambio = { t0: t, dur: cambioDur, desde };
  }

  /** Mezcla la mira que viene (`cambio.desde`) con la del plano nuevo: punto mirado y órbita con la misma curva suave. */
  function mezclar(t: number, hasta: Mira): Mira {
    if (!cambio) return hasta;
    const k = suave((t - cambio.t0) / cambio.dur);
    if (k >= 1) {
      cambio = null;
      return hasta;
    }
    const d = cambio.desde;
    return {
      m: [lerp(d.m[0], hasta.m[0], k), lerp(d.m[1], hasta.m[1], k), lerp(d.m[2], hasta.m[2], k)],
      yaw: lerp(d.yaw, hasta.yaw, k), pitch: lerp(d.pitch, hasta.pitch, k), lDist: lerp(d.lDist, hasta.lDist, k), lTg: lerp(d.lTg, hasta.lTg, k),
      corre: lerp(d.corre ?? 0, hasta.corre ?? 0, k),
    };
  }

  /**
   * La hora nominal del golpe: la del plan si el golpe cayó en el cuadro que le toca (desde un cuadro antes hasta un cuarto de segundo después), y si no la que cayó.
   * Así la hora no depende de la cadencia de la pantalla.
   */
  const horaGolpe = (golpeEn: number | null): number | null => (golpeEn === null ? null : golpeEn - tGolpeNominal >= -TOLERA_GOLPE_ANTES && golpeEn - tGolpeNominal <= TOLERA_GOLPE ? tGolpeNominal : golpeEn);

  /** El plano que toca a la hora `t`. */
  const planoEn = (t: number, golpe: number | null): Plano => {
    if (t < tRecta) return "base";
    if (t < tLlegada) return "recta";
    if (t < tCrown) return "llegada";
    if (golpe === null || t < golpe) return "foto";
    return "festejo";
  };

  return {
    hitos: () => ({ llegada: tLlegada, foto: tCrown }),
    cuadro(e) {
      const { t, puestos } = e;
      const en = e.puestosEn ?? (() => puestos);
      const dtBruto = t - tPrev;
      // Saltar el show (o abrir la página en medio) manda la hora de golpe: se corta sin viaje. Un cuadro largo no es un salto.
      const salto = !Number.isFinite(dtBruto) || dtBruto < 0 || dtBruto > SALTO_RELOJ;
      tPrev = t;
      const golpe = horaGolpe(e.golpeEn);
      const quiero = planoEn(t, golpe);
      if (quiero === "base") {
        ultimaBase = e.base;
        plano = "base";
        rielA = rielB = null;
        ultimoMira = null;
        return { pose: e.base, plano: "base", corte: salto, foto: false };
      }
      const antes = plano;

      /* ---- el cambio de plano (con corte o sin él): todo sale de la hora nominal del hito, no del cuadro que cayó ---- */
      let corte = false;
      if (quiero !== antes || salto) {
        plano = quiero;
        if (salto) cambio = null;
        if (quiero === "recta") {
          // De la cámara de base a la del riel: viaje suave desde donde estaba (si no hay base, corte).
          const desde = salto ? null : (ultimoMira ?? (ultimaBase ? miraDe(ultimaBase) : null));
          if (desde) empezar(tRecta, desde, miraRecta(tRecta, en));
          else {
            cambio = null;
            corte = true;
          }
        } else if (quiero === "llegada" || quiero === "foto") {
          // Los dos son cortes: el de frente, a tres segundos de la meta, y el de la foto, en el cruce, con el obturador.
          cambio = null;
          corte = true;
        } else {
          // El festejo: viaje suave desde la foto (tal como termina) hasta la ganadora; si se saltó, directo. El giro lento empieza igual que si
          // el viaje se hubiera hecho (`cambioDur`): una cámara nueva, o la que salta, queda donde estaría la que siguió la ronda.
          // En el celular parado es un corte declarado, como los otros: el viaje dura hasta 2,5 s y en vertical el pelotón se tapa a sí mismo, así que la ganadora
          // quedaba escondida detrás de otra llama justo cuando sale el cartel. Con el corte llega al encuadre del festejo en el golpe, y el giro lento empieza ahí.
          tFestejo = golpe ?? t;
          if (retrato) {
            cambioDur = 0;
            cambio = null;
            corte = true;
          } else {
            empezar(tFestejo, miraFoto(en), miraFestejo(en(tFestejo), e.ganadora, tFestejo));
            if (salto) {
              cambio = null;
              corte = true;
            }
          }
        }
      }

      /* ---- la mira del plano ---- */
      if (plano === "recta") return salida(mezclar(t, miraRecta(t, en)), "recta", corte);
      if (plano === "llegada") return { ...salida(miraLlegada(en), "llegada", corte), angosta: { ...angosta, carrilPx: llegadaDe(en).carrilPx } };
      if (plano === "foto") return salida(miraFoto(en), "foto", corte, true);
      return salida(bajoElCartel(mezclar(t, miraFestejo(puestos, e.ganadora, t)), puestos, e.ganadora, t, golpe, e.bajoCartel, e.pisoCierre), "festejo", corte);
    },
  };
}

/* ------------------------------------------------------------------- el 2D */
/**
 * El 2D no tiene plano de frente (la dirección, sección 4): en los últimos 3 s se acerca al grupo de punta a `ACERCA_FINAL_2D` veces el plano
 * general que traía, sin ficha ni nada que marque a una. La curva es la misma suave de los cambios de plano del 3D, y dura lo que hace falta
 * para que su pico (1,5 veces el promedio) no pase del tope de acercamiento: `DUR_ACERCA_2D`.
 */
export const ACERCA_FINAL_2D = 1.8;
export const DUR_ACERCA_2D = 2.4;

/** El acercamiento del 2D en `t`, si el plano general traía `z0` cuando empezó el cabeza a cabeza en `tF`. */
export const zoomFinal2D = (z0: number, t: number, tF: number): number => z0 * (1 + (ACERCA_FINAL_2D - 1) * suave((t - tF) / DUR_ACERCA_2D));

/**
 * La caja que le pide al director el 2D en los últimos 3 s: la zona de la pantalla achicada al acercamiento `z`, centrada en el promedio de
 * los cuerpos del grupo de punta (que se pasan con su nombre), y nunca más chica que ellos juntos: si el grupo no entra, el acercamiento baja.
 * `margen` es el que le suma después `planoSobre` a cada lado.
 */
export function cajaFinal2D(grupo: readonly Caja[], zona: Zona, z: number, margen: number): Caja {
  const todos = unir(grupo);
  const cx = grupo.length ? grupo.reduce((a, c) => a + c.x + c.w / 2, 0) / grupo.length : todos.x + todos.w / 2;
  const cy = grupo.length ? grupo.reduce((a, c) => a + c.y + c.h / 2, 0) / grupo.length : todos.y + todos.h / 2;
  const w = Math.max(0, (zona.x1 - zona.x0) / z - 2 * margen), h = Math.max(0, (zona.y1 - zona.y0) / z - 2 * margen);
  const centrada: Caja = { x: cx - w / 2, y: cy - h / 2, w, h };
  return unir([centrada, crecer(todos, 0)]);
}

/**
 * El grupo de punta que encuadra el 2D en los últimos 3 s: las de adelante a la hora del corte, por la nariz y, si empatan, por persona. Sale
 * solo del orden a esa hora, nunca de quién gana. Son tantas como los puestos en que el plan puede poner a la ganadora a esa hora
 * (`PUESTOS_AL_90`, cuatro): con tres, cuando la ganadora iba cuarta y en un carril lejos, cruzaba la meta fuera de cuadro o cortada.
 */
export function grupoFinal2D(narices: readonly { q: number; nariz: number }[]): number[] {
  return [...narices]
    .sort((a, b) => b.nariz - a.nariz || a.q - b.q)
    .slice(0, Math.min(PUESTOS_AL_90, narices.length))
    .map((o) => o.q);
}

/** El acercamiento que da una caja con un margen en una zona: lo que resuelve el director. */
export const zoomDeCaja = (caja: Caja, zona: Zona, margen: number): number => cabe(crecer(caja, margen), zona);
