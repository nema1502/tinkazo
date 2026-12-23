import "../../premios-vivos/premios-vivos.css";
import "./ventanas.css";
import "./contenido.css";
import { onLangChange, t } from "../../i18n";
import { clave, type Clave } from "../../personajes/clave";
import { premioSvg } from "../../premios-vivos/svg";
import { quienEsQuien } from "../../quien-es-quien";
import { alSalirDelMomento } from "../al-salir-del-momento";
import { sorteosQueQuedan } from "../momentos/lo-que-queda";
import { alguien, carita, llaveSvg, PERSONA_NUEVA } from "./dibujos";
import { oirLosToques, ponerLaCaraDeMisSorteos, ultimoToque } from "./enganche";
import { CARA_DE_MIS_SORTEOS } from "./mis-sorteos";
import { saludar } from "./saludo";

/**
 * Las ventanas de la herramienta con la cara nueva (#773): entrar, preparar el aparato, tu cuenta, traer la lista, el modo, el logo, las
 * bases, sumar sorteos y los avisos. Todas son la misma: papel de día y noche de noche, suben desde abajo en el celular y van al costado
 * en la compu, con su equis siempre en el mismo lugar (`ventanas.css`).
 *
 * Se viste lo que ya existe: cada ventana la arma y la maneja quien la armaba, con sus palabras, su foco y sus botones. Acá solo se le
 * pone la marca de la que cuelgan los estilos y, adentro, el dibujo de quien está usando la herramienta. Sin la pantalla del mundo ni el
 * sitio nuevo nadie baja este archivo, y las ventanas son las de siempre.
 */

export interface Cuenta {
  address: string;
  name?: string;
}

export interface OpcionesDeVestir {
  /** Quién está adentro. */
  cuenta: () => Cuenta | null;
  /** Si la persona está sellando o sorteando: ahí no cambia nada de lo que tiene a la vista. */
  enElMomento: () => boolean;
  /** Si el toque en la equis lo hizo la persona, como en los demás botones de esas pantallas. Por defecto, `isTrusted`. */
  confiar?: (e: Event) => boolean;
}

let cuenta: () => Cuenta | null = () => null;
let confiar: (e: Event) => boolean = (e) => e.isTrusted;

/** De quién es la figura: de su nombre, y si la cuenta no trae uno, de su dirección. */
const quien = (): Clave | null => {
  const c = cuenta();
  return c ? clave(c.name?.trim() || c.address) : null;
};
const yo = (cosa?: string): string => alguien(quien() ?? PERSONA_NUEVA, cosa === undefined ? {} : { cosa });

/** Lo que muestra cada ventana arriba de lo que dice. Sin nada, la ventana es solo lo que dice. */
type Escena = readonly [nombre: string, dibujo: () => string];

const delTitulo = (card: Element, claveDelTexto: string): boolean => card.querySelector(".dlg-h")?.textContent === t(claveDelTexto);

export function escenaDe(card: Element): Escena | null {
  const tiene = (q: string): boolean => card.querySelector(q) !== null;
  if (card.matches(".login")) return ["entrar", () => alguien(PERSONA_NUEVA)];
  if (tiene(".in-ventana .login-terminos")) return ["entrar", () => alguien(PERSONA_NUEVA)];
  if (tiene(".in-otra")) return ["llave", () => yo(llaveSvg())];
  if (tiene(".in-google")) return ["cuenta", () => yo()];
  if (tiene(".in-ventana")) return ["aparato", () => alguien(PERSONA_NUEVA, { cosa: premioSvg("celular") })];
  if (tiene(".in-cuenta") || tiene(".acct-face")) return ["cuenta", () => yo()];
  if (card.matches(".dlg-saldo, .dlg-mandar")) return ["plata", () => premioSvg("usdc")];
  if (delTitulo(card, "canjeTitle") || delTitulo(card, "altaTengoCupon")) return ["cupon", () => yo(premioSvg("vale"))];
  if (delTitulo(card, "cupoOfSumar")) return ["sumar", () => yo(premioSvg("sorpresa"))];
  if (delTitulo(card, "firstOfficialTitle") || delTitulo(card, "cupoOfCeroTitulo")) return ["cuenta", () => yo()];
  return null;
}

/** Pone el dibujo donde va, una sola vez: si la ventana se vuelve a pintar, vuelve a ponerlo. */
function ponerEscena(donde: Element, antesDe: Element | null, escena: Escena): void {
  const [nombre, dibujo] = escena;
  const puesta = [...donde.children].find((x) => x.classList.contains("vn-escena"));
  if (puesta instanceof HTMLElement && puesta.dataset.vn === nombre) return;
  const caja = document.createElement("div");
  caja.className = "vn-escena";
  caja.dataset.vn = nombre;
  caja.setAttribute("aria-hidden", "true");
  caja.innerHTML = dibujo();
  if (puesta) puesta.replaceWith(caja);
  else donde.insertBefore(caja, antesDe);
}

/** Cuántos sorteos le quedan, a la vista en Tu cuenta cuando se sabe. Si cambia con la ventana abierta, cambia acá también. */
function ponerLoQueQueda(card: Element): void {
  const quedan = sorteosQueQuedan(), escena = card.querySelector(".vn-escena"), puesta = card.querySelector(".vn-quedan");
  if (!escena) return;
  if (quedan === null || quedan < 1) return puesta?.remove();
  const dice = quedan === 1 ? t("momQueda1") : t("momTeQuedan").replace("{n}", String(quedan));
  if (puesta) {
    if (puesta.textContent !== dice) puesta.textContent = dice;
    return;
  }
  const linea = document.createElement("p");
  linea.className = "vn-quedan";
  linea.textContent = dice;
  escena.after(linea);
}

/**
 * Las caras de una lista: la figura de cada persona en el lugar de su dibujo de antes. Con la pantalla del mundo ya vienen con la suya
 * (`../cara-de-persona.ts`), que sale de la lista entera, y acá no queda ninguna por poner.
 */
function ponerCaras(donde: ParentNode, dibujos: string, nombreDe: (img: Element) => string): void {
  const faltan = [...donde.querySelectorAll(dibujos)];
  if (!faltan.length) return;
  const nombres = faltan.map(nombreDe), gente = quienEsQuien(nombres);
  faltan.forEach((img, i) => img.replaceWith(carita(gente.clave(nombres[i] ?? ""))));
}

function vestirTarjeta(card: HTMLElement): void {
  const escena = escenaDe(card);
  if (escena) {
    // Adentro del cuerpo, que es lo que se recorre: en un celular chico el dibujo no le saca el lugar a lo que hay que tocar.
    const cuerpo = card.querySelector(":scope > :is(.acct-body, .login-body)");
    if (cuerpo) ponerEscena(cuerpo, cuerpo.firstElementChild, escena);
    if (escena[0] === "cuenta" && card.querySelector(".in-cuenta, .acct-face")) ponerLoQueQueda(card);
  }
  // La hoja del modo cierra con un botón de texto al final: acá es la equis de todas, primera también para el teclado, y el lector sigue
  // oyendo Cerrar.
  const cierra = card.matches(".modo-card") && !card.querySelector(":scope > .vn-x") ? card.lastElementChild : null;
  if (cierra instanceof HTMLElement) {
    cierra.classList.add("vn-x");
    cierra.dataset.ico = "cerrar";
    const conFoco = document.activeElement === cierra;
    card.prepend(cierra);
    if (conFoco) cierra.focus({ preventScroll: true });
  }
  if (card.matches(".importer")) ponerCaras(card, ".imp-rows img", (img) => img.parentElement?.querySelector(".n")?.textContent ?? "");
}

/** Lo que tu personaje hace en cada paso de preparar el aparato: con la llave en alto, esperándola, o sin ella si algo no salió. */
function escenaDelAparato(raiz: HTMLElement): Escena {
  const p = raiz.dataset.pantalla ?? "";
  if (/^(?:P0a|buscar|buscar-ayuda)$/.test(p)) return ["cuenta", () => yo()];
  if (/^F|^fallo|ayuda|sin-conexion/.test(p)) return ["no-salio", () => alguien(quien() ?? PERSONA_NUEVA, { cosa: llaveSvg(), momento: { sube: 1, cara: "sorpresa" } })];
  return [/^P2$/.test(p) ? "esperando" : "llave", () => yo(llaveSvg())];
}

/** Lo que oye el lector en la equis: Volver donde ocupa el lugar de ese botón, y Cerrar en las demás. */
const diceLaEquis = (x: Element): string => t(x.closest(".cuenta-lista") ? "clVolver" : "salaCerrar");

/**
 * La equis de las pantallas que se cierran con Escape y no la traían. Hace lo mismo que Escape y que Volver: lo decide quien armó la
 * pantalla. El paso de la cuenta no siempre se puede dejar a medias: ahí la equis está solo cuando está Volver, y nunca hay un botón que
 * no hace nada.
 */
function ponerEquis(raiz: HTMLElement): void {
  const puede = raiz.matches(".ll-aparato") || raiz.querySelector<HTMLElement>(".cl-volver")?.hidden === false;
  const puesta = raiz.querySelector<HTMLElement>(".vn-x");
  if (puesta) {
    if (puesta.hidden === puede) puesta.hidden = !puede;
    return;
  }
  const x = document.createElement("button");
  x.hidden = !puede;
  x.type = "button";
  x.className = "vn-x";
  x.dataset.ico = "cerrar";
  x.addEventListener("click", (e) => {
    if (confiar(e)) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  raiz.querySelector(".cl-barra")?.append(x);
  x.setAttribute("aria-label", diceLaEquis(x));
}

function vestirPantalla(raiz: HTMLElement): void {
  const contenido = raiz.querySelector(".cl-contenido");
  if (contenido) ponerEscena(contenido, contenido.firstElementChild, raiz.matches(".ll-aparato") ? escenaDelAparato(raiz) : ["cuenta", () => yo()]);
  ponerEquis(raiz);
}

function vestir(v: HTMLElement): void {
  if (v.matches(".cuenta-lista")) return vestirPantalla(v);
  if (v.matches(".momento-varias")) return ponerCaras(v, ".columna-dibujo", (dibujo) => dibujo.parentElement?.textContent?.trim() ?? "");
  const card = v.querySelector<HTMLElement>(":scope > .modal-card");
  if (card) vestirTarjeta(card);
}

/** Tu personaje en el botón de la cuenta, en el lugar de la foto o de la letra. */
function vestirElBoton(caja: Element): void {
  const cara = caja.querySelector(".cuenta-chip.dentro .cc-cara");
  if (!cara || cara.querySelector(".vn-cara")) return;
  const de = quien();
  if (!de) return;
  cara.prepend(carita(de));
}

const VENTANAS = ".modal-back, .cuenta-lista, .momento-varias[open]";
/** Si la ventana de entrar se abrió desde la tecla de sortear: ahí sigue lo suyo, sin saludo. */
let desdeLaTecla = false;
const LA_TECLA = "#tecla, #btn-freeze, #siguiente";

/** De día o de noche: el tema elegido en la página, o el del aparato. Los estilos cuelgan de esta marca. */
function ponerElTema(): void {
  const elegido = document.documentElement.dataset.theme;
  const noche = elegido === "dark" || (elegido !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.dataset.ventanas = noche ? "noche" : "dia";
}

let dejar: (() => void) | null = null;
let conIdioma = false;
/** La equis habla en el idioma de la página. Un solo oyente: `onLangChange` no tiene cómo sacarlo. */
function oirElIdioma(): void {
  if (conIdioma) return;
  conIdioma = true;
  onLangChange(() => { for (const x of document.querySelectorAll(".vn-x")) x.setAttribute("aria-label", diceLaEquis(x)); });
}

/**
 * Se llama una vez, al arrancar la página con la cara nueva. Devuelve cómo dejar de vestir. Si esto llegó tarde y la persona ya tocó
 * Sellar, la ventana que tiene abierta (el desbloqueo de su llave) no cambia de aspecto en el medio: la cara nueva espera a que se cierre.
 */
export function vestirVentanas(op: OpcionesDeVestir): () => void {
  dejar?.();
  const alMedio = (): boolean => op.enElMomento() && document.querySelector(VENTANAS) !== null;
  if (!alMedio()) return empezar(op);
  const yaNo = alSalirDelMomento(alMedio, () => void empezar(op));
  dejar = () => {
    yaNo();
    dejar = null;
  };
  return () => dejar?.();
}

function empezar(op: OpcionesDeVestir): () => void {
  cuenta = op.cuenta;
  confiar = op.confiar ?? ((e) => e.isTrusted);
  desdeLaTecla = false;
  const fuera = new AbortController(), { signal } = fuera;
  const miran = new Map<Element, MutationObserver>();
  const mirar = (v: HTMLElement): void => {
    if (miran.has(v)) return;
    if (v.querySelector(".in-ventana, .login")) desdeLaTecla = ultimoToque()?.closest(LA_TECLA) != null;
    vestir(v);
    const mo = new MutationObserver(() => vestir(v));
    mo.observe(v, { childList: true, subtree: true, attributeFilter: ["data-pantalla", "hidden"] });
    miran.set(v, mo);
  };
  const repasar = (): void => {
    for (const [v, mo] of miran) if (!v.isConnected) {
      mo.disconnect();
      miran.delete(v);
    }
    for (const v of document.querySelectorAll<HTMLElement>(VENTANAS)) mirar(v);
  };
  const enElCuerpo = new MutationObserver(repasar);
  enElCuerpo.observe(document.body, { childList: true });
  const caja = document.getElementById("wallet-box"), enElBoton = new MutationObserver(() => caja && vestirElBoton(caja));
  if (caja) enElBoton.observe(caja, { childList: true, subtree: true });
  const enElTema = new MutationObserver(ponerElTema);
  enElTema.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", ponerElTema, { signal });
  oirLosToques();
  // La de las participaciones vive en la página y se abre con un toque: no entra nada nuevo al cuerpo que avise.
  document.addEventListener("click", () => void setTimeout(repasar), { capture: true, signal });
  document.addEventListener("tinkazo:entro", () => {
    const c = cuenta();
    if (c && !desdeLaTecla) void saludar(c.name?.trim() ?? "", quien());
    desdeLaTecla = false;
  }, { signal });
  oirElIdioma();
  // La lista que ya está a la vista no se vuelve a pintar en el momento del sorteo: toma la cara nueva cuando termina.
  let yaNoPintar = (): void => undefined;
  ponerLaCaraDeMisSorteos(CARA_DE_MIS_SORTEOS, (pintar) => {
    if (op.enElMomento()) yaNoPintar = alSalirDelMomento(op.enElMomento, pintar);
    else pintar();
  });
  ponerElTema();
  repasar();
  if (caja) vestirElBoton(caja);
  dejar = () => {
    fuera.abort();
    yaNoPintar();
    for (const mo of [enElCuerpo, enElBoton, enElTema, ...miran.values()]) mo.disconnect();
    ponerLaCaraDeMisSorteos(null);
    delete document.body.dataset.ventanas;
    dejar = null;
  };
  return dejar;
}
