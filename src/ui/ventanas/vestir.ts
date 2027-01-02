import "../../premios-vivos/premios-vivos.css";
import "./ventanas.css";
import "./contenido.css";
import { cargaOpcional } from "../../carga-opcional";
import { onLangChange, t } from "../../i18n";
import { clave, type Clave } from "../../personajes/clave";
import { premioSvg } from "../../premios-vivos/svg";
import { quienEsQuien } from "../../quien-es-quien";
import { alSalirDelMomento } from "../al-salir-del-momento";
import { laCuentaEstaTapada } from "../cuenta-tapada";
import { sorteosQueQuedan } from "../momentos/lo-que-queda";
import { prepararRetratos } from "../mundo/retratos";
import { alguien, carita, llaveSvg, PERSONA_NUEVA, ponerMunecos } from "./dibujos";
import { oirLosToques, ponerLaCaraDeMisSorteos, vieneDeLaTecla } from "./enganche";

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
  /** Se abrió Tu cuenta, o se volvió a pintar, ya con su dibujo: lo que la página le suma. */
  tuCuenta?: (card: Element) => void;
}

let cuenta: () => Cuenta | null = () => null;
let confiar: (e: Event) => boolean = (e) => e.isTrusted;
let tuCuenta: OpcionesDeVestir["tuCuenta"];

/** De quién es la figura: de su nombre, y si la cuenta no trae uno, de su dirección. La de quien ya salió en otra pestaña no se muestra (#718). */
const quien = (): Clave | null => {
  const c = laCuentaEstaTapada() ? null : cuenta();
  return c ? clave(c.name?.trim() || c.address) : null;
};
const yo = (cosa?: string): string => alguien(quien() ?? PERSONA_NUEVA, cosa === undefined ? {} : { cosa });

/** Lo que muestra cada ventana arriba de lo que dice. Sin nada, la ventana es solo lo que dice. */
type Escena = readonly [nombre: string, dibujo: () => string];

const delTitulo = (card: Element, claveDelTexto: string): boolean => card.querySelector(".dlg-h")?.textContent === t(claveDelTexto);

export function escenaDe(card: Element): Escena | null {
  const tiene = (q: string): boolean => card.querySelector(q) !== null;
  if (tiene(":scope > .fund") || delTitulo(card, "firstOfficialTitle") || delTitulo(card, "cupoOfCeroTitulo")) return ["cuenta", () => yo()];
  if (tiene(".in-otra")) return ["llave", () => yo(llaveSvg())];
  // Mis dólares y los aparatos, los dos pasos de adentro de Tu cuenta.
  if (tiene('.in-cuenta[data-vista="plata"]')) return ["plata", () => yo(premioSvg("usdc"))];
  if (tiene('.in-cuenta[data-vista="aparatos"]')) return ["llave", () => yo(llaveSvg())];
  // Tu cuenta: es la única donde el dibujo no se va del todo (ventanas.css).
  if (tiene(".in-cuenta") || tiene(".acct-face")) return ["yo", () => yo()];
  if (card.matches(".dlg-saldo, .dlg-mandar")) return ["plata", () => premioSvg("usdc")];
  if (delTitulo(card, "canjeTitle") || delTitulo(card, "altaTengoCupon")) return ["cupon", () => yo(premioSvg("vale"))];
  if (delTitulo(card, "cupoOfSumar")) return ["sumar", () => yo(premioSvg("sorpresa"))];
  return null;
}

/** El dibujo que ya salió en cada ventana: si se vuelve a pintar, tu personaje sigue ahí y no entra otra vez. */
const salio = new WeakMap<Element, string>();

/** Pone el dibujo donde va, una sola vez: si la ventana se vuelve a pintar, vuelve a ponerlo. */
function ponerEscena(ventana: Element, donde: Element, antesDe: Element | null, escena: Escena): void {
  const [nombre, dibujo] = escena;
  const puesta = [...donde.children].find((x) => x.classList.contains("vn-escena"));
  if (puesta instanceof HTMLElement && puesta.dataset.vn === nombre) return;
  const caja = document.createElement("div");
  caja.className = "vn-escena";
  caja.dataset.vn = nombre;
  if (salio.get(ventana) === nombre) caja.dataset.ya = "";
  salio.set(ventana, nombre);
  caja.setAttribute("aria-hidden", "true");
  caja.innerHTML = dibujo();
  if (puesta) puesta.replaceWith(caja);
  else donde.insertBefore(caja, antesDe);
  ponerMunecos(caja);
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

/** Por dónde iba lo que se recorre en cada ventana. */
const iba = new WeakMap<Element, { cuerpo: Element; y: number }>();
const CUERPO = ":scope > :is(.acct-body, .fund)";

/**
 * Tu cuenta se arma entera cada vez que se vuelve a pintar, y vuelve a donde iba cuando todavía no está el dibujo: con menos para recorrer,
 * lo que la persona estaba mirando se correría. Con el dibujo puesto, vuelve otra vez.
 */
function volverADondeIba(card: Element, cuerpo: Element): void {
  const antes = iba.get(card);
  if (!antes || antes.cuerpo === cuerpo) return;
  // Otra pantalla en la misma ventana, como cargar la cuenta después de Entrar: empieza arriba.
  if (antes.cuerpo.className !== cuerpo.className) return void iba.delete(card);
  iba.set(card, { cuerpo, y: antes.y });
  if (antes.y > 0) cuerpo.scrollTop = antes.y;
}

function vestirTarjeta(card: HTMLElement): void {
  const escena = escenaDe(card);
  if (escena) {
    // Adentro del cuerpo, que es lo que se recorre: en un celular chico el dibujo no le saca el lugar a lo que hay que tocar.
    const cuerpo = card.querySelector(CUERPO);
    if (cuerpo) ponerEscena(card, cuerpo, cuerpo.firstElementChild, escena);
    if (escena[0] === "yo") {
      // La del ingreso propio lo dice en grande (`src/ingreso/cuenta.ts`): una sola vez.
      if (!card.querySelector(".in-cuenta")) ponerLoQueQueda(card);
      tuCuenta?.(card);
    }
    if (cuerpo) volverADondeIba(card, cuerpo);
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
  // La de cargar la cuenta de prueba se vacía al armarse y pierde la suya: acá hace lo mismo que su último botón, Más tarde.
  const luego = card.querySelector<HTMLElement>(":scope > .fund ~ .mini");
  if (luego && !card.querySelector(":scope > .vn-x")) {
    const x = hacerEquis(() => luego.click());
    x.classList.add("login-x");
    card.prepend(x);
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

function hacerEquis(alTocar: () => void): HTMLButtonElement {
  const x = document.createElement("button");
  x.type = "button";
  x.className = "vn-x";
  x.dataset.ico = "cerrar";
  x.setAttribute("aria-label", t("salaCerrar"));
  x.addEventListener("click", (e) => {
    if (confiar(e)) alTocar();
  });
  return x;
}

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
  const x = hacerEquis(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  x.hidden = !puede;
  raiz.querySelector(".cl-barra")?.append(x);
  x.setAttribute("aria-label", diceLaEquis(x));
}

function vestirPantalla(raiz: HTMLElement): void {
  const contenido = raiz.querySelector(".cl-contenido");
  if (contenido) ponerEscena(raiz, contenido, contenido.firstElementChild, raiz.matches(".ll-aparato") ? escenaDelAparato(raiz) : ["cuenta", () => yo()]);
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
  cara.classList.add("con-vn");
}

/** Mis sorteos cuando todavía no hay ninguno: tu personaje, en el lugar del reloj. De quién es el que está puesto. */
let enElVacio: Clave | null | undefined;
function vestirElVacio(): void {
  const cuerpo = document.querySelector("#hist-vacio > .body"), de = quien();
  if (!cuerpo || enElVacio === de) return;
  sacarDelVacio();
  ponerEscena(cuerpo, cuerpo, cuerpo.firstElementChild, ["cuenta", () => yo()]);
  enElVacio = de;
}
function sacarDelVacio(): void {
  document.querySelector("#hist-vacio .vn-escena")?.remove();
  enElVacio = undefined;
}

const VENTANAS = ".modal-back, .cuenta-lista, .momento-varias[open]";
/** La ventana de entrar, que trae su propio escenario: acá no se la viste. */
const ENTRANDO = ".ent-velo:not(.vn-saludo)";
/** El recibimiento baja cuando se abre la ventana de entrar, así está listo al entrar. Si no llega, se entra igual. */
let yaBajo: typeof import("./saludo") | null = null;
const elSaludo = (): Promise<typeof import("./saludo") | null> => import("./saludo").then((m) => (yaBajo = m)).catch(() => null);
/** Si la ventana de entrar se abrió desde la tecla de sortear: ahí sigue lo suyo, sin saludo. */
let desdeLaTecla = false;

/** Alguien acaba de entrar: su personaje lo recibe. */
function recibirAQuienEntro(op: OpcionesDeVestir): void {
  const c = cuenta();
  const recibir = (m: typeof yaBajo): void => {
    // Mientras bajaba pudo tocar Sortear, o salir.
    if (m && c && !op.enElMomento() && cuenta()?.address === c.address) void m.saludar(c.name?.trim() ?? "", quien());
  };
  // Si ya bajó sale en el acto, sin que se vea la página de abajo entre la ventana y el recibimiento.
  if (c && !desdeLaTecla) yaBajo ? recibir(yaBajo) : void elSaludo().then(recibir);
  desdeLaTecla = false;
}

/** De día o de noche: el tema elegido en la página, o el del aparato. Los estilos cuelgan de esta marca. */
function ponerElTema(): void {
  const elegido = document.documentElement.dataset.theme;
  const noche = elegido === "dark" || (elegido !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.dataset.ventanas = noche ? "noche" : "dia";
}

/**
 * La cara de las tarjetas de Mis sorteos baja aparte, apenas se entra a la herramienta (#854): en la portada no hay ninguna tarjeta y no se
 * pide. Hasta que llega son las de siempre, y al llegar la lista se vuelve a pintar sola (`enganche.ts`). Si no baja, se pide otra vez
 * cuando vuelve internet.
 */
function alEntrarALaHerramienta(signal: AbortSignal, hacer: () => void): void {
  const enLaPortada = (): boolean => document.body.dataset.vista === "portada";
  if (!enLaPortada()) return hacer();
  const mo = new MutationObserver(() => {
    if (enLaPortada()) return;
    mo.disconnect();
    hacer();
  });
  mo.observe(document.body, { attributeFilter: ["data-vista"] });
  signal.addEventListener("abort", () => mo.disconnect());
}
async function traerLaCaraDeMisSorteos(signal: AbortSignal, enElMomento: () => boolean): Promise<void> {
  const m = await cargaOpcional(import("./mis-sorteos"));
  if (signal.aborted) return;
  // Si mientras bajaba empezó un sorteo, nada de lo que está a la vista cambia hasta que termina.
  if (m) {
    const poner = (): void => ponerLaCaraDeMisSorteos(m.CARA_DE_MIS_SORTEOS);
    return enElMomento() ? signal.addEventListener("abort", alSalirDelMomento(enElMomento, poner)) : poner();
  }
  const otra = (): void => {
    if (enElMomento()) return;
    removeEventListener("online", otra);
    void traerLaCaraDeMisSorteos(signal, enElMomento);
  };
  addEventListener("online", otra, { signal });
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
 * Se llama una vez, al arrancar la página con la cara nueva. Devuelve cómo dejar de vestir. Si esto llegó tarde, nada cambia de aspecto
 * en las manos de la persona: con el sorteo en marcha espera a que termine, haya o no una ventana abierta, y si está en la ventana de
 * entrar, a que se cierre. A quien entra mientras tanto se lo saluda igual.
 */
export function vestirVentanas(op: OpcionesDeVestir): () => void {
  dejar?.();
  const espera = (): boolean => op.enElMomento() || document.querySelector(ENTRANDO) !== null;
  if (!espera()) return empezar(op);
  let entro = false;
  const empieza = (): void => {
    dejar?.();
    empezar(op);
    if (!entro) return;
    desdeLaTecla = vieneDeLaTecla();
    recibirAQuienEntro(op);
  };
  const mirar = (): void => {
    // Ya está sorteando: el saludo no queda para después.
    if (op.enElMomento()) entro = false;
    if (!espera()) empieza();
  };
  // El aviso de que entró sale en el mismo turno en que la ventana se cierra, antes de que el observador lo vea: se oye desde ahora.
  const alEntrar = (): void => {
    entro = true;
    mirar();
  };
  if (document.querySelector(ENTRANDO) && !vieneDeLaTecla()) void elSaludo();
  const yaNo = alSalirDelMomento(espera, empieza), alCerrarse = new MutationObserver(mirar);
  alCerrarse.observe(document.body, { childList: true });
  document.addEventListener("tinkazo:entro", alEntrar);
  dejar = () => {
    yaNo();
    alCerrarse.disconnect();
    document.removeEventListener("tinkazo:entro", alEntrar);
    dejar = null;
  };
  return () => dejar?.();
}

function empezar(op: OpcionesDeVestir): () => void {
  cuenta = op.cuenta;
  confiar = op.confiar ?? ((e) => e.isTrusted);
  tuCuenta = op.tuCuenta;
  desdeLaTecla = false;
  prepararRetratos();
  const fuera = new AbortController(), { signal } = fuera;
  let laDeEntrar: Element | null = null;
  const miran = new Map<Element, MutationObserver>();
  const mirar = (v: HTMLElement): void => {
    if (miran.has(v)) return;
    vestir(v);
    v.addEventListener("scroll", ({ target: e }) => {
      if (e instanceof Element && e.parentElement?.querySelector(CUERPO) === e) iba.set(e.parentElement, { cuerpo: e, y: e.scrollTop });
    }, { capture: true, passive: true, signal });
    // Al abrir algo plegado hay más para ver, y el dibujo cedería su lugar: lo que se acaba de tocar se correría bajo el dedo.
    v.addEventListener("click", ({ target: e }) => {
      const dibujo = e instanceof Element && e.closest("summary, [aria-expanded]") ? v.querySelector<HTMLElement>(".vn-escena") : null;
      if (dibujo) dibujo.style.flex = `0 0 ${dibujo.offsetHeight}px`;
    }, { capture: true, signal });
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
    const entrando = document.querySelector(ENTRANDO);
    if (entrando && entrando !== laDeEntrar) {
      desdeLaTecla = vieneDeLaTecla();
      if (!desdeLaTecla) void elSaludo();
    }
    laDeEntrar = entrando;
  };
  const enElCuerpo = new MutationObserver(repasar);
  enElCuerpo.observe(document.body, { childList: true });
  const caja = document.getElementById("wallet-box"), enElBoton = new MutationObserver(() => {
    if (caja) vestirElBoton(caja);
    vestirElVacio();
  });
  if (caja) enElBoton.observe(caja, { childList: true, subtree: true });
  const enElTema = new MutationObserver(ponerElTema);
  enElTema.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", ponerElTema, { signal });
  oirLosToques();
  // La de las participaciones vive en la página y se abre con un toque: no entra nada nuevo al cuerpo que avise.
  document.addEventListener("click", () => void setTimeout(repasar), { capture: true, signal });
  // Con el dedo o el mouse ya en Entrar, lo que se va a ver empieza a bajar.
  const adelantar = ({ target: e }: Event): void => {
    if (e instanceof Element && e.closest("[data-cta-entrar], .cuenta-chip.fuera")) void import("../../ingreso/escena/escena").then((m) => m.adelantarLaEscena()).catch(() => null);
  };
  for (const de of ["pointerdown", "pointerover"]) document.addEventListener(de, adelantar, { capture: true, passive: true, signal });
  document.addEventListener("tinkazo:entro", () => recibirAQuienEntro(op), { signal });
  // Con la huella (#557) se entra sin que la ventana de entrar se abra nunca: lo mismo que al abrirse, en ese toque.
  if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto")
    document.addEventListener("tinkazo:va-a-entrar", () => {
      desdeLaTecla = vieneDeLaTecla();
      if (!desdeLaTecla) void elSaludo();
    }, { signal });
  oirElIdioma();
  alEntrarALaHerramienta(signal, () => void traerLaCaraDeMisSorteos(signal, op.enElMomento));
  ponerElTema();
  repasar();
  if (caja) vestirElBoton(caja);
  vestirElVacio();
  dejar = () => {
    fuera.abort();
    sacarDelVacio();
    for (const mo of [enElCuerpo, enElBoton, enElTema, ...miran.values()]) mo.disconnect();
    ponerLaCaraDeMisSorteos(null);
    delete document.body.dataset.ventanas;
    dejar = null;
  };
  return dejar;
}
