/**
 * La lista para buscarse (`lista.html`), con su gente (#773): cada nombre con su personaje, y el de la persona que se dibuja mientras
 * escribe su nombre. Es el mismo que sale en la pantalla grande, porque sale de la misma lista. No busca ni decide nada: mira lo que
 * la página ya encontró.
 */
import "./cara.css";
import "../../premios-vivos/premios-vivos.css";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { nombreDePersona } from "../../participaciones";
import { cuadrosDe, deNoche, persona, quienEs } from "./figuras";
import { premio } from "./premio";

/** El nombre de un renglón, sin lo que la página le agrega (repetido, su cabina). */
const nombreDe = (li: Element): string => (li.firstChild?.nodeType === Node.TEXT_NODE ? (li.firstChild.textContent ?? "") : "").trim();

/** Con más gente que esta, cada figura sale de su nombre y nada más, como en la pantalla grande: así una lista larga no traba el celular. */
export const SIN_REPETIR = 300;

/** La figura de cada renglón. Quien está dos veces es una sola persona, y se ve igual las dos. */
export function clavesDeLosRenglones(nombres: readonly string[]): (Clave | null)[] {
  const unicos = [...new Set(nombres)], claves = unicos.length > SIN_REPETIR ? unicos.map((n) => clave(n)) : clavesDeLista(unicos);
  const de = new Map(unicos.map((n, i) => [n, claves[i] ?? null]));
  return nombres.map((n) => de.get(n) ?? null);
}

/** Pone a cada persona su figura recién cuando su renglón está por verse: una lista puede tener dos mil. */
function figurasDeLaLista(lista: HTMLElement): (li: Element) => Clave | null {
  let claves = new Map<Element, Clave | null>();
  const poner = (li: Element): void => {
    if (li.querySelector(".cara-p")) return;
    const el = persona(cuadrosDe(quienEs(claves.get(li) ?? null), "chico", undefined), "lst-cara");
    el.setAttribute("aria-hidden", "true");
    // Va al final y la hoja la pone adelante, en un lugar que ya estaba guardado: el nombre sigue siendo lo primero, y nada se corre.
    li.append(el);
  };
  const ojo = typeof IntersectionObserver === "function" ? new IntersectionObserver((vistos) => {
    for (const v of vistos) if (v.isIntersecting) {
      ojo?.unobserve(v.target);
      poner(v.target);
    }
  }, { rootMargin: "300px" }) : null;
  const leer = (): void => {
    ojo?.disconnect();
    const filas = [...lista.children], quienes = clavesDeLosRenglones(filas.map((li) => nombreDePersona(nombreDe(li))));
    claves = new Map(filas.map((li, i) => [li, quienes[i] ?? null]));
    for (const li of filas) if (ojo) ojo.observe(li);
    else poner(li);
  };
  leer();
  // Al cambiar el idioma la página escribe la lista de nuevo.
  new MutationObserver((cambios) => {
    if (cambios.some((c) => [...c.addedNodes].some((n) => n instanceof HTMLLIElement))) leer();
  }).observe(lista, { childList: true });
  return (li) => claves.get(li) ?? null;
}

export function vestirLaLista(lista: HTMLElement): void {
  const campo = document.getElementById("l-buscar") as HTMLInputElement | null, dicho = document.getElementById("l-premio");
  const pintar = (): void => {
    const escrito = dicho?.textContent?.trim();
    if (escrito && !dicho?.parentElement?.querySelector(".cara-premio")) dicho?.parentElement?.prepend(premio(escrito));
    // Con líneas de persona no hay nombres: la página esconde el buscador, y tampoco hay a quién dibujar.
    if (!campo || campo.hidden || !lista.childElementCount) return;
    const de = figurasDeLaLista(lista), lugar = document.createElement("span");
    lugar.className = "cara lst-yo";
    lugar.setAttribute("aria-hidden", "true");
    campo.closest(".lst-busca")?.prepend(lugar);
    let antes = "";
    const mirar = (): void => {
      // Con varias coincidencias todavía no se sabe cuál es: se saluda recién cuando queda una sola.
      const halladas = campo.value.trim() ? lista.querySelectorAll("li.match") : [];
      const suya = halladas.length === 1 ? (halladas[0] ?? null) : null;
      const quien = suya ? de(suya) : clave(campo.value), llave = [quien, suya !== null, deNoche()].join("|");
      if (llave === antes) return;
      antes = llave;
      lugar.replaceChildren(persona(cuadrosDe(quienEs(quien), "grande", ...(suya ? ["saluda" as const, undefined] : [undefined])), suya ? "cara-yo" : "lst-nace"));
    };
    mirar();
    // Después de que la página buscó: su oyente se puso antes que este.
    campo.addEventListener("input", mirar);
  };
  if (lista.childElementCount) pintar();
  else {
    const ojo = new MutationObserver(() => {
      ojo.disconnect();
      pintar();
    });
    ojo.observe(lista, { childList: true });
  }
}
