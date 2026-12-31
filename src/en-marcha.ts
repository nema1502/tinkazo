import "./en-marcha.css";
import { aLaVista } from "./a-la-vista";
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
/** El telón ya es de este código, y no de la hoja, que lo saca sola si nada corre. */
export function cuidarElTelon(): void {
  elTelon()?.setAttribute("data-vivo", "");
  tope = setTimeout(sacarElTelon, TELON_MS);
}
/** La comprobación terminó: lo que sigue decide cuándo se va. */
export const soltarElTope = (): void => clearTimeout(tope);

/** Pasado esto el telón cambia lo que dice: se nota que algo sigue llegando. */
const TARDA_MS = 8000;
/** El enlace trae un sorteo que se festeja: recién ahí el telón lo promete. */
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
  await aLaVista();
  await new Promise((ya) => setTimeout(ya, SE_LEE_MS));
}

/** El show se achicó: la página dice que sigue, con una sola tecla para volver, y devuelve el lugar donde se ve. */
export const decirQueSigue = (volver: () => void): HTMLElement => ponerElCartel("vShowSigue", "vShowVolver", volver);
/** El show no llegó. Quién ganó no se dice: queda su gente, y una sola tecla para pedirlo de nuevo. */
export const decirQueNoLlego = (otraVez: () => void): HTMLElement => ponerElCartel("vShowNoLlego", "vShowOtraVez", otraVez, "s-hueco s-sin-marco");

function ponerElCartel(dice: string, tecla: string, alTocar: () => void, clase = "s-hueco"): HTMLElement {
  const cartel = document.getElementById("verdict"), titulo = document.getElementById("verdict-title"), nueva = !!document.querySelector("main .s-fiesta");
  sacarElTelon();
  dejarDeDecirlo();
  const boton = document.createElement("button"), hueco = document.createElement("div");
  boton.type = "button";
  boton.id = "v-volver";
  boton.className = nueva ? "s-tecla" : "primary cta";
  hueco.className = clase;
  // El foco salta a la tecla: con esto el lector de pantalla dice también qué pasó.
  boton.setAttribute("aria-describedby", "verdict-title");
  // Tocarlo es lo mismo que la tecla, que es la que se lee y se alcanza con el teclado.
  hueco.setAttribute("aria-hidden", "true");
  for (const e of [boton, hueco]) e.addEventListener("click", alTocar);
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
  };
  decirlo();
  document.body.classList.add("s-en-marcha");
  cartel?.append(boton);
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
  document.body.classList.remove("s-en-marcha");
  const publico = document.querySelector(".s-hueco > .s-publico");
  if (publico) document.querySelector(".s-cara-gente")?.append(publico);
  document.querySelectorAll("#v-volver, .s-hueco").forEach((e) => e.remove());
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

/** Ningún juego puede con este sorteo: tres, dos, uno, y quién ganó sale en la página con su festejo. */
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
