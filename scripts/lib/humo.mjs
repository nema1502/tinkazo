import { SELECTOR } from "./juegos.mjs";

export function demos(base) {
  return SELECTOR.map((id) => new URL("/?demo=" + encodeURIComponent(id) + "&lead=3", base).href);
}

// browser.mjs recoge Runtime.consoleAPICalled de tipo error. Los avisos del
// controlador de video de Chrome no pasan por ahí; no filtrar por palabras.
export function erroresDeHumo(juego, visto, consola, excepciones) {
  const errores = [...excepciones, ...consola];
  if (juego && visto !== juego) errores.push("No se dibujó " + juego);
  return errores;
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
