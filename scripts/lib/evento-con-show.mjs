import { sleep } from "./browser.mjs";

/**
 * El camino de todos en la página de un evento (docs/ux.md, Un enlace para todo el evento), sin `?instant=1`: el show del
 * primero que falta ver arranca solo, cerrarlo no dice quién ganó, y al verlo hasta el final queda en su tarjeta. Los demás controles abren
 * la página quieta, así que un show que no llega en el sitio armado pasaría sin que nadie lo vea.
 */

/** Con esto cortado el show no baja, y la página queda quieta: así la encuentra quien no vio ninguno. */
export const LO_QUE_MUESTRA_EL_SHOW = "*/assets/reproducir-show-*.js";

/** Uno que sigue en chico adentro de su tarjeta no tapa la página. */
const LIBRE = `(document.body.dataset.repitiendo === undefined || document.body.dataset.showChico !== undefined)`;
const TAPADA = `!${LIBRE} && document.querySelector(".rep-x")`;
const CORONO = `document.getElementById("race-canvas")?.dataset.corona !== undefined`;
const DICE = `document.title + document.querySelector("main").textContent`;
const LLEGA_MS = 60_000;

/** Cierra el show que arrancó solo. Devuelve qué estuvo mal, o nada. */
export async function cerrarElQueArrancoSolo(page) {
  if (!(await page.waitFor(TAPADA, LLEGA_MS)).ok) return "el show no arrancó solo";
  await page.eval(`document.querySelector(".rep-x").click()`);
  return (await page.waitFor(LIBRE, LLEGA_MS)).ok ? "" : "el show no se cerró";
}

/** Con Saltar llega enseguida al final. La tarjeta de cómo se juega y el juego tienen cada uno el suyo. Devuelve si llegó. */
async function saltarHastaQueCorone(page) {
  for (let hasta = Date.now() + 2 * LLEGA_MS; Date.now() < hasta && !(await page.eval(CORONO)); await sleep(1000)) {
    await page.eval(`[...document.querySelectorAll(".game-card button, #st-skip")].find((b) => b.checkVisibility() && /^(Saltar|Skip)/.test(b.textContent.trim()))?.click()`);
  }
  return page.eval(CORONO);
}

/** Todo lo que la página dice, también adentro de los atributos, y la lista. Lo único que no cuenta son los textos del armado. */
const LO_QUE_DICE = `(() => { const copia = document.body.cloneNode(true); for (const e of copia.querySelectorAll("script")) e.remove(); return document.title + copia.innerHTML; })()`;
const SU_ROTULO = `document.querySelector(".rep-arriba .st-repeticion")?.textContent ?? ""`;

/**
 * Comprobar un sorteo de antes que no quedó guardado (docs/ux.md, principio 12). Lo primero que dice es que no se puede comprobar, sin show y sin
 * nombrar a nadie. Con Ver igual corre su show, con el aviso puesto en el primer cuadro y en el último, y recién ahí sale quién ganó.
 */
export async function verIgualUnoSinGuardar(page, ganan) {
  const AVISO = "No se puede comprobar", TITULO = "Este sorteo no se puede comprobar", mal = [], titulo = () => page.eval(`document.getElementById("verdict-title")?.textContent ?? ""`);
  if (!(await page.waitFor(`document.getElementById("v-ver-igual")`, LLEGA_MS)).ok) return ["no ofrece Ver igual"];
  // Lo que arrancara solo ya habría arrancado.
  await sleep(3000);
  const dice = await page.eval(LO_QUE_DICE);
  if (ganan.some((n) => dice.includes(n))) mal.push("nombra a quien ganó antes de tocar nada");
  if (await page.eval(`!!document.querySelector(".rep-arriba, #s-telon, .winner-name")`)) mal.push("arrancó un show sin que nadie lo pida");
  if ((await titulo()) !== TITULO) mal.push(`lo primero que dice es «${await titulo()}»`);
  await page.eval(`document.getElementById("v-ver-igual").click()`);
  if (!(await page.waitFor(TAPADA, LLEGA_MS)).ok) return [...mal, "al tocar Ver igual no se abre el show"];
  if ((await page.eval(SU_ROTULO)) !== AVISO) mal.push("el show empieza sin el aviso");
  if (!(await saltarHastaQueCorone(page))) return [...mal, "el show no llegó a quien ganó"];
  if ((await page.eval(SU_ROTULO)) !== AVISO) mal.push("al coronar el aviso no está");
  await page.eval(`document.querySelector(".rep-x")?.click()`);
  if (!(await page.waitFor(`${LIBRE} && document.querySelector(".winner-name")`, LLEGA_MS)).ok) return [...mal, "al terminar el show no sale quién ganó"];
  const quien = await page.eval(`[...document.querySelectorAll(".winner-name")].map((x) => x.textContent).join(", ")`);
  if (quien !== ganan.join(", ")) mal.push(`dice que ganó ${quien}`);
  if ((await titulo()) !== TITULO || (await page.eval(`document.querySelector("#v-winners .sin-sello")?.textContent ?? ""`)) !== AVISO) mal.push("con quien ganó a la vista, el aviso no está");
  return mal;
}

/** Todo el camino, con un evento de un solo sorteo. Devuelve lo que estuvo mal. `ganan`: quienes salen, que no se pueden nombrar antes. */
export async function verUnEventoConSuShow(page, ganan) {
  const mal = [], nombra = async (cuando) => {
    const dice = await page.eval(DICE);
    if (ganan.some((n) => dice.includes(n))) mal.push(`nombra a quien ganó ${cuando}`);
  };
  const arranque = await cerrarElQueArrancoSolo(page);
  if (arranque) return [arranque];
  if (!(await page.waitFor(`document.querySelector("#ev-lista [data-ver]:not([aria-busy])")`, LLEGA_MS)).ok) return ["al cerrarlo no ofrece el show"];
  await nombra("con el show cerrado a la mitad");
  await page.eval(`document.querySelector("#ev-lista [data-ver]").click()`);
  if (!(await page.waitFor(TAPADA, LLEGA_MS)).ok) return [...mal, "al tocar Ver el show no se abre"];
  await nombra("con el show en marcha");
  if (!(await saltarHastaQueCorone(page))) return [...mal, "el show no llegó a quien ganó"];
  await page.eval(`document.querySelector(".rep-x")?.click()`);
  if (!(await page.waitFor(`${LIBRE} && document.querySelector("#ev-lista .ev-gana b")`, LLEGA_MS)).ok) return [...mal, "al terminar el show su tarjeta no dice quién ganó"];
  const dice = await page.eval(`document.querySelector("#ev-lista .ev-gana").textContent`);
  if (!ganan.every((n) => dice.includes(n))) mal.push(`dice que ganó ${dice}`);
  return mal;
}
