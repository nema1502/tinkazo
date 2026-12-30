import { $ } from "../dom";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { t } from "../i18n";
import { type Apartada, conSusNombres } from "./apartadas";
import { apartarLaLista, sacarDeLasApartadas } from "./lista-apartada";
import { dejarEnElBoton, listaBloqueada } from "./participants";

/**
 * Volver a la lista que se estaba armando cuando se retomó un sorteo (#744), con el mismo botón de Recuperar la lista (`participants.ts`):
 * dice cuál es y, después de tocarlo, trae otra vez a quienes dejó el sorteo, por si fue sin querer.
 */
const boton = (): HTMLElement => $("btn-recuperar");

function rotular(clave: "recuperarLista" | "recuperarArmada"): void {
  const b = document.getElementById("btn-recuperar");
  if (!b || b.dataset.i === clave) return;
  b.dataset.i = clave;
  b.textContent = t(clave);
}

/** Quienes dejó el sorteo, si se volvió a la lista que se estaba armando. */
let deVuelta: Apartada | null = null;
export const seDeshaceLaVuelta = (): boolean => deVuelta !== null;

/** El cuadro quedó libre después de ese sorteo (`lista-apartada.ts`): la que se estaba armando queda a un toque. */
export function ofrecerLaArmada(texto: string): void {
  // Si ya ofrece otra, esa va primero.
  if (listaBloqueada() || boton().style.display !== "none") return;
  dejarEnElBoton(texto);
  // No es la del sorteo que se deja: el botón dice cuál. Al ponerse otra lista vuelve a su nombre de siempre (`soltarLaVuelta`).
  rotular("recuperarArmada");
  boton().style.display = "";
}

/** Se tocó el botón, y `texto` está por volver al cuadro. Devuelve lo que se hace cuando ya volvió: dejar a un toque la que había. */
export function alVolver(texto: string): () => void {
  const armada = boton().dataset.i === "recuperarArmada", vuelve = deVuelta;
  const habia = armada || vuelve ? conSusNombres($<HTMLTextAreaElement>("ta").value) : null;
  if (vuelve) ponerEtiquetas(new Map(vuelve.nombres), vuelve.de);
  else sacarDeLasApartadas(texto);
  return () => {
    if (!habia?.texto.trim()) return;
    dejarEnElBoton(habia.texto);
    boton().style.display = "";
    if (armada) {
      deVuelta = habia;
      return;
    }
    apartarLaLista(habia);
    rotular("recuperarArmada");
  };
}

/** Se puso otra lista: el botón ya no ofrece nada de esto. */
export function soltarLaVuelta(): void {
  deVuelta = null;
  rotular("recuperarLista");
}
