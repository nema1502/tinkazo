/**
 * Por dónde se entra al vestidor: en Tu cuenta, tocando a tu personaje o el botón que va debajo. Baja con Tu cuenta abierta, y el vestidor
 * recién con el toque.
 */
import "./entrada.css";
import { app } from "../state";
import { enPlenoSorteo } from "../ui/show/en-pleno-sorteo";
import type { Cuenta } from "./puesto";
import { dice } from "./textos";

/** Con la lista sellada y sin sortear, o con un sorteo a la vista, nadie cambia de cara: ahí no se ofrece. */
const ahoraNo = (): boolean => (app.frozen !== null && !app.drawn) || enPlenoSorteo();

/** Las ventanas que ya escuchan el toque en el dibujo. */
const oyen = new WeakSet<Element>();
/** Pone la entrada en Tu cuenta, una sola vez. Se puede llamar cada vez que la ventana se vuelve a pintar. */
export function ponerLaEntrada(card: Element, cuenta: () => Cuenta | null): void {
  const escena = card.querySelector(".vn-escena");
  if (!escena || card.querySelector(".vst-entrada") || ahoraNo() || !cuenta()) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mini vst-entrada";
  b.textContent = dice("entrada");
  escena.after(b);
  let abriendo = false;
  const abrir = async (): Promise<void> => {
    const c = cuenta();
    if (abriendo || !c || ahoraNo()) return;
    abriendo = true;
    b.setAttribute("aria-busy", "true");
    // Si tarda, dice que está en camino. Con la conexión buena no llega a verse.
    const reloj = setTimeout(() => void (b.textContent = dice("abriendo")), 250);
    try {
      const { abrirVestidor } = await import("./ventana");
      clearTimeout(reloj);
      b.textContent = dice("entrada");
      b.focus({ preventScroll: true });
      if (card.isConnected) await abrirVestidor(c);
    } catch (e) {
      console.warn("[vestidor] no se abrió", e);
      b.textContent = dice("noAbrio");
    } finally {
      clearTimeout(reloj);
      abriendo = false;
      b.removeAttribute("aria-busy");
    }
  };
  b.addEventListener("click", () => void abrir());
  // El dibujo se vuelve a armar cuando cambia el personaje: el toque se escucha en la ventana, una sola vez.
  if (oyen.has(card)) return;
  oyen.add(card);
  card.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest(".vn-escena")) card.querySelector<HTMLElement>(".vst-entrada")?.click();
  });
}
