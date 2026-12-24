/**
 * El aviso de la huella en la barra de "lo que sigue" (issue 850). La barra aprieta la tecla de sortear cuando no se ve entera, así que si
 * ese toque va a pedir la huella lo dice igual que ella, antes. Se copia de la tecla ya pintada (`huella.ts`): acá no se decide nada, y sin
 * la llave en el armado nunca hay qué copiar.
 */
const DE_LA_TECLA = "tecla-huella";
/** Lo que describe a la tecla y también vale para la barra: qué va a pasar y, la primera vez, para qué es. */
/** Cuando la tecla de sortear está así ahora no sella: la hoja le esconde la línea de la huella (`huella.css`), y nadie la nombra. */
export const TECLA_QUE_NO_SELLA = ':disabled, .red-accion, [data-momento], [data-freno-mesa="1"]';
const LO_QUE_SE_OYE = [DE_LA_TECLA, "huella-antes"];

/** `tecla` es el botón que la barra aprieta, y `boton`, el de la barra. */
export function avisoDeLaHuellaEnLaBarra(tecla: HTMLButtonElement, boton: HTMLElement): void {
  // Donde la hoja le esconde la línea a la tecla (apagada, en rojo, en otro momento o con algo que frena), la barra tampoco la lleva.
  const pide = tecla.id === "btn-freeze" && !tecla.matches(TECLA_QUE_NO_SELLA);
  const suyos = (tecla.getAttribute("aria-describedby") ?? "").split(/\s+/);
  const oye = pide && suyos.includes(DE_LA_TECLA) ? LO_QUE_SE_OYE.filter((id) => suyos.includes(id)).join(" ") : "";
  if ((boton.getAttribute("aria-describedby") ?? "") !== oye) {
    if (oye) boton.setAttribute("aria-describedby", oye);
    else boton.removeAttribute("aria-describedby");
  }
  let aviso = document.getElementById("sig-huella");
  if (!oye) {
    if (aviso) aviso.hidden = true;
    return;
  }
  if (!aviso) {
    aviso = document.createElement("span");
    aviso.id = "sig-huella";
    aviso.className = "sig-huella";
    aviso.setAttribute("aria-hidden", "true");
    boton.before(aviso);
  }
  const linea = document.getElementById(DE_LA_TECLA);
  const texto = linea?.textContent ?? "";
  if (aviso.textContent !== texto) {
    const dibujo = linea?.querySelector("svg")?.cloneNode(true);
    const dice = document.createElement("span");
    dice.textContent = texto;
    aviso.replaceChildren(...(dibujo ? [dibujo] : []), dice);
  }
  aviso.hidden = false;
}
