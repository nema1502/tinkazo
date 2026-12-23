/**
 * La gente y los premios en el celular de quien participa (#773). Se paran sobre el cartel de cada pantalla, que ya está escrita y
 * anda sola: esto mira qué pantalla quedó a la vista y le agrega su dibujo. No cambia un texto, un botón ni una consulta.
 *
 * El personaje sale del nombre con que la persona entró. En la pestaña queda guardado cómo es su dibujo, nunca el nombre, para que quien
 * recarga siga viéndose. Al usar otra cuenta se borra.
 */
import "./cara.css";
import "../../premios-vivos/premios-vivos.css";
import { getLang } from "../../idioma";
import { clave } from "../../personajes/clave";
import { figuraDe, type Momento, type Persona } from "../../personajes/figuras";
import { textoDelPremio } from "../formato";
import { estado, siguioGanando } from "./estado";
import { adorno, ADORNOS, cuadrosDe, deNoche, persona, quienEs, tonosDe } from "./figuras";
import { premio } from "./premio";

/** Lo que muestra una pantalla sobre su cartel. */
export type Escena = "previa" | "hola" | "adentro" | "empieza" | "gano" | "otra" | "salio" | "nada";

/** Qué escena va, según lo que ya está pintado, y sobre qué cartel. */
export function escenaDe(raiz: ParentNode): { escena: Escena; cartel: HTMLElement } | null {
  const seccion = raiz.querySelector<HTMLElement>("#cmp-saber:not([hidden]), #cmp-hola:not([hidden]), #cmp-adentro:not([hidden]), #cmp-estado:not([hidden])");
  const cartel = seccion?.querySelector<HTMLElement>(".cmp-hero");
  if (!seccion || !cartel) return null;
  const es = (clase: string): boolean => seccion.classList.contains(clase);
  if (seccion.id === "cmp-saber") return { escena: "previa", cartel };
  if (seccion.id === "cmp-hola") return { escena: "hola", cartel };
  if (seccion.id === "cmp-adentro") return { escena: es("cmp-regresiva") ? "empieza" : "adentro", cartel };
  // La campaña que terminó y este celular recuerda que ganó también dice Ganaste: es su fiesta.
  if (es("cmp-gano") || siguioGanando(seccion)) return { escena: "gano", cartel };
  return { escena: es("cmp-otra") ? "otra" : es("cmp-salio") ? "salio" : "nada", cartel };
}

/* ------------------------------------------------ quién es la persona */

const LLAVE = `tinkazo.cara.${new URLSearchParams(location.search).get("s") ?? "demo"}`;
/** Lo que hace falta para dibujar a la persona. No es su nombre, ni sale su nombre de ahí. */
let yo: Persona | null = null;
let deQuien: string | null = null;

function guardar(): void {
  try {
    if (yo) sessionStorage.setItem(LLAVE, JSON.stringify(yo));
    else sessionStorage.removeItem(LLAVE);
  } catch {
    /* Sin almacenamiento, quien recarga ve a la gente sin su figura. */
  }
}

/** Quien estaba antes de recargar. Lo guardado que no se puede dibujar no es nadie: así se olvida también lo de una versión anterior. */
function recordada(): Persona | null {
  try {
    const de = JSON.parse(sessionStorage.getItem(LLAVE) ?? "null") as Persona;
    return /^(#[\da-f]{6},?){42}$/.test(String(de.colores)) && figuraDe(de, "grande") ? de : null;
  } catch {
    return null;
  }
}

/** La persona de ahora. Quien está por anotarse todavía no es nadie: lo de antes se olvida. */
function quienSoy(escena: Escena): Persona | null {
  if (escena === "previa") {
    yo = null;
    deQuien = null;
    guardar();
    return null;
  }
  const quien = clave(estado.nombre);
  if (quien && quien !== deQuien) {
    deQuien = quien;
    yo = quienEs(quien);
    guardar();
  }
  return (yo ??= recordada());
}

/* ------------------------------------------------ las piezas de la escena */

const caja = (clase: string, ...hijos: Node[]): HTMLSpanElement => {
  const el = document.createElement("span");
  el.className = clase;
  el.append(...hijos);
  return el;
};

/** Cómo se nombra el premio en esta pantalla. Un monto es la moneda, se escriba como se escriba. */
function premioEscrito(cartel: HTMLElement): string {
  const campana = estado.deps?.campana;
  if (campana) return campana.premioEnMano === undefined ? "USDC" : textoDelPremio(campana, getLang());
  return cartel.querySelector(".cmp-premio-texto, .cmp-premio-resultado, .cmp-apoyo")?.textContent ?? "";
}

/** Cuántos entran en la fila de adelante. */
const ADELANTE = 7;

/** Cuánta gente se ve atrás: la que de verdad está, hasta donde entra. En Hola la persona todavía no se anotó y no se descuenta. */
export function cuantaGente(escena: Escena, total: number): number {
  const ya = escena === "previa" || escena === "hola" ? total : total - 1;
  return escena === "salio" || escena === "nada" ? 0 : Math.max(0, Math.min(ADORNOS, ya));
}

/** Los que ya están, en dos filas. Desde `nuevos` recién llegan y entran saltando. */
function gente(cuantos: number, nuevos: number): HTMLSpanElement {
  const fila = (desde: number, hasta: number, clase: string): HTMLSpanElement =>
    caja(clase, ...Array.from({ length: Math.max(0, hasta - desde) }, (_, i) => {
      const n = desde + i, p = adorno(n);
      p.style.setProperty("--n", String(n));
      p.classList.toggle("cara-llega", n >= nuevos);
      return p;
    }));
  return caja("cara-gente", fila(ADELANTE, cuantos, "cara-fila cara-atras"), fila(0, Math.min(ADELANTE, cuantos), "cara-fila"));
}

/** Los papelitos de la fiesta, repartidos por su lugar y sin azar. Se van solos al terminar de caer. */
function papelitos(): HTMLSpanElement {
  const el = caja("cara-papelitos", ...Array.from({ length: 34 }, (_, i) => {
    const p = document.createElement("i");
    p.style.cssText = `left:${(i * 37 + 5) % 100}%;--r:${(i * 53) % 1400}ms;--s:${1900 + ((i * 11) % 34) * 40}ms;--c:var(--papel-${i % 5})`;
    return p;
  }));
  window.setTimeout(() => el.remove(), 5_000);
  return el;
}

/* ------------------------------------------------ vestir la pantalla */

/** Lo último que se vistió: si la pantalla se repinta con lo mismo, vuelve el mismo dibujo y no nace de nuevo. */
let puesta: { llave: string; el: HTMLElement; cuantos: number } | null = null;

function armar(escena: Escena, cartel: HTMLElement, soy: Persona | null): HTMLElement {
  const el = caja(`cara cara-${escena}`, gente(0, 0));
  el.setAttribute("aria-hidden", "true");
  const yoCon = (...momentos: (Momento | undefined)[]): HTMLSpanElement => persona(cuadrosDe(soy, "grande", ...momentos), "cara-yo", tonosDe(momentos[0] === "gana"));
  if (escena === "previa") el.append(caja("cara-centro", premio(premioEscrito(cartel))));
  else if (escena === "gano") el.append(caja("cara-centro", yoCon("gana"), premio(premioEscrito(cartel))));
  else el.append(caja("cara-centro", escena === "hola" || escena === "adentro" ? yoCon("saluda", undefined) : yoCon(undefined, "parpadea")));
  return el;
}

/** Le pone su dibujo a lo que está a la vista. Se puede llamar las veces que haga falta. */
export function vestir(raiz: HTMLElement): void {
  const hay = escenaDe(raiz);
  if (!hay || hay.escena === "nada") return;
  const { escena, cartel } = hay, soy = quienSoy(escena), cuantos = cuantaGente(escena, estado.total);
  const llave = [escena, deQuien ?? "-", yo === null, premioEscrito(cartel), getLang(), deNoche()].join("|");
  if (puesta?.llave !== llave) puesta = { llave, el: armar(escena, cartel, soy), cuantos: 0 };
  if (puesta.cuantos !== cuantos) {
    puesta.el.querySelector(".cara-gente")?.replaceWith(gente(cuantos, puesta.cuantos));
    puesta.cuantos = cuantos;
  }
  if (puesta.el.parentNode !== cartel) cartel.prepend(puesta.el);
  cartel.classList.add("con-cara");
  const seccion = cartel.closest<HTMLElement>("[data-fiesta]");
  if (seccion) {
    // La fiesta es una sola vez, y solo de quien ganó.
    if (escena === "gano") raiz.append(papelitos());
    delete seccion.dataset.fiesta;
  }
}

/** Viste lo que está a la vista y lo que se pinte después. */
export function montarLaCara(raiz: HTMLElement): void {
  const ojo = new MutationObserver(() => mirar());
  const mirar = (): void => {
    vestir(raiz);
    // Lo que recién se puso no cuenta como un cambio de la página.
    ojo.takeRecords();
  };
  mirar();
  ojo.observe(raiz, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)")?.addEventListener?.("change", mirar);
}
