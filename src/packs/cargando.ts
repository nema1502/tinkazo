/**
 * Lo que se ve mientras Sumar eventos pregunta qué se vende, si tarda: la hoja con la llama que espera. Sin esto, el toque no muestra nada.
 * Se cierra sola apenas se sabe qué abrir, o si arranca un sorteo.
 */
import "../ui/hoja.css";
import "./packs.css";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { abrirDialogo } from "../ui/dialogo";
import { svgDeLlama } from "../ui/llama-lanuda";
import { type Idioma, textoDePacks } from "./textos";

export interface Cargando {
  /** La persona la cerró: cambió de idea. */
  cerrada(): boolean;
  cerrar(): void;
}

/** `alCerrar`: la persona la cerró, y su próximo toque empieza de nuevo. */
export function mostrarQueCarga(idioma: Idioma, alCerrar: () => void = () => undefined): Cargando {
  let cerrada = false;
  let porNosotros = false;
  const dlg = abrirDialogo({
    titulo: textoDePacks("sumar", idioma),
    forma: "hoja",
    onCerrar: () => {
      cerrada = true;
      document.removeEventListener(AVISO_MOMENTO, cerrar);
      if (!porNosotros) alCerrar();
    },
  });
  function cerrar(): void {
    porNosotros = true;
    dlg.cerrar();
  }
  document.addEventListener(AVISO_MOMENTO, cerrar);
  dlg.card.classList.add("packs-hoja");
  dlg.card.dataset.hoja = "packs-cargando";
  dlg.pie.hidden = true;
  const llama = document.createElement("div");
  llama.className = "packs-llama";
  llama.setAttribute("aria-hidden", "true");
  llama.innerHTML = svgDeLlama("espera", "grande");
  const dice = document.createElement("div");
  dice.className = "packs-dice packs-espera";
  dice.setAttribute("role", "status");
  const p = document.createElement("p");
  p.textContent = textoDePacks("preparandoL", idioma);
  dice.append(p);
  dlg.cuerpo.append(llama, dice);
  return { cerrada: () => cerrada, cerrar };
}
