/**
 * La gente y los premios en el celular de quien participa (#773). Se paran sobre el cartel de cada pantalla, que ya está escrita y
 * anda sola: esto mira qué pantalla quedó a la vista y le agrega su dibujo. No cambia un texto, un botón ni una consulta.
 *
 * El personaje sale del nombre con que la persona entró. En la pestaña queda guardado el dibujo, nunca el nombre, para que quien
 * recarga siga viéndose. Al usar otra cuenta se borra.
 */
import "./cara.css";
import "../../premios-vivos/premios-vivos.css";
import { getLang } from "../../idioma";
import { clave } from "../../personajes/clave";
import { PARTES, type Grilla } from "../../personajes/figuras";
import { conTinta, tintaDe } from "../../personajes/partes";
import { leerOtra } from "../../personajes/piezas";
import { textoDelPremio } from "../formato";
import { estado, siguioGanando } from "./estado";
import { adorno, ADORNOS, cuadrosDe, deNoche, persona, tonosDe, type Cuadros } from "./figuras";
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

/** Los cuadros de la persona: quieta, saludando, con un parpadeo y con los brazos arriba. */
interface Yo {
  readonly quieta: Cuadros;
  readonly saluda: Cuadros;
  readonly gana: Cuadros;
}

const LLAVE = `tinkazo.cara.${new URLSearchParams(location.search).get("s") ?? "demo"}`;
let yo: Yo | null = null;
let deQuien: string | null = null;

/** Los colores de alguien: los de siempre y los de quien ganó. */
type Paletas = readonly [string[], string[]];

/** Un dibujo para guardar: en cada cuadrito, cuál de sus colores va, o un punto donde no hay nada. */
const enTexto = (g: Grilla): string => (PARTES.get(g)?.celdas ?? g).map((fila) => fila.map((v) => (v ? tintaDe(v).toString(36) : ".")).join("")).join("/");
/** Un dibujo guardado, si de verdad lo es: filas iguales de cuadritos, con los colores de su dueña. */
function deTexto(v: unknown, paletas: Paletas): Grilla | null {
  if (typeof v !== "string" || v.length > 20_000 || !/^[.\da-g]+(?:\/[.\da-g]+)*$/.test(v)) return null;
  const filas = v.split("/"), celdas = filas.map((f) => [...f].map((c) => (c === "." ? 0 : conTinta(1, parseInt(c, 36)))));
  if (filas.some((f) => f.length !== filas[0]?.length)) return null;
  PARTES.set(celdas, { celdas, paleta: (oro) => paletas[oro ? 1 : 0] });
  return celdas;
}
const sonColores = (v: unknown): v is string[] => Array.isArray(v) && v.length === 17 && v.every((c) => /^#[\da-f]{6}$/.test(String(c)));

function guardar(): void {
  try {
    const suya = yo?.quieta[0] && PARTES.get(yo.quieta[0]);
    if (yo && suya) sessionStorage.setItem(LLAVE, JSON.stringify([[suya.paleta(), suya.paleta(true)], ...[yo.quieta, yo.saluda, yo.gana].map((c) => c.map(enTexto))]));
    else sessionStorage.removeItem(LLAVE);
  } catch {
    /* Sin almacenamiento, quien recarga ve a la gente sin su figura. */
  }
}

function recordada(): Yo | null {
  try {
    const [paletas, ...cuadros] = JSON.parse(sessionStorage.getItem(LLAVE) ?? "[]") as unknown[][];
    if (!sonColores(paletas?.[0]) || !sonColores(paletas[1])) return null;
    const suyas: Paletas = [paletas[0], paletas[1]], [quieta, saluda, gana] = cuadros.map((c) => c.map((v) => deTexto(v, suyas)).filter((g) => g !== null));
    return quieta?.length && saluda?.length && gana?.length ? { quieta, saluda, gana } : null;
  } catch {
    return null;
  }
}

/** Los cuadros de una clave. Sin nombre es el hueco neutro, que no se confunde con nadie. */
const dibujar = (quien: ReturnType<typeof clave>): Yo => ({
  quieta: cuadrosDe(quien, "grande", undefined, "parpadea"),
  saluda: cuadrosDe(quien, "grande", "saluda", undefined),
  gana: cuadrosDe(quien, "grande", "gana"),
});

/** La persona de ahora. Quien está por anotarse todavía no es nadie: lo de antes se olvida. */
function quienSoy(escena: Escena): Yo {
  if (escena === "previa") {
    yo = null;
    deQuien = null;
    guardar();
    return dibujar(null);
  }
  const quien = clave(estado.nombre);
  if (quien && quien !== deQuien) {
    deQuien = quien;
    yo = dibujar(quien);
    guardar();
  }
  return (yo ??= recordada()) ?? dibujar(null);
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

function armar(escena: Escena, cartel: HTMLElement, soy: Yo): HTMLElement {
  const el = caja(`cara cara-${escena}`, gente(0, 0));
  el.setAttribute("aria-hidden", "true");
  const yoCon = (cuadros: Cuadros, gana = false): HTMLSpanElement => persona(cuadros, "grande", "cara-yo", tonosDe(gana));
  if (escena === "previa") el.append(caja("cara-centro", premio(premioEscrito(cartel))));
  else if (escena === "gano") el.append(caja("cara-centro", yoCon(soy.gana, true), premio(premioEscrito(cartel))));
  else el.append(caja("cara-centro", yoCon(escena === "hola" || escena === "adentro" ? soy.saluda : soy.quieta)));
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

/**
 * Viste lo que está a la vista y lo que se pinte después. La primera figura grande pide leer todos los dibujos de antes: se leen
 * primero, de a uno y soltando la página entre uno y otro, para que quien ya está tocando no sienta un tirón.
 */
export function montarLaCara(raiz: HTMLElement): void {
  if (leerOtra()) {
    setTimeout(montarLaCara, 0, raiz);
    return;
  }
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
