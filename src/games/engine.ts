import { precargarPista } from "../sonidos/pistas-enganche";
import { paraCompartir, params, playableGame, type Game } from "../state";
import { dibujaPorSoftware } from "./pixi/calidad";
import { CLAVE_SIN_3D, permite3D, quiere3D, sin3DVigente, type Entorno3D } from "./permite3d";
import { sin3DCompartiendo } from "./tres/compartir";
import { ofrece3D } from "./tres/ofrecidos";
import { bajado3D } from "./tres/registro";
import { hasWebGL } from "./webgl";

/**
 * Qué motor dibuja los juegos.
 *
 * Desde el 28 de septiembre de 2026 es el nuevo, PixiJS con el director de
 * cámara (docs/motores.md). El de siempre queda de respaldo: se usa con
 * `?motor=clasico` y cuando el equipo no tiene WebGL, que el motor nuevo
 * necesita. Si WebGL está pero el motor nuevo no arranca igual, o no se
 * alcanza a descargar, `draw.ts` también cae al de siempre: el sorteo nunca
 * se queda sin show.
 */
export function usePixi(): boolean {
  if (params.get("motor") === "clasico") return false;
  return hasWebGL();
}

/**
 * `true` si hay que dibujar este juego en 3D en este equipo. Los juegos de la lista (`JUEGOS_CON_3D`) se ven siempre en
 * 3D, en Prueba y en Oficial, sin interruptor (pedido 629): el 2D queda solo de respaldo donde `permite3D` no lo deja.
 * En los equipos medianos el 3D abre más liviano (`tres/calidad.ts`), no en 2D. `?motor=clasico` (o `2d`, o `pixi`) lo
 * apaga y `?motor=3d` lo pide en cualquier juego con versión: solo para probar y para los auditores. La regla vive en
 * `quiere3D` (`permite3d.ts`), que se prueba sola. Con `?motor=3d` no cuentan el dibujo sin placa ni el recuerdo de
 * que no alcanzó: quien prueba o el auditor lo pidió a propósito.
 *
 * Si el juego en 3D ya está bajado en este aparato (`yaBajado`, `tres/registro.ts`: en esta página, o en otra con la
 * misma versión del sitio), una conexión lenta no lo apaga: el wifi de un evento se informa lento y lo que ya bajó no se
 * vuelve a bajar.
 */
export function usa3D(juego: Game): boolean {
  return decide3D(juego, bajado3D(juego));
}

/**
 * `true` si el 3D de este juego correría en este equipo si ya estuviera bajado: lo que falta es solo la conexión. Con la
 * conexión informada lenta, la precarga lo baja igual con la página quieta (`bajarEnReposo`, `pixi/index.ts`). Nunca con
 * ahorro de datos, en un equipo que no puede o en un juego fuera de la lista.
 */
export function puedeBajar3D(juego: Game): boolean {
  return decide3D(juego, true);
}

/** Cuánto espera el show, como mucho, a que el 3D esté listo con la conexión lenta, en ms. */
const TOPE_3D_LENTO = 3000;

/**
 * Cuánto espera el show al 3D antes de seguir en 2D: con la conexión informada lenta, `TOPE_3D_LENTO`; si no, `null`
 * (lo que haga falta, como siempre). Con la conexión lenta el 3D se usa porque está anotado como bajado
 * (`tres/registro.ts`), pero el navegador pudo haberlo soltado: si hay que volver a bajarlo, el show no lo espera.
 */
export function topeDel3D(): number | null {
  const nav = navigator as Navigator & { connection?: { effectiveType?: string } };
  const tipo = nav.connection?.effectiveType ?? null;
  return tipo === null || tipo === "4g" ? null : TOPE_3D_LENTO;
}

function decide3D(juego: Game, yaBajado: boolean): boolean {
  const motor = params.get("motor");
  if (!quiere3D({ motor, ofrecido: ofrece3D(juego) })) return false;
  const e = entorno3D(yaBajado);
  return permite3D(motor === "3d" ? { ...e, software: false, sin3D: false } : e);
}

function leerSin3D(): string | null {
  try {
    return localStorage.getItem(CLAVE_SIN_3D);
  } catch {
    return null;
  }
}

export function entorno3D(yaBajado = false): Entorno3D {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  let reducido = false;
  try {
    reducido = matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    reducido = false;
  }
  return {
    webgl: hasWebGL(),
    ahorroDeDatos: reducido || nav.connection?.saveData === true,
    conexion: nav.connection?.effectiveType ?? null,
    compartir: paraCompartir(),
    yaBajado,
    memoriaGB: nav.deviceMemory ?? null,
    nucleos: nav.hardwareConcurrency ?? null,
    software: dibujaPorSoftware(),
    // Lo del navegador (un día), o lo de esta pestaña mientras comparte la pantalla (`tres/compartir.ts`).
    sin3D: sin3DVigente(leerSin3D(), Date.now()) || sin3DCompartiendo(),
  };
}

/**
 * Baja el motor y el juego elegido sin arrancarlos.
 *
 * Antes el motor se bajaba recién al tocar "Sortear", con la sala mirando: en
 * un celular con 4G lento eran casi tres segundos de estadio con el lienzo
 * vacío, y siete hasta el primer cuadro. La cuenta regresiva dura treinta
 * segundos o más y la conexión está ociosa; bajándolo ahí, el juego aparece en
 * poco más de un segundo (auditoría del stack, 29 de septiembre de 2026).
 *
 * Se llama al elegir un juego y al empezar la cuenta regresiva. Es solo una
 * descarga: no crea nada, no toca el sorteo, y si falla no pasa nada, porque
 * el sorteo lo vuelve a pedir igual.
 */
const pedidos = new Set<Game>();

export function preloadGame(game: Game, people: number, premios = 1): void {
  // La misma sustitución que hace draw.ts: con mucha gente la ruleta no entra, y con más premios de los que caben Bolillas
  // (y el sapo) pasan a otro juego. Sin la cantidad de premios se bajaba Bolillas aunque el sorteo fuera a la ruleta.
  const g: Game = playableGame(game, people, undefined, Array.from({ length: Math.max(1, premios) }, () => 0));
  // La pista de música del juego, si tiene y está prendida (`src/sonidos/pistas-enganche.ts`). Sin la bandera, nada.
  precargarPista(g);
  if (!usePixi()) return;
  if (pedidos.has(g)) return;
  pedidos.add(g);
  import("./pixi").then(
    (m) => m.preloadPixi(g),
    () => pedidos.delete(g),
  ).catch(() => pedidos.delete(g));
}
