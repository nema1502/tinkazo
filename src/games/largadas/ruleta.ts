import type { Clave } from "../../personajes/clave";
import { hayRetratos, pedirRetratos, retratoListo, seDejaron } from "../../personajes/retrato";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { munecoEnSuColor } from "../../ui/show/muneco";
import { conMundo } from "../cara";
import { vanLosRetratos } from "../tres/gente/aparato";
import { TODAS } from "../tres/wheel-3d-plano";
import { nivelDeTodos, nombreEnCaja, planNombres, soloLetra, type Formas } from "../nombres";
import { letraMinima, unidadDePantalla } from "../pixi/letra";
import { COMPLETO } from "../pixi/wheel-beats";
import { ruedaDe, unidadDe } from "../pixi/wheel-lugares";
import { hash } from "../tres/ids";
import { montaje, type EntradaRueda, type GajoEntrada } from "../tres/wheel-3d";
import type { ArmarLargada, Zona } from "./tipos";

/**
 * La largada de la ruleta: la feria encendida, con la rueda dando vueltas despacio con los nombres o las caras de la lista, y la gente mirándola.
 * La rueda no frena nunca y no hay premio: en el juego, dónde para sale del sorteo. La lista va en los gajos, que giran: por eso no
 * hay una figura quieta por persona ni un nombre arriba de nadie.
 */

/** Cuánta gente mira la rueda desde los costados, como mucho. En una pantalla parada, nadie: abajo de la rueda van el nombre del juego o los premios. */
export const MIRAN = TODAS;
/** Una pantalla parada, o casi. */
const parada = (w: number, h: number): boolean => w / Math.max(1, h) < 0.9;
/** Lo que gira la rueda, en radianes por segundo: siempre lo mismo, una vuelta cada medio minuto. */
export const PASEO = 0.2;
/** Con la lista vacía, gente de muestra. No se escribe ningún nombre: solo se les ve la cara. */
const MUESTRA = ["Ana", "Beto", "Carla", "Diego", "Elena", "Fabio"] as const;
/** La letra más chica con que se escribe un nombre, la de toda la herramienta. */
const LETRA = 16;

/** Con otro tamaño, cuánto tiene que quedarse quieto, en milisegundos, para rearmar la plaza: mientras se arrastra una ventana no se rearma nada. */
const SE_ACOMODA = 500;
/**
 * Cuánto se esperan los muñecos de los gajos, y cada cuánto se los vuelve a pedir, en milisegundos. Mientras tanto se ve la imagen del
 * juego, o la rueda de antes dando vueltas. Si no llegan queda la imagen: sin ellos, en cada gajo iba un contorno en lugar de su cara.
 */
const ESPERA_SUS_CARAS = 30_000, OTRA_VEZ = 5_000;
/** Si alguien está escribiendo: en un celular, el teclado achica la página mientras dura. */
const escribiendo = (): boolean => {
  const a = typeof document === "undefined" ? null : document.activeElement;
  return !!a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT" || (a as HTMLElement).isContentEditable);
};

/** Cómo está la rueda a la hora `t`: su ángulo, y cuánto se dobla la flecha con el perno que pasa. */
export function paseo(t: number, segs: number): { angulo: number; paleta: number } {
  const angulo = 0.35 + t * PASEO, A = (Math.PI * 2) / segs, f = (((angulo / A) % 1) + 1) % 1;
  // El perno empuja la flecha mientras se acerca y la suelta de golpe: vuelve con un temblor chico.
  const paleta = f > 0.7 ? 0.2 * ((f - 0.7) / 0.3) : 0.09 * Math.exp(-f * 12) * Math.cos(f * 60);
  return { angulo, paleta };
}

/** Dónde va la rueda en la caja y cuánto mide: en una pantalla ancha, al medio con la gente a los costados. En una parada, arriba y grande. */
export function lugarDeLaRueda(w: number, h: number, z: Zona): { R: number; cx: number; cy: number } {
  const zw = Math.max(1, z.x1 - z.x0), zh = Math.max(1, z.y1 - z.y0), cx = (z.x0 + z.x1) / 2;
  if (parada(w, h)) {
    const R = Math.min(zw * 0.42, zh / 2.3);
    return { R, cx, cy: z.y0 + R * 1.24 };
  }
  const R = Math.min(zh / 2.25, zw * 0.3);
  return { R, cx, cy: z.y0 + (zh - 2.25 * R) / 2 + R * 1.22 };
}

/** Lo que va en cada gajo: todos con su nombre o todos con su cara. Con más de veinticuatro, cada gajo es de un grupo y va solo su color. */
function gajosDe(nombres: readonly string[], n: number, letra: number, R: number, colores: readonly number[], conNombres: boolean): GajoEntrada[] {
  const rueda = ruedaDe(n), Rd = R * 0.86, A = (Math.PI * 2) / rueda.segs;
  const color = (i: number): number => colores[i % colores.length] ?? 0xe93d9c;
  const c = conNombres && n <= 24 && typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  let escritos: string[] | null = null;
  if (c) {
    c.font = `900 ${letra}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    const mide = (s: string): number => c.measureText(s).width, formas = planNombres(nombres).formas;
    const cabe = Math.max(Rd * 0.2, Math.min(Rd * 0.62, Rd * 0.9 - (0.6 * letra) / (2 * Math.sin(A / 2)))), nivel = nivelDeTodos(formas, cabe, mide);
    const puestos = formas.map((f) => nombreEnCaja(f, nivel, cabe, mide).texto);
    if (nivel > 1 && !puestos.some((s, i) => soloLetra(formas[i] as Formas, s) || mide(s) > cabe * 1.02)) escritos = puestos;
  }
  return Array.from({ length: rueda.segs }, (_, j): GajoEntrada => {
    const i = unidadDe(rueda, j);
    return { color: color(i), nombre: escritos?.[i] ?? "", ...(n <= 24 && !escritos ? { cara: nombres[i] ?? "" } : {}) };
  });
}

export const largada: ArmarLargada = (o) => {
  /** Quién es cada nombre de la rueda: el mismo muñeco que tiene en la lista. */
  let quienes = new Map<string, Clave | null>();
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja, cara: (nombre, lado, en) => munecoEnSuColor(quienes.get(nombre) ?? null, lado, en) });
  if (!vista) return null;
  /** La gente de la lista. Sin lista, la de muestra, que va sin nombre. */
  let nombres: readonly string[] = [], conNombres = false;
  const poner = (ns: readonly string[]): void => {
    conNombres = ns.length >= 2;
    nombres = conNombres ? ns : MUESTRA;
    quienes = new Map();
  };
  poner(o.nombres ?? []);
  let e: EntradaRueda | null = null, clave = "", version = 0;
  const armar = (w: number, h: number, zona: Zona): EntradaRueda => {
    const { R, cx, cy } = lugarDeLaRueda(w, h, zona), u = unidadDePantalla(w, h), letra = Math.max(LETRA, letraMinima(u));
    const gajos = gajosDe(nombres, nombres.length, letra, R, o.colores, conNombres);
    return {
      t: 0, w, h, u, cam: { x: w / 2 - cx, y: h / 2 - cy, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
      R, version: ++version, gajos, letra, angulo: 0, velocidad: 0, paleta: 0, golpePaleta: 1, cubo: 0, foquitos: 64, encendidos: false, ganan: null,
      navidad: o.navidad === true, gente: nombres, topeGente: parada(w, h) ? 0 : MIRAN, centro: { x: cx, y: cy },
      // La cámara fija: la de la rueda andando, sin entrar girada ni subir. Y el cartel no sale nunca.
      giro: { hora: COMPLETO.wind, tramos: COMPLETO }, tCorona: Infinity, enPaz: true,
    };
  };
  /** La rueda que sigue mientras espera las caras de sus gajos, para qué medida es, hasta cuándo las espera y cuándo se piden de nuevo. */
  let proxima: { readonly e: EntradaRueda; readonly medida: string; readonly hasta: number; pedir: number } | null = null;
  /** De quiénes falta el muñeco. En un aparato donde no van, de nadie. */
  const sinCara = ({ gajos }: EntradaRueda): (Clave | null)[] => {
    if (!conMundo() || !gajos.some((g) => g.cara) || !(hayRetratos() || (vanLosRetratos() && !seDejaron()))) return [];
    if (!quienes.size) quienes = new Map(clavesDeLasLineas(nombres).map((k, i) => [nombres[i] ?? "", k]));
    return [...quienes.values()].filter((k) => k !== null && !retratoListo(k));
  };
  const dibujar = (t: number): void => {
    if (!e) return;
    const p = paseo(t, e.gajos.length);
    Object.assign(e, { t: t + 10, angulo: p.angulo, paleta: p.paleta, cubo: 0.5 * Math.sin(t * 0.7 + hash(1, 621)) });
    vista.frame(e);
  };
  /** Al montarla, con cada lista nueva y con otro tamaño, la plaza y la gente se arman de a partes: mientras tanto queda a la vista el último cuadro y la página sigue andando. */
  let dePartes = true, armando = 0, turno = 0, hora = 0, soltada = false;
  /** Con qué caja se armó la plaza, y la caja nueva que está esperando y desde cuándo. */
  let armadaPara: { w: number; h: number; zona: Zona } | null = null, espera = "", desde = 0;
  // Mientras se ve la de antes en una caja de otro tamaño, se recorta en vez de aplastarse.
  const estilo = o.caja.canvas.style as CSSStyleDeclaration | undefined;
  if (estilo) [estilo.objectFit, estilo.objectPosition] = ["cover", "50% 0"];
  /** Si ya se vio su primer cuadro, y por qué no, si no se pudo armar. */
  let seVio = false, fallo: { readonly porque: unknown } | null = null;
  const terminado = (este: number): void => {
    if (soltada || este !== armando) return;
    armando = 0;
    try {
      dibujar(hora);
      seVio = true;
    } catch (porque) {
      fallo = { porque };
    }
  };
  return {
    figuras: 0,
    cuadro(t, w, h, zona) {
      hora = t;
      const medida = (c: { w: number; h: number; zona: Zona }): string => [c.w, c.h, c.zona.x0, c.zona.y0, c.zona.x1, c.zona.y1].map(Math.round).join("|");
      // Con el teclado del celular abierto cambia solo el alto: la plaza queda como está, y al cerrarlo ya es la que corresponde.
      const conTeclado = armadaPara !== null && armadaPara.w === w && armadaPara.h !== h && escribiendo();
      const para = conTeclado && armadaPara ? armadaPara : { w, h, zona }, nueva = medida(para);
      if (e && nueva !== clave && !dePartes && vista.preparar) {
        // Otro tamaño: se sigue viendo la de antes, y la nueva se arma de a partes cuando la caja se queda quieta.
        if (nueva !== espera) [espera, desde] = [nueva, performance.now()];
        dePartes = performance.now() - desde >= SE_ACOMODA;
        if (!dePartes) {
          if (!armando && !fallo) dibujar(t);
          return;
        }
      }
      espera = "";
      if (!e || nueva !== clave) {
        const ya = performance.now();
        if (proxima?.medida !== nueva) proxima = { e: armar(para.w, para.h, para.zona), medida: nueva, hasta: ya + ESPERA_SUS_CARAS, pedir: 0 };
        const faltan = sinCara(proxima.e);
        if (faltan.length) {
          if (ya >= proxima.pedir) {
            proxima.pedir = ya + OTRA_VEZ;
            void pedirRetratos(faltan);
          }
          if (e) {
            if (!armando && !fallo) dibujar(t);
          } else if (ya >= proxima.hasta) fallo ??= { porque: new Error("los muñecos de la rueda no llegaron") };
          return;
        }
        clave = nueva;
        armadaPara = para;
        e = proxima.e;
        proxima = null;
        const partes = dePartes ? vista.preparar?.(e) : undefined;
        dePartes = false;
        if (partes) {
          const este = (armando = ++turno);
          void partes.then(() => terminado(este), () => terminado(este));
          return;
        }
        armando = 0;
      }
      if (armando || fallo) return;
      dibujar(t);
      seVio = true;
    },
    falta() {
      if (fallo) throw fallo.porque;
      // Con otra lista, mientras se esperan sus caras: quien la dibuja de a ratos tiene que volver a preguntar.
      return !seVio || espera !== "" || (proxima !== null && performance.now() < proxima.hasta);
    },
    cabeza: () => null,
    gente(ns) {
      poner(ns);
      clave = "";
      proxima = null;
      dePartes = true;
    },
    soltar() {
      soltada = true;
      if (estilo) estilo.objectFit = estilo.objectPosition = "";
      vista.destruir();
    },
  };
};
