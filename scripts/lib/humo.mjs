import { SELECTOR } from "./juegos.mjs";

// Salieron del selector y su enlace sigue abriendo: ninguna otra corrida los mira.
export const EN_OBSERVACION = ["chovena", "teleferico", "oruro"];

export function demos(base) {
  return [...SELECTOR, ...EN_OBSERVACION].map((id) => new URL("/?demo=" + encodeURIComponent(id) + "&lead=3", base).href);
}

// Cuando un cuadro lanza, el sitio cierra el estadio y muestra a quien ganó
// (cuadro-seguro.ts), y sin 3D sigue en 2D: los dos lo dicen con un aviso, y
// para la prueba son un juego roto.
const SHOW_ROTO = ["[tinkazo] un cuadro del show falló", "[3d] no arrancó"];

// browser.mjs recoge Runtime.consoleAPICalled. Los avisos del controlador de
// video de Chrome no pasan por los errores; no filtrar esos por palabras.
export function erroresDeHumo(juego, { visto, corona, consola = [], avisos = [], excepciones = [] }) {
  const errores = [...excepciones, ...consola];
  if (!juego) return errores;
  errores.push(...avisos.filter((a) => SHOW_ROTO.some((roto) => a.startsWith(roto))));
  if (visto !== juego) errores.push("No se dibujó " + juego);
  if (!corona) errores.push("El show de " + juego + " no llegó a la corona");
  return errores;
}

// Con --selector: una comprobación por juego, para la línea final de cada uno
// y para --json. `codigos` son los de salida, en el orden de las direcciones.
export function resumenDelSelector(urls, codigos) {
  return urls.map((url, i) => ({
    name: "humo de " + new URL(url).searchParams.get("demo"),
    ok: codigos[i] === 0,
    detail: codigos[i] === 0 ? "" : "salió con " + codigos[i],
  }));
}

// El estadio se desarma antes de ver al ganador. Registrar durante la demo
// una llamada de dibujo real en su lienzo visible, no solo el montaje del DOM.
export function observarDibujo() {
  for (const tipo of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!tipo) continue;
    for (const metodo of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const dibujar = tipo.prototype[metodo];
      if (!dibujar) continue;
      tipo.prototype[metodo] = function (...args) {
        const resultado = dibujar.apply(this, args);
        const lienzo = this.canvas;
        if (window.__humoVisto || !lienzo?.isConnected || !lienzo.clientWidth || !lienzo.clientHeight) return resultado;
        const estadio = lienzo.closest("#stadium");
        const motor = estadio?.dataset.motor;
        if (motor === "2d" || (motor === "3d" && lienzo.id === "tres-canvas")) window.__humoVisto = estadio.dataset.juego;
        return resultado;
      };
    }
  }
}
