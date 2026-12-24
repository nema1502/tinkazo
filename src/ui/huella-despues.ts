/**
 * El permiso por horas en el resultado (issue 850): un botón entre los de al lado, Confirmar una sola vez, con el resultado en grande ya
 * cerrado. Es el lugar de lo que se ofrece después (docs/ux.md, principio 9): nada se abre solo, y quien recién puso la huella para sortear
 * puede no volver a ponerla en todo el evento.
 *
 * Solo dibuja: cuándo va y qué hace lo decide `llave-sello.ts`.
 */
import { dibujo } from "./huella";

const ID = "huella-despues";

/** Donde van los botones de después del sorteo: arriba de la tecla del mundo, o en la fila del resultado en la página sin él. */
function ponerEnSuLugar(caja: HTMLElement, boton: HTMLButtonElement): boolean {
  const sigue = document.getElementById("mundo-sigue");
  const fila = document.getElementById("again-acciones");
  if (sigue?.parentElement) {
    if (caja.nextElementSibling !== sigue) sigue.before(caja);
    caja.className = "mu-lado";
    boton.className = "mu-chip huella-chip";
    return true;
  }
  if (!fila) return false;
  if (caja.parentElement !== fila) fila.append(caja);
  caja.className = "";
  boton.className = "ghost huella-chip";
  return true;
}

/** Lo pone, o cambia lo que dice si ya está. `ocupado`: se está preparando la pantalla, y otro toque no junta nada. */
export function ponerElDelResultado(texto: string, ocupado: boolean, alTocar: () => void): void {
  let caja = document.getElementById(ID);
  let boton = caja?.querySelector("button") ?? null;
  if (!caja || !boton) {
    caja = document.createElement("div");
    caja.id = ID;
    boton = document.createElement("button");
    boton.type = "button";
    boton.append(dibujo(), document.createElement("span"));
    caja.append(boton);
  }
  if (!ponerEnSuLugar(caja, boton)) return;
  const dice = boton.querySelector("span");
  if (dice && dice.textContent !== texto) dice.textContent = texto;
  // Ocupado y no apagado: apagado perdería el foco de quien usa el teclado.
  boton.setAttribute("aria-disabled", String(ocupado));
  boton.onclick = ocupado ? null : alTocar;
}

/** Lo saca. Si tenía el foco, pasa al botón que quedó a su lado: nunca cae al principio de la página. */
export function sacarElDelResultado(): void {
  const caja = document.getElementById(ID);
  if (!caja) return;
  const teniaElFoco = caja.contains(document.activeElement);
  const vecino = caja.nextElementSibling ?? caja.previousElementSibling;
  caja.remove();
  if (teniaElFoco && vecino instanceof HTMLElement) vecino.focus({ preventScroll: true });
}
