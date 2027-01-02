/**
 * La cara nueva de armar una campaña: alguien con el cartel de la marca, tantas personas como premios, cada una con el suyo, y la ventana
 * donde se elige. No arma ni guarda nada: mueve y viste los controles que dibuja `src/campana/crear/panel.ts`, que los rehace con cada
 * cambio. Por eso la ventana se rehace con ellos, y si estaba abierta sigue abierta.
 */
import { ponerCaraDelCreador, ponerRecorridoDelCreador } from "../campana/crear/cara";
import type { FormularioDeCampana } from "../campana/crear/estado";
import { getLang, texto } from "../idioma";
import { ESTANTES, nombreDe } from "../premios-vivos/catalogo";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { premioSvg } from "../premios-vivos/svg";
import { recorrido } from "../marca-de-empresa/recorrido";
import { cerrarAlTocarElFondo, fueraDelPanel } from "../ui/fondo";
import { icono } from "./iconos";
import { conPremio, ganan, gente } from "./piezas";
import { conSombra } from "./sombra";

function nodo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", dice = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (dice) e.textContent = dice;
  return e;
}

/** Un dibujo nuestro, sin nada que haya escrito nadie. */
function dibujo(clase: string, svg: string): HTMLElement {
  const e = nodo("span", clase);
  e.setAttribute("aria-hidden", "true");
  e.innerHTML = svg;
  conSombra(e);
  return e;
}

const boton = (clase: string, dice: string, alTocar: () => void): HTMLButtonElement => {
  const b = nodo("button", clase, dice);
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
};

/* ---------- La marca: alguien levanta su cartel ---------- */

function cartel(f: Readonly<FormularioDeCampana>): HTMLElement {
  const escena = dibujo("cr-escena cr-marca", conPremio("Carla Vargas", "sorpresa", { muestra: "al momento" })), letrero = nodo("div", "cr-letrero");
  const poner = (marca: string): void => {
    letrero.replaceChildren();
    if (f.logo) {
      const logo = nodo("img");
      logo.alt = "";
      logo.src = `data:${f.logo.tipo};base64,${f.logo.datos}`;
      letrero.append(logo);
    } else letrero.append(nodo("span", "", marca.trim() || texto("ccMuestraMarca")));
    letrero.classList.toggle("cr-de-muestra", !f.logo && marca.trim() === "");
    letrero.classList.toggle("cr-largo", marca.trim().length > 14);
  };
  letrero.style.setProperty("--cr-color", f.color ? `var(--cmp-${f.color})` : "var(--magenta)");
  escena.querySelector(".s-lleva")?.replaceChildren(letrero);
  poner(f.nombre);
  // Al escribir el paso no se dibuja de nuevo: el cartel oye el campo.
  escena.addEventListener("cr-nombre", (e) => poner((e as CustomEvent<string>).detail));
  return escena;
}

/** Los premios: cada persona que gana, con el suyo en alto. */
const losQueGanan = (cuantas: number, premio: Dibujo | null): HTMLElement => dibujo("cr-escena cr-ganan", ganan(cuantas, premio));

/* ---------- La ventana de los premios ---------- */

let abierta = false;
/** Hasta dónde se había bajado en la ventana. No alcanza con el foco: en el iPhone un botón no lo toma al tocarlo. */
let bajado = 0;

/** La ventana, con lo que se elige adentro. Vive en el paso: cuando el panel lo rehace, se va con él y se arma otra. */
function ventana(seccion: HTMLElement, titulo: string, adentro: readonly Element[]): { abrir: (falta?: string) => void; cerrar: () => void } {
  const d = nodo("dialog", "cr-ventana"), cabeza = nodo("div", "cr-v-cabeza"), h = nodo("h2", "", titulo), cuerpo = nodo("div", "cr-v-cuerpo");
  const aviso = nodo("p", "ccp-error cr-v-falta");
  aviso.setAttribute("role", "alert");
  h.id = "cr-ventana-t";
  d.id = "cr-ventana";
  d.setAttribute("aria-labelledby", h.id);
  const cerrar = (): void => {
    abierta = false;
    // Un navegador sin ventanas propias no tiene ni `close` ni `open`: ahí manda el atributo.
    if (typeof d.close !== "function") d.removeAttribute("open");
    else if (d.open) d.close();
    seccion.querySelector<HTMLElement>("#cr-elegir")?.focus({ preventScroll: true });
  };
  const x = boton("cr-cerrar", "", cerrar);
  x.setAttribute("aria-label", texto("salaCerrar"));
  x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  cabeza.append(h, x);
  cuerpo.append(...adentro);
  d.append(cabeza, aviso, cuerpo, boton("cr-listo", texto("partListo"), cerrar));
  d.addEventListener("click", () => { bajado = cuerpo.scrollTop; }, { capture: true });
  d.addEventListener("cancel", (e) => {
    e.preventDefault();
    cerrar();
  });
  const recien = cerrarAlTocarElFondo(d, cerrar, { esFondo: fueraDelPanel(d), soloConToque: true });
  seccion.append(d);
  const mostrar = (): void => {
    recien();
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  };
  // El paso se dibujó de nuevo con la ventana abierta (se eligió Otro, o se sumó uno): sigue ahí, sin volver a entrar.
  if (abierta) {
    d.classList.add("cr-sigue");
    mostrar();
    // Después de que el panel devuelva el foco, que también corre la ventana.
    queueMicrotask(() => {
      cuerpo.scrollTop = bajado;
      // El contador de Otro sale al final: recién abierto, se lleva a la vista.
      cuerpo.querySelector(".ccp-otro-fila")?.scrollIntoView?.({ block: "nearest" });
    });
  }
  return {
    abrir: (falta = "") => {
      if (d.hasAttribute("open")) return;
      abierta = true;
      mostrar();
      // La ventana tapa la barra: lo que falta se dice acá, y con ella ya abierta, para que se oiga.
      aviso.textContent = falta;
      (cuerpo.querySelector<HTMLElement>('[aria-pressed="true"]') ?? cuerpo.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    },
    cerrar,
  };
}

/** El renglón del premio: qué se lleva cada persona, y un toque para elegirlo. */
function renglon(que: Dibujo | null, valor: string, alTocar: () => void): HTMLButtonElement {
  const b = boton("cr-renglon", "", alTocar);
  b.id = "cr-elegir";
  b.setAttribute("aria-haspopup", "dialog");
  const dice = nodo("span", "cr-r-dice");
  if (valor) dice.append(nodo("span", "cr-r-que", texto("ccCadaUno")), nodo("strong", "", valor));
  else dice.append(nodo("strong", "", texto("sElegirPremio")));
  b.append(dibujo("cr-r-dibujo", premioSvg(que ?? "sorpresa")), dice);
  if (valor) b.append(nodo("span", "cr-r-cambiar", texto("sCambiarPremio")));
  return b;
}

let abrirPremios: ((falta?: string) => void) | null = null;

/** El premio en dólares: los montos de siempre, cada uno con su moneda, adentro de la ventana. */
function enDolares(seccion: HTMLElement, cuerpo: HTMLElement, f: Readonly<FormularioDeCampana>): void {
  const montos = cuerpo.querySelector<HTMLElement>("#ccp-monto"), rotulo = cuerpo.querySelector<HTMLElement>(":scope > .ccp-rotulo");
  if (!montos || !rotulo) return;
  const otro = cuerpo.querySelector<HTMLElement>(":scope > .ccp-otro-fila");
  for (const b of montos.querySelectorAll<HTMLElement>(".ccp-monto")) {
    b.prepend(dibujo("cr-moneda", premioSvg("usdc")));
    // Elegido el monto no hay nada más que hacer acá. Otro abre su contador en la misma ventana. Va antes que el panel, que rehace todo.
    if (b.id === "ccp-otro") continue;
    b.addEventListener("click", () => { abierta = false; }, { capture: true });
    // Y después de él: la ventana ya no está, y el foco vuelve al renglón que la abrió.
    b.addEventListener("click", () => document.getElementById("cr-elegir")?.focus({ preventScroll: true }));
  }
  const premio = f.monto === null ? null : "usdc";
  cuerpo.prepend(losQueGanan(f.ganan, premio), renglon(premio, f.monto === null ? "" : `${f.monto} ${texto(f.monto === 1 ? "ccDolar" : "ccDolares")}`, () => abrirPremios?.()));
  abrirPremios = ventana(seccion, rotulo.textContent ?? "", otro ? [montos, otro] : [montos]).abrir;
  rotulo.remove();
  // Lo que ya dicen la gente y el renglón, acá lo oye el lector de pantalla.
  cuerpo.querySelector("#ccp-premio")?.classList.add("sr-only");
}

/** El premio que se entrega en mano: se elige un dibujo y se escribe solo. Lo que no está se escribe en el campo de siempre. */
function enMano(seccion: HTMLElement, cuerpo: HTMLElement, f: Readonly<FormularioDeCampana>): void {
  const campo = cuerpo.querySelector<HTMLInputElement>("#ccp-premio-mano");
  if (!campo) return;
  const queEs = (): Dibujo | null => (campo.value.trim() ? cualPremio(campo.value, getLang()) : null);
  const cosas: { b: HTMLButtonElement; nombre: string }[] = [];
  // El panel guarda lo elegido sin rehacer el paso: lo marcado se pone al día acá, con cada cambio del campo.
  const dibujar = (): void => {
    for (const { b, nombre } of cosas) b.setAttribute("aria-pressed", String(campo.value.trim() === nombre));
    cuerpo.querySelector(".cr-ganan")?.remove();
    cuerpo.prepend(losQueGanan(f.ganan, queEs()));
  };
  const estantes = ESTANTES.map((e) => {
    const grupo = nodo("section", "cr-estante"), fila = nodo("div", "cr-cosas");
    grupo.append(nodo("h3", "", e.nombre[getLang()]), fila);
    for (const cual of Object.keys(e.cosas) as Dibujo[]) {
      // Los dólares digitales no se entregan en mano.
      if (cual === "usdc") continue;
      const nombre = nombreDe(cual, getLang());
      const b = boton("cr-cosa", "", () => {
        campo.value = nombre;
        campo.dispatchEvent(new Event("input", { bubbles: true }));
        v.cerrar();
      });
      cosas.push({ b, nombre });
      b.append(dibujo("cr-c-dibujo", premioSvg(cual)), nodo("span", "", nombre));
      fila.append(b);
    }
    return grupo;
  });
  const v = ventana(seccion, texto("ccCadaUno"), estantes);
  abrirPremios = v.abrir;
  const elegir = boton("cr-elegir", texto("sElegirPremio"), () => v.abrir());
  elegir.id = "cr-elegir";
  elegir.setAttribute("aria-haspopup", "dialog");
  campo.closest(".ccp-campo")?.append(elegir);
  campo.addEventListener("input", dibujar);
  dibujar();
}

/* ---------- Los pasos ---------- */

ponerRecorridoDelCreador(recorrido);

ponerCaraDelCreador({
  paso(n, seccion, f) {
    // Otro paso empieza arriba, corra él o, con poco alto, la columna entera.
    if (seccion.dataset.paso !== String(n)) for (const e of [seccion, seccion.parentElement]) if (e) e.scrollTop = 0;
    seccion.dataset.paso = String(n);
    // El color de la empresa enciende el lugar de cada paso.
    seccion.style.setProperty("--cr-color", f.color ? `var(--cmp-${f.color})` : "var(--magenta)");
    abrirPremios = null;
    if (n !== 2) abierta = false;
    const cuerpo = seccion.querySelector<HTMLElement>(".ccp-cuerpo");
    if (!cuerpo) return;
    if (n === 1) {
      const escena = cartel(f);
      cuerpo.prepend(escena);
      const campo = cuerpo.querySelector<HTMLInputElement>("#ccp-nombre");
      campo?.addEventListener("input", () => escena.dispatchEvent(new CustomEvent("cr-nombre", { detail: campo.value })));
      const elegido = cuerpo.querySelector(".ccp-colores");
      if (elegido) {
        const grupo = nodo("div", "ccp-campo");
        elegido.replaceWith(grupo);
        const rotulo = nodo("p", "ccp-rotulo", texto("ccColor"));
        rotulo.setAttribute("aria-hidden", "true");
        grupo.append(rotulo, elegido);
      }
      cuerpo.querySelector("#ccp-logo-subir")?.insertAdjacentHTML("afterbegin", icono("imagen"));
    } else if (n === 2) (f.premioEnMano === undefined ? enDolares : enMano)(seccion, cuerpo, f);
    // Las bases las lee la gente con la marca al lado: en la compu, el mismo cartel del primer paso.
    else if (n === 5) cuerpo.append(cartel(f));
    // En Tus redes, mientras no hay ningún pedido: con el primero, su lugar es del enlace.
    else if (n === 3 || (n === 4 && f.pasos.length === 0)) cuerpo.append(dibujo("cr-escena cr-llegan", gente([5, 6])));
    // El total se lee antes de activar: la gente va después.
    else if (n === 6) cuerpo.append(losQueGanan(f.ganan, f.premioEnMano === undefined ? "usdc" : cualPremio(f.premioEnMano, getLang())));
  },
  falta(donde, que) {
    if (donde === "ccp-monto") abrirPremios?.(que);
  },
});
