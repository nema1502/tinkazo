import { esc } from "../../dom";
import { clave, type Clave } from "../../personajes/clave";
import { LUGAR, medidas, type Momento } from "../../personajes/figuras";
import { figuraSvg, LADO_DE_POSE } from "../../personajes/svg";
import { ponerEntero, ponerPersona } from "../mundo/retratos";

/**
 * Los dibujos de las ventanas de la cara nueva (#773): tu personaje, con los colores de tu nombre, y lo que lleva en alto. Son adorno: van
 * escondidos para el lector de pantalla, y lo que dice la ventana está escrito como siempre. Del nombre sale solo la figura, y ningún
 * texto de afuera entra en estos dibujos.
 */

/** Una llave de dieciséis por dieciséis, con sus dos ojos, como los premios. b: el borde, t: la llave, o: su sombra, l: la luz, d: los ojos. */
const LLAVE = [
  "................",
  ".....bbbbbb.....",
  "....bllttttb....",
  "...blttttttob...",
  "...bltdttdtob...",
  "...bttdttdtob...",
  "...bttttttoob...",
  "....btttooob....",
  ".....bbttbb.....",
  "......btob......",
  "......btobbb....",
  "......btttob....",
  "......btobbb....",
  "......btttob....",
  "......btobb.....",
  ".......bb.......",
];
const TINTA: Readonly<Record<string, string>> = { b: "#171126", t: "#17c3b2", o: "#0b8f86", l: "#b9fff6", d: "#171126" };

function deCuadritos(filas: readonly string[]): string {
  const caminos = new Map<string, string>();
  filas.forEach((fila, y) => {
    for (const { 0: tramo, index: x } of fila.matchAll(/([a-z])\1*/g)) {
      const letra = tramo[0] ?? "";
      caminos.set(letra, `${caminos.get(letra) ?? ""}M${x} ${y}h${tramo.length}v1h-${tramo.length}z`);
    }
  });
  const capas = [...caminos].map(([letra, d]) => `<path fill="${TINTA[letra] ?? "none"}" d="${d}"/>`).join("");
  return `<svg class="vn-llave" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${capas}</svg>`;
}

/** La llave de este aparato. Turquesa, el color de lo que quedó cerrado: el amarillo es solo de quien gana. */
export const llaveSvg = (): string => deCuadritos(LLAVE);

/** Quien estrena su cuenta: alguien que no es nadie de la lista. */
export const PERSONA_NUEVA = clave("persona nueva");

const pc = (v: number): string => `${((v / LADO_DE_POSE.grande) * 100).toFixed(2)}%`;

/** Alguien de cuerpo entero, saludando o con algo en alto. En dorado, solo quien ganó. Va la figura, y `ponerMunecos` la cambia por su muñeco. */
export function alguien(de: Clave | null, o: { cosa?: string; momento?: Momento; oro?: boolean } = {}): string {
  const momento: Momento = o.momento ?? (o.cosa ? (o.oro ? "gana" : { sube: 1 }) : "saluda");
  // Quien saluda se ve tan de cerca como su muñeco, que llega después.
  const figura = momento === "saluda" ? figuraSvg(de, "grande", { sube: 0, cara: "saluda" }).replace('"0 0 1000 1000"', '"140 278 720 720"') : figuraSvg(de, "grande", momento);
  const es = de === null ? "" : ` data-vn-de="${esc(de)}"`;
  if (!o.cosa) return `<div class="vn-persona"${es}>${figura}</div>`;
  const { ancho, alto } = medidas("grande", momento), { x, y, lado } = LUGAR.grande, L = LADO_DE_POSE.grande;
  return `<div class="vn-persona vn-alza${o.oro ? " vn-oro" : ""}"${es}>${figura}<div class="vn-lleva" style="left:${pc((L - ancho) / 2 + x)};top:${pc(L - alto + y)};width:${pc(lado)}">${o.cosa}</div></div>`;
}

/** La cara sola, para el botón de la cuenta y los renglones de una lista. */
export function carita(de: Clave | null): HTMLElement {
  const cara = document.createElement("span");
  cara.className = "vn-cara";
  cara.setAttribute("aria-hidden", "true");
  ponerPersona(cara, de, { lado: 48 });
  return cara;
}

/** Cambia por su muñeco a cada persona de cuerpo entero que haya en `donde`, cuando se la ve. `ya`: dura un momento y no espera turno. */
export function ponerMunecos(donde: ParentNode, ya = false): void {
  const cambiar = (p: HTMLElement): void =>
    ponerEntero(p, (p.dataset.vnDe ?? null) as Clave | null, { pose: p.classList.contains("vn-alza") ? "gana" : "saluda", lado: p.clientHeight || 200, oro: p.classList.contains("vn-oro"), ya });
  const gente = donde.querySelectorAll<HTMLElement>("[data-vn-de]");
  if (ya || typeof IntersectionObserver !== "function") return gente.forEach(cambiar);
  // Mis sorteos puede tener cientos de tarjetas: se hace a quien se está por ver.
  const ojo = new IntersectionObserver((van) => {
    for (const { isIntersecting, target } of van) if (isIntersecting) {
      ojo.unobserve(target);
      cambiar(target as HTMLElement);
    }
  }, { rootMargin: "200px" });
  gente.forEach((p) => ojo.observe(p));
}
