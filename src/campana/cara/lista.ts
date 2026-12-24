/**
 * La lista para buscarse (`lista.html`), con su gente (#773): cada nombre con su personaje, y el de la persona que se dibuja mientras
 * escribe su nombre. Es el mismo que sale en la pantalla grande, porque sale de la misma lista. No busca ni decide nada: mira lo que
 * la página ya encontró.
 *
 * Primero va la silueta de cada quien. Su muñeco baja aparte (`munecos.ts`), y lo pide solo quien está por verse.
 */
import "./cara.css";
import "../../premios-vivos/premios-vivos.css";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { losMunecos } from "./bajar";
import { ponerDibujo, silueta, type Gesto } from "./figuras";
import { premio } from "./premio";

/** Lo que se espera sin que la persona escriba: recién ahí se la dibuja, y mientras escribe no se dibuja a nadie. */
const DEJO_DE_ESCRIBIR_MS = 500;
let ultimaTecla = -Infinity;
const escribiendo = (): boolean => performance.now() - ultimaTecla < DEJO_DE_ESCRIBIR_MS;

/** El nombre de un renglón, sin lo que la página le agrega (repetido, su cabina). */
const nombreDe = (li: Element): string => (li.firstChild?.nodeType === Node.TEXT_NODE ? (li.firstChild.textContent ?? "") : "").trim();

/** La figura de cada renglón. Quien está dos veces es una sola persona, y se ve igual las dos. */
export const clavesDeLosRenglones = (nombres: readonly string[]): (Clave | null)[] => clavesDeLasLineas(nombres);

/** Pone a cada persona su silueta y pide su muñeco recién cuando su renglón está por verse, y lo suelta al alejarse: una lista puede tener dos mil. */
function figurasDeLaLista(lista: HTMLElement): (li: Element) => Clave | null {
  let claves = new Map<Element, Clave | null>();
  const cerca = new Set<Element>(), cara = (li: Element): HTMLElement | null => li.querySelector(".cara-p");
  const poner = (li: Element): void => {
    cerca.add(li);
    if (!cara(li)) {
      const el = silueta("lst-cara");
      el.setAttribute("aria-hidden", "true");
      // Va al final y la hoja la pone adelante, en un lugar que ya estaba guardado: el nombre sigue siendo lo primero, y nada se corre.
      li.append(el);
    }
    void losMunecos(escribiendo).then((m) => {
      const caja = cara(li), quien = claves.get(li);
      if (m && caja && quien && cerca.has(li)) m.acercar(caja, quien);
    });
  };
  const sacar = (li: Element): void => {
    const caja = cara(li);
    if (cerca.delete(li) && caja) void losMunecos(escribiendo).then((m) => void (cerca.has(li) || m?.alejar(caja)));
  };
  const ojo = typeof IntersectionObserver === "function" ? new IntersectionObserver((vistos) => {
    for (const v of vistos) (v.isIntersecting ? poner : sacar)(v.target);
  }, { rootMargin: "300px" }) : null;
  const leer = (): void => {
    ojo?.disconnect();
    cerca.clear();
    const filas = [...lista.children], quienes = clavesDeLosRenglones(filas.map(nombreDe));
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
    let espera = 0;
    /** Los que ya se hicieron: quien borra una letra y la vuelve a escribir se ve enseguida. */
    const hechos = new Map<string, string>();
    /** Su muñeco, en el lugar de la silueta. Con la persona escribiendo se espera a que termine: cada letra sería otra persona. */
    const traer = (yo: HTMLElement, quien: Clave, gesto: Gesto): void => {
      const sigue = (): boolean => yo.isConnected, suyo = hechos.get(gesto + quien), otro = suyo ?? hechos.get(`quieto${quien}`);
      if (otro) void ponerDibujo(yo, otro, true);
      if (suyo) return;
      espera = window.setTimeout(() => void losMunecos(escribiendo).then((m) => (sigue() ? m?.traerEntero(quien, gesto, sigue) : null)).then((dibujo) => {
        if (!dibujo) return;
        hechos.set(gesto + quien, dibujo);
        if (sigue()) void ponerDibujo(yo, dibujo);
      }), DEJO_DE_ESCRIBIR_MS);
    };
    const mirar = (): void => {
      // Con varias coincidencias todavía no se sabe cuál es: se saluda recién cuando queda una sola.
      const halladas = campo.value.trim() ? lista.querySelectorAll("li.match") : [];
      const suya = halladas.length === 1 ? (halladas[0] ?? null) : null;
      const quien = suya ? de(suya) : clave(campo.value), llave = [quien, suya !== null].join("|");
      if (llave === antes) return;
      antes = llave;
      window.clearTimeout(espera);
      const yo = silueta(suya ? "cara-yo" : "lst-nace");
      lugar.replaceChildren(yo);
      if (quien) traer(yo, quien, suya ? "saluda" : "quieto");
    };
    mirar();
    // Después de que la página buscó: su oyente se puso antes que este.
    campo.addEventListener("input", () => {
      ultimaTecla = performance.now();
      mirar();
    });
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
