import { esc } from "../dom";
import { getLang, t } from "../i18n";
import { copiarTexto } from "./copiar-texto";

/**
 * Copiar el mensaje y Correo, en la pantalla de compartir (#854). En la página están en Más (`#btn-copy` y `#btn-email`): en el mundo no
 * se ven, y quien quiere mandar el resultado los busca acá. Se ofrecen cuando se ofrecen los de siempre: un sorteo en duda, o con premios
 * por mostrar, no los tiene.
 *
 * Los dos llevan el mismo mensaje, el que va al grupo. El Correo de la página es otra cosa: el aviso que llama por su nombre a quien ganó.
 */
/** Copiar a secas, al lado de Copiar enlace, no dice qué copia. */
const COPIAR = { es: "Copiar el mensaje", en: "Copy the message" } as const;
/** Lo que se lee Copiado en el botón. */
const DURA_MS = 1_600;

export function sumarCopiarYCorreo(dlg: HTMLElement, mensaje: () => string, alCompartir: (canal: "copy" | "email") => void): void {
  const acciones = dlg.querySelector(".pco-acciones");
  if (!acciones || acciones.querySelector(".pco-dos")) return;
  const fila = document.createElement("div");
  fila.className = "pco-tres pco-dos";
  const sumar = (id: string, ico: string, nombre: string, alTocar: (dice: HTMLElement) => void): void => {
    const suyo = document.getElementById(id);
    if (!suyo || suyo.style.display === "none" || suyo.matches('[hidden], :disabled, [aria-disabled="true"], a:not([href])')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pco-op";
    b.innerHTML = `<i data-ico="${ico}" aria-hidden="true"></i><span aria-live="polite">${esc(nombre)}</span>`;
    b.addEventListener("click", () => alTocar(b.querySelector("span") as HTMLElement));
    fila.append(b);
  };
  const nombre = COPIAR[getLang()];
  let aMano: HTMLTextAreaElement | null = null;
  sumar("btn-copy", "copiar", nombre, (dice) => {
    const texto = mensaje();
    if (!texto) return;
    aMano?.remove();
    // Adentro del diálogo: lo de afuera no se puede seleccionar mientras está abierto.
    void copiarTexto(texto, dlg).then((ok) => {
      if (ok) {
        dice.textContent = t("copied");
        setTimeout(() => (dice.textContent = nombre), DURA_MS);
        return alCompartir("copy");
      }
      // El navegador de adentro de una app puede no dejar: el mensaje queda a la vista, ya elegido, para copiarlo a mano.
      aMano = document.createElement("textarea");
      aMano.className = "pco-a-mano";
      aMano.readOnly = true;
      aMano.rows = 3;
      aMano.setAttribute("aria-label", nombre);
      aMano.value = texto;
      fila.after(aMano);
      aMano.focus();
      aMano.select();
      // Se lee desde el principio, y no desde el final del enlace.
      aMano.scrollTop = 0;
    });
  });
  sumar("btn-email", "correo", t("tellEmail"), () => {
    const texto = mensaje();
    if (!texto) return;
    const a = document.createElement("a");
    // El asunto es la primera línea: dice de qué sorteo es.
    a.href = `mailto:?subject=${encodeURIComponent(texto.split("\n")[0] ?? "")}&body=${encodeURIComponent(texto)}`;
    a.click();
    alCompartir("email");
  });
  if (fila.childElementCount) acciones.append(fila);
}
