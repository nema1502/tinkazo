import { motionReduced } from "../state";
import { sembrado } from "./azar";

/** Cuántas piezas caen, y cuánto dura la caída más larga antes de que la caja se vaya. */
const PIEZAS = 90;
const DURA_MS = 4200;

/**
 * El papel picado del resultado (issue #657). Con menos movimiento pedido en el sistema no sale: devuelve `null`
 * y no agrega nada. Sin esa preferencia, cada pieza sale de `semilla` (la ronda del número del sorteo) con el
 * generador sembrado de los juegos, así que el mismo resultado da siempre el mismo papel picado. Es adorno:
 * queda escondido para el lector de pantalla y no decide nada.
 */
export function papelPicado(semilla: number, colores: readonly string[]): HTMLElement | null {
  if (motionReduced()) return null;
  const azar = sembrado(semilla);
  const box = document.createElement("div");
  box.className = "confetti";
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < PIEZAS; i++) {
    const p = document.createElement("i");
    p.style.left = azar() * 100 + "vw";
    p.style.background = colores[i % colores.length] ?? "";
    p.style.animationDuration = 1.6 + azar() * 1.8 + "s";
    p.style.animationDelay = azar() * 0.6 + "s";
    p.style.transform = `rotate(${azar() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), DURA_MS);
  return box;
}
