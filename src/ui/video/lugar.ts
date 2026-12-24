/**
 * El lugar de Ver el video (#748) en las páginas que abre cualquiera. Se guarda en el mismo paso en que se pinta el veredicto, y el
 * botón entra ahí cuando baja: lo de abajo no se corre.
 *
 * Trae vacío el renglón que avisa si la pantalla no se abrió: un lector de pantalla lee lo que cambia en una región que ya estaba, y no
 * lo que nace con el aviso puesto.
 */

import "./lugar.css";

export function guardarElLugar(donde: HTMLElement): HTMLElement {
  const estaba = [...donde.children].find((x): x is HTMLElement => x instanceof HTMLElement && x.className === "vd-lugar");
  if (estaba) return estaba;
  const lugar = document.createElement("div"), aviso = document.createElement("p");
  lugar.className = "vd-lugar";
  aviso.className = "vd-no";
  aviso.setAttribute("role", "status");
  lugar.append(aviso);
  donde.append(lugar);
  return lugar;
}
