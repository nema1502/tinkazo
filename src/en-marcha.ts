import "./en-marcha.css";
import { aLaVista, alGastarse, plazoALaVista } from "./a-la-vista";
import { onLangChange, texto as t } from "./idioma";

/**
 * Lo que la página muestra hasta que se sabe quién ganó (docs/ux.md, principio 12): el telón con la gente del sorteo mientras el show llega,
 * El show sigue si se lo cerró antes, y cómo pedirlo de nuevo si no pudo llegar. Acá nunca se escribe quién ganó: eso lo pinta la página cuando corona.
 */

/** El telón nace puesto en la página (`sitio/paginas/comprobar.ts`), así se ve desde el primer cuadro. Con la cara de antes no hay. */
let telon: HTMLElement | null = null;
const elTelon = (): HTMLElement | null => (telon ??= document.getElementById("s-telon"));

/** Se va el telón. No se tira: puede hacer falta para la cuenta. */
export function sacarElTelon(): void {
  elTelon()?.remove();
}
/** Vuelve a tapar: quien esperaba en la página y despertó el teléfono con el show en marcha no lo ve ponerse al día. */
export function ponerElTelon(): void {
  const capa = elTelon();
  if (capa && !capa.isConnected) document.body.append(capa);
}

/** Lo más que el telón tapa la página mientras se comprueba. Pasado esto queda la página, que sigue mirando. */
const TELON_MS = 15_000;
let tope: ReturnType<typeof setTimeout> | undefined;
/** El telón ya es de este código, y no de la hoja, que lo saca sola si nada corre. Si ya lo sacó, a quien está mirando la página no se la vuelve a tapar. */
export function cuidarElTelon(): void {
  const capa = elTelon(), yaSeFue = !!capa && getComputedStyle(capa).visibility === "hidden";
  capa?.setAttribute("data-vivo", "");
  if (yaSeFue) return sacarElTelon();
  tope = setTimeout(sacarElTelon, TELON_MS);
}
/** La comprobación terminó: lo que sigue decide cuándo se va. */
export const soltarElTope = (): void => clearTimeout(tope);

/** Pasado esto el telón cambia lo que dice: se nota que algo sigue llegando. */
const TARDA_MS = 8000;
/** Ya se comprobó y este sorteo se festeja: recién ahí el telón lo promete. Antes, las luces y la gente, sin frase. */
export function prometerElShow(): void {
  const capa = elTelon(), dice = capa?.querySelector("p");
  capa?.setAttribute("data-promete", "");
  setTimeout(() => {
    if (dice?.dataset.i === "vYaEmpieza") decirEnElTelon(dice, "cortinaNumero");
  }, TARDA_MS);
}
/** Este sorteo no tiene show: el telón se va, y la página no muestra a nadie esperándolo. */
export function noHayShow(): void {
  sacarElTelon();
  document.body.classList.add("s-sin-show");
}
/** La persona eligió ver uno que no lo mostraba solo: vuelve el telón, con su gente. */
export function alFinalHayShow(): void {
  document.body.classList.remove("s-sin-show");
  ponerElTelon();
}

/** Lo que este sorteo tiene que decir todo el tiempo (`sin-guardar.ts`), con la línea que lo explica. */
let queEs: { readonly clave: string; readonly linea?: string } | null = null;
const conSuTexto = (que: string, clave: string): HTMLElement => {
  const e = document.createElement(que);
  e.dataset.i = clave;
  e.textContent = t(clave);
  return e;
};
/**
 * El rótulo de un sorteo de prueba, de un ejemplo o de uno que no se puede comprobar, puesto desde antes del show: va en el telón, en el mismo
 * lugar donde después lo lleva el show (`ui/reproducir-show.ts`), y en la página mientras el show sigue en chico.
 */
export function decirQueEs(clave: string, linea?: string): void {
  queEs = { clave, ...(linea ? { linea } : {}) };
  const capa = elTelon();
  if (!capa) return;
  capa.querySelector(".s-que-es")?.remove();
  const caja = document.createElement("div");
  caja.className = "s-que-es";
  caja.append(conSuTexto("span", clave), ...(linea ? [conSuTexto("em", linea)] : []));
  // Al final: las luces del telón se reconocen por ser lo primero.
  capa.append(caja);
}
function decirEnElTelon(dice: HTMLElement, clave: string): void {
  dice.dataset.i = clave;
  dice.textContent = t(clave);
}

/** Lo que tarda en leerse una frase con calma. */
export const SE_LEE_MS = 4000;
/** Lo que hay que saber antes de ver quién ganó. Queda en el telón hasta que el show abre. Si el telón ya se fue, lo dice el cartel solo. */
export async function decirAntes(clave: string): Promise<void> {
  const capa = elTelon(), dice = capa?.querySelector("p");
  if (capa && dice) {
    capa.dataset.avisa = "";
    decirEnElTelon(dice, clave);
  }
  await alGastarse(plazoALaVista(SE_LEE_MS));
}

/** El show se achicó: la página dice que sigue, con una sola tecla para volver, y devuelve el lugar donde se ve. */
export const decirQueSigue = (volver: () => void): HTMLElement => ponerElCartel("vShowSigue", "vShowVolver", volver);
/**
 * El show no llegó. Quién ganó no se dice: queda su gente, y una tecla para pedirlo de nuevo. Con `verQuien`, que es para cuando ya falló
 * dos veces seguidas, quedan además a la vista las comprobaciones, sin nombrar a nadie, y otra tecla más chica: quien no puede ver el show
 * elige enterarse sin él.
 */
export function decirQueNoLlego(otraVez: () => void, verQuien?: () => void): void {
  ponerElCartel("vShowNoLlego", "vShowOtraVez", otraVez, "s-hueco s-sin-marco", verQuien);
  document.body.classList.toggle("s-con-salida", !!verQuien);
}

/** El sorteo cuyo show no llegó la última vez, en esta pestaña. */
const FALLO = "tinkazo.sin-show";
/** Anota que el show de este sorteo no llegó. Devuelve si ya le había pasado la vez anterior. Sin dónde anotarlo no se puede saber, y nadie queda sin salida. */
export function fallaronDosSeguidas(sorteo: string): boolean {
  try {
    const van = sessionStorage.getItem(FALLO) === sorteo;
    sessionStorage.setItem(FALLO, sorteo);
    return van;
  } catch {
    return true;
  }
}
/** El show llegó: la cuenta empieza de nuevo. */
export function elShowLlego(): void {
  try {
    sessionStorage.removeItem(FALLO);
  } catch { /* no había nada anotado */ }
}

/** El sorteo cuyo show se pidió y todavía no terminó, en esta pestaña. */
const INTENTO = "tinkazo.show-pedido";
/** El de esta página: cuál es, cuándo se pidió y cuándo se vio avanzar a su juego por última vez. */
let pedido: { readonly sorteo: string; desde: number; avanzo: number } | null = null;
/** Mientras el juego anda, avisa cada segundo que avanzó (`ui/reproducir-show.ts`). Con más que esto callado, se trabó. */
const SE_TRABO_MS = 3000;
function anotarlo(): void {
  try {
    if (pedido) sessionStorage.setItem(INTENTO, pedido.sorteo);
  } catch { /* sin dónde anotarlo, `fallaronDosSeguidas` ya deja salir */ }
}
function borrarlo(): void {
  try {
    sessionStorage.removeItem(INTENTO);
  } catch { /* no había nada anotado */ }
}
/**
 * La persona recarga o se va a otra aplicación con el show andando: el juego dibujando, su tarjeta a la vista, o todavía en el rato en que es
 * normal esperarlo. Eso no es un show que falló. Si el navegador no pudo con él, la página muere sin avisar: esto no corre, y queda anotado.
 */
function alIrse(): void {
  if (!pedido) return;
  const ahora = performance.now(), seVe = ahora - pedido.avanzo < SE_TRABO_MS;
  // Se lo estaba viendo: ese llegó.
  if (seVe) elShowLlego();
  if (seVe || document.querySelector(".game-card") || ahora - pedido.desde < TELON_MS) borrarlo();
}
addEventListener("pagehide", alIrse);
// Con la pestaña tapada el teléfono puede matarla para hacer lugar, y tampoco es del show. Al volver se lo sigue mirando, desde cero.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return alIrse();
  if (pedido) pedido.desde = performance.now();
  anotarlo();
});

/** Se está por pedir el show. Queda anotado hasta que termine: si la página se va sin él, es uno que falló. */
export function pideElShow(sorteo: string): void {
  pedido = { sorteo, desde: pedido?.desde ?? performance.now(), avanzo: -Infinity };
  anotarlo();
}
/** Su juego avanza. */
export function yaDibuja(): void {
  if (pedido) pedido.avanzo = performance.now();
}
/** Terminó, o la página misma va a decir que no llegó. */
export function yaNoLoPide(): void {
  pedido = null;
  borrarlo();
}
/** El show de este sorteo se pidió la vez anterior y la página se fue sin él: es uno que falló. Devuelve si con ese ya van dos seguidos. */
export function quedoAMedias(sorteo: string): boolean {
  try {
    if (sessionStorage.getItem(INTENTO) !== sorteo) return false;
  } catch {
    return false;
  }
  yaNoLoPide();
  return fallaronDosSeguidas(sorteo);
}

/**
 * Lo que espera el número no bajó. La espera queda como estaba, con su hora y su lista, y suma un botón chico para pedir la página de nuevo:
 * lo principal sigue siendo esperar.
 * Devuelve cómo sacarla.
 */
export function ofrecerOtraVez(otraVez: () => void): () => void {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.id = "v-otra-vez";
  boton.className = document.querySelector("main .s-fiesta") ? "s-boton" : "ghost";
  boton.dataset.i = "vEsperaOtraVez";
  boton.textContent = t("vEsperaOtraVez");
  boton.addEventListener("click", otraVez);
  document.getElementById("verdict")?.append(boton);
  return () => boton.remove();
}

function ponerElCartel(dice: string, tecla: string, alTocar: () => void, clase = "s-hueco", verQuien?: () => void): HTMLElement {
  const cartel = document.getElementById("verdict"), titulo = document.getElementById("verdict-title"), nueva = !!document.querySelector("main .s-fiesta");
  sacarElTelon();
  dejarDeDecirlo();
  const boton = document.createElement("button"), hueco = document.createElement("div"), otra = verQuien ? document.createElement("button") : null;
  boton.type = "button";
  boton.id = "v-volver";
  boton.className = nueva ? "s-tecla" : "primary cta";
  hueco.className = clase;
  // El foco salta a la tecla: con esto el lector de pantalla dice también qué pasó.
  boton.setAttribute("aria-describedby", "verdict-title");
  // Tocarlo es lo mismo que la tecla, que es la que se lee y se alcanza con el teclado.
  hueco.setAttribute("aria-hidden", "true");
  for (const e of [boton, hueco]) e.addEventListener("click", alTocar);
  if (otra && verQuien) {
    otra.type = "button";
    otra.id = "v-ver-quien";
    otra.className = nueva ? "s-boton" : "ghost";
    otra.addEventListener("click", verQuien);
  }
  hueco.style.setProperty("--vista", String(innerWidth / Math.max(1, innerHeight)));
  // Entre un juego y el que sigue el lugar no queda vacío: está la gente de la espera. La del telón no: al sacarlo se dejó de dibujar, y a
  // quien no había llegado le quedaba la sombra.
  const publico = document.querySelector(".s-cara-gente > .s-publico");
  if (publico) hueco.append(publico);
  if (cartel) cartel.className = "verdict working";
  if (titulo) delete titulo.dataset.i;
  decirlo = () => {
    if (titulo) titulo.textContent = t(dice);
    boton.textContent = t(tecla);
    if (otra) otra.textContent = t("vShowVerQuien");
  };
  decirlo();
  document.body.classList.add("s-en-marcha");
  if (queEs && titulo) {
    const rotulo = conSuTexto("p", queEs.clave);
    rotulo.className = "s-que-es";
    titulo.before(rotulo);
  }
  cartel?.append(boton, ...(otra ? [otra] : []));
  const donde = document.querySelector(".s-quien");
  if (donde) donde.prepend(hueco);
  else cartel?.after(hueco);
  boton.focus({ preventScroll: true });
  return hueco;
}
let decirlo: (() => void) | null = null;
onLangChange(() => decirlo?.());

/** Volvió a la pantalla entera, o ya terminó. Devuelve si se lo estaba diciendo. */
export function dejarDeDecirlo(): boolean {
  const estaba = decirlo !== null;
  decirlo = null;
  document.body.classList.remove("s-en-marcha", "s-con-salida");
  const publico = document.querySelector(".s-hueco > .s-publico");
  if (publico) document.querySelector(".s-cara-gente")?.append(publico);
  document.querySelectorAll("#v-volver, #v-ver-quien, .s-hueco, .verdict > .s-que-es").forEach((e) => e.remove());
  return estaba;
}

/** Quién ganó acaba de salir en la página, sin que nadie tocara nada: el lector de pantalla y el teclado siguen desde ahí. */
export function llevarAQuienGano(): void {
  const quien = document.getElementById("v-winners");
  quien?.setAttribute("tabindex", "-1");
  quien?.focus({ preventScroll: true });
  // Al recargar, el navegador vuelve a donde estaba la página: el festejo se ve desde arriba.
  scrollTo({ top: 0, behavior: "instant" });
  quien?.scrollIntoView({ block: "nearest" });
}

/** Ningún juego puede con este sorteo, o la persona eligió saberlo sin el show: tres, dos, uno, y quién ganó sale en la página con su festejo. */
export async function contarParaAtras(): Promise<void> {
  await aLaVista();
  const capa = elTelon(), numero = capa?.querySelector("#s-telon-n") ?? document.getElementById("verdict-title");
  ponerElTelon();
  if (capa) capa.dataset.cuenta = "";
  for (const n of ["3", "2", "1"]) {
    if (numero) numero.textContent = n;
    await new Promise((ya) => setTimeout(ya, 1000));
  }
  if (capa) delete capa.dataset.cuenta;
  sacarElTelon();
}
