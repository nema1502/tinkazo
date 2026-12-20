/**
 * Lo que pasa después de Cambiar la lista, Devolver a la lista y Empezar con otra lista (issue 644).
 *
 * Cambiar la lista dejaba el foco en el cuadro, y en el celular eso abre el teclado, que tapa la nota de quiénes salieron, sus
 * botones y Sellar. En una pantalla táctil el foco va a Sellar si ya se puede sellar, y si no, a Pegar lista. Con teclado el
 * cuadro sigue con el foco y el cursor al final, como hasta ahora. El cuadro lleva atada la nota de quiénes salieron para el
 * lector de pantalla: en la pantalla táctil la nota se ata también al botón que recibe el foco, mientras se vea, así el lector
 * la sigue diciendo con el foco en él.
 *
 * Devolver a la lista y Empezar con otra lista mueven el foco a otro lado, y el lector de pantalla no oía qué cambió. Lo que
 * pasó se escribe en una región que está siempre en la página (`#cambio-dicho`), así el lector lo dice.
 */

import { onLangChange } from "../idioma";

/** Una pantalla táctil: el foco en un cuadro de texto abre el teclado. */
const tactil = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** La nota de Cambiar lista, que dice quiénes salieron. */
const NOTA = "again-note";

/** Los botones que reciben el foco en la pantalla táctil, en lugar del cuadro. */
const EN_LUGAR_DEL_CUADRO = ["btn-freeze", "btn-pegar"];

/** Pone o quita la nota en la descripción del botón, sin tocar lo demás que lo describa. */
function atarLaNota(el: Element, con: boolean): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== NOTA);
  if (con) ids.push(NOTA);
  if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
}

/**
 * La nota se fue (otra lista en el cuadro, Devolver a la lista, Empezar con otra lista): los botones que la llevaban atada la
 * sueltan. Una descripción apunta también a un texto escondido, y el lector seguiría diciendo una nota que ya no está.
 */
export function soltarLaNota(): void {
  for (const id of EN_LUGAR_DEL_CUADRO) {
    const el = document.getElementById(id);
    if (el) atarLaNota(el, false);
  }
}

/**
 * El foco después de Cambiar la lista. Con teclado, el cuadro con el cursor al final y nada marcado. En una pantalla táctil, la
 * acción que sigue sin abrir el teclado: Sellar si se puede, o Pegar lista, con la nota atada mientras se vea.
 */
export function enfocarTrasCambiar(cuadro: HTMLTextAreaElement): void {
  soltarLaNota();
  if (!tactil()) {
    cuadro.focus({ preventScroll: true });
    const fin = cuadro.value.length;
    cuadro.setSelectionRange(fin, fin);
    return;
  }
  const sellar = document.getElementById("btn-freeze");
  const sePuede = sellar instanceof HTMLButtonElement && !sellar.disabled && sellar.getAttribute("aria-disabled") !== "true";
  const destino = sePuede ? sellar : document.getElementById("btn-pegar");
  const nota = document.getElementById(NOTA);
  if (destino && nota && nota.style.display !== "none" && nota.textContent) atarLaNota(destino, true);
  destino?.focus({ preventScroll: true });
}

/**
 * Recuperar la lista anterior vuelve a poner la nota y deja el foco en un botón (Sellar): ese botón lleva atada la nota mientras
 * se vea, así el lector de pantalla vuelve a oír quiénes salieron.
 */
export function enfocarConLaNota(el: HTMLElement): void {
  soltarLaNota();
  const nota = document.getElementById(NOTA);
  if (nota && nota.style.display !== "none" && nota.textContent) atarLaNota(el, true);
  el.focus({ preventScroll: true });
}

/**
 * El foco después de Empezar con otra lista. Con teclado, el cuadro vacío, listo para escribir. En una pantalla táctil el foco en
 * el cuadro abre el teclado, que tapa Recuperar la lista anterior: va a Pegar lista, la acción de color con el cuadro vacío.
 */
export function enfocarTrasEmpezar(cuadro: HTMLTextAreaElement): void {
  const pegar = tactil() ? document.getElementById("btn-pegar") : null;
  if (pegar) pegar.focus({ preventScroll: true });
  else cuadro.focus({ preventScroll: true });
}

/** El texto que espera para escribirse en la región (`decirElCambio`). */
let pendiente: ReturnType<typeof setTimeout> | null = null;

/** Lo que tarda el texto en escribirse después de vaciar la región: los lectores anuncian el cambio, no la región igual. */
export const DECIR_TRAS_MS = 80;

/**
 * Le dice al lector de pantalla lo que acaba de cambiar en la lista. La región se vacía y el texto se escribe un momento
 * después: si el texto fuera igual al que ya tenía, no habría cambio y el lector no lo diría. Sin la región, no hace nada.
 */
export function decirElCambio(texto: string): void {
  const region = document.getElementById("cambio-dicho");
  if (!region) return;
  callarElCambio();
  pendiente = setTimeout(() => {
    pendiente = null;
    region.textContent = texto;
  }, DECIR_TRAS_MS);
}

/** Vacía la región: la lista cambió y lo dicho ya no es cierto. También deja sin efecto lo que esperaba para decirse. */
export function callarElCambio(): void {
  if (pendiente !== null) clearTimeout(pendiente);
  pendiente = null;
  const region = document.getElementById("cambio-dicho");
  if (region && region.textContent) region.textContent = "";
}

// Lo dicho está en el idioma de antes: con la página en otro idioma, el lector de pantalla no lo tiene que encontrar.
onLangChange(() => callarElCambio());
