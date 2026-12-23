/** El premio dibujado, para las páginas de quien participa. */
import { getLang } from "../../idioma";
import { COSAS } from "../../premios-vivos/catalogo";
import { cualPremio } from "../../premios-vivos/cual";
import type { Dibujo } from "../../premios-vivos/dibujos";
import { premioSvg } from "../../premios-vivos/svg";
import { fundirPremios } from "../../premios-vivos/vivos";

const DIBUJOS = Object.keys(COSAS) as Dibujo[];

/** El dibujo sale de la lista de la casa y nunca de lo escrito, que solo ayuda a elegirlo. */
export function premio(escrito: string): HTMLSpanElement {
  const suyo = cualPremio(escrito, getLang()), el = document.createElement("span");
  el.className = "cara-premio";
  el.setAttribute("aria-hidden", "true");
  fundirPremios(el);
  el.innerHTML = premioSvg(DIBUJOS.find((d) => d === suyo) ?? "sorpresa");
  return el;
}
