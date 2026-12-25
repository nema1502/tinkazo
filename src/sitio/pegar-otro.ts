import { sigueIgual } from "../sigue-igual";

/** Pegar el enlace, en un comprobante o en un evento que llegó cortado: lleva al campo de Comprobar, en el idioma y con el tema de acá. */
const CAMPO = "/sorteo-verificable.html#comprobar";

export function ofrecerPegarOtro(si: boolean): void {
  const boton = document.getElementById("s-pegar-otro");
  if (!boton) return;
  boton.hidden = !si;
  if (si) boton.setAttribute("href", sigueIgual(CAMPO));
}
