import { irAPagina } from "../se-va";
/**
 * Abre el comprobante de un sorteo desde la herramienta (issue 588).
 *
 * En la página va en otra pestaña, así la herramienta queda donde estaba. Se abre sin `noopener` en la llamada, que
 * siempre devuelve null y no deja saber si el navegador la abrió: la pestaña nueva se suelta de esta enseguida, como en
 * `mandar.ts`. Si el navegador no la abre (un bloqueador de ventanas, el navegador de una app), se va al comprobante en
 * la misma pestaña: el toque nunca queda mudo. Con la espera en grande abierta (el proyector), se queda como antes, en la
 * misma pestaña: una pestaña nueva delante del público dejaría la pantalla grande igual.
 */

export interface FormasDeAbrir {
  /** Abre `enlace` en otra pestaña y devuelve la ventana, o null si el navegador no la abrió. */
  abrir(enlace: string): Window | null;
  /** Va a `enlace` en esta misma pestaña. */
  ir(enlace: string): void;
  /** La espera en grande está abierta (`espera.ts`). */
  enGrande(): boolean;
}

const formasDeVerdad: FormasDeAbrir = {
  abrir: (enlace) => window.open(enlace, "_blank"),
  ir: irAPagina,
  enGrande: () => document.querySelector(".espera") !== null,
};

/** Abre el comprobante como se explica arriba. Nunca lanza. */
export function abrirElComprobante(enlace: string, f: FormasDeAbrir = formasDeVerdad): void {
  if (f.enGrande()) {
    f.ir(enlace);
    return;
  }
  let w: Window | null = null;
  try {
    w = f.abrir(enlace);
  } catch {
    w = null;
  }
  if (!w) {
    f.ir(enlace);
    return;
  }
  try {
    w.opener = null;
  } catch {
    /* ya está suelta */
  }
}
