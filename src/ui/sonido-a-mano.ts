import "./sonido-a-mano.css";
import { getLang, onLangChange } from "../i18n";
import { alCambiarElSonido, isMuted } from "../sound";

/**
 * El botón del sonido, siempre a mano (#852). Es uno solo, el del juego (`#st-sound`): en vez de repetirlo en cada pantalla se muda a
 * la que está adelante, siempre arriba a la derecha, y dice si está prendido. Antes vivía en la barra del juego, que se esconde sola:
 * en la espera, en la tarjeta y en el resultado no había forma de apagarlo.
 */

/** Dónde va, de lo que está más adelante a lo de más atrás, y antes de qué. */
function lugar(casa: HTMLElement): [HTMLElement, Element | null] | null {
  const sale = (q: string): HTMLElement | null => document.querySelector<HTMLElement>(`body > ${q}`);
  // Un pedazo de la pantalla que entra tapado por la que se va: gana la de más arriba en la página, que es la última.
  const capas = document.querySelectorAll<HTMLElement>("body > .sg, body > .game-card"), adelante = capas[capas.length - 1];
  if (adelante) return [adelante, null];
  const estadio = casa.closest<HTMLElement>(".stadium");
  if (estadio?.style.display === "block") return [casa, null];
  const espera = sale(".espera")?.querySelector<HTMLElement>(".espera-top-acc");
  if (espera) return [espera, espera.querySelector("[data-volver]")];
  // El celular de quien mira: la misma barra, sin botones propios.
  const mira = sale(".espera.espectador")?.querySelector<HTMLElement>(".espera-top");
  if (mira) return [mira, null];
  const barra = document.querySelector<HTMLElement>("body[data-vista='app'][data-mundo-vivo] > header .header-lado");
  return barra ? [barra, barra.querySelector("#mundo-abrir-detalles")] : [casa, null];
}

let puesto = false;
export function sonidoAMano(): void {
  if (puesto) return;
  const b = document.getElementById("st-sound"), casa = b?.parentElement;
  if (!b || !casa) return;
  puesto = true;
  // El aviso no es parte del botón: tocarlo no debe apagar la música.
  const touch = window.matchMedia?.("(pointer: coarse) and (max-width: 699px)");
  const reminder = document.createElement("span");
  reminder.className = "sound-reminder";
  const updateReminder = (): void => {
    if (!touch?.matches || isMuted() || !b.closest("header") || document.body.hasAttribute("data-stand")) {
      reminder.remove();
      return;
    }
    reminder.textContent = getLang() === "es" ? "♫ Subí el volumen" : "♫ Turn up the volume";
    if (reminder.nextElementSibling !== b) b.before(reminder);
  };
  const palabra = document.createElement("span"), pintar = (): void => {
    const es = getLang() === "es", si = !isMuted();
    palabra.textContent = es ? (si ? "Sí" : "No") : si ? "On" : "Off";
    if (b.firstChild !== palabra || b.childNodes.length !== 1) b.replaceChildren(palabra);
    b.dataset.ico = si ? "volumen" : "mudo";
    b.setAttribute("aria-label", es ? "Sonido" : "Sound");
    b.setAttribute("aria-pressed", String(si));
    b.title = es ? (si ? "Apagar el sonido" : "Prender el sonido") : si ? "Turn the sound off" : "Turn the sound on";
    updateReminder();
  };
  const mudar = (): void => {
    const [donde, antesDe] = lugar(casa) ?? [casa, null];
    if (b.parentElement !== donde || (antesDe !== null && b.nextElementSibling !== antesDe)) {
      const foco = document.activeElement === b;
      donde.insertBefore(b, antesDe);
      if (foco) b.focus({ preventScroll: true });
    }
    updateReminder();
  };
  let pedido = false;
  const pedir = (): void => {
    if (pedido) return;
    pedido = true;
    queueMicrotask(() => { pedido = false; mudar(); });
  };
  const mira = new MutationObserver(pedir), estadio = casa.closest(".stadium"), barra = document.querySelector("header .header-lado");
  mira.observe(document.body, { childList: true, attributes: true, attributeFilter: ["data-vista", "data-mundo-vivo", "data-stand"] });
  if (estadio) mira.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  if (barra) mira.observe(barra, { childList: true });
  // Tocarlo no adelanta la tarjeta ni el final del juego, que se saltan con un toque en cualquier lado. Con el teclado, la tarjeta lo mira
  // ella misma (`gamecard.ts`), que escucha antes que nadie.
  b.addEventListener("click", (e) => e.stopPropagation());
  b.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  });
  alCambiarElSonido(pintar);
  onLangChange(pintar);
  touch?.addEventListener?.("change", updateReminder);
  pintar();
  mudar();
}
