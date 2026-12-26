import "./quien-falta.css";
import { boton, nodo } from "../mundo/piezas";
import { getLang, t } from "../../i18n";
import { comoEsta, marcarQuienNoEsta } from "../quien-no-esta";
import { ponerElLogoConElAviso } from "./logo-y-aviso";

export { carasDelAmigo } from "./amigo";
export { insistirConElCorto } from "./otro-corto";

/** Van acá y no con los del show: se usan recién con el resultado a la vista. */
const TEXTOS = {
  es: { noEsta: "No está", quienNoEsta: "¿Quién no está?" },
  en: { noEsta: "Not here", quienNoEsta: "Who is not here?" },
} as const;

export { marcaDe, ponerLosNoEsta } from "./marcas";

/**
 * No está, con todos los que ganaron arriba del escenario (#775). En la compu, en una sola fila, cada quien lleva el suyo a la vista.
 * Con varias filas hay que tocar a alguien para que salga, y en la lista del celular uno por persona no deja ver a los diez: por eso
 * abajo, con los demás botones, va uno solo que pregunta quién. Elegir un nombre lleva a la misma pregunta de siempre, y recién con el Sí se sortea de nuevo ese premio.
 *
 * Sin `pregunta` (hay varios premios), elegir un nombre lo marca o lo vuelve a poner, sin preguntar nada (`marcas.ts`).
 *
 * Se arma con lo que ya está en la escena: quien no tiene su No está (ganó en un sorteo de antes) no sale en la lista.
 */
export function ponerQuienFalta(raiz: HTMLElement, abajo: HTMLElement, pregunta?: (k: number, alCancelar: () => void) => HTMLElement): void {
  const sitio = nodo("div", "sg-falta"), abre = boton("ghost", "persona", "sg-falta-abre");
  abre.textContent = TEXTOS[getLang()].noEsta;
  abre.setAttribute("aria-expanded", "false");
  let panel: HTMLElement | null = null;
  const cerrar = (conFoco = false): void => {
    panel?.remove();
    panel = null;
    abre.setAttribute("aria-expanded", "false");
    if (conFoco) abre.focus({ preventScroll: true });
  };
  const preguntar = (k: number): void => {
    if (!pregunta) {
      cerrar(true);
      return marcarQuienNoEsta(k);
    }
    const caja = pregunta(k, () => cerrar(true));
    panel?.replaceChildren(caja);
    caja.querySelector("button")?.click();
  };
  abre.addEventListener("click", () => {
    if (panel) return cerrar(true);
    const mas = abajo.querySelector<HTMLDetailsElement>("#mas-resultado"), quienes = [...raiz.querySelectorAll<HTMLElement>(".sg-tabla > li")].filter((li) => li.querySelector(".sg-ausente:not([hidden])"));
    if (mas) mas.open = false;
    panel = nodo("div", "sg-falta-panel");
    const titulo = nodo("p", "sg-falta-t", TEXTOS[getLang()].quienNoEsta), lista = nodo("div", "sg-falta-lista"), no = boton("ghost sg-falta-no");
    titulo.id = "sg-falta-t";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-labelledby", titulo.id);
    for (const li of quienes) {
      const b = boton(""), premio = li.querySelector(".sg-premio")?.textContent ?? "";
      b.append(nodo("b", "", li.querySelector(".pantalla-nombre")?.textContent ?? ""));
      if (premio) b.append(" ", nodo("small", "", premio));
      if (!pregunta) for (const x of comoEsta(Number(li.dataset.k))) b.append(" ", x);
      b.addEventListener("click", () => preguntar(Number(li.dataset.k)));
      lista.append(b);
    }
    no.textContent = t("ausenteNo");
    no.addEventListener("click", () => cerrar(true));
    panel.append(titulo, lista, no);
    sitio.append(panel);
    abre.setAttribute("aria-expanded", "true");
    // Con una sola persona no hay a quién elegir.
    const [unica] = quienes;
    if (unica && quienes.length === 1) preguntar(Number(unica.dataset.k));
    else lista.querySelector("button")?.focus({ preventScroll: true });
  });
  // Lo que abre otro botón sale en el mismo lugar.
  abajo.addEventListener("click", (e) => {
    if (panel && !e.composedPath().includes(sitio)) cerrar();
  });
  sitio.append(abre);
  // Más va siempre al final.
  const alFinal = abajo.querySelector("#mas-resultado");
  if (alFinal) alFinal.before(sitio);
  else abajo.append(sitio);
}

/**
 * Con todos juntos, el video o No está pueden llegar un momento después y pasar a otro renglón: a quienes ganaron les queda menos alto, y se
 * acomodan otra vez. Sin esto, en una tableta, el premio de los de arriba quedaba encima de entre cuántos salió.
 * En un ejemplo llega también el aviso, y el logo de quien organiza se acomoda con él.
 */
export function siCambiaDeAlto(abajo: HTMLElement, c: { raiz: HTMLElement; pedirMedida: () => unknown; soltar: (() => void)[] }): void {
  ponerElLogoConElAviso(c);
  if (typeof ResizeObserver === "undefined") return;
  // La primera vez se mide siempre: pudo cambiar antes de que esto llegara.
  let alto = 0;
  const ojo = new ResizeObserver(() => {
    if (alto !== (alto = abajo.offsetHeight)) c.pedirMedida();
  });
  ojo.observe(abajo);
  c.soltar.push(() => ojo.disconnect());
}
