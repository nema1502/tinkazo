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
import { accionDelMomento, enfocarLaTecla, momentoALaVista, seVe, trasLaPintura } from "./momentos/foco";

/** Una pantalla táctil: el foco en un cuadro de texto abre el teclado. */
const tactil = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** La nota de Cambiar lista, que dice quiénes salieron. */
const NOTA = "again-note";

/** Los botones que reciben el foco en la pantalla táctil, en lugar del cuadro. */
const EN_LUGAR_DEL_CUADRO = ["btn-freeze", "btn-pegar"];

/**
 * Los que llevan la nota atada fuera de los de siempre: con la herramienta por momentos el foco puede ir a la acción del momento
 * (`momentos/foco.ts`), y al irse la nota la tiene que soltar también.
 */
const atadas = new Set<Element>();

/** Pone o quita la nota en la descripción del botón, sin tocar lo demás que lo describa. */
function atarLaNota(el: Element, con: boolean): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== NOTA);
  if (con) ids.push(NOTA);
  if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
  if (con) atadas.add(el);
  else atadas.delete(el);
}

/** La nota de quiénes salieron, si está a la vista y dice algo. */
function notaALaVista(): boolean {
  const nota = document.getElementById(NOTA);
  return !!nota && nota.style.display !== "none" && !!nota.textContent;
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
  for (const el of [...atadas]) atarLaNota(el, false);
}

/**
 * El foco después de Cambiar la lista. Con teclado, el cuadro con el cursor al final y nada marcado. En una pantalla táctil, la
 * acción que sigue sin abrir el teclado: Sellar si se puede, o Pegar lista, con la nota atada mientras se vea. Con la herramienta
 * por momentos, la que se vea (`destinoTrasCambiar`).
 */
export function enfocarTrasCambiar(cuadro: HTMLTextAreaElement): void {
  soltarLaNota();
  if (!tactil()) {
    cuadro.focus({ preventScroll: true });
    const fin = cuadro.value.length;
    cuadro.setSelectionRange(fin, fin);
    return;
  }
  const ir = (): void => {
    const destino = destinoTrasCambiar();
    if (destino && notaALaVista()) atarLaNota(destino, true);
    destino?.focus({ preventScroll: true });
  };
  // Con la herramienta por momentos, el momento se pinta con la lista que dejó Cambiar lista: el foco espera a esa pintura.
  if (momentoALaVista()) trasLaPintura(ir);
  else ir();
}

/**
 * Adónde va el foco en la pantalla táctil después de Cambiar la lista: Sellar si se puede, o Pegar lista. Con la herramienta por
 * momentos los dos pueden estar escondidos (Sellar vive en Todo listo, y Pegar lista se esconde con la lista armada) y `focus()`
 * sobre algo escondido no hace nada: el foco caería al principio de la página. Ahí va al que se vea, y si ninguno se ve, a la
 * acción del momento o a su título (como `momentos/foco.ts`), nunca al cuadro, que abriría el teclado.
 */
function destinoTrasCambiar(): HTMLElement | null {
  const sellar = document.getElementById("btn-freeze");
  const pegar = document.getElementById("btn-pegar");
  const sePuede = sellar instanceof HTMLButtonElement && !sellar.disabled && sellar.getAttribute("aria-disabled") !== "true";
  const momento = momentoALaVista();
  if (!momento) return sePuede ? sellar : pegar;
  if (sePuede && seVe(sellar)) return sellar;
  if (seVe(pegar)) return pegar;
  return accionDelMomento(momento);
}

/**
 * En la pantalla del mundo la lista vive en Tu gente y lo de los momentos está tapado por la hoja de estilos: `focus()` ahí no hace nada.
 * Va al primero que de verdad lo recibe. `false` fuera del mundo.
 */
function enfocarEnElMundo(escribe: boolean): boolean {
  if (!document.body.hasAttribute("data-mundo-vivo")) return false;
  trasLaPintura(() => {
    for (const s of [...(escribe ? ["#ta", "#mundo-nombre"] : []), "#mundo-pegar", "#btn-recuperar", ".mu-cuantas", "#btn-freeze"]) {
      const el = document.querySelector<HTMLElement>(s);
      if (!el) continue;
      const nota = notaALaVista();
      if (nota) atarLaNota(el, true);
      el.focus({ preventScroll: true });
      if (document.activeElement === el) return;
      if (nota) atarLaNota(el, false);
    }
  });
  return true;
}

/**
 * Devolver a la lista y Recuperar la lista anterior dejan el foco en Sellar. Con la herramienta por momentos Sellar vive en Todo
 * listo, escondido mientras se arma la lista: el foco va a lo que sigue en el momento (`enfocarLaTecla`). El que de verdad
 * recibe el foco lleva atada la nota mientras se vea, así el lector de pantalla vuelve a oír quiénes salieron.
 */
export function enfocarConLaNota(): void {
  soltarLaNota();
  if (enfocarEnElMundo(false)) return;
  enfocarLaTecla((destino) => {
    if (notaALaVista()) atarLaNota(destino, true);
  });
}

/**
 * El foco después de Empezar con otra lista. Con teclado, el cuadro vacío, listo para escribir. En una pantalla táctil el foco en
 * el cuadro abre el teclado, que tapa Recuperar la lista anterior: va a Pegar lista, la acción de color con el cuadro vacío.
 *
 * Con la herramienta por momentos Pegar lista estaba escondido con la lista armada, y vuelve a verse cuando el momento se pinta
 * con el cuadro vacío, después de que se vació: el foco espera a esa pintura. Si Pegar lista sigue sin verse, va al título del
 * momento, nunca a un botón escondido (el foco caería al principio de la página) ni al cuadro.
 */
export function enfocarTrasEmpezar(cuadro: HTMLTextAreaElement): void {
  if (enfocarEnElMundo(!tactil())) return;
  if (!tactil()) {
    cuadro.focus({ preventScroll: true });
    return;
  }
  const ir = (): void => {
    const pegar = document.getElementById("btn-pegar");
    const momento = momentoALaVista();
    const destino = !momento ? (pegar ?? cuadro) : seVe(pegar) ? pegar : momento.querySelector<HTMLElement>(".momento-titulo");
    destino?.focus({ preventScroll: true });
  };
  if (momentoALaVista()) trasLaPintura(ir);
  else ir();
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
