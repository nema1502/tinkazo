import { esc } from "../dom";
import { getLang, t } from "../i18n";

/**
 * Copiar el mensaje y Correo, en la pantalla de compartir (#854). Son los de siempre (`#btn-copy` y `#btn-email`), que en la página están
 * en Más: en el mundo no se ven, y quien quiere mandar el resultado los busca acá. Cada uno toca el suyo, con su lógica de cuándo se
 * ofrece: un sorteo en duda, o con premios por mostrar, no los tiene.
 */
const LOS_DOS = [["btn-copy", "copiar"], ["btn-email", "correo"]] as const;
/** Copiar a secas, al lado de Copiar enlace, no dice qué copia. */
const COPIAR = { es: "Copiar el mensaje", en: "Copy the message" } as const;

export function sumarCopiarYCorreo(): void {
  const acciones = document.querySelector(".cmp-dlg .pco-acciones");
  if (!acciones || acciones.querySelector(".pco-dos")) return;
  const fila = document.createElement("div");
  fila.className = "pco-tres pco-dos";
  for (const [id, ico] of LOS_DOS) {
    const suyo = document.getElementById(id);
    if (!suyo || suyo.style.display === "none" || suyo.matches('[hidden], :disabled, [aria-disabled="true"], a:not([href])')) continue;
    const nombre = id === "btn-copy" ? COPIAR[getLang()] : t("tellEmail");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pco-op";
    b.innerHTML = `<i data-ico="${ico}" aria-hidden="true"></i><span aria-live="polite">${esc(nombre)}</span>`;
    // Copiado dura un momento en el botón de siempre: se lee en este, que es el que se tocó.
    const dice = b.querySelector("span") as HTMLElement, ojo = new MutationObserver(() => { dice.textContent = suyo.textContent === t("copied") ? t("copied") : nombre; });
    ojo.observe(suyo, { childList: true });
    acciones.closest("dialog")?.addEventListener("close", () => ojo.disconnect());
    b.addEventListener("click", () => suyo.click());
    fila.append(b);
  }
  if (fila.childElementCount) acciones.append(fila);
}
